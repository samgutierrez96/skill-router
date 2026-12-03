"""Local source failures are no-start results, not uncertain customer actions."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
import workflow_resume
from test_support import isolate_app_state


class SourcePreflightTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def execute(self, **kwargs):
        return server.execute_with_codex('', 'xa-quick-slack',
            query='+1 202-555-0142, 123 Example St. Seller called; escalate to Example Advisor.',
            request_id='synthetic-start', escalation_mode='send_and_post', **kwargs)

    def assert_blocked(self, result):
        self.assertEqual(result['status'], 'error')
        self.assertEqual(result['response_kind'], 'source_preflight')
        self.assertEqual(result['recovery_action'], 'source_check')
        self.assertIs(result['request_started'], False)
        self.assertIs(result['turn_submitted'], False)
        self.assertNotIn('workflow', result)
        self.assertNotIn('post_receipt', result)

    def test_conflict_hash_and_access_errors_never_dispatch_or_create_a_workflow(self):
        for exc in (ValueError('Conflicting active and canonical copies. Reconcile before saving: /synthetic/a and /synthetic/b'),
                    ValueError('Canonical inventory hash is stale. Reconcile before saving: /synthetic/b'),
                    OSError('Synthetic source unavailable'), KeyError('missing-owner')):
            before = copy.deepcopy(server._escalation_workflows.items)
            with self.subTest(error=type(exc).__name__), \
                    patch.object(server, 'workflow_source_revision', side_effect=exc), \
                    patch.object(server, 'run_owned_project') as run, \
                    patch.object(server._escalation_workflows, 'execute') as workflow:
                result = self.execute()
                self.assert_blocked(result)
                self.assertEqual(result['source_error'], str(exc))
                self.assertNotIn('workflow_id', result)
                run.assert_not_called(); workflow.assert_not_called()
                self.assertEqual(server._escalation_workflows.items, before)

    def test_final_source_check_and_retained_workflow_preserve_prior_outcomes(self):
        server._escalation_workflows.items['retained'] = {'synthetic_receipt':'untouched'}
        before = copy.deepcopy(server._escalation_workflows.items)
        for revisions in (['old', 'new'], ['old', ValueError('Synthetic source changed')]):
            with self.subTest(revisions=revisions), \
                    patch.object(server, 'workflow_source_revision', side_effect=revisions), \
                    patch.object(server, 'owning_source_catalog') as catalog, \
                    patch.object(server.escalation_completion, 'Completion'), \
                    patch.object(server._escalation_workflows, 'execute') as workflow:
                result = self.execute(workflow_id='retained', workflow_action='reply')
                self.assert_blocked(result)
                self.assertEqual(result['workflow_id'], 'retained')
                self.assertIn('earlier workflow outcomes are unchanged', result['message'])
                workflow.assert_not_called()
                self.assertEqual(server._escalation_workflows.items, before)

    def test_http_persists_no_start_evidence_without_model_or_customer_session(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True); worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda: (httpd.shutdown(), worker.join()))
        with patch.object(server, 'workflow_source_revision', side_effect=ValueError('Synthetic conflict')), \
                patch.object(server, 'run_owned_project') as run:
            conn = HTTPConnection(*httpd.server_address, timeout=5)
            try:
                conn.request('POST', '/api/run', json.dumps({'query':'Synthetic seller called; escalate to Example Advisor.',
                    'workflow_route':'xa-quick-slack', 'escalation_mode':'send_and_post',
                    'request_id':'blocked-start'}), {'Content-Type':'application/json'})
                response = conn.getresponse(); result = json.loads(response.read())
            finally:
                conn.close()
            self.assertEqual(response.status, 200)
            self.assert_blocked(result)
            saved = server._chat_history.items['blocked-start']
            self.assertIs(saved['data']['turn_submitted'], False)
            self.assertIsNone(saved['workflowId'])
            self.assertEqual(server._escalation_workflows.items, {})
            run.assert_not_called()

    def test_retained_source_failure_recovers_with_read_only_recheck_not_original_replay(self):
        flows = server._escalation_workflows
        original = flows.execute('Synthetic seller called; escalate to Example Advisor.', lambda *args: {
            'status':'finished', 'session_id':'original-session',
            'result':'Which synthetic contact?\n- Alex Example\n- Taylor Example'},
            requested='send_and_post', request_id='original', source_revision='old',
            provider_id='codex-' + server.PROJECT_NATIVE_MODE)
        handle = original['workflow_id']
        before = copy.deepcopy(flows.items)
        with patch.object(server, 'workflow_source_revision', side_effect=ValueError('Canonical inventory hash is stale.')), \
                patch.object(server, 'run_owned_project') as run:
            blocked = self.execute(workflow_id=handle, workflow_action='reply')
            self.assert_blocked(blocked)
            self.assertEqual(blocked['workflow_id'], handle)
            self.assertEqual(flows.items, before)
            run.assert_not_called()
        with patch.object(server, 'workflow_source_revision', return_value='updated'), \
                patch.object(server, 'run_owned_project', return_value={
                    'status':'finished', 'thread_id':'original-session',
                    'source_attachment_sha256':'verified-updated-source',
                    'result':'Which synthetic contact?\n- Alex Example\n- Taylor Example'}) as run:
            recovered = server.execute_with_codex('', 'xa-quick-slack',
                query='Recheck saved request without sending or posting.', workflow_id=handle,
                workflow_action='recheck', request_id='recovered')
        self.assertEqual(recovered['workflow_id'], handle)
        self.assertEqual(set(flows.items), {handle})
        self.assertEqual(run.call_count, 1)
        self.assertIn('This turn is read-only', run.call_args.args[0])
        self.assertIn('then stop', run.call_args.args[0])
        self.assertEqual(run.call_args.kwargs['resume_thread'], 'original-session')
        self.assertIs(run.call_args.kwargs['attach_source'], True)
        self.assertEqual(flows.items[handle]['source_revision'], 'updated')
        self.assertEqual(flows.items[handle]['mode'], 'send_and_post')
        self.assertEqual(recovered['workflow']['stage'], 'needs_input')
        self.assertNotIn('posted_note', recovered['workflow'])


class SourcePreflightRetryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        server._escalation_workflows._save()  # Existing, durable empty synthetic journal.
        self.history = server._chat_history
        self.query = '+1 202-555-0142\n123 Example St\nSeller called; escalate to Example Advisor. Draft only.'
        self.history.start('original', self.query, {'workflow_route':'xa-quick-slack','escalation_mode':'draft'})
        self.history.finish('original', {'status':'error','message':
            'Conflicting active and canonical copies. Reconcile before saving: /synthetic/active and /synthetic/canonical'})
        self.row = self.history.items['original']
        self.reference = {'request_id':'original','updated_at':self.row['updatedAt']}
        self.payload = {'query':'try again','request_id':'retry-one','workflow_route':'xa-quick-slack',
            'source_preflight_retry':self.reference}

    def prepare(self, payload=None):
        return workflow_resume.prepare_preflight_retry(self.history, server._escalation_workflows, payload or self.payload)

    def http(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker = threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        def post(payload):
            conn=HTTPConnection(*httpd.server_address,timeout=5)
            try:
                conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                response=conn.getresponse();return response.status,json.loads(response.read())
            finally:conn.close()
        return post

    def test_original_query_mode_and_identity_are_server_derived_without_writes(self):
        before = self.history.path.read_bytes()
        prepared = self.prepare()
        self.assertEqual(prepared['query'],self.query)
        self.assertEqual(prepared['escalation_mode'],'draft')
        self.assertEqual(prepared['chat_binding'],{'request_id':'original','original_workflow_id':'request:original'})
        self.assertFalse(prepared['new_chat'])
        for key in ('workflow_id','task_workflow_id','notes_chat_context','workflow_action','ticket_id'):
            self.assertNotIn(key,prepared)
        self.assertEqual(self.history.path.read_bytes(),before)
        self.assertEqual(server._escalation_workflows.items,{})

    def test_legacy_mode_is_not_taken_from_the_current_dropdown(self):
        self.row.pop('escalationMode')
        prepared = self.prepare()
        self.assertEqual(prepared['escalation_mode'],'draft')
        self.assertEqual(server.escalations.choose_mode(prepared['query'],prepared['escalation_mode']),'draft')
        self.row['query'] = self.query.replace(' Draft only.','')
        prepared = self.prepare()
        self.assertEqual(server.escalations.choose_mode(prepared['query'],prepared['escalation_mode']),'send_and_post')

    def test_rejects_stale_forged_expanded_and_cross_caller_payloads(self):
        before = copy.deepcopy(self.history.items)
        changes = ({'source_preflight_retry':{'request_id':'missing','updated_at':1}},
            {'source_preflight_retry':{**self.reference,'updated_at':self.row['updatedAt']+1}},
            {'workflow_route':'xa-notes'},{'escalation_mode':'send_and_post'}, {'workflow_id':'other'},
            {'new_chat':True},{'query':'try again for a different caller'}, {'query':'send and post it'},
            {'notes_chat_context':{'id':'other','call_id':'other'}},
            {'chat_binding':{'request_id':'other','original_workflow_id':'request:other'}})
        for change in changes:
            with self.subTest(change=change),self.assertRaises(ValueError):
                self.prepare({**self.payload,**change})
        self.assertEqual(self.history.items,before)

    def test_prose_or_no_receipt_alone_never_proves_a_retry_is_safe(self):
        original = copy.deepcopy(self.row)
        cases = ({'data':{'status':'error','message':'Nothing happened; try again.'}},
            {'data':{**original['data'],'result':'Model output'}},
            {'workflowId':'existing'}, {'workflowSwitch':{'request_id':'parent'}},
            {'ticketEscalation':{'ticket_id':'5123456'}},
            {'data':{**server.escalation_source_blocker('Synthetic'), 'post_receipt':{'note_id':'keep'}}},
            {'data':{**server.escalation_source_blocker('Synthetic'), 'turn_submitted':True}})
        for change in cases:
            self.row.clear();self.row.update(copy.deepcopy(original));self.row.update(change)
            with self.subTest(change=change),self.assertRaises(ValueError):self.prepare()
        self.row.clear();self.row.update(original)
        server._escalation_workflows.requests['original']={'created':1}
        with self.assertRaisesRegex(ValueError,'reached execution'):self.prepare()

    def test_legacy_retry_requires_an_available_original_execution_journal(self):
        server._escalation_workflows.path.unlink()
        with self.assertRaisesRegex(ValueError,'journal is unavailable'):self.prepare()

    def test_duplicate_claim_is_atomic_and_persists_without_changing_original(self):
        original=copy.deepcopy(self.row)
        first,second=self.prepare(),self.prepare({**self.payload,'request_id':'retry-two'})
        self.history.start('retry-one',first['query'],first)
        with self.assertRaisesRegex(ValueError,'newer or running'):
            self.history.start('retry-two',second['query'],second)
        self.assertNotIn('retry-two',self.history.items)
        self.assertEqual(self.row,original)
        self.assertEqual(self.history.items['retry-one']['origin_workflow_id'],'request:original')
        # The durable version claim, not wall-clock ordering, prevents replay.
        self.history.items['retry-one'].update(state='error',createdAt=1,updatedAt=1)
        with self.assertRaisesRegex(ValueError,'newer or running'):
            self.history.start('retry-two',second['query'],second)
        self.history._save()
        restored=server.chat_history.ChatHistory(self.history.path)
        self.assertEqual(restored.items['retry-one']['sourcePreflightRetry'],self.reference)
        with self.assertRaises(ValueError):
            workflow_resume.prepare_preflight_retry(restored,server._escalation_workflows,self.payload)

    def test_newer_exact_request_or_closed_chat_blocks_an_older_attempt(self):
        self.history.start('newer',self.query,{'workflow_route':'xa-quick-slack'})
        with self.assertRaisesRegex(ValueError,'newer or running'):self.prepare()
        del self.history.items['newer']
        self.history.preferences['request:original']={'closed':True}
        with self.assertRaisesRegex(ValueError,'Reopen this chat'):self.prepare()

    def test_http_enter_retry_dispatches_original_once_and_keeps_one_conversation(self):
        original=copy.deepcopy(self.row)
        post=self.http()
        with patch.object(server,'run_owned_project',return_value={'status':'finished',
                'thread_id':'synthetic-thread','result':'Which synthetic contact should I use?'}) as run:
            status,result=post(self.payload)
            self.assertEqual(status,200,result)
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.args[0],self.query)
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertIn('workflow_id',result)
            saved=self.history.items['retry-one']
            self.assertEqual(saved['origin_workflow_id'],'request:original')
            self.assertEqual(self.history.display_key(saved),self.history.display_key(self.row))
            self.assertEqual(server._escalation_workflows.items[result['workflow_id']]['mode'],'draft')
            status,_=post({**self.payload,'request_id':'retry-two'})
            self.assertEqual(status,400)
            self.assertEqual(run.call_count,1)
            self.assertNotIn('retry-two',self.history.items)
        self.assertEqual(self.row,original)

    def test_unresolved_source_check_stays_retryable_but_never_runs_a_model(self):
        post=self.http()
        with patch.object(server,'workflow_source_revision',side_effect=ValueError('Sources still conflict')), \
                patch.object(server,'run_owned_project') as run:
            status,result=post(self.payload)
            self.assertEqual(status,200,result)
            self.assertIs(result['request_started'],False)
            self.assertEqual(server._escalation_workflows.items,{})
            run.assert_not_called()
        child=self.history.items['retry-one']
        next_payload={**self.payload,'request_id':'retry-two',
            'source_preflight_retry':{'request_id':'retry-one','updated_at':child['updatedAt']}}
        prepared=self.prepare(next_payload)
        self.assertEqual(prepared['query'],self.query)
        self.assertEqual(prepared['chat_binding']['original_workflow_id'],'request:original')

    def test_http_rejected_retry_has_specific_blocker_without_a_new_saved_turn(self):
        post=self.http()
        server._escalation_workflows.requests['original']={'created':1}
        before=self.history.path.read_bytes()
        with patch.object(server,'run_owned_project') as run:
            status,result=post(self.payload)
        self.assertEqual(status,400)
        self.assertEqual(result['response_kind'],'source_retry_blocked')
        self.assertIn('reached execution',result['message'])
        self.assertIs(result['turn_submitted'],False)
        self.assertEqual(self.history.path.read_bytes(),before)
        run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
