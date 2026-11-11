"""Display-only inbound reply detection. Never drafts, writes or marks messages read."""
from concurrent.futures import ThreadPoolExecutor
import threading
import time

from zendesk_notes import NoteAPI
from zendesk_review import ReviewUnavailable, ticket_id

_cache = {}
_lock = threading.Lock()


def reply_received(ticket, data):
    """A follow-up public requester message, not an initial message or agent note.

    Unknown authors and partial evidence never establish a reply. This is not an
    unread flag: Zendesk does not supply per-operator read state here.
    """
    rows = data.get('comments')
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ReviewUnavailable('Reply activity could not be verified.')
    public = [row for row in rows if row.get('public') is True]
    requester = ticket.get('requester_id')
    latest = public[0] if public else {}
    known = type(requester) is int and requester > 0
    if not known:
        raise ReviewUnavailable('The requester could not be verified for reply activity.')
    follow_up = len(public) > 1
    if not follow_up and data.get('next_page'):
        # A bounded page cannot prove there was an earlier public message.
        # Do not promote an old initial message based only on an update stamp.
        return False
    return bool(follow_up and latest.get('author_id') == requester)


def read_activity(numbers, api_factory=NoteAPI):
    if not isinstance(numbers, list) or not 1 <= len(numbers) <= 20:
        raise ReviewUnavailable('Choose between 1 and 20 inbox tickets.')
    numbers = list(dict.fromkeys(ticket_id(value) for value in numbers))
    api = api_factory()
    data = api._request('GET', '/api/v2/tickets/show_many.json?ids=' + ','.join(numbers))
    rows = data.get('tickets')
    if not isinstance(rows, list):
        raise ReviewUnavailable('Reply activity could not be verified.')
    tickets = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ReviewUnavailable('Reply activity could not be verified.')
        number = ticket_id(row.get('id'))
        if number not in numbers or number in tickets:
            raise ReviewUnavailable('Reply activity did not match the inbox tickets.')
        tickets[number] = row

    def inspect(number):
        ticket = tickets.get(number)
        if ticket is None:
            return {'ticket_id':number, 'available':False}
        # Cache display metadata only, scoped to the authenticated session and
        # current requester/update stamp. No bodies or customer identity persist.
        key = (api.session_hash, number, ticket.get('updated_at'), ticket.get('requester_id'))
        with _lock:
            cached = _cache.get(key)
        if cached and time.monotonic() - cached[0] < 30:
            return dict(cached[1])
        try:
            comments = api._request('GET', f'/api/v2/tickets/{number}/comments.json?sort_order=desc&per_page=20')
            item = {'ticket_id':number, 'available':True, 'reply_received':reply_received(ticket, comments)}
            public = [row for row in comments['comments'] if row.get('public') is True]
            incoming_id = public[0].get('id') if item['reply_received'] and public else None
            item['incoming_id'] = incoming_id if type(incoming_id) is int and incoming_id > 0 else None
        except ReviewUnavailable:
            return {'ticket_id':number, 'available':False}
        with _lock:
            if len(_cache) >= 200:
                _cache.clear()
            _cache[key] = (time.monotonic(), item)
        return dict(item)

    with ThreadPoolExecutor(max_workers=4) as pool:
        result = list(pool.map(inspect, numbers))
    return {'status':'finished', 'tickets':result, 'read_only':True}
