"""Observe confirmed incident creation, never assistant prose or previews."""
import hashlib
import json
import re


def from_item(item):
    if (item.get('type') not in {'mcp_tool_call', 'mcpToolCall'}
            or item.get('server') != 'opshub' or item.get('tool') != 'call_operation'
            or item.get('status') != 'completed' or item.get('error')):
        return None
    args = item.get('arguments') or {}
    if not isinstance(args, dict):
        return None
    variables = args.get('variables') or {}
    if not isinstance(variables, dict):
        return None
    if args.get('operation_name') != 'ReportIncident' or args.get('dry_run') is True:
        return None
    flip, body = variables.get('flipToken'), variables.get('description')
    if not isinstance(flip, str) or not isinstance(body, str) or not body.strip():
        return None
    result = item.get('result') or {}
    if not isinstance(result, dict) or result.get('isError'):
        return None
    payloads = [result['structuredContent']] if isinstance(result.get('structuredContent'), dict) else []
    blocks = result.get('content') or []
    if not isinstance(blocks, list) or len(blocks) > 20:
        return None
    for block in blocks:
        if not isinstance(block, dict):
            continue
        try:
            value = json.loads(block.get('text', '')) if block.get('type') == 'text' else None
            if isinstance(value, dict):
                payloads.append(value)
        except (ValueError, TypeError):
            continue
    tokens = set()
    for value in payloads:
        if any(value.get(key) for key in ('errors','error','_error','isError','_dry_run','gate')):
            return None
        data = value.get('data', value)
        if not isinstance(data, dict) or any(data.get(key) for key in ('errors','error','_error','_dry_run','gate')):
            return None
        tango = data.get('tango')
        mutation = tango.get('reportIncident') if isinstance(tango, dict) else None
        report = mutation.get('report') if isinstance(mutation, dict) else None
        if not isinstance(report, dict):
            continue
        token = report.get('token')
        if (isinstance(token, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', token)
                and report.get('flipToken') == flip and report.get('description') == body):
            tokens.add(token)
    if len(tokens) != 1:
        return None
    return {'operation':'ReportIncident', 'state':'created', 'report_token':tokens.pop(),
            'flip_token':flip, 'description_sha256':hashlib.sha256(body.encode()).hexdigest()}
