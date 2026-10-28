"""Durable, provider-neutral conversations keyed by Zendesk ticket number."""
import copy
import hashlib
import json
import os
import re
import tempfile
import threading
import time
from pathlib import Path


def ticket_number(text):
    text = str(text).strip()
    numbers = set(re.findall(r'(?:\b(?:ticket|case)\s*(?:number|id)?\s*[:=#]?\s*|#|/tickets/)(\d{5,15})\b', text, re.I))
    if re.fullmatch(r'\d{5,9}[.!?\s]*', text):
        numbers.add(re.match(r'\d+', text).group())
    if len(numbers) > 1:
        raise ValueError('Open one ticket at a time. Each ticket has its own chat.')
    return next(iter(numbers), None)


class TicketChats:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.RLock()
        self.items = {}
        if self.path.exists():
            self.items = json.loads(self.path.read_text())
            for item in self.items.values():
                if item.get('running'):
                    item['running'] = False
                    item['interrupted'] = True
            self._save()

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix='.tickets-')
        try:
            with os.fdopen(fd, 'w') as out:
                json.dump(self.items, out, ensure_ascii=False)
                out.flush()
                os.fsync(out.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _public(self, item, history=True):
        fields = ('ticket_id', 'updated', 'running', 'interrupted')
        result = {key: item.get(key) for key in fields}
        result['turn_count'] = len(item['turns'])
        result['context_version'] = self._context_version(item)
        result['instruction_mode'] = item.get('instruction_mode')
        result['has_session'] = bool(item.get('session_id'))
        if history:
            result['turns'] = copy.deepcopy(item['turns'])
        return result

    def list(self):
        with self.lock:
            return [self._public(item, False) for item in sorted(self.items.values(), key=lambda x: x['updated'], reverse=True)]

    def history(self):
        with self.lock:
            return [self._public(item) for item in self.items.values()]

    @staticmethod
    def _context_version(item):
        value = str(item.get('session_id')) + ':' + str(len(item['turns'])) + ':' + str(item.get('updated'))
        return hashlib.sha256(value.encode()).hexdigest()[:20]

    def clean_session(self, number, expected_version, outcomes_verified=False):
        if outcomes_verified is not True:
            raise ValueError('Verify prior action outcomes before starting a clean draft.')
        with self.lock:
            if number not in self.items:
                raise ValueError('Open the saved ticket first.')
            item = self.items[number]
            if item['running'] or expected_version != self._context_version(item):
                raise ValueError('This chat changed or is still working. Reopen it before starting a clean draft.')
            item.setdefault('archived_sessions', []).append({
                'session_id':item.get('session_id'), 'instruction_mode':item.get('instruction_mode'),
                'source_revision':item.get('source_revision'), 'ended_at':time.time(),
                'turn_count':len(item['turns'])})
            item.update(session_id=None, instruction_mode=None, source_revision=None,
                        interrupted=False, updated=time.time())
            self._save()
            return self._public(item)

    def open(self, number):
        if not isinstance(number, str) or not re.fullmatch(r'\d{5,15}', number):
            raise ValueError('Enter a Zendesk ticket number (5–15 digits).')
        with self.lock:
            if number not in self.items:
                self.items[number] = dict(ticket_id=number, updated=time.time(), running=False,
                                          interrupted=False, session_id=None, turns=[], requests={})
                self._save()
            return self._public(self.items[number])

    def execute(self, number, query, runner, *, request_id, metadata=None, instruction_mode=None, source_revision=None):
        if not isinstance(request_id, str) or not 0 < len(request_id) <= 100:
            raise ValueError('Submit from the updated Skill Router page.')
        other = ticket_number(query)
        if other and other != number:
            raise ValueError('This message names another ticket. Open that ticket separately.')
        with self.lock:
            self.open(number)
            item = self.items[number]
            previous = item['requests'].get(request_id)
            if previous:
                if previous['query'] != query or previous.get('metadata', {}) != (metadata or {}):
                    raise ValueError('This request ID belongs to a different message.')
                return copy.deepcopy(previous.get('response') or {'status':'error', 'message':'This request was already submitted. Check this ticket before continuing.'})
            if metadata and metadata.get('correction_requested') and not item.get('session_id'):
                raise ValueError('Open the existing ticket draft before correcting it.')
            if item['running']:
                raise ValueError('This ticket is still working. No second request started.')
            if item.get('session_id') and instruction_mode and (
                    item.get('instruction_mode') != instruction_mode or item.get('source_revision') != source_revision):
                return {'status':'needs_input', 'needs_input':True, 'needs_clean_session':True,
                        'ticket_id':number, 'ticket_chat':self._public(item), 'turn_submitted':False,
                        'message':'This saved conversation contains earlier Router instructions or an older project revision. Start a clean draft to use only the current Codex project. Previous history and action records will be preserved.'}
            if item['interrupted'] and not item['session_id']:
                raise ValueError('This ticket was interrupted before its conversation was saved. Verify its latest state in Zendesk before continuing in the Zendesk project.')
            item['running'] = True
            item['requests'][request_id] = {'query':query, 'metadata':metadata or {}}
            item['turns'].append({'role':'user', 'text':query, 'at':time.time()})
            self._save()
            session = item['session_id']
        try:
            result = dict(runner(query, session))
            session_id = result.pop('session_id', None)
            result.pop('trace', None)
            result.pop('thread_id', None)
            if session and session_id and session_id != session:
                result = {'status':'error', 'message':'The saved conversation could not be resumed. No fresh conversation was accepted.'}
                session_id = session
        except Exception:
            session_id = session
            result = {'status':'error', 'message':'Ticket interrupted. Verify its latest state before continuing; do not repeat any completed action.'}
        with self.lock:
            item['session_id'] = session_id or session
            if instruction_mode and (session_id or result.get('turn_submitted')):
                item.update(instruction_mode=instruction_mode, source_revision=source_revision)
            item['running'] = False
            item['interrupted'] = result.get('status') not in {'finished', 'cancelled', 'needs_input'}
            item['updated'] = time.time()
            item['turns'].append({'role':'assistant', 'text':result.get('result') or result.get('message', ''),
                                  'status':result.get('status'), 'correction_save':result.get('correction_save'), 'at':time.time()})
            result['ticket_id'] = number
            item['requests'][request_id]['response'] = copy.deepcopy(result)
            self._save()
            result['ticket_chat'] = self._public(item)
            return result
