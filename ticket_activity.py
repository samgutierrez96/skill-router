"""Display-only inbound reply detection. Never drafts, writes or marks messages read."""
from concurrent.futures import ThreadPoolExecutor
import threading
import time

from zendesk_notes import NoteAPI, user_records
from zendesk_review import ReviewUnavailable, requester_author_ids, ticket_id

_cache = {}
_lock = threading.Lock()


def reply_received(ticket, data, requester_ids=None):
    """A follow-up public requester message, not an initial message or agent note.

    Unknown authors and partial evidence never establish a reply. This is not an
    unread flag: Zendesk does not supply per-operator read state here.
    """
    rows = data.get('comments')
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ReviewUnavailable('Reply activity could not be verified.')
    public = [row for row in rows if row.get('public') is True]
    requester = ticket.get('requester_id')
    accepted = set(requester_ids) if requester_ids else (
        {requester} if type(requester) is int and requester > 0 else set())
    latest = public[0] if public else {}
    if not accepted:
        raise ReviewUnavailable('The requester could not be verified for reply activity.')
    follow_up = len(public) > 1
    if not follow_up and data.get('next_page'):
        # A bounded page cannot prove there was an earlier public message.
        # Do not promote an old initial message based only on an update stamp.
        return False
    return bool(follow_up and latest.get('author_id') in accepted)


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

    def load(number):
        ticket = tickets.get(number)
        if ticket is None:
            return {'ticket_id':number, 'available':False}
        # Cache display metadata only, scoped to the authenticated session and
        # current requester/update stamp. No bodies or customer identity persist.
        key = (api.session_hash, number, ticket.get('updated_at'), ticket.get('requester_id'))
        with _lock:
            cached = _cache.get(key)
        if cached and time.monotonic() - cached[0] < 30:
            return {'ticket_id':number, 'available':True, 'record':dict(cached[1])}
        try:
            comments = api._request('GET', f'/api/v2/tickets/{number}/comments.json?sort_order=desc&per_page=20')
        except ReviewUnavailable:
            return {'ticket_id':number, 'available':False}
        return {'ticket_id':number, 'available':True, 'cache_key':key,
                'ticket':ticket, 'comments':comments}

    with ThreadPoolExecutor(max_workers=4) as pool:
        loaded = list(pool.map(load, numbers))

    # Resolve a merged duplicate requester record once for the whole batch, and
    # only for a public author that already failed the strict requester-id check.
    # Any failure keeps that ticket on the strict rule.
    wanted = set()
    for item in loaded:
        if not item.get('available') or 'comments' not in item:
            continue
        rows = item['comments'].get('comments') if isinstance(item['comments'], dict) else None
        public = [row for row in (rows if isinstance(rows, list) else [])
            if isinstance(row, dict) and row.get('public') is True
            and type(row.get('author_id')) is int and row['author_id'] > 0]
        # Only the newest public message decides the reply and draft fields. An
        # agent-answered ticket therefore costs no extra identity read.
        author = public[0]['author_id'] if public else None
        requester = item['ticket'].get('requester_id')
        if author is None or author == requester:
            continue
        wanted.add(author)
        # The comparison name is not carried by the list payload, so the
        # ticket's own requester record joins the same bounded roster read.
        if type(requester) is int and requester > 0:
            wanted.add(requester)
    roster = {}
    if wanted:
        try:
            # The bulk read omits a deactivated record, so merged duplicates are
            # read individually by that helper; failure keeps the strict rule.
            resolved = user_records(api, sorted(wanted))
            roster = {user['id']: user for user in resolved
                if isinstance(user, dict) and type(user.get('id')) is int}
        except Exception:
            roster = {}

    result = []
    for item in loaded:
        if not item.get('available'):
            result.append({'ticket_id':item['ticket_id'], 'available':False})
            continue
        if 'record' in item:
            result.append(dict(item['record']))
            continue
        ticket, comments = item['ticket'], item['comments']
        rows = comments.get('comments') if isinstance(comments, dict) else None
        accepted = requester_author_ids(ticket, rows, '',
            lambda ids: [roster[value] for value in ids if value in roster], api=api)
        public = [row for row in rows if isinstance(row, dict) and row.get('public') is True] if isinstance(rows, list) else []
        latest = public[0] if public else {}
        record = {'ticket_id':item['ticket_id'], 'available':True,
            'reply_received':reply_received(ticket, comments, accepted)}
        draft_id = latest.get('id') if latest.get('author_id') in accepted else None
        # Initial messages can need a draft without being follow-up replies.
        # Keep the existing reply/unread semantics unchanged.
        record['draft_incoming_id'] = draft_id if type(draft_id) is int and draft_id > 0 else None
        incoming_id = public[0].get('id') if record['reply_received'] and public else None
        record['incoming_id'] = incoming_id if type(incoming_id) is int and incoming_id > 0 else None
        # Display ordering uses the actual requester message, never a draft,
        # assignment, internal note or ticket updated_at timestamp.
        record['incoming_at'] = str(public[0].get('created_at') or '')[:60] if record['incoming_id'] else None
        record['checked_at'] = time.time()
        with _lock:
            if len(_cache) >= 200:
                _cache.clear()
            _cache[item['cache_key']] = (time.monotonic(), dict(record))
        result.append(record)
    return {'status':'finished', 'tickets':result, 'read_only':True}
