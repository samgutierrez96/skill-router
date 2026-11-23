"""Selected-chat transport and local completion, never business workflow rules."""
import copy
import re
import time
import uuid


def completion_only(query):
    text = str(query or '').strip().lower().replace('’', "'")
    if not text or len(text) > 1000 or re.search(r'[?`"“”>]', text):
        return False
    patterns = (
        r"(?:(?:(?:this|that|it)\s+is|it's|that's)\s+)?(?:already\s+)?(?:done|posted|completed|handled|resolved)(?:\s+already)?",
        r"(?:we're|we are|i'm|i am)\s+(?:done|all set|good)",
        r"(?:all set|nothing else|no further action(?:\s+needed)?)",
        r"no need\s+to\s+(?:proceed|continue|resume|merge|post|do anything(?:\s+else)?)",
        r"(?:do not|don't)\s+(?:proceed|continue|resume|merge|post|do anything(?:\s+else)?)",
    )
    seen = False
    for clause in re.split(r'[.!;,\n]+', text):
        clause = re.sub(r'^(?:(?:okay|ok|hey|thanks|thank you|please)(?:[,\s]+|$))+', '', clause.strip()).strip(' ,')
        if not clause:
            continue
        if not any(re.fullmatch(pattern, clause) for pattern in patterns):
            return False
        seen = True
    return seen


def original_workflow(history, row):
    return row.get('origin_workflow_id') or history.conversation_key(row)


def selected(history, binding):
    if (not isinstance(binding, dict) or set(binding) != {'request_id', 'original_workflow_id'}
            or not all(isinstance(value, str) and 0 < len(value) <= 200 for value in binding.values())):
        raise ValueError('Reopen the intended chat before replying. No workflow was started.')
    row = history.items.get(binding['request_id'])
    if not row or original_workflow(history, row) != binding['original_workflow_id']:
        raise ValueError('The selected chat and original workflow do not match. No workflow was started.')
    return row


def bind_reply(history, payload):
    """Use only the selected record, never the active/last caller as fallback."""
    binding = payload.get('chat_binding')
    if binding is None:
        return payload
    with history.lock:
        row = copy.deepcopy(selected(history, binding))
        origin = original_workflow(history, row)
        if history.preferences.get(origin, {}).get('closed'):
            raise ValueError('This chat is marked done. Reopen it explicitly before giving further workflow instructions.')
        if payload.get('new_chat') or (payload.get('notes_chat_context') or {}).get('action') == 'new_call':
            raise ValueError('A selected-chat reply cannot start another caller. Use New chat or Next caller.')
        same = [copy.deepcopy(item) for item in history.items.values()
                if original_workflow(history, item) == origin]
    data = row.get('data') or {}
    route = row.get('route')
    related = [item for item in same if item.get('route') == route]
    result = {**payload, 'chat_binding':copy.deepcopy(binding), 'new_chat':False}
    switching = payload.get('workflow_switch')
    if switching:
        if route != 'xa-notes' or switching.get('request_id') != row['id']:
            raise ValueError('The workflow switch belongs to another chat.')
        return result  # The existing handoff validates its exact caller/action scope.
    ticket_switch = payload.get('ticket_escalation')
    if ticket_switch is not None:
        if (route != 'zendesk' or not row.get('ticketId')
                or not isinstance(ticket_switch, dict)
                or ticket_switch.get('ticket_id') != row['ticketId']
                or payload.get('workflow_route') != 'xa-quick-slack'):
            raise ValueError('The escalation handoff belongs to another ticket or workflow.')
        # This is a new Escalations conversation, not a reply in the old ticket.
        # ticket_handoff still validates the version, request and durable claim
        # before dispatch; never inherit the ticket's display/execution lineage.
        result.pop('chat_binding')
        return result
    if payload.get('workflow_route', 'auto') not in {'auto', route}:
        raise ValueError('This reply belongs to the selected chat. Open another chat to change workflows.')
    result['workflow_route'] = route
    if row.get('ticketId'):
        if str(payload.get('ticket_id')) != str(row['ticketId']):
            raise ValueError('The reply belongs to another ticket.')
        return result
    task = data.get('task_workflow_id') or (
        str(row.get('workflowId'))[5:] if str(row.get('workflowId', '')).startswith('task:') else None)
    if not task:
        tasks = {(item.get('data') or {}).get('task_workflow_id') for item in related}
        tasks.discard(None)
        if len(tasks) == 1:
            task = tasks.pop()
    if task:
        if payload.get('task_workflow_id') not in {None, task} or payload.get('workflow_id'):
            raise ValueError('The reply belongs to another retained workflow.')
        result['task_workflow_id'] = task
        return result
    if route == 'xa-quick-slack':
        workflow = data.get('workflow_id') or row.get('workflowId')
        if not workflow:
            workflows = {(item.get('data') or {}).get('workflow_id') for item in related}
            workflows.discard(None)
            if len(workflows) == 1:
                workflow = workflows.pop()
        if not workflow or payload.get('workflow_id') not in {None, workflow} or payload.get('task_workflow_id'):
            raise ValueError('The selected escalation identity is unavailable or does not match.')
        result.update(workflow_id=workflow, workflow_action=payload.get('workflow_action') or 'reply')
        return result
    if route == 'xa-notes':
        pairs = {((item.get('data') or {}).get('notes_chat', {}).get('id') or item.get('notesChatId'),
                  (item.get('data') or {}).get('notes_chat', {}).get('call_id') or item.get('notesCallId')) for item in related}
        pairs = {(session, call) for session, call in pairs if session and call}
        if len(pairs) != 1:
            raise ValueError('This saved chat has no unambiguous caller context. No other active caller was used.')
        session, call = pairs.pop()
        supplied = payload.get('notes_chat_context') or {}
        if (supplied.get('id') not in {None, session} or supplied.get('call_id') not in {None, call}
                or payload.get('workflow_id') or payload.get('task_workflow_id')):
            raise ValueError('The selected chat and caller disagree. No other active caller was used.')
        result.update(notes_chat_enabled=True, notes_chat_context={'id':session,'call_id':call,'action':'follow_up'})
        return result
    raise ValueError('Reopen the original workflow before replying.')


