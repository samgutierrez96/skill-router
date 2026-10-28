"""Provider-free checks for saved Zendesk conversations and HTTP routing."""
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from test_support import isolate_app_state
from ticket_chats import TicketChats, ticket_number


class TicketChatTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'tickets.json'
        self.chats = TicketChats(self.path)
        self.calls = []

    def runner(self, text, session):
        self.calls.append((text, session))
        return {'status':'finished', 'result':'Synthetic reply', 'session_id':session or f'session-{len(self.calls)}'}

    def submit(self, number='5123456', text='Draft the reply', request='first'):
        return self.chats.execute(number, text, self.runner, request_id=request)

    def test_production_ticket_prompt_keeps_exact_index_and_loads_playbook_on_demand(self):
        import codex_runner
        from types import SimpleNamespace
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        source = server.resolve_source(item['source'])
        entry = source.with_name('FAST-INDEX.md')
        outcome = {'stdout': '\n'.join(json.dumps(e) for e in [
            {'type':'item.completed','item':{'type':'agent_message','text':'```\nReply\n```\n\n```\nInternal note\n```'}},
            {'type':'turn.completed'}]), 'thread_id':'test-only', 'turn_submitted':True}
        chats = SimpleNamespace(execute=lambda number, text, runner, **kw: runner(text, None))
        with patch.object(server, '_ticket_chats', chats), patch.dict('os.environ', {'SKILL_ROUTER_CODEX_TRANSPORT':'app-server'}), \
             patch('codex_runner.shutil.which', return_value='/fixture/codex'), \
             patch('codex_runner.app_server.client_lease') as lease:
            client = lease.return_value.__enter__.return_value
            client.run.return_value = outcome
            result = server.execute_ticket_chat('Ticket #5123456', '5123456', 'prompt-regression')
            prompt = client.run.call_args.args[0]
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(prompt, 'Ticket #5123456')
        self.assertNotIn(entry.read_text(), prompt)
        self.assertNotIn(source.read_text(), prompt)
        self.assertTrue(client.run.call_args.kwargs['project_native'])
        self.assertNotIn('ROUTER_CORRECTION', prompt)
        self.assertEqual(result['input_prompt_chars'], len(prompt))

    def test_new_ticket_drafts_enter_execution_in_parallel(self):
        release = threading.Event()
        both_started = threading.Event()
        entered = []
        guard = threading.Lock()
        results = []
        def native(query, workspace, source, **kwargs):
            with guard:
                entered.append(kwargs['runtime_scope'])
                if len(entered) == 2: both_started.set()
            release.wait(3)
            return {'status':'finished', 'result':'```\nReply\n```\n\n```\nNote\n```',
                    'thread_id': kwargs['runtime_scope']}
        with patch.object(server, '_ticket_chats', self.chats), patch.object(server, 'run_project', side_effect=native):
            workers = [threading.Thread(target=lambda number=n: results.append(
                server.execute_ticket_chat(f'Ticket #{number}', number, f'parallel-{number}')))
                for n in ('5123456', '5123457')]
            for worker in workers: worker.start()
            try:
                self.assertTrue(both_started.wait(2), 'Shared instruction lock must not serialize independent drafts')
                self.assertEqual(len(set(entered)), 2)
            finally:
                release.set()
                for worker in workers: worker.join(3)
        self.assertEqual([r['status'] for r in results], ['finished','finished'])

    def test_instruction_wait_is_measured_separately_from_native_execution(self):
        gate = server.InstructionGate()
        queued = threading.Event()
        results = []
        def native(*args, **kwargs):
            return {'status':'finished', 'result':'```\nReply\n```\n\n```\nNote\n```',
                    'thread_id':'isolated', 'runtime_timing':{'completed_ms':7}}
        def progress(entry):
            if 'shared Zendesk' in entry.get('label', ''): queued.set()
        with patch.object(server, '_ticket_chats', self.chats), patch.object(server, '_zendesk_instruction_gate', gate), patch.object(server, 'run_project', side_effect=native) as run:
            with gate.access(True):
                worker = threading.Thread(target=lambda: results.append(server.execute_ticket_chat(
                    'Ticket #5123456', '5123456', 'wait-measurement', progress)))
                worker.start()
                self.assertTrue(queued.wait(2))
                self.assertFalse(run.called)
                time.sleep(.06)
            worker.join(3)
        self.assertFalse(worker.is_alive())
        phases = results[0]['runtime_timing']
        self.assertGreaterEqual(phases['instruction_queue_ms'], 50)
        self.assertEqual(phases['completed_ms'], 7)
        self.assertGreaterEqual(phases['correction_verification_ms'], 0)

    def test_instruction_correction_waits_for_readers_and_keeps_exclusive_ownership(self):
        gate = server.InstructionGate()
        started, release, waiting = threading.Event(), threading.Event(), threading.Event()
        def write():
            with gate.access(True, on_wait=waiting.set) as acquired:
                self.assertTrue(acquired)
                started.set(); release.wait(2)
        with gate.access(False) as acquired:
            self.assertTrue(acquired)
            worker = threading.Thread(target=write); worker.start()
            self.assertTrue(waiting.wait(1))
            self.assertFalse(started.is_set())
        self.assertTrue(started.wait(1))
        release.set(); worker.join(2)
        self.assertFalse(worker.is_alive())

    def test_unambiguous_ticket_input_routes_to_zendesk(self):
        for query in ['5138842', '5138842?', 'ticket: 5138842', '#5138842',
                      'https://opendoor.zendesk.com/agent/tickets/5138842']:
            with self.subTest(query=query):
                self.assertEqual(server.search(query)[0]['id'], 'zendesk')
                self.assertEqual(ticket_number(query), '5138842')
        self.assertEqual(server.search('agent verification for +15555550123')[0]['id'], 'agent-verification')
        self.assertIsNone(ticket_number('+15555550123'))
        self.assertIsNone(ticket_number('15555550123'))

    def test_ticket_identity_and_multiple_ticket_rejection(self):
        for text in ['5123456', '#5123456', 'ticket 5123456', 'https://example.zendesk.com/agent/tickets/5123456']:
            self.assertEqual(ticket_number(text), '5123456')
        self.assertIsNone(ticket_number('hello customer'))
        with self.assertRaises(ValueError): ticket_number('ticket 5123456 and #5789012')
        with self.assertRaises(ValueError): self.chats.open('../bad')
        with self.assertRaises(ValueError): self.submit(text='ticket #5789012')
        self.assertEqual(self.calls, [])

    def test_separate_tickets_resume_after_restart_with_history_and_dedup(self):
        self.submit()
        self.submit(number='5789012', request='second')
        self.chats = TicketChats(self.path)
        self.submit(text='A new customer reply', request='third')
        self.assertEqual([call[1] for call in self.calls], [None, None, 'session-1'])
        self.assertEqual(self.chats.open('5123456')['turn_count'], 4)
        self.assertEqual(self.chats.open('5789012')['turn_count'], 2)
        self.assertNotIn('session_id', self.chats.open('5123456'))
        self.assertNotIn('requests', self.chats.open('5123456'))
        self.assertEqual(os.stat(self.path).st_mode & 0o777, 0o600)
        self.submit(text='A new customer reply', request='third')
        self.assertEqual(len(self.calls), 3)
        with self.assertRaises(ValueError): self.submit(text='different', request='third')

    def test_busy_request_and_distinct_ticket_can_run(self):
        started, release = threading.Event(), threading.Event()
        def waiting(text, session):
            started.set(); release.wait(3)
            return self.runner(text, session)
        thread = threading.Thread(target=lambda: self.chats.execute('5123456', 'first', waiting, request_id='busy'))
        thread.start()
        try:
            self.assertTrue(started.wait(1))
            with self.assertRaises(ValueError): self.submit(request='overlap')
            self.assertEqual(self.submit(text='first', request='busy')['status'], 'error')
            self.submit(number='5789012', request='other')
        finally:
            release.set(); thread.join(3)
        self.assertEqual(len(self.calls), 2)

    def test_interruption_is_not_replayed_as_fresh_run(self):
        self.chats.open('5123456')
        self.chats.items['5123456']['running'] = True
        self.chats._save()
        self.chats = TicketChats(self.path)
        with self.assertRaises(ValueError): self.submit(request='resume')
        self.assertEqual(self.calls, [])

    def test_failed_resume_does_not_lose_original_thread(self):
        self.submit()
        def failure(text, session):
            self.assertEqual(session, 'session-1')
            return {'status':'error', 'message':'Cannot resume'}
        failed = self.chats.execute('5123456', 'check again', failure, request_id='failed')
        self.assertTrue(failed['ticket_chat']['interrupted'])
        self.submit(text='Verify current status', request='reconnect')
        self.assertEqual(self.calls[-1][1], 'session-1')

    def test_http_stop_targets_active_request_and_keeps_ticket(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        started = threading.Event()
        def request(path, payload, origin=None):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=4)
            headers = {'Content-Type':'application/json'}
            if origin: headers['Origin'] = origin
            conn.request('POST', path, json.dumps(payload), headers)
            response = conn.getresponse()
            value = (response.status, json.loads(response.read()))
            conn.close()
            return value
        def run(*args, **kwargs):
            event = server.request_context.cancel_event
            started.set()
            self.assertTrue(event.wait(3))
            return {'status':'cancelled', 'message':'Stopped.', 'thread_id':'retained-thread'}
        results = []
        with patch.object(server, '_ticket_chats', self.chats), patch.object(server, 'run_project', side_effect=run):
            worker = threading.Thread(target=lambda: results.append(request('/api/run', {
                'query':'Ticket #5123456', 'request_id':'http-stop-test', 'workflow_route':'zendesk'})))
            worker.start()
            self.assertTrue(started.wait(2))
            denied = request('/api/stop', {'request_id':'http-stop-test'}, origin='https://example.org')
            self.assertEqual(denied[0], 403)
            self.assertEqual(request('/api/stop', {'request_id':'http-stop-test'})[1]['status'], 'stopping')
            worker.join(3)
            self.assertFalse(worker.is_alive())
            self.assertEqual(results[0][1]['status'], 'cancelled')
            self.assertEqual(request('/api/stop', {'request_id':'http-stop-test'})[1]['status'], 'finished')
        self.assertFalse(self.chats.open('5123456')['running'])
        self.assertFalse(self.chats.open('5123456')['interrupted'])
        self.submit(request='after-stop')
        self.assertEqual(self.calls[-1][1], 'retained-thread')

    def test_http_ticket_route_and_followup_without_repeating_original_prompt(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def request(path, payload=None, origin=None):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            headers = {'Content-Type':'application/json'}
            if origin: headers['Origin'] = origin
            conn.request('POST' if payload is not None else 'GET', path,
                         json.dumps(payload) if payload is not None else None, headers)
            response = conn.getresponse(); body = response.read(); status = response.status; conn.close()
            return status, json.loads(body) if response.headers.get('Content-Type','').startswith('application/json') else body
        with patch.object(server, '_ticket_chats', self.chats), patch.object(server, 'run_project', return_value={
                'status':'finished', 'result':'```\n[No reply recommended. Close ticket.]\n```\n\n```\nThe earlier reply resolved the question.\n```', 'thread_id':'native-ticket'}) as run:
            opened = request('/api/ticket-chats', {'ticket_id':'5123456'})[1]
            self.assertEqual(opened['ticket_chat']['turn_count'], 0)
            first = request('/api/run', {'query':'Ticket #5123456', 'workflow_route':'zendesk', 'request_id':'start'})[1]
            self.assertEqual(first['status'], 'finished')
            self.assertEqual(first['ticket_id'], '5123456')
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            second = request('/api/run', {'query':'Check for new replies. Draft only.', 'ticket_id':'5123456', 'request_id':'followup'})[1]
            self.assertEqual(second['route'], 'zendesk')
            self.assertEqual(second['status'], 'finished')
            self.assertEqual(run.call_args.kwargs['resume_thread'], 'native-ticket')
            self.assertTrue(run.call_args.kwargs['project_native'])
            self.assertNotIn('preload_source', run.call_args.kwargs)
            self.assertTrue(run.call_args.kwargs['retain_session'])
            self.assertEqual(run.call_args.args[0], 'Check for new replies. Draft only.')
            self.assertNotIn('adapter_context', run.call_args.kwargs)
            self.assertEqual(request('/api/ticket-chats', {'ticket_id':'5123456'})[1]['ticket_chat']['turn_count'], 4)
            # Stale manual helper selection must not win over a new bare ticket.
            bare = request('/api/run', {'query':'5138842', 'workflow_route':'agent-verification', 'request_id':'bare'})[1]
            self.assertEqual(bare['route'], 'zendesk')
            self.assertEqual(bare['ticket_id'], '5138842')
            self.assertEqual(run.call_args.args[1], server.workflow_workspace('zendesk'))
            run.reset_mock()
            mismatch = request('/api/run', {'query':'ticket #5789012', 'ticket_id':'5123456', 'request_id':'wrong'})[1]
            self.assertEqual(mismatch['status'], 'error')
            self.assertFalse(run.called)
            self.assertEqual(request('/api/ticket-chats', {}, origin='https://example.org')[0], 403)
            self.assertEqual(request('/.runtime/zendesk-tickets.json')[0], 404)

    def test_legacy_stale_and_clean_sessions_preserve_history_and_do_not_replay(self):
        self.submit()
        before = self.chats.open('5123456')
        def forbidden(*args): raise AssertionError('Legacy context must not execute')
        blocked = self.chats.execute('5123456', 'Follow up', forbidden,
            request_id='blocked', instruction_mode='native-test', source_revision='revision-a')
        self.assertTrue(blocked['needs_clean_session'])
        self.assertFalse(blocked['turn_submitted'])
        self.assertEqual(self.chats.open('5123456')['turns'], before['turns'])
        for version, confirmed in [(before['context_version'], False), ('stale-tab', True)]:
            with self.assertRaises(ValueError): self.chats.clean_session('5123456', version, confirmed)
        fresh = self.chats.clean_session('5123456', before['context_version'], True)
        self.assertFalse(fresh['has_session'])
        self.assertEqual(fresh['turns'], before['turns'])
        self.assertIn('first', self.chats.items['5123456']['requests'])
        self.assertEqual(len(self.chats.items['5123456']['archived_sessions']), 1)
        self.chats.execute('5123456', 'Ticket #5123456', self.runner, request_id='native',
            instruction_mode='native-test', source_revision='revision-a')
        self.assertIsNone(self.calls[-1][1], 'A clean draft must start a fresh native thread')
        session = self.chats.items['5123456']['session_id']
        restored = TicketChats(self.path)
        restored.execute('5123456', 'Continue', self.runner, request_id='native-followup',
            instruction_mode='native-test', source_revision='revision-a')
        self.assertEqual(self.calls[-1][1], session)
        changed = restored.execute('5123456', 'Continue', forbidden, request_id='changed',
            instruction_mode='native-test', source_revision='revision-b')
        self.assertTrue(changed['needs_clean_session'])
        self.assertEqual(restored.items['5123456']['session_id'], session)

    def test_running_session_cannot_be_cleaned(self):
        self.submit()
        self.chats.items['5123456']['running'] = True
        version = self.chats.open('5123456')['context_version']
        with self.assertRaises(ValueError): self.chats.clean_session('5123456', version, True)


if __name__ == '__main__':
    unittest.main()
