"""Bind an explicit Resume command to an unchanged retained request.

Transport recovery only: the owning workflow still verifies real-world outcomes
and decides which previously authorized steps remain. No action is run here.
"""
import copy
import chat_continuity


def prepare(history, payload):
    binding = payload.get('workflow_resume')
    correction = payload.get('resume_correction', '')
    if (not isinstance(binding, dict) or set(binding) != {'request_id', 'updated_at'}
            or not isinstance(binding['request_id'], str)
            or type(binding['updated_at']) not in (int, float)
            or not isinstance(correction, str) or len(correction) > 4000
            or set(payload) - {'query', 'request_id', 'workflow_route', 'workflow_resume', 'resume_correction',
                               'chat_binding', 'task_workflow_id'}):
        raise ValueError('Reopen the stopped workflow and use its Resume button.')
    with history.lock:
        row = history.items.get(binding['request_id'])
        if (not row or row.get('state') not in {'cancelled', 'error'}
                or row.get('updatedAt') != binding['updated_at'] or row.get('ticketId')):
            raise ValueError('This stopped request changed. Reopen its current saved workflow.')
        data = row.get('data') or {}
        if (data.get('request_started') is False or data.get('recovery_action') == 'source_save'
                or data.get('response_kind') in {'maintenance', 'review'}
                or (data.get('workflow_checkpoint') or {}).get('state') == 'complete'
                or (data.get('workflow') or {}).get('stage') == 'complete'):
            raise ValueError('This request cannot resume an operational workflow. Review its saved outcome.')
        key = history.conversation_key(row)
        if any(other['id'] != row['id'] and history.conversation_key(other) == key and (
                other.get('state') == 'running' or other.get('createdAt', 0) > row.get('createdAt', 0)
                or other.get('updatedAt', 0) > row.get('updatedAt', 0)) for other in history.items.values()):
            raise ValueError('This workflow has newer or running work. Open its latest saved request.')
        row = copy.deepcopy(row)
    data = row.get('data') or {}
    route = data.get('route') or row.get('route')
    if payload.get('workflow_route', 'auto') not in {'auto', route}:
        raise ValueError('Resume must stay with the original workflow.')
    result = {key:payload[key] for key in ('request_id',) if key in payload}
    result.update(workflow_route=route, workflow_resume=copy.deepcopy(binding),
                  resume_correction=correction, new_chat=False,
                  chat_binding={'request_id':row['id'],'original_workflow_id':chat_continuity.original_workflow(history,row)})
    if payload.get('chat_binding') and payload['chat_binding'] != result['chat_binding']:
        raise ValueError('Resume belongs to a different selected chat.')
    task_id = data.get('task_workflow_id') or (
        row['workflowId'][5:] if str(row.get('workflowId', '')).startswith('task:') else None)
    call = data.get('notes_chat') or {}
    if task_id and route in {'xa-notes', 'xa-admin-account-merge', 'agent-verification'}:
        result['task_workflow_id'] = task_id
    elif route == 'xa-notes' and call.get('id') and call.get('call_id'):
        result.update(notes_chat_enabled=True, notes_chat_context={
            'id':call['id'], 'call_id':call['call_id'], 'action':'follow_up'})
    elif route == 'xa-quick-slack' and data.get('workflow_id'):
        result.update(workflow_id=data['workflow_id'], workflow_action='reply')
    else:
        raise ValueError('The original workflow identity is unavailable. Verify its outcome; no new workflow was started.')
    result['query'] = (
        'Resume the interrupted request in this same retained workflow. '
        'First reconcile the saved action receipts and current state using read-only checks. '
        'Continue only the remaining previously authorized steps under the owning instructions. '
        'Never restart the whole workflow or repeat a completed action. '
        'If an earlier action has an unresolved outcome, stop and report the specific uncertainty '
        'instead of retrying it. Keep the original caller, selected records and action limits. '
        'A correction below must be resolved before dependent actions; it does not authorize a different target or expanded scope.'
        + ('\n\nOperator correction before continuing:\n'+correction.strip() if correction.strip() else ''))
    return result
