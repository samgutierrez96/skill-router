"""Synthetic recovery, current-evidence and feedback routing. No live actions."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import escalations
import escalation_receipts
import codex_runner
import server
import workflow_feedback
from test_escalation_receipts import native, URL
from test_support import isolate_app_state


def live_note(receipt):
    customer = receipt['customer_url'].rsplit('/', 1)[1]
    return {'type':'mcp_tool_call', 'server':'opshub', 'tool':'call_operation', 'status':'completed',
        'arguments':{'operation_name':'SearchAcqNotes', 'variables':{
            'contextType':'CONTACT', 'contextIdentifiers':[customer]}},
        'result':{'content':[{'type':'text', 'text':json.dumps({'notes':{'searchNotes':{'notes':[
            {'id':receipt['note_id'], 'body':receipt['body'], 'contextIdentifier':customer}]}}})}]}}


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def complete(self, flows, **kwargs):
        return flows.execute('send and post it', lambda *args: native(),
            requested='send_and_post', request_id='original', **kwargs)

    def test_only_explicit_unquoted_operator_recovery_reopens_actions(self):
        for query in ('I deleted this by mistake!! repost it', 'Repost both.',
                      'Please restore the deleted note.', 'Can you recreate the note?',
                      'I deleted the Slack message and note. Resend them.'):
            self.assertTrue(escalations.is_repost_request(query), query)
        for query in ('Send it again.', 'Post it.', 'I deleted the note.',
                      'Do not repost it.', "Don't restore the note.", 'Should we repost it?',
                      'The customer said repost it.', '"Repost it"', '> Repost it',
                      '```\nRepost it\n```'):
            self.assertFalse(escalations.is_repost_request(query), query)

    def test_recovery_refreshes_sources_preserves_audit_and_rejects_old_completion(self):
        flows = escalations.Workflows()
        first = self.complete(flows, source_revision='old')
        handle = first['workflow_id']
        calls = []
        def unavailable(*args):
            calls.append(args)
            return {'status':'finished', 'session_id':'fresh', 'result':'Current records unavailable.'}
        retry = flows.execute('I deleted this by mistake!! repost it', unavailable,
            workflow_id=handle, action='reply', request_id='restore', source_revision='new')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1:3], ('restore', None))
        self.assertTrue(calls[0][0].startswith('I deleted this by mistake!! repost it'))
        self.assertIn(URL, calls[0][0])
        self.assertIn('Historical action context', calls[0][0])
        self.assertEqual(retry['workflow']['stage'], 'uncertain')
        self.assertNotIn('posted_note', retry['workflow'])
        self.assertEqual(flows.items[handle]['prior_outcome']['posted_note'], first['workflow']['posted_note'])
        self.assertEqual(flows.items[handle]['source_revision'], 'new')
        self.assertEqual(flows.items[handle]['slack_urls'], [])
        duplicate = flows.execute('', unavailable, workflow_id=handle, action='send_and_post', request_id='ordinary-send')
        self.assertEqual(duplicate['status'], 'error')
        self.assertEqual(len(calls), 1)

    def test_recovery_completes_only_with_replacement_receipts_and_is_idempotent(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        replacement = native()
        new_url = URL.replace('1234567890123456', '1234567890999999')
        replacement['escalation_evidence']['slack_urls'] = [new_url]
        note = replacement['escalation_evidence']['posted_notes'][0]
        note.update(note_id='replacement-note', body=note['body'].replace(URL, new_url))
        note['body_sha256'] = server.note_receipts.body_hash(note['body'])
        calls = []
        def restore(*args):
            calls.append(args)
            return copy.deepcopy(replacement)
        recovered = flows.execute('Repost both.', restore, workflow_id=first['workflow_id'],
            action='reply', request_id='replacement')
        self.assertEqual(recovered['workflow']['stage'], 'complete')
        self.assertEqual(recovered['workflow']['slack_url'], new_url)
        self.assertEqual(recovered['workflow']['note_id'], 'replacement-note')
        self.assertNotIn(URL, recovered['result'])
        repeated = flows.execute('Repost both.', restore, workflow_id=first['workflow_id'],
            action='reply', request_id='replacement')
        self.assertEqual(repeated, recovered)
        self.assertEqual(len(calls), 1)
        blocked = flows.execute('Post it.', restore, workflow_id=first['workflow_id'],
            action='reply', request_id='duplicate')
        self.assertEqual(blocked['status'], 'error')
        self.assertEqual(len(calls), 1)

    def test_recovery_partial_send_survives_restart_and_answer_without_resending(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'flows.json'
            flows = escalations.Workflows(path)
            first = self.complete(flows)
            partial = native()
            partial['escalation_evidence']['posted_notes'] = []
            new_url = URL.replace('1234567890123456', '1234567890888888')
            partial['escalation_evidence']['slack_urls'] = [new_url]
            partial['result'] = 'Slack restored; note lookup unavailable.'
            recovered = flows.execute('Repost both.', lambda *args: copy.deepcopy(partial),
                workflow_id=first['workflow_id'], request_id='partial')
            self.assertEqual(recovered['workflow']['stage'], 'slack_sent')
            flows = escalations.Workflows(path)
            calls = []
            def note_only(*args):
                calls.append(args)
                response = native()
                response['escalation_evidence']['slack_urls'] = []
                note = response['escalation_evidence']['posted_notes'][0]
                note.update(note_id='recovered-note', body=note['body'].replace(URL, new_url))
                note['body_sha256'] = server.note_receipts.body_hash(note['body'])
                return response
            done = flows.execute('Continue the missing note only.', note_only,
                workflow_id=first['workflow_id'], action='reply', request_id='note-only')
            self.assertEqual(calls[0][1:3], ('restore', 'synthetic'))
            self.assertEqual(done['workflow']['stage'], 'complete')
            self.assertEqual(done['workflow']['slack_url'], new_url)
            self.assertEqual(flows.items[first['workflow_id']]['slack_urls'], [new_url])

    def test_intact_artifacts_are_verified_without_recreating_either(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        evidence = escalation_receipts.from_item(live_note(first['workflow']['posted_note']))
        evidence['slack_urls'] = [URL]
        response = flows.execute('Repost both.', lambda *args: {'status':'finished', 'session_id':'checked',
            'result':'Both records still exist. No changes made.', 'escalation_evidence':evidence},
            workflow_id=first['workflow_id'], request_id='check-before-recreate')
        self.assertEqual(response['workflow']['stage'], 'complete')
        self.assertEqual(response['workflow']['note_id'], first['workflow']['note_id'])

    def test_explicit_second_repost_rechecks_partial_receipts_in_fresh_context(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        partial = native()
        partial['escalation_evidence']['posted_notes'] = []
        flows.execute('Repost both.', lambda *args: copy.deepcopy(partial),
            workflow_id=first['workflow_id'], request_id='first-recovery')
        calls = []
        def unavailable(*args):
            calls.append(args)
            return {'status':'timeout','message':'Live read unavailable.'}
        second = flows.execute('Repost both.', unavailable,
            workflow_id=first['workflow_id'], request_id='second-recovery')
        self.assertIsNone(calls[0][2])
        self.assertIn(URL, calls[0][0])
        self.assertEqual(second['workflow_id'], first['workflow_id'])
        self.assertEqual(flows.items[first['workflow_id']]['slack_urls'], [])

    def test_explicit_draft_button_during_recovery_remains_draft_only(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        flows.execute('Repost both.', lambda *args: {'status':'finished','session_id':'recovery',
            'result':'Slack connector unavailable; nothing changed.'},
            workflow_id=first['workflow_id'], request_id='recovery')
        calls = []
        flows.execute('', lambda *args: calls.append(args) or {'status':'finished','session_id':'recovery',
            'result':'No draft tool available.'}, workflow_id=first['workflow_id'], action='draft', request_id='draft')
        self.assertEqual(calls[0][:2], ('draft it', 'draft'))

    def test_legacy_completion_claim_cannot_reconfirm_deleted_records(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        old = first['workflow']
        response = flows.execute('Repost both.', lambda *args: {'status':'finished', 'session_id':'checked',
            'result':'Already complete. ' + URL + '\nROUTER_STATE: ' + json.dumps({
                'stage':'complete','slack_url':URL,'note_id':old['note_id'],'customer_url':old['customer_url']})},
            workflow_id=first['workflow_id'], request_id='unconfirmed')
        self.assertEqual(response['workflow']['stage'], 'uncertain')
        self.assertNotIn('posted_note', response['workflow'])

    def test_http_repost_enters_fresh_native_project_even_after_source_change(self):
        flows = server._escalation_workflows
        first = self.complete(flows, source_revision='old', provider_id='codex-' + server.PROJECT_NATIVE_MODE)
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'run_project',return_value={'status':'finished', 'thread_id':'fresh',
                'result':'Live records unavailable; nothing changed.'}) as model:
            conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':'Repost both.','workflow_route':'xa-quick-slack',
                'workflow_id':first['workflow_id'],'workflow_action':'reply','escalation_mode':'send_and_post',
                'request_id':'http-recovery'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['workflow_id'], first['workflow_id'])
        self.assertEqual(response['workflow']['stage'], 'uncertain')
        self.assertTrue(model.call_args.args[0].startswith('Repost both.'))
        self.assertTrue(model.call_args.kwargs['project_native'])
        self.assertIsNone(model.call_args.kwargs['resume_thread'])
        self.assertNotIn('adapter_context', model.call_args.kwargs)

    def test_verification_requires_live_scoped_reads_not_prose_or_old_receipts(self):
        flows = escalations.Workflows()
        first = self.complete(flows)
        read = live_note(first['workflow']['posted_note'])
        parsed = codex_runner.parse_events(json.dumps({'type':'item.completed', 'item':read}))
        evidence = parsed['escalation_evidence']
        self.assertEqual(len(evidence['observed_notes']), 1)
        evidence['slack_urls'] = [URL]
        verified = flows.execute('', lambda *args: {'status':'finished', 'session_id':'live',
            'result':'The original records still exist. Nothing changed.', 'escalation_evidence':evidence},
            workflow_id=first['workflow_id'], action='verify', request_id='live')
        self.assertEqual(verified['workflow']['stage'], 'complete')
        self.assertEqual(verified['workflow']['note_id'], first['workflow']['note_id'])
        self.assertFalse(flows.items[first['workflow_id']]['recovery_pending'])
        unverified = flows.execute('', lambda *args: {'status':'finished', 'session_id':'unverified',
            'result':'Verified.'}, workflow_id=first['workflow_id'], action='verify', request_id='no-evidence')
        self.assertEqual(unverified['workflow']['stage'], 'uncertain')

    def test_unrelated_or_failed_contact_reads_are_not_live_receipts(self):
        receipt = native()['escalation_evidence']['posted_notes'][0]
        value = live_note(receipt)
        for change in ({'status':'failed'}, {'error':True}, {'result':{'isError':True}},
                       {'arguments':{'operation_name':'SearchAcqNotes', 'variables':{
                           'contextType':'FLIP', 'contextIdentifiers':['other']}}}):
            self.assertEqual(escalation_receipts.from_item({**value, **change}), {})
        value['arguments']['variables']['contextIdentifiers'] = ['other']
        self.assertEqual(escalation_receipts.from_item(value), {})

    def test_feedback_and_future_saves_on_completed_case_never_replay_actions(self):
        history = server._chat_history
        history.start('original', 'Synthetic escalation', {'workflow_route':'xa-quick-slack', 'workflow_id':'done'})
        history.finish('original', {'status':'finished','route':'xa-quick-slack','workflow_id':'done',
            'workflow':{'stage':'complete'}, 'result':'Synthetic output'})
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        queries = [
            'You did a good job but you didnt have to mention the identifier since it is already in the thread...',
            'How should we escalate this in the future?',
            'Next time omit the redundant identifier.',
            'Keep the existing thread style. Save this where it needs to be saved.',
            'Save how to escalate this in the future.',
        ]
        with patch.object(server, 'execute_workflow_review', return_value={
                'status':'finished','response_kind':'review','result':'Feedback discussed, nothing saved.'}) as review, \
                patch.object(server, 'execute_source_correction', return_value={
                    'status':'finished','response_kind':'maintenance','result':'Synthetic source save.'}) as save, \
                patch.object(server, 'execute_with_codex', side_effect=AssertionError('Action replay')):
            for index, query in enumerate(queries):
                conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                conn.request('POST','/api/run',json.dumps({'query':query,'workflow_route':'xa-quick-slack',
                    'workflow_id':'done','workflow_action':'reply','review_context_id':'original',
                    'escalation_mode':'send_and_post','request_id':'feedback-' + str(index)}))
                response = json.loads(conn.getresponse().read()); conn.close()
                self.assertEqual(response['status'], 'finished', response)
                self.assertEqual(response['response_kind'], 'review' if index < 2 else 'maintenance')
                self.assertNotIn('workflow', response)
        self.assertEqual(review.call_count, 2)
        self.assertEqual(save.call_count, 3)
        for query in ('The customer said next time include more information.',
                      'You did a good job; send it.', 'How should we escalate next time? Repost it.',
                      'Rewrite the note to omit the identifier.', '"Next time omit the identifier."'):
            self.assertFalse(workflow_feedback.is_operator_feedback(query), query)


if __name__ == '__main__':
    unittest.main()
