"""Bounded evidence reads through connected apps, never copied OAuth.

The existing tool-less planner follows the inventory-selected kb-answer-for-callers
skill. This bridge exposes reads only: no model turn, source edit or customer action.
"""
import json
import os
import re
import shutil
from urllib.parse import urlparse
import app_server

SEARCH = 'glean_glean_opendoor.search'
PUBLIC_SEARCH = 'slack.slack_search_public'
THREAD = 'slack.slack_read_thread'
DOCUMENT = 'google_drive.fetch'
WEBSITE = 'search_service.web_run'
READ_TOOLS = {SEARCH, PUBLIC_SEARCH, THREAD, DOCUMENT, WEBSITE}
MAX_CALLS = 8
MAX_EVIDENCE_CHARS = 180000


def queries(value):
    if not isinstance(value, list) or not 1 <= len(value) <= 2:
        raise ValueError('Knowledge review requires one or two focused business-evidence queries.')
    for query in value:
        if (not isinstance(query, str) or not 3 <= len(query) <= 120
                or re.search(r'[@\r\n]|https?://|\d{5,}|\b\d{3}[- .]\d{3}[- .]\d{4}\b', query)):
            raise ValueError('Knowledge queries must use policy keywords, not customer identifiers or URLs.')
    return value


def validate_arguments(value, schema):
    """Validate discovered JSON types; connector validation remains authoritative."""
    if 'anyOf' in schema:
        for option in schema['anyOf']:
            try:
                validate_arguments(value, option)
                return
            except ValueError:
                pass
        raise ValueError('Knowledge read arguments do not match the connected tool schema.')
    kind = schema.get('type')
    kinds = kind if isinstance(kind, list) else [kind]
    matches = {'object':isinstance(value, dict), 'array':isinstance(value, list),
        'string':isinstance(value, str), 'integer':type(value) is int,
        'number':type(value) in {int, float}, 'boolean':type(value) is bool, 'null':value is None}
    if kind and not any(matches.get(item, False) for item in kinds):
        raise ValueError('Knowledge read arguments do not match the connected tool schema.')
    if 'enum' in schema and value not in schema['enum']:
        raise ValueError('Unsupported knowledge read argument.')
    if isinstance(value, dict):
        properties = schema.get('properties', {})
        if set(value) - set(properties) or set(schema.get('required', [])) - set(value):
            raise ValueError('Knowledge read arguments contain missing or unsupported fields.')
        for key, child in value.items():
            validate_arguments(child, properties[key])
    if isinstance(value, list):
        if len(value) > 20:
            raise ValueError('Knowledge read arguments exceed the bounded request size.')
        for child in value:
            validate_arguments(child, schema.get('items', {}))
    if type(value) in {int, float} and (value < schema.get('minimum', value) or value > schema.get('maximum', value)):
        raise ValueError('Knowledge read arguments are outside the connected tool limits.')


def observed_links(evidence):
    text = json.dumps(evidence, ensure_ascii=False)
    return {url.rstrip('.,);]') for url in re.findall(r'https://[^\s<>"\\]+', text)}


