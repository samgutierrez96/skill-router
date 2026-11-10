"""Automatic correction transport uses synthetic drafts, never live actions."""
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import workflow_feedback as feedback
from test_support import isolate_app_state

PAIR = '```\nOriginal reply.\n```\n\n```\nOriginal note.\n```'
FRESH = '```\nChanged reply.\n```\n\n```\nChanged note.\n```'


class AutomaticCorrectionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_corrections_do_not_need_save_words(self):
        for query in ('Make it shorter.', 'Revise the draft.', 'Remove that last question.',
                      'Please include the missing next action.', 'Use the concise wording instead.',
                      'No need to say that.', "Don't say we will call them.",
                      "Don't add an extra question.",
                      "lol dont say XA is asking. I'm posting the ticket, so use first person instead.",
                      'thats incorrect I assigned the ticket to Taylor after you let me know to assign it to them',
                      "That's wrong. I assigned the email, not the underlying work.",
                      'Hey, that is incorrect. I assigned it already.',
                      'Correct the internal note. Draft only: do not send or post.'):
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)

    def test_case_only_questions_quotes_and_actions_are_not_automatic_saves(self):
        for query in ('Revise the draft. For this case only.', 'Remove that line just this time.',
                      'Edit the draft. Do not save.', 'Edit the draft. Do not send or post or save.',
                      'Revise the draft. Ask me before saving.', 'Revise the draft. Preview only.',
                      'Remove that line. Do not change instructions.',
                      'Why did you include that?', 'Should we remove the question?',
                      'Give me the internal note.', 'Check for new replies.', 'Did you miss anything?',
                      'Remove the line and send it.', 'Edit the note and post it.',
                      'Add a note to OpsHub.', 'Customer said remove that line.',
                      'Customer said that is incorrect.', 'That is incorrect. Please assign the ticket.',
                      '> Remove that line.', '```\nRemove that line.\n```'):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)

    def test_workflow_form_corrections_are_not_action_continuations(self):
        for query in ('no this is supposed to be a ticket!!! this channel has a workflow!!!',
                      'This was supposed to give me copy boxes for a workflow in the channel!',
                      'That channel uses a workflow.'):
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
        for query in ('"This channel has a workflow."', '> This channel has a workflow.',
                      'Customer said this channel has a workflow.',
                      'This channel has a workflow. Submit it.',
                      'This channel has a workflow. Do not save.'):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)

    def test_completed_escalation_form_correction_uses_isolated_lane(self):
        payload = self.seed('xa-quick-slack')
        server._chat_history.items['before']['workflowId'] = 'completed-fixture'
        server._chat_history.items['before']['data']['workflow'] = {'stage':'complete'}
        query = 'no this is supposed to be a ticket!!! this channel has a workflow!!!'
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',return_value={
                'status':'finished','response_kind':'maintenance','result':FRESH,
                'correction_save':{'status':'already_covered','paths':[]}}) as review, \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Action replay')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({**payload,'query':query,
                'workflow_route':'xa-quick-slack','workflow_id':'completed-fixture',
                'workflow_action':'reply','escalation_mode':'send_and_post'}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['response_kind'],'maintenance')
        self.assertTrue(review.call_args.kwargs['draft_first'])
        self.assertNotIn('workflow',response)

    def seed(self, route):
        server._chat_history.start('before','Synthetic draft request',{'workflow_route':route})
        server._chat_history.finish('before',{'status':'finished','route':route,'result':PAIR})
        return {'review_context_id':'before','request_id':'change'}

    def test_all_registered_workflows_require_bound_context(self):
        for route in server.source_catalog.ROUTES:
            with self.subTest(route=route):
                server._chat_history.items.clear()
                payload = self.seed(route)
                self.assertTrue(server.source_save_requested('Remove that question.',route,payload))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{}))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{**payload,'new_chat':True}))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{**payload,'workflow_action':'send_and_post'}))
                self.assertFalse(server.source_save_requested('Remove that question. Do not save.',route,payload))

    def test_cross_workflow_reference_cannot_be_used(self):
        payload = self.seed('xa-notes')
        with self.assertRaisesRegex(ValueError,'another workflow'):
            server.source_save_requested('Remove that question.','agent-verification',payload)

    def test_escalation_correction_retains_workflow_controls_without_resuming_actions(self):
        from test_escalations import NOTE
        route = 'xa-quick-slack'
        revised = NOTE.replace('Needs property information.','I am checking the guidance.')
        first = server._escalation_workflows.execute('Draft synthetic workflow fields.',
            lambda *args: {'status':'finished','session_id':'original','result':NOTE},
            request_id='draft',source_revision='old')
        server._chat_history.start('before','Draft synthetic workflow fields.',{'workflow_route':route})
        server._chat_history.finish('before',{**first,'route':route})
        source = server.resolve_source(next(x['source'] for x in server.load_registry() if x['id'] == route))
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','result':revised}), \
                patch.object(server,'preview_source_correction',return_value={
                    'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Case wording.'}), \
                patch.object(server,'workflow_source_revision',return_value='new'), \
                patch.object(server,'run_project',side_effect=AssertionError('Operational action resumed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result = server.execute_source_correction('Remove that question.',route,
                {'review_context_id':'before','request_id':'correction','workflow_id':first['workflow_id']},draft_first=True)
        self.assertEqual(result['workflow_id'],first['workflow_id'])
        self.assertEqual(result['review_conversation_key'],'workflow:' + first['workflow_id'])
        self.assertEqual(result['workflow'],first['workflow'])
        self.assertEqual(server._escalation_workflows.items[first['workflow_id']]['reviewed_draft'],revised)
        self.assertNotIn('posted_note',result['workflow'])

    def test_http_implicit_correction_uses_source_lane_not_operational_actions(self):
        payload=self.seed('agent-verification')
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',return_value={
                'status':'finished','response_kind':'maintenance','result':FRESH,
                'correction_save':{'status':'case_only','paths':[]}}) as review, \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Operational action executed')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({**payload,'query':'Remove that question.',
                'workflow_route':'agent-verification'}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['response_kind'],'maintenance')
        self.assertEqual(review.call_args.args[:2],('Remove that question.','agent-verification'))
        self.assertTrue(review.call_args.kwargs['draft_first'])
        self.assertNotIn('post_status',response)

    def test_generic_correction_is_tool_free_and_keeps_case_only_draft(self):
        route = 'agent-verification'
        payload = self.seed(route)
        root = server.STATE_ROOT
        source = root/'SKILL.md'
        source.write_text('Synthetic source for tests only.')
        calls = []
        preview = {'edits':[],'classification':'case_only','save_status':'not_saved',
                   'summary':'This wording changes only the current case.'}
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'resolve_source',return_value=source), \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','result':FRESH}) as worker, \
                patch.object(server,'preview_source_correction',return_value=preview) as review, \
                patch.object(server,'apply_source_correction',side_effect=AssertionError('Case-only source write')), \
                patch.object(server,'run_project',side_effect=AssertionError('Operational session resumed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result = server.execute_source_correction('Remove that question.',route,payload,calls.append,draft_first=True)
        self.assertEqual(worker.call_args.kwargs['mode'],'correction-plan')
        self.assertIn('text-only drafting',worker.call_args.args[0])
        self.assertEqual(result['result'],FRESH)
        self.assertEqual(result['correction_save']['status'],'case_only')
        self.assertTrue(result['draft_edit_draft'])
        self.assertEqual(calls[0]['type'],'draft_ready')
        evidence=json.loads(review.call_args.args[2])
        self.assertTrue(any(row.get('corrected_draft') == FRESH for row in evidence))
        self.assertNotIn('workflow',result)
        self.assertNotIn('post_status',result)

    def test_generic_failure_does_not_save_or_discard_original_context(self):
        route='agent-verification'; payload=self.seed(route)
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic source.')
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'resolve_source',return_value=source), \
                patch.object(server,'execute_with_codex',return_value={'status':'error','message':'Synthetic failure'}), \
                patch.object(server,'preview_source_correction',side_effect=AssertionError('Failed draft reviewed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result=server.execute_source_correction('Remove that question.',route,payload,draft_first=True)
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertEqual(server._chat_history.list()[0]['data']['result'],PAIR)


if __name__ == '__main__':
    unittest.main()
