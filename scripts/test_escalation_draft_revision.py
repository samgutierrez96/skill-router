"""Retained fictional draft edits, no live providers or action tools."""
import copy
import unittest
import escalations
import server
from test_escalations import result


CORRECTION = ("ok we need to fix the slack message and note. seller called to discuss their final offer. "
              "I added their agent's info to the property for contact with the agent or seller. "
              "escalate to Example Advisor.")


class DraftRevisionTests(unittest.TestCase):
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
