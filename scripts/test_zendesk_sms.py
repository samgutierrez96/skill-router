"""Synthetic Text-route identity, approvals, notifications and replay guards."""
import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

import zendesk_sms as sms
import zendesk_submit as submit
from zendesk_transport import RateLimited
from test_zendesk_submit import FakeAPI, selection


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.trigger={'id':90,'active':True,'conditions':{'all':[
            {'field':'via_id','operator':'is','value':'57'},
            {'field':'update_type','value':'Change'},
            {'field':'comment_is_public','value':True}], 'any':[]},
            # Opaque synthetic action. Administrator attests the real Text action
            # at setup; tests must not invent undocumented Zendesk action syntax.
            'actions':[{'field':'synthetic_text_action','value':'synthetic_exact_template'}]}
        self.config={'enabled':True,'admin_verified':True,'trigger_id':90,
                     'trigger_sha256':sms.fingerprint(self.trigger),'sender':'+12025550108'}
        self.ticket={'id':5123456,'requester_id':43,'via':{'channel':'sms'}}
        self.requester={'id':43,'role':'end-user','active':True,'phone':'+12025550109'}
        self.comments=[{'id':20,'author_id':43,'public':True,'body':'How can you help?',
                        'via':{'channel':'sms','source':{'from':{'phone':'+12025550109'},'to':{'phone':'+12025550108'}}}}]
        self.identities=[{'id':30,'user_id':43,'type':'phone_number','value':'+12025550109'}]
        self.reads=[]
        self.api=SimpleNamespace(headers={'Authorization':'Basic synthetic'},_request=self.read)
        config=patch.object(sms,'configuration',side_effect=lambda:copy.deepcopy(self.config))
        config.start();self.addCleanup(config.stop)

    def read(self,method,path):
        self.assertEqual(method,'GET');self.reads.append(path)
        if path.endswith('/identities.json'):return {'identities':self.identities,'next_page':None}
        self.assertEqual(path,'/api/v2/triggers/90.json');return {'trigger':self.trigger}

    def context(self):return sms.context(self.api,self.ticket,self.requester,self.comments)

    def test_verified_route_reuses_thread_and_reads_only_exact_records(self):
        route=self.context()
        self.assertTrue(route['allowed']);self.assertEqual(route['to'],'+12025550109')
        self.assertEqual(self.reads,['/api/v2/users/43/identities.json','/api/v2/triggers/90.json'])

    def test_disabled_route_and_other_channels_never_fetch_additional_records(self):
        self.config=None;self.assertFalse(self.context()['allowed']);self.assertFalse(self.reads)
        self.ticket['via']['channel']='email';self.assertFalse(self.context()['allowed']);self.assertFalse(self.reads)

    def test_phone_or_sender_mismatch_does_not_offer_sms(self):
        for target,key,value in [(self.requester,'phone','+12025550110'),
                                 (self.requester,'active',False),(self.requester,'suspended',True),
                                 (self.requester,'role','agent')]:
            original=copy.deepcopy(target)
            target[key]=value
            self.assertFalse(self.context()['allowed']);target.clear();target.update(original)
        self.comments[0]['via']['source']['to']['phone']='+12025550110'
        self.assertFalse(self.context()['allowed']);self.assertFalse(self.reads)

    def test_multiple_or_different_phone_identities_block(self):
        self.identities.append({**self.identities[0],'id':31,'value':'+12025550110'})
        self.assertFalse(self.context()['allowed']);self.identities.pop()
        self.identities[0]['user_id']=44;self.assertFalse(self.context()['allowed'])

    def test_inactive_changed_or_broader_trigger_never_sends(self):
        original=copy.deepcopy(self.trigger)
        for field,value in [('id',91),('active',False),('actions',[])]:
            self.trigger[field]=value
            self.assertFalse(self.context()['allowed']);self.trigger=copy.deepcopy(original)
        self.trigger['conditions']['any']=[{'field':'priority','operator':'is','value':'urgent'}]
        self.config['trigger_sha256']=sms.fingerprint(self.trigger)
        self.assertFalse(self.context()['allowed'])

    def test_stop_and_unverifiable_latest_channel_block_before_reads(self):
        self.comments[0]['body']='STOP';self.assertFalse(self.context()['allowed'])
        self.comments[0]['body']='Question';self.comments[0]['via']['channel']='email'
        self.assertFalse(self.context()['allowed']);self.assertFalse(self.reads)

    def test_missing_phone_source_or_cookie_auth_never_enables(self):
        self.api.headers={'Cookie':'synthetic'};self.assertFalse(self.context()['allowed'])
        self.api.headers={'Authorization':'Basic synthetic'}
        del self.comments[0]['via']['source']['from']['phone']
        self.assertFalse(self.context()['allowed'])

    def test_read_failures_are_visible_without_escalation_writes(self):
        self.api._request=lambda *args:(_ for _ in ()).throw(RateLimited(60))
        route=self.context();self.assertFalse(route['allowed']);self.assertIn('60 seconds',route['reason'])


