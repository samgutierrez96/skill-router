"""Provider-neutral retained sessions for XA operational workflows."""
import json
import os
from pathlib import Path
import threading
import time
import uuid
import workflow_checkpoints

ROUTES = {"agent-verification", "xa-admin-account-merge"}
SESSION_ROUTES = ROUTES | {"xa-notes"}
# Retained browser workflows run at low effort like their XA siblings. Without an
# explicit value the most tool-heavy workflow silently inherited Codex's global
# high default and spent its whole budget on per-call model latency.
WORKFLOW_REASONING_EFFORT = 'low'
# Hard ceiling for retained browser workflows: 4 minutes. The 2026-11-20 timeout
# was not a too-short limit, it was work that never got small enough (high
# reasoning effort plus a per-step polling loop). With effort pinned low and
# bounded in-page waits the run must finish well inside this; the ceiling only
# bounds a genuinely stalled workflow. A validated checkpoint still ends a
# successful run early.
WORKFLOW_TIMEOUT_SECONDS = 240


class Sessions:
    def __init__(self, path=None):
        self.lock = threading.Lock()
        self.items = {}
        self.requests = {}
        self.path = Path(path) if path else None
        if self.path and self.path.exists():
            saved = json.loads(self.path.read_text())
            self.items = saved.get('items', {})
            self.requests = saved.get('requests', {})
            for request in self.requests.values():
                request['scope'] = tuple(request['scope'])
            for item in self.items.values():
                if item.get('running'):
                    item.update(running=False, interrupted=True)
            for request in self.requests.values():
                if not request.get('response') and request.get('checkpoint'):
                    workflow_id = request.get('workflow_id')
                    item = self.items.get(workflow_id, {})
                    response = workflow_checkpoints.apply({'status':'error',
                        'message':'The worker stopped. Verify unfinished actions before continuing.',
                        'recovery_required':True}, request['checkpoint'])
                    response.update(task_workflow_id=workflow_id, task_route=item.get('route'))
                    request['response'] = response

    def checkpoint_context(self, request_id, workflow_id):
        """Supply the owner only this session's inputs and prior evidence, never a prior result as completion."""
        with self.lock:
            current = self.requests.get(request_id)
            item = self.items.get(workflow_id)
            if (not current or current.get('workflow_id') != workflow_id or current.get('response')
                    or not item or not item.get('running')):
                raise ValueError('The retained checkpoint request is not active.')
            turns = []
            for request in self.requests.values():
                if request.get('workflow_id') != workflow_id or request['scope'][0] != item['route']:
                    continue
                prior = request.get('checkpoint') or {}
                if prior.get('thread_id') and prior['thread_id'] != item.get('session_id'):
                    raise ValueError('The prior evidence belongs to another thread.')
                turns.append({'query':request['scope'][1], 'checkpoint':prior})
                if request is current:
                    break
            return {'query':current['scope'][1], 'turns':turns}

    def checkpoint(self, request_id, value):
        value = workflow_checkpoints.validate(value)
        with self.lock:
            request = self.requests.get(request_id)
            if not request or request.get('response'):
                raise ValueError('Checkpoint does not belong to an active request')
            item = self.items.get(request.get('workflow_id'))
            if not item or not item.get('running'):
                raise ValueError('Checkpoint workflow is not running')
            thread_id = value.get('thread_id')
            if thread_id:
                if item.get('session_id') not in {None, thread_id}:
                    raise ValueError('Checkpoint changed the retained thread identity')
                item['session_id'] = thread_id
            request['checkpoint'] = value
            self._save(durable=True)

    def _save(self, *, durable=False):
        if not self.path:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = self.path.with_suffix('.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as out:
            json.dump({'items':self.items, 'requests':self.requests}, out)
            if durable:
                out.flush()
                os.fsync(out.fileno())
        temporary.replace(self.path)
        if durable:
            directory = os.open(self.path.parent, os.O_RDONLY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)


    def route(self, workflow_id):
        with self.lock:
            item = self.items.get(workflow_id)
            if not item:
                raise ValueError("This XA workflow session is unavailable. Verify existing records before starting another run.")
            return item["route"]

    def execute(self, route, query, runner, *, request_id, workflow_id=None, metadata=None, instruction_mode=None, resume=False, scoped_runner=False):
        if route not in SESSION_ROUTES or not request_id or len(request_id) > 100:
            return {"status": "error", "message": "Start this XA workflow from the updated Skill Router page."}
        if resume and not workflow_id:
            return {'status':'error', 'message':'Resume requires the original retained workflow.'}
        request_scope = (route, query, workflow_id, True) if resume else (route, query, workflow_id)
        with self.lock:
            if request_id in self.requests:
                if self.requests[request_id]["scope"] != request_scope:
                    return {"status": "error", "message": "This request ID belongs to a different workflow request."}
                return self.requests[request_id].get("response") or {"status": "error", "message": "This request is already running; no second run started."}
            if workflow_id:
                item = self.items.get(workflow_id)
                if not item or not item.get("session_id") or item["route"] != route:
                    return {"status": "error", "message": "This workflow cannot be resumed. Verify existing records before starting another run."}
                if instruction_mode and item.get('instruction_mode') != instruction_mode:
                    return {"status": "error", "message": "This call uses older Router instructions. Verify previous actions before starting a new project-native call."}
                if item["running"]:
                    return {"status": "error", "message": "This workflow is still running."}
            else:
                workflow_id = uuid.uuid4().hex
                item = {"created": time.time(), "route": route, "session_id": None, "metadata": metadata or {}, "instruction_mode": instruction_mode}
                self.items[workflow_id] = item
            if item.get('interrupted') and not resume:
                return {'status':'error', 'message':'This workflow was interrupted. Verify existing records before starting another request.'}
            if resume:
                item.pop('interrupted', None)
            item["running"] = True
            self.requests[request_id] = {"created": time.time(), "scope": request_scope, 'workflow_id':workflow_id}
            self._save()
        try:
            original_session = item['session_id']
            # Runtime isolation is keyed by the stable, server-owned workflow
            # handle, including the first turn before a native session exists.
            result = dict(runner(query, item["session_id"], workflow_id=workflow_id)
                          if scoped_runner else runner(query, item["session_id"]))
            session_id = result.pop("session_id", None)
            if resume and session_id and session_id != original_session:
                result = {'status':'error', 'recovery_required':True,
                    'message':'The retained workflow thread changed unexpectedly. Verify its outcome before continuing; no completion receipt was accepted.',
                    'task_workflow_id':workflow_id, 'task_route':route}
            elif session_id:
                item["session_id"] = session_id
            # A returned response is not proof that an external action completed.
            # The authoritative skill reports verified completion or its blocker.
            if item.get("session_id"):
                result.update(task_workflow_id=workflow_id, task_route=route)
                if route == "xa-notes":
                    result["task_post_requested"] = bool(item["metadata"].get("post_requested"))
        except Exception:
            result = {"status": "error", "message": "Workflow interrupted. Check existing records before retrying any action."}
        finally:
            with self.lock:
                item["running"] = False
        with self.lock:
            result = workflow_checkpoints.apply(result, self.requests[request_id].get('checkpoint'))
            self.requests[request_id]["response"] = result
            self._save()
        return result
