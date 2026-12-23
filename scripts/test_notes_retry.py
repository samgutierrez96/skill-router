"""Exact failed-call retries; synthetic persisted state and connector-free HTTP."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
import workflow_resume
from test_support import isolate_app_state


class NotesRetryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.query = '+1 202-555-0123 Synthetic caller B. Post it.'
        self.history.start('failed-b', self.query, {'workflow_route':'xa-notes'})
        self.history.finish('failed-b', {'status':'error', 'route':'xa-notes',
            'request_started':False, 'turn_submitted':False, 'recovery_action':'new_call',
            'notes_chat':{'id':'unrelated-active-session', 'call_id':'unrelated-active-call'},
            'message':'Synthetic OpsHub connection timeout.'})
        self.row = self.history.items['failed-b']
        self.payload = {'query':'retry', 'workflow_route':'xa-notes', 'request_id':'retry-b',
            'notes_startup_retry':{'request_id':self.row['id'], 'updated_at':self.row['updatedAt']},
            'chat_binding':{'request_id':'failed-b','original_workflow_id':'notes:failed-b'}}

    def test_retry_uses_only_original_query_and_not_the_reported_previous_caller(self):
        before = self.history.path.read_bytes()
        result = workflow_resume.prepare_notes_retry(self.history, self.payload)
        self.assertEqual(result['query'], self.query)
        self.assertEqual(result['chat_binding'], {'request_id':'failed-b', 'original_workflow_id':'notes:failed-b'})
        self.assertNotIn('notes_chat_context', result)
        self.assertNotIn('new_chat', result)
        self.assertEqual(self.history.path.read_bytes(), before)

    def test_stale_missing_mismatched_or_injected_context_never_retries(self):
        for changes in ({'notes_startup_retry':{'request_id':'missing', 'updated_at':1}},
                        {'notes_startup_retry':{'request_id':'failed-b', 'updated_at':0}},
                        {'query':'Post a different caller'}, {'workflow_route':'zendesk'},
                        {'new_chat':True}, {'ticket_id':'5123456'}, {'workflow_id':'other'},
                        {'notes_chat_context':{'id':'other', 'action':'new_call'}},
                        {'chat_binding':{'request_id':'other', 'original_workflow_id':'notes:other'}}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare_notes_retry(self.history, {**self.payload, **changes})

    def test_uncertain_started_or_posted_outcomes_never_replay(self):
        original = copy.deepcopy(self.row['data'])
        for changes in ({'request_started':True}, {'request_started':None}, {'turn_submitted':None},
                        {'turn_submitted':True}, {'recovery_action':'follow_up'},
                        {'response_kind':'maintenance'}, {'post_receipt':{'note_id':'retain'}},
                        {'post_status':'posted'}, {'note_receipts':[{'note_id':'retain'}]},
                        {'tool_receipts':{'version':1, 'calls':[{'tool':'synthetic'}]}}):
            self.row['data'] = {**original, **changes}
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare_notes_retry(self.history, self.payload)

    def test_atomic_claim_and_restart_prevent_a_second_retry(self):
        first = workflow_resume.prepare_notes_retry(self.history, self.payload)
        second = workflow_resume.prepare_notes_retry(self.history, {**self.payload, 'request_id':'second'})
        self.history.start('retry-b', first['query'], first)
        with self.assertRaisesRegex(ValueError, 'newer or running'):
            self.history.start('second', second['query'], second)
        self.assertNotIn('second', self.history.items)
        restored = server.chat_history.ChatHistory(self.history.path)
        with self.assertRaisesRegex(ValueError, 'newer or running'):
            workflow_resume.prepare_notes_retry(restored, self.payload)
        self.assertEqual(restored.items['retry-b']['notesStartupRetry'], self.payload['notes_startup_retry'])

    def test_http_retry_preserves_unrelated_running_call_and_uses_an_isolated_runtime(self):
        chat = server._notes_chat
        chat.state = {'id':'active-a', 'call_id':'call-a', 'thread_id':'thread-a',
            'running':True, 'revision':'synthetic', 'requests':['running-a'], 'post_requested':True}
        chat._save()
        before = copy.deepcopy(chat.state)
        # A rolled-back preflight can report the old active caller. That
        # snapshot must neither identify the failed new caller nor block Retry.
        self.row['data']['notes_chat'] = {'id':'active-a', 'call_id':'call-a'}
        self.history.start('running-a', 'Synthetic unrelated call A', {'workflow_route':'xa-notes',
            'notes_chat_context':{'id':'active-a', 'call_id':'call-a', 'action':'follow_up'}})
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0), server.Handler)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda:(httpd.shutdown(), worker.join()))
        def post(payload):
            connection = HTTPConnection(*httpd.server_address, timeout=5)
            try:
                connection.request('POST', '/api/run', json.dumps(payload), {'Content-Type':'application/json'})
                response = connection.getresponse()
                return response.status, json.loads(response.read())
            finally:
                connection.close()
        with patch.object(server, 'notes_revision', return_value='synthetic'), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished',
                'thread_id':'isolated-thread-b', 'result':'Which synthetic detail is missing?'}) as run:
            status, result = post({**self.payload, 'request_id':'rejected-client-child',
                'chat_binding':{'request_id':'client-only-rejection','original_workflow_id':'notes:failed-b'}})
            self.assertEqual(status, 400, result)
            self.assertEqual(run.call_count, 0)
            self.assertNotIn('rejected-client-child', self.history.items)
            status, result = post(self.payload)
            self.assertEqual(status, 200, result)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.args[0], self.query)
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertEqual(run.call_args.kwargs['ready_mcp'], 'opendoor-opshub', 'Original posting intent is retained')
            self.assertNotEqual(result['notes_chat']['id'], 'active-a')
            self.assertNotEqual(result['notes_chat']['call_id'], 'call-a')
            self.assertEqual(chat.state, before)
            self.assertEqual(self.history.items['running-a']['state'], 'running')
            status, result = post({**self.payload, 'request_id':'duplicate'})
            self.assertEqual(status, 400, result)
            self.assertEqual(run.call_count, 1)
            self.assertNotIn('duplicate', self.history.items)

    def test_previous_lane_snapshot_is_not_caller_identity_or_a_posting_check(self):
        self.row['data']['task_post_requested'] = True
        self.assertEqual(self.history.conversation_key(self.row), 'notes:failed-b')
        before = self.history.path.read_bytes()
        result = workflow_resume.prepare_notes_retry(self.history, self.payload)
        self.assertEqual(result['chat_binding']['original_workflow_id'], 'notes:failed-b')
        self.assertEqual(self.history.path.read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
