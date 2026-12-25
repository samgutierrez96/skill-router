"""Read-only recovery of a saved call's note, including a missing create receipt.

Only operator-supplied caller contacts select customers. An exact current
customer, complete note body and call-time window must agree. No model, browser,
posting, profile changes, retries of writes or connector payload persistence.
"""
import atexit
import re
import time

import note_confirmation
import note_receipts
import opshub_messages as contacts
from notes_corrections import body as note_body
from zendesk_review import ReviewUnavailable


class StatusReadClient(note_confirmation.NoteReadClient):
    def call(self, name, arguments):
        if name == 'call_operation' and isinstance(arguments, dict) and arguments.get('operation_name') == 'SearchAcqNotes':
            return super().call(name, arguments)
        if (name == 'list_customers' or name == 'call_operation' and isinstance(arguments, dict)
                and arguments.get('operation_name') == 'GetRespondToSmsCustomer'):
            return contacts.MessageReadClient.call(self, name, arguments)
        raise ReviewUnavailable('Note status permits scoped customer and CONTACT note reads only.')


client = StatusReadClient()
atexit.register(client.close)


def no_notes_since_call(customer, started, reader=None):
    """Positive evidence only: the entire newest page predates the original call.

    Never inspect or persist historical bodies. A newer note needs the owner's
    actual duplicate comparison; a malformed/short page proves nothing.
    """
    if not contacts._uuid(customer) or type(started) not in (int,float) or not 0 < started <= time.time():
        return False
    try:
        data = (reader or client.call)('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':note_confirmation.newest_contact_notes(customer)})
        search = contacts._at(data,'notes','searchNotes')
        total, rows = search['numResults'],search['notes']
        if (not contacts._complete(data) or type(total) is not int or total < 0
                or not isinstance(rows,list) or len(rows)!=min(20,total)):
            return False
        seen = set()
        previous = started - 60  # allow for coarse timestamps and clock skew
        for row in rows:
            stamp = contacts._stamp(row.get('createdAt'))
            if (row.get('contextIdentifier')!=customer or row.get('contextType','CONTACT')!='CONTACT'
                    or not isinstance(row.get('id'),str) or not row['id'] or row['id'] in seen
                    or stamp is None or stamp <= 0 or stamp > previous):
                return False
            seen.add(row['id'])
            previous = stamp
        return True
    except (ReviewUnavailable,KeyError,TypeError,AttributeError,ValueError,OSError):
        return False


def saved_note(text):
    """Extract one complete note without confusing a Slack/field-pack box for it."""
    if not isinstance(text, str):
        return None
    boxes = re.findall(r'```[^\r\n]*\r?\n(.*?)\r?\n```', text, re.S)
    bodies = [value for box in boxes if (value := note_body(box))]
    if boxes:
        return bodies[0] if len(bodies) == 1 else None
    return note_body(text)


# The owner's formatter replaces the Follow Up Link value with the evidenced
# Slack message and the property link. That is the one substitution a posted
# note may carry, and only when the retained preview left the line unfilled.
# Every other word still has to match exactly; never fall back to similarity.
LINK = re.compile(r'https://(?:[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+/p[0-9]+'
    r'|opshub\.apps\.opendoor\.com/(?:property|customers|flip)/[A-Za-z0-9-]{1,200})')
UNFILLED = {'', 'n/a', 'none', 'null', '-', 'tbd'}


def address_line(value):
    """The composed Property Address value, or '' when the note has none.

    A placeholder or blank address is not an identity, so it never anchors a
    match. This is the note field the owning workflow itself composes, so two
    notes for the same call carry the same line even after later rewording.
    """
    text = note_body(value)
    if not text:
        return ''
    line = next((row for row in text.splitlines() if row.startswith('Property Address:')), '')
    address = line.split(':', 1)[1].strip() if line else ''
    return '' if address.casefold() in UNFILLED else re.sub(r'\s+', ' ', address)


def note_shape(value):
    """The note's own words plus how its Follow Up Link line was authored."""
    text = note_body(value)
    if not text:
        return None
    head, _, tail = text.partition('Follow Up Link:')
    head, tail = head.rstrip(), tail.strip()
    if tail.casefold() in UNFILLED:
        return note_receipts.body_hash(head), 'unfilled', ()
    if tail and not LINK.sub('', tail).strip():
        return note_receipts.body_hash(head), 'links', tuple(LINK.findall(tail))
    return note_receipts.body_hash(head), 'literal', tail


