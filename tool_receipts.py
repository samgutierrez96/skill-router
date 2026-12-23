"""Payload-free observations from runtime events, never action receipts.

Only runtime-provided names, fixed outcome labels and numeric durations survive.
Do not retain arguments, command text, result bodies or model-written claims.
Decode only bounded protocol envelopes to recognize structured tool errors.
An orchestration completion does not attest to the connectors invoked inside it.
"""
import math
import re
import json

MAX_CALLS = 200
LIMITS = ('Runtime events only; nested connector calls may not be visible. '
          'Completed means the runtime completed the call, not that its data or any external action was verified. '
          'Arguments, commands, results and error messages are excluded.')
KINDS = {'mcp_tool_call': 'mcp', 'dynamicToolCall': 'dynamic',
         'dynamic_tool_call': 'dynamic', 'command_execution': 'command'}


def _name(value):
    return value if isinstance(value, str) and re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:/-]{0,119}', value) else 'unknown'


def _number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value >= 0


def _failure(value, depth=0):
    """Read protocol error flags, never search arbitrary customer message text."""
    if depth > 6:
        return None
    if isinstance(value, str):
        if len(value) > 16000:
            return None
        try:
            return _failure(json.loads(value), depth + 1)
        except (ValueError, RecursionError):
            return None
    if isinstance(value, list):
        return next((reason for row in value[:20] if (reason := _failure(row, depth + 1))), None)
    if not isinstance(value, dict):
        return None
    errors = [value[key] for key in ('_error', 'error', 'errors') if value.get(key)]
    if value.get('isError') is True or value.get('success') is False or errors:
        # Only the error field is classified; its contents are never persisted.
        error_text = str(errors)[:4000].lower()
        auth = ('cookie' in error_text and ('expired' in error_text or 'invalid' in error_text)) or 'unauthorized' in error_text
        return 'authentication' if auth else 'tool-error'
    # These are standard MCP/connector wrappers, not arbitrary business fields.
    for key in ('content', 'structuredContent', 'result'):
        if key in value:
            reason = _failure(value[key], depth + 1)
            if reason:
                return reason
    if value.get('type') == 'text':
        return _failure(value.get('text'), depth + 1)
    return None


def sanitize(value):
    """Revalidate the allowlist at persistence and review boundaries."""
    if not isinstance(value, dict) or value.get('version') != 1 or not isinstance(value.get('calls'), list):
        return None
    calls = []
    for row in value['calls'][:MAX_CALLS]:
        if not isinstance(row, dict) or row.get('kind') not in {'mcp', 'dynamic', 'command'}:
            continue
        call = {'kind': row['kind'], 'tool': _name(row.get('tool')),
                'outcome': row.get('outcome') if row.get('outcome') in {'completed', 'failed', 'incomplete', 'unknown'} else 'unknown',
                'result_check': row.get('result_check') if row.get('result_check') in {'reported-error', 'no-reported-error', 'not-visible'} else 'not-visible'}
        if row.get('server') is not None:
            call['server'] = _name(row['server'])
        if _number(row.get('duration_ms')):
            call['duration_ms'] = round(row['duration_ms'], 1)
        if row.get('failure_kind') in {'authentication', 'tool-error', 'execution-error'}:
            call['failure_kind'] = row['failure_kind']
        calls.append(call)
    result = {'version': 1, 'calls': calls, 'limits': LIMITS,
              'truncated': bool(value.get('truncated') or len(value['calls']) > MAX_CALLS)}
    if any(row.get('server') == 'zendesk_gumloop' for row in calls):
        if _number(value.get('gumloop_credits')):
            result['gumloop_credits'] = value['gumloop_credits']
        if value.get('gumloop_blocked') is True:
            result['gumloop_blocked'] = True
    if isinstance(value.get('request_ref'), str) and re.fullmatch(r'[0-9a-f]{16}', value['request_ref']):
        result['request_ref'] = value['request_ref']
    return result


