"""Synthetic, display-only pending-choice edits; no workflow execution."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from chat_history import ChatHistory
import server
from test_support import isolate_app_state


class ReplyChoiceDisplayTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.history = ChatHistory(Path(folder.name) / 'history.json')
        self.question = 'Which displayed name should this profile use?'
        self.options = ['Alex .', 'Example Customer', 'Enter a different name (provide first and last name)']

    def seed(self, mode='notes', request_id='pending', caller='call-a'):
        context = {'workflow_route':'xa-notes', 'notes_chat_context':
                   {'id':'session-a', 'call_id':caller, 'action':'follow_up'}}
        data = {'status':'partial', 'result':'Posting remains pending.\n\n'+self.question,
                'needs_input':True, 'input_question':self.question, 'task_post_requested':True,
                'route':'xa-notes', 'notes_chat':{'id':'session-a', 'call_id':caller}}
        if mode != 'notes':
            data.pop('notes_chat')
            context = {'workflow_route':'xa-admin-account-merge', 'task_workflow_id':caller}
            data.update(route='xa-admin-account-merge', task_workflow_id=caller, task_route='xa-admin-account-merge')
            if mode == 'escalation':
                context = {'workflow_route':'xa-quick-slack', 'workflow_id':caller}
                data = {'route':'xa-quick-slack', 'status':'partial', 'result':data['result'],
                        'workflow_id':caller, 'workflow':{'stage':'needs_input', 'question':self.question}}
        self.history.start(request_id, 'Synthetic retained request', context)
        self.history.finish(request_id, data)
        return self.history.items[request_id]

    def apply(self, row, **changes):
        args = dict(request_id=row['id'], expected_updated_at=row['updatedAt'],
                    question=self.question, options=self.options)
        args.update(changes)
        return self.history.set_reply_choices(**args)

    def test_edits_only_display_metadata_in_each_workflow_and_survives_reload(self):
        for mode in ('notes', 'task', 'escalation'):
            with self.subTest(mode=mode):
                row = self.seed(mode, mode, mode)
                before = copy.deepcopy(row)
                receipt = self.apply(row)
                self.assertEqual(row, {**before, 'replyChoiceDisplay':receipt})
                self.assertEqual(receipt['options'], self.options)
                loaded = ChatHistory(self.history.path)
                saved = next(r for r in loaded.list() if r['id'] == mode)
                self.assertEqual(saved['data'], before['data'])
                self.assertEqual(saved['updatedAt'], before['updatedAt'])
                self.assertEqual(saved['replyChoiceDisplay'], receipt)

    def test_rejects_changed_question_version_missing_request_and_independent_decisions(self):
        row = self.seed()
        before = self.history.path.read_bytes()
        for change in ({'request_id':'missing'}, {'expected_updated_at':row['updatedAt']+1},
                       {'question':'A different question?'}, {'question':'Who called? Which email?'},
                       {'question':'Please choose.\nPlease confirm identity.'}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.apply(row, **change)
            self.assertEqual(self.history.path.read_bytes(), before)

    def test_invalid_labels_do_not_change_state(self):
        row = self.seed()
        before = copy.deepcopy(row)
        for labels in ([], ['A']*2, ['A',' a '], ['A\nB'], ['Who?'], [None], [''], ['x'*121], ['A']*7, 'A'):
            with self.subTest(labels=labels), self.assertRaises(ValueError):
                self.apply(row, options=labels)
            self.assertEqual(row, before)

    def test_newer_or_running_work_blocks_edit_and_hides_old_display_only_metadata(self):
        for mode in ('notes', 'task', 'escalation'):
            row = self.seed(mode, mode, mode)
            self.apply(row)
            newer = self.seed(mode, mode+'-new', mode)
            newer['createdAt'] = row['createdAt']+1
            newer['updatedAt'] = row['updatedAt']+1
            with self.assertRaisesRegex(ValueError, 'newer or running'):
                self.apply(row)
            self.assertNotIn('replyChoiceDisplay', next(r for r in self.history.list() if r['id'] == mode))
            newer['state'] = 'running'
            with self.assertRaises(ValueError):
                self.apply(newer)

    def test_changed_question_or_completion_invalidates_existing_metadata(self):
        row = self.seed()
        self.apply(row)
        row['data']['input_question'] = 'A new question?'
        self.assertNotIn('replyChoiceDisplay', self.history.list()[0])
        row['data'].update(needs_input=False, post_status='posted')
        with self.assertRaises(ValueError):
            self.apply(row)
        self.assertNotIn('replyChoiceDisplay', self.history.list()[0])

    def test_save_failure_rolls_back_memory(self):
        row = self.seed()
        before = copy.deepcopy(row)
        with patch.object(self.history, '_save', side_effect=OSError('Synthetic failure')):
            with self.assertRaises(OSError):
                self.apply(row)
        self.assertEqual(row, before)

    def test_http_display_action_cannot_start_a_model_or_connector(self):
        row = self.seed()
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        self.addCleanup(httpd.server_close)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(lambda: (httpd.shutdown(), worker.join()))
        payload = dict(action='set_reply_choices', request_id=row['id'],
                       expected_updated_at=row['updatedAt'], question=self.question, options=self.options)
        with patch.object(server, '_chat_history', self.history), \
                patch.object(server, 'execute_with_codex', side_effect=AssertionError('No workflow allowed')):
            connection = HTTPConnection(*httpd.server_address, timeout=3)
            self.addCleanup(connection.close)
            connection.request('POST', '/api/chat-history', json.dumps(payload), {'Content-Type':'application/json'})
            response = connection.getresponse()
            result = json.loads(response.read())
            self.assertEqual(response.status, 200, result)
            self.assertEqual(result['runs'][0]['replyChoiceDisplay']['options'], self.options)
            self.assertEqual(result['runs'][0]['data'], row['data'])


if __name__ == '__main__':
    unittest.main()
