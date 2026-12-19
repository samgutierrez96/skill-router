"""Transport for inventory-owned evidence checkpoints, never workflow rules.

Only the owning package interprets evidence. Checkpoints stay in private retained
request state, not timing logs. A model-written message is not a checkpoint.
"""
import importlib.util
import json
from pathlib import Path


def validate(value):
    if not isinstance(value, dict) or value.get('version') != 1:
        raise ValueError('Invalid workflow checkpoint')
    if value.get('state') not in {'partial', 'complete', 'blocked'}:
        raise ValueError('Invalid workflow checkpoint state')
    if not isinstance(value.get('summary'), str) or not 1 <= len(value['summary']) <= 2000:
        raise ValueError('Invalid workflow checkpoint summary')
    # A private checkpoint is small evidence metadata, never full page contents.
    encoded = json.dumps(value, allow_nan=False)
    if len(encoded) > 12000:
        raise ValueError('Workflow checkpoint is too large')
    return json.loads(encoded)


def load(sources, save, context=None, *, dependency=None):
    """Load only a reconciled, explicitly inventoried owner entry point."""
    entries = [row for row in sources.values()
               if row['record'].get('runtime_role') == 'workflow-checkpoint-v1']
    if not entries:
        return None
    if len(entries) != 1:
        raise ValueError('Ambiguous workflow checkpoint owner')
    entry = entries[0]
    path = next(path for path, row in sources.items() if row is entry)
    # Snapshot/compile the validated source, not a possibly changed file or pyc.
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader('_workflow_checkpoint', loader=None))
    module.__file__ = path
    exec(compile(entry['text'], path, 'exec'), module.__dict__)
    observer = module.Observer({str(Path(name).relative_to(Path(path).parent)): row['text']
                               for name, row in sources.items()
                               if Path(name).is_relative_to(Path(path).parent)},
                               {**(context or {}), 'dependency':dependency})

    thread_id = None
    def observe(event):
        nonlocal thread_id
        if event.get('type') == 'thread.started':
            thread_id = event.get('thread_id')
        value = observer.observe(event)
        if value is None:
            return None
        value = validate(value)
        if isinstance(thread_id, str):
            value['thread_id'] = thread_id
        save(value)  # Durable save before a terminal checkpoint stops the worker.
        return value
    return observe


def apply(response, checkpoint):
    """Preserve evidence independently of the worker's terminal status."""
    if not checkpoint:
        return response
    checkpoint = validate(checkpoint)
    result = {**response, 'workflow_checkpoint': checkpoint}
    if checkpoint['state'] == 'complete':
        runtime_status = response.get('status')
        final = response.get('result') if runtime_status == 'finished' else None
        result.update(status='finished', result=final or checkpoint['summary'], recovery_required=False)
        result.pop('message', None)
        if runtime_status and runtime_status not in {'finished', 'checkpoint_complete'}:
            result['runtime_status'] = runtime_status
            result['wrap_up_warning'] = 'The verified workflow completed; the worker stopped afterward. Do not repeat completed actions.'
            result['result'] += '\n\n' + result['wrap_up_warning']
    elif response.get('status') in {'timeout', 'error', 'cancelled'}:
        result['message'] = checkpoint['summary'] + ' Remaining steps are unconfirmed; verify them before continuing. Do not repeat completed actions.'
    return result
