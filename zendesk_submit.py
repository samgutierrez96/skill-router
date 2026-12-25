"""Exact-payload approvals for disposition/assignment/status and ticket comments.

Transport only: Zendesk owns form/field/status options; owning workflow sources
own reply wording. No model calls, arbitrary recipients, form changes or retries
of ambiguous writes. Only explicit 429 rejections may be retried by transport.
Shares the legacy note journal so uncertain attempts block cross-version replay.
SMS uses direct Zendesk API transport, never MCP update_ticket.
"""
import copy
from concurrent.futures import ThreadPoolExecutor
import json
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import quote

from zendesk_attachments import AttachmentStore, ids as attachment_ids, metadata as attachment_metadata, text_body
import zendesk_assignment
import zendesk_sms
from reply_intent import reply_intent
from zendesk_transport import open_response, RateLimited, WriteApprovalExpired

from zendesk_notes import NoteAPI, NoteActions, NoteConflict, NoteUnconfirmed, NoRedirect, HOST, digest, note_body
from zendesk_review import ticket_id, ReviewUnavailable, ReviewSignInRequired

KINDS = {'internal_note','email_reply','sms_reply','fields_only'}
STATUSES = {'unchanged','open','pending','solved'}
SUPPORTED = {'tagger','multiselect','text','textarea','regexp','integer','decimal','date','checkbox'}
SYSTEM = {'subject','description','status','custom_status','priority','tickettype','assignee','group'}
_schemas, _schema_lock = {}, threading.Lock()


def same_value(field,a,b):
    return set(a)==set(b) if field.get('type')=='multiselect' and isinstance(a,list) and isinstance(b,list) else a==b


def audit_plan_matches(row,audit):
    """Prove the approved changes at their audit, not at a later ticket state.

    A new inbound message may reopen a successfully solved ticket. Conversely,
    today's matching status cannot prove what this particular update did.
    """
    plan=row['plan'];before=row['context']['ticket']
    fields={str(v['id']):v.get('value') for v in before.get('custom_fields',[])}
    catalog={str(f['id']):f for f in row['context']['schema']['fields']}
    expected=[]
    if plan['status']!='unchanged':expected.append(('status',plan['status'],before.get('status'),{}))
    if plan['custom_status_id'] is not None:expected.append(('custom_status_id',plan['custom_status_id'],before.get('custom_status_id'),{'type':'id'}))
    for key in ('group_id','assignee_id'):
        if plan.get('assignment'):expected.append((key,plan['assignment'][key],before.get(key),{'type':'id'}))
    for item in plan['fields']:
        key=str(item['id']);expected.append((key,item['value'],fields.get(key),catalog[key]))
    for key,value,previous,field in expected:
        events=[event for event in audit.get('events',[]) if event.get('type') in {'Change','Create'} and str(event.get('field_name'))==key]
        actual=events[-1].get('value') if events else previous
        # Zendesk encodes system IDs as strings in audit Change events.
        if field.get('type')=='id':
            if type(actual) is int and actual>0:actual=str(actual)
            if type(value) is int and value>0:value=str(value)
        if not same_value(field,actual,value):return False
    return True


def choices(value):
    if not isinstance(value,dict) or set(value)-{'mode','body','status','custom_status_id','fields','attachment_ids','assignment','sms_provider','merged_sms'} or not {'mode','body','status','custom_status_id','fields'}<=set(value):
        raise ReviewUnavailable('Review the message, disposition and status together.')
    result=copy.deepcopy(value)
    if 'merged_sms' in result:
        proof=result['merged_sms']
        if (result['mode']!='sms_reply' or not isinstance(proof,dict)
                or set(proof)!={'incoming_id','merged_author_id','requester_id'}
                or any(type(v) is not int or v<=0 for v in proof.values())):
            raise ReviewUnavailable('Review the original message and current SMS requester together.')
    if result.get('mode')=='sms_reply':
        if not isinstance(result.get('sms_provider'),str) or result['sms_provider'] not in zendesk_sms.PROVIDERS:
            raise ReviewUnavailable('Choose the verified SMS provider before reviewing this reply.')
    elif 'sms_provider' in result:
        raise ReviewUnavailable('An SMS provider can only accompany an SMS reply.')
    if result.get('mode')=='sms_reply' and isinstance(result.get('body'),str) and len(result['body'])>1600:
        raise ReviewUnavailable('Keep the SMS reply within 1,600 characters.')
    if result.get('mode')=='sms_reply' and isinstance(result.get('body'),str) and any(v in result['body'] for v in ('{{','{%')):
        raise ReviewUnavailable('SMS must be literal plain text, without template instructions.')
    if 'assignment' in result:zendesk_assignment.validate_choice(result['assignment'])
    if result['mode'] not in KINDS or result['status'] not in STATUSES:
        raise ReviewUnavailable('Unsupported submission or status.')
    selected=attachment_ids(result.get('attachment_ids',[]))
    if selected and result['mode'] not in {'email_reply','sms_reply'}:
        raise ReviewUnavailable('Attachments require a customer email or text reply. Remove them before choosing another action.')
    if result['mode']=='fields_only':
        if result['body']!='':raise ReviewUnavailable('Status/disposition-only submission cannot include a message.')
    else:result['body']=note_body(result['body'])
    if result['mode'] in {'email_reply','sms_reply'} and reply_intent(result['body'])['kind']!='customer_reply':
        raise ReviewUnavailable('This draft holds or recommends no customer reply, or contains an operator-only placeholder. Choose internal-note or status/disposition-only submission.')
    status_id=result['custom_status_id']
    if status_id is not None and (type(status_id) is not int or status_id<=0):
        raise ReviewUnavailable('Choose a verified Zendesk status.')
    fields=result['fields']
    if not isinstance(fields,dict) or len(fields)>80 or any(not isinstance(key,str) or not re.fullmatch('[1-9][0-9]{0,19}',key) for key in fields):
        raise ReviewUnavailable('Invalid disposition/required-field selection.')
    return result


