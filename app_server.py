"""Persistent Codex app-server transport. One runtime per authoritative project.

New cases get separate threads; only an explicit continuation resumes a case.
No automatic turn retries, approval acceptance, model fallback or payload logging.
"""
import atexit
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import queue
import subprocess
import sys
import threading
import time
import native_connection
from opshub_evidence import HOSTED as HOSTED_OPSHUB
import zendesk_operator


class TransportError(Exception):
    pass


class RpcError(Exception):
    pass


class ActiveWriterError(RpcError):
    pass


class DirectToolsNotReady(RpcError):
    """Tool discovery stopped before any direct call, not an access denial."""


PERMISSIONS_PATH = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', Path(__file__).parent / '.runtime')) / 'permissions.json'
CHECKPOINT_WRAP_UP_SECONDS = 8
MCP_READY_TIMEOUT_SECONDS = 20
MCP_READY_POLL_SECONDS = .1
SUPERDOJO_OPSHUB = 'opshub'
SUPERDOJO_NOTE_TOOLS = frozenset({'call_operation', 'whoami'})
BROWSER_IDLE_RECONNECT_SECONDS = 15 * 60


def permission_settings():
    """An explicit local operator choice; never infer access from a benchmark."""
    mode = json.loads(PERMISSIONS_PATH.read_text()).get('mode') if PERMISSIONS_PATH.exists() else 'auto-review'
    if mode == 'full-access':
        return {'approvalPolicy': 'never', 'approvalsReviewer': 'user', 'sandbox': 'danger-full-access'}
    if mode != 'auto-review':
        raise ValueError('Unknown Skill Router permission mode')
    return {'approvalPolicy': 'on-request', 'approvalsReviewer': 'auto_review', 'sandbox': 'workspace-write'}


def config_revision(workspace):
    """Restart an idle runtime when its user/project configuration changes."""
    home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
    paths = {home / "config.toml", home / "od-ai.config.toml", PERMISSIONS_PATH}
    state = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', Path(__file__).parent/'.runtime'))
    paths.add(state/'zendesk-operator.json')
    if zendesk_operator.settings():
        paths.add(Path(os.environ.get('SKILL_ROUTER_ZENDESK_ENV_FILE', state/'zendesk.env')))
    root = Path(workspace).resolve()
    for folder in (root, *root.parents):
        paths.add(folder / ".codex" / "config.toml")
    digest = hashlib.sha256()
    for path in sorted(paths):
        digest.update(str(path).encode())
        if path.is_file():
            digest.update(path.read_bytes())
    return digest.hexdigest()


def normalize_event(event):
    """Translate v2 notifications to the adapter's existing internal event format."""
    method, params = event.get("method"), event.get("params", {})
    if method == "thread/started":
        return {"type": "thread.started", "thread_id": params["thread"]["id"]}
    if method == "turn/started":
        return {"type": "turn.started"}
    if method in {"item/guardianApprovalReview/started", "item/guardianApprovalReview/completed"}:
        return {"type": "approval.started" if method.endswith("started") else "approval.completed"}
    if method == "turn/completed":
        turn = params["turn"]
        if turn["status"] == "completed":
            return {"type": "turn.completed"}
        return {"type": "turn.failed", "error": {"message": "Codex turn failed or was interrupted. Verify any requested external actions before retrying."}}
    if method not in {"item/started", "item/completed"}:
        return None
    original = params.get("item", {})
    item = dict(original)
    item["type"] = {"agentMessage": "agent_message", "mcpToolCall": "mcp_tool_call",
                    "commandExecution": "command_execution", "webSearch": "web_search"}.get(item.get("type"), item.get("type"))
    return {"type": "item.started" if method == "item/started" else "item.completed", "item": item}


def zendesk_read_tool_context(status):
    """Reuse live readiness metadata; never copy the full catalog or write tools."""
    schemas = {}
    for server in status.get('data', []):
        if server.get('name') != 'zendesk' or server.get('runtimeStatus') != 'connected':
            continue
        tools = server.get('tools', {})
        if not isinstance(tools, dict):
            continue
        for name in ('get_ticket', 'get_ticket_comments', 'search_tickets'):
            tool = tools.get(name, {})
            schema = tool.get('inputSchema') if isinstance(tool, dict) else None
            if isinstance(schema, dict) and schema.get('type') == 'object':
                schemas['mcp__zendesk__' + name] = schema
    if not schemas:
        return ''
    encoded = json.dumps(schemas, separators=(',', ':'))
    if len(encoded) > 6000:
        return ''  # An unexpected schema expansion retains normal discovery.
    return (
        '\n\n<live_zendesk_read_schemas>\n' + encoded + '\n</live_zendesk_read_schemas>\n'
        'These input schemas came from this thread\'s connected Zendesk server immediately '
        'before this turn. For a required read, find its exact name in ALL_TOOLS and '
        'invoke tools[matched.name] with these arguments in the SAME exec call. '
        'For an exact ticket ID, the first tool block should retrieve get_ticket, '
        'rather than print its metadata and wait another model round. '
        'If a name is absent or ambiguous, use normal exact-name discovery and the '
        'project fallback rules; never guess a different tool or retry a submitted action. '
        'After inspecting the ticket, batch required comments, duplicate-ticket checks, '
        'matching playbook reads and exact discovery for any other required tool when '
        'independent. A tool already discovered needs no second metadata inspection. '
        'For recipe-required Slack message search, the current connector lookup hint '
        'is the exact suffix __slack_slack_search_public. Match only that suffix in '
        'ALL_TOOLS and discover its schema once alongside independent required reads; '
        'do not probe legacy search_messages/search_all names or print the Slack catalog. '
        'This hint is not a schema or permission: if absent, follow normal discovery. '
        'Choose additional reads only under the project recipe and evidence gates.\n'
    )


