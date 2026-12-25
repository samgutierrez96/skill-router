"""Provider-free Zendesk API -> one-time rule -> SMS webhook contract tests."""
import copy
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs

import zendesk_notes as notes
import zendesk_sms as sms
import zendesk_submit as submit
import zendesk_review as review
import zendesk_sms_connection as connection
from test_zendesk_sms import SmsAPI
from test_zendesk_submit import FakeAPI, selection

CUSTOMER='12345678-1234-1234-1234-123456789abc'
ACCESS_REQUESTS_FORM=10306681638939
CREATE_RULE=sms.create_rule


class WebhookContextTests(unittest.TestCase):
    def setUp(self):
        self.ticket={'id':5123456,'requester_id':43,'ticket_form_id':sms.SUPPORT_FORM,
            'tags':['sms','keep'],'via':{'channel':'api'},'custom_fields':[
                {'id':sms.SENDER_FIELD,'value':'+12025550108'},
                {'id':sms.RECIPIENT_FIELD,'value':'+12025550109'},
                {'id':sms.CHANNEL_FIELD,'value':'sms'}]}
        self.requester={'id':43,'role':'end-user','active':True,'phone':None,'external_id':CUSTOMER}
        self.comments=[{'id':20,'author_id':43,'public':True,'body':'A question','via':{'channel':'api'}}]
        self.config={'enabled':True,'mode':'opendoor_webhook','allowed_ticket_ids':['5123456']}
        self.webhook={'id':sms.WEBHOOK_ID,'status':'active','http_method':'POST','subscriptions':['conditional_ticket_events'],
                      'request_format':'json','endpoint':sms.WEBHOOK_ENDPOINT}
        self.reads=[]
        self.api=SimpleNamespace(headers={'Authorization':'Basic synthetic'},actor_metadata={'role':'admin'},_request=self.read)
        config=patch.object(sms,'configuration',side_effect=lambda:copy.deepcopy(self.config));config.start();self.addCleanup(config.stop)

    def read(self,method,path):
        self.reads.append((method,path))
        self.assertEqual((method,path),('GET',f'/api/v2/webhooks/{sms.WEBHOOK_ID}'))
        return {'webhook':copy.deepcopy(self.webhook)}

    def context(self):return sms.context(self.api,self.ticket,self.requester,self.comments)

    def test_direct_user_merge_reconnects_only_the_exact_inbound_sms(self):
        self.requester.update(name='Alex Example',phone='+12025550109',suspended=False)
        former={'id':77,'role':'end-user','name':'Unknown Customer','active':False,'suspended':False}
        self.comments[0]['author_id']=77
        change={'type':'Change','field_name':'requester_id','previous_value':'77','value':'43'}
        audit={'ticket_id':5123456,'via':{'channel':'system','source':{'rel':'user_merge'}},'events':[change]}
        page={'audits':[audit],'next_page':None}
        def read(method,path):
            self.assertEqual(method,'GET')
            if path=='/api/v2/users/77.json':return {'user':former}
            if path=='/api/v2/tickets/5123456/audits.json?sort_order=desc&per_page=100&page=1':
                return page
            return self.read(method,path)
        self.api._request=read
        def authors():
            return review.requester_author_ids(self.ticket,self.comments,'Alex Example',
                lambda ids:[self.requester,former],api=self.api)
        self.assertEqual(authors(),{43,77})
        route=self.context()
        self.assertTrue(route['allowed'],route['reason'])
        self.assertEqual((route['merged_author_id'],route['incoming_id'],route['requester_id']),(77,20,43))
        self.assertEqual(route['customer_uuid'],CUSTOMER)
        self.assertEqual(route['to'],self.requester['phone'])
        context=FakeAPI().context('5123456')
        context['sms']=route
        binding={key:route[key] for key in ('merged_author_id','incoming_id','requester_id')}
        selected={**selection('sms_reply'),'sms_provider':route['route'],'merged_sms':binding}
        submit.submission_plan(context,submit.choices(selected))
        for key in binding:
            with self.assertRaises(review.ReviewUnavailable):
                submit.submission_plan(context,submit.choices({**selected,'merged_sms':{**binding,key:99}}))
        with self.assertRaises(review.ReviewUnavailable):
            submit.submission_plan(context,submit.choices({**selection('sms_reply'),'sms_provider':route['route']}))
        self.comments[0]['body']='STOP'
        self.assertIn('stop texts',self.context()['reason'])
        self.comments[0]['body']='A question'
        former['name']=self.requester['name']  # Never enough for delivery or the SMS preview.
        for obj,key,bad in ((former,'active',True),(former,'role','agent'),(former,'suspended',True),
                (self.requester,'phone','+12025550110'),(self.requester,'active',False),
                (audit,'ticket_id',5123457),(audit['via'],'channel','api'),
                (audit['via']['source'],'rel','ticket_merge'),(change,'previous_value','78'),
                (change,'value','77'),(page,'next_page','more'),(page,'audits',[]),
                (page,'audits',[audit,audit]),(self.comments[0]['via'],'channel','email')):
            with self.subTest(key=key,bad=bad):
                before=obj[key];obj[key]=bad
                self.assertEqual(authors(),{43})
                self.assertFalse(self.context()['allowed'])
                obj[key]=before
        self.assertEqual(len(self.reads),1,'Only the verified match may reach the webhook check')

    def test_api_created_sms_uses_verified_ticket_fields_not_profile_phone(self):
        value=self.context();self.assertTrue(value['allowed']);self.assertEqual(value['route'],'opendoor_webhook')
        self.assertEqual(value['to'],'+12025550109');self.assertEqual(value['customer_uuid'],CUSTOMER)
        self.assertEqual(len(self.reads),1);self.assertTrue(all(method=='GET' for method,_ in self.reads))

    def test_access_requests_uses_the_same_verified_sms_route(self):
        original=self.context()
        self.ticket['ticket_form_id']=ACCESS_REQUESTS_FORM
        for config in (self.config,{'enabled':True,'mode':'opendoor_webhook','scope':'verified_existing_sms'}):
            self.config=config
            with self.subTest(scope=config.get('scope','pilot')):
                self.assertEqual(self.context(),original)
        self.assertTrue(all(method=='GET' for method,_ in self.reads))

    def test_unknown_missing_and_malformed_forms_fail_before_provider_reads(self):
        for form in (999,None,str(sms.SUPPORT_FORM),True,[],{}):
            self.ticket['ticket_form_id']=form
            with self.subTest(form=form):
                result=self.context()
                self.assertFalse(result['allowed']);self.assertIn('ticket form',result['reason'])
        self.assertFalse(self.reads)

    def test_access_requests_retains_all_requester_channel_and_stop_guards(self):
        self.ticket['ticket_form_id']=ACCESS_REQUESTS_FORM
        for change in ('tag','requester_id','inactive','suspended','role','channel','sender','recipient','uuid','incoming','stop'):
            original=(copy.deepcopy(self.ticket),copy.deepcopy(self.requester),copy.deepcopy(self.comments))
            if change=='tag':self.ticket['tags'].remove('sms')
            elif change=='requester_id':self.requester['id']=44
            elif change=='inactive':self.requester['active']=False
            elif change=='suspended':self.requester['suspended']=True
            elif change=='role':self.requester['role']='agent'
            elif change=='channel':self.ticket['custom_fields'][-1]['value']='email'
            elif change=='sender':self.ticket['custom_fields'][0]['value']=None
            elif change=='recipient':self.ticket['custom_fields'][1]['value']=None
            elif change=='uuid':self.requester['external_id']='unknown'
            elif change=='incoming':self.comments[0]['via']['channel']='email'
            else:self.comments[0]['body']='STOP'
            with self.subTest(change=change):self.assertFalse(self.context()['allowed'])
            self.ticket,self.requester,self.comments=original
        self.assertFalse(self.reads)

    def test_other_ticket_channel_missing_number_uuid_and_stop_are_blocked(self):
        for change in ('ticket','channel','number','uuid','stop','role','cookie'):
            original=(copy.deepcopy(self.ticket),copy.deepcopy(self.requester),copy.deepcopy(self.comments),copy.deepcopy(self.api.actor_metadata),copy.deepcopy(self.api.headers))
            if change=='ticket':self.config['allowed_ticket_ids']=['5123457']
            elif change=='channel':self.ticket['custom_fields'][-1]['value']='email'
            elif change=='number':self.ticket['custom_fields'][1]['value']='2025550109'
            elif change=='uuid':self.requester['external_id']='unknown'
            elif change=='stop':self.comments[0]['body']='STOP'
            elif change=='role':self.api.actor_metadata={'role':'agent'}
            else:self.api.headers={'Cookie':'synthetic'}
            with self.subTest(change=change):self.assertFalse(self.context()['allowed'])
            self.ticket,self.requester,self.comments,self.api.actor_metadata,self.api.headers=original
            self.config['allowed_ticket_ids']=['5123456']

    def test_changed_disabled_or_redirected_webhook_is_blocked(self):
        for field,value in [('id','other'),('status','inactive'),('http_method','GET'),('request_format','xml'),('endpoint','https://attacker.invalid/sms'),('subscriptions',[])]:
            old=self.webhook[field];self.webhook[field]=value
            with self.subTest(field=field):self.assertFalse(self.context()['allowed'])
            self.webhook[field]=old

    def test_source_tag_changes_invalidate_fingerprint(self):
        first=self.context();self.ticket['tags'].append('another_tag')
        self.assertNotEqual(first['ticket_tags_digest'],self.context()['ticket_tags_digest'])

    def test_verified_existing_conversation_scope_needs_no_ticket_allowlist(self):
        self.config={'enabled':True,'mode':'opendoor_webhook','scope':'verified_existing_sms'}
        self.assertTrue(self.context()['allowed'])
        self.assertEqual(self.context()['provider_label'],sms.PROVIDERS['opendoor_webhook'])
        self.assertTrue(all(method=='GET' for method,_ in self.reads))

    def test_webhook_never_replaces_native_text_or_email_channels(self):
        self.config={'enabled':True,'mode':'opendoor_webhook','scope':'verified_existing_sms'}
        for channel in ('sms','email','web'):
            self.ticket['via']['channel']=channel
            with self.subTest(channel=channel):self.assertFalse(self.context()['allowed'])
        self.ticket['via']['channel']='api'
        self.comments[0]['via']['channel']='email'
        self.assertFalse(self.context()['allowed'])
        self.assertFalse(self.reads)


