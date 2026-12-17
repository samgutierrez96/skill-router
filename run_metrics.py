"""Bounded timing records, excluding requests, notes and connector payloads."""
import json
import os
from pathlib import Path
import threading
import tool_receipts
from datetime import datetime, timezone

_lock = threading.Lock()
METRICS_PATH = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', Path(__file__).parent / '.runtime')) / 'run-metrics.jsonl'


def record(response, path=None):
    if response.get('execution_mode') not in {'codex-app-server', 'codex-project', 'local-draft-edit', 'local-draft-reuse'}:
        return False
    path = Path(path) if path else METRICS_PATH
    runtime = response.get('runtime_details', {})
    numeric = lambda data: {key: value for key, value in data.items()
                            if isinstance(value, (int, float)) and not isinstance(value, bool)}
    entry = {'recorded_at': datetime.now(timezone.utc).isoformat(),
             'route': response.get('route'), 'status': response.get('status'),
             'execution_mode': response.get('execution_mode'),
             'skill_revision': response.get('skill_revision'),
             'runtime': {key: runtime.get(key) for key in ('runtime_reused', 'model', 'reasoning_effort',
                        'service_tier', 'project_instructions_loaded', 'approval_review', 'approval_policy', 'sandbox',
                        'read_tool_schemas_preloaded', 'connector_readiness')},
             'timing': numeric(response.get('timing', {})),
             'runtime_timing': numeric(response.get('runtime_timing', {}))}
    if response.get('execution_mode') in {'local-draft-edit', 'local-draft-reuse'}:
        entry['model_calls'] = 0
    usage = response.get('usage') or {}
    receipt = tool_receipts.sanitize(response.get('tool_receipts'))
    if receipt is not None:
        entry['tool_receipts'] = receipt
    if response.get('route') == 'zendesk' and response.get('reply_check'):
        calls = [row for row in (receipt or {}).get('calls', []) if row['kind'] == 'mcp' and
                 (row.get('server') == 'browser-mcp' or (row.get('server') == 'zendesk_gumloop'
                  and row['tool'] in ('read_browser','wait_browser')))]
        observed = sorted({row['server'] for row in calls})
        entry['browser_check'] = {
            'selected':'gumloop' if response.get('browser_trial') == 'gumloop' else 'default',
            'observed':observed, 'calls':len(calls),
            'draft_pair':response.get('reply_check_draft') is True,
            'reused':response.get('draft_reused') is True,
            'reported_block':bool((receipt or {}).get('gumloop_blocked')
                                  or any(row['outcome']=='failed' for row in calls))}
        if calls and all('duration_ms' in row for row in calls):
            entry['browser_check']['tool_sum_ms'] = sum(row['duration_ms'] for row in calls)
        assignment = response.get('inbox_browser')
        if isinstance(assignment,dict) and assignment.get('mode') in ('experiment','gumloop'):
            entry['browser_check']['inbox_mode'] = assignment['mode']
            entry['browser_check']['speed_eligible'] = bool(assignment.get('observed')
                and assignment.get('drafted') and not assignment.get('blocked'))
            if assignment.get('group') in ('initial','followup'):
                entry['browser_check']['group'] = assignment['group']
    snapshot = response.get('conversation_snapshot') or {}
    if snapshot:
        entry['conversation_context'] = {'context_only':bool(response.get('context_only')),
            'message_count':len(snapshot.get('messages', [])),
            'source_count':len({row.get('source') for row in snapshot.get('messages', [])}),
            'partial':snapshot.get('coverage') != 'complete'}
    # Preserve provider-reported counters separately from the handoff estimate.
    # 'total' can cover a retained thread; 'last' is its last model call, not
    # necessarily the entire operator request. Never add cached tokens again.
    fields = ('totalTokens', 'inputTokens', 'cachedInputTokens', 'cacheWriteInputTokens',
              'outputTokens', 'reasoningOutputTokens', 'input_tokens', 'output_tokens',
              'cached_input_tokens')
    entry['usage'] = {scope: {key: value for key, value in usage.get(scope, {}).items()
                             if key in fields and isinstance(value, (int, float)) and not isinstance(value, bool)}
                      for scope in ('total', 'last') if isinstance(usage.get(scope), dict)}
    try:
        with _lock:
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            if path.exists() and path.stat().st_size >= 1024 * 1024:
                path.replace(path.with_suffix('.previous.jsonl'))
            fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
            with os.fdopen(fd, 'a', encoding='utf-8') as handle:
                handle.write(json.dumps(entry) + '\n')
    except OSError:
        # A metrics failure cannot cause a completed external action to replay.
        return False
    return True
