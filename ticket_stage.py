"""Ephemeral OpsHub property observations for one saved Zendesk draft.

No chat turns, customer actions, browser sessions or persisted observations.
Only the server's bound appendix can supply a property, never request body text.
"""
import json
import re
import threading
import time

import opshub_links as links
import ticket_chats
from zendesk_review import ReviewUnavailable, decode_result, ticket_id

ORIGIN = 'https://opshub.apps.opendoor.com'
VOCABULARY = 'skills/opshub-context/references/transaction-status.json'
TOKEN = re.compile(r'[a-zA-Z0-9-]{1,100}')
PROPERTY = re.compile(re.escape(ORIGIN) + r'/property/([a-zA-Z0-9-]+)(?:/flip/[a-zA-Z0-9-]+(?:/(?:acquisition|resale|reno|hold|seller-listings))?)?')
OPERATIONS = {'GetPrimaryFlipForAddress': 'addressId', 'GetFlip': 'id',
              'ListRankedFlipsByAddress': 'addressToken',
              'GetAcqOfferByFlipToken': 'flipToken', 'GetAcqSellDirectOffer': 'offerId',
              'GetResaleListing': 'flipToken'}
_slots = threading.BoundedSemaphore(2)


class Gap(Exception):
    """Only fixed, non-sensitive reasons may cross the API boundary."""


class StageClient(links.LinkReadClient):
    def observe(self, operation, value):
        if operation not in OPERATIONS or not isinstance(value, str) or not TOKEN.fullmatch(value):
            raise ValueError('Invalid stage read.')
        variables = {OPERATIONS[operation]: value}
        if operation in ('GetPrimaryFlipForAddress', 'GetFlip'):
            variables = {'input': variables}
        args = {'operation_name': operation, 'variables': variables, 'dry_run': True}
        with self.lock:
            self._start()
            return decode_result(self._rpc('tools/call', {'name': 'call_operation', 'arguments': args}))


def bound_target(chats, request):
    number = ticket_id(request['ticket_id'])
    with chats.lock:
        item = chats.items.get(number)
        if (not item or item['ticket_id'] != number or item.get('running')
                or chats._context_version(item) != request['context_version']):
            raise ValueError('Ticket changed.')
        draft = ticket_chats.current_draft(item)
        if not draft or ticket_chats.draft_binding(number, draft) != request['draft_binding']:
            raise ValueError('Draft changed.')
        text = draft['text']
        query = next((t.get('text', '') for t in reversed(item['turns'])
                      if t.get('role') == 'user' and t.get('request_id') == draft.get('request_id')), '')
    if re.search(r"\b(?:no (?:new |further )?(?:lookups?|research)|(?:do not|don['’]t) (?:look up|recheck|research))\b", query, re.I):
        raise Gap('This request limits new lookups. Showing saved context only.')
    fences = re.finditer(r'^```[^\r\n]*\r?\n.*?\r?\n```[ \t]*\r?$', text, re.M | re.S)
    next(fences, None)
    second = next(fences, None)
    if not second:
        raise Gap('No separate saved property context.')
    appendix = text[second.end():].replace('**', '')
    fields = re.findall(r'^[ \t]*(?:[-*] )?(?:OpsHub )?Property:[ \t]*(.+)$', appendix, re.M | re.I)
    if len(fields) != 1:
        raise Gap('A single saved property is required for a current check.')
    value = fields[0].strip()
    match = re.fullmatch(r'\[([^\]]+)\]\((\S+)\)|(.+?)\s+[—–-]\s+(\S+)', value)
    label, url = (match[1] or match[3], match[2] or match[4]) if match else (value, '')
    prop = PROPERTY.fullmatch(url)
    if not links.split_address(label) or url and (not prop or not links._uuid(prop[1])):
        raise Gap('A complete, unambiguous saved property address is required.')
    customers = set(re.findall(r'^(?:[-*] )?(?:OpsHub )?Customer:.*?' + re.escape(ORIGIN)
                               + r'/customers/([a-zA-Z0-9-]+)\)?[ \t]*\r?$', appendix, re.M | re.I))
    return label, prop[1] if prop else '', next(iter(customers)) if len(customers) == 1 else ''


