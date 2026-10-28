"""Provider-neutral retained sessions for XA operational workflows."""
import json
import os
from pathlib import Path
import threading
import time
import uuid

ROUTES = {"agent-verification", "xa-admin-account-merge"}
SESSION_ROUTES = ROUTES | {"xa-notes"}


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

    def _save(self):
        if not self.path:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = self.path.with_suffix('.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as out:
            json.dump({'items':self.items, 'requests':self.requests}, out)
        temporary.replace(self.path)


    def route(self, workflow_id):
        with self.lock:
            item = self.items.get(workflow_id)
            if not item:
                raise ValueError("This XA workflow session is unavailable. Verify existing records before starting another run.")
            return item["route"]

    def execute(self, route, query, runner, *, request_id, workflow_id=None, metadata=None, instruction_mode=None):
        if route not in SESSION_ROUTES or not request_id or len(request_id) > 100:
            return {"status": "error", "message": "Start this XA workflow from the updated Skill Router page."}
        request_scope = (route, query, workflow_id)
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
            if item.get('interrupted'):
                return {'status':'error', 'message':'This workflow was interrupted. Verify existing records before starting another request.'}
            item["running"] = True
            self.requests[request_id] = {"created": time.time(), "scope": request_scope}
            self._save()
        try:
            result = dict(runner(query, item["session_id"]))
            session_id = result.pop("session_id", None)
            if session_id:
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
            self.requests[request_id]["response"] = result
            self._save()
        return result
