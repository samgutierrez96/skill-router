"""Exact-payload approvals for disposition/assignment/status and ticket comments.

Transport only: Zendesk owns form/field/status options; owning workflow sources
own reply wording. No model calls, arbitrary recipients, form changes or retries.
Shares the legacy note journal so uncertain attempts block cross-version replay.
"""
import copy
import json
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import quote

from zendesk_attachments import AttachmentStore, ids as attachment_ids, metadata as attachment_metadata
import zendesk_assignment

from zendesk_notes import NoteAPI, NoteActions, NoteConflict, NoteUnconfirmed, HOST, digest, note_body
from zendesk_review import ticket_id, ReviewUnavailable, ReviewSignInRequired

KINDS = {'internal_note','email_reply','fields_only'}
STATUSES = {'unchanged','open','pending','solved'}
SUPPORTED = {'tagger','multiselect','text','textarea','regexp','integer','decimal','date','checkbox'}
SYSTEM = {'subject','description','status','custom_status','priority','tickettype','assignee','group'}
_schemas, _schema_lock = {}, threading.Lock()


def same_value(field,a,b):
    return set(a)==set(b) if field.get('type')=='multiselect' and isinstance(a,list) and isinstance(b,list) else a==b


def choices(value):
    if not isinstance(value,dict) or set(value)-{'mode','body','status','custom_status_id','fields','attachment_ids','assignment'} or not {'mode','body','status','custom_status_id','fields'}<=set(value):
        raise ReviewUnavailable('Review the message, disposition and status together.')
    result=copy.deepcopy(value)
    if 'assignment' in result:zendesk_assignment.validate_choice(result['assignment'])
    if result['mode'] not in KINDS or result['status'] not in STATUSES:
        raise ReviewUnavailable('Unsupported submission or status.')
    selected=attachment_ids(result.get('attachment_ids',[]))
    if selected and result['mode']!='email_reply':
        raise ReviewUnavailable('Attachments can only accompany the customer email reply. Remove them before choosing another action.')
    if result['mode']=='fields_only':
        if result['body']!='':raise ReviewUnavailable('Status/disposition-only submission cannot include a message.')
    else:result['body']=note_body(result['body'])
    if result['mode']=='email_reply' and re.match(r'(?i)^\s*\[?(?:no (?:(?:customer )?(?:reply|response)|outbound(?: message| reply)?|need to (?:reply|respond))|do not (?:reply|send)|not applicable|n/a)\b',result['body']):
        raise ReviewUnavailable('This draft recommends no customer reply. Choose internal-note or status/disposition-only submission.')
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
            if not allowed:
                data=super()._request(method,path,payload)
                if re.fullmatch('/api/v2/tickets/[0-9]+.json',path):self.raw_ticket=data.get('ticket',{})
                if re.fullmatch(r'/api/v2/users/[0-9]+\.json',path):self.requester_metadata=data.get('user',{})
                return data
            if payload is not None:raise ReviewUnavailable('Read requests cannot contain updates.')
        elif method=='PUT' and re.fullmatch(r'/api/v2/tickets/[1-9][0-9]*\.json',path):
            ticket=payload.get('ticket',{}) if isinstance(payload,dict) else {}
            if (set(payload)!={'ticket'} or not {'safe_update','updated_stamp','metadata'}<=set(ticket)
                or set(ticket)-{'safe_update','updated_stamp','metadata','comment','status','custom_status_id','custom_fields','group_id','assignee_id'}
                or ticket['safe_update'] is not True or set(ticket['metadata'])!={'skill_router_submission_action'}):
                raise ReviewUnavailable('Only a reviewed collision-protected ticket submission is supported.')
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
            with self.opener.open(request,timeout=20) as response:data=json.loads(response.read(5_000_001))
            if not isinstance(data,dict):raise ValueError()
            return data
        except urllib.error.HTTPError as exc:
            if exc.code==409:raise NoteConflict('The ticket changed. Review again.') from None
            if exc.code in {401,403}:raise ReviewSignInRequired('Zendesk requires sign-in or does not permit this action.') from None
            raise ReviewUnavailable('Zendesk did not confirm the result. Verify before any further action.') from None
        except (OSError,ValueError):raise ReviewUnavailable('Zendesk disconnected. Verify the saved attempt; do not resend.') from None

    def schema(self,form_id,force=False):
        if type(form_id) is not int or form_id<=0:raise ReviewUnavailable('Ticket form could not be verified.')
        key=(self.session_hash,form_id)
        with _schema_lock:
            cached=_schemas.get(key)
            if not force and cached and time.monotonic()-cached[0]<60:return copy.deepcopy(cached[1])
        form=self._request('GET',f'/api/v2/ticket_forms/{form_id}.json').get('ticket_form',{})
        if form.get('id')!=form_id or form.get('active') is not True:raise ReviewUnavailable('The active ticket form is unavailable.')
        fields=[]
        for page in range(1,6):
            data=self._request('GET',f'/api/v2/ticket_fields.json?per_page=100&page={page}')
            if not isinstance(data.get('ticket_fields'),list):raise ReviewUnavailable('Field options could not be read.')
            fields.extend(data['ticket_fields'])
            if not data.get('next_page'):break
        else:raise ReviewUnavailable('Field catalog was incomplete. Use Zendesk for this ticket.')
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
        raw=self._request('GET','/api/v2/custom_statuses.json').get('custom_statuses')
        if not isinstance(raw,list):raise ReviewUnavailable('Zendesk status options could not be verified.')
        statuses=[{k:s.get(k) for k in ('id','agent_label','status_category','active')} for s in raw if s.get('active')]
        value={'form_id':form_id,'form_name':form.get('name'),'fields':normalized,'conditions':conditions,'statuses':statuses}
        with _schema_lock:
            if len(_schemas)>20:_schemas.clear()
            _schemas[key]=(time.monotonic(),copy.deepcopy(value))
        return value

    def context(self,number,force_schema=False):
        basic=super().context(number);ticket=copy.deepcopy(self.raw_ticket)
        schema=self.schema(ticket.get('ticket_form_id'),force_schema)
        email={'allowed':False,'reason':'A current email delivery thread could not be verified. Use an internal note/status-only submission or Zendesk.','to':[],'cc':[],'followers':[]}
        incoming_id=None;active_users=set()
        cc=ticket.get('email_cc_ids');followers=ticket.get('follower_ids');collaborators=ticket.get('collaborator_ids')
        recipient_users={basic['requester']['id']:basic['requester']}
        if isinstance(cc,list) and isinstance(followers,list) and isinstance(collaborators,list):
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
        basic.update(ticket=ticket,schema=schema,email=email,incoming_id=incoming_id)
        basic['fingerprint']=digest({'base':basic['fingerprint'],'fields':{str(v['id']):v.get('value') for v in ticket.get('custom_fields',[])},
            'form_id':ticket.get('ticket_form_id'),'custom_status_id':ticket.get('custom_status_id'),
            'type':ticket.get('type'),'schema':schema,'email':email,'incoming_id':incoming_id})
        return basic

    def upload_attachment(self, item):
        # Binary POST to one fixed host, using the existing non-redirecting session.
        headers={**self.headers,'Content-Type':item['content_type']}
        request=urllib.request.Request(HOST+'/api/v2/uploads.json?filename='+quote(item['name'],safe=''),
            data=item['data'],headers=headers,method='POST')
        try:
            with self.opener.open(request,timeout=30) as response:
                upload=json.loads(response.read(1_000_001))['upload']
            attachment=upload['attachment'];token=upload['token']
            if (not isinstance(token,str) or not re.fullmatch('[A-Za-z0-9_-]{1,256}',token) or
                type(attachment.get('id')) is not int or attachment['id']<=0 or
                attachment.get('file_name')!=item['name'] or attachment.get('size')!=item['size'] or
                attachment.get('malware_scan_result') in {'malware_found','failed_to_scan'}):
                raise ValueError()
            return {'token':token,'id':attachment['id'],'name':item['name'],'size':item['size']}
        except Exception:
            raise ReviewUnavailable('Attachment upload was not confirmed. Check the saved attempt in Zendesk; no automatic resend was made.') from None

    def put_submission(self,row):
        selection,plan=row['selection'],row['plan']
        value={'safe_update':True,'updated_stamp':row['context']['stamp'],
            'metadata':{'skill_router_submission_action':row['id']}}
        if selection['mode']!='fields_only':value['comment']={'body':selection['body'],'public':selection['mode']=='email_reply','author_id':row['context']['actor']['id']}
        if row.get('uploads'):value['comment']['uploads']=[v['token'] for v in row['uploads']]
        if plan['status']!='unchanged':value['status']=plan['status']
        if plan['custom_status_id'] is not None:value['custom_status_id']=plan['custom_status_id']
        if plan['fields']:value['custom_fields']=plan['fields']
        if plan.get('assignment'):value.update({key:plan['assignment'][key] for key in ('group_id','assignee_id')})
        return self._request('PUT',f"/api/v2/tickets/{row['ticket_id']}.json",{'ticket':value})


