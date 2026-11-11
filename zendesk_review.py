"""Read-only ticket picker transport. No model calls and no Zendesk writes.

Uses the same local stdio Zendesk configuration as agent-worker.mjs. Connector
payloads/credentials are never logged or persisted here. A closed allowlist is
enforced before starting the connector, not inferred from UI button text.
"""
import atexit
import copy
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import queue
import re
import subprocess
import threading
import time
import uuid


class ReviewUnavailable(ValueError):
    code = 'unavailable'


class ReviewSignInRequired(ReviewUnavailable):
    code = 'sign_in_required'


READ_TOOLS = {'list_view_tickets', 'get_ticket', 'get_ticket_comments'}


class ReviewSnapshots:
    """Short-lived evidence handles, bound server-side to one exact ticket."""
    def __init__(self):
        self.lock = threading.Lock()
        self.items = {}

    def put(self, ticket):
        with self.lock:
            now = time.monotonic()
            self.items = {key:value for key,value in self.items.items() if now-value[0] < 300}
            while len(self.items) >= 20:
                self.items.pop(next(iter(self.items)))
            key = uuid.uuid4().hex
            self.items[key] = (now, copy.deepcopy(ticket))
            return key

    def get(self, key, number):
        with self.lock:
            value = self.items.get(key) if isinstance(key, str) else None
            if not value or time.monotonic()-value[0] >= 300 or value[1]['ticket_id'] != ticket_id(number):
                raise ReviewUnavailable('This ticket preview expired or belongs to another ticket. Read the selected ticket again.')
            return copy.deepcopy(value[1])


snapshots = ReviewSnapshots()


def ticket_id(value):
    if isinstance(value, bool) or not re.fullmatch(r'[1-9][0-9]{4,14}', str(value)):
        raise ReviewUnavailable('Choose one valid Zendesk ticket.')
    return str(value)


def decode_result(result):
    if not isinstance(result, dict) or result.get('isError'):
        text = ' '.join(str(row.get('text', '')) for row in (result.get('content', []) if isinstance(result, dict) else []) if isinstance(row, dict)).lower()
        if any(marker in text for marker in ('http 401', 'http 403', 'session expired', 'session has expired', 'session expired or missing')):
            raise ReviewSignInRequired('Zendesk sign-in has expired. Reconnect the local Zendesk connector, then refresh this list. Nothing was changed.')
        raise ReviewUnavailable('Zendesk could not complete the read. Nothing was changed.')
    if isinstance(result.get('structuredContent'), dict):
        value = result['structuredContent']
        # FastMCP wraps list[TextContent] tool returns in structured result.
        # The actual JSON payload remains in those text blocks.
        if isinstance(value.get('result'), list):
            return decode_result({'content':value['result']})
    else:
        try:
            text = next(item['text'] for item in result.get('content', []) if item.get('type') == 'text')
            value = json.loads(text)
        except (StopIteration, KeyError, TypeError, ValueError):
            raise ReviewUnavailable('Zendesk returned an unreadable response. Nothing was changed.') from None
    if not isinstance(value, dict) or value.get('error') or value.get('_error'):
        raise ReviewUnavailable('Zendesk read failed. Check the local connection; nothing was changed.')
    return value