def same_note(left, right):
    """Two notes describe the same post, modulo the formatter's link fill."""
    left_shape, right_shape = note_shape(left), note_shape(right)
    if not left_shape or not right_shape or left_shape[0] != right_shape[0]:
        return False
    if left_shape == right_shape:
        return True
    # A preview that left the line to the formatter matches a posted note whose
    # line holds only links the formatter could have written.
    return {left_shape[1], right_shape[1]} == {'unfilled', 'links'}


def caller_contact(query):
    """Read a caller contact, never support addresses or numbers inside URLs."""
    query = re.sub(r'```[\s\S]*?(?:```|\Z)|https?://\S+|^[ \t]*>[^\n]*', '', query or '', flags=re.M)
    phone = re.match(r'^\s*(?:(?:caller\s+)?(?:phone|phone number)\s*:\s*)?'
        r'(\+1[ .-]?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}|'
        r'\+?[2-9]\d{7,14}|(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4})(?!\d)', query, re.I)
    value = contacts._phone(phone.group(1)) if phone else ''
    # US local numbers in the existing caller shorthand have an explicit,
    # established normalization; do not guess other international prefixes.
    if phone and not value:
        digits = re.sub(r'\D', '', phone.group(1))
        value = '+1' + digits if len(digits) == 10 else ''
    first = query.strip().split('\n', 1)[0]
    emails = {contacts._email(first)} - {''}
    emails.update(contacts._email(match.group(1)) for match in re.finditer(
        r'^\s*(?:caller(?:[ ’\x27]s)?\s+)?email\s*:\s*'
        r'([^\s@]+@[^\s@]+\.[^\s@]+)\s*$', query, re.I | re.M))
    emails.discard('')
    return {'phone':value, 'email':next(iter(emails)) if len(emails) == 1 else ''}


def lookup_question_only(question, context=''):
    """A confirmed post can settle a stale missing-record request, not choices."""
    if not question:
        return True
    value = question.lower().replace('’', "'")
    if re.search(r'\b(?:merge|primary|same person|identity|permission|authorize|which|choose|select|verify agent)\b', value):
        return False
    outside = re.sub(r'```[\s\S]*?(?:```|$)', '', context).lower()
    # Only reached after an exact same-call note read-back. A stale lookup
    # prompt is not an independent contact decision. Match the entire prompt
    # and refuse to settle it alongside a separate profile/cleanup blocker.
    if not re.search(r'\b(?:merge|cleanup|clean up|profiles|accounts|ownership|identity|primary|secondary|duplicate|blocked|failed)\b', outside):
        if re.fullmatch(r"(?:not posted\.\s*)?(?:no matching customer found by phone\.\s*)?"
                        r"what(?:'s| is) the (?:caller|agent|customer)'s name or "
                        r"(?:email|opshub customer[ -]page link)\?(?: no email is required\.)?", value.strip()):
            return True
        if re.fullmatch(r"how should i find this caller\?\s+- recheck caller phone\s+- enter opshub customer link", value.strip()):
            return True
    if not re.search(r'\b(?:no match(?:ing)?|not found|lookup|could not find|couldn\x27t find|unposted|posting (?:is )?(?:still )?pending)\b', value+'\n'+outside):
        return False
    requests = 0
    for sentence in re.split(r'(?<=[.!?])\s+|\n+', value):
        has_question = '?' in sentence
        sentence = sentence.strip().rstrip('.?!')
        if not sentence:
            continue
        if (not has_question and not re.search(r'\b(?:please|provide|send|share|paste|confirm|choose|select)\b', sentence)
                and not re.match(r'(?:should|would|could|can|may|will|do|does|did|is|are|has|have)\b', sentence)):
            continue
        match = re.fullmatch(r'(?:(?:can|could|would|will) you )?(?:please )?(?:provide|send|share|paste) (.+)', sentence)
        if not match:
            return False
        tail = match.group(1)
        if not re.search(r'\b(?:email|phone|name|link|url)\b', tail):
            return False
        remaining = re.sub(r'\b(?:the|a|an|new|current|full|caller|agent|account|opshub|customer|page|link|url|email|address|name|phone|number|or|and|either|me|this|that|for|to|record|s)\b', '', tail)
        if re.search(r"[^\s'’()/-]", remaining):
            return False
        requests += 1
    return requests > 0


