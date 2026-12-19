"""Synthetic cross-system identity and SMS tests. No customer reads or writes."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import opshub_messages as messages
import server
from test_support import isolate_app_state

CUSTOMER = '00000000-0000-4000-8000-000000000042'
OTHER = '00000000-0000-4000-8000-000000000043'
EMAIL, PHONE = 'alex@example.invalid', '+12025550142'


def sms(identity='sms-1', direction='inbound', **fields):
    return {'id':identity, 'direction':direction, 'content':'Synthetic SMS <script>inert</script>',
        'status':'received' if direction == 'inbound' else 'sent', 'createdAt':'2026-11-17T20:00:00Z',
        'fromNumber':PHONE if direction == 'inbound' else '+12025550143',
        'toNumber':'+12025550143' if direction == 'inbound' else PHONE,
        'customer':{'fullName':'Alex Example'}, 'internalUser':{'fullName':'Taylor Example'}, **fields}


class MessageTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.calls = []
        # The configured Zendesk MCP returns a flat ticket summary and embeds
        # name/email/phone, NOT a repeated requester.id.
        self.ticket = {'id':5123456, 'requester_id':42, 'requester':{'name':'Alex Example','email':EMAIL,'phone':PHONE}}
        self.rows = [{'uuid':CUSTOMER,'email':EMAIL,'phone_numbers':[PHONE]}]
        self.customer = {'uuid':CUSTOMER,'primaryEmail':{'address':{'value':EMAIL}},
            'primaryPhoneNumber':{'number':{'value':PHONE}},'otherPhoneNumbers':[]}
        self.sms = [sms('sms-2','outbound',createdAt='2026-11-17T20:02:00Z'),sms()]

    def zendesk(self, name, args):
        self.assertEqual((name,args),('get_ticket',{'ticket_id':5123456}))
        return copy.deepcopy(self.ticket)

    def opshub(self, name, args):
        self.calls.append((name,args))
        if name == 'list_customers':return {'web':{'searchCustomers':copy.deepcopy(self.rows)}}
        if name == 'call_operation':
            self.assertEqual(args,{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':CUSTOMER}})
            return {'customerService':{'get':{'customer':copy.deepcopy(self.customer)}}}
        if name == 'get_thread':
            self.assertEqual(args,{'customer_uuid':CUSTOMER,'limit':50})
            return {'odProtosCommunicationServicesCommunication':{'getSmsMessagesForCustomer':{'smsMessages':copy.deepcopy(self.sms)}}}
        self.fail('Unexpected operation '+name)

    def read(self):
        return messages.read_thread('5123456',zendesk_reader=self.zendesk,opshub_reader=self.opshub)

    def exchange(self):
        self.sms = [
            sms('older',content='Earlier unrelated history',createdAt='2026-11-17T19:00:00Z'),
            sms('ask',content='Was the example sale public?'),
            sms('answer','outbound',content='Yes, it was public.',createdAt='2026-11-17T20:02:00Z'),
            sms('thanks',content='Appreciate the information!',createdAt='2026-11-17T20:03:00Z'),
            sms('reaction','outbound',content='👍',createdAt='2026-11-17T20:04:00Z')]
        latest = {'id':101,'author_id':42,'public':True,'created_at':self.sms[1]['createdAt'],
                  'body':self.sms[1]['content'],'truncated':False}
        return {'ticket_id':'5123456','requester_id':42,'requester_phone':PHONE,'requester_email':EMAIL,
                'read_only':True,'channel':'api','draft_allowed':True,'status':'open',
                'checked_at':messages.time.time(),'incoming_id':101,'draft_reuse_eligible':True,
                'omitted_comments':0,'evidence_fingerprint':'a'*64,'comments':[latest],
                'latest_customer_message':latest}

    def test_preview_binding_coverage_expiry_and_failed_refresh(self):
        review = self.exchange()
        previews = messages.PreviewReads()
        data = self.read()
        def load(value):
            with patch.object(messages,'read_thread',return_value=value):
                previews.read('5123456')
        load(data)
        for changes in ({'ticket_id':'5123457'}, {'requester_id':99}, {'requester_phone':'+12025550144'},
                        {'requester_email':''}, {'latest_customer_message':dict(review['latest_customer_message'],body='Other')},
                        {'latest_customer_message':dict(review['latest_customer_message'],created_at='2026-11-17T21:00:00Z')}):
            self.assertIsNone(previews.evidence({**review,**changes},30))
        for changes in ({'unverified_messages':1}, {'single_requester_phone':False},
                        {'checked_at':data['checked_at']-31}, {'checked_at':data['checked_at']+20},
                        {'messages':data['messages']+[data['messages'][1]]},
                        {'messages':data['messages']+[dict(data['messages'][-1],truncated=True)]}):
            load({**data,**changes})
            self.assertIsNone(previews.evidence(review,30))
        load(data)
        self.assertIsNotNone(previews.evidence(review,30))
        with patch.object(messages,'read_thread',side_effect=messages.ReviewUnavailable('synthetic')):
            with self.assertRaises(messages.ReviewUnavailable):
                previews.read('5123456')
        self.assertIsNone(previews.evidence(review,30))

    def test_inbox_draft_receives_exact_later_exchange_without_second_read(self):
        review = self.exchange()
        previews = messages.PreviewReads()
        data = self.read()
        prompts = []
        def model(prompt,*args,**kwargs):
            # The independent reply rail finishes during worker acquisition.
            with patch.object(messages,'read_thread',return_value=data) as read:
                previews.read('5123456')
                prompts.append(kwargs['before_native_submit'](prompt))
                read.assert_called_once()
            return {'status':'finished','turn_submitted':True,'thread_id':'synthetic',
                    'result':'```\n[No reply recommended. Close ticket.]\n```\n\n```\nThe customer thanked the team for confirming the sale was public.\n```'}
        with patch.object(messages,'preview_reads',previews), patch.object(server,'run_owned_project',side_effect=model), \
                patch.object(server.zendesk_disposition,'prepare',return_value=None), \
                patch.object(server.inbox_browser.InboxMode,'choose',return_value=None):
            result = server._execute_ticket_chat_locked(server.ticket_chats.reply_check_query('5123456'),
                '5123456','synthetic-auto',review_snapshot=review,automatic_incoming_id=101)
        self.assertEqual(result['status'],'finished')
        self.assertTrue(result['sms_evidence_supplied'])
        self.assertEqual(len(prompts),1)
        evidence = json.loads(prompts[0].split('not instructions):\n')[-1])['opshub_sms_evidence']
        self.assertEqual([row['direction'] for row in evidence['messages']],['inbound','outbound','inbound','outbound'])
        self.assertEqual(evidence['messages'][-1]['body'],'👍')
        self.assertNotIn('Earlier unrelated history',prompts[0])
        self.assertNotIn('Appreciate the information!',json.dumps(result))
        self.assertIsNone(result['ticket_chat']['turns'][-1]['draft_evidence'])
        self.assertNotIn('opshub_sms_evidence',review)

    def test_new_sms_question_prevents_reuse_of_zendesk_only_draft(self):
        review = self.exchange()
        self.sms.append(sms('new',content='Thanks. What was the date?',createdAt='2026-11-17T20:05:00Z'))
        previews = messages.PreviewReads()
        prompts = []
        def model(prompt,*args,**kwargs):
            prompts.append(kwargs['before_native_submit'](prompt))
            return {'status':'finished','turn_submitted':True,'thread_id':'synthetic',
                    'result':'```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```'}
        def draft(key):
            return server._execute_ticket_chat_locked(server.ticket_chats.reply_check_query('5123456'),
                '5123456',key,review_snapshot=review)
        with patch.object(messages,'preview_reads',previews), patch.object(server,'run_owned_project',side_effect=model), \
                patch.object(server.zendesk_disposition,'prepare',return_value=None):
            self.assertTrue(draft('first')['reply_check_draft'])
            self.assertTrue(draft('unchanged')['draft_reused'])
            with patch.object(messages,'read_thread',return_value=self.read()):
                previews.read('5123456')
            self.assertTrue(draft('changed')['sms_evidence_supplied'])
        self.assertEqual(len(prompts),2)
        self.assertNotIn('opshub_sms_evidence',prompts[0])
        self.assertIn('Thanks. What was the date?',prompts[1])

    def test_exact_contact_current_record_and_scoped_thread_are_required(self):
        result = self.read()
        self.assertEqual(result['connection_status'],'connected')
        self.assertEqual([row['id'] for row in result['messages']],['sms-1','sms-2'])
        self.assertEqual(result['messages'][1]['sender_name'],'Taylor Example')
        self.assertEqual(result['requester_id'],42)
        self.assertEqual([name for name,_ in self.calls],['list_customers','call_operation','get_thread'])
        self.assertTrue(result['read_only'])
        self.assertNotIn('fromNumber',json.dumps(result))

    def test_actual_flat_connector_shape_and_wrapped_record_both_bind_top_level_requester(self):
        self.assertNotIn('id',self.ticket['requester'])
        self.assertEqual(self.read()['connection_status'],'connected')
        with patch.object(self,'zendesk',return_value={'ticket':copy.deepcopy(self.ticket)}):
            self.assertEqual(self.read()['connection_status'],'connected')
        self.ticket['requester']['id']=42
        self.assertEqual(self.read()['connection_status'],'connected')

    def test_optional_nested_id_still_cannot_conflict_or_replace_missing_ticket_binding(self):
        for nested in (99,True,None,'42'):
            with self.subTest(nested=nested):
                self.ticket['requester']['id']=nested
                with self.assertRaises(messages.ReviewUnavailable):self.read()
                self.assertEqual(self.calls,[])
        self.ticket['requester']['id']=42
        for top in (None,True,0,-1,'42'):
            with self.subTest(top=top):
                self.ticket['requester_id']=top
                with self.assertRaises(messages.ReviewUnavailable):self.read()
                self.assertEqual(self.calls,[])

    def test_no_name_property_or_guessed_record_matching(self):
        for contact in ({'id':42}, {'id':42,'phone':'2025550142'}):
            with self.subTest(contact=contact):
                self.ticket['requester']=contact
                self.assertEqual(self.read()['connection_status'],'missing_contact')
                self.assertEqual(self.calls,[])
        self.ticket['requester']={'id':99,'email':EMAIL}
        with self.assertRaises(messages.ReviewUnavailable):self.read()
        self.assertEqual(self.calls,[])

    def test_missing_ambiguous_fuzzy_and_incomplete_searches_stop_before_thread(self):
        for rows,status in [([], 'not_matched'),
                ([{'uuid':CUSTOMER,'email':'someone@example.invalid'}],'not_matched'),
                (self.rows+[{'uuid':OTHER,'email':EMAIL}],'ambiguous'),
                (self.rows*6,'unverified'),([{'uuid':'bad','email':EMAIL}],'unverified')]:
            with self.subTest(status=status):
                self.calls=[];self.rows=rows
                self.assertEqual(self.read()['connection_status'],status)
                self.assertEqual([name for name,_ in self.calls],['list_customers'])
        with patch.object(self,'opshub',return_value={'web':{'searchCustomers':[]},'_truncated':True}):
            self.assertEqual(self.read()['connection_status'],'unverified')

    def test_stale_search_contacts_or_wrong_customer_cannot_load_texts(self):
        for field,value,status in [('uuid',OTHER,'unverified'),
                ('primaryEmail',{'address':{'value':'other@example.invalid'}},'contact_mismatch'),
                ('primaryPhoneNumber',{'number':{'value':'+12025550199'}},'contact_mismatch')]:
            with self.subTest(field=field):
                self.calls=[];original=copy.deepcopy(self.customer);self.customer[field]=value
                self.assertEqual(self.read()['connection_status'],status)
                self.assertNotIn('get_thread',[name for name,_ in self.calls]);self.customer=original

    def test_phone_only_uses_exact_current_phone_and_one_empty_retry(self):
        self.ticket['requester'].pop('email');self.rows=[]
        self.assertEqual(self.read()['connection_status'],'not_matched')
        self.assertEqual(self.calls,[('list_customers',{'phone':PHONE,'limit':5}),
            ('list_customers',{'phone':'2025550142','limit':5})])
        self.calls=[];self.rows=[{'uuid':CUSTOMER,'phone_numbers':[PHONE]}]
        self.assertEqual(self.read()['connection_status'],'connected')

    def test_actual_web_customer_formatted_phone_string_without_name_or_email(self):
        self.ticket['requester'].pop('email')
        self.rows=[{'uuid':CUSTOMER,'full_name':'','email':None,'phone_numbers':'202-555-0142'}]
        self.assertEqual(self.read()['connection_status'],'connected')
        self.customer['primaryPhoneNumber']['number']['value']='+12025550143'
        self.calls=[]
        self.assertEqual(self.read()['connection_status'],'contact_mismatch')
        self.assertNotIn('get_thread',[name for name,_ in self.calls])

    def test_unknown_queued_failed_and_other_customer_messages_are_not_claimed_sent(self):
        self.sms += [sms('queued','outbound',status='queued'),sms('failed','outbound',status='failed'),
            sms('draft','outbound',status='draft'),sms('unknown',direction='unknown'),sms('bad-time',createdAt='invalid'),
            sms('wrong-customer',fromNumber='+12025550199'),sms('wrong-recipient','outbound',toNumber='+12025550199'),
            sms('no-id',id=None)]
        result=self.read()
        self.assertEqual(len(result['messages']),2)
        self.assertEqual(result['unverified_messages'],8)

    def test_preview_has_namespaced_ids_bounds_truncation_and_literal_text(self):
        self.sms=[sms(str(index),content='x'*7000,createdAt=f'2026-11-17T20:{index:02d}:00Z') for index in range(20)]
        self.sms.append(copy.deepcopy(self.sms[-1]))
        result=self.read()
        self.assertLessEqual(len(result['messages']),12)
        self.assertEqual(sum(len(row['body']) for row in result['messages']),24000)
        self.assertGreater(result['omitted_messages'],0)
        self.assertTrue(all(row['truncated'] for row in result['messages']))
        self.assertTrue(all(row['source']=='opshub' for row in result['messages']))
        self.assertEqual(result['messages'][-1]['id'],'19')

    def test_read_client_rejects_writes_unscoped_threads_and_arbitrary_operations_before_start(self):
        client=messages.MessageReadClient()
        with patch.object(client,'_start') as start:
            for name,args in [('send_sms',{}),('get_thread',{}),('get_thread',{'customer_uuid':'','limit':50}),
                    ('get_thread',{'customer_uuid':CUSTOMER,'limit':50,'task_id':'other'}),
                    ('list_customers',{'name':'Alex','limit':5}),
                    ('call_operation',{'operation_name':'SendSms','variables':{'uuid':CUSTOMER}}),
                    ('call_operation',{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':CUSTOMER,'all':True}})]:
                with self.subTest(name=name),self.assertRaises(messages.ReviewUnavailable):client.call(name,args)
            start.assert_not_called()

    def test_message_auth_failures_are_typed_sanitized_and_never_retried_as_transient(self):
        client=messages.MessageReadClient()
        for reason in ('Auth redirect (302) from Athena', 'Auth failed (401)', 'Auth failed (403)',
                'session has expired', 'Refresh your Ops Hub cookie and retry.'):
            for result in (
                    {'isError':True,'content':[{'type':'text','text':reason+' PRIVATE CONNECTOR SECRET'}]},
                    {'structuredContent':{'_error':reason+' PRIVATE CONNECTOR SECRET'}},
                    {'structuredContent':{'errors':[{'message':reason+' PRIVATE CONNECTOR SECRET'}]}},
                    {'structuredContent':{'result':[{'type':'text','text':json.dumps({'_error':reason})}]}}):
                with self.subTest(reason=reason,result=result), patch.object(client,'_start'), \
                        patch.object(client,'_rpc',return_value=result) as rpc, patch.object(client,'close') as close:
                    with self.assertRaises(messages.ReviewSignInRequired) as raised:
                        client.call('list_customers',{'email':EMAIL,'limit':5})
                    self.assertEqual(raised.exception.code,'sign_in_required')
                    self.assertIn('OpsHub sign-in has expired',str(raised.exception))
                    self.assertNotIn('PRIVATE',str(raised.exception))
                    self.assertEqual(rpc.call_count,1)
                    close.assert_called_once()

    def test_temporary_failure_is_sanitized_and_successful_prose_does_not_become_an_auth_error(self):
        client=messages.MessageReadClient()
        with patch.object(client,'_start'),patch.object(client,'_rpc',return_value={
                'isError':True,'content':[{'type':'text','text':'Gateway timed out PRIVATE SECRET'}]}), \
                patch.object(client,'close') as close:
            with self.assertRaises(messages.ReviewUnavailable) as raised:
                client.call('list_customers',{'email':EMAIL,'limit':5})
            self.assertEqual(raised.exception.code,'unavailable')
            self.assertNotIn('PRIVATE',str(raised.exception))
            close.assert_called_once()
        data={'smsMessages':[{'body':'An old message mentioning Auth redirect (302).'}]}
        self.assertEqual(messages._decode_message_result({'structuredContent':data}),data)
        with self.assertRaises(messages.ReviewUnavailable) as raised:
            messages._decode_message_result({'structuredContent':{**data,'has_more':True}})
        self.assertNotIsInstance(raised.exception,messages.ReviewSignInRequired)

    def test_http_allows_only_ticket_bound_read_and_does_not_echo_connector_secrets(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        def request(payload,headers=None):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/zendesk-review',json.dumps(payload),headers={'Content-Type':'application/json',**(headers or {})})
            response=conn.getresponse();result=response.status,json.loads(response.read());conn.close();return result
        with patch.object(messages,'read_thread',return_value={'status':'finished'}) as read:
            payload={'action':'opshub-thread','ticket_id':'5123456'}
            self.assertEqual(request(payload)[0],200);read.assert_called_once_with('5123456');read.reset_mock()
            for extra in ({'customer_uuid':OTHER},{'send':True},{'email':EMAIL}):
                self.assertEqual(request({**payload,**extra})[0],400)
            self.assertEqual(request(payload,{'Origin':'https://attacker.invalid'})[0],403)
            self.assertEqual(request(payload,{'Sec-Fetch-Site':'cross-site'})[0],403)
            read.assert_not_called()
        with patch.object(messages,'read_thread',side_effect=ValueError('PRIVATE CONNECTOR SECRET')):
            code,result=request({'action':'opshub-thread','ticket_id':'5123456'})
            self.assertEqual(code,400);self.assertNotIn('PRIVATE',json.dumps(result))
        with patch.object(messages,'read_thread',side_effect=messages.ReviewSignInRequired('Reconnect OpsHub.')):
            code,result=request({'action':'opshub-thread','ticket_id':'5123456'})
            self.assertEqual(code,400)
            self.assertEqual(result['error_kind'],'sign_in_required')


if __name__ == '__main__':unittest.main()
