"""Synthetic runtime evidence, native-session reuse, and read-only reconciliation."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
import threading
from http.client import HTTPConnection
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import note_receipts
import server
from test_support import isolate_app_state

BODY = 'Property Address: N/A\n\nReason for Call: Seller called.\n\nCustomer Concerns: Offer status.\n\nSolution Offered: Answered the question.\n\nFollow Up Link: N/A'
NOTE = '```\n' + BODY + '\n```'


def item():
    return {'type':'mcp_tool_call', 'server':'opshub', 'tool':'call_operation', 'status':'completed',
            'arguments':{'operation_name':'CreateCustomerNote', 'variables':{'contextType':'CONTACT',
                'contextIdentifier':'synthetic-customer', 'body':BODY, 'createdByToken':'PRIVATE-TOKEN'}},
            'result':{'content':[{'type':'text','text':json.dumps({'notes':{'createNote':{'note':{'id':'synthetic-note'}}}})}]}}


class ReceiptTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_runtime_receipt_retains_only_id_url_and_body_hash(self):
        value = note_receipts.from_item(item())
        self.assertEqual(value['note_id'], 'synthetic-note')
        self.assertEqual(value['customer_url'], 'https://opshub.apps.opendoor.com/customers/synthetic-customer')
        self.assertNotIn('PRIVATE-TOKEN', json.dumps(value))
        self.assertNotIn(BODY, json.dumps(value))
        self.assertEqual(note_receipts.matching(NOTE, [value]), value)
        self.assertIsNone(note_receipts.matching(NOTE.replace('Answered', 'Changed'), [value]))
        self.assertEqual(note_receipts.matching(NOTE, [value, value]), value)
        self.assertIsNone(note_receipts.matching(NOTE, [value, {**value, 'note_id':'another-note'}]))

    def test_failure_wrong_context_and_prose_do_not_confirm_a_post(self):
        dry=item(); dry['arguments']['dry_run']=True
        self.assertIsNone(note_receipts.from_item(dry))
        import escalation_receipts
        self.assertNotIn('note_target',escalation_receipts.from_item(dry))
        dry=item(); dry['result']['content'][0]['text']=json.dumps({'_dry_run':True,'notes':{'createNote':{'note':{'id':'fake-note'}}}})
        self.assertIsNone(note_receipts.from_item(dry))
        for change in [{'server':'other'}, {'tool':'list_customers'}, {'status':'failed'},
                       {'error':{'message':'failed'}}, {'result':{'isError':True}},
                       {'result':{'content':[{'type':'text','text':'Posted successfully.'}]}}]:
            self.assertIsNone(note_receipts.from_item({**item(), **change}))
        for key, value in [('contextType','PROPERTY'), ('contextIdentifier','../bad'), ('body','')]:
            event = item(); event['arguments']['variables'][key] = value
            self.assertIsNone(note_receipts.from_item(event))
        parsed = codex_runner.parse_events(json.dumps({'type':'item.completed', 'item':{'type':'agent_message', 'text':'POSTED: fake-id'}}))
        self.assertEqual(parsed['note_receipts'], [])

    def test_parsed_completed_mcp_call_does_not_leak_payloads(self):
        parsed = codex_runner.parse_events('\n'.join(json.dumps(e) for e in [
            {'type':'item.completed', 'item':item()},
            {'type':'item.completed', 'item':{'type':'agent_message','text':NOTE}},
            {'type':'turn.completed'}]))
        self.assertEqual(len(parsed['note_receipts']), 1)
        self.assertNotIn('PRIVATE-TOKEN', json.dumps(parsed))
        self.assertNotIn(BODY, json.dumps(parsed['trace']))

    def test_update_receipt_requires_exact_success_and_retained_customer(self):
        event=item()
        event['arguments']={'operation_name':'UpdateCustomerNote','variables':{
            'contextType':'CONTACT','id':'synthetic-note','body':BODY}}
        event['result']['content'][0]['text']=json.dumps({'notes':{'updateNote':{'note':{'id':'synthetic-note'}}}})
        update=note_receipts.update_from_item(event)
        self.assertEqual(update,{'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(BODY)})
        original=note_receipts.from_item(item())
        self.assertEqual(note_receipts.bind_updates([update],[original]),[original])
        self.assertEqual(note_receipts.bind_updates([update],[]),[])
        self.assertEqual(note_receipts.bind_updates([update],[{**original,'note_id':'another-note'}]),[])
        parsed=codex_runner.parse_events(json.dumps({'type':'item.completed','item':event}))
        self.assertEqual(parsed['note_updates'],[update])
        self.assertEqual(parsed['note_receipts'],[],'An update alone cannot claim which caller owns it')
        for response in [{'notes':{'updateNote':{'note':{'id':'wrong-note'}}}},
                         {'errors':[{'message':'denied'}]}, {'_dry_run':True}, {'claimed':'updated'}]:
            event['result']['content'][0]['text']=json.dumps(response)
            self.assertIsNone(note_receipts.update_from_item(event))

    def warm(self):
        return server._notes_chat.prepare('synthetic-revision', lambda _: {'status':'finished', 'result':'Ready when you are.', 'thread_id':'synthetic-thread'})

    def post(self, receipt=True):
        state = server._notes_chat.public()
        output = {'status':'finished','result':NOTE,'thread_id':'synthetic-thread',
                  'note_receipts':[note_receipts.from_item(item())] if receipt else []}
        with patch.object(server, 'notes_revision', return_value='synthetic-revision'), patch.object(server, 'run_project', return_value=output) as run:
            result = server.execute_notes_chat('Seller called. post it', {'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'], 'notes_action':'new_call', 'request_id':'synthetic-post'})
        return result, run

    def test_successful_native_post_unblocks_next_caller_in_same_loaded_thread(self):
        self.warm(); result, run = self.post()
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['post_status'], 'posted')
        self.assertFalse(result['notes_chat']['attention'])
        self.assertFalse(server._notes_chat.state['post_requested'])
        self.assertEqual(run.call_args.args[0], 'Seller called. post it')
        state = server._notes_chat.public()
        calls = []
        second = server._notes_chat.execute('Another caller', 'synthetic-revision',
            lambda text, thread, *args: calls.append(thread) or {'status':'finished','result':NOTE,'thread_id':thread},
            chat_id=state['id'], call_id=state['call_id'], action='new_call', request_id='next', post_requested=False)
        self.assertEqual(calls, ['synthetic-thread'])
        self.assertEqual(second['notes_chat']['id'], state['id'])
        self.assertEqual(second['notes_chat']['call_count'], 2)

    def test_native_post_receipt_does_not_clear_a_reported_supporting_link_gap(self):
        self.warm();state=server._notes_chat.public()
        receipt=note_receipts.from_item(item())
        response={'status':'finished','result':NOTE+'\nPosted to OpsHub. The report link could not be verified.',
            'thread_id':'synthetic-thread','note_receipts':[receipt]}
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
                patch.object(server,'run_project',return_value=response):
            result=server.execute_notes_chat('Seller called. Filed a report. Post it.',{
                'notes_chat_id':state['id'],'notes_call_id':state['call_id'],
                'notes_action':'new_call','request_id':'missing-report-link'})
        self.assertEqual(result['post_receipt'],receipt,'Keep the actual posting receipt; never imply it failed')
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['status'],'partial')
        self.assertEqual(result['supporting_link_status']['state'],'missing')
        self.assertTrue(result['notes_chat']['needs_input'])
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(server._notes_chat.state['post_requested'],'Retain the original unfinished request')

    def test_missing_link_holds_new_post_and_link_answer_continues_original_call(self):
        # Transport fixture, not a claim about live model reasoning.
        self.warm();state=server._notes_chat.public()
        link='https://example.slack.com/archives/CSYNTHETIC/p1794000000123456'
        linked=NOTE.replace('Follow Up Link: N/A','Follow Up Link: '+link)
        receipt={**note_receipts.from_item(item()),'body_sha256':note_receipts.body_hash(
            linked.removeprefix('```\n').removesuffix('\n```'))}
        replies=[{'status':'finished','thread_id':'synthetic-thread','result':NOTE+
            '\nSupporting link needed; note not posted. Please provide the existing report link.'},
            {'status':'finished','thread_id':'synthetic-thread','result':linked,'note_receipts':[receipt]}]
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
                patch.object(server,'run_project',side_effect=replies) as run:
            first=server.execute_notes_chat('Seller called. Filed a report. Post it.',{
                'notes_chat_id':state['id'],'notes_call_id':state['call_id'],
                'notes_action':'new_call','request_id':'held-for-report'})
            self.assertTrue(first['needs_input'])
            self.assertNotIn('post_receipt',first)
            self.assertTrue(server._notes_chat.state['post_requested'])
            active=first['notes_chat']
            done=server.execute_notes_chat(link,{'notes_chat_id':active['id'],
                'notes_call_id':active['call_id'],'notes_action':'follow_up','request_id':'report-link-answer'})
        self.assertEqual(done['post_receipt'],receipt)
        self.assertEqual(done['notes_chat']['call_id'],active['call_id'])
        self.assertIn(link,done['result'])
        self.assertEqual(run.call_count,2)
        self.assertFalse(server._notes_chat.state['post_requested'])

    def test_native_follow_up_update_binds_only_the_retained_call_receipt(self):
        self.warm(); posted,_=self.post()
        state=posted['notes_chat']
        revised=NOTE.replace('Answered the question.','Answered the question and documented the appointment.')
        update={'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(
            revised.removeprefix('```\n').removesuffix('\n```'))}
        response={'status':'finished','result':revised,'thread_id':'synthetic-thread','note_updates':[update]}
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
             patch.object(server,'run_project',return_value=response) as native:
            result=server.execute_notes_chat('Post the corrected note.',{'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'],'notes_action':'follow_up','request_id':'synthetic-update'})
        self.assertEqual(native.call_count,1)
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(result['post_receipt']['note_id'],'synthetic-note')
        self.assertEqual(result['post_receipt']['body_sha256'],update['body_sha256'])
        self.assertFalse(result['notes_chat']['attention'])

    def test_native_update_cannot_borrow_another_call_receipt(self):
        self.warm(); posted,_=self.post()
        state=posted['notes_chat']
        server._notes_chat.state['post_receipts'][0]['call_id']='another-call'
        response={'status':'finished','result':NOTE,'thread_id':'synthetic-thread',
                  'note_updates':[{'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(BODY)}]}
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
             patch.object(server,'run_project',return_value=response):
            result=server.execute_notes_chat('Post the corrected note.',{'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'],'notes_action':'follow_up','request_id':'unowned-update'})
        self.assertNotIn('post_receipt',result)
        self.assertNotIn('note_action',result)

    def test_native_merge_question_preserves_post_intent_until_email_reply(self):
        self.warm()
        question = 'Found two profiles. Which email should be primary: primary@example.invalid or alternate@example.invalid? Posting is pending account consolidation.'
        state = server._notes_chat.public()
        with patch.object(server, 'notes_revision', return_value='synthetic-revision'), patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'synthetic-thread', 'result':NOTE + '\n\n' + question}):
            pending = server.execute_notes_chat('Seller called. post it', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'], 'notes_action':'new_call', 'request_id':'merge-question'})
        self.assertTrue(pending['needs_input'])
        self.assertEqual(pending['input_question'], question)
        self.assertTrue(pending['notes_chat']['needs_input'])
        self.assertTrue(server._notes_chat.state['post_requested'])
        self.assertNotIn('post_status', pending)
        state = pending['notes_chat']
        with patch.object(server, 'notes_revision', return_value='synthetic-revision'), patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'synthetic-thread', 'result':NOTE,
                'note_receipts':[note_receipts.from_item(item())]}) as native:
            posted = server.execute_notes_chat('primary@example.invalid', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'], 'notes_action':'follow_up', 'request_id':'merge-answer'})
        self.assertEqual(native.call_args.args[0], 'primary@example.invalid')
        self.assertEqual(native.call_args.kwargs['resume_thread'], 'synthetic-thread')
        self.assertTrue(posted['task_post_requested'])
        self.assertEqual(posted['post_status'], 'posted')
        self.assertFalse(posted['notes_chat']['needs_input'])
        self.assertFalse(posted['notes_chat']['attention'])
        self.assertFalse(server._notes_chat.state['post_requested'])

    def test_reconcile_old_warning_uses_saved_receipt_without_posting_again(self):
        self.warm(); result, _ = self.post(receipt=False)
        self.assertEqual(result['status'], 'partial')
        server._chat_history.start('saved-request', 'Synthetic shorthand', {})
        server._chat_history.finish('saved-request', {**result, 'route':'xa-notes'})
        current = result['notes_chat']
        receipt = note_receipts.from_item(item())
        with patch.object(server, 'read_last_project_turn', return_value={'result':NOTE,'note_receipts':[receipt]}) as reader, patch.object(server, 'run_project') as model:
            repaired = server.verify_recorded_notes_post(current['id'], current['call_id'])
        model.assert_not_called()
        reader.assert_called_once()
        self.assertFalse(repaired['notes_chat']['attention'])
        self.assertEqual(repaired['latest_response']['post_status'], 'posted')
        self.assertEqual(server._chat_history.list()[0]['data']['status'], 'finished')
        self.assertEqual(server._notes_chat.state['thread_id'], 'synthetic-thread')

    def test_instruction_race_after_exact_post_is_not_reported_unposted(self):
        self.warm()
        state = server._notes_chat.public()
        receipt = note_receipts.from_item(item())
        for valid in (False, True):
            output = {'status':'error', 'result':NOTE, 'thread_id':'synthetic-thread',
                'source_refresh_required':True, 'recovery_required':True,
                'message':'Project instructions changed during this continuation. Verify existing action outcomes before continuing.',
                'note_receipts':[receipt] if valid else []}
            with patch.object(server, 'notes_revision', return_value='synthetic-revision'), \
                 patch.object(server, 'run_owned_project', return_value=output) as native:
                result = server.execute_notes_chat('Seller called. post it' if not valid else 'Continue this call', {
                    'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                    'notes_action':'new_call' if not valid else 'follow_up', 'request_id':f'race-{valid}'})
            state = result['notes_chat']
            self.assertEqual(native.call_count, 1)
            if not valid:
                self.assertEqual(result['status'], 'error')
                self.assertTrue(server._notes_chat.state['post_requested'])
                self.assertNotIn('post_status', result)
            else:
                self.assertEqual(result['status'], 'finished')
                self.assertEqual(result['post_status'], 'posted')
                self.assertFalse(result['recovery_required'])
                self.assertTrue(result['instruction_refresh_pending'])
                self.assertFalse(state['attention'])
                self.assertFalse(server._notes_chat.state['post_requested'])

    def test_archived_source_race_repair_never_restores_or_replays_a_call(self):
        self.warm(); posted, _ = self.post()
        receipt = posted['post_receipt']
        original = copy.deepcopy(server._notes_chat.state)
        original.update(attention=True, post_requested=True)
        server._chat_history.start('source-race', 'Synthetic caller', {})
        server._chat_history.finish('source-race', {**posted, 'route':'xa-notes',
            'status':'error', 'result':'', 'post_receipt':None, 'post_status':None,
            'message':'Project instructions changed during this continuation. Verify existing action outcomes before continuing.'})
        current = {'id':'new-session', 'call_id':'new-call', 'thread_id':'different-thread',
                   'running':True, 'post_requested':True, 'requests':['unrelated-request']}
        server._notes_chat.state = {**current, 'archived_sessions':[original]}
        for saved in [
            {'result':NOTE,'note_receipts':[]},
            {'result':NOTE.replace('Answered','Changed'),'note_receipts':[receipt]},
            {'result':NOTE,'note_receipts':[{**receipt, 'note_id':'another-note'}]},
        ]:
            with patch.object(server, 'read_last_project_turn', return_value=saved), \
                 patch.object(server, 'run_project') as model:
                with self.assertRaises(ValueError):
                    server.verify_recorded_notes_post(original['id'], original['call_id'])
                model.assert_not_called()
        with patch.object(server, 'read_last_project_turn', return_value={'result':NOTE,'note_receipts':[receipt]}), \
             patch.object(server, 'run_project') as model:
            repaired = server.verify_recorded_notes_post(original['id'], original['call_id'])
        model.assert_not_called()
        self.assertEqual({k:server._notes_chat.state[k] for k in current},current)
        self.assertTrue(repaired['notes_chat']['archived'])
        self.assertEqual(repaired['latest_response']['result'],NOTE)
        self.assertEqual(repaired['latest_response']['post_status'],'posted')
        self.assertFalse(original['attention'])
        self.assertFalse(original['post_requested'])
        self.assertEqual(server._chat_history.list()[0]['data']['post_receipt'], receipt)

    def correction(self, receipts, *, text='Posted the pending note. Saved the correction locally.'):
        self.warm()
        state = server._notes_chat.state
        state.update(call_id='synthetic-call', post_requested=True, needs_input=True)
        with patch.object(server, 'notes_revision', return_value='synthetic-revision'), patch.object(
                server, 'run_owned_project', return_value={'status':'finished', 'result':text,
                    'thread_id':'synthetic-thread', 'note_receipts':receipts,
                    'correction_save':{'status':'saved','source_verified':True}}):
            return server.execute_notes_chat('Save this correction and finish the pending note.', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'follow_up', 'request_id':f'correction-{len(state.get("requests", []))}'})

    def test_correction_with_inherited_post_and_actual_receipt_is_complete(self):
        result = self.correction([note_receipts.from_item(item())])
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['response_kind'], 'maintenance')
        self.assertEqual(result['post_status'], 'posted')
        self.assertFalse(result.get('needs_input'))
        self.assertFalse(result['notes_chat']['needs_input'])
        self.assertFalse(result['notes_chat']['attention'])
        self.assertFalse(server._notes_chat.state['post_requested'])

    def test_correction_save_alone_cannot_confirm_inherited_post(self):
        result = self.correction([])
        self.assertEqual(result['status'], 'partial')
        self.assertFalse(result.get('needs_input'), 'An unverified post is not an unanswered question')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(server._notes_chat.state['post_requested'])

    def test_prose_post_marker_cannot_replace_correction_post_evidence(self):
        result = self.correction([], text='Saved the correction.\nPOSTED: invented-note')
        self.assertEqual(result['status'], 'partial')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(server._notes_chat.state['post_requested'])

    def test_correction_cannot_dismiss_real_question_or_ambiguous_posts(self):
        receipt = note_receipts.from_item(item())
        result = self.correction([receipt], text='Saved the correction. Which email should be primary?')
        self.assertTrue(result['needs_input'])
        self.assertTrue(result['notes_chat']['needs_input'])
        self.assertTrue(server._notes_chat.state['post_requested'])
        server._notes_chat.responses.clear()
        result = self.correction([receipt, {**receipt, 'note_id':'second-note'}])
        self.assertEqual(result['status'], 'partial')
        self.assertTrue(result['notes_chat']['attention'])

    def test_repair_stale_correction_requires_same_completed_turn_and_post_receipt(self):
        result = self.correction([note_receipts.from_item(item())])
        text = result['result']
        stale = {**result, 'needs_input':True, 'input_question':text,
                 'message':'Review the project response and continue this call. No action completion was inferred.'}
        server._notes_chat.state.update(needs_input=True, post_requested=True)
        server._chat_history.start('saved-correction', 'Synthetic correction', {})
        server._chat_history.finish('saved-correction', stale)
        state = result['notes_chat']
        for saved in [{'result':text, 'note_receipts':[]},
                      {'result':'A different turn.', 'note_receipts':result['note_receipts']}]:
            with patch.object(server, 'read_last_project_turn', return_value=saved), self.assertRaises(ValueError):
                server.verify_recorded_notes_post(state['id'], state['call_id'])
            self.assertTrue(server._notes_chat.state['needs_input'])
        with patch.object(server, 'read_last_project_turn', return_value={
                'result':text, 'note_receipts':result['note_receipts']}), patch.object(server, 'run_project') as model:
            repaired = server.verify_recorded_notes_post(state['id'], state['call_id'])
        model.assert_not_called()
        self.assertFalse(repaired['notes_chat']['needs_input'])
        self.assertFalse(repaired['latest_response']['needs_input'])
        self.assertFalse(server._notes_chat.state['post_requested'])
        self.assertEqual(repaired['latest_response']['response_kind'], 'maintenance')

    def test_http_correction_keeps_verified_post_status_without_a_note_box(self):
        self.warm()
        state = server._notes_chat.state
        state.update(call_id='synthetic-call', post_requested=True, needs_input=True)
        text = 'Posted the pending note. Saved the correction locally.'
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with patch.object(server, 'notes_revision', return_value='synthetic-revision'), patch.object(
                    server, 'run_owned_project', return_value={'status':'finished', 'result':text,
                        'thread_id':'synthetic-thread', 'note_receipts':[note_receipts.from_item(item())],
                        'correction_save':{'status':'saved','source_verified':True}}):
                conn = HTTPConnection('127.0.0.1', httpd.server_port)
                conn.request('POST', '/api/run', json.dumps({'query':'Fix the current note and finish the pending post.',
                    'workflow_route':'xa-notes', 'notes_chat_enabled':True, 'request_id':'http-correction',
                    'notes_chat_context':{'id':state['id'], 'call_id':state['call_id'], 'action':'follow_up'}}),
                    {'Content-Type':'application/json'})
                result = json.loads(conn.getresponse().read()); conn.close()
            self.assertEqual(result['status'], 'finished')
            self.assertEqual(result['post_status'], 'posted')
            self.assertFalse(result['notes_chat']['needs_input'])
        finally:
            httpd.shutdown(); httpd.server_close()

    def test_mismatched_receipt_cannot_clear_saved_warning(self):
        self.warm(); result, _ = self.post(receipt=False)
        server._chat_history.start('saved-request', 'Synthetic shorthand', {})
        server._chat_history.finish('saved-request', result)
        state = result['notes_chat']
        with patch.object(server, 'read_last_project_turn', return_value={'result':NOTE,'note_receipts':[]}), self.assertRaises(ValueError):
            server.verify_recorded_notes_post(state['id'], state['call_id'])
        self.assertTrue(server._notes_chat.state['attention'])

    def test_http_new_chat_and_next_caller_reuse_notes_with_distinct_call_boundaries(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        calls = []
        threads = []
        def native(text, project, source, **kwargs):
            calls.append((text, kwargs))
            self.assertNotEqual(text, 'ready', 'Direct calls must not add a warm-up turn')
            thread = kwargs['resume_thread']
            if not thread:
                thread = 'thread-' + str(len(threads))
                threads.append(thread)
            return {'status':'finished','result':NOTE,'thread_id':thread}
        def request(query, state, request_id, fresh=False):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', '/api/run', json.dumps({'query':query, 'workflow_route':'auto',
                'notes_chat_enabled':True, 'new_chat':fresh, 'request_id':request_id,
                'notes_chat_context':{'id':state.get('id'),'call_id':state.get('call_id'),'action':'new_call'}}), {'Content-Type':'application/json'})
            response = json.loads(conn.getresponse().read());conn.close();return response
        try:
            with patch.object(server,'notes_revision',return_value='synthetic-revision'), patch.object(server,'run_project',side_effect=native):
                first = request('seller called about their final offer', {}, 'first')
                self.assertEqual(first['route'], 'xa-notes')
                self.assertEqual(first['status'], 'finished')
                old = first['notes_chat']
                fresh = request('seller called about their final offer', old, 'fresh', fresh=True)
                self.assertEqual(fresh['status'], 'finished')
                self.assertEqual(fresh['notes_chat']['id'], old['id'])
                self.assertNotEqual(fresh['notes_chat']['call_id'], old['call_id'])
                self.assertFalse(server._notes_chat.state.get('archived_sessions'))
                second = request('seller called about their final offer', fresh['notes_chat'], 'next')
                self.assertEqual(second['notes_chat']['id'], fresh['notes_chat']['id'])
                self.assertEqual(len(threads), 1, 'New Chat and Next Caller must reuse the existing notes thread')
                self.assertEqual(len(calls), 3, 'Exactly one model turn per request')
                self.assertEqual(calls[-1][1]['resume_thread'], threads[-1])
                self.assertTrue(all(call[1]['project_native'] for call in calls))
        finally:
            httpd.shutdown();httpd.server_close()

    def test_new_chat_routed_to_zendesk_does_not_prepare_notes(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with patch.object(server,'prepare_notes_chat') as notes, patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':'```\nReply\n```\n\n```\nInternal note\n```'}):
                conn = HTTPConnection('127.0.0.1',httpd.server_port)
                conn.request('POST','/api/run',json.dumps({'query':'Ticket #5123456','workflow_route':'auto','notes_chat_enabled':True,'new_chat':True,'request_id':'ticket-routing'}),{'Content-Type':'application/json'})
                response=json.loads(conn.getresponse().read());conn.close()
                self.assertEqual(response['route'],'zendesk')
                notes.assert_not_called()
        finally:
            httpd.shutdown();httpd.server_close()


if __name__ == '__main__':
    unittest.main()
