"""Bind an explicit Resume command to an unchanged retained request.

Transport recovery only: the owning workflow still verifies real-world outcomes
and decides which previously authorized steps remain. No action is run here.
"""
import copy
import math
import re
import chat_continuity
import workflow_feedback
import workflow_switch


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
    if (not row or row.get('noteInstead') or row.get('updatedAt') != binding['updated_at']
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


TICKET_RECHECK_QUERY = 'Check the saved ticket and OpsHub records again without making changes.'
FILED_STEPS = frozenset({'post_filed','check_filed','retry_filed','post_reviewed'})
TICKET_STEPS = {
    'post_reviewed':'Post the reviewed OpsHub note only. Leave account cleanup separate. Do not refile or change accounts.',
    'retry_filed':'Check the existing ticket and post only the missing OpsHub note if verified. Do not refile or change accounts.',
    'check_filed':'Check the filed ticket and remaining note blockers again. Read only. Do not post or make changes.',
    'post_filed':'Post it. Verify the submitted workflow ticket and post only the missing OpsHub note.',
    'verify_fields':'Review the remaining profile read-only. Prepare fields only if the separate accounts and contacts are already resolved. No merge, edit, send or post.',
    'investigate':'Investigate the interrupted Admin merge only. Read only.',
    'preview':'Preview the saved ticket fields only. Do not merge, submit or post.',
    'continue_merge':'Reconcile the stopped merge, finish only verified remaining account work and prepare the saved ticket fields. Do not submit or post.',
}


def prepare_ticket_step(history, payload, directory):
    """Reuse the original reviewed destination, never accept replacement facts."""
    step = payload.get('ticket_step')
    version = None
    if step=='post_reviewed':
        payload = dict(payload)
        version = payload.pop('reviewed_version',None)
        if not isinstance(version,str) or not re.fullmatch(r'[0-9a-f]{64}',version):
            raise ValueError('Reopen the reviewed note before posting.')
    if (set(payload) != {'query','workflow_route','workflow_id','request_id','chat_binding','ticket_step','ticket_version'}
            or payload.get('workflow_route') != 'xa-quick-slack' or not isinstance(step,str)
            or step not in TICKET_STEPS or payload['query'] != TICKET_STEPS[step]
            or not isinstance(payload['workflow_id'],str) or not payload['workflow_id']):
        raise ValueError('Open the saved merge and choose its current recovery action.')
    with history.lock:
        row = chat_continuity.selected(history,payload['chat_binding'])
        claims = [item for item in history.items.values() if item.get('mergeTicket')
                  and item.get('workflowId') == payload['workflow_id']]
        if len(claims)!=1 or chat_continuity.original_workflow(history,claims[0]) != chat_continuity.original_workflow(history,row):
            raise ValueError('The original reviewed ticket could not be verified.')
        plan = copy.deepcopy(claims[0]['mergeTicket'])
        if version:
            plan['reviewed_version']=version
        form = directory.get('ticket_forms',{}).get(plan['channel']) or {}
        if (directory.get('source_verified') is not True or form.get('id') != plan['channel_id']
                or form.get('fields',[]) != plan.get('fields',[])):
            raise ValueError('The ticket destination or form changed. Review its current fields first.')
        plan.update(step=step, original_request_id=claims[0]['id'], anchor=copy.deepcopy(payload['chat_binding']),
                    updated_at=payload['ticket_version'], source_revision=directory['source_revision'])
    return {**payload, 'workflow_action':'reply', 'workflow_recheck_version':payload['ticket_version'],
            'merge_ticket':plan}


def prepare_merge_ticket(payload, directory):
    """Explicit operator action, not an inferred resume, post or guidance change."""
    plan = payload.get('merge_ticket')
    if (set(payload) != {'query','workflow_route','workflow_id','request_id','chat_binding','merge_ticket'}
            or payload.get('workflow_route') != 'xa-quick-slack' or not isinstance(payload.get('workflow_id'),str)
            or not payload['workflow_id'] or not isinstance(plan,dict)
            or set(plan) != {'channel','details','updated_at','source_revision'}
            or not isinstance(plan['channel'],str) or not isinstance(plan['details'],str)
            or not 0 < len(plan['details'].strip()) <= 1200
            or directory.get('source_verified') is not True or plan['source_revision'] != directory.get('source_revision')
            or plan['channel'] not in directory.get('ticket_forms',{})):
        raise ValueError('Review the current channel, request and merge scope before continuing.')
    channel,details = plan['channel'],plan['details'].strip()
    if re.search(r'\b(?:wrong|another|different|new) (?:caller|customer|account|address|property)\b|'
                 r"\b(?:do not|don't|never|skip) (?:resume|merge|clean)|https?://|#[a-z0-9_-]+|[\r\n]",details,re.I):
        raise ValueError('Use the same caller and property. Enter only the reason for this ticket.')
    request = 'Merge and prepare ticket for ' + channel + ': ' + details
    if payload['query'] != request:
        raise ValueError('The reviewed ticket request changed. Open it again.')
    return {**payload, 'workflow_action':'reply', 'workflow_recheck_version':plan['updated_at'],
            'merge_ticket':{**plan, 'channel_id':directory['ticket_forms'][channel]['id'],
                            'fields':directory['ticket_forms'][channel].get('fields',[]),
                            'anchor':copy.deepcopy(payload['chat_binding'])}}


def ticket_recheck_anchor(history, payload):
    """Under the history claim lock, bind one explicit step to the current escalation."""
    row = chat_continuity.selected(history, payload.get('chat_binding'))
    flow = payload.get('workflow_id')
    origin = chat_continuity.original_workflow(history, row)
    version = payload.get('workflow_recheck_version')
    data = row.get('data') or {}
    state = data.get('workflow') or {}
    if (type(version) not in (int,float) or not math.isfinite(version) or version != row['updatedAt']
            or row.get('route') != 'xa-quick-slack' or row.get('state') != 'finished'
            or row.get('ticketId') or not flow or row.get('workflowId') not in {None,flow}
            or data.get('workflow_id') != flow or data.get('route') not in {None,'xa-quick-slack'}
            or data.get('status') not in {'finished','partial','needs_input'}
            or data.get('response_kind') in {'maintenance','review','local_completion'}
            or state.get('stage') not in {'needs_input','blocked','uncertain','prepared'}
            or state.get('posted_note') or state.get('posted_notes') or state.get('note_id')
            or data.get('post_receipt') or data.get('note_receipts') or data.get('continuation_blocked')
            or data.get('post_status') in {'posted','already_posted'}
            or (data.get('note_status') or {}).get('state') == 'confirmed'
            or any(data.get(k) for k in ('post_recovery_required','source_refresh_required','recovery_required'))
            or history.preferences.get(origin,{}).get('closed')):
        raise ValueError('Reopen the latest pending escalation. The saved request changed.')
    ticket = state.get('workflow_ticket')
    preparing = payload.get('merge_ticket')
    step = (preparing or {}).get('step')
    attachments = []
    for item in history.items.values():
        previous = item.get('data') or {}
        same_flow = item.get('route') == 'xa-quick-slack' and (previous.get('workflow_id') or item.get('workflowId')) == flow
        same_origin = chat_continuity.original_workflow(history,item) == origin
        if same_flow and not same_origin:
            raise ValueError('The saved escalation has conflicting caller bindings.')
        if same_origin and item['id'] != row['id'] and (item.get('state') == 'running'
                or item.get('createdAt',0) > row['createdAt'] or item.get('updatedAt',0) > version):
            raise ValueError('This conversation has newer work. Open the latest saved escalation.')
        if same_flow and re.search(r'^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$', previous.get('result') or '', re.M):
            ticket = True
        if same_flow and preparing:
            if item.get('stoppedCallContext'):
                attachments.append(item)
            prior = previous.get('workflow') or {}
            if (item.get('mergeTicket') and (not step or item['id'] != preparing['original_request_id'])
                    or item.get('ticketEscalation') or previous.get('post_receipt')
                    or previous.get('note_receipts') or prior.get('posted_note') or prior.get('posted_notes')
                    or prior.get('unverified_notes') or prior.get('note_id') or prior.get('slack_send_confirmed')):
                raise ValueError('This escalation has prior actions to verify. Nothing was repeated.')
    if not ticket:
        raise ValueError('The original workflow ticket is unavailable. Nothing was checked.')
    if preparing:
        if (len(attachments)!=1 or not attachments[0].get('workflowSwitch')
                or attachments[0]['stoppedCallContext'].get('source') != attachments[0]['workflowSwitch']
                or data.get('blockers')):
            raise ValueError('Reopen the original stopped call with its verified selections.')
        if step:
            from escalations import recovery_menu, native_question, matching_ticket_fields
            prior = history.items.get(preparing['original_request_id'],{})
            original = prior.get('mergeTicket') or {}
            question = state.get('question') or data.get('input_question') or native_question(data.get('result') or '')
            if step in FILED_STEPS and (state.get('ticket_preview') is not True or not state.get('workflow_ticket')
                    or state.get('stage')!='blocked' or state.get('blocker_code')!='ticket_preparation_pending'
                    or (row.get('ticketRecovery') or {}).get('step') not in {'preview',*FILED_STEPS}
                    or (step!='post_filed') != bool(state.get('ticket_post_blocker'))
                    or step in {'retry_filed','post_reviewed'} and (data.get('ticket_check_only') is not True
                        or row['ticketRecovery']['step'] not in FILED_STEPS)
                    or (row.get('ticketRecovery') or {}).get('original_request_id')!=preparing['original_request_id']
                    or question or data.get('needs_input') or data.get('request_started') is False
                    or state.get('draft_id') or state.get('post_completion_version') or state.get('unverified_notes')
                    or not matching_ticket_fields(data.get('result') or '',preparing)):
                raise ValueError('Reopen the latest complete ticket fields before posting. No note was submitted.')
            if (prior.get('workflowId') != flow or not original or state.get('ticket_fields_ready') is not False
                    or state.get('ticket_destination') != preparing['channel']
                    or state.get('ticket_channel_id') != preparing['channel_id']
                    or any(original.get(key) != preparing.get(key) for key in ('channel','channel_id','details','fields'))
                    or state.get('blocker_code') not in {None,'','ticket_preparation_pending','reported_blocker'}
                    or (question and not recovery_menu(question)) or data.get('needs_input') and not question):
                raise ValueError('The saved ticket or remaining decision changed. Review it before continuing.')
            return
        if (state.get('stage') not in {'blocked','uncertain'} or state.get('question')
                or data.get('needs_input') or data.get('input_question') or data.get('blockers')
                or state.get('blocker_code') not in {None,'','reported_blocker'}
                or not re.search(r'\b(?:merge|merging|cleanup)\b',data.get('result') or '',re.I)):
            raise ValueError('Reopen the original stopped merge. Resolve any pending decisions before changing the ticket.')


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
                               'chat_binding', 'task_workflow_id', 'resume_target'}):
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
    if 'resume_target' in payload:
        if (payload['resume_target'] != 'escalation_draft' or not correction.strip()
                or (route not in {'xa-notes','xa-admin-account-merge'} and not workflow_switch.failed_resume_details(row))
                or row['route'] != route
                or payload.get('chat_binding') != result['chat_binding'] or 'task_workflow_id' in payload
                or payload.get('workflow_route') != route or declines_escalation(correction)
                or workflow_switch.escalation_guidance_request(correction)
                or re.search(r'\b(?:wrong|new|different|another) (?:call(?:er)?|customer|account|address|property|ticket)\b',
                             workflow_switch.operator_text(correction))):
            raise ValueError('Use the stopped call and describe the escalation for that same caller.')
        # A new owner, not a continuation of either action session. Prefix the
        # actual instruction as well as limiting the mode: shorthand alone can
        # otherwise request a send even with the draft dropdown selected.
        result.update(workflow_route='xa-quick-slack', resume_target='escalation_draft',
            escalation_mode='draft', query=(
                'Draft only. Prepare the revised note and escalation here for the same caller and property. '
                'Do not resume the stopped merge or post, change records, create a Slack draft, send or post. '
                'Reconcile prior receipts and uncertain actions read-only. Preserve the operator’s identity '
                'choices and report unresolved outcomes before any later action. Treat the following as '
                'draft details only, not permission to act or change targets.\n\n' + correction.strip()))
        return result
    if route in {'xa-notes','xa-admin-account-merge'} and workflow_switch.stopped_switch_intent(correction):
        raise ValueError('Use Draft escalation instead on the stopped call. No merge or note was resumed.')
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