def effective_fields(schema,ticket,selection):
    """Resolve conditional visibility and requiredness from the actual form."""
    status=selection['status'] if selection['status']!='unchanged' else ticket['status']
    custom_status=selection['custom_status_id'] or ticket.get('custom_status_id')
    values={str(item['id']):item.get('value') for item in ticket.get('custom_fields',[]) if isinstance(item,dict) and 'id' in item}
    values.update(selection['fields'])
    fields={str(field['id']):field for field in schema['fields']}
    conditions=schema['conditions']
    children={str(child['id']) for condition in conditions for child in condition.get('child_fields',[])}
    visible=set(fields)-children
    required=set()
    for key in visible:
        if fields[key].get('required') and status=='solved':required.add(key)
    def parent_value(condition):
        field=fields.get(str(condition.get('parent_field_id')), {})
        typ=field.get('type')
        if typ=='status':return status
        if typ=='custom_status':return custom_status
        if typ=='tickettype':return ticket.get('type')
        if typ=='priority':return ticket.get('priority')
        return values.get(str(condition.get('parent_field_id')))
    def required_now(child):
        if child.get('is_required') is not True:return False
        rule=child.get('required_on_statuses')
        if not isinstance(rule,dict):raise ReviewUnavailable('A required-field condition could not be verified. Use Zendesk for this ticket.')
        typ=rule.get('type')
        if typ=='NO_STATUSES':return False
        if typ=='ALL_STATUSES':return True
        if typ=='SOME_STATUSES':return status in rule.get('statuses',[]) or custom_status in rule.get('custom_statuses',[])
        raise ReviewUnavailable('Unknown required-field condition. Use Zendesk for this ticket.')
    for _ in range(len(fields)+1):
        before=set(visible)
        for condition in conditions:
            if str(condition.get('parent_field_id')) not in visible:continue
            value=parent_value(condition); expected=condition.get('value')
            matched=expected in value if isinstance(value,list) else value==expected
            if not matched:continue
            for child in condition.get('child_fields',[]):
                key=str(child['id'])
                if key not in fields:raise ReviewUnavailable('The ticket form references an unavailable field.')
                visible.add(key)
                if required_now(child):required.add(key)
        if before==visible:break
    # Point of contact must be chosen before Router review, even when keeping
    # the ticket open. Other requiredness still comes from the active form.
    for key in visible:
        field=fields[key]
        if field.get('editable') and re.search(r'\bdisposition(?:\s+point\s+of)?\s+contact\b',field.get('title',''),re.I):required.add(key)
    return values,visible,required


def submission_plan(context,selection):
    schema,ticket=context['schema'],context['ticket']
    assignment=zendesk_assignment.plan(context,selection)
    status=selection['status']
    status_id=selection['custom_status_id']
    if status=='unchanged' and status_id is not None:
        raise ReviewUnavailable('An unchanged status cannot select a different custom status.')
    if status!='unchanged' and schema['statuses']:
        if not any(s['id']==status_id and s['status_category']==status and s.get('active') for s in schema['statuses']):
            raise ReviewUnavailable('Choose an active Zendesk status matching the requested category.')
    elif status_id is not None:raise ReviewUnavailable('Custom status was not verified.')
    values,visible,required=effective_fields(schema,ticket,selection)
    catalog={str(f['id']):f for f in schema['fields']}
    current={str(v['id']):v.get('value') for v in ticket.get('custom_fields',[]) if isinstance(v,dict) and 'id' in v}
    changes=[];labels=[]
    for key,value in selection['fields'].items():
        field=catalog.get(key)
        if not field or key not in visible or not field['editable']:
            raise ReviewUnavailable('A selected field is unavailable on the current form/branch.')
        typ=field['type'];options={o['value']:o['name'] for o in field.get('options',[])}
        if typ=='tagger' and value not in options:raise ReviewUnavailable('Choose an actual Zendesk dropdown option.')
        if typ=='multiselect' and (not isinstance(value,list) or any(v not in options for v in value) or len(set(value))!=len(value)):
            raise ReviewUnavailable('Choose actual Zendesk multi-select options.')
        if typ=='checkbox' and type(value) is not bool:raise ReviewUnavailable('Invalid checkbox selection.')
        if typ in {'text','textarea','regexp','date','integer','decimal'} and (not isinstance(value,str) or len(value)>2000):
            raise ReviewUnavailable('Invalid field value.')
        if typ=='integer' and not re.fullmatch(r'-?[0-9]+',value):raise ReviewUnavailable('A required field needs an integer.')
        if typ=='decimal' and not re.fullmatch(r'-?[0-9]+(?:\.[0-9]+)?',value):raise ReviewUnavailable('A required field needs a number.')
        if typ=='date' and not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}',value):raise ReviewUnavailable('A required field needs a date.')
        if not same_value(field,value,current.get(key)):
            changes.append({'id':int(key),'value':value})
            label=', '.join(options.get(v,str(v)) for v in value) if isinstance(value,list) else options.get(value,str(value))
            labels.append({'field':field['title'],'value':label})
    for key in required:
        field=catalog[key]
        if field['system']:
            typ=field['type']
            system_key={'assignee':'assignee_id','group':'group_id','tickettype':'type','date':'due_at'}.get(typ,typ)
            value=(assignment or {}).get(system_key,ticket.get(system_key))
            if typ=='date' and ticket.get('type')!='task':continue
            if typ in {'description','subject'}:continue  # Message/subject remains validated by Zendesk.
        else:value=values.get(key)
        if value is None or isinstance(value,str) and not value.strip() or value==[] or value is False:
            raise ReviewUnavailable(f"Complete required field: {field['title']}."[:200])
    if selection['mode']=='email_reply' and not context['email']['allowed']:
        raise ReviewUnavailable(context['email']['reason'])
    if selection['mode']=='sms_reply':
        route=context.get('sms',{})
        if not route.get('allowed'):raise ReviewUnavailable(route.get('reason','SMS delivery is not configured.'))
        if route.get('merged_author_id') or 'merged_sms' in selection:
            expected={key:route.get(key) for key in ('incoming_id','merged_author_id','requester_id')}
            if selection.get('merged_sms')!=expected:
                raise ReviewUnavailable('The original SMS or merged requester changed. Refresh the ticket and review the draft again.')
        if selection['sms_provider']!=route.get('route','zendesk_text'):
            raise ReviewUnavailable('The SMS provider changed. Reload the ticket details and review again.')
    status_changed=(status!='unchanged' and (status!=ticket['status'] or status_id is not None and status_id!=ticket.get('custom_status_id')))
    if selection['mode']=='fields_only' and not changes and not status_changed and not assignment:
        raise ReviewUnavailable('Choose a disposition, assignment or status change; no message will be posted.')
    reviewed=[]
    for key in visible:
        field=catalog[key];value=values.get(key)
        if field['system'] or not field['editable'] or value is None or value=='' or value==[]:continue
        options={o['value']:o['name'] for o in field.get('options',[])}
        if key in required and field['type']=='tagger' and value not in options:raise ReviewUnavailable('Re-select a current required dropdown option.')
        label=', '.join(options.get(v,str(v)) for v in value) if isinstance(value,list) else options.get(value,str(value))
        reviewed.append({'field':field['title'],'value':label})
    reviewed.sort(key=lambda v:v['field'])
    return {'fields':changes,'field_labels':labels,'review_fields':reviewed,'status':status,'custom_status_id':status_id,
            **({'assignment':assignment} if assignment else {})}


