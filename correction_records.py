"""Closed, retained-record reads for text-only corrections; no workflow rules.

Owners decide which evidence is needed and what it means. This transport only
checks read capabilities and identifier provenance before opening the connector.
"""
import atexit
import json
import re

from hosted_opshub import ReadClient
from zendesk_review import ReviewUnavailable, decode_result


OPERATIONS = {
    'GetAssessmentHandoffTasks': 'flipToken',
    'GetAssessmentSlots': 'offerId',
    'GetAcqOfferByFlipToken': 'flipToken',
}
STRING = {'type': 'string'}


def schema(properties, required):
    return {'type': 'object', 'properties': properties, 'required': required}


CATALOG = {
    'opshub.get_property': schema({'address_token': STRING}, ['address_token']),
    'opshub.get_customer_profile': schema(
        {'address_token': STRING, 'customer_uuid': STRING}, []),
    'opshub.get_assessment_visits': schema(
        {'address_token': STRING, 'flip_token': STRING}, ['address_token', 'flip_token']),
    'opshub.call_operation': {'anyOf': [schema({
        'operation_name': {'type': 'string', 'enum': [name]},
        'variables': schema({field: STRING}, [field])}, ['operation_name', 'variables'])
        for name, field in OPERATIONS.items()]},
}


def validate(name, arguments):
    from knowledge_research import validate_arguments
    if name not in CATALOG or not isinstance(arguments, dict):
        raise ValueError('Correction evidence permits only the listed record reads.')
    validate_arguments(arguments, CATALOG[name])
    if not arguments or any(not value for value in arguments.values()):
        raise ValueError('The correction read requires its retained record identifier.')
    identifiers = arguments['variables'].values() if name == 'opshub.call_operation' else arguments.values()
    if any(not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9-]{1,200}',value) for value in identifiers):
        raise ValueError('The correction read requires valid retained record identifiers.')


class RecordReadClient(ReadClient):
    def __init__(self):
        super().__init__()

    def call(self, name, arguments):
        # Validate again at the actual transport boundary, before connection.
        validate('opshub.' + name, arguments)
        with self.lock:
            try:
                self._start()
                data = decode_result(self._rpc('tools/call', {'name': name, 'arguments': arguments}))
                if any(data.get(key) for key in ('errors', 'error', '_error', '_dry_run', 'dry_run', 'gate', 'isError')):
                    raise ReviewUnavailable('Unusable record response.')
                return data
            except ReviewUnavailable:
                self.close()
                raise ReviewUnavailable('The OpsHub correction read is unavailable. No edit was submitted.') from None


client = RecordReadClient()
atexit.register(client.close)


def bindings(scope, evidence):
    values = {'address_token': set(), 'customer_uuid': set(), 'flip_token': set(), 'offer_id': set()}
    # Instructions and search hits never establish the initial case binding.
    retained = {key: value for key, value in scope.items() if key in {
        'selected_draft', 'prior_operator_requests', 'retained_receipts'}}
    text = json.dumps(retained)
    for kind, token in re.findall(
            r'https://opshub\.apps\.opendoor\.com/(property|customers)/([A-Za-z0-9-]+)', text):
        values['address_token' if kind == 'property' else 'customer_uuid'].add(token)

    aliases = {'addressToken': 'address_token', 'address_token': 'address_token',
        'customerUuid': 'customer_uuid', 'customer_uuid': 'customer_uuid',
        'flipToken': 'flip_token', 'flip_token': 'flip_token', 'leadToken': 'flip_token',
        'lead_token': 'flip_token', 'offerId': 'offer_id', 'offer_id': 'offer_id'}

    def visit(value, parent=''):
        if isinstance(value, dict):
            for key, child in value.items():
                kind = aliases.get(key)
                if key == 'id' and parent in {'latestOffer', 'offer'}:
                    kind = 'offer_id'
                if key == 'token' and parent in {'lead', 'flip'}:
                    kind = 'flip_token'
                if kind and isinstance(child, str) and re.fullmatch(r'[A-Za-z0-9-]{1,200}', child):
                    values[kind].add(child)
                visit(child, key)
        elif isinstance(value, list):
            for child in value:
                visit(child, parent.rstrip('s'))

    for row in evidence:
        # Only a successfully scoped OpsHub read can extend record provenance.
        if row.get('tool') in CATALOG and row.get('read_only') is True:
            visit(row.get('content'))
    return values


def read(name, arguments, *, scope, evidence, reader=None):
    validate(name, arguments)
    known = bindings(scope, evidence)
    if not known['address_token']:
        raise ValueError('The original property is not verified. No record lookup was made.')
    if name == 'opshub.call_operation':
        field = OPERATIONS[arguments['operation_name']]
        identifiers = {'flip_token' if field == 'flipToken' else 'offer_id': arguments['variables'][field]}
    else:
        identifiers = arguments
    if any(value not in known[key] for key, value in identifiers.items()):
        raise ValueError('The correction read does not match the retained case or its observed identifiers.')
    try:
        data = (reader or client.call)(name.removeprefix('opshub.'), arguments)
    except (ReviewUnavailable, OSError, TimeoutError):
        raise ValueError('The OpsHub correction read is unavailable. No edit was submitted.') from None
    if (not isinstance(data, dict) or len(json.dumps(data)) > 60000
            or any(data.get(key) for key in ('errors', 'error', '_error', '_dry_run', 'dry_run', 'gate', 'isError'))):
        raise ValueError('OpsHub did not return usable correction evidence. No edit was submitted.')
    return {'tool': name, 'read_only': True, 'content': data}
