"""Project pair-level Admin evidence for a single retained escalation.

Only return counts and a hold. Never use the projection as write authority,
as a completed cleanup receipt, or as proof that a ticket was filed.
"""
from datetime import datetime
import json
import re

from merge_navigation_evidence import archive_projection
import opshub_evidence
from opshub_messages import _email, _phone, _uuid


class LoginReviewRequired(ValueError):
    """A blocked old control should not create a new visible request."""


def login_warning(text):
    """A report can restrict a retry but cannot certify or release a merge."""
    outside = re.sub(r'```.*?(?:```|\Z)|(?m:^[ \t]*>[^\n]*)', '', text or '', flags=re.S)
    return bool(re.search(r'\b(?:independent|separate|own) (?:account )?login\b|'
                          r'\b(?:disable|deactivate|block|prevent|lose|losing)\w*\b[^.!?\n]{0,65}\blogins?\b|'
                          r'\bsoft deleted\b[^.!?\n]{0,65}\blogins?', outside, re.I))


def held(data):
    state = data.get('workflow') or {}
    return bool(state.get('workflow_ticket') and state.get('ticket_fields_ready') is False
                and (state.get('login_review') or login_warning(data.get('result'))))


def blocked_flow(rows, flow):
    relevant = [row for row in rows if row.get('route')=='xa-quick-slack'
                and (row.get('data') or {}).get('workflow_id')==flow]
    for row in sorted(relevant,key=lambda r:r.get('createdAt',0),reverse=True):
        if held(row['data']):
            return True
        if ((row.get('ticketRecovery') or {}).get('step') in {'verify_fields','post_filed','retry_filed'}
                and (row['data'].get('workflow') or {}).get('separate_contacts_verified') is True):
            return False
    return False


def _result(tool):
    result = tool.get('result') or {}
    content = result.get('content') or []
    if tool.get('status') != 'completed' or tool.get('error') or result.get('isError') or len(content)!=1:
        return {}
    try:
        value = json.loads(content[0]['text'])
        return value if isinstance(value,dict) and not value.get('errors') and not value.get('error') else {}
    except (ValueError,KeyError,TypeError):
        return {}


def _only_number(customer):
    others = customer.get('otherPhoneNumbers')
    if not isinstance(others,list):
        return None
    phones = {_phone((row.get('number') or {}).get('value')) for row in [customer['primaryPhoneNumber'],*others]}
    return phones.pop() if len(phones)==1 and '' not in phones else None


def _observations(events, thread, rows, plan, stopped):
    """Match the selected request windows, their inputs, outputs and full tool ordering."""
    windows = [[] for _ in rows]
    for event in events:
        if event.get('type')!='event_msg' or event['payload'].get('type')!='item_completed':
            continue
        stamp = datetime.fromisoformat(event['timestamp'].replace('Z','+00:00')).timestamp()*1000
        for row,window in zip(rows,windows):
            if row['createdAt'] <= stamp <= row['updatedAt']:
                window.append(event['payload'])
    for row,window in zip(rows,windows):
        data = row['data']
        if not window or not window[0].get('turn_id') or any(e['thread_id']!=thread
                or e['turn_id']!=window[0]['turn_id'] for e in window):
            raise ValueError('Unbound merge turn')
        items = [e['item'] for e in window]
        users = [i for i in items if i['type']=='UserMessage']
        answers = [i for i in items if i['type']=='AgentMessage']
        if (len(users)!=1 or not any(stopped['source']['request_id'] in p.get('text','')
                and plan['details'] in p.get('text','') for p in users[0]['content'])
                or not answers or answers[-1]['content'][0]['text']!=data['result']):
            raise ValueError('Saved input or result changed')
        receipt = data['tool_receipts']
        names = [i.get('tool') if i['type']=='McpToolCall' else 'command_execution'
                 for i in items if i['type'] in {'McpToolCall','CommandExecution'}]
        if receipt.get('truncated') is not False or names!=[c['tool'] for c in receipt['calls']]:
            raise ValueError('Incomplete merge observations')
        yield [i for i in items if i['type']=='McpToolCall']


