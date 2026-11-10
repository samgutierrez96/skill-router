"""Synthetic send/save receipts; no external actions."""
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import escalation_receipts
import escalations
from test_note_receipts import item

URL = 'https://opendoor.slack.com/archives/CTEST/p1234567890123456'


def send():
    return {'type':'mcp_tool_call', 'server':'slack', 'tool':'slack_send_message',
            'status':'completed', 'result':{'content':[{'type':'text',
                'text':json.dumps({'ok':True, 'permalink':URL})}]}}


def native():
    saved = item()
    saved['arguments']['variables']['body'] = saved['arguments']['variables']['body'].replace('Follow Up Link: N/A', 'Follow Up Link: ' + URL)
    events = [{'type':'item.completed','item':value} for value in (send(), saved,
        {'type':'agent_message','text':'Sent and posted.'})]
    parsed = codex_runner.parse_events('\n'.join(json.dumps(e) for e in events))
    return {'status':'finished', 'session_id':'synthetic', **parsed}


class EscalationReceiptTests(unittest.TestCase):
    def test_complete_marker_is_not_a_receipt_and_note_only_followup_can_continue(self):
        flows = escalations.Workflows()
        claimed = {'stage':'complete', 'note_id':'invented',
            'customer_url':'https://opshub.apps.opendoor.com/customers/synthetic', 'slack_url':URL}
        first = flows.execute('escalate to synthetic', lambda *args: {
            'status':'finished', 'session_id':'synthetic', 'result':URL + '\nROUTER_STATE: ' + json.dumps(claimed)},
            request_id='false-complete')
        self.assertEqual(first['workflow']['stage'], 'uncertain')
        self.assertNotIn('note_id', first['workflow'])
        # Also repair legacy in-memory/saved completion snapshots before guards.
        flows.items[first['workflow_id']]['state'] = claimed
        self.assertEqual(flows.public(first['workflow_id'])['workflow']['stage'], 'uncertain')
        calls = []
        done = flows.execute('I filed the ticket already. Find it and post it.',
            lambda *args: calls.append(args) or native(), workflow_id=first['workflow_id'],
            action='reply', request_id='note-only')
        self.assertEqual(calls[0][1], 'post_note')
        self.assertEqual(done['workflow']['stage'], 'complete')

    def test_draft_receipt_survives_plain_followup_then_manual_send_completes(self):
        draft = send()
        draft.update(server='codex_apps', tool='slack.slack_send_message_draft')
        draft['result']['content'][0]['text'] = json.dumps({'draft_id':'saved-draft', 'channel_link':'https://opendoor.enterprise.slack.com/archives/CTEST'})
        evidence = escalation_receipts.from_item(draft)
        self.assertEqual(evidence['draft']['draft_id'], 'saved-draft')
        self.assertNotIn('slack_urls', evidence, 'Draft is not a sent message')
        flows = escalations.Workflows()
        first = flows.execute('send and post it', lambda *args: {'status':'finished', 'session_id':'native', 'result':'Draft saved.',
            'blockers':['slack_channel_restricted'], 'escalation_evidence':evidence}, request_id='draft')
        self.assertEqual(first['workflow']['draft_id'], 'saved-draft')
        self.assertIn('Left the Slack message in drafts', first['workflow']['message'])
        second = flows.execute('', lambda *args: self.fail('Do not create another saved draft'),
            workflow_id=first['workflow_id'], action='draft', request_id='draft-again')
        self.assertEqual(second['workflow']['draft_id'], 'saved-draft')
        self.assertEqual(second['workflow']['stage'], 'integration_blocked')
        posted = native()
        posted['escalation_evidence']['slack_urls'] = []
        posted['escalation_evidence']['slack_message_keys'] = ['CTEST/p1234567890123456']
        complete = flows.execute('', lambda *args: posted, workflow_id=first['workflow_id'], action='post_note', request_id='post')
        self.assertEqual(complete['workflow']['stage'], 'complete')

    def test_search_and_channel_metadata_verify_manual_send_but_body_links_do_not(self):
        search = send()
        search.update(server='codex_apps', tool='slack.slack_search_public_and_private')
        text = '### Search result\nChannel: #synthetic\nPermalink: [Open](' + URL + ')\nText: \nBody'
        search['result']['content'][0]['text'] = json.dumps({'results':text})
        self.assertEqual(escalation_receipts.from_item(search), {'slack_urls':[URL]})
        search['result']['content'][0]['text'] = json.dumps({'results':'### Search result\nText: \nPermalink: [Open](' + URL + ')'})
        self.assertEqual(escalation_receipts.from_item(search), {})
        channel = {**search, 'tool':'slack.slack_read_channel', 'arguments':{'channel_id':'CTEST'}}
        channel['result'] = {'content':[{'type':'text','text':json.dumps({'messages':'Channel: #synthetic (CTEST)\n\n=== Test author === \nMessage TS: 1234567890.123456\nBody'})}]}
        self.assertEqual(escalation_receipts.from_item(channel), {'slack_message_keys':['CTEST/p1234567890123456']})
        channel['arguments'] = {'channel_id':'COTHER'}
        self.assertEqual(escalation_receipts.from_item(channel), {})

    def test_connector_namespaced_send_receipt(self):
        value = send()
        value.update(server='codex_apps', tool='slack.slack_send_message')
        value['result']['content'][0]['text'] = json.dumps({'message_link':URL, 'message_context':{}})
        self.assertEqual(escalation_receipts.from_item(value), {'slack_urls':[URL]})

    def test_thread_reply_link_confirms_both_actions(self):
        threaded = URL + '?thread_ts=1234567800.000001&cid=CTEST'
        sent = send()
        sent.update(server='codex_apps', tool='slack.slack_send_message')
        sent['result']['content'][0]['text'] = json.dumps({'message_link':threaded})
        saved = item()
        saved['arguments']['variables']['body'] = saved['arguments']['variables']['body'].replace('Follow Up Link: N/A', 'Follow Up Link: ' + threaded)
        parsed = codex_runner.parse_events('\n'.join(json.dumps({'type':'item.completed','item':value}) for value in (sent, saved)))
        response = escalations.Workflows().execute('send and post it', lambda *args: {
            'status':'finished', 'session_id':'threaded', **parsed}, request_id='threaded')
        self.assertEqual(response['workflow']['stage'], 'complete')
        self.assertEqual(response['workflow']['slack_url'], URL)
        self.assertTrue(response['workflow']['posted_note'])
        self.assertIn(threaded, response['result'], 'Keep the actual posted note unchanged')
        sent['result']['content'][0]['text'] = json.dumps({'ok':False, 'message_link':threaded})
        self.assertEqual(escalation_receipts.from_item(sent), {})

    def test_threaded_search_metadata_matches_message_without_query(self):
        search = send()
        search.update(server='codex_apps', tool='slack.slack_search_public_and_private')
        search['result']['content'][0]['text'] = json.dumps({'results':
            '### Search result\nPermalink: [Open](' + URL + '?thread_ts=1234567800.000001&cid=CTEST)\nText: \nBody'})
        self.assertEqual(escalation_receipts.from_item(search), {'slack_urls':[URL]})

    def test_plain_native_completion_returns_saved_note_and_clears_warning(self):
        flows = escalations.Workflows()
        response = flows.execute('send and post it', lambda *args: native(), request_id='first')
        self.assertEqual(response['workflow']['stage'], 'complete')
        self.assertIn('```\nProperty Address:', response['result'])
        self.assertIn(URL, response['result'])
        self.assertNotIn('PRIVATE-TOKEN', json.dumps(response))
        duplicate = flows.execute('', lambda *args: self.fail('Repeated action'),
            workflow_id=response['workflow_id'], action='send_and_post', request_id='duplicate')
        self.assertEqual(duplicate['status'], 'error')
        verified = flows.execute('', lambda *args: {'status':'finished', 'result':'Verified without changes.'},
            workflow_id=response['workflow_id'], action='verify', request_id='verify')
        self.assertEqual(verified['workflow']['stage'], 'uncertain')
        self.assertNotIn('posted_note', verified['workflow'])
        self.assertIn('Historical', verified['workflow']['message'])

    def test_note_alone_does_not_confirm_slack_and_send_alone_is_partial(self):
        for key, expected in [('slack_urls', 'uncertain'), ('posted_notes', 'slack_sent')]:
            response = native()
            response['escalation_evidence'][key] = []
            data = escalations.Workflows().execute('send and post it', lambda *args: response, request_id=key)
            self.assertEqual(data['workflow']['stage'], expected)

    def test_failed_send_draft_and_prose_are_not_receipts(self):
        for changes in ({'status':'failed'}, {'error':True}, {'tool':'slack_send_message_draft'},
                        {'server':'other'}, {'result':{'isError':True}},
                        {'result':{'content':[{'type':'text','text':'Sent ' + URL}]}},
                        {'result':{'content':[{'type':'text','text':json.dumps({'ok':False, 'permalink':URL})}]}}):
            self.assertEqual(escalation_receipts.from_item({**send(), **changes}), {})


if __name__ == '__main__':
    unittest.main()
