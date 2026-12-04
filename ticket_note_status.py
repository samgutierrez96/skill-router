"""Fresh, receipt-bound CONTACT observations for tickets. No model or writes to OpsHub.

Status is separate from saved answers, drafts, sends, source saves and workflow
completion. An outside completion is admitted only against the frozen original
caller, property and note fields and then read back from that same CONTACT.
"""
import copy
from datetime import datetime, timezone
import re
import threading
import time

import note_receipts
import note_status
import opshub_messages as contacts

TTL = 60
INTERVAL = 30
_locks = {}
_lock = threading.Lock()
CUSTOMER = re.compile(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}')
PROPERTY = re.compile(r'https://opshub\.apps\.opendoor\.com/property/[A-Za-z0-9-]{1,200}(?:/flip/[A-Za-z0-9-]{1,200})?')


def receipt(value):
    if (not isinstance(value, dict) or set(value) != {'note_id','customer_url','body_sha256'}
            or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', str(value.get('note_id','')))
            or not CUSTOMER.fullmatch(str(value.get('customer_url','')))
            or not re.fullmatch(r'[a-f0-9]{64}', str(value.get('body_sha256','')))):
        raise ValueError('A complete existing CONTACT-note receipt is required. Nothing was posted.')
    return copy.deepcopy(value)


def first_fields(body):
    value = note_status.saved_note(body)
    return value.split('Solution Offered:',1)[0].strip() if value else ''


def scope(text, body, target, review=None):
    properties = set(PROPERTY.findall(body))
    if not properties:
        raise ValueError('The original property link is missing. No verification was attached.')
    outside = re.sub(r'https?://\S+', ' ', text)
    phones = {contacts._phone(value) for value in re.findall(r'\+[1-9][0-9]{7,14}(?!\d)', outside)} - {''}
    emails = {contacts._email(value) for value in re.findall(r'[^\s<>"\[\]@]+@[^\s<>"\[\]@]+\.[A-Za-z]{2,}',outside)} - {''}
    if not phones and not emails and review:
        emails = {contacts._email(review.get('requester_email'))} - {''}
        phones = {contacts._phone(review.get('requester_phone'))} - {''}
    if len(phones) > 1 or len(emails) > 1 or not (phones or emails):
        raise ValueError('The original caller contact is missing or ambiguous. No verification was attached.')
    return {'customer_url':target, 'phone':next(iter(phones),''), 'email':next(iter(emails),''),
            'properties':sorted(properties), 'first_fields':first_fields(body)}


def prepare(item, origin, supplied, body, context_version):
    supplied = receipt(supplied)
    body = note_status.saved_note(body)
    if not body or note_receipts.body_hash(body) != supplied['body_sha256']:
        raise ValueError('The saved full note does not match its receipt. Nothing was changed.')
    turns = [row for row in item['turns'] if row.get('role') == 'user' and row.get('request_id') == origin]
    if len(turns) != 1:
        raise ValueError('The original saved request is unavailable. No status was changed.')
    original = turns[0]
    text = original['text']
    baseline = note_status.saved_note(text[text.find('Property Address:'):]) if 'Property Address:' in text else None
    if not baseline:
        baseline = note_status.saved_note(text)
    properties = set(PROPERTY.findall(body))
    if (set(CUSTOMER.findall(text)) != {supplied['customer_url']}
            or not properties or not properties.issubset(set(PROPERTY.findall(text)))
            or not baseline or first_fields(baseline) != first_fields(body)
            or f'https://opendoor.zendesk.com/agent/tickets/{item["ticket_id"]}' not in body):
        raise ValueError('The receipt does not match this original caller, property and complete note. No status was changed.')
    return {'version':1, 'origin_request_id':origin, 'context_version':context_version,
        'started_at':original['at'], 'receipt':supplied, 'body':body,
        'scope':scope(text,body,supplied['customer_url'])}