class ReadClient:
    """Persistent newline JSON-RPC stdio connection; read requests only."""
    def __init__(self, config_path=None, timeout=25):
        self.config_path = config_path
        self.timeout = timeout
        self.lock = threading.RLock()
        self.pending_lock = threading.Lock()
        self.pending = {}
        self.process = None
        self.sequence = 0
        self.configuration_hash = None

    def close(self):
        with self.lock:
            process, self.process = self.process, None
            if process:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        process.kill(); process.wait(timeout=2)
                for stream in (process.stdin, process.stdout):
                    if stream:
                        stream.close()

    def _read(self, process):
        try:
            for line in process.stdout:
                try:
                    message = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(message, dict):
                    continue
                with self.pending_lock:
                    target = self.pending.get(message.get('id'))
                if target:
                    target.put(message)
        except (ValueError, OSError):
            pass
        finally:
            with self.pending_lock:
                if self.process is process:
                    for target in self.pending.values():
                        target.put({'error': {'message': 'Connection closed'}})

    def _rpc(self, method, params):
        self.sequence += 1
        ident, target = self.sequence, queue.Queue()
        with self.pending_lock:
            self.pending[ident] = target
        try:
            self.process.stdin.write(json.dumps({'jsonrpc':'2.0', 'id':ident, 'method':method, 'params':params})+'\n')
            self.process.stdin.flush()
            reply = target.get(timeout=self.timeout)
            if reply.get('error'):
                raise ReviewUnavailable('Zendesk is unavailable. No ticket was changed.')
            return reply.get('result', {})
        except (queue.Empty, OSError, ValueError):
            raise ReviewUnavailable('Zendesk read timed out or disconnected. No ticket was changed.') from None
        finally:
            with self.pending_lock:
                self.pending.pop(ident, None)

    def _start(self):
        path = Path(self.config_path or os.environ.get('SKILL_ROUTER_MCP_CONFIG', Path.home()/'.cursor/mcp.json'))
        try:
            raw = path.read_bytes()
            config = json.loads(raw).get('mcpServers', {}).get('zendesk', {})
            if (not isinstance(config.get('command'), str) or not config['command']
                    or config.get('disabled') or config.get('url')
                    or not isinstance(config.get('args', []), list)
                    or not all(isinstance(arg, str) for arg in config.get('args', []))):
                raise ValueError()
            revision = hashlib.sha256(raw).hexdigest()
        except (OSError, ValueError, AttributeError, TypeError):
            raise ReviewUnavailable('The local Zendesk stdio connection is not configured. Manual ticket entry is still available.') from None
        if self.process and self.process.poll() is None and revision == self.configuration_hash:
            return
        self.close()
        try:
            self.process = subprocess.Popen([config['command'], *config.get('args', [])],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                text=True, bufsize=1, env={**os.environ, **config.get('env', {})})
            threading.Thread(target=self._read, args=(self.process,), daemon=True).start()
            self._rpc('initialize', {'protocolVersion':'2024-11-05', 'capabilities':{},
                'clientInfo':{'name':'skill-router-ticket-review', 'version':'1.0'}})
            self.process.stdin.write(json.dumps({'jsonrpc':'2.0', 'method':'notifications/initialized'})+'\n')
            self.process.stdin.flush()
            self.configuration_hash = revision
        except (OSError, ValueError, TypeError):
            self.close()
            raise ReviewUnavailable('The local Zendesk connection could not start. Nothing was changed.') from None

    def call(self, name, arguments):
        if name not in READ_TOOLS:
            raise ReviewUnavailable('Ticket review permits reads only. Submission is not enabled.')
        with self.lock:
            try:
                self._start()
                return decode_result(self._rpc('tools/call', {'name':name, 'arguments':arguments}))
            except ReviewUnavailable:
                self.close()
                raise


client = ReadClient()
atexit.register(client.close)


def _text(value, limit=300):
    return str(value or '')[:limit]


def summary(ticket):
    number = ticket_id(ticket.get('id'))
    requester = ticket.get('requester') if isinstance(ticket.get('requester'), dict) else {}
    via = ticket.get('via') if isinstance(ticket.get('via'), dict) else {}
    # Never infer a destination from property participants, names or body text.
    return {'ticket_id':number, 'subject':_text(ticket.get('subject')),
        'status':_text(ticket.get('status'), 40), 'updated_at':_text(ticket.get('updated_at'), 60),
        'requester_id':ticket.get('requester_id') or requester.get('id'),
        'requester_name':_text(requester.get('name'), 150),
        'requester_email':_text(requester.get('email'), 254),
        'channel':_text(via.get('channel') or ticket.get('channel'), 40),
        'url':f'https://opendoor.zendesk.com/agent/tickets/{number}'}


