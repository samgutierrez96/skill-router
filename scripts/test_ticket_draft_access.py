"""Synthetic assignment guards; never load live credentials or post tickets."""
import copy
import unittest
from unittest.mock import Mock, patch

import server
import ticket_chats
import zendesk_review
from zendesk_status import draft_access
from test_support import isolate_app_state


class DraftAccessTests(unittest.TestCase):
    def api(self, owner=42, state='open'):
        api = Mock()
        api._request.side_effect = [
            {'ticket':{'id':5123456, 'status':state, 'assignee_id':owner}},
            {'user':{'id':42, 'role':'agent', 'active':True}}]
        return api

    def test_verified_assignment_allows_all_active_categories_with_exact_reads(self):
        for owner in (42, None, 43):
            for state in ('new', 'open', 'pending', 'hold'):
                with self.subTest(owner=owner, state=state):
                    api = self.api(owner, state)
                    access = draft_access('5123456', api_factory=lambda:api)
                    self.assertTrue(access['draft_allowed'])
                    self.assertEqual(api._request.call_args_list[0].args,
                        ('GET', '/api/v2/tickets/5123456.json'))
                    self.assertEqual(api._request.call_count, 1 if owner is None else 2)
                    self.assertTrue(all(call.args[0] == 'GET' for call in api._request.call_args_list))

    def test_elsewhere_allows_copy_but_not_operational_work(self):
        api = self.api(43)
        access = draft_access('5123456', api_factory=lambda:api)
        self.assertEqual(access['ownership'], 'elsewhere')
        self.assertTrue(access['draft_allowed'])
        self.assertNotIn('draft_blocker', access)
        for kind in ('incident_report','opshub_note'):
            self.assertFalse(server.ticket_actions.review_allowed({'kind':kind}, {**access, 'status':'open'}))
        self.assertEqual(api._request.call_count, 2)

    def test_solved_note_requires_same_requester_owner_and_status(self):
        for state,owner,requester,allowed in [('solved',42,9,True),('closed',42,9,False),
                ('open',42,9,False),('solved',43,9,False),('solved',42,8,False)]:
            api=self.api(owner,state)
            api._request.side_effect=[{'user':{'id':42,'role':'agent','active':True}}]
            ticket={'id':5123456,'status':state,'assignee_id':owner,'requester_id':requester}
            self.assertEqual(draft_access('5123456',ticket=ticket,api_factory=lambda:api,
                solved_note_requester=9)['draft_allowed'],allowed)

    def test_missing_mismatched_terminal_and_unverified_fail_closed(self):
        values = [
            [{'ticket':{'id':5123457, 'status':'open', 'assignee_id':42}}],
            [{'ticket':{'id':5123456, 'status':'open'}}],
            [{'ticket':{'id':5123456, 'status':'open', 'assignee_id':False}}],
            [{'ticket':{'id':5123456, 'status':'solved', 'assignee_id':42}}],
            [{'ticket':{'id':5123456, 'status':'open', 'assignee_id':42}},
             {'user':{'id':42, 'role':'agent', 'active':True, 'suspended':True}}],
            [zendesk_review.ReviewUnavailable('Synthetic offline')],
        ]
        for valueset in values:
            api = Mock(); api._request.side_effect = valueset
            self.assertFalse(draft_access('5123456', api_factory=lambda:api)['draft_allowed'])

    def test_preview_reuses_exact_ticket_but_verifies_actor(self):
        api = self.api()
        api._request.side_effect = [{'user':{'id':42, 'role':'admin', 'active':True}}]
        value = draft_access('5123456', ticket={'id':5123456, 'status':'open', 'assignee_id':43},
                             api_factory=lambda:api)
        self.assertEqual(value['ownership'], 'elsewhere')
        api._request.assert_called_once_with('GET', '/api/v2/users/me.json')


class DraftServerGuardTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_explicit_denial_still_blocks_typed_reply_and_revision_without_changing_saved_work(self):
        number = '5123456'
        old = server._ticket_chats.open(number)
        snapshot = {'ticket_id':number, 'checked_at':1, 'ownership':'yours', 'draft_allowed':True}
        handle = zendesk_review.snapshots.put(snapshot)
        blocked = {'ownership':'elsewhere', 'draft_allowed':False,
                   'draft_blocker':'Assigned elsewhere · Viewing only.'}
        for query, preview in [(ticket_chats.reply_check_query(number), handle),
                               (ticket_chats.reply_check_query(number), None),
                               ('Ticket #5123456', None), ('Revise the email reply.', None)]:
            with self.subTest(query=query, preview=preview), \
                 patch.object(server.zendesk_status, 'draft_access', return_value=blocked) as check, \
                 patch.object(server, 'run_owned_project') as model:
                result = server.execute_ticket_chat(query, number, 'synthetic-blocked', review_id=preview)
                self.assertEqual(result['status'], 'blocked')
                self.assertFalse(result['turn_submitted'])
                self.assertEqual(result['draft_access']['ownership'], 'elsewhere')
                model.assert_not_called()
                check.assert_called_once_with(number)
                self.assertEqual(server._ticket_chats.open(number), old)

    def test_guard_does_not_discard_saved_drafts_or_attempt_reuse(self):
        number = '5123456'
        server._ticket_chats.execute(number, 'Synthetic original', lambda *_:{
            'status':'finished', 'result':'```\nSaved reply.\n```\n\n```\nSaved note.\n```'}, request_id='original')
        old = copy.deepcopy(server._ticket_chats.open(number))
        with patch.object(server.zendesk_status, 'draft_access', return_value={
                'ownership':'unknown', 'draft_allowed':False, 'draft_blocker':'Assignment unavailable.'}), \
             patch.object(server, 'run_owned_project') as model:
            result = server.execute_ticket_chat(ticket_chats.reply_check_query(number), number, 'stale-reuse')
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(server._ticket_chats.open(number), old)
        model.assert_not_called()


if __name__ == '__main__':
    unittest.main()
