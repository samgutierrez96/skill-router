"""Synthetic note-status recovery only. Never read a real customer or browser."""
import copy
from datetime import datetime, timezone
from http.client import HTTPConnection
import json
import threading
import time
import unittest
from unittest.mock import patch

import note_status
import note_receipts
import server
from test_note_receipts import BODY, NOTE
from test_support import isolate_app_state
from zendesk_review import ReviewUnavailable

CUSTOMER = '00000000-0000-4000-8000-000000000042'
OTHER = '00000000-0000-4000-8000-000000000043'
PHONE = '+12025550142'
URL = 'https://opshub.apps.opendoor.com/customers/' + CUSTOMER
QUERY = '+1 202-555-0142\nSeller called about their offer. post it'
WARNING = 'The phone lookup still returns no match, so the note remains unposted. Please send the new account’s OpsHub customer-page link.'


class ReadTests(unittest.TestCase):
    def setUp(self):
        self.started = time.time() - 300
        self.calls = []
        # Match the actual WebCustomer contract: blank name/email are valid,
        # and phone_numbers is a formatted String rather than an E.164 list.
        self.customers = [{'uuid':CUSTOMER, 'full_name':'', 'email':None, 'phone_numbers':'202-555-0142'}]
        self.profile = {'uuid':CUSTOMER, 'primaryPhoneNumber':{'number':{'value':PHONE}},
            'primaryEmail':{'address':{'value':'caller@example.invalid'}}, 'otherPhoneNumbers':[]}
        self.notes = [{'id':'synthetic-note', 'body':BODY, 'contextIdentifier':CUSTOMER,
            'createdAt':datetime.fromtimestamp(self.started + 100, timezone.utc).isoformat()}]
        self.total = None

    def reader(self, name, args):
        self.calls.append((name, copy.deepcopy(args)))
        if name == 'list_customers':
            return {'web':{'searchCustomers':copy.deepcopy(self.customers)}}
        if args.get('operation_name') == 'GetRespondToSmsCustomer':
            self.assertEqual(args['variables'], {'uuid':CUSTOMER})
            return {'customerService':{'get':{'customer':copy.deepcopy(self.profile)}}}
        self.assertEqual((name, args), ('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':[CUSTOMER]}}))
        return {'notes':{'searchNotes':{'notes':copy.deepcopy(self.notes),
            'numResults':len(self.notes) if self.total is None else self.total}}}

    def check(self, **kwargs):
        return note_status.check(NOTE, QUERY, self.started, reader=self.reader, **kwargs)

    def test_filed_call_window_does_not_require_unrelated_older_pages(self):
        rows=[{'contextIdentifier':CUSTOMER,'id':str(i),
               'createdAt':datetime.fromtimestamp(self.started-120-i,timezone.utc).isoformat()}
              for i in range(20)]
        def check(values, **flags):
            def read(name, args):
                self.assertEqual(name,'call_operation')
                self.assertEqual(args,{'operation_name':'SearchAcqNotes','variables':{
                    'contextType':'CONTACT','contextIdentifiers':[CUSTOMER],
                    'paginationRequest':{'first':20},'orderings':[{'column':'CREATED_AT','isAscending':False}]}})
                return {'notes':{'searchNotes':{'notes':values,'numResults':315}},**flags}
            return note_status.no_notes_since_call(CUSTOMER,self.started,read)
        self.assertTrue(check(rows))
        self.assertFalse(check(rows, truncated=True))
        self.assertFalse(check(rows[:-1]))
        self.assertFalse(check(rows[::-1]))
        for change in ({'contextIdentifier':OTHER},{'contextType':'WEB_FLIP'},{'id':'1'},
                       {'createdAt':'bad'},{'createdAt':self.notes[0]['createdAt']}):
            self.assertFalse(check([{**rows[0],**change},*rows[1:]]))
        self.assertFalse(note_status.no_notes_since_call(CUSTOMER,None,self.fail))

    def test_missing_create_receipt_is_recovered_from_exact_current_customer_body_and_call_time(self):
        result = self.check()
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(result['receipt'], {'note_id':'synthetic-note', 'customer_url':URL,
            'body_sha256':note_receipts.body_hash(BODY)})
        self.assertEqual([name for name, _ in self.calls], ['list_customers','call_operation','call_operation'])
        self.assertEqual(self.calls[0],('list_customers',{'phone':'2025550142','limit':5}))
        self.assertTrue(result['read_only'])
        self.assertNotIn(BODY, json.dumps(result))
        self.assertNotIn(PHONE, json.dumps(result))

    def test_formatter_filled_link_matches_the_retained_preview_but_content_must_match(self):
        # The owner's formatter injects the evidenced Slack message and the
        # property link into Follow Up Link after the retained preview. That is
        # the same post, not a different note.
        slack = 'https://opendoor.slack.com/archives/CTEST/p1234567890123456'
        prop = 'https://opshub.apps.opendoor.com/property/synthetic-property'
        posted = BODY.replace('Follow Up Link: N/A', 'Follow Up Link: ' + slack + '\n' + prop)
        self.assertTrue(note_status.same_note(BODY, posted))
        # Real content drift still fails, in the note body and in the link line.
        self.assertFalse(note_status.same_note(BODY, posted.replace('Offer status.', 'A different concern.')))
        self.assertFalse(note_status.same_note(BODY, BODY.replace('Follow Up Link: N/A',
            'Follow Up Link: ' + slack + '\nAn unrelated sentence.')))
        # A preview that left the line unfilled cannot name the link the
        # formatter used, so any link-only fill still matches it.
        self.assertTrue(note_status.same_note(BODY, posted.replace(slack, slack + '0')))
        self.assertTrue(note_status.same_note(BODY, BODY))
        # A fenced copy is the same note; an unrelated body is not.
        self.assertTrue(note_status.same_note(BODY, NOTE))
        self.assertFalse(note_status.same_note(BODY, BODY.replace('Seller called.', 'Buyer called.')))
        self.assertIsNone(note_status.note_shape('not a note'))

    def test_current_read_matches_a_formatter_filled_note_without_reposting(self):
        slack = 'https://opendoor.slack.com/archives/CTEST/p1234567890123456'
        posted = BODY.replace('Follow Up Link: N/A', 'Follow Up Link: ' + slack)
        self.notes[0]['body'] = posted
        result = self.check(customer_url=URL)
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(result['receipt']['body_sha256'], note_receipts.body_hash(posted))
        self.assertNotIn(posted, json.dumps(result))

    def composed_check(self, retained, live_bodies, **kwargs):
        """Run the checker with a composed retained draft and live note bodies."""
        self.notes = [{**self.notes[0], 'id':f'note-{index}', 'body':body}
                      for index, body in enumerate(live_bodies)]
        return note_status.check('```\n' + retained + '\n```', QUERY, self.started,
            reader=self.reader, **kwargs)

    def test_reworded_post_sharing_the_composed_address_still_confirms_this_call(self):
        # The real saved case: the posted note was reworded before posting, so
        # its text can never equal the retained draft. It still carries the
        # Property Address this workflow composed for the call.
        composed = BODY.replace('Property Address: N/A',
            'Property Address: 108 NE Hidden Meadow Ln, Lees Summit, MO 64064')
        reworded = composed.replace('Answered the question.',
            'Follow-up is in the existing thread; the cover notification remains unsent.')
        self.assertFalse(note_status.same_note(reworded, composed))
        result = self.composed_check(composed, [reworded])
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(result['receipt']['body_sha256'], note_receipts.body_hash(reworded))

    def test_a_different_address_on_the_same_customer_never_confirms(self):
        composed = BODY.replace('Property Address: N/A',
            'Property Address: 108 NE Hidden Meadow Ln, Lees Summit, MO 64064')
        other = composed.replace('108 NE Hidden Meadow Ln, Lees Summit, MO 64064',
            '999 Other St, Elsewhere, MO 00000').replace('Answered the question.', 'Another call entirely.')
        self.assertNotEqual(self.composed_check(composed, [other])['state'], 'confirmed')

    def test_two_notes_sharing_the_composed_address_stay_unconfirmed(self):
        # The fallback is an identity, not a permission: ambiguity still fails.
        composed = BODY.replace('Property Address: N/A',
            'Property Address: 108 NE Hidden Meadow Ln, Lees Summit, MO 64064')
        live = [composed.replace('Answered the question.','First outcome.'),
                composed.replace('Answered the question.','Second outcome.')]
        self.assertNotEqual(self.composed_check(composed, live)['state'], 'confirmed')

    def test_retained_receipt_readback_confirms_the_record_without_the_note_text(self):
        receipt = {'note_id':'synthetic-note', 'customer_url':URL,
            'body_sha256':note_receipts.body_hash(BODY)}
        found = note_status.confirm_receipt(receipt, QUERY, self.started, reader=self.reader)
        self.assertEqual(found, {'state':'confirmed', 'message':'Recorded OpsHub note verified. Nothing was posted again.',
            'read_only':True, 'duration_ms':found['duration_ms'], 'receipt':receipt})
        self.assertEqual([name for name,_ in self.calls], ['call_operation'])
        # A changed body, a foreign note id, or an unusable target stays unconfirmed.
        for wrong in ({**receipt, 'body_sha256':'0'*64}, {**receipt, 'note_id':'other-note'},
                {**receipt, 'customer_url':'https://example.invalid/customers/'+OTHER}):
            with self.subTest(wrong=wrong):
                self.calls = []
                self.assertNotEqual(note_status.confirm_receipt(wrong, QUERY, self.started, reader=self.reader)['state'], 'confirmed')

    def test_search_string_and_legacy_list_contacts_still_require_current_profile(self):
        for value in ['202-555-0142','(202) 555-0142','+1 202-555-0142','12025550142',
                ['+12025550142'], ['202-555-0142'], '202-555-0143, 202-555-0142']:
            with self.subTest(value=value):
                self.calls=[];self.customers[0]['phone_numbers']=value
                self.assertEqual(self.check()['state'],'confirmed')
                self.assertEqual(self.calls[1][1]['operation_name'],'GetRespondToSmsCustomer')
        for value in ['other 2025550142 record',None,{'number':PHONE},'+12025550143']:
            with self.subTest(value=value):
                self.calls=[];self.customers[0]['phone_numbers']=value
                self.assertNotEqual(self.check()['state'],'confirmed')
                self.assertEqual(len(self.calls),1)

    def test_retained_receipt_cannot_bypass_current_caller_full_body_or_call_time(self):
        receipt = {'note_id':'synthetic-note', 'customer_url':URL,
                   'body_sha256':note_receipts.body_hash(BODY)}
        self.assertEqual(self.check(receipt=receipt)['state'], 'confirmed')
        self.assertEqual([args.get('operation_name', name) for name,args in self.calls],
                         ['GetRespondToSmsCustomer','SearchAcqNotes'])
        original = copy.deepcopy(self.notes)
        for kind in ('old','changed','missing','other-id','wrong-caller','incomplete'):
            with self.subTest(kind=kind):
                self.notes = copy.deepcopy(original)
                self.profile['primaryPhoneNumber']['number']['value'] = PHONE
                self.total = None
                if kind == 'old':self.notes[0]['createdAt'] = datetime.fromtimestamp(self.started-3*86400, timezone.utc).isoformat()
                elif kind == 'changed':self.notes[0]['body'] = BODY + ' Different call.'
                elif kind == 'missing':self.notes = []
                elif kind == 'other-id':self.notes[0]['id'] = 'other-note'
                elif kind == 'wrong-caller':self.profile['primaryPhoneNumber']['number']['value'] = '+12025550143'
                else:self.total = 50
                self.assertNotEqual(self.check(receipt=receipt)['state'], 'confirmed')

    def test_caller_extraction_does_not_treat_support_contact_or_url_as_the_caller(self):
        for value in ['+1 202-555-0142', '(202) 555-0142', '2025550142', 'Phone: 202-555-0142']:
            self.assertEqual(note_status.caller_contact(value)['phone'], PHONE)
        self.assertEqual(note_status.caller_contact('Agent called. Send their listing agreement to support@example.invalid.'),
            {'phone':'', 'email':''})
        self.assertEqual(note_status.caller_contact('https://example.invalid/2025550142'), {'phone':'','email':''})
        self.assertEqual(note_status.caller_contact('Caller email: caller@example.invalid')['email'], 'caller@example.invalid')
        self.assertEqual(note_status.caller_contact('Agent called. Send listing agreements here:\nsupport@example.invalid')['email'],'')
        self.assertEqual(note_status.caller_contact('caller@example.invalid\nAgent called.')['email'],'caller@example.invalid')
        self.assertEqual(note_status.caller_contact('```\n+1 202-555-0142\n```'),{'phone':'','email':''})

    def test_zero_ambiguous_or_truncated_customers_never_read_notes(self):
        for rows in [[], self.customers*2 + [{**self.customers[0], 'uuid':OTHER}], self.customers*5,
                [{'uuid':CUSTOMER,'phone_numbers':['+12025550143']}]]:
            with self.subTest(rows=rows):
                self.calls=[]; self.customers=rows
                self.assertNotEqual(self.check()['state'], 'confirmed')
                self.assertFalse(any(args.get('operation_name') == 'SearchAcqNotes' for _, args in self.calls))

    def test_changed_profile_empty_different_old_duplicate_or_incomplete_notes_stay_unconfirmed(self):
        original = copy.deepcopy(self.notes)
        variants = [[], [{**original[0], 'body':BODY+' changed'}], original*2,
            [{**original[0], 'contextIdentifier':OTHER}], [{**original[0], 'createdAt':None}],
            [{**original[0], 'createdAt':datetime.fromtimestamp(self.started-3600,timezone.utc).isoformat()}],
            [{**original[0], 'contextType':'PROPERTY'}]]
        for rows in variants:
            with self.subTest(rows=rows):
                self.notes=rows
                self.assertNotEqual(self.check()['state'], 'confirmed')
        self.notes=original; self.total=100
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.total=None; self.calls=[]
        self.profile['primaryPhoneNumber']['number']['value']='+12025550143'
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.assertEqual(len(self.calls),2)

    def test_connection_failures_never_leak_errors_or_retry_writes(self):
        with patch.object(note_status.client,'call',side_effect=ReviewUnavailable('PRIVATE-CONNECTOR-PAYLOAD')) as read:
            result=note_status.check(NOTE,QUERY,self.started)
        self.assertEqual(result['state'],'unavailable')
        self.assertNotIn('PRIVATE',json.dumps(result)); read.assert_called_once()

    def test_pasted_customer_requires_current_profile_and_no_name_discovery(self):
        result=self.check(customer_url=URL)
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(len(self.calls),2)
        self.calls=[]
        result=note_status.check(NOTE,'Caller Example',self.started,reader=self.reader)
        self.assertEqual(result['state'],'unconfirmed'); self.assertEqual(self.calls,[])

    def test_transport_blocks_writes_and_extra_inputs_before_starting(self):
        client=note_status.StatusReadClient()
        with patch.object(client,'_start') as start:
            for name,args in [('create_acq_note',{}),('get_thread',{'customer_uuid':CUSTOMER,'limit':50}),
                    ('list_customers',{'name':'Example','limit':5}),
                    ('call_operation',{'operation_name':'CreateCustomerNote','variables':{}}),
                    ('call_operation',{'operation_name':'SearchAcqNotes','variables':{'contextType':'PROPERTY','contextIdentifiers':[CUSTOMER]}}),
                    ('call_operation',{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':CUSTOMER},'dry_run':False})]:
                with self.subTest(name=name,args=args), self.assertRaises(ReviewUnavailable):
                    client.call(name,args)
            start.assert_not_called()

    def test_only_stale_lookup_question_is_resolved_not_independent_choices(self):
        self.assertTrue(note_status.lookup_question_only(WARNING))
        for prompt in ['Not posted. No matching customer found by phone. What’s the agent’s name or email?',
                       'What’s the agent’s name or OpsHub customer page link? No email is required.',
                       'How should I find this caller?\n\n- Recheck caller phone\n- Enter OpsHub customer link']:
            self.assertTrue(note_status.lookup_question_only(prompt, prompt))
            self.assertFalse(note_status.lookup_question_only(prompt, 'Contact cleanup pending. '+prompt))
            self.assertFalse(note_status.lookup_question_only(prompt+' Which phone is primary?'))
        for question in ['Which email should remain primary?', 'Does this profile belong to the same person?',
                WARNING+' Which email should be kept?', 'Please confirm identity before continuing.',
                WARNING+' Should we reschedule the appointment?', WARNING+' Please confirm the contract is signed.',
                'Please send the customer link and also book the appointment.']:
            self.assertFalse(note_status.lookup_question_only(question))
        self.assertTrue(note_status.lookup_question_only('Please send the customer-page link.', WARNING))
        self.assertTrue(note_status.lookup_question_only('Can you provide the agent’s name or OpsHub customer-page link?', WARNING))


class RecoveryTests(ReadTests):
    def setUp(self):
        super().setUp()
        isolate_app_state(self)
        self.chat=server._notes_chat
        self.chat.state={'id':'saved-session','call_id':'saved-call','thread_id':'saved-runtime',
            'requests':['original','lookup'],'needs_input':True,'attention':True,'post_requested':True}
        self.chat._save()
        public={'id':'saved-session','call_id':'saved-call','needs_input':True,'attention':True,'ready':True}
        for identity,query,text,at in [('original',QUERY,NOTE,self.started), ('lookup','I created the account, try again',WARNING,self.started+30)]:
            server._chat_history.start(identity,query,{'workflow_route':'xa-notes'})
            server._chat_history.finish(identity,{'status':'finished','route':'xa-notes','result':text,
                'task_post_requested':True,'notes_chat':copy.deepcopy(public),'needs_input':True,'input_question':WARNING})
            server._chat_history.items[identity].update(createdAt=at*1000,updatedAt=(at+1)*1000)
        server._chat_history._save()
        self.version=server._chat_history.items['lookup']['updatedAt']

    def recover(self, **kwargs):
        with patch.object(note_status.client,'call',side_effect=self.reader), \
                patch.object(server,'run_project') as model, patch.object(server,'read_last_project_turn') as runtime:
            result=server.check_saved_note_status(kwargs.get('request_id','lookup'),kwargs.get('version',self.version))
            model.assert_not_called(); runtime.assert_not_called()
            return result

    def test_original_call_gets_checkmark_and_stale_lookup_question_clears_without_reposting(self):
        result=self.recover(); data=result['run']['data']
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(data['post_status'],'posted'); self.assertEqual(data['result'],NOTE)
        self.assertEqual(data['note_status']['original_result'],WARNING)
        self.assertEqual(data['note_status']['source_request_id'],'original')
        self.assertFalse(data['needs_input']); self.assertFalse(data['notes_chat']['attention'])
        self.assertFalse(self.chat.state['post_requested']); self.assertFalse(self.chat.state['needs_input'])
        self.assertEqual(server._chat_history.items['original']['data']['result'],NOTE)
        self.assertEqual(self.chat.state['post_receipts'][0]['call_id'],'saved-call')

    def test_preparation_blocker_before_first_note_is_not_a_missing_correction(self):
        rows=server._chat_history.items
        rows['original']['data']['result']='Which primary email should we keep?'
        rows['lookup']['data'].update(status='partial',needs_input=False,input_question='',
            result='Admin could not read the status. Merge not submitted. The note remains pending.')
        before=copy.deepcopy(rows)
        result=self.recover()
        self.assertEqual(result['state'],'not_prepared')
        self.assertTrue(result['read_only'])
        self.assertEqual(result['request_id'],'lookup')
        self.assertEqual(result['expected_updated_at'],self.version)
        self.assertEqual(rows,before)
        self.assertTrue(self.chat.state['attention'])
        with patch.dict(rows['original']['data'],status='partial',task_post_requested=True,
                result='Account merge blocked before submission. The note remains pending.'), \
             patch.dict(rows['lookup']['data'],status='error',result='',message=server.notes_chat.SAVED_OWNER_ERROR):
            self.assertEqual(self.recover()['state'],'not_prepared')
            with patch.dict(rows['lookup']['data'],turn_submitted=True), self.assertRaises(ValueError):
                self.recover()
        with patch.dict(rows['lookup'],query='try again'), patch.dict(rows['lookup']['data'],
                result='The Admin window took focus again. I stopped before submitting any changes.\n\n'
                       'The merge and note are still pending.'):
            self.assertEqual(self.recover()['state'],'not_prepared')
            with patch.dict(rows['original']['data'],post_status='unconfirmed'), self.assertRaises(ValueError):
                self.recover()
        with patch.dict(rows['lookup']['data'], result='Posting attempted. No receipt returned.'), self.assertRaises(ValueError):
            self.recover()
        for evidence in ({'post_status':'unconfirmed'}, {'note_receipts':[{'note_id':'incomplete'}]},
                         {'note_correction':{'state':'ready'}}):
            with self.subTest(evidence=evidence), patch.dict(rows['original']['data'],evidence), self.assertRaises(ValueError):
                self.recover()
        self.assertEqual(self.calls,[])

    def test_posted_note_without_retained_text_confirms_from_its_receipt(self):
        # The exact failure from the saved call: the posted note's text is no
        # longer in any turn here, only its posting receipt. The check must read
        # that pinned CONTACT record back instead of reporting an unavailable
        # note and leaving a false blocker.
        receipt={'note_id':'synthetic-note','customer_url':URL,
            'body_sha256':note_receipts.body_hash(BODY)}
        for identity in ('original','lookup'):
            server._chat_history.items[identity]['data']['result']=WARNING
        self.chat.state['post_receipts']=[{**receipt,'call_id':'saved-call'}]
        self.chat._save(); server._chat_history._save()
        before=copy.deepcopy(server._chat_history.items['original']['data']['result'])
        result=self.recover(); data=result['run']['data']
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(data['post_status'],'posted')
        self.assertEqual(data['post_receipt']['note_id'],'synthetic-note')
        self.assertEqual(data['post_receipt']['body_sha256'],receipt['body_sha256'])
        self.assertFalse(data['needs_input'])
        # The operator's own copyable text is preserved, not overwritten with
        # the note body that OpsHub holds.
        self.assertEqual(server._chat_history.items['original']['data']['result'],before)

    def test_phone_only_lookup_reply_needs_exact_receipt_before_clearing(self):
        question='What’s the agent’s name or OpsHub customer page link? No email is required.'
        row=server._chat_history.items['lookup']
        row['query']='No primary email is available for this caller.'
        row['data'].update(input_question=question,result=question)
        self.profile['primaryEmail']=None
        notes,self.notes=self.notes,[]
        self.assertEqual(self.recover()['state'],'unconfirmed')
        self.assertTrue(self.chat.state['needs_input'])
        self.notes=notes
        data=self.recover()['run']['data']
        self.assertEqual(data['post_status'],'posted')
        self.assertFalse(data['needs_input'])
        self.assertEqual(data['result'],NOTE)

    def test_another_active_caller_is_never_replaced_or_changed(self):
        old=copy.deepcopy(self.chat.state)
        self.chat.state={'id':'new-session','call_id':'new-call','thread_id':'new-runtime',
            'requests':['new-request'],'running':True,'attention':True,'archived_sessions':[old]}
        active={k:copy.deepcopy(v) for k,v in self.chat.state.items() if k!='archived_sessions'}
        self.assertEqual(self.recover()['state'],'confirmed')
        self.assertEqual({k:v for k,v in self.chat.state.items() if k!='archived_sessions'},active)
        self.assertFalse(self.chat.state['archived_sessions'][0]['needs_input'])

    def test_old_call_in_reused_session_can_be_checked_without_touching_new_caller(self):
        self.chat.state.update(call_id='new-call',requests=['new-request'],needs_input=False)
        before=copy.deepcopy(self.chat.state)
        self.assertEqual(self.recover()['state'],'confirmed')
        self.assertEqual(self.chat.state,before)

    def test_independent_question_stays_visible_even_with_confirmed_note(self):
        question='Which email should remain primary?'
        server._chat_history.items['lookup']['data'].update(input_question=question,result=WARNING+'\n\n'+question)
        result=self.recover(); data=result['run']['data']
        self.assertEqual(data['post_status'],'posted'); self.assertEqual(data['status'],'partial')
        self.assertTrue(data['needs_input']); self.assertEqual(data['input_question'],question)
        self.assertTrue(self.chat.state['needs_input']); self.assertTrue(self.chat.state['attention'])
        self.assertFalse(self.chat.state['post_requested'])

    def test_another_incomplete_workflow_checkpoint_cannot_be_completed_by_a_note(self):
        server._chat_history.items['lookup']['data']['workflow_checkpoint']={
            'version':1,'state':'partial','summary':'Contact cleanup has not been verified.'}
        result=self.recover()['run']['data']
        self.assertEqual(result['post_status'],'posted');self.assertEqual(result['status'],'partial')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertEqual(result['workflow_checkpoint']['state'],'partial')
        self.assertIn('Contact cleanup has not been verified.',result['message'])

    def test_reported_failure_in_another_step_stays_visible_without_a_question(self):
        blocker='NOT POSTED. A required profile update is blocked because its record read failed.'
        server._chat_history.items['lookup']['data'].update(result=NOTE+'\n\n'+blocker,needs_input=False,input_question='')
        self.chat.state['needs_input']=False
        result=self.recover()['run']['data']
        self.assertEqual(result['post_status'],'posted');self.assertEqual(result['status'],'partial')
        self.assertTrue(result['notes_chat']['attention']);self.assertFalse(result['needs_input'])
        self.assertIn('A required profile update is blocked',result['message'])
        self.assertNotIn('NOT POSTED',result['message'])

    def test_changed_history_or_caller_during_read_rejects_the_repair(self):
        for changed in ['history','caller']:
            with self.subTest(changed=changed):
                original=self.reader
                def raced(name,args):
                    result=original(name,args)
                    if args.get('operation_name')=='SearchAcqNotes':
                        if changed=='history':server._chat_history.items['lookup']['data']['result']='Newer unsent correction'
                        else:self.chat.state['requests'].append('newer-request')
                    return result
                with patch.object(note_status.client,'call',side_effect=raced), self.assertRaises(ValueError):
                    server.check_saved_note_status('lookup',self.version)
                self.assertNotIn('post_status',server._chat_history.items['lookup']['data'])

    def test_unknown_outcome_preserves_attention_and_does_not_rewrite_history(self):
        before=copy.deepcopy(server._chat_history.items); state=copy.deepcopy(self.chat.state)
        self.notes=[]
        self.assertEqual(self.recover()['state'],'unconfirmed')
        self.assertEqual(server._chat_history.items,before); self.assertEqual(self.chat.state,state)

    def test_matching_latest_response_cache_updates_with_the_verified_original_call(self):
        cache=copy.deepcopy(server._chat_history.items['lookup']['data'])
        with patch.object(server,'_latest_notes_result',cache):
            self.recover()
            self.assertEqual(server._latest_notes_result['post_status'],'posted')

    def test_another_call_latest_response_cache_is_untouched(self):
        other={'notes_chat':{'id':'unrelated-session','call_id':'unrelated-call'},'result':'Unsent other-call response'}
        with patch.object(server,'_latest_notes_result',copy.deepcopy(other)):
            self.recover();self.assertEqual(server._latest_notes_result,other)

    def test_stale_older_running_draft_and_correction_requests_do_not_read(self):
        with patch.object(note_status.client,'call') as read, self.assertRaises(ValueError):
            server.check_saved_note_status('lookup',self.version+1)
        read.assert_not_called()
        for mutate in [
                lambda:server._chat_history.items['lookup'].update(state='running'),
                lambda:server._chat_history.items['lookup']['data'].update(note_correction={'state':'ready'}),
                lambda:server._chat_history.items['lookup']['data'].update(task_post_requested=False),
                lambda:server._chat_history.items['lookup'].update(query='Please update the note to say the appointment was canceled.'),
                lambda:server._chat_history.items['lookup']['data'].update(source_refresh_required=True)]:
            with self.subTest(mutate=mutate):
                before=copy.deepcopy(server._chat_history.items)
                mutate()
                with patch.object(note_status.client,'call') as read, self.assertRaises(ValueError):
                    server.check_saved_note_status('lookup',self.version)
                read.assert_not_called(); server._chat_history.items=before
        with patch.object(note_status.client,'call') as read,self.assertRaises(ValueError):
            server.check_saved_note_status('original',server._chat_history.items['original']['updatedAt'])
        read.assert_not_called()

    def test_conflicting_runtime_owners_never_repair_a_saved_note(self):
        other=server.notes_chat.NotesChat(self.chat.path.parent/'conflicting-session.json')
        other.state=copy.deepcopy(self.chat.state)
        self.chat.sessions['conflicting-session']=other
        with patch.object(note_status.client,'call') as read,self.assertRaises(ValueError):
            server.check_saved_note_status('lookup',self.version)
        read.assert_not_called()

    def test_http_contract_accepts_only_pinned_read_request_and_rejects_cross_origin(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        def post(payload,origin=None):
            conn=HTTPConnection('127.0.0.1',httpd.server_port)
            headers={'Content-Type':'application/json'}
            if origin:headers['Origin']=origin
            conn.request('POST','/api/note-status',json.dumps(payload),headers)
            response=conn.getresponse(); value=json.loads(response.read()); status=response.status;conn.close()
            return status,value
        payload={'request_id':'lookup','expected_updated_at':self.version}
        with patch.object(note_status.client,'call',side_effect=self.reader):
            self.assertEqual(post({**payload,'post':True})[0],400)
            self.assertEqual(post(payload,'https://example.invalid')[0],403)
            self.assertEqual(self.calls,[])
            status,result=post(payload)
        self.assertEqual(status,200);self.assertEqual(result['state'],'confirmed')


if __name__ == '__main__':
    unittest.main()