class SubmitAPI(NoteAPI):
    def _request(self,method,path,payload=None):
        if method=='GET':
            allowed=re.fullmatch(r'/api/v2/(?:ticket_fields\.json\?per_page=100&page=[1-5]|(?:groups|group_memberships/assignable)\.json\?per_page=100&page=(?:[1-9]|1[0-9]|20)|ticket_forms/[1-9][0-9]*\.json|custom_statuses\.json|tickets/[1-9][0-9]*/comments\.json\?sort_order=desc&per_page=20|users/show_many\.json\?ids=[0-9,]+)',path)
            allowed=allowed or re.fullmatch(r'/api/v2/(?:triggers/[1-9][0-9]*\.json|users/[1-9][0-9]*/identities\.json)',path)
            allowed=allowed or re.fullmatch(r'/api/v2/triggers/search\.json\?query=[a-f0-9]{32}&per_page=10',path)
            allowed=allowed or path==f'/api/v2/webhooks/{zendesk_sms.WEBHOOK_ID}'
            if not allowed:
                data=super()._request(method,path,payload)
                if re.fullmatch('/api/v2/tickets/[0-9]+.json',path):self.raw_ticket=data.get('ticket',{})
                if path=='/api/v2/users/me.json':self.actor_metadata=data.get('user',{})
                # Looking up a retired comment author must not replace the recipient.
                if path==f"/api/v2/users/{getattr(self,'raw_ticket',{}).get('requester_id')}.json":
                    self.requester_metadata=data.get('user',{})
                return data
            if payload is not None:raise ReviewUnavailable('Read requests cannot contain updates.')
        elif method=='PUT' and re.fullmatch(r'/api/v2/tickets/[1-9][0-9]*\.json',path):
            ticket=payload.get('ticket',{}) if isinstance(payload,dict) else {}
            if (set(payload)!={'ticket'} or not {'safe_update','updated_stamp','metadata'}<=set(ticket)
                or set(ticket)-{'safe_update','updated_stamp','metadata','comment','status','custom_status_id','custom_fields','group_id','assignee_id','tags'}
                or ticket['safe_update'] is not True or set(ticket['metadata'])!={'skill_router_submission_action'}):
                raise ReviewUnavailable('Only a reviewed collision-protected ticket submission is supported.')
            if 'tags' in ticket:
                action=ticket['metadata']['skill_router_submission_action']
                tag=zendesk_sms.action_tag({'id':action})
                current=getattr(self,'raw_ticket',{}).get('tags')
                if (not isinstance(current,list) or not isinstance(ticket['tags'],list)
                    or sorted(ticket['tags'])!=sorted(set(current+[tag])) or not ticket.get('comment',{}).get('public')):
                    raise ReviewUnavailable('SMS tags must preserve all current ticket tags and add only this reviewed action.')
            if 'group_id' in ticket or 'assignee_id' in ticket:
                zendesk_assignment.validate_choice({key:ticket.get(key) for key in ('group_id','assignee_id')})
                if not {'group_id','assignee_id'}<=set(ticket):raise ReviewUnavailable('Review group and assignee together.')
            comment=ticket.get('comment')
            if comment is not None and (not isinstance(comment,dict) or not {'body','public','author_id'}<=set(comment) or set(comment)-{'body','public','author_id','uploads'} or type(comment['public']) is not bool):
                raise ReviewUnavailable('Invalid reviewed comment.')
            if comment is not None and 'uploads' in comment and (comment['public'] is not True or not isinstance(comment['uploads'],list) or not 1<=len(comment['uploads'])<=5 or any(not isinstance(t,str) or not re.fullmatch('[A-Za-z0-9_-]{1,256}',t) for t in comment['uploads'])):
                raise ReviewUnavailable('Invalid reviewed attachment uploads.')
            if 'status' in ticket and ticket['status'] not in {'open','pending','solved'}:raise ReviewUnavailable('Unsupported status.')
        else:raise ReviewUnavailable('Unsupported submission operation.')
        request=urllib.request.Request(HOST+path,headers=self.headers,method=method,
            data=json.dumps(payload).encode() if payload is not None else None)
        try:
            return open_response(self,request)
        except urllib.error.HTTPError as exc:
            if exc.code==409:raise NoteConflict('The ticket changed. Review again.') from None
            if exc.code in {401,403}:raise ReviewSignInRequired('Zendesk requires sign-in or does not permit this action.') from None
            raise ReviewUnavailable('Zendesk did not confirm the result. Verify before any further action.') from None
        except (RateLimited,WriteApprovalExpired):raise
        except (OSError,ValueError):raise ReviewUnavailable('Zendesk disconnected. Verify the saved attempt; do not resend.') from None

    def _catalog_read(self,path):
        """One independent GET with the same auth snapshot and pacing budget.

        Catalog workers never share an urllib opener or mutable ticket/identity
        metadata. The narrow path guard cannot be used to preflight a write.
        """
        if not re.fullmatch(r'/api/v2/(?:ticket_forms/[1-9][0-9]*\.json|ticket_fields\.json\?per_page=100&page=[1-5]|custom_statuses\.json)',path):
            raise ReviewUnavailable('Unsupported read-only form preparation.')
        reader=copy.copy(self)
        reader.parallel_read=True
        for name in ('raw_ticket','actor_metadata','requester_metadata','_sms_connection'):
            reader.__dict__.pop(name,None)
        if hasattr(self,'headers'):reader.headers=dict(self.headers)
        if hasattr(self,'opener'):reader.opener=urllib.request.build_opener(NoRedirect())
        return reader._request('GET',path)

    def _schema_data(self,form_id):
        # All three roots are known after this ticket's form ID is verified.
        # Only pagination depends on its preceding response. Join every worker
        # before returning or raising; no reads outlive this operation.
        with ThreadPoolExecutor(max_workers=3,thread_name_prefix='zendesk-catalog') as pool:
            form_read=pool.submit(self._catalog_read,f'/api/v2/ticket_forms/{form_id}.json')
            fields_read=pool.submit(self._catalog_read,'/api/v2/ticket_fields.json?per_page=100&page=1')
            statuses_read=pool.submit(self._catalog_read,'/api/v2/custom_statuses.json')
            form=form_read.result().get('ticket_form',{})
            if form.get('id')!=form_id or form.get('active') is not True:raise ReviewUnavailable('The active ticket form is unavailable.')
            fields=[]
            for page in range(1,6):
                data=fields_read.result() if page==1 else self._catalog_read(f'/api/v2/ticket_fields.json?per_page=100&page={page}')
                if not isinstance(data.get('ticket_fields'),list):raise ReviewUnavailable('Field options could not be read.')
                fields.extend(data['ticket_fields'])
                if not data.get('next_page'):break
            else:raise ReviewUnavailable('Field catalog was incomplete. Use Zendesk for this ticket.')
            return form,fields,statuses_read.result().get('custom_statuses')

    def schema(self,form_id,force=False):
        if type(form_id) is not int or form_id<=0:raise ReviewUnavailable('Ticket form could not be verified.')
        key=(self.session_hash,form_id)
        with _schema_lock:
            cached=_schemas.get(key)
            if not force and cached and time.monotonic()-cached[0]<60:return copy.deepcopy(cached[1])
        form,fields,raw=self._schema_data(form_id)
        ids=set(form.get('ticket_field_ids',[]));conditions=copy.deepcopy(form.get('agent_conditions',[]))
        if not isinstance(conditions,list):raise ReviewUnavailable('Form conditions are unavailable.')
        catalog={f['id']:f for f in fields}
        if ids-set(catalog):raise ReviewUnavailable('Some form fields could not be read; submission is blocked.')
        inactive={ident for ident,field in catalog.items() if field.get('active') is False}
        for condition in conditions:
            if condition.get('parent_field_id') not in ids|inactive:
                raise ReviewUnavailable('A form condition references an unavailable parent field.')
            if any(child.get('id') not in ids|inactive for child in condition.get('child_fields',[])):
                raise ReviewUnavailable('A form condition references an unavailable child field.')
            condition['child_fields']=[child for child in condition.get('child_fields',[]) if child.get('id') not in inactive]
        ids-=inactive  # Explicitly inactive Zendesk fields are not displayed or required.
        related={c.get('parent_field_id') for c in conditions}|{v.get('id') for c in conditions for v in c.get('child_fields',[])}
        normalized=[]
        for f in fields:
            if f.get('id') not in ids or f.get('active') is not True:continue
            system=f.get('type') in SYSTEM or f.get('removable') is False
            editable=not system and f.get('agent_can_edit') is not False and f.get('type') in SUPPORTED and ('disposition' in f.get('title','').lower() or f.get('required') or f['id'] in related)
            normalized.append({'id':f['id'],'title':f.get('title','Field'),'type':f.get('type'),
                'required':f.get('required') is True,'system':system,'editable':bool(editable),
                'options':[{'name':o['name'],'value':o['value']} for o in f.get('custom_field_options',[])]})
        if set(f['id'] for f in normalized)!=ids:raise ReviewUnavailable('Some active form fields were unavailable; submission is blocked.')
        if not isinstance(raw,list):raise ReviewUnavailable('Zendesk status options could not be verified.')
        statuses=[{k:s.get(k) for k in ('id','agent_label','status_category','active')} for s in raw if s.get('active')]
        value={'form_id':form_id,'form_name':form.get('name'),'fields':normalized,'conditions':conditions,'statuses':statuses}
        with _schema_lock:
            if len(_schemas)>20:_schemas.clear()
            _schemas[key]=(time.monotonic(),copy.deepcopy(value))
        return value

    def context(self,number,force_schema=False,include_delivery=True):
        basic=super().context(number);ticket=copy.deepcopy(self.raw_ticket)
        if not include_delivery:
            schema=self.schema(ticket.get('ticket_form_id'),force_schema)
            # Disposition is independent of outbound provider availability.
            # This context cannot authorize a reply; prepare/send still fetch
            # the full fresh route for either customer-reply mode.
            email={'allowed':False,'deferred':True,'reason':'Customer delivery checks are loading separately.','to':[],'cc':[],'followers':[]}
            basic.update(ticket=ticket,schema=schema,email=email,
                sms={'allowed':False,'applicable':zendesk_sms.is_sms_ticket(ticket),'deferred':True,
                     'reason':'SMS delivery checks are loading separately.'},incoming_id=None)
            basic['fingerprint']=digest({'base':basic['fingerprint'],'ticket':ticket,'schema':schema,'delivery':'not_requested'})
            return basic
        # Start read-only catalog preparation before checking delivery, instead
        # of making recipients/SMS wait for the whole catalog. Both branches
        # use this operation's freshly verified ticket/requester, never a saved
        # approval. Final submit still forces a fresh schema and compares the
        # complete context/plan before the existing collision-protected write.
        with ThreadPoolExecutor(max_workers=1,thread_name_prefix='zendesk-prepare') as pool:
            schema_read=pool.submit(self.schema,ticket.get('ticket_form_id'),force_schema)
            email,sms,incoming_id=self._delivery_context(number,basic,ticket)
            schema=schema_read.result()
        basic.update(ticket=ticket,schema=schema,email=email,sms=sms,incoming_id=incoming_id)
        basic['fingerprint']=digest({'base':basic['fingerprint'],'fields':{str(v['id']):v.get('value') for v in ticket.get('custom_fields',[])},
            'form_id':ticket.get('ticket_form_id'),'custom_status_id':ticket.get('custom_status_id'),
            'type':ticket.get('type'),'schema':schema,'email':email,'sms':sms,'incoming_id':incoming_id})
        return basic

    def _delivery_context(self,number,basic,ticket):
        email={'allowed':False,'reason':'A current email delivery thread could not be verified. Use an internal note/status-only submission or Zendesk.','to':[],'cc':[],'followers':[]}
        incoming_id=None;active_users=set()
        comments=[];native_sms=zendesk_sms.is_sms_ticket(ticket)
        if native_sms:
            comments=self._request('GET',f'/api/v2/tickets/{number}/comments.json?sort_order=desc&per_page=20').get('comments',[])
        cc=ticket.get('email_cc_ids');followers=ticket.get('follower_ids');collaborators=ticket.get('collaborator_ids')
        recipient_users={basic['requester']['id']:basic['requester']}
        if not native_sms and isinstance(cc,list) and isinstance(followers,list) and isinstance(collaborators,list):
            ids=set(cc+followers+collaborators)
            if all(type(v) is int and v>0 for v in ids) and len(ids)<=100:
                if ids:
                    data=self._request('GET','/api/v2/users/show_many.json?ids='+','.join(str(v) for v in sorted(ids)))
                    for user in data.get('users',[]):
                        recipient_users[user['id']]={k:user.get(k) for k in ('id','name','email')}
                        if user.get('active') is True and user.get('suspended') is not True:active_users.add(user['id'])
                comments=self._request('GET',f'/api/v2/tickets/{number}/comments.json?sort_order=desc&per_page=20').get('comments',[])
                inbound=next((c for c in comments if c.get('public') is True and c.get('author_id') not in {basic['actor']['id']} and c.get('author_id') in ({basic['requester']['id']}|set(cc))),None)
                via=inbound.get('via',{}) if inbound else {}
                sender=via.get('source',{}).get('from',{}).get('address','')
                requester_email=basic['requester'].get('email','')
                recipients_known=(ids<=set(recipient_users) and set(collaborators)<=set(cc+followers)
                    and all(isinstance(recipient_users[v].get('email'),str) and recipient_users[v]['email'] for v in ids))
                incoming_id=inbound.get('id') if inbound else None
                allowed=(via.get('channel')=='email' and type(incoming_id) is int and incoming_id>0 and isinstance(sender,str) and isinstance(requester_email,str)
                    and bool(requester_email) and sender.casefold()==requester_email.casefold() and recipients_known and ids<=active_users
                    and self.requester_metadata.get('active') is True and self.requester_metadata.get('suspended') is not True)
                email.update(allowed=bool(allowed),to=[basic['requester']],cc=[recipient_users[v] for v in cc if v in recipient_users],
                    followers=[recipient_users[v] for v in followers if v in recipient_users])
        # Reuse the bounded comment read; no extra read for email-only tickets.
        sms=zendesk_sms.context(self,ticket,self.requester_metadata,comments)
        if sms.get('allowed'):incoming_id=sms['incoming_id']
        return email,sms,incoming_id

    def upload_attachment(self, item):
        # Binary POST to one fixed host, using the existing non-redirecting session.
        headers={**self.headers,'Content-Type':item['content_type']}
        request=urllib.request.Request(HOST+'/api/v2/uploads.json?filename='+quote(item['name'],safe=''),
            data=item['data'],headers=headers,method='POST')
        try:
            upload=open_response(self,request,timeout=30,limit=1_000_000)['upload']
            attachment=upload['attachment'];token=upload['token']
            if (not isinstance(token,str) or not re.fullmatch('[A-Za-z0-9_-]{1,256}',token) or
                type(attachment.get('id')) is not int or attachment['id']<=0 or
                attachment.get('file_name')!=item['name'] or attachment.get('size')!=item['size'] or
                attachment.get('malware_scan_result') in {'malware_found','failed_to_scan'}):
                raise ValueError()
            result = {'token':token,'id':attachment['id'],'name':item['name'],'size':item['size']}
            if attachment.get('content_url'):
                result['content_url'] = attachment['content_url']
            return result
        except Exception:
            raise ReviewUnavailable('Attachment upload was not confirmed. Check the saved attempt in Zendesk; no automatic resend was made.') from None

    def put_submission(self,row):
        selection,plan=row['selection'],row['plan']
        value={'safe_update':True,'updated_stamp':row['context']['stamp'],
            'metadata':{'skill_router_submission_action':row['id']}}
        body = row['body'] if plan.get('text_file_links') else selection['body']
        if selection['mode']!='fields_only':value['comment']={'body':body,'public':selection['mode'] in {'email_reply','sms_reply'},'author_id':row['context']['actor']['id']}
        if selection['mode']=='sms_reply' and row['context'].get('sms',{}).get('route')=='opendoor_webhook':
            value['tags']=sorted(set(row['context']['ticket']['tags']+[zendesk_sms.action_tag(row)]))
        if row.get('uploads'):value['comment']['uploads']=[v['token'] for v in row['uploads']]
        if plan['status']!='unchanged':value['status']=plan['status']
        if plan['custom_status_id'] is not None:value['custom_status_id']=plan['custom_status_id']
        if plan['fields']:value['custom_fields']=plan['fields']
        if plan.get('assignment'):value.update({key:plan['assignment'][key] for key in ('group_id','assignee_id')})
        api=zendesk_sms.sms_connection.ticket_transport(self,row) if selection['mode']=='sms_reply' else self
        return api._request('PUT',f"/api/v2/tickets/{row['ticket_id']}.json",{'ticket':value})


