"""Retired warm callers: synthetic history, isolated runtimes, no live actions."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
from notes_chat import NotesChat
from test_support import isolate_app_state

NOTE = ('```\nProperty Address: 123 Example Ln, Test City, NC 00000\n\n'
    'Reason for Call: Appointment status.\n\nCustomer Concerns: Confirmation requested.\n\n'
    'Solution Offered: Confirmed the appointment.\n\nFollow Up Link: '
    'https://opshub.apps.opendoor.com/property/synthetic-property\n```')
RECEIPT = {'note_id':'synthetic-note',
    'customer_url':'https://opshub.apps.opendoor.com/customers/synthetic-caller',
    'body_sha256':server.note_receipts.body_hash(server.notes_corrections.body(NOTE))}
CALL = {'id':'warm-session', 'call_id':'older-call'}


class SavedWarmCallTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.chat = server._notes_chat
        self.chat.state = dict(id=CALL['id'], call_id='newer-call', revision='synthetic',
            thread_id='newer-caller-thread', requests=['original','newer'],
            post_requested=False, running=False, needs_input=False, attention=False,
            post_receipts=[{'call_id':CALL['call_id'], **RECEIPT}])
        self.chat._save()
        self.history = server._chat_history
        self.history.start('original', '+1 202-555-0142 agent called about the appointment. post it',
            {'workflow_route':'xa-notes'})
        self.history.finish('original', dict(status='finished', route='xa-notes', result=NOTE,
            notes_chat=CALL, post_status='posted', post_receipt=RECEIPT,
            note_receipts=[RECEIPT], task_post_requested=True))

    def failed_followup(self):
        self.history.start('failed', 'Read the existing appointment status.',
            {'workflow_route':'xa-notes', 'notes_chat_context':{**CALL, 'action':'follow_up'}})
        self.history.finish('failed', dict(status='error', route='xa-notes', notes_chat=CALL,
            message='The selected saved call does not match this notes session.'))
        return copy.deepcopy(self.history.items['failed'])

    def test_retired_caller_recovers_in_its_own_durable_lane_without_touching_newer_caller(self):
        before = self.chat.path.read_bytes()
        self.chat.lock.acquire()
        try:
            with patch.object(server, 'notes_revision', return_value='synthetic'):
                lane = server.resolve_notes_followup(CALL['id'], CALL['call_id'], 'followup')
            self.assertEqual(self.chat.path.read_bytes(), before)
            self.assertNotIn('thread_id', lane.state)
            self.assertFalse(lane.state['post_requested'], 'A confirmed post is not inherited posting intent')
            self.assertEqual(lane.state['post_receipts'], [{'call_id':CALL['call_id'], **RECEIPT}])
            self.assertIs(self.chat.for_call(**dict(chat_id=CALL['id'], call_id=CALL['call_id'])), lane)
            self.assertIs(self.chat.for_session(CALL['id']), self.chat)
        finally:
            self.chat.lock.release()
        restored = NotesChat(self.chat.path)
        recovered = restored.for_session(CALL['id'], call_id=CALL['call_id'])
        self.assertTrue(recovered.state['shared_call_recovery'])
        self.assertEqual(recovered.state['call_id'], CALL['call_id'])
        self.assertEqual(restored.state['thread_id'], 'newer-caller-thread')

    def test_explicit_followup_attaches_only_original_history_and_uses_fresh_runtime(self):
        self.failed_followup()
        with patch.object(server, 'notes_revision', return_value='synthetic'):
            lane = server.resolve_notes_followup(CALL['id'], CALL['call_id'], 'followup')
            self.history.start('followup', 'Continue read-only research. Draft only.',
                {'workflow_route':'xa-notes','notes_chat_context':{**CALL,'action':'follow_up'}})
            before = self.chat.path.read_bytes()
            with patch.object(server, 'run_owned_project', return_value=dict(
                    status='finished', result=NOTE, thread_id='recovered-caller-thread')) as native:
                result = server.execute_notes_chat('Continue read-only research. Draft only.', dict(
                    notes_chat_id=CALL['id'], notes_call_id=CALL['call_id'],
                    notes_action='follow_up', request_id='followup'))
            self.assertEqual(result['status'], 'finished', result)
            prompt = native.call_args.args[0]
            self.assertIn('202-555-0142', prompt)
            self.assertIn('synthetic-caller', prompt)
            self.assertIn('synthetic-property', prompt)
            self.assertIn('synthetic-note', prompt)
            self.assertNotIn('newer-caller-thread', prompt)
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertEqual(native.call_args.kwargs['runtime_scope'], 'notes:warm-session:older-call')
            self.assertEqual(lane.state['thread_id'], 'recovered-caller-thread')
            self.assertEqual(self.chat.path.read_bytes(), before)
            runner = unittest.mock.Mock()
            duplicate = lane.execute('Again', 'synthetic', runner, chat_id=CALL['id'],
                call_id=CALL['call_id'], action='follow_up', request_id='original', post_requested=True)
            self.assertEqual(duplicate['status'], 'error')
            runner.assert_not_called()

    def test_unknown_caller_or_oversized_history_cannot_create_recovery(self):
        before = self.chat.path.read_bytes()
        with self.assertRaisesRegex(ValueError, 'original saved caller'):
            server.resolve_notes_followup(CALL['id'], 'unknown-call', 'followup')
        self.history.items['original']['query'] = 'x' * 100001
        with self.assertRaisesRegex(ValueError, 'too large'):
            server.resolve_notes_followup(CALL['id'], CALL['call_id'], 'followup')
        self.assertEqual(self.chat.path.read_bytes(), before)
        self.assertEqual(self.chat.sessions, {})

    def test_http_followup_on_older_warm_call_uses_the_isolated_lane(self):
        self.failed_followup()
        before = self.chat.path.read_bytes()
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        try:
            with patch.object(server, 'notes_revision', return_value='synthetic'), \
                 patch.object(server, 'read_project_source_load', return_value=True), \
                 patch.object(server, 'run_owned_project', return_value=dict(
                     status='finished', result=NOTE, thread_id='recovered-caller-thread')) as native:
                conn = HTTPConnection(*httpd.server_address, timeout=5)
                try:
                    conn.request('POST', '/api/run', json.dumps(dict(query='Continue the saved call. Draft only.',
                        request_id='http-followup', workflow_route='xa-notes', notes_chat_enabled=True,
                        notes_chat_context={**CALL, 'action':'follow_up'})), {'Content-Type':'application/json'})
                    result = json.loads(conn.getresponse().read())
                finally:
                    conn.close()
            self.assertEqual(result['status'], 'finished', result)
            self.assertEqual(result['notes_chat']['call_id'], CALL['call_id'])
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertEqual(self.chat.path.read_bytes(), before)
            self.assertTrue(result['notes_chat']['rotation_due'], 'Recovery runtime cannot become a shared warm caller')
        finally:
            httpd.shutdown()
            worker.join()
            httpd.server_close()

    def test_earlier_warm_caller_can_recover_after_the_shared_session_rotated(self):
        old = copy.deepcopy(self.chat.state)
        self.chat.state = dict(id='rotated-session', call_id='rotated-call', thread_id='rotated-thread',
            archived_sessions=[old], requests=[])
        self.chat._save()
        before = self.chat.path.read_bytes()
        with patch.object(server, 'notes_revision', return_value='synthetic'):
            lane = server.resolve_notes_followup(CALL['id'], CALL['call_id'], 'followup')
        self.assertTrue(lane.state['shared_call_recovery'])
        self.assertNotIn('thread_id', lane.state)
        self.assertEqual(self.chat.path.read_bytes(), before)

    def test_explicitly_relinked_answers_are_retained_but_other_callers_are_not(self):
        self.history.start('answer', 'Use the confirmed primary email already selected.',
            {'workflow_route':'xa-notes'})
        self.history.finish('answer', {'status':'error', 'message':'Synthetic detached answer.'})
        self.history.items['answer']['notesRecovery'] = {**CALL, 'target_request_id':'original'}
        self.history.start('other-answer', 'Unrelated caller answer.', {'workflow_route':'xa-notes'})
        self.history.finish('other-answer', {'status':'finished', 'notes_chat':{**CALL,'call_id':'newer-call'}})
        context, _, _, _ = server.saved_notes_context(CALL['id'], CALL['call_id'])
        self.assertEqual([turn['request_id'] for turn in context['turns']], ['original','answer'])

    def test_readonly_status_recovers_prior_receipt_without_finishing_failed_followup(self):
        failed = self.failed_followup()
        before = self.chat.path.read_bytes()
        with patch.object(server.note_status, 'check', return_value=dict(state='confirmed',
                receipt=RECEIPT, read_only=True, duration_ms=1,
                message='Matching OpsHub note verified. Nothing was posted again.')) as read, \
             patch.object(server, 'run_owned_project') as native:
            result = server.check_saved_note_status(failed['id'], failed['updatedAt'])
        read.assert_called_once()
        self.assertEqual(read.call_args.kwargs['receipt'], RECEIPT)
        native.assert_not_called()
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(result['run']['data']['post_status'], 'posted')
        self.assertEqual(result['run']['data']['status'], 'partial', 'The separate follow-up remains unresolved')
        self.assertEqual(result['run']['data']['post_receipt'], RECEIPT)
        self.assertEqual(self.chat.path.read_bytes(), before)

    def test_draft_only_followup_does_not_borrow_an_earlier_posting_intent(self):
        failed = self.failed_followup()
        self.history.items[failed['id']]['data']['task_post_requested'] = False
        with patch.object(server.note_status, 'check') as read:
            with self.assertRaisesRegex(ValueError, 'draft-only'):
                server.check_saved_note_status(failed['id'], failed['updatedAt'])
        read.assert_not_called()


if __name__ == '__main__':
    unittest.main()