class AppServer:
    def __init__(self, binary, workspace, *, isolated_mcp_endpoints=None, gumloop_ticket=None, inbox_worker=None):
        endpoints = dict(isolated_mcp_endpoints or {})
        if gumloop_ticket is not None and (endpoints or not isinstance(gumloop_ticket, str)
                or not gumloop_ticket.isascii() or not gumloop_ticket.isdigit()
                or not 5 <= len(gumloop_ticket) <= 15 or gumloop_ticket.startswith('0')):
            raise ValueError('Invalid Zendesk trial binding.')
        self.gumloop_ticket = gumloop_ticket
        if inbox_worker is not None and (not gumloop_ticket or not isinstance(inbox_worker, str)
                or len(inbox_worker) != 64 or set(inbox_worker) - set('0123456789abcdef')):
            raise ValueError('Invalid automatic browser deployment.')
        self.inbox_worker = inbox_worker
        if endpoints and endpoints != {'gumloop':'https://mcp.gumloop.com/gumloop/mcp'}:
            raise ValueError('Unsupported isolated pilot MCP endpoint')
        self._isolated_mcp_endpoints = endpoints
        self.binary, self.workspace = binary, str(Path(workspace).resolve())
        self.lock = threading.Lock()
        self._write_lock = threading.Lock()
        self._pending_lock = threading.Lock()
        self._process = None
        self._reader = None
        self._pending = {}
        self._next_id = 0
        self._revision = None
        self._loaded = set()
        self._thread_details = {}
        self._events = queue.Queue()
        self._browser_threads = set()
        self._thread_completed_at = {}
        self._browser_transport_closed = False

    def close(self):
        process, self._process = self._process, None
        if process is not None:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=2)
            if self._reader is not None:
                self._reader.join(timeout=2)
            for stream in (process.stdin, process.stdout):
                if stream:
                    stream.close()
        self._loaded.clear()
        self._thread_details.clear()
        self._browser_threads.clear()
        self._thread_completed_at.clear()
        self._browser_transport_closed = False

    def _read(self, process, events):
        try:
            for line in process.stdout:
                try:
                    message = json.loads(line)
                except ValueError:
                    continue
                if "id" in message and "method" not in message:
                    with self._pending_lock:
                        target = self._pending.get(message["id"])
                    if target is not None:
                        target.put(message)
                else:
                    events.put(message)
        except (OSError, ValueError):
            pass
        finally:
            failure = {"transport_closed": True}
            events.put(failure)
            with self._pending_lock:
                for target in self._pending.values():
                    target.put(failure)

    def _send(self, message):
        try:
            with self._write_lock:
                if self._process is None or self._process.poll() is not None:
                    raise TransportError()
                self._process.stdin.write(json.dumps(message) + "\n")
                self._process.stdin.flush()
        except (OSError, ValueError):
            raise TransportError() from None

    def call(self, method, params, timeout=30, attend_requests=False):
        response = queue.Queue()
        with self._pending_lock:
            self._next_id += 1
            request_id = self._next_id
            self._pending[request_id] = response
        try:
            self._send({"id": request_id, "method": method, "params": params})
            try:
                deadline = time.monotonic() + max(.001, timeout)
                while True:
                    try:
                        message = response.get(timeout=min(.05, max(.001, deadline - time.monotonic())))
                        break
                    except queue.Empty:
                        if attend_requests:
                            while not self._events.empty():
                                event = self._events.get_nowait()
                                if 'id' in event and 'method' in event:
                                    self._decline_request(event)
                                    raise RpcError('Direct tool requires operator attention')
                        if time.monotonic() >= deadline:
                            raise
            except queue.Empty:
                raise TimeoutError() from None
            if message.get("transport_closed"):
                raise TransportError()
            if "error" in message:
                # Classify this known setup failure without exposing raw RPC data.
                if 'already has an active writer' in message['error'].get('message', ''):
                    raise ActiveWriterError(method)
                # RPC errors can contain request/tool payloads. Keep them internal.
                raise RpcError(method)
            return message["result"]
        finally:
            with self._pending_lock:
                self._pending.pop(request_id, None)

    def start_isolated_tools_thread(self, model):
        """Create one ephemeral direct-tool scope, with no model/workflow turn.

        Register its returned permissions immediately: an empty ephemeral thread
        cannot be restored through thread/resume before it has a saved turn.
        """
        settings = permission_settings()
        if settings['approvalPolicy'] != 'never' or not isinstance(model, str) or not model:
            raise RpcError('Isolated direct tools require the existing full-access setting and an explicit model')
        with self.lock:
            self.ensure_started()
            details = self.call('thread/start', {'cwd':self.workspace, **settings,
                'model':model, 'ephemeral':True, 'allowProviderModelFallback':False})
            thread_id = details.get('thread', {}).get('id')
            if (not thread_id or details.get('model') != model
                    or details.get('approvalPolicy') != 'never'
                    or details.get('approvalsReviewer') != settings['approvalsReviewer']
                    or details.get('sandbox', {}).get('type') != 'dangerFullAccess'):
                raise RpcError('Isolated tool scope did not preserve its requested settings')
            self._loaded.add(thread_id)
            self._thread_details[thread_id] = details
            return thread_id

    @contextmanager
    def direct_tools(self, thread_id, allowed, cancel_event=None, tool_timeouts=None, *, wait_for_startup=False):
        """Use the installed v2 MCP RPC, never start a model turn or bypass review.

        Only an explicit full-access operator setting supports direct mutation.
        Auto-review continues through the ordinary approval-aware model path.
        The caller owns an exact, server-bound action and durable write journal.
        """
        tool_timeouts = dict(tool_timeouts or {})
        if (not set(tool_timeouts).issubset(allowed)
                or any(isinstance(value, bool) or not isinstance(value, (int, float))
                       or not 0 < value <= 60 for value in tool_timeouts.values())):
            raise ValueError('Invalid bounded direct-tool timeout')
        if permission_settings()['approvalPolicy'] != 'never' or not thread_id:
            raise RpcError('Direct tools require explicit full access and a retained thread')
        while not self.lock.acquire(timeout=.1):
            if cancel_event and cancel_event.is_set():
                raise RpcError('Stopped before direct connector access')
        try:
            self.ensure_started()
            settings = {'cwd':self.workspace, **permission_settings()}
            if thread_id not in self._loaded:
                details = self.call('thread/resume', {**settings, 'threadId':thread_id, 'excludeTurns':True})
                if (details.get('thread', {}).get('id') != thread_id
                        or details.get('approvalPolicy') != 'never'
                        or details.get('approvalsReviewer') != settings['approvalsReviewer']
                        or details.get('sandbox', {}).get('type') != 'dangerFullAccess'):
                    raise RpcError('Retained direct-tool permissions changed')
                self._loaded.add(thread_id)
                self._thread_details[thread_id] = details
            details = self._thread_details.get(thread_id, {})
            if details.get('approvalPolicy') != 'never' or details.get('sandbox', {}).get('type') != 'dangerFullAccess':
                raise RpcError('Retained thread requires approval-aware execution')
            live_schemas = {}
            for server in sorted({server for server, tool in allowed}):
                if wait_for_startup:
                    readiness, tools = self._mcp_readiness(thread_id, server,
                        timeout=MCP_READY_TIMEOUT_SECONDS, cancel_event=cancel_event, direct=True)
                    if readiness == 'startup_timeout':
                        raise DirectToolsNotReady('Connector startup is still pending')
                    if readiness != 'ready':
                        raise RpcError('Direct connector readiness check failed')
                else:
                    status = self.call('mcpServerStatus/list', {'threadId':thread_id,
                        'serverName':server, 'detail':'toolsAndAuthOnly', 'limit':10})
                    rows = [row for row in status.get('data', []) if row.get('name') == server
                            and row.get('runtimeStatus') == 'connected']
                    tools = rows[0].get('tools', {}) if len(rows) == 1 else {}
                if any(tool not in tools for name, tool in allowed if name == server):
                    if wait_for_startup:
                        raise DirectToolsNotReady('Required tool not listed for direct use')
                    raise RpcError('Required direct connector tool is unavailable')
                live_schemas.update({(server, tool):tools[tool]
                    for name, tool in allowed if name == server})

            def invoke(server, tool, arguments):
                if (server, tool) not in allowed:
                    raise RpcError('Tool is outside the retained action')
                if cancel_event and cancel_event.is_set():
                    raise RpcError('Stopped before the next connector call')
                if permission_settings() != {key:value for key,value in settings.items() if key != 'cwd'}:
                    raise RpcError('Operator permissions changed')
                return self.call('mcpServer/tool/call', {'threadId':thread_id,
                    'server':server, 'tool':tool, 'arguments':arguments},
                    timeout=tool_timeouts.get((server, tool), 20), attend_requests=True)
            invoke.live_schemas = live_schemas
            yield invoke
        finally:
            self.lock.release()

    def ensure_started(self):
        revision = config_revision(self.workspace)
        if self._process is not None and self._process.poll() is None and revision == self._revision:
            return True
        self.close()
        self._events = queue.Queue()
        command = [self.binary, "app-server", "--stdio"]
        for name, url in self._isolated_mcp_endpoints.items():
            # Explicit pilot instance only. Never edit shared client settings,
            # production routing, permissions or an operational worker.
            command += ['-c', f'mcp_servers.{name}.url={json.dumps(url)}']
        launcher = Path(self.workspace) / 'skills/zendesk-record-retrieval/scripts/browser_handoff.py'
        if self.gumloop_ticket is not None:
            if not launcher.is_file():
                raise TransportError('The Zendesk trial launcher is missing. No draft was started.')
            binding = hashlib.sha256(self.gumloop_ticket.encode()).hexdigest()
            args = (['--inbox-binding', binding, self.inbox_worker] if self.inbox_worker
                    else ['--router-binding', binding])
            command += ['-c', 'mcp_servers.browser-mcp.enabled=false',
                        '-c', 'mcp_servers.zendesk_gumloop.enabled=true',
                        '-c', 'mcp_servers.zendesk_gumloop.command='+json.dumps(sys.executable),
                        '-c', 'mcp_servers.zendesk_gumloop.args='+json.dumps(
                            ['-B', str(launcher), *args])]
        elif self._isolated_mcp_endpoints or launcher.is_file():
            # The project-facing bridge may have launched this transport.
            # Do not recursively advertise that bridge back to itself.
            command += ['-c', 'mcp_servers.zendesk_gumloop.enabled=false']
        command += zendesk_operator.worker_overrides()
        if self.gumloop_ticket is not None or native_connection.agent360_configured():
            # Router's configured MCP transport is independent of the desktop
            # native channel. Do not expose an unusable competing surface to
            # either fresh or resumed workers. These process-only overrides do
            # not change the desktop, MCPs, permissions or owning workflows.
            command += ["--disable", "browser_use", "--disable", "computer_use"]
            # Bundled native tools can also be exposed by enabled plugins even
            # when their feature flags are off. Disable only those surfaces in
            # this worker; leave connector/app/document plugins intact.
            for plugin in ('browser', 'chrome', 'unified-computer-use', 'computer-use'):
                command += ['-c', f'plugins.{plugin}@openai-bundled.enabled=false']
        self._process = subprocess.Popen(command,
            cwd=self.workspace, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self._reader = threading.Thread(target=self._read, args=(self._process, self._events), daemon=True)
        self._reader.start()
        try:
            self.call("initialize", {"clientInfo": {"name": "skill_router", "title": "Skill Router", "version": "1.0.0"},
                                     "capabilities": {"experimentalApi": True}})
            self._send({"method": "initialized", "params": {}})
        except Exception:
            self.close()
            raise
        self._revision = revision
        return False

    def _decline_request(self, event):
        """No blanket acceptance, including requests that escape automatic review."""
        method = event.get("method", "")
        if method == "mcpServer/elicitation/request":
            response = {"result": {"action": "cancel", "content": None}}
        elif method == "item/tool/requestUserInput":
            response = {"result": {"answers": {}}}
        elif method in {"item/commandExecution/requestApproval", "item/fileChange/requestApproval"}:
            response = {"result": {"decision": "cancel"}}
        else:
            response = {"error": {"code": -32601, "message": "Skill Router cannot answer this interactive request."}}
        self._send({"id": event["id"], **response})

    def _interrupt(self, thread_id, turn_id):
        if turn_id:
            try:
                self.call("turn/interrupt", {"threadId": thread_id, "turnId": turn_id}, timeout=2)
            except (TransportError, RpcError, TimeoutError):
                pass
        # Ensure no late turn can continue posting while the next case starts.
        self.close()

    def release_threads(self):
        """Release idle writer leases while retaining saved case history."""
        if self._loaded:
            # An unsubscribe acknowledgement is not proof that the native writer
            # has closed. A reassigned worker can otherwise leave its old case
            # locked when another slot resumes it. Reap this idle process before
            # handing off; persisted native threads retain their full history.
            self.close()

    def wait_for_mcp(self, thread_id, server_name, *, timeout, cancel_event=None):
        """Read this thread's startup status; never probe a customer or run a tool.

        A created thread is not proof its configured MCP tools are available.
        Retry only metadata reads while startup is pending, never a model turn.
        Keep diagnostics to fixed codes, without connector errors/credentials.
        """
        state, tools = self._mcp_readiness(thread_id, server_name, timeout=timeout, cancel_event=cancel_event)
        # Check the selected connector's own catalog, not a same-named tool
        # on another server. No side effects, login probes or permission claims.
        if state == 'ready' and server_name == SUPERDOJO_OPSHUB:
            if not SUPERDOJO_NOTE_TOOLS.issubset(tools):
                return 'missing_note_tools'
        return state

    def _mcp_readiness(self, thread_id, server_name, *, timeout, cancel_event, direct=False):
        """Return the same live catalog that passed readiness. Never retry a tool call."""
        deadline = time.monotonic() + max(0, timeout)
        waiting_for_catalog = False
        while True:
            if cancel_event and cancel_event.is_set():
                return 'cancelled', None
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                if direct and not waiting_for_catalog:
                    return 'readiness_unavailable', None
                return 'startup_timeout', None
            try:
                status = self.call('mcpServerStatus/list', {'threadId':thread_id,
                    'serverName':server_name, 'detail':'toolsAndAuthOnly', 'limit':10},
                    timeout=min(2, remaining), attend_requests=True)
            except TimeoutError:
                waiting_for_catalog = False
                continue
            except (RpcError, TransportError):
                return 'readiness_unavailable', None
            rows = status.get('data') if isinstance(status, dict) else None
            if not isinstance(rows, list):
                if direct:
                    return 'readiness_unavailable', None
                rows = []
            matches = [row for row in rows if isinstance(row, dict) and row.get('name') == server_name]
            if direct and rows and len(matches) != 1:
                return 'readiness_unavailable', None
            for row in matches:
                state = row.get('runtimeStatus')
                if server_name in (SUPERDOJO_OPSHUB, HOSTED_OPSHUB) and state == 'authenticationRequired':
                    return 'authentication_required', None
                if state == 'connected' and isinstance(row.get('tools'), dict) and row['tools']:
                    return 'ready', row['tools']
                if state in {'failed', 'disconnected', 'disabled', 'error'}:
                    return 'connection_failed', None
                if direct and (state not in {'starting', 'connected'}
                               or state == 'connected' and not isinstance(row.get('tools'), dict)):
                    return 'readiness_unavailable', None
            waiting_for_catalog = bool(matches)
            delay = min(MCP_READY_POLL_SECONDS, max(0, deadline - time.monotonic()))
            if cancel_event:
                cancel_event.wait(delay)
            else:
                time.sleep(delay)

    def observe_browser_transport(self, event, thread_id):
        """Fixed health state from actual tool events, never response prose/data."""
        item = event.get('item', {})
        if (event.get('type') != 'item.completed' or item.get('type') != 'mcp_tool_call'
                or item.get('server') != 'browser-mcp'):
            return
        self._browser_threads.add(thread_id)
        error = item.get('error')
        message = error.get('message', '') if isinstance(error, dict) else ''
        result = item.get('result')
        failed = item.get('status') == 'failed'
        if isinstance(result, dict) and result.get('isError') is True:
            failed = True
            blocks = result.get('content', [])
            if isinstance(blocks, list):
                message += '\n' + '\n'.join(block.get('text', '') for block in blocks
                    if isinstance(block, dict) and isinstance(block.get('text'), str))
        if failed and 'Transport closed' in message:
            self._browser_transport_closed = True

    def recover_browser_connection(self, thread_id, *, timeout, cancel_event=None):
        """Reload this idle worker's MCP connections once, never rerun a turn.

        Called with the runtime lease held, on an explicit retained continuation.
        No customer/browser tool, page reload, permission change or service
        restart. The retained thread and uncertain-action evidence stay intact.
        """
        last = self._thread_completed_at.get(thread_id)
        idle_browser = (thread_id in self._browser_threads and last is not None
                        and time.monotonic() - last >= BROWSER_IDLE_RECONNECT_SECONDS)
        if not self._browser_transport_closed and not idle_browser:
            return 'not_needed'
        if cancel_event and cancel_event.is_set():
            return 'cancelled'
        self._browser_transport_closed = True
        started = time.monotonic()
        try:
            # Installed app-server protocol: config/mcpServer/reload has null
            # params and reloads connections only. It starts no model/workflow.
            self.call('config/mcpServer/reload', None,
                      timeout=min(10, max(.001, timeout)), attend_requests=True)
        except (RpcError, TransportError, TimeoutError):
            return 'reload_unavailable'
        readiness = self.wait_for_mcp(thread_id, 'browser-mcp',
            timeout=max(0, timeout - (time.monotonic() - started)), cancel_event=cancel_event)
        if readiness == 'ready':
            self._browser_transport_closed = False
            self._thread_completed_at[thread_id] = time.monotonic()
        return readiness

    def run(self, prompt, *, resume_thread=None, retain_session=False, timeout=240, on_event=None, cancel_event=None, ready_mcp=None, project_native=False, extra_inputs=(), checkpoint_observer=None, reasoning_effort=None):
        if reasoning_effort is not None and reasoning_effort not in {'low', 'medium', 'high'}:
            raise ValueError('Unsupported explicit workflow reasoning effort')
        started = time.perf_counter()
        def milliseconds():
            return round((time.perf_counter() - started) * 1000)
        # A workspace's turns serialize; keep the UI responsive while waiting.
        if self.lock.locked() and on_event:
            on_event({'type':'runtime.queued'})
        def cancelled_before_start():
            return {"status":"cancelled", "message":"Stopped before the request started.",
                    "thread_id":resume_thread, "stdout":"", "turn_submitted":False}
        while not self.lock.acquire(timeout=.1):
            if cancel_event and cancel_event.is_set():
                return cancelled_before_start()
        try:
            if cancel_event and cancel_event.is_set():
                return cancelled_before_start()
            execution_started = time.perf_counter()
            timing = {"queue_ms": milliseconds()}
            thread_id, turn_id, submitted = resume_thread, None, False
            lines, tools, approvals = [], {}, {}
            usage = None  # Bound before the try so a failure still reports telemetry.
            meta = {}
            checkpoint = None
            completion_deadline = None
            def emit(event):
                nonlocal checkpoint
                if event is not None:
                    event = {**event, 'elapsed_ms': milliseconds()}
                    native_connection.observe(event)
                    self.observe_browser_transport(event, thread_id)
                lines.append(json.dumps(event))
                if on_event:
                    on_event(event)
                if checkpoint_observer and event is not None:
                    observed = checkpoint_observer(event)
                    if observed is not None:
                        checkpoint = observed
                        if observed.get('state') == 'complete':
                            timing.setdefault('checkpoint_saved_ms', milliseconds())
            try:
                warm = self.ensure_started()
                timing["runtime_ready_ms"] = milliseconds()
                meta["runtime_reused"] = warm
                # Discard only notifications from previous, already completed turns.
                while not self._events.empty():
                    event = self._events.get_nowait()
                    if "id" in event and "method" in event:
                        self._decline_request(event)
                permissions = permission_settings()
                settings = {"cwd": self.workspace, **permissions}
                model = os.environ.get("SKILL_ROUTER_CODEX_MODEL")
                if model:
                    settings["model"] = model
                if resume_thread in self._loaded and resume_thread in self._thread_details:
                    # This process already owns the native writer. Re-resuming
                    # the same loaded thread can conflict with that very lease.
                    details = self._thread_details[resume_thread]
                elif resume_thread:
                    details = self.call("thread/resume", {**settings, "threadId": resume_thread, "excludeTurns": True})
                else:
                    details = self.call("thread/start", {**settings, "ephemeral": not retain_session,
                                                        "allowProviderModelFallback": False})
                thread_id = details["thread"]["id"]
                if resume_thread and thread_id != resume_thread:
                    raise RpcError("Continuation changed thread identity")
                expected_agents = Path(self.workspace) / "AGENTS.md"
                sources = details.get("instructionSources", [])
                if expected_agents.is_file() and str(expected_agents) not in sources:
                    raise RpcError("Project instructions were not loaded")
                if (details.get("approvalsReviewer") != permissions['approvalsReviewer']
                        or details.get("approvalPolicy") != permissions['approvalPolicy']):
                    raise RpcError("Selected approval policy was not preserved")
                expected_sandbox = {'workspace-write': 'workspaceWrite', 'danger-full-access': 'dangerFullAccess'}[permissions['sandbox']]
                if details.get('sandbox', {}).get('type') != expected_sandbox:
                    raise RpcError('Selected sandbox was not preserved')
                if model and details.get("model") != model:
                    raise RpcError("Requested model was not preserved")
                meta.update({"model": details.get("model"), "reasoning_effort": details.get("reasoningEffort"),
                             "service_tier": details.get("serviceTier"), "project_instructions_loaded": True,
                             "approval_review": details.get('approvalsReviewer'),
                             "approval_policy": details.get('approvalPolicy'),
                             "sandbox": details.get('sandbox', {}).get('type')})
                self._loaded.add(thread_id)
                self._thread_details[thread_id] = details
                emit({"type": "thread.started", "thread_id": thread_id})
                timing["thread_ready_ms"] = milliseconds()
                if resume_thread:
                    recovery = self.recover_browser_connection(thread_id,
                        timeout=min(MCP_READY_TIMEOUT_SECONDS,
                            max(0, timeout - (time.perf_counter() - execution_started))),
                        cancel_event=cancel_event)
                    if recovery != 'not_needed':
                        meta['browser_connection_recovery'] = recovery
                    if recovery not in {'not_needed', 'ready'}:
                        blocker = {
                            'reload_unavailable':'Router could not reload the saved browser connection through its installed runtime.',
                            'connection_failed':'Agent 360 reports that the worker connection is failed, disconnected or disabled.',
                            'startup_timeout':'Agent 360 did not become ready before the connection recovery timed out.',
                            'readiness_unavailable':'Router could not read Agent 360 connection status after reconnecting.',
                            'cancelled':'Stopped during browser connection recovery.',
                        }[recovery]
                        return {'status':'cancelled' if recovery == 'cancelled' else 'error',
                            'message':blocker + ' The saved call and posting intent are retained. No workflow was run or action repeated.',
                            'turn_submitted':False, 'recovery_required':False,
                            'thread_id':thread_id, 'stdout':'\n'.join(lines),
                            'runtime_details':meta, 'runtime_timing':timing}
                if ready_mcp in (SUPERDOJO_OPSHUB, HOSTED_OPSHUB):
                    # Keep both servers available. A hosted catalog cannot satisfy
                    # a local note dependency (or vice versa).
                    label = 'Superdojo (opshub)' if ready_mcp == SUPERDOJO_OPSHUB else 'official OpsHub (opendoor-opshub)'
                    meta['opshub_server'] = ready_mcp
                    ready_started = milliseconds()
                    emit({'type':'runtime.connector_wait'})
                    readiness = self.wait_for_mcp(thread_id, ready_mcp,
                        timeout=min(MCP_READY_TIMEOUT_SECONDS,
                            max(0, timeout - (time.perf_counter() - execution_started))),
                        cancel_event=cancel_event)
                    timing['connector_ready_ms'] = milliseconds() - ready_started
                    meta['connector_readiness'] = readiness
                    if readiness != 'ready':
                        message = {
                            'authentication_required':f'Sign in to {label} before continuing.',
                            'missing_note_tools':'Superdojo (opshub) is missing required note tools. Check whoami and call_operation.',
                            'startup_timeout':f'{label} did not become ready before the connection check timed out.',
                            'connection_failed':f'The {label} connection failed or is disabled in this Router session.',
                            'readiness_unavailable':f'Router could not verify the {label} connection in this session.',
                            'cancelled':'Stopped while waiting for the OpsHub connection.',
                        }[readiness]
                        # No turn/start, tool call, worker restart, or automatic
                        # retry. Preserve the original caller and retained thread.
                        return {'status':'cancelled' if readiness == 'cancelled' else 'error',
                            'message':message + ' No note was posted and no workflow was run. Your saved work is unchanged.',
                            'turn_submitted':False, 'recovery_required':False,
                            'thread_id':thread_id, 'stdout':'\n'.join(lines),
                            'runtime_details':meta, 'runtime_timing':timing}
                elif ready_mcp:
                    # Thread creation returns before MCP startup finishes. Wait
                    # on this thread's own connection before the model discovers
                    # tools, rather than spending model rounds on an empty list.
                    ready_started = milliseconds()
                    try:
                        status = self.call('mcpServerStatus/list', {'threadId':thread_id,
                            'serverName':ready_mcp, 'detail':'toolsAndAuthOnly', 'limit':10}, timeout=10)
                        if ready_mcp == 'zendesk' and not project_native:
                            tool_context = zendesk_read_tool_context(status)
                            prompt += tool_context
                            meta['read_tool_schemas_preloaded'] = bool(tool_context)
                    except (RpcError, TimeoutError):
                        # Old servers or unavailable connectors retain the
                        # project's explicit fallback rules, never a turn retry.
                        pass
                    timing['connector_ready_ms'] = milliseconds() - ready_started
                if cancel_event and cancel_event.is_set():
                    return {**cancelled_before_start(), "thread_id":thread_id}
                submitted = True  # Even a lost response might have started the turn.
                turn = self.call("turn/start", {"threadId": thread_id,
                    **({'effort':reasoning_effort} if reasoning_effort is not None else {}),
                    "input": [{"type": "text", "text": prompt, "text_elements": []}, *extra_inputs]}, timeout=30)["turn"]
                if reasoning_effort is not None:
                    # Report the requested turn setting, not the inherited
                    # thread default (including already-loaded continuations).
                    meta['reasoning_effort'] = reasoning_effort
                turn_id = turn["id"]
                timing["turn_ack_ms"] = milliseconds()
                deadline = time.monotonic() + max(0, timeout - (time.perf_counter() - execution_started))
                usage = None
                seen_items = set()
                stop_sent = False
                while True:
                    if cancel_event and cancel_event.is_set() and not stop_sent and self._events.empty():
                        try:
                            self.call("turn/interrupt", {"threadId":thread_id, "turnId":turn_id}, timeout=5)
                        except RpcError:
                            # Completion may race the interrupt. Its terminal event,
                            # rather than the button click, decides the outcome.
                            pass
                        stop_sent = True
                        deadline = min(deadline, time.monotonic() + 10)
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TimeoutError()
                    try:
                        event = self._events.get(timeout=min(remaining, .1))
                    except queue.Empty:
                        continue
                    if event.get("transport_closed"):
                        raise TransportError()
                    params = event.get("params", {})
                    if "id" in event and "method" in event:
                        self._decline_request(event)
                        raise RpcError("Interactive request needs operator attention")
                    if params.get("threadId") != thread_id:
                        continue
                    event_turn = params.get("turnId") or params.get("turn", {}).get("id")
                    if event_turn and event_turn != turn_id:
                        continue
                    method = event.get("method")
                    if method == "thread/tokenUsage/updated":
                        usage = params.get("tokenUsage")
                    if method == "item/guardianApprovalReview/started":
                        approvals[params["reviewId"]] = milliseconds()
                    if method == "item/guardianApprovalReview/completed":
                        key = params["reviewId"]
                        if key in approvals:
                            timing["approval_review_ms"] = timing.get("approval_review_ms", 0) + milliseconds() - approvals.pop(key)
                    normalized = normalize_event(event)
                    if normalized and normalized.get("type") in {"item.started", "item.completed"}:
                        item = normalized["item"]
                        if item.get("type") in {"mcp_tool_call", "command_execution", "dynamicToolCall"}:
                            timing.setdefault("first_tool_ms", milliseconds())
                            if normalized["type"] == "item.started":
                                tools[item["id"]] = milliseconds()
                            else:
                                tool_started = tools.pop(item["id"], None)
                                if tool_started is not None:
                                    timing["tool_wall_ms"] = timing.get("tool_wall_ms", 0) + milliseconds() - tool_started
                        if normalized["type"] == "item.completed":
                            seen_items.add(item.get("id"))
                    if method == "turn/completed":
                        # Some versions send full final items only in the completion.
                        for item in params["turn"].get("items", []):
                            if item.get("id") not in seen_items:
                                emit(normalize_event({"method": "item/completed", "params": {"item": item}}))
                        if normalized and normalized["type"] == "turn.completed":
                            normalized["usage"] = usage
                        emit(normalized)
                        self._thread_completed_at[thread_id] = time.monotonic()
                        timing["completed_ms"] = milliseconds()
                        cancelled = params["turn"].get("status") == "interrupted"
                        return {**({"status":"cancelled", "message":"Stopped. Your conversation is preserved. Actions already completed are not undone."} if cancelled else {}),
                                "turn_submitted":True, "submitted_prompt_chars":len(prompt) + sum(len(item.get('text', '')) for item in extra_inputs),
                                "stdout": "\n".join(lines), "thread_id": thread_id,
                                'workflow_checkpoint':checkpoint,
                                "runtime_details": meta, "runtime_timing": timing}
                    if normalized:
                        emit(normalized)
                    if checkpoint and checkpoint.get('state') == 'complete' and completion_deadline is None:
                        # The result is already durable. Allow one short window
                        # for required tab cleanup/final delivery, not a new task.
                        completion_deadline = time.monotonic() + CHECKPOINT_WRAP_UP_SECONDS
                        deadline = min(deadline, completion_deadline)
            except (OSError, TransportError, RpcError, TimeoutError, ValueError) as exc:
                if submitted:
                    self._interrupt(thread_id, turn_id)
                else:
                    self.close()
                status = "timeout" if isinstance(exc, TimeoutError) else "error"
                message = ("Codex did not complete. Any requested external action has an unconfirmed outcome; verify it before retrying."
                           if submitted else "Codex runtime could not prepare the project with its required configuration. No turn was submitted.")
                if submitted and isinstance(exc, TimeoutError):
                    message = f"This run reached its {timeout:g}-second time limit and was interrupted. Your conversation is retained; external-action outcomes are unconfirmed. Verify existing records in this same conversation before continuing; do not repeat completed actions."
                if isinstance(exc, ActiveWriterError) and not submitted:
                    message = "This notes or ticket chat is still open in another Skill Router runtime. Close the older instance before reconnecting. No turn was submitted."
                return {"status": status, "message": message, "thread_id": thread_id, "turn_submitted":submitted, "recovery_required":submitted,
                        'workflow_checkpoint':checkpoint,
                        # Keep the provider's token counters on a failed turn. Without
                        # them the runs we most need to optimise are the only ones with
                        # no telemetry at all, so time and token cost cannot be attributed.
                        "usage": usage,
                        "stdout": "\n".join(lines), "runtime_details": meta, "runtime_timing": timing}
            finally:
                if not retain_session and thread_id and self._process is not None:
                    # Ephemeral case history leaves memory; the runtime stays alive.
                    try:
                        self.call("thread/unsubscribe", {"threadId": thread_id}, timeout=2)
                    except (TransportError, RpcError, TimeoutError):
                        self.close()
                    self._loaded.discard(thread_id)
                    self._thread_details.pop(thread_id, None)

        finally:
            self.lock.release()


_clients = {}
_clients_lock = threading.Lock()


def get_client(binary, workspace):
    key = (binary, str(Path(workspace).resolve()))
    with _clients_lock:
        if key not in _clients:
            _clients[key] = AppServer(*key)
        return _clients[key]


# Separate ticket scopes have independent event streams and active-writer leases.
# Keep a bounded warm pool; evict only an idle scope, closing its old runtime
# before resuming any of its saved threads elsewhere.
_ticket_clients = {}
_ticket_condition = threading.Condition()
TICKET_PARALLELISM = 3


@contextmanager
def client_lease(binary, workspace, scope=None, cancel_event=None, on_wait=None, *, gumloop_ticket=None, inbox_worker=None):
    if inbox_worker is not None and not gumloop_ticket:
        raise ValueError('Missing automatic browser target.')
    if gumloop_ticket is not None:
        if scope != f'zendesk:{gumloop_ticket}:reply-check':
            raise ValueError('Browser selection and ticket scope differ.')
        scope += ':gumloop' if inbox_worker is None else ':inbox:' + inbox_worker
    if scope is None:
        yield get_client(binary, workspace)
        return
    project = (binary, str(Path(workspace).resolve()))
    key = (*project, scope)
    entry = None
    reported = False
    with _ticket_condition:
        while entry is None:
            if cancel_event and cancel_event.is_set():
                break
            existing = _ticket_clients.get(key)
            if existing is not None and not existing['busy']:
                entry = existing
            elif existing is None:
                candidates = [(k, v) for k, v in _ticket_clients.items() if k[:2] == project]
                idle = [(k, v) for k, v in candidates if not v['busy']]
                if idle:
                    old_key, entry = min(idle, key=lambda pair: pair[1]['used'])
                    entry['client'].release_threads()
                    if (getattr(entry['client'], 'gumloop_ticket', None) != gumloop_ticket
                            or getattr(entry['client'], 'inbox_worker', None) != inbox_worker):
                        # Overrides belong to the process. Never lease them to another
                        # ticket or to ordinary work, even when the pool is full.
                        entry['client'].close()
                        entry['client'] = AppServer(*project, gumloop_ticket=gumloop_ticket, inbox_worker=inbox_worker)
                    del _ticket_clients[old_key]
                    _ticket_clients[key] = entry
                elif len(candidates) < TICKET_PARALLELISM:
                    client = AppServer(*project, gumloop_ticket=gumloop_ticket, inbox_worker=inbox_worker) if gumloop_ticket else AppServer(*project)
                    entry = {'client':client, 'busy':False, 'used':time.monotonic()}
                    _ticket_clients[key] = entry
            if entry is None:
                if not reported and on_wait:
                    on_wait()
                    reported = True
                _ticket_condition.wait(.1)
        if entry is not None:
            entry['busy'] = True
    try:
        yield entry['client'] if entry is not None else None
    finally:
        if entry is not None:
            with _ticket_condition:
                entry.update(busy=False, used=time.monotonic())
                _ticket_condition.notify_all()


def close_all():
    with _ticket_condition:
        for entry in _ticket_clients.values():
            entry['client'].close()
        _ticket_clients.clear()
        _ticket_condition.notify_all()
    with _clients_lock:
        for client in _clients.values():
            client.close()
        _clients.clear()


atexit.register(close_all)
