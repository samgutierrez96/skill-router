"""Opt-in, read-only Gumloop pilot through Router's existing app-server client.

Not imported by the production request router. Business rules and sufficient-
evidence decisions remain in the registered owning skill. A host must explicitly
select this adapter, provide a retained isolated thread and private deployment,
and authorize each read. There is no automatic browser fallback or model turn.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import select
import subprocess
import tempfile
import time
from source_catalog import ROUTES


TOOLS = {('gumloop', name) for name in
         ('get_agent', 'start_agent', 'get_session', 'send_session_message')}
TOOL_TIMEOUTS = {('gumloop','start_agent'):45, ('gumloop','get_session'):10}
BRIDGE = Path(__file__).parent / 'browser-transport' / 'gumloop-bridge.mjs'


class PilotError(Exception):
    pass


class RouterBrowserPilot:
    def __init__(self, *, client, thread_id, catalog, deployment, node='node',
                 journal_path, owner_route, bridge_timeout=90):
        if not deployment or deployment.get('enabled') is not True:
            raise PilotError('The isolated Gumloop pilot is not enabled.')
        if not thread_id:
            raise PilotError('An isolated retained Router thread is required.')
        if not 30 <= bridge_timeout <= 180:
            raise PilotError('Invalid bounded pilot timeout.')
        if owner_route not in ROUTES:
            raise PilotError('A registered owning workflow is required.')
        self.client, self.thread_id, self.catalog = client, thread_id, catalog
        self.owner_route, self.owner_skill = owner_route, ROUTES[owner_route]
        self.deployment, self.node = dict(deployment), node
        self.journal_path, self.bridge_timeout = Path(journal_path), bridge_timeout
        self._process, self._id = None, 0
        self._revision, self._module = self._sources()
        self._journal = self._load_journal()

    def _sources(self):
        snapshot = self.catalog.runtime_snapshot('browser-navigation')
        owner = self.catalog.snapshot(self.owner_route)
        module = [path for path, row in snapshot.items() if
                  row['record'].get('destination') == 'skills/browser-navigation/scripts/gumloop_coordinator.mjs']
        if len(module) != 1:
            raise PilotError('The canonical browser coordinator is unavailable.')
        revision = hashlib.sha256(json.dumps(sorted((path, row['record']['sha256'])
                  for path, row in {**snapshot, **owner}.items())).encode()).hexdigest()
        return revision, module[0]

    def _load_journal(self):
        if not self.journal_path.exists():
            return {}
        if self.journal_path.is_symlink() or self.journal_path.stat().st_mode & 0o077:
            raise PilotError('Pilot submission journal must be private.')
        value = json.loads(self.journal_path.read_text())
        if not isinstance(value, dict):
            raise PilotError('Pilot journal is invalid; do not resubmit uncertain jobs.')
        return value

    def _save_journal(self):
        # Runtime state only, never customer text or browser payloads. Save before
        # submission so a process restart cannot silently repeat a paid start.
        self.journal_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        if self.journal_path.is_symlink():
            raise PilotError('Unsafe pilot journal path.')
        fd, temporary = tempfile.mkstemp(prefix='.pilot-journal-', dir=self.journal_path.parent)
        try:
            with os.fdopen(fd, 'w') as output:
                json.dump(self._journal, output)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, self.journal_path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _journal_change(self, key, receipt=None):
        self.journal_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        lock_path = self.journal_path.with_suffix(self.journal_path.suffix+'.lock')
        fd = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'r+') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self._journal = self._load_journal()
            if receipt is None:
                if key in self._journal:
                    raise PilotError('Submission was already attempted. Reconcile the original interaction; do not resubmit.')
                self._journal[key] = {'state':'submission_uncertain'}
            else:
                if key not in self._journal:
                    raise PilotError('Original submission journal entry is missing.')
                self._journal[key].update(state='receipt_returned', receipt=receipt)
            self._save_journal()

    def _invoke(self, invoke, message):
        tool, arguments = message.get('tool'), message.get('arguments', {})
        if ('gumloop', tool) not in TOOLS:
            raise PilotError('Tool is outside the isolated read-only pilot.')
        schemas = getattr(invoke, 'live_schemas', None)
        if isinstance(schemas, dict):
            schema = schemas.get(('gumloop',tool), {}).get('inputSchema', {})
            if any(field not in arguments for field in schema.get('required', [])):
                raise PilotError('Configured Gumloop tool arguments no longer match its live schema. Nothing was submitted.')
            if schema.get('additionalProperties') is False and set(arguments) - set(schema.get('properties', {})):
                raise PilotError('Configured Gumloop tool arguments are outside its live schema. Nothing was submitted.')
        if self._sources()[0] != self._revision:
            raise PilotError('Browser sources changed before the next connector call.')
        key = None
        if tool in {'start_agent', 'send_session_message'}:
            job = json.loads(arguments['message'])
            # Hashed binding IDs only. No ticket, address, message or prompt body.
            key = hashlib.sha256(json.dumps([job['owner_skill'], job['job_id'],
                  arguments.get('idempotency_key')], sort_keys=True).encode()).hexdigest()
            self._journal_change(key)
        result = invoke('gumloop', tool, arguments)
        if key is not None:
            body = result
            if isinstance(result, dict) and isinstance(result.get('content'), list):
                blocks = [row['text'] for row in result['content'] if row.get('type') == 'text']
                body = json.loads(blocks[0]) if len(blocks) == 1 else {}
            if isinstance(body, dict):
                receipt = body.get('interaction_id') if tool == 'start_agent' else body.get('message_id')
                if receipt:
                    self._journal_change(key, receipt)
        return result

    def _send(self, value):
        self._process.stdin.write(json.dumps(value) + '\n')
        self._process.stdin.flush()

    def _command(self, action, *, invoke=None, **parameters):
        self._id += 1
        current = self._id
        self._send({'id':current, 'action':action, **parameters})
        deadline = time.monotonic() + self.bridge_timeout
        while time.monotonic() < deadline:
            if not select.select([self._process.stdout], [], [], min(.1, max(0, deadline-time.monotonic())))[0]:
                if self._process.poll() is not None:
                    raise PilotError('Isolated browser bridge closed; retain uncertain submissions.')
                continue
            line = self._process.stdout.readline()
            if not line:
                raise PilotError('Isolated browser bridge closed; retain uncertain submissions.')
            message = json.loads(line)
            if message.get('type') == 'mcp':
                try:
                    if invoke is None:
                        raise PilotError('Preparation cannot call a connector.')
                    result = self._invoke(invoke, message)
                    self._send({'type':'mcp_result', 'id':message['id'], 'result':result})
                except PilotError as error:
                    self._send({'type':'mcp_result', 'id':message['id'], 'failed':True, 'reason':str(error)})
                except TimeoutError:
                    # Only an acknowledged interaction's read-only poll can be retried.
                    self._send({'type':'mcp_result', 'id':message['id'], 'failed':True,
                                'status_timeout':message.get('tool') == 'get_session'})
                except Exception:
                    # No raw RPC exception or arguments enter bridge output.
                    self._send({'type':'mcp_result', 'id':message['id'], 'failed':True})
            elif message.get('id') == current:
                if message.get('type') == 'error':
                    raise PilotError(message.get('message', 'Isolated browser read failed.'))
                return message['result']
        # This bridge is now quarantined; close it, never send a second read.
        self.close()
        raise PilotError('Browser bridge timed out. Reconcile the retained submission journal before any restart.')

    def _ensure_bridge(self):
        if self._sources()[0] != self._revision:
            raise PilotError('Browser instructions changed; reconcile the isolated pilot before continuing.')
        if self._process is not None:
            return
        self._process = subprocess.Popen([self.node, str(BRIDGE)], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self._command('configure', modulePath=self._module, deployment=self.deployment,
                      sourceRevision=self._revision)

    def prepare(self, request):
        if request.get('ownerSkill') != self.owner_skill:
            raise PilotError('Browser job belongs to a different owning workflow.')
        self._ensure_bridge()
        return self._command('prepare', input=request)

    def read(self, request, *, reuse=None, timeout_ms=30000, cancel_event=None):
        # All local checks precede access to the live transport. The existing
        # direct_tools context enforces Router's operator mode and thread lease.
        self._validate_timeout(timeout_ms)
        self.prepare(request)
        if cancel_event and cancel_event.is_set():
            raise PilotError('Stopped before browser submission.')
        if reuse and reuse.get('sourceRevision') != self._revision:
            raise PilotError('Reuse must name the current browser source revision.')
        cached = self._command('lookup', input=request,
                               options={'reuse':reuse,'sourceRevision':self._revision})
        if cached is not None:
            return cached
        with self.client.direct_tools(self.thread_id, TOOLS, cancel_event=cancel_event, tool_timeouts=TOOL_TIMEOUTS) as invoke:
            return self._command('read', invoke=invoke, input=request,
                      options={'reuse':reuse, 'sourceRevision':self._revision, 'timeoutMs':timeout_ms})

    def wait(self, session_id, *, timeout_ms=30000, cancel_event=None):
        self._validate_timeout(timeout_ms)
        self._ensure_bridge()
        with self.client.direct_tools(self.thread_id, TOOLS, cancel_event=cancel_event, tool_timeouts=TOOL_TIMEOUTS) as invoke:
            return self._command('wait', invoke=invoke, sessionId=session_id,
                                 options={'timeoutMs':timeout_ms})

    def _validate_timeout(self, timeout_ms):
        if not isinstance(timeout_ms, int) or isinstance(timeout_ms, bool) or not 1 <= timeout_ms <= min(60000, (self.bridge_timeout-25)*1000):
            raise PilotError('Invalid bounded browser wait; no job was submitted.')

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
            for stream in (process.stdin, process.stdout):
                if stream is not None:
                    stream.close()
