"""Synthetic note read-back only. Never connect to a working OpsHub record."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import note_confirmation
import note_receipts
import server
import test_notes_corrections as correction_fixtures
import test_note_receipts as receipt_fixtures
from test_note_receipts import BODY, NOTE, item
from test_support import isolate_app_state
from zendesk_review import ReviewUnavailable


REVISED = NOTE.replace('Answered the question.', 'Documented the requested assessment follow-up.')
NEW_BODY = REVISED.removeprefix('```\n').removesuffix('\n```')
ORIGINAL = note_receipts.from_item(item())


def read_payload(body=NEW_BODY):
    return {'notes':{'searchNotes':{'notes':[{'id':'synthetic-note',
        'contextIdentifier':'synthetic-customer', 'body':body}], 'numResults':1}}}


class ConfirmationTests(unittest.TestCase):
    def test_read_matches_original_id_customer_and_exact_new_body(self):
        calls = []
        def reader(name, arguments):
            calls.append((name, arguments))
            return read_payload()
        result = note_confirmation.confirm(REVISED, [ORIGINAL], reader)
        self.assertEqual(result['status'], 'confirmed')
        self.assertEqual(result['receipt'], {**ORIGINAL, 'body_sha256':note_receipts.body_hash(NEW_BODY)})
        self.assertGreaterEqual(result['duration_ms'], 0)
        self.assertNotIn(NEW_BODY, json.dumps(result))
        self.assertEqual(calls, [('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':['synthetic-customer']}})])

    def test_mismatches_and_errors_stay_unconfirmed_without_retry(self):
        variants = [read_payload(BODY), {'errors':['synthetic error']}, {'_error':'synthetic error'},
                    {'_dry_run':True}, {}, {'notes':{'searchNotes':{'notes':[]}}}]
        for field, value in [('id','other-note'), ('contextIdentifier','other-customer'),
                             ('contextType','PROPERTY'), ('body',None)]:
            payload = read_payload(); payload['notes']['searchNotes']['notes'][0][field] = value
            variants.append(payload)
        duplicate = read_payload(); duplicate['notes']['searchNotes']['notes'] *= 2
        variants.append(duplicate)
        for payload in variants:
            with self.subTest(payload=payload):
                calls = []
                def reader(*args):
                    calls.append(args); return payload
                self.assertEqual(note_confirmation.confirm(REVISED, [ORIGINAL], reader)['status'], 'unconfirmed')
                self.assertEqual(len(calls), 1)
        with patch.object(note_confirmation.client, 'call', side_effect=ReviewUnavailable('PRIVATE')) as read:
            result = note_confirmation.confirm(REVISED, [ORIGINAL])
        self.assertEqual(result['reason'], 'note_read_unavailable')
        self.assertNotIn('PRIVATE', json.dumps(result)); read.assert_called_once()

    def test_unchanged_original_has_specific_reason_only_for_exact_target_and_hash(self):
        result = note_confirmation.confirm(REVISED, [ORIGINAL], lambda *_:read_payload(BODY))
        self.assertEqual(result['reason'], 'original_note_unchanged')
        self.assertNotIn(BODY, json.dumps(result))
        for field, value in [('id','other-note'), ('contextIdentifier','other-customer'),
                             ('body','Different intermediate note body.')]:
            payload=read_payload(BODY);payload['notes']['searchNotes']['notes'][0][field]=value
            result=note_confirmation.confirm(REVISED, [ORIGINAL], lambda *_:payload)
            self.assertEqual(result['reason'], 'note_read_mismatch')

    def test_unknown_ambiguous_or_invalid_targets_and_bodies_never_read(self):
        for originals in [[], [ORIGINAL, {**ORIGINAL, 'note_id':'other-note'}],
                          [ORIGINAL, {**ORIGINAL, 'customer_url':ORIGINAL['customer_url']+'-other'}],
                          [{**ORIGINAL, 'customer_url':'https://example.invalid/customers/fake'}]]:
            with patch.object(note_confirmation.client, 'call') as read:
                self.assertEqual(note_confirmation.confirm(REVISED, originals)['status'], 'unconfirmed')
                read.assert_not_called()
        for text in ['Updated successfully.', REVISED+'\n'+NOTE, None]:
            with patch.object(note_confirmation.client, 'call') as read:
                self.assertEqual(note_confirmation.confirm(text, [ORIGINAL])['status'], 'unconfirmed')
                read.assert_not_called()

    def test_transport_denies_mutations_and_extra_variables_before_connection(self):
        client = note_confirmation.NoteReadClient()
        valid = {'operation_name':'SearchAcqNotes',
                 'variables':{'contextType':'CONTACT', 'contextIdentifiers':['synthetic-customer']}}
        variants = [('call_operation', None), ('create_acq_note', valid),
                    ('call_operation', {**valid, 'operation_name':'UpdateCustomerNote'}),
                    ('call_operation', {**valid, 'dry_run':False}),
                    ('call_operation', {**valid, 'variables':{**valid['variables'], 'body':'fake'}}),
                    ('call_operation', {**valid, 'variables':{'contextType':'PROPERTY','contextIdentifiers':['fake']}})]
        with patch.object(client, '_start') as start:
            for name, arguments in variants:
                with self.subTest(name=name, arguments=arguments), self.assertRaises(ReviewUnavailable):
                    client.call(name, arguments)
            start.assert_not_called()

    def test_hosted_reuses_ephemeral_read_scope_never_a_turn_or_local_connector(self):
        client = note_confirmation.NoteReadClient(timeout=5)
        self.addCleanup(client.close)
        arguments = {'operation_name':'SearchAcqNotes',
                     'variables':{'contextType':'CONTACT','contextIdentifiers':['synthetic-customer']}}
        with patch('hosted_opshub.shutil.which',return_value='fake'), patch('hosted_opshub.app_server.AppServer') as server_type:
            runtime = server_type.return_value
            runtime._mcp_readiness.return_value = ('ready',{'opshub_execute_action':{}})
            result = {'environment':'production','tool':'opshub_execute_action','data':{'notes':{}}}
            block = {'content':[{'type':'text','text':json.dumps(result)}]}
            runtime.call.side_effect = [{'thread':{'id':'isolated'}},block,block]
            for _ in range(2):
                self.assertEqual(client.call('call_operation',arguments), result['data'])
            start, first, second = runtime.call.call_args_list
            self.assertEqual(start.args[0],'thread/start')
            self.assertTrue(start.args[1]['ephemeral'])
            self.assertEqual(start.args[1]['sandbox'],'read-only')
            self.assertEqual(runtime._mcp_readiness.call_args.kwargs['timeout'],25)
            for read in (first,second):
                self.assertEqual(read.args,('mcpServer/tool/call',dict(threadId='isolated',
                    server='opendoor-opshub',tool='opshub_execute_action',
                    arguments={'id':'search-acq-notes','variables':arguments['variables']})))
                self.assertEqual(read.kwargs['timeout'],5)


class NotesIntegrationTests(unittest.TestCase):
    # Reuse setup helpers, without importing/rerunning the original test class.
    warm = receipt_fixtures.ReceiptTests.warm
    post = receipt_fixtures.ReceiptTests.post

    def setUp(self):
        isolate_app_state(self)
        self.warm()
        self.posted, _ = self.post()

    def follow_up(self, text='Update the note with that follow-up.', **output):
        state = server._notes_chat.public()
        response = {'status':'finished','result':REVISED,'thread_id':'synthetic-thread', **output}
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
             patch.object(server,'run_project',return_value=response) as model:
            result = server.execute_notes_chat(text, {'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'],'notes_action':'follow_up',
                'request_id':f'synthetic-readback-{len(server._notes_chat.state["requests"])}'})
        self.assertEqual(model.call_count, 1)
        return result

    def test_missing_edit_event_uses_one_read_and_sets_existing_success_receipt(self):
        with patch.object(note_confirmation.client,'call',return_value=read_payload()) as read:
            result = self.follow_up()
        read.assert_called_once()
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual(result['note_verification']['status'],'confirmed')
        self.assertFalse(result['notes_chat']['attention'])
        self.assertFalse(server._notes_chat.state['post_requested'])

    def test_wrong_caller_stale_body_questions_drafts_and_wrong_threads_never_check_off(self):
        with patch.object(note_confirmation.client,'call',return_value=read_payload(BODY)) as read:
            result = self.follow_up('Post the corrected note.')
        read.assert_called_once()
        self.assertNotIn('post_receipt',result)
        self.assertTrue(result['notes_chat']['attention'])
        for query, extra in [('Draft only', {}), ('Post it', {'thread_id':'different-thread'}),
                             ('Post it', {'result':REVISED+'\nWhich email should be primary?'})]:
            server._notes_chat.responses.clear()
            with patch.object(note_confirmation.client,'call') as read:
                result = self.follow_up(query, **extra)
            read.assert_not_called(); self.assertNotIn('post_receipt',result)
        server._notes_chat.state['post_receipts'][0]['call_id'] = 'different-call'
        server._notes_chat.responses.clear()
        with patch.object(note_confirmation.client,'call') as read:
            result = self.follow_up('Post the corrected note.')
        read.assert_not_called(); self.assertNotIn('post_receipt',result)

    def test_successful_edit_event_reuses_receipt_without_extra_read(self):
        update = {'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(NEW_BODY)}
        with patch.object(note_confirmation.client,'call') as read:
            result = self.follow_up(note_updates=[update])
        read.assert_not_called(); self.assertEqual(result['post_status'],'posted')

    def test_conflicting_runtime_receipt_cannot_be_overridden_by_readback(self):
        wrong = {**ORIGINAL, 'note_id':'other-note', 'body_sha256':note_receipts.body_hash(BODY)}
        with patch.object(note_confirmation.client,'call') as read:
            result = self.follow_up('Post the corrected note.', note_receipts=[wrong])
        read.assert_not_called(); self.assertNotIn('post_receipt', result)

    def test_saved_warning_readback_repairs_only_original_archived_record(self):
        with patch.object(note_confirmation.client,'call',return_value=read_payload(BODY)):
            warning = self.follow_up('Post the corrected note.')
        state = copy.deepcopy(server._notes_chat.state)
        server._chat_history.start('synthetic-warning','Post the edited note.',{})
        server._chat_history.finish('synthetic-warning',{**warning,'route':'xa-notes'})
        current = {'id':'next-chat','call_id':'next-call','thread_id':'next-thread',
                   'running':True,'requests':['next-request'],'post_requested':True}
        server._notes_chat.state = {**current,'archived_sessions':[state]}
        with patch.object(server,'read_last_project_turn',return_value={'result':REVISED,'note_receipts':[]}), \
             patch.object(note_confirmation.client,'call',return_value=read_payload()) as read, \
             patch.object(server,'run_project') as model:
            result = server.verify_recorded_notes_post(state['id'],state['call_id'])
        read.assert_called_once(); model.assert_not_called()
        self.assertEqual(result['latest_response']['post_status'],'posted')
        self.assertTrue(result['notes_chat']['archived'])
        self.assertEqual({key:server._notes_chat.state[key] for key in current},current)

    def test_saved_warning_rejects_same_call_request_race(self):
        with patch.object(note_confirmation.client,'call',return_value=read_payload(BODY)):
            warning = self.follow_up('Post the corrected note.')
        state = server._notes_chat.public()
        server._chat_history.start('synthetic-warning','Post it',{})
        server._chat_history.finish('synthetic-warning',{**warning,'route':'xa-notes'})
        def racing_read(*args):
            server._notes_chat.state['requests'] = [*server._notes_chat.state['requests'],'newer-request']
            return read_payload()
        with patch.object(server,'read_last_project_turn',return_value={'result':REVISED,'note_receipts':[]}), \
             patch.object(note_confirmation.client,'call',side_effect=racing_read), self.assertRaises(ValueError):
            server.verify_recorded_notes_post(state['id'],state['call_id'])
        self.assertTrue(server._notes_chat.state['attention'])
        self.assertNotIn('post_receipt',server._chat_history.list()[0]['data'])

    def test_split_call_update_requires_successful_exact_update_and_fresh_read(self):
        prior = server._notes_chat.state['post_receipts'][0]
        prior['call_id'] = 'earlier-call-in-same-session'
        update = {'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(NEW_BODY)}
        with patch.object(note_confirmation.client,'call',return_value=read_payload()) as read:
            result = self.follow_up('Post the corrected note.',note_updates=[update])
        read.assert_called_once()
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['note_action'],'updated')
        self.assertFalse(result['notes_chat']['attention'])
        self.assertEqual(prior['call_id'],'earlier-call-in-same-session')

    def test_saved_split_call_warning_reconciles_with_live_read_not_a_borrowed_receipt(self):
        prior = server._notes_chat.state['post_receipts'][0]
        prior['call_id'] = 'earlier-call-in-same-session'
        update = {'note_id':'synthetic-note','body_sha256':note_receipts.body_hash(NEW_BODY)}
        with patch.object(note_confirmation.client,'call',return_value=read_payload(BODY)):
            warning = self.follow_up('Post the corrected note.',note_updates=[update])
        self.assertNotIn('post_receipt',warning)
        state = server._notes_chat.public()
        server._chat_history.start('split-warning','Synthetic continuation',{})
        server._chat_history.finish('split-warning',{**warning,'route':'xa-notes'})
        with patch.object(server,'read_last_project_turn',return_value={
                'result':REVISED,'note_receipts':[],'note_updates':[update]}), \
             patch.object(note_confirmation.client,'call',return_value=read_payload()) as read:
            result = server.verify_recorded_notes_post(state['id'],state['call_id'])
        read.assert_called_once()
        self.assertEqual(result['latest_response']['verified_request_id'],'split-warning')
        self.assertEqual(result['latest_response']['note_action'],'updated')
        self.assertFalse(result['notes_chat']['attention'])


class CorrectionIntegrationTests(unittest.TestCase):
    setUp = correction_fixtures.CorrectionTests.setUp
    corrected = correction_fixtures.CorrectionTests.corrected
    post = correction_fixtures.CorrectionTests.post

    def test_unchanged_original_reports_unsaved_edit_and_preserves_failure_without_replay(self):
        self.corrected()
        payload=read_payload(server.notes_corrections.body(correction_fixtures.OLD))
        payload['notes']['searchNotes']['notes'][0]['id']='original-note'
        with patch.object(note_confirmation.client,'call',return_value=payload) as read:
            result,worker=self.post({'status':'partial','note_update_failure':{'code':'access_denied'},
                'message':'PRIVATE connector diagnostic'})
        self.assertEqual(worker.call_count,1);read.assert_called_once()
        self.assertEqual(result['note_correction']['action'],'update')
        self.assertEqual(result['note_correction']['failure_code'],'access_denied')
        self.assertEqual(result['note_verification']['reason'],'original_note_unchanged')
        self.assertIn('Your edit was not saved in OpsHub',result['message'])
        self.assertIn('rejected access',result['note_correction']['message'])
        self.assertIn('corrected draft only',result['note_correction']['message'])
        self.assertNotIn('PRIVATE',json.dumps(result))
        self.assertNotIn('post_receipt',result)
        self.assertEqual(result['result'],correction_fixtures.NEW)
        _,worker=self.post(request_id='no-automatic-retry');worker.assert_not_called()

    def test_unavailable_read_does_not_claim_unchanged_or_saved(self):
        self.corrected()
        result,worker=self.post({'status':'partial','note_update_failure':{'code':'connection_error'}})
        self.assertEqual(worker.call_count,1)
        self.assertIn('could not be verified',result['message'])
        self.assertNotIn('still matched',result['message'])
        self.assertNotIn('post_receipt',result)
        self.assertEqual(result['note_correction']['state'],'unconfirmed')

    def test_preview_is_proven_not_submitted_and_never_read_or_repeated(self):
        self.corrected()
        with patch.object(note_confirmation.client,'call') as read:
            result,worker=self.post({'status':'partial','post_attempted':False,
                'preflight_error':'update_preview','note_update_failure':{'code':'preview_only'}})
        self.assertEqual(worker.call_count,1);read.assert_not_called()
        self.assertEqual(result['note_correction']['state'],'not_submitted')
        self.assertIn('not submitted',result['note_correction']['message'])
        _,worker=self.post(query='Check the result.',request_id='read-preview');worker.assert_not_called()

    def test_connector_review_gate_reports_not_submitted_without_a_fallback_or_retry(self):
        self.corrected()
        with patch.object(note_confirmation.client,'call') as read:
            result,worker=self.post({'status':'partial','post_attempted':False,
                'preflight_error':'operation_review_required',
                'note_update_failure':{'code':'operation_review_required'}})
        self.assertEqual(worker.call_count,1);read.assert_not_called()
        self.assertEqual(result['note_correction']['state'],'not_submitted')
        self.assertEqual(result['note_correction']['failure_code'],'operation_review_required')
        self.assertIn('authorized connector maintainer',result['message'])
        self.assertFalse(result['post_attempted']);self.assertNotIn('post_receipt',result)
        _,worker=self.post(query='Check the result.',request_id='review-required');worker.assert_not_called()

    def test_exact_edit_transport_missing_receipt_is_checked_without_second_write(self):
        self.corrected()
        revised_body = server.notes_corrections.body(correction_fixtures.NEW)
        payload = read_payload(revised_body)
        payload['notes']['searchNotes']['notes'][0]['id'] = 'original-note'
        with patch.object(note_confirmation.client, 'call', return_value=payload) as read:
            result, worker = self.post({'status':'partial','message':'Update receipt unavailable.'})
        self.assertEqual(worker.call_count, 1)
        self.assertEqual(worker.call_args.kwargs['mode'], 'opshub-post')
        self.assertEqual(result['post_status'], 'posted')
        self.assertEqual(result['post_receipt']['note_id'], 'original-note')
        self.assertEqual(result['note_correction']['state'], 'posted')
        read.assert_called_once()

    def test_preflight_rejection_does_not_read_or_replay(self):
        self.corrected()
        with patch.object(note_confirmation.client, 'call') as read:
            result, worker = self.post({'status':'error','post_attempted':False,
                'preflight_error':'note_body_mismatch','message':'Synthetic rejection.'})
        self.assertEqual(worker.call_count, 1)
        read.assert_not_called(); self.assertNotIn('post_receipt', result)


if __name__ == '__main__':
    unittest.main()
