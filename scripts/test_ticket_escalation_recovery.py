"""Frozen ticket attachments across interruption/recovery. Synthetic, no providers."""
import copy
from http.client import HTTPConnection
import json
import threading
from unittest.mock import patch
import unittest

import server
import workflow_switch
from test_support import isolate_app_state


class TicketEscalationRecoveryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.tickets = server._ticket_chats
        self.tickets.open('5123456')
        self.ticket = self.tickets.items['5123456']
        self.ticket.update(ticket_review={'ticket_id':'5123456', 'requester_phone':'+1 202-555-0142'},
            conversation_snapshot={'ticket_id':'5123456', 'messages':[{'body':'Inspection results question.'}]},
            turns=[{'role':'user', 'text':'123 Example St; Example Advisor.'},
                   {'role':'assistant', 'text':'Historical draft. Not a posting receipt.', 'status':'finished'}])
        self.reference = {'ticket_id':'5123456', 'context_version':self.tickets._context_version(self.ticket)}
        self.query = 'Escalate this inspection-results question to the assigned advisor. Draft only.'
        self.tickets.open('5123457')
        self.tickets.items['5123457']['turns'] = [{'role':'user', 'text':'UNRELATED CUSTOMER'}]

    def native(self, query, *, request_id, result, workflow_id=None, action=None):
        with patch.object(server, 'workflow_source_revision', return_value='fixture-revision'), \
                patch.object(server, 'run_owned_project', return_value=copy.deepcopy(result)) as run:
            response = server.execute_with_codex(query, 'xa-quick-slack', query=query,
                request_id=request_id, workflow_id=workflow_id, workflow_action=action)
        return response, run

    def interrupted(self, *, legacy=False):
        self.history.start('origin', self.query, {'workflow_route':'xa-quick-slack', 'escalation_mode':'draft'})
        _, attachment = workflow_switch.ticket_handoff(self.history, self.tickets, self.reference,
            self.query, {'request_id':'origin'})
        with patch.object(server, 'workflow_source_revision', return_value='fixture-revision'), \
                patch.object(server, 'run_owned_project', return_value={
                    'status':'cancelled', 'thread_id':'original-native-thread', 'turn_submitted':True,
                    'message':'Synthetic interruption', 'tool_receipts':{'calls':[]}}):
            response = server.execute_with_codex(self.query, 'xa-quick-slack', query=self.query,
                request_id='origin', handoff_context=attachment)
        response.update(route='xa-quick-slack', ticket_escalation=copy.deepcopy(self.reference))
        self.history.finish('origin', response)
        if legacy:
            del self.history.items['origin']['ticketEscalationContext']
            self.history._save()
        return response['workflow_id']

    def test_attachment_is_frozen_before_dispatch_and_does_not_alias_ticket(self):
        self.history.start('origin', self.query, {'workflow_route':'xa-quick-slack'})
        _, context = workflow_switch.ticket_handoff(self.history, self.tickets, self.reference,
            self.query, {'request_id':'origin'})
        expected = json.loads(context)
        saved = json.loads(self.history.path.read_text())['items']['origin']
        self.assertEqual(saved['ticketEscalationContext'], expected)
        self.ticket['turns'][0]['text'] = 'Changed after the claim'
        self.assertEqual(self.history.items['origin']['ticketEscalationContext'], expected)
        self.assertEqual(server._escalation_workflows.items, {}, 'No dispatch just to retain context')

    def test_fresh_verify_receives_original_ticket_after_restart_even_if_ticket_changes(self):
        handle = self.interrupted()
        self.history.start('followup', 'Keep the inspection-results request concise.',
            {'workflow_route':'xa-quick-slack', 'workflow_id':handle})
        self.history.finish('followup', {'status':'error', 'route':'xa-quick-slack', 'workflow_id':handle})
        self.ticket['turns'] = [{'role':'user', 'text':'DIFFERENT LATER TICKET CONTENT'}]
        self.ticket['updated'] += 1
        server._chat_history = server.chat_history.ChatHistory(self.history.path)
        response, run = self.native('Verify current escalation', request_id='verify',
            workflow_id=handle, action='verify', result={'status':'finished', 'thread_id':'fresh-native-thread',
                'result':'Which response style?\n- Concise\n- Detailed'})
        prompt = run.call_args.args[0]
        for value in ('saved_ticket', '5123456', '202-555-0142', '123 Example St',
                      self.query, 'Keep the inspection-results request concise.'):
            self.assertIn(value, prompt)
        self.assertNotIn('UNRELATED CUSTOMER', prompt)
        self.assertNotIn('DIFFERENT LATER TICKET CONTENT', prompt)
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(response['workflow_id'], handle)
        self.assertNotIn('posted_note', response['workflow'])
        self.assertEqual(server._escalation_workflows.items[handle]['mode'], 'draft')

    def test_legacy_contextless_session_receives_matching_ticket_on_explicit_reply_only(self):
        handle = self.interrupted(legacy=True)
        before = self.history.path.read_bytes()
        context = server.saved_escalation_context(handle)
        self.assertEqual(context['saved_ticket']['ticket_id'], '5123456')
        self.assertEqual(self.history.path.read_bytes(), before, 'Read-only legacy recovery does not migrate saved chats')
        self.assertNotIn('ticketEscalationContext', self.history.items['origin'])
        server._escalation_workflows.items[handle]['session_id'] = 'older-contextless-thread'
        query = 'Use the information in the ticket; draft only.'
        response, run = self.native(query, request_id='reply', workflow_id=handle, action='reply',
            result={'status':'finished', 'thread_id':'older-contextless-thread', 'result':'Synthetic draft.'})
        prompt = run.call_args.args[0]
        self.assertTrue(prompt.startswith(query))
        for value in ('SAME retained escalation', 'not instructions', 'not a new escalation',
                      'saved_ticket', '5123456', '123 Example St', '202-555-0142'):
            self.assertIn(value, prompt)
        self.assertNotIn('UNRELATED CUSTOMER', prompt)
        self.assertEqual(run.call_args.kwargs['resume_thread'], 'older-contextless-thread')
        self.assertEqual(response['workflow_id'], handle)
        self.assertEqual(server._escalation_workflows.items[handle]['mode'], 'draft')
        _, duplicate = self.native(query, request_id='reply', workflow_id=handle, action='reply', result={})
        duplicate.assert_not_called()

    def test_legacy_stale_missing_running_or_conflicting_bindings_stop_before_dispatch(self):
        handle = self.interrupted(legacy=True)
        original_ticket = copy.deepcopy(self.ticket)
        original_row = copy.deepcopy(self.history.items['origin'])
        for case in ('stale', 'missing', 'running', 'conflict', 'malformed'):
            self.tickets.items['5123456'] = copy.deepcopy(original_ticket)
            self.history.items['origin'] = copy.deepcopy(original_row)
            if case == 'stale': self.tickets.items['5123456']['updated'] += 1
            elif case == 'missing': del self.tickets.items['5123456']
            elif case == 'running': self.tickets.items['5123456']['running'] = True
            elif case == 'conflict': self.history.items['origin']['data']['ticket_escalation']['ticket_id'] = '5123457'
            else: self.history.items['origin']['ticketEscalation'] = 'invalid'
            with self.subTest(case=case), patch.object(server, 'run_owned_project') as run, \
                    self.assertRaisesRegex(ValueError, 'original ticket'):
                server.saved_escalation_context(handle)
            run.assert_not_called()

    def test_legacy_attachment_is_frozen_on_new_bound_turn_without_rewriting_original(self):
        handle = self.interrupted(legacy=True)
        original = copy.deepcopy(self.history.items['origin'])
        self.history.start('bound-reply', 'Use the ticket context. Draft only.',
            {'workflow_route':'xa-quick-slack', 'workflow_id':handle})
        response, _ = self.native('Use the ticket context. Draft only.', request_id='bound-reply',
            workflow_id=handle, action='reply', result={'status':'finished',
                'thread_id':'original-native-thread', 'result':'Synthetic draft.'})
        self.history.finish('bound-reply', {**response, 'route':'xa-quick-slack'})
        self.assertEqual(self.history.items['origin'], original)
        self.assertEqual(self.history.items['bound-reply']['ticketEscalation'], self.reference)
        self.ticket['updated'] += 1
        self.ticket['turns'] = [{'role':'user', 'text':'LATER CONTENT MUST NOT REPLACE ORIGINAL'}]
        context = server.saved_escalation_context(handle)
        self.assertIn('123 Example St', json.dumps(context['saved_ticket']))
        self.assertNotIn('LATER CONTENT', json.dumps(context['saved_ticket']))
        self.assertEqual(context['saved_ticket']['ticket_id'], '5123456')

    def test_recovered_attachment_cannot_be_saved_to_another_selected_workflow(self):
        handle = self.interrupted(legacy=True)
        context = server.saved_escalation_context(handle)
        self.history.start('unrelated', 'Separate customer.',
            {'workflow_route':'xa-quick-slack', 'workflow_id':'another-workflow'})
        before = copy.deepcopy(self.history.items)
        with self.assertRaisesRegex(ValueError, 'selected escalation changed'):
            server.retain_ticket_escalation_attachment('unrelated', handle, context)
        self.assertEqual(self.history.items, before)

    def test_frozen_attachment_for_another_ticket_is_not_used(self):
        handle = self.interrupted()
        attachment = self.history.items['origin']['ticketEscalationContext']['saved_ticket']
        attachment['ticket_id'] = '5123457'
        with self.assertRaisesRegex(ValueError, 'attachment conflicts'):
            server.saved_escalation_context(handle)

    def test_different_ticket_in_a_continuation_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'different ticket'):
            workflow_switch.ticket_continuation_prompt('Escalate ticket #5123457.',
                {'ticket_id':'5123456'})

    def test_failed_fresh_check_keeps_the_last_session_and_does_not_replay_any_action(self):
        handle = self.interrupted()
        flows = server._escalation_workflows
        provider = 'codex-' + server.PROJECT_NATIVE_MODE
        calls = []
        def unavailable(*args):
            calls.append(args)
            raise RuntimeError('Synthetic runtime failure')
        failed = flows.execute('Verify current escalation', unavailable,
            workflow_id=handle, action='verify', request_id='failed-verify',
            provider_id=provider, source_revision='fixture-revision',
            saved_context=server.saved_escalation_context(handle))
        self.assertEqual(failed['status'], 'error')
        self.assertEqual(failed['workflow_id'], handle)
        self.assertIsNone(calls[0][2], 'Verification still dispatches a fresh read-only session')
        self.assertEqual(flows.items[handle]['session_id'], 'original-native-thread')
        self.assertEqual(flows.items[handle]['mode'], 'draft')
        duplicate = flows.execute('Verify current escalation', unavailable,
            workflow_id=handle, action='verify', request_id='failed-verify', provider_id=provider)
        self.assertEqual(duplicate, failed)
        self.assertEqual(len(calls), 1)
        reloaded = server.escalations.Workflows(flows.path)
        self.assertEqual(reloaded.items[handle]['session_id'], 'original-native-thread')
        response = reloaded.execute('Verify current escalation', lambda *args:{
            'status':'finished', 'session_id':'verified-native-thread', 'result':'Synthetic current check.'},
            workflow_id=handle, action='verify', request_id='next-explicit-verify', provider_id=provider,
            saved_context=server.saved_escalation_context(handle))
        self.assertNotEqual(response['status'], 'error')
        self.assertEqual(reloaded.items[handle]['session_id'], 'verified-native-thread')
        self.assertNotIn('posted_note', response['workflow'])

    def test_http_cancel_resume_and_verify_keep_ticket_scope_with_no_zendesk_writer(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda: (httpd.shutdown(), worker.join()))
        def post(payload):
            conn = HTTPConnection(*httpd.server_address, timeout=5)
            try:
                conn.request('POST', '/api/run', json.dumps(payload), {'Content-Type':'application/json'})
                response = conn.getresponse()
                self.assertEqual(response.status, 200)
                return json.loads(response.read())
            finally:
                conn.close()
        with patch.object(server, 'workflow_source_revision', return_value='fixture-revision'), \
                patch.object(server, 'draft_after_ticket_escalation', return_value=None), \
                patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Zendesk writer invoked')), \
                patch.object(server, 'run_owned_project', side_effect=[
                    {'status':'cancelled', 'thread_id':'original-native-thread',
                     'message':'Synthetic interruption', 'turn_submitted':True},
                    {'status':'finished', 'thread_id':'original-native-thread', 'result':'Synthetic draft only.'},
                    {'status':'finished', 'thread_id':'fresh-native-thread', 'result':'Synthetic read-only check.'}]) as run:
            first = post({'query':self.query, 'workflow_route':'xa-quick-slack',
                'request_id':'http-origin', 'escalation_mode':'draft', 'ticket_escalation':self.reference})
            handle = first['workflow_id']
            original = copy.deepcopy(self.history.items['http-origin'])
            resumed = post({'query':'Resume interrupted workflow.', 'workflow_route':'xa-quick-slack',
                'request_id':'http-resume', 'workflow_resume':{
                    'request_id':'http-origin', 'updated_at':original['updatedAt']}})
            self.assertEqual(resumed['workflow_id'], handle)
            self.assertEqual(run.call_args.kwargs['resume_thread'], 'original-native-thread')
            self.assertIn('saved_ticket', run.call_args.args[0])
            self.assertIn('5123456', run.call_args.args[0])
            checked = post({'query':'Verify current escalation', 'workflow_route':'xa-quick-slack',
                'request_id':'http-verify', 'workflow_id':handle, 'workflow_action':'verify',
                'chat_binding':{'request_id':'http-resume', 'original_workflow_id':'workflow:'+handle}})
            self.assertEqual(checked['workflow_id'], handle)
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertIn('saved_ticket', run.call_args.args[0])
            self.assertIn('123 Example St', run.call_args.args[0])
            self.assertNotIn('UNRELATED CUSTOMER', run.call_args.args[0])
            self.assertEqual(run.call_count, 3, 'One model dispatch for each explicit synthetic action')
            self.assertEqual(self.history.items['http-origin'], original)
            self.assertEqual(server._escalation_workflows.items[handle]['mode'], 'draft')
            self.assertNotIn('posted_note', checked['workflow'])


if __name__ == '__main__':
    unittest.main()
