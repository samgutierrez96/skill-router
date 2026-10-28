"""One warm XA notes conversation, with explicit boundaries between caller cases.

Only handles, revisions and action state are persisted. Notes, credentials and
connector payloads remain in Codex's own conversation storage.
"""
import json
import os
from pathlib import Path
import threading
import uuid


class NotesChat:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.Lock()
        self.responses = {}
        self.verified = False
        self.state = {}
        if self.path.exists():
            try:
                self.state = json.loads(self.path.read_text())
                if self.state.get('running'):
                    self.state.update(running=False, attention=True)
            except (ValueError, OSError):
                # Never silently replace an unreadable conversation/action state.
                self.state = {'attention': True, 'storage_error': True}

    def _save(self):
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        temporary = self.path.with_suffix('.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as handle:
            json.dump(self.state, handle)
        temporary.replace(self.path)

    def public(self, revision=None):
        s = self.state
        return {'id': s.get('id'), 'call_id': s.get('call_id'),
                'call_count': s.get('call_count', 0), 'running': s.get('running', False),
                'ready': bool(self.verified and s.get('thread_id')),
                'needs_input': s.get('needs_input', False),
                'attention': s.get('attention', False),
                'instructions_changed': bool(s.get('revision') and revision and s['revision'] != revision)}

    @staticmethod
    def error(message):
        return {'status': 'error', 'message': message}

    def prepare(self, revision, runner, *, reset=False, expected_id=None):
        if not self.lock.acquire(blocking=False):
            return self.error('The XA notes chat is working. Wait for the current turn.')
        try:
            s = self.state
            if s.get('storage_error'):
                return self.error('The saved XA notes chat could not be read. Recover its state before starting another chat.')
            if reset and expected_id != s.get('id'):
                return self.error('The XA notes chat changed in another tab. Reconnect first.')
            changed = bool(s.get('revision') and s['revision'] != revision)
            if (reset or changed) and (s.get('needs_input') or s.get('attention')):
                return self.error('Resolve or verify the current call before replacing its XA notes chat.')
            if reset or changed or not s.get('id'):
                self.state = s = {'id': uuid.uuid4().hex, 'revision': revision,
                                 'call_count': 0, 'requests': []}
                self.verified = False
            if self.verified:
                return {'status': 'finished', 'result': 'Ready when you are.', 'notes_chat': self.public(revision)}
            s['running'] = True
            self._save()
            try:
                result = runner(s.get('thread_id'))
            except Exception:
                result = self.error('Could not prepare the XA notes chat. No caller request was submitted.')
            s['running'] = False
            if result.get('thread_id'):
                s['thread_id'] = result['thread_id']
            self.verified = bool(result.get('status') == 'finished' and s.get('thread_id')
                                 and result.get('result', '').strip() == 'Ready when you are.')
            if not self.verified and result.get('status') == 'finished':
                result = self.error('The XA notes warm-up did not complete its Ready response.')
            self._save()
            return {**{k: v for k, v in result.items() if k != 'thread_id'}, 'notes_chat': self.public(revision)}
        finally:
            self.lock.release()

    def execute(self, query, revision, runner, *, chat_id, call_id, action, request_id, post_requested, verification_only=False):
        if not self.lock.acquire(blocking=False):
            return self.error('The XA notes chat is working. No second turn started.')
        try:
            s = self.state
            if not isinstance(request_id, str) or not request_id or len(request_id) > 100:
                return self.error('Submit this note from the updated Skill Router page.')
            # Include content in the in-memory dedup scope, but never persist it.
            scope = (query, chat_id, call_id, action, verification_only)
            if request_id in self.responses:
                old_scope, response = self.responses[request_id]
                return response if scope == old_scope else self.error('This request ID belongs to another note.')
            if request_id in s.get('requests', []):
                return self.error('This request was already submitted. Check its existing outcome before retrying.')
            if not s.get('thread_id') or chat_id != s.get('id'):
                return self.error('Reconnect to the current XA notes chat before submitting this call.')
            if call_id != s.get('call_id'):
                return self.error('The active call changed in another tab. Reconnect before continuing.')
            if action not in {'new_call', 'follow_up'}:
                return self.error('Choose New call or Follow-up.')
            if action == 'new_call':
                if s.get('needs_input') or s.get('attention'):
                    return self.error('Resolve or verify the current call before starting another call.')
                if s.get('revision') != revision or not self.verified:
                    return self.error('Prepare the XA notes chat with current instructions first.')
                s.update(call_id=uuid.uuid4().hex, call_count=s.get('call_count', 0) + 1,
                         post_requested=bool(post_requested), needs_input=False, attention=False)
            elif not s.get('call_id'):
                return self.error('Start a new call before sending a follow-up.')
            else:
                # Latest explicit draft-only/cancellation overrides earlier intent.
                if not verification_only:
                    s['post_requested'] = bool(post_requested) if post_requested is not None else s.get('post_requested', False)
            s['running'] = True
            s['requests'] = (s.get('requests', []) + [request_id])[-500:]
            self._save()  # Commit intent before a tool could change an external record.
            turn_post_requested = s.get('post_requested', False)
            try:
                result = dict(runner(query, s['thread_id'], action, False if verification_only else s.get('post_requested', False), s['call_id']))
                if result.get('thread_id') != s['thread_id']:
                    result = self.error('The XA thread changed unexpectedly. Verify the current call before continuing.')
            except Exception:
                result = self.error('The XA call was interrupted. Verify its outcome before continuing.')
            s.update(running=False, needs_input=bool(result.get('needs_input')),
                     attention=result.get('status') != 'finished')
            if result.get('status') == 'finished' and not result.get('needs_input') and not verification_only:
                s['post_requested'] = False
            self._save()
            response = {**{k: v for k, v in result.items() if k != 'thread_id'},
                        'task_post_requested': turn_post_requested,
                        'notes_chat': self.public(revision)}
            self.responses[request_id] = (scope, response)
            if len(self.responses) > 100:
                del self.responses[next(iter(self.responses))]
            return response
        finally:
            self.lock.release()