class ConfigurationTests(unittest.TestCase):
    def test_explicit_existing_sms_scope_and_bounded_pilot_are_supported(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'sms.json'
            with patch.dict(os.environ,{'SKILL_ROUTER_ZENDESK_SMS_CONFIG':str(path)}):
                for config in (
                    {'enabled':True,'mode':'opendoor_webhook','scope':'verified_existing_sms'},
                    {'enabled':True,'mode':'opendoor_webhook','allowed_ticket_ids':['5123456']},
                ):
                    path.write_text(json.dumps(config));path.chmod(0o600)
                    self.assertEqual(sms.configuration(),config)
                for extra in ({},{'scope':'all'},{'scope':'verified_existing_sms','allowed_ticket_ids':['5123456']},
                              {'allowed_ticket_ids':[]},{'allowed_ticket_ids':[{}]}):
                    path.write_text(json.dumps({'enabled':True,'mode':'opendoor_webhook',**extra}))
                    with self.subTest(extra=extra),self.assertRaises(ValueError):sms.configuration()
                path.write_text(json.dumps({'enabled':False,'mode':'opendoor_webhook','scope':'verified_existing_sms'}))
                self.assertIsNone(sms.configuration())


class WebhookAPI(SmsAPI):
    def __init__(self):
        super().__init__();self.sms.update(route='opendoor_webhook',customer_uuid=CUSTOMER,webhook_id=sms.WEBHOOK_ID)
        self.ticket['ticket_form_id']=sms.SUPPORT_FORM
        self.ticket['tags']=['sms','keep'];self.sms_event=False


class WebhookApprovalTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.addCleanup(self.folder.cleanup)
        self.api=WebhookAPI();self.actions=submit.TicketActions(Path(self.folder.name)/'actions.sqlite3',lambda:self.api)
        self.selection=selection('sms_reply',status='unchanged')
        self.selection['sms_provider']='opendoor_webhook'
        self.create=patch.object(sms,'create_rule',return_value=90).start()
        self.disable=patch.object(sms,'disable_rule',return_value=True).start()
        self.receipt=patch.object(sms,'dispatch_receipt',return_value={'delivery_state':'sms_webhook_accepted','sms_invocation_id':'A'*26}).start()
        self.addCleanup(patch.stopall)

    def test_exact_review_one_ticket_put_and_scoped_rule_lifecycle(self):
        ready=self.actions.prepare('5123456',self.selection)
        self.create.assert_not_called();self.disable.assert_not_called();self.assertFalse(self.api.writes)
        result=self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(result['delivery_state'],'sms_webhook_accepted')
        self.assertEqual(result['sms_trigger_id'],90);self.assertEqual(len(self.api.writes),1)
        self.create.assert_called_once();self.disable.assert_called_once()
        row=self.api.writes[0]
        self.assertTrue(row['sms_put_started']);self.assertEqual(row['sms_rule_state'],'created')
        payload={};api=object.__new__(submit.SubmitAPI);api._request=lambda m,p,v:payload.update(v) or {}
        api.put_submission(row)
        self.assertEqual(set(payload['ticket']['tags']),{'sms','keep',sms.action_tag(row)})
        self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertEqual(len(self.api.writes),1);self.create.assert_called_once()

    def test_handoff_not_verified_stays_uncertain_and_read_only_verify_can_finish(self):
        ready=self.actions.prepare('5123456',self.selection)
        self.receipt.return_value={'delivery_state':'sms_webhook_unconfirmed'}
        result=self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'unconfirmed');self.assertIsNotNone(result['comment_id'])
        with self.assertRaises(submit.NoteUnconfirmed):self.actions.prepare('5123456',self.selection)
        self.receipt.return_value={'delivery_state':'sms_webhook_accepted'}
        self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1);self.create.assert_called_once();self.disable.assert_called_once()

    def test_unknown_rule_creation_never_attempts_ticket_update(self):
        ready=self.actions.prepare('5123456',self.selection);self.create.side_effect=TimeoutError()
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',self.selection)['state'],'unconfirmed')
        self.assertFalse(self.api.writes)
        self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'unconfirmed')
        self.create.assert_called_once();self.disable.assert_not_called()

    def test_rule_id_is_durable_before_validation_failure_and_cleanup_receipt_survives_return(self):
        def rejected(api,row,on_created):
            on_created(90)
            with self.actions._connect() as db:saved=self.actions._load(db,row['id'],'5123456')
            self.assertEqual(saved['sms_trigger_id'],90);self.assertEqual(saved['sms_rule_state'],'verifying')
            self.assertFalse(saved.get('sms_put_started'))
            raise submit.ReviewUnavailable('Synthetic rule mismatch')
        self.create.side_effect=rejected
        ready=self.actions.prepare('5123456',self.selection)
        result=self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'stale');self.assertEqual(result['sms_trigger_id'],90)
        self.assertFalse(result['ticket_update_attempted']);self.assertFalse(result['sms_cleanup_pending'])
        self.assertIn('never attempted',result['blocker']);self.assertFalse(self.api.writes)
        self.disable.assert_called_once()

    def test_rule_validation_failure_with_failed_cleanup_blocks_replay(self):
        def rejected(api,row,on_created):
            on_created(90);raise submit.ReviewUnavailable('Synthetic mismatch')
        self.create.side_effect=rejected;self.disable.return_value=False
        ready=self.actions.prepare('5123456',self.selection)
        result=self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertEqual(result['state'],'unconfirmed');self.assertTrue(result['sms_cleanup_pending'])
        self.assertFalse(result['ticket_update_attempted']);self.assertFalse(self.api.writes)
        with self.assertRaises(submit.NoteUnconfirmed):self.actions.prepare('5123456',self.selection)

    def test_interrupted_create_recovery_finds_exact_rule_read_only_and_requires_disabled_rule(self):
        self.create.side_effect=TimeoutError()
        ready=self.actions.prepare('5123456',self.selection)
        self.actions.submit(ready['approval_id'],'5123456',self.selection)
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        rule={'id':90,**sms.one_time_rule({**row,'state':'submitting'})};reads=[]
        def read(method,path):
            self.assertEqual(method,'GET');reads.append(path)
            if path=='/api/v2/users/me.json':return {'user':self.api.actor}
            if path=='/api/v2/triggers/90.json':return {'trigger':copy.deepcopy(rule)}
            self.assertEqual(path,f"/api/v2/triggers/search.json?query={row['id']}&per_page=10")
            return {'triggers':[copy.deepcopy(rule)],'next_page':None}
        with patch.object(self.api,'_request',side_effect=read):
            result=self.actions.verify(ready['approval_id'],'5123456')
            self.assertEqual(result['state'],'unconfirmed');self.assertTrue(result['sms_cleanup_pending'])
            self.assertEqual(result['sms_trigger_id'],90)
            rule['active']=False
            result=self.actions.verify(ready['approval_id'],'5123456')
            self.assertEqual(result['state'],'stale');self.assertFalse(result['sms_cleanup_pending'])
        self.assertFalse(self.api.writes);self.create.assert_called_once();self.disable.assert_not_called()

    def test_only_known_rule_defaults_and_order_are_normalized(self):
        ready=self.actions.prepare('5123456',self.selection)
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        expected=sms.one_time_rule({**row,'state':'submitting'});saved=copy.deepcopy(expected)
        for condition in saved['conditions']['all']:
            if condition['field'] in {'update_type','comment_is_public'}:condition.pop('operator')
        saved['conditions']['all'].reverse();self.assertTrue(sms.rule_matches(saved,expected))
        for change in ('nonce','missing','extra','operator','any','action','form'):
            altered=copy.deepcopy(saved)
            if change=='nonce':altered['conditions']['all'][-1]['value']='sms'
            elif change=='missing':altered['conditions']['all'].pop()
            elif change=='extra':altered['conditions']['all'].append({'field':'priority','operator':'is','value':'high'})
            elif change=='operator':altered['conditions']['all'][0]['operator']='is_not'
            elif change=='any':altered['conditions']['any']=[{'field':'priority','operator':'is','value':'high'}]
            elif change=='form':
                next(v for v in altered['conditions']['all'] if v['field']=='ticket_form_id')['value']=str(ACCESS_REQUESTS_FORM)
            else:altered['actions'].pop()
            with self.subTest(change=change):self.assertFalse(sms.rule_matches(altered,expected))

    def test_one_time_rule_requires_the_exact_reviewed_supported_form(self):
        ready=self.actions.prepare('5123456',self.selection)
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        row['state']='submitting'
        for form in (sms.SUPPORT_FORM,ACCESS_REQUESTS_FORM):
            row['context']['ticket']['ticket_form_id']=form
            rule=sms.one_time_rule(row)
            self.assertEqual([v for v in rule['conditions']['all'] if v['field']=='ticket_form_id'],
                             [{'field':'ticket_form_id','operator':'is','value':str(form)}])
        for form in (999,None,str(sms.SUPPORT_FORM),True,[],{}):
            row['context']['ticket']['ticket_form_id']=form
            with self.subTest(form=form),self.assertRaises(submit.ReviewUnavailable):sms.one_time_rule(row)

    def test_recovery_rejects_a_rule_for_a_different_form(self):
        ready=self.actions.prepare('5123456',self.selection)
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        row.update(state='submitting',sms_trigger_id=90)
        saved={'id':90,**sms.one_time_rule(row)}
        row['context']['ticket']['ticket_form_id']=ACCESS_REQUESTS_FORM
        with patch.object(self.api,'_request',return_value={'trigger':saved}) as read:
            self.assertIsNone(sms.recover_rule(self.api,row))
        read.assert_called_once_with('GET','/api/v2/triggers/90.json')
        self.assertFalse(self.api.writes)

    def test_create_records_returned_id_before_semantic_validation_rejects_response(self):
        ready=self.actions.prepare('5123456',self.selection)
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        row['state']='submitting';saved={'id':90,**sms.one_time_rule(row)};saved['conditions']['all'].pop()
        recorded=[]
        with patch.object(sms,'open_response',return_value={'trigger':saved}),self.assertRaises(submit.ReviewUnavailable):
            CREATE_RULE(SimpleNamespace(headers={'Authorization':'Basic synthetic'}),row,on_created=recorded.append)
        self.assertEqual(recorded,[90])

    def test_ambiguous_ticket_write_is_not_replayed(self):
        self.api.fail=TimeoutError;ready=self.actions.prepare('5123456',self.selection)
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',self.selection)['state'],'unconfirmed')
        self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1);self.create.assert_called_once()

    def test_cleanup_failure_is_visible_but_never_replays_sms(self):
        self.disable.side_effect=TimeoutError;ready=self.actions.prepare('5123456',self.selection)
        result=self.actions.submit(ready['approval_id'],'5123456',self.selection)
        self.assertTrue(result['sms_cleanup_pending']);self.assertEqual(result['state'],'confirmed')
        self.actions.submit(ready['approval_id'],'5123456',self.selection);self.assertEqual(len(self.api.writes),1)

    def test_literal_json_handles_quotes_newlines_unicode_without_liquid_expansion(self):
        ready=self.actions.prepare('5123456',{**self.selection,'body':'Hi "Alex"!\nA backslash: \\ and café.'})
        with self.actions._connect() as db:row=self.actions._load(db,ready['approval_id'],'5123456')
        row['state']='submitting';rule=sms.one_time_rule(row)
        body=json.loads(rule['actions'][0]['value'][1]);self.assertEqual(body['message'],row['body'])
        self.assertEqual(body['ticket_id'],'5123456');self.assertEqual(body['customer_number'],'+12025550109')
        self.assertIn({'field':'current_tags','operator':'includes','value':sms.action_tag(row)},rule['conditions']['all'])
        predicates=[condition for condition in rule['conditions']['all'] if condition['field']=='current_tags']
        matches=lambda tags:all(any(tag in tags for tag in condition['value'].split()) for condition in predicates)
        self.assertFalse(matches(['sms']), 'An ordinary SMS ticket must never fire the one-time rule')
        self.assertFalse(matches(['sms','skill_router_sms_'+'0'*32]))
        self.assertTrue(matches(['sms',sms.action_tag(row)]))
        self.assertIn({'field':'comment_is_public','operator':'is','value':True},rule['conditions']['all'])
        self.assertIn({'field':'update_type','operator':'is','value':'Change'},rule['conditions']['all'])
        self.assertIn({'field':'via_id','operator':'is','value':'5'},rule['conditions']['all'])
        self.assertNotIn('role',{condition['field'] for condition in rule['conditions']['all']})
        self.assertEqual(rule['actions'][1],{'field':'remove_tags','value':sms.action_tag(row)})
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',{**self.selection,'body':'{{ticket.requester.email}}'})


