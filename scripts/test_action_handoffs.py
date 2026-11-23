"""Synthetic action-handoff regressions; no live records, browsers or sends."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

import escalations


REMINDER = ('Draft in #synthetic-escalations — not sent. The connector blocked sending; '
            'the OpsHub note remains unposted. Send the draft, then click Post it.')
QUESTION = 'Please provide the calling agent phone number or customer link.'
CHOICES = 'Which caller is this?\n\n- Alex Example\n- Separate customer'


class ActionHandoffTests(unittest.TestCase):
    def test_action_handoffs_are_not_requests_for_an_operator_answer(self):
        for reminder in (REMINDER, 'Send it in Slack, then click Post it.',
                         'Send the draft, then say `Post it`.',
                         'Send this message in Slack and type Post it.',
                         'Please send the Slack message manually, then press “Post OpsHub note”.'):
            with self.subTest(reminder=reminder):
                self.assertEqual(escalations.native_question(reminder), '')
                self.assertEqual(escalations.input_question({'result':reminder}), '')

    def test_structured_and_legacy_false_questions_are_cleared_not_claimed_complete(self):
        for metadata in ({'needs_input':True, 'input_question':REMINDER},
                         {'marker':True}):
            result = {'status':'finished', 'result':REMINDER}
            if metadata.get('marker'):
                result['result'] += '\nROUTER_INPUT: ' + json.dumps({'question':REMINDER})
            else:
                result.update(metadata)
            self.assertEqual(escalations.input_question(result), '')
            self.assertFalse(result.get('needs_input'))
            self.assertFalse(result.get('input_question'))
            self.assertIn('note remains unposted', result['result'])
            self.assertNotIn('posted_note', result)

    def test_real_questions_survive_on_the_same_line_or_after_a_handoff(self):
        for question in (QUESTION, CHOICES, 'Please send the customer-page link.'):
            for separator in (' ', '\n\n'):
                response = REMINDER + separator + question
                parsed = escalations.input_question({'result':response})
                self.assertIn(question.replace('\n\n', '\n'), parsed)
                self.assertNotIn('then click Post it', parsed)
        for question in ('Send the draft, then click Post it.\n\n- Continue\n- Keep pending',
                         'Please choose the primary email.\n- first@example.invalid\n- second@example.invalid'):
            self.assertIn(question.replace('\n\n', '\n'), escalations.native_question(question))

    def test_stale_false_question_allows_only_explicit_note_continuation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'escalations.json'
            flows = escalations.Workflows(path)
            first = flows.execute('Escalate to Alex Example', lambda *args: {
                'status':'finished', 'session_id':'retained-synthetic', 'result':REMINDER,
                'blockers':['slack_channel_restricted'],
                'escalation_evidence':{'draft':{'draft_id':'synthetic-draft'}}},
                requested='send_and_post', request_id='prepare', source_revision='same')
            identity = first['workflow_id']
            flows.items[identity]['state'].update(stage='needs_input', question=REMINDER)
            flows._save()
            flows = escalations.Workflows(path)
            before = copy.deepcopy(flows.items)
            self.assertEqual(flows.items, before, 'Loading never resumes an action')
            calls = []
            response = flows.execute('', lambda *args:calls.append(args) or {
                'status':'partial', 'session_id':'retained-synthetic',
                'result':'Blocked: synthetic note connection unavailable.'},
                workflow_id=identity, action='post_note', request_id='post', source_revision='same')
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][:3], ('post it', 'post_note', 'retained-synthetic'))
            self.assertNotEqual(response['workflow']['stage'], 'complete')
            self.assertNotIn('posted_note', response['workflow'])
            self.assertEqual(flows.items[identity]['sent_slack_urls'], [])
            flows.execute('', lambda *args:self.fail('Duplicate request replayed'),
                workflow_id=identity, action='post_note', request_id='post', source_revision='same')

    def test_false_question_repair_does_not_bypass_independent_choices_or_send_restrictions(self):
        for question in (QUESTION, CHOICES):
            flows = escalations.Workflows()
            first = flows.execute('Escalate to Alex Example', lambda *args: {
                'status':'finished', 'session_id':'retained-synthetic',
                'result':REMINDER+'\n\n'+question}, request_id='prepare')
            handle = first['workflow_id']
            flows.items[handle]['state'].update(stage='needs_input',question=REMINDER+'\n\n'+question)
            blocked = flows.execute('', lambda *args:self.fail('Independent choice bypassed'),
                workflow_id=handle, action='post_note', request_id='post')
            self.assertEqual(blocked['workflow']['stage'], 'needs_input')
            self.assertIn(question.replace('\n\n', '\n'), blocked['workflow']['question'])
        flows = escalations.Workflows()
        first = flows.execute('Escalate to Alex Example', lambda *args: {
            'status':'finished', 'session_id':'retained-synthetic', 'result':REMINDER,
            'blockers':['slack_channel_restricted']}, request_id='prepare')
        flows.items[first['workflow_id']]['state']['question'] = REMINDER
        blocked = flows.execute('', lambda *args:self.fail('Restricted send replayed'),
            workflow_id=first['workflow_id'], action='send_and_post', request_id='send')
        self.assertEqual(blocked['workflow']['blocker_code'], 'mcp_externally_shared_channel_restricted')


if __name__ == '__main__':
    unittest.main()
