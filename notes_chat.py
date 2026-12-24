"""Durable XA caller lanes, with optional warm-session reuse for new calls.

Only handles, revisions and action state are persisted. Notes, credentials and
connector payloads remain in Codex's own conversation storage. Explicit saved
continuations detach archived callers without replacing a different active call.
"""
import copy
import hashlib
import json
import os
from pathlib import Path
import threading
import uuid


LATENCY_CONTEXT_TOKENS = 100000
WORKFLOW_REASONING_EFFORT = 'low'


class RetiredCall(ValueError):
    """A warm session has advanced; its old caller needs isolated recovery."""


SAVED_OWNER_ERROR = 'The saved-call session owner could not be verified. No state was overwritten.'


class NotesChat:
    def __init__(self, path, *, _registry=None):
        self.path = Path(path)
        self.lock = threading.Lock()
        self.responses = {}
        self.verified = False
        self.state = {}
        self._registry = _registry if _registry is not None else self
        self.sessions_lock = _registry.sessions_lock if _registry is not None else threading.RLock()
        self.sessions = _registry.sessions if _registry is not None else {}
        if self.path.exists():
            try:
                self.state = json.loads(self.path.read_text())
                if not isinstance(self.state, dict):
                    raise ValueError('Invalid saved notes state')
                if self.state.get('running'):
                    self.state.update(running=False, attention=True)
            except (ValueError, OSError):
                # Never silently replace an unreadable conversation/action state.
                self.state = {'attention': True, 'storage_error': True}

    def for_session(self, chat_id=None, *, call_id=None, required=True):
        """Resolve an exact retained session without replacing another caller."""
        if not chat_id:
            return self
        with self.sessions_lock:
            root = self._registry
            directory = root.path.with_suffix('')
            for path in directory.glob('*.json') if directory.exists() else []:
                if path.stem not in root.sessions:
                    root.sessions[path.stem] = NotesChat(path, _registry=root)
            lanes = [root, *root.sessions.values()]
            active = [lane for lane in lanes if lane.state.get('id') == chat_id
                      and (call_id is None or lane.state.get('call_id') == call_id)]
            if call_id is None:
                # A recovered old caller has its own runtime, but retains the
                # original public binding. Unscoped warm-up still selects the
                # original session; action paths must supply both handles.
                primary = [lane for lane in active if not lane.state.get('shared_call_recovery')]
                active = primary or active
            if len(active) > 1:
                raise ValueError('The saved notes session has conflicting owners. No caller was changed.')
            if active:
                return active[0]
            archived = [lane for lane in lanes if any(item.get('id') == chat_id
                        and (call_id is None or item.get('call_id') == call_id)
                        for item in lane.state.get('archived_sessions', []))]
            if len(archived) > 1:
                raise ValueError('The saved notes session has conflicting archives. No caller was changed.')
            if archived:
                return archived[0]
        if required:
            raise ValueError('This saved notes session could not be found. No caller was changed.')
        return self  # Source-only receipts still check exact identity before touching state.

    def for_call(self, chat_id, call_id):
        """Give an explicitly continued archived caller its own durable lane.

        The short registry/persistence lease never acquires another caller's
        execution lock. Commit the child first; a crash can leave a historical
        duplicate archive, but exact active-child resolution remains authoritative.
        No model turn, identity decision or external action happens here.
        """
        if not all(isinstance(value, str) and value and len(value) <= 200 for value in (chat_id, call_id)):
            raise ValueError('Reopen the intended saved call before continuing.')
        with self.sessions_lock:
            root = self._registry
            owner = root.for_session(chat_id, call_id=call_id, required=False)
            if owner.state.get('id') != chat_id and not any(
                    item.get('id') == chat_id and item.get('call_id') == call_id
                    for item in owner.state.get('archived_sessions', [])):
                owner = root.for_session(chat_id)
            if owner.state.get('id') == chat_id:
                if owner.state.get('call_id') != call_id:
                    raise RetiredCall('This notes session has moved to another caller. The saved call needs its own recovery session.')
                return owner
            matches = [item for item in owner.state.get('archived_sessions', [])
                       if (item.get('id'),item.get('call_id')) == (chat_id,call_id)]
            if not matches:
                raise RetiredCall('This saved warm session has advanced. The caller needs its own recovery session.')
            if len(matches) != 1 or not matches[0].get('thread_id') or matches[0].get('running'):
                raise ValueError('This saved call cannot be resumed. No new call was started.')
            previous = matches[0]
            if any(lane.state.get('thread_id') == previous['thread_id']
                   for lane in [root,*root.sessions.values()]):
                raise ValueError('The saved runtime belongs to another active caller. Verify its context before continuing.')
            digest = hashlib.sha256((chat_id+'\0'+call_id).encode()).hexdigest()
            key = 'saved-' + digest
            path = root.path.with_suffix('') / (key+'.json')
            # A previously detached lane could itself rotate to a newer
            # caller. Only the proven owner of this exact archive may detach
            # into the second slot. Never replace or reuse the newer caller.
            if (root.sessions.get(key) is owner and owner.path == path
                    and owner.state.get('id') and owner.state.get('call_id')
                    and owner.state['call_id'] != call_id and not owner.state.get('storage_error')
                    and path.is_file() and not path.is_symlink()):
                key = 'restored-' + digest
                path = path.with_name(key+'.json')
            if key in root.sessions or path.exists():
                raise ValueError(SAVED_OWNER_ERROR)
            lane = NotesChat(path, _registry=root)
            lane.state = copy.deepcopy(self._archive(previous))
            lane.state['requests'] = list(dict.fromkeys([*previous.get('requests', []), *owner.state.get('requests', [])]))
            lane.responses = {key:value for key,value in owner.responses.items() if key in lane.state['requests']}
            lane._save(durable=True)
            root.sessions[key] = lane
            owner.state['archived_sessions'] = [item for item in owner.state.get('archived_sessions', []) if item is not previous]
            owner._save(durable=True)
            return lane

    def recover_call(self, chat_id, call_id, revision, *, requests, post_requested, receipts):
        """Create only an isolated runtime handle from server-verified history.

        No shared native thread is reused and no note/context text is persisted.
        The server supplies frozen original history on the first explicit turn.
        """
        with self.sessions_lock:
            root = self._registry
            try:
                return root.for_call(chat_id, call_id)
            except RetiredCall:
                pass
            key = 'recovered-' + hashlib.sha256((chat_id+'\0'+call_id).encode()).hexdigest()
            path = root.path.with_suffix('') / (key+'.json')
            if key in root.sessions or path.exists():
                raise ValueError('The saved-call recovery owner could not be verified. Nothing was overwritten.')
            lane = NotesChat(path, _registry=root)
            lane.state = dict(id=chat_id, call_id=call_id, revision=revision,
                shared_call_recovery=True, deferred_start=True, requests=list(requests),
                post_requested=bool(post_requested), post_receipts=copy.deepcopy(receipts),
                call_count=1, attention=True, needs_input=False)
            lane._save(durable=True)
            root.sessions[key] = lane
            return lane

    def dedicated_call(self):
        """A detached or recovered caller is never a reusable warm session."""
        return self is not self._registry and self.path.stem.startswith(('saved-', 'restored-', 'recovered-'))

    def independent_session(self, revision, request_id):
        """One durable, deduplicated lane per explicit concurrent new request."""
        root = self._registry
        key = hashlib.sha256(request_id.encode()).hexdigest()
        with self.sessions_lock:
            if key not in root.sessions:
                session = NotesChat(root.path.with_suffix('') / (key + '.json'), _registry=root)
                if not session.state:
                    session.state = {'id':uuid.uuid4().hex, 'revision':revision,
                                     'rotation_reason':'concurrent_call', 'requests':[], 'call_count':0}
                    session._save()
                root.sessions[key] = session
            return root.sessions[key]

    def _save(self, *, durable=False):
        with self.sessions_lock:
            self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            temporary = self.path.with_suffix('.tmp')
            fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
            with os.fdopen(fd, 'w') as handle:
                json.dump(self.state, handle)
                if durable:
                    handle.flush()
                    os.fsync(handle.fileno())
            temporary.replace(self.path)
            if durable:
                directory = os.open(self.path.parent, os.O_RDONLY)
                try:
                    os.fsync(directory)
                finally:
                    os.close(directory)

    def context_status(self):
        s = self.state
        tokens, window = s.get('context_tokens'), s.get('context_window')
        # Capacity is not a latency budget. Rotate only between settled callers,
        # well before a million-token model would force compaction.
        limit = min(int(window * .8), LATENCY_CONTEXT_TOKENS) if window else LATENCY_CONTEXT_TOKENS
        due = bool(tokens is not None and tokens >= limit)
        # No measured context is not an empty context. Bound unmeasured reuse.
        measured_at = s.get('usage_call_count', 0)
        if s.get('call_count', 0) - measured_at >= 40:
            due = True
        return {'tokens': tokens, 'window': window, 'limit': limit,
                'percent': round(tokens / window * 100) if tokens is not None and window else None,
                'rotation_due': due}

    def remember_usage(self, result):
        usage = result.get('usage')
        if not isinstance(usage, dict):
            return
        # App-server reports current context in last, cumulative billing in total.
        last = usage.get('last', {})
        tokens = last.get('totalTokens') if isinstance(last, dict) else None
        if isinstance(tokens, int) and not isinstance(tokens, bool) and tokens >= 0:
            self.state['context_tokens'] = tokens
            self.state['usage_call_count'] = self.state.get('call_count', 0)
        window = usage.get('modelContextWindow')
        if isinstance(window, int) and not isinstance(window, bool) and window > 0:
            self.state['context_window'] = window

    def public(self, revision=None):
        s = self.state
        return {'id': s.get('id'), 'call_id': s.get('call_id'),
                'rotation_reason': s.get('rotation_reason'),
                'context': self.context_status(), 'rotation_due': self.context_status()['rotation_due'] or bool(s.get('shared_call_recovery')),
                'call_count': s.get('call_count', 0), 'running': s.get('running', False),
                'ready': bool(self.verified and s.get('thread_id')),
                'needs_input': s.get('needs_input', False),
                'attention': s.get('attention', False),
                'instructions_changed': bool(s.get('revision') and revision and s['revision'] != revision)}

    @staticmethod
    def error(message):
        return {'status': 'error', 'message': message}

    @staticmethod
    def _archive(state):
        # Keep action state and handles, not just the visible conversation.
        return {key: value for key, value in state.items() if key != 'archived_sessions'}

    def restore(self, chat_id, call_id):
        """Reconnect an explicitly selected saved caller without replaying work."""
        if not self.lock.acquire(blocking=False):
            raise ValueError('The XA notes chat is working. Wait before reopening a saved call.')
        try:
            s = self.state
            if s.get('storage_error') or s.get('running'):
                raise ValueError('The current XA notes chat cannot be replaced while it needs recovery or is running.')
            archived = list(s.get('archived_sessions', []))
            previous = next((item for item in archived
                             if item.get('id') == chat_id and item.get('call_id') == call_id
                             and chat_id and call_id and item.get('thread_id')), None)
            if previous is None:
                raise ValueError('This saved call cannot be resumed. No new call was started.')
            with self.sessions_lock:
                # Re-read inside the persistence lease; another call may have
                # detached an archive without touching this execution lock.
                archived = list(s.get('archived_sessions', []))
                if previous not in archived:
                    raise ValueError('The saved call moved to its own session. Reopen its current context.')
                archived.remove(previous)
                if s.get('id'):
                    archived.append(self._archive(s))
                requests = list(dict.fromkeys([*previous.get('requests', []), *s.get('requests', [])]))
                self.state = {**previous, 'requests': requests, 'archived_sessions': archived}
                self.verified = False
                self._save()
        finally:
            self.lock.release()

    def prepare(self, revision, runner, *, reset=False, expected_id=None, new_call=False, defer=False, separate=False):
        if not self.lock.acquire(blocking=False):
            return {'status': 'busy', 'notes_chat': self.public(revision),
                    'message': 'The XA notes chat is working. Wait for the current turn.'}
        try:
            s = self.state
            if s.get('storage_error'):
                return self.error('The saved XA notes chat could not be read. Recover its state before starting another chat.')
            if (reset or separate) and expected_id != s.get('id'):
                return self.error('The XA notes chat changed in another tab. Reconnect first.')
            if s.get('running'):
                return self.error('The XA notes chat is working. Wait for the current turn.')
            changed = bool(s.get('revision') and s['revision'] != revision)
            if changed and not (reset or new_call or separate):
                return self.error('Saved instructions changed. Start the next settled call for a fresh session, or use Reset notes session after verifying previous outcomes.')
            rotate = bool(new_call and (self.context_status()['rotation_due'] or s.get('shared_call_recovery')))
            if not separate and (reset or changed or rotate) and (s.get('needs_input') or s.get('attention')):
                return self.error('Resolve or verify the current call before replacing its XA notes chat.')
            if separate or reset or changed or rotate or not s.get('id'):
                with self.sessions_lock:
                    archived = list(s.get('archived_sessions', []))
                    if s.get('id'):
                        archived.append(self._archive(s))
                    self.state = s = {'id': uuid.uuid4().hex, 'revision': revision,
                                     'rotation_reason': 'separate_call' if separate else 'manual' if reset else 'instructions_changed' if changed else 'context_limit' if rotate else 'first_use',
                                     'call_count': 0, 'requests': list(s.get('requests', [])),
                                     'archived_sessions': archived}
                    self.verified = False
            if self.verified:
                return {'status': 'finished', 'result': 'Ready when you are.', 'notes_chat': self.public(revision)}
            if defer:
                # Caller shorthand is already available. Submit it as the first
                # native turn instead of spending a separate model turn on ready.
                if s.get('attention') or s.get('needs_input'):
                    return self.error('Resolve or verify the current call before starting another call.')
                s['deferred_start'] = True
                self._save()
                return {'status': 'finished', 'notes_chat': self.public(revision)}
            s['running'] = True
            self._save()
            try:
                result = runner(s.get('thread_id'))
            except Exception:
                result = self.error('Could not prepare the XA notes chat. No caller request was submitted.')
            s['running'] = False
            self.remember_usage(result)
            if result.get('thread_id'):
                s['thread_id'] = result['thread_id']
            if result.get('source_attachment_sha256'):
                s['source_attachment_sha256'] = result['source_attachment_sha256']
            self.verified = bool(result.get('status') == 'finished' and s.get('thread_id')
                                 and result.get('result', '').strip() == 'Ready when you are.')
            if not self.verified and result.get('status') == 'finished':
                result = self.error('The XA notes warm-up did not complete its Ready response.')
            self._save()
            return {**{k: v for k, v in result.items() if k != 'thread_id'}, 'notes_chat': self.public(revision)}
        finally:
            self.lock.release()

    @staticmethod
    def record_confirmed_note(state, call_id, receipt, *, keep_pending=False):
        """Caller-bound local evidence only; caller must hold both state locks."""
        saved = {'call_id':call_id, **receipt}
        if saved not in state.get('post_receipts', []):
            state['post_receipts'] = [*state.get('post_receipts', []), saved]
        state.update(attention=keep_pending, post_requested=False,
                     needs_input=bool(keep_pending and state.get('needs_input')))

    def confirm_recorded_post(self, chat_id, call_id, thread_id, receipt, *, resolved_correction=False,
                              expected_requests=None):
        """Reconcile a checked runtime receipt, without invoking the workflow."""
        with self.lock, self.sessions_lock:
            active = self.state
            candidates = [s for s in [active, *active.get('archived_sessions', [])]
                          if (s.get('id'), s.get('call_id'), s.get('thread_id')) == (chat_id, call_id, thread_id)]
            if len(candidates) != 1 or candidates[0].get('running'):
                raise ValueError('The saved call changed. No saved state was updated.')
            s = candidates[0]
            if expected_requests is not None and s.get('requests', []) != expected_requests:
                raise ValueError('The saved call changed during verification. No saved state was updated.')
            if s.get('needs_input') and not resolved_correction:
                raise ValueError('The call still has an unanswered question; receipt verification cannot dismiss it.')
            self.record_confirmed_note(s, call_id, receipt)
            self._save()
            if s is active:
                return self.public()
            # Verify an archived receipt without restoring it over a newer
            # caller or changing that caller's running/action state.
            return {'id':chat_id, 'call_id':call_id, 'ready':False, 'running':False,
                    'needs_input':False, 'attention':False, 'archived':True}

    def execute(self, query, revision, runner, *, chat_id, call_id, action, request_id, post_requested, verification_only=False, refresh_instructions=False):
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
            deferred = bool(s.get('deferred_start') and (action == 'new_call'
                or s.get('shared_call_recovery') and action == 'follow_up'))
            if (not s.get('thread_id') and not deferred) or chat_id != s.get('id'):
                return self.error('Reconnect to the current XA notes chat before submitting this call.')
            retained_follow_up = (action == 'follow_up' and call_id and call_id == s.get('call_id'))
            if s.get('revision') != revision and not (retained_follow_up and refresh_instructions):
                return {**self.error('This notes session uses older instructions. Verify previous action outcomes, then reset it before continuing.'),
                        'request_started': False, 'recovery_action': action,
                        'notes_chat': self.public(revision)}
            if call_id != s.get('call_id'):
                return self.error('The active call changed in another tab. Reconnect before continuing.')
            if action not in {'new_call', 'follow_up'}:
                return self.error('Choose New call or Follow-up.')
            previous = dict(s)
            if action == 'new_call':
                if s.get('needs_input') or s.get('attention'):
                    return self.error('Resolve or verify the current call before starting another call.')
                if s.get('revision') != revision or not (self.verified or deferred):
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
                original_thread = s.get('thread_id')
                result = dict(runner(query, original_thread, action, False if verification_only else s.get('post_requested', False), s['call_id']))
                if (result.get('request_started') is False and result.get('turn_submitted') is False
                        and result.get('status') != 'finished'
                        and not result.get('post_receipt') and not result.get('note_receipts')):
                    # A local preflight block cannot create an uncertain caller
                    # or lose the real diagnostic behind a missing-thread error.
                    # Keep request deduplication, but restore the prior caller.
                    requests = s['requests']
                    with self.sessions_lock:
                        self.state = {**previous, 'requests':requests,
                                      **({'archived_sessions':s['archived_sessions']} if 'archived_sessions' in s else {})}
                        self._save()
                    response = {**{k:v for k,v in result.items() if k != 'thread_id'},
                                'status':'error', 'needs_input':False,
                                'recovery_action':action, 'task_post_requested':turn_post_requested,
                                'notes_chat':self.public(revision)}
                    self.responses[request_id] = (scope, response)
                    if len(self.responses) > 100:
                        del self.responses[next(iter(self.responses))]
                    return response
                if not result.get('thread_id') or (original_thread and result.get('thread_id') != original_thread):
                    if not result.get('thread_id') and result.get('status') != 'finished' and result.get('message'):
                        result = {**result, **self.error(result['message'])}
                    else:
                        result = self.error('The XA thread changed unexpectedly. Verify the current call before continuing.')
                    # Never accept action receipts from a different conversation.
                    for key in ('post_receipt', 'note_receipts', 'hqi_receipts', 'post_status', 'post_link'):
                        result.pop(key, None)
                elif result.get('thread_id'):
                    s['thread_id'] = result['thread_id']
                    self.verified = True
                    if result.get('source_attachment_sha256'):
                        s['source_attachment_sha256'] = result['source_attachment_sha256']
                    if result.get('loaded_instruction_revision') == revision:
                        # Keep the session's original revision so the next new
                        # caller rotates, but reuse a checked same-call refresh.
                        s['loaded_instruction_revision'] = revision
            except Exception:
                result = self.error('The XA call was interrupted. Verify its outcome before continuing.')
            self.remember_usage(result)
            s.pop('deferred_start', None)
            if result.get('post_receipt'):
                s['post_receipts'] = [*s.get('post_receipts', []),
                                      {'call_id': s['call_id'], **result['post_receipt']}]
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