class SmsAPI(FakeAPI):
    def __init__(self):
        super().__init__();self.sms={'allowed':True,'reason':'','to':'+12025550109','sender':'+12025550108',
            'requester_id':43,'incoming_id':20,'trigger_id':90,'trigger_sha256':'a'*64}
        self.sms_event=True

    def context(self,number,force_schema=False,include_delivery=True):
        value=super().context(number,force_schema);value['sms']=copy.deepcopy(self.sms)
        value['incoming_id']=self.sms['incoming_id'];value['email']['allowed']=False
        value['fingerprint']=submit.digest(value);return value

    def put_submission(self,row):
        result=super().put_submission(row)
        if self.sms_event:self.saved[-1]['events'].append({'type':'SmsNotification','body':row['body'],'recipients':[43]})
        return result


class SmsApprovalTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.api=SmsAPI();self.actions=submit.TicketActions(Path(self.directory.name)/'actions.sqlite3',lambda:self.api)
        self.selection=selection('sms_reply',status='unchanged')

    def test_provider_is_required_and_bound_to_the_exact_approval(self):
        for provider in (None,'unknown','opendoor_webhook',{}):
            with self.subTest(provider=provider),self.assertRaises(submit.ReviewUnavailable):
                self.actions.prepare('5123456',{**self.selection,'sms_provider':provider})
        ready=self.actions.prepare('5123456',self.selection)
        self.assertEqual(ready['selection']['sms_provider'],'zendesk_text')
        with self.assertRaises(submit.NoteConflict):
            self.actions.submit(ready['approval_id'],'5123456',{**self.selection,'sms_provider':'opendoor_webhook'})
        self.assertFalse(self.api.writes)

    def test_explicit_approval_one_put_public_and_no_email_uploads(self):
        row=self.actions.prepare('5123456',self.selection);self.assertFalse(self.api.writes)
        result=self.actions.submit(row['approval_id'],'5123456',self.selection)
        self.assertTrue(result['public']);self.assertEqual(result['state'],'confirmed')
        self.assertEqual(result['delivery_state'],'sms_notification_recorded');self.assertEqual(len(self.api.writes),1)
        self.actions.submit(row['approval_id'],'5123456',self.selection);self.assertEqual(len(self.api.writes),1)
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',self.selection)

    def test_comment_without_sms_notification_is_not_called_delivered(self):
        self.api.sms_event=False;row=self.actions.prepare('5123456',self.selection)
        result=self.actions.submit(row['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(result['delivery_state'],'not_verified')
        self.actions.verify(row['approval_id'],'5123456');self.assertEqual(len(self.api.writes),1)

    def test_sender_recipient_trigger_or_inbound_change_consumes_approval(self):
        for field,value in [('to','+12025550110'),('sender','+12025550110'),('trigger_sha256','b'*64),('incoming_id',21)]:
            row=self.actions.prepare('5123456',self.selection);old=self.api.sms[field];self.api.sms[field]=value
            self.assertEqual(self.actions.submit(row['approval_id'],'5123456',self.selection)['state'],'stale')
            self.api.sms[field]=old
        self.assertFalse(self.api.writes)

    def test_disabled_no_reply_long_sms_and_attachments_are_blocked(self):
        self.api.sms['allowed']=False
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',self.selection)
        self.api.sms['allowed']=True
        for changes in ({'body':'No need to reply.'},{'body':'x'*1601},{'attachment_ids':['a'*32]}):
            with self.subTest(changes=changes),self.assertRaises(submit.ReviewUnavailable):
                self.actions.prepare('5123456',{**self.selection,**changes})
        self.assertFalse(self.api.writes)

    def test_rejected_write_returns_visible_blocker_and_needs_new_approval(self):
        row=self.actions.prepare('5123456',self.selection)
        with patch.object(self.api,'put_submission',side_effect=RateLimited(90)) as put:
            result=self.actions.submit(row['approval_id'],'5123456',self.selection)
            self.assertEqual(result['state'],'stale');self.assertEqual(result['retry_after'],90)
            self.assertIn('90 seconds',result['blocker'])
            self.actions.submit(row['approval_id'],'5123456',self.selection);self.assertEqual(put.call_count,1)

    def test_readback_rate_limit_does_not_clear_uncertain_write(self):
        row=self.actions.prepare('5123456',self.selection)
        put=self.api.put_submission
        def without_audit(value):
            result=put(value);result.pop('audit',None);return result
        with patch.object(self.api,'put_submission',side_effect=without_audit), \
             patch.object(self.api,'audits',side_effect=RateLimited(90)):
            result=self.actions.submit(row['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'unconfirmed')
        self.assertEqual(self.actions.verify(row['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_timeout_stays_uncertain_and_no_new_send_is_prepared(self):
        self.api.fail=TimeoutError;row=self.actions.prepare('5123456',self.selection)
        result=self.actions.submit(row['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'unconfirmed')
        with self.assertRaises(submit.NoteUnconfirmed):self.actions.prepare('5123456',self.selection)
        self.assertEqual(self.actions.verify(row['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_notification_receipt_requires_exact_body_and_only_reviewed_requester(self):
        row={'body':'Exact text','context':{'sms':self.api.sms}}
        for event in [{'type':'Notification','body':'Exact text','recipients':[43]},
                      {'type':'SmsNotification','body':'Other text','recipients':[43]},
                      {'type':'SmsNotification','body':'Exact text','recipients':[44]},
                      {'type':'SmsNotification','body':'Exact text','recipients':[43,44]}]:
            self.assertEqual(sms.delivery({'events':[event]},row),'not_verified')

    def test_native_sms_context_does_not_fetch_email_participants_or_enable_email(self):
        api=object.__new__(submit.SubmitAPI)
        api.raw_ticket=copy.deepcopy(self.api.ticket)
        api.raw_ticket.update(via={'channel':'sms'},email_cc_ids=[44],follower_ids=[],collaborator_ids=[44])
        api.requester_metadata={'active':True,'suspended':False}
        api.schema=lambda *args:copy.deepcopy(self.api.schema)
        incoming={'id':20,'public':True,'author_id':43,'via':{'channel':'email','source':{'from':{'address':'requester@example.invalid'}}}}
        reads=[]
        def read(method,path):
            reads.append(path)
            self.assertIn('/comments.json?',path)
            return {'comments':[incoming]}
        api._request=read
        basic=self.api.context('5123456')
        with patch.object(submit.NoteAPI,'context',return_value=basic),patch.object(sms,'configuration',return_value=None):
            context=api.context('5123456')
        self.assertFalse(context['email']['allowed']);self.assertFalse(context['sms']['allowed'])
        self.assertEqual(len(reads),1)


if __name__=='__main__':unittest.main()