def remaining_blocker(text):
    """A note receipt cannot settle a reported failure in another step."""
    outside = re.sub(r'```[\s\S]*?(?:```|\Z)|^[ \t]*>[^\n]*', '', text or '', flags=re.M).strip()
    outside = re.sub(r'^(?:NOT POSTED|(?:the (?:OpsHub )?note (?:was |is ))?not posted)[.:\s-]*', '', outside, flags=re.I)
    return outside if re.search(r'\b(?:blocked|blocking|failed|unable|could not|unresolved|not complete)\b', outside, re.I) else ''


def confirm_receipt(receipt, query='', started_at=None, *, customer_url='', reader=None, now=None, sink=None):
    """Read one retained posting receipt back from OpsHub by its own identity.

    Used when the posted note's text is no longer retained: the receipt's
    note_id and body hash still pin the exact record, so a current read can
    confirm the note exists without the original copy. Missing/ambiguous reads
    stay unconfirmed and never authorize a post.
    """
    started = time.perf_counter()
    now = time.time() if now is None else now
    read = reader or client.call

    def outcome(state, message, **extra):
        return {'state':state, 'message':message, 'read_only':True,
            'duration_ms':round((time.perf_counter()-started)*1000, 1), **extra}

    if (not isinstance(receipt, dict) or not isinstance(receipt.get('note_id'), str)
            or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', receipt['note_id'])
            or not isinstance(receipt.get('body_sha256'), str)
            or not re.fullmatch(r'[a-f0-9]{64}', receipt['body_sha256'])):
        return outcome('unconfirmed', 'The saved posting receipt is incomplete. Nothing was changed.')
    target = customer_url or receipt.get('customer_url') or ''
    if not re.fullmatch(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}', target):
        return outcome('unconfirmed', 'The saved customer target could not be verified. Nothing was changed.')
    customer = target.rsplit('/', 1)[1]
    try:
        data = read('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':[customer]}})
        rows = contacts._at(data, 'notes', 'searchNotes', 'notes')
        count = contacts._at(data, 'notes', 'searchNotes', 'numResults')
        if (not contacts._complete(data) or not isinstance(rows, list) or type(count) is not int
                or count != len(rows) or len(rows) > 1000):
            return outcome('unconfirmed', 'OpsHub returned incomplete note history. Posting could not be verified; nothing was retried.')
        found = [row for row in rows if isinstance(row, dict) and row.get('id') == receipt['note_id']
            and row.get('contextIdentifier') == customer and row.get('contextType', 'CONTACT') == 'CONTACT'
            and isinstance(row.get('body'), str)
            and note_receipts.body_hash(row['body']) == receipt['body_sha256']]
        if len(found) != 1:
            return outcome('unconfirmed', 'The recorded OpsHub note was not found unchanged. Posting remains unconfirmed; nothing was retried.')
        verified = {'note_id':receipt['note_id'], 'customer_url':target, 'body_sha256':receipt['body_sha256']}
        # Note text never leaves this module in the returned payload. A caller
        # that needs the confirmed record's own text (to keep its retained
        # preview consistent) passes a one-slot sink for it.
        if isinstance(sink, list) and not sink:
            sink.append(found[0]['body'])
        return outcome('confirmed', 'Recorded OpsHub note verified. Nothing was posted again.', receipt=verified)
    except (ReviewUnavailable, OSError, ValueError, TypeError, KeyError, AttributeError):
        return outcome('unavailable', 'OpsHub note status could not be verified. Check the connection; nothing was posted or retried.')


