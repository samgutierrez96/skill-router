"""Provider-free coverage for operational XA routes and retained replies."""
import json
import sys
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from test_support import isolate_app_state
import taskflows


class TaskFlowTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_route_selection_and_existing_note_routing(self):
        self.assertEqual(server.search('agent verification for +15555550123')[0]['id'], 'agent-verification')
        self.assertEqual(server.search('agent called verified info post it')[0]['id'], 'xa-notes')
        self.assertEqual(server.search('merge accounts different emails')[0]['id'], 'xa-admin-account-merge')

    def test_explicit_operator_commands_outrank_incidental_words(self):
        cases = [
            ('Property access resolved. Post it.', 'xa-notes'),
            ('Customer offer property address. Post it!', 'xa-notes'),
            ('Mentioned ticket #5123456 during the call. Post it.', 'xa-notes'),
            ('Property access. Escalate to Eric Mangin.', 'xa-quick-slack'),
            ('Property access. Escalate to #support-hsa-escalations.', 'xa-quick-slack'),
            ('Find the existing thread for this property. Escalate to Eric.', 'xa-quick-slack'),
            ('API error. Escalate to engineering.', 'xa-quick-slack'),
            ('Post it. Escalate to Eric.', 'xa-quick-slack'),
            ('Do not escalate to Eric. Post it.', 'xa-notes'),
            ('customer wants to know where offer stands', 'xa-notes'),
            ('ticket 5123456', 'zendesk'),
            ('5123456', 'zendesk'),
        ]
        for query, route in cases:
            with self.subTest(query=query):
                self.assertEqual(server.search(query)[0]['id'], route)

    def test_access_call_auto_detect_uses_notes_contract_and_post_receipt(self):
        query = ('+1 202-555-0146\n123 Example Dr, Greensboro, NC 27410\n'
                 'A safehaven employee called to get access to the property. '
                 'After verifying info, I gave access. Post it.')
        self.assertEqual(server.search(query)[0]['id'], 'xa-notes')
        for report in ('An employee called about the property.',
                       'Received a call about property access.',
                       'Call from a technician about the customer property.'):
            with self.subTest(report=report):
                self.assertEqual(server.search(report)[0]['id'], 'xa-notes')
        self.assertEqual(server.search('Customer called about ticket #5123456')[0]['id'], 'zendesk')
        self.assertEqual(server.search('Agent called about property access, escalated to HSA')[0]['id'], 'xa-quick-slack')
        self.assertEqual(server.search('Customer called to merge accounts different emails')[0]['id'], 'xa-admin-account-merge')
        note = ("```\nProperty Address: 123 Example Dr, Greensboro, NC 27410\n\n"
                "Reason for Call: Employee requested property access.\n\n"
                "Customer Concerns: Needed access.\n\n"
                "Solution Offered: Verified information and provided access.\n\n"
                "Follow Up Link: https://opshub.apps.opendoor.com/properties/synthetic-property\n```")
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        with patch.object(server, 'run_project', return_value={
                'status':'finished', 'result':note + '\nPOSTED: synthetic-note LINK: https://opshub.apps.opendoor.com/customers/synthetic-customer',
                'thread_id':'synthetic-session'}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', '/api/run', json.dumps({'query':query, 'workflow_route':'auto',
                'request_id':'synthetic-access-call'}), {'Content-Type':'application/json', 'Accept':'application/x-ndjson'})
            response = conn.getresponse()
            events = [json.loads(line) for line in response.read().decode().splitlines()]
            conn.close()
            self.assertEqual(response.status, 200)
            routes = [event['route'] for event in events if event.get('route')]
            self.assertTrue(routes)
            self.assertEqual(set(routes), {'xa-notes'})
            data = next(event['data'] for event in events if event['type'] == 'result')
            self.assertEqual(data['route'], 'xa-notes')
            self.assertEqual(data['status'], 'finished')
            self.assertEqual(data['post_status'], 'posted')
            self.assertIn('Property Address:', data['result'])
            self.assertEqual(run.call_count, 1, 'Presentation must never replay a post')
            self.assertEqual(run.call_args.args[1], server.workflow_workspace('xa-notes'))
            self.assertEqual(server._ticket_chats.list(), [])

    def test_http_commands_override_stale_mode_and_preserve_escalation_context(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        for query, route in [
            ('Customer property offer. Post it.', 'xa-notes'),
            ('Find the already-posted thread. Escalate to #support-hsa-escalations.', 'xa-quick-slack'),
            ('Property issue. Escalate to Eric Mangin.', 'xa-quick-slack'),
        ]:
            with self.subTest(query=query), patch.object(server, 'execute_with_codex', return_value={
                    'status':'needs_input', 'needs_input':True, 'result':'Synthetic pending question'}) as run:
                conn = HTTPConnection('127.0.0.1', httpd.server_port)
                conn.request('POST', '/api/run', json.dumps({'query':query, 'workflow_route':'zendesk',
                    'request_id':'command-' + route + str(len(query))}), {'Content-Type':'application/json'})
                response = conn.getresponse(); data = json.loads(response.read()); conn.close()
                self.assertEqual(response.status, 200)
                self.assertEqual(data['route'], route)
                self.assertEqual(run.call_args.args[1], route)
                self.assertEqual(run.call_args.kwargs['query'], query)

    def test_retained_session_dedup_and_no_lost_session_replay(self):
        flows = taskflows.Sessions()
        calls = []
        def runner(query, session):
            calls.append((query, session))
            return {'status':'finished', 'result':'Which primary email?', 'session_id':'native-session'}
        result = flows.execute('xa-admin-account-merge', 'original call', runner, request_id='first')
        again = flows.execute('xa-admin-account-merge', 'original call', runner, request_id='first')
        self.assertEqual(result, again)
        self.assertEqual(len(calls), 1)
        handle = result['task_workflow_id']
        flows.execute('xa-admin-account-merge', 'keep primary@example.test', runner, request_id='reply', workflow_id=handle)
        self.assertEqual(calls[-1][1], 'native-session')
        self.assertEqual(flows.route(handle), 'xa-admin-account-merge')
        rejected = flows.execute('agent-verification', 'wrong route', runner, request_id='wrong', workflow_id=handle)
        self.assertEqual(rejected['status'], 'error')
        flows.items[handle]['created'] = 0
        self.assertEqual(flows.route(handle), 'xa-admin-account-merge')
        resumed = flows.execute('xa-admin-account-merge', 'reply', runner, request_id='next-shift', workflow_id=handle)
        self.assertEqual(resumed['status'], 'finished')
        self.assertEqual(calls[-1][1], 'native-session')
        self.assertEqual(len(calls), 3)

    def test_busy_and_error_do_not_start_second_action(self):
        flows = taskflows.Sessions()
        started, release = threading.Event(), threading.Event()
        def runner(query, session):
            started.set(); release.wait(2)
            return {'status':'timeout', 'message':'Outcome unconfirmed', 'session_id':'retained'}
        thread = threading.Thread(target=lambda: flows.execute('agent-verification', 'verify', runner, request_id='busy'))
        thread.start(); self.assertTrue(started.wait(1))
        result = flows.execute('agent-verification', 'verify', runner, request_id='busy')
        self.assertEqual(result['status'], 'error')
        release.set(); thread.join()
        result = flows.execute('agent-verification', 'verify', runner, request_id='busy')
        self.assertEqual(result['status'], 'timeout')

    def test_imperative_requests_survive_retained_notes_and_merge(self):
        question = 'Not posted. Please provide the verified caller email.'
        for route in ('xa-notes', 'xa-admin-account-merge', 'agent-verification'):
            with self.subTest(route=route), patch.object(server, '_task_workflows', taskflows.Sessions()), patch.object(server, 'run_project', return_value={
                'status':'finished','result':question,'thread_id':'retained-imperative'}) as run:
                result = server.execute_with_codex('unused',route,query='original request',request_id='imperative')
                self.assertTrue(result['needs_input'])
                self.assertEqual(result['input_question'],question)
                server.execute_with_codex('unused',route,query='caller@example.invalid',request_id='answer',task_workflow_id=result['task_workflow_id'])
                self.assertEqual(run.call_args.kwargs['resume_thread'],'retained-imperative')

    def test_native_runs_load_full_current_source_without_business_overlay(self):
        for route in taskflows.ROUTES:
            with patch.object(server, '_task_workflows', taskflows.Sessions()), patch.object(server, 'run_project', return_value={'status':'finished','result':'Question or outcome','thread_id':'native'}) as run:
                result = server.execute_with_codex('unused', route, query='original request', request_id='new')
                args, kwargs = run.call_args
                source = next(x for x in server.load_registry() if x['id']==route)['source']
                self.assertEqual(args[2], server.resolve_source(source))
                self.assertTrue(kwargs['preload_source'])
                self.assertTrue(kwargs['retain_session'])
                self.assertEqual(kwargs['timeout'],taskflows.WORKFLOW_TIMEOUT_SECONDS)
                # Every retained operational route pins effort explicitly. Leaving it
                # to the global default let the tool-heaviest route inherit "high".
                self.assertEqual(kwargs['reasoning_effort'],'low')
                self.assertIsNone(kwargs['resume_thread'])
                self.assertIn('task_workflow_id', result)
                server.execute_with_codex('unused', route, query='answer', request_id='answer', task_workflow_id=result['task_workflow_id'])
                self.assertEqual(run.call_args.kwargs['resume_thread'], 'native')

    def test_xa_note_duplicate_question_resumes_original_post(self):
        note = "```\nProperty Address: N/A\n\nReason for Call: Caller requested help.\n\nCustomer Concerns: Duplicate account.\n\nSolution Offered: Completed the verified request.\n\nFollow Up Link: N/A\n```"
        replies = [
            {"status":"finished", "result":'Which primary email should remain?\nROUTER_INPUT: {"question":"Which primary email should remain?"}', "thread_id":"original-note-session"},
            {"status":"finished", "result":note + "\nPOSTED: synthetic-note-id LINK: https://opshub.apps.opendoor.com/customers/synthetic-caller", "thread_id":"original-note-session"},
        ]
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with patch.object(server,'_task_workflows',taskflows.Sessions()), patch.object(server,'run_project',side_effect=replies) as run:
                def request(payload):
                    conn=HTTPConnection('127.0.0.1',httpd.server_port)
                    conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                    response=conn.getresponse(); data=json.loads(response.read()); conn.close()
                    self.assertEqual(response.status,200)
                    return data
                pending=request({'query':'seller called post it +15555550123','workflow_route':'xa-notes','request_id':'note-start'})
                self.assertEqual(pending['status'],'finished')
                self.assertTrue(pending['needs_input'])
                self.assertEqual(pending['input_question'],'Which primary email should remain?')
                self.assertNotIn('ROUTER_INPUT',pending['result'])
                self.assertIsNone(pending.get('post_status'))
                self.assertTrue(run.call_args.kwargs['project_native'])
                self.assertNotIn('post', run.call_args.kwargs)
                self.assertNotIn('adapter_context', run.call_args.kwargs)
                complete=request({'query':'keep primary@example.test','task_workflow_id':pending['task_workflow_id'],'request_id':'note-answer'})
                self.assertEqual(complete['route'],'xa-notes')
                self.assertEqual(complete['post_status'],'posted')
                self.assertEqual(run.call_args.kwargs['resume_thread'],'original-note-session')
                self.assertEqual(run.call_count,2)
        finally:
            httpd.shutdown(); httpd.server_close()

    def test_http_manual_routes_and_retained_reply(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with patch.object(server,'_task_workflows',taskflows.Sessions()), patch.object(server,'run_project',return_value={'status':'finished','result':'Which email should remain?','thread_id':'native'}) as run:
                def request(payload):
                    conn=HTTPConnection('127.0.0.1',httpd.server_port)
                    conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                    response=conn.getresponse(); data=json.loads(response.read()); conn.close()
                    self.assertEqual(response.status,200)
                    return data
                for route in taskflows.ROUTES:
                    result=request({'query':'synthetic caller','workflow_route':route,'request_id':route})
                    self.assertEqual(result['route'],route)
                    reply=request({'query':'primary@example.test','workflow_route':'auto','task_workflow_id':result['task_workflow_id'],'request_id':route+'-reply'})
                    self.assertEqual(reply['route'],route)
                    self.assertEqual(run.call_args.kwargs['resume_thread'],'native')
        finally:
            httpd.shutdown(); httpd.server_close()


if __name__=='__main__': unittest.main()
