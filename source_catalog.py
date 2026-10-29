"""Provenance-only source ownership and local distribution reconciliation.

Workflow rules live in the files named by the existing agent-skills inventory,
never in this adapter. Unknown ownership or divergent copies fail closed.
"""
import copy
import hashlib
import json
import time
import uuid
from pathlib import Path

ROUTES = {'zendesk': 'zendesk-record-retrieval', 'xa-notes': 'xa-notes',
          'xa-quick-slack': 'xa-quick-slack', 'xa-admin-account-merge': 'xa-admin-account-merge',
          'agent-verification': 'agent-verification'}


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
        if route not in ROUTES or route not in self.registry:
            raise ValueError('Choose a supported workflow for this source correction.')
        package = ROUTES[route]
        result = {}
        for record in self.inventory['files']:
            dest = record['destination']
            if not (dest.startswith(f'skills/{package}/') or dest.startswith(f'adapters/codex/{package}/')):
                continue
            # Discovery pointers are not owning business-rule sources.
            if dest.endswith('/skill-loader.md'):
                continue
            source = self.home / record['source']
            if source.suffix not in {'.md', '.json', '.yaml', '.yml', '.toml'}:
                continue
            destination = self.repository / dest
            text = read_regular(source, self.home)
            canonical = read_regular(destination, self.repository)
            if canonical != self.packaged(record, text):
                raise ValueError(f'Conflicting active and canonical copies. Reconcile before saving: {source} and {destination}')
            if digest(canonical) != record['sha256']:
                raise ValueError(f'Canonical inventory hash is stale. Reconcile before saving: {destination}')
            if str(source) in result or any(item['canonical_path'] == str(destination) for item in result.values()):
                raise ValueError('Ambiguous duplicate ownership in the source inventory. Nothing can be saved.')
            result[str(source)] = {'route':route, 'relative':record['source'], 'text':text,
                'canonical_path':str(destination), 'canonical_text':canonical, 'record':copy.deepcopy(record)}
        if str(self.registry[route]) not in result:
            raise ValueError('Registry source and canonical ownership inventory disagree. No correction was saved.')
        return result

    def assert_unchanged(self, route, snapshots):
        current = SourceCatalog(self.repository, self.home,
            [{'id':key,'source':str(value)} for key,value in self.registry.items()]).snapshot(route)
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
                plan['guards'][item['canonical_path']] = item['canonical_text']
            inventory = copy.deepcopy(self.inventory)
            extra = []
            for edit in plan['edits']:
                source = snapshots[edit['path']]
                canonical = self.packaged(source['record'], edit['updated'])
                extra.append({'path':source['canonical_path'], 'original':source['canonical_text'],
                              'updated':canonical, 'mirror':True})
                record = next(row for row in inventory['files'] if row['destination'] == source['record']['destination'])
                record['sha256'] = digest(canonical)
            if extra:
                extra.append({'path':str(self.inventory_path), 'original':self.inventory_text,
                              'updated':json.dumps(inventory, indent=2, ensure_ascii=False) + '\n', 'mirror':True})
            plan['edits'].extend(extra)
            plan['inventory_path'] = str(self.inventory_path)
            plan['owning_sources'] = list(snapshots)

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
