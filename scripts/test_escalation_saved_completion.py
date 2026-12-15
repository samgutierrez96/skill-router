"""Synthetic manual-send completion and receipt-only recovery. No live work."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import escalation_receipts
import escalations
import server
from test_escalation_receipts import URL
from test_note_receipts import item
from test_support import isolate_app_state


def thread():
    return {'type':'mcp_tool_call', 'server':'codex_apps', 'tool':'slack.slack_read_thread',
            'status':'completed', 'arguments':{'channel_id':'CTEST', 'message_ts':'1234567890.123456'},
            'result':{'content':[{'type':'text','text':json.dumps({'messages':
                '=== Synthetic author ===\nFrom: Synthetic author\nTime: 2026-01-01 12:00:00\n'
                'Message TS: 1234567890.123456\nSynthetic sent escalation.\n'})}]}}


def native():
    note = item()
    note['arguments']['variables']['body'] = note['arguments']['variables']['body'].replace(
        'Follow Up Link: N/A', 'Follow Up Link: ' + URL)
    events = [{'type':'item.completed','item':value} for value in (thread(), note,
              {'type':'agent_message','text':'Posted to the verified caller with the verified Slack link.'})]
    return codex_runner.parse_events('\n'.join(json.dumps(event) for event in events))


class ThreadEvidenceTests(unittest.TestCase):
    def test_exact_requested_message_read_is_delivery_evidence_not_an_automatic_send(self):
        for namespace in ('codex_apps','slack'):
            value = thread()
            value['server'] = namespace
            if namespace == 'slack': value['tool'] = 'slack_read_thread'
            self.assertEqual(escalation_receipts.from_item(value),
                             {'slack_message_keys':['CTEST/p1234567890123456']})

    def test_failed_empty_mismatched_and_body_only_reads_cannot_verify_a_send(self):
        variants = []
        for changes in ({'status':'failed'}, {'error':True}, {'server':'other'},
                        {'arguments':{}}, {'arguments':{'channel_id':'CTEST','message_ts':'1234567890.654321'}},
                        {'arguments':{'channel_id':'CTEST/other','message_ts':'1234567890.123456'}}):
            variants.append({**thread(), **changes})
        for data in ({'messages':''}, {'messages':'Body says sent: '+URL},
                     {'messages':'Quoted metadata\n=== Synthetic author ===\nFrom: Synthetic author\n'
                      'Time: N/A\nMessage TS: 1234567890.123456\n'},
                     {'_error':'Synthetic failure','messages':json.loads(thread()['result']['content'][0]['text'])['messages']},
                     {'ok':False}, {'messages':None}):
            variants.append({**thread(),'result':{'content':[{'type':'text','text':json.dumps(data)}]}})
        for value in variants:
            with self.subTest(value=value):
                self.assertEqual(escalation_receipts.from_item(value), {})

    def test_blocked_draft_then_thread_read_and_post_finishes_without_send(self):
        for blocker in ('slack_channel_restricted','approval_rejected'):
            flows = escalations.Workflows()
            first = flows.execute('send and post it', lambda *args:{'status':'finished',
                'session_id':'synthetic-session','result':'Draft saved.','blockers':[blocker],
                'escalation_evidence':{'draft':{'draft_id':'synthetic-draft'}}}, request_id='first')
            done = flows.execute('', lambda *args:{**native(),'status':'finished','session_id':'synthetic-session'},
                workflow_id=first['workflow_id'], action='post_note', request_id='manual-post')
            self.assertEqual(done['workflow']['stage'], 'complete')
            self.assertEqual(done['workflow']['slack_url'], URL)
            self.assertFalse(flows.items[first['workflow_id']].get('sent_slack_urls'))
            for field in ('blocker_code','draft_id','draft_url','question'):
                self.assertNotIn(field, done['workflow'])
            self.assertNotEqual(flows.execute('', lambda *args:self.fail('No duplicate'),
                workflow_id=first['workflow_id'], action='post_note', request_id='again')['status'], 'finished')


class SavedCompletionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.saved = native()
        done = server._escalation_workflows.execute('send and post it',
            lambda *args:{**copy.deepcopy(self.saved),'status':'finished','session_id':'synthetic-session'},
            request_id='original')
        self.handle = done['workflow_id']
        self.flow = server._escalation_workflows.items[self.handle]
        self.flow['state'].update(stage='integration_blocked',draft_id='synthetic-draft',
            blocker_code='mcp_externally_shared_channel_restricted',message='Old send restriction.')
        done['workflow'] = copy.deepcopy(self.flow['state'])
        server._chat_history.start('original','Synthetic escalation',{'workflow_route':'xa-quick-slack'})
        self.at = server._chat_history.finish('original',done)
        server._chat_history.start('unrelated','Unrelated synthetic caller',{'workflow_route':'xa-notes'})
        server._chat_history.finish('unrelated',{'route':'xa-notes','status':'finished','result':'Unsent synthetic note.'})

    def verify(self):
        return server.verify_recorded_escalation_post('original',self.at)

    def test_saved_tools_repair_only_selected_response_and_preserve_note_and_unsent_work(self):
        before = copy.deepcopy(server._chat_history.items)
        with patch.object(server,'read_last_project_turn',return_value=self.saved) as read, \
                patch.object(server,'run_project',side_effect=AssertionError('No model or action')):
            result = self.verify()
        read.assert_called_once_with(server.workflow_workspace('xa-quick-slack'),'synthetic-session')
        data = result['latest_response']
        self.assertEqual(data['workflow']['stage'],'complete')
        self.assertEqual(data['verified_request_id'],'original')
        self.assertEqual(data['result'],before['original']['data']['result'])
        self.assertEqual(data['workflow']['posted_note'],before['original']['data']['workflow']['posted_note'])
        self.assertEqual(server._chat_history.items['unrelated'],before['unrelated'])
        self.assertFalse(self.flow.get('sent_slack_urls'),'Manual delivery is not an automatic send')
        self.assertEqual(escalations.Workflows(server._escalation_workflows.path).public(self.handle)['workflow']['stage'],'complete')

    def test_exact_archived_note_read_can_reconcile_a_verification_turn_without_a_create(self):
        # The latest turn can be a read-only verification, not the original
        # posting turn. Exact current reads must match the retained post set.
        saved = copy.deepcopy(self.saved)
        evidence = saved['escalation_evidence']
        evidence['observed_notes'] = evidence.pop('posted_notes')
        evidence['observed_notes'].append({**evidence['observed_notes'][0], 'note_id':'unrelated-note'})
        before = copy.deepcopy(server._chat_history.items)
        with patch.object(server,'read_last_project_turn',return_value=saved), \
                patch.object(server,'run_project',side_effect=AssertionError('No workflow continuation')):
            result = self.verify()
        self.assertEqual(result['latest_response']['workflow']['stage'], 'complete')
        self.assertEqual(result['latest_response']['result'], before['original']['data']['result'])
        self.assertEqual(server._chat_history.items['unrelated'], before['unrelated'])

    def test_archived_read_must_match_every_retained_note_identity_and_body(self):
        for variant in ('missing', 'customer', 'note-id', 'body', 'conflict'):
            with self.subTest(variant=variant):
                saved = copy.deepcopy(self.saved)
                evidence = saved['escalation_evidence']
                evidence['observed_notes'] = evidence.pop('posted_notes')
                row = evidence['observed_notes'][0]
                if variant == 'missing': evidence['observed_notes'] = []
                elif variant == 'customer': row['customer_url'] += '-other'
                elif variant == 'note-id': row['note_id'] += '-other'
                elif variant == 'body': row['body'] += '\nChanged.'
                else: evidence['observed_notes'].append({**row,'body_sha256':'0'*64})
                before = copy.deepcopy(server._chat_history.items)
                flow_before = copy.deepcopy(self.flow)
                with patch.object(server,'read_last_project_turn',return_value=saved), self.assertRaises(ValueError):
                    self.verify()
                self.assertEqual(server._chat_history.items, before)
                self.assertEqual(self.flow, flow_before)

    def test_wrong_stale_running_and_nonlatest_requests_are_rejected_without_reads(self):
        for variant in ('stale','running','question','source-refresh','newer'):
            with self.subTest(variant=variant):
                before = copy.deepcopy(server._chat_history.items)
                if variant == 'stale': self.at -= 1
                elif variant == 'running': server._chat_history.items['original']['state'] = 'running'
                elif variant == 'question': server._chat_history.items['original']['data']['needs_input'] = True
                elif variant == 'source-refresh': server._chat_history.items['original']['data']['source_refresh_required'] = True
                else:
                    server._chat_history.start('newer','Synthetic follow-up',{'workflow_route':'xa-quick-slack','workflow_id':self.handle})
                    server._chat_history.finish('newer',{'route':'xa-quick-slack','workflow_id':self.handle,'status':'partial','result':'Pending.'})
                with patch.object(server,'read_last_project_turn') as read, self.assertRaises(ValueError): self.verify()
                read.assert_not_called()
                server._chat_history.items = before
                self.at = before['original']['updatedAt']

    def test_prose_body_link_and_wrong_or_partial_receipts_never_clear_attention(self):
        for variant in ('no-read','other-message','no-post','other-customer','changed-text','error','missing-target'):
            with self.subTest(variant=variant):
                saved = copy.deepcopy(self.saved)
                flow_before = copy.deepcopy(self.flow)
                history_before = copy.deepcopy(server._chat_history.items)
                if variant == 'no-read': saved['escalation_evidence']['slack_message_keys'] = []
                elif variant == 'other-message': saved['escalation_evidence']['slack_message_keys'] = ['CTEST/p9999999999999999']
                elif variant == 'no-post': saved['escalation_evidence']['posted_notes'] = []
                elif variant == 'other-customer': saved['escalation_evidence']['posted_notes'][0]['customer_url'] += '-other'
                elif variant == 'changed-text': saved['result'] = 'Different saved turn.'
                elif variant == 'error': saved['errors'] = ['Synthetic error']
                else: self.flow.setdefault('note_targets',{})['https://opshub.apps.opendoor.com/customers/missing'] = '0'*64
                with patch.object(server,'read_last_project_turn',return_value=saved), self.assertRaises(ValueError): self.verify()
                self.assertEqual(server._chat_history.items,history_before)
                self.assertEqual(self.flow['state'],flow_before['state'])
                self.flow.clear(); self.flow.update(flow_before)

    def test_racing_workflow_or_saved_response_cannot_be_overwritten(self):
        for variant in ('workflow','history'):
            with self.subTest(variant=variant):
                before_flow, before_history = copy.deepcopy(self.flow), copy.deepcopy(server._chat_history.items)
                def read(*args):
                    if variant == 'workflow': self.flow['running'] = True
                    else: server._chat_history.items['original']['data']['result'] += '\nConcurrent edit.'
                    return self.saved
                with patch.object(server,'read_last_project_turn',side_effect=read), self.assertRaises(ValueError): self.verify()
                self.assertEqual(self.flow['state']['stage'],'integration_blocked')
                self.flow.clear(); self.flow.update(before_flow)
                server._chat_history.items = before_history

    def test_unavailable_archived_reads_leave_completion_unconfirmed(self):
        for error in (OSError('Synthetic failure'), server.app_server.TransportError('Synthetic failure')):
            with patch.object(server,'read_last_project_turn',side_effect=error), self.assertRaises(ValueError):
                self.verify()
            self.assertEqual(self.flow['state']['stage'],'integration_blocked')

    def test_actual_http_handler_reconciles_receipts_without_running_a_workflow(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            with patch.object(server,'read_last_project_turn',return_value=self.saved), \
                    patch.object(server,'run_project',side_effect=AssertionError('No workflow run')):
                connection = HTTPConnection('127.0.0.1',httpd.server_port)
                try:
                    connection.request('POST','/api/escalation-workflows',json.dumps({
                        'action':'verify_saved_post','request_id':'original','expected_updated_at':self.at}),
                        {'Content-Type':'application/json'})
                    response = connection.getresponse()
                    self.assertEqual(response.status,200)
                    self.assertEqual(json.loads(response.read())['latest_response']['workflow']['stage'],'complete')
                finally: connection.close()
        finally:
            httpd.shutdown(); httpd.server_close()


if __name__ == '__main__':
    unittest.main()
