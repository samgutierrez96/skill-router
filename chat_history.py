"""Local conversation display history, independent of execution/action receipts."""
import copy
import json
import os
import tempfile
import threading
import time
from pathlib import Path
from workflow_feedback import recover_format_error, source_edit_recovery
from workflow_feedback import is_correction_introduction, is_notes_context_followup, is_notes_correction
from notes_corrections import body as note_body
import chat_continuity
import workflow_resume
import workflow_switch
import merge_progress
import pending_note


class ChatHistory:
    def __init__(self, path, *, on_finish=None):
        self.path = Path(path)
        self.on_finish = on_finish
        self.lock = threading.RLock()
        saved = json.loads(self.path.read_text()) if self.path.exists() else {}
        self.items = saved.get('items', {})
        self.hidden_tickets = saved.get('hidden_tickets', {})
        self.preferences = saved.get('preferences', {})
        for item in self.items.values():
            # Older history cannot establish whether a result was opened.
            item.setdefault('seenAt', item.get('updatedAt') if item['state'] != 'running' else None)
            if item['state'] == 'running':
                # Only a server-written, durable pre-dispatch checkpoint proves
                # a new note never started. Old/started requests stay uncertain.
                failure = self.notes_startup_failure(item,
                    'The app restarted before this note started. Try this same note again.')
                if failure is None:
                    failure = {**(item.get('data') or {}), 'status':'error', 'route':item['route'],
                        'message':'The app restarted during this request. Verify existing records before continuing; do not repeat completed actions.'}
                    if item.get('notesChatId') and item.get('notesCallId'):
                        failure['notes_chat'] = {**failure.get('notes_chat', {}),
                            'id':item['notesChatId'], 'call_id':item['notesCallId'],
                            'running':False, 'ready':False, 'attention':True}
                item.update(state='error', data=failure)
        if self.path.exists():
            self._save()

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix='.history-')
        try:
            with os.fdopen(fd, 'w') as out:
                json.dump({'items': self.items, 'hidden_tickets': self.hidden_tickets,
                           'preferences':self.preferences}, out, ensure_ascii=False)
                out.flush()
                os.fsync(out.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def start(self, request_id, query, payload, *, call_origin=None):
        with self.lock:
            if request_id in self.items:
                raise ValueError('This request was already submitted. Open its saved conversation.')
            selected = chat_continuity.selected(self, payload['chat_binding']) if payload.get('chat_binding') else None
            if selected and selected.get('route') == 'xa-notes' and not payload.get('workflow_switch'):
                # A stale button must not even append a failed answer over the current decision.
                pending_note.current(self, payload)
            if 'workflow_recheck_version' in payload:
                workflow_resume.ticket_recheck_anchor(self,payload)
            flow = payload.get('workflow_id')
            if flow and any(item.get('mergeTicket') and item.get('workflowId') == flow for item in self.items.values()):
                if not selected or any(item.get('id') != selected['id'] and (
                        item.get('state') == 'running' or item['createdAt'] > selected['createdAt'])
                        for item in self.items.values() if (item.get('workflowId') or
                        (item.get('data') or {}).get('workflow_id')) == flow):
                    raise ValueError('The ticket destination changed. Reopen the latest saved escalation.')
                protected = merge_progress.blocked_flow(self.items.values(),flow)
                step = (payload.get('merge_ticket') or {}).get('step')
                if protected and step in workflow_resume.FILED_STEPS:
                    # The hold can predate a preview that no longer mentions it.
                    payload['merge_ticket']['login_review'] = True
                if step=='verify_fields' and not protected:
                    raise ValueError('Reopen the remaining account review before checking the resolution.')
                if (protected and step not in {'investigate','preview','verify_fields',*workflow_resume.FILED_STEPS}
                        and payload.get('workflow_action') not in {'recheck','verify'}):
                    raise merge_progress.LoginReviewRequired('A separate login is at risk. Review the remaining profile before further action. No merge or post was started.')
            handoff = None
            if selected and selected['route'] in {'xa-notes','xa-admin-account-merge'} and any(
                    row.get('stoppedCallContext') and chat_continuity.original_workflow(self, row)
                    == chat_continuity.original_workflow(self, selected) for row in self.items.values()):
                raise ValueError('This stopped call moved to Escalations. Open the saved escalation to continue.')
            if payload.get('note_instead') is not None:
                # Revalidate under the insertion lock. Only one tab may transfer this call.
                workflow_resume.note_instead_anchor(self, payload)
            elif payload.get('workflow_id') and any(
                    (row.get('noteInstead') or {}).get('workflow_id') == payload['workflow_id']
                    for row in self.items.values()):
                raise ValueError('This escalation moved to Call Notes. Open the latest note to continue.')
            if payload.get('workflow_resume') is not None:
                anchor, _ = workflow_resume.resume_anchor(self, payload['workflow_resume'])
                if not selected or selected['id'] != anchor['id'] or payload.get('new_chat'):
                    raise ValueError('The original saved workflow changed. No continuation was started.')
                if payload.get('resume_target') == 'escalation_draft':
                    if payload.get('workflow_route') != 'xa-quick-slack' or payload.get('escalation_mode') != 'draft':
                        raise ValueError('A stopped call can only transfer as an escalation draft.')
                    handoff = workflow_switch.stopped_handoff(self, anchor)
                elif payload.get('workflow_route') != ((anchor.get('data') or {}).get('route') or anchor['route']):
                    raise ValueError('The original saved workflow changed. No continuation was started.')
            correction_retry = payload.get('notes_correction_retry')
            if correction_retry is not None:
                anchor,source,context,_ = workflow_resume.correction_retry_anchor(self,correction_retry)
                if (not selected or selected['id'] != anchor['id'] or query != source['query']
                        or payload.get('notes_chat_context') != context
                        or payload.get('notes_correction_source') != {'request_id':source['id'],'updated_at':source['updatedAt']}
                        or payload.get('workflow_route') != 'xa-notes' or payload.get('new_chat')):
                    raise ValueError('The saved correction changed. No retry was started.')
            notes_retry = payload.get('notes_startup_retry')
            if notes_retry is not None:
                anchor = workflow_resume.notes_retry_anchor(self, notes_retry)
                if (not selected or selected['id'] != anchor['id'] or query != anchor['query']
                        or payload.get('new_chat') or payload.get('workflow_route') != 'xa-notes'
                        or payload.get('notes_chat_context')):
                    raise ValueError('The original failed call changed. No retry was started.')
            retry = payload.get('source_preflight_retry')
            if retry is not None:
                # Revalidate under the insertion lock: two tabs can pass the
                # read-only preflight, but only one may claim this saved version.
                anchor = workflow_resume.preflight_retry_anchor(self, retry)
                if (not selected or selected['id'] != anchor['id'] or query != anchor['query']
                        or payload.get('new_chat') or payload.get('workflow_route') != anchor['route']):
                    raise ValueError('The original source-blocked request changed. No retry was started.')
            now = time.time() * 1000
            context = payload.get('notes_chat_context') or {}
            # A follow-up belongs to the existing caller even before a result.
            # New callers and explicit New Chat must never inherit that identity.
            call_id = context.get('call_id') if not payload.get('new_chat') and context.get('action') == 'follow_up' else None
            self.items[request_id] = dict(id=request_id, query=query, createdAt=now, updatedAt=now,
                route=payload.get('workflow_route', 'auto'), ticketId=payload.get('ticket_id'),
                workflowId=('task:' + payload['task_workflow_id']) if payload.get('task_workflow_id') else payload.get('workflow_id'),
                notesCallId=call_id, state='running', data=None, seenAt=None)
            if call_id and context.get('id'):
                self.items[request_id]['notesChatId'] = context['id']
            if selected:
                self.items[request_id]['origin_workflow_id'] = chat_continuity.original_workflow(self, selected)
            if payload.get('merge_ticket'):
                field = 'ticketRecovery' if payload['merge_ticket'].get('step') else 'mergeTicket'
                self.items[request_id][field] = copy.deepcopy(payload['merge_ticket'])
            if handoff:
                self.items[request_id].update(workflowSwitch=handoff[0], stoppedCallContext=json.loads(handoff[1]))
            if payload.get('note_instead') is not None:
                self.items[request_id]['noteInstead'] = {**payload['note_instead'],'request_id':selected['id'],
                                                         **(call_origin or {})}
            if payload.get('escalation_mode') in {'draft', 'post_note', 'send_and_post'}:
                self.items[request_id]['escalationMode'] = payload['escalation_mode']
            if retry is not None:
                self.items[request_id]['sourcePreflightRetry'] = copy.deepcopy(retry)
            if notes_retry is not None:
                self.items[request_id]['notesStartupRetry'] = copy.deepcopy(notes_retry)
            if correction_retry is not None:
                self.items[request_id]['notesCorrectionRetry'] = copy.deepcopy(correction_retry)
                self.items[request_id]['notesCorrectionSource'] = copy.deepcopy(payload['notes_correction_source'])
            anchor_id = payload.get('review_context_id')
            anchor = self.items.get(anchor_id) if isinstance(anchor_id, str) else None
            if (anchor and not payload.get('new_chat') and not payload.get('ticket_id')
                    and anchor.get('route') == payload.get('workflow_route')
                    and context.get('action') != 'new_call'
                    and (is_notes_correction(query) or is_notes_context_followup(query))):
                # Display lineage only. Never copy the anchor's execution handles.
                self.items[request_id]['displayParentKey'] = self.display_key(anchor)
            self._save()
            return handoff

    @staticmethod
    def notes_startup_failure(item, message):
        """Positive pre-dispatch evidence only, never inferred from error prose."""
        checkpoint = item.get('executionCheckpoint') or {}
        data = item.get('data') or {}
        if (checkpoint != {'version':1, 'request_id':item['id'], 'phase':'notes_preflight'}
                or item.get('route') != 'xa-notes'
                or any(item.get(key) for key in ('ticketId','workflowId','notesCallId','notesChatId'))
                or data.get('request_started') is True or data.get('turn_submitted') is True
                or any(data.get(key) for key in ('notes_chat','workflow','workflow_id','task_workflow_id',
                    'post_receipt','note_receipts','note_updates','tool_receipts','hqi_receipts','incident_receipts'))
                or data.get('post_status') in {'posted','already_posted'}):
            return None
        return {'status':'error', 'route':'xa-notes', 'response_kind':'notes_preflight',
            'request_started':False, 'turn_submitted':False, 'recovery_action':'new_call',
            'message':message}

    def mark_notes_preflight(self, request_id):
        """Record a new caller's setup before any caller turn can be dispatched."""
        with self.lock:
            item = self.items.get(request_id)
            if not item or item['state'] != 'running':
                return
            if (item.get('route') not in {'auto','xa-notes'} or item.get('executionCheckpoint')
                    or any(item.get(key) for key in ('ticketId','workflowId','notesCallId','notesChatId'))):
                raise ValueError('This saved request cannot be marked as a new, unstarted note.')
            item['route'] = 'xa-notes'
            item['executionCheckpoint'] = {'version':1, 'request_id':request_id, 'phase':'notes_preflight'}
            self._save()

    def mark_notes_execution(self, request_id, chat_id, call_id):
        """Durably bind the caller before dispatch; failure here prevents dispatch."""
        with self.lock:
            item = self.items.get(request_id)
            if not item:
                return  # Non-HTTP execution has its own owning workflow journal.
            if (item['state'] != 'running' or item.get('route') not in {'auto','xa-notes'}
                    or not all(isinstance(value,str) and value for value in (chat_id,call_id))
                    or item.get('ticketId') or item.get('workflowId')
                    or item.get('notesCallId') not in {None,call_id}
                    or item.get('notesChatId') not in {None,chat_id}):
                raise ValueError('The saved note and dispatch caller do not match. Nothing was dispatched.')
            previous_key = self.display_key(item)
            item.update(route='xa-notes', notesChatId=chat_id, notesCallId=call_id,
                executionCheckpoint={'version':1, 'request_id':request_id, 'phase':'notes_executing'})
            self._carry_star(previous_key,item)
            self._save()

    def checkpoint(self, request_id, response):
        """Persist a usable draft without claiming the pending save is complete."""
        with self.lock:
            item = self.items.get(request_id)
            if not item or item['state'] != 'running':
                return
            data = copy.deepcopy(response)
            for key in ('trace', 'thread_id', 'session_id', 'ticket_chat'):
                data.pop(key, None)
            previous_key = self.display_key(item)
            item.update(data=data, updatedAt=time.time()*1000,
                        route=data.get('route', item['route']), ticketId=data.get('ticket_id') or item['ticketId'])
            self._carry_star(previous_key, item)
            self._save()

    def finish(self, request_id, response):
        with self.lock:
            if request_id not in self.items:
                return
            item = self.items[request_id]
            data = copy.deepcopy(response)
            for key in ('trace', 'thread_id', 'session_id', 'ticket_chat'):
                data.pop(key, None)
            previous_key = self.display_key(item)
            item.update(data=data, updatedAt=time.time()*1000, seenAt=None,
                route=data.get('route', item['route']), ticketId=data.get('ticket_id') or item['ticketId'],
                state='cancelled' if data.get('status') == 'cancelled' else
                      'finished' if data.get('status') in {'finished', 'partial', 'needs_input'} else 'error')
            self._carry_star(previous_key, item)
            self._save()
            updated = item['updatedAt']
            # The optional learner gets submitted operator wording and minimal
            # lineage only, never generated notes, receipts or connector data.
            observation = self.learning_row(item)
        if self.on_finish is not None:
            try:
                self.on_finish(observation)
            except Exception:
                pass  # Learning cannot change a caller result or cause a replay.
        return updated

    @staticmethod
    def learning_row(item):
        data=item.get('data') if isinstance(item.get('data'),dict) else {}
        observation={k:copy.deepcopy(item.get(k)) for k in ('id','query','route','state','notesCallId','workflowId')}
        observation['data']={k:copy.deepcopy(data.get(k)) for k in ('status','response_kind','workflow_id')}
        notes=data.get('notes_chat') if isinstance(data.get('notes_chat'),dict) else {}
        observation['data']['notes_chat']={'call_id':notes.get('call_id')}
        return observation

    def learning_rows(self, limit=1000):
        """Bounded read-only operator projection; no generated bodies or recovery."""
        if type(limit) is not int or not 1<=limit<=1000:
            raise ValueError('Choose a bounded saved-work review.')
        with self.lock:
            rows=sorted((row for row in self.items.values()
                         if isinstance(row.get('route'),str) and row['route'] in {'xa-notes','xa-quick-slack'} and row.get('state')=='finished'),
                        key=lambda row:row.get('createdAt',0))[-limit:]
            return [self.learning_row(row) for row in rows]

    def mark_read(self, request_id):
        if not isinstance(request_id, str) or not request_id:
            raise ValueError('Choose a saved request to mark read.')
        with self.lock:
            item = self.items.get(request_id)
            if item is None:
                raise ValueError('This saved request is unavailable.')
            # Opening a working chat must not pre-read its future result.
            if item['state'] != 'running' and item.get('seenAt') is None:
                item['seenAt'] = time.time()*1000
                self._save()
            return item.get('seenAt')

    def list(self):
        with self.lock:
            rows = copy.deepcopy(sorted(self.items.values(), key=lambda item: item['createdAt']))
            # Both handles survive errors/reloads. Older rows can recover the
            # session only from the same caller, never the last active session.
            sessions = {}
            for row in rows:
                row.pop('stoppedCallContext', None)  # Server-only frozen recovery evidence.
                recovery = row.get('notesRecovery')
                if recovery:
                    row.update(notesCallId=recovery['call_id'],notesChatId=recovery['id'])
                    row['data'] = {**(row.get('data') or {}),
                        'notes_chat':{'id':recovery['id'],'call_id':recovery['call_id'],
                                      'ready':False,'correction_only':True},
                        'review_conversation_key':'notes:' + recovery['call_id']}
                call = (row.get('data') or {}).get('notes_chat') or {}
                call_id = call.get('call_id') or row.get('notesCallId')
                chat_id = call.get('id') or row.get('notesChatId')
                if row.get('route') == 'xa-notes' and call_id and chat_id:
                    sessions.setdefault(call_id,set()).add(chat_id)
            for row in rows:
                call_id = row.get('notesCallId')
                if row.get('route') == 'xa-notes' and call_id and len(sessions.get(call_id,())) == 1:
                    row.setdefault('notesChatId',next(iter(sessions[call_id])))
            for row in rows:
                if row.get('route') in {'zendesk','xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification'}:
                    source_recovery = source_edit_recovery(row['query'], row.get('data') or {},
                        has_workflow_context=bool(row.get('workflowId') or row.get('ticketId') or row.get('notesCallId')))
                    if source_recovery:
                        row['data'] = source_recovery
                        continue
                recovered = recover_format_error(row['query'], row.get('data') or {})
                if recovered:
                    row.update(data=recovered, state='finished')
            pending_note.restore(rows)
            for row in rows:
                row['historyDisplayKey'] = self.display_key(row)
                details = workflow_switch.failed_resume_details(row)
                if details:
                    try:
                        anchor, _ = workflow_resume.resume_anchor(self, {'request_id':row['id'],'updated_at':row['updatedAt']})
                        workflow_switch.stopped_handoff(self, anchor)
                    except ValueError:
                        pass
                    else:
                        row['stoppedEscalationDetails'] = details
                display = row.get('replyChoiceDisplay')
                if display:
                    data = row.get('data') or {}
                    question = data.get('input_question') if data.get('needs_input') else (
                        (data.get('workflow') or {}).get('question')
                        if (data.get('workflow') or {}).get('stage') == 'needs_input' else None)
                    key = self.conversation_key(row)
                    if (row.get('state') != 'finished' or display.get('request_id') != row['id']
                            or display.get('updated_at') != row.get('updatedAt')
                            or display.get('question') != question
                            or any(self.conversation_key(other) == key and (
                                other.get('state') == 'running'
                                or other.get('updatedAt', 0) > row.get('updatedAt', 0)
                                or other.get('createdAt', 0) > row.get('createdAt', 0)) for other in rows)):
                        row.pop('replyChoiceDisplay', None)
            return rows

    def attach_notes_correction(self, correction_id, note_id):
        """Explicit local recovery link; retain original requests and outcomes."""
        with self.lock:
            source, target = self.items.get(correction_id), self.items.get(note_id)
            if not source or not target or source.get('route') != 'xa-notes' or target.get('route') != 'xa-notes':
                raise ValueError('Choose a saved Notes correction and its original corrected draft.')
            target_data = target.get('data') or {}
            call = target_data.get('notes_chat') or {}
            if not note_body(target_data.get('result','')) or not call.get('id') or not call.get('call_id'):
                raise ValueError('The selected original call has no complete saved note or caller identity.')
            source_key, target_key = self.conversation_key(source), self.conversation_key(target)
            if source_key == target_key:
                return 0
            members = [row for row in self.items.values() if self.conversation_key(row) == source_key]
            if not any(is_correction_introduction(row.get('query',''))
                       or is_notes_context_followup(row.get('query','')) for row in members):
                raise ValueError('Only a detached correction or context-follow-up chat can be recovered this way.')
            if any(row['state'] == 'running' or note_body((row.get('data') or {}).get('result',''))
                   or any((row.get('data') or {}).get(key) for key in ('post_receipt','note_receipts','post_status','task_post_requested'))
                   for row in members):
                raise ValueError('This conversation has its own note, action or running request; it cannot be relinked.')
            if target['state'] == 'running':
                raise ValueError('Wait for the selected original note to finish.')
            for row in members:
                row['notesRecovery'] = {'id':call['id'],'call_id':call['call_id'],
                    'target_request_id':note_id,'source_conversation_key':source_key}
            # Surface the chosen complete draft, not an old missing-context
            # error. This is recovery metadata, not a fabricated new user turn.
            target['notesRecoveryUpdatedAt'] = time.time() * 1000
            self._save()
            return len(members)

    def set_reply_choices(self, request_id, expected_updated_at, question, options):
        """Operator-supplied display options for one unchanged pending question.

        This does not edit the assistant response, action state, caller facts or
        receipts. No source lookup, model turn or connector operation is involved.
        """
        if (not isinstance(request_id, str) or not request_id
                or type(expected_updated_at) not in (int, float)
                or not isinstance(question, str) or not question.strip() or len(question) > 500
                or any(char in question for char in '\r\n') or question.count('?') > 1
                or not isinstance(options, list) or not 1 <= len(options) <= 6
                or any(not isinstance(option, str) or not option.strip() or len(option) > 120
                       or any(char in option for char in '\r\n?') for option in options)
                or len({option.strip().casefold() for option in options}) != len(options)):
            raise ValueError('Choose one saved question and distinct, short answer labels.')
        with self.lock:
            row = self.items.get(request_id)
            if not row or row.get('updatedAt') != expected_updated_at:
                raise ValueError('The saved question changed. Reopen it before updating its options.')
            data = row.get('data') or {}
            workflow = data.get('workflow') or {}
            pending = data.get('input_question') if data.get('needs_input') else (
                workflow.get('question') if workflow.get('stage') == 'needs_input' else None)
            if (row.get('state') != 'finished' or row.get('ticketId') or pending != question
                    or data.get('route', row.get('route')) not in
                       {'xa-notes', 'xa-admin-account-merge', 'xa-quick-slack', 'agent-verification'}):
                raise ValueError('Only an unchanged, finished pending workflow question can have display options.')
            key = self.conversation_key(row)
            members = [item for item in self.items.values() if self.conversation_key(item) == key]
            if any(item.get('state') == 'running' or item.get('updatedAt', 0) > expected_updated_at
                   or item.get('createdAt', 0) > row.get('createdAt', 0) for item in members):
                raise ValueError('This caller has newer or running work. Reopen the current question.')
            previous = row.get('replyChoiceDisplay')
            row['replyChoiceDisplay'] = {'request_id':request_id, 'updated_at':expected_updated_at,
                'question':question, 'options':[option.strip() for option in options]}
            try:
                self._save()
            except OSError:
                if previous is None:
                    row.pop('replyChoiceDisplay', None)
                else:
                    row['replyChoiceDisplay'] = previous
                raise
            return copy.deepcopy(row['replyChoiceDisplay'])

    def display_preferences(self):
        with self.lock:
            return copy.deepcopy(self.preferences)

    def _carry_star(self, previous_key, item):
        """Keep a bookmark when a first result establishes its retained ID."""
        key = self.display_key(item)
        previous = self.preferences.get(previous_key, {})
        if key == previous_key or 'starred' not in previous:
            return
        self.preferences.setdefault(key, {}).setdefault('starred', previous['starred'])
        if not any(self.display_key(row) == previous_key for row in self.items.values()):
            previous.pop('starred')
            if not previous:
                self.preferences.pop(previous_key, None)

    def set_starred(self, keys, starred, *, tickets=()):
        """Atomic local bookmarks, independent of execution and read receipts.

        A displayed ticket can include several retained workflow groups. Clear
        their bookmarks together without merging or continuing those workflows.
        """
        if (not isinstance(keys, list) or not 1 <= len(keys) <= 100
                or any(not isinstance(key, str) or not key or len(key) > 180 for key in keys)
                or len(set(keys)) != len(keys) or type(starred) is not bool):
            raise ValueError('Choose saved conversations and a valid star preference.')
        with self.lock:
            allowed = {self.display_key(item) for item in self.items.values()}
            allowed.update('ticket:' + ticket['ticket_id'] for ticket in tickets
                           if self.visible_ticket(ticket))
            if any(key not in allowed for key in keys):
                raise ValueError('This saved conversation changed or is unavailable. Reopen it before starring.')
            before = copy.deepcopy(self.preferences)
            try:
                for key in keys:
                    self.preferences.setdefault(key, {})['starred'] = starred
                self._save()
            except Exception:
                self.preferences = before
                raise
            return {key:copy.deepcopy(self.preferences[key]) for key in keys}

    def display_key(self, item):
        key = item.get('origin_workflow_id') or item.get('displayParentKey') or self.conversation_key(item)
        visited = set()
        while key not in visited:
            visited.add(key)
            target = self.preferences.get(key, {}).get('combinedInto')
            if not target:
                return key
            key = target
        raise ValueError('Conversation display links contain a cycle.')

    def combine_display(self, key, target):
        """Explicit operator grouping, not a customer/account/session merge."""
        if any(not isinstance(value, str) or not value or len(value) > 180 for value in (key, target)):
            raise ValueError('Choose two saved conversations.')
        with self.lock:
            groups = {}
            for row in self.items.values():
                groups.setdefault(self.display_key(row), []).append(row)
            if key == target or key not in groups or target not in groups:
                raise ValueError('Choose two different saved conversations.')
            members = groups[key] + groups[target]
            if len({chat_continuity.original_workflow(self, row) for row in members}) != 1:
                raise ValueError('Only chats with the same original workflow ID can be linked.')
            if any(row.get('ticketId') for row in members):
                raise ValueError('Ticket conversations remain attached to their own ticket.')
            if any(row['state'] == 'running' for row in members):
                raise ValueError('Wait for both conversations to finish.')
            self.preferences.setdefault(key, {})['combinedInto'] = target
            if self.preferences[key].get('starred'):
                self.preferences.setdefault(target, {})['starred'] = True
            self.preferences.setdefault(target, {})['handled'] = {
                'at':time.time()*1000,
                'requests':{row['id']:row['updatedAt'] for row in members}}
            self._save()

    def update_display(self, key, *, title=None, pinned=None, handled=None, handled_reply=None, tickets=()):
        if not isinstance(key, str) or not key or len(key) > 180:
            raise ValueError('Choose a saved conversation.')
        if title is not None and (not isinstance(title, str) or len(title) > 120):
            raise ValueError('Use a conversation title of 120 characters or fewer.')
        if pinned is not None and not isinstance(pinned, bool):
            raise ValueError('Invalid pin preference.')
        if handled is not None and not isinstance(handled, bool):
            raise ValueError('Invalid handled preference.')
        if handled_reply is not None and handled_reply is not False and (type(handled_reply) is not int
                or not 0 < handled_reply <= 9007199254740991):
            raise ValueError('Choose one verified customer reply to mark handled.')
        with self.lock:
            allowed = {self.display_key(item) for item in self.items.values()}
            allowed.update('ticket:' + item['ticket_id'] for item in tickets)
            if key not in allowed:
                raise ValueError('This saved conversation is unavailable.')
            members = [row for row in self.items.values() if self.display_key(row) == key]
            if handled is not None and (key.startswith('ticket:') or any(row['state'] == 'running' for row in members)):
                raise ValueError('Only a finished non-ticket conversation can be marked handled.')
            if handled_reply is not None and (not key.startswith('ticket:')
                    or any(row['state'] == 'running' for row in members)
                    or any(ticket.get('running') for ticket in tickets if 'ticket:' + ticket['ticket_id'] == key)):
                raise ValueError('Only a saved ticket that is not working can have its follow-up marked handled.')
            preference = self.preferences.setdefault(key, {})
            if title is not None: preference['title'] = title.strip()
            if pinned is not None: preference['pinned'] = pinned
            if handled is True:
                preference['handled'] = {'at':time.time()*1000,
                    'requests':{row['id']:row['updatedAt'] for row in members}}
            elif handled is False:
                preference.pop('handled', None)
                preference.pop('closed', None)
            if handled_reply is False:
                preference.pop('handledReplyId', None)
            elif handled_reply is not None:
                # Local display disposition, bound to one message, not a send,
                # escalation receipt, read flag, or permission for any action.
                preference['handledReplyId'] = handled_reply
            self._save()
            return copy.deepcopy(preference)

    @staticmethod
    def conversation_key(item):
        if item.get('route') == 'xa-notes' and item.get('notesRecovery'):
            return 'notes:' + item['notesRecovery']['call_id']
        if (item.get('data') or {}).get('response_kind') in {'review','maintenance'} and (item.get('data') or {}).get('review_conversation_key'):
            return item['data']['review_conversation_key']
        if item.get('ticketId'): return 'ticket:' + str(item['ticketId'])
        data = item.get('data') or {}
        if item.get('route') == 'xa-notes':
            if data.get('request_started') is False and data.get('recovery_action') == 'new_call':
                return item.get('origin_workflow_id') or 'notes:' + item['id']
            call = (data.get('notes_chat') or {}).get('call_id') or item.get('notesCallId')
            return 'notes:' + str(call) if call else item.get('origin_workflow_id') or 'notes:' + item['id']
        workflow = data.get('workflow_id') or data.get('task_workflow_id') or item.get('workflowId')
        return 'workflow:' + str(workflow).removeprefix('task:') if workflow else item.get('origin_workflow_id') or 'request:' + item['id']

    def visible_ticket(self, ticket):
        with self.lock:
            return ticket['updated'] > self.hidden_tickets.get(ticket['ticket_id'], 0) or ticket.get('running')

    def delete_conversation(self, key, tickets=()):
        """Remove display history while preserving operational action receipts."""
        if not isinstance(key, str) or not key or len(key) > 180:
            raise ValueError('Choose a saved conversation.')
        with self.lock:
            matching = [item for item in self.items.values() if self.display_key(item) == key]
            ticket = next((item for item in tickets if 'ticket:' + item['ticket_id'] == key), None)
            if not matching and (ticket is None or not self.visible_ticket(ticket)):
                raise ValueError('This saved conversation is unavailable.')
            if any(item['state'] == 'running' for item in matching) or (ticket and ticket.get('running')):
                raise ValueError('Wait for this conversation to finish before deleting it.')
            for item in matching:
                del self.items[item['id']]
            if ticket:
                self.hidden_tickets[ticket['ticket_id']] = ticket['updated']
            removed_keys = {self.conversation_key(item) for item in matching} | {key}
            for source in list(self.preferences):
                if source in removed_keys or self.preferences[source].get('combinedInto') in removed_keys:
                    self.preferences.pop(source, None)
            self._save()
            return len(matching)

    def clear(self, days, tickets):
        if isinstance(days, bool) or days not in (0, 7, 30, 90):
            raise ValueError('Choose all history, 7, 30 or 90 days.')
        cutoff = time.time() - days*86400
        with self.lock:
            removed = [key for key, item in self.items.items()
                       if item['state'] != 'running' and item['updatedAt']/1000 < cutoff]
            for key in removed:
                del self.items[key]
            for ticket in tickets:
                if not ticket.get('running') and ticket['updated'] < cutoff:
                    self.hidden_tickets[ticket['ticket_id']] = ticket['updated']
            retained = {self.conversation_key(item) for item in self.items.values()}
            retained.update('ticket:' + ticket['ticket_id'] for ticket in tickets if self.visible_ticket(ticket))
            self.preferences = {key:value for key,value in self.preferences.items() if key in retained}
            self._save()
            return len(removed)
