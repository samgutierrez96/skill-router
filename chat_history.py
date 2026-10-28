"""Local conversation display history, independent of execution/action receipts."""
import copy
import json
import os
import tempfile
import threading
import time
from pathlib import Path


class ChatHistory:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.RLock()
        saved = json.loads(self.path.read_text()) if self.path.exists() else {}
        self.items = saved.get('items', {})
        self.hidden_tickets = saved.get('hidden_tickets', {})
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
                json.dump({'items': self.items, 'hidden_tickets': self.hidden_tickets}, out, ensure_ascii=False)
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
            self.items[request_id] = dict(id=request_id, query=query, createdAt=now, updatedAt=now,
                route=payload.get('workflow_route', 'auto'), ticketId=payload.get('ticket_id'),
                workflowId=('task:' + payload['task_workflow_id']) if payload.get('task_workflow_id') else payload.get('workflow_id'),
                state='running', data=None, seenAt=None)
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
            return copy.deepcopy(sorted(self.items.values(), key=lambda item: item['createdAt']))

    def visible_ticket(self, ticket):
        with self.lock:
            return ticket['updated'] > self.hidden_tickets.get(ticket['ticket_id'], 0) or ticket.get('running')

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
            self._save()
            return len(removed)