def vocabulary(catalog):
    rows = catalog.runtime_snapshot('opshub-context')
    owner, = [row for row in rows.values() if row['record']['destination'] == VOCABULARY]
    return json.loads(owner['text'])


def _read(client, operation, key, *path):
    data = client.observe(operation, key)
    if not links._complete(data):
        raise Gap('OpsHub returned incomplete transaction data.')
    return links._at(data, *path)


def acquisition(client, token, address_id, customer, rules):
    lead = _read(client, 'GetAcqOfferByFlipToken', token, 'sellDirect', 'getLead', 'lead')
    if not isinstance(lead, dict) or lead.get('token') != token or lead.get('isQualified') is not True:
        raise Gap('The current qualified Acquisition transaction could not be verified.')
    # OpsHub exposes latestOffer { id, token }; older catalogs use latestOfferId.
    # The detail query takes the ID, never the offer token or the flip token.
    nested_id = links._at(lead, 'latestOffer', 'id')
    flat_id = lead.get('latestOfferId')
    if nested_id is not None and flat_id is not None and nested_id != flat_id:
        raise Gap('OpsHub returned conflicting current Acquisition offer IDs.')
    offer_id = nested_id if nested_id is not None else flat_id
    if not isinstance(offer_id, str) or not TOKEN.fullmatch(offer_id):
        raise Gap('OpsHub did not return the current Acquisition offer ID.')
    offer = _read(client, 'GetAcqSellDirectOffer', offer_id, 'privateSellDirect', 'getOffer', 'offer')
    if (not isinstance(offer, dict) or offer.get('id') != offer_id or offer.get('leadToken') != token
            or links._at(offer, 'address', 'uuid') != address_id or offer.get('isLatestOffer') is not True):
        raise Gap('The latest Acquisition offer did not verify against this property and transaction.')
    state = offer.get('state')
    if state not in rules['offer_states']:
        raise Gap('The current Acquisition header state was not available.')
    label = state.replace('_', ' ').title()
    # OpsHub AcqHeader and getOfferFinalizationStatus use only these two fields.
    if state in rules['with_progress']:
        uw = offer.get('underwriting')
        if 'underwriting' not in offer or uw is not None and (
                not isinstance(uw, dict) or not {'state', 'finalizedHeadlinePriceCents'} <= uw.keys()):
            raise Gap('Acquisition offer progress is missing.')
        step = (uw or {}).get('state')
        final = step in rules['final_underwriting'] and (uw or {}).get('finalizedHeadlinePriceCents')
        label += ' · ' + ('Final' if final else 'Finalizing' if step else 'Estimated')
    participants = [lead.get('customerV2'), *(lead.get('customers') or [])]
    matched = links._uuid(customer) and any(isinstance(p, dict) and p.get('uuid') == customer for p in participants)
    return dict(stage=label, scope='acquisition-header', meaning=rules['acquisition_meaning'].get(state, ''),
                warning='' if matched else 'Property status only. The requester is not verified on this offer.')


def primary_transaction(client, address_id, address):
    # Same address -> primary flip -> qualified flip path used by OpsHub.
    prop = _read(client, 'GetPrimaryFlipForAddress', address_id, 'property')
    actual = links._at(prop, 'address')
    token = links._at(prop, 'primaryFlip', 'id')
    if (not isinstance(actual, dict) or prop.get('addressId') != address_id
            or not isinstance(token, str) or not TOKEN.fullmatch(token)):
        raise Gap('OpsHub did not verify the current transaction for this property.')
    parts = [actual.get(field) for field in ('street', 'city', 'state', 'postalCode')]
    if (not all(isinstance(part, str) and part.strip() for part in parts)
            or links._address_key(parts) != links._address_key(links.split_address(address))
            or actual.get('unitNumber') and str(actual['unitNumber']).lower() not in parts[0].lower().split()):
        raise Gap('The saved address does not match the current property.')
    flip = _read(client, 'GetFlip', token, 'flip')
    if (not isinstance(flip, dict) or flip.get('id') != token or links._at(flip, 'property', 'addressId') != address_id
            or flip.get('hasQualifiedAcquisitionLead') is not True):
        raise Gap('The current transaction did not verify as qualified for this property.')
    return address_id, token, flip.get('state')