class TicketActions(NoteActions):
    def __init__(self,path,api_factory=SubmitAPI):super().__init__(path,api_factory)

    @staticmethod
    def _public(row):
        result=NoteActions._public(row)
        result.update(mode=row.get('selection',{}).get('mode','internal_note'),
            selection=row.get('selection'),plan=row.get('plan'),delivery_state=row.get('delivery_state'),
            public=row.get('selection',{}).get('mode')=='email_reply',status_change_requested=row.get('plan',{}).get('status','unchanged')!='unchanged')
        result['context']={k:v for k,v in row['context'].items() if k not in {'ticket','schema','assignment'}}
        return result

    def options(self,number):
        api=self.api_factory();context=api.context(ticket_id(number))
        try:context['assignment']=zendesk_assignment.catalog(api)
        except Exception:context['assignment']={'available':False,'reason':'Assignment choices could not load. Keep the current assignment or use Zendesk.','groups':[],'users':[]}
        context['assignment']['current']={key:context['ticket'].get(key) for key in ('group_id','assignee_id')}
        # Restore durable outcomes alongside fresh options. A sent reply and a
        # solved ticket are different facts; neither is inferred from draft text.
        with self._connect() as db:
            rows=db.execute("SELECT data FROM actions WHERE ticket_id=? AND state IN ('confirmed','checking','submitting','unconfirmed') ORDER BY created DESC LIMIT 100",(ticket_id(number),)).fetchall()
        return {'status':'finished','ticket_id':ticket_id(number),'context':{k:v for k,v in context.items() if k not in {'ticket'}},
            'saved_actions':[self._public(json.loads(row['data'])) for row in rows],
            'values':{str(v['id']):v.get('value') for v in context['ticket'].get('custom_fields',[])},
            'system_values':{k:context['ticket'].get(k) for k in ('type','priority','custom_status_id','status')}}

    def prepare(self,number,selection):
        number,selection=ticket_id(number),choices(selection)
        api=self.api_factory();context=api.context(number)
        if 'assignment' in selection:context['assignment']=zendesk_assignment.catalog(api)
        if context['ticket_status'] in {'solved','closed'}:
            # A stale form cannot prepare another action for a completed ticket.
            # Pending writes still need verification, even with a solved status.
            with self._connect() as db:
                pending=db.execute("SELECT id FROM actions WHERE ticket_id=? AND state IN ('checking','submitting','unconfirmed') LIMIT 1",(number,)).fetchone()
            if pending:raise NoteUnconfirmed('A previous attempt needs verification. No new submission was prepared.')
            return {'status':'finished','state':'resolved','ticket_id':number,'ticket_status':context['ticket_status']}
        plan=submission_plan(context,selection)
        if selection.get('attachment_ids'):
            with AttachmentStore(self).connect() as db:
                plan['attachments']=attachment_metadata(AttachmentStore(self).records(db,number,selection['attachment_ids'],api.session_hash))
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
                    if (previous['body']==selection['body'] and old_mode==selection['mode']
                        and (old_mode=='internal_note' or previous['context'].get('incoming_id')==context.get('incoming_id'))):
                        raise ReviewUnavailable('This exact message/note is already confirmed. Choose disposition/status only instead of posting it again.')
            # Persist the selected names in the plan, not the whole staff directory.
            context.pop('assignment',None)
            row={'id':uuid.uuid4().hex,'kind':'submission-v1','ticket_id':number,'body':selection['body'],'body_hash':action_hash,
                'selection':selection,'plan':plan,'context':context,'session_hash':api.session_hash,'state':'ready','created':time.time()}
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
            api=self.api_factory();context=api.context(number,force_schema=True)
            if 'assignment' in selection:context['assignment']=zendesk_assignment.catalog(api)
            plan=submission_plan(context,selection)
            records=[]
            if selection.get('attachment_ids'):
                with AttachmentStore(self).connect() as db:
                    records=AttachmentStore(self).records(db,number,selection['attachment_ids'],api.session_hash,ident)
                    plan['attachments']=attachment_metadata(records)
            if api.session_hash!=row['session_hash'] or context['fingerprint']!=row['context']['fingerprint'] or plan!=row['plan']:
                return self._state(row,'stale')
            if records:
                with AttachmentStore(self).connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    records=AttachmentStore(self).records(db,number,selection['attachment_ids'],api.session_hash,ident)
                    for item in records:db.execute('UPDATE attachments SET action_id=? WHERE id=?',(ident,item['id']))
        except Exception:return self._state(row,'stale')
        self._state(row,'submitting')
        try:
            row['uploads']=[]
            for item in records:
                row['uploads'].append(api.upload_attachment(item))
                self._state(row,'submitting')  # Save upload identity before the comment write.
            api.put_submission(row)
            return self._verify(row,api)
        except NoteConflict:return self._state(row,'stale')
        except Exception:return self._state(row,'unconfirmed')
        finally:
            if records:
                with AttachmentStore(self).connect() as db:
                    db.execute('DELETE FROM attachments WHERE action_id=?',(ident,))

    def _verify(self,row,api):
        if row.get('kind')!='submission-v1':return super()._verify(row,api)
        audit=None;comment_id=None
        for candidate in api.audits(row['ticket_id']):
            if (type(candidate.get('id')) is int and candidate['id']>0 and str(candidate.get('ticket_id'))==row['ticket_id']
                and candidate.get('author_id')==row['context']['actor']['id']
                and candidate.get('metadata',{}).get('custom',{}).get('skill_router_submission_action')==row['id']):
                if row['selection']['mode']=='fields_only':
                    if any(event.get('type')=='Comment' for event in candidate.get('events',[])):return self._state(row,'unconfirmed')
                    audit=candidate;break
                for event in candidate.get('events',[]):
                    if (event.get('type')=='Comment' and event.get('body')==row['body']
                        and event.get('public') is (row['selection']['mode']=='email_reply') and type(event.get('id')) is int and event['id']>0):
                        audit=candidate;comment_id=event['id'];break
                if audit:break
        if not audit:return self._state(row,'unconfirmed')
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
        ticket=api._request('GET',f"/api/v2/tickets/{row['ticket_id']}.json").get('ticket',{})
        plan=row['plan'];values={str(v['id']):v.get('value') for v in ticket.get('custom_fields',[])}
        if str(ticket.get('id'))!=row['ticket_id'] or (plan['status']!='unchanged' and ticket.get('status')!=plan['status']):return self._state(row,'unconfirmed')
        if plan['custom_status_id'] is not None and ticket.get('custom_status_id')!=plan['custom_status_id']:return self._state(row,'unconfirmed')
        if plan.get('assignment') and any(ticket.get(key)!=plan['assignment'][key] for key in ('group_id','assignee_id')):return self._state(row,'unconfirmed')
        catalog={str(f['id']):f for f in row['context']['schema']['fields']}
        if any(not same_value(catalog[str(v['id'])],values.get(str(v['id'])),v['value']) for v in plan['fields']):return self._state(row,'unconfirmed')
        delivery='not_applicable'
        if row['selection']['mode']=='email_reply':
            recipient_ids={v['id'] for v in row['context']['email']['to']+row['context']['email']['cc']}
            delivered=any(e.get('type')=='Notification' and e.get('via',{}).get('channel')=='email' and recipient_ids<=set(e.get('recipients',[])) for e in audit.get('events',[]))
            delivery='notification_recorded' if delivered else 'not_verified'
        return self._state(row,'confirmed',audit_id=audit['id'],comment_id=comment_id,delivery_state=delivery)
