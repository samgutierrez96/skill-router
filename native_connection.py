"""Metadata-only native connection health, never a browser or permission bridge.

Existing inherited desktop channels are checked, not discovered or recreated.
A live path does not establish Chrome access for a separate Router worker.
"""
import hashlib
import os
from pathlib import Path
import re
import threading


_lock = threading.Lock()
_failure = None
CODEX_CONFIG_PATH = Path(os.environ.get('CODEX_HOME', Path.home() / '.codex')) / 'config.toml'
_CONNECTION_KEYS = ('BROWSER_USE_ACCESS_PIPE_PATH', 'BROWSER_USE_ACCESS_EXECUTOR_ID',
                    'BROWSER_USE_ACCESS_VERIFYING_IDENTITY', 'CODEX_APP_TOOLS_PIPE_PATH')
_MESSAGES = {
    'expired': 'Router’s desktop connection has expired. Refreshing this page or reconnecting Chrome alone will not replace the background process’s connection. Relaunch Router from a current connected desktop session, then verify worker browser access before continuing the saved workflow.',
    'unavailable': 'This Router process has no inherited desktop browser connection. Chrome working in a separate chat does not enable this worker. Browser-required steps need a supported connected runtime; connector-only work is unchanged.',
    'work_settings': 'Router’s worker reports “Local browser use is disabled in Work settings.” Browser access must be enabled for this executing runtime through the supported Work controls. Refreshing this page is not a fix. No pending customer action was retried by this check.',
    'disconnected': 'Router’s worker lost its native browser connection. Verify the executing runtime’s connection before continuing. Refreshing this page alone is not a confirmed fix; completed customer actions must not be repeated.',
}


def _revision():
    # Compare contexts without retaining or returning channel paths or identities.
    return hashlib.sha256('\0'.join(os.environ.get(key, '') for key in _CONNECTION_KEYS).encode()).hexdigest()


def agent360_configured():
    """Read explicit local enablement, never connection state or credentials."""
    try:
        config = CODEX_CONFIG_PATH.read_text(encoding='utf-8')
    except (OSError, UnicodeError):
        return False
    section = re.search(r'(?ms)^\s*\[mcp_servers\.browser-mcp\][ \t]*(?:#.*)?\n(.*?)(?=^\s*\[|\Z)', config)
    return bool(section and re.search(r'(?m)^[ \t]*enabled[ \t]*=[ \t]*true[ \t]*(?:#.*)?$', section.group(1)))


def status():
    """No tool calls, networking, customer reads, or readiness claims."""
    if agent360_configured():
        return {'state': 'agent360_configured', 'browser_verified': False,
                'agent360_fallback': True, 'message': '', 'scope': 'router-worker'}
    path = os.environ.get('BROWSER_USE_ACCESS_PIPE_PATH')
    try:
        live = bool(path and Path(path).is_absolute() and Path(path).exists())
    except OSError:
        live = False
    if not path:
        code = 'unavailable'
    elif not live:
        code = 'expired'
    else:
        with _lock:
            failure = _failure
        code = failure[1] if failure and failure[0] == _revision() else 'unverified'
    return {'state': code, 'browser_verified': False, 'agent360_fallback': False,
            'message': _MESSAGES.get(code, ''), 'scope': 'router-worker'}


def observe(event):
    """Retain only a known failure code from an actual native tool failure.

    Do not infer a connection error from assistant prose, or retain arbitrary
    tool payloads. Successful app inventory is not proof of browser access.
    """
    global _failure
    item = event.get('item', {})
    if (event.get('type') != 'item.completed' or item.get('type') != 'mcp_tool_call'
            or item.get('server') not in {'cua_repl', 'mcp__cua_repl'}):
        return
    result = item.get('result') or {}
    if not isinstance(result, dict):
        return
    failed = item.get('status') == 'failed' or result.get('isError')
    arguments = item.get('arguments') or {}
    code = arguments.get('code', '') if isinstance(arguments, dict) else ''
    if (not failed and item.get('status') == 'completed' and isinstance(code, str)
            and re.search(r'\bcua\.(?:listBrowsers|getBrowser|getTab|createBrowserTab|listTabs)\s*\(', code)):
        with _lock:
            _failure = None
        # A successful browser API call clears a prior denial, but does not
        # establish workflow capability, a background window or action approval.
        return
    if not failed:
        return
    # The first text block is the error; subsequent blocks can be tool docs.
    content = result.get('content', [])
    if not isinstance(content, list):
        return
    text = next((block.get('text', '') for block in content
                 if isinstance(block, dict) and block.get('type') == 'text'), '')
    if not isinstance(text, str):
        return
    if text.strip() == 'Local browser use is disabled in Work settings':
        code = 'work_settings'
    elif any(error in text.lower() for error in ('native pipe path unavailable', 'native pipe closed before response')):
        code = 'disconnected'
    else:
        return
    with _lock:
        _failure = (_revision(), code)
