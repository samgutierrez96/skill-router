"""Bind an explicit Resume command to an unchanged retained request.

Transport recovery only: the owning workflow still verifies real-world outcomes
and decides which previously authorized steps remain. No action is run here.
"""
import copy
import math
import re
import chat_continuity
import workflow_feedback


def correction_retry_anchor(history, binding):
    """Resolve a failed correction through its saved caller, never a display group."""
    if (not isinstance(binding,dict) or set(binding) != {'request_id','updated_at'}
            or not isinstance(binding['request_id'],str)
            or type(binding['updated_at']) not in (int,float) or not math.isfinite(binding['updated_at'])):
        raise ValueError('Reopen the latest saved correction before retrying.')
    row = history.items.get(binding['request_id'])
    data = (row or {}).get('data') or {}
    call = data.get('notes_chat') or {}
    if (not row or row.get('route') != 'xa-notes' or row.get('updatedAt') != binding['updated_at']
            or row.get('state') not in {'finished','error'}
            or (data.get('note_correction') or {}).get('state') != 'unresolved'
            or data.get('needs_input') or call.get('needs_input')
            or not call.get('id') or not call.get('call_id')
            or row.get('ticketId') or row.get('workflowId') or data.get('task_workflow_id') or data.get('workflow_id')
            or data.get('post_receipt') or data.get('post_status') in {'posted','already_posted'}):
        raise ValueError('This correction changed or needs a different recovery step. Open its latest saved response.')
    origin = chat_continuity.original_workflow(history,row)
    if history.preferences.get(origin,{}).get('closed'):
        raise ValueError('Reopen this saved call before retrying its correction.')
    related = [item for item in history.items.values()
               if chat_continuity.original_workflow(history,item) == origin]
    if any(item['id'] != row['id'] and (item.get('notesCorrectionRetry') == binding or item.get('state') == 'running'
            or item.get('createdAt',0) > row.get('createdAt',0)
            or item.get('updatedAt',0) > row.get('updatedAt',0)) for item in related):
        raise ValueError('This call has newer or running work. Open its latest saved correction.')
    context = {'id':call['id'],'call_id':call['call_id'],'action':'follow_up'}
    same_call = [item for item in related if item.get('route') == 'xa-notes'
        and history.conversation_key(item) == 'notes:' + call['call_id']]
    if history.conversation_key(row) != 'notes:' + call['call_id']:
        raise ValueError('The saved correction and original caller do not match.')
    candidates = [item for item in same_call if item.get('state') != 'running'
        and ((item.get('data') or {}).get('note_correction') or {}).get('state') == 'unresolved'
        and workflow_feedback.is_notes_correction(item.get('query',''))
        and not workflow_feedback.is_corrected_note_request(item.get('query',''))]
    source = max(candidates,key=lambda item:item.get('createdAt',0),default=None)
    if not source:
        raise ValueError('The original requested correction is unavailable. No old note or verification command was replayed.')
    return row,source,context,same_call


def prepare_correction_retry(history, payload, get_gate):
    allowed = {'query','request_id','workflow_route','notes_correction_retry','chat_binding','notes_chat_context'}
    if (set(payload)-allowed or payload.get('workflow_route') != 'xa-notes'
            or not source_retry_command(payload.get('query'))):
        raise ValueError('Retry correction must stay with its original saved caller and edit.')
    with history.lock:
        row,source,context,related = correction_retry_anchor(history,payload.get('notes_correction_retry'))
        gate = get_gate(context['call_id'])
        if (gate.get('state') != 'unresolved' or gate.get('post_request_id') or gate.get('receipt')
                or gate.get('request_id') not in {item['id'] for item in related}):
            raise ValueError('The correction has a changed or uncertain posting outcome. Verify it before retrying; nothing was repeated.')
        binding = {'request_id':row['id'],'original_workflow_id':chat_continuity.original_workflow(history,row)}
        if (payload.get('chat_binding') not in (None,binding)
                or payload.get('notes_chat_context') not in (None,context)):
            raise ValueError('Retry correction belongs to another saved caller. Nothing was started.')
        return {**{key:payload[key] for key in ('request_id',) if key in payload},
            'query':source['query'],'workflow_route':'xa-notes','notes_chat_enabled':True,
            'notes_chat_context':context,'review_context_id':row['id'],'chat_binding':binding,
            'notes_correction_retry':copy.deepcopy(payload['notes_correction_retry']),
            'notes_correction_source':{'request_id':source['id'],'updated_at':source['updatedAt']}}


