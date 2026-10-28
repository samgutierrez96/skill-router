"""Caller boundaries, durable handles and posting intent for the warm notes chat."""
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.client import HTTPConnection

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from notes_chat import NotesChat
import server
from test_support import isolate_app_state

NOTE = '```\nProperty Address: N/A\n\nReason for Call: Seller called.\n\nCustomer Concerns: Offer refresh.\n\nSolution Offered: Confirmed the refresh.\n\nFollow Up Link: N/A\n```'


class NotesChatTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'chat.json'
        self.chat = NotesChat(self.path)
        self.calls = []
        self.warms = []
        self.ready()

    def warm(self, thread):
        self.warms.append(thread)
        return {'status': 'finished', 'result': 'Ready when you are.', 'thread_id': thread or 'native-one'}

    def ready(self, **kwargs):
        return self.chat.prepare('revision-one', self.warm, **kwargs)

    def submit_note(self, query='PRIVATE CALLER', action='new_call', post=False, result=None, request=None, **overrides):
        def runner(text, thread, boundary, intent, call_id):
            self.calls.append((thread, boundary, intent, call_id))
            return {'status': 'finished', 'result': NOTE, 'thread_id': thread, **(result or {})}
        s = self.chat.public()
        return self.chat.execute(query, 'revision-one', runner,
            **{'chat_id': s['id'], 'call_id': s['call_id'], 'action': action,
               'request_id': request or f'request-{len(self.calls)}', 'post_requested': post, **overrides})

    def test_shared_merge_skill_edits_change_notes_revision(self):
        project = self.path.parent / 'project'
        (project / 'skills').mkdir(parents=True)
        (project / 'AGENTS.md').write_text('Owning project rules')
        merge = self.path.parent / 'merge.md'
        merge.write_text('Merge version one')
        with patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'load_registry', return_value=[{'id':'xa-admin-account-merge','source':str(merge)}]), patch.object(server.app_server, 'config_revision', return_value='fixture-config'):
            before = server.notes_revision()
            merge.write_text('Merge version two, fewer redundant checks')
            self.assertNotEqual(before, server.notes_revision())

    def test_ready_once_same_thread_many_distinct_calls_and_explicit_post(self):
        self.ready()
        self.assertEqual(len(self.warms), 1)
        first = self.submit_note()
        self.submit_note('post it', action='follow_up', post=True)
        second = self.submit_note('DIFFERENT PRIVATE CALLER')
        self.assertEqual([x[0] for x in self.calls], ['native-one'] * 3)
        self.assertEqual([x[2] for x in self.calls], [False, True, False])
        self.assertEqual(self.calls[0][3], self.calls[1][3])
        self.assertNotEqual(first['notes_chat']['call_id'], second['notes_chat']['call_id'])
        self.assertEqual(second['notes_chat']['call_count'], 2)
        self.assertNotIn('PRIVATE', self.path.read_text())
        self.assertNotIn('Reason for Call', self.path.read_text())

    def test_post_intent_only_survives_pending_question_and_can_be_cancelled(self):
        self.submit_note(post=True, result={'needs_input': True})
        rejected = self.submit_note()
        self.assertEqual(rejected['status'], 'error')
        self.assertEqual(len(self.calls), 1)
        self.submit_note('answer', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.submit_note('wording correction', action='follow_up', post=None)
        self.assertFalse(self.calls[-1][2], 'Completed post authorization is consumed')
        self.submit_note(post=True, result={'needs_input': True})
        self.submit_note('draft only', action='follow_up', post=False)
        self.assertFalse(self.calls[-1][2])

    def test_unposted_note_keeps_original_call_and_post_intent(self):
        state = self.chat.public()
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':NOTE + '\nNOT POSTED: Merge is not yet verified.'}):
            result = server.execute_notes_chat('post it', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'new_call', 'request_id':'blocked-post'})
        self.assertEqual(result['status'], 'partial')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(self.chat.state['post_requested'])
        self.assertEqual(self.submit_note()['status'], 'error')
        self.submit_note('confirmed primary', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.assertEqual(self.calls[-1][3], result['notes_chat']['call_id'])

    def test_verification_report_retains_pending_intent_without_posting(self):
        self.submit_note(post=True, result={'status':'partial'})
        state = self.chat.public()
        report = 'Merge confirmed; secondary email cleanup remains.\nNOT POSTED: Verification only.'
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':report}) as run:
            result = server.execute_notes_chat('Draft only. Do not post. Verify previous outcome.', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'follow_up', 'request_id':'verify-post', 'notes_recovery':'verify'})
        self.assertEqual(result['status'], 'partial')
        self.assertEqual(result['response_kind'], 'verification')
        self.assertEqual(result['result'], report)
        self.assertFalse(run.call_args.kwargs['post'])
        self.assertTrue(self.chat.state['post_requested'])
        self.assertTrue(result['notes_chat']['attention'])
        self.submit_note('finish the remaining steps', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.assertEqual(self.calls[-1][3], state['call_id'])

    def test_retry_and_stale_tab_do_not_run_again(self):
        initial = self.chat.public()
        first = self.submit_note(request='same')
        again = self.submit_note(request='same', call_id=initial['call_id'])
        self.assertEqual(first, again)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.submit_note(call_id=None)['status'], 'error')
        self.assertEqual(len(self.calls), 1)

    def test_restart_resumes_native_thread_and_refuses_old_request_replay(self):
        self.submit_note(request='saved-request')
        original = self.chat.public()
        self.chat = NotesChat(self.path)
        self.assertFalse(self.chat.public()['ready'])
        self.ready()
        self.assertEqual(self.warms[-1], 'native-one')
        self.assertEqual(self.chat.public()['id'], original['id'])
        rejected = self.submit_note(request='saved-request')
        self.assertEqual(rejected['status'], 'error')
        self.assertEqual(len(self.calls), 1)

    def test_instruction_change_and_manual_reset_rotate_only_when_safe(self):
        old = self.chat.public()['id']
        updated = self.chat.prepare('revision-two', self.warm)
        self.assertNotEqual(updated['notes_chat']['id'], old)
        self.assertIsNone(self.warms[-1])
        current = updated['notes_chat']['id']
        self.assertEqual(self.ready(reset=True, expected_id=old)['status'], 'error')
        self.chat.state['needs_input'] = True
        self.assertEqual(self.ready(reset=True, expected_id=current)['status'], 'error')
        self.assertEqual(self.chat.public()['id'], current)

    def test_changed_instructions_preserve_draft_for_followup_before_rotation(self):
        self.submit_note()
        original = self.chat.public()
        calls = []
        def runner(text, thread, action, intent, call_id):
            calls.append((thread, call_id))
            return {'status': 'finished', 'result': NOTE, 'thread_id': thread}
        response = self.chat.execute('post it', 'revision-two', runner,
            chat_id=original['id'], call_id=original['call_id'], action='follow_up',
            request_id='changed-followup', post_requested=True)
        self.assertEqual(response['notes_chat']['id'], original['id'])
        self.assertTrue(response['notes_chat']['instructions_changed'])
        self.assertEqual(calls, [('native-one', original['call_id'])])
        refreshed = self.chat.prepare('revision-two', self.warm)
        self.assertNotEqual(refreshed['notes_chat']['id'], original['id'])

    def test_interruption_stays_uncertain_after_restart(self):
        self.chat.state.update(running=True, post_requested=True)
        self.chat._save()
        self.chat = NotesChat(self.path)
        self.assertTrue(self.chat.public()['attention'])
        self.assertEqual(self.submit_note()['status'], 'error')
        self.assertEqual(self.ready(reset=True, expected_id=self.chat.public()['id'])['status'], 'error')

    def test_concurrent_turn_is_rejected(self):
        self.chat.lock.acquire()
        try:
            self.assertEqual(self.submit_note()['status'], 'error')
            self.assertEqual(self.ready()['status'], 'error')
            self.assertEqual(self.calls, [])
        finally:
            self.chat.lock.release()

    def test_correction_maintenance_save_is_verified_and_next_call_is_unblocked(self):
        self.submit_note()
        project = self.path.parent / 'project'
        project.mkdir()
        agents = project / 'AGENTS.md'
        agents.write_text('Existing instructions.\n')
        def model(query, workspace, source, **kwargs):
            agents.write_text('Existing instructions.\nKeep the corrected expansion.\n')
            return {'status':'finished', 'thread_id':'native-one', 'result':
                'Saved the correction.\nROUTER_CORRECTION: ' + json.dumps({
                    'kind':'maintenance', 'status':'saved', 'paths':[str(agents)]})}
        state = self.chat.public()
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', side_effect=model):
            result = server.execute_notes_chat('Save this standing correction.', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'follow_up', 'request_id':'maintenance'})
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['response_kind'], 'maintenance')
        self.assertEqual(result['correction_save']['status'], 'saved')
        self.assertEqual(result['result'], 'Saved the correction.')
        self.assertFalse(result['notes_chat']['attention'])
        self.assertEqual(self.submit_note()['status'], 'finished')

    def test_maintenance_cannot_hide_invalid_post_or_unmarked_note(self):
        self.submit_note()
        project = self.path.parent / 'project'
        project.mkdir()
        (project / 'AGENTS.md').write_text('Existing instructions.')
        state = self.chat.public()
        for index, (query, text) in enumerate([
            ('Normal shorthand', 'Not a valid note.'),
            ('post it', 'Saved.\nROUTER_CORRECTION: ' + json.dumps({
                'kind':'maintenance', 'status':'saved', 'paths':[]})),
        ]):
            with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':text}):
                result = server.execute_notes_chat(query, {
                    'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                    'notes_action':'follow_up', 'request_id':f'invalid-{index}'})
            self.assertEqual(result['status'], 'contract_error')
            self.assertNotIn('response_kind', result)

    def test_http_warm_then_draft_post_new_call_use_same_native_thread(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        model_calls = []
        def model(query, workspace, source, **kwargs):
            model_calls.append((query, kwargs))
            result = 'Ready when you are.' if query == 'ready' else NOTE
            if query == 'Save standing guidance':
                path = Path(workspace) / 'AGENTS.md'
                result = 'The guidance is already saved.\nROUTER_CORRECTION: ' + json.dumps({'kind':'maintenance', 'status':'already_covered', 'evidence':[{'path':str(path), 'text':path.read_text().splitlines()[0]}]})
            if query == 'post it':
                result += '\nPOSTED: test-receipt LINK: https://opshub.apps.opendoor.com/customers/test-caller'
                result += '\nROUTER_MERGE: '+json.dumps({'status':'completed','customer_url':'https://opshub.apps.opendoor.com/customers/test-caller','primary_email':'test@example.invalid','primary_phone':'+15555550100'})
            return {'status': 'finished', 'result': result, 'thread_id': kwargs.get('resume_thread') or 'http-native'}
        def request(path, payload):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', path, json.dumps(payload), {'Content-Type': 'application/json'})
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            data = json.loads(response.read()); conn.close()
            return data
        # A separate empty persisted chat exercises real warm-up through HTTP.
        test_chat = NotesChat(self.path.with_name('http.json'))
        try:
            with patch.object(server, '_notes_chat', test_chat), patch.object(server, 'run_project', side_effect=model):
                ready = request('/api/notes-chat', {'action': 'ready'})
                state = ready['notes_chat']
                for index, (text, action) in enumerate([('Seller called about refresh.', 'new_call'), ('post it', 'follow_up'), ('Save standing guidance', 'follow_up'), ('Agent called for appointment.', 'new_call')]):
                    result = request('/api/run', {'query': text, 'workflow_route': 'xa-notes',
                        'request_id': f'http-{index}', 'notes_chat_enabled': True,
                        'notes_chat_context': {'id': state['id'], 'call_id': state['call_id'], 'action': action}})
                    self.assertEqual(result['status'], 'finished')
                    state = result['notes_chat']
                    if text == 'Save standing guidance':
                        self.assertEqual(result['response_kind'], 'maintenance')
                        self.assertEqual(result['correction_save']['status'], 'already_covered')
                        self.assertNotIn('ROUTER_CORRECTION', result['result'])
                        self.assertFalse(state['attention'])
                    if text == 'post it':
                        self.assertEqual(result['post_status'], 'posted')
                        self.assertEqual(result['merge_receipt']['primary_email'], 'test@example.invalid')
                        self.assertNotIn('ROUTER_MERGE', result['result'])
                        self.assertEqual(model_calls[-1][1]['timeout'], 900)
                        saved = request('/api/notes-chat', {'action':'status'})
                        self.assertEqual(saved['latest_response']['post_status'], 'posted')
                self.assertEqual(state['call_count'], 2)
                self.assertTrue(model_calls[0][1]['preload_source'])
                for _, kwargs in model_calls[1:]:
                    self.assertEqual(kwargs['resume_thread'], 'http-native')
                    self.assertFalse(kwargs['preload_source'])
                self.assertIn('NEW CALL', model_calls[-1][1]['adapter_context'])
                self.assertIn('draft only; do not post', model_calls[-1][1]['adapter_context'])
        finally:
            httpd.shutdown(); httpd.server_close()


if __name__ == '__main__':
    unittest.main()
