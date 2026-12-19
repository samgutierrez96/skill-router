"""Provenance-only source ownership and local distribution reconciliation.

Workflow rules live in the files named by the existing agent-skills inventory,
never in this adapter. Unknown ownership or divergent copies fail closed.
"""
import copy
import hashlib
import json
import re
import time
import uuid
from pathlib import Path

ROUTES = {'zendesk': 'zendesk-record-retrieval', 'xa-notes': 'xa-notes',
          'xa-quick-slack': 'xa-quick-slack', 'xa-admin-account-merge': 'xa-admin-account-merge',
          'agent-verification': 'agent-verification'}

SHARED_KNOWLEDGE = {'company-knowledge-update', 'kb-answer-for-callers'}


class InventoryPending(ValueError):
    """Both copies agree but distribution metadata has not caught up."""


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def read_regular(path, root):
    path, root = Path(path), Path(root).resolve()
    if path.is_symlink() or path.resolve() != path or not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f'Unsafe or unavailable owning source: {path}')
    if path.stat().st_size > 500000:
        raise ValueError(f'Owning source is too large for a reviewed edit: {path}')
    return path.read_text(encoding='utf-8')


class SourceCatalog:
    def __init__(self, repository, home, registry):
        self.repository = Path(repository).resolve()
        self.home = Path(home).resolve()
        self.inventory_path = self.repository / 'shared/source-inventory.json'
        self.inventory_text = read_regular(self.inventory_path, self.repository)
        self.inventory = json.loads(self.inventory_text)
        self.registry = {row['id']: Path(row['source']).expanduser().resolve() for row in registry if row['id'] in ROUTES}

    @staticmethod
    def packaged(record, text):
        transform = record.get('transformation')
        if not transform:
            return text
        if (record['destination'] == 'skills/zendesk-record-retrieval/ENTRY.md'
                and transform == 'Repository layout: rules path points to adapters/codex/zendesk-record-retrieval/AGENTS.md'):
            return text.replace('`../../AGENTS.md`', '`../../adapters/codex/zendesk-record-retrieval/AGENTS.md`')
        raise ValueError('Unknown packaging transformation; reconcile it in Codex before saving.')

    def snapshot(self, route):
        return self._snapshot(route, ROUTES.get(route))

    def check_draft_sources(self, route):
        """Check owners/copies for drafting, not reusable-save verification.

        Matching active and canonical text is enough to revise a local draft
        even when distribution bookkeeping is stale. Return no snapshot that
        could be mistaken for verified save evidence, and never repair metadata.
        Local-only sources still require their hash: they have no second copy.
        """
        self._snapshot(route, ROUTES.get(route), require_inventory_hash=False)

    def operator_guide(self, route, guide):
        """Serve a read-only excerpt from the verified workflow owner, not Router rules."""
        if (route, guide) != ('zendesk', 'ticket-merge'):
            raise ValueError('Unknown operator guide.')
        sources = self.snapshot(route)
        matches = [item for item in sources.values() if item['record'].get('destination') ==
                   'skills/zendesk-record-retrieval/recipes/ticket-merge.md']
        if len(matches) != 1:
            raise ValueError('The operator guide owner is unavailable.')
        match = re.search(r'^<!-- operator-guide:start -->\n(.*?)\n<!-- operator-guide:end -->$',
                          matches[0]['text'], re.M | re.S)
        if not match or not match[1].strip():
            raise ValueError('The owning workflow has no operator guide.')
        return {'guide':match[1].strip(), 'source_verified':True}

    @staticmethod
    def _directory_people(text):
        """Only explicit member entries from the owner's directory, never examples or coverage."""
        sections = re.findall(r'^## Directory\n(.*?)(?=^## |\Z)', text, re.M | re.S)
        if len(sections) != 1:
            return []
        people = {}
        for block in re.split(r'\n[ \t]*\n', sections[0].strip()):
            role, sep, entries = block.partition(':')
            if not sep or not re.fullmatch(r'[A-Z][A-Za-z &/-]{1,48}', role):
                continue
            entries = ' '.join(entries.split()).removeprefix('- ').removesuffix('.')
            for entry in re.split(r';\s+| - ', entries):
                member = re.fullmatch(r"(?:manager )?([^\W\d_][\w.,’' -]{1,90}) `([UW][A-Z0-9]{5,19})`", entry)
                if not member:
                    continue
                name, uid = member.groups()
                if uid in people and people[uid]['name'] != name:
                    return []
                people[uid] = {'id':uid, 'name':name, 'title':role}
        return list(people.values()) if len(people) <= 250 else []

    def escalation_destinations(self, *, include_people=False):
        """Read picker labels from the registered owner; never decide a case's route."""
        sources = self.snapshot('xa-quick-slack')
        owner = sources[str(self.registry['xa-quick-slack'])]
        section = re.search(r'^## Channel IDs\n(.*?)(?=^## |\Z)', owner['text'], re.M | re.S)
        if not section:
            raise ValueError('The escalation destination directory is unavailable.')
        channel = r'`(#[a-z0-9][a-z0-9_-]{0,79})`'
        names = re.findall(channel, section[1])
        # The owner also lists workflow-only destinations outside Channel IDs.
        # Only leading channel bullets are choices, never examples or mentions.
        # These labels alone cannot authorize a form or identify a receipt.
        workflows = re.search(r'^## Slack workflow-ticket channels\n(.*?)(?=^## |\Z)', owner['text'], re.M | re.S)
        if names and workflows:
            names.extend(re.findall(r'^- ' + channel + r'(?=\s|$)', workflows[1], re.M))
        channels = list(dict.fromkeys(names))
        if not channels or len(channels) > 40:
            raise ValueError('The escalation destination directory could not be verified.')
        # A receipt can identify a channel without naming it. Only explicit,
        # unambiguous name/ID pairs in the verified directory can label it.
        labels = {}
        for name, channel_id in re.findall(channel + r'\s+`([CG][A-Z0-9]+)`', section[1]):
            labels.setdefault(channel_id, set()).add(name)
        verified = {key:next(iter(names)) for key,names in labels.items() if len(names) == 1}
        # Only present named intake forms whose channel ID is independently
        # mapped in the same registered source. No default destination.
        forms = {}
        for name,ident,title in re.findall(
                r'^- `(#[a-z0-9_-]+)`(?: \(`([CG][A-Z0-9]+)`\))? — \*\*([^*\n]{1,80})\*\*(?: ticket)?[:.]',
                owner['text'], re.M):
            ids = [key for key,value in verified.items() if value == name]
            if len(ids) == 1 and (not ident or ids == [ident]):
                forms[name] = {'id':ids[0], 'title':title}
                schema = re.search(re.escape('**'+title+'** ticket:') + r'\s*([^.]{1,500})\.',owner['text'])
                if schema:
                    labels_in_order = re.findall(r'`([^`\n]{1,120})`',schema[1])
                    if labels_in_order:
                        forms[name]['fields'] = labels_in_order
        return {'destinations':channels, 'source_verified':True, 'source_revision':digest(owner['text']),
                **({'people':self._directory_people(owner['text'])} if include_people else {}),
                'channel_labels':verified, **({'ticket_forms':forms} if forms else {})}

    def runtime_snapshot(self, package, *, draft_lookup=False):
        """Version shared runtime dependencies without inventing editable owners."""
        if package not in {'browser-navigation', 'agent-verification', 'xa-admin-account-merge', 'opshub-context'}:
            raise ValueError('Unknown shared runtime dependency.')
        if draft_lookup and package != 'opshub-context':
            raise ValueError('Only draft lookup guidance supports a read-only snapshot.')
        result = self._snapshot(package, package, include_code=True,
                                allow_stale_markdown=draft_lookup)
        if not any(item['record'].get('destination') == f'skills/{package}/SKILL.md'
                   for item in result.values()):
            raise ValueError('Shared runtime ownership is not registered.')
        return result

    def completion_snapshot(self, route):
        """Read code only for this explicitly registered workflow runtime role."""
        if route != 'xa-quick-slack':
            raise ValueError('Unknown completion workflow.')
        result = self._snapshot(route, ROUTES[route], include_code=True)
        entries = [row for row in result.values()
                   if row['record'].get('runtime_role') == 'post-completion-v1']
        if len(entries) != 1:
            raise ValueError('The note-completion owner is not registered unambiguously.')
        return result

    def _snapshot(self, route, package, *, include_code=False, require_inventory_hash=True,
                  allow_stale_markdown=False):
        if not package or (route in ROUTES and route not in self.registry):
            raise ValueError('Choose a supported workflow for this source correction.')
        result = {}
        for record in self.inventory['files']:
            if record.get('editable') is False:
                continue  # Retained upstream/provenance documents are not runtime owners.
            dest = record['destination']
            if not (dest.startswith(f'skills/{package}/') or dest.startswith(f'adapters/codex/{package}/')):
                continue
            # Discovery pointers are not owning business-rule sources.
            if dest.endswith('/skill-loader.md'):
                continue
            source = self.home / record['source']
            if source.suffix not in {'.md', '.json', '.yaml', '.yml', '.toml'} and not include_code:
                continue
            destination = self.repository / dest
            text = read_regular(source, self.home)
            canonical = read_regular(destination, self.repository)
            if canonical != self.packaged(record, text):
                raise ValueError(f'Conflicting active and canonical copies. Reconcile before saving: {source} and {destination}')
            if (require_inventory_hash and digest(canonical) != record['sha256']
                    and not (allow_stale_markdown and source.suffix == '.md')):
                raise InventoryPending(f'Canonical inventory hash is stale. Reconcile before saving: {destination}')
            if str(source) in result or any(item['canonical_path'] == str(destination) for item in result.values()):
                raise ValueError('Ambiguous duplicate ownership in the source inventory. Nothing can be saved.')
            result[str(source)] = {'route':route, 'relative':record['source'], 'text':text,
                'canonical_path':str(destination), 'canonical_text':canonical, 'record':copy.deepcopy(record)}
        for record in self.inventory.get('local_files', []):
            if record.get('owner') != package:
                continue
            source = self.home / record['source']
            text = read_regular(source, self.home)
            if digest(text) != record['sha256'] or str(source) in result:
                raise ValueError(f'Local knowledge ownership/hash needs reconciliation: {source}')
            result[str(source)] = {'route':route, 'relative':record['source'], 'text':text,
                'canonical_path':None, 'canonical_text':None, 'record':copy.deepcopy(record), 'local_only':True}
        if route in ROUTES and str(self.registry[route]) not in result:
            raise ValueError('Registry source and canonical ownership inventory disagree. No correction was saved.')
        return result

    def company_snapshot(self, route):
        """Explicit, inventory-backed owners only; never discover writable paths by name."""
        result = self.snapshot(route)
        for other in self.registry:
            if other != route:
                result.update(self.snapshot(other))
        for package in sorted(SHARED_KNOWLEDGE):
            shared = self._snapshot(package, package)
            owner = self.home / '.codex' / 'skills' / package / 'SKILL.md'
            if str(owner) not in shared:
                raise ValueError(f'Shared knowledge ownership is not registered: {package}. Nothing was saved.')
            result.update(shared)
        for item in result.values():
            item['company_scope'] = True
        return result

    def assert_unchanged(self, route, snapshots):
        latest = SourceCatalog(self.repository, self.home,
            [{'id':key,'source':str(value)} for key,value in self.registry.items()])
        current = (latest.company_snapshot(route) if any(item.get('company_scope') for item in snapshots.values())
                   else latest.snapshot(route))
        if (set(current) != set(snapshots) or any(current[path]['text'] != item['text']
                or current[path]['canonical_path'] != item['canonical_path'] for path,item in snapshots.items())):
            raise ValueError('Owning sources changed during the correction review. Generate a fresh preview.')

    def attach(self, proposal_id, snapshots, plans, lock):
        """Add canonical mirrors and metadata to the same guarded transaction."""
        with lock:
            plan = plans[proposal_id]
            plan['guarded'] = True
            plan['guards'] = {str(self.inventory_path):self.inventory_text}
            # A change to any governing passage invalidates the reviewed plan.
            for path, item in snapshots.items():
                plan['guards'][path] = item['text']
                if item['canonical_path']:
                    plan['guards'][item['canonical_path']] = item['canonical_text']
            inventory = copy.deepcopy(self.inventory)
            extra = []
            for edit in plan['edits']:
                source = snapshots[edit['path']]
                if source.get('local_only'):
                    record = next(row for row in inventory['local_files'] if row['source'] == source['record']['source'])
                    record['sha256'] = digest(edit['updated'])
                    continue
                canonical = self.packaged(source['record'], edit['updated'])
                extra.append({'path':source['canonical_path'], 'original':source['canonical_text'],
                              'updated':canonical, 'mirror':True})
                record = next(row for row in inventory['files'] if row['destination'] == source['record']['destination'])
                record['sha256'] = digest(canonical)
            if plan['edits']:
                extra.append({'path':str(self.inventory_path), 'original':self.inventory_text,
                              'updated':json.dumps(inventory, indent=2, ensure_ascii=False) + '\n', 'mirror':True})
            plan['edits'].extend(extra)
            plan['inventory_path'] = str(self.inventory_path)
            plan['owning_sources'] = list(snapshots)
            plan['owning_records'] = {path:copy.deepcopy(item['record']) for path,item in snapshots.items()}
            plan['company_scope'] = any(item.get('company_scope') for item in snapshots.values())
            plan['affected_routes'] = sorted({item['route'] for item in snapshots.values()
                                             if item['route'] in ROUTES}) if plan['company_scope'] else [plan.get('route')]

    def refresh_unrelated_inventory(self, proposal_id, plans, lock):
        """Retain unrelated saves without relaxing any reviewed source guard.

        The inventory is shared across workflows. Rebuild only its hash update
        when every reviewed owner, record and passage is still exactly current.
        This never replans, retries a write, or accepts a changed governing rule.
        """
        with lock:
            plan = plans.get(proposal_id)
            if not plan or not plan.get('owning_records'):
                return
            inventory_path = str(self.inventory_path)
            if plan.get('guards', {}).get(inventory_path) == self.inventory_text:
                return
            current = self.company_snapshot(plan['route']) if plan.get('company_scope') else self.snapshot(plan['route'])
            if set(current) != set(plan['owning_sources']) or any(
                    item['record'] != plan['owning_records'].get(path)
                    or item['text'] != plan['guards'].get(path)
                    or (item['canonical_path'] and item['canonical_text'] != plan['guards'].get(item['canonical_path']))
                    for path,item in current.items()):
                raise ValueError('Reviewed owning sources changed. Review the correction again; nothing was saved.')
            inventory = copy.deepcopy(self.inventory)
            for edit in plan['edits']:
                if edit.get('mirror'):
                    continue
                item = current[edit['path']]
                group = 'local_files' if item.get('local_only') else 'files'
                records = [row for row in inventory.get(group, []) if row['source'] == item['record']['source']]
                if len(records) != 1:
                    raise ValueError('Source ownership is ambiguous. Nothing was saved.')
                records[0]['sha256'] = digest(edit['updated'] if item.get('local_only') else self.packaged(item['record'],edit['updated']))
            edits = [edit for edit in plan['edits'] if edit['path'] == inventory_path]
            if len(edits) != 1:
                raise ValueError('The reviewed inventory update is incomplete. Nothing was saved.')
            edits[0].update(original=self.inventory_text, updated=json.dumps(inventory,indent=2,ensure_ascii=False)+'\n')
            plan['guards'][inventory_path] = self.inventory_text

    def reconcile_observed(self, route, snapshots, after, backup_root):
        """Verify and mirror native Codex edits; never choose their rule content."""
        import corrections
        changed = {path:after[path]['text'] for path in snapshots if path in after
                   and snapshots[path]['text'] != after[path]['text']}
        if not changed:
            return None
        # Reload metadata so an unrelated workflow's completed update is retained.
        latest = SourceCatalog(self.repository, self.home,
            [{'id':key, 'source':str(value)} for key,value in self.registry.items()])
        inventory = copy.deepcopy(latest.inventory)
        guards = {str(latest.inventory_path):latest.inventory_text}
        edits = []
        for path, updated in changed.items():
            before = snapshots[path]
            record = next((row for row in inventory['files'] if row['source'] == before['record']['source']), None)
            if (not record or record['destination'] != before['record']['destination']
                    or record.get('transformation') != before['record'].get('transformation')):
                raise ValueError('Source ownership changed during the request. Reconcile before confirming its save.')
            corrections.validate_source_update(path, before['text'], updated, snapshots)
            packaged = self.packaged(record, updated)
            canonical_path = self.repository / record['destination']
            canonical = read_regular(canonical_path, self.repository)
            if canonical not in {before['canonical_text'], packaged} or record['sha256'] not in {
                    before['record']['sha256'], digest(canonical)}:
                raise ValueError(f'Conflicting canonical source; native change needs reconciliation: {canonical_path}')
            guards[path] = updated
            guards[str(canonical_path)] = canonical
            edits.extend([{'path':path, 'original':updated, 'updated':updated,
                           'backup_original':before['text']},
                          {'path':str(canonical_path), 'original':canonical, 'updated':packaged, 'mirror':True}])
            record['sha256'] = digest(packaged)
        edits.append({'path':str(latest.inventory_path), 'original':latest.inventory_text,
                      'updated':json.dumps(inventory, indent=2, ensure_ascii=False) + '\n', 'mirror':True})
        proposal = uuid.uuid4().hex
        with corrections.LOCK:
            corrections.PROPOSALS[proposal] = {'created':time.monotonic(), 'edits':edits,
                'guards':guards, 'guarded':True, 'route':route}
        return corrections.apply_proposal(proposal, backup_root)