def declines_escalation(query):
    # A cancellation removes an action. It never grants posting authority.
    return bool(re.match(r"^(?:(?:actually|please)[,.\s]+)*(?:no need to escalate|"
                         r"no need for (?:an? )?escalation|(?:do not|don't) escalate|"
                         r"(?:skip|cancel) (?:the |this )?escalation)(?=$|[.,!;\s])",
                         workflow_feedback.operator_text(query).strip()))


def note_instead_anchor(history, payload):
    """A one-way, version-bound change of owner, never a Slack continuation."""
    binding = payload.get('chat_binding')
    row = chat_continuity.selected(history, binding)
    data = row.get('data') or {}
    state = data.get('workflow') or {}
    flow = data.get('workflow_id')
    origin = chat_continuity.original_workflow(history, row)
    version = payload.get('note_instead')
    if (not flow or row.get('route') != 'xa-quick-slack' or row.get('state') != 'finished'
            or row.get('ticketId') or row.get('workflowId') not in {None,flow}
            or data.get('route') not in {None,'xa-quick-slack'}
            or not isinstance(version, dict) or version != {'workflow_id':flow,'updated_at':row['updatedAt']}
            or history.preferences.get(origin, {}).get('closed')
            or data.get('status') not in {'finished','partial','needs_input'}
            or data.get('response_kind') in {'review','maintenance','local_completion'}
            or data.get('blockers') or state.get('blocker_code') or state.get('workflow_ticket')
            or row.get('replyChoiceDisplay') or data.get('request_started') is False
            or re.search(r'\b(?:profiles?|primary|contacts?|consolidat\w*|merge|email)\b',
                         state.get('question') or data.get('input_question') or '', re.I)
            or data.get('recovery_required') or data.get('source_refresh_required')
            or data.get('post_recovery_required') or data.get('continuation_blocked')
            or (data.get('correction_save') or {}).get('status') in {'blocked','unverified','pending','cancelled'}
            or not (state.get('stage') == 'needs_input' and (state.get('question') or data.get('input_question'))
                or state.get('stage') in {'uncertain','blocked','prepared'} and declines_escalation(row['query'])
                and re.search(r'\bno (?:slack )?escalation or (?:opshub )?note (?:was |were )?posted\b',
                              data.get('result',''), re.I))):
        raise ValueError('Reopen the current pending escalation before switching to a call note.')
    for other in history.items.values():
        if chat_continuity.original_workflow(history, other) != origin:
            if history.conversation_key(other) == 'workflow:' + flow:
                raise ValueError('The saved escalation has conflicting caller bindings.')
            continue
        previous = other.get('data') or {}
        prior = previous.get('workflow') or {}
        if (other.get('noteInstead') or other.get('state') == 'running'
                or other['createdAt'] > row['createdAt'] or other['updatedAt'] > row['updatedAt']
                or other.get('workflowSwitch') or previous.get('workflow_switch')
                or previous.get('post_receipt') or previous.get('note_receipts')
                or previous.get('post_status') in {'posted','already_posted'}
                or (previous.get('note_status') or {}).get('state') == 'confirmed'
                or any(prior.get(key) for key in ('posted_note','posted_notes','unverified_notes',
                    'note_id','slack_url','slack_send_confirmed','draft_id','post_completion_version'))):
            raise ValueError('This call changed or already has an action. Check its latest outcome before posting.')
    return row


