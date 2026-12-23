"""Fictional retained calls. Only a fixture HTTP listener and a mocked Notes owner."""
import json
import threading
import unittest
from contextlib import ExitStack
from http.client import HTTPConnection
from unittest.mock import patch

import server
from test_support import isolate_app_state
from test_note_receipts import NOTE, item


class CallNoteSwitch(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.question = 'Can you confirm the caller is the agent for this property?'
        self.details = "No need to escalate. I'll explain the instructions already provided."
        self.flow = 'synthetic-flow'
        self.state = {'stage':'needs_input','question':self.question}
        self.record('original', '202-555-0142. Escalate to Example Advisor.',
                    'A previous request is on file.\n\n' + self.question)
        self.workflow = server._escalation_workflows.items[self.flow] = {
            'state':self.state, 'mode':'send_and_post','session_id':'never-resume',
            'caller_contact':{'phone':'+12025550142'},
            'case_links':['https://opshub.apps.opendoor.com/customers/synthetic-customer']}
        self.payload = self.command('original')
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.object(server,'notes_revision',return_value='synthetic-revision'))
        self.native = stack.enter_context(patch.object(server,'run_owned_project'))
        def dispatch(*args, **kwargs):
            kwargs['dispatch_checkpoint']()
            return self.native.return_value
        self.native.side_effect = dispatch
        self.native.return_value = {'status':'finished','thread_id':'notes-thread','result':NOTE,
                                    'note_receipts':[server.note_receipts.from_item(item())]}
        self.escalate = stack.enter_context(patch.object(server,'execute_with_codex',side_effect=AssertionError()))
        self.addCleanup(self.escalate.assert_not_called)

    def record(self, key, query, result):
        self.history.start(key, query, {'workflow_route':'xa-quick-slack','workflow_id':self.flow})
        self.history.finish(key, {'status':'partial','route':'xa-quick-slack','workflow_id':self.flow,
                                  'workflow':self.state,'result':result})

    def command(self, key):
        return {'request_id':'post','workflow_route':'xa-notes',
                'query':'Post only the OpsHub note. Do not escalate.\n\n'+self.details,
                'chat_binding':{'request_id':key,'original_workflow_id':'workflow:'+self.flow},
                'note_instead':{'workflow_id':self.flow,'updated_at':self.history.items[key]['updatedAt']}}

    def submit(self, payload):
        conn = HTTPConnection('127.0.0.1',self.httpd.server_port,timeout=5)
        try:
            conn.request('POST','/api/run',json.dumps(payload))
            return json.loads(conn.getresponse().read())
        finally:
            conn.close()

    def test_context_receipt_and_stale_replay(self):
        server._notes_chat.state.update(id='unrelated',call_id='unrelated-call',attention=True)
        response = self.submit(self.payload)
        self.assertEqual(response.get('post_status'),'posted',response)
        self.assertEqual(response['route'],'xa-notes')
        self.assertNotEqual(response['notes_chat']['id'],'unrelated')
        self.assertEqual(response['post_receipt']['note_id'],'synthetic-note')
        self.assertEqual(self.native.call_args.kwargs['owner_route'],'xa-notes')
        self.assertIsNone(self.native.call_args.kwargs['resume_thread'])
        text = self.native.call_args.args[0]
        for part in (self.details,self.question,'+12025550142','previous request','No Slack action'):
            self.assertIn(part,text)
        self.assertNotIn('unrelated-call',text)
        self.assertEqual(self.history.items['post']['origin_workflow_id'],'workflow:'+self.flow)
        self.assertEqual(self.submit({**self.payload,'request_id':'replay'})['status'],'error')
        with self.assertRaises(ValueError):
            self.history.start('stale','Yes',{'workflow_id':self.flow})
        self.native.assert_called_once()

    def test_declined_legacy_call_does_not_resume_slack(self):
        self.state.clear()
        self.state.update(stage='uncertain')
        self.record('declined', self.details, 'Understood. No Slack escalation or OpsHub note posted.')
        self.assertFalse(server.workflow_resume.pending_escalation(self.history.items['declined']))
        payload = self.command('declined')
        payload['query'] = payload['query'].splitlines()[0]
        self.assertEqual(self.submit(payload).get('post_status'),'posted')
        self.assertIn(self.details,self.native.call_args.args[0])

    def test_missing_identity_is_not_answered_by_switch(self):
        self.native.return_value = {'status':'finished','thread_id':'notes-thread','result':self.question}
        pending = self.submit(self.payload)
        self.assertTrue(pending.get('needs_input'),pending)
        self.assertTrue(pending['task_post_requested'])
        self.assertNotIn('post_status',pending)
        self.native.return_value = {'status':'finished','thread_id':'notes-thread','result':NOTE,
                                    'note_receipts':[server.note_receipts.from_item(item())]}
        response = self.submit({'workflow_route':'xa-notes','request_id':'identity','query':'Yes, confirmed.',
            'chat_binding':{'request_id':'post','original_workflow_id':'workflow:'+self.flow}})
        self.assertEqual(response.get('post_status'),'posted',response)
        self.assertEqual(self.native.call_args.kwargs['resume_thread'],'notes-thread')

    def test_wrong_target_is_not_success(self):
        self.workflow['case_links'] = ['https://opshub.apps.opendoor.com/customers/different-caller']
        response = self.submit(self.payload)
        self.assertEqual(response.get('status'),'partial',response)
        self.assertIn('does not match',response['message'])
        self.assertNotIn('post_receipt',response)

    def test_missing_proof_is_not_success(self):
        self.native.return_value = {'status':'finished','thread_id':'notes-thread','result':NOTE+'\nPOSTED: fake'}
        response = self.submit(self.payload)
        self.assertNotIn(response.get('post_status'),{'posted','already_posted'})

    def test_guarded_target_and_scope(self):
        for change in ({'note_instead':{'workflow_id':self.flow,'updated_at':0}},
                       {'note_instead':{**self.payload['note_instead'],'workflow_id':'unrelated'}},
                       {'workflow_id':self.flow}, {'workflow_route':'xa-quick-slack'},
                       {'query':'No need to escalate.'}, {'query':self.payload['query']+' Do not post.'},
                       {'notes_chat_context':{'id':'other'}}, {'escalation_mode':'send_and_post'}):
            self.assertEqual(self.submit({**self.payload,**change})['status'],'error',change)
        for key in ('posted_note','slack_send_confirmed','draft_id','post_completion_version'):
            with patch.dict(self.state,{key:'prior'}),self.assertRaises(ValueError):
                server.call_note_handoff(self.payload)
        self.history.start('newer','Other answer',{'workflow_id':self.flow})
        self.assertEqual(self.submit(self.payload)['status'],'error')
        self.native.assert_not_called()
