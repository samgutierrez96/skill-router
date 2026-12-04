"""Synthetic action menus and retained posting intent; no live actions."""
import copy
import unittest

import escalations
from test_escalation_receipts import native


POST = 'Post the OpsHub note using the verified ticket link'
MENU = 'Remaining choices:\n\n- ' + POST + '\n- Keep pending'


class PostingChoiceTests(unittest.TestCase):
    def test_declarative_menus_are_pending_questions_without_a_question_mark(self):
        for heading in ('Remaining choices:', '**Available options:**', 'Your choices:', 'Next options:', 'Options:'):
            for gap in ('\n', '\n\n'):
                menu = heading + gap + '- ' + POST + '\n- Keep pending'
                parsed = escalations.native_question('Ticket verified. OpsHub note remains unposted.\n\n' + menu)
                self.assertEqual(parsed, heading + '\n- ' + POST + '\n- Keep pending')
                self.assertTrue(escalations.selected_note_post_choice(POST, parsed))
                self.assertTrue(escalations.selected_note_post_choice('post it', parsed))

    def test_observed_lists_quotes_and_unfilled_or_invalid_menus_are_not_choices(self):
        for text in ('Matched profiles:\n- Alex Example\n- Jordan Example',
                     'Remaining choices:', 'Options:\nNo options were returned.',
                     '```\n' + MENU + '\n```', '> Remaining choices:\n> - Post note\n> - Keep pending',
                     'Options:\n- Keep pending\n- Keep pending', 'Options:\n- ' + 'x' * 121):
            self.assertEqual(escalations.native_question(text), '', text)
        for query in ('Keep pending', 'check again', 'Why must I post it?',
                      'The caller said post it.', '"post it"', 'Do not post it.'):
            self.assertFalse(escalations.selected_note_post_choice(query, MENU), query)

    def test_menu_selection_posts_once_in_same_session_after_a_read_only_recheck(self):
        for command, action in ((POST, 'reply'), ('post it', 'reply'), ('', 'post_note')):
            with self.subTest(command=command, action=action):
                flows = escalations.Workflows()
                calls = []
                def waiting(*args):
                    calls.append(args)
                    return {'status':'finished', 'session_id':'retained-session',
                            'result':'Ticket verified. OpsHub note remains unposted.\n\n' + MENU}
                first = flows.execute('Escalate to Example Advisor', waiting,
                    requested='send_and_post', request_id='initial', source_revision='stable')
                handle = first['workflow_id']
                self.assertEqual(first['workflow']['stage'], 'needs_input')
                before = copy.deepcopy(flows.items[handle])
                checked = flows.execute('check again', waiting, workflow_id=handle,
                    action='reply', request_id='check', source_revision='stable')
                self.assertEqual(calls[-1][1:3], ('recheck', 'retained-session'))
                self.assertIn('This turn is read-only', calls[-1][0])
                self.assertNotIn('posted_note', checked['workflow'])
                self.assertEqual(flows.items[handle]['mode'], before['mode'])
                def finish(*args):
                    calls.append(args)
                    return native()
                posted = flows.execute(command, finish, workflow_id=handle,
                    action=action, request_id='post', source_revision='stable')
                self.assertEqual(calls[-1][1:3], ('post_note', 'retained-session'))
                self.assertEqual(len(calls), 3, 'One selected answer, not another verification turn')
                self.assertEqual(posted['workflow']['stage'], 'complete')
                self.assertTrue(posted['workflow']['posted_note'])
                flows.execute(command, finish, workflow_id=handle,
                    action=action, request_id='post', source_revision='stable')
                self.assertEqual(len(calls), 3, 'Duplicate request cannot replay a post')
                duplicate = flows.execute('post it', finish, workflow_id=handle,
                    action='reply', request_id='new-post-request', source_revision='stable')
                self.assertEqual(duplicate['status'], 'error')
                self.assertEqual(len(calls), 3, 'A new request cannot repost a completed note')

    def test_keep_pending_is_not_a_note_post_selection(self):
        flows = escalations.Workflows()
        first = flows.execute('post it', lambda *args: {
            'status':'finished', 'session_id':'retained', 'result':MENU}, request_id='initial')
        calls = []
        reply = flows.execute('Keep pending', lambda *args:calls.append(args) or {
            'status':'finished', 'session_id':'retained', 'result':'Kept pending. Nothing changed.'},
            workflow_id=first['workflow_id'], action='reply', request_id='pending')
        self.assertEqual(calls[0][0], 'Keep pending', 'The operator decision is not rewritten to post it')
        self.assertEqual(calls[0][2], 'retained')
        self.assertNotIn('posted_note', reply['workflow'])

    def test_post_aliases_cannot_answer_an_independent_identity_question(self):
        question = 'Which caller is this?\n- Alex Example\n- Jordan Example\n\n' + MENU
        for command, action in (('post it', 'reply'), (POST, 'reply'), ('', 'post_note'), ('proceed', 'reply')):
            with self.subTest(command=command, action=action):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to Example Advisor', lambda *args: {
                    'status':'finished', 'session_id':'retained', 'result':question}, request_id='initial')
                reply = flows.execute(command, lambda *args:self.fail('Independent identity is unanswered'),
                    workflow_id=first['workflow_id'], action=action, request_id='follow-up')
                self.assertEqual(reply['workflow']['stage'], 'needs_input')
                self.assertIn('Which caller', reply['workflow']['question'])
                self.assertNotIn('posted_note', reply['workflow'])

    def test_action_menu_does_not_bypass_an_uncertain_attempt_or_stale_view(self):
        for guard in ('uncertain_attempt', 'stale_view'):
            flows = escalations.Workflows()
            first = flows.execute('Escalate to Example Advisor', lambda *args: {
                'status':'finished', 'session_id':'retained', 'result':MENU}, request_id='initial')
            item = flows.items[first['workflow_id']]
            if guard == 'uncertain_attempt':
                item['post_completion_attempt'] = {'state':'submitting'}
            else:
                item['post_completion'] = {'token':'current', 'workflow_id':first['workflow_id']}
            response = flows.execute(POST, lambda *args:self.fail('Posting guard was bypassed'),
                workflow_id=first['workflow_id'], action='reply', request_id='post')
            self.assertEqual(response['status'], 'needs_input')
            self.assertNotIn('posted_note', response['workflow'])


if __name__ == '__main__':
    unittest.main()
