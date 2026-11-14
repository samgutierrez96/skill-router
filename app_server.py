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
import threading
import time
import native_connection


class TransportError(Exception):
    pass


class RpcError(Exception):
    pass


class ActiveWriterError(RpcError):
    pass


PERMISSIONS_PATH = Path(__file__).parent / '.runtime' / 'permissions.json'
CHECKPOINT_WRAP_UP_SECONDS = 8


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
    def __init__(self, binary, workspace):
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

    def call(self, method, params, timeout=30):
        response = queue.Queue()
        with self._pending_lock:
            self._next_id += 1
            request_id = self._next_id
            self._pending[request_id] = response
        try:
            self._send({"id": request_id, "method": method, "params": params})
            try:
                message = response.get(timeout=max(.001, timeout))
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

    def ensure_started(self):
        revision = config_revision(self.workspace)
        if self._process is not None and self._process.poll() is None and revision == self._revision:
            return True
        self.close()
        self._events = queue.Queue()
        command = [self.binary, "app-server", "--stdio"]
        if native_connection.agent360_configured():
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

    def run(self, prompt, *, resume_thread=None, retain_session=False, timeout=240, on_event=None, cancel_event=None, ready_mcp=None, project_native=False, extra_inputs=(), checkpoint_observer=None):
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
            meta = {}
            checkpoint = None
            completion_deadline = None
            def emit(event):
                nonlocal checkpoint
                if event is not None:
                    event = {**event, 'elapsed_ms': milliseconds()}
                    native_connection.observe(event)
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
                if ready_mcp:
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
                    "input": [{"type": "text", "text": prompt, "text_elements": []}, *extra_inputs]}, timeout=30)["turn"]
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
def client_lease(binary, workspace, scope=None, cancel_event=None, on_wait=None):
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
                    del _ticket_clients[old_key]
                    _ticket_clients[key] = entry
                elif len(candidates) < TICKET_PARALLELISM:
                    entry = {'client':AppServer(*project), 'busy':False, 'used':time.monotonic()}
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
