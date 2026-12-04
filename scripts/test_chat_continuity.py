"""Selected-chat and completion-only safeguards, with synthetic local state."""
import copy
import json
from http.client import HTTPConnection
import threading
import unittest
from unittest.mock import patch

import chat_continuity as continuity
import server
from test_support import isolate_app_state


class ChatContinuityTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history=server._chat_history
        self.add('original','call-a')
        self.add('other','call-b')
        self.binding={'request_id':'original','original_workflow_id':'notes:call-a'}

    def add(self, request, call):
        self.history.start(request,'Synthetic original caller',{'workflow_route':'xa-notes'})
        self.history.finish(request,{'status':'partial','route':'xa-notes','needs_input':True,
            'result':'Which synthetic detail?','notes_chat':{'id':'session-'+call,'call_id':call},
            'post_receipt':{'note_id':'preserved-'+request}})

    def test_completion_commands_are_no_action_not_implicit_post_requests(self):
        for value in ('this is done already',"Hey, we're done. This is already posted. No need to proceed.",
                      'Done', 'No need to proceed', 'We’re good.', 'Already posted. Do not merge.',
                      "Hey, it's already posted, no need to proceed."):
            self.assertTrue(continuity.completion_only(value),value)
        for value in ('not done yet','is this done?','done after you post it','already posted; post it again',
                      'Seller said this is done already','"done"','> already posted',
                      'this is done, but correct the draft','no need to proceed unless it is missing'):
            self.assertFalse(continuity.completion_only(value),value)

    def test_old_attention_repairs_bind_proceed_to_every_original_workflow_after_reload(self):
        routes = (
            ('xa-notes', {'notes_chat':{'id':'saved-session','call_id':'saved-call'}}, 'notes_chat_context'),
            ('xa-quick-slack', {'workflow_id':'saved-escalation'}, 'workflow_id'),
            ('xa-admin-account-merge', {'task_workflow_id':'saved-merge'}, 'task_workflow_id'),
            ('agent-verification', {'task_workflow_id':'saved-verification'}, 'task_workflow_id'),
            ('zendesk', {'ticket_id':'5123498'}, 'ticket_id'),
        )
        for index, (route, context, field) in enumerate(routes):
            with self.subTest(route=route):
                request='old-repair-'+str(index)
                self.history.start(request,'Synthetic original authorized request',{
                    'workflow_route':route, **({'ticket_id':context['ticket_id']} if field=='ticket_id' else {})})
                self.history.finish(request,{'status':'partial','route':route,
                    'result':'Synthetic unfinished task.', 'post_receipt':{'note_id':'retain-'+request}, **context})
                row=self.history.items[request]
                row.update(createdAt=1,updatedAt=2)
                self.history._save()
                restored=server.chat_history.ChatHistory(self.history.path)
                before=copy.deepcopy(restored.items)
                binding={'request_id':request,'original_workflow_id':continuity.original_workflow(restored,row)}
                payload=continuity.bind_reply(restored,{'query':'proceed','chat_binding':binding,
                    **({'ticket_id':context['ticket_id']} if field=='ticket_id' else {})})
                self.assertEqual(payload['workflow_route'],route)
                self.assertFalse(payload['new_chat'])
                if field=='notes_chat_context':
                    self.assertEqual(payload[field],{'id':'saved-session','call_id':'saved-call','action':'follow_up'})
                else:
                    self.assertEqual(payload[field],context[field])
                self.assertEqual(restored.items,before,'Reopening/binding never runs or repeats an action')

    def test_replies_bind_to_selected_chat_not_active_caller(self):
        payload=continuity.bind_reply(self.history,{'query':'Fix the draft','chat_binding':self.binding})
        self.assertEqual(payload['notes_chat_context'],{'id':'session-call-a','call_id':'call-a','action':'follow_up'})
        for changes in ({'notes_chat_context':{'id':'session-call-b','call_id':'call-b','action':'follow_up'}},
                        {'new_chat':True},{'workflow_route':'xa-quick-slack'},
                        {'chat_binding':{**self.binding,'original_workflow_id':'notes:call-b'}}):
            with self.subTest(changes=changes),self.assertRaises(ValueError):
                continuity.bind_reply(self.history,{**payload,**changes})

    def test_http_switched_caller_fails_before_history_or_workflow_execution(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker=threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        saved=copy.deepcopy(self.history.items)
        persisted=self.history.path.read_bytes()
        with patch.object(server,'execute_with_codex',side_effect=AssertionError('No workflow on a changed caller')), \
                patch.object(server,'run_owned_project',side_effect=AssertionError('No model on a changed caller')):
            for index,query in enumerate(('Synthetic operational follow-up',
                                         'Synthetic display-only repair; no tools',
                                         'Synthetic maintenance explanation')):
                with self.subTest(query=query):
                    conn=HTTPConnection(*httpd.server_address,timeout=5)
                    try:
                        conn.request('POST','/api/run',json.dumps({
                            'query':query,'request_id':'switched-'+str(index),
                            'workflow_route':'xa-notes','chat_binding':self.binding,
                            'notes_chat_context':{'id':'session-call-b','call_id':'call-b',
                                                  'action':'follow_up'}}),
                            {'Content-Type':'application/json'})
                        response=conn.getresponse();result=json.loads(response.read())
                        self.assertEqual(response.status,400,result)
                    finally:
                        conn.close()
                    self.assertEqual(self.history.items,saved,
                                     'A rejected follow-up must not create a repair turn in either chat')
                    self.assertEqual(self.history.path.read_bytes(),persisted)
        bound=continuity.bind_reply(self.history,{'query':'Synthetic authorized follow-up',
                                                 'chat_binding':self.binding})
        self.assertEqual(bound['notes_chat_context']['call_id'],'call-a',
                         'The newer unrelated caller is never a fallback target')

    def test_every_status_stays_in_one_original_thread_after_reload(self):
        for index,status in enumerate(('cancelled','error','partial','finished')):
            payload=continuity.bind_reply(self.history,{'query':'Synthetic follow-up','chat_binding':self.binding})
            request='follow-'+str(index)
            self.history.start(request,'Synthetic follow-up',payload)
            self.assertEqual(self.history.display_key(self.history.items[request]),'notes:call-a')
            self.history.finish(request,{'status':status,'route':'xa-notes','result':'Synthetic saved revision'})
            self.binding={'request_id':request,'original_workflow_id':'notes:call-a'}
        restored=server.chat_history.ChatHistory(self.history.path)
        rows=restored.list()
        self.assertEqual(len({row['historyDisplayKey'] for row in rows}),2)
        self.assertEqual(sum(row['historyDisplayKey']=='notes:call-a' for row in rows),5)
        payload=continuity.bind_reply(restored,{'query':'Continue with the corrected draft','chat_binding':self.binding})
        self.assertEqual(payload['notes_chat_context']['call_id'],'call-a')

    def test_missing_identity_never_uses_unrelated_caller(self):
        self.history.start('orphan','Synthetic blocked request',{'workflow_route':'xa-notes'})
        self.history.finish('orphan',{'status':'error','route':'xa-notes','message':'Synthetic preflight block'})
        with self.assertRaisesRegex(ValueError,'No other active caller'):
            continuity.bind_reply(self.history,{'chat_binding':{
                'request_id':'orphan','original_workflow_id':'notes:orphan'}})

    def test_done_preserves_receipts_records_the_message_and_requires_explicit_reopen(self):
        original=copy.deepcopy(self.history.items)
        result=continuity.complete(self.history,self.binding,'this is done already')
        self.assertEqual({key:self.history.items[key] for key in original},original)
        self.assertEqual(result['response_kind'],'local_completion')
        self.assertNotIn('post_receipt',result)
        self.assertTrue(self.history.preferences['notes:call-a']['closed'])
        self.assertEqual(self.history.items[result['request_id']]['query'],'this is done already')
        count=len(self.history.items)
        continuity.complete(self.history,self.binding,'this is done already')
        self.assertEqual(len(self.history.items),count,'Repeated Done is idempotent')
        with self.assertRaisesRegex(ValueError,'marked done'):
            continuity.bind_reply(self.history,{'chat_binding':self.binding,'query':'Please post it'})
        with self.assertRaisesRegex(ValueError,'marked done'):
            continuity.assert_open_context(self.history,{'notes_chat_context':{
                'id':'session-call-a','call_id':'call-a','action':'follow_up'}})
        self.history.update_display('notes:call-a',handled=False)
        self.assertEqual(continuity.bind_reply(self.history,{'chat_binding':self.binding})['notes_chat_context']['call_id'],'call-a')
        self.assertNotIn('closed',self.history.preferences.get('notes:call-b',{}))

    def test_done_does_not_stop_running_work_or_link_different_workflows(self):
        payload=continuity.bind_reply(self.history,{'chat_binding':self.binding})
        self.history.start('working','Synthetic active operation',payload)
        before=self.history.path.read_bytes()
        with self.assertRaisesRegex(ValueError,'Stop the running workflow first'):
            continuity.complete(self.history,self.binding)
        self.assertEqual(self.history.path.read_bytes(),before)
        with self.assertRaises(ValueError):self.history.combine_display('notes:call-a','notes:call-b')

    def test_http_completion_never_calls_a_model_and_unbound_text_fails_closed(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker=threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
        self.addCleanup(httpd.server_close);self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        def post(path,payload):
            conn=HTTPConnection(*httpd.server_address,timeout=5)
            try:
                conn.request('POST',path,json.dumps(payload),{'Content-Type':'application/json'})
                response=conn.getresponse();return response.status,json.loads(response.read())
            finally:conn.close()
        with patch.object(server,'run_owned_project',side_effect=AssertionError('No model for completion')), \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('No workflow for completion')):
            status,result=post('/api/run',{'query':'this is done already','workflow_route':'xa-notes',
                                        'chat_binding':self.binding})
            self.assertEqual(status,200,result)
            self.assertEqual(result['response_kind'],'local_completion')
            status,result=post('/api/run',{'query':'this is done already','workflow_route':'xa-notes'})
            self.assertEqual(status,400,result)
            status,result=post('/api/chat-history',{'action':'complete_chat','chat_binding':self.binding})
            self.assertEqual(status,200,result)
            self.assertTrue(result['preferences']['notes:call-a']['closed'])


if __name__=='__main__':unittest.main()