def source_retry_command(query):
    return bool(re.fullmatch(r'\s*(?:please\s+)?(?:try\s+(?:(?:it|this|the original request)\s+)?again|'
        r'retry(?:\s+(?:it|this|the original request))?|continue|proceed|resume)(?:\s+please)?[.!\s]*',
        str(query or ''), re.I))


def notes_retry_anchor(history, binding):
    """A retry is the saved, verifiably unstarted call, never the active lane."""
    if (not isinstance(binding, dict) or set(binding) != {'request_id', 'updated_at'}
            or not isinstance(binding['request_id'], str)
            or type(binding['updated_at']) not in (int, float) or not math.isfinite(binding['updated_at'])):
        raise ValueError('Reopen the original failed call before retrying.')
    row = history.items.get(binding['request_id'])
    data = (row or {}).get('data') or {}
    tools = data.get('tool_receipts')
    if (not row or row.get('updatedAt') != binding['updated_at']
            or row.get('route') != 'xa-notes' or row.get('state') not in {'error', 'cancelled'}
            or not isinstance(row.get('query'), str) or not row['query'].strip()
            or data.get('request_started') is not False or data.get('turn_submitted') is not False
            or data.get('recovery_action') != 'new_call'
            or data.get('response_kind') in {'maintenance', 'review'}
            or any(row.get(key) for key in ('ticketId', 'workflowId', 'notesCallId', 'notesChatId'))
            or any(data.get(key) for key in ('workflow_id', 'task_workflow_id', 'post_receipt',
                'note_receipts', 'note_updates', 'hqi_receipts', 'incident_receipts', 'merge_receipt'))
            or data.get('post_status') in {'posted', 'already_posted'}
            or tools is not None and (not isinstance(tools, dict) or tools.get('calls') or tools.get('truncated'))):
        raise ValueError('This call is not verified as unstarted. Verify its original outcome; no action was replayed.')
    origin = chat_continuity.original_workflow(history, row)
    if history.preferences.get(origin, {}).get('closed'):
        raise ValueError('Reopen this saved call before retrying.')
    if any(other['id'] != row['id'] and chat_continuity.original_workflow(history, other) == origin
           and (other.get('state') == 'running' or other.get('createdAt', 0) > row.get('createdAt', 0)
                or other.get('updatedAt', 0) > row.get('updatedAt', 0)) for other in history.items.values()):
        raise ValueError('This call already has newer or running work. Open its latest saved request.')
    return row


def prepare_notes_retry(history, payload):
    if (set(payload) - {'query', 'request_id', 'workflow_route', 'notes_startup_retry', 'chat_binding'}
            or payload.get('workflow_route') != 'xa-notes' or not source_retry_command(payload.get('query'))):
        raise ValueError('Retry must use the original saved call without another caller or action context.')
    with history.lock:
        row = notes_retry_anchor(history, payload.get('notes_startup_retry'))
        binding = {'request_id':row['id'], 'original_workflow_id':chat_continuity.original_workflow(history, row)}
        if payload.get('chat_binding') is not None and payload['chat_binding'] != binding:
            raise ValueError('Retry belongs to a different saved call. Nothing was started.')
        return {**{key:payload[key] for key in ('request_id',) if key in payload},
            'query':row['query'], 'workflow_route':'xa-notes', 'chat_binding':binding,
            'notes_startup_retry':copy.deepcopy(payload['notes_startup_retry']), 'notes_chat_enabled':True}


