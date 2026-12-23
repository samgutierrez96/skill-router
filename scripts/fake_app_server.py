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
        if prompt in {'WAIT', 'WAIT_USAGE', 'CHECKPOINT_WAIT', 'CHECKPOINT_CRASH'}:
            send({'method':'turn/started', 'params':{'threadId':thread_id, 'turn':result['turn']}})
            if prompt == 'WAIT_USAGE':
                # A real provider reports counters before the turn finishes.
                send({'method':'thread/tokenUsage/updated', 'params':{'threadId':thread_id,'turnId':turn_id,
                    'tokenUsage':{'total':{'totalTokens':4321,'inputTokens':4000,'cachedInputTokens':3000,
                        'outputTokens':321,'reasoningOutputTokens':40},'last':{'totalTokens':4321,
                        'inputTokens':4000,'cachedInputTokens':3000,'outputTokens':321,'reasoningOutputTokens':40}}}})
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
        if prompt in {'BROWSER_USED', 'BROWSER_TRANSPORT_CLOSED'}:
            browser_item = {'id':'browser-health', 'type':'mcpToolCall',
                            'server':'browser-mcp', 'tool':'browser_list_tabs',
                            'status':'completed', 'result':{'content':[]}}
            if prompt == 'BROWSER_TRANSPORT_CLOSED':
                browser_item.update(status='failed', error={'message':'Transport closed'})
            send({'method':'item/completed', 'params':{'threadId':thread_id,
                  'turnId':turn_id, 'item':browser_item}})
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
    elif method == 'config/mcpServer/reload':
        result = {}
    elif method == 'mcpServerStatus/list':
        tools = {'codex_apps':{'slack.slack_search_public_and_private':{}}, 'opshub':{'call_operation':{}, 'whoami':{}},
                 'opendoor-opshub':{'opshub_execute_action':{}, 'flip_note_add':{}, 'opshub_execute_mutation':{}, 'opshub_describe_action':{}}}
        name = params.get('serverName')
        result = {'data':[{'name':name, 'runtimeStatus':'connected','tools':tools.get(name,{})}]
                  if name in ('opshub', 'opendoor-opshub') or os.environ.get('FAKE_APP_SERVER_DIRECT_TOOLS') == '1' else [], 'nextCursor':None}
    elif method == 'mcpServer/tool/call' and os.environ.get('FAKE_APP_SERVER_DIRECT_TOOLS') == '1':
        if params.get('arguments', {}).get('synthetic_interactive'):
            send({'id':'direct-operator-request', 'method':'mcpServer/elicitation/request',
                  'params':{'threadId':params['threadId']}})
            continue
        result = {'content':[{'type':'text','text':json.dumps({'synthetic':True})}]}
    else:
        send({'id': request_id, 'error': {'code': -32601, 'message': 'Unknown fixture method'}})
        continue
    send({'id': request_id, 'result': result})
