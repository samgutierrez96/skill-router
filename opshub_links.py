"""Read-only resolution of a known case address and requester to OpsHub links.

Bounded, evidence-gated and deterministic: an exact address match creates the
property link, an exact current-contact match creates the customer link, and the
property's engagements supply a conservative transaction side. No sends, posts,
merges, notes or record edits, and no model calls. Ambiguity and mismatches
return an explicit blocker instead of a guessed link.
"""
import re

from zendesk_review import ReadClient, ReviewUnavailable, decode_result


def _uuid(value):
    return isinstance(value, str) and bool(re.fullmatch(
        r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', value))


def _email(value):
    value = value.strip().casefold() if isinstance(value, str) else ''
    return value if len(value) <= 254 and re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', value) else ''


def _phone(value):
    value = re.sub(r'[\s().-]', '', value) if isinstance(value, str) else ''
    return value if re.fullmatch(r'\+[1-9][0-9]{7,14}', value) else ''


def _complete(value):
    """No partial or errored connector payload may become a link."""
    if isinstance(value, dict):
        if any(value.get(key) for key in ('errors', 'error', '_error', 'isError', 'truncated',
                                          '_truncated', 'has_more', 'hasMore', 'next_page', 'next_cursor', '_dry_run')):
            return False
        return all(_complete(item) for item in value.values())
    if isinstance(value, list):
        return all(_complete(item) for item in value)
    return True


def _at(value, *keys):
    for key in keys:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


def split_address(value):
    """Return (street, city, state, postal) only for a complete US address."""
    if not isinstance(value, str):
        return None
    match = re.match(
        r'^(?P<street>\d{1,7}\s+[^,]+),\s*(?P<city>[^,]+),\s*(?P<state>[A-Za-z]{2})\s+(?P<postal>\d{5})(?:-\d{4})?$',
        value.strip())
    return match.group('street', 'city', 'state', 'postal') if match else None


def street_address(value):
    """A complete numbered street, not an arbitrary search or email fragment."""
    return isinstance(value, str) and len(value) <= 200 and not re.search(r'\b(?:and|or)\b', value, re.I) and bool(re.fullmatch(
        r"\d{1,7}\s+[\w.'’-]+(?:\s+[\w.'’-]+){0,7}\s+"
        r'(?:Street|St|Drive|Dr|Avenue|Ave|Road|Rd|Lane|Ln|Court|Ct|Circle|Cir|'
        r'Boulevard|Blvd|Way|Place|Pl|Parkway|Pkwy|Terrace|Ter|Trail|Trl|Loop|Cove|Cv|Pass|Square|Sq|Highway|Hwy)'
        r'\.?(?:\s+(?:Apt|Unit|#)\s*[\w-]+)?', value.strip(), re.I))


def ticket_address(ticket):
    """Only an address-headed subject on this exact ticket; never a signature."""
    subject = ticket.get('subject', '')
    if not isinstance(subject, str):
        return ''
    subject = re.sub(r'^(?:(?:re|fw|fwd)\s*:\s*)+', '', subject.strip(), flags=re.I)
    candidate = subject.split(':', 1)[0].strip()
    return candidate if split_address(candidate) or street_address(candidate) else ''


def _address_key(parts):
    street, city, state, postal = (re.sub(r'\s+', ' ', part or '').strip() for part in (parts or ('', '', '', '')))
    tokens = [re.sub(r'[^a-z0-9]', '', token.casefold()) for token in street.split() if token]
    return '|'.join((' '.join(tokens), re.sub(r'[^a-z]', '', city.casefold()),
                     re.sub(r'[^a-z]', '', state.casefold()), re.sub(r'\D', '', postal)[:5]))


SIDE_SELLER = ('DIRECT_OFFER', 'DIRECT_LEAD', 'SELL_WITH_UPSIDE', 'SELL', 'TRADE_IN')


def side_from_engagements(engagements):
    """A conservative side from property engagements, or '' when unclear."""
    types = [str(row.get('propertyEngagementType') or '').upper()
             for row in engagements if isinstance(row, dict)]
    if not types:
        return ''
    return 'Seller / Acquisition' if all(any(token in kind for token in SIDE_SELLER) for kind in types) else ''


class LinkReadClient(ReadClient):
    def __init__(self, config_path=None, timeout=20):
        super().__init__(config_path, timeout, server_name='opshub')

    def call(self, name, arguments):
        allowed = False
        if isinstance(arguments, dict):
            if name == 'list_properties':
                allowed = set(arguments) == {'address', 'limit'} and arguments['limit'] == 5 \
                    and bool(split_address(arguments.get('address')) or street_address(arguments.get('address')))
            elif name == 'list_customers':
                allowed = arguments.get('limit') == 5 and set(arguments) in ({'email', 'limit'}, {'phone', 'limit'}) \
                    and bool(_email(arguments.get('email')) or _phone(arguments.get('phone')))
            elif name == 'call_operation':
                variables = arguments.get('variables')
                allowed = (set(arguments) == {'operation_name', 'variables'}
                    and arguments['operation_name'] == 'GetRespondToSmsCustomer'
                    and isinstance(variables, dict) and set(variables) == {'uuid'}
                    and _uuid(variables['uuid']))
        if not allowed:
            raise ReviewUnavailable('OpsHub link resolution permits scoped address and contact reads only.')
        with self.lock:
            try:
                self._start()
                data = decode_result(self._rpc('tools/call', {'name': name, 'arguments': arguments}))
                if not _complete(data):
                    raise ReviewUnavailable('Incomplete OpsHub response.')
                return data
            except ReviewUnavailable:
                self.close()
                raise ReviewUnavailable('OpsHub links could not be verified. Check the OpsHub connection. Nothing was changed.') from None


def _property_link(reader, address):
    parts = split_address(address)
    if not parts and not street_address(address):
        return {'status': 'missing_address', 'message': 'A numbered street address is required to resolve the property link.'}
    result = reader('list_properties', {'address': address, 'limit': 5})
    rows = _at(result, 'indextrious', 'searchIndices', 'results')
    if not _complete(result) or not isinstance(rows, list) or len(rows) >= 5:
        return {'status': 'unverified', 'message': 'OpsHub returned incomplete or too many property matches.'}
    want = _address_key(parts) if parts else _address_key((address, '', '', ''))
    matches = {}
    for row in rows:
        prop = _at(row, 'result', 'property')
        token = prop.get('addressToken') if isinstance(prop, dict) else None
        addr = prop.get('address') if isinstance(prop, dict) else None
        if not _uuid(token) or not isinstance(addr, dict):
            continue
        found = (addr.get('street', ''), addr.get('city', ''), addr.get('state', ''), addr.get('postalCode', ''))
        if not all(isinstance(part, str) and part.strip() for part in found):
            continue
        if _address_key(found if parts else (found[0], '', '', '')) != want:
            continue
        # A unit absent from the lookup is not authority to pick a sibling home.
        if addr.get('unitNumber') and str(addr['unitNumber']).casefold() not in address.casefold().split():
            continue
        label = ', '.join((found[0].strip(), found[1].strip(), found[2].strip() + ' ' + found[3].strip()))
        matches[token] = {'token': token, 'label': label,
                          'url': 'https://opshub.apps.opendoor.com/property/' + token,
                          'side': side_from_engagements(prop.get('propertyEngagements') or [])}
    if not matches:
        return {'status': 'not_matched', 'message': 'No exact OpsHub property matched this address.'}
    if len(matches) != 1:
        return {'status': 'ambiguous', 'message': 'Multiple OpsHub properties match this address.'}
    return {'status': 'resolved', 'property': next(iter(matches.values()))}


def _profile_name(profile):
    for key in ('fullName', 'full_name', 'name'):
        if isinstance(profile.get(key), str) and profile[key].strip():
            return profile[key].strip()[:150]
    return ''


def _current_customer(reader, uuid, email, phone):
    result = reader('call_operation', {'operation_name': 'GetRespondToSmsCustomer', 'variables': {'uuid': uuid}})
    customer = _at(result, 'customerService', 'get', 'customer')
    if not _complete(result) or not isinstance(customer, dict) or customer.get('uuid') != uuid:
        return {'status': 'unverified', 'message': 'The requester’s current OpsHub customer record could not be verified.'}
    actual_email = _email(_at(customer, 'primaryEmail', 'address', 'value'))
    phones = [_at(customer, 'primaryPhoneNumber', 'number', 'value')]
    phones += [_at(row, 'number', 'value') for row in (customer.get('otherPhoneNumbers') or []) if isinstance(row, dict)]
    if (email or phone) and not (email and actual_email == email or phone and any(_phone(value) == phone for value in phones)):
        return {'status': 'not_matched', 'message': 'The OpsHub customer’s current contact does not match this ticket requester.'}
    return {'status': 'resolved', 'customer': {'uuid': uuid,
        'label': _profile_name(customer) or 'Customer record',
        'url': 'https://opshub.apps.opendoor.com/customers/' + uuid}}


def _customer_link(reader, email, phone, customer_uuid=''):
    if _uuid(customer_uuid):
        # An event-feed response (including an empty one) is not a current person.
        return _current_customer(reader, customer_uuid, email, phone)
    if email:
        search = reader('list_customers', {'email': email, 'limit': 5})
    elif phone:
        search = reader('list_customers', {'phone': phone, 'limit': 5})
    else:
        return {'status': 'missing_contact', 'message': 'A requester email or full phone number is required to resolve the customer link.'}
    rows = _at(search, 'web', 'searchCustomers')
    if not _complete(search) or not isinstance(rows, list) or len(rows) >= 5:
        return {'status': 'unverified', 'message': 'OpsHub returned incomplete or too many customer matches.'}
    matches = {}
    for row in rows:
        if not isinstance(row, dict) or not _uuid(row.get('uuid')):
            return {'status': 'unverified', 'message': 'An OpsHub customer match could not be verified.'}
        if email:
            exact = _email(row.get('email')) == email
        else:
            phones = row.get('phone_numbers')
            values = re.split(r'[,;|\n]', phones) if isinstance(phones, str) else (phones if isinstance(phones, list) else [])
            exact = any(_phone(item) == phone for item in values if isinstance(item, str))
        if exact:
            name = str(row.get('full_name') or row.get('email') or 'Customer record')[:150]
            matches[row['uuid']] = {'uuid': row['uuid'], 'label': name,
                                    'url': 'https://opshub.apps.opendoor.com/customers/' + row['uuid']}
    if not matches:
        return {'status': 'not_matched', 'message': 'No exact OpsHub customer matched this requester.'}
    if len(matches) != 1:
        return {'status': 'ambiguous', 'message': 'Multiple OpsHub customers match this requester.'}
    return _current_customer(reader, next(iter(matches)), email, phone)


def resolve(address='', *, email='', phone='', customer_uuid='', opshub_reader=None):
    """Verified OpsHub links for a known address and requester, or an explicit blocker."""
    client = LinkReadClient()
    read = opshub_reader or client.call
    try:
        # Independent records: a missing address or failed property read cannot
        # erase a verifiable requester, or vice versa.
        def attempt(callback):
            try:
                return callback()
            except ReviewUnavailable:
                return {'status': 'unverified', 'message': 'OpsHub record lookup is unavailable. Check the OpsHub connection; nothing was changed.'}
        prop = attempt(lambda: _property_link(read, address))
        cust = attempt(lambda: _customer_link(read, _email(email), _phone(phone), customer_uuid))
        blockers = [part['message'] for part in (prop, cust) if part.get('status') != 'resolved']
        return {'status': 'finished',
                **({'property': prop['property']} if prop.get('status') == 'resolved' else {}),
                **({'customer': cust['customer']} if cust.get('status') == 'resolved' else {}),
                'property_status': prop['status'], 'customer_status': cust['status'],
                'blockers': blockers,
                'message': 'Read-only OpsHub lookup completed. Only matched records are linked; nothing was changed.'}
    finally:
        if opshub_reader is None:
            client.close()


def resolve_ticket(number, address='', *, requester_id=None, zendesk_reader=None, opshub_reader=None):
    """Bind a display lookup to the ticket's own requester and subject."""
    import zendesk_review
    number = zendesk_review.ticket_id(number)
    read = zendesk_reader or zendesk_review.client.call
    record = read('get_ticket', {'ticket_id': int(number)})
    ticket = record.get('ticket', record) if isinstance(record, dict) else None
    if not _complete(record) or not isinstance(ticket, dict) or str(ticket.get('id')) != number:
        raise ReviewUnavailable('The OpsHub lookup did not match the selected ticket. Nothing was changed.')
    expected_requester = requester_id
    requester_id = ticket.get('requester_id')
    if (type(requester_id) is not int or requester_id <= 0
            or expected_requester is not None and (type(expected_requester) is not int or requester_id != expected_requester)):
        raise ReviewUnavailable('The ticket requester could not be verified. Nothing was changed.')
    users = read('get_users', {'user_ids': [requester_id]})
    rows = users.get('users') if isinstance(users, dict) else None
    matches = [row for row in rows if isinstance(row, dict) and row.get('id') == requester_id] if isinstance(rows, list) else []
    if not _complete(users) or len(matches) != 1:
        raise ReviewUnavailable('The ticket requester could not be verified. Nothing was changed.')
    requester = matches[0]
    result = resolve(address or ticket_address(ticket), email=_email(requester.get('email')),
        phone=_phone(requester.get('phone')), customer_uuid=str(requester.get('external_id') or '').strip(),
        opshub_reader=opshub_reader)
    return {**result, 'ticket_id': number, 'requester_id': requester_id, 'read_only': True}