def summarize(turns, stopped, review=None):
    keeper = pending = warning = admin_id = None
    success_before = True
    verified, submitted, editors = set(), set(), {}
    for tools in turns:
        previous = None
        for tool in tools:
            tool = opshub_evidence.for_readers(tool)
            args = tool.get('arguments') or {}
            payload = _result(tool)
            if tool['server']=='opshub' and tool['tool']=='call_operation' and args.get('operation_name')=='GetRespondToSmsCustomer':
                old = args['variables']['uuid']
                if old in submitted and payload.get('customerService',{}).get('get',{}).get('customer',{}).get('uuid')==keeper:
                    verified.add(old)
                    if pending==old:
                        pending = None
                continue
            if tool['server']!='browser-mcp':
                continue
            if tool['tool']=='browser_click' and previous:
                pair,selector = previous
                if (selector and args=={'selector':selector} and payload.get('landed') is True
                        and payload.get('ok') is True and not payload.get('fallbackFired')):
                    if pair in submitted:
                        return None
                    submitted.add(pair)
                    pending = pair
                    warning = None
            previous = None
            if tool['tool']!='browser_execute_script':
                continue
            view = payload.get('result')
            if isinstance(view,list):
                # A settled Admin read may show the success toast after
                # the first, still-loading result probe.
                if (pending and len(view)>3 and isinstance(view[3],list) and 'Merged customers' in view[3]
                        and not success_before
                        and re.search(r'/customers/'+re.escape(admin_id)+r'(?:[/?#]|$)',str(view[0]))):
                    verified.add(pending)
                    pending = None
                continue
            if not isinstance(view,dict):
                continue
            if view.get('state')=='editor-open':
                saved = view.get('saved') or {}
                if saved.get('persisted') is True and saved.get('contactsComplete') is True:
                    customer = saved['customer']
                    editors[customer['uuid']] = customer
            snap = view.get('snapshot') or {}
            if not snap.get('ready'):
                continue
            if view.get('state')=='confirmation-ready':
                target,other = snap.get('keepingUuid'),snap.get('duplicateUuid')
                identities = view.get('identities') or {}
                if (not _uuid(target) or not _uuid(other) or target==other or keeper not in (None,target)
                        or not snap.get('confirmationPresent') or not snap.get('removingPresent')
                        or identities['keeping']['uuid']!=target or identities['removing']['uuid']!=other):
                    return None
                if admin_id is not None and admin_id != str(snap['keepingAdminId']):
                    return None
                keeper,admin_id = target,str(snap['keepingAdminId'])
                previous = other,view['controls']['submit']
                success_before = snap.get('successVisible') is not False
                warning = other if login_warning(view.get('warningText')) else None
            elif (pending and snap.get('keepingUuid')==keeper and str(snap.get('keepingAdminId'))==admin_id
                    and (view.get('state')=='verified' and view.get('evidence')=='merge-success-toast'
                         or snap.get('removingPresent') is False and snap.get('confirmationPresent') is False)):
                verified.add(pending)
                pending = None
    if not keeper or not submitted and not warning:
        return None
    result = {'verified':len(verified),'submitted':len(submitted),'login_warning':bool(warning),
              'sole_phone_match':False}
    if warning in editors and keeper in editors:
        other = editors[warning]
        phone = _only_number(other)
        primary = _phone(editors[keeper]['primaryPhoneNumber']['number']['value'])
        name = str(other.get('firstName') or '').strip()
        answers = [line for t in stopped['turns'] for line in t['request'].splitlines()]
        wrong = (name and sum(str(c.get('firstName') or '').casefold()==name.casefold() for c in editors.values())==1
                 and any(re.search(r'\b'+re.escape(name)+r'\b',line,re.I)
                         and re.search(r'\bdifferent person\b.*\bincorrectly attached\b',line,re.I) for line in answers))
        result['sole_phone_match'] = bool(wrong and phone and phone==primary
            and phone[1:] in re.sub(r'\D','',stopped['turns'][0]['request']))
        if review is not None and result['sole_phone_match'] and verified==submitted and warning not in submitted:
            review.bind(editors[keeper],other,phone,stopped)
    return result


def read(thread, rows, plan, stopped, project, *, root=None, review=None):
    if not rows or not stopped or not plan or not plan.get('request_id'):
        return None
    def project_events(events):
        return summarize(_observations(events,thread,rows,plan,stopped),stopped,review)
    return archive_projection(thread, project, project_events, root=root)


