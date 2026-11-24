"""Handled status and exact cross-conversation note observations: synthetic only."""
import copy
from datetime import datetime, timezone
import unittest
from unittest.mock import patch

import chat_continuity
import note_receipts
import note_status
import server
import test_note_status as note_fixtures
from test_note_status import BODY, NOTE, QUERY, URL, CUSTOMER
from test_support import isolate_app_state


class HandledNoteStatusTests(unittest.TestCase):
    route = 'xa-notes'
    reader = note_fixtures.ReadTests.reader

    def setUp(self):
        isolate_app_state(self)
        note_fixtures.ReadTests.setUp(self)
        self.history = server._chat_history
        self.flow = {'created':self.started, 'mode':'send_and_post', 'running':False,
            'state':{'stage':'integration_blocked', 'message':'Slack delivery is unconfirmed.'},
            'note_targets':{}, 'case_links':[]}
        server._escalation_workflows.items['original-flow'] = self.flow
        data = dict(status='partial', route=self.route, result=NOTE, task_post_requested=True,
            needs_input=True, input_question='Which email should remain primary?')
        if self.route == 'xa-notes':
            data['notes_chat'] = {'id':'original-session', 'call_id':'original-call', 'attention':True}
        else:
            data.update(workflow_id='original-flow', workflow=copy.deepcopy(self.flow['state']))
        self.history.start('original', QUERY, {'workflow_route':self.route, **({'workflow_id':'original-flow'}
            if self.route == 'xa-quick-slack' else {})})
        self.history.finish('original', data)
        self.history.items['original']['createdAt'] = self.started*1000
        self.origin = self.history.conversation_key(self.history.items['original'])
        self.done = chat_continuity.complete(self.history, {'request_id':'original', 'original_workflow_id':self.origin})['request_id']
        self.version = self.history.items[self.done]['updatedAt']

    def check(self, reader=None):
        with patch.object(note_status.client, 'call', side_effect=reader or self.reader), \
                patch.object(server, 'run_project') as model, patch.object(server, 'read_last_project_turn') as runtime:
            result = server.check_saved_note_status(self.done, self.version)
        model.assert_not_called(); runtime.assert_not_called()
        return result

    def related(self, *, body=BODY, query=QUERY, offset=-180, note_id='synthetic-note', target=URL):
        self.history.start('related', query, {'workflow_route':'xa-notes'})
        self.history.finish('related', dict(status='finished', route='xa-notes', result='```\n'+body+'\n```',
            notes_chat={'id':'another-session', 'call_id':'another-call'}, post_status='posted',
            post_receipt={'note_id':note_id, 'customer_url':target, 'body_sha256':note_receipts.body_hash(body)}))
        self.history.items['related']['createdAt'] = (self.started+offset)*1000
        self.notes[0]['createdAt'] = datetime.fromtimestamp(self.started-120, timezone.utc).isoformat()

    def test_done_checks_original_note_without_reopening_or_altering_work(self):
        before = copy.deepcopy(self.history.items)
        prefs = copy.deepcopy(self.history.preferences)
        flow = copy.deepcopy(self.flow)
        response = self.check()
        self.assertEqual(response['state'], 'confirmed')
        self.assertTrue(response['read_only'])
        saved = response['run']
        self.assertEqual(saved['updatedAt'], self.version)
        observed = saved['data']['note_observation']
        self.assertFalse(observed['related'])
        self.assertEqual(observed['receipt']['note_id'], 'synthetic-note')
        self.assertEqual(saved['data']['response_kind'], 'local_completion')
        self.assertNotIn('post_receipt', saved['data'], 'Observation is not a receipt for an action by this turn')
        self.assertEqual(self.history.preferences, prefs)
        self.assertEqual(self.flow, flow)
        after = copy.deepcopy(self.history.items)
        after[self.done]['data'].pop('note_observation')
        self.assertEqual(before, after, 'No new turn, work version, unread marker or workflow mutation')
        restored = server.chat_history.ChatHistory(self.history.path)
        self.assertEqual(restored.items[self.done]['data']['note_observation'], observed)

    def test_earlier_matching_conversation_is_read_back_and_labelled_separately(self):
        self.related()
        response = self.check()
        observed = response['run']['data']['note_observation']
        self.assertEqual(response['state'], 'confirmed')
        self.assertTrue(observed['related'])
        self.assertEqual(observed['source_request_id'], 'related')
        self.assertIn('another conversation', observed['message'])
        self.assertEqual(len(self.calls), 3, 'Another conversation cannot select this caller without a unique current match')
        self.assertEqual(self.calls[1][1]['operation_name'], 'GetRespondToSmsCustomer')

    def test_same_address_and_caller_but_different_note_never_counts(self):
        self.related(body=BODY.replace('Offer status.', 'A separate appointment.'))
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_same_note_on_another_caller_never_counts(self):
        self.related(query=QUERY.replace('0142', '0143'))
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_an_older_identical_note_is_not_evidence_for_a_new_call(self):
        self.related(offset=-86400)
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_current_profile_must_still_match_original_caller(self):
        self.related()
        self.profile['primaryPhoneNumber']['number']['value'] = '+12025550143'
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_shared_contact_on_multiple_current_customers_does_not_borrow_a_target(self):
        self.related()
        self.customers.append({**self.customers[0], 'uuid':'00000000-0000-4000-8000-000000000043'})
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_changed_live_note_never_confirms_by_address_only(self):
        self.related()
        self.notes[0]['body'] = BODY.replace('Offer status.', 'Different discussion.')
        self.assertEqual(self.check()['state'], 'unconfirmed')

    def test_deleted_receipt_note_or_unavailable_connection_stays_unverified(self):
        self.related()
        self.notes = []
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.assertTrue(self.history.preferences[self.origin]['closed'])

    def test_connection_failure_is_saved_as_unknown_not_not_posted(self):
        def unavailable(name, args):
            raise note_status.ReviewUnavailable('Synthetic connection unavailable')
        result = self.check(unavailable)
        self.assertEqual(result['state'], 'unavailable')
        self.assertIn('Posting not verified', result['message'])
        self.assertNotIn('post_status', result['run']['data'])
        self.assertTrue(self.history.preferences[self.origin]['closed'])

    def test_multiple_matching_receipts_remain_ambiguous(self):
        self.related()
        other = copy.deepcopy(self.history.items['related']['data']['post_receipt'])
        other['note_id'] = 'another-note'
        self.history.items['related']['data']['note_receipts'] = [other]
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.assertEqual(self.calls, [])

    def test_no_saved_note_returns_unverified_without_any_connector_read(self):
        self.history.items['original']['data']['result'] = 'Please provide the original caller details.'
        result = self.check()
        self.assertEqual(result['state'], 'unconfirmed')
        self.assertIn('no complete note', result['message'])
        self.assertEqual(self.calls, [])

    def test_stale_version_reopen_new_work_and_foreign_request_fail_closed(self):
        with self.assertRaises(ValueError):
            server.check_saved_note_status(self.done, self.version+1)
        self.history.update_display(self.origin, handled=False)
        with self.assertRaises(ValueError): self.check()
        self.assertEqual(self.calls, [])

    def test_reopen_during_read_cannot_save_an_observation(self):
        def raced(name, args):
            result = self.reader(name, args)
            self.history.preferences[self.origin].pop('handled', None)
            return result
        with self.assertRaises(ValueError): self.check(raced)
        self.assertNotIn('note_observation', self.history.items[self.done]['data'])

    def test_related_correction_during_read_cannot_save_an_observation(self):
        self.related()
        def raced(name, args):
            result = self.reader(name, args)
            self.history.items['related']['data']['note_correction'] = {'state':'ready'}
            return result
        with self.assertRaises(ValueError): self.check(raced)
        self.assertNotIn('note_observation', self.history.items[self.done]['data'])

    def test_legacy_mark_handled_checks_without_changing_its_work_version(self):
        self.history.items.pop(self.done)
        self.history.preferences.pop(self.origin)
        self.history.update_display(self.origin, handled=True)
        self.done = 'original'
        self.version = self.history.items[self.done]['updatedAt']
        before = copy.deepcopy(self.history.items['original']['data'])
        result = self.check()
        self.assertEqual(result['state'], 'confirmed')
        after = copy.deepcopy(self.history.items['original']['data'])
        after.pop('note_observation')
        self.assertEqual(after, before, 'The pending identity question and workflow blockers survive')


class HandledEscalationNoteStatusTests(HandledNoteStatusTests):
    route = 'xa-quick-slack'

    def test_multiple_original_customer_targets_do_not_guess(self):
        self.flow['note_targets'] = {URL:'0'*64, URL+'0':'0'*64}
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.assertEqual(self.calls, [])

    def test_reviewed_draft_and_recovery_blockers_are_not_masked(self):
        self.flow['reviewed_draft'] = {'result':'Synthetic changed note'}
        self.assertEqual(self.check()['state'], 'unconfirmed')
        self.assertEqual(self.calls, [])


if __name__ == '__main__': unittest.main()
