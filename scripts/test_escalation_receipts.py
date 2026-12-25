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
    def test_source_error_keeps_successful_note_send_and_identity_receipts_on_continuation(self):
        flows = escalations.Workflows()
        outcome = native()
        outcome.update(status='error', source_refresh_required=True,
            message='The authoritative skill changed during loading.',
            correction_save={'status':'blocked', 'message':'Source attribution remains unverified.'})
        original = flows.execute('send and post it. Save this for future use.', lambda *args: outcome,
            request_id='source-change-original', source_revision='old')
        workflow = original['workflow_id']
        self.assertEqual(original['status'], 'error', 'Unverified source save is not success')
        self.assertEqual(original['workflow']['stage'], 'blocked')
        self.assertEqual(original['workflow']['posted_note']['note_id'], 'synthetic-note')
        self.assertTrue(original['workflow']['slack_send_confirmed'])
        self.assertTrue(original['action_receipts_preserved'])
        self.assertIn('successful posting receipt', original['workflow']['message'])
        retained = flows.items[workflow]
        self.assertEqual(retained['sent_slack_urls'], [URL])
        self.assertTrue(retained['note_targets'])
        blocked = flows.execute('resume', lambda *args: self.fail('No action replay'),
            workflow_id=workflow, request_id='source-change-continue', source_revision='new')
        self.assertTrue(blocked['source_refresh_required'])
        self.assertEqual(blocked['workflow']['posted_note'], original['workflow']['posted_note'])
        self.assertTrue(blocked['workflow']['slack_send_confirmed'])
        self.assertTrue(blocked['action_receipts_preserved'])
        self.assertEqual(retained['source_revision'], 'old', 'Never attest changed sources were loaded')

    def test_error_with_prose_or_research_link_never_becomes_a_posting_receipt(self):
        for evidence in ({}, {'slack_urls':[URL]}):
            result = escalations.Workflows().execute('send and post it', lambda *args: {
                'status':'error', 'session_id':'synthetic', 'source_refresh_required':True,
                'result':'The note was posted.', 'escalation_evidence':evidence}, request_id='no-receipt')
            self.assertNotEqual(result['workflow']['stage'], 'complete')
            self.assertNotIn('posted_note', result['workflow'])
            self.assertFalse(result['workflow'].get('slack_send_confirmed'))

    def test_source_error_preserves_send_without_inventing_a_note_receipt(self):
        flows = escalations.Workflows()
        response = native()
        response['escalation_evidence']['posted_notes'] = []
        response.update(status='error', source_refresh_required=True,
            message='The authoritative skill changed during loading.')
        first = flows.execute('send and post it', lambda *args:response,
            request_id='source-error-send', source_revision='old')
        self.assertTrue(first['action_receipts_preserved'])
        self.assertTrue(first['workflow']['slack_send_confirmed'])
        self.assertEqual(first['workflow']['slack_url'], URL)
        self.assertNotIn('posted_note', first['workflow'])
        blocked = flows.execute('resume', lambda *args:self.fail('No duplicate send'),
            workflow_id=first['workflow_id'], request_id='continue-send', source_revision='new')
        self.assertTrue(blocked['action_receipts_preserved'])
        self.assertEqual(blocked['workflow']['slack_url'], URL)
        self.assertNotIn('posted_note', blocked['workflow'])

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

    def test_draft_retains_the_operator_caller_and_composed_property(self):
        # A blocked draft must not make a later turn ask the operator again for
        # the caller and property they already supplied.
        note = ('```\nProperty Address: 123 Example Lane, Example City, SC 29000\n\n'
                'Reason for Call: Seller called.\n\nCustomer Concerns: Considering cancelling.\n\n'
                'Solution Offered: Prepared an escalation to Bill Kellogg.\n\nFollow Up Link:\n```')
        flows = escalations.Workflows()
        first = flows.execute(
            '+1 202-555-0123\n123 Example Lane, Example City, SC 29000\nseller called, escalate to Bill Kellogg',
            lambda *args: {'status':'finished','session_id':'native','result':note},
            request_id='draft-identity')
        item = flows.items[first['workflow_id']]
        self.assertEqual(item.get('caller_contact'), {'phone':'+12025550123'})
        self.assertEqual(item.get('case_address'), '123 Example Lane, Example City, SC 29000')
        # A later recovery turn carries both, so identity is reused not re-asked.
        prompts = []
        flows.execute('verify the existing outcome',
            lambda *args: prompts.append(args[0]) or {'status':'finished','session_id':'native','result':note},
            workflow_id=first['workflow_id'], action='verify', request_id='followup-identity')
        self.assertTrue(prompts, 'the recovery turn ran')
        self.assertIn('+12025550123', str(prompts[-1]))
        self.assertIn('123 Example Lane', str(prompts[-1]))
        # Inventory is context only: it never becomes an action receipt.
        self.assertNotIn('posted_note', flows.items[first['workflow_id']].get('state', {}))

    def test_draft_thread_is_parent_context_only_and_survives_delivery_check(self):
        draft = send()
        parent = '1234567890.123456'
        draft.update(tool='slack_send_message_draft', arguments={'channel_id':'CTEST', 'thread_ts':parent})
        draft['arguments']['message']='A short synthetic follow-up.'
        draft['result']['content'][0]['text'] = json.dumps({'draft_id':'saved-draft',
            'channel_link':'https://example.slack.com/archives/CTEST'})
        evidence = escalation_receipts.from_item(draft)
        self.assertEqual(evidence['draft']['draft_thread_ts'], parent)
        self.assertEqual(evidence['draft']['_thread_preview'],draft['arguments']['message'])
        self.assertEqual(set(evidence), {'draft'})
        for args in ({'channel_id':'COTHER','thread_ts':parent}, {'channel_id':'CTEST'},
                     {'channel_id':'CTEST','thread_ts':parent+'/invalid'}):
            other = escalation_receipts.from_item({**draft,'arguments':{**args,'message':'Wrong thread.'}})['draft']
            self.assertEqual(other['draft_thread_ts'], '')
            self.assertNotIn('_thread_preview',other)
        flows = escalations.Workflows()
        first = flows.execute('Synthetic escalation', lambda *args: {'status':'finished',
            'session_id':'native','result':'Draft saved.', 'escalation_evidence':evidence}, request_id='draft')
        self.assertEqual(first['slack_draft_preview']['request_id'],'draft')
        self.assertEqual(first['slack_draft_preview']['text'],'A short synthetic follow-up.')
        self.assertNotIn('_thread_preview',first['workflow'])
        checked = flows.execute('Post OpsHub note', lambda *args: {'status':'finished','session_id':'native',
            'result':'Please paste the Slack message link.'}, workflow_id=first['workflow_id'],
            action='post_note', request_id='check')
        self.assertEqual(checked['workflow']['draft_thread_ts'], parent)
        self.assertNotIn('slack_draft_preview',checked)
        self.assertNotIn('slack_url', checked['workflow'])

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
        self.assertNotIn('draft_thread_ts', complete['workflow'])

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
        self.assertEqual(escalation_receipts.from_item(value), {'slack_urls':[URL], 'sent_slack_urls':[URL]})

    def test_case_identity_is_read_only_from_the_composed_message(self):
        caller = 'https://opshub.apps.opendoor.com/customers/synthetic-caller'
        prop = 'https://opshub.apps.opendoor.com/property/synthetic-property'
        draft = send()
        draft.update(server='codex_apps', tool='slack.slack_send_message_draft')
        draft['arguments'] = {'channel_id':'CFAKE', 'message':
            '<@UFAKE> [123 Example St](' + prop + ')\nSeller <' + caller + '|Synthetic Caller> called.'}
        draft['result']['content'][0]['text'] = json.dumps({'draft_id':'saved-draft'})
        self.assertEqual(escalation_receipts.from_item(draft)['case_links'], [caller, prop])
        # A lookup hit carries no case identity, even when its body names the
        # same records; only a message the workflow composed itself binds it.
        search = {**send(), 'server':'codex_apps', 'tool':'slack.slack_search_public_and_private'}
        search['arguments'] = {'keywords':['synthetic']}
        search['result']['content'][0]['text'] = json.dumps({'results':
            '### Result 1 of 1\nPermalink: [Open](' + URL + ')\nText: \n<' + caller + '|Caller>'})
        evidence = escalation_receipts.from_item(search)
        self.assertEqual(evidence.get('slack_urls'), [URL])
        self.assertNotIn('case_links', evidence)
        for malformed in ('https://opshub.apps.opendoor.com/customer/synthetic-caller',
                          'http://opshub.apps.opendoor.com/customers/synthetic-caller'):
            self.assertEqual(escalation_receipts.case_links_in(malformed), [], malformed)

    def test_research_link_does_not_confirm_delivery_of_pending_workflow_ticket(self):
        ticket = ('--- WORKFLOW TICKET ---\n\nSynthetic ticket fields.\n\n'
                  'Ticket prepared, not submitted; OpsHub note not posted.')
        for marker in ('', '\nROUTER_STATE: ' + json.dumps({'stage':'slack_sent', 'slack_url':URL})):
            flows = escalations.Workflows()
            response = flows.execute('escalate to synthetic', lambda *args: {
                'status':'finished', 'session_id':'synthetic-ticket', 'result':ticket + marker,
                'escalation_evidence':{'slack_urls':[URL]}}, request_id='ticket')
            self.assertEqual(response['workflow']['stage'], 'prepared')
            self.assertFalse(response['workflow'].get('slack_send_confirmed'))
            self.assertFalse(response['workflow'].get('slack_url'))
            calls = []
            done = flows.execute('', lambda *args: calls.append(args) or native(),
                workflow_id=response['workflow_id'], action='post_note', request_id='post-ticket')
            self.assertEqual(calls[0][0], 'post it')
            self.assertEqual(calls[0][1], 'post_note')
            self.assertEqual(done['workflow']['stage'], 'complete')

    def test_search_alone_does_not_confirm_send_without_a_matching_posted_note(self):
        response = escalations.Workflows().execute('escalate to synthetic', lambda *args: {
            'status':'finished', 'session_id':'synthetic-search', 'result':'Research complete.',
            'escalation_evidence':{'slack_urls':[URL]}}, request_id='search-only')
        self.assertEqual(response['workflow']['stage'], 'uncertain')

    def test_lockbox_field_pack_is_prepared_not_sent_or_posted(self):
        ticket = ('--- WORKFLOW TICKET ---\n\nOpen **Lockbox Helper** in **#lockbox-help**.\n\n'
                  'Flip Token or Address\n```\n123 Example Ln, Example, SC 29000\n```\n\n'
                  'Context\n```\nAgent called requesting lockbox code help after closing.\n```\n\n'
                  'Ticket prepared, not submitted; OpsHub note not posted. '
                  'The What do you need help with? dropdown requires manual selection in Slack; options are not verified.')
        calls = []
        response = escalations.Workflows().execute('agent called for lockbox code after closing. escalate to lockbox help',
            lambda *args: calls.append(args) or {'status':'finished','session_id':'synthetic-lockbox','result':ticket},
            request_id='lockbox-form')
        self.assertEqual(len(calls), 1)
        self.assertEqual(response['result'], ticket)
        state = response['workflow']
        self.assertEqual(state['stage'], 'prepared')
        self.assertFalse(state.get('slack_send_confirmed'))
        self.assertFalse(state.get('slack_url'))
        self.assertFalse(state.get('posted_note'))
        self.assertFalse(state.get('note_id'))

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

    def test_internal_send_and_html_escaped_opshub_echo_complete_in_one_turn(self):
        link = URL+'?thread_ts=1234567800.000001&cid=CTEST'
        sent = send()
        sent.update(server='codex_apps', tool='slack.slack_send_message')
        sent['result']['content'][0]['text'] = json.dumps({'message_link':link})
        args = item()['arguments']['variables']
        args.pop('createdByToken')
        args['body'] = args['body'].replace('Follow Up Link: N/A','Follow Up Link: '+link)
        returned = {**args, 'id':'synthetic-note','body':args['body'].replace('&','&amp;')}
        saved = {'type':'mcp_tool_call','server':'opendoor-opshub','tool':'flip_note_add',
            'status':'completed','arguments':args,'result':{'content':[{'type':'text','text':json.dumps({
                'tool':'flip_note_add','environment':'production','data':returned})}]}}
        events = [sent,saved,{'type':'agent_message','text':'Slack and OpsHub complete.'}]
        parsed = codex_runner.parse_events('\n'.join(json.dumps({'type':'item.completed','item':value}) for value in events))
        workflows = escalations.Workflows()
        result = workflows.execute('Escalate to Example',lambda *args:{
            'status':'finished','session_id':'threaded',**parsed},request_id='first')
        self.assertEqual(result['workflow']['stage'],'complete')
        self.assertEqual(result['workflow']['posted_note']['body'],args['body'])
        self.assertEqual(result['workflow']['slack_url'],URL)
        duplicate = workflows.execute('post it',lambda *args:self.fail('No repeat'),request_id='again',
            workflow_id=result['workflow_id'],action='post_note')
        self.assertIn('already',duplicate['message'])

    def test_manual_form_reminder_is_not_a_pending_answer_and_post_continues(self):
        reminder = 'What do you need help with?: Select the appropriate dropdown option manually.'
        pack = '--- WORKFLOW TICKET ---\n\nSynthetic fields.\n\n' + reminder
        for explicit in ({}, {'needs_input':True, 'input_question':reminder}):
            with self.subTest(explicit=explicit):
                flows = escalations.Workflows()
                first = flows.execute('escalate to synthetic workflow', lambda *args: {
                    'status':'finished', 'session_id':'retained-form', 'result':pack, **explicit}, request_id='prepare')
                self.assertEqual(first['workflow']['stage'], 'prepared')
                self.assertTrue(first['workflow']['workflow_ticket'])
                # Existing saved views may still have the old, false question.
                flows.items[first['workflow_id']]['state'].update(stage='needs_input', question=reminder)
                calls = []
                done = flows.execute('', lambda *args: calls.append(args) or native(),
                    workflow_id=first['workflow_id'], action='post_note', request_id='post')
                self.assertEqual(calls[0][:3], ('post it', 'post_note', 'retained-form'))
                self.assertEqual(done['workflow']['stage'], 'complete')
                flows.execute('', lambda *args:self.fail('Duplicate post'),
                    workflow_id=first['workflow_id'], action='post_note', request_id='duplicate')
                self.assertEqual(len(calls), 1)

    def test_form_reminder_cannot_hide_real_caller_question_or_choices(self):
        reminder = 'Category: Select the appropriate dropdown option manually.'
        question = 'Please provide the calling agent phone number, email, or customer link.'
        for real in (question, 'Which caller is this?\n\n- Alex Example\n- Separate customer'):
            flows = escalations.Workflows()
            pack = '--- WORKFLOW TICKET ---\n\n' + reminder + '\n\n' + real
            first = flows.execute('escalate to synthetic workflow', lambda *args: {
                'status':'finished','session_id':'retained-form','result':pack}, request_id='prepare')
            self.assertEqual(first['workflow']['stage'], 'needs_input')
            self.assertIn(real.replace('\n\n', '\n'), first['workflow']['question'])
            self.assertNotIn(reminder, first['workflow']['question'])
            blocked = flows.execute('', lambda *args:self.fail('Identity bypassed'),
                workflow_id=first['workflow_id'], action='post_note', request_id='blocked')
            self.assertEqual(blocked['workflow']['stage'], 'needs_input')
        # Outside an external form handoff, do not rewrite explicit questions.
        self.assertIn(reminder, escalations.native_question(reminder))
        for actual in (reminder+'\n\n- Verified option A\n- Verified option B',
                       'Which caller is this? '+reminder):
            self.assertIn(actual.replace('\n\n', '\n'), escalations.native_question(
                '--- WORKFLOW TICKET ---\n\n'+actual))

    def test_form_marker_survives_a_later_missing_identity_response(self):
        flows = escalations.Workflows()
        first = flows.execute('draft it', lambda *args:{'status':'finished', 'session_id':'retained-form',
            'result':'--- WORKFLOW TICKET ---\n\nSynthetic field pack.'}, request_id='prepare')
        pending = flows.execute('', lambda *args:{'status':'finished','session_id':'retained-form',
            'result':'Submitted ticket found. What is the calling agent phone number?'},
            workflow_id=first['workflow_id'], action='post_note', request_id='post')
        self.assertEqual(pending['workflow']['stage'], 'needs_input')
        self.assertTrue(pending['workflow']['workflow_ticket'])
        calls = []
        done = flows.execute('+1 202-555-0112', lambda *args:calls.append(args) or native(),
            workflow_id=first['workflow_id'], action='reply', request_id='answer')
        self.assertEqual(calls[0][1:3], ('post_note', 'retained-form'))
        self.assertEqual(done['workflow']['stage'], 'complete')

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