def preflight_retry_anchor(history, binding):
    """Validate saved startup evidence, not model prose or the current caller."""
    if (not isinstance(binding, dict) or set(binding) != {'request_id', 'updated_at'}
            or not isinstance(binding['request_id'], str)
            or type(binding['updated_at']) not in (int, float) or not math.isfinite(binding['updated_at'])):
        raise ValueError('Reopen the saved source-blocked request before trying again.')
    row = history.items.get(binding['request_id'])
    if (not row or row.get('updatedAt') != binding['updated_at'] or row.get('state') != 'error'
            or row.get('route') != 'xa-quick-slack' or not isinstance(row.get('query'), str) or not row['query'].strip()):
        raise ValueError('This saved attempt changed. Reopen its current conversation before trying again.')
    data = row.get('data') or {}
    typed = (data.get('response_kind') == 'source_preflight' and data.get('request_started') is False
             and data.get('turn_submitted') is False and data.get('recovery_action') == 'source_check')
    legacy = (set(data) <= {'status', 'message'} and re.match(
        r'^(?:Conflicting active and canonical copies\. Reconcile before saving:|'
        r'Canonical inventory hash is stale\. Reconcile before saving:)', str(data.get('message', ''))))
    if (data.get('status') != 'error' or not (typed or legacy)
            or any(row.get(key) for key in ('workflowId', 'ticketId', 'notesCallId', 'notesChatId',
                                           'workflowSwitch', 'ticketEscalation'))
            or any(data.get(key) for key in ('workflow_id', 'task_workflow_id', 'notes_chat', 'workflow',
                'ticket_id', 'workflow_switch', 'ticket_escalation', 'post_receipt', 'note_receipts',
                'escalation_evidence', 'tool_receipts', 'thread_id', 'session_id', 'turn_submitted',
                'post_status', 'post_link', 'note_updates', 'note_bodies', 'conversation_evidence',
                'runtime', 'execution_mode', 'usage'))):
        raise ValueError('This attempt is not verified as unstarted. Use its original retained workflow; no action was replayed.')
    origin = chat_continuity.original_workflow(history, row)
    if history.preferences.get(origin, {}).get('closed'):
        raise ValueError('Reopen this chat before trying its saved request again.')
    same_query = lambda item: ' '.join(str(item.get('query', '')).split()) == ' '.join(row['query'].split())
    for other in history.items.values():
        if other['id'] == row['id']:
            continue
        same = (chat_continuity.original_workflow(history, other) == origin
                or other.get('route') == row['route'] and same_query(other))
        if (other.get('sourcePreflightRetry') == binding or same and (
                other.get('state') == 'running' or other.get('createdAt', 0) > row.get('createdAt', 0)
                or other.get('updatedAt', 0) > row.get('updatedAt', 0))):
            raise ValueError('This request already has a newer or running attempt. Open its latest saved conversation; no duplicate was started.')
    return row


def prepare_preflight_retry(history, workflows, payload):
    """Only explicit retries may recover an unstarted, journal-checked request."""
    if (set(payload) - {'query', 'request_id', 'workflow_route', 'source_preflight_retry', 'chat_binding'}
            or payload.get('workflow_route') != 'xa-quick-slack' or not source_retry_command(payload.get('query'))):
        raise ValueError('Retry must use the original saved request, without another caller, action mode or correction.')
    with history.lock, workflows.lock:
        row = preflight_retry_anchor(history, payload.get('source_preflight_retry'))
        if ((row.get('data') or {}).get('response_kind') != 'source_preflight'
                and (not workflows.path or not workflows.path.is_file())):
            raise ValueError('The original execution journal is unavailable. This legacy attempt cannot be verified as unstarted.')
        if row['id'] in workflows.requests:
            raise ValueError('This request reached execution. Verify its original workflow instead of replaying it.')
        binding = {'request_id':row['id'], 'original_workflow_id':chat_continuity.original_workflow(history, row)}
        if payload.get('chat_binding') is not None and payload['chat_binding'] != binding:
            raise ValueError('Retry belongs to a different selected conversation. Nothing was started.')
        if row.get('escalationMode', 'draft') not in {'draft','post_note','send_and_post'}:
            raise ValueError('The original action limit is unavailable. No retry was started.')
        result = {key:payload[key] for key in ('request_id',) if key in payload}
        result.update(query=row['query'], workflow_route='xa-quick-slack', chat_binding=binding,
            new_chat=False, source_preflight_retry=copy.deepcopy(payload['source_preflight_retry']),
            escalation_mode=row.get('escalationMode', 'draft'))
        return result


