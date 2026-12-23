"""Compact history reads use synthetic local state, never live conversations."""
import json
from http.client import HTTPConnection
import threading
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state


class HistoryRefreshTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.history.start('synthetic', 'Synthetic saved request', {'workflow_route':'zendesk', 'ticket_id':'5123456'})
        self.history.finish('synthetic', {'status':'finished', 'result':'Synthetic saved reply.'})
        self.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def request(self, payload):
        connection = HTTPConnection('127.0.0.1', self.http.server_port, timeout=5)
        self.addCleanup(connection.close)
        connection.request('POST', '/api/chat-history', json.dumps(payload), {'Content-Type':'application/json'})
        response = connection.getresponse()
        self.assertEqual(response.status, 200)
        return json.loads(response.read())

    def test_unchanged_poll_skips_history_recovery_and_large_transcripts(self):
        first = self.request({})
        self.assertEqual(len(first['runs']), 1)
        with patch.object(self.history, 'list', side_effect=AssertionError('Unchanged history rebuilt')):
            second = self.request({'revision':first['revision']})
        self.assertEqual(second, {'status':'finished', 'unchanged':True, 'revision':first['revision']})
        self.assertLess(len(json.dumps(second)), 150)
        self.history.update_display('ticket:5123456', title='Synthetic renamed ticket')
        changed = self.request({'revision':first['revision']})
        self.assertNotEqual(changed['revision'], first['revision'])
        self.assertEqual(changed['preferences']['ticket:5123456']['title'], 'Synthetic renamed ticket')

    def test_read_receipt_does_not_return_every_customer_conversation(self):
        with patch.object(self.history, 'list', side_effect=AssertionError('Read receipt rebuilt all history')):
            self.assertEqual(self.request({'action':'mark_read', 'request_id':'synthetic'}), {'status':'finished'})
        self.assertIsNotNone(self.history.items['synthetic']['seenAt'])

    def test_manual_post_card_is_projected_only_for_its_bound_draft(self):
        from test_action_handoffs import PUBLIC, REPLY, DRAFT
        for key in ('original','other'):
            self.history.start(key,'Synthetic escalation',{'workflow_route':'xa-quick-slack'})
            self.history.finish(key,{'route':'xa-quick-slack','workflow_id':key,'status':'finished',
                'result':PUBLIC,'needs_input':True,'input_question':REPLY,
                'workflow':{**DRAFT,'stage':'needs_input','question':REPLY,'draft_handoff':{
                    **DRAFT,'action':'input_required','version':1,'channel':'#synthetic',
                    'workflow_id':'original','request_id':'original','question':REPLY}}})
        before = self.history.path.read_bytes()
        rows = {row['id']:row['data'] for row in self.request({})['runs']}
        self.assertEqual(rows['original']['workflow']['draft_handoff']['action'],'manual_send')
        self.assertFalse(rows['original']['needs_input'])
        self.assertEqual(rows['other']['workflow']['draft_handoff']['action'],'input_required')
        self.assertEqual(self.history.path.read_bytes(),before)

    def test_revision_changes_for_draft_and_display_state_not_just_run_results(self):
        revision = server.history_snapshot_revision()
        server._ticket_chats.open('5123456')
        self.assertNotEqual(server.history_snapshot_revision(), revision)
        before = server.history_snapshot_revision()
        self.assertEqual(server.history_snapshot_revision(), before, 'Read-only version checks never rewrite state')


if __name__ == '__main__':
    unittest.main()
