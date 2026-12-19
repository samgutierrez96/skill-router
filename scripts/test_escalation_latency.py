"""Escalation loading/effort regressions; synthetic state, never live actions."""
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from test_escalations import result, SLACK, CUSTOMER
from test_support import isolate_app_state


QUESTION = 'Which caller should I use?\n- Alex Example\n- Taylor Example'


class EscalationLatencyTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        transport = patch.dict(os.environ, {'SKILL_ROUTER_CODEX_TRANSPORT':'app-server'})
        transport.start()
        self.addCleanup(transport.stop)

    def execute(self, query, **kwargs):
        return server.execute_with_codex(query, 'xa-quick-slack', query=query,
            escalation_mode='send_and_post', **kwargs)

    def test_first_turn_attaches_source_once_and_answers_keep_original_session(self):
        pending = {'status':'finished', 'thread_id':'synthetic-escalation', 'result':QUESTION}
        with patch.object(server, 'run_owned_project', return_value=pending) as run:
            first = self.execute('Synthetic caller; escalate to Alex Example.', request_id='first')
            self.assertEqual(first['workflow']['stage'], 'needs_input')
            self.assertEqual(run.call_count, 1, 'No model preparation or automatic continuation')
            initial = run.call_args
            self.assertEqual(initial.args[0], 'Synthetic caller; escalate to Alex Example.')
            self.assertIsNone(initial.kwargs['resume_thread'])
            self.assertTrue(initial.kwargs['attach_source'])
            self.assertEqual(initial.kwargs['reasoning_effort'], 'low')
            self.assertEqual(initial.kwargs.get('ready_mcp'), 'opshub')
            self.assertTrue(initial.kwargs['project_native'])
            self.assertNotIn('native_refresh_sources', initial.kwargs)
            self.assertNotIn('adapter_context', initial.kwargs)
            self.assertNotIn('shared_sources', initial.kwargs)

            handle = first['workflow_id']
            # A generic continuation does not answer the identity question.
            blocked = self.execute('proceed', request_id='generic', workflow_id=handle)
            self.assertEqual(blocked['workflow']['stage'], 'needs_input')
            self.assertEqual(run.call_count, 1)

            answer = 'Regarding "Which caller should I use?": Alex Example'
            second = self.execute(answer, request_id='answer', workflow_id=handle)
            self.assertEqual(run.call_count, 2)
            continued = run.call_args
            self.assertEqual(continued.args[0], answer)
            self.assertEqual(continued.kwargs['resume_thread'], 'synthetic-escalation')
            self.assertEqual(continued.kwargs['reasoning_effort'], 'low')
            self.assertEqual(continued.kwargs.get('ready_mcp'), 'opshub')
            self.assertFalse(continued.kwargs.get('attach_source', False))
            self.assertNotIn('native_refresh_sources', continued.kwargs)
            self.assertNotIn('posted_note', second['workflow'])
            self.assertEqual(server._escalation_workflows.items[handle]['mode'], 'send_and_post')

            duplicate = self.execute(answer, request_id='answer', workflow_id=handle)
            self.assertEqual(duplicate, second)
            self.assertEqual(run.call_count, 2, 'Duplicate request never adds a model/action round')

    def test_completed_receipts_are_kept_and_cannot_trigger_a_second_send(self):
        completed = result('complete', slack_url=SLACK, note_id='synthetic-note', customer_url=CUSTOMER)
        with patch.object(server, 'run_owned_project', return_value=completed) as run:
            first = self.execute('Synthetic caller; escalate to Alex Example.', request_id='complete')
            self.assertEqual(first['workflow']['stage'], 'complete')
            self.assertEqual(first['workflow']['posted_note']['note_id'], 'synthetic-note')
            self.assertEqual(first['workflow']['slack_url'], SLACK)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.kwargs['reasoning_effort'], 'low')
            repeated = self.execute('Synthetic caller; escalate to Alex Example.', request_id='complete')
            self.assertEqual(repeated, first)
            rejected = self.execute('send and post it', request_id='send-again',
                workflow_id=first['workflow_id'], workflow_action='send_and_post')
            self.assertEqual(rejected['status'], 'error')
            self.assertEqual(run.call_count, 1)

    def test_saved_escalation_actions_all_wait_for_opshub_without_automatic_replay(self):
        actions = [(None, 'try again'), ('verify', 'Verify current state'),
                   ('recheck', 'Recheck saved request'), ('draft', 'draft it'),
                   ('post_note', 'post it'), ('send_and_post', 'send and post it')]
        for index, (action, query) in enumerate(actions):
            with self.subTest(action=action), patch.object(server, 'run_owned_project',
                    side_effect=lambda *args, **kwargs: result('blocked',
                        text='Blocked: Synthetic required facts are unavailable.')) as run:
                first = self.execute('Synthetic caller; escalate to Alex Example.',
                    request_id=f'wait-first-{index}')
                response = self.execute(query, request_id=f'wait-answer-{index}',
                    workflow_id=first['workflow_id'], workflow_action=action)
                self.assertEqual(run.call_count, 2, 'One checked turn per explicit request only')
                self.assertEqual(run.call_args_list[0].kwargs['ready_mcp'], 'opshub')
                expected = 'opendoor-opshub' if action in {'draft', 'verify', 'recheck'} else 'opshub'
                self.assertEqual(run.call_args_list[1].kwargs['ready_mcp'], expected)
                self.assertEqual(run.call_args.kwargs['resume_thread'],
                                 None if action == 'verify' else 'native-session-one')
                self.assertEqual(response['workflow_id'], first['workflow_id'])
                self.assertNotIn('posted_note', response['workflow'])

    def test_low_effort_does_not_treat_a_successful_model_response_as_a_post_receipt(self):
        with patch.object(server, 'run_owned_project', return_value={
                'status':'finished', 'thread_id':'synthetic-unconfirmed',
                'result':'Slack sent and OpsHub note posted.'}) as run:
            response = self.execute('Synthetic caller; escalate to Alex Example.', request_id='unconfirmed')
        self.assertEqual(run.call_count, 1)
        self.assertNotEqual(response['workflow']['stage'], 'complete')
        self.assertNotIn('posted_note', response['workflow'])

    def test_unretained_escalation_uses_same_loading_and_effort_without_affecting_other_routes(self):
        with patch.object(server, 'run_owned_project', return_value={
                'status':'finished', 'result':'Synthetic draft only.'}) as run:
            server.execute_with_codex('Synthetic draft only.', 'xa-quick-slack')
            self.assertTrue(run.call_args.kwargs['attach_source'])
            self.assertEqual(run.call_args.kwargs['reasoning_effort'], 'low')
            self.assertEqual(run.call_args.args[0], 'Synthetic draft only.')
            self.assertEqual(run.call_args.kwargs.get('ready_mcp'), 'opendoor-opshub')
            server.execute_with_codex('Synthetic caller, escalate to Alex Example.', 'xa-quick-slack')
            self.assertEqual(run.call_args.kwargs.get('ready_mcp'), 'opshub')
            server.execute_with_codex('Synthetic Zendesk request.', 'zendesk')
            self.assertEqual(run.call_args.kwargs.get('ready_mcp'), 'zendesk')
            self.assertNotIn('reasoning_effort', run.call_args.kwargs)
            self.assertNotIn('attach_source', run.call_args.kwargs)

    def test_explicit_diagnostic_transport_keeps_existing_path_without_native_attachments(self):
        with patch.dict(os.environ, {'SKILL_ROUTER_CODEX_TRANSPORT':'exec'}), \
                patch.object(server, 'run_owned_project', return_value={
                    'status':'finished', 'thread_id':'synthetic-diagnostic', 'result':QUESTION}) as run:
            self.execute('Synthetic caller; escalate to Alex Example.', request_id='diagnostic')
            self.assertFalse(run.call_args.kwargs.get('attach_source', False))
            self.assertEqual(run.call_args.kwargs['reasoning_effort'], 'low')
            server.execute_with_codex('Synthetic draft only.', 'xa-quick-slack')
            self.assertFalse(run.call_args.kwargs.get('attach_source', False))
            self.assertEqual(run.call_args.kwargs['reasoning_effort'], 'low')


if __name__ == '__main__':
    unittest.main()
