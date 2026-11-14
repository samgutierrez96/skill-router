"""Protocol fixture, never a model or external connector."""
import json
import os
import sys
from pathlib import Path
import uuid

threads = {}
history_root = os.environ.get('FAKE_APP_SERVER_HISTORY')
if history_root:
    Path(history_root).mkdir(parents=True, exist_ok=True)


def send(message):
    print(json.dumps(message), flush=True)


for line in sys.stdin:
    request = json.loads(line)
    method, params = request.get('method'), request.get('params', {})
    if 'id' not in request:
        continue
    request_id = request['id']
    if method == 'initialize':
        result = {'userAgent': 'fixture'}
    elif method in {'thread/start', 'thread/resume'}:
        thread_id = params.get('threadId') or f'case-{uuid.uuid4().hex}'
        if history_root and method == 'thread/resume':
            saved = Path(history_root) / (thread_id + '.json')
            if saved.exists():
                threads[thread_id] = json.loads(saved.read_text())
        threads.setdefault(thread_id, [])
        result = {'thread': {'id': thread_id}, 'model': params.get('model', 'configured-model'),
                  'reasoningEffort': 'medium', 'approvalPolicy': params['approvalPolicy'],
                  'approvalsReviewer': params['approvalsReviewer'],
                  'sandbox': {'type': {'workspace-write':'workspaceWrite', 'danger-full-access':'dangerFullAccess'}[params['sandbox']]},
                  'instructionSources': [os.path.join(params['cwd'], 'AGENTS.md')]}
    elif method == 'turn/start':
        thread_id = params['threadId']
        prompt = params['input'][0]['text']
        turn_id = f'turn-{len(threads[thread_id]) + 1}'
        history = list(threads[thread_id])
        threads[thread_id].append(prompt)
        if history_root:
            (Path(history_root) / (thread_id + '.json')).write_text(json.dumps(threads[thread_id]))
        result = {'turn': {'id': turn_id, 'status': 'inProgress', 'items': []}}
        send({'id': request_id, 'result': result})
        if prompt == 'CRASH':
            sys.exit(1)
        if prompt in {'WAIT', 'CHECKPOINT_WAIT', 'CHECKPOINT_CRASH'}:
            send({'method':'turn/started', 'params':{'threadId':thread_id, 'turn':result['turn']}})
            if prompt.startswith('CHECKPOINT_'):
                send({'method':'item/completed', 'params':{'threadId':thread_id,'turnId':turn_id,
                    'item':{'id':'synthetic-readback','type':'mcpToolCall','server':'synthetic',
                        'tool':'synthetic_readback','status':'completed','result':{'synthetic':True}}}})
            if prompt == 'CHECKPOINT_CRASH':
                sys.exit(1)
            continue
        if prompt == 'INTERACTIVE':
            send({'id': 'operator-request', 'method': 'item/commandExecution/requestApproval',
                  'params': {'threadId': thread_id, 'turnId': turn_id}})
            continue
        send({'method': 'turn/started', 'params': {'threadId': thread_id, 'turn': result['turn']}})
        # Interleaved notifications must never contaminate another case.
        send({'method': 'item/completed', 'params': {'threadId': 'different-case',
              'item': {'id': 'wrong', 'type': 'agentMessage', 'text': 'WRONG CUSTOMER'}}})
        send({'method': 'item/started', 'params': {'threadId': thread_id, 'turnId': turn_id,
              'item': {'id': 'tool', 'type': 'mcpToolCall', 'tool': 'global_search', 'arguments': {'private': 'payload'}}}})
        send({'method': 'item/completed', 'params': {'threadId': thread_id, 'turnId': turn_id,
              'item': {'id': 'tool', 'type': 'mcpToolCall', 'tool': 'global_search', 'status': 'completed',
                       'result': {'secret': 'payload'}}}})
        items = [{'id': 'commentary', 'type': 'agentMessage', 'phase': 'commentary', 'text': 'Working…'},
                 {'id': 'final', 'type': 'agentMessage', 'phase': 'final_answer', 'text': json.dumps({'history': history, 'current': prompt})}]
        send({'method': 'turn/completed', 'params': {'threadId': thread_id,
              'turn': {'id': turn_id, 'status': 'failed' if prompt == 'FAIL' else 'completed', 'items': items}}})
        continue
    elif method == 'turn/interrupt':
        send({'id':request_id, 'result':{}})
        send({'method':'turn/completed', 'params':{'threadId':params['threadId'],
              'turn':{'id':params['turnId'], 'status':'interrupted', 'items':[]}}})
        continue
    elif method == 'thread/unsubscribe':

        result = {}
    elif method == 'mcpServerStatus/list':
        result = {'data':[], 'nextCursor':None}
    else:
        send({'id': request_id, 'error': {'code': -32601, 'message': 'Unknown fixture method'}})
        continue
    send({'id': request_id, 'result': result})
