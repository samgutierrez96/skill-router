"""Synthetic reply metadata only. No connector calls or live writes."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ticket_activity as activity
from zendesk_review import ReviewUnavailable


class FakeAPI:
    session_hash = 'synthetic-reply-session'

    def __init__(self):
        self.calls = []
        self.stamp = 'synthetic-stamp'
        self.requester = 42
        self.rows = [{'id':2, 'author_id':42, 'public':True}, {'id':1, 'author_id':43, 'public':True}]
        self.missing = False
        self.fail = False

    def _request(self, method, path):
        assert method == 'GET'
        self.calls.append(path)
        if '/show_many.' in path:
            return {'tickets':[] if self.missing else [{'id':5123456, 'requester_id':self.requester, 'updated_at':self.stamp}]}
        assert path == '/api/v2/tickets/5123456/comments.json?sort_order=desc&per_page=20'
        if self.fail:
            raise ReviewUnavailable('Synthetic offline state')
        return {'comments':self.rows}


class ReplyActivityTests(unittest.TestCase):
    def setUp(self):
        activity._cache.clear()
        self.api = FakeAPI()

    def read(self):
        return activity.read_activity(['5123456'], lambda:self.api)['tickets'][0]

    def test_only_a_public_requester_followup_is_a_reply(self):
        ticket = {'requester_id':42}
        inbound = {'author_id':42, 'public':True}
        agent = {'author_id':43, 'public':True}
        note = {'author_id':42, 'public':False}
        for rows, expected in [([inbound],False), ([inbound,agent],True),
                               ([agent,inbound],False), ([note,inbound],False),
                               ([note,inbound,agent],True), ([],False)]:
            with self.subTest(rows=rows):
                self.assertEqual(activity.reply_received(ticket, {'comments':rows}), expected)
        self.assertFalse(activity.reply_received(ticket, {'comments':[inbound], 'next_page':'opaque'}))
        with self.assertRaises(ReviewUnavailable):
            activity.reply_received({}, {'comments':[inbound,agent]})
        with self.assertRaises(ReviewUnavailable):
            activity.reply_received(ticket, {'comments':'invalid'})

    def test_cache_is_session_requester_stamp_bound_and_contains_no_body(self):
        self.api.rows[0]['body'] = 'Synthetic content excluded from display metadata.'
        self.api.rows[0]['created_at'] = '2026-11-16T22:03:00Z'
        reply = self.read()
        self.assertEqual(reply['incoming_id'],2)
        self.assertEqual(reply['incoming_at'],'2026-11-16T22:03:00Z')
        self.assertGreater(reply['checked_at'],0)
        self.assertTrue(self.read()['reply_received'])
        self.assertTrue(self.read()['reply_received'])
        self.assertEqual(sum('/comments.' in p for p in self.api.calls),1)
        self.assertNotIn('Synthetic content',str(activity._cache))
        self.api.stamp = 'new-stamp'; self.api.rows.reverse()
        outbound = self.read()
        self.assertFalse(outbound['reply_received'])
        self.assertIsNone(outbound['incoming_at'])
        self.api.session_hash = 'another-synthetic-session'
        self.read()
        self.assertEqual(sum('/comments.' in p for p in self.api.calls),3)
        self.api.requester = 44
        self.assertFalse(self.read()['reply_received'])
        self.assertEqual(sum('/comments.' in p for p in self.api.calls),4)

    def test_missing_failure_and_wrong_ids_fail_closed(self):
        self.api.missing = True
        self.assertFalse(self.read()['available'])
        self.api.missing = False; self.api.fail = True
        self.assertFalse(self.read()['available'])
        for values in ([], ['5123456']*21, ['invalid'], [True]):
            with self.subTest(values=values), self.assertRaises(ReviewUnavailable):
                activity.read_activity(values, lambda:self.api)
        class Wrong(FakeAPI):
            def _request(self, method, path):
                return {'tickets':[{'id':5123457}]}
        with self.assertRaises(ReviewUnavailable):
            activity.read_activity(['5123456'], Wrong)

    def test_initial_requester_message_can_draft_without_being_a_followup_reply(self):
        self.api.rows = [{'id':101,'author_id':42,'public':True}]
        result = self.read()
        self.assertFalse(result['reply_received'])
        self.assertIsNone(result['incoming_id'])
        self.assertEqual(result['draft_incoming_id'],101)
        self.api.stamp = 'agent-answered'
        self.api.rows.insert(0,{'id':102,'author_id':43,'public':True})
        self.assertIsNone(self.read()['draft_incoming_id'])
        self.api.stamp = 'private-note'
        self.api.rows.insert(0,{'id':103,'author_id':42,'public':False})
        self.assertIsNone(self.read()['draft_incoming_id'])


class MergedRequesterAPI:
    """Synthetic Zendesk where a merged duplicate record owns the message."""
    session_hash = 'synthetic-merged-session'

    def __init__(self):
        self.calls = []
        self.requester = 42
        self.users = {
            42:{'id':42, 'name':'Sam Example', 'role':'end-user', 'active':True},
            99:{'id':99, 'name':'Sam  Example', 'role':'end-user', 'active':False},
            43:{'id':43, 'name':'Sam Example', 'role':'agent', 'active':True},
            44:{'id':44, 'name':'Someone Else', 'role':'end-user', 'active':True},
        }
        self.rows = [{'id':5, 'author_id':99, 'public':True, 'created_at':'2026-11-19T18:00:00Z'}]
        self.stamp = 'synthetic-stamp'

    def _request(self, method, path):
        assert method == 'GET'
        self.calls.append(path)
        if path.startswith('/api/v2/tickets/show_many.json'):
            return {'tickets':[{'id':5123456, 'requester_id':self.requester, 'updated_at':self.stamp}]}
        if path.startswith('/api/v2/users/show_many.json'):
            ids = [int(value) for value in path.split('ids=', 1)[1].split(',')]
            # Zendesk's bulk user read omits a deactivated record.
            return {'users':[self.users[value] for value in ids if self.users.get(value, {}).get('active')]}
        if path.startswith('/api/v2/users/'):
            return {'user':self.users[int(path.rsplit('/', 1)[1].split('.')[0])]}
        assert '/comments.' in path
        return {'comments':self.rows}


class MergedRequesterTests(unittest.TestCase):
    """A merged duplicate record must not hide the customer's own message."""

    def setUp(self):
        activity._cache.clear()
        self.api = MergedRequesterAPI()

    def read(self):
        return activity.read_activity(['5123456'], lambda:self.api)['tickets'][0]

    def users_calls(self):
        return [path for path in self.api.calls if '/users/' in path]

    def test_same_name_end_user_duplicate_is_treated_as_the_requester(self):
        result = self.read()
        self.assertTrue(result['available'])
        self.assertFalse(result['reply_received'])
        self.assertEqual(result['draft_incoming_id'], 5)
        self.assertIsNone(result['incoming_id'])
        # The bulk read omits the merged record, so it is read individually.
        self.assertEqual(len(self.users_calls()), 2)
        self.assertIn('/api/v2/users/99.json', self.users_calls())

    def test_an_agent_or_a_different_person_never_widens_the_requester_side(self):
        self.api.rows = [{'id':6, 'author_id':43, 'public':True}]
        self.api.stamp = 'synthetic-1'
        self.assertIsNone(self.read()['draft_incoming_id'])
        self.api.rows = [{'id':7, 'author_id':44, 'public':True}]
        self.api.stamp = 'synthetic-2'
        self.assertIsNone(self.read()['draft_incoming_id'])
        self.api.rows = [{'id':8, 'author_id':42, 'public':True}]
        self.api.stamp = 'synthetic-3'
        self.assertEqual(self.read()['draft_incoming_id'], 8)

    def test_unavailable_roster_keeps_the_strict_requester_rule(self):
        def unavailable(method, path):
            if '/users/' in path:
                raise ReviewUnavailable('Synthetic roster unavailable')
            return MergedRequesterAPI._request(self.api, method, path)
        self.api._request = unavailable
        self.assertIsNone(self.read()['draft_incoming_id'])

    def test_one_roster_read_serves_a_whole_batch(self):
        second = MergedRequesterAPI()
        second.requester = 42
        merged = {**self.api.users, **second.users}
        self.api.users = merged
        activity.read_activity(['5123456', '5123457'], lambda:self.api)
        self.assertEqual(sum('/users/show_many' in path for path in self.api.calls), 1)


if __name__ == '__main__':
    unittest.main()
