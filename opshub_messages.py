"""Read-only OpsHub SMS context for an independently verified Zendesk requester.

No model, persistent message cache, sends, posts, profile merges or task writes.
Customer matches come from current ticket contacts, never names or message prose.
"""
import atexit
import copy
from datetime import datetime
import json
import re
import threading
import time

from hosted_opshub import ReadClient
from zendesk_review import ReviewUnavailable, ReviewSignInRequired, decode_result, ticket_id


def _message_error_text(result):
    if not isinstance(result, dict):
        return ''
    content = result.get('content', [])
    content = content if isinstance(content, list) else []
    if result.get('isError'):
        return ' '.join(str(row.get('text', '')) for row in content if isinstance(row, dict)).casefold()
    data = result.get('structuredContent')
    if isinstance(data, dict) and isinstance(data.get('result'), list):
        return _message_error_text({'content':data['result']})
    if not isinstance(data, dict):
        try:
            data = json.loads(next(row['text'] for row in content
                if isinstance(row, dict) and row.get('type') == 'text'))
        except (ValueError, TypeError, KeyError, StopIteration):
            return ''
    return ' '.join(json.dumps(data.get(key), default=str) for key in ('error','_error','errors')).casefold() if isinstance(data, dict) else ''


def _decode_message_result(result):
    try:
        data = decode_result(result)
        if not _complete(data):
            raise ReviewUnavailable('Incomplete OpsHub response.')
        return data
    except ReviewUnavailable:
        # Inspect only failed envelopes, never message prose. Do not expose the
        # connector's raw response (which can include credentials or payloads).
        error = _message_error_text(result)
        if any(marker in error for marker in ('auth redirect', 'auth failed (401)', 'auth failed (403)',
                'http 401', 'http 403', 'session expired', 'session has expired',
                'cookie is expired', 'cookie likely expired', 'refresh your ops hub cookie')):
            raise ReviewSignInRequired('OpsHub sign-in has expired. Reconnect OpsHub to load history. Nothing was changed.') from None
        raise


