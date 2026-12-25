"""Related-workflow draft transport and exact edits; synthetic state only."""
import copy
import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import server
import ticket_chats
import workflow_feedback
import workflow_switch
from test_support import isolate_app_state

PAIR = '```\nSynthetic original reply.\n```\n\n```\nSynthetic original note.\n```'


class TicketThreadUpdates(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        server._ticket_chats.execute('5123456','Synthetic initial request',
            lambda *_:{'status':'finished','result':PAIR},request_id='original-draft')
        self.chat = server._ticket_chats.open('5123456')
        history = server._chat_history
        history.start('escalation','Synthetic escalation',{'workflow_route':'xa-quick-slack'})
        history.items['escalation']['ticketEscalation'] = {
            'ticket_id':'5123456','context_version':self.chat['context_version']}
        history.finish('escalation',{'status':'finished','route':'xa-quick-slack',
            'workflow_id':'retained-escalation','result':'Synthetic form prepared. No Slack send confirmed.',
            'workflow':{'stage':'prepared'}})
        history.start('post','Post it',{'workflow_route':'xa-quick-slack','workflow_id':'retained-escalation'})
        history.finish('post',{'status':'finished','route':'xa-quick-slack','workflow_id':'retained-escalation',
            'result':'Synthetic note posted. Slack submission is unconfirmed.',
            'workflow':{'stage':'complete','posted_note':{'note_id':'synthetic-note'}}})
        self.reference = {'request_id':'post','updated_at':history.items['post']['updatedAt'],
            'ticket_id':'5123456','context_version':self.chat['context_version']}
        self.payload = {'query':workflow_switch.TICKET_FOLLOWUP_QUERY,'workflow_route':'zendesk',
            'ticket_id':'5123456','ticket_workflow_context':self.reference}

    def test_case_outcome_revision_does_not_review_sources(self):
        for query in ('I escalated to our team. fix the draft.',
                      'Make sure they know I escalated to our team!!',
                      'Make sure they know I gave the update to our team!!',
                      "We've already filed it. Revise the customer reply.",
                      'I submitted the request. Update the internal note.'):
            with self.subTest(query=query):
                self.assertTrue(workflow_feedback.is_case_outcome_draft_edit(query))
                self.assertFalse(workflow_feedback.is_automatic_draft_correction(query))
                self.assertFalse(server.source_save_requested(query,'zendesk',{'ticket_id':'5123456'}))
        self.assertTrue(server.source_save_requested(
            'I escalated it. Fix the draft and save this correction for future use.',
            'zendesk',{'ticket_id':'5123456'}))
        self.assertTrue(workflow_feedback.is_automatic_draft_correction('Make it shorter.'))

    def test_selected_receipts_are_reused_without_touching_workflows(self):
        before=copy.deepcopy(server._chat_history.items)
        evidence=workflow_switch.ticket_followup_context(server._chat_history,
            server._ticket_chats,self.reference,self.payload['query'],self.payload)
        value=json.loads(evidence)
        self.assertEqual(value['ticket_id'],'5123456')
        self.assertEqual(len(value['turns']),2)
        self.assertIn('synthetic-note',evidence)
        self.assertIn('unconfirmed',evidence)
        self.assertEqual(server._chat_history.items,before)

    def test_wrong_ticket_stale_version_and_actions_are_rejected(self):
        for reference,payload in [
            ({**self.reference,'ticket_id':'5123457'},{**self.payload,'ticket_id':'5123457'}),
            ({**self.reference,'context_version':'stale'},self.payload),
            ({**self.reference,'updated_at':0},self.payload),
            (self.reference,{**self.payload,'workflow_id':'retained-escalation'}),
            (self.reference,{**self.payload,'new_chat':True}),
            (self.reference,{**self.payload,'ticket_correction':True}),
        ]:
            with self.subTest(reference=reference,payload=payload),self.assertRaises(ValueError):
                workflow_switch.ticket_followup_context(server._chat_history,
                    server._ticket_chats,reference,self.payload['query'],payload)
        with self.assertRaises(ValueError):
            workflow_switch.ticket_followup_context(server._chat_history,server._ticket_chats,
                self.reference,'Post it',self.payload)

    def test_running_or_newer_child_work_cannot_be_ignored(self):
        history=server._chat_history
        history.start('newer','Synthetic continuation',{'workflow_route':'xa-quick-slack',
            'workflow_id':'retained-escalation'})
        with self.assertRaises(ValueError):
            workflow_switch.ticket_followup_context(history,server._ticket_chats,
                self.reference,self.payload['query'],self.payload)

    def test_exact_replacement_is_zero_model_and_preserves_other_field(self):
        query='Set the customer reply to exactly: "I have escalated your request for review."'
        with patch.object(server,'run_owned_project',side_effect=AssertionError('No model')), \
             patch.object(server.zendesk_status,'draft_access',side_effect=AssertionError('No external read')):
            result=server.execute_ticket_chat(query,'5123456','exact-edit',exact_binding=self.chat['draft_binding'])
            repeated=server.execute_ticket_chat(query,'5123456','exact-edit',exact_binding=self.chat['draft_binding'])
        self.assertEqual(result['model_calls'],0)
        self.assertEqual(result['execution_mode'],'local-draft-edit')
        self.assertIn('I have escalated your request for review.',result['result'])
        self.assertIn('Synthetic original note.',result['result'])
        self.assertTrue(repeated['draft_edit_reused'])
        with self.assertRaises(ValueError):
            server.execute_ticket_chat(query,'5123456','stale-edit',exact_binding=self.chat['draft_binding'])
        fresh=server._ticket_chats.open('5123456')
        server._ticket_chats.save_draft('5123456',fresh['draft_binding'],'internal-note',
            'Newer independent internal note.','later-local-edit')
        replay=server.execute_ticket_chat(query,'5123456','exact-edit',exact_binding=self.chat['draft_binding'])
        self.assertEqual(replay['result'],result['result'],'A duplicate edit receipt retains its exact version')
        self.assertIn('Newer independent internal note.',replay['ticket_chat']['turns'][-1]['text'])

    def test_exact_parser_rejects_mixed_requests_and_preserves_quoted_text(self):
        self.assertIsNone(ticket_chats.exact_draft_edit('Set the reply to exactly: "Hi". Send it.'))
        self.assertIsNone(ticket_chats.exact_draft_edit('Set the reply to "Hi".'))
        self.assertEqual(ticket_chats.exact_draft_edit('Replace the internal note with exactly: “Do not send.”')['text'],
                         'Do not send.')

    def test_http_followup_uses_zendesk_drafting_not_escalation_or_source_review(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_with_codex',side_effect=AssertionError('No action session')), \
             patch.object(server,'execute_source_correction',side_effect=AssertionError('No source save')), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':PAIR}) as draft:
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({**self.payload,'request_id':'return-draft'}))
            response=conn.getresponse();status,value=response.status,json.loads(response.read());conn.close()
        self.assertEqual(status,200,value)
        self.assertEqual(draft.call_args.args[:2],(workflow_switch.TICKET_FOLLOWUP_QUERY,'5123456'))
        self.assertIn('synthetic-note',draft.call_args.kwargs['related_context'])
        self.assertNotIn('workflow_id',value)

    def test_http_exact_edit_never_falls_back_to_model_or_source_save(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        query='Set the internal note to exactly: "Synthetic exact replacement."'
        def post(payload):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps(payload))
            response=conn.getresponse();value=response.status,json.loads(response.read());conn.close();return value
        with patch.object(server,'run_owned_project',side_effect=AssertionError('No model')), \
             patch.object(server,'execute_source_correction',side_effect=AssertionError('No reusable source save')):
            base={'query':query,'workflow_route':'zendesk','ticket_id':'5123456'}
            status,blocked=post({**base,'request_id':'unbound-exact'})
            self.assertEqual(status,400,blocked)
            status,result=post({**base,'request_id':'bound-exact',
                'ticket_draft_binding':self.chat['draft_binding']})
        self.assertEqual(status,200,result)
        self.assertEqual(result['execution_mode'],'local-draft-edit')
        self.assertEqual(result['model_calls'],0)
        self.assertIn('Synthetic exact replacement.',result['result'])
        self.assertIn('Synthetic original reply.',result['result'])


if __name__=='__main__':
    unittest.main()