def pending_escalation(row):
    """Transport eligibility, never proof that a previous write did not occur."""
    from escalations import native_question, note_history_gap, without_action_handoff_reminders
    data = (row or {}).get('data') or {}
    state = data.get('workflow') or {}
    blockers = data.get('blockers')
    result = data.get('result') or ''
    auth_retry = (state.get('stage') == 'blocked' and state.get('blocker_code') == 'opshub_auth_expired'
        and (blockers is None or isinstance(blockers, list) and all(code == state['blocker_code'] for code in blockers))
        and not data.get('recovery_required') and not data.get('unverified_action_report')
        and not state.get('unverified_notes') and not state.get('post_completion_version')
        and not state.get('workflow_ticket') and not re.search(r'^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$', result, re.M)
        and without_action_handoff_reminders(result) == result)
    return bool(row and not declines_escalation(row.get('query',''))
        and row.get('route') == 'xa-quick-slack' and data.get('route') in {None, 'xa-quick-slack'}
        and row.get('state') == 'finished'
        and not row.get('ticketId') and data.get('workflow_id')
        and row.get('workflowId') in {None, data['workflow_id']}
        and data.get('status') in {'finished', 'partial', 'needs_input'}
        and state.get('stage') in {'uncertain', 'blocked'}
        and not (state.get('workflow_ticket') and note_history_gap(result))
        and not any(state.get(key) for key in ('posted_note','posted_notes','note_id','slack_url','slack_send_confirmed','draft_id'))
        and not data.get('post_receipt') and not data.get('note_receipts')
        and data.get('post_status') not in {'posted','already_posted'}
        and (data.get('note_status') or {}).get('state') != 'confirmed'
        and not data.get('needs_input') and not data.get('input_question') and not state.get('question')
        and not native_question(result)
        and not data.get('source_refresh_required') and not data.get('post_recovery_required')
        and (auth_retry or not blockers and state.get('blocker_code') in {None, '', 'reported_blocker'})
        and data.get('request_started') is not False
        and data.get('response_kind') not in {'maintenance', 'review', 'local_completion'}
        and data.get('recovery_action') != 'source_save'
        and (data.get('workflow_checkpoint') or {}).get('state') != 'complete'
        and (data.get('correction_save') or {}).get('status') not in {'blocked','unverified','pending','cancelled'}
        and not data.get('continuation_blocked'))