def ranked_transaction(client, address, saved_id):
    # A new exact match also covers older drafts that saved only an address.
    result = links._property_link(client.call, address)
    if result['status'] != 'resolved':
        raise Gap(result['message'])
    address_id = result['property']['token']
    if saved_id and address_id != saved_id:
        raise Gap('The address lookup conflicts with the saved property link.')
    rows = _read(client, 'ListRankedFlipsByAddress', address_id, 'webFlip', 'listRankedFlipsForAddress', 'rankedFlips')
    if not isinstance(rows, list) or not all(isinstance(row, dict) and type(row.get('isHighestRanked')) is bool
                                            and type(row.get('isQualified')) is bool for row in rows):
        raise Gap('OpsHub did not confirm current transaction ranking and qualification.')
    current = [r for r in rows if r['isHighestRanked']]
    if len(current) != 1 or not current[0]['isQualified']:
        raise Gap('No unique current qualified transaction was verified.')
    token, state = current[0].get('token'), current[0].get('state')
    if not isinstance(token, str) or not TOKEN.fullmatch(token) or sum(r.get('token') == token for r in rows) != 1:
        raise Gap('The current transaction link is ambiguous.')
    return address_id, token, state


def observe(client, target, rules):
    address, saved_id, customer = target
    if saved_id:
        try:
            address_id, token, state = primary_transaction(client, saved_id, address)
        except ReviewUnavailable:
            # Older catalogs lack the primary navigation operations. Do not
            # fall back on a mismatch, negative qualification or ambiguity.
            address_id, token, state = ranked_transaction(client, address, saved_id)
    else:
        address_id, token, state = ranked_transaction(client, address, saved_id)
    state = rules['navigation_states'].get(state, state)
    url = ORIGIN + '/property/' + address_id + '/flip/' + token
    status = dict(scope='flip', stage=state)
    if state in rules['acquisition']:
        side = 'Acquisition'
        url += '/acquisition'
        if state in rules['acquisition_header']:
            status = acquisition(client, token, address_id, customer, rules)
    elif state in rules['resale']:
        side = 'Resale'
        url += '/resale'
        listing = _read(client, 'GetResaleListing', token, 'webListing', 'getListing', 'listing')
        if not isinstance(listing, dict) or not listing.get('listingId') or not listing.get('listingState'):
            raise Gap('The current Resale listing could not be verified.')
        if state == 'LISTED':
            value = listing['listingState']
            if not isinstance(value, str) or not re.fullmatch('[A-Z_]{2,60}', value) or value in ('UNKNOWN','UNDEFINED'):
                raise Gap('The current Resale listing status is unavailable.')
            kind = 'EXTERNAL_LISTING' if listing.get('externalListing') is True else 'INVENTORY_LISTING'
            status = dict(scope='properties', pe_type=kind, stage=value.replace('_', ' ').title())
            if listing.get('temporarilyOffMarket') is True:
                status = dict(scope='resale-header', stage='Temporarily Off Market')
    elif state in rules['other']:
        side = rules['other'][state]
    else:
        raise Gap('The current property process could not be established.')
    return dict(status, side=side, url=url, property_label=address, checked_at=time.time())


def refresh(chats, request, catalog):
    if not isinstance(request, dict) or set(request) != {'ticket_id', 'context_version', 'draft_binding'}:
        raise ValueError('Invalid status request.')
    base = dict(request, status='finished', read_only=True)
    try:
        target = bound_target(chats, request)
        if not _slots.acquire(blocking=False):
            raise Gap('Other property checks are in progress. The next refresh will retry.')
        try:
            rules = vocabulary(catalog())
            client = StageClient(timeout=8)
            try:
                observation = observe(client, target, rules)
            finally:
                client.close()
        finally:
            _slots.release()
        if bound_target(chats, request) != target:
            raise ValueError('Changed target.')
        return dict(base, observation=observation)
    except Gap as exc:
        return dict(base, blocker=str(exc))
    except ReviewUnavailable:
        return dict(base, blocker='OpsHub could not verify the current transaction. Check the OpsHub connection.')
