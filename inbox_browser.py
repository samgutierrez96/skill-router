"""Local inbox choices. No provider connections or customer operations."""
import json
import os
from pathlib import Path
import re
from statistics import median
import tempfile
import uuid

import tool_receipts


def approved_worker(project):
    """A manual trial profile is NOT automatic-read approval."""
    if os.environ.get('SKILL_ROUTER_CODEX_TRANSPORT', 'app-server') != 'app-server':
        return None

    def read(path):
        path = Path(path).expanduser()
        if not path.is_file() or path.is_symlink() or path.stat().st_mode & 0o077:
            raise ValueError()
        return json.loads(path.read_text())

    try:
        profile = read(Path.home()/'.codex/browser-projects/zendesk.json')
        if (profile['enabled'] is not True or profile['ownerRoute'] != 'zendesk'
                or profile['backend'] != 'gumloop'
                or Path(profile['projectRoot']).expanduser().resolve() != project.resolve()
                or Path(profile['routerRoot']).expanduser().resolve() != Path(__file__).resolve().parent):
            return None
        deployment = read(profile['deploymentFile'])
        if (deployment['enabled'] is True and deployment['workerContract']['automaticInboxDrafts'] is True
                and re.fullmatch('[0-9a-f]{64}', deployment['promptSha256'])):
            return deployment['promptSha256']
    except (KeyError, ValueError, OSError, TypeError):
        pass
    return None


def measure(result, choice, elapsed_ms):
    receipt = tool_receipts.sanitize(result.get('tool_receipts')) or {}
    calls = [c for c in receipt.get('calls',[]) if c['kind']=='mcp' and (
        c.get('server') == 'browser-mcp' or c.get('server') == 'zendesk_gumloop'
        and c['tool'] in ('read_browser','wait_browser'))]
    expected = 'zendesk_gumloop' if choice['provider']=='gumloop' else 'browser-mcp'
    observed = bool(calls) and not receipt.get('truncated') and all(c['server']==expected for c in calls)
    blocked = bool(result.get('blockers') or result.get('needs_input') or receipt.get('gumloop_blocked')
                   or any(c['outcome']!='completed' for c in calls))
    drafted = result.get('status')=='finished' and result.get('reply_check_draft') is True
    return dict(mode=choice['mode'], provider=choice['provider'], group=choice['group'],
                cohort=choice['cohort'], sample=uuid.uuid4().hex, observed=observed,
                drafted=drafted, blocked=blocked, elapsed_ms=elapsed_ms,
                credits=receipt.get('gumloop_credits') if observed and expected=='zendesk_gumloop' else None)


def summarize(rows, scores):
    summaries = []
    for group in ('initial','followup'):
        for provider in ('agent360','gumloop'):
            subset = [row for row in rows if row['group']==group and row['provider']==provider]
            if not subset:
                continue
            used = [row for row in subset if row['observed']]
            good = [row for row in used if row['drafted'] and not row['blocked']]
            graded = [scores[row['sample']] for row in used if row['sample'] in scores]
            costs = [row['credits'] for row in used if row['credits'] is not None]
            summaries.append(dict(group=group, provider=provider, assigned=len(subset), observed=len(used),
                completed=len(good), median_ms=median(row['elapsed_ms'] for row in good) if good else None,
                reviewed=len(graded), accurate=graded.count('accurate'),
                credits=sum(costs) if costs else None, known_costs=len(costs)))
    return summaries


class InboxMode:
    """Read and update under TicketChats.lock. One local service owns the file."""
    def __init__(self, root, project):
        self.path = root / 'inbox-browser.json'
        self.project = project

    def load(self):
        if not self.path.exists():
            return dict(mode='agent360', revision='initial', cohort=None, scores={})
        data = json.loads(self.path.read_text())
        if not isinstance(data,dict) or data.get('mode') not in ('agent360','gumloop','experiment'):
            raise ValueError('Invalid inbox browser setting. Review it before drafting.')
        return data

    def save(self, data):
        self.path.parent.mkdir(exist_ok=True,parents=True,mode=0o700)
        with tempfile.NamedTemporaryFile('w',dir=self.path.parent,delete=False) as temp:
            json.dump(data,temp)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp.name,self.path)

    def choose(self, item, items):
        data = self.load()
        mode = data['mode']
        if mode == 'agent360':
            return None
        worker = approved_worker(self.project)
        if not worker or worker != data.get('worker'):
            raise ValueError('Automatic Gumloop access changed. Review the inbox browser setting. No draft started.')
        old = item.get('browser_assignment') or {}
        if old.get('revision') == data['revision']:
            return old
        slot = 0
        if mode == 'experiment':
            # Assign together with the existing persisted, deduplicated draft claim.
            slot = 1 + max((a['slot'] for row in items.values()
                            if (a := row.get('browser_assignment',{})).get('revision')==data['revision']),default=-1)
        return dict(mode=mode,revision=data['revision'],cohort=data['cohort'],slot=slot,
                    provider='gumloop' if mode=='gumloop' or slot%2 else 'agent360',worker=worker)

    def update(self, chats, payload):
        if not isinstance(payload,dict):
            raise ValueError('Invalid inbox preference.')
        with chats.lock:
            data = self.load()
            worker = approved_worker(self.project)
            if set(payload)=={'mode','revision'}:
                mode = payload['mode']
                if mode not in ('agent360','gumloop','experiment') or payload['revision'] != data['revision']:
                    raise ValueError('The inbox setting changed. Reopen the inbox and choose again.')
                if mode!='agent360' and not worker:
                    raise ValueError('This Gumloop deployment permits manual checks only.')
                if mode!=data['mode'] or mode!='agent360' and worker!=data.get('worker'):
                    data.update(mode=mode,revision=uuid.uuid4().hex,worker=worker if mode!='agent360' else None)
                    if mode=='experiment':
                        data.update(cohort=data['revision'],scores={})
                    self.save(data)
            elif set(payload)=={'sample','score'}:
                sample, score = payload['sample'], payload['score']
                if not isinstance(sample,str) or score not in ('accurate','needs_correction','unrated'):
                    raise ValueError('Invalid draft review.')
                if not any(row['sample']==sample and row['drafted'] and row['observed']
                           for row in self.rows(chats,data)):
                    raise ValueError('This sample is no longer part of the latest experiment.')
                if score=='unrated':
                    data['scores'].pop(sample,None)
                else:
                    data['scores'][sample]=score
                self.save(data)
            elif payload != {'action':'status'}:
                raise ValueError('Invalid inbox preference.')
            rows = list(self.rows(chats,data))
            return dict(status='finished',mode=data['mode'], revision=data['revision'],available=bool(worker),
                        paused=data['mode']!='agent360' and (not worker or data.get('worker')!=worker),
                        summary=summarize(rows,data['scores']),scores=data['scores'],cohort=data['cohort'])

    @staticmethod
    def rows(chats, data):
        if not data.get('cohort'):
            return
        for item in chats.items.values():
            for req in item['requests'].values():
                row = (req.get('response') or {}).get('inbox_browser')
                if row and row['mode']=='experiment' and row['cohort']==data['cohort']:
                    yield row
