"""Workflow-neutral bookmarks use isolated state, never a live conversation."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from chat_history import ChatHistory
import server
from test_support import isolate_app_state


class ConversationStarTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.history = ChatHistory(Path(folder.name) / 'history.json')

    def add(self, identity, route='xa-notes', **payload):
        self.history.start(identity, 'Synthetic unusual call', {'workflow_route':route, **payload})
        self.history.finish(identity, {'route':route, 'status':'partial', 'result':'Synthetic saved result.'})
        return self.history.display_key(self.history.items[identity])

    def test_every_workflow_persists_without_changing_results_or_receipts(self):
        keys = [self.add(str(i), route, **({'ticket_id':'5123456'} if route == 'zendesk' else {}))
                for i, route in enumerate(('xa-notes', 'xa-quick-slack', 'zendesk',
                                          'xa-admin-account-merge', 'agent-verification', 'auto'))]
        before = copy.deepcopy(self.history.items)
        self.history.update_display(keys[0], title='Unusual example', pinned=True, handled=True)
        disposition = copy.deepcopy(self.history.preferences[keys[0]])
        self.history.set_starred(keys, True)
        self.assertEqual(self.history.items, before)
        restored = ChatHistory(self.history.path)
        self.assertTrue(all(restored.preferences[key]['starred'] for key in keys))
        restored.set_starred([keys[0]], False)
        self.assertEqual(restored.preferences[keys[0]], {**disposition, 'starred':False})
        self.assertTrue(all(restored.preferences[key]['starred'] for key in keys[1:]))
        self.assertEqual(restored.items, before)

    def test_invalid_or_missing_targets_reject_entire_change(self):
        key = self.add('saved')
        for keys, starred in (([], True), ([key, 'request:missing'], True), ([key, key], True),
                              ([key], 'true'), ([key], 1), ([key], None),
                              ([{}], True), ('saved', True), (['x'*181], True)):
            with self.subTest(keys=keys, starred=starred), self.assertRaises(ValueError):
                self.history.set_starred(keys, starred)
            self.assertEqual(self.history.preferences, {})

    def test_failed_disk_save_rolls_back_bookmarks(self):
        key = self.add('saved')
        self.history.update_display(key, title='Keep this label')
        before = self.history.display_preferences()
        with patch.object(self.history, '_save', side_effect=OSError('Synthetic disk failure')):
            with self.assertRaises(OSError):
                self.history.set_starred([key], True)
        self.assertEqual(self.history.preferences, before)
        self.assertEqual(ChatHistory(self.history.path).preferences, before)

    def test_ticket_without_agent_run_and_working_conversations_can_be_starred(self):
        ticket = {'ticket_id':'5123456', 'updated':1, 'running':True}
        self.history.set_starred(['ticket:5123456'], True, tickets=[ticket])
        self.history.start('busy', 'Synthetic working call', {'workflow_route':'xa-notes'})
        before = copy.deepcopy(self.history.items)
        self.history.set_starred(['notes:busy'], True)
        self.assertEqual(self.history.items, before)
        self.assertTrue(self.history.preferences['notes:busy']['starred'])

    def test_deleted_hidden_ticket_cannot_be_starred(self):
        ticket = {'ticket_id':'5123456', 'updated':1, 'running':False}
        self.history.delete_conversation('ticket:5123456', [ticket])
        with self.assertRaises(ValueError):
            self.history.set_starred(['ticket:5123456'], True, tickets=[ticket])

    def test_first_result_keeps_star_as_workflow_identity_is_established(self):
        for identity, response in (
                ('notes', {'route':'xa-notes', 'notes_chat':{'call_id':'retained-call'}}),
                ('escalation', {'route':'xa-quick-slack', 'workflow_id':'retained-escalation'}),
                ('merge', {'route':'xa-admin-account-merge', 'task_workflow_id':'retained-merge'})):
            with self.subTest(identity=identity):
                self.history.start(identity, 'Synthetic new request', {})
                old = self.history.display_key(self.history.items[identity])
                self.history.set_starred([old], True)
                self.history.checkpoint(identity, response)
                current = self.history.display_key(self.history.items[identity])
                self.assertNotEqual(current, old)
                self.assertTrue(self.history.preferences[current]['starred'])
                self.assertNotIn(old, self.history.preferences)
                self.history.finish(identity, {**response, 'status':'finished'})
                self.assertTrue(self.history.preferences[current]['starred'])

    def test_direct_finish_and_same_workflow_followup_keep_star_not_next_caller(self):
        self.history.start('first', 'Synthetic call', {'workflow_route':'xa-notes'})
        self.history.set_starred(['notes:first'], True)
        self.history.finish('first', {'route':'xa-notes', 'status':'finished',
                                     'notes_chat':{'call_id':'retained-call'}})
        self.history.start('followup', 'Synthetic same caller', {'workflow_route':'xa-notes',
            'notes_chat_context':{'action':'follow_up', 'call_id':'retained-call'}})
        self.assertTrue(self.history.preferences[self.history.display_key(self.history.items['followup'])]['starred'])
        self.history.start('new', 'Synthetic new caller', {'workflow_route':'xa-notes', 'new_chat':True})
        self.assertNotIn(self.history.display_key(self.history.items['new']), self.history.preferences)

    def test_explicit_display_combination_preserves_star(self):
        key = self.add('old', 'xa-quick-slack', workflow_id='original')
        self.add('other', 'xa-quick-slack', workflow_id='original')
        self.history.items['other']['displayParentKey'] = 'workflow:replacement'
        self.history.set_starred([key], True)
        before = copy.deepcopy(self.history.items)
        self.history.combine_display(key, 'workflow:replacement')
        self.assertTrue(self.history.preferences['workflow:replacement']['starred'])
        self.assertEqual(self.history.items, before)

    def test_delete_and_clear_remove_bookmarks_with_history(self):
        first, second = self.add('first'), self.add('second')
        self.history.set_starred([first, second], True)
        self.history.delete_conversation(first)
        self.assertNotIn(first, self.history.preferences)
        self.assertTrue(self.history.preferences[second]['starred'])
        self.history.clear(0, [])
        self.assertEqual(self.history.preferences, {})


class ConversationStarHTTPTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        server._chat_history.start('synthetic', 'Synthetic unusual call', {'workflow_route':'xa-notes'})
        server._chat_history.finish('synthetic', {'status':'finished'})
        self.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def request(self, payload):
        connection = HTTPConnection('127.0.0.1', self.http.server_port, timeout=5)
        self.addCleanup(connection.close)
        connection.request('POST', '/api/chat-history', json.dumps(payload), {'Content-Type':'application/json'})
        response = connection.getresponse()
        return response.status, json.loads(response.read())

    def test_star_receipt_is_compact_and_never_rebuilds_or_enriches_conversations(self):
        before = copy.deepcopy(server._chat_history.items)
        revision = server.history_snapshot_revision()
        with patch.object(server._chat_history, 'list', side_effect=AssertionError('History rebuilt')):
            status, result = self.request({'action':'set_starred', 'keys':['notes:synthetic'], 'starred':True})
        self.assertEqual(status, 200)
        self.assertEqual(result, {'status':'finished', 'preferences':{'notes:synthetic':{'starred':True}}})
        self.assertNotEqual(server.history_snapshot_revision(), revision)
        self.assertEqual(server._chat_history.items, before)
        status, result = self.request({'revision':revision})
        self.assertEqual(status, 200)
        self.assertTrue(result['preferences']['notes:synthetic']['starred'])

    def test_malformed_and_mixed_missing_targets_do_not_write(self):
        for extra in ({'keys':['notes:synthetic', 'request:missing']}, {'starred':'true'}, {'unexpected':True}):
            status, result = self.request({'action':'set_starred', 'keys':['notes:synthetic'], 'starred':True, **extra})
            self.assertEqual(status, 400)
            self.assertEqual(result['status'], 'error')
            self.assertEqual(server._chat_history.preferences, {})


if __name__ == '__main__':
    unittest.main()