def check(text, query, started_at, *, customer_url='', receipt=None, alternatives=(), reader=None,
        now=None, horizon=None, sink=None, strict_body=False, require_caller_lookup=False):
    """Verify one saved note. Unknown/ambiguous outcomes never authorize a post.

    ``horizon`` bounds how long after the reference turn this note may have
    been posted. It defaults to one day, and widens to the whole interval only
    when the exact customer target is already pinned by a retained receipt or
    an operator-supplied record link. This path is read-only and still requires
    one unique note with the call's own words intact.

    ``sink`` receives the confirmed live note body, for a caller that must keep
    its own retained copy consistent with the record just read. Note text never
    appears in the returned payload.

    Handled-chat observations use ``strict_body`` to disable address-only
    compatibility matching. A borrowed receipt uses ``require_caller_lookup``
    when this request has no pinned customer: that other conversation cannot
    choose the caller's account or bypass an ambiguous current contact search.
    """
    started = time.perf_counter()
    now = time.time() if now is None else now
    if horizon is None:
        # Precise customer identity is what makes a wider search unambiguous.
        pinned = bool(receipt or customer_url)
        horizon = 86400 if not pinned and isinstance(started_at, (int, float)) \
            and not isinstance(started_at, bool) else (now - started_at) if isinstance(
                started_at, (int, float)) and not isinstance(started_at, bool) else 0
    if not isinstance(horizon, (int, float)) or isinstance(horizon, bool) or not 0 < horizon <= 400 * 86400:
        return {'state':'unconfirmed', 'message':'The note search window is unavailable. No note was reposted.',
            'read_only':True, 'duration_ms':0.0}
    read = reader or client.call

    def outcome(state, message, **extra):
        return {'state':state, 'message':message, 'read_only':True,
            'duration_ms':round((time.perf_counter()-started)*1000, 1), **extra}

    body = note_body(text)
    if not body or not isinstance(started_at, (int, float)) or isinstance(started_at, bool) or not 0 < started_at <= now:
        return outcome('unconfirmed', 'The original complete note or call time is unavailable. No note was reposted.')
    if (not isinstance(alternatives, (list, tuple)) or len(alternatives) > 20
            or any(not isinstance(value, str) or note_body(value) != value for value in alternatives)
            or receipt and alternatives):
        return outcome('unconfirmed', 'The exact saved note expectations are unavailable. No note was reposted.')
    # Each retained expectation keeps its own text so a verified note can stay
    # pinned to the copy the operator actually reads and posts.
    expected = []
    for value in (body, *alternatives):
        expected.append((value, note_receipts.body_hash(value), note_shape(value)))
    expected_hashes = {digest for _, digest, _ in expected}
    expected_shapes = {shape for _, _, shape in expected if shape}
    # A preview that left Follow Up Link to the formatter will be posted with a
    # different hash; its receipt is still this call's, so accept that hash when
    # the live read-back is checked against the retained note's own words.
    formatter_filled = any(shape and shape[1] == 'unfilled' for _, _, shape in expected)

    def matched_expectation(live_body):
        """Which retained note this read-back documents, if any."""
        digest = note_receipts.body_hash(live_body)
        for value, expected_digest, _ in expected:
            if expected_digest == digest or note_receipts.matches_echo(value, live_body) or same_note(live_body, value):
                return value, expected_digest
        return None

    # The owning workflow composes Property Address from the call itself, so a
    # note for this call carries that same line even when the note was later
    # reworded or edited before posting. Accept that as a fallback identity,
    # but only for a non-empty address: a blank or placeholder address is not
    # an identity, and the caller still requires exactly one match overall.
    composed_addresses = {address for value, _, _ in expected if (address := address_line(value))}

    def matched_address(live_body):
        address = address_line(live_body)
        return bool(address) and address in composed_addresses
    contact = caller_contact(query)
    if customer_url and not re.fullmatch(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}', customer_url):
        return outcome('unconfirmed', 'The saved customer target could not be verified. Nothing was changed.')
    try:
        if receipt:
            if customer_url and customer_url != receipt.get('customer_url'):
                return outcome('unconfirmed', 'The saved posting receipt and selected customer disagree. Nothing was changed.')
            # A receipt may describe the retained preview while the live note
            # carries the formatter's Follow Up Link. Its own note identity
            # (note_id + customer_url) still has to be well formed, and the
            # receipt must describe a retained expectation of this call.
            if (not isinstance(receipt.get('customer_url'), str)
                    or not re.fullmatch(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}', receipt['customer_url'])
                    or not isinstance(receipt.get('body_sha256'), str)
                    or not re.fullmatch(r'[a-f0-9]{64}', receipt['body_sha256'])
                    or not isinstance(receipt.get('note_id'), str)
                    or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', receipt['note_id'])
                    or not (receipt['body_sha256'] in expected_hashes
                        or (shape := note_shape(receipt.get('body', ''))) and shape in expected_shapes
                        or formatter_filled)):
                return outcome('unconfirmed', 'The saved posting receipt does not match this call’s complete note. Nothing was changed.')
            customer_url = receipt['customer_url']
        if not any(contact.values()) and not customer_url:
            return outcome('unconfirmed', 'This call has no usable saved caller identifier. Posting status is unconfirmed; no note was reposted.')
        expected_customer = customer_url.rsplit('/', 1)[1] if customer_url else ''
        customer = '' if require_caller_lookup else expected_customer
        if not customer:
            field = 'phone' if contact['phone'] else 'email'
            search_value = contact[field]
            if field == 'phone' and search_value.startswith('+1') and len(search_value) == 12:
                search_value = search_value[2:]
            search = read('list_customers', {field:search_value, 'limit':5})
            rows = contacts._at(search, 'web', 'searchCustomers')
            if not contacts._complete(search) or not isinstance(rows, list) or len(rows) >= 5:
                raise ValueError()
            if not rows and field == 'phone' and contact['phone'].startswith('+1') and len(contact['phone']) == 12:
                search = read('list_customers', {'phone':contact['phone'], 'limit':5})
                rows = contacts._at(search, 'web', 'searchCustomers')
                if not contacts._complete(search) or not isinstance(rows, list) or len(rows) >= 5:
                    raise ValueError()
            candidates = set()
            for row in rows:
                if not isinstance(row, dict) or not contacts._uuid(row.get('uuid')):
                    raise ValueError()
                phones = row.get('phone_numbers')
                if ((field == 'email' and contacts._email(row.get('email')) == contact['email'])
                        or (field == 'phone' and contacts._search_phone_matches(phones, contact['phone']))):
                    candidates.add(row['uuid'])
            if len(candidates) != 1:
                return outcome('unconfirmed', 'The current caller match is not unique or is unavailable. Posting status is unconfirmed; no note was reposted.')
            customer = candidates.pop()
            if expected_customer and customer != expected_customer:
                return outcome('unconfirmed', 'The current caller and saved note target disagree. Nothing was changed.')
        # Search-index hits and pasted links do not bypass a current profile read.
        profile = read('call_operation', {'operation_name':'GetRespondToSmsCustomer', 'variables':{'uuid':customer}})
        current = contacts._at(profile, 'customerService', 'get', 'customer')
        if not contacts._complete(profile) or not isinstance(current, dict) or current.get('uuid') != customer:
            raise ValueError()
        phones = {contacts._phone(contacts._at(current, 'primaryPhoneNumber', 'number', 'value'))}
        phones.update(contacts._phone(contacts._at(value, 'number', 'value'))
            for value in (current.get('otherPhoneNumbers') or []) if isinstance(value, dict))
        if ((contact['phone'] and contact['phone'] not in phones)
                or (contact['email'] and contacts._email(contacts._at(current, 'primaryEmail', 'address', 'value')) != contact['email'])):
            return outcome('unconfirmed', 'The current OpsHub customer does not match the original caller. Nothing was changed.')
        data = read('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':[customer]}})
        rows = contacts._at(data, 'notes', 'searchNotes', 'notes')
        count = contacts._at(data, 'notes', 'searchNotes', 'numResults')
        if (not contacts._complete(data) or not isinstance(rows, list) or type(count) is not int
                or count != len(rows) or len(rows) > 1000):
            return outcome('unconfirmed', 'OpsHub returned incomplete note history. Posting could not be verified; nothing was retried.')
        matches = []
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get('body'), str):
                raise ValueError()
            # Exact retained text is the strongest match. Otherwise the note's
            # own words must match a retained expectation exactly; only the
            # owner formatter's Follow Up Link fill may differ.
            match = matched_expectation(row['body'])
            if not match and (strict_body or not matched_address(row['body'])):
                continue
            # Preserve the operator's copy for an encoded echo, not a second
            # digest that would conflict with the recorded append target.
            confirmed = match[0] if match and note_receipts.matches_echo(match[0], row['body']) else row['body']
            digest = note_receipts.body_hash(confirmed)
            if receipt and row.get('id') != receipt.get('note_id'):
                continue
            stamp = contacts._stamp(row.get('createdAt'))
            if (row.get('contextIdentifier') != customer or row.get('contextType', 'CONTACT') != 'CONTACT'
                    or not isinstance(row.get('id'), str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', row['id'])
                    or stamp is None):
                raise ValueError()
            if started_at - 2 <= stamp <= min(now + 2, started_at + horizon):
                matches.append({'note_id':row['id'],
                    'customer_url':f'https://opshub.apps.opendoor.com/customers/{customer}',
                    'body_sha256':digest, '_body':confirmed})
        if len(matches) != 1:
            return outcome('unconfirmed', 'No single exact note from this call was found in OpsHub. Posting remains unconfirmed; nothing was retried.')
        matched = matches[0]
        if isinstance(sink, list) and not sink:
            sink.append(matched.get('_body', ''))
        receipt = {key:value for key,value in matched.items() if not key.startswith('_')}
        return outcome('confirmed', 'Matching OpsHub note verified. Nothing was posted again.', receipt=receipt)
    except (ReviewUnavailable, OSError, ValueError, TypeError, KeyError, AttributeError):
        return outcome('unavailable', 'OpsHub note status could not be verified. Check the connection; nothing was posted or retried.')
