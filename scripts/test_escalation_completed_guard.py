"""Synthetic completed-thread guard regressions. No customer cases or tools."""
import copy
import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import escalations
import server
from test_escalations import result, SLACK, CUSTOMER
from test_support import isolate_app_state


UNRELATED = ('A different caller reports a new access concern. '
             'Escalate to Example Advisor in an existing thread. Post it.')


class CompletedGuardTests(unittest.TestCase):
    def test_substantive_or_action_only_reply_cannot_reopen_completed_work(self):
        for query in (UNRELATED, 'Additional details. Send and post it.',
                      'Post it', 'Go ahead and post it', 'Send it again', 'Continue'):
            with self.subTest(query=query):
                flows = escalations.Workflows()
                first = flows.execute('Original synthetic escalation.', lambda *_:result('complete',
                    slack_url=SLACK, note_id='original-note', customer_url=CUSTOMER),
                    request_id='original', source_revision='current')
                handle = first['workflow_id']
                before = copy.deepcopy(flows.items[handle])
                rejected = flows.execute(query, lambda *_:self.fail('No model or action dispatch'),
                    workflow_id=handle, action='reply', request_id='wrong-thread', source_revision='current')
                self.assertEqual(rejected['status'], 'error')
                self.assertIn('No duplicate was posted', rejected['message'])
                self.assertEqual(flows.items[handle], before)
                self.assertNotIn('completed_actions', flows.items[handle])

    def test_same_query_in_explicit_new_workflow_does_not_inherit_original_identity(self):
        flows = escalations.Workflows()
        first = flows.execute('Original synthetic escalation.', lambda *_:result('complete',
            slack_url=SLACK, note_id='original-note', customer_url=CUSTOMER), request_id='original')
        before = copy.deepcopy(flows.items[first['workflow_id']])
        calls = []
        second = flows.execute('+1 202-555-0199 ' + UNRELATED, lambda *args:calls.append(args) or {
            'status':'finished', 'session_id':'new-synthetic-session', 'result':'Which property is this caller asking about?'},
            request_id='explicit-new-chat')
        self.assertEqual(len(calls), 1)
        self.assertIsNone(calls[0][2], 'A new chat never resumes the earlier customer session')
        self.assertNotEqual(second['workflow_id'], first['workflow_id'])
        self.assertNotIn('posted_note', second['workflow'])
        self.assertEqual(flows.items[first['workflow_id']], before)


class CompletedGuardHttpTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_wrong_thread_submission_never_reaches_owner_or_changes_completed_workflow(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)

        def request(payload):
            connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            try:
                connection.request('POST', '/api/run', json.dumps({'workflow_route':'xa-quick-slack', **payload}))
                response = connection.getresponse()
                return response.status, json.loads(response.read())
            finally:
                connection.close()

        with patch.object(server, 'run_project', return_value=result('complete', slack_url=SLACK,
                note_id='original-note', customer_url=CUSTOMER)) as runner:
            code, first = request({'query':'+1 202-555-0142 Original synthetic escalation.',
                'request_id':'original-http'})
            self.assertEqual(code, 200, first)
            self.assertEqual(first['workflow']['stage'], 'complete')
            handle = first['workflow_id']
            original = copy.deepcopy(server._chat_history.items['original-http'])
            workflow = copy.deepcopy(server._escalation_workflows.items[handle])
            code, rejected = request({'query':UNRELATED, 'request_id':'wrong-thread-http',
                'workflow_id':handle, 'workflow_action':'reply',
                'chat_binding':{'request_id':'original-http', 'original_workflow_id':'workflow:'+handle}})
            self.assertEqual(code, 200, rejected)
            self.assertEqual(rejected['status'], 'error')
            self.assertIn('No duplicate was posted', rejected['message'])
            self.assertEqual(runner.call_count, 1, 'Only the original synthetic run reaches the owner')
            self.assertEqual(server._escalation_workflows.items[handle], workflow)
            self.assertEqual(server._chat_history.items['original-http']['data'], original['data'])


if __name__ == '__main__':
    unittest.main()
