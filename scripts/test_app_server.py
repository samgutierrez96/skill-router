"""Exercise the persistent JSON-RPC transport, without external actions."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_server
import codex_runner
import run_metrics


class PersistentTransportTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.workspace = Path(self.folder.name)
        permissions = patch.object(app_server, 'PERMISSIONS_PATH', self.workspace / 'permissions.json')
        permissions.start()
        self.addCleanup(permissions.stop)
        (self.workspace / 'AGENTS.md').write_text('Project rules')
        self.source = self.workspace / 'SKILL.md'
        self.source.write_text('Complete workflow rules')
        actual_popen = subprocess.Popen
        fixture = Path(__file__).with_name('fake_app_server.py')
        self.spawn = patch('app_server.subprocess.Popen', side_effect=lambda args, **kwargs:
            actual_popen([sys.executable, '-u', str(fixture)], **kwargs))
        self.popen = self.spawn.start()
        self.addCleanup(self.spawn.stop)
        self.addCleanup(app_server.close_all)
        self.env = patch.dict(os.environ, {'SKILL_ROUTER_CODEX_TRANSPORT': 'app-server',
            'FAKE_APP_SERVER_HISTORY':str(self.workspace / 'native-history')})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.binary = patch('codex_runner.shutil.which', return_value='/fixture/codex')
        self.binary.start()
        self.addCleanup(self.binary.stop)

    def test_separate_ticket_runtimes_execute_at_the_same_time(self):
        cancel_a, cancel_b = threading.Event(), threading.Event()
        started_a, started_b = threading.Event(), threading.Event()
        results = {}
        def work(scope, started, cancel):
            with app_server.client_lease('/fixture/codex', self.workspace, scope) as client:
                results[scope] = client.run('WAIT', retain_session=True, cancel_event=cancel,
                    on_event=lambda event: started.set() if event.get('type') == 'turn.started' else None)
        a = threading.Thread(target=work, args=('ticket-a', started_a, cancel_a))
        b = threading.Thread(target=work, args=('ticket-b', started_b, cancel_b))
        a.start(); b.start()
        try:
            self.assertTrue(started_a.wait(2))
            self.assertTrue(started_b.wait(2), 'Second ticket must start before the first finishes')
            cancel_a.set(); a.join(3)
            self.assertFalse(a.is_alive())
            self.assertTrue(b.is_alive(), 'Stopping ticket A must not interrupt ticket B')
            self.assertEqual(results['ticket-a']['status'], 'cancelled')
        finally:
            cancel_a.set(); cancel_b.set(); a.join(3); b.join(3)
        self.assertEqual(self.popen.call_count, 2)

    def test_durable_checkpoint_survives_timeout_or_transport_crash(self):
        for prompt in ('CHECKPOINT_WAIT', 'CHECKPOINT_CRASH'):
            saved=[]
            def observe(event):
                if event.get('item',{}).get('tool') == 'synthetic_readback':
                    value={'version':1,'state':'complete','summary':'Verified synthetic completion.'}
                    saved.append(value)
                    return value
            with self.subTest(prompt=prompt):
                result=codex_runner.run_project(prompt,self.workspace,self.source,
                    timeout=.3,retain_session=True,checkpoint_observer=observe,project_native=True)
                self.assertEqual(len(saved),1)
                self.assertEqual(result['status'],'finished')
                self.assertFalse(result['recovery_required'])
                self.assertIn(result['runtime_status'],{'error','timeout'})
                self.assertTrue(result['result'].startswith('Verified synthetic completion.'))
                self.assertEqual(self.popen.call_count,1 if prompt=='CHECKPOINT_WAIT' else 2)

    def test_failed_checkpoint_save_stops_worker_without_success_or_retry(self):
        def observe(event):
            if event.get('item',{}).get('tool') == 'synthetic_readback':
                raise OSError('Synthetic persistence failure')
        result=codex_runner.run_project('CHECKPOINT_WAIT',self.workspace,self.source,
            timeout=1,retain_session=True,checkpoint_observer=observe,project_native=True)
        self.assertEqual(result['status'],'error')
        self.assertTrue(result['recovery_required'])
        self.assertNotIn('workflow_checkpoint',result)
        self.assertEqual(self.popen.call_count,1)

    def test_complete_checkpoint_shortens_only_wrap_up_not_global_timeout(self):
        def observe(event):
            if event.get('item',{}).get('tool') == 'synthetic_readback':
                return {'version':1,'state':'complete','summary':'Synthetic completion.'}
        start=time.monotonic()
        with patch.object(app_server,'CHECKPOINT_WRAP_UP_SECONDS',.03):
            result=codex_runner.run_project('CHECKPOINT_WAIT',self.workspace,self.source,
                timeout=5,retain_session=True,checkpoint_observer=observe,project_native=True)
        self.assertLess(time.monotonic()-start,1)
        self.assertEqual(result['status'],'finished')
        self.assertIn('checkpoint_saved_ms',result['runtime_timing'])
        self.assertEqual(self.popen.call_count,1)

    def test_agent360_workers_exclude_native_browser_on_start_and_resume(self):
        with patch.object(app_server.native_connection, 'agent360_configured', return_value=True):
            client = app_server.get_client('/fixture/codex', self.workspace)
            first = client.run('Synthetic initial request', retain_session=True)
            client.close()
            resumed = client.run('Synthetic continuation', resume_thread=first['thread_id'], retain_session=True)
        self.assertEqual(resumed['thread_id'], first['thread_id'])
        self.assertEqual(self.popen.call_count, 2)
        for call in self.popen.call_args_list:
            self.assertEqual(call.args[0], ['/fixture/codex', 'app-server', '--stdio',
                '--disable', 'browser_use', '--disable', 'computer_use',
                '-c', 'plugins.browser@openai-bundled.enabled=false',
                '-c', 'plugins.chrome@openai-bundled.enabled=false',
                '-c', 'plugins.unified-computer-use@openai-bundled.enabled=false',
                '-c', 'plugins.computer-use@openai-bundled.enabled=false'])
        self.assertEqual(json.loads(codex_runner.parse_events(resumed['stdout'])['result'])['history'],
                         ['Synthetic initial request'])

    def test_non_agent360_runtime_keeps_existing_native_configuration(self):
        with patch.object(app_server.native_connection, 'agent360_configured', return_value=False):
            app_server.get_client('/fixture/codex', self.workspace).run('Synthetic request')
        self.assertEqual(self.popen.call_args.args[0], ['/fixture/codex', 'app-server', '--stdio'])

    def test_native_authoritative_source_attached_once_without_changing_request(self):
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                first = codex_runner.run_project('ready', self.workspace, self.source,
                    project_native=True, attach_source=True, retain_session=True)
                codex_runner.run_project('Exact caller shorthand', self.workspace, self.source,
                    project_native=True, resume_thread=first['thread_id'], retain_session=True)
            turns = [call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start']
        self.assertEqual(turns[0]['input'][0]['text'], 'ready')
        self.assertIn(self.source.read_text(), turns[0]['input'][1]['text'])
        self.assertEqual(len(turns[1]['input']), 1, 'Do not attach or reread the source for later callers')
        self.assertEqual(turns[1]['input'][0]['text'], 'Exact caller shorthand')
        self.assertTrue(first['source_attachment_sha256'])
        self.assertGreater(first['input_prompt_chars'], len(self.source.read_text()))

    def test_native_refresh_attaches_exact_current_sources_to_same_thread(self):
        first = codex_runner.run_project('ready', self.workspace, self.source,
            project_native=True, attach_source=True, retain_session=True)
        merge = self.workspace / 'merge.md'
        merge.write_text('Current shared identity guards')
        agents = self.workspace / 'AGENTS.md'
        agents.write_text('Updated project rules')
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                response = codex_runner.run_project('Yes, same person', self.workspace, self.source,
                    project_native=True, attach_source=True, retain_session=True,
                    resume_thread=first['thread_id'], native_refresh_sources=(agents, merge, self.source))
        turn = next(call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start')
        self.assertEqual(response['thread_id'], first['thread_id'])
        self.assertEqual(turn['input'][0]['text'], 'Yes, same person')
        self.assertEqual(len(turn['input']), 4)
        for path in (agents, merge, self.source):
            self.assertTrue(any(path.read_text() in item['text'] for item in turn['input'][1:]))
        with self.assertRaises(ValueError):
            codex_runner.run_project('No implicit refresh', self.workspace, self.source,
                project_native=True, native_refresh_sources=(merge,))

    def test_source_race_preserves_completed_output_and_actual_receipts(self):
        for change_owner in (False, True):
            with self.subTest(change_owner=change_owner):
                merge = self.workspace / 'merge.md'
                merge.write_text('Current merge instructions')
                body = 'Property Address: N/A\n\nReason for Call: Seller called.\n\nCustomer Concerns: Status.\n\nSolution Offered: Answered.\n\nFollow Up Link: N/A'
                note = '```\n' + body + '\n```'
                receipt_item = {'type':'mcp_tool_call', 'server':'opshub', 'tool':'call_operation',
                    'status':'completed', 'arguments':{'operation_name':'CreateCustomerNote',
                    'variables':{'contextType':'CONTACT', 'contextIdentifier':'synthetic-caller', 'body':body}},
                    'result':{'content':[{'type':'text','text':json.dumps({'notes':{'createNote':{'note':{'id':'synthetic-note'}}}})}]}}
                def completed(*args, **kwargs):
                    (self.source if change_owner else merge).write_text('Changed during execution')
                    events = [{'type':'item.completed','item':receipt_item},
                              {'type':'item.completed','item':{'type':'agent_message','text':note}},
                              {'type':'turn.completed'}]
                    return {'stdout':'\n'.join(json.dumps(e) for e in events),
                            'thread_id':'synthetic-thread','turn_submitted':True}
                with app_server.client_lease('/fixture/codex', self.workspace) as client:
                    with patch.object(client, 'run', side_effect=completed) as run:
                        response = codex_runner.run_project('Continue the same call', self.workspace, self.source,
                            project_native=True, attach_source=True, retain_session=True,
                            resume_thread='synthetic-thread', native_refresh_sources=(merge,))
                self.assertEqual(run.call_count, 1, 'Never replay a completed turn after an instruction race')
                self.assertEqual(response['status'], 'error')
                self.assertTrue(response['source_refresh_required'])
                self.assertTrue(response['recovery_required'])
                self.assertEqual(response['result'], note)
                self.assertEqual(response['note_receipts'][0]['note_id'], 'synthetic-note')
                self.assertNotIn('source_attachment_sha256', response, 'Do not attest the changed source was loaded')

    def test_ticket_pool_is_bounded_and_queued_stop_does_not_submit(self):
        stop = threading.Event()
        waited = threading.Event()
        result = []
        with patch.object(app_server, 'TICKET_PARALLELISM', 2):
            with app_server.client_lease('/fixture/codex', self.workspace, 'a') as a:
                with app_server.client_lease('/fixture/codex', self.workspace, 'b') as b:
                    self.assertIsNot(a, b)
                    def queued():
                        with app_server.client_lease('/fixture/codex', self.workspace, 'c', stop, waited.set) as client:
                            result.append(client)
                    worker = threading.Thread(target=queued); worker.start()
                    self.assertTrue(waited.wait(1))
                    self.assertEqual(len(app_server._ticket_clients), 2)
                    stop.set(); worker.join(2)
                    self.assertEqual(result, [None])
            with app_server.client_lease('/fixture/codex', self.workspace, 'c') as c:
                self.assertIsNotNone(c)
                self.assertEqual(len(app_server._ticket_clients), 2)
            with app_server.client_lease('/fixture/codex', self.workspace, 'c') as reused:
                self.assertIs(reused, c)

    def test_public_commentary_is_streamed_as_stage_detail(self):
        progress=[]
        result=codex_runner.run_project('Fixture request',self.workspace,self.source,on_progress=progress.append)
        self.assertEqual(result['status'],'finished')
        details=[entry['detail'] for entry in progress if entry.get('detail')]
        self.assertEqual(details,['Working…'])
        self.assertNotIn('Fixture request',' '.join(details))
        call = result['tool_receipts']['calls'][0]
        self.assertEqual(call['tool'], 'global_search')
        self.assertEqual(call['outcome'], 'completed')
        self.assertGreaterEqual(call['duration_ms'], 0)
        self.assertNotIn('payload', json.dumps(result['tool_receipts']))

    def test_sequential_ticket_handoff_reaps_writer_without_losing_case_history(self):
        with app_server.client_lease('/fixture/codex', self.workspace, 'a') as client:
            first = client.run('Private case A', retain_session=True)
        with app_server.client_lease('/fixture/codex', self.workspace, 'b') as client:
            self.assertNotIn(first['thread_id'], client._loaded)
            second = client.run('Private case B', retain_session=True)
            self.assertFalse(second['runtime_details']['runtime_reused'])
            self.assertEqual(json.loads(codex_runner.parse_events(second['stdout'])['result'])['history'], [])
        with app_server.client_lease('/fixture/codex', self.workspace, 'a') as client:
            resumed = client.run('Continue A', retain_session=True, resume_thread=first['thread_id'])
            self.assertEqual(json.loads(codex_runner.parse_events(resumed['stdout'])['result'])['history'], ['Private case A'])
        self.assertEqual(self.popen.call_count, 3)

    def test_loaded_continuation_does_not_resume_its_own_active_writer(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        first = client.run('First message', retain_session=True)
        real_call = client.call
        def guarded(method, params, **kwargs):
            if method == 'thread/resume':
                raise app_server.ActiveWriterError(method)
            return real_call(method, params, **kwargs)
        with patch.object(client, 'call', side_effect=guarded):
            second = client.run('Follow-up', retain_session=True, resume_thread=first['thread_id'])
        self.assertTrue(second['turn_submitted'])
        self.assertEqual(second['thread_id'], first['thread_id'])
        self.assertEqual(json.loads(codex_runner.parse_events(second['stdout'])['result'])['history'], ['First message'])
        self.assertEqual(self.popen.call_count, 1)

    def test_handoff_closes_and_reaps_idle_owner_before_reassignment(self):
        with app_server.client_lease('/fixture/codex', self.workspace, 'a') as client:
            first = client.run('Private case A', retain_session=True)
            process = client._process
        with app_server.client_lease('/fixture/codex', self.workspace, 'b') as client:
            self.assertIsNotNone(process.poll(), 'Old native writer must exit before a new scope can use this slot')
            self.assertNotIn(first['thread_id'], client._loaded)
            self.assertNotIn(first['thread_id'], client._thread_details)
            self.assertIsNone(client._process)
            result = client.run('Continue A', retain_session=True, resume_thread=first['thread_id'])
        self.assertTrue(result['turn_submitted'])
        self.assertEqual(json.loads(codex_runner.parse_events(result['stdout'])['result'])['history'], ['Private case A'])

    def test_shared_merge_dependency_refreshes_without_reloading_unchanged_project(self):
        merge = self.workspace / 'MERGE.md'
        merge.write_text('Merge revision Alpha')
        first = codex_runner.run_project('First request',self.workspace,self.source,preload_source=True,retain_session=True,shared_sources=[merge])
        session=first['thread_id']
        self.assertIn('Merge revision Alpha',json.loads(first['result'])['current'])
        second = codex_runner.run_project('Continue',self.workspace,self.source,preload_source=True,retain_session=True,resume_thread=session,shared_sources=[merge])
        self.assertNotIn('Merge revision Alpha',json.loads(second['result'])['current'])
        merge.write_text('Merge revision Beta')
        third = codex_runner.run_project('Continue updated',self.workspace,self.source,preload_source=True,retain_session=True,resume_thread=session,shared_sources=[merge])
        prompt=json.loads(third['result'])['current']
        self.assertIn('Merge revision Beta',prompt)
        self.assertNotIn('Merge revision Alpha',prompt)
        self.assertNotIn('current_project_agents',prompt)
        self.assertEqual(third['thread_id'],session)

    def test_entry_loading_reuses_context_and_refreshes_when_playbook_changes(self):
        entry = self.workspace / 'FAST-INDEX.md'
        entry.write_text('Route using recipe-one.md; preserve the assessment gate.')
        full = 'Full playbook: unrelated long recipes and all business rules.'
        self.source.write_text(full)
        def execute(query, session=None):
            return codex_runner.run_project(query, self.workspace, self.source,
                preload_source=True, entry_source=entry, retain_session=True, resume_thread=session)
        first = execute('First ticket')
        prompt = json.loads(first['result'])['current']
        self.assertIn(entry.read_text(), prompt)
        self.assertNotIn(full, prompt)
        self.assertNotIn('Project rules', prompt, 'Runtime loads AGENTS once on a fresh thread')
        self.assertTrue(first['runtime_details']['project_instructions_loaded'])
        session = first['thread_id']
        second = execute('Same-ticket follow-up', session)
        self.assertNotIn(entry.read_text(), json.loads(second['result'])['current'])
        self.source.write_text(full + ' Updated assessment requirement.')
        third = execute('After operator correction', session)
        refreshed = json.loads(third['result'])['current']
        self.assertEqual(third['thread_id'], session)
        self.assertIn('Project rules', refreshed)
        self.assertIn(entry.read_text(), refreshed)
        self.assertIn('invalidate affected prior guidance', refreshed)
        self.assertNotIn('Updated assessment requirement.', refreshed)
        entry.write_text('Updated index: use recipe-two.md and its trust gate.')
        fourth = execute('Updated routing', session)
        self.assertIn(entry.read_text(), json.loads(fourth['result'])['current'])
        recipe = self.workspace / 'recipe-two.md'
        recipe.write_text('New operator correction in the owning recipe.')
        fifth = execute('Recipe correction', session)
        self.assertIn('invalidate affected prior guidance', json.loads(fifth['result'])['current'])
        self.assertNotIn(recipe.read_text(), json.loads(fifth['result'])['current'])
        entry.unlink()
        with self.assertRaises(FileNotFoundError):
            execute('Missing entry', session)

    def test_active_writer_conflict_has_specific_safe_message(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        real_call = client.call
        def call(method, params, **kwargs):
            if method == 'thread/resume':
                raise app_server.ActiveWriterError(method)
            return real_call(method, params, **kwargs)
        with patch.object(client, 'call', side_effect=call):
            result = client.run('Must not submit', resume_thread='busy-thread', retain_session=True)
        self.assertEqual(result['status'], 'error')
        self.assertIn('another Skill Router runtime', result['message'])
        self.assertIn('No turn was submitted', result['message'])
        self.assertNotIn('turn_ack_ms', result['runtime_timing'])

    def test_stop_active_turn_preserves_thread_and_runtime(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        cancel, started = threading.Event(), threading.Event()
        results = []
        worker = threading.Thread(target=lambda: results.append(client.run('WAIT', retain_session=True,
            cancel_event=cancel, on_event=lambda e: started.set() if e.get('type') == 'turn.started' else None)))
        worker.start()
        self.assertTrue(started.wait(2))
        cancel.set()
        worker.join(3)
        self.assertFalse(worker.is_alive())
        self.assertEqual(results[0]['status'], 'cancelled')
        self.assertTrue(results[0]['turn_submitted'])
        thread_id = results[0]['thread_id']
        resumed = client.run('Follow-up', resume_thread=thread_id, retain_session=True)
        self.assertEqual(resumed['thread_id'], thread_id)
        self.assertTrue(resumed['runtime_details']['runtime_reused'])
        self.assertNotIn('status', resumed)

    def test_stop_queued_turn_does_not_interrupt_current_turn(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        cancel = threading.Event()
        results = []
        client.lock.acquire()
        worker = threading.Thread(target=lambda: results.append(client.run('Must not start', cancel_event=cancel)))
        worker.start()
        cancel.set()
        worker.join(2)
        try:
            self.assertFalse(worker.is_alive())
            self.assertEqual(results[0]['status'], 'cancelled')
            self.assertFalse(results[0]['turn_submitted'])
            self.assertIsNone(client._process)
        finally:
            client.lock.release()
        self.assertNotIn('status', client.run('Next request'))

    def test_cancel_propagates_through_project_adapter(self):
        cancel = threading.Event()
        cancel.set()
        result = codex_runner.run_project('Must not start', self.workspace, self.source, cancel_event=cancel)
        self.assertEqual(result['status'], 'cancelled')
        self.assertFalse(result['turn_submitted'])

    def test_queue_wait_does_not_consume_turn_timeout(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        events, results = [], []
        queued = threading.Event()
        def event(value):
            events.append(value)
            if value.get('type') == 'runtime.queued': queued.set()
        client.lock.acquire()
        worker = threading.Thread(target=lambda: results.append(client.run('Queued caller', timeout=.2, on_event=event)))
        worker.start()
        try:
            self.assertTrue(queued.wait(1))
            time.sleep(.25)
        finally:
            client.lock.release()
        worker.join(3)
        self.assertFalse(worker.is_alive())
        self.assertNotIn('status', results[0])
        self.assertGreaterEqual(results[0]['runtime_timing']['queue_ms'], 200)

    def test_runtime_reused_but_new_cases_do_not_share_history(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        first = client.run('Caller A')
        second = client.run('Caller B')
        self.assertFalse(first['runtime_details']['runtime_reused'])
        self.assertTrue(second['runtime_details']['runtime_reused'])
        self.assertEqual(self.popen.call_count, 1)
        self.assertNotEqual(first['thread_id'], second['thread_id'])
        parsed = codex_runner.parse_events(second['stdout'])
        self.assertEqual(json.loads(parsed['result']), {'history': [], 'current': 'Caller B'})
        self.assertNotIn('payload', str(parsed['trace']))
        self.assertNotIn('WRONG CUSTOMER', second['stdout'])

    def test_explicit_followup_keeps_same_case_and_receipts(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        first = client.run('Confirmed send receipt', retain_session=True)
        second = client.run('Post remaining note only', retain_session=True, resume_thread=first['thread_id'])
        self.assertEqual(first['thread_id'], second['thread_id'])
        self.assertEqual(json.loads(codex_runner.parse_events(second['stdout'])['result'])['history'], ['Confirmed send receipt'])
        self.assertEqual(self.popen.call_count, 1)

    def test_failed_turn_never_reports_success(self):
        output = app_server.get_client('/fixture/codex', self.workspace).run('FAIL')
        parsed = codex_runner.parse_events(output['stdout'])
        self.assertFalse(parsed['finished'])
        self.assertTrue(parsed['errors'])

    def test_crash_timeout_and_interactive_approval_never_replay_turn(self):
        for prompt in ('CRASH', 'WAIT', 'INTERACTIVE'):
            with self.subTest(prompt=prompt):
                client = app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                count = self.popen.call_count
                result = client.run(prompt, timeout=.2)
                self.assertIn(result['status'], {'error', 'timeout'})
                self.assertIn('unconfirmed', result['message'])
                self.assertEqual(self.popen.call_count, count + 1)
                self.assertIsNone(client._process)

    def test_default_runner_preserves_full_skill_and_sanitized_activity(self):
        progress = []
        # The server pins its production model at import; this fixture tests
        # the no-override path regardless of unittest discovery/import order.
        with patch.dict(os.environ):
            os.environ.pop('SKILL_ROUTER_CODEX_MODEL', None)
            result = codex_runner.run_project('Exact user request', self.workspace, self.source,
                preload_source=True, on_progress=progress.append)
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['execution_mode'], 'codex-app-server')
        prompt = json.loads(result['result'])['current']
        self.assertTrue(prompt.startswith('Exact user request\n'))
        self.assertIn('Complete workflow rules', prompt)
        self.assertNotIn('payload', str(progress))
        self.assertEqual(result['runtime_details']['model'], 'configured-model')
        self.assertIn('first_tool_ms', result['runtime_timing'])

    def test_configuration_change_restarts_idle_runtime(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        client.run('First')
        with patch('app_server.config_revision', return_value='changed-config'):
            output = client.run('Second')
        self.assertFalse(output['runtime_details']['runtime_reused'])
        self.assertEqual(self.popen.call_count, 2)

    def test_metrics_exclude_customer_text_and_connector_payloads(self):
        path = self.workspace / 'metrics.jsonl'
        self.assertTrue(run_metrics.record({'route': 'xa-notes', 'status': 'finished',
            'execution_mode': 'codex-app-server',
            'query': 'PRIVATE CALLER', 'result': 'PRIVATE NOTE', 'trace': 'PRIVATE TOOL PAYLOAD',
            'runtime_details': {'model': 'configured-model', 'private': 'PRIVATE CREDENTIAL'},
            'timing': {'total_ms': 123, 'private': 'PRIVATE STRING'},
            'usage': {'total': {'inputTokens':100, 'cachedInputTokens':80, 'private':'PRIVATE DATA'},
                      'last': {'inputTokens':20, 'outputTokens':5}}}, path))
        content = path.read_text()
        self.assertNotIn('PRIVATE', content)
        self.assertEqual(json.loads(content)['timing']['total_ms'], 123)
        self.assertEqual(json.loads(content)['usage']['total'], {'inputTokens':100, 'cachedInputTokens':80})
        self.assertEqual(json.loads(content)['usage']['last']['outputTokens'], 5)

    def test_project_instruction_and_reviewer_mismatch_stop_before_turn(self):
        for override in ({'instructionSources': []}, {'approvalsReviewer': 'user'}, {'sandbox': {'type':'dangerFullAccess'}}):
            client = app_server.AppServer('/fixture/codex', self.workspace)
            actual_call = client.call
            methods = []
            def call(method, params, **kwargs):
                methods.append(method)
                result = actual_call(method, params, **kwargs)
                return {**result, **override} if method == 'thread/start' else result
            with patch.object(client, 'call', side_effect=call):
                output = client.run('Do work')
            self.assertEqual(output['status'], 'error')
            self.assertNotIn('turn/start', methods)

    def test_explicit_full_access_and_return_to_review_restart_runtime(self):
        client = app_server.get_client('/fixture/codex', self.workspace)
        reviewed = client.run('First')
        self.assertEqual(reviewed['runtime_details']['approval_review'], 'auto_review')
        app_server.PERMISSIONS_PATH.write_text(json.dumps({'mode':'full-access'}))
        full = client.run('Second')
        self.assertEqual(full['runtime_details']['approval_policy'], 'never')
        self.assertEqual(full['runtime_details']['sandbox'], 'dangerFullAccess')
        self.assertFalse(full['runtime_details']['runtime_reused'])
        app_server.PERMISSIONS_PATH.write_text(json.dumps({'mode':'auto-review'}))
        restored = client.run('Third')
        self.assertEqual(restored['runtime_details']['approval_review'], 'auto_review')
        self.assertEqual(restored['runtime_details']['sandbox'], 'workspaceWrite')

    def test_connector_readiness_precedes_turn_and_preserves_fallback(self):
        for unsupported in (False, True):
            client = app_server.AppServer('/fixture/codex', self.workspace)
            self.addCleanup(client.close)
            actual = client.call
            calls = []
            def call(method, params, **kwargs):
                calls.append(method)
                if method == 'mcpServerStatus/list':
                    self.assertEqual(params['threadId'], next(iter(client._loaded)))
                    if unsupported:
                        raise app_server.RpcError('unsupported')
                return actual(method, params, **kwargs)
            with patch.object(client, 'call', side_effect=call):
                result = client.run('Draft only', ready_mcp='zendesk')
            self.assertNotIn('status', result)
            self.assertLess(calls.index('mcpServerStatus/list'), calls.index('turn/start'))
            self.assertIn('connector_ready_ms', result['runtime_timing'])

    def test_live_schemas_are_thread_specific_and_exclude_other_tools(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        actual = client.call
        schema = {'type':'object', 'properties':{'ticket_id':{'type':'integer'}}, 'required':['ticket_id']}
        statuses = [
            {'data':[{'name':'zendesk', 'runtimeStatus':'connected', 'tools':{
                'get_ticket':{'inputSchema':schema, 'description':'DO NOT INJECT CATALOG'},
                'update_ticket':{'inputSchema':{'type':'object'}, 'description':'WRITE TOOL'}}}]},
            {'data':[{'name':'zendesk', 'runtimeStatus':'connected', 'tools':{
                'get_ticket':{'inputSchema':{**schema, 'required':['ticket_id','new_required_field']}}}}]},
            {'data':[{'name':'zendesk', 'runtimeStatus':'failed', 'tools':{'get_ticket':{'inputSchema':schema}}}]},
        ]
        def call(method, params, **kwargs):
            if method == 'mcpServerStatus/list':
                self.assertIn(params['threadId'], client._loaded)
                return statuses.pop(0)
            return actual(method, params, **kwargs)
        with patch.object(client, 'call', side_effect=call):
            first = client.run('Draft only', ready_mcp='zendesk')
            first_prompt = json.loads(codex_runner.parse_events(first['stdout'])['result'])['current']
            self.assertIn('mcp__zendesk__get_ticket', first_prompt)
            self.assertNotIn('update_ticket', first_prompt)
            self.assertNotIn('DO NOT INJECT CATALOG', first_prompt)
            self.assertEqual(first['submitted_prompt_chars'], len(first_prompt))
            self.assertTrue(first['runtime_details']['read_tool_schemas_preloaded'])
            second = client.run('Next ticket', ready_mcp='zendesk')
            second_prompt = json.loads(codex_runner.parse_events(second['stdout'])['result'])['current']
            self.assertIn('new_required_field', second_prompt)
            failed = client.run('Fallback', ready_mcp='zendesk')
            failed_prompt = json.loads(codex_runner.parse_events(failed['stdout'])['result'])['current']
            self.assertEqual(failed_prompt, 'Fallback')
            self.assertFalse(failed['runtime_details']['read_tool_schemas_preloaded'])
        for data in ({'data':[]}, {'data':[{'name':'other', 'runtimeStatus':'connected', 'tools':{}}]},
                     {'data':[{'name':'zendesk', 'runtimeStatus':'connected', 'tools':{'get_ticket':{'inputSchema':{'type':'object','description':'x'*7000}}}}]}):
            self.assertEqual(app_server.zendesk_read_tool_context(data), '')

    def test_native_project_forwards_exact_request_without_wrappers_or_schema_directives(self):
        query = 'Ticket #5123456'
        first = codex_runner.run_project(query, self.workspace, self.source,
            project_native=True, retain_session=True, ready_mcp='zendesk')
        self.assertEqual(first['status'], 'finished')
        self.assertEqual(json.loads(first['result'])['current'], query)
        self.assertNotIn('read_tool_schemas_preloaded', first['runtime_details'])
        second = codex_runner.run_project('Check for new replies.', self.workspace, self.source,
            project_native=True, retain_session=True, ready_mcp='zendesk', resume_thread=first['thread_id'])
        output = json.loads(second['result'])
        self.assertEqual(output['current'], 'Check for new replies.')
        self.assertEqual(output['history'], [query])
        for extra in ({'adapter_context':'Custom behavior'}, {'preload_source':True}, {'post':True}, {'shared_sources':[self.source]}):
            with self.assertRaises(ValueError):
                codex_runner.run_project(query, self.workspace, self.source, project_native=True, **extra)

    def test_native_project_skips_live_schema_injection_even_when_available(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        actual = client.call
        def call(method, params, **kwargs):
            if method == 'mcpServerStatus/list':
                return {'data':[{'name':'zendesk','runtimeStatus':'connected','tools':{
                    'get_ticket':{'inputSchema':{'type':'object','properties':{'ticket_id':{'type':'integer'}}}}}}]}
            return actual(method, params, **kwargs)
        with patch.object(client, 'call', side_effect=call):
            result = client.run('Exact native request', ready_mcp='zendesk', project_native=True)
        prompt = json.loads(codex_runner.parse_events(result['stdout'])['result'])['current']
        self.assertEqual(prompt, 'Exact native request')
        self.assertIn('connector_ready_ms', result['runtime_timing'])


if __name__ == '__main__':
    unittest.main()
