"""Observe actual HQI creates. No lookup, retry, mutation or prose inference."""
import hashlib
import json
import re


def from_item(item):
    if (item.get('type') not in {'mcp_tool_call', 'mcpToolCall'}
            or item.get('server') != 'opshub' or item.get('tool') != 'call_operation'
            or item.get('status') != 'completed' or item.get('error')):
        return None
    arguments = item.get('arguments')
    if (not isinstance(arguments, dict) or arguments.get('operation_name') != 'StartTriageProcess'
            or arguments.get('dry_run') is True):
        return None
    variables = arguments.get('variables')
    payload = variables.get('input') if isinstance(variables, dict) else None
    if not isinstance(payload, dict) or payload.get('overrideResult'):
        return None  # A work-order override is not the HQI intake being shown.
    flip = payload.get('flipToken')
    source = payload.get('source')
    message = source.get('message') if isinstance(source, dict) else None
    if (not isinstance(flip, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', flip)
            or not isinstance(message, str) or not message.strip() or len(message) > 100000):
        return None
    # Intake fields/severity/access rules belong to the owning skill. This
    # proves creation, not report quality, triage or resolution.
    result = item.get('result')
    if not isinstance(result, dict) or result.get('isError') or result.get('error'):
        return None
    payloads = []
    if isinstance(result.get('structuredContent'), dict):
        payloads.append(result['structuredContent'])
    blocks = result.get('content')
    if isinstance(blocks, list) and len(blocks) > 20:
        return None
    for block in blocks[:20] if isinstance(blocks, list) else []:
        if not isinstance(block, dict) or block.get('type') != 'text':
            continue
        try:
            value = json.loads(block.get('text', ''))
        except (TypeError, ValueError):
            continue
        if isinstance(value, dict):
            payloads.append(value)
    ids = set()
    for value in payloads:
        if (any(value.get(key) for key in ('errors', 'error', '_error', '_dry_run', 'isError', 'sessionExpired'))
                or value.get('status') in {'needs_input','preview','error','failed'}):
            return None
        data = value.get('data', value)
        if not isinstance(data, dict) or any(data.get(key) for key in ('errors', 'error', '_error', '_dry_run')):
            return None
        try:
            task_id = data['homework']['startTriageProcess']['taskId']
        except (TypeError, KeyError):
            continue
        if isinstance(task_id, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', task_id):
            ids.add(task_id)
    if len(ids) != 1:
        return None
    task_id = ids.pop()
    return {'version': 1, 'operation': 'StartTriageProcess', 'state': 'created',
            'task_id': task_id, 'task_url': 'https://opshub.apps.opendoor.com/tasks/' + task_id,
            'flip_token': flip, 'message_sha256': hashlib.sha256(message.strip().encode()).hexdigest()}
