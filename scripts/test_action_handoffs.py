"""Synthetic manual-send handoffs and restart recovery; no live actions."""
import copy
from pathlib import Path
import tempfile
import unittest

import escalations


HANDOFF = ('The pending Slack draft is still blocked from connector sending by the previously '
           'confirmed channel restriction. Please send the existing draft in #synthetic-escalations, '
           'then say `Post it` so I can locate the sent message and complete the OpsHub note.')
RESTRICTION = 'mcp_externally_shared_channel_restricted'


class ActionHandoffTests(unittest.TestCase):
    def test_named_channel_handoffs_are_not_missing_facts(self):
        for text in (HANDOFF,
                     'Send the saved Slack message in `#synthetic-escalations`, then click “Post it”.',
                     'Please send your pending draft manually in Slack, then type Post it.'):
            with self.subTest(text=text):
                self.assertEqual(escalations.native_question(text), '')
                self.assertEqual(escalations.retained_question(text), '')
                self.assertEqual(escalations.input_question({
                    'result':text, 'needs_input':True, 'input_question':text}), '')

    def test_independent_facts_and_offered_answers_survive(self):
        for question in ('Please provide the caller phone number.',
                         'Which caller is this?\n\n- Alex Example\n- Separate customer'):
            text = HANDOFF + ' ' + question
            parsed = escalations.native_question(text)
            self.assertIn(question.replace('\n\n', '\n'), parsed)
            self.assertNotIn('then say', parsed)
        for text in ('Please send the caller customer-page link.',
                     'Please send the existing draft after confirming which caller is correct.',
                     'Send the draft, then say Post it?\n- Yes\n- No'):
            self.assertTrue(escalations.native_question(text))

    def test_restart_keeps_explicit_post_bound_without_replaying_a_send(self):
        for question in ('', 'Please provide the caller phone number.'):
            for draft_id in (None, 'synthetic-draft'):
                with self.subTest(question=question, draft_id=draft_id), tempfile.TemporaryDirectory() as directory:
                    path = Path(directory) / 'workflows.json'
                    flows = escalations.Workflows(path)
                    calls = []
                    def initial(*args):
                        calls.append(args)
                        return {'status':'finished', 'session_id':'original-session',
                                'result':HANDOFF + (' ' + question if question else '')}
                    first = flows.execute('Synthetic caller +1 202-555-0110; escalate to Alex Example',
                                          initial, requested='send_and_post', request_id='original')
                    handle = first['workflow_id']
                    # Model an older saved question slot, not just new parsing.
                    state = {'stage':'needs_input', 'question':HANDOFF + (' ' + question if question else ''),
                             'blocker_code':RESTRICTION}
                    if draft_id:
                        state['draft_id'] = draft_id
                    flows.items[handle]['state'] = state
                    flows._save()
                    saved = path.read_bytes()
                    flows = escalations.Workflows(path)
                    self.assertEqual(path.read_bytes(), saved, 'Loading cannot rewrite or run the saved case')
                    before = copy.deepcopy(flows.items[handle])
                    self.assertEqual(len(calls), 1)
                    def post(*args):
                        calls.append(args)
                        return {'status':'finished', 'session_id':'original-session',
                                'result':'Slack delivery could not be verified. No note was posted.'}
                    response = flows.execute('', post, workflow_id=handle,
                                             action='post_note', request_id='explicit-post')
                    self.assertEqual(response['workflow_id'], handle)
                    self.assertNotIn('posted_note', response['workflow'])
                    if question:
                        self.assertEqual(len(calls), 1, 'Posting cannot answer an independent factual question')
                        self.assertIn(question, response['workflow']['question'])
                    else:
                        self.assertEqual(len(calls), 2)
                        self.assertEqual(calls[-1][:3], ('post it', 'post_note', before['session_id']))
                        self.assertNotEqual(response['workflow']['stage'], 'complete')
                    flows.execute('', post, workflow_id=handle,
                                  action='post_note', request_id='explicit-post')
                    self.assertEqual(len(calls), 1 if question else 2, 'Duplicate requests never replay')