def verify(tracking, reader=None, now=None):
    read = reader or note_status.client.call
    now = time.time() if now is None else now
    base = {'version':1, 'origin_request_id':tracking['origin_request_id'],
        'context_version':tracking['context_version'], 'checked_at':now,
        'valid_until':now+TTL, 'read_only':True}
    try:
        expected = receipt(tracking['receipt'])
        identity = expected['customer_url'].rsplit('/',1)[1]
        data = read('call_operation',{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':identity}})
        customer = contacts._at(data,'customerService','get','customer')
        assert contacts._complete(data) and isinstance(customer,dict) and customer.get('uuid') == identity
        current_phones = {contacts._phone(contacts._at(customer,'primaryPhoneNumber','number','value'))}
        current_phones.update(contacts._phone(contacts._at(row,'number','value'))
            for row in customer.get('otherPhoneNumbers',[]) if isinstance(row,dict))
        caller = tracking['scope']
        assert not caller['phone'] or caller['phone'] in current_phones
        assert not caller['email'] or caller['email'] == contacts._email(contacts._at(customer,'primaryEmail','address','value'))
        data = read('call_operation',{'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT','contextIdentifiers':[identity]}})
        found = contacts._at(data,'notes','searchNotes')
        assert contacts._complete(data) and isinstance(found,dict) and isinstance(found.get('notes'),list)
        assert type(found.get('numResults')) is int and found['numResults'] == len(found['notes'])
        matches = [row for row in found['notes'] if row.get('id') == expected['note_id']
            and row.get('contextIdentifier') == identity and isinstance(row.get('body'),str)
            and note_receipts.body_hash(row['body']) == expected['body_sha256']
            and row.get('contextType','CONTACT') == 'CONTACT']
        assert len(matches) == 1
        note = matches[0]
        created = datetime.fromisoformat(note['createdAt'].replace('Z','+00:00'))
        assert created.tzinfo and tracking['started_at']-60 <= created.timestamp() <= now+60
        assert first_fields(note['body']) == caller['first_fields']
        assert set(caller['properties']).issubset(set(PROPERTY.findall(note['body'])))
        return {**base, 'state':'confirmed', 'receipt':expected, 'created_at':note['createdAt'],
            'message':'OpsHub note verified on the original customer page. Nothing was posted again.'}
    except Exception:
        return {**base, 'state':'unavailable',
            'message':'Current OpsHub note verification is unavailable or no longer matches. Nothing was posted or retried.'}


def track_action(item, action, result, context_version):
    """Capture only this action's real MCP receipt/body, never assistant prose."""
    rows = result.pop('note_bodies',[])
    receipts = result.get('note_receipts',[])
    matches = [row for row in rows if isinstance(row,dict) and row.get('receipt') in receipts]
    if len(matches) != 1:
        return
    try:
        expected = receipt(matches[0]['receipt'])
        body = note_status.saved_note(matches[0]['body'])
        assert body and note_receipts.body_hash(body) == expected['body_sha256']
        own = [row for row in item['turns'] if row.get('role')=='user' and row.get('request_id')==action['origin_request_id']]
        assert len(own)==1
        text = own[0]['text']
        retained = next((row['text'] for row in reversed(item['turns']) if row.get('role')=='user'
            and expected['customer_url'] in row.get('text','')),text)
        caller = scope(retained,body,expected['customer_url'],item.get('ticket_review'))
        item['opshub_note_tracking'] = {'version':1,'origin_request_id':action['origin_request_id'],
            'context_version':context_version,'started_at':own[0]['at'],
            'receipt':expected,'body':body,'scope':caller}
        item.pop('opshub_note_status',None)
    except (ValueError,KeyError,TypeError,AssertionError):
        return  # The original action receipt remains intact; no guessed status.


def public(item, context_version, now=None):
    tracking = item.get('opshub_note_tracking')
    observed = item.get('opshub_note_status')
    if not tracking:
        return None
    now = time.time() if now is None else now
    if tracking['context_version'] != context_version:
        return {'version':1,'state':'context_changed','context_version':context_version,
            'message':'An earlier note has a receipt, but this conversation changed. Current note verification is not confirmed.'}
    result = copy.deepcopy(observed or {'version':1,'state':'waiting','context_version':context_version,
        'origin_request_id':tracking['origin_request_id'],'message':'Checking the existing OpsHub note automatically…'})
    if result['state'] == 'confirmed' and now > result.get('valid_until',0):
        result.update(state='stale',message='Earlier OpsHub verification is out of date. Checking again automatically…')
    result['ticket_id'] = item['ticket_id']
    result['posted_body'] = tracking['body']
    return result


def refresh(chats, number, expected_version, *, candidate=None, reader=None, now=None, force=False):
    now = time.time() if now is None else now
    with _lock:
        gate = _locks.setdefault((str(chats.path),number),threading.Lock())
    with gate:
        with chats.lock:
            item = chats.items.get(number)
            if not item or item.get('running') or chats._context_version(item) != expected_version:
                raise ValueError('The original ticket changed or is working. No status was changed.')
            tracking = prepare(item,candidate['origin_request_id'],candidate['receipt'],candidate['body'],expected_version) if candidate else copy.deepcopy(item.get('opshub_note_tracking'))
            if not tracking:
                return None
            if tracking['context_version'] != expected_version:
                return public(item,expected_version,now)
            frozen = copy.deepcopy(item)
            previous = item.get('opshub_note_status') or {}
            if not candidate and not force and now-previous.get('checked_at',0) < INTERVAL:
                return public(item,expected_version,now)
        observed = verify(tracking,reader,now)
        if candidate and observed['state'] != 'confirmed':
            raise ValueError(observed['message'])
        with chats.lock:
            if chats.items.get(number) != frozen or chats._context_version(chats.items[number]) != expected_version:
                raise ValueError('The original ticket changed during verification. No status was changed.')
            item = chats.items[number]
            before = copy.deepcopy(item)
            item.update(opshub_note_tracking=tracking,opshub_note_status=observed)
            try:
                chats._save()
            except OSError:
                item.clear();item.update(before)
                raise
            return public(item,expected_version,now)