class Client:
    allowed_tools = READ_TOOLS
    required_tool = SEARCH

    def __init__(self, workspace, cancel_event=None):
        binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
        if not binary:
            raise ValueError('Connected knowledge research requires the signed-in Codex runtime. Nothing was saved.')
        self.runtime = app_server.AppServer(binary, workspace)
        self.cancel_event = cancel_event
        self.tools = {}
        self.thread_id = None

    def check_cancelled(self):
        if self.cancel_event and self.cancel_event.is_set():
            raise ValueError('Stopped before the next knowledge read. Nothing was saved.')

    def __enter__(self):
        try:
            self.check_cancelled()
            self.runtime.ensure_started()
            self.thread_id = self.runtime.call('thread/start', {'cwd':self.runtime.workspace,
                'ephemeral':True, 'approvalPolicy':'never', 'sandbox':'read-only',
                'allowProviderModelFallback':False})['thread']['id']
            cursor = None
            for _ in range(4):
                self.check_cancelled()
                status = self.runtime.call('mcpServerStatus/list', {'threadId':self.thread_id,
                    'serverName':'codex_apps', 'detail':'toolsAndAuthOnly', 'limit':10, 'cursor':cursor})
                for item in status.get('data', []):
                    if item.get('name') == 'codex_apps':
                        for name, tool in item.get('tools', {}).items():
                            if name in self.allowed_tools and isinstance(tool.get('inputSchema'), dict):
                                self.tools[name] = tool['inputSchema']
                cursor = status.get('nextCursor')
                if not cursor:
                    break
            if self.required_tool and self.required_tool not in self.tools:
                raise ValueError('Glean search is not available in Skill Router’s connected apps. Connect Glean in Codex, then retry. Nothing was saved.')
            if not self.tools:
                raise ValueError('No supported connected read tools are available. Nothing was changed.')
            return self
        except (app_server.RpcError, app_server.TransportError, TimeoutError, OSError, KeyError):
            self.runtime.close()
            raise ValueError('Skill Router could not open the connected knowledge tools. Check the Codex connection; nothing was saved.') from None
        except Exception:
            self.runtime.close()
            raise

    def __exit__(self, *args):
        self.runtime.close()

    def catalog(self):
        tools = dict(self.tools)
        if WEBSITE in tools:
            tools[WEBSITE] = {**tools[WEBSITE], 'properties':{key:value
                for key, value in tools[WEBSITE].get('properties', {}).items()
                if key in {'open', 'response_length'}}}
        return tools

    def read(self, name, arguments, evidence=()):
        self.check_cancelled()
        if not isinstance(name, str) or name not in READ_TOOLS or name not in self.tools:
            raise ValueError('Only discovered, allowlisted knowledge reads are permitted. No source save was made.')
        if not isinstance(arguments, dict) or len(json.dumps(arguments)) > 6000:
            raise ValueError('Knowledge read arguments exceed the bounded request size.')
        arguments = dict(arguments)
        links = observed_links(evidence)
        if name == SEARCH:
            queries([arguments.get('query')])
            arguments['_user_goal'] = arguments['query']
            if 'num_results' in self.tools[name].get('properties', {}):
                arguments.setdefault('num_results', 5)
                if type(arguments['num_results']) is not int or not 1 <= arguments['num_results'] <= 10:
                    raise ValueError('Knowledge search is limited to ten results per read.')
        elif name == PUBLIC_SEARCH:
            keywords = arguments.get('keywords')
            if not isinstance(keywords, list) or not keywords or not all(isinstance(word, str) for word in keywords):
                raise ValueError('Public Slack knowledge search requires focused policy keywords.')
            queries([' '.join(keywords)])
            if arguments.get('filters') or arguments.get('context_channel_id'):
                raise ValueError('Generic knowledge research cannot target customer or private-channel records.')
            arguments.setdefault('limit', 5)
            if type(arguments['limit']) is not int or not 1 <= arguments['limit'] <= 10:
                raise ValueError('Public Slack knowledge search is limited to ten results.')
        elif name == THREAD:
            channel, timestamp = arguments.get('channel_id'), arguments.get('message_ts')
            if not isinstance(channel, str) or not isinstance(timestamp, str) or not re.fullmatch(r'\d+\.\d{6}', timestamp):
                raise ValueError('Choose an observed source thread for the knowledge read.')
            if not any(re.search(r'/archives/' + re.escape(channel) + r'/p' + re.escape(timestamp.replace('.', '')) + r'(?:\D|$)', link) for link in links):
                raise ValueError('Knowledge thread reads must follow a link returned by the evidence search.')
            arguments.setdefault('limit', 50)
            if type(arguments['limit']) is not int or not 1 <= arguments['limit'] <= 100:
                raise ValueError('Knowledge thread reads are limited to one hundred replies per page.')
        elif name == DOCUMENT:
            url = arguments.get('url')
            if not isinstance(url, str) or url not in links or urlparse(url).hostname not in {'docs.google.com', 'drive.google.com'}:
                raise ValueError('Knowledge document reads must follow an observed Google Drive source link.')
            if any(value for key, value in arguments.items() if key != 'url'):
                raise ValueError('Knowledge research permits readable document text only, not raw downloads.')
        elif name == WEBSITE:
            if set(arguments) - {'open', 'response_length'} or not isinstance(arguments.get('open'), list) or not 1 <= len(arguments['open']) <= 2:
                raise ValueError('Knowledge website reads permit opening observed official sources only, not public web search.')
            for item in arguments['open']:
                url = item.get('ref_id') if isinstance(item, dict) else None
                host = urlparse(url).hostname if isinstance(url, str) else ''
                if not isinstance(url, str) or url not in links or not host or not (host == 'opendoor.com' or host.endswith('.opendoor.com')):
                    raise ValueError('Knowledge website reads must follow an observed official Opendoor source link.')
        validate_arguments(arguments, self.catalog()[name])
        try:
            result = self.runtime.call('mcpServer/tool/call', {'threadId':self.thread_id,
                'server':'codex_apps', 'tool':name, 'arguments':arguments}, timeout=30)
        except (app_server.RpcError, app_server.TransportError, TimeoutError, OSError):
            raise ValueError('The connected knowledge read failed or timed out. No write or automatic retry was made.') from None
        if not isinstance(result, dict) or result.get('isError'):
            text = json.dumps(result).lower()
            connector = 'Glean' if name == SEARCH else 'Slack' if name in {THREAD, PUBLIC_SEARCH} else 'Google Drive' if name == DOCUMENT else 'website'
            if re.search(r'\b401\b|\b403\b|sign.?in|unauthori[sz]ed|authentication|session.{0,20}expired', text):
                raise ValueError(f'The connected {connector} read requires sign-in or access. Check that connection in Codex, then retry. Nothing was saved.')
            raise ValueError(f'The connected {connector} read did not return usable evidence. Nothing was saved.')
        if not result.get('content') and not result.get('structuredContent'):
            raise ValueError('The connected knowledge read returned no evidence. Nothing was saved.')
        if len(json.dumps(result, ensure_ascii=False)) > 60000:
            raise ValueError('Knowledge evidence exceeds the bounded review size. Narrow the search or page the source; nothing was saved.')
        return {'tool':name, 'read_only':True, 'content':result}


