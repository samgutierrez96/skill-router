"""Synthetic HTTP responses for read-preparation tests and benchmarks only.

No sockets, credential reads, provider calls or permitted HTTP writes. Optional
pacing uses the unchanged production Budget in caller-provided temporary storage.
"""
import copy
from concurrent.futures import Future
from contextlib import ExitStack, contextmanager
import io
import json
from pathlib import Path
from types import SimpleNamespace
import threading
import time
from unittest.mock import patch
import uuid

import zendesk_submit as submit
import zendesk_sms as sms
from zendesk_transport import Budget, HOST


class SerialExecutor:
    """Reference schedule: same reads and validation, no overlap."""
    def __init__(self,*args,**kwargs):pass
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def submit(self,fn,*args,**kwargs):
        result=Future()
        try:result.set_result(fn(*args,**kwargs))
        except Exception as exc:result.set_exception(exc)
        return result


class ReadFixture:
    def __init__(self,folder,*,channel='email',delay=0,paced=False):
        self.delay=delay;self.calls=[];self.active=0;self.peak=0
        self.lock=threading.Lock();self.before_read=None
        self.budget=Budget(Path(folder)/'budget.sqlite3') if paced else SimpleNamespace(
            reserve=lambda *args:0,observe=lambda *args:None)
        self.actor={'id':42,'name':'Alex Example','email':'agent@example.invalid','role':'admin','active':True}
        self.requester={'id':43,'name':'Jordan Example','email':'requester@example.invalid',
            'role':'end-user','active':True,'external_id':'11111111-1111-4111-8111-111111111111'}
        self.ticket={'id':5123456,'requester_id':43,'subject':'Synthetic request','status':'open',
            'updated_at':'2026-12-11T15:00:00Z','ticket_form_id':10,'custom_status_id':600,
            'assignee_id':42,'group_id':45,'email_cc_ids':[],'follower_ids':[],'collaborator_ids':[],
            'via':{'channel':'email'},'tags':[],'custom_fields':[{'id':101,'value':'general'},{'id':102,'value':'resolved'}]}
        self.form={'id':10,'name':'Synthetic form','active':True,'ticket_field_ids':[101,102],
            'agent_conditions':[{'parent_field_id':101,'value':'general',
                'child_fields':[{'id':102,'is_required':True,'required_on_statuses':{'type':'ALL_STATUSES'}}]}]}
        self.fields=[{'id':ident,'title':title,'type':'tagger','active':True,'removable':True,
            'agent_can_edit':True,'custom_field_options':[{'name':name,'value':value}]}
            for ident,title,name,value in [(101,'Disposition Point of Contact','General','general'),
                                          (102,'General Disposition','Resolved','resolved')]]
        self.statuses=[{'id':600,'agent_label':'Open','status_category':'open','active':True},
                       {'id':700,'agent_label':'Solved','status_category':'solved','active':True}]
        self.comments=[{'id':20,'public':True,'author_id':43,'body':'Synthetic question.',
            'via':{'channel':'email','source':{'from':{'address':'requester@example.invalid'}}}}]
        self.config=None
        if channel=='sms':
            # Synthetic form allowlist is patched in activate(), not production.
            self.ticket.update(via={'channel':'api'},tags=['sms'])
            self.ticket['custom_fields'] += [
                {'id':sms.SENDER_FIELD,'value':'+12025550108'},
                {'id':sms.RECIPIENT_FIELD,'value':'+12025550109'},
                {'id':sms.CHANNEL_FIELD,'value':'sms'}]
            self.comments[0]['via']={'channel':'api'}
            self.config={'mode':'opendoor_webhook','scope':'verified_existing_sms'}
        self.pages={1:{'ticket_fields':self.fields}}
        self.failures={}

    def client(self):
        api=object.__new__(submit.SubmitAPI)
        api.headers={'Authorization':'Basic synthetic-fixture-only'}
        api.session_hash=uuid.uuid4().hex
        api.budget=self.budget;api.opener=self.opener()
        return api

    def opener(self,*args):return SimpleNamespace(open=self.open)

    def open(self,request,timeout=20):
        if request.get_method()!='GET' or not request.full_url.startswith(HOST+'/api/v2/'):
            raise AssertionError('Read fixture forbids every HTTP write and foreign host.')
        path=request.full_url[len(HOST):]
        with self.lock:
            self.calls.append(path);self.active+=1;self.peak=max(self.peak,self.active)
        try:
            if self.before_read:self.before_read(path)
            if self.delay:time.sleep(self.delay)
            if path in self.failures:raise self.failures[path]
            if path=='/api/v2/users/me.json':value={'user':self.actor}
            elif path=='/api/v2/tickets/5123456.json':value={'ticket':self.ticket}
            elif path=='/api/v2/users/43.json':value={'user':self.requester}
            elif path=='/api/v2/ticket_forms/10.json':value={'ticket_form':self.form}
            elif path.startswith('/api/v2/ticket_fields.json?per_page=100&page='):
                value=self.pages[int(path.rsplit('=',1)[1])]
            elif path=='/api/v2/custom_statuses.json':value={'custom_statuses':self.statuses}
            elif path=='/api/v2/tickets/5123456/comments.json?sort_order=desc&per_page=20':value={'comments':self.comments}
            elif path==f'/api/v2/webhooks/{sms.WEBHOOK_ID}':
                value={'webhook':{'id':sms.WEBHOOK_ID,'status':'active','http_method':'POST',
                    'request_format':'json','endpoint':sms.WEBHOOK_ENDPOINT,'subscriptions':['conditional_ticket_events']}}
            else:raise AssertionError('Unexpected synthetic read: '+path)
            response=io.BytesIO(json.dumps(copy.deepcopy(value)).encode())
            response.headers={'X-Rate-Limit':'700','X-Rate-Limit-Remaining':'690'}
            response.status=200
            return response
        finally:
            with self.lock:self.active-=1

    @contextmanager
    def activate(self,*,serial=False):
        with ExitStack() as stack:
            stack.enter_context(patch.object(submit.urllib.request,'build_opener',side_effect=self.opener))
            stack.enter_context(patch.object(sms,'configuration',side_effect=lambda:copy.deepcopy(self.config)))
            stack.enter_context(patch.object(sms,'WEBHOOK_FORMS',frozenset({10})))
            if serial:
                stack.enter_context(patch.object(submit,'ThreadPoolExecutor',SerialExecutor))
                def serial_read(api,path):
                    # Pre-change catalog reads used the operation's own
                    # client, opener and ordinary positive pacing jitter.
                    return api._request('GET',path)
                stack.enter_context(patch.object(submit.SubmitAPI,'_catalog_read',serial_read))
            yield self