class DispatchReceiptTests(unittest.TestCase):
    def test_known_invocation_skips_listing_and_checks_later_successful_attempt(self):
        row={'created':1000,'ticket_id':'5123456','sms_invocation_id':'A'*26,'body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        payload=sms.webhook_payload(row)
        attempts=[{'request':{'payload':payload},'status':'failed','status_code':500},
                  {'request':{'payload':payload},'status':'success','status_code':200}]
        with patch.object(sms,'open_response',return_value={'attempts':attempts}) as read:
            result=sms.dispatch_receipt(SimpleNamespace(headers={}),row)
        self.assertEqual(result['delivery_state'],'sms_webhook_accepted')
        self.assertEqual(read.call_count,1)
        self.assertTrue(read.call_args.args[1].full_url.endswith('/invocations/'+'A'*26+'/attempts'))

    def test_receipt_query_pairs_required_time_filters_and_bounds_old_attempt(self):
        row={'created':1000,'sms_put_at':1010,'ticket_id':'5123456','body':'Synthetic SMS','context':{'sms':{}}}
        calls=[]
        def response(api,request):
            calls.append(request);return {'invocations':[]}
        with patch.object(sms,'open_response',side_effect=response),patch.object(sms.time,'time',return_value=9999),patch.object(sms.time,'sleep') as slept:
            self.assertEqual(sms.dispatch_receipt(SimpleNamespace(headers={}),row)['delivery_state'],'sms_webhook_unconfirmed')
        self.assertEqual(slept.call_count,sms.RECEIPT_POLLS-1,'A genuinely missing invocation is re-read a bounded number of times')
        query=parse_qs(urlsplit(calls[0].full_url).query)
        self.assertEqual(query['filter[from_ts]'],['1970-01-01T00:16:49Z'])
        self.assertEqual(query['filter[to_ts]'],['1970-01-01T00:21:50Z'])
        self.assertEqual(query['sort'],['latest_completed_at'])
        self.assertTrue(all(call.get_method()=='GET' for call in calls))

    def test_an_invocation_recorded_a_moment_later_is_not_reported_as_unconfirmed(self):
        row={'created':1000,'sms_put_at':1010,'ticket_id':'5123456','body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        api=SimpleNamespace(headers={'Authorization':'Basic synthetic'})
        payload=sms.webhook_payload(row)
        # The trigger fires asynchronously: the first look finds nothing recorded.
        responses=[{'invocations':[]},{'invocations':[{'id':'B'*26}]},
                   {'attempts':[{'request':{'payload':payload},'status':'success','status_code':200}]}]
        with patch.object(sms,'open_response',side_effect=responses),patch.object(sms.time,'sleep') as slept:
            result=sms.dispatch_receipt(api,row)
        self.assertEqual(result['delivery_state'],'sms_webhook_accepted',
            'A send that already went out must not be reported as an unconfirmed handoff')
        self.assertEqual(result['sms_invocation_id'],'B'*26)
        self.assertEqual(slept.call_count,1,'Only a missing record is re-read, and only after a bounded pause')

    def test_a_recorded_invocation_is_never_delayed_by_the_retry(self):
        row={'created':1000,'sms_put_at':1010,'ticket_id':'5123456','body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        api=SimpleNamespace(headers={'Authorization':'Basic synthetic'})
        payload=sms.webhook_payload(row)
        responses=[{'invocations':[{'id':'C'*26}]},
                   {'attempts':[{'request':{'payload':payload},'status':'success','status_code':200}]}]
        with patch.object(sms,'open_response',side_effect=responses),patch.object(sms.time,'sleep') as slept:
            self.assertEqual(sms.dispatch_receipt(api,row)['delivery_state'],'sms_webhook_accepted')
        self.assertEqual(slept.call_count,0,'A recorded invocation is read once with no pause')

    def test_unrelated_account_traffic_does_not_end_receipt_polling(self):
        row={'created':1000,'sms_put_at':1010,'ticket_id':'5123456','body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        payload=sms.webhook_payload(row)
        success=lambda value:{'attempts':[{'request':{'payload':value},'status':'success','status_code':200}]}
        responses=[{'invocations':[{'id':'A'*26}]},success({**payload,'message':'Other synthetic reply'}),
                   {'invocations':[{'id':'B'*26}]},success(payload)]
        with patch.object(sms,'open_response',side_effect=responses) as read,patch.object(sms.time,'sleep') as slept:
            result=sms.dispatch_receipt(SimpleNamespace(headers={}),row)
        self.assertEqual(result,{'delivery_state':'sms_webhook_accepted','sms_invocation_id':'B'*26})
        self.assertEqual(slept.call_count,1)
        self.assertTrue(all(call.args[1].get_method()=='GET' for call in read.call_args_list))

    def test_payload_matched_pending_attempt_is_rechecked_without_another_send(self):
        row={'created':1000,'ticket_id':'5123456','body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        payload=sms.webhook_payload(row)
        responses=[{'invocations':[{'id':'A'*26}]},
                   {'attempts':[{'request':{'payload':payload},'status':'failed','status_code':500}]},
                   {'attempts':[{'request':{'payload':payload},'status':'success','status_code':200}]}]
        with patch.object(sms,'open_response',side_effect=responses) as read,patch.object(sms.time,'sleep') as slept:
            result=sms.dispatch_receipt(SimpleNamespace(headers={}),row)
        self.assertEqual(result['delivery_state'],'sms_webhook_accepted')
        self.assertEqual(slept.call_count,1)
        self.assertTrue(read.call_args_list[-1].args[1].full_url.endswith('/invocations/'+'A'*26+'/attempts'))
        self.assertTrue(all(call.args[1].get_method()=='GET' for call in read.call_args_list))

    def test_poll_window_advances_but_never_leaves_the_original_attempt(self):
        row={'created':1000,'sms_put_at':1010,'ticket_id':'5123456','body':'Synthetic SMS','context':{'sms':{}}}
        with patch.object(sms,'open_response',return_value={'invocations':[]}) as read, \
                patch.object(sms.time,'time',side_effect=[1010,1012,1014]),patch.object(sms.time,'sleep'):
            result=sms.dispatch_receipt(SimpleNamespace(headers={}),row)
        queries=[parse_qs(urlsplit(call.args[1].full_url).query) for call in read.call_args_list]
        self.assertEqual([q['filter[to_ts]'][0] for q in queries],
                         ['1970-01-01T00:16:51Z','1970-01-01T00:16:53Z','1970-01-01T00:16:55Z'])
        self.assertEqual(len({q['filter[from_ts]'][0] for q in queries}),1)
        self.assertEqual(result['delivery_state'],'sms_webhook_unconfirmed')

    def test_only_unrelated_receipts_remain_unconfirmed_after_the_bound(self):
        row={'created':1000,'ticket_id':'5123456','body':'Synthetic SMS',
             'context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        wrong={**sms.webhook_payload(row),'ticket_id':'5123457'}
        responses=[{'invocations':[{'id':'A'*26}]},
                   {'attempts':[{'request':{'payload':wrong},'status':'success','status_code':200}]}]*sms.RECEIPT_POLLS
        with patch.object(sms,'open_response',side_effect=responses) as read,patch.object(sms.time,'sleep') as slept:
            result=sms.dispatch_receipt(SimpleNamespace(headers={}),row)
        self.assertEqual(result,{'delivery_state':'sms_webhook_unconfirmed'})
        self.assertEqual(read.call_count,2*sms.RECEIPT_POLLS)
        self.assertEqual(slept.call_count,sms.RECEIPT_POLLS-1)

    def test_exact_webhook_request_and_success_are_required(self):
        row={'created':1000,'ticket_id':'5123456','body':'Synthetic SMS','context':{'sms':{'sender':'+12025550108','to':'+12025550109','customer_uuid':CUSTOMER}}}
        api=SimpleNamespace(headers={'Authorization':'Basic synthetic'})
        payload=sms.webhook_payload(row)
        for changes,expected in [({},'sms_webhook_accepted'),({'status_code':500},'sms_webhook_unconfirmed'),({'status':'failed'},'sms_webhook_unconfirmed')]:
            attempt={'request':{'payload':payload},'status':'success','status_code':200,**changes}
            with patch.object(sms,'open_response',side_effect=[{'invocations':[{'id':'A'*26}]},{'attempts':[attempt]}]):
                self.assertEqual(sms.dispatch_receipt(api,row,polls=1)['delivery_state'],expected)
        wrong={**payload,'customer_number':'+12025550110'}
        with patch.object(sms,'open_response',side_effect=[{'invocations':[{'id':'A'*26}]},{'attempts':[{'request':{'payload':wrong},'status':'success','status_code':200}]}]):
            self.assertEqual(sms.dispatch_receipt(api,row,polls=1)['delivery_state'],'sms_webhook_unconfirmed')


class FullProviderFlowTests(unittest.TestCase):
    def test_real_context_approval_transport_and_receipts_with_only_fake_http(self):
        self.run_flow()

    def test_operator_session_and_separate_sms_service_use_distinct_verified_api_identities(self):
        self.run_flow(delegated=True)

    def test_access_requests_preserves_the_draft_and_dispatches_on_its_exact_form(self):
        self.run_flow(form_id=ACCESS_REQUESTS_FORM)

    def test_access_requests_uses_the_same_separate_verified_service(self):
        self.run_flow(delegated=True,form_id=ACCESS_REQUESTS_FORM)

    def test_form_change_after_review_invalidates_approval_before_any_write(self):
        self.run_flow(form_id=ACCESS_REQUESTS_FORM,changed_form_id=sms.SUPPORT_FORM)

    def run_flow(self, delegated=False,form_id=sms.SUPPORT_FORM,changed_form_id=None):
        """Exercise the real API classes, not a canned allowed-SMS context."""
        fixture=FakeAPI();ticket=fixture.ticket
        ticket.update(ticket_form_id=form_id,requester_id=43,group_id=10,tags=['sms','keep'],via={'channel':'api'})
        ticket['custom_fields'] += [{'id':sms.SENDER_FIELD,'value':'+12025550108'},
            {'id':sms.RECIPIENT_FIELD,'value':'+12025550109'},{'id':sms.CHANNEL_FIELD,'value':'sms'}]
        actor={**fixture.actor,'role':'agent' if delegated else 'admin','active':True}
        service_actor={**actor,'id':99,'role':'admin','email':'sms-service@example.invalid'}
        requester={**fixture.requester,'role':'end-user','active':True,'external_id':CUSTOMER}
        schema={**fixture.schema,'form_id':form_id}
        calls=[];rules={};audits=[];dispatch=[]

        def response(api,request,**kwargs):
            parts=urlsplit(request.full_url);path=parts.path;method=request.get_method()
            self.assertEqual(parts.netloc,'opendoor.zendesk.com')
            calls.append((method,path))
            value=json.loads(request.data) if request.data else None
            auth=request.get_header('Authorization')
            if delegated:
                if method!='GET' and path.startswith('/api/v2/triggers') or path.startswith('/api/v2/webhooks'):
                    self.assertEqual(auth,'Basic service')
                elif method=='PUT' and path.startswith('/api/v2/tickets'):
                    self.assertEqual(auth,'Basic operator');self.assertIsNone(request.get_header('Cookie'))
                    self.assertEqual(value['ticket']['comment']['author_id'],actor['id'])
            if method=='GET':
                if path=='/api/v2/users/me.json':return {'user':copy.deepcopy(service_actor if auth=='Basic service' else actor)}
                if path=='/api/v2/users/43.json':return {'user':copy.deepcopy(requester)}
                if path=='/api/v2/tickets/5123456.json':return {'ticket':copy.deepcopy(ticket)}
                if path.endswith('/comments.json'):return {'comments':[{'id':20,'public':True,'author_id':43,'body':'Synthetic question','via':{'channel':'api'}}]}
                if path=='/api/v2/groups.json':return {'groups':[{'id':10,'name':'Support'}]}
                if path=='/api/v2/group_memberships/assignable.json':return {'group_memberships':[{'group_id':10,'user_id':42}]}
                if path=='/api/v2/users/show_many.json':return {'users':[copy.deepcopy(actor)]}
                if path==f'/api/v2/webhooks/{sms.WEBHOOK_ID}':return {'webhook':{'id':sms.WEBHOOK_ID,'status':'active',
                    'http_method':'POST','request_format':'json','endpoint':sms.WEBHOOK_ENDPOINT,'subscriptions':['conditional_ticket_events']}}
                if path=='/api/v2/triggers/90.json':return {'trigger':copy.deepcopy(rules[90])}
                if path.endswith('/audits.json'):return {'audits':copy.deepcopy(audits)}
                if path.endswith('/invocations'):return {'invocations':[{'id':'A'*26}]}
                if path.endswith('/attempts'):return {'attempts':[{'request':{'payload':copy.deepcopy(dispatch[0])},'status':'success','status_code':200}]}
            elif method=='POST' and path=='/api/v2/triggers.json':
                rules[90]={'id':90,**value['trigger']}
                # Zendesk fills these defaults in its actual create response.
                # An echo-only fake hid a successful creation from Router.
                for condition in rules[90]['conditions']['all']:
                    if condition['field'] in {'update_type','comment_is_public'}:condition.setdefault('operator','is')
                return {'trigger':copy.deepcopy(rules[90])}
            elif method=='PUT' and path=='/api/v2/tickets/5123456.json':
                update=value['ticket'];self.assertTrue(rules[90]['active']);self.assertTrue(update['safe_update'])
                self.assertEqual(update['comment']['body'],'Synthetic approved message.')
                self.assertNotIn('ticket_form_id',update,'Sending must not change the ticket form')
                self.assertEqual([v for v in rules[90]['conditions']['all'] if v['field']=='ticket_form_id'],
                                 [{'field':'ticket_form_id','operator':'is','value':str(ticket['ticket_form_id'])}])
                existing={v['id']:v['value'] for v in ticket['custom_fields']}
                existing.update({v['id']:v['value'] for v in update.get('custom_fields',[])})
                ticket['custom_fields']=[{'id':key,'value':v} for key,v in existing.items()]
                dispatch.append(json.loads(rules[90]['actions'][0]['value'][1]))
                audits.append({'id':77,'ticket_id':5123456,'author_id':42,'metadata':{'custom':update['metadata']},
                    'events':[{'id':88,'type':'Comment',**update['comment']},
                        *[{'type':'Change','field_name':str(v['id']),'value':v['value']} for v in update.get('custom_fields',[])]]})
                return {'ticket':copy.deepcopy(ticket),'audit':copy.deepcopy(audits[-1])}
            elif method=='PUT' and path=='/api/v2/triggers/90.json':
                self.assertEqual(value,{'trigger':{'active':False}})
                rules[90]['active']=False;return {'trigger':copy.deepcopy(rules[90])}
            self.fail(f'Unexpected synthetic HTTP request: {method} {path}')

        with tempfile.TemporaryDirectory() as folder:
            settings={'enabled':True,'mode':'opendoor_webhook','scope':'verified_existing_sms'}
            if delegated:settings['api_connection']={'operator_id':42,'service_actor_id':99}
            config=Path(folder)/'sms.json';config.write_text(json.dumps(settings));config.chmod(0o600)
            api=object.__new__(submit.SubmitAPI);api.headers={'Cookie':'synthetic'} if delegated else {'Authorization':'Basic synthetic'};api.session_hash='synthetic'
            actions=submit.TicketActions(Path(folder)/'actions.sqlite3',lambda:api)
            with patch.dict(os.environ,{'SKILL_ROUTER_ZENDESK_SMS_CONFIG':str(config)}), \
                 patch.object(api,'schema',return_value=copy.deepcopy(schema)), \
                 patch.object(notes,'open_response',side_effect=response), \
                 patch.object(submit,'open_response',side_effect=response), \
                 patch.object(connection,'open_response',side_effect=response), \
                 patch.object(connection,'token_credentials',side_effect=lambda path,**kw:({'Authorization':'Basic operator' if kw.get('email') else 'Basic service'},'operator-key' if kw.get('email') else 'service-key')), \
                 patch.object(sms,'open_response',side_effect=response):
                options=actions.options('5123456',defer_delivery=True)
                self.assertTrue(options['delivery_deferred']);self.assertFalse(options['context']['sms']['allowed'])
                self.assertFalse(any('/comments' in path or '/webhooks' in path for _,path in calls),
                                 'Form controls load before any provider/comment check')
                delivery=actions.delivery_options('5123456')
                self.assertTrue(delivery['context']['sms']['allowed']);self.assertFalse(delivery['context']['email']['allowed'])
                self.assertEqual(options['system_values']['assignee_id'],42)
                if delegated:
                    self.assertEqual(options['context']['actor']['id'],42)
                    self.assertEqual(delivery['context']['sms']['service_actor_id'],99)
                    self.assertEqual(api.headers,{'Cookie':'synthetic'})
                chosen={**selection('sms_reply','unchanged'),'sms_provider':'opendoor_webhook'}
                ready=actions.prepare('5123456',chosen)
                self.assertTrue(all(method=='GET' for method,_ in calls),'Opening options and review cannot write')
                self.assertEqual(ready['body'],chosen['body'],'Review must preserve the existing correct draft')
                if changed_form_id is not None:
                    ticket['ticket_form_id']=changed_form_id
                    result=actions.submit(ready['approval_id'],'5123456',chosen)
                    self.assertEqual(result['state'],'stale')
                    self.assertTrue(all(method=='GET' for method,_ in calls))
                    self.assertFalse(rules);self.assertFalse(dispatch)
                    return
                before_submit=len(calls)
                result=actions.submit(ready['approval_id'],'5123456',chosen)
                self.assertEqual(result['state'],'confirmed');self.assertEqual(result['delivery_state'],'sms_webhook_accepted')
                self.assertFalse(any(path.endswith('/audits.json') for _,path in calls[before_submit:]),
                                 'The exact returned PUT audit saves a redundant SMS read without skipping handoff or cleanup')
                writes=[call for call in calls if call[0]!='GET']
                self.assertEqual(writes,[('POST','/api/v2/triggers.json'),('PUT','/api/v2/tickets/5123456.json'),('PUT','/api/v2/triggers/90.json')])
                self.assertEqual(dispatch[0]['customer_number'],'+12025550109');self.assertFalse(rules[90]['active'])
                self.assertEqual(dispatch[0]['message'],chosen['body'])
                self.assertEqual(ticket['ticket_form_id'],form_id)
                actions.submit(ready['approval_id'],'5123456',chosen)
                actions.verify(ready['approval_id'],'5123456')
                self.assertEqual([call for call in calls if call[0]!='GET'],writes,'Repeat clicks and verification cannot resend')


if __name__=='__main__':unittest.main()