def research(terms=None, *, workspace, requests=None, evidence=(), cancel_event=None):
    if requests is None:
        requests = [{'tool':SEARCH, 'arguments':{'query':term}} for term in queries(terms)]
    if not isinstance(requests, list) or not 1 <= len(requests) <= 2:
        raise ValueError('Knowledge research permits one or two read requests at a time.')
    prior = list(evidence)
    if len(prior) + len(requests) > MAX_CALLS:
        raise ValueError('The bounded knowledge review needs more evidence. Nothing was saved; narrow the research request.')
    with Client(workspace, cancel_event) as client:
        observed = []
        for request in requests:
            if not isinstance(request, dict) or set(request) != {'tool', 'arguments'}:
                raise ValueError('Knowledge research returned an invalid read request. Nothing was saved.')
            if not prior and not observed and request['tool'] != SEARCH:
                raise ValueError('Knowledge research must start with connected Glean search.')
            observed.append(client.read(request['tool'], request['arguments'], prior + observed))
            if len(json.dumps(prior + observed, ensure_ascii=False)) > MAX_EVIDENCE_CHARS:
                raise ValueError('The bounded knowledge evidence budget was reached. Nothing was saved.')
        return {'reads':observed, 'available_read_tools':client.catalog(),
                'skill':'kb-answer-for-callers', 'connection':'codex_connected_apps'}