def resume_anchor(history, binding):
    """Rechecked while inserting the claim, so two tabs cannot claim one version."""
    if (not isinstance(binding, dict) or set(binding) != {'request_id', 'updated_at'}
            or not isinstance(binding['request_id'], str)
            or type(binding['updated_at']) not in (int, float)
            or not math.isfinite(binding['updated_at'])):
        raise ValueError('Reopen the stopped workflow and use its Resume button.')
    with history.lock:
        row = history.items.get(binding['request_id'])
        pending = pending_escalation(row)
        if (not row or (row.get('state') not in {'cancelled', 'error'} and not pending)
                or row.get('updatedAt') != binding['updated_at'] or row.get('ticketId')):
            raise ValueError('This stopped request changed. Reopen its current saved workflow.')
        data = row.get('data') or {}
        if (data.get('request_started') is False or data.get('recovery_action') == 'source_save'
                or data.get('response_kind') in {'maintenance', 'review'}
                or (data.get('workflow_checkpoint') or {}).get('state') == 'complete'
                or (data.get('workflow') or {}).get('stage') == 'complete'):
            raise ValueError('This request cannot resume an operational workflow. Review its saved outcome.')
        key = chat_continuity.original_workflow(history, row)
        if history.preferences.get(key, {}).get('closed'):
            raise ValueError('Reopen this saved workflow before continuing.')
        if any(other['id'] != row['id'] and chat_continuity.original_workflow(history, other) == key and (
                other.get('state') == 'running' or other.get('createdAt', 0) > row.get('createdAt', 0)
                or other.get('updatedAt', 0) > row.get('updatedAt', 0)) for other in history.items.values()):
            raise ValueError('This workflow has newer or running work. Open its latest saved request.')
        return copy.deepcopy(row), pending


def prepare(history, payload):
    binding = payload.get('workflow_resume')
    correction = payload.get('resume_correction', '')
    if (not isinstance(correction, str) or len(correction) > 4000
            or set(payload) - {'query', 'request_id', 'workflow_route', 'workflow_resume', 'resume_correction',
                               'chat_binding', 'task_workflow_id'}):
        raise ValueError('Reopen the stopped workflow and use its Resume button.')
    row, pending = resume_anchor(history, binding)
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
        ('Continue the unfinished original request in this same retained workflow. ' if pending else
         'Resume the interrupted request in this same retained workflow. ')
        +
        'First reconcile the saved action receipts and current state using read-only checks. '
        'Continue only the remaining previously authorized steps under the owning instructions. '
        'Never restart the whole workflow or repeat a completed action. '
        'If an earlier action has an unresolved outcome, stop and report the specific uncertainty '
        'instead of retrying it. Keep the original caller, selected records and action limits. '
        'A correction below must be resolved before dependent actions; it does not authorize a different target or expanded scope.'
        + ('\n\nOperator correction before continuing:\n'+correction.strip() if correction.strip() else ''))
    return result


def pending_escalation(row):
    """Transport eligibility, never proof that a previous write did not occur."""
    from escalations import native_question
    data = (row or {}).get('data') or {}
    state = data.get('workflow') or {}
    return bool(row and row.get('route') == 'xa-quick-slack' and data.get('route') in {None, 'xa-quick-slack'}
        and row.get('state') == 'finished'
        and not row.get('ticketId') and data.get('workflow_id')
        and row.get('workflowId') in {None, data['workflow_id']}
        and data.get('status') in {'finished', 'partial', 'needs_input'}
        and state.get('stage') in {'uncertain', 'blocked'}
        and not any(state.get(key) for key in ('posted_note','posted_notes','note_id','slack_url','slack_send_confirmed','draft_id'))
        and not data.get('post_receipt') and not data.get('note_receipts')
        and data.get('post_status') not in {'posted','already_posted'}
        and (data.get('note_status') or {}).get('state') != 'confirmed'
        and not data.get('needs_input') and not data.get('input_question') and not state.get('question')
        and not native_question(data.get('result', ''))
        and not data.get('source_refresh_required') and not data.get('post_recovery_required')
        and not data.get('blockers') and state.get('blocker_code') in {None, '', 'reported_blocker'}
        and data.get('request_started') is not False
        and data.get('response_kind') not in {'maintenance', 'review', 'local_completion'}
        and data.get('recovery_action') != 'source_save'
        and (data.get('workflow_checkpoint') or {}).get('state') != 'complete'
        and (data.get('correction_save') or {}).get('status') not in {'blocked','unverified','pending','cancelled'}
        and not data.get('continuation_blocked'))
