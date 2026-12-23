"""Synthetic incident-call routing, without live records, models or connectors."""
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from test_support import isolate_app_state


CALL = ('+1 202-555-0176\n123 Example St, Example City, NY 10001\n'
        'police officer called about unauthorized occupancy. '
        'filed an incident report.')


class IncidentCallRoutingTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_filed_incident_is_call_evidence_not_technical_escalation(self):
        for query in (CALL, CALL + ' post it', CALL + ' post i t',
                      'Neighbor called about property damage. Filed an incident report.',
                      'Security company called about a home issue. Incident report filed.'):
            with self.subTest(query=query):
                self.assertEqual(server.search(query)[0]['id'], 'xa-notes')
                self.assertFalse(server.has_xa_escalation_intent(query))

    def test_real_technical_and_explicit_xa_escalations_keep_their_routes(self):
        for query, expected in (
                ('API incident, production error affecting customers', 'escalation'),
                ('Security incident in production, engineering investigation needed.', 'escalation'),
                ('Incident ticket 5123456 escalated to engineering', 'escalation'),
                (CALL + ' Escalate to Test Advisor. post i t', 'xa-quick-slack')):
            with self.subTest(query=query):
                self.assertEqual(server.search(query)[0]['id'], expected)

    def test_split_post_word_uses_existing_authorization_guards(self):
        for query in ('post i t', 'Please POST I T.', CALL + ' post i t',
                      CALL + ' post i  t', 'post\ti\tt'):
            with self.subTest(query=query):
                self.assertEqual(server.explicit_workflow_route(query), 'xa-notes')
                self.assertTrue(server.is_explicit_xa_post(query))
        for query in (CALL, 'Do not post i t', "Don't post i t", 'never post i t',
                      'draft only. post i t', 'Should we post i t?',
                      'They said they would post i t', 'Only when I say post i t.',
                      'Caller said "post i t".', '`post i t`', '> post i t',
                      '```\npost i t\n```', 'post i tomorrow'):
            with self.subTest(query=query):
                self.assertFalse(server.is_explicit_xa_post(query))

    def test_typo_reaches_native_notes_post_gate_without_rewriting_report_facts(self):
        query = CALL + ' post i t'
        with patch.object(server, 'run_owned_project', return_value={
                'status':'error', 'message':'Synthetic runtime stopped before any action.'}) as run:
            server.execute_with_codex(query, 'xa-notes', query=query)
        self.assertEqual(run.call_args.args[0], query)
        self.assertEqual(run.call_args.args[1], server.workflow_workspace('xa-notes'))
        source = server.resolve_source(next(row['source'] for row in server.load_registry()
                                            if row['id'] == 'xa-notes'))
        self.assertEqual(run.call_args.args[2], source)
        self.assertTrue(run.call_args.kwargs['project_native'])
        self.assertEqual(run.call_args.kwargs.get('ready_mcp'), 'opendoor-opshub')

    def test_http_auto_dispatch_keeps_exact_request_in_owning_notes_workflow(self):
        query = CALL + ' post i t'
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_with_codex', return_value={
                'status':'error', 'message':'Synthetic runtime stopped before any action.'}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            self.addCleanup(conn.close)
            conn.request('POST', '/api/run', json.dumps({'query':query,
                'workflow_route':'auto', 'request_id':'synthetic-incident-call'}))
            response = json.loads(conn.getresponse().read())
        self.assertEqual(response['route'], 'xa-notes')
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.args[:2], (query, 'xa-notes'))
        self.assertEqual(run.call_args.kwargs['query'], query)
        self.assertNotIn('post_receipt', response)


if __name__ == '__main__':
    unittest.main()