def complete(history, binding, message=''):
    """Append an operator completion locally; never claim an external receipt."""
    if not isinstance(message, str) or (message and not completion_only(message)):
        raise ValueError('Only a no-further-action message can mark this chat done.')
    with history.lock:
        row = selected(history, binding)
        if row.get('ticketId'):
            raise ValueError('Use the ticket follow-up disposition; no ticket status was changed.')
        origin = original_workflow(history, row)
        members = [item for item in history.items.values() if original_workflow(history, item) == origin]
        if any(item.get('state') == 'running' for item in members):
            raise ValueError('Stop the running workflow first. Marking done does not interrupt work.')
        if history.preferences.get(origin, {}).get('closed'):
            return {'status':'finished','response_kind':'local_completion','origin_workflow_id':origin,
                    'result':'This chat is already marked done. No workflow was run.'}
        now = time.time()*1000
        request = 'local-done-' + uuid.uuid4().hex
        data = {'status':'finished','route':row['route'],'response_kind':'local_completion',
                'result':'Marked done by you. No further action was taken. This is not independent verification of a post or merge.'}
        history.items[request] = dict(id=request,query=message or 'Done—no further action',
            createdAt=now,updatedAt=now,route=row['route'],ticketId=None,workflowId=None,
            origin_workflow_id=origin,state='finished',data=data,seenAt=now)
        preference = history.preferences.setdefault(origin, {})
        preference.update(closed=True, handled={'at':now,'requests':{
            item['id']:item['updatedAt'] for item in [*members,history.items[request]]}})
        history._save()
        return {**data, 'origin_workflow_id':origin, 'request_id':request}


def assert_open_context(history, payload):
    """A legacy explicit context cannot reactivate a locally closed workflow."""
    context = payload.get('notes_chat_context') or {}
    if payload.get('new_chat') or (context.get('action') == 'new_call' and not payload.get('chat_binding')):
        return
    keys = set()
    if context.get('call_id'):
        keys.add('notes:'+str(context['call_id']))
    for name in ('workflow_id','task_workflow_id'):
        if payload.get(name):
            keys.add('workflow:'+str(payload[name]))
    with history.lock:
        if any(history.conversation_key(row) in keys
               and history.preferences.get(original_workflow(history,row),{}).get('closed')
               for row in history.items.values()):
            raise ValueError('This chat is marked done. Reopen it explicitly before continuing its workflow.')
