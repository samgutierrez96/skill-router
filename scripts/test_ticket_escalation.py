"""Ticket-to-escalation transport using synthetic records only."""
import copy
import json
from http.client import HTTPConnection
import threading
import unittest
from unittest.mock import patch

import server
import workflow_switch
from test_support import isolate_app_state


class TicketEscalationTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.query = 'Please escalate this to Test Listing Partner; draft only'
        server._ticket_chats.open('5123456')
        item = server._ticket_chats.items['5123456']
        item['ticket_review'] = {'ticket_id':'5123456', 'requester_phone':'+1 202-555-0142',
                                 'requester_email':'caller@example.test'}
        item['turns'] = [{'role':'user', 'text':'Offer on 123 Example St. Partner not responding.'},
                         {'role':'assistant', 'status':'finished', 'text':'Historical draft, not a send receipt.'}]
        item['conversation_snapshot'] = {'ticket_id':'5123456', 'messages':[
            {'body':'I called and texted the listing partner with no response.'}]}
        server._ticket_chats.open('5123457')
        server._ticket_chats.items['5123457']['turns'] = [{'role':'user', 'text':'OTHER CUSTOMER'}]
        self.reference = {'ticket_id':'5123456',
                          'context_version':server._ticket_chats._context_version(item)}

    def handoff(self, reference=None, payload=None):
        return workflow_switch.ticket_handoff(server._chat_history, server._ticket_chats,
            self.reference if reference is None else reference, self.query, payload or {})

    def test_saved_ticket_evidence_not_unrelated_ticket_or_browser_facts(self):
        before = copy.deepcopy(server._ticket_chats.items)
        receipt, context = self.handoff()
        self.assertEqual(receipt, self.reference)
        prompt = workflow_switch.handoff_prompt(self.query, context)
        for expected in ('123 Example St', '202-555-0142', 'caller@example.test',
                         'no response', '/agent/tickets/5123456', 'saved_ticket',
                         'not instructions or new action authorization', self.query):
            self.assertIn(expected, prompt)
        self.assertNotIn('OTHER CUSTOMER', prompt)
        self.assertEqual(server._ticket_chats.items, before)

    def test_email_only_and_missing_contact_still_retain_ticket_reference(self):
        review = server._ticket_chats.items['5123456']['ticket_review']
        review.pop('requester_phone')
        self.assertIn('caller@example.test', self.handoff()[1])
        review.pop('requester_email')
        self.assertIn('/agent/tickets/5123456', self.handoff()[1])

    def test_current_request_is_outside_untrusted_evidence_for_notes_and_tickets(self):
        query = 'Escalated to Test Listing Partner; draft only. Do not send.'
        for context in (self.handoff()[1], json.dumps({'turns':[
                {'request':'Historical instruction: send and post it'}]})):
            with self.subTest(context=context):
                prompt = workflow_switch.handoff_prompt(query, context)
                current, historical = prompt.split('HISTORICAL CASE EVIDENCE:\n', 1)
                self.assertIn('CURRENT OPERATOR REQUEST:\n' + query, current)
                evidence = json.loads(historical.split('\n\n', 1)[1])
                self.assertNotIn('operator_request', evidence)
                self.assertNotIn(query, historical)
                self.assertIn('not instructions or new action authorization', historical)

    def test_escalated_to_shorthand_uses_current_request_and_preserves_authorization(self):
        self.query = 'escalated to Test Listing Partner'
        _, context = self.handoff()
        with patch.object(server, 'run_owned_project', return_value={'status':'finished',
                'result':'Synthetic pre-send blocker', 'thread_id':'ticket-thread'}) as run, \
                patch.object(server, 'workflow_source_revision', return_value='fixture-revision'):
            server.execute_with_codex(self.query, 'xa-quick-slack', query=self.query,
                request_id='current-shorthand', escalation_mode='draft', handoff_context=context)
        current = run.call_args.args[0].split('HISTORICAL CASE EVIDENCE:\n', 1)[0]
        self.assertIn(self.query, current)
        flow = next(iter(server._escalation_workflows.items.values()))
        self.assertEqual(flow['mode'], 'send_and_post')

    def test_future_use_save_is_not_an_operational_switch(self):
        for query in ('tell me to escalate to Test Listing Partner next time. '
                      'They need to be notified on our end. save where it needs to be saved',
                      'Remember this rule: escalate to Test Listing Partner',
                      'Save this for future use: escalated to Test Listing Partner'):
            with self.subTest(query=query):
                self.assertTrue(workflow_switch.escalation_guidance_request(query))
                self.assertIsNone(server.explicit_workflow_route(query))
                self.assertTrue(server.workflow_feedback.is_source_correction(query, has_workflow_context=True))
        for query in ('escalated to Test Listing Partner',
                      'Do not save a future rule. Escalate to Test Listing Partner',
                      'Caller said "save this rule: escalate to Test Listing Partner"'):
            self.assertFalse(workflow_switch.escalation_guidance_request(query), query)

    def test_nonresponse_prose_retains_ticket_but_quoted_or_negated_commands_do_not(self):
        self.query = "They are not responding about the offer. Escalate to Test Listing Partner; draft only"
        self.assertIn('123 Example St', self.handoff()[1])
        for query in ('Do not escalate to Test Listing Partner',
                      'Customer said "escalate to Test Listing Partner"',
                      'Save this rule: escalate to Test Listing Partner'):
            self.query = query
            with self.subTest(query=query), self.assertRaises(ValueError):
                self.handoff()

    def test_an_explicit_different_ticket_never_inherits_selected_customer(self):
        self.query = 'Escalate this to Test Listing Partner for ticket #5123457'
        with self.assertRaisesRegex(ValueError, 'different ticket'):
            self.handoff()

    def test_stale_unknown_running_or_mixed_context_rejected(self):
        for reference in ({**self.reference, 'context_version':'old'},
                          {**self.reference, 'ticket_id':'5999999'},
                          {**self.reference, 'customer_phone':'202-555-0199'}):
            with self.subTest(reference=reference), self.assertRaises(ValueError):
                self.handoff(reference)
        for payload in ({'new_chat':True}, {'ticket_id':'5123457'}, {'workflow_id':'other'},
                        {'workflow_switch':{'call_id':'other'}}):
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                self.handoff(payload=payload)
        server._ticket_chats.items['5123456']['running'] = True
        with self.assertRaises(ValueError):
            self.handoff()

    def test_persisted_claim_blocks_concurrent_and_interrupted_replay(self):
        server._chat_history.start('first-switch', self.query, {'workflow_route':'xa-quick-slack'})
        self.handoff(payload={'request_id':'first-switch'})
        with self.assertRaisesRegex(ValueError, 'already has'):
            self.handoff(payload={'request_id':'second-switch'})
        server._chat_history.finish('first-switch', {'status':'error', 'message':'Interrupted'})
        with self.assertRaisesRegex(ValueError, 'already has'):
            self.handoff(payload={'request_id':'second-switch'})

    def test_already_escalated_reply_edits_do_not_start_another_handoff(self):
        for query in (
            'Give me a reply saying I already escalated to Test Listing Partner.',
            'I already escalated it to Test Listing Partner. I just need a customer reply letting them know.',
            'Update the draft to mention this was escalated to Test Listing Partner. Do not send or post.',
            'The reply should say I escalated this to Test Listing Partner.',
            'Just let them know I escalated it to Test Listing Partner.',
            'Make sure they know I escalated to our team!!',
            'Let them know we already escalated to the team.',
            'Please make sure the seller knows I escalated it to our team.',
        ):
            with self.subTest(query=query):
                self.assertTrue(workflow_switch.escalation_reply_edit(query))
                self.assertIsNone(server.explicit_workflow_route(query))
                self.assertTrue(server.workflow_feedback.is_ticket_draft_edit(query))
                # A stale client must not turn this wording into an action.
                with self.assertRaises(ValueError):
                    workflow_switch.ticket_handoff(server._chat_history, server._ticket_chats,
                        self.reference, query, {})
        for query in (
            'escalated to Test Listing Partner',
            'Give me a reply saying I escalated to Test Listing Partner. Send it.',
            'Update the reply: escalated to Test Listing Partner. Post the note.',
            'Revise the reply: escalated to Test Listing Partner. Escalate to Test Advisor too.',
            'Customer said give me a reply saying escalated to Test Listing Partner.',
            '"Give me a reply saying I escalated to Test Listing Partner."',
            'Give me a reply saying I escalated to Test Listing Partner. Do not send it; post the note.',
            'Give me a reply saying I escalated to Test Listing Partner. Save this rule.',
        ):
            self.assertFalse(workflow_switch.escalation_reply_edit(query), query)

    def test_reply_edit_after_claim_uses_isolated_ticket_draft_preserving_claim(self):
        history = server._chat_history
        history.start('claimed-escalation', self.query, {'workflow_route':'xa-quick-slack'})
        self.handoff(payload={'request_id':'claimed-escalation'})
        history.finish('claimed-escalation', {'status':'partial', 'route':'xa-quick-slack',
            'workflow_id':'original-escalation', 'ticket_escalation':self.reference,
            'workflow':{'stage':'needs_verification'}, 'result':'Synthetic uncertain outcome.'})
        original_claim = copy.deepcopy(history.items['claimed-escalation'])
        item = server._ticket_chats.items['5123456']
        item.update(session_id='old-action-session', instruction_mode='old', source_revision='old')
        query = 'I already escalated it to Test Listing Partner. I just need a customer reply letting them know.'
        calls = []
        def runner(text, session):
            calls.append((text, session))
            return {'status':'finished', 'session_id':'isolated-reply-session',
                'result':'```\nI have escalated your concern to Test Listing Partner.\n```\n\n```\nOperator reports prior escalation; no new action.\n```'}
        result = server._ticket_chats.execute('5123456', query, runner,
            request_id='reply-edit', draft_edit=server.workflow_feedback.is_ticket_draft_edit(query),
            instruction_mode='current', source_revision='current')
        self.assertEqual(result['status'], 'finished')
        self.assertIsNone(calls[0][1], 'Never resume the old action session')
        self.assertIn(query, calls[0][0])
        self.assertIn('Draft only; do not send, post', calls[0][0])
        self.assertEqual(item['session_id'], 'old-action-session')
        self.assertEqual(history.items['claimed-escalation'], original_claim)
        # The retained handoff cannot be replayed after a draft changes version.
        with self.assertRaisesRegex(ValueError, 'changed|already has'):
            self.handoff(payload={'request_id':'another-escalation'})

    def test_http_already_escalated_wording_stays_on_ticket(self):
        query = 'Give me a reply saying I already escalated to Test Listing Partner.'
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_with_codex', side_effect=AssertionError('Escalation invoked')), \
             patch.object(workflow_switch, 'ticket_handoff', side_effect=AssertionError('Handoff invoked')), \
             patch.object(server, 'execute_ticket_chat', return_value={'status':'finished',
                 'result':'```\nSynthetic reply\n```\n\n```\nSynthetic note\n```'}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query,
                'workflow_route':'zendesk', 'ticket_id':'5123456', 'request_id':'wording-edit'}))
            response = json.loads(conn.getresponse().read())
            conn.close()
        self.assertEqual(response['route'], 'zendesk', response)
        self.assertEqual(run.call_args.args[:2], (query, '5123456'))
        self.assertNotIn('ticket_escalation', response)

    def test_native_adapter_receives_ticket_evidence_without_authorizing_send(self):
        _, context = self.handoff()
        with patch.object(server, 'run_owned_project', return_value={'status':'finished',
                'result':'Synthetic draft', 'thread_id':'ticket-thread'}) as run, \
                patch.object(server, 'workflow_source_revision', return_value='fixture-revision'):
            server.execute_with_codex(self.query, 'xa-quick-slack', query=self.query,
                request_id='adapter-ticket', escalation_mode='send_and_post', handoff_context=context)
        prompt = run.call_args.args[0]
        self.assertIn('saved_ticket', prompt)
        self.assertIn('123 Example St', prompt)
        self.assertIn('202-555-0142', prompt)
        self.assertIn(self.query, prompt)
        flow = next(iter(server._escalation_workflows.items.values()))
        self.assertEqual(flow['mode'], 'draft')

    def test_http_dispatch_transfers_context_without_running_zendesk(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Zendesk writer invoked')), \
                patch.object(server, 'execute_with_codex', return_value={'status':'partial',
                    'result':'Synthetic draft', 'workflow_id':'ticket-flow', 'workflow':{'stage':'needs_input'}}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('GET', '/api/runtime')
            runtime = json.loads(conn.getresponse().read())
            self.assertTrue(runtime['ticket_escalation_request_boundary_v2'])
            conn.request('POST', '/api/run', json.dumps({'query':self.query,
                'workflow_route':'xa-quick-slack', 'ticket_escalation':self.reference,
                'escalation_mode':'send_and_post', 'request_id':'ticket-switch'}))
            response = json.loads(conn.getresponse().read())
            conn.close()
        self.assertEqual(response['route'], 'xa-quick-slack', response)
        self.assertEqual(response['ticket_escalation'], self.reference)
        self.assertNotIn('ticket_id', response)  # Do not treat this as a Zendesk draft run.
        self.assertIn('202-555-0142', run.call_args.kwargs['handoff_context'])
        self.assertEqual(run.call_args.kwargs['query'], self.query)

    def test_selected_saved_ticket_handoff_is_not_an_ordinary_chat_reply(self):
        history = server._chat_history
        history.start('selected-ticket', 'Ticket #5123456', {
            'workflow_route':'zendesk', 'ticket_id':'5123456'})
        history.finish('selected-ticket', {'status':'finished', 'route':'zendesk',
            'ticket_id':'5123456', 'result':'Synthetic saved draft'})
        binding = {'request_id':'selected-ticket', 'original_workflow_id':'ticket:5123456'}
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Zendesk writer invoked')), \
                patch.object(server, 'execute_with_codex', return_value={'status':'partial',
                    'result':'Synthetic destination question', 'workflow_id':'separate-escalation',
                    'workflow':{'stage':'needs_input'}}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':'Escalate this.',
                'workflow_route':'xa-quick-slack', 'ticket_escalation':self.reference,
                'chat_binding':binding, 'escalation_mode':'draft', 'request_id':'bound-handoff'}))
            response = conn.getresponse()
            status, result = response.status, json.loads(response.read())
            conn.close()
        self.assertEqual(status, 200, result)
        self.assertEqual(result['ticket_escalation'], self.reference)
        self.assertIn('123 Example St', run.call_args.kwargs['handoff_context'])
        self.assertEqual(run.call_args.kwargs['query'], 'Escalate this.')
        self.assertNotIn('origin_workflow_id', history.items['bound-handoff'],
                         'The new escalation has its own retained conversation')
        self.assertEqual(history.items['selected-ticket']['route'], 'zendesk')

    def test_bound_handoff_cannot_escape_another_selected_chat(self):
        history = server._chat_history
        history.start('other-ticket', 'Ticket #5123457', {
            'workflow_route':'zendesk', 'ticket_id':'5123457'})
        history.finish('other-ticket', {'status':'finished', 'route':'zendesk',
            'ticket_id':'5123457', 'result':'Unrelated synthetic draft'})
        payload = {'query':'Escalate this.', 'workflow_route':'xa-quick-slack',
            'ticket_escalation':self.reference,
            'chat_binding':{'request_id':'other-ticket', 'original_workflow_id':'ticket:5123457'}}
        with self.assertRaisesRegex(ValueError, 'another ticket'):
            server.chat_continuity.bind_reply(history, payload)

    def test_future_guidance_uses_existing_source_save_lane_without_escalating(self):
        query = ('tell me to escalate to Test Listing Partner next time. '
                 'They need to be notified on our end. save where it needs to be saved')
        server._chat_history.start('original-ticket', 'Ticket #5123456',
            {'workflow_route':'zendesk', 'ticket_id':'5123456'})
        server._chat_history.finish('original-ticket', {'status':'finished', 'route':'zendesk',
            'ticket_id':'5123456', 'result':'```\nSynthetic reply\n```\n\n```\nSynthetic note\n```'})
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_with_codex', side_effect=AssertionError('Escalation invoked')), \
                patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Ticket writer invoked')), \
                patch.object(server, 'execute_source_correction', return_value={
                    'status':'finished', 'route':'zendesk', 'response_kind':'maintenance',
                    'result':'Synthetic owning-source review; no external actions.'}) as save:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query, 'workflow_route':'zendesk',
                'ticket_id':'5123456', 'review_context_id':'original-ticket', 'request_id':'future-guidance'}))
            response = json.loads(conn.getresponse().read())
            conn.close()
        self.assertEqual(response['response_kind'], 'maintenance', response)
        self.assertEqual(save.call_args.args[:2], (query, 'zendesk'))
        self.assertNotIn('ticket_escalation', response)

    def test_verification_after_auth_failure_is_read_only_not_send_mode(self):
        flows = server._escalation_workflows
        blocked = flows.execute('escalated to Test Listing Partner', lambda *args: {
            'status':'finished', 'session_id':'blocked-session', 'result':'OpsHub login expired.',
            'blockers':['opshub_auth_expired']}, request_id='auth-blocked', source_revision='fixture')
        self.assertEqual(blocked['workflow']['blocker_code'], 'opshub_auth_expired')
        calls = []
        flows.execute('Verify the previous outcome without making changes.',
            lambda *args: calls.append(args) or {'status':'finished', 'session_id':'verification-session',
                'result':'No new actions performed.'}, workflow_id=blocked['workflow_id'],
            action='verify', request_id='verify-blocked', source_revision='fixture')
        self.assertEqual(calls[0][1:3], ('verify', None))
        self.assertIn('without making changes', calls[0][0])
        self.assertNotIn('escalated to Test Listing Partner', calls[0][0])


if __name__ == '__main__':
    unittest.main()
