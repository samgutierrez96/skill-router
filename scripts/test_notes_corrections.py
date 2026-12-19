"""Synthetic same-caller corrections, exact-post gates and durable no-replay checks."""
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import notes_corrections
import note_receipts
from test_support import isolate_app_state

OLD = '```\nProperty Address: N/A\n\nReason for Call: Caller requested help.\n\nCustomer Concerns: Account request.\n\nSolution Offered: Directed caller to old.example.invalid.\n\nFollow Up Link: N/A\n```'
NEW = OLD.replace('old.example.invalid','new.example.invalid')
TARGET = 'https://opshub.apps.opendoor.com/customers/synthetic-customer'


class CorrectionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        server._notes_chat.state = {'id':'chat','call_id':'call','thread_id':'thread','revision':'rev',
                                    'call_count':1,'requests':[]}
        self.chat = {'id':'chat','call_id':'call','call_count':1,'ready':True}
        self.payload = {'workflow_route':'xa-notes','request_id':'change','review_context_id':'before',
                        'notes_chat_context':{'id':'chat','call_id':'call','action':'follow_up'}}
        self.original_receipt = {'note_id':'original-note','customer_url':TARGET,
                                'body_sha256':note_receipts.body_hash(notes_corrections.body(OLD))}
        server._chat_history.start('before','+1 202-555-0112 Caller requested help. Post it.',{'workflow_route':'xa-notes'})
        server._chat_history.finish('before',{'status':'finished','route':'xa-notes','result':OLD,
            'notes_chat':self.chat,'post_receipt':self.original_receipt,'post_status':'posted'})
        self.gate = notes_corrections.Gate(server.STATE_ROOT/'note-corrections.json')

    def corrected(self, text=NEW, preview=None, query='this is still the incorrect website........', posted_receipt=None, request_id='change', draft_replies=None):
        source=server.STATE_ROOT/'SKILL.md'; source.write_text('Synthetic note guidance.')
        files={str(source):{'text':source.read_text(),'route':'xa-notes'}}
        review=preview or {'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Case wording only.'}
        payload={**self.payload,'request_id':request_id}
        server._chat_history.start(request_id,query,payload)
        replies = iter(draft_replies) if draft_replies is not None else None
        def generate(*args, **kwargs):
            if kwargs.get('mode') == 'correction-plan' and replies is not None:
                return next(replies)
            return {'status':'finished','result':text,**({'note_receipts':[posted_receipt]}
                if kwargs.get('mode')=='opshub-post' and posted_receipt else {})}
        with patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'resolve_source',return_value=source), \
             patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'execute_with_codex',side_effect=generate) as transport, \
             patch.object(server,'preview_source_correction',return_value=review) as planner:
            catalog.return_value.snapshot.return_value=files
            catalog.return_value.company_snapshot.return_value=files
            result=server.execute_source_correction(query,'xa-notes',payload,draft_first=True)
        server._chat_history.finish(request_id,{**result,'route':'xa-notes'})
        self.transport_calls=transport.call_args_list
        self.planner_calls=planner.call_args_list
        return result

    def test_completed_work_correction_reads_existing_link_before_exact_post(self):
        from test_correction_evidence import NOTE, LINKED, THREAD, REQUIRED, read_request
        original=self.original_receipt.copy()
        original['body_sha256']=note_receipts.body_hash(notes_corrections.body(NOTE))
        server._chat_history.items['before']['data'].update(result=NOTE,post_receipt=original)
        verified={**original,'body_sha256':note_receipts.body_hash(notes_corrections.body(LINKED))}
        with patch.object(server.correction_evidence,'Client') as client:
            client.return_value.__enter__.return_value.catalog.return_value={}
            client.return_value.__enter__.return_value.read.return_value={
                'read_only':True,'content':{'url':THREAD,'text':'123 Example Lane access report filed today.'}}
            result=self.corrected(text=LINKED,query=(
                'Fix the note. Buyer unable to gain access. Remotely unlocked and gave keypad code. '
                'Filed a home issue report. Post it.'),posted_receipt=verified,
                draft_replies=[REQUIRED,read_request(),{'status':'finished','result':LINKED}])
        self.assertEqual(result['result'],LINKED)
        self.assertEqual(result['post_receipt'],verified)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(result['draft_evidence']['reads'],1)
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],
            ['correction-plan','correction-plan','correction-plan','opshub-post'])
        post=self.transport_calls[-1]
        self.assertEqual(post.kwargs['note'],notes_corrections.body(LINKED))
        self.assertEqual(post.kwargs['payload']['update_receipt'],original)
        self.assertEqual(post.kwargs['payload']['body_sha256'],verified['body_sha256'])
        self.assertEqual(self.planner_calls,[],'An existing behavior does not need another source rule')

    def test_link_lookup_failure_blocks_posting_and_keeps_the_corrected_draft(self):
        with patch.object(server.correction_evidence,'complete',return_value={
                'status':'finished','result':NEW,'draft_evidence':{
                    'status':'unavailable','read_only':True,'reads':0,'message':'Slack access is unavailable.'}}):
            result=self.corrected(query='Fix the note. Draft only. Filed a report.')
        self.assertEqual(result['note_correction']['state'],'unresolved')
        self.assertEqual(result['result'],NEW)
        self.assertTrue(result['needs_input'])
        self.assertIn('Supporting link was not verified',result['note_correction']['message'])
        self.assertIn('Slack access is unavailable',result['note_correction']['message'])
        self.assertFalse(result['note_correction']['posted'])
        posted,worker=self.post(query='Post it.',request_id='still-missing-link')
        worker.assert_not_called()
        self.assertEqual(posted['status'],'partial')
        self.assertFalse(posted['note_correction']['posted'])
        self.assertNotIn('post_receipt',posted)

    def test_direct_fix_updates_original_with_one_draft_and_no_source_planning(self):
        revised=OLD.replace('Directed caller to old.example.invalid.', 'Refreshed the offer.')
        receipt={**self.original_receipt,'body_sha256':note_receipts.body_hash(notes_corrections.body(revised))}
        result=self.corrected(text=revised,query='fix the note. refreshed the seller’s offer as well',
                              posted_receipt=receipt)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(result['post_receipt'],receipt)
        self.assertTrue(result['note_correction']['posted'])
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan','opshub-post'])
        self.assertEqual(self.transport_calls[-1].kwargs['payload']['update_receipt'],self.original_receipt)
        self.assertEqual(self.planner_calls,[],'A case-only edit is not a reusable-source planning task')
        prompt=self.transport_calls[0].args[0]
        self.assertIn('project overrides over template defaults',prompt)
        self.assertIn('not evidence the operator stated it',prompt)

    def test_direct_fix_without_original_receipt_corrects_draft_only(self):
        server._chat_history.items['before']['data'].pop('post_receipt')
        result=self.corrected(query='Fix the note. I refreshed the offer.')
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertFalse(result['note_correction']['posted'])
        self.assertNotIn('post_status',result)
        self.assertEqual(len(self.transport_calls),1)
        self.assertEqual(self.planner_calls,[])

    def test_direct_fix_reverting_earlier_wording_updates_latest_version(self):
        first={**self.original_receipt,'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        self.corrected(query='Fix the note.',posted_receipt=first)
        result=self.corrected(text=OLD,query='Fix the note. Restore the original wording.',
                              request_id='restore-wording',posted_receipt=self.original_receipt)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(self.transport_calls[-1].kwargs['mode'],'opshub-post')
        self.assertEqual(self.transport_calls[-1].kwargs['payload']['update_receipt'],first)
        self.assertEqual(result['post_receipt'],self.original_receipt)

    def test_direct_fix_respects_preview_negation_and_source_maintenance(self):
        for i,query in enumerate(('Fix the note. Draft only.', 'Correct the note but do not post.',
                'Update the note as a preview.', 'Fix the note for future use. Save this correction.')):
            with self.subTest(query=query):
                result=self.corrected(query=query,request_id='draft-'+str(i))
                self.assertNotIn('post_status',result)
                self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])

    def test_direct_fix_cannot_change_property_or_link(self):
        for i,text in enumerate((NEW.replace('Property Address: N/A','Property Address: 123 Example Lane'),
                                NEW.replace('Follow Up Link: N/A','Follow Up Link: https://opshub.apps.opendoor.com/property/other'))):
            with self.subTest(text=text):
                result=self.corrected(text=text,query='Fix the note.',request_id='target-'+str(i))
                self.assertEqual(result['status'],'partial')
                self.assertIn('Verify the selected caller/property',result['message'])
                self.assertEqual(len(self.transport_calls),1)
                self.assertNotIn('post_status',result)

    def test_direct_fix_with_multiple_originals_stops_before_update(self):
        server._chat_history.start('other-note','Post it again.',{'workflow_route':'xa-notes'})
        server._chat_history.finish('other-note',{'status':'finished','route':'xa-notes','result':OLD,
            'notes_chat':self.chat,'post_receipt':{**self.original_receipt,'note_id':'second-original'}})
        result=self.corrected(query='Fix the note.')
        self.assertEqual(result['status'],'partial')
        self.assertIn('which note',result['message'])
        self.assertEqual(len(self.transport_calls),1)

    def test_direct_fix_does_not_unlock_uncertain_update(self):
        self.gate.begin('call','pending');self.gate.settle('call','pending',NEW,True)
        self.gate.start_post('call','uncertain',NEW)
        with self.assertRaisesRegex(ValueError,'verification'):
            self.corrected(query='Fix the note.')

    def test_http_direct_fix_uses_saved_caller_not_unrelated_active_session(self):
        archived=dict(server._notes_chat.state)
        server._notes_chat.state={'id':'unrelated','call_id':'unrelated-call','thread_id':'unrelated-thread',
            'revision':'rev','call_count':1,'requests':[],'archived_sessions':[archived]}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic note guidance.')
        receipt={**self.original_receipt,'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        with patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'resolve_source',return_value=source), \
             patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'prepare_notes_chat',side_effect=AssertionError('Caller rotated')), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Action session resumed')), \
             patch.object(server,'preview_source_correction',side_effect=AssertionError('Unneeded source planning')), \
             patch.object(server,'execute_with_codex',side_effect=lambda *args,**kwargs: {
                 'status':'finished','result':NEW,
                 **({'note_receipts':[receipt]} if kwargs.get('mode')=='opshub-post' else {})}) as worker:
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text(),'route':'xa-notes'}}
            payload={**self.payload,'query':'Fix the note. I refreshed the offer.',
                'notes_chat_enabled':True,'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps(payload))
            result=json.loads(conn.getresponse().read());conn.close()
            self.assertEqual(result['status'],'finished',result)
            self.assertEqual(result['note_action'],'updated')
            self.assertEqual(result['post_receipt'],receipt)
            self.assertEqual(result['notes_chat']['call_id'],'call')
            self.assertEqual([call.kwargs['mode'] for call in worker.call_args_list],['correction-plan','opshub-post'])
        self.assertEqual(server._notes_chat.state['call_id'],'unrelated-call')
        self.assertEqual(notes_corrections.Gate(self.gate.path).get('call')['state'],'posted')
        self.assertEqual({server._chat_history.conversation_key(row) for row in server._chat_history.list()},{'notes:call'})

    def post(self, worker=None, query='Post it.', request_id='post'):
        payload={'notes_chat_id':'chat','notes_call_id':'call','notes_action':'follow_up','request_id':request_id}
        with patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Stale operational model resumed')), \
             patch.object(server,'execute_with_codex',return_value=worker or {}) as transport:
            result=server.execute_notes_chat(query,payload)
        return result,transport

    def test_exact_complaint_is_correction_not_new_caller(self):
        query='this is still the incorrect website........'
        payload={**self.payload,'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
        bound=server.bind_notes_correction(query,payload)
        self.assertEqual(bound['notes_chat_context']['action'],'follow_up')
        self.assertEqual(bound['review_context_id'],'before')
        self.assertEqual(payload['notes_chat_context']['action'],'new_call','Do not mutate caller input')
        self.assertTrue(server.source_save_requested(query,'xa-notes',bound))
        with self.assertRaisesRegex(ValueError,'disagree'):
            server.bind_notes_correction(query,{**payload,'notes_chat_context':{'id':'chat','call_id':'other'}})
        fresh={**payload,'new_chat':True}
        self.assertEqual(server.bind_notes_correction(query,fresh),fresh)

    def test_missing_attachment_and_lookup_keep_selected_caller_without_save_or_post(self):
        for query in ('why didnt you attach the issue report that was filed',
                      'why didnt you attacth the issue report that was filed',
                      "Why didn't you include the ticket I filed?", 'look for it',
                      'actually, i scheduled a showing'):
            payload={**self.payload,'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
            bound=server.bind_notes_correction(query,payload)
            self.assertEqual(bound['notes_chat_context'],{'id':'chat','call_id':'call','action':'follow_up'})
            self.assertEqual(server.saved_workflow_evidence('xa-notes',bound)[0]['id'],'before')
            self.assertFalse(server.source_save_requested(query,'xa-notes',bound))
            self.assertFalse(server.is_explicit_xa_post(query))
            self.assertEqual(server.bind_notes_correction(query,{**payload,'new_chat':True}),
                             {**payload,'new_chat':True})
            with self.assertRaisesRegex(ValueError,'disagree'):
                server.bind_notes_correction(query,{**payload,'notes_chat_context':{'id':'other','call_id':'other'}})

    def test_http_omission_and_lookup_restore_original_session_without_new_call_or_post(self):
        archived={**server._notes_chat.state,'post_requested':False}
        server._notes_chat.state={'id':'unrelated-chat','call_id':'unrelated-call','thread_id':'unrelated-thread',
                                  'revision':'rev','call_count':1,'requests':[], 'archived_sessions':[archived]}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'prepare_notes_chat',side_effect=AssertionError('New caller prepared')), \
             patch.object(server,'execute_source_correction',side_effect=AssertionError('Unexpected source save')), \
             patch.object(server,'execute_with_codex',side_effect=AssertionError('Unexpected standalone/post request')), \
             patch.object(server,'run_owned_project',return_value={'status':'finished','result':OLD,'thread_id':'thread'}) as worker:
            for i,query in enumerate(('why didnt you attacth the issue report that was filed','look for it')):
                payload={**self.payload,'query':query,'request_id':'context-'+str(i),'notes_chat_enabled':True,
                         'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
                conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                conn.request('POST','/api/run',json.dumps(payload))
                result=json.loads(conn.getresponse().read());conn.close()
                self.assertEqual(result['status'],'finished',result)
                self.assertEqual(result['notes_chat']['call_id'],'call')
                self.assertEqual(result['notes_chat']['call_count'],1)
                self.assertFalse(result['task_post_requested'])
                self.assertNotIn('post_status',result)
                self.assertEqual(worker.call_args.kwargs['resume_thread'],'thread')
            self.assertEqual(worker.call_count,2)
        self.assertEqual({server._chat_history.conversation_key(row) for row in server._chat_history.list()}, {'notes:call'})

    def test_corrected_draft_save_and_post_are_independent(self):
        result=self.corrected()
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertFalse(result['note_correction']['posted'])
        self.assertNotIn('post_status',result)
        self.assertEqual(result['correction_save']['status'],'case_only')
        self.assertEqual(server._chat_history.conversation_key(server._chat_history.items['change']),'notes:call')
        checked,transport=self.post(query='Check the correction.')
        transport.assert_not_called()
        self.assertNotIn('post_status',checked)

    def test_plain_save_returns_complete_note_without_a_separate_redraft_request(self):
        for index,query in enumerate(('Save this correction.', 'Save where it needs to be saved.',
                      'Treat the two command phrasings the same. Save this for future use.')):
            with self.subTest(query=query):
                result=self.corrected(query=query,request_id='save-'+str(index))
                self.assertEqual(result['result'],NEW)
                self.assertTrue(result['draft_edit_draft'])
                self.assertEqual(result['note_correction']['state'],'ready')
                self.assertNotIn('post_status',result)
                self.assertEqual(len(self.transport_calls),1)
                self.assertEqual(self.transport_calls[0].kwargs['mode'],'correction-plan')

    def test_plain_save_already_covered_still_returns_draft_not_coverage_prose(self):
        result=self.corrected(query='Save this correction.',preview={
            'edits':[],'classification':'execution_issue','save_status':'already_covered',
            'evidence':[{'path':'/synthetic/owner/AGENTS.md','text':'Existing instruction.'}],
            'summary':'Existing guidance already covers the correction.'})
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['correction_save']['status'],'already_covered')
        self.assertEqual(result['note_correction']['state'],'ready')

    def test_http_plain_save_keeps_caller_and_persists_draft_with_independent_receipt(self):
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic note instructions.')
        files={str(source):{'text':source.read_text(),'route':'xa-notes'}}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'resolve_source',return_value=source), \
             patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Operational session resumed')), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':NEW}) as worker, \
             patch.object(server,'preview_source_correction',return_value={
                 'edits':[],'classification':'execution_issue','save_status':'already_covered',
                 'summary':'Existing source covers it.','evidence':[{'path':str(source),'text':'Synthetic instruction.'}]}):
            catalog.return_value.snapshot.return_value=files
            payload={**self.payload,'query':'Save this correction.','notes_chat_enabled':True,
                'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps(payload))
            response=conn.getresponse();result=json.loads(response.read());conn.close()
            self.assertEqual(response.status,200)
            self.assertEqual(result['status'],'finished',result)
            self.assertEqual(result['result'],NEW)
            self.assertEqual(result['notes_chat']['call_id'],'call')
            self.assertEqual(result['correction_save']['status'],'already_covered')
            self.assertEqual(worker.call_count,1)
        saved=server._chat_history.items['change']['data']
        self.assertEqual(saved['result'],NEW)
        self.assertEqual(saved['note_correction']['state'],'ready')
        self.assertNotIn('post_status',saved)

    def test_combined_post_and_save_reaches_guarded_post_without_resuming_old_session(self):
        query='Treat the command phrasing the same. Now post it. Save this where it belongs.'
        with patch.object(server,'execute_corrected_notes_post',side_effect=lambda query,payload,gate: {
                'status':'partial','result':NEW,'note_correction':{**gate,'message':'Synthetic identity blocker.'}}) as post:
            result=self.corrected(query=query)
        post.assert_called_once()
        self.assertEqual(post.call_args.args[1]['notes_call_id'],'call')
        self.assertEqual(post.call_args.args[2]['state'],'ready')
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['message'],'Synthetic identity blocker.')

    def test_combined_unverified_target_keeps_draft_and_visible_blocker_not_a_save_only_success(self):
        server._chat_history.items['before']['data'].pop('post_receipt')
        server._chat_history.items['before']['data'].pop('post_status')
        result=self.corrected(query='Now post it. Save this correction.')
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['status'],'partial')
        self.assertIn('Verify the original customer',result['note_correction']['message'])
        self.assertNotIn('post_status',result)
        self.assertEqual(len(self.transport_calls),1,'No target guessed and no operational worker resumed')

    def test_explicit_source_only_save_preserves_opt_out(self):
        result=self.corrected(query='Only save this correction. Keep the current drafts unchanged.')
        self.assertEqual(len(self.transport_calls),0)
        self.assertNotIn('draft_edit_draft',result)
        self.assertNotIn('note_correction',result)

    def test_save_from_pending_question_also_produces_current_note(self):
        question = 'What guidance did you give the caller?'
        original = '+1 202-555-0112 Caller requested help with an account request. Post it.'
        server._notes_chat.state['needs_input'] = True
        server._chat_history.items['before']['query'] = original
        server._chat_history.finish('before', {'status':'finished','route':'xa-notes',
            'result':question,'needs_input':True,
            'notes_chat':{**self.chat,'needs_input':True}})
        query = 'You should know the solution. Use the standing guidance and save where this belongs.'
        result = self.corrected(query=query, preview={'edits':[],
            'classification':'already_covered','save_status':'already_covered',
            'summary':'Already in the owning skill.', 'evidence':[]})
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertFalse(result['notes_chat']['needs_input'])
        self.assertFalse(server._notes_chat.state['needs_input'])
        self.assertEqual(result['notes_chat']['call_id'],'call')
        self.assertEqual(result['correction_save']['status'],'already_covered')
        self.assertNotIn('post_status',result,'Historical Post it must never resume during a save')
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])
        prompt = self.transport_calls[0].args[0]
        self.assertIn(original,prompt)
        self.assertIn(question,prompt)

    def test_pending_question_correction_preserves_attention_and_other_caller(self):
        server._chat_history.finish('before', {'status':'finished','route':'xa-notes',
            'result':'Which guidance applies?','needs_input':True,
            'notes_chat':{**self.chat,'needs_input':True}})
        server._notes_chat.state.update(id='other-chat',call_id='other-call',needs_input=True,attention=True)
        result = self.corrected(query='Use the standing guidance and save where it belongs.')
        self.assertEqual(result['result'],NEW)
        self.assertFalse(result['notes_chat']['needs_input'])
        self.assertEqual(server._notes_chat.state['call_id'],'other-call')
        self.assertTrue(server._notes_chat.state['needs_input'])
        self.assertTrue(server._notes_chat.state['attention'])

    def test_unresolved_question_correction_does_not_clear_pending_input(self):
        server._notes_chat.state['needs_input'] = True
        server._chat_history.finish('before', {'status':'finished','route':'xa-notes',
            'result':'Which guidance applies?','needs_input':True,
            'notes_chat':{**self.chat,'needs_input':True}})
        result = self.corrected(text='Still missing evidence.',
            query='Use the standing guidance and save where it belongs.')
        self.assertEqual(result['status'],'contract_error')
        self.assertEqual(result['note_correction']['state'],'unresolved')
        self.assertTrue(server._notes_chat.state['needs_input'])

    def test_pending_question_draft_and_actual_source_save_finish_together(self):
        server._notes_chat.state.update(needs_input=True,attention=True)
        server._chat_history.finish('before', {'status':'finished','route':'xa-notes',
            'result':'What guidance did you give?','needs_input':True,
            'notes_chat':{**self.chat,'needs_input':True,'attention':True}})
        saved = {'status':'saved','source_verified':True,'paths':['/synthetic/owner/SKILL.md'],
                 'message':'Saved locally and verified.'}
        with patch.object(server,'apply_source_correction',return_value=saved) as apply:
            result = self.corrected(query='Use the standing guidance and save where this belongs.',
                preview={'edits':[{'path':'/synthetic/owner/SKILL.md'}],'proposal_id':'reviewed'})
        apply.assert_called_once_with('reviewed')
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['correction_save'],saved)
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertFalse(result['notes_chat']['needs_input'])
        self.assertTrue(server._notes_chat.state['attention'],'Do not erase an outstanding action-verification flag')
        self.assertNotIn('post_status',result)

    def test_pending_question_cannot_be_borrowed_from_another_call(self):
        payload = {**self.payload,'review_context_id':None,
            'notes_chat_context':{'id':'other-chat','call_id':'other-call','action':'follow_up'}}
        with patch.object(server,'execute_with_codex',side_effect=AssertionError('Unbound caller drafted')):
            with self.assertRaisesRegex(ValueError,'no saved note'):
                server.execute_source_correction('Correct the note.','xa-notes',payload,draft_first=True)

    def pending_profile(self, note=OLD):
        question = 'Which name should the merged profile use?\n- Alex Example\n- Jordan Example'
        server._notes_chat.state.update(needs_input=True,post_requested=True)
        server._chat_history.finish('before',dict(status='finished',route='xa-notes',
            notes_chat={**self.chat,'needs_input':True}, needs_input=True, input_question=question,
            result=(note+'\n\n' if note else '')+question, task_post_requested=True,
            profile_review=dict(version=1,request_id='before',workflow_id='call',route='xa-notes',
                question=question,records=[{'name':'Alex Example'},{'name':'Jordan Example'}])))
        return question

    def test_pending_profile_edit_retains_decision_and_rejects_stale_answer_before_insertion(self):
        question = self.pending_profile()
        result = self.corrected(query='Correct the note. I also explained the new process.',
            text=NEW+'\n\nPosted. Which other profile should I choose?')
        self.assertTrue(result['pending_note_edit']['changed'])
        self.assertEqual(result['result'],NEW+'\n\n'+question)
        self.assertEqual(result['input_question'],question)
        self.assertTrue(result['task_post_requested'] and server._notes_chat.state['needs_input'])
        self.assertFalse(self.planner_calls or self.gate.get('call'))
        self.assertNotIn('post_receipt',result)
        server.profile_evidence.attach(result,'xa-notes','change')
        self.assertEqual(result['profile_review']['request_id'],'change')
        self.assertEqual(len(result['profile_review']['records']),2)
        with self.assertRaisesRegex(ValueError,'pending decision changed'):
            server._chat_history.start('stale','Alex Example',{**self.payload,'request_id':'stale',
                'chat_binding':{'request_id':'before','original_workflow_id':'notes:call'}})
        self.assertNotIn('stale',server._chat_history.items)

    def test_pending_profile_without_note_can_be_drafted_without_posting_or_answering(self):
        question = self.pending_profile('')
        result = self.corrected(query='I also told the agent how to get started. Draft only.')
        self.assertEqual(result['result'],NEW+'\n\n'+question)
        self.assertTrue(result['needs_input'])
        self.assertFalse(result['task_post_requested'])
        self.assertEqual(len(self.transport_calls),1)
        self.assertFalse(self.planner_calls or self.gate.get('call'))

    def test_unchanged_invalid_or_retargeted_edit_keeps_prior_note_and_question(self):
        question = self.pending_profile()
        for i,draft in enumerate([OLD,'No note.',NEW.replace('N/A','123 Example Lane',1)]):
            with self.subTest(draft=draft):
                self.payload['review_context_id'] = 'before' if not i else f'edit-{i-1}'
                result = self.corrected(text=draft,query='I also mentioned the process.',request_id=f'edit-{i}')
                self.assertFalse(result['pending_note_edit']['changed'])
                self.assertEqual(result['result'],OLD+'\n\n'+question)
                self.assertEqual(result['status'],'partial')
                self.assertTrue(result['needs_input'])
                self.assertFalse(self.planner_calls or self.gate.get('call'))

    def test_saved_pending_selection_is_display_only_and_never_crosses_call_or_receipt(self):
        question = self.pending_profile()
        history = server._chat_history
        history.start('change','I also explained the process.',self.payload)
        history.finish('change',dict(route='xa-notes',status='partial',notes_chat=self.chat,
            result=NEW+'\n\nMerge and posting still pending the name selection.',task_post_requested=True))
        frozen = history.path.read_bytes()
        self.assertEqual(history.list()[-1]['data']['input_question'],question)
        self.assertNotIn('input_question',history.items['change']['data'])
        self.assertEqual(history.path.read_bytes(),frozen)
        for extra in ({'notes_chat':{**self.chat,'call_id':'other'}},{'post_receipt':self.original_receipt},
                      {'merge_receipt':{'status':'completed'}},{'input_question':'New question?'}):
            with patch.dict(history.items['change']['data'],extra):
                self.assertNotEqual(history.list()[-1]['data'].get('input_question'),question)

    def test_combined_explicit_correction_and_post_runs_exact_transport_once(self):
        receipt={'note_id':'original-note','customer_url':TARGET,
                 'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result=self.corrected(query='Correct the note. Post it.',posted_receipt=receipt)
        self.assertEqual(result['post_status'],'posted')
        self.assertTrue(result['note_correction']['posted'])
        self.assertEqual(sum(call.kwargs.get('mode')=='opshub-post' for call in self.transport_calls),1)
        self.assertEqual(result['notes_chat']['call_id'],'call')

    def test_http_stale_new_call_action_is_rebound_before_history_or_runtime(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        payload={**self.payload,'query':'this is still the incorrect website........',
                 'notes_chat_enabled':True,'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
        with patch.object(server,'execute_source_correction',return_value={
                'status':'finished','response_kind':'maintenance','result':NEW,'notes_chat':self.chat}) as correction, \
             patch.object(server,'prepare_notes_chat',side_effect=AssertionError('New session created')), \
             patch.object(server,'execute_notes_chat',side_effect=AssertionError('Operational action resumed')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps(payload))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['status'],'finished')
        self.assertEqual(correction.call_args.args[2]['notes_chat_context']['action'],'follow_up')
        self.assertEqual(len({server._chat_history.conversation_key(row) for row in server._chat_history.list()}),1)

    def test_unchanged_rejected_link_blocks_post_even_if_shape_is_valid(self):
        result=self.corrected(text=OLD)
        self.assertEqual(result['status'],'contract_error')
        self.assertEqual(result['note_correction']['state'],'unresolved')
        posted,transport=self.post()
        transport.assert_not_called()
        self.assertNotIn('post_status',posted)
        self.assertEqual(self.gate.get('call')['state'],'unresolved')

    def test_rejected_url_plus_new_url_or_changed_scheme_stays_blocked(self):
        for text in (OLD.replace('old.example.invalid','https://old.example.invalid/'),
                     OLD.replace('old.example.invalid','old.example.invalid or new.example.invalid')):
            self.assertTrue(notes_corrections.disputed_reference_unchanged('This is the incorrect website.',OLD,text))

    def test_archived_caller_correction_never_selects_new_active_caller(self):
        server._notes_chat.state.update(id='other-chat',call_id='other-call')
        result=self.corrected()
        self.assertEqual(result['notes_chat']['id'],'chat')
        self.assertEqual(result['notes_chat']['call_id'],'call')
        self.assertEqual(server._notes_chat.state['call_id'],'other-call','Source review never restores/replays an action session')

    def test_corrupt_journal_fails_closed_and_stale_edits_cannot_authorize_post(self):
        self.gate.begin('call','first');self.gate.begin('call','second')
        with self.assertRaisesRegex(ValueError,'superseded'):self.gate.settle('call','first',NEW,True)
        self.gate.path.write_text('{incomplete')
        with self.assertRaisesRegex(ValueError,'cannot be read'):self.gate.get('call')

    def test_material_evidence_conflict_blocks_post_not_draft_copy(self):
        result=self.corrected(preview={'edits':[],'classification':'conflict','save_status':'not_saved',
                                       'summary':'Current source evidence conflicts.'})
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['state'],'unresolved')
        self.assertEqual(result['correction_save']['status'],'blocked')
        _,transport=self.post();transport.assert_not_called()

    def test_preexisting_blocked_save_cannot_resume_a_stale_posting_session(self):
        server._chat_history.finish('before',{'status':'finished','route':'xa-notes','result':OLD,
            'notes_chat':self.chat,'post_receipt':self.original_receipt,'post_status':'posted',
            'correction_save':{'status':'blocked','message':'Synthetic older unconfirmed source edit.'}})
        result,transport=self.post()
        transport.assert_not_called()
        self.assertEqual(result['note_correction']['state'],'unresolved')
        self.assertNotIn('post_status',result)

    def test_exact_body_and_original_verified_customer_only_then_no_replay(self):
        self.corrected()
        receipt={'note_id':'original-note','customer_url':TARGET,
                 'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result,transport=self.post({'status':'finished','result':NEW,'note_receipts':[receipt]})
        self.assertEqual(result['post_status'],'posted')
        self.assertTrue(result['note_correction']['posted'])
        self.assertEqual(transport.call_args.kwargs['mode'],'opshub-post')
        self.assertEqual(transport.call_args.kwargs['note'],notes_corrections.body(NEW))
        self.assertEqual(transport.call_args.kwargs['payload']['customer_url'],TARGET)
        self.assertEqual(transport.call_args.kwargs['payload']['update_receipt'],self.original_receipt)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(transport.call_args.kwargs['payload']['body_sha256'],receipt['body_sha256'])
        again,transport=self.post(request_id='again')
        transport.assert_not_called()
        self.assertEqual(again['post_status'],'already_posted')

    def test_explicit_repost_after_confirmed_correction_creates_one_new_attempt(self):
        self.corrected()
        receipt={'note_id':'original-note','customer_url':TARGET,
                 'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        self.post({'status':'finished','note_receipts':[receipt]})
        repost={**receipt,'note_id':'explicit-repost'}
        result,transport=self.post({'status':'finished','note_receipts':[repost]},
            query='Post it again.',request_id='explicit-repost')
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(transport.call_count,1)
        self.assertTrue(transport.call_args.kwargs['payload']['explicit_repost'])
        self.assertEqual(result['post_receipt']['note_id'],'explicit-repost')
        again,transport=self.post(request_id='ordinary-follow-up')
        transport.assert_not_called()
        self.assertEqual(again['post_status'],'already_posted')

    def test_explicit_repost_never_unlocks_an_unconfirmed_attempt(self):
        self.corrected()
        self.post({'status':'partial','message':'Disconnected'})
        result,transport=self.post(query='Post it again.',request_id='repeat')
        transport.assert_not_called()
        self.assertEqual(result['note_correction']['state'],'unconfirmed')

    def test_new_note_id_cannot_confirm_an_in_place_correction(self):
        self.corrected()
        receipt={**self.original_receipt,'note_id':'unexpected-new-note',
                 'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result,worker=self.post({'status':'finished','note_receipts':[receipt]})
        self.assertEqual(worker.call_count,1)
        self.assertEqual(result['note_correction']['state'],'unconfirmed')
        _,worker=self.post(request_id='no-replay')
        worker.assert_not_called()

    def test_repeated_correction_reuses_same_note_id_and_latest_receipt(self):
        self.corrected()
        first={**self.original_receipt,'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result,_=self.post({'status':'finished','note_receipts':[first]})
        server._chat_history.start('post','Post it.',{'workflow_route':'xa-notes'})
        server._chat_history.finish('post',{**result,'route':'xa-notes'})
        revised=NEW.replace('new.example.invalid','latest.example.invalid')
        self.corrected(text=revised,request_id='second-change')
        latest={**first,'body_sha256':note_receipts.body_hash(notes_corrections.body(revised))}
        result,worker=self.post({'status':'finished','note_receipts':[latest]},request_id='second-update')
        self.assertEqual(worker.call_args.kwargs['payload']['update_receipt'],first)
        self.assertEqual(result['post_receipt']['note_id'],'original-note')
        self.assertEqual(result['note_action'],'updated')

    def test_multiple_original_notes_require_selection_before_update(self):
        server._chat_history.start('other-note','Post it again.',{'workflow_route':'xa-notes'})
        server._chat_history.finish('other-note',{'status':'finished','route':'xa-notes','result':OLD,
            'notes_chat':self.chat,'post_receipt':{**self.original_receipt,'note_id':'second-original'}})
        self.corrected()
        result,worker=self.post()
        worker.assert_not_called()
        self.assertEqual(result['status'],'partial')
        self.assertIn('which note',result['message'])

    def test_prose_wrong_body_wrong_target_and_disconnect_cannot_confirm_post(self):
        self.corrected()
        for receipt in ({}, {'note_id':'bad','customer_url':TARGET,'body_sha256':'wrong'},
                        {'note_id':'bad','customer_url':TARGET+'-other',
                         'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}):
            with self.subTest(receipt=receipt):
                self.gate.begin('call','change'); self.gate.settle('call','change',NEW,True)
                result,_=self.post({'status':'finished','result':'POSTED: claimed','note_receipts':[receipt]})
                self.assertEqual(result['status'],'partial')
                self.assertEqual(self.gate.get('call')['state'],'unconfirmed')
                _,transport=self.post(request_id='retry');transport.assert_not_called()
                with self.assertRaisesRegex(ValueError,'verification'):
                    self.gate.begin('call','new-change')
                # Separate synthetic scenario, not a production recovery operation.
                self.gate.path.unlink()

    def test_restart_and_concurrent_submit_keep_durable_no_replay_gate(self):
        self.gate.begin('call','change');self.gate.settle('call','change',NEW,True)
        self.gate.start_post('call','post',NEW)
        restored=notes_corrections.Gate(self.gate.path)
        self.assertEqual(restored.get('call')['state'],'submitting')
        with self.assertRaises(ValueError):restored.start_post('call','other',NEW)
        with self.assertRaises(ValueError):restored.begin('call','other')
        self.assertNotIn('new.example',self.gate.path.read_text(),'Journal contains hashes, not note bodies')

    def test_case_only_correction_never_requests_source_save(self):
        result=self.corrected(query='Correct the note. This case only. Do not save.')
        self.assertEqual(result['correction_save']['status'],'case_only')

    def test_commentary_never_crosses_post_transport_boundary(self):
        text=NEW+'\n\n> Internal source-routing comment, not note content.'
        self.corrected(text=text)
        receipt={'note_id':'original-note','customer_url':TARGET,
            'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result,worker=self.post({'status':'finished','note_receipts':[receipt]})
        self.assertEqual(worker.call_args.kwargs['note'],notes_corrections.body(NEW))
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['result'],text,'Display context is retained outside the posted body')

    def test_proven_preflight_rejection_is_not_an_unknown_post(self):
        self.corrected()
        result,_=self.post({'status':'error','post_attempted':False,
            'preflight_error':'note_body_mismatch','message':'Synthetic body mismatch; stopped before submission.'})
        self.assertEqual(result['post_status'],'not_posted')
        self.assertEqual(result['note_correction']['state'],'not_submitted')
        self.assertEqual(self.gate.get('call')['state'],'not_submitted')
        self.assertFalse(result['post_attempted'])
        # Reopening/checking the failed turn never retries it.
        _,worker=self.post(query='Check the outcome.',request_id='read');worker.assert_not_called()
        receipt={'note_id':'original-note','customer_url':TARGET,
            'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}
        result,worker=self.post({'status':'finished','note_receipts':[receipt]},request_id='explicit-new-post')
        self.assertEqual(result['post_status'],'posted');self.assertEqual(worker.call_count,1)

    def test_false_non_submission_prose_cannot_unlock_unknown_attempt(self):
        self.corrected()
        result,_=self.post({'status':'error','post_attempted':False,
            'preflight_error':'untrusted-unknown-code','message':'Nothing was posted.'})
        self.assertEqual(result['note_correction']['state'],'unconfirmed')

    def test_legacy_preflight_recovery_is_bound_to_exact_attempt_body_and_caller(self):
        self.corrected()
        self.gate.start_post('call','old-post',NEW)
        self.gate.finish_post('call','old-post')
        response={'status':'partial','route':'xa-notes','response_kind':'maintenance','result':NEW,
            'notes_chat':self.chat,'message':'The note changed after correction review. Nothing was posted.',
            'note_correction':{'state':'unconfirmed','posted':False,'request_id':'change'}}
        server._chat_history.start('old-post','Post it.',self.payload)
        server._chat_history.finish('old-post',response)
        for bad in ({**response,'message':'Nothing was posted.'},{**response,'result':OLD},
                    {**response,'note_receipts':[self.original_receipt]}):
            server._chat_history.finish('old-post',bad)
            with self.assertRaisesRegex(ValueError,'does not prove'):
                server.recover_corrected_notes_preflight('chat','call','old-post')
        server._chat_history.finish('old-post',response)
        result=server.recover_corrected_notes_preflight('chat','call','old-post')
        self.assertFalse(result['post_attempted']);self.assertEqual(self.gate.get('call')['state'],'not_submitted')

    def test_conversational_correction_keeps_selected_caller_before_rotation(self):
        query='Just want to make a correction here, use the revised confirmation wording.'
        payload={**self.payload,'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
        bound=server.bind_notes_correction(query,payload)
        self.assertEqual(bound['notes_chat_context']['action'],'follow_up')
        self.assertTrue(server.workflow_feedback.is_notes_correction(query))
        result=self.corrected(query=query)
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertEqual(result['notes_chat']['call_id'],'call')
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])

    def test_http_conversational_correction_then_saved_note_never_starts_a_caller(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic note guidance.')
        with patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'resolve_source',return_value=source), \
             patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(server,'prepare_notes_chat',side_effect=AssertionError('Caller rotated')), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Operational session resumed')), \
             patch.object(server,'preview_source_correction',return_value={
                 'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Synthetic case edit.'}) as review, \
             patch.object(server,'execute_with_codex',side_effect=lambda *args,**kwargs:{
                 'status':'finished','result':NEW, **({'note_receipts':[{
                     'note_id':'original-note','customer_url':TARGET,
                     'body_sha256':note_receipts.body_hash(notes_corrections.body(NEW))}]}
                     if kwargs.get('mode')=='opshub-post' else {})}) as worker:
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text(),'route':'xa-notes'}}
            for i,query in enumerate((
                'Just want to make a correction here, use the revised appointment wording.',
                'ok thanks. post the corrected note.',
            )):
                payload={**self.payload,'query':query,'request_id':'http-change-'+str(i),
                    'notes_chat_enabled':True,
                    'notes_chat_context':{'id':'chat','call_id':'call','action':'new_call'}}
                conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                conn.request('POST','/api/run',json.dumps(payload))
                result=json.loads(conn.getresponse().read());conn.close()
                self.assertEqual(result['status'],'finished',result)
                self.assertEqual(result['result'],NEW)
                self.assertEqual(result['notes_chat']['call_id'],'call')
                self.assertEqual(result['note_correction']['state'],'ready' if i==0 else 'posted')
                if i==0:
                    self.assertNotIn('post_status',result)
                    # Posting the saved correction must not restore this unrelated session.
                    server._notes_chat.state.update(id='other-chat',call_id='other-call')
                else:
                    self.assertEqual(result['post_status'],'posted')
                    self.assertEqual(result['post_receipt']['customer_url'],TARGET)
            self.assertEqual(review.call_count,1,'Retrieving the corrected note does not resave sources')
            self.assertEqual([call.kwargs['mode'] for call in worker.call_args_list],
                ['correction-plan','opshub-post'])
        self.assertEqual(len({server._chat_history.conversation_key(row)
            for row in server._chat_history.list()}),1)

    def test_saved_note_survives_acknowledgements_without_resuming_action_session(self):
        # Keep a newer valid draft that would otherwise fall outside first + last 3.
        server._chat_history.start('newer-draft','Synthetic appointment detail.',self.payload)
        server._chat_history.finish('newer-draft',{'status':'finished','route':'xa-notes',
            'result':NEW,'notes_chat':self.chat})
        server._chat_history.start('source-only','Just want to make a correction here, use the revised appointment wording.',self.payload)
        server._chat_history.finish('source-only',{'status':'finished','route':'xa-notes',
            'result':'Existing guidance covers the correction.', 'notes_chat':self.chat,
            'response_kind':'maintenance'})
        for i in range(5):
            key='ack-'+str(i)
            server._chat_history.start(key,'Synthetic wording clarification.',self.payload)
            server._chat_history.finish(key,{'status':'finished','route':'xa-notes',
                'result':'Existing guidance covers the correction.', 'notes_chat':self.chat,
                'response_kind':'maintenance'})
        _,context=server.saved_workflow_evidence('xa-notes',self.payload)
        self.assertIn(NEW,[row['answer'] for row in context])
        result=self.corrected(query='ok thanks. show the corrected note.')
        self.assertEqual(result['result'],NEW)
        self.assertEqual(result['note_correction']['state'],'ready')
        self.assertEqual(result['correction_save']['status'],'case_only')
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])
        prompt=self.transport_calls[0].args[0]
        self.assertIn('use the revised appointment wording.',prompt)
        self.assertNotIn('post_status',result,'Draft retrieval cannot broaden Post it authorization')

    def test_corrected_note_request_cannot_guess_an_unrelated_previous_caller(self):
        payload={**self.payload,'review_context_id':None,
            'notes_chat_context':{'id':'other-chat','call_id':'other-call','action':'new_call'}}
        bound=server.bind_notes_correction('ok thanks. post the corrected note.',payload)
        self.assertEqual(bound['notes_chat_context']['call_id'],'other-call')
        self.assertEqual(server.saved_workflow_evidence('xa-notes',bound)[1],[])

    def test_failed_anchor_recovers_session_only_from_same_saved_caller(self):
        server._chat_history.start('failed','Synthetic draft edit.',self.payload)
        server._chat_history.finish('failed',{'status':'error','message':'Synthetic pre-action failure.'})
        row=next(row for row in server._chat_history.list() if row['id']=='failed')
        self.assertEqual(row['notesChatId'],'chat')
        bound=server.bind_notes_correction('post the corrected note please',{
            'workflow_route':'xa-notes','review_context_id':'failed',
            'notes_chat_context':{'id':None,'call_id':'call','action':'follow_up'}})
        self.assertEqual(bound['notes_chat_context'],{'id':'chat','call_id':'call','action':'follow_up'})

    def test_explicit_recovery_link_reuses_original_note_without_retyping(self):
        orphan={'workflow_route':'xa-notes','notes_chat_context':{'id':'orphan-chat','call_id':'orphan','action':'follow_up'}}
        server._chat_history.start('orphan-intro','Just want to make a correction here, use the revised confirmation.',orphan)
        server._chat_history.finish('orphan-intro',{'status':'finished','route':'xa-notes',
            'result':'Guidance already covered.','notes_chat':{'id':'orphan-chat','call_id':'orphan'}})
        server._chat_history.start('orphan-error','post the corrected note please',orphan)
        server._chat_history.finish('orphan-error',{'status':'error','message':'Synthetic detached context.'})
        self.assertEqual(server._chat_history.attach_notes_correction('orphan-intro','before'),2)
        self.assertEqual(server._chat_history.attach_notes_correction('orphan-intro','before'),0)
        bound=server.bind_notes_correction('post the corrected note please',{
            'workflow_route':'xa-notes','review_context_id':'orphan-error',
            'notes_chat_context':{'id':'orphan-chat','call_id':'orphan','action':'follow_up'}})
        self.assertEqual(bound['notes_chat_context'],{'id':'chat','call_id':'call','action':'follow_up'})
        self.assertEqual({server._chat_history.conversation_key(row) for row in server._chat_history.list()},{'notes:call'})
        # Stored historical answers remain intact; projection only changes linkage.
        self.assertEqual(server._chat_history.items['orphan-intro']['data']['notes_chat']['call_id'],'orphan')
        restored=server.chat_history.ChatHistory(server._chat_history.path)
        self.assertEqual({restored.conversation_key(row) for row in restored.list()},{'notes:call'})

    def test_missing_attachment_recovery_retains_both_turns_without_actions(self):
        orphan={'workflow_route':'xa-notes','notes_chat_context':{'id':'orphan-chat','call_id':'orphan','action':'follow_up'}}
        for request,query in [('omission','why didnt you attacth the issue report that was filed'),
                              ('lookup','look for it')]:
            server._chat_history.start(request,query,orphan)
            server._chat_history.finish(request,{'status':'finished','route':'xa-notes',
                'result':'What property is this for?', 'needs_input':True,
                'notes_chat':{'id':'orphan-chat','call_id':'orphan','needs_input':True},
                'task_post_requested':False})
        original=json.loads(server._chat_history.path.read_text())['items']
        self.assertEqual(server._chat_history.attach_notes_correction('omission','before'),2)
        restored=server.chat_history.ChatHistory(server._chat_history.path)
        self.assertEqual({restored.conversation_key(row) for row in restored.list()},{'notes:call'})
        for request in ('before','omission','lookup'):
            self.assertEqual(restored.items[request]['data'],original[request]['data'])
        for action in ('post_receipt','note_receipts','post_status','task_post_requested'):
            if action=='task_post_requested':
                server._chat_history.items['lookup']['data'][action]=True
            else:
                server._chat_history.items['lookup']['data'][action]='synthetic-action'
            server._chat_history.items['omission'].pop('notesRecovery',None)
            server._chat_history.items['lookup'].pop('notesRecovery',None)
            with self.assertRaisesRegex(ValueError,'own note, action'):
                server._chat_history.attach_notes_correction('omission','before')
            server._chat_history.items['lookup']['data'].pop(action,None)

    def test_recovery_link_rejects_a_real_caller_with_its_own_note(self):
        server._chat_history.start('real','Just want to make a correction here.',{'workflow_route':'xa-notes'})
        server._chat_history.finish('real',{'status':'finished','route':'xa-notes','result':NEW,
            'notes_chat':{'id':'other','call_id':'other'}})
        with self.assertRaisesRegex(ValueError,'own note'):
            server._chat_history.attach_notes_correction('real','before')


if __name__=='__main__':unittest.main()
