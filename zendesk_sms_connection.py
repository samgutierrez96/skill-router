"""Explicit SMS-only token connection; never replaces Router's operator session.

The verified operator authenticates ticket writes. A separately pinned admin
authenticates only the existing provider's rule/receipt operations. Construction
and verification are read-only; no global headers, settings or identities change.
"""
import copy
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
from types import SimpleNamespace
import urllib.request

from zendesk_review import ReviewUnavailable
from zendesk_transport import ROOT, HOST, token_credentials, open_response, RateLimited


def validate(binding):
    if (not isinstance(binding, dict) or set(binding) != {'operator_id', 'service_actor_id'}
        or any(type(value) is not int or value <= 0 for value in binding.values())):
        raise ValueError('SMS connection requires pinned operator and service identities.')
    return binding


def read(api, path):
    from zendesk_sms import WEBHOOK_ID
    if (path not in {'/api/v2/users/me.json', f'/api/v2/webhooks/{WEBHOOK_ID}'}
        and not re.fullmatch(r'/api/v2/triggers/[1-9][0-9]*\.json', path)
        and not re.fullmatch(r'/api/v2/triggers/search\.json\?query=[a-f0-9]{32}&per_page=10',path)):
        raise ReviewUnavailable('Unsupported SMS service read.')
    request = urllib.request.Request(HOST+path, headers=api.headers, method='GET')
    try:
        return open_response(api, request)
    except RateLimited:
        raise
    except (OSError, ValueError):
        raise ReviewUnavailable('The SMS API connection could not be verified. Reconnect SMS; email and disposition remain separate.') from None


def connect(api, binding):
    if hasattr(api, '_sms_connection'):
        del api._sms_connection  # A failed recheck must not retain old authority.
    binding = validate(binding)
    actor = getattr(api, 'actor_metadata', {})
    if (actor.get('id') != binding['operator_id'] or actor.get('role') not in {'agent', 'admin'}
        or actor.get('active') is not True or actor.get('suspended') is True or not actor.get('email')):
        raise ReviewUnavailable('The signed-in operator does not match the approved SMS connection. Nothing was sent.')
    from zendesk_notes import NoRedirect
    state = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', ROOT/'.runtime'))
    path = Path(os.environ.get('SKILL_ROUTER_ZENDESK_ENV_FILE', state/'zendesk.env'))
    service_headers, service_hash = token_credentials(path)
    operator_headers, operator_hash = token_credentials(path, email=actor['email'])
    def client(headers):
        return SimpleNamespace(headers={**headers, 'Accept':'application/json', 'Content-Type':'application/json',
                                       'User-Agent':'SkillRouter/reviewed-sms'},
                               opener=urllib.request.build_opener(NoRedirect()))
    service, operator = client(service_headers), client(operator_headers)
    if hasattr(api, 'budget'):
        service.budget = operator.budget = api.budget
    service_actor = read(service, '/api/v2/users/me.json').get('user', {})
    # When Router already authenticated this exact operator token, its fresh
    # identity check also verifies this same SMS transport. Cookie sessions and
    # different tokens still require their independent read.
    already_verified = (bool(getattr(api, 'operator_binding', None))
                        and hmac.compare_digest(api.headers.get('Authorization',''), operator_headers['Authorization']))
    operator_actor = actor if already_verified else read(operator, '/api/v2/users/me.json').get('user', {})
    if (service_actor.get('id') != binding['service_actor_id'] or service_actor.get('role') != 'admin'
        or service_actor.get('active') is not True or service_actor.get('suspended') is True
        or operator_actor.get('id') != actor['id'] or operator_actor.get('role') != actor['role']
        or operator_actor.get('active') is not True or operator_actor.get('suspended') is True
        or str(operator_actor.get('email', '')).casefold() != actor['email'].casefold()):
        raise ReviewUnavailable('The SMS operator or service identity changed. Reconnect SMS before reviewing a reply.')
    fingerprint = hashlib.sha256(json.dumps([binding, service_hash, operator_hash], sort_keys=True).encode()).hexdigest()
    api._sms_connection = {'fingerprint':fingerprint, 'service':service, 'operator':operator}
    return fingerprint


def service_transport(api, row, configuration):
    expected = row.get('context', {}).get('sms', {}).get('connection_fingerprint')
    if not expected:
        return api  # Existing single-actor/admin approvals remain supported.
    connection = getattr(api, '_sms_connection', None)
    if connection is None:
        config = configuration()
        if not config or not config.get('api_connection'):
            raise ReviewUnavailable('The approved SMS connection is no longer enabled.')
        connect(api, config['api_connection'])
        connection = api._sms_connection
    if connection['fingerprint'] != expected:
        raise ReviewUnavailable('The SMS connection changed. Review again before sending.')
    service = connection['service']
    service.write_not_after = getattr(api, 'write_not_after', None)
    # This client deliberately has no ticket-write method.
    def request(method, path):
        if method != 'GET':
            raise ReviewUnavailable('Unsupported SMS service operation.')
        return read(service, path)
    service._request = request
    return service


def ticket_transport(api, row):
    expected = row.get('context', {}).get('sms', {}).get('connection_fingerprint')
    if not expected:
        return api
    connection = getattr(api, '_sms_connection', {})
    if connection.get('fingerprint') != expected:
        raise ReviewUnavailable('Review the SMS operator connection again before sending.')
    # Reuse SubmitAPI's exact payload allowlist and collision protection, but
    # authenticate as the same verified operator, never as the service admin.
    result = copy.copy(api)
    result.headers = connection['operator'].headers
    result.opener = connection['operator'].opener
    return result