def project(history, workflows, row, workspace, *, review=None):
    """Read a single frozen plan, without annotating the persisted conversation."""
    data = row.get('data') or {}
    flow = data.get('workflow_id')
    state = data.get('workflow') or {}
    if (not flow or row.get('route')!='xa-quick-slack' or row.get('state')!='finished'
            or not state.get('workflow_ticket') or state.get('ticket_fields_ready') is not False
            or not row.get('origin_workflow_id') or state.get('posted_note')):
        return data
    with history.lock:
        members = sorted((r for r in history.items.values() if r.get('route')=='xa-quick-slack'
                          and (r.get('data') or {}).get('workflow_id')==flow
                          and r['createdAt']<=row['createdAt']),key=lambda r:r['createdAt'])
        if (not members or members[-1]['id']!=row['id'] or members[-1]['updatedAt']!=row['updatedAt']
                or any(r.get('origin_workflow_id')!=row['origin_workflow_id'] for r in members)
                or not blocked_flow(members,flow)):
            return data
        restricted = {**data,'workflow':{**state,'login_review':True}}
        claims = [r for r in members if r.get('mergeTicket')]
        stopped = members[0].get('stoppedCallContext')
        if (len(claims)!=1 or not stopped or not stopped.get('source')
                or stopped['source']!=members[0].get('workflowSwitch')):
            return restricted
        original = claims[0]
        attempts = [r for r in members if (r.get('ticketRecovery') or {}).get('step')=='continue_merge']
        if (not attempts or any(r['ticketRecovery'].get('original_request_id')!=original['id']
                or r.get('state')!='finished' or r.get('workflowId')!=flow for r in attempts)):
            return restricted
    with workflows.lock:
        item = workflows.items.get(flow) or {}
        plan = item.get('ticket_preparation') or {}
        thread = item.get('session_id')
        if (item.get('running') or plan.get('request_id')!=original['id']
                or plan.get('channel')!=state.get('ticket_destination')
                or plan.get('channel_id')!=state.get('ticket_channel_id')
                or not plan.get('details') or plan['details']!=original['mergeTicket'].get('details')):
            return restricted
    summary = read(thread,attempts,plan,stopped,workspace,review=review)
    if summary and summary.get('login_warning'):
        restricted['merge_progress'] = dict(summary,request_id=row['id'],workflow_id=flow,
                                             version=1,updated_at=row['updatedAt'])
    return restricted


class SeparateContactReview:
    """One turn's read-only corroboration of an independently corrected association.

    No writes or contact payloads leave this object. Neither model text nor
    a missing profile can settle the two distinct customer records.
    """
    def __init__(self):
        self.expected = {}
        self.matches = set()
        self.conflict = False

    def bind(self,keeper,other,phone,stopped):
        def identity(customer):
            email = _email(customer['primaryEmail']['address']['value'])
            return (customer['firstName'],customer['lastName'],email)
        selected,independent = identity(keeper),identity(other)
        if (not all(selected) or not all(independent) or selected[2]==independent[2]
                or not any(selected[2] in turn['request'].lower() for turn in stopped['turns'])):
            return
        self.expected={keeper['uuid']:selected,other['uuid']:independent}
        self.keeper,self.phone = keeper['uuid'],phone

    def observe(self,event):
        item = event.get('item') or {}
        if (not self.expected or event.get('type')!='item.completed' or item.get('type')!='mcp_tool_call'
                or item.get('server')!='browser-mcp' or item.get('tool')!='browser_execute_script'):
            return
        try:
            view = _result(item).get('result')
            if not isinstance(view,dict) or view.get('state')!='editor-open':
                return
            saved = view['saved']
            customer = saved['customer']
            uid = customer['uuid']
            if uid not in self.expected:
                return
            full = saved.get('persisted') is True and saved.get('contactsComplete') is True
            identity = (customer['firstName'],customer['lastName'],_email(customer['primaryEmail']['address']['value']))
            primary = customer['primaryPhoneNumber']
            phones = [_phone(p['number']['value']) for p in ([primary] if primary is not None else []) + customer['otherPhoneNumbers']]
            correct = (phones==[self.phone] and customer['otherEmails']==[] if uid==self.keeper
                       else self.phone not in phones and '' not in phones)
            if not full or not correct or identity!=self.expected[uid]:
                self.conflict=True
            else:
                self.matches.add(uid)
        except (KeyError,TypeError,AttributeError,ValueError):
            self.conflict=True

    def verified(self):
        return not self.conflict and len(self.expected)==2 and self.matches==set(self.expected)