def _uuid(value):
    return isinstance(value, str) and bool(re.fullmatch(
        r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', value))


def _email(value):
    value = value.strip().casefold() if isinstance(value, str) else ''
    return value if len(value) <= 254 and re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', value) else ''


def _phone(value):
    # No invented country code. A complete E.164 contact is required.
    value = re.sub(r'[\s().-]', '', value) if isinstance(value, str) else ''
    return value if re.fullmatch(r'\+[1-9][0-9]{7,14}', value) else ''


def _search_phone_matches(value, expected):
    """WebCustomer.phone_numbers is a formatted String, not an E.164 list.

    Older captures may supply a list. These are search candidates only: callers
    still require the separate current-profile read before using the customer.
    A national US representation is comparable only to an explicit +1 caller.
    """
    if isinstance(value, str):
        if len(value) > 4000:
            return False
        values = re.split(r'[,;|\n]', value)
    elif isinstance(value, list):
        values = value
    else:
        return False
    if len(values) > 20 or any(not isinstance(item, str) for item in values):
        return False
    for item in values:
        normalized = _phone(item)
        if not normalized and expected.startswith('+1') and len(expected) == 12:
            raw = re.sub(r'[\s().-]', '', item)
            if re.fullmatch(r'[0-9]{10}', raw):
                normalized = '+1' + raw
            elif re.fullmatch(r'1[0-9]{10}', raw):
                normalized = '+' + raw
        if normalized and normalized == expected:
            return True
    return False


def _complete(value):
    if isinstance(value, dict):
        if any(value.get(key) for key in ('errors','error','_error','isError','truncated','_truncated','has_more','hasMore','next_page','next_cursor','_dry_run')):
            return False
        return all(_complete(item) for item in value.values())
    if isinstance(value, list):
        return all(_complete(item) for item in value)
    return True


class MessageReadClient(ReadClient):
    def __init__(self, config_path=None, timeout=25):
        super().__init__(config_path, timeout)

    def call(self, name, arguments):
        allowed = False
        if isinstance(arguments, dict):
            if name == 'list_customers' and arguments.get('limit') == 5:
                allowed = (set(arguments) in ({'email','limit'}, {'phone','limit'})
                    and bool(_email(arguments.get('email')) or _phone(arguments.get('phone'))
                        or re.fullmatch(r'[0-9]{10}', str(arguments.get('phone', '')))))
            elif name == 'get_thread':
                allowed = set(arguments) == {'customer_uuid','limit'} and _uuid(arguments['customer_uuid']) and arguments['limit'] == 50
            elif name == 'call_operation':
                variables = arguments.get('variables')
                allowed = (set(arguments) == {'operation_name','variables'}
                    and arguments['operation_name'] == 'GetRespondToSmsCustomer'
                    and isinstance(variables, dict) and set(variables) == {'uuid'} and _uuid(variables['uuid']))
        if not allowed:
            raise ReviewUnavailable('OpsHub conversation context permits scoped customer and SMS reads only.')
        with self.lock:
            try:
                self._start()
                data = _decode_message_result(self._rpc('tools/call', {'name':name, 'arguments':arguments}))
                return data
            except ReviewSignInRequired:
                self.close()
                raise
            except ReviewUnavailable:
                self.close()
                raise ReviewUnavailable('OpsHub messages could not be verified. Check the OpsHub MCP connection. Nothing was changed.') from None


client = MessageReadClient()
atexit.register(client.close)


def _at(value, *keys):
    for key in keys:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


def _stamp(value):
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return parsed.timestamp() if parsed.tzinfo else None
    except (ValueError, TypeError, AttributeError, OverflowError):
        return None


class PreviewReads:
    """Reuse only server-read SMS, never browser-supplied rows or display grouping."""
    def __init__(self):
        self.lock = threading.Lock()
        self.items = {}

    def read(self, number):
        number = ticket_id(number)
        token = object()
        with self.lock:
            # A failed or overlapping refresh must not resurrect an older read.
            self.items.pop(number, None)
            while len(self.items) >= 20:
                self.items.pop(next(iter(self.items)))
            self.items[number] = (token, None)
        data = read_thread(number)
        with self.lock:
            if self.items.get(number) == (token, None) and data.get('connection_status') == 'connected':
                self.items[number] = (token, copy.deepcopy(data))
        return data

    def evidence(self, review, max_age):
        number = review['ticket_id']
        with self.lock:
            _, data = self.items.get(number, (None, None))
            if not data or not 0 <= time.time() - data['checked_at'] <= max_age:
                return None
        phone = _phone(review.get('requester_phone'))
        if (not phone or data['ticket_id'] != number or data['requester_id'] != review['requester_id']
                or data['requester_phone'] != phone or data['requester_email'] != _email(review.get('requester_email'))
                or not data['single_requester_phone'] or data['unverified_messages'] or not data['messages']
                or any(row['truncated'] or not row['body'].strip() for row in data['messages'])):
            return None
        latest = review['latest_customer_message']
        stamp = _stamp(latest.get('created_at'))
        if stamp is None:
            return None
        # Require a unique mirror of the actual incoming message. Only hand off
        # that exchange, not unrelated older history for the same customer.
        matches = [i for i, row in enumerate(data['messages']) if row['direction'] == 'inbound'
                   and row['body'].strip() == latest['body'].strip()
                   and abs(_stamp(row['created_at']) - stamp) <= 60]
        if len(matches) != 1:
            return None
        start = matches[0]
        rows = data['messages'][start:]
        if len(rows) < 2 or any(_stamp(a['created_at']) >= _stamp(b['created_at'])
                                for a, b in zip(rows, rows[1:])):
            return None
        return {'ticket_id':number, 'requester_id':data['requester_id'], 'incoming_id':review['incoming_id'],
                'customer_id':data['customer_id'], 'checked_at':data['checked_at'],
                'valid_until':data['checked_at'] + max_age, 'read_only':True,
                'coverage':'Exact inbound and subsequent verified SMS only; earlier history and other channels excluded.',
                'messages':copy.deepcopy(rows)}


preview_reads = PreviewReads()


def read_thread(number, *, zendesk_reader=None, opshub_reader=None):
    import zendesk_review
    number = ticket_id(number)
    zd = zendesk_reader or zendesk_review.client.call
    read = opshub_reader or client.call
    record = zd('get_ticket', {'ticket_id':int(number)})
    ticket = record.get('ticket', record)
    if not isinstance(ticket, dict) or ticket_id(ticket.get('id')) != number:
        raise ReviewUnavailable('The customer record did not match this ticket. No messages were connected.')
    requester = ticket.get('requester')
    if (not isinstance(requester, dict) or type(ticket.get('requester_id')) is not int
            or ticket['requester_id'] <= 0
            or ('id' in requester and (type(requester['id']) is not int or requester['id'] != ticket['requester_id']))):
        raise ReviewUnavailable('The ticket requester could not be verified. No messages were connected.')
    # Configured Zendesk get_ticket reads /users/{ticket.requester_id}.json and
    # embeds only name/email/phone. Its top-level requester_id is the binding;
    # a duplicate nested id is optional, never invented or required by Router.
    email, phone = _email(requester.get('email')), _phone(requester.get('phone'))
    base = {'status':'finished', 'ticket_id':number, 'requester_id':ticket['requester_id'],
        'requester_email':email, 'requester_phone':phone, 'source':'opshub', 'read_only':True,
        'checked_at':time.time(), 'messages':[]}
    def unresolved(reason, message):
        return {**base, 'connection_status':reason, 'message':message}
    if not email and not phone:
        return unresolved('missing_contact', 'A verified requester email or full international phone number is needed to connect OpsHub texts.')
    lookup = {'email':email, 'limit':5} if email else {'phone':phone, 'limit':5}
    search = read('list_customers', lookup)
    rows = _at(search, 'web', 'searchCustomers')
    if not _complete(search) or not isinstance(rows, list) or len(rows) > 5:
        return unresolved('unverified', 'OpsHub returned incomplete or too many customer matches. No texts were connected.')
    if not rows and not email and phone.startswith('+1') and len(phone) == 12:
        search = read('list_customers', {'phone':phone[2:], 'limit':5})
        rows = _at(search, 'web', 'searchCustomers')
        if not _complete(search) or not isinstance(rows, list) or len(rows) > 5:
            return unresolved('unverified', 'OpsHub customer matching is incomplete. No texts were connected.')
    candidates = set()
    for row in rows:
        if not isinstance(row, dict) or not _uuid(row.get('uuid')):
            return unresolved('unverified', 'An OpsHub customer match could not be verified. No texts were connected.')
        phones = row.get('phone_numbers')
        exact = _email(row.get('email')) == email if email else _search_phone_matches(phones, phone)
        if exact:
            candidates.add(row['uuid'])
    if not candidates:
        return unresolved('not_matched', 'No exact OpsHub customer match was found for this requester. No texts were connected.')
    if len(candidates) != 1:
        return unresolved('ambiguous', 'Multiple OpsHub customers match this requester. Resolve the customer match before connecting texts.')
    customer_id = candidates.pop()
    # Re-read the current customer contact, not just the search index hit.
    profile = read('call_operation', {'operation_name':'GetRespondToSmsCustomer', 'variables':{'uuid':customer_id}})
    customer = _at(profile, 'customerService', 'get', 'customer')
    if not _complete(profile) or not isinstance(customer, dict) or customer.get('uuid') != customer_id:
        return unresolved('unverified', 'The current OpsHub customer could not be verified. No texts were connected.')
    current_email = _email(_at(customer, 'primaryEmail', 'address', 'value'))
    current_phones = {_phone(_at(customer, 'primaryPhoneNumber', 'number', 'value'))}
    current_phones.update(_phone(_at(item, 'number', 'value')) for item in (customer.get('otherPhoneNumbers') or []) if isinstance(item, dict))
    if (email and current_email != email) or (not email and phone not in current_phones) or (phone and any(current_phones - {''}) and phone not in current_phones):
        return unresolved('contact_mismatch', 'The current customer contacts do not match this requester. No texts were connected.')
    data = read('get_thread', {'customer_uuid':customer_id, 'limit':50})
    rows = _at(data, 'odProtosCommunicationServicesCommunication', 'getSmsMessagesForCustomer', 'smsMessages')
    if not _complete(data) or not isinstance(rows, list):
        raise ReviewUnavailable('OpsHub did not return a complete SMS response. No messages were connected.')
    messages, seen, skipped = [], set(), 0
    same_phone = True
    for row in rows:
        if not isinstance(row, dict):
            skipped += 1; continue
        identity, stamp = row.get('id'), _stamp(row.get('createdAt'))
        direction = str(row.get('direction') or '').lower()
        status = str(row.get('status') or '').lower()
        counterparty = _phone(row.get('fromNumber') if direction == 'inbound' else row.get('toNumber'))
        # Unknown direction/status never becomes a claimed sent customer reply.
        if (not isinstance(identity, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', identity)
                or stamp is None or direction not in {'inbound','outbound'}
                or not counterparty or counterparty not in current_phones
                or (direction == 'outbound' and status not in {'sent','delivered','read'})
                or not isinstance(row.get('content'), (str, type(None)))):
            skipped += 1; continue
        if identity in seen:
            same_phone = False
            continue
        same_phone = same_phone and counterparty == phone
        seen.add(identity)
        body = row.get('content') or ''
        sender = _at(row, 'internalUser' if direction == 'outbound' else 'customer', 'fullName')
        messages.append({'id':identity, 'source':'opshub', 'direction':direction, 'body':body[:6000],
            'created_at':row['createdAt'], 'sender_name':sender[:150] if isinstance(sender, str) else '',
            'truncated':len(body) > 6000, 'delivery_status':status, '_stamp':stamp})
    messages.sort(key=lambda row:(row['_stamp'],row['id']))
    total = len(messages)
    messages = messages[-12:]
    remaining, bounded = 24000, []
    for message in reversed(messages):
        if remaining <= 0:
            break
        message['truncated'] = message['truncated'] or len(message['body']) > remaining
        message['body'] = message['body'][:remaining]; remaining -= len(message['body'])
        message.pop('_stamp'); bounded.append(message)
    bounded.reverse()
    return {**base, 'checked_at':time.time(), 'connection_status':'connected', 'customer_id':customer_id, 'messages':bounded,
        'omitted_messages':total-len(bounded), 'unverified_messages':skipped,
        'single_requester_phone':same_phone,
        'message':'OpsHub SMS history connected by verified requester contact. Read-only; drafts are unchanged.'}
