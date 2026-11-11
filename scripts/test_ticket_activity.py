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
        self.assertTrue(self.read()['reply_received'])
        self.assertTrue(self.read()['reply_received'])
        self.assertEqual(sum('/comments.' in p for p in self.api.calls),1)
        self.assertNotIn('Synthetic content',str(activity._cache))
        self.api.stamp = 'new-stamp'; self.api.rows.reverse()
        self.assertFalse(self.read()['reply_received'])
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


if __name__ == '__main__':
    unittest.main()