class TicketActions(NoteActions):
    private_note_check=None
    def __init__(self,path,api_factory=SubmitAPI):super().__init__(path,api_factory)

    def attachment_plan(self, api, number, selection, context, plan, action_id=None):
        records, uploads = [], []
        body = selection['body']
        if selection.get('attachment_ids'):
            store = AttachmentStore(self)
            with store.connect() as db:
                records = store.records(db, number, selection['attachment_ids'], api.session_hash, action_id)
                plan['attachments'] = attachment_metadata(records)
                if selection['mode'] == 'sms_reply':
                    uploads = store.text_uploads(db, records, context)
                    body = text_body(body, uploads)
                    plan['text_file_links'] = [item['content_url'] for item in uploads]
        return records, uploads, body

    @staticmethod
    def _public(row):
        result=NoteActions._public(row)
        if row.get('private_note_binding'):result['private_merge_id']=row['private_note_binding']['merge_id']
        result.update(mode=row.get('selection',{}).get('mode','internal_note'),
            selection=row.get('selection'),plan=row.get('plan'),delivery_state=row.get('delivery_state'),
            public=row.get('selection',{}).get('mode') in {'email_reply','sms_reply'},status_change_requested=row.get('plan',{}).get('status','unchanged')!='unchanged')
        result['context']={k:v for k,v in row['context'].items() if k not in {'ticket','schema','assignment'}}
        result.update({key:row[key] for key in ('sms_trigger_id','sms_invocation_id','sms_cleanup_pending','failure_stage','ticket_update_attempted','current_ticket_status','ticket_update_verified') if key in row})
        return result

    def options(self,number,defer_delivery=False):
        api=self.api_factory()
        context=api.context(ticket_id(number),include_delivery=False) if defer_delivery else api.context(ticket_id(number))
        # The optional organization-wide directory must not hold disposition,
        # delivery or status controls hostage. Load it only when requested.
        context['assignment']={'available':False,'deferred':True,'groups':[],'users':[]}
        context['assignment']['current']={key:context['ticket'].get(key) for key in ('group_id','assignee_id')}
        # Restore durable outcomes alongside fresh options. A sent reply and a
        # solved ticket are different facts; neither is inferred from draft text.
        with self._connect() as db:
            rows=db.execute("SELECT data FROM actions WHERE ticket_id=? AND state IN ('confirmed','checking','submitting','unconfirmed','stale') ORDER BY created DESC LIMIT 100",(ticket_id(number),)).fetchall()
        return {'status':'finished','ticket_id':ticket_id(number),'delivery_deferred':defer_delivery,'disposition_autofill':True,'context':{k:v for k,v in context.items() if k not in {'ticket'}},
            'saved_actions':[self._public(json.loads(row['data'])) for row in rows],
            'values':{str(v['id']):v.get('value') for v in context['ticket'].get('custom_fields',[])},
            'system_values':{k:context['ticket'].get(k) for k in ('type','priority','custom_status_id','status','assignee_id','group_id','due_at')}}

    def delivery_options(self,number):
        number=ticket_id(number);context=self.api_factory().context(number)
        return {'status':'finished','ticket_id':number,'form_id':context['schema']['form_id'],
                'context':{key:context.get(key) for key in ('stamp','actor','requester','email','sms','incoming_id')}}

    def assignment_options(self,number):
        number=ticket_id(number)
        return {'status':'finished','ticket_id':number,
                'assignment':zendesk_assignment.catalog(self.api_factory())}

    def prepare(self,number,selection):
        number,selection=ticket_id(number),choices(selection)
        api=self.api_factory();context=api.context(number,include_delivery=False) if selection['mode'] in {'fields_only','internal_note'} else api.context(number)
        if 'assignment' in selection:context['assignment']=zendesk_assignment.catalog(api,selection['assignment'])
        binding=self.private_note_check(number,selection,context) if self.private_note_check else None
        if context['ticket_status'] in {'solved','closed'} and not (
                binding and context['ticket_status']=='solved' and selection['mode']=='internal_note'
                and selection['status']=='unchanged' and 'assignment' not in selection):
            # A stale form cannot prepare another action for a completed ticket.
            # Pending writes still need verification, even with a solved status.
            with self._connect() as db:
                pending=db.execute("SELECT id FROM actions WHERE ticket_id=? AND state IN ('checking','submitting','unconfirmed') LIMIT 1",(number,)).fetchone()
            if pending:raise NoteUnconfirmed('A previous attempt needs verification. No new submission was prepared.')
            return {'status':'finished','state':'resolved','ticket_id':number,'ticket_status':context['ticket_status']}
        plan=submission_plan(context,selection)
        _, _, body = self.attachment_plan(api, number, selection, context, plan)
        action_hash=digest({'selection':selection,'plan':plan})
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            prior=db.execute("SELECT data FROM actions WHERE ticket_id=? AND (state IN ('checking','submitting','unconfirmed') OR (body_hash=? AND state='confirmed')) ORDER BY created DESC LIMIT 1",(number,action_hash)).fetchone()
            if prior:
                row=json.loads(prior['data'])
                if row['state']!='confirmed':raise NoteUnconfirmed('A previous attempt needs verification. No new submission was prepared.')
                return self._public(row)
            if selection['mode']!='fields_only':
                completed=db.execute("SELECT data FROM actions WHERE ticket_id=? AND state='confirmed' ORDER BY created DESC LIMIT 100",(number,)).fetchall()
                for item in completed:
                    previous=json.loads(item['data']);old_mode=previous.get('selection',{}).get('mode','internal_note')
                    if (previous.get('selection',{}).get('body',previous['body'])==selection['body'] and old_mode==selection['mode']
                        and (old_mode=='internal_note' or previous['context'].get('incoming_id')==context.get('incoming_id'))):
                        raise ReviewUnavailable('This exact message/note is already confirmed. Choose disposition/status only instead of posting it again.')
            # Persist the selected names in the plan, not the whole staff directory.
            context.pop('assignment',None)
            row={'id':uuid.uuid4().hex,'kind':'submission-v1','ticket_id':number,'body':body,'body_hash':action_hash,
                'selection':selection,'plan':plan,'context':context,'session_hash':api.session_hash,'state':'ready','created':time.time()}
            if binding:row['private_note_binding']=binding
            db.execute('INSERT INTO actions VALUES (?,?,?,?,?,?)',(row['id'],number,action_hash,'ready',row['created'],json.dumps(row)))
        return self._public(row)

    def receipts(self,number):
        with self._connect() as db:
            rows=db.execute('SELECT data FROM actions WHERE ticket_id=? ORDER BY created DESC LIMIT 20',(ticket_id(number),)).fetchall()
        return {'status':'finished','actions':[self._public(json.loads(row['data'])) for row in rows]}

    def submit(self,ident,number,selection):
        number,selection=ticket_id(number),choices(selection)
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE');row=self._load(db,ident,number)
            if row.get('kind')!='submission-v1' or row['selection']!=selection:raise NoteConflict('Message, disposition or status changed. Review again.')
            if row['state']!='ready':return self._public(row)
            confirmed=db.execute("SELECT data FROM actions WHERE ticket_id=? AND body_hash=? AND state='confirmed' LIMIT 1",(number,row['body_hash'])).fetchone()
            if confirmed:return self._public(json.loads(confirmed['data']))
            pending=db.execute("SELECT id FROM actions WHERE ticket_id=? AND id<>? AND state IN ('checking','submitting','unconfirmed')",(number,ident)).fetchone()
            if pending:raise NoteUnconfirmed('Another attempt needs verification first.')
            row['state']='stale' if time.time()-row['created']>300 else 'checking';self._save(db,row)
        if row['state']=='stale':return self._public(row)
        try:
            api=self.api_factory()
            context=api.context(number,force_schema=True,include_delivery=False) if selection['mode'] in {'fields_only','internal_note'} else api.context(number,force_schema=True)
            if row.get('private_note_binding') and (not self.private_note_check or
                    self.private_note_check(number,selection,context,ident)!=row['private_note_binding']):
                return self._state(row,'stale')
            if 'assignment' in selection:context['assignment']=zendesk_assignment.catalog(api,selection['assignment'])
            plan=submission_plan(context,selection)
            records, text_uploads, body = self.attachment_plan(api, number, selection, context, plan, ident)
            if api.session_hash!=row['session_hash'] or context['fingerprint']!=row['context']['fingerprint'] or plan!=row['plan'] or body!=row['body']:
                return self._state(row,'stale')
            if records:
                with AttachmentStore(self).connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    records=AttachmentStore(self).records(db,number,selection['attachment_ids'],api.session_hash,ident)
                    for item in records:db.execute('UPDATE attachments SET action_id=? WHERE id=?',(ident,item['id']))
        except RateLimited as exc:return self._state(row,'stale',blocker=str(exc),retry_after=exc.retry_after)
        except Exception:return self._state(row,'stale')
        self._state(row,'submitting')
        api.write_not_after=row['created']+300
        failed=False
        try:
            row['uploads']=text_uploads
            self._state(row,'submitting')
            if selection['mode']=='sms_reply' and row['context'].get('sms',{}).get('route')=='opendoor_webhook':
                self._state(row,'submitting',sms_rule_state='creating')
                rule_id=zendesk_sms.create_rule(api,row,on_created=lambda ident:self._state(row,'submitting',sms_trigger_id=ident,sms_rule_state='verifying'))
                self._state(row,'submitting',sms_trigger_id=rule_id,sms_rule_state='created')
            for item in ([] if selection['mode']=='sms_reply' else records):
                row['uploads'].append(api.upload_attachment(item))
                self._state(row,'submitting')  # Save upload identity before the comment write.
            if row.get('sms_trigger_id'):
                self._state(row,'submitting',sms_put_started=True,sms_put_at=time.time(),ticket_update_attempted=True)
            submitted=api.put_submission(row)
        except RateLimited as exc:
            failed=True;self._state(row,'stale',blocker=str(exc),retry_after=exc.retry_after)
        except WriteApprovalExpired as exc:
            failed=True;self._state(row,'stale',blocker=str(exc))
        except NoteConflict:
            failed=True;self._state(row,'stale',blocker='The ticket changed. Refresh its details and review again.')
        except Exception as exc:
            failed=True
            if isinstance(exc,ReviewSignInRequired) and (row.get('private_note_binding') or {}).get('assigned_note'):
                self._state(row,'stale',blocker='Zendesk denied this private update or requires sign-in. Check your access. No retry was made.')
            elif row.get('sms_rule_state') and not row.get('sms_put_started'):
                self._state(row,'unconfirmed',failure_stage='sms_setup',ticket_update_attempted=False,
                    sms_cleanup_pending=True,
                    blocker='SMS setup could not be confirmed. The ticket update was never attempted. Verify the temporary SMS rule before reviewing another send.')
            else:self._state(row,'unconfirmed',blocker='Zendesk did not confirm the ticket update. Verify this attempt; do not submit again.')
        finally:
            if records:
                with AttachmentStore(self).connect() as db:
                    db.execute('DELETE FROM attachments WHERE action_id=?',(ident,))
                    db.execute('DELETE FROM text_attachment_uploads WHERE attachment_id NOT IN (SELECT id FROM attachments)')
            if row.get('sms_trigger_id'):
                try:
                    # Cleanup is not another send and cannot replay the ticket PUT.
                    api.write_not_after=None
                    cleaned=zendesk_sms.disable_rule(api,row)
                except Exception:cleaned=False
                self._state(row,row['state'],sms_cleanup_pending=not cleaned)
                if failed and row.get('failure_stage')=='sms_setup' and cleaned:
                    self._state(row,'stale',blocker='SMS setup was rejected and its temporary rule was disabled. The ticket update was never attempted. Refresh details and review again.')
        if failed:return self._public(row)
        try:return self._verify(row,api,submitted=submitted)
        except Exception:return self._state(row,'unconfirmed')

    def _verify(self,row,api,submitted=None):
        if row.get('kind')!='submission-v1':return super()._verify(row,api)
        webhook_sms=row.get('selection',{}).get('mode')=='sms_reply' and row['context'].get('sms',{}).get('route')=='opendoor_webhook'
        if webhook_sms and not row.get('sms_put_started'):
            rule=zendesk_sms.recover_rule(api,row)
            if rule and rule['active'] is False:
                return self._state(row,'stale',sms_trigger_id=rule['id'],sms_cleanup_pending=False,
                    failure_stage='sms_setup',ticket_update_attempted=False,
                    blocker='The SMS ticket update was never attempted, and its temporary rule is disabled. Refresh details and review again; do not reuse this approval.')
            return self._state(row,'unconfirmed',**({'sms_trigger_id':rule['id']} if rule else {}),
                sms_cleanup_pending=True,failure_stage='sms_setup',ticket_update_attempted=False,
                blocker='The SMS ticket update was never attempted. Its temporary rule is still active or unverified and needs cleanup in Zendesk. Do not submit again yet.')
        audit=None;comment_id=None
        # The synchronous PUT response can already contain the exact audit.
        # Apply every existing receipt check; an absent/incomplete response
        # falls back to fresh audits. Later recovery always reads Zendesk.
        returned=submitted.get('audit') if isinstance(submitted,dict) else None
        def candidates():
            if isinstance(returned,dict):yield returned
            yield from api.audits(row['ticket_id'])
        for candidate in candidates():
            if (type(candidate.get('id')) is int and candidate['id']>0 and str(candidate.get('ticket_id'))==row['ticket_id']
                and candidate.get('author_id')==row['context']['actor']['id']
                and candidate.get('metadata',{}).get('custom',{}).get('skill_router_submission_action')==row['id']):
                if row['selection']['mode']=='fields_only':
                    if any(event.get('type')=='Comment' for event in candidate.get('events',[])):return self._state(row,'unconfirmed')
                    audit=candidate;break
                for event in candidate.get('events',[]):
                    if (event.get('type')=='Comment' and event.get('body')==row['body']
                        and event.get('public') is (row['selection']['mode'] in {'email_reply','sms_reply'}) and type(event.get('id')) is int and event['id']>0):
                        audit=candidate;comment_id=event['id'];break
                if audit:break
        if not audit:return self._state(row,'unconfirmed',blocker='The exact saved update could not be found in the recent Zendesk audits. Do not resend; check this saved attempt in Zendesk.')
        if not audit_plan_matches(row,audit):
            return self._state(row,'unconfirmed',audit_id=audit['id'],comment_id=comment_id,
                blocker='The saved reply was found, but its audit does not verify all approved ticket changes. Do not resend; check the saved update in Zendesk.')
        if row['plan'].get('attachments'):
            # The audit body alone does not prove files were attached. Read the
            # exact recorded comment independently; never follow content URLs.
            uploads=row.get('uploads',[])
            if len(uploads)!=len(row['plan']['attachments']):return self._state(row,'unconfirmed')
            comments=api._request('GET',f"/api/v2/tickets/{row['ticket_id']}/comments.json?sort_order=desc&per_page=20").get('comments',[])
            comment=next((c for c in comments if c.get('id')==comment_id),{})
            actual=comment.get('attachments',[])
            if (comment.get('body')!=row['body'] or comment.get('public') is not True or
                comment.get('author_id')!=row['context']['actor']['id'] or
                len(actual)!=len(uploads) or
                {(v.get('id'),v.get('file_name'),v.get('size')) for v in actual}!={(v['id'],v['name'],v['size']) for v in uploads} or
                any(v.get('deleted') or v.get('malware_scan_result') in {'malware_found','failed_to_scan'} for v in actual)):
                return self._state(row,'unconfirmed')
            if row['plan'].get('text_file_links') and any(
                v.get('content_url') != next(u['content_url'] for u in uploads if u['id'] == v.get('id')) for v in actual):
                return self._state(row,'unconfirmed')
        ticket=api._request('GET',f"/api/v2/tickets/{row['ticket_id']}.json").get('ticket',{})
        if str(ticket.get('id'))!=row['ticket_id']:return self._state(row,'unconfirmed')
        if (row.get('private_note_binding') or {}).get('assigned_note') and any(
                ticket.get(key)!=row['context']['ticket'].get(key) for key in ('assignee_id','group_id')):
            return self._state(row,'unconfirmed',audit_id=audit['id'],comment_id=comment_id,
                blocker='The private note was recorded, but assignment changed. Check the ticket. Do not repost.')
        verified={'audit_id':audit['id'],'comment_id':comment_id,'ticket_update_verified':True,'current_ticket_status':ticket.get('status')}
        delivery='not_applicable'
        if row['selection']['mode']=='email_reply':
            recipient_ids={v['id'] for v in row['context']['email']['to']+row['context']['email']['cc']}
            delivered=any(e.get('type')=='Notification' and e.get('via',{}).get('channel')=='email' and recipient_ids<=set(e.get('recipients',[])) for e in audit.get('events',[]))
            delivery='notification_recorded' if delivered else 'not_verified'
        elif row['selection']['mode']=='sms_reply':
            if webhook_sms:
                try:receipt=zendesk_sms.dispatch_receipt(api,row)
                except Exception:
                    return self._state(row,'unconfirmed',**verified,delivery_state='sms_webhook_unconfirmed',
                        blocker='Reply and ticket changes are verified in Zendesk. The SMS handoff check is unavailable. Verify the saved SMS attempt; do not resend.')
                if receipt['delivery_state']!='sms_webhook_accepted':
                    return self._state(row,'unconfirmed',**verified,**receipt,
                        blocker='Reply and ticket changes are verified in Zendesk. SMS handoff is not yet confirmed. Verify the saved SMS attempt; do not resend.')
                return self._state(row,'confirmed',**verified,**receipt,blocker='')
            delivery=zendesk_sms.delivery(audit,row)
        return self._state(row,'confirmed',**verified,delivery_state=delivery,blocker='')
