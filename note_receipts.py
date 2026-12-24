"""Read successful OpsHub note receipts from runtime MCP events, never prose."""
import hashlib
import json
import re


def body_hash(body):
    return hashlib.sha256(body.replace('\r\n', '\n').strip().encode()).hexdigest()


_THREAD_SEPARATOR = re.compile(
    r'(?<!\S)(https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+/p[0-9]+'
    r'\?thread_ts=[0-9]+\.[0-9]+)&(?=cid=[A-Z0-9]+(?:\s|$))')


def matches_echo(submitted, returned):
    """OpsHub may HTML-escape a Slack thread query separator in its echo.

    Compare in one direction only. Never decode arbitrary note text, discard
    query parameters or change the submitted body used for receipt hashes.
    """
    return (isinstance(submitted, str) and isinstance(returned, str)
            and (returned == submitted or returned == _THREAD_SEPARATOR.sub(r'\1&amp;', submitted)))


def from_item(item):
    if (item.get('type') not in {'mcp_tool_call', 'mcpToolCall'}
            or item.get('server') != 'opshub' or item.get('tool') != 'call_operation'
            or item.get('status') != 'completed' or item.get('error')):
        return None
    arguments = item.get('arguments') or {}
    if (not isinstance(arguments, dict) or arguments.get('operation_name') != 'CreateCustomerNote'
            or arguments.get('dry_run') is True):
        return None
    variables = arguments.get('variables') or {}
    if not isinstance(variables, dict) or variables.get('contextType') != 'CONTACT':
        return None
    customer = variables.get('contextIdentifier')
    body = variables.get('body')
    if not isinstance(customer, str) or not re.fullmatch(r'[A-Za-z0-9-]{1,200}', customer) or not isinstance(body, str) or not body.strip():
        return None
    result = item.get('result') or {}
    if not isinstance(result, dict) or result.get('isError'):
        return None
    ids = set()
    # MCP content is returned by the actual completed operation. Do not search
    # arbitrary nested data, assistant claims, or the request's note body.
    for block in result.get('content') or []:
        if not isinstance(block, dict) or block.get('type') != 'text':
            continue
        try:
            data = json.loads(block.get('text', ''))
            if not isinstance(data, dict) or data.get('errors') or data.get('_dry_run') or data.get('_error'):
                continue
            note_id = data['notes']['createNote']['note']['id']
            if isinstance(note_id, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', note_id):
                ids.add(note_id)
        except (ValueError, KeyError, TypeError):
            continue
    if len(ids) != 1:
        return None
    return {'note_id': ids.pop(), 'customer_url': f'https://opshub.apps.opendoor.com/customers/{customer}',
            'body_sha256': body_hash(body)}


def matching(text, receipts):
    if not isinstance(text, str):
        return None
    box = re.search(r'```(?:text)?[ \t]*\r?\n(.*?)\r?\n```', text, re.S)
    body = box.group(1) if box else text
    if not body.startswith('Property Address:') or 'Follow Up Link:' not in body:
        return None
    digest = body_hash(body)
    candidates = {(r.get('note_id'), r.get('customer_url')): r for r in receipts
                  if isinstance(r, dict) and r.get('body_sha256') == digest and r.get('note_id') and r.get('customer_url')}
    return next(iter(candidates.values())) if len(candidates) == 1 else None


def update_from_item(item):
    """An update has no customer field: retain evidence, not a target claim."""
    if (item.get('type') not in {'mcp_tool_call', 'mcpToolCall'}
            or item.get('server') != 'opshub' or item.get('tool') != 'call_operation'
            or item.get('status') != 'completed' or item.get('error')):
        return None
    args = item.get('arguments') or {}
    if not isinstance(args, dict) or args.get('operation_name') != 'UpdateCustomerNote':
        return None
    variables = args.get('variables') or {}
    if not isinstance(variables, dict) or variables.get('contextType') != 'CONTACT':
        return None
    note_id, body = variables.get('id'), variables.get('body')
    if (not isinstance(note_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', note_id)
            or not isinstance(body, str) or not body.strip()):
        return None
    result = item.get('result') or {}
    if not isinstance(result, dict) or result.get('isError'):
        return None
    for block in result.get('content') or []:
        try:
            data = json.loads(block.get('text', '')) if block.get('type') == 'text' else {}
            if (not data.get('errors') and not data.get('_error') and not data.get('_dry_run')
                    and data['notes']['updateNote']['note']['id'] == note_id):
                return {'note_id':note_id, 'body_sha256':body_hash(body)}
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return None


def bind_updates(updates, originals):
    """Only the caller's retained successful create/update establishes ownership."""
    bound = []
    for update in updates:
        targets = {r['customer_url'] for r in originals if isinstance(r, dict)
                   and r.get('note_id') == update.get('note_id') and r.get('customer_url')}
        if len(targets) == 1:
            bound.append({**update, 'customer_url':targets.pop()})
    return bound
