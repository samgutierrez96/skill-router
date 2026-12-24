"""Explicit unfinished-work continuation, isolated state and mocked owners only."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
import escalations
import workflow_resume
from test_support import isolate_app_state
from test_escalation_receipts import native


class PendingResumeTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.history.start('checked', 'Verify current escalation', {'workflow_route':'xa-quick-slack'})
        self.history.finish('checked', {'route':'xa-quick-slack', 'status':'finished',
            'workflow_id':'retained-flow', 'workflow':{'stage':'uncertain'},
            'result':'Read-only check finished. The original actions remain pending. No changes made.'})
        self.row = self.history.items['checked']
        self.payload = {'query':'Continue unfinished work.', 'workflow_route':'xa-quick-slack',
            'workflow_resume':{'request_id':'checked','updated_at':self.row['updatedAt']},
            'request_id':'continued'}

    def test_pending_verification_has_a_bound_operational_continuation(self):
        before = self.history.path.read_bytes()
        prepared = workflow_resume.prepare(self.history, self.payload)
        self.assertEqual(prepared['workflow_id'], 'retained-flow')
        self.assertEqual(prepared['workflow_action'], 'reply', 'Not another verify command')
        self.assertIn('Continue the unfinished original request', prepared['query'])
        self.assertIn('Continue only the remaining previously authorized steps', prepared['query'])
        self.assertIn('unresolved outcome', prepared['query'])
        self.assertEqual(prepared['chat_binding']['request_id'], 'checked')
        self.assertNotIn('escalation_mode', prepared, 'Original retained mode, never client scope')
        self.assertEqual(self.history.path.read_bytes(), before)

    def test_access_retry_preserves_full_operator_context_and_original_scope(self):
        query = 'try again i joined the channel'
        prepared = workflow_resume.prepare(self.history, {
            **self.payload, 'resume_correction':query})
        self.assertEqual(prepared['workflow_id'], 'retained-flow')
        self.assertEqual(prepared['workflow_action'], 'reply')
        self.assertIn('Continue only the remaining previously authorized steps', prepared['query'])
        self.assertIn('Never restart the whole workflow or repeat a completed action', prepared['query'])
        self.assertIn('If an earlier action has an unresolved outcome, stop', prepared['query'])
        self.assertIn('Operator correction before continuing:\n' + query, prepared['query'])
        self.assertNotIn('escalation_mode', prepared)

    def test_expired_session_retry_is_bound_and_does_not_override_other_guards(self):
        auth = 'opshub_auth_expired'
        data = {**self.row['data'], 'status':'partial', 'blockers':[auth],
                'result':'OpsHub authentication expired. Please reconnect the OpsHub connector.',
                'workflow':{'stage':'blocked','blocker_code':auth}}
        self.row['data'] = data
        prepared = workflow_resume.prepare(self.history, self.payload)
        self.assertEqual(prepared['workflow_id'], 'retained-flow')
        self.assertEqual(prepared['workflow_action'], 'reply')
        self.assertIn('read-only checks', prepared['query'])
        self.assertNotIn('escalation_mode', prepared)
        for extra in ({'blockers':[auth,'approval_rejected']}, {'blockers':['slack_channel_restricted']},
                      {'result':'Send manually, then click Post it.'}, {'result':'Which caller?'},
                      {'recovery_required':True}, {'unverified_action_report':'Reported existing note'},
                      {'continuation_blocked':'unconfirmed_note_attempt'}, {'source_refresh_required':True},
                      {'post_recovery_required':True}, {'note_receipts':[{'note_id':'existing'}]},
                      *({'workflow':{**data['workflow'],key:value}} for key,value in (
                          ('question','Which caller?'), ('stage','complete'), ('stage','uncertain'),
                          ('unverified_notes',[{'note_id':'unknown'}]), ('slack_url','https://example.invalid/sent'),
                          ('draft_id','existing'), ('workflow_ticket',True), ('posted_note',{'note_id':'existing'})))):
            self.row['data'] = {**data, **extra}
            with self.subTest(extra=extra), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history, self.payload)
        self.row['data'] = data
        self.history.start('continued',prepared['query'],prepared)
        with self.assertRaisesRegex(ValueError,'newer or running'):
            workflow_resume.prepare(self.history,self.payload)

    def test_question_source_receipt_completion_and_other_workflow_guards(self):
        original = copy.deepcopy(self.row)
        for change in (
            {'route':'xa-notes'}, {'state':'running'}, {'ticketId':'5123456'},
            {'workflowId':'different'}, {'data':{'route':'xa-notes'}},
            {'data':{'workflow':{'stage':'complete'}}},
            {'data':{'workflow':{'stage':'needs_input'}}}, {'data':{'needs_input':True}},
            {'data':{'input_question':'Which caller?'}},
            {'data':{'result':'Which caller?\n- Alex\n- Taylor'}},
            {'data':{'source_refresh_required':True}}, {'data':{'request_started':False}},
            {'data':{'post_recovery_required':True}}, {'data':{'response_kind':'maintenance'}},
            {'data':{'continuation_blocked':'unconfirmed_note_attempt'}},
            {'data':{'post_receipt':{'note_id':'known'}}},
            {'data':{'note_receipts':[{'note_id':'known'}]}},
            {'data':{'workflow':{'stage':'uncertain','posted_note':{'note_id':'known'}}}},
            {'data':{'workflow':{'stage':'uncertain','slack_url':'https://example.invalid/sent'}}},
            {'data':{'workflow':{'stage':'blocked','draft_id':'existing-draft'}}},
            {'data':{'blockers':['opshub_auth_expired']}},
            {'data':{'correction_save':{'status':'unverified'}}},
        ):
            self.history.items['checked'] = {**copy.deepcopy(original), **change,
                'data':{**original['data'], **change.get('data',{})}}
            with self.subTest(change=change), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history, self.payload)

    def test_stale_newer_closed_and_injected_target_cannot_continue(self):
        for changes in ({'workflow_resume':{'request_id':'checked','updated_at':0}},
                {'workflow_id':'another-flow'}, {'escalation_mode':'send_and_post'},
                {'chat_binding':{'request_id':'other','original_workflow_id':'workflow:other'}}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history, {**self.payload, **changes})
        origin = server.chat_continuity.original_workflow(self.history, self.row)
        self.history.preferences[origin] = {'closed':True}
        with self.assertRaisesRegex(ValueError, 'Reopen'):
            workflow_resume.prepare(self.history, self.payload)
        self.history.preferences.clear()
        self.history.start('newer', 'Another reply', {'workflow_route':'xa-quick-slack','workflow_id':'retained-flow'})
        with self.assertRaisesRegex(ValueError, 'newer or running'):
            workflow_resume.prepare(self.history, self.payload)

    def test_two_prepared_tabs_cannot_claim_the_same_pending_version(self):
        first=workflow_resume.prepare(self.history,self.payload)
        second=workflow_resume.prepare(self.history,{**self.payload,'request_id':'second-tab'})
        self.history.start('continued',first['query'],first)
        with self.assertRaisesRegex(ValueError,'newer or running'):
            self.history.start('second-tab',second['query'],second)
        self.assertNotIn('second-tab',self.history.items)

    def test_verify_then_continue_finishes_original_scope_instead_of_another_check(self):
        for mode, original in (('draft','Draft it'), ('post_note','post it'),
                               ('send_and_post','send and post it')):
            with self.subTest(mode=mode):
                flows = escalations.Workflows()
                first = flows.execute(original, lambda *args:{'status':'finished','session_id':'original',
                    'result':'The merge helper could not validate its pane. No merge was submitted.'},
                    requested=mode, source_revision='old', request_id='initial')
                identity = first['workflow_id']
                calls = []
                def verify(*args):
                    calls.append(args)
                    return {'status':'finished','session_id':'checked',
                        'result':'No matching delivery located. Original work remains pending. No changes made.'}
                flows.execute('Verify current escalation', verify, workflow_id=identity,
                    action='verify', request_id='verify', source_revision='old')
                self.assertEqual(len(calls), 1, 'A verification must not silently continue actions')
                def finish(*args):
                    calls.append(args)
                    return {**native(), 'loaded_instruction_revision':'new'} if mode=='send_and_post' else {
                        'status':'finished','session_id':'checked','result':'Original scoped work completed.',
                        'loaded_instruction_revision':'new'}
                completed = flows.execute('Continue the original saved request.', finish,
                    workflow_id=identity, action='reply', request_id='continue', resume=True,
                    source_revision='new', saved_context={'turns':[{'role':'user','text':original}]})
                self.assertEqual(len(calls), 2, 'One checked operational turn, no separate recheck turn')
                self.assertEqual(calls[-1][1:3], (mode, 'checked'))
                self.assertIn(original, calls[-1][0], 'Original action context survives the read-only check')
                self.assertNotIn('source_refresh_required', completed)
                self.assertEqual(flows.items[identity]['mode'], mode)
                self.assertEqual(flows.items[identity]['source_revision'], 'new')
                if mode=='send_and_post':
                    self.assertEqual(completed['workflow']['stage'], 'complete')
                repeated = flows.execute('Continue', lambda *args:self.fail('No duplicate execution'),
                    workflow_id=identity, action='reply', request_id='continue', resume=True)
                self.assertEqual(repeated, completed)

    def test_http_pending_continue_uses_original_workflow_and_current_source(self):
        calls=[]
        def owner(query, *args, **kwargs):
            calls.append((query,kwargs))
            return {**native(), 'thread_id':'retained-session'} if len(calls)>1 else {
                'status':'finished','thread_id':'retained-session',
                'result':'The merge helper could not validate its pane. No merge was submitted.'}
        with patch.object(server, 'run_owned_project', side_effect=owner):
            first=server.execute_with_codex('send and post it','xa-quick-slack',query='send and post it',
                request_id='initial',escalation_mode='send_and_post')
            identity=first['workflow_id']
            self.row['data'].update(workflow_id=identity)
            self.row['workflowId']=identity
            httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
            threading.Thread(target=httpd.serve_forever,daemon=True).start()
            self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
            def post(payload):
                conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                conn.request('POST','/api/run',json.dumps(payload))
                response=conn.getresponse(); data=json.loads(response.read());conn.close()
                return response.status,data
            status,data=post(self.payload)
            self.assertEqual(status,200)
            self.assertEqual(data['workflow_id'],identity)
            self.assertEqual(data['workflow']['stage'],'complete')
            self.assertTrue(calls[-1][1]['attach_source'], 'Explicit continuation loads current repaired guidance')
            self.assertEqual(calls[-1][1]['resume_thread'],'retained-session')
            self.assertIn('native_refresh_sources', calls[-1][1])
            merge = next(row for row in server.load_registry() if row['id']=='xa-admin-account-merge')
            self.assertIn(server.resolve_source(merge['source']), calls[-1][1]['native_refresh_sources'])
            self.assertEqual(post({**self.payload,'request_id':'duplicate'})[0],400)
            self.assertEqual(len(calls),2)

    def test_profile_answers_retain_authorized_escalation_through_pre_submit_stop(self):
        flows = escalations.Workflows()
        turns = []
        replies = iter(['Can you confirm Alex represents the buyer?',
                        'Which identifier is correct for Alex?',
                        'The conflicting agent credentials still prevent the merge. No merge was submitted.'])
        def owner(query, mode, thread, *args):
            self.assertEqual(mode, 'send_and_post')
            self.assertEqual(thread, 'same-session' if turns else None)
            if len(turns)==3:
                for turn in turns:
                    self.assertIn(turn['query'],query)
                return {**native(), 'loaded_instruction_revision':'current'}
            result = next(replies)
            turns.append({'query':query,'result':result})
            return {'status':'finished','session_id':'same-session','result':result}
        first = flows.execute('Agent called, escalate to Utilities',owner,request_id='start',source_revision='old')
        flow = first['workflow_id']
        for i,answer in enumerate(['Regarding “Can you confirm Alex represents the buyer?”: Yes.',
                                   'Use the already unrestricted profile.']):
            response = flows.execute(answer,owner,action='reply',workflow_id=flow,request_id=str(i),source_revision='old')
        self.assertNotEqual(response['workflow']['stage'],'complete')
        resumed = flows.execute('Continue unfinished work.',owner,action='reply',workflow_id=flow,
                                request_id='resume',resume=True,saved_context={'turns':turns},source_revision='current')
        self.assertEqual(resumed['workflow']['stage'],'complete')
