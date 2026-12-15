"""Router-only, pinned operator API connection. Never stores or prints tokens.

The credential file remains shared with the explicitly separate SMS service.
Only this connection's authentication email is overridden; SMS is untouched.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent


def settings():
    from zendesk_transport import private_text
    from zendesk_review import ReviewSignInRequired
    path = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', ROOT/'.runtime'))/'zendesk-operator.json'
    if not path.exists():
        return None
    try:
        value = json.loads(private_text(path))
        if not isinstance(value, dict) or type(value.get('enabled')) is not bool:
            raise ValueError()
        if not value['enabled']:
            return None
        if (set(value) != {'enabled','operator_id','operator_email','view_id'}
                or type(value['operator_id']) is not int or value['operator_id'] <= 0
                or type(value['view_id']) is not int or value['view_id'] <= 0
                or not isinstance(value['operator_email'], str)
                or not re.fullmatch(r'[^\s:@/]+@[^\s:/]+', value['operator_email'])):
            raise ValueError()
        return value
    except (OSError, ValueError, TypeError):
        raise ReviewSignInRequired('The saved Router operator connection is invalid. No different account was selected.') from None


class Credentials(tuple):
    def __new__(cls, headers, fingerprint, binding):
        result = super().__new__(cls, (headers, fingerprint))
        result.operator_binding = dict(binding)
        return result


def credentials(binding):
    from zendesk_transport import token_credentials
    state = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', ROOT/'.runtime'))
    headers, fingerprint = token_credentials(
        Path(os.environ.get('SKILL_ROUTER_ZENDESK_ENV_FILE', state/'zendesk.env')),
        email=binding['operator_email'])
    fingerprint = hashlib.sha256((fingerprint+json.dumps(binding, sort_keys=True)).encode()).hexdigest()
    return Credentials(headers, fingerprint, binding)


def check_actor(actor, binding):
    from zendesk_review import ReviewSignInRequired
    if (not isinstance(actor, dict) or type(actor.get('id')) is not int
            or actor['id'] != binding['operator_id']
            or str(actor.get('email','')).casefold() != binding['operator_email'].casefold()
            or actor.get('role') not in {'agent','admin'} or actor.get('active') is not True
            or actor.get('suspended') is True):
        raise ReviewSignInRequired('The API login does not match the saved Router operator. Access is blocked; no different account or browser fallback was used.')


def read(name, arguments):
    """Scoped picker/identity reads; no model or operational writes."""
    from zendesk_notes import NoteAPI
    return _read(NoteAPI(), name, arguments)


def preview_session():
    """One operator check per preview, independent openers for concurrent GETs."""
    import copy
    import urllib.request
    from zendesk_notes import DraftReadAPI, NoRedirect

    api = DraftReadAPI()
    comments = copy.copy(api)
    comments.opener = urllib.request.build_opener(NoRedirect())

    def read_preview(name, arguments):
        return _read(comments if name == 'get_ticket_comments' else api, name, arguments)

    return read_preview, api


def _read(api, name, arguments):
    from zendesk_notes import user_records
    from zendesk_review import ReviewUnavailable, ticket_id
    binding = getattr(api, 'operator_binding', None)
    if not binding:
        raise ReviewUnavailable('The operator connection changed. Retry the read; no action was taken.')
    if name == 'list_view_tickets' and arguments == {
            'view':'my_active_tickets', 'per_page':20, 'page':arguments.get('page'), 'cep_only':False}:
        page = arguments['page']
        if type(page) is not int or not 1 <= page <= 100:
            raise ReviewUnavailable('Choose a valid inbox page.')
        return api._request('GET',f"/api/v2/views/{binding['view_id']}/tickets.json?per_page=20&page={page}")
    if name == 'get_ticket' and set(arguments) == {'ticket_id'}:
        number = ticket_id(arguments['ticket_id'])
        data = api._request('GET',f'/api/v2/tickets/{number}.json')
        ticket = data.get('ticket') if isinstance(data, dict) else None
        if not isinstance(ticket, dict) or ticket_id(ticket.get('id')) != number:
            raise ReviewUnavailable('Zendesk returned a different ticket. No history was connected.')
        requester_id = ticket.get('requester_id')
        if type(requester_id) is not int or requester_id <= 0:
            raise ReviewUnavailable('The ticket requester could not be verified. No history was connected.')
        # The ticket API carries only requester_id. Hydrate the same contact
        # shape as the MCP ticket read, using this authenticated snapshot and
        # the exact ticket-bound user, never draft links or property contacts.
        profile = api._request('GET',f'/api/v2/users/{requester_id}.json')
        requester = profile.get('user') if isinstance(profile, dict) else None
        if (not isinstance(requester, dict) or type(requester.get('id')) is not int
                or requester['id'] != requester_id):
            raise ReviewUnavailable('Zendesk returned an unverified requester profile. No history was connected.')
        contact = {'id':requester_id, **{key:requester.get(key) if isinstance(requester.get(key), str) else ''
            for key in ('name','email','phone')}}
        return {**data, 'ticket':{**ticket, 'requester':contact}}
    if name == 'get_ticket_comments' and set(arguments) <= {'ticket_id','full'} and 'ticket_id' in arguments:
        data = api._request('GET',f"/api/v2/tickets/{ticket_id(arguments['ticket_id'])}/comments.json?sort_order=asc&per_page=100&page=1")
        return {**data, 'ticket_id':ticket_id(arguments['ticket_id'])}
    if name == 'get_users' and set(arguments) == {'user_ids'}:
        # Identity resolution for the read-only comment check: the accepted
        # requester-side roster behind ticket_activity/read_ticket. No write.
        values = arguments['user_ids']
        if (not isinstance(values, list) or not 1 <= len(values) <= 100
                or any(type(value) is not int or value <= 0 for value in values)):
            raise ReviewUnavailable('Choose between 1 and 100 Zendesk users.')
        return {'users': user_records(api, values)}
    raise ReviewUnavailable('The operator inbox permits the existing ticket reads only.')


def worker_overrides():
    """No credentials in runtime arguments, configuration or diagnostics."""
    if not settings():
        return []
    return ['-c', 'mcp_servers.zendesk.command='+json.dumps(sys.executable),
            '-c', 'mcp_servers.zendesk.args='+json.dumps([str(Path(__file__).resolve()), '--stdio'])]


def connector_launch(api=None):
    """One verified credential snapshot, shared by workers and reviewed UI actions."""
    from zendesk_notes import NoteAPI
    from zendesk_review import ReviewUnavailable
    api = api or NoteAPI()  # Verifies the exact configured actor before starting tools.
    binding = getattr(api, 'operator_binding', None)
    if not binding:
        raise ReviewUnavailable('No Router operator API connection is enabled.')
    config_path = Path(os.environ.get('SKILL_ROUTER_MCP_CONFIG', Path.home()/'.cursor/mcp.json'))
    try:
        config = json.loads(config_path.read_text())['mcpServers']['zendesk']
        command, args = config['command'], config.get('args', [])
        if (not isinstance(command,str) or not command or config.get('disabled') or config.get('url')
                or not isinstance(args,list) or not all(isinstance(arg,str) for arg in args)
                or not isinstance(config.get('env',{}),dict)
                or any('zendesk_operator.py' in arg for arg in args)):
            raise ValueError()
        raw = base64.b64decode(api.headers['Authorization'].split(' ',1)[1]).decode()
        email, token = raw.split('/token:',1)
        if email.casefold() != binding['operator_email'].casefold():
            raise ValueError()
        environment = {**os.environ, **config.get('env',{}),
            'ZENDESK_API_TOKEN':token, 'ZENDESK_EMAIL':email,
            'ZENDESK_URL':'https://opendoor.zendesk.com', 'ZENDESK_SUBDOMAIN':'opendoor',
            'ZENDESK_CHROME_FALLBACK':'0'}
    except (OSError, ValueError, TypeError, KeyError):
        raise ReviewUnavailable('The local Zendesk connector configuration is invalid. No fallback account was selected.') from None
    return command, args, environment, api.session_hash, dict(binding)


def stdio():
    command, args, environment, _, _ = connector_launch()
    os.execvpe(command, [command, *args], environment)


if __name__ == '__main__':
    try:
        if sys.argv[1:] != ['--stdio']:
            raise ValueError()
        stdio()
    except Exception:
        print('Router Zendesk operator connection could not start. Verify its saved identity and credentials. No fallback was used.', file=sys.stderr)
        raise SystemExit(1)
