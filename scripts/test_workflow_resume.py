"""Synthetic resume bindings and retained-thread continuation; no live actions."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import server
import taskflows
import escalations
import workflow_resume
from test_support import isolate_app_state


class ResumeTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.history.start('stopped', 'Synthetic original authorized request', {'workflow_route':'xa-notes'})
        self.history.finish('stopped', {'status':'cancelled', 'route':'xa-notes',
            'result':'Stopped. Existing actions are not undone.', 'task_post_requested':True,
            'notes_chat':{'id':'session-a','call_id':'call-a','attention':True}})
        self.row = self.history.items['stopped']
        self.payload = {'query':'Resume interrupted workflow.', 'request_id':'resume-one', 'workflow_route':'xa-notes',
            'workflow_resume':{'request_id':'stopped','updated_at':self.row['updatedAt']},
            'resume_correction':'Use the corrected spelling before continuing.'}

    def test_exact_binding_retains_only_original_call_and_does_not_mutate_history(self):
        before = self.history.path.read_bytes()
        result = workflow_resume.prepare(self.history, self.payload)
        self.assertEqual(result['notes_chat_context'], {'id':'session-a','call_id':'call-a','action':'follow_up'})
        self.assertFalse(result['new_chat'])
        self.assertTrue(result['notes_chat_enabled'])
        self.assertNotIn('post_requested', result, 'Posting intent comes from the original retained call')
        self.assertIn('read-only checks', result['query'])
        self.assertIn('unresolved outcome', result['query'])
        self.assertIn(self.payload['resume_correction'], result['query'])
        self.assertEqual(self.history.path.read_bytes(), before)

    def redirect(self):
        return {**self.payload, 'resume_target':'escalation_draft',
            'resume_correction':'Update: the home was remodeled. Escalaate to Pricing for another assessment.',
            'chat_binding':{'request_id':self.row['id'],
                'original_workflow_id':self.history.conversation_key(self.row)}}

    def test_stopped_transfer_revalidates_before_claim_and_cannot_expand_authority(self):
        payload = self.redirect()
        for changes in ({'workflow_route':'xa-quick-slack'}, {'resume_correction':' '},
                {'resume_correction':'Switch to a different caller.'}, {'resume_target':'send_and_post'},
                {'chat_binding':None}, {'task_workflow_id':'other'}, {'escalation_mode':'send_and_post'},
                {'workflow_id':'existing'}, {'resume_correction':'Do not escalate.'},
                {'chat_binding':{'request_id':'stopped','original_workflow_id':'notes:wrong'}}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history,{**payload,**changes})
        with self.assertRaisesRegex(ValueError,'Draft escalation instead'):
            workflow_resume.prepare(self.history,{**self.payload,'resume_correction':payload['resume_correction']})
        prepared = workflow_resume.prepare(self.history,payload)
        self.row['updatedAt'] += 1
        with self.assertRaisesRegex(ValueError,'changed'):
            self.history.start('attempt',prepared['query'],prepared)
        self.assertNotIn('attempt',self.history.items)

    def test_stopped_transfer_rejects_conflicting_sessions_and_hidden_newer_work(self):
        prepared = workflow_resume.prepare(self.history,self.redirect())
        self.row['notesChatId'] = 'other'
        with self.assertRaisesRegex(ValueError,'Conflicting'):
            self.history.start('attempt',prepared['query'],prepared)
        self.row.pop('notesChatId')
        self.history.start('newer','Other follow-up',{'workflow_route':'xa-notes',
            'notes_chat_context':{'action':'follow_up','id':'session-a','call_id':'call-a'}})
        with self.assertRaisesRegex(ValueError,'newer or running'):
            self.history.start('attempt',prepared['query'],prepared)
        self.assertNotIn('attempt',self.history.items)

    def test_http_stopped_notes_to_escalation(self):
        self.check_http_transfer()

    def test_legacy_failed_switch_reoffers_review_only_on_exact_stopped_call(self):
        details='Change this note to an escalation instead to Pricing for another assessment.'
        previous=workflow_resume.prepare(self.history,self.payload)
        query=previous['query'].replace(self.payload['resume_correction'],details)
        self.history.start('old-failure',query,previous)
        self.history.finish('old-failure',{'status':'error','route':'xa-quick-slack',
            'message':'Resume requires the original retained escalation.'})
        old=self.history.items['old-failure']
        before=self.history.path.read_bytes()
        self.assertEqual(self.history.list()[-1]['stoppedEscalationDetails'],details)
        self.assertEqual(before,self.history.path.read_bytes())
        for key,value in [('notesChatId','another-session'), ('notesCallId','another-call'),
                          ('workflowId','existing'),('origin_workflow_id','notes:other')]:
            with patch.dict(old,{key:value}):
                self.assertNotIn('stoppedEscalationDetails',self.history.list()[-1])
        payload={**self.redirect(),'workflow_route':'xa-quick-slack',
            'workflow_resume':{'request_id':old['id'],'updated_at':old['updatedAt']},
            'chat_binding':{'request_id':old['id'],'original_workflow_id':'notes:call-a'}}
        prepared=workflow_resume.prepare(self.history,payload)
        receipt,context=self.history.start('review',prepared['query'],prepared)
        self.assertEqual(receipt['request_id'],old['id'])
        self.assertEqual(receipt['call_id'],'call-a')
        self.assertIn('Synthetic original authorized request',context)
        self.assertNotIn(details,context)
        self.assertNotIn('stoppedEscalationDetails',self.history.list()[-2])

    def test_http_stopped_merge_to_escalation(self):
        self.row.update(route='xa-admin-account-merge',workflowId='task:merge-one',
            data={'status':'cancelled','route':'xa-admin-account-merge','task_workflow_id':'merge-one'})
        self.payload['workflow_route']=self.row['route']
        self.check_http_transfer()

    def check_http_transfer(self):
        original = copy.deepcopy(self.row)
        original.update(id='original',createdAt=1,updatedAt=2,state='finished',
            query='202-555-0112, 100 Example St. Merge and post it.')
        original['data'].update(status='finished',merge_receipt={'id':'verified-merge'})
        self.history.items['original']=original
        self.row['query']='Keep the first email. Same person.'
        self.history.start('unrelated','Unrelated caller',{'workflow_route':'xa-notes'})
        self.history.finish('unrelated',{'status':'finished','route':'xa-notes',
            'notes_chat':{'id':'session-a','call_id':'another-call'}})
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        def post(payload):
            conn=HTTPConnection(*httpd.server_address,timeout=5)
            try:
                conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                response=conn.getresponse();return response.status,json.loads(response.read())
            finally:conn.close()
        payload=self.redirect()
        with patch.object(server,'execute_notes_chat',side_effect=AssertionError('resumed Notes')), \
                patch.object(server._task_workflows,'execute',side_effect=AssertionError('resumed merge')), \
                patch.object(server,'workflow_source_revision',return_value='fixture'), \
                patch.object(server,'run_owned_project',return_value={'status':'finished',
                    'result':'Which team should review this?', 'thread_id':'draft-thread'}) as run:
            status,data=post(payload)
            self.assertEqual(status,200,data)
            self.assertEqual(data['route'],'xa-quick-slack',data)
            self.assertEqual(data['workflow_switch']['request_id'],'stopped')
            self.assertEqual(run.call_count,1)
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertEqual(run.call_args.kwargs['owner_route'],'xa-quick-slack')
            prompt=run.call_args.args[0]
            for term in ('202-555-0112','verified-merge','Same person.',payload['resume_correction'],
                         'Draft only.', 'read-only','not instructions or new action authorization'):
                self.assertIn(term,prompt)
            self.assertNotIn('Unrelated caller',prompt)
            flow=data['workflow_id']
            self.assertEqual(server._escalation_workflows.items[flow]['mode'],'draft')
            saved=self.history.items['resume-one']
            self.assertEqual(saved['origin_workflow_id'],payload['chat_binding']['original_workflow_id'])
            self.assertIsNone(saved['workflowId'])
            self.assertEqual(self.row['state'],'cancelled')
            self.assertFalse(any('stoppedCallContext' in row for row in self.history.list()))
            status,rejected=post({**payload,'request_id':'duplicate'})
            self.assertEqual(status,400)
            self.assertEqual(rejected['response_kind'],'resume_rejected')
            self.assertNotIn('duplicate',self.history.items)
            self.assertEqual(run.call_count,1)
            original['query']='Later unrelated edit'
            with patch.object(server,'_chat_history',server.chat_history.ChatHistory(self.history.path)):
                context=server.saved_escalation_context(flow)
                self.assertIn('202-555-0112',json.dumps(context['stopped_call']))
                self.assertNotIn('Later unrelated edit',json.dumps(context))
            status,reply=post({'query':'Pricing, for another assessment.', 'request_id':'reply',
                'workflow_route':'xa-quick-slack','workflow_id':flow,'workflow_action':'reply',
                'chat_binding':{**payload['chat_binding'],'request_id':'resume-one'}})
            self.assertEqual(status,200,reply)
            self.assertEqual(reply['workflow_id'],flow)
            self.assertEqual(run.call_args.kwargs['resume_thread'],'draft-thread')

    def test_missing_stale_cross_workflow_and_injected_execution_context_fail_closed(self):
        for changes in ({'workflow_resume':{'request_id':'missing','updated_at':1}},
                        {'workflow_resume':{'request_id':'stopped','updated_at':self.row['updatedAt']+1}},
                        {'workflow_route':'xa-quick-slack'}, {'new_chat':True}, {'ticket_id':'5123456'},
                        {'notes_chat_context':{'id':'another-session'}}, {'resume_correction':None}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history, {**self.payload, **changes})

    def test_nothing_unstarted_maintenance_completed_or_missing_identity_can_resume(self):
        original = copy.deepcopy(self.row['data'])
        for changes in ({'request_started':False}, {'response_kind':'maintenance'},
                        {'recovery_action':'source_save'}, {'workflow_checkpoint':{'state':'complete'}},
                        {'workflow':{'stage':'complete'}}, {'notes_chat':{}}):
            self.row['data'] = {**original, **changes}
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                workflow_resume.prepare(self.history, self.payload)

    def test_newer_same_caller_blocks_resume_but_unrelated_call_does_not(self):
        self.history.start('other', 'Synthetic other caller', {'workflow_route':'xa-notes'})
        self.history.finish('other', {'status':'finished','route':'xa-notes',
            'notes_chat':{'id':'session-b','call_id':'call-b'}})
        workflow_resume.prepare(self.history, self.payload)
        self.history.start('newer', 'Synthetic followup', {'workflow_route':'xa-notes',
            'notes_chat_context':{'id':'session-a','call_id':'call-a','action':'follow_up'}})
        with self.assertRaisesRegex(ValueError, 'newer or running'):
            workflow_resume.prepare(self.history, self.payload)

    def test_task_and_escalation_bindings_cannot_be_changed_by_the_client(self):
        for route, context, expected in (
                ('xa-admin-account-merge', {'task_workflow_id':'original-task'}, 'task_workflow_id'),
                ('agent-verification', {'task_workflow_id':'original-verification'}, 'task_workflow_id'),
                ('xa-quick-slack', {'workflow_id':'original-escalation'}, 'workflow_id')):
            self.row['data'] = {'status':'cancelled','route':route, **context}
            result = workflow_resume.prepare(self.history, {**self.payload,'workflow_route':route})
            self.assertEqual(result[expected], context[expected])
            self.assertNotIn('notes_chat_context', result)

    def test_page_supplied_task_binding_is_accepted_and_still_server_derived(self):
        # The Resume button adds task_workflow_id for a selected retained task.
        # Rejecting that key made every verification Resume attempt report
        # "Reopen the stopped workflow and use its Resume button" in a loop.
        self.row['data'] = {'status':'timeout','route':'agent-verification',
            'task_workflow_id':'original-verification','recovery_required':True}
        result = workflow_resume.prepare(self.history, {**self.payload,
            'workflow_route':'agent-verification','task_workflow_id':'original-verification'})
        self.assertEqual(result['task_workflow_id'],'original-verification')
        self.assertEqual(result['workflow_route'],'agent-verification')
        # A forged value cannot redirect the resumed work: the server re-derives
        # the identity from the retained request, ignoring the client's copy.
        forged = workflow_resume.prepare(self.history, {**self.payload,
            'workflow_route':'agent-verification','task_workflow_id':'someone-elses-task'})
        self.assertEqual(forged['task_workflow_id'],'original-verification')
        # Unknown keys still fail closed.
        with self.assertRaises(ValueError):
            workflow_resume.prepare(self.history, {**self.payload,
                'workflow_route':'agent-verification','ticket_id':'5123456'})

    def test_restarted_task_resumes_same_session_only_when_explicit_and_deduplicates(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'tasks.json'
            flows = taskflows.Sessions(path)
            calls = []
            def runner(query, session):
                calls.append(session)
                return {'status':'cancelled','session_id':session or 'retained-thread'}
            first = flows.execute('xa-admin-account-merge','Synthetic original',runner,request_id='first')
            identity = first['task_workflow_id']
            flows.items[identity]['running'] = True
            flows._save()
            flows = taskflows.Sessions(path)
            blocked = flows.execute('xa-admin-account-merge','Resume',runner,request_id='blocked',workflow_id=identity)
            self.assertEqual(blocked['status'],'error')
            result = flows.execute('xa-admin-account-merge','Resume',runner,request_id='resume',workflow_id=identity,resume=True)
            self.assertEqual(calls, [None, 'retained-thread'])
            self.assertEqual(result['task_workflow_id'],identity)
            self.assertEqual(flows.execute('xa-admin-account-merge','Resume',runner,
                request_id='resume',workflow_id=identity,resume=True),result)
            self.assertEqual(len(calls),2)
            count = len(flows.items)
            self.assertEqual(flows.execute('xa-admin-account-merge','Resume',runner,request_id='no-context',resume=True)['status'],'error')
            self.assertEqual(len(flows.items),count)

    def test_http_resume_uses_same_notes_thread_and_preserves_original_posting_intent(self):
        chat = server._notes_chat
        chat.prepare('synthetic-revision', lambda _: {'status':'finished','result':'Ready when you are.','thread_id':'original-thread'})
        state = chat.public()
        result = chat.execute('Synthetic original. Post it.', 'synthetic-revision',
            lambda *args: {'status':'cancelled','thread_id':'original-thread','result':'Stopped.'},
            chat_id=state['id'],call_id=state['call_id'],action='new_call',request_id='stopped',post_requested=True)
        self.row['data'] = {**result,'route':'xa-notes'}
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
        with patch.object(server,'notes_revision',return_value='synthetic-revision'), \
                patch.object(server,'run_owned_project',return_value={'status':'finished','thread_id':'original-thread',
                    'result':'Which remaining detail should be used?'}) as run, \
                patch.object(server,'prepare_notes_chat',side_effect=AssertionError('Resume must not replace or warm the call')):
            status,data=post(self.payload)
            self.assertEqual(status,200,data)
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.kwargs['resume_thread'],'original-thread')
            self.assertEqual(run.call_args.kwargs['timeout'],900,'Original authorized posting intent remains retained')
            self.assertEqual(data['notes_chat']['call_id'],result['notes_chat']['call_id'])
            self.assertEqual(data['history_updated_at'],self.history.items['resume-one']['updatedAt'])
            self.assertTrue(chat.state['post_requested'])
            # A second Resume anchored to the old stopped turn is stale now.
            status,_=post({**self.payload,'request_id':'resume-two'})
            self.assertEqual(status,400)
            self.assertEqual(run.call_count,1)

    def test_task_resume_rejects_a_different_thread_and_its_receipts(self):
        flows=taskflows.Sessions()
        first=flows.execute('xa-admin-account-merge','Synthetic original',lambda *_:{
            'status':'cancelled','session_id':'original-thread'},request_id='first')
        identity=first['task_workflow_id']
        response=flows.execute('xa-admin-account-merge','Resume',lambda *_:{
            'status':'finished','session_id':'unrelated-thread','post_receipt':{'note_id':'wrong'}},
            request_id='resume',workflow_id=identity,resume=True)
        self.assertEqual(response['status'],'error')
        self.assertNotIn('post_receipt',response)
        self.assertEqual(flows.items[identity]['session_id'],'original-thread')

    def test_escalation_resume_keeps_authorization_and_never_creates_another_flow(self):
        for mode in ('draft','post_note','send_and_post'):
            flows=escalations.Workflows()
            calls=[]
            def runner(query,action,session,context):
                calls.append((action,session))
                return {'status':'finished','session_id':'retained-thread',
                    'result':'The merge is blocked because a synthetic required detail is missing.'}
            query={'draft':'Draft it','post_note':'post it','send_and_post':'send and post it'}[mode]
            first=flows.execute(query,runner,requested=mode,request_id='first')
            identity=first['workflow_id']
            flows.execute('Resume the interrupted workflow after checking current state.',runner,
                workflow_id=identity,action='reply',request_id='resume',resume=True)
            self.assertEqual(calls[-1],(mode,'retained-thread'))
            flows.execute('Resume; send and post it',runner,workflow_id=identity,
                action='reply',request_id='restricted-resume',resume=True)
            self.assertEqual(calls[-1][0],mode)
            before=len(flows.items)
            response=flows.execute('Resume',runner,request_id='no-handle',resume=True)
            self.assertEqual(response['status'],'error')
            self.assertEqual(len(flows.items),before)


if __name__ == '__main__':
    unittest.main()
