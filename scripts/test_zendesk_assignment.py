"""Synthetic assignment tests. No live credentials, reads, sends or posts."""
import copy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from test_zendesk_submit import FakeAPI, selection
import zendesk_assignment as assignment
import zendesk_submit as submit


class AssignmentAPI(FakeAPI):
    def __init__(self):
        super().__init__()
        self.ticket['group_id'] = 10
        self.groups = [{'id': 10, 'name': 'Support'}, {'id': 11, 'name': 'Transactions'}]
        self.memberships = [{'group_id': 10, 'user_id': 42}, {'group_id': 11, 'user_id': 45}]
        self.users = [{'id': 42, 'name': 'Alex Agent', 'email': 'alex@example.invalid', 'role': 'agent', 'active': True},
                      {'id': 45, 'name': 'Taylor Example', 'email': 'taylor@example.invalid', 'role': 'agent', 'active': True}]
        self.reads = []

    def _request(self, method, path):
        self.reads.append(path)
        if path.startswith('/api/v2/groups.json'): return {'groups': copy.deepcopy(self.groups)}
        if '/group_memberships/assignable.json' in path: return {'group_memberships': copy.deepcopy(self.memberships)}
        if '/users/show_many.json' in path: return {'users': copy.deepcopy(self.users)}
        return super()._request(method, path)


class AssignmentTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(); self.addCleanup(directory.cleanup)
        self.api = AssignmentAPI()
        self.actions = submit.TicketActions(Path(directory.name) / 'journal.sqlite3', lambda: self.api)

    def chosen(self, mode='internal_note'):
        chosen = selection(mode, 'unchanged')
        chosen['assignment'] = {'group_id': 11, 'assignee_id': 45}
        return chosen

    def test_options_show_current_assignment_and_verified_people_without_writes(self):
        result = self.actions.options('5123456')
        self.assertEqual(result['context']['assignment']['current'], {'group_id': 10, 'assignee_id': 42})
        self.assertEqual(result['context']['assignment']['users'][1]['group_ids'], [11])
        self.assertEqual(self.api.writes, [])

    def test_assignment_and_unchanged_internal_wording_are_one_approved_update(self):
        chosen = self.chosen(); chosen['body'] = 'Assigned to Taylor Example to arrange the requested action.'
        ready = self.actions.prepare('5123456', chosen)
        self.assertEqual(self.api.writes, [])
        self.assertEqual(ready['body'], chosen['body'])
        self.assertEqual(ready['plan']['assignment']['assignee_name'], 'Taylor Example')
        self.assertNotIn('assignment', ready['context'])
        with self.actions._connect() as db:
            self.assertNotIn('assignment', self.actions._load(db, ready['approval_id'], '5123456')['context'])
        result = self.actions.submit(ready['approval_id'], '5123456', chosen)
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(self.api.ticket['assignee_id'], 45)
        self.assertEqual(self.api.ticket['group_id'], 11)
        self.assertEqual(self.api.saved[0]['events'][0]['body'], chosen['body'])
        self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'confirmed')
        self.assertEqual(len(self.api.writes), 1)

    def test_assignment_only_is_allowed_and_posts_no_message(self):
        chosen = self.chosen('fields_only'); chosen['fields'] = {}
        self.api.ticket['custom_fields'][0]['value'] = 'agent'
        ready = self.actions.prepare('5123456', chosen)
        result = self.actions.submit(ready['approval_id'], '5123456', chosen)
        self.assertEqual(result['state'], 'confirmed')
        self.assertEqual(self.api.saved[0]['events'], [])

    def test_no_assignment_selection_never_adds_assignment_to_payload(self):
        ready = self.actions.prepare('5123456', selection())
        payload = {}; api = object.__new__(submit.SubmitAPI)
        api._request = lambda method, path, value: payload.update(value)
        api.put_submission(self.api.writes[0] if self.api.writes else {
            'id': ready['approval_id'], 'ticket_id': '5123456', 'selection': ready['selection'],
            'plan': ready['plan'], 'context': self.api.context('5123456')})
        self.assertNotIn('assignee_id', payload['ticket']); self.assertNotIn('group_id', payload['ticket'])

    def test_invalid_pair_unknown_agent_inactive_suspended_and_light_agent_block(self):
        for change in ('pair', 'unknown', 'inactive', 'suspended', 'light'):
            with self.subTest(change=change):
                self.setUp(); chosen = self.chosen()
                if change == 'pair': chosen['assignment']['group_id'] = 10
                elif change == 'unknown': chosen['assignment']['assignee_id'] = 999
                elif change == 'inactive': self.api.users[1]['active'] = False
                elif change == 'suspended': self.api.users[1]['suspended'] = True
                else: self.api.memberships.pop()
                with self.assertRaises(submit.ReviewUnavailable): self.actions.prepare('5123456', chosen)
                self.assertEqual(self.api.writes, [])

    def test_changed_assignment_after_review_requires_new_approval(self):
        chosen = self.chosen(); ready = self.actions.prepare('5123456', chosen)
        edited = copy.deepcopy(chosen); edited['assignment']['assignee_id'] = 42
        with self.assertRaises(submit.NoteConflict): self.actions.submit(ready['approval_id'], '5123456', edited)
        self.assertEqual(self.api.writes, [])

    def test_membership_or_selected_name_change_before_submit_invalidates_review(self):
        for change in ('membership', 'name'):
            with self.subTest(change=change):
                self.setUp(); chosen = self.chosen(); ready = self.actions.prepare('5123456', chosen)
                if change == 'membership': self.api.memberships.pop()
                else: self.api.users[1]['name'] = 'Different Example'
                self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'stale')
                self.assertEqual(self.api.writes, [])

    def test_uncertain_assignment_readback_never_confirms_wrong_assignee_or_retries(self):
        chosen = self.chosen(); ready = self.actions.prepare('5123456', chosen); self.api.fail = TimeoutError
        self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'unconfirmed')
        self.api.ticket['assignee_id'] = 42
        self.assertEqual(self.actions.verify(ready['approval_id'], '5123456')['state'], 'unconfirmed')
        self.api.ticket['assignee_id'] = 45
        self.assertEqual(self.actions.verify(ready['approval_id'], '5123456')['state'], 'confirmed')
        self.assertEqual(len(self.api.writes), 1)

    def test_explicit_unassigned_is_valid_only_when_required_fields_allow_it(self):
        chosen = self.chosen(); chosen['assignment']['assignee_id'] = None
        ready = self.actions.prepare('5123456', chosen)
        self.assertEqual(ready['plan']['assignment']['assignee_name'], 'Unassigned')
        chosen['status'] = 'solved'; chosen['custom_status_id'] = 700
        with self.assertRaisesRegex(submit.ReviewUnavailable, 'Assignee'): self.actions.prepare('5123456', chosen)

    def test_malformed_assignment_is_rejected_and_catalog_failure_preserves_other_actions(self):
        for value in (None, {}, {'group_id': True, 'assignee_id': 45}, {'group_id': 11, 'assignee_id': '45'},
                      {'group_id': 11, 'assignee_id': 45, 'requester_id': 999}):
            chosen = self.chosen(); chosen['assignment'] = value
            with self.subTest(value=value), self.assertRaises(submit.ReviewUnavailable): submit.choices(chosen)
        with patch.object(assignment, 'catalog', side_effect=submit.ReviewUnavailable('Synthetic failure')):
            self.assertFalse(self.actions.options('5123456')['context']['assignment']['available'])
            self.actions.prepare('5123456', selection())
            with self.assertRaises(submit.ReviewUnavailable): self.actions.prepare('5123456', self.chosen())
        self.assertEqual(self.api.writes, [])

    def test_catalog_pagination_is_bounded_and_ignores_remote_next_url(self):
        paths = []
        def read(method, path):
            paths.append(path)
            return {'groups': self.api.groups, 'next_page': 'https://untrusted.invalid/steal'}
        with patch.object(self.api, '_request', side_effect=read), self.assertRaises(submit.ReviewUnavailable):
            assignment.catalog(self.api)
        self.assertEqual(len(paths), 20)
        self.assertTrue(all(p.startswith('/api/v2/groups.json?per_page=100&page=') for p in paths))


if __name__ == '__main__': unittest.main()
