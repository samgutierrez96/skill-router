"""Synthetic draft review, action isolation and lossless prompt reduction checks."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import conversation_snapshot
import server
import workflow_feedback as feedback
from ticket_chats import draft_context_query, reply_check_query, latest_draft
from test_support import isolate_app_state

TICKET = '5123456'
QUESTION = 'Did they need assistance with anything? Am I missing something here? Did you catch everything?'
OLD = '```\nHi Alex, thanks for correcting the name.\n```\n\n```\nCustomer corrected their name.\n```'
NEW = '```\nHi Alex, could you confirm the property type for your offer inquiry?\n```\n\n```\nOffer inquiry remains unresolved; property type is unconfirmed.\n```\n\nThe earlier draft missed the underlying inquiry.'


class CompletenessTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_natural_review_and_instruction_boundaries(self):
        for query in (QUESTION, 'Did you catch everything?', 'Did we miss anything?',
                      'Is anything missing?', 'Please review the draft for completeness.'):
            self.assertTrue(feedback.is_ticket_draft_edit(query), query)
            self.assertTrue(feedback.requires_ticket_draft(query, has_session=True), query)
            self.assertFalse(conversation_snapshot.context_question(query), query)
        for query in ('Customer said "Did you catch everything?"', '> Did you catch everything?',
                      '```\nDid you catch everything?\n```', 'Did you catch everything? Send it.',
                      'Did we miss anything? Save this rule.', 'Did you catch everything? Just explain.',
                      "Did you catch everything? Don't change the draft."):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)
        self.assertTrue(conversation_snapshot.context_question('Did you catch everything? Just explain.'))
        self.assertTrue(conversation_snapshot.context_question("Did you catch everything? Don't change the draft."))
        self.assertFalse(conversation_snapshot.context_question('Did you catch everything? Send it.'))

    def seed(self):
        server._ticket_chats.execute(TICKET, reply_check_query(TICKET),
            lambda q,s: {'status':'finished','session_id':'old-check','result':OLD,'reply_check_draft':True},
            request_id='initial', reply_check=True, instruction_mode='old', source_revision='old')

    def test_review_returns_pair_in_one_isolated_turn_even_after_source_change(self):
        self.seed()
        with patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'review-drafts', 'result':NEW}) as run:
            result = server.execute_ticket_chat(QUESTION, TICKET, 'review')
            self.assertTrue(result['draft_edit'])
            self.assertTrue(result['draft_edit_draft'])
            self.assertEqual(result['status'], 'finished')
            self.assertEqual(result['result'], NEW)
            self.assertIsNone(run.call_args.kwargs['resume_thread'])
            self.assertEqual(run.call_args.kwargs['runtime_scope'], 'zendesk:'+TICKET+':draft-edit')
            self.assertIn(OLD, json.loads(run.call_args.args[0].split('Saved ticket conversation (JSON):\n')[1]
                          .split('\n\nCurrent operator request')[0])[1]['text'])
            self.assertIn('do not send, post, update records', run.call_args.args[0])
            server.execute_ticket_chat(QUESTION, TICKET, 'review')
            self.assertEqual(run.call_count, 1, 'No duplicate turn for the same request ID')
        self.assertEqual(latest_draft(server._ticket_chats.open(TICKET)['turns'])['text'], NEW)
        self.assertIsNone(server._ticket_chats.items[TICKET]['session_id'])

    def test_assignee_fact_correction_bypasses_stale_action_session(self):
        self.seed()
        server._ticket_chats.items[TICKET].update(session_id='stale-action',instruction_mode='old',source_revision='old')
        query='thats incorrect I assigned the ticket to Taylor Example after you let me know to assign it to them'
        corrected='```\nOriginal customer reply.\n```\n\n```\nAssigned to Taylor Example for follow-up. Signing and document return remain unconfirmed.\n```'
        with patch.object(server,'run_project',return_value={
                'status':'finished','thread_id':'isolated-fact-edit','result':corrected}) as run:
            result=server.execute_ticket_chat(query,TICKET,'fact-correction')
        self.assertEqual(result['status'],'finished')
        self.assertTrue(result['draft_edit_draft'])
        self.assertNotIn('needs_clean_session',result)
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(run.call_args.kwargs['runtime_scope'],'zendesk:'+TICKET+':draft-edit')
        self.assertEqual(server._ticket_chats.items[TICKET]['session_id'],'stale-action')

    def test_prose_only_failure_is_not_a_successful_revision_or_auto_retried(self):
        self.seed()
        prose = 'The earlier draft missed an unresolved offer inquiry.'
        with patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'incomplete-review', 'result':prose}) as run:
            result = server.execute_ticket_chat(QUESTION, TICKET, 'failed-review')
        self.assertEqual(run.call_count, 1)
        self.assertEqual(result['status'], 'contract_error')
        self.assertFalse(result['draft_edit_draft'])
        self.assertEqual(result['result'], prose)
        self.assertEqual(latest_draft(server._ticket_chats.open(TICKET)['turns'])['text'], OLD)

    def test_explicit_explanation_does_not_require_new_drafts(self):
        self.seed()
        with patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'explanation', 'result':'The offer inquiry was missed.'}) as run:
            result = server.execute_ticket_chat(QUESTION+' Just explain.', TICKET, 'explanation')
        self.assertTrue(result['context_only'])
        self.assertEqual(result['status'], 'finished')
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(latest_draft(server._ticket_chats.open(TICKET)['turns'])['text'], OLD)

    def test_exact_duplicate_drafts_reduce_prompt_without_losing_operator_or_unique_evidence(self):
        large = '```\n'+('Synthetic draft text. '*1000)+'\n```\n\n```\nSynthetic note.\n```'
        turns = []
        for i in range(12):
            turns.extend([{'role':'user','text':f'Keep correction {i}.'},
                          {'role':'assistant','status':'finished','text':large}])
        turns.extend([{'role':'assistant','status':'error','text':'Required lookup unavailable.'},
                      {'role':'assistant','status':'finished','text':NEW}])
        original = copy.deepcopy(turns)
        prompt = draft_context_query(QUESTION, turns, edit=True)
        payload = json.loads(prompt.split('Saved ticket conversation (JSON):\n')[1]
                             .split('\n\nCurrent operator request')[0])
        self.assertLess(len(prompt), len(json.dumps(turns))/4)
        self.assertEqual([x for x in payload if x['role']=='user'], [x for x in turns if x['role']=='user'])
        self.assertEqual(sum(x['text']==large for x in payload), 1)
        self.assertIn('Required lookup unavailable.', prompt)
        self.assertIn('property type is unconfirmed', prompt)
        self.assertEqual(turns, original, 'Compaction never rewrites history')


if __name__ == '__main__':
    unittest.main()
