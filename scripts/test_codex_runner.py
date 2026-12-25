"""Provider-free checks for native project execution and safe failure handling."""
import json
import tempfile
import time
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import server
from test_support import isolate_app_state


def events(*items):
    return '\n'.join(json.dumps(item) for item in items)


class NativeProjectTests(unittest.TestCase):
    def test_opshub_nested_auth_error_is_a_blocker_not_a_success(self):
        item = {'type':'mcp_tool_call', 'server':'opshub', 'tool':'whoami', 'status':'completed',
                'result':{'content':[{'type':'text', 'text':json.dumps({'session':{
                    '_error':'Auth redirect (302) from athena — your _rbac_oauth2 cookie is expired or invalid'}})}]}}
        parsed = codex_runner.parse_events(events({'type':'item.completed', 'item':item}))
        self.assertIn('opshub_auth_expired', parsed['blockers'])
        item['server'] = 'other'
        self.assertNotIn('opshub_auth_expired', codex_runner.parse_events(events(
            {'type':'item.completed', 'item':item}))['blockers'])

    def setUp(self):
        isolate_app_state(self)

    def test_only_completed_runtime_file_changes_identify_source_edits(self):
        parsed = codex_runner.parse_events(events(
            {'type':'item.completed', 'item':{'type':'fileChange','status':'completed',
             'changes':[{'path':'AGENTS.md','diff':'Private contents omitted from receipts'}]}},
            {'type':'item.completed', 'item':{'type':'fileChange','status':'failed','changes':[{'path':'failed.md'}]}},
            {'type':'item.completed', 'item':{'type':'fileChange','status':'completed','changes':None}},
            {'type':'item.completed', 'item':{'type':'agent_message','text':'I edited invented.md'}}))
        self.assertEqual(parsed['source_edit_paths'], ['AGENTS.md'])

    def test_full_source_load_requires_every_exact_chunk(self):
        text = 'First section\nSecond section\nLast section\n'
        def read(output, **changes):
            return {'type':'commandExecution', 'status':'completed', 'exitCode':0,
                    'aggregatedOutput':output, **changes}
        parts = [read(part) for part in text.splitlines(keepends=True)]
        self.assertTrue(codex_runner.source_loaded_in_items(text, parts))
        self.assertTrue(codex_runner.source_loaded_in_items(text, [read(text)]))
        self.assertFalse(codex_runner.source_loaded_in_items(text, parts[1:]))
        self.assertFalse(codex_runner.source_loaded_in_items(text, [parts[0], parts[2]]))
        self.assertFalse(codex_runner.source_loaded_in_items(text, [read(text, exitCode=1)]))
        self.assertFalse(codex_runner.source_loaded_in_items(text, [read(text, type='agent_message')]))
        self.assertFalse(codex_runner.source_loaded_in_items(text, [read('truncated output')]))
        self.assertFalse(codex_runner.source_loaded_in_items(text + 'changed', parts))

    # These retain explicit coverage of the optional legacy diagnostic adapter.
    # Production app-server behavior has separate transport tests.
    def setUp(self):
        self.transport = patch.dict('os.environ', {'SKILL_ROUTER_CODEX_TRANSPORT': 'exec'})
        self.transport.start()
        self.addCleanup(self.transport.stop)

    final = events(
        {"type": "item.completed", "item": {"type": "agent_message", "text": "Working…"}},
        {"type": "item.completed", "item": {"type": "agent_message", "text": "Final output"}},
        {"type": "turn.completed", "usage": {"input_tokens": 123}},
    )

    def test_final_not_commentary_and_no_connector_payload_in_trace(self):
        parsed = codex_runner.parse_events('warning\n' + events(
            {"type": "item.completed", "item": {"type": "mcp_tool_call", "tool": "get_ticket", "status": "completed", "result": "private data"}},
        ) + '\n' + self.final)
        self.assertEqual(parsed['result'], 'Final output')
        self.assertTrue(parsed['finished'])
        self.assertNotIn('private data', str(parsed['trace']))

    def test_native_uses_actual_project_and_review_without_fallback(self):
        for route in ('xa-notes', 'xa-quick-slack', 'zendesk'):
            with patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.subprocess.run', return_value=SimpleNamespace(returncode=0, stdout=self.final)) as run:
                result = server.execute_with_codex('obsolete wrapper', route, query='The exact user request')
                self.assertEqual(result['runtime'], 'codex')
                args = run.call_args.args[0]
                self.assertIn('--approve-for-me', args)
                self.assertNotIn('--dangerously-bypass-approvals-and-sandbox', args)
                self.assertIn(str(server.workflow_workspace(route)), args)
                prompt = run.call_args.kwargs['input']
                self.assertEqual(prompt, 'The exact user request')
                self.assertNotIn('obsolete wrapper', prompt)

    def test_incomplete_or_failed_run_never_uses_commentary_as_result(self):
        partial = events({"type": "item.completed", "item": {"type": "agent_message", "text": "I will look it up"}})
        for stdout in (partial, self.final + '\n' + events({"type": "turn.failed", "error": {"message": "Approval required"}})):
            with patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.subprocess.run', return_value=SimpleNamespace(returncode=0, stdout=stdout)):
                self.assertEqual(codex_runner.run_project('note', '/project', '/skill')['status'], 'error')

    def test_tool_restrictions_are_returned_as_fixed_codes_without_payloads(self):
        parsed = codex_runner.parse_events(events(
            {"type":"item.completed", "item":{"type":"mcp_tool_call", "tool":"exec", "result":{"content":[{"text":"mcp_externally_shared_channel_restricted: private customer payload"}],"isError":True}}},
            {"type":"item.completed", "item":{"type":"mcp_tool_call", "tool":"exec", "result":{"content":[{"text":"This action was rejected due to unacceptable risk."}],"isError":True}}},
        ))
        self.assertEqual(parsed['blockers'], ['slack_channel_restricted','approval_rejected'])
        self.assertNotIn('private customer payload', str(parsed))

    def test_slack_send_rejection_survives_generic_structured_error(self):
        import app_server
        import escalations
        error = 'execution_failed: mcp_not_allowed_in_external: private connector detail'
        failed = {'type':'mcpToolCall', 'server':'codex_apps', 'tool':'slack.slack_send_message',
                  'status':'failed', 'result':{'structuredContent':{'error_code':'INVALID_ARGUMENT'},
                      'content':[{'type':'text', 'text':error}]}}

        def parse(*items):
            return codex_runner.parse_events(events(*(app_server.normalize_event({
                'method':'item/completed', 'params':{'item':item}}) for item in items)))

        for failure in (failed, {**failed, 'result':None, 'error':{'message':error}},
                        {**failed, 'status':'completed', 'result':{**failed['result'], 'isError':True}}):
            parsed = parse(failure)
            self.assertEqual(parsed['blockers'], ['slack_channel_restricted'])
            self.assertNotIn('private connector detail', str(parsed))
            self.assertFalse(parsed['escalation_evidence'].get('sent_slack_urls'))
        for other in ({'tool':'slack.slack_read_channel'}, {'server':'other'},
                      {'tool':'slack.slack_send_message_draft'}, {'status':'completed'},
                      {'result':{'structuredContent':{'error_code':'INVALID_ARGUMENT'}}},
                      {'result':{'content':[{'type':'text','text':'timeout'}]}}):
            self.assertEqual(parse({**failed, **other})['blockers'], [], other)

        draft = {**failed, 'tool':'slack.slack_send_message_draft', 'status':'completed',
                 'result':{'content':[{'type':'text','text':json.dumps({'draft_id':'fixture-draft'})}]}}
        for followup in ([], [draft]):
            flows = escalations.Workflows()
            response = flows.execute('seller offer escalate to Example Advisor', lambda *args:{
                **parse(failed, *followup), 'status':'partial', 'session_id':'fixture',
                'result':'Draft saved.' if followup else 'Slack returned INVALID_ARGUMENT. Delivery is unconfirmed.'
            }, request_id='original')
            state = response['workflow']
            self.assertEqual(state['stage'], 'integration_blocked')
            self.assertFalse(state.get('slack_url') or state.get('posted_note'))
            self.assertEqual(state.get('draft_id'), 'fixture-draft' if followup else None)
            if followup:
                self.assertEqual(state['draft_handoff']['action'], 'manual_send')
            flows.execute('send and post it', lambda *args:self.fail('Restricted send repeated'),
                          workflow_id=response['workflow_id'], action='reply', request_id='again')

    def test_continuation_keeps_project_and_approval_review(self):
        with patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.subprocess.run', return_value=SimpleNamespace(returncode=0, stdout=self.final)) as run:
            result = codex_runner.run_project('post it', '/project', '/skill', retain_session=True,
                resume_thread='verified-session-id', adapter_context='Only post the pending note; never resend Slack.')
            args = run.call_args.args[0]
            self.assertNotIn('--ephemeral', args)
            self.assertIn('--approve-for-me', args)
            self.assertIn('/project', args)
            self.assertEqual(args[-3:], ['resume', 'verified-session-id', '-'])
            self.assertEqual(result['thread_id'], 'verified-session-id')
            self.assertIn('never resend Slack', run.call_args.kwargs['input'])

    def test_preload_contains_entire_current_source_and_missing_file_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'SKILL.md'
            body = 'First rule\n' + ('x' * 130000) + '\nLast rule'
            source.write_text(body)
            prompt = codex_runner.project_prompt('exact request', folder, source, preload_source=True)
            self.assertTrue(prompt.startswith('exact request\n'))
            self.assertIn(body, prompt)
            source.write_text('Updated source')
            self.assertIn('Updated source', codex_runner.project_prompt('note', folder, source, preload_source=True))
            source.unlink()
            with self.assertRaises(FileNotFoundError):
                codex_runner.project_prompt('note', folder, source, preload_source=True)

    def test_continuation_refreshes_changed_skill_and_project_rules_once(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'SKILL.md'
            agents = Path(folder) / 'AGENTS.md'
            source.write_text('Original workflow instructions')
            agents.write_text('Original project instructions')
            output = events({'type': 'thread.started', 'thread_id': 'freshness-test'}) + '\n' + self.final
            with patch.dict(codex_runner._instruction_versions, {}, clear=True), patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.subprocess.run', return_value=SimpleNamespace(returncode=0, stdout=output)) as run:
                def execute(resume=None):
                    codex_runner.run_project('continue', folder, source, preload_source=True,
                                             retain_session=True, resume_thread=resume)
                    return run.call_args.kwargs['input']
                self.assertIn('Original workflow instructions', execute())
                self.assertNotIn('<authoritative_workflow_skill>', execute('freshness-test'))
                source.write_text('Updated workflow instructions')
                prompt = execute('freshness-test')
                self.assertIn('Updated workflow instructions', prompt)
                self.assertIn('Original project instructions', prompt)
                self.assertNotIn('Original workflow instructions', prompt)
                self.assertIn('Never repeat a completed send', prompt)
                self.assertEqual(run.call_args.args[0][-3:], ['resume', 'freshness-test', '-'])
                self.assertNotIn('<authoritative_workflow_skill>', execute('freshness-test'))
                agents.write_text('Updated project instructions')
                self.assertIn('Updated project instructions', execute('freshness-test'))
                source.unlink()
                count = run.call_count
                with self.assertRaises(FileNotFoundError):
                    execute('freshness-test')
                self.assertEqual(run.call_count, count)

    def test_live_events_are_fixed_labels_not_private_payloads(self):
        labels = []
        script = str(Path(__file__).with_name('fake_stream_process.py'))
        result = codex_runner.stream_process([sys.executable, '-u', script], 'prompt', 2, labels.append)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(labels, ['Running a workflow tool'])
        self.assertNotIn('secret', str(labels))

    def test_stream_timeout_terminates_process(self):
        started = time.perf_counter()
        with self.assertRaises(subprocess.TimeoutExpired):
            codex_runner.stream_process([sys.executable, str(Path(__file__).with_name('fake_stream_process.py')), 'wait'], '', .1, lambda _: None)
        self.assertLess(time.perf_counter() - started, 2)

    def test_streaming_adapter_keeps_final_contract(self):
        with patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.stream_process', return_value=SimpleNamespace(returncode=0, stdout=self.final)):
            progress = []
            result = codex_runner.run_project('note', '/project', '/skill', on_progress=progress.append)
            self.assertEqual(result['result'], 'Final output')
            self.assertEqual(result['activity'], progress)
            self.assertEqual(progress[0]['label'], 'Starting Codex')

    def test_timeout_does_not_claim_post_failure_or_retry(self):
        with patch('codex_runner.shutil.which', return_value='/app/codex'), patch('codex_runner.subprocess.run', side_effect=subprocess.TimeoutExpired('codex', 240)) as run:
            result = codex_runner.run_project('post it', '/project', '/skill', post=True)
            self.assertEqual(result['status'], 'timeout')
            self.assertIn('unconfirmed', result['message'])
            self.assertEqual(run.call_count, 1)


if __name__ == '__main__':
    unittest.main()
