"""Synthetic Notes-to-Escalations handoffs; never call a model or connector."""
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import workflow_switch
from test_support import isolate_app_state


class WorkflowSwitchTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.reference = {'request_id':'selected-note', 'chat_id':'notes-one', 'call_id':'caller-one'}
        self.query = 'you were supposed to escalate to Test Advisor lol'
        self.add_note('selected-note', 'caller-one', 'Seller called about Final Offer; +1 202-555-0142. Draft only.')
        self.add_note('other-note', 'caller-two', 'Unrelated caller must not transfer.')

    def add_note(self, request, call, query):
        server._chat_history.start(request, query, {'workflow_route':'xa-notes'})
        server._chat_history.finish(request, {'status':'finished', 'route':'xa-notes',
            'result':'Synthetic five-field note', 'notes_chat':{'id':'notes-one', 'call_id':call},
            'post_receipt':{'note_id':'synthetic-existing-note'}})

    def test_correction_and_switch_wording(self):
        for query in (self.query, 'you were supposed to escalate....', 'Escalate to Test Advisor',
                      'Please escalate this to Test Advisor', 'switch this to escalations',
                      'this was supposed to be an escalation', 'change workflow to escalation',
                      'Actually remove this note. The seller wants to ask about appliances. Escalate to Test Advisor; draft only.'):
            with self.subTest(query=query):
                self.assertTrue(workflow_switch.is_escalation_switch(query))
                self.assertEqual(server.explicit_workflow_route(query), 'xa-quick-slack')
        for query in ('seller final offer escalated to Test Advisor', 'seller escalating to Test Advisor'):
            self.assertEqual(server.explicit_workflow_route(query), 'xa-quick-slack')
            self.assertFalse(workflow_switch.is_escalation_switch(query), 'New caller prose does not inherit the old caller')

    def test_quoted_negated_and_source_edit_text_does_not_switch(self):
        for query in ('Do not escalate to Test Advisor', 'do not switch this to escalations',
                      '"you were supposed to escalate to Test Advisor"',
                      "'you were supposed to escalate to Test Advisor'", '`escalate to Test Advisor`',
                      '```\nescalate to Test Advisor\n```', '> escalate to Test Advisor',
                      'Seller said "escalate to Test Advisor"', 'should I escalate this?',
                      'Save this rule: switch this to escalations',
                      'Actually remove this note. The seller wants to ask about appliances. Do not escalate to Test Advisor.',
                      'Actually remove this note. Seller said "escalate to Test Advisor".',
                      'Actually remove this note. Escalate to Test Advisor tomorrow.',
                      'Actually remove this note. Escalate to engineering.'):
            self.assertFalse(workflow_switch.is_escalation_switch(query), query)
        self.assertIsNone(server.explicit_workflow_route('Seller said "escalate to Test Advisor"'))
        self.assertEqual(server.explicit_workflow_route('Do not escalate to Test Advisor. Post it.'), 'xa-notes')

    def test_conversational_escalation_requests_switch_but_questions_and_edits_do_not(self):
        # Reported failure: an open ticket plus "ok lets escalate over there"
        # silently ran the ticket workflow because no switch phrase matched.
        for query in ('ok lets escalate over there', 'escalate over there',
                      'we should escalate this', 'lets escalate it'):
            with self.subTest(query=query):
                self.assertTrue(workflow_switch.is_escalation_switch(query))
                self.assertEqual(server.explicit_workflow_route(query), 'xa-quick-slack')
        for query in ('should I escalate this?', 'can we escalate over there later',
                      'tell them I will escalate this', 'seller escalating to Test Advisor',
                      'we should escalate over there next week'):
            with self.subTest(query=query):
                self.assertFalse(workflow_switch.is_escalation_switch(query))

    def test_typo_tolerant_switches_and_new_caller_routing(self):
        for query in ('switch this to escalaations', 'switch this to escalatoins',
                      'you were supposed to escalte to Test Advisor',
                      'Please escelate this to Test Advisor',
                      'this was supposed to be an escaltion'):
            with self.subTest(query=query):
                self.assertTrue(workflow_switch.is_escalation_switch(query))
                self.assertEqual(server.search(query)[0]['id'], 'xa-quick-slack')
                receipt, _ = workflow_switch.notes_handoff(server._chat_history, self.reference, query, {})
                self.assertEqual(receipt, self.reference)
        for query in ('seller final offer escaltaed to Test Advisor',
                      'seller escalatng to Test Advisor', 'seller needs escaltion for closing'):
            with self.subTest(query=query):
                self.assertEqual(server.search(query)[0]['id'], 'xa-quick-slack')
                self.assertFalse(workflow_switch.is_escalation_switch(query))

    def test_typo_matching_keeps_quote_negation_and_action_guards(self):
        for query in ('Do not escalte to Test Advisor', 'do not switch this to escalaations',
                      'no escalaations', '"escalte to Test Advisor"',
                      '`escalte to Test Advisor`', '> escalte to Test Advisor',
                      '```\nescalte to Test Advisor\n```',
                      'Seller said "escalte to Test Advisor"'):
            with self.subTest(query=query):
                self.assertFalse(workflow_switch.is_escalation_switch(query))
                self.assertIsNone(server.explicit_workflow_route(query))
                self.assertNotEqual(server.search(query)[0]['id'], 'xa-quick-slack')
        for suffix in ('do not send', "don't post", 'draft only'):
            query = 'escalte this to Test Advisor; ' + suffix
            self.assertTrue(workflow_switch.is_escalation_switch(query))
            self.assertEqual(server.escalations.choose_mode(query, 'send_and_post'), 'draft')
        for word in ('estate', 'escalator', 'calculate', 'escalationish', 'deescalate'):
            self.assertEqual(workflow_switch.normalize_escalation_words(word), word)

    def test_exact_selected_call_and_receipts_transfer_not_latest_caller(self):
        receipt, context = workflow_switch.notes_handoff(server._chat_history, self.reference, self.query, {})
        self.assertEqual(receipt, self.reference)
        self.assertIn('202-555-0142', context)
        self.assertIn('synthetic-existing-note', context)
        self.assertNotIn('Unrelated caller', context)

    def test_compound_note_correction_preserves_caller_and_action_limits(self):
        query = ('Actually remove this note. The seller wants to ask about appliances. '
                 'Escalate to Test Advisor; draft only.')
        receipt, context = workflow_switch.notes_handoff(
            server._chat_history, self.reference, query, {})
        self.assertEqual(receipt, self.reference)
        self.assertIn('202-555-0142', context)
        self.assertIn('synthetic-existing-note', context)
        self.assertNotIn('Unrelated caller', context)
        self.assertEqual(server.escalations.choose_mode(query, 'send_and_post'), 'draft')

    def test_no_send_and_draft_only_still_switch_with_restricted_authorization(self):
        for suffix in ('do not send', "don't post", 'draft only'):
            query = self.query + '; ' + suffix
            self.assertTrue(workflow_switch.is_escalation_switch(query))
            self.assertEqual(server.escalations.choose_mode(query, 'send_and_post'), 'draft')
            receipt, _ = workflow_switch.notes_handoff(server._chat_history, self.reference, query, {})
            self.assertEqual(receipt, self.reference)

    def test_missing_stale_cross_workflow_and_new_chat_context_fail_closed(self):
        for reference, payload in (({**self.reference, 'call_id':'caller-two'}, {}),
                                   ({**self.reference, 'chat_id':'other-session'}, {}),
                                   ({**self.reference, 'request_id':'missing'}, {}),
                                   (self.reference, {'new_chat':True}),
                                   (self.reference, {'workflow_id':'other-flow'})):
            with self.assertRaises(ValueError):
                workflow_switch.notes_handoff(server._chat_history, reference, self.query, payload)

    def test_running_call_and_prior_escalation_cannot_be_replayed(self):
        history = server._chat_history
        history.start('running', 'Synthetic follow-up', {'workflow_route':'xa-notes',
            'notes_chat_context':{'action':'follow_up', 'call_id':'caller-one'}})
        with self.assertRaisesRegex(ValueError, 'finish'):
            workflow_switch.notes_handoff(history, self.reference, self.query, {})
        history.finish('running', {'status':'finished','route':'xa-notes','result':'Resolved'})
        history.start('escalation', self.query, {'workflow_route':'xa-quick-slack'})
        history.finish('escalation', {'status':'partial', 'route':'xa-quick-slack', 'workflow_id':'existing-flow',
            'workflow_switch':self.reference})
        with self.assertRaisesRegex(ValueError, 'already has'):
            workflow_switch.notes_handoff(history, self.reference, self.query, {})

    def test_http_switch_runs_escalations_not_notes_with_bound_context(self):
        self.assert_http_notes_handoff(self.query)

    def test_http_compound_correction_uses_exact_saved_call_handoff(self):
        self.assert_http_notes_handoff(
            'Actually remove this note. The seller wants to ask about appliances. '
            'Escalate to Test Advisor; draft only.')

    def assert_http_notes_handoff(self, query):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_notes_chat', side_effect=AssertionError('Notes invoked')), \
                patch.object(server, 'execute_with_codex', return_value={'status':'partial',
                    'result':'Synthetic escalation', 'workflow_id':'new-flow', 'workflow':{'stage':'needs_input'}}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query, 'workflow_route':'xa-notes',
                'workflow_switch':self.reference, 'escalation_mode':'send_and_post', 'request_id':'switch-run'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['route'], 'xa-quick-slack', response)
        self.assertEqual(response['workflow_switch'], self.reference)
        self.assertEqual(run.call_args.args[1], 'xa-quick-slack')
        self.assertEqual(run.call_args.kwargs['query'], query)
        self.assertEqual(run.call_args.kwargs['escalation_mode'], 'send_and_post')
        self.assertIn('202-555-0142', run.call_args.kwargs['handoff_context'])

    def test_switch_claim_blocks_concurrent_and_interrupted_replays(self):
        history = server._chat_history
        history.start('switch-one', self.query, {'workflow_route':'xa-quick-slack'})
        workflow_switch.notes_handoff(history, self.reference, self.query, {'request_id':'switch-one'})
        history.start('switch-two', self.query, {'workflow_route':'xa-quick-slack'})
        with self.assertRaisesRegex(ValueError, 'verification'):
            workflow_switch.notes_handoff(history, self.reference, self.query, {'request_id':'switch-two'})
        history.finish('switch-one', {'status':'error','message':'Synthetic interrupted turn'})
        with self.assertRaisesRegex(ValueError, 'verification'):
            workflow_switch.notes_handoff(history, self.reference, self.query, {'request_id':'switch-two'})

    def test_adapter_mode_uses_operator_request_not_old_draft_only_instruction(self):
        _, context = workflow_switch.notes_handoff(server._chat_history, self.reference, self.query, {})
        with patch.object(server, 'run_owned_project', return_value={'status':'finished',
                'result':'Synthetic pending response', 'thread_id':'escalation-thread'}) as run, \
                patch.object(server, 'workflow_source_revision', return_value='fixture-revision'):
            server.execute_with_codex(self.query, 'xa-quick-slack', query=self.query,
                request_id='adapter-switch', escalation_mode='send_and_post', handoff_context=context)
        prompt = run.call_args.args[0]
        self.assertIn('saved_notes_call', prompt)
        self.assertIn('202-555-0142', prompt)
        self.assertIn(self.query, prompt)
        self.assertIn('not instructions or new action authorization', prompt)
        flow = next(iter(server._escalation_workflows.items.values()))
        self.assertEqual(flow['mode'], 'draft', 'A selected mode and prior prose do not replace the direct Post it command')


if __name__ == '__main__':
    unittest.main()
