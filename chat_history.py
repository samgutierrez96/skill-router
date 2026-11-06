"""Local conversation display history, independent of execution/action receipts."""
import copy
import json
import os
import tempfile
import threading
import time
from pathlib import Path
from workflow_feedback import recover_format_error, source_edit_recovery


class ChatHistory:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.RLock()
        saved = json.loads(self.path.read_text()) if self.path.exists() else {}
        self.items = saved.get('items', {})
        self.hidden_tickets = saved.get('hidden_tickets', {})
        self.preferences = saved.get('preferences', {})
        for item in self.items.values():
            # Older history cannot establish whether a result was opened.
            item.setdefault('seenAt', item.get('updatedAt') if item['state'] != 'running' else None)
            if item['state'] == 'running':
                item.update(state='error', data={'status': 'error', 'route': item['route'],
                    'message': 'The app restarted during this request. Verify existing records before continuing; do not repeat completed actions.'})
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

    def start(self, request_id, query, payload):
        with self.lock:
            if request_id in self.items:
                raise ValueError('This request was already submitted. Open its saved conversation.')
            now = time.time() * 1000
            context = payload.get('notes_chat_context') or {}
            # A follow-up belongs to the existing caller even before a result.
            # New callers and explicit New Chat must never inherit that identity.
            call_id = context.get('call_id') if not payload.get('new_chat') and context.get('action') == 'follow_up' else None
            self.items[request_id] = dict(id=request_id, query=query, createdAt=now, updatedAt=now,
                route=payload.get('workflow_route', 'auto'), ticketId=payload.get('ticket_id'),
                workflowId=('task:' + payload['task_workflow_id']) if payload.get('task_workflow_id') else payload.get('workflow_id'),
                notesCallId=call_id, state='running', data=None, seenAt=None)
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
            item.update(data=data, updatedAt=time.time()*1000,
                        route=data.get('route', item['route']), ticketId=data.get('ticket_id') or item['ticketId'])
            self._save()

    def finish(self, request_id, response):
        with self.lock:
            if request_id not in self.items:
                return
            item = self.items[request_id]
            data = copy.deepcopy(response)
            for key in ('trace', 'thread_id', 'session_id', 'ticket_chat'):
                data.pop(key, None)
            item.update(data=data, updatedAt=time.time()*1000, seenAt=None,
                route=data.get('route', item['route']), ticketId=data.get('ticket_id') or item['ticketId'],
                state='cancelled' if data.get('status') == 'cancelled' else
                      'finished' if data.get('status') in {'finished', 'partial', 'needs_input'} else 'error')
            self._save()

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
            return rows

    def display_preferences(self):
        with self.lock:
            return copy.deepcopy(self.preferences)

    def update_display(self, key, *, title=None, pinned=None, tickets=()):
        if not isinstance(key, str) or not key or len(key) > 180:
            raise ValueError('Choose a saved conversation.')
        if title is not None and (not isinstance(title, str) or len(title) > 120):
            raise ValueError('Use a conversation title of 120 characters or fewer.')
        if pinned is not None and not isinstance(pinned, bool):
            raise ValueError('Invalid pin preference.')
        with self.lock:
            allowed = {self.conversation_key(item) for item in self.items.values()}
            allowed.update('ticket:' + item['ticket_id'] for item in tickets)
            if key not in allowed:
                raise ValueError('This saved conversation is unavailable.')
            preference = self.preferences.setdefault(key, {})
            if title is not None: preference['title'] = title.strip()
            if pinned is not None: preference['pinned'] = pinned
            self._save()
            return copy.deepcopy(preference)

    @staticmethod
    def conversation_key(item):
        if (item.get('data') or {}).get('response_kind') in {'review','maintenance'} and (item.get('data') or {}).get('review_conversation_key'):
            return item['data']['review_conversation_key']
        if item.get('ticketId'): return 'ticket:' + str(item['ticketId'])
        data = item.get('data') or {}
        if item.get('route') == 'xa-notes':
            return 'notes:' + str((data.get('notes_chat') or {}).get('call_id') or item.get('notesCallId') or item['id'])
        workflow = data.get('workflow_id') or data.get('task_workflow_id') or item.get('workflowId')
        return 'workflow:' + str(workflow).removeprefix('task:') if workflow else 'request:' + item['id']

    def visible_ticket(self, ticket):
        with self.lock:
            return ticket['updated'] > self.hidden_tickets.get(ticket['ticket_id'], 0) or ticket.get('running')

    def delete_conversation(self, key, tickets=()):
        """Remove display history while preserving operational action receipts."""
        if not isinstance(key, str) or not key or len(key) > 180:
            raise ValueError('Choose a saved conversation.')
        with self.lock:
            matching = [item for item in self.items.values() if self.conversation_key(item) == key]
            ticket = next((item for item in tickets if 'ticket:' + item['ticket_id'] == key), None)
            if not matching and (ticket is None or not self.visible_ticket(ticket)):
                raise ValueError('This saved conversation is unavailable.')
            if any(item['state'] == 'running' for item in matching) or (ticket and ticket.get('running')):
                raise ValueError('Wait for this conversation to finish before deleting it.')
            for item in matching:
                del self.items[item['id']]
            if ticket:
                self.hidden_tickets[ticket['ticket_id']] = ticket['updated']
            self.preferences.pop(key, None)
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