def list_tickets(page=1, reader=None):
    if isinstance(page, bool) or not isinstance(page, int) or not 1 <= page <= 100:
        raise ReviewUnavailable('Choose a valid ticket-list page.')
    data = (reader or client.call)('list_view_tickets', {'view':'my_active_tickets', 'per_page':20, 'page':page, 'cep_only':False})
    rows = data.get('tickets')
    if not isinstance(rows, list):
        raise ReviewUnavailable('Zendesk did not return a ticket list. Manual entry is still available.')
    # A ticket's creation channel is not its reply destination. API-created
    # tickets also belong in My Tickets; listing never authorizes delivery.
    tickets = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        item = summary(row)
        tickets.append(item)
    return {'status':'finished', 'tickets':tickets, 'page':page,
        'has_more':bool(data.get('next_page') or data.get('has_more') or len(rows) == 20),
        'scope':'Connected Zendesk account · My active tickets', 'read_only':True,
        'submission_enabled':False}


def read_ticket(number, reader=None):
    number = ticket_id(number)
    read = reader or client.call
    # The connection serializes its RPC safely; this also permits a pooled reader
    # to overlap independent reads without a model round trip.
    with ThreadPoolExecutor(max_workers=2) as pool:
        ticket_future = pool.submit(read, 'get_ticket', {'ticket_id':int(number)})
        comments_future = pool.submit(read, 'get_ticket_comments', {'ticket_id':int(number), 'full':True})
        record, thread = ticket_future.result(), comments_future.result()
    ticket = record.get('ticket', record)
    if not isinstance(ticket, dict) or ticket_id(ticket.get('id')) != number:
        raise ReviewUnavailable('Zendesk returned a different ticket. Nothing was drafted or submitted.')
    if thread.get('ticket_id') is not None and ticket_id(thread['ticket_id']) != number:
        raise ReviewUnavailable('The conversation belongs to another ticket. Nothing was drafted or submitted.')
    rows = thread.get('comments')
    if not isinstance(rows, list):
        raise ReviewUnavailable('The ticket conversation could not be read. Nothing was drafted or submitted.')
    item = summary(ticket)
    comments, remaining = [], 24000
    for row in reversed(rows[-12:]):
        if not isinstance(row, dict) or remaining <= 0:
            continue
        body = _text(row.get('body'), min(6000, remaining))
        comments.append({'id':row.get('id'), 'body':body,
            'public':row.get('public') is True, 'created_at':_text(row.get('created_at'), 60),
            'author_id':row.get('author_id'), 'truncated':len(str(row.get('body') or '')) > len(body)})
        remaining -= len(body)
    comments.reverse()
    public = [row for row in rows if isinstance(row, dict) and row.get('public') is True]
    requester = item.get('requester_id')
    customer = next((row for row in reversed(public) if type(requester) is int and row.get('author_id') == requester), None)
    latest_customer = None
    if customer is not None:
        body = _text(customer.get('body'), 6000)
        latest_customer = {'id':customer.get('id'), 'author_id':customer.get('author_id'),
            'body':body, 'created_at':_text(customer.get('created_at'), 60),
            'truncated':len(str(customer.get('body') or '')) > len(body)}
    incoming = public[-1] if public else {}
    incoming_id = incoming.get('id') if type(requester) is int and incoming.get('author_id') == requester else None
    item.update(latest_customer_message=latest_customer,
        incoming_id=incoming_id if type(incoming_id) is int and incoming_id > 0 else None)
    item.update(comments=comments, tags=[_text(tag, 80) for tag in ticket.get('tags', [])[:40]] if isinstance(ticket.get('tags'), list) else [],
        omitted_comments=len(rows)-len(comments),
        coverage='Partial preview: at most 12 recent comments and 24,000 body characters. Truncation is marked. Other channels and property context are not included.',
        checked_at=time.time(), read_only=True, submission_enabled=False)
    return {'status':'finished', 'ticket':item, 'review_id':snapshots.put(item)}