class Collector:
    def __init__(self):
        self.rows = {}
        self.truncated = False
        self._costs = {}
        self._blocked = False

    def _pilot(self, result):
        # Never grade success from prose or a platform completion. A structured
        # blocker vetoes timing even if a partial draft was returned.
        try:
            if not isinstance(result, dict) or result.get('isError'):
                return
            packet = json.loads(result['content'][0]['text'])
            if not isinstance(packet, dict):
                return
            failures = ('needs_input','needs_review','blocked','failed','paused','error',
                        'stopped','cancelled','canceled','checkpointed')
            if (packet.get('state') in failures or packet.get('pending_approvals')
                    or packet.get('blocker') or packet.get('outcome')=='partial_record_evidence'
                    or any(isinstance(row,dict) and row.get('status') in failures
                           for row in (packet.get('native_evidence'),packet.get('response')))):
                self._blocked = True
            session = packet.get('session_id')
            usage = packet.get('usage')
            if not isinstance(session, str) or not session or not isinstance(usage, dict):
                return
            # Gumloop reports the cumulative session charge as credit_cost.
            # Do not add tool/flow subcounts or count the same wait twice.
            credits = next((usage[k] for k in ('credit_cost','credits','credits_used')
                            if _number(usage.get(k))), None)
            # A wait returns cumulative usage for the same interaction.
            self._costs[session] = credits if _number(credits) else None
        except (ValueError, TypeError, KeyError, IndexError, RecursionError):
            return

    def observe(self, event):
        if event.get('type') not in {'item.started', 'item.completed'}:
            return
        item = event.get('item') or {}
        if not isinstance(item, dict):
            return
        kind = KINDS.get(item.get('type'))
        if not kind:
            return
        # IDs are used only for deduplication inside this turn, never persisted.
        key = item.get('id') if isinstance(item.get('id'), str) and item['id'] else ('unidentified', len(self.rows))
        if key not in self.rows:
            if len(self.rows) >= MAX_CALLS:
                self.truncated = True
                return
            self.rows[key] = {'kind': kind, 'tool': 'command_execution' if kind == 'command' else _name(item.get('tool') or item.get('name')),
                              'outcome': 'incomplete', 'result_check': 'not-visible'}
        row = self.rows[key]
        if item.get('server') is not None:
            row['server'] = _name(item['server'])
        stamp = event.get('elapsed_ms')
        if event['type'] == 'item.started':
            if _number(stamp):
                row.setdefault('_started', stamp)
            return
        result = item.get('result')
        if row.get('server') == 'zendesk_gumloop' and row['tool'] in ('read_browser','wait_browser'):
            self._pilot(result)
        failure_kind = _failure(result)
        reported_error = bool(item.get('error')) or item.get('success') is False
        reported_error = reported_error or failure_kind is not None
        status = item.get('status')
        if kind == 'command':
            code = item.get('exit_code', item.get('exitCode'))
            reported_error = reported_error or (isinstance(code, int) and code != 0)
            complete = code == 0 and not isinstance(code, bool)
        else:
            complete = status == 'completed' or (kind == 'dynamic' and item.get('success') is True)
        row['outcome'] = 'failed' if reported_error or status in {'failed', 'error', 'cancelled', 'interrupted'} else 'completed' if complete else 'unknown'
        row['result_check'] = 'reported-error' if reported_error else 'no-reported-error' if complete else 'not-visible'
        if row['outcome'] == 'failed':
            row['failure_kind'] = failure_kind or 'execution-error'
        if _number(stamp) and _number(row.get('_started')) and stamp >= row['_started']:
            row['duration_ms'] = stamp - row['_started']
        elif _number(item.get('durationMs')):
            row['duration_ms'] = item['durationMs']

    def receipt(self):
        credits = list(self._costs.values())
        return sanitize({'version': 1, 'calls': list(self.rows.values()), 'truncated': self.truncated,
                         'gumloop_blocked':self._blocked,
                         'gumloop_credits':sum(credits) if credits and None not in credits else None})
