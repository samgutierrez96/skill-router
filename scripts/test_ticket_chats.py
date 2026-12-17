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
from ticket_chats import TicketChats, ticket_number, reply_check_query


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

    def test_review_incoming_deduplicates_current_draft_but_allows_next_message(self):
        calls=[]
        def draft(text, session):
            calls.append(text)
            return {'status':'finished','reply_check':True,'reply_check_draft':True,
                'result':'```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```'}
        def execute(incoming, request):
            return self.chats.execute('5123456',reply_check_query('5123456'),draft,request_id=request,
                reply_check=True,metadata={'review_incoming_id':incoming},
                instruction_mode='native-test',source_revision='revision-a',
                review_snapshot={'ticket_id':'5123456','incoming_id':incoming,'requester_id':42,
                    'latest_customer_message':{'id':incoming,'author_id':42},'checked_at':time.time(),
                    'draft_reuse_eligible':True,'evidence_fingerprint':f'{incoming:064x}'})
        first=execute(70,'incoming-70')
        self.assertEqual(first['ticket_chat']['turns'][-1]['incoming_id'],70)
        reused=execute(70,'another-tab-70')
        self.assertTrue(reused['draft_reused'])
        self.assertFalse(reused['turn_submitted'])
        self.assertEqual(len(calls),1)
        self.assertEqual(len(reused['ticket_chat']['turns']),2)
        newer=execute(71,'incoming-71')
        self.assertEqual(len(calls),2)
        self.assertEqual(newer['ticket_chat']['turns'][-1]['incoming_id'],71)
        restored=TicketChats(self.path)
        no_call=lambda *_:self.fail('A restored matching draft must not call the agent')
        result=restored.execute('5123456',reply_check_query('5123456'),no_call,request_id='reload-71',
            reply_check=True,metadata={'review_incoming_id':71},
            instruction_mode='native-test',source_revision='revision-a',
            review_snapshot={'ticket_id':'5123456','incoming_id':71,'requester_id':42,
                'latest_customer_message':{'id':71,'author_id':42},'checked_at':time.time(),
                'draft_reuse_eligible':True,'evidence_fingerprint':f'{71:064x}'})
        self.assertTrue(result['draft_reused'])
        self.assertEqual(result['ticket_chat']['turns'][-1]['incoming_id'],71)

    def submit(self, number='5123456', text='Draft the reply', request='first'):
        return self.chats.execute(number, text, self.runner, request_id=request)

    def retain_session(self, number='5123456', revision='revision-a'):
        self.chats.open(number)
        self.chats.items[number].update(session_id='session-' + number,
                                        instruction_mode=server.PROJECT_NATIVE_MODE,
                                        source_revision=revision)
        self.chats._save()

    def test_inbox_discovery_is_durable_idempotent_and_never_drafts(self):
        rows = [{'ticket_id':'5123456', 'status':'open', 'subject':'Synthetic inbox question',
                 'created_at':'2026-11-19T20:00:00Z'}]
        self.chats.remember_inbox(rows + [{'ticket_id':'5123457', 'status':'solved'}])
        chat = self.chats.open('5123456')
        self.assertEqual(chat['turns'], [])
        self.assertFalse(chat['has_session'])
        self.assertFalse(chat['running'])
        self.assertEqual(chat['inbox_summary']['created_at'], rows[0]['created_at'])
        self.assertEqual(len(self.chats.list()), 1)
        before = self.path.read_bytes()
        self.chats.remember_inbox(rows)
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(TicketChats(self.path).open('5123456'), chat)
        self.assertEqual(self.calls, [])

    def test_inbox_metadata_preserves_drafts_versions_and_deleted_history(self):
        import chat_history
        self.submit()
        self.chats.items['5123456']['ticket_review'] = {'ticket_id':'5123456', 'checked_at':100}
        before = self.chats.open('5123456')
        history = chat_history.ChatHistory(self.path.with_name('history.json'))
        history.delete_conversation('ticket:5123456', self.chats.list())
        self.chats.remember_inbox([{'ticket_id':'5123456', 'status':'open', 'subject':'Updated subject'}])
        after = self.chats.open('5123456')
        for field in ('turns', 'context_version', 'updated', 'ticket_review', 'has_session'):
            self.assertEqual(after[field], before[field])
        self.assertFalse(history.visible_ticket(self.chats.list()[0]))
        self.assertEqual(len(self.calls), 1)

    def test_inbox_invalid_batch_does_not_partially_save(self):
        with self.assertRaises(ValueError):
            self.chats.remember_inbox([{'ticket_id':'5123456', 'status':'open'},
                                       {'ticket_id':'bad-id', 'status':'open'}])
        self.assertEqual(self.chats.list(), [])

    def test_production_ticket_prompt_keeps_exact_index_and_loads_playbook_on_demand(self):
        import codex_runner
        from types import SimpleNamespace
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        source = server.resolve_source(item['source'])
        entry = source.with_name('FAST-INDEX.md')
        outcome = {'stdout': '\n'.join(json.dumps(e) for e in [
            {'type':'item.completed','item':{'type':'agent_message','text':'```\nReply\n```\n\n```\nInternal note\n```'}},
            {'type':'turn.completed'}]), 'thread_id':'test-only', 'turn_submitted':True}
        chats = SimpleNamespace(open=lambda number: {'has_session':False},
                                execute=lambda number, text, runner, **kw: runner(text, None))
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

    def test_retained_session_followups_share_the_instruction_lease(self):
        """A saved conversation is a parallel reader, not a global writer.

        Holding the exclusive instruction lease for a whole retained follow-up
        serialized every other ticket behind it; one measured read-only reply
        check waited about 167 seconds for the writer to release.
        """
        gate = server.InstructionGate()
        both_started, release = threading.Event(), threading.Event()
        entered, writers, results = [], [], []
        guard = threading.Lock()
        for number in ('5123456', '5123457'):
            self.retain_session(number)
        def native(query, workspace, source, **kwargs):
            with guard:
                entered.append(kwargs['runtime_scope'])
                writers.append(gate.writer)
                if len(entered) == 2: both_started.set()
            release.wait(4)
            return {'status':'finished', 'result':'```\nReply\n```\n\n```\nNote\n```',
                    'thread_id':kwargs['resume_thread']}
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, '_zendesk_instruction_gate', gate), \
             patch.object(server, 'project_revision', return_value='revision-a'), \
             patch.object(server, 'run_project', side_effect=native) as run:
            workers = [threading.Thread(target=lambda n=n: results.append(
                server.execute_ticket_chat(f'Ticket #{n}', n, f'retained-{n}')))
                for n in ('5123456', '5123457')]
            for worker in workers: worker.start()
            try:
                self.assertTrue(both_started.wait(4),
                                'Retained follow-up drafts must not serialize on the instruction lease')
                self.assertEqual(len(set(entered)), 2)
            finally:
                release.set()
                for worker in workers: worker.join(5)
        self.assertEqual([r['status'] for r in results], ['finished', 'finished'])
        self.assertEqual(writers, [False, False], 'Only an instruction save takes the writer lease')
        self.assertEqual(run.call_count, 2, 'One initial submission per ticket; no retry')

    def test_instruction_save_requests_keep_the_exclusive_lease(self):
        gate = server.InstructionGate()
        seen = []
        self.retain_session('5123456')
        def native(query, workspace, source, **kwargs):
            seen.append((gate.writer, gate.readers))
            return {'status':'finished', 'result':'```\nReply\n```\n\n```\nNote\n```',
                    'thread_id':kwargs['resume_thread']}
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, '_zendesk_instruction_gate', gate), \
             patch.object(server, 'project_revision', return_value='revision-a'), \
             patch.object(server, 'run_project', side_effect=native):
            result = server.execute_ticket_chat('Correct & remember: keep greetings short',
                '5123456', 'instruction-save', correction_requested=True)
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(seen, [(True, 0)], 'An instruction save still owns the exclusive lease')

    def test_queued_drafts_select_revision_after_source_save_without_retry(self):
        gate = server.InstructionGate()
        queued = [threading.Event(), threading.Event()]
        revision = ['before-save']
        results = []
        def native(query, workspace, source, **kwargs):
            self.assertEqual(revision[0], 'after-save')
            self.assertGreater(gate.readers, 0)
            self.assertFalse(gate.writer)
            return {'status':'finished', 'result':'```\nReply\n```\n\n```\nNote\n```',
                    'thread_id':kwargs['runtime_scope']}
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, '_zendesk_instruction_gate', gate), \
             patch.object(server, 'project_revision', side_effect=lambda *args: revision[0]) as revisions, \
             patch.object(server, 'run_project', side_effect=native) as run:
            with gate.access(True):
                workers = [threading.Thread(target=lambda i=i: results.append(server.execute_ticket_chat(
                    f'Ticket #{5123456+i}', str(5123456+i), f'queued-{i}',
                    lambda event: queued[i].set()))) for i in range(2)]
                for worker in workers: worker.start()
                self.assertTrue(all(event.wait(2) for event in queued))
                self.assertFalse(run.called)
                self.assertFalse(revisions.called, 'Do not select a stale revision before the save completes')
                revision[0] = 'after-save'
            for worker in workers: worker.join(3)
            self.assertTrue(all(not worker.is_alive() for worker in workers))
            self.assertEqual(run.call_count, 2, 'Exactly one initial submission per ticket; no retry')
        self.assertEqual([r['status'] for r in results], ['finished', 'finished'])
        for number in ('5123456', '5123457'):
            self.assertEqual(self.chats.items[number]['source_revision'], 'after-save')

    def test_queued_reply_check_uses_new_revision_but_stale_actions_stay_blocked(self):
        self.chats.execute('5123456', 'Ticket #5123456', self.runner, request_id='original',
            instruction_mode=server.PROJECT_NATIVE_MODE, source_revision='before-save')
        gate = server.InstructionGate()
        queued = threading.Event()
        results = []
        revision = ['before-save']
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, '_zendesk_instruction_gate', gate), \
             patch.object(server, 'project_revision', side_effect=lambda *args: revision[0]), \
             patch.object(server, 'run_project', return_value={'status':'finished',
                 'result':'```\nReply\n```\n\n```\nNote\n```', 'thread_id':'new-check'}) as run:
            with gate.access(True):
                worker = threading.Thread(target=lambda: results.append(server.execute_ticket_chat(
                    reply_check_query('5123456'), '5123456', 'queued-check', lambda _:queued.set())))
                worker.start()
                self.assertTrue(queued.wait(2))
                revision[0] = 'after-save'
            worker.join(3)
            self.assertFalse(worker.is_alive())
            self.assertTrue(results[0]['reply_check_draft'])
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertIn('Synthetic reply', run.call_args.args[0])
            blocked = server.execute_ticket_chat('Send it', '5123456', 'still-blocked')
            self.assertTrue(blocked['needs_clean_session'])
            self.assertEqual(run.call_count, 1)
        item = self.chats.items['5123456']
        self.assertEqual(item['source_revision'], 'before-save')
        self.assertEqual(item['session_id'], 'session-1')
        self.assertIn('drafts-v4:project-native-v1:after-save', item['reply_check_sessions'])

    def test_cancelled_instruction_wait_does_not_submit_or_create_turns(self):
        cancelled = threading.Event()
        cancelled.set()
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server.request_context, 'cancel_event', cancelled, create=True), \
             patch.object(server, 'run_project') as run:
            result = server.execute_ticket_chat('Ticket #5123456', '5123456', 'cancelled')
        self.assertEqual(result['status'], 'cancelled')
        self.assertFalse(result['turn_submitted'])
        self.assertFalse(run.called)
        self.assertEqual(self.chats.items['5123456']['turns'], [])

    def test_external_source_change_still_blocks_before_native_submission(self):
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', side_effect=['v1', 'external-edit']), \
             patch.object(server, 'run_project') as run:
            result = server.execute_ticket_chat('Ticket #5123456', '5123456', 'external-change')
        self.assertTrue(result['needs_clean_session'])
        self.assertFalse(result['turn_submitted'])
        self.assertFalse(run.called)

    def test_followup_after_unsubmitted_request_keeps_ticket_and_history(self):
        def blocked(*args):
            return {'status':'needs_input', 'needs_clean_session':True,
                    'turn_submitted':False, 'message':'Instructions changed.'}
        self.chats.execute('5123456', 'Ticket #5123456', blocked, request_id='blocked')
        result = self.chats.execute('5123456', '??', self.runner, request_id='followup')
        prompt, session = self.calls[-1]
        self.assertIn('Selected Zendesk ticket: #5123456', prompt)
        self.assertIn('Instructions changed.', prompt)
        self.assertIn('do not replay historical requests or actions', prompt)
        self.assertTrue(prompt.endswith(json.dumps('??')))
        self.assertIsNone(session)
        self.assertEqual(result['ticket_chat']['turns'][-2]['text'], '??')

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
        self.assertIn('Open the saved draft without starting another request', blocked['message'])
        self.assertNotIn('Start a clean draft', blocked['message'])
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

    def test_ticket_research_timeout_is_bounded_and_never_retried(self):
        query = reply_check_query('5123456')
        failure = {'status':'timeout', 'message':'Synthetic execution deadline.',
            'thread_id':'interrupted-thread', 'turn_submitted':True, 'recovery_required':True}
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', return_value='current-revision'), \
             patch.object(server, 'run_project', return_value=failure) as native:
            result = server.execute_ticket_chat(query, '5123456', 'deadline')
            self.assertEqual(native.call_count, 1)
            self.assertEqual(native.call_args.kwargs['timeout'], 600)
            self.assertEqual(native.call_args.kwargs['runtime_scope'], 'zendesk:5123456:reply-check')
            self.assertEqual(native.call_args.kwargs['reasoning_effort'], 'medium')
            self.assertEqual(result['status'], 'timeout')
            self.assertTrue(result['recovery_required'])
            self.assertFalse(result.get('reply_check_draft', False))
            saved = self.chats.path.read_bytes()
            repeated = server.execute_ticket_chat(query, '5123456', 'deadline')
            self.assertEqual(repeated['status'], 'timeout')
            self.assertEqual(native.call_count, 1, 'A timeout cannot automatically start another turn')
            self.assertEqual(self.chats.path.read_bytes(), saved)
            server.execute_with_codex('Synthetic ticket research.', 'zendesk')
            self.assertNotIn('reasoning_effort', native.call_args.kwargs,
                'Do not lower unrelated/action-capable native runs')
            self.assertEqual(native.call_args.kwargs.get('timeout', 240), 240,
                'The standalone/action-capable entry retains its generic budget')

    def test_running_session_cannot_be_cleaned(self):
        self.submit()
        self.chats.items['5123456']['running'] = True
        version = self.chats.open('5123456')['context_version']
        with self.assertRaises(ValueError): self.chats.clean_session('5123456', version, True)

    def test_browser_trial_manual_only_and_bound_evidence(self):
        number = '5123456'
        query = reply_check_query(number)
        payload = dict(ticket_id=number, workflow_route='zendesk', request_id='synthetic',
                       zendesk_review_id='fixture', query=query, browser_trial='gumloop')
        self.assertTrue(server.gumloop_check(payload))
        self.assertFalse(server.gumloop_check({'query':'Gumloop trial'}))
        for change in [dict(query='Send it'), dict(ticket_id='5123457'), dict(automatic_incoming_id=1),
                       dict(workflow_route='xa-notes'), dict(browser_trial='other'),dict(zendesk_review_id=None),
                       dict(ticket_correction=True),dict(workflow_id='other')]:
            with self.assertRaises(ValueError):
                server.gumloop_check({**payload,**change})
        message = dict(id=10,author_id=9,body='Synthetic question',truncated=False)
        packet = dict(ticket_id=number,requester_id=9,incoming_id=10,latest_customer_message=message,
                      draft_allowed=True,read_only=True,comments=[message],omitted_comments=0,
                      evidence_fingerprint='a'*64,draft_reuse_eligible=True,checked_at=time.time())
        def draft(prompt,*args,**kw):
            return dict(status='finished',result='```\nReply\n```\n\n```\nNote\n```',
                        thread_id='trial' if kw.get('gumloop_ticket') else 'ordinary',turn_submitted=True)
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server.zendesk_review.snapshots,'get',return_value=packet), \
             patch.object(server,'run_project',side_effect=draft) as native:
            trial = server.execute_ticket_chat(query,number,'trial',review_id='fixture',gumloop=True)
            self.assertTrue(trial['reply_check_draft'])
            first = native.call_args
            self.assertEqual(first.kwargs['gumloop_ticket'], number)
            self.assertIn('Operator browser selection: Gumloop trial',first.args[0])
            server.execute_ticket_chat(query,number,'trial',review_id='fixture',gumloop=True)
            self.assertEqual(native.call_count,1)
            server.execute_ticket_chat(query,number,'ordinary',review_id='fixture')
            second = native.call_args
            self.assertEqual(native.call_count,2)
            self.assertIsNone(second.kwargs['resume_thread'])
            self.assertNotIn('gumloop_ticket',second.kwargs)
            self.assertNotIn('Operator browser selection:',second.args[0])
            for key in ('reasoning_effort','project_native','timeout','ready_mcp','runtime_scope'):
                self.assertEqual(first.kwargs[key],second.kwargs[key])
            for request in (first,second):
                self.assertIn('"server_read_receipt"',request.args[0])
                self.assertIn('Synthetic question',request.args[0])

    def test_reply_checks_use_separate_current_sessions_and_preserve_stale_draft(self):
        self.submit()
        original = dict(self.chats.items['5123456'])
        self.chats.items['5123456']['reply_check_sessions'] = {'project-native-v1:current-revision':'old-no-drafts-thread'}
        query = reply_check_query('5123456')
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', return_value='current-revision'), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':'```\nLatest customer reply\n```\n\n```\nLatest internal note\n```', 'thread_id':'check-thread'}) as native:
            first = server.execute_ticket_chat(query, '5123456', 'read-one')
            self.assertEqual(first['status'], 'finished')
            self.assertTrue(first['reply_check'])
            self.assertTrue(first['reply_check_draft'])
            self.assertIn('Draft the customer reply and internal note for the latest activity.', query)
            self.assertNotIn('do not draft', query)
            self.assertIn('do not send, post, update records, or repeat previous actions', query)
            prompt = native.call_args.args[0]
            self.assertIn(json.dumps(query), prompt)
            self.assertIn('Synthetic reply', prompt)
            self.assertIn('conversation evidence', prompt)
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertEqual(native.call_args.kwargs['runtime_scope'], 'zendesk:5123456:reply-check')
            self.assertTrue(native.call_args.kwargs['project_native'])
            self.assertEqual(native.call_args.kwargs['timeout'], 600)
            server.execute_ticket_chat(query, '5123456', 'read-one')
            self.assertEqual(native.call_count, 1, 'Duplicate check requests must not spend another turn')
            self.chats = TicketChats(self.path)
            server._ticket_chats = self.chats
            server.execute_ticket_chat(query, '5123456', 'read-two')
            self.assertEqual(native.call_args.kwargs['resume_thread'], 'check-thread')
            self.assertEqual(native.call_args.kwargs['reasoning_effort'], 'medium',
                'Retained draft-only threads must not revert to the global high default')
            self.assertEqual(native.call_args.kwargs['timeout'], 600)
            with patch.object(server, 'project_revision', return_value='newer-revision'):
                server.execute_ticket_chat(query, '5123456', 'read-three')
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            calls = native.call_count
            blocked = server.execute_ticket_chat('Send it', '5123456', 'send-blocked')
            self.assertTrue(blocked['needs_clean_session'])
            self.assertEqual(native.call_count, calls, 'Checks cannot unlock a stale action session')
        current = self.chats.items['5123456']
        for field in ['session_id', 'instruction_mode', 'source_revision', 'interrupted']:
            self.assertEqual(current.get(field), original.get(field))
        self.assertEqual(current['turns'][1]['text'], 'Synthetic reply')
        self.assertTrue(current['turns'][-1]['reply_check'])
        self.assertTrue(current['turns'][-1]['reply_check_draft'])
        self.assertEqual(len(current['reply_check_sessions']), 3)
        self.assertEqual(current['reply_check_sessions']['project-native-v1:current-revision'], 'old-no-drafts-thread')
        with self.assertRaises(ValueError):
            self.chats.execute('5123456', 'Send it', self.runner, request_id='forged', reply_check=True)

    def test_reply_check_requires_both_new_draft_boxes(self):
        self.submit()
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':'There is only a thumbs-up reaction.', 'thread_id':'summary-only'}):
            result = server.execute_ticket_chat(reply_check_query('5123456'), '5123456', 'summary-only')
        self.assertEqual(result['status'], 'contract_error')
        self.assertFalse(result['reply_check_draft'])
        self.assertIn('both the customer reply and internal note', result['message'])
        self.assertFalse(self.chats.items['5123456']['turns'][-1]['reply_check_draft'])

    def test_draft_edit_keeps_operator_context_across_revisions_and_restart(self):
        self.submit(text='Ticket #5123456. I already verified the requester information.')
        original = dict(self.chats.items['5123456'])
        self.submit(number='5123457', text='UNRELATED TICKET FACTS', request='other')
        query = 'Revise the customer reply and internal note using my correction. Draft only—do not send or post'
        answer = '```\nRevised reply\n```\n\n```\nRevised note\n```'
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', return_value='current-revision'), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':answer, 'thread_id':'edit-thread'}) as native:
            result = server.execute_ticket_chat(query, '5123456', 'edit-one')
            self.assertEqual(result['status'], 'finished')
            self.assertTrue(result['draft_edit'])
            prompt = native.call_args.args[0]
            self.assertIn('I already verified the requester information.', prompt)
            self.assertIn('Synthetic reply', prompt)
            self.assertIn(json.dumps(query, ensure_ascii=False), prompt)
            self.assertIn('not a request to check for new replies', prompt)
            self.assertIn('do not send, post, update records, save instructions, or replay actions', prompt)
            self.assertNotIn('UNRELATED TICKET', prompt)
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertEqual(native.call_args.kwargs['runtime_scope'], 'zendesk:5123456:draft-edit')
            self.assertEqual(native.call_args.kwargs['reasoning_effort'], 'medium')
            self.assertEqual(native.call_args.kwargs['timeout'], 600)
            server.execute_ticket_chat(query, '5123456', 'edit-one')
            self.assertEqual(native.call_count, 1)
            restored = TicketChats(self.path)
            server._ticket_chats = restored
            server.execute_ticket_chat('Add the other topic too.', '5123456', 'edit-two')
            self.assertEqual(native.call_args.kwargs['resume_thread'], 'edit-thread')
            self.assertNotIn('Revised reply', native.call_args.args[0], 'Do not resend an answer already in this same model thread')
            self.assertIn('New saved ticket turns', native.call_args.args[0])
            with patch.object(server, 'project_revision', return_value='newer-revision'):
                server.execute_ticket_chat('Revise the email reply.', '5123456', 'edit-three')
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertIn('I already verified the requester information.', native.call_args.args[0])
            count = native.call_count
            blocked = server.execute_ticket_chat('Send it', '5123456', 'send-blocked')
            self.assertTrue(blocked['needs_clean_session'])
            self.assertEqual(native.call_count, count)
        for key in ('session_id', 'instruction_mode', 'source_revision', 'interrupted'):
            self.assertEqual(restored.items['5123456'].get(key), original.get(key))
        self.assertEqual(restored.items['5123456']['requests']['edit-one']['query'], query)

    def test_natural_note_requests_bypass_stale_action_gate_without_reset_or_replay(self):
        self.submit(text='Ticket #5123456. Synthetic existing context.')
        item = self.chats.items['5123456']
        item.update(instruction_mode='legacy', source_revision='old')
        item['turns'][-1]['text'] = '```\nKeep this customer reply exactly.\n```\n\n```\nOld internal note.\n```'
        original_session = item['session_id']
        query = 'Give me an internal note saying I filed the ticket with pricing.'
        answer = 'Internal note\n```\nFiled the Pricing ticket for review.\n```'
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', return_value='current'), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':answer, 'thread_id':'note-edit-thread'}) as native:
            for i, request in enumerate((query, 'Write an internal note saying I submitted the request.', query)):
                result = server.execute_ticket_chat(request, '5123456', f'natural-note-{i}')
                self.assertEqual(result['status'], 'finished', result)
                self.assertTrue(result['draft_edit_draft'])
                self.assertTrue(result['internal_note_only'])
                self.assertTrue(result['customer_reply_preserved'])
                self.assertEqual(result['result'], '```\nKeep this customer reply exactly.\n```\n\n```\nFiled the Pricing ticket for review.\n```')
                self.assertNotIn('needs_clean_session', result)
                prompt = native.call_args.args[0]
                self.assertIn(json.dumps(request), prompt)
                self.assertIn('do not send, post, update records, save instructions, or replay actions', prompt)
                self.assertEqual(native.call_args.kwargs['resume_thread'], None if i == 0 else 'note-edit-thread')
            server.execute_ticket_chat(query, '5123456', 'natural-note-2')
            self.assertEqual(native.call_count, 3, 'The same request ID never runs twice')
            for action in ('Post the internal note.', 'Give me an internal note and post it.'):
                blocked = server.execute_ticket_chat(action, '5123456', action)
                self.assertTrue(blocked['needs_clean_session'])
            self.assertEqual(native.call_count, 3, 'Actual posts still cannot resume stale sessions')
        self.assertEqual(item['session_id'], original_session)
        self.assertEqual(item['instruction_mode'], 'legacy')
        self.assertEqual(item['source_revision'], 'old')

    def test_operator_owned_closure_updates_only_note_and_persists_without_replay(self):
        from ticket_chats import latest_draft
        self.submit()
        item = self.chats.items['5123456']
        original = '```\n[No reply recommended.]\n```\n\n```\nPreference update remains pending.\n```'
        item['turns'][-1]['text'] = original
        item.update(instruction_mode='legacy', source_revision='old')
        original_session = item['session_id']
        query = 'The profile already reflects the requested preference so ill go and close this. redraft the internal note please'
        answer = '```\nVerified the requested preference is already recorded in Admin.\n```'
        with patch.object(server, '_ticket_chats', self.chats), \
             patch.object(server, 'project_revision', return_value='current'), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':answer, 'thread_id':'isolated-note'}) as native:
            result = server.execute_ticket_chat(query, '5123456', 'own-close-note')
            self.assertEqual(result['status'], 'finished')
            self.assertTrue(result['internal_note_only'])
            self.assertTrue(result['draft_edit_draft'])
            self.assertTrue(result['customer_reply_preserved'])
            self.assertIn('[No reply recommended.]', result['result'])
            self.assertIn('already recorded in Admin.', result['result'])
            self.assertNotIn('remains pending', result['result'])
            self.assertEqual(native.call_args.kwargs['runtime_scope'], 'zendesk:5123456:draft-edit')
            self.assertIn(json.dumps(query), native.call_args.args[0])
            self.assertIn('do not send, post, update records, save instructions, or replay actions', native.call_args.args[0])
            restored = TicketChats(self.path)
            self.assertEqual(latest_draft(restored.open('5123456')['turns'])['text'], result['result'])
            self.assertEqual(restored.items['5123456']['session_id'], original_session)
            server._ticket_chats = restored
            repeated = server.execute_ticket_chat(query, '5123456', 'own-close-note')
            self.assertEqual(repeated['result'], result['result'])
            for action in ('Close the ticket.', 'Redraft the internal note and close the ticket.'):
                blocked = server.execute_ticket_chat(action, '5123456', 'blocked-' + action)
                self.assertTrue(blocked['needs_clean_session'])
            self.assertEqual(native.call_count, 1, 'No replay, fresh read, closure, post or second generation')

    def test_reply_check_carries_prior_corrections_not_only_original_ticket(self):
        self.submit(text='Ticket #5123456')
        self.submit(text='The requester needs verification. Include their missing primary email.', request='correction')
        self.chats.execute('5123456', reply_check_query('5123456'), self.runner,
                           request_id='check-context', reply_check=True)
        self.assertIn('Include their missing primary email.', self.calls[-1][0])
        self.assertIn('Synthetic reply', self.calls[-1][0])
        self.assertIsNone(self.calls[-1][1])

    def test_context_checkpoint_sends_only_new_turns_and_fails_closed_on_changed_history(self):
        self.submit(text='Initial verified context. ' * 600)
        self.chats.execute('5123456', 'Add the first topic.', self.runner, request_id='edit-one',
                           draft_edit=True, instruction_mode='native', source_revision='v1')
        first_length = len(self.calls[-1][0])
        restored = TicketChats(self.path)
        restored.execute('5123456', 'Add the second topic.', self.runner, request_id='edit-two',
                         draft_edit=True, instruction_mode='native', source_revision='v1')
        self.assertLess(len(self.calls[-1][0]), first_length // 5)
        self.assertNotIn('Initial verified context.', self.calls[-1][0])
        # A different same-ticket session can add facts while the edit thread is idle.
        restored.execute('5123456', 'Intervening verified topic.', self.runner, request_id='other-session')
        restored.execute('5123456', 'Add the third topic.', self.runner, request_id='edit-three',
                         draft_edit=True, instruction_mode='native', source_revision='v1')
        self.assertIn('Intervening verified topic.', self.calls[-1][0])
        self.assertNotIn('Initial verified context.', self.calls[-1][0])
        restored.items['5123456']['turns'][0]['text'] = 'Corrected original evidence.'
        restored.execute('5123456', 'Add the fourth topic.', self.runner, request_id='edit-four',
                         draft_edit=True, instruction_mode='native', source_revision='v1')
        self.assertIn('Corrected original evidence.', self.calls[-1][0])
        self.assertIn('Saved ticket conversation', self.calls[-1][0])

    def test_isolated_edit_failure_preserves_original_session_and_draft(self):
        self.submit()
        original = self.chats.open('5123456')
        result = self.chats.execute('5123456', 'Add the missing topic.',
            lambda *_: {'status':'error', 'message':'Synthetic failure'},
            request_id='failed-edit', draft_edit=True, instruction_mode='new', source_revision='new')
        self.assertTrue(result['draft_edit'])
        self.assertFalse(self.chats.items['5123456']['interrupted'])
        self.assertEqual(self.chats.items['5123456']['session_id'], 'session-1')
        self.assertEqual(self.chats.open('5123456')['turns'][:2], original['turns'])

    def test_failed_reply_check_does_not_mark_original_draft_interrupted(self):
        self.submit()
        result = self.chats.execute('5123456', reply_check_query('5123456'),
            lambda *_: {'status':'error', 'message':'Ticket unavailable'}, request_id='check-failed',
            reply_check=True, instruction_mode='project-native-v1', source_revision='new')
        self.assertTrue(result['reply_check'])
        self.assertFalse(self.chats.items['5123456']['interrupted'])
        self.assertEqual(self.chats.items['5123456']['session_id'], 'session-1')


if __name__ == '__main__':
    unittest.main()
