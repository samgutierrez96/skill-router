"""Escalation references in subsequent draft evidence; synthetic state only.

These checks verify transport/isolation, not a model's wording decisions.
"""
import copy
import json
import unittest
from unittest.mock import patch

import server
import ticket_chats
import workflow_switch
from test_support import isolate_app_state


TICKET = '5123456'
OTHER = '5123457'
SLACK = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'
FILED = 'https://example.atlassian.net/browse/TEST-42'
PAIR = '```\nSynthetic customer update.\n```\n\n```\nSynthetic internal note.\n```'


class TicketEscalationReferencesTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        server._ticket_chats.execute(TICKET, 'Synthetic question',
            lambda *_:{'status':'finished', 'result':PAIR}, request_id='initial')
        server._ticket_chats.open(OTHER)
        self.reference = {'ticket_id':TICKET,
            'context_version':server._ticket_chats.open(TICKET)['context_version']}

    def escalation(self, identity='escalation', *, ticket=TICKET, workflow='flow', stage='complete'):
        history = server._chat_history
        history.start(identity, 'Synthetic escalation request', {'workflow_route':'xa-quick-slack'})
        if ticket:
            history.items[identity]['ticketEscalation'] = {**self.reference, 'ticket_id':ticket}
        history.finish(identity, {'route':'xa-quick-slack', 'status':'finished', 'workflow_id':workflow,
            'workflow':{'stage':stage, 'slack_url':SLACK if stage == 'complete' else ''},
            'result':'Synthetic filed escalation: ' + FILED,
            'incident_receipts':[{'report_token':'synthetic-report', 'state':'created'}]})

    def test_later_draft_receives_same_case_evidence_without_dispatching_or_mutating_child(self):
        self.escalation()
        self.escalation('other', ticket=OTHER, workflow='other-flow')
        self.escalation('unbound', ticket=None, workflow='unbound-flow')
        before = copy.deepcopy(server._chat_history.items)
        other = copy.deepcopy(server._ticket_chats.items[OTHER])
        with patch.object(server, 'run_owned_project', return_value={
                'status':'finished', 'result':PAIR}) as model, \
             patch.object(server.zendesk_disposition, 'prepare', return_value=None), \
             patch.object(server, 'execute_with_codex', side_effect=AssertionError('No escalation replay')):
            result = server.execute_ticket_chat('Revise the internal note.', TICKET, 'revision')
        self.assertEqual(result['status'], 'finished', result)
        prompt = model.call_args.args[0]
        evidence = json.loads(prompt.split('Do not rerun the related workflow:\n', 1)[1])
        self.assertEqual(evidence['ticket_id'], TICKET)
        self.assertEqual(len(evidence['related_workflows']), 1)
        outcome = evidence['related_workflows'][0]['turns'][0]['outcome']
        self.assertEqual(outcome['workflow']['slack_url'], SLACK)
        self.assertIn(FILED, outcome['result'])
        self.assertEqual(outcome['incident_receipts'][0]['report_token'], 'synthetic-report')
        self.assertNotIn('other-flow', prompt)
        self.assertNotIn('unbound-flow', prompt)
        self.assertIsNone(model.call_args.kwargs['resume_thread'])
        self.assertEqual(server._chat_history.items, before)
        self.assertEqual(server._ticket_chats.items[OTHER], other)

    def test_saved_outcome_survives_history_reload_and_ticket_draft_changes(self):
        self.escalation()
        server._ticket_chats.execute(TICKET, 'Synthetic new draft',
            lambda *_:{'status':'finished', 'result':PAIR}, request_id='new-draft')
        server._chat_history = server.chat_history.ChatHistory(server._chat_history.path)
        before = server._chat_history.path.read_bytes()
        evidence = json.loads(workflow_switch.retained_ticket_outcomes(server._chat_history, TICKET))
        self.assertEqual(evidence['related_workflows'][0]['turns'][0]['request_id'], 'escalation')
        self.assertEqual(server._chat_history.path.read_bytes(), before, 'Read only; no continuation')

    def test_prepared_and_uncertain_outcomes_are_not_promoted_to_sent(self):
        for stage in ('prepared', 'uncertain', 'blocked'):
            self.escalation(stage, workflow=stage, stage=stage)
        evidence = json.loads(workflow_switch.retained_ticket_outcomes(server._chat_history, TICKET))
        self.assertEqual({item['turns'][0]['outcome']['workflow']['stage']
                          for item in evidence['related_workflows']}, {'prepared', 'uncertain', 'blocked'})
        self.assertNotIn(SLACK, json.dumps(evidence))

    def test_conflicting_parent_cannot_import_another_ticket(self):
        self.escalation()
        self.escalation('conflict', ticket=OTHER)
        with self.assertRaisesRegex(ValueError, 'conflicting original ticket'):
            workflow_switch.retained_ticket_outcomes(server._chat_history, TICKET)

    def test_no_bound_child_does_not_add_context(self):
        self.escalation(ticket=OTHER)
        self.escalation('unbound', ticket=None, workflow='unbound')
        self.assertIsNone(workflow_switch.retained_ticket_outcomes(server._chat_history, TICKET))

    def test_bounded_evidence_fails_visibly_instead_of_silently_dropping_links(self):
        self.escalation()
        server._chat_history.items['escalation']['data']['result'] = 'x' * 80001
        with self.assertRaisesRegex(ValueError, 'too large'):
            workflow_switch.retained_ticket_outcomes(server._chat_history, TICKET)

    def test_local_field_save_does_not_rehydrate_or_regenerate(self):
        chat = server._ticket_chats.open(TICKET)
        with patch.object(workflow_switch, 'retained_ticket_outcomes', side_effect=AssertionError('Local edit only')):
            result = server.execute_ticket_chat('Set the internal note to exactly "Exact operator text."',
                TICKET, 'exact', exact_binding=chat['draft_binding'])
        self.assertEqual(result['model_calls'], 0)
        self.assertIn('Exact operator text.', result['result'])

    def test_identical_draft_text_cannot_hide_distinct_same_ticket_report_receipts(self):
        turns = [{'role':'assistant', 'status':'finished', 'text':PAIR,
            'ticket_action':{'report_receipts':[{'report_token':token}], 'note_receipts':[]}}
            for token in ('first-report', 'second-report')]
        before = copy.deepcopy(turns)
        prompt = ticket_chats.draft_context_query('Revise the internal note.', turns, edit=True)
        payload = json.loads(prompt.split('Saved ticket conversation (JSON):\n', 1)[1]
                             .split('\n\nCurrent operator request', 1)[0])
        self.assertEqual([turn['ticket_action']['report_receipts'][0]['report_token']
                          for turn in payload], ['first-report', 'second-report'])
        self.assertEqual(turns, before)


if __name__ == '__main__':
    unittest.main()
