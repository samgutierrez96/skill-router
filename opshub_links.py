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
                    and bool(split_address(arguments.get('address')))
            elif name == 'list_customers':
                allowed = arguments.get('limit') == 5 and set(arguments) in ({'email', 'limit'}, {'phone', 'limit'}) \
                    and bool(_email(arguments.get('email')) or _phone(arguments.get('phone')))
            elif name == 'get_customer_profile':
                # Verify a UUID already bound by the ticket requester; never a name search.
                allowed = set(arguments) == {'customer_uuid', 'full'} and arguments['full'] is False \
                    and _uuid(arguments.get('customer_uuid'))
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
    if not parts:
        return {'status': 'missing_address', 'message': 'A complete US street address is required to resolve the property link.'}
    rows = _at(reader('list_properties', {'address': address, 'limit': 5}),
               'indextrious', 'searchIndices', 'results')
    if not isinstance(rows, list) or len(rows) > 5:
        return {'status': 'unverified', 'message': 'OpsHub returned incomplete or too many property matches.'}
    want = _address_key(parts)
    matches = {}
    for row in rows:
        prop = _at(row, 'result', 'property')
        token = prop.get('addressToken') if isinstance(prop, dict) else None
        addr = prop.get('address') if isinstance(prop, dict) else None
        if not _uuid(token) or not isinstance(addr, dict):
            continue
        if _address_key((addr.get('street', ''), addr.get('city', ''), addr.get('state', ''), addr.get('postalCode', ''))) != want:
            continue
        head = ', '.join(part for part in (addr.get('street', '').strip(), addr.get('city', '').strip()) if part)
        label = (head + ' ' + ' '.join(part for part in (addr.get('state', '').strip(), addr.get('postalCode', '').strip()) if part)).strip()
        matches[token] = {'token': token, 'label': label,
                          'url': 'https://opshub.apps.opendoor.com/property/' + token,
                          'side': side_from_engagements(prop.get('propertyEngagements'))}
    if not matches:
        return {'status': 'not_matched', 'message': 'No exact OpsHub property matched this address.'}
    if len(matches) != 1:
        return {'status': 'ambiguous', 'message': 'Multiple OpsHub properties match this address.'}
    return {'status': 'resolved', 'property': next(iter(matches.values()))}


def _profile_name(profile):
    blob = _at(profile, 'customerService', 'get', 'customer')
    for value in (blob, _at(profile, 'webCustomer', 'get'), profile):
        if isinstance(value, dict):
            for key in ('fullName', 'full_name', 'name'):
                if isinstance(value.get(key), str) and value[key].strip():
                    return value[key].strip()[:150]
    # The customer name can arrive only inside the event feed; read its JSON
    # form (never Python's single-quoted repr) and take the newest non-empty one.
    import json as _json
    try:
        text = _json.dumps(profile, ensure_ascii=False)
    except (TypeError, ValueError):
        return ''
    matches = re.findall(r'"(?:fullName|full_name)"\s*:\s*"([^"]{1,150})"', text)
    return next((name.strip() for name in matches if name.strip()), '')


def _customer_link(reader, email, phone, customer_uuid=''):
    if _uuid(customer_uuid):
        # The Zendesk requester's external_id is the OpsHub customer UUID. Confirm
        # it is a real record before emitting a link; never trust the shape alone.
        profile = reader('get_customer_profile', {'customer_uuid': customer_uuid, 'full': False})
        if not _complete(profile):
            return {'status': 'unverified', 'message': 'The requester’s OpsHub customer record could not be verified.'}
        return {'status': 'resolved', 'customer': {'uuid': customer_uuid,
                'label': _profile_name(profile) or 'Customer record',
                'url': 'https://opshub.apps.opendoor.com/customers/' + customer_uuid}}
    if email:
        search = reader('list_customers', {'email': email, 'limit': 5})
    elif phone:
        search = reader('list_customers', {'phone': phone, 'limit': 5})
    else:
        return {'status': 'missing_contact', 'message': 'A requester email or full phone number is required to resolve the customer link.'}
    rows = _at(search, 'web', 'searchCustomers')
    if not isinstance(rows, list) or len(rows) > 5:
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
    return {'status': 'resolved', 'customer': next(iter(matches.values()))}


def resolve(address, *, email='', phone='', customer_uuid='', opshub_reader=None):
    """Verified OpsHub links for a known address and requester, or an explicit blocker."""
    client = LinkReadClient()
    read = opshub_reader or client.call
    try:
        prop = _property_link(read, address)
        cust = _customer_link(read, _email(email), _phone(phone), customer_uuid)
        blockers = [part['message'] for part in (prop, cust) if part.get('status') != 'resolved']
        return {'status': 'finished',
                **({'property': prop['property']} if prop.get('status') == 'resolved' else {}),
                **({'customer': cust['customer']} if cust.get('status') == 'resolved' else {}),
                'property_status': prop['status'], 'customer_status': cust['status'],
                'blockers': blockers,
                'message': 'Resolved from verified OpsHub records. Read-only; nothing was changed.'}
    finally:
        if opshub_reader is None:
            client.close()
