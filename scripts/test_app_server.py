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
    def test_native_default_applies_to_new_and_resumed_work_without_fallback(self):
        import server
        self.assertEqual(server.DEFAULT_CODEX_MODEL, 'opendoor/gpt-6.3-astra')
        with patch.dict(os.environ, {'SKILL_ROUTER_CODEX_MODEL':server.DEFAULT_CODEX_MODEL}):
            client = app_server.AppServer('/fixture/codex', self.workspace)
            self.addCleanup(client.close)
            with patch.object(client, 'call', wraps=client.call) as calls:
                first = client.run('Synthetic initial', retain_session=True, reasoning_effort='low')
                client.close()
                resumed = client.run('Synthetic continuation', retain_session=True,
                    resume_thread=first['thread_id'], reasoning_effort='high')
            requests = [c.args[1] for c in calls.call_args_list if c.args[0] in ('thread/start','thread/resume')]
            self.assertEqual([r['model'] for r in requests], [server.DEFAULT_CODEX_MODEL]*2)
            self.assertFalse(requests[0]['allowProviderModelFallback'])
            self.assertEqual(requests[1]['threadId'], first['thread_id'])
            for response, effort in ((first,'low'), (resumed,'high')):
                self.assertEqual(response['runtime_details']['model'], server.DEFAULT_CODEX_MODEL)
                self.assertEqual(response['runtime_details']['reasoning_effort'], effort)
            # A loaded session reporting the previous model cannot take another turn.
            with patch.dict(os.environ, {'SKILL_ROUTER_CODEX_MODEL':'different-model'}), \
                    patch.object(client, 'call', wraps=client.call) as calls:
                mismatch = client.run('Synthetic mismatch', resume_thread=first['thread_id'], retain_session=True)
                self.assertEqual(mismatch['status'], 'error')
                self.assertNotIn('turn/start', [c.args[0] for c in calls.call_args_list])

    def test_draft_budget_allows_research_past_helper_limit_without_retry(self):
        # Advance a synthetic clock, not wall time. No real model, connector
        # or browser is started, including for an actual draft-budget expiry.
        for budget, elapsed, expected_status in ((600, 300, None),
                (240, 300, 'timeout'), (600, 601, 'timeout')):
            with self.subTest(budget=budget, elapsed=elapsed):
                client = app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                client.ensure_started()
                clock = [1000.0]
                actual_get = client._events.get
                def research_elapsed(*args, **kwargs):
                    event = actual_get(*args, **kwargs)
                    if event.get('params', {}).get('item', {}).get('id') == 'tool' and event.get('method') == 'item/completed':
                        clock[0] += elapsed
                    return event
                with patch.object(app_server.time, 'perf_counter', side_effect=lambda:clock[0]), \
                     patch.object(app_server.time, 'monotonic', side_effect=lambda:clock[0]), \
                     patch.object(client._events, 'get', side_effect=research_elapsed), \
                     patch.object(client, 'call', wraps=client.call) as calls:
                    result = client.run('Synthetic multi-record draft', retain_session=True, timeout=budget)
                self.assertEqual(result.get('status'), expected_status)
                self.assertTrue(result['turn_submitted'])
                methods = [call.args[0] for call in calls.call_args_list]
                self.assertEqual(methods.count('thread/start'), 1)
                self.assertEqual(methods.count('turn/start'), 1)
                self.assertEqual(methods.count('turn/interrupt'), int(expected_status == 'timeout'))
                if expected_status is None:
                    self.assertEqual(result['runtime_timing']['completed_ms'], 300000)
                    self.assertTrue(codex_runner.parse_events(result['stdout'])['finished'])
                else:
                    self.assertTrue(result['recovery_required'])

    def test_explicit_effort_applies_to_new_and_loaded_turns_only(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        with patch.object(client, 'call', wraps=client.call) as calls:
            first = client.run('Synthetic note', retain_session=True, reasoning_effort='low')
            resumed = client.run('Synthetic follow-up', retain_session=True,
                resume_thread=first['thread_id'], reasoning_effort='low')
            default = client.run('Different workflow', retain_session=True)
        starts = [c.args[1] for c in calls.call_args_list if c.args[0] == 'turn/start']
        self.assertEqual([r.get('effort') for r in starts], ['low', 'low', None])
        self.assertEqual(first['runtime_details']['reasoning_effort'], 'low')
        self.assertEqual(resumed['runtime_details']['reasoning_effort'], 'low')
        self.assertEqual(default['runtime_details']['reasoning_effort'], 'medium')
        self.assertEqual(first['thread_id'], resumed['thread_id'])
        self.assertEqual(sum(c.args[0] == 'thread/resume' for c in calls.call_args_list), 0)

    def test_invalid_effort_cannot_start_runtime_or_turn(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        with patch.object(client, 'ensure_started') as start:
            with self.assertRaises(ValueError):
                client.run('Synthetic request', reasoning_effort='unsupported')
        start.assert_not_called()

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

    def test_closed_browser_reconnects_on_one_explicit_continuation_without_replay(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        with patch.object(client, 'call', wraps=client.call) as first_calls:
            first = client.run('BROWSER_TRANSPORT_CLOSED', retain_session=True)
        self.assertTrue(client._browser_transport_closed)
        self.assertEqual(sum(c.args[0] == 'turn/start' for c in first_calls.call_args_list), 1)
        self.assertNotIn('config/mcpServer/reload', [c.args[0] for c in first_calls.call_args_list])
        process = client._process
        with patch.object(client, 'wait_for_mcp', return_value='ready') as ready, \
             patch.object(client, 'call', wraps=client.call) as calls:
            second = client.run('proceed', resume_thread=first['thread_id'], retain_session=True)
        self.assertEqual(second['thread_id'], first['thread_id'])
        self.assertIs(client._process, process)
        self.assertEqual(second['runtime_details']['browser_connection_recovery'], 'ready')
        methods = [c.args[0] for c in calls.call_args_list]
        self.assertEqual(methods.count('config/mcpServer/reload'), 1)
        self.assertEqual(methods.count('turn/start'), 1)
        self.assertLess(methods.index('config/mcpServer/reload'), methods.index('turn/start'))
        self.assertNotIn('mcpServer/tool/call', methods)
        self.assertNotIn('turn/interrupt', methods)
        ready.assert_called_once()
        body = json.loads(codex_runner.parse_events(second['stdout'])['result'])
        self.assertEqual(body, {'history':['BROWSER_TRANSPORT_CLOSED'], 'current':'proceed'})
        self.assertFalse(client._browser_transport_closed)

    def test_overnight_saved_browser_call_keeps_history_and_reconnects_before_proceed(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        first = client.run('BROWSER_USED', retain_session=True)
        client._thread_completed_at[first['thread_id']] = time.monotonic() - 24 * 3600
        with patch.object(client, 'wait_for_mcp', return_value='ready'), \
             patch.object(client, 'call', wraps=client.call) as calls:
            second = client.run('proceed', resume_thread=first['thread_id'], retain_session=True)
        methods = [c.args[0] for c in calls.call_args_list]
        self.assertEqual(methods.count('config/mcpServer/reload'), 1)
        self.assertEqual(methods.count('turn/start'), 1)
        self.assertEqual(second['thread_id'], first['thread_id'])
        self.assertEqual(json.loads(codex_runner.parse_events(second['stdout'])['result'])['history'], ['BROWSER_USED'])

    def test_recent_browser_and_non_browser_calls_do_not_reload_connections(self):
        for prompt in ('BROWSER_USED', 'Plain synthetic note'):
            with self.subTest(prompt=prompt):
                client = app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                first = client.run(prompt, retain_session=True)
                if prompt != 'BROWSER_USED':
                    client._thread_completed_at[first['thread_id']] = time.monotonic() - 24 * 3600
                with patch.object(client, 'call', wraps=client.call) as calls:
                    client.run('proceed', resume_thread=first['thread_id'], retain_session=True)
                self.assertNotIn('config/mcpServer/reload', [c.args[0] for c in calls.call_args_list])

    def test_failed_browser_recovery_starts_no_turn_and_keeps_original_worker(self):
        for failure in ('reload_unavailable', 'connection_failed', 'startup_timeout', 'cancelled'):
            with self.subTest(failure=failure):
                client = app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                first = client.run('BROWSER_TRANSPORT_CLOSED', retain_session=True)
                process = client._process
                actual = client.call
                def call(method, params, **kwargs):
                    if method == 'config/mcpServer/reload' and failure == 'reload_unavailable':
                        raise app_server.RpcError('synthetic private connector error')
                    return actual(method, params, **kwargs)
                with patch.object(client, 'call', side_effect=call) as calls, \
                     patch.object(client, 'wait_for_mcp', return_value=failure):
                    result = client.run('proceed', resume_thread=first['thread_id'], retain_session=True)
                self.assertFalse(result['turn_submitted'])
                self.assertFalse(result['recovery_required'])
                self.assertEqual(result['thread_id'], first['thread_id'])
                self.assertIs(client._process, process)
                self.assertTrue(client._browser_transport_closed)
                self.assertNotIn('private', result['message'])
                methods = [c.args[0] for c in calls.call_args_list]
                self.assertEqual(methods.count('config/mcpServer/reload'), 1)
                self.assertTrue(all(m not in methods for m in ('turn/start', 'turn/interrupt', 'mcpServer/tool/call')))

    def test_browser_transport_observer_rejects_prose_other_servers_and_non_connection_errors(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        event = {'type':'item.completed', 'item':{'type':'mcp_tool_call', 'server':'browser-mcp',
                 'tool':'browser_list_tabs', 'status':'failed', 'error':{'message':'Transport closed'}}}
        for changes in ({'type':'agent_message'}, {'server':'other'}, {'status':'completed'},
                        {'error':{'message':'Element not found'}}):
            client.observe_browser_transport({**event,'item':{**event['item'],**changes}}, 'original')
            self.assertFalse(client._browser_transport_closed)
        client.observe_browser_transport(event, 'original')
        self.assertTrue(client._browser_transport_closed)
        client.close()
        self.assertFalse(client._browser_transport_closed)
        self.assertEqual(client._browser_threads, set())

    def test_browser_recovery_cancellation_reloads_nothing(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        client._browser_transport_closed = True
        cancel = threading.Event()
        cancel.set()
        with patch.object(client, 'call') as calls:
            self.assertEqual(client.recover_browser_connection('original',timeout=1,cancel_event=cancel), 'cancelled')
        calls.assert_not_called()

    def test_direct_mcp_uses_existing_thread_without_starting_a_model_turn(self):
        settings={'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        allowed={('opshub','call_operation'),('codex_apps','slack.slack_search_public_and_private')}
        with patch.object(app_server,'permission_settings',return_value=settings), patch.dict(os.environ,{'FAKE_APP_SERVER_DIRECT_TOOLS':'1'}):
            client=app_server.get_client('/fixture/codex',self.workspace)
            first=client.run('Synthetic prepare',retain_session=True)
            with patch.object(client,'call',wraps=client.call) as calls:
                with client.direct_tools(first['thread_id'],allowed) as invoke:
                    result=invoke('opshub','call_operation',{'synthetic':True})
                    with self.assertRaises(app_server.RpcError):invoke('codex_apps','slack.slack_send_message',{})
            self.assertIn('content',result)
            self.assertNotIn('turn/start',[entry.args[0] for entry in calls.call_args_list])
            direct=[entry.args[1] for entry in calls.call_args_list if entry.args[0]=='mcpServer/tool/call']
            self.assertEqual(len(direct),1)
            self.assertEqual(direct[0]['threadId'],first['thread_id'])

    def test_direct_startup_waits_only_for_metadata_on_the_same_thread(self):
        settings = {'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        allowed = {('opshub','call_operation'),('codex_apps','slack.slack_search_public_and_private')}
        client = app_server.get_client('/fixture/codex', self.workspace)
        with patch.object(app_server, 'permission_settings', return_value=settings), \
                patch.dict(os.environ, {'FAKE_APP_SERVER_DIRECT_TOOLS':'1'}), \
                patch.object(app_server, 'MCP_READY_POLL_SECONDS', .001):
            thread = client.run('Synthetic prepare', retain_session=True)['thread_id']
            actual = client.call
            pending = {'codex_apps':'starting', 'opshub':'connected'}
            def delayed(method, params, **kwargs):
                self.assertEqual(params['threadId'], thread)
                if method == 'mcpServerStatus/list' and params['serverName'] in pending:
                    name = params['serverName']
                    return {'data':[{'name':name, 'runtimeStatus':pending.pop(name), 'tools':{}}]}
                return actual(method, params, **kwargs)
            with patch.object(client, 'call', side_effect=delayed) as calls:
                with client.direct_tools(thread, allowed, wait_for_startup=True) as invoke:
                    self.assertEqual(set(invoke.live_schemas), allowed)
                    invoke('opshub', 'call_operation', {'synthetic':True})
            self.assertEqual([c.args[0] for c in calls.call_args_list],
                             ['mcpServerStatus/list'] * 4 + ['mcpServer/tool/call'])

    def test_direct_discovery_distinguishes_pending_catalog_from_denied_or_unknown_access(self):
        settings = {'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        client = app_server.get_client('/fixture/codex', self.workspace)
        with patch.object(app_server, 'permission_settings', return_value=settings), \
                patch.object(app_server, 'MCP_READY_TIMEOUT_SECONDS', .01), \
                patch.object(app_server, 'MCP_READY_POLL_SECONDS', .001):
            thread = client.run('Synthetic prepare', retain_session=True)['thread_id']
            for state, discovery in [('starting',True),('connected',True),('disabled',False),
                                     ('failed',False),('disconnected',False),('unknown',False),('duplicate',False)]:
                row = {'name':'opshub','runtimeStatus':state,'tools':{'other':{}}}
                rows = [row] if state != 'duplicate' else [dict(row, runtimeStatus='connected')]*2
                with self.subTest(state=state), patch.object(client,'call',return_value={'data':rows}) as calls:
                    with self.assertRaises(app_server.RpcError) as raised:
                        with client.direct_tools(thread, {('opshub','call_operation')}, wait_for_startup=True):
                            self.fail('No direct invocation without the exact connected tool')
                    self.assertEqual(isinstance(raised.exception, app_server.DirectToolsNotReady), discovery)
                    self.assertTrue(all(c.args[0]=='mcpServerStatus/list' for c in calls.call_args_list))
            for response in ({'data':[]}, {'data':None}, TimeoutError(), app_server.RpcError('denied')):
                with self.subTest(response=response), patch.object(client, 'call') as calls:
                    if isinstance(response, Exception):
                        calls.side_effect = response
                    else:
                        calls.return_value = response
                    with self.assertRaises(app_server.RpcError) as raised:
                        with client.direct_tools(thread, {('opshub','call_operation')}, wait_for_startup=True):
                            self.fail('No tool access on missing or unreadable connector status')
                    self.assertNotIsInstance(raised.exception, app_server.DirectToolsNotReady)
                    self.assertTrue(all(c.args[0]=='mcpServerStatus/list' for c in calls.call_args_list))

    def test_direct_mcp_does_not_bypass_review_or_interactive_restrictions(self):
        client=app_server.get_client('/fixture/codex',self.workspace)
        with self.assertRaises(app_server.RpcError):
            with client.direct_tools('synthetic-thread',{('opshub','call_operation')}):self.fail('Auto review bypassed')
        self.assertEqual(self.popen.call_count,0)
        settings={'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        with patch.object(app_server,'permission_settings',return_value=settings), patch.dict(os.environ,{'FAKE_APP_SERVER_DIRECT_TOOLS':'1'}):
            first=client.run('Synthetic prepare',retain_session=True)
            with self.assertRaises(app_server.RpcError):
                with client.direct_tools(first['thread_id'],{('opshub','call_operation')}) as invoke:
                    invoke('opshub','call_operation',{'synthetic_interactive':True})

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

    def test_automatic_and_manual_browser_processes_are_distinct_on_same_ticket(self):
        path = self.workspace/'skills/zendesk-record-retrieval/scripts/browser_handoff.py'
        path.parent.mkdir(parents=True)
        path.touch()
        for worker in ('a'*64, None, 'b'*64):
            with app_server.client_lease('/fixture/codex', self.workspace, 'zendesk:5123456:reply-check',
                                         gumloop_ticket='5123456',inbox_worker=worker) as client:
                client.ensure_started()
                arg = next(arg for arg in self.popen.call_args.args[0] if arg.startswith('mcp_servers.zendesk_gumloop.args='))
                self.assertEqual('--inbox-binding' in arg, bool(worker))
                self.assertEqual('--router-binding' in arg, not worker)
                if worker:
                    self.assertIn(worker,arg)
        self.assertEqual(self.popen.call_count,3)

    def test_browser_trial_never_leaks_to_normal_or_another_ticket(self):
        launcher = self.workspace/'skills/zendesk-record-retrieval/scripts/browser_handoff.py'
        launcher.parent.mkdir(parents=True)
        launcher.touch()
        scope = 'zendesk:5123456:reply-check'
        with self.assertRaises(ValueError):
            with app_server.client_lease('/fixture/codex', self.workspace, scope, gumloop_ticket='5123457'):
                self.fail('wrong ticket')
        for ticket in (None,'5123456',None):
            with app_server.client_lease('/fixture/codex', self.workspace, scope, gumloop_ticket=ticket) as client:
                client.ensure_started()
                args = self.popen.call_args.args[0]
                self.assertEqual('mcp_servers.browser-mcp.enabled=false' in args,bool(ticket))
                self.assertEqual('mcp_servers.zendesk_gumloop.enabled=true' in args,bool(ticket))
                self.assertEqual('mcp_servers.zendesk_gumloop.enabled=false' in args,not ticket)
                self.assertNotIn('5123456',str(args))
                self.assertEqual('--router-binding' in str(args),bool(ticket))
        self.assertEqual(self.popen.call_count,3)

    def test_agent360_workers_exclude_native_browser_on_start_and_resume(self):
        with patch.object(app_server.native_connection, 'agent360_configured', return_value=True):
            client = app_server.get_client('/fixture/codex', self.workspace)
            first = client.run('Synthetic initial request', retain_session=True)
            client.close()
            resumed = client.run('Synthetic continuation', resume_thread=first['thread_id'], retain_session=True)
        self.assertEqual(resumed['thread_id'], first['thread_id'])
        self.assertEqual(self.popen.call_count, 2)
        for call in self.popen.call_args_list:
            self.assertEqual(call.args[0], ['/fixture/codex', 'app-server', '--stdio', '-c', 'mcp_servers.opshub.enabled=false',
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
        self.assertEqual(self.popen.call_args.args[0], ['/fixture/codex', 'app-server', '--stdio', '-c', 'mcp_servers.opshub.enabled=false'])

    def test_native_authoritative_source_attached_once_without_changing_request(self):
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                first = codex_runner.run_project('ready', self.workspace, self.source,
                    project_native=True, attach_source=True, retain_session=True,
                    reasoning_effort='low')
                codex_runner.run_project('Exact caller shorthand', self.workspace, self.source,
                    project_native=True, resume_thread=first['thread_id'], retain_session=True,
                    reasoning_effort='low')
            turns = [call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start']
        self.assertEqual(turns[0]['input'][0]['text'], 'ready')
        self.assertEqual(len(turns[0]['input']), 2, 'One request plus one complete exact source')
        self.assertEqual(turns[0]['input'][1]['text'],
            f'<skill>\n<path>{self.source.resolve()}</path>\n{self.source.read_text()}\n</skill>')
        self.assertEqual([turn.get('effort') for turn in turns], ['low', 'low'])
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

    def test_shared_identity_source_refreshes_independently_without_replaying_or_rewriting_query(self):
        shared = self.workspace / 'shared-context.md'
        shared.write_text('Original shared lookup instructions')
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                first = codex_runner.run_project('Synthetic original authorized request', self.workspace, self.source,
                    project_native=True, attach_source=True, retain_session=True, native_shared_sources=(shared,))
                second = codex_runner.run_project('No email available', self.workspace, self.source,
                    project_native=True, retain_session=True, resume_thread=first['thread_id'], native_shared_sources=(shared,))
                shared.write_text('Current shared recovery instructions after a record changes')
                third = codex_runner.run_project('I created the account, try again', self.workspace, self.source,
                    project_native=True, retain_session=True, resume_thread=first['thread_id'], native_shared_sources=(shared,))
            turns = [call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start']
        self.assertEqual(len(turns), 3, 'Exactly one turn per operator request; never auto-poll or replay')
        self.assertEqual([len(turn['input']) for turn in turns], [3, 1, 2])
        self.assertEqual(turns[2]['input'][0]['text'], 'I created the account, try again')
        self.assertEqual(turns[2]['input'][1]['text'],
            f'<skill>\n<path>{shared.resolve()}</path>\n{shared.read_text()}\n</skill>')
        self.assertNotIn(self.source.read_text(), turns[2]['input'][1]['text'])
        self.assertEqual({r['thread_id'] for r in (first,second,third)}, {first['thread_id']})

    def test_shared_dependency_is_loaded_into_each_new_workflow_and_missing_source_fails_before_turn(self):
        shared = self.workspace / 'shared-context.md'
        shared.write_text('Shared current identity instructions')
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                for query in ('Synthetic Notes', 'Synthetic Escalations', 'Synthetic verification'):
                    codex_runner.run_project(query, self.workspace, self.source,
                        project_native=True, retain_session=True, native_shared_sources=(shared,))
                count = len(calls.call_args_list)
                shared.unlink()
                with self.assertRaises(FileNotFoundError):
                    codex_runner.run_project('Cannot start', self.workspace, self.source,
                        project_native=True, native_shared_sources=(shared,))
                self.assertEqual(len(calls.call_args_list), count)
        turns = [call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start']
        self.assertEqual(len(turns), 3)
        self.assertTrue(all('Shared current identity instructions' in turn['input'][1]['text'] for turn in turns))

    def test_changed_shared_source_preserves_receipt_and_never_repeats_turn(self):
        shared = self.workspace / 'shared-context.md'
        shared.write_text('Current shared source')
        receipt = {'type':'mcp_tool_call', 'server':'opshub', 'tool':'call_operation', 'status':'completed',
            'arguments':{'operation_name':'CreateCustomerNote','variables':{'contextType':'CONTACT',
                'contextIdentifier':'synthetic-caller', 'body':'Synthetic retained body'}},
            'result':{'content':[{'type':'text','text':json.dumps({'notes':{'createNote':{'note':{'id':'synthetic-note'}}}})}]}}
        def completed(*args, **kwargs):
            shared.write_text('Changed shared source')
            return {'thread_id':'shared-race-synthetic', 'turn_submitted':True, 'stdout':'\n'.join(json.dumps(row) for row in (
                {'type':'item.completed','item':receipt},
                {'type':'item.completed','item':{'type':'agent_message','text':'Synthetic completion'}}, {'type':'turn.completed'}))}
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'run', side_effect=completed) as run:
                result = codex_runner.run_project('Synthetic original request', self.workspace, self.source,
                    project_native=True, retain_session=True, native_shared_sources=(shared,))
        self.assertEqual(run.call_count, 1)
        self.assertTrue(result['source_refresh_required'])
        self.assertEqual(result['note_receipts'][0]['note_id'], 'synthetic-note')
        self.assertEqual(result['result'], 'Synthetic completion')

    def test_first_native_turn_attaches_shared_decisions_without_browser_reference_or_extra_turn(self):
        merge = self.workspace / 'merge' / 'SKILL.md'
        merge.parent.mkdir()
        merge.write_text('Synthetic caller identity and independent email decisions')
        reference = merge.parent / 'references' / 'browser-execution.md'
        reference.parent.mkdir()
        reference.write_text('SYNTHETIC_ON_DEMAND_BROWSER_PROCEDURES')
        with app_server.client_lease('/fixture/codex', self.workspace) as client:
            with patch.object(client, 'call', wraps=client.call) as calls:
                first = codex_runner.run_project('Synthetic caller. Post it.', self.workspace, self.source,
                    project_native=True, attach_source=True, retain_session=True,
                    native_refresh_sources=(merge,))
                second = codex_runner.run_project('Synthetic identity answer', self.workspace, self.source,
                    project_native=True, retain_session=True, resume_thread=first['thread_id'])
        turns = [call.args[1] for call in calls.call_args_list if call.args[0] == 'turn/start']
        self.assertEqual(len(turns), 2, 'One model turn per operator request, no merge preparation turn')
        self.assertEqual(turns[0]['input'][0]['text'], 'Synthetic caller. Post it.')
        self.assertEqual(len(turns[0]['input']), 3)
        self.assertEqual(turns[0]['input'][1]['text'],
                         f'<skill>\n<path>{self.source.resolve()}</path>\n{self.source.read_text()}\n</skill>')
        self.assertEqual(turns[0]['input'][2]['text'],
                         f'<current_project_source path="{merge.resolve()}">\n{merge.read_text()}\n</current_project_source>')
        self.assertNotIn(reference.read_text(), json.dumps(turns))
        self.assertEqual(turns[1]['input'], [{'type':'text', 'text':'Synthetic identity answer', 'text_elements':[]}])
        self.assertEqual(first['thread_id'], second['thread_id'])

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
                self.assertEqual(response['_completed_source_change'], [str((self.source if change_owner else merge).resolve())])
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

    def test_timeout_keeps_provider_token_telemetry(self):
        # A failed turn is exactly the run whose cost we need to attribute, so the
        # provider's counters must survive the timeout path instead of reading 0.
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        result = client.run('WAIT_USAGE', timeout=.2)
        self.assertEqual(result['status'],'timeout')
        usage = result.get('usage') or {}
        self.assertEqual(usage['total']['inputTokens'],4000)
        self.assertEqual(usage['total']['outputTokens'],321)
        self.assertEqual(usage['total']['reasoningOutputTokens'],40)
        self.assertTrue(result['recovery_required'])

    def test_failure_before_the_turn_still_reports_usage_key(self):
        # An exception before the counters are assigned must not raise UnboundLocalError
        # or silently omit the key; callers read it to record cost.
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        with patch.object(client,'call',side_effect=app_server.RpcError('Synthetic pre-turn failure')):
            result = client.run('Synthetic request', timeout=.2)
        self.assertEqual(result['status'],'error')
        self.assertIn('usage',result)
        self.assertIsNone(result['usage'])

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

    def test_opshub_startup_waits_for_tools_before_exactly_one_original_turn(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        actual, calls = client.call, []
        replies = iter([
            {'data':[]},
            {'data':[{'name':'opshub','runtimeStatus':'connected','tools':{'flip_note_add':{}}}]},
            {'data':[{'name':'opendoor-opshub','runtimeStatus':'starting','tools':{}}]},
            {'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{}}]},
            {'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{name:{} for name in app_server.HOSTED_NOTE_TOOLS}}]},
        ])
        def call(method, params, **kwargs):
            calls.append((method, params))
            if method == 'mcpServerStatus/list':
                self.assertEqual(params['threadId'], next(iter(client._loaded)))
                self.assertEqual(params['serverName'], 'opendoor-opshub')
                return next(replies)
            return actual(method, params, **kwargs)
        with patch.object(client, 'call', side_effect=call), patch.object(app_server,'MCP_READY_POLL_SECONDS',.001):
            result = client.run('Synthetic note. Post it.', ready_mcp='opendoor-opshub', retain_session=True, project_native=True)
        self.assertNotIn('status', result)
        self.assertEqual(result['runtime_details']['connector_readiness'], 'ready')
        self.assertEqual(result['runtime_details']['opshub_server'], 'opendoor-opshub')
        self.assertIn('connector_ready_ms', result['runtime_timing'])
        methods = [method for method, _ in calls]
        self.assertEqual(methods.count('mcpServerStatus/list'), 5)
        self.assertLess(max(i for i, method in enumerate(methods) if method=='mcpServerStatus/list'), methods.index('turn/start'))
        turns = [params for method, params in calls if method=='turn/start']
        self.assertEqual(len(turns), 1)
        self.assertEqual(turns[0]['input'], [{'type':'text','text':'Synthetic note. Post it.','text_elements':[]}])
        self.assertNotIn('mcpServer/tool/call', methods, 'Readiness never invokes an OpsHub tool')

    def test_opshub_failed_startup_is_preflight_only_and_retains_worker_and_thread(self):
        scenarios = [
            ('missing_note_tools', {'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{'opshub_execute_action':{},'opshub_describe_action':{}}}]}),
            ('missing_note_tools', {'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{'flip_note_add':{}}}]}),
            ('authentication_required', {'data':[{'name':'opendoor-opshub','runtimeStatus':'authenticationRequired','tools':{}}]}),
            ('startup_timeout', {'data':[]}),
            ('startup_timeout', {'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{}}]}),
            ('startup_timeout', {'data':None}),
            ('connection_failed', {'data':[{'name':'opendoor-opshub','runtimeStatus':'failed','tools':{}}]}),
            ('readiness_unavailable', app_server.RpcError('Synthetic private diagnostic')),
        ]
        for code, reply in scenarios:
            with self.subTest(code=code, reply=reply):
                client = app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                first = client.run('Synthetic preparation', retain_session=True)
                worker = client._process
                actual = client.call
                def call(method, params, **kwargs):
                    if method == 'mcpServerStatus/list':
                        if isinstance(reply, Exception): raise reply
                        return reply
                    return actual(method, params, **kwargs)
                with patch.object(client, 'call', side_effect=call) as calls, \
                     patch.object(app_server,'MCP_READY_TIMEOUT_SECONDS',.01), \
                     patch.object(app_server,'MCP_READY_POLL_SECONDS',.001):
                    blocked = client.run('Synthetic post', ready_mcp='opendoor-opshub',
                        resume_thread=first['thread_id'], retain_session=True)
                self.assertEqual(blocked['runtime_details']['connector_readiness'], code)
                self.assertFalse(blocked['turn_submitted'])
                self.assertFalse(blocked['recovery_required'])
                self.assertIn('No note was posted', blocked['message'])
                self.assertNotIn('private', blocked['message'])
                self.assertEqual(blocked['thread_id'], first['thread_id'])
                self.assertIs(client._process, worker)
                self.assertIsNone(worker.poll())
                self.assertTrue(all(call.args[0] not in {'turn/start','turn/interrupt','mcpServer/tool/call'} for call in calls.call_args_list))
                # A later explicit request rechecks readiness, not a background replay.
                ready={'data':[{'name':'opendoor-opshub','runtimeStatus':'connected','tools':{name:{} for name in app_server.HOSTED_NOTE_TOOLS}}]}
                with patch.object(client,'call',side_effect=lambda method, params, **kwargs:
                        ready if method=='mcpServerStatus/list' else actual(method,params,**kwargs)):
                    finished=client.run('Synthetic explicit continuation', ready_mcp='opendoor-opshub',
                        resume_thread=first['thread_id'], retain_session=True)
                self.assertNotIn('status', finished)
                self.assertEqual(json.loads(codex_runner.parse_events(finished['stdout'])['result'])['history'], ['Synthetic preparation'])

    def test_hosted_readiness_stays_separate_from_superdojo(self):
        client = app_server.AppServer('/fixture/codex', self.workspace)
        self.addCleanup(client.close)
        with patch.object(client, 'call', wraps=client.call) as calls:
            response = client.run('Synthetic hosted read', ready_mcp='opendoor-opshub',
                                  project_native=True, retain_session=True)
        self.assertEqual(response['runtime_details']['opshub_server'], 'opendoor-opshub')
        self.assertEqual([c.args[1]['serverName'] for c in calls.call_args_list
                          if c.args[0]=='mcpServerStatus/list'], ['opendoor-opshub'])
        self.assertNotIn('mcpServer/tool/call', [c.args[0] for c in calls.call_args_list])
        self.assertEqual(sum(c.args[0]=='turn/start' for c in calls.call_args_list),1)

    def test_opshub_wait_cancellation_and_request_timeout_never_start_a_turn(self):
        for cancel in (False, True):
            with self.subTest(cancel=cancel):
                client=app_server.AppServer('/fixture/codex', self.workspace)
                self.addCleanup(client.close)
                actual, event = client.call, threading.Event()
                def call(method, params, **kwargs):
                    if method=='mcpServerStatus/list':
                        if cancel: event.set()
                        return {'data':[]}
                    return actual(method,params,**kwargs)
                with patch.object(client,'call',side_effect=call) as calls:
                    result=client.run('Synthetic post',ready_mcp='opendoor-opshub',retain_session=True,
                        cancel_event=event,timeout=2 if cancel else .03)
                self.assertFalse(result['turn_submitted'])
                self.assertEqual(result['status'], 'cancelled' if cancel else 'error')
                self.assertTrue(all(entry.args[0] not in {'turn/start','mcpServer/tool/call'} for entry in calls.call_args_list))

    def test_opshub_preflight_reaches_adapter_without_false_action_uncertainty(self):
        with patch.object(app_server.AppServer,'wait_for_mcp',return_value='connection_failed'):
            result=codex_runner.run_project('Synthetic post',self.workspace,self.source,
                ready_mcp='opendoor-opshub',project_native=True,retain_session=True)
        self.assertFalse(result['request_started'])
        self.assertFalse(result['turn_submitted'])
        self.assertFalse(result['recovery_required'])
        self.assertEqual(result['status'],'error')
        self.assertIn('No note was posted',result['message'])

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
