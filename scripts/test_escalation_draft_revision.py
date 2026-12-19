"""Retained fictional draft edits, no live providers or action tools."""
import copy
import re
from pathlib import Path
import unittest
import escalations
import server
from test_escalations import result


CORRECTION = ("ok we need to fix the slack message and note. seller called to discuss their final offer. "
              "I added their agent's info to the property for contact with the agent or seller. "
              "escalate to Example Advisor.")


class DraftRevisionTests(unittest.TestCase):
    def test_thread_preview_button_refreshes_owner_and_only_requests_a_draft(self):
        html = (Path(__file__).resolve().parents[1] / 'index.html').read_text()
        query = re.search(r"const command = create \? '([^']+)' : '';", html)[1]
        payload = {'workflow_id':'synthetic-flow','workflow_action':'reply'}
        self.assertFalse(server.source_save_requested(query,'xa-quick-slack',payload))
        self.assertFalse(server.workflow_feedback.is_operator_feedback(query))
        self.assertFalse(server.workflow_feedback.is_process_review(query))
        self.assertFalse(escalations.is_repost_request(query))
        for confirmed in (False, True):
            flows = escalations.Workflows()
            first = flows.execute('Find the existing thread',lambda *_:result('prepared'),
                                  request_id='original',source_revision='old')
            parent = 'https://example.slack.com/archives/CTEST/p1234567890123456'
            saved = {'workflow_id':first['workflow_id'],'turns':[
                {'query':'Synthetic call 202-555-0142','request_id':'caller'},
                {'query':'Find the existing thread','result':parent,'request_id':'original'}]}
            calls = []
            def prepare(*args):
                calls.append(args)
                evidence = {'draft':{'draft_id':'fixture','draft_thread_ts':'1234567890.123456',
                    'draft_url':parent.rsplit('/',1)[0]}} if confirmed else {}
                return {'status':'finished','session_id':'fresh','result':'Thread reply prepared.',
                        'escalation_evidence':evidence}
            response = flows.execute(query,prepare,workflow_id=first['workflow_id'],action='reply',
                request_id='create',source_revision='new',saved_context=saved)
            self.assertEqual(len(calls),1)
            self.assertEqual(calls[0][1:3],('draft',None))
            self.assertIn(parent,calls[0][0])
            self.assertIn('202-555-0142',calls[0][0])
            self.assertIn('Do not send Slack',calls[0][0])
            state = response['workflow']
            self.assertEqual(bool(state.get('draft_id')),confirmed)
            if confirmed:
                self.assertEqual(state['draft_handoff']['action'],'manual_send')
                self.assertEqual(state['draft_thread_ts'],'1234567890.123456')
            self.assertFalse(state.get('slack_send_confirmed') or state.get('posted_note'))

    def test_current_draft_request_does_not_open_future_source_save(self):
        payload = {'workflow_id':'synthetic-flow', 'workflow_action':'reply'}
        for query in (CORRECTION, 'Revise this note and Slack draft. Make the wording clearer.'):
            self.assertFalse(server.source_save_requested(query, 'xa-quick-slack', payload))
        self.assertTrue(server.source_save_requested(
            'Save this guidance for future escalations: keep notes concise.', 'xa-quick-slack', payload))

    def test_case_facts_do_not_inherit_send_and_post(self):
        self.assertTrue(escalations.is_draft_revision_request(CORRECTION))
        self.assertEqual(escalations.choose_mode(CORRECTION, 'send_and_post', answering_pending=True), 'draft')
        for query in ('Seller called about another property. Escalate to Example Advisor.',
                      'The seller said fix the Slack message.', '"Fix this note"',
                      '> Fix this note', 'Fix this note for a different caller.'):
            self.assertFalse(escalations.is_draft_revision_request(query), query)
        self.assertEqual(escalations.choose_mode('Fix this note and send it. Post it.'), 'send_and_post')
        self.assertEqual(escalations.choose_mode('Fix this note. Post it.'), 'post_note')

    def test_restricted_draft_updates_note_and_replaces_receipt_once(self):
        flows = escalations.Workflows()
        first = flows.execute('Escalate to Example Advisor', lambda *_:result(
            'integration_blocked', draft_id='old-draft', blocker_code='mcp_externally_shared_channel_restricted'),
            request_id='original', source_revision='current')
        handle = first['workflow_id']
        calls = []
        def runner(*args):
            calls.append(args)
            response = result('drafted', text='```\nCorrected synthetic note with agent contact detail.\n```')
            response['escalation_evidence'] = {'draft':{'draft_id':'replacement-draft'}}
            return response
        response = flows.execute(CORRECTION, runner, workflow_id=handle,
            action='reply', request_id='revision', source_revision='current')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1:3], ('draft', 'native-session-one'))
        self.assertIn('Do not send Slack', calls[0][0])
        self.assertTrue(calls[0][0].endswith(CORRECTION))
        self.assertEqual(response['workflow_id'], handle)
        self.assertIn('agent contact detail', response['result'])
        self.assertEqual(response['workflow']['draft_id'], 'replacement-draft')
        self.assertEqual(response['workflow']['blocker_code'], 'mcp_externally_shared_channel_restricted')
        self.assertNotIn('posted_note', response['workflow'])
        flows.execute(CORRECTION, runner, workflow_id=handle,
            action='reply', request_id='revision', source_revision='current')
        self.assertEqual(len(calls), 1, 'Repeated Enter cannot create a second replacement')
        self.assertEqual(first['workflow']['draft_id'], 'old-draft', 'Original result remains audit evidence')

    def test_old_draft_id_is_not_replacement_confirmation(self):
        for status in ('finished', 'error'):
            flows = escalations.Workflows()
            first = flows.execute('draft it', lambda *_:result('drafted', draft_id='consumed-draft'),
                request_id='original')
            old = copy.deepcopy(first)
            response = flows.execute(CORRECTION, lambda *_:{
                **result('drafted', draft_id='consumed-draft'), 'status':status},
                workflow_id=first['workflow_id'], action='reply', request_id='revision')
            self.assertNotIn('draft_id', response['workflow'])
            self.assertNotEqual(response['workflow']['stage'], 'drafted')
            self.assertEqual(first, old)

    def test_changed_sources_refresh_same_case_without_replaying_actions(self):
        flows = escalations.Workflows()
        first = flows.execute('draft it', lambda *_:result('drafted'),
            request_id='original', source_revision='old')
        calls = []
        flows.execute(CORRECTION, lambda *args:calls.append(args) or result('prepared'),
            workflow_id=first['workflow_id'], action='reply', request_id='revision', source_revision='new',
            saved_context={'turns':[{'query':'+1 202-555-0142 Synthetic retained caller'}]})
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1:3], ('draft', None))
        self.assertIn('Synthetic retained caller', calls[0][0])


if __name__ == '__main__':
    unittest.main()
