"""Escalation actions, native continuations and partial results; no external writes."""
import json
import sys
import threading
import tempfile
import os
import unittest
from pathlib import Path
from unittest.mock import patch
from http.client import HTTPConnection

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import escalations
import server
from test_support import isolate_app_state

SLACK = "https://opendoor.slack.com/archives/C026P10RHLY/p1793020000123456"
CUSTOMER = "https://opshub.apps.opendoor.com/customers/customer-one"
PROPERTY = "https://opshub.apps.opendoor.com/property/property-one"
NOTE = "```\nProperty Address: Example address\n\nReason for Call: Buyer called.\n\nCustomer Concerns: Needs property information.\n\nSolution Offered: Escalated to the verified owner.\n\nFollow Up Link: " + SLACK + "\n\n" + PROPERTY + "\n```"


def result(stage="drafted", text=NOTE, **kwargs):
    state = {"stage": stage, "message": "Test workflow status", **kwargs}
    if stage == "drafted":
        state.setdefault("draft_id", "verified-draft")
    response = {"status": "finished", "thread_id": "native-session-one", "session_id": "native-session-one", "result": text + "\nROUTER_STATE: " + json.dumps(state)}
    if stage == 'complete' and kwargs.get('note_id') and kwargs.get('customer_url') and kwargs.get('slack_url'):
        body = NOTE.removeprefix('```\n').removesuffix('\n```')
        response['escalation_evidence'] = {'slack_urls':[kwargs['slack_url']], 'posted_notes':[{
            'note_id':kwargs['note_id'], 'customer_url':kwargs['customer_url'], 'body':body,
            'body_sha256':escalations.note_receipts.body_hash(body)}]}
    return response


class EscalationTests(unittest.TestCase):
    def test_participant_mismatch_retains_authority_without_auto_continuation(self):
        # Mocked owner output tests transport only, not model identity reasoning.
        for channel in ('listing-partner', 'hsa'):
            for mismatch in ('target name', 'caller/property relationship', 'address', 'target role'):
                with self.subTest(channel=channel, mismatch=mismatch), tempfile.TemporaryDirectory() as directory:
                    path = Path(directory) / 'workflow.json'
                    calls = []
                    question = (f'The stated {mismatch} differs from the verified {channel} case. '
                                'Which case should I use?\n- Use the verified case\n- Correct the supplied case')
                    def run(*args):
                        calls.append(args)
                        return {'status':'finished', 'session_id':'mismatch-session',
                                'result':question + '\n\nSlack not sent. OpsHub note not posted.'}
                    flows = escalations.Workflows(path)
                    first = flows.execute('Escalate to Alex Example', run,
                        requested='send_and_post', project_native=True, request_id='mismatch')
                    self.assertEqual(len(calls), 1, 'No automatic second model turn')
                    self.assertEqual(first['workflow']['stage'], 'needs_input')
                    self.assertIn(question, first['workflow']['question'])
                    self.assertNotIn('posted_note', first['workflow'])
                    self.assertNotIn('draft_id', first['workflow'])
                    # Reading saved work is inert; an answer stays with its source case.
                    flows = escalations.Workflows(path)
                    self.assertEqual(len(calls), 1)
                    flows.execute('Correct the supplied case', run,
                        workflow_id=first['workflow_id'], action='reply', request_id='resolution')
                    self.assertEqual(calls[1][:3],
                        ('Correct the supplied case', 'send_and_post', 'mismatch-session'))
                    self.assertEqual(len(calls), 2, 'Only the explicit answer adds a turn')

    def test_matching_escalation_keeps_single_owner_execution(self):
        calls = []
        def run(*args):
            calls.append(args)
            return result('complete', slack_url=SLACK, note_id='note-one', customer_url=CUSTOMER)
        response = escalations.Workflows().execute('Escalate to Alex Example', run,
            requested='send_and_post', project_native=True, request_id='matching')
        self.assertEqual(len(calls), 1)
        self.assertEqual(response['workflow']['stage'], 'complete')
        self.assertEqual(response['workflow']['posted_note']['note_id'], 'note-one')

    def test_background_search_failure_stays_blocked_without_magic_prefix(self):
        reports = (
            'Admin shows the matching duplicate, but the required merge helper could not validate its pane. No merge was submitted. Slack and the OpsHub note remain pending.',
            'The merge helper needs repair before I can safely finish the authorized flow.',
            'The merge is blocked because Admin search will not submit. The note remains pending.',
            'The retry hit the same blocker: Admin search still won’t accept Enter in the background window. No merge or OpsHub note was posted.',
            'Admin search cannot submit in the background window. Repair the browser connection first.')
        for text in reports:
            for status in ('finished', 'partial'):
                with self.subTest(text=text, status=status):
                    response = escalations.Workflows().execute('Synthetic task', lambda *args: {
                        'status':status, 'result':text, 'session_id':'synthetic-session'},
                        requested='send_and_post', project_native=True, request_id='blocked')
                    self.assertEqual(response['workflow']['stage'], 'blocked')
                    self.assertEqual(response['workflow']['message'], text)
                    self.assertNotIn('posted_note', response['workflow'])
        for text in ('```\nThe merge is blocked.\n```', '> The retry hit the same blocker.',
                     'The merge was blocked earlier; it is now verified.', 'The draft is ready. Nothing was posted.'):
            self.assertEqual(escalations.reported_blocker(text), '')

    def test_short_retry_retains_scope_session_and_receipts_after_restart(self):
        for requested in ('draft', 'post_note', 'send_and_post'):
            with self.subTest(requested=requested), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / 'workflow.json'
                flows = escalations.Workflows(path)
                initial = {'draft':'Draft it', 'post_note':'post it', 'send_and_post':'send and post it'}[requested]
                first = flows.execute(initial, lambda *args: {
                    'status':'finished', 'session_id':'retained-session',
                    'result':'The merge is blocked because Admin search cannot submit.',
                    'escalation_evidence':{'slack_urls':[SLACK]}},
                    requested=requested, request_id='first')
                handle = first['workflow_id']
                for index, query in enumerate(('continue', 'try again', 'Please resume.')):
                    flows = escalations.Workflows(path)
                    calls = []
                    response = flows.execute(query, lambda *args: calls.append(args) or {
                        'status':'finished', 'session_id':'retained-session',
                        'result':'The retry hit the same blocker: Admin search cannot submit.'},
                        workflow_id=handle, action='reply', request_id=str(index))
                    self.assertEqual(calls[0][:3], (query, requested, 'retained-session'))
                    self.assertEqual(flows.items[handle]['slack_urls'], [SLACK])
                    self.assertEqual(response['workflow']['stage'], 'blocked')
                    self.assertNotIn('posted_note', response['workflow'])
                    flows.execute(query, lambda *args:self.fail('Duplicate retry'),
                        workflow_id=handle, action='reply', request_id=str(index))

    def test_native_blocker_never_becomes_prepared(self):
        text = 'Blocked: the OpsHub connector session has expired. Nothing was sent or posted.\n\nPlease refresh the OpsHub connector authentication.'
        for status in ('finished', 'partial'):
            workflows = escalations.Workflows()
            response = workflows.execute('Synthetic access issue', lambda *args: {
                'status':status, 'result':text, 'session_id':'synthetic-session'},
                project_native=True, request_id=status)
            self.assertEqual(response['workflow']['stage'], 'blocked')
            self.assertEqual(response['workflow']['blocker_code'], 'reported_blocker')
            self.assertEqual(response['result'], text)
            self.assertNotIn('posted_note', response['workflow'])

    def test_observed_auth_failure_keeps_action_outcome_unconfirmed(self):
        response = escalations.Workflows().execute('Synthetic access issue', lambda *args: {
            'status':'finished', 'result':'Connection unavailable.', 'session_id':'synthetic-session',
            'blockers':['opshub_auth_expired']}, project_native=True, request_id='auth')
        self.assertEqual(response['workflow']['stage'], 'blocked')
        self.assertEqual(response['workflow']['blocker_code'], 'opshub_auth_expired')
        self.assertNotIn('posted_note', response['workflow'])
        for text in ('```\nBlocked: quoted document\n```', '> Blocked: quoted document'):
            self.assertEqual(escalations.reported_blocker(text), '')

    def test_observed_auth_failure_retains_explicit_operator_choices(self):
        question = ('How would you like to continue?\n\n'
                    '- Refresh OpsHub authentication, then recheck read-only.\n'
                    '- Keep the escalation pending.')
        text = 'The OpsHub session expired. No records were changed.\n\n' + question
        flows = escalations.Workflows()
        response = flows.execute('Synthetic access issue', lambda *args: {
            'status':'finished', 'result':text, 'session_id':'synthetic-session',
            'blockers':['opshub_auth_expired']}, project_native=True, request_id='auth-choice')
        self.assertEqual(response['workflow']['stage'], 'needs_input')
        self.assertEqual(response['workflow']['blocker_code'], 'opshub_auth_expired')
        self.assertEqual(response['workflow']['question'], question.replace('\n\n', '\n'))
        self.assertEqual(response['result'], text)
        self.assertNotIn('posted_note', response['workflow'])
        self.assertNotIn('slack_url', response['workflow'])

    def test_reported_blocker_preserves_a_real_operator_question(self):
        text = 'Blocked: caller identity is missing.\n\nWhich profile belongs to the caller?\n\n- Alex Example\n- Separate customer'
        response = escalations.Workflows().execute('Synthetic caller', lambda *args: {
            'status':'finished', 'result':text, 'session_id':'synthetic-session'},
            project_native=True, request_id='question')
        self.assertEqual(response['workflow']['stage'], 'needs_input')
        self.assertIn('Which profile', response['workflow']['question'])

    def setUp(self):
        isolate_app_state(self)
        replacement = patch.object(server, '_escalation_workflows', escalations.Workflows())
        replacement.start()
        self.addCleanup(replacement.stop)

    def test_confirmed_completion_survives_text_fence_and_formatting_issue(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            for name, text, valid in [('text',NOTE.replace('```\n','```text\n',1),True),('malformed','Confirmed posted note; '+SLACK,True)]:
                with patch.object(server,'run_project',return_value=result('complete',text=text,slack_url=SLACK,note_id='receipt',customer_url=CUSTOMER)):
                    conn=HTTPConnection('127.0.0.1',httpd.server_port)
                    conn.request('POST','/api/run',json.dumps({'query':'Escalate to owner','workflow_route':'xa-quick-slack','escalation_mode':'send_and_post','request_id':'format-'+name}))
                    data=json.loads(conn.getresponse().read());conn.close()
                    self.assertEqual(data['status'],'finished')
                    self.assertEqual(data['workflow']['stage'],'complete')
                    self.assertEqual(data['has_note'],valid)
                    self.assertEqual('output_warning' in data,not valid)
                    saved=server._escalation_workflows.public(data['workflow_id'])
                    self.assertEqual(saved['status'],'finished')
                    self.assertEqual(saved['workflow']['stage'],'complete')
        finally:
            httpd.shutdown();httpd.server_close()
        self.assertFalse(server.output_contract_ok('xa-quick-slack',NOTE.replace('```\n','```python\n',1)))

    def test_restart_preserves_native_session_and_verify_is_read_only(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'workflows.json'
            flows = escalations.Workflows(path)
            sent = result('slack_sent', slack_url=SLACK, customer_url=CUSTOMER)
            sent['escalation_evidence'] = {'slack_urls':[SLACK], 'sent_slack_urls':[SLACK]}
            first = flows.execute('original call; send and post it', lambda *args: sent,
                requested='send_and_post', request_id='first')
            handle = first['workflow_id']
            flows = escalations.Workflows(path)
            calls=[]
            def verify(query, mode, session, context):
                calls.append((query,mode,session,context))
                return {'status':'timeout','message':'Verification paused', 'session_id':session}
            flows.execute('',verify,workflow_id=handle,action='verify',request_id='verify')
            self.assertEqual(calls[0][1:3],('verify',None))
            self.assertIn('still exist now, without making changes.', calls[0][0])
            self.assertIn(SLACK, calls[0][0])
            self.assertEqual(calls[0][3], '')
            self.assertEqual(flows.items[handle]['mode'],'send_and_post')
            self.assertEqual(flows.items[handle]['state']['slack_url'],SLACK)
            public=flows.public(handle)
            self.assertNotIn('session_id',json.dumps(public))
            self.assertNotIn('original call',path.read_text())
            self.assertEqual(os.stat(path).st_mode & 0o777,0o600)
            resumed=escalations.Workflows(path)
            blocked=resumed.execute('',verify,workflow_id=handle,action='verify',request_id='verify')
            self.assertEqual(blocked['status'],'error')
            self.assertEqual(len(calls),1)

    def test_imperative_escalation_overrides_routine_note_keywords(self):
        for verb in ('escalate to', 'please escalate this to', 'escalated to', 'escalating to'):
            query = f'seller called to discuss their final offer it expires in one day. {verb} Andrea.'
            self.assertEqual(server.search(query)[0]['id'], 'xa-quick-slack', query)
        for query in ('seller called about their Final Offer', 'seller called about Final Offer; do not escalate to Andrea.', 'seller said no escalation needed.'):
            self.assertEqual(server.search(query)[0]['id'], 'xa-notes', query)
        self.assertEqual(server.search('ticket 5018827 escalated to engineering')[0]['id'], 'escalation')

    def test_http_imperative_selects_escalation_adapter_and_send_then_post(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            fake = result('complete', slack_url=SLACK, note_id='confirmed-note', customer_url=CUSTOMER)
            with patch.object(server, 'run_project', return_value=fake) as native:
                conn = HTTPConnection('127.0.0.1', httpd.server_port)
                conn.request('POST', '/api/run', json.dumps({
                    'query':'seller called to discuss their final offer it expires in one day. escalate to Andrea.',
                    'escalation_mode':'send_and_post', 'request_id':'imperative-route-test', 'workflow_route':'auto'}))
                response = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(response['route'], 'xa-quick-slack')
                self.assertEqual(response['workflow_label'], 'XA escalation')
                self.assertEqual(response['workflow']['stage'], 'complete')
                self.assertEqual(native.call_args.kwargs['timeout'], 900)
                self.assertIn('/Escalations/', str(native.call_args.args[1]) + '/')
                self.assertTrue(native.call_args.kwargs['project_native'])
                self.assertNotIn('shared_sources', native.call_args.kwargs)
                self.assertNotIn('adapter_context', native.call_args.kwargs)
            self.assertEqual(native.call_args.args[0], 'seller called to discuss their final offer it expires in one day. escalate to Andrea.')
            with patch.object(server, 'run_project', return_value=result('drafted')) as native:
                conn = HTTPConnection('127.0.0.1', httpd.server_port)
                conn.request('POST', '/api/run', json.dumps({'query':'a freeform call', 'workflow_route':'xa-quick-slack', 'escalation_mode':'draft', 'request_id':'manual-route-test'}))
                response = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(response['route'], 'xa-quick-slack')
                self.assertEqual(native.call_args.args[0], 'a freeform call')
                self.assertTrue(native.call_args.kwargs['project_native'])
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_xa_escalation_keeps_nested_account_cleanup_in_scope(self):
        for query in ("fo escalate hsa", "buyer info escalated to Lisa duplicate accounts"):
            self.assertEqual(server.search(query)[0]["id"], "xa-quick-slack")

    def test_action_modes_and_explicit_draft_precedence(self):
        for query, expected in (
            ("buyer questions escalated to verified owner", "send_and_post"),
            ("buyer questions escalated to verified owner draft it", "draft"),
            ("draft it/post it", "draft"),
            ("do not send this", "draft"),
            ("do not escalate to Andrea", "draft"),
            ("post it", "post_note"),
            ("yes send the slack message then post the ops hub note", "draft"),
            ("send it then post it after", "send_and_post"),
            ("send and post", "draft"),
            ("send and post it", "send_and_post"),
            ("post it after", "draft"),
            ("I already sent Slack; post the note", "draft"),
            ("I already sent Slack", "draft"),
            ("post-close concern escalated to verified owner", "send_and_post"),
            ("escalate to Kerry", "send_and_post"),
            ("fo escalate hsa", "send_and_post"),
            ("escalating to owner", "send_and_post"),
            ('Caller said "escalate to Kerry"', "draft"),
            ("Caller said escalate to Kerry", "draft"),
            ("I already escalated to Kerry", "draft"),
            ("Why did escalate to Kerry not send?", "draft"),
            ("you were supposed to escalate to Kerry", "draft"),
            ("Save this: escalate to Kerry should send and post", "draft"),
            ("escalate to Kerry, don't send", "draft"),
            ("escalate to Kerry, do not post", "draft"),
            ("escalate to Kerry, paste-only", "draft"),
            ("escalate to Kerry, preview only", "draft"),
            ("keep primary@example.test", "draft"),
        ):
            self.assertEqual(escalations.choose_mode(query, "send_and_post"), expected, query)
        self.assertEqual(escalations.choose_mode('primary@example.test', 'send_and_post', answering_pending=True), 'send_and_post')

    def test_call_narrative_about_how_does_not_cancel_current_escalation(self):
        query = ('+1 202-555-0142\n123 Example St, Example City, GA 30000\n'
                 'Agent called about how the listing shows different public details. '
                 'Escalate to example listings team.')
        self.assertEqual(escalations.choose_mode(query), 'send_and_post')
        calls = []
        flows = escalations.Workflows()
        first = flows.execute(query, lambda *args: calls.append(args) or result(
            'needs_input', question='Which destination should I use?'), request_id='narrative')
        flows.execute('Use the verified destination', lambda *args: calls.append(args) or result('prepared'),
            workflow_id=first['workflow_id'], action='reply', request_id='destination-answer')
        self.assertEqual([call[1] for call in calls], ['send_and_post', 'send_and_post'])
        self.assertEqual(calls[0][0], query)
        for suffix in (' Draft only.', ' Do not send.', ' Do not post.'):
            self.assertEqual(escalations.choose_mode(query + suffix), 'draft')
        self.assertEqual(escalations.choose_mode(
            'Why did the agent call about how the listing looks? Escalate to example team.'), 'draft')
        self.assertEqual(escalations.choose_mode('How do I escalate to example listings team?'), 'draft')
        self.assertEqual(escalations.choose_mode(
            'Explain about how the system should escalate to example listings team.'), 'draft')
        self.assertEqual(escalations.choose_mode('Caller said "escalate to example listings team"'), 'draft')

    def test_multi_link_note_and_no_extra_fields(self):
        self.assertTrue(server.output_contract_ok("xa-quick-slack", NOTE))
        self.assertFalse(server.output_contract_ok("xa-quick-slack", NOTE.replace("Solution Offered:", "Resolution:")))
        self.assertFalse(server.output_contract_ok("xa-quick-slack", NOTE.replace("\n```", "\nFollow Up Required: Yes\n```")))

    def test_mixed_post_it_and_current_escalation_uses_full_request(self):
        for query in (
            'Agent called about failed remote access. post it. escalated to proj-example-access',
            'Agent called about failed remote access. escalated to proj-example-access. post it',
            'Agent called about failed remote access. poist it. escalated to proj-example-access',
        ):
            with self.subTest(query=query):
                calls = []
                flows = escalations.Workflows()
                first = flows.execute(query, lambda *args: calls.append(args) or result(
                    'needs_input', question='Which email should remain primary?'),
                    requested='send_and_post', request_id='mixed')
                self.assertEqual(calls[0][:2], (query, 'send_and_post'))
                flows.execute('primary@example.test', lambda *args: calls.append(args) or result('prepared'),
                    workflow_id=first['workflow_id'], action='reply', request_id='answer')
                self.assertEqual(calls[1][:3], ('primary@example.test', 'send_and_post', 'native-session-one'))

    def test_mixed_command_preserves_non_send_boundaries(self):
        for query, expected in (
            ('post it', 'post_note'),
            ('escalated to proj-example-access. post it on OpsHub', 'post_note'),
            ('post it. escalated to proj-example-access. draft it', 'draft'),
            ('post it. escalated to proj-example-access. paste-only', 'draft'),
            ('post it. escalated to proj-example-access. do not send', 'draft'),
            ('post it. escalated to proj-example-access. do not post', 'draft'),
            ('I already escalated to proj-example-access. post it', 'post_note'),
            ('Already posted in Slack; escalated to proj-example-access. post it', 'post_note'),
            ('I filed the workflow ticket; escalated to proj-example-access. post it', 'post_note'),
            ('Slack was sent; escalated to proj-example-access. post it', 'post_note'),
            ('Caller said "post it; escalate to proj-example-access"', 'draft'),
            ('Why did "post it; escalated to proj-example-access" fail?', 'draft'),
            ('Save this rule: "post it; escalated to proj-example-access"', 'draft'),
        ):
            with self.subTest(query=query):
                self.assertEqual(escalations.choose_mode(query, 'send_and_post'), expected)

    def test_channel_clarification_retains_current_escalation_authority(self):
        calls = []
        flows = escalations.Workflows()
        first = flows.execute('Agent called about access. post it. escalated to proj-example-access',
            lambda *args: calls.append(args) or result('needs_input', question='Which channel do you mean?'),
            requested='send_and_post', request_id='channel-question')
        flows.execute('proj-example-access is the channel',
            lambda *args: calls.append(args) or result('prepared'),
            workflow_id=first['workflow_id'], action='reply', request_id='channel-answer')
        self.assertEqual(calls[1][:3], ('proj-example-access is the channel', 'send_and_post', 'native-session-one'))

    def test_transport_removed_and_receipts_required_for_completion(self):
        text, state = escalations.parse_result(result("complete")["result"])
        self.assertEqual(text, NOTE)
        self.assertEqual(state["stage"], "uncertain")
        text, state = escalations.parse_result(result("complete", slack_url=SLACK, note_id="note-one", customer_url=CUSTOMER)["result"])
        self.assertEqual(state["stage"], "complete")
        self.assertNotIn("ROUTER_STATE", text)
        _, state = escalations.parse_result(result("complete", slack_url="javascript:alert(1)", note_id="note-one", customer_url=CUSTOMER)["result"])
        self.assertEqual(state["stage"], "uncertain")

    def test_real_restriction_code_overrides_a_repeated_confirmation_question(self):
        workflows = escalations.Workflows()
        calls = []
        def run(*args):
            calls.append(args)
            response = result('needs_input', text=NOTE, question='Send again?')
            response['blockers'] = ['slack_channel_restricted']
            return response
        first = workflows.execute('escalation; send and post it', run, requested='send_and_post', request_id='first')
        self.assertEqual(first['workflow']['stage'], 'integration_blocked')
        self.assertEqual(first['workflow']['question'], '')
        again = workflows.execute('yes send the Slack message then post it', run, workflow_id=first['workflow_id'], action='reply', request_id='again')
        self.assertEqual(again['workflow']['stage'], 'integration_blocked')
        self.assertEqual(len(calls), 1, 'Another yes must not retry a connector restriction')
        with patch('builtins.print'):
            workflows.execute('', run, workflow_id=first['workflow_id'], action='draft', request_id='draft')
        self.assertEqual(calls[-1][1], 'draft')
        self.assertEqual(calls[-1][0], 'draft it')

    def test_selected_mode_does_not_inject_post_authorization(self):
        calls = []
        flows = escalations.Workflows()
        flows.execute('seller final offer question', lambda *args: calls.append(args) or result(),
                      requested='send_and_post', request_id='selected-action')
        self.assertEqual(calls[0][0], 'seller final offer question')
        self.assertEqual(calls[0][1], 'draft')
        self.assertEqual(calls[0][3], '')

    def test_blocked_recipient_edit_reaches_same_session_without_send_authority(self):
        for stage, code in (('integration_blocked', 'mcp_externally_shared_channel_restricted'),
                            ('approval_blocked', 'approval_rejected')):
            for query in (
                'Actually, I need to update this to escalate to Morgan Example because this is a sales support issue.',
                'Change the escalation recipient to Morgan Example.',
                'Escalate to Morgan Example instead of Taylor Example.',
            ):
                with self.subTest(stage=stage, query=query), tempfile.TemporaryDirectory() as directory:
                    path = Path(directory) / 'workflows.json'
                    flows = escalations.Workflows(path)
                    first = flows.execute('Escalate to Taylor Example', lambda *args: result(
                        stage, blocker_code=code), request_id='first')
                    handle = first['workflow_id']
                    flows = escalations.Workflows(path)
                    calls = []
                    def revise(*args):
                        calls.append(args)
                        response = result('prepared', text='Revised unsent escalation for Morgan Example.')
                        response['escalation_evidence'] = {'draft':{'draft_id':'revised-draft'}}
                        return response
                    revised = flows.execute(query, revise, workflow_id=handle,
                        action='reply', request_id='revision')
                    self.assertEqual(calls, [(query, 'draft', 'native-session-one', '')])
                    self.assertIn('Morgan Example', revised['result'])
                    self.assertEqual(revised['workflow']['draft_id'], 'revised-draft')
                    self.assertEqual(revised['workflow']['stage'], stage)
                    self.assertNotIn('posted_note', revised['workflow'])
                    flows.execute(query, revise, workflow_id=handle, action='reply', request_id='revision')
                    self.assertEqual(len(calls), 1)
                    flows.execute('', revise, workflow_id=handle, action='send_and_post', request_id='send')
                    self.assertEqual(len(calls), 1, 'Recipient correction must not clear the send restriction')

    def test_recipient_edit_does_not_override_other_action_guards(self):
        for query in (
            'Change the recipient to Morgan Example and send it then post it.',
            'Caller said "escalate to Morgan Example instead". Send and post it.',
            'Why did changing the escalation recipient not send it? Send and post it.',
        ):
            with self.subTest(query=query):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to Taylor Example', lambda *args: result(
                    'integration_blocked', blocker_code='mcp_externally_shared_channel_restricted'), request_id='first')
                flows.execute(query, lambda *args:self.fail('Blocked send must not be retried'),
                    workflow_id=first['workflow_id'], action='reply', request_id='retry')

    def test_recipient_revision_keeps_restriction_without_a_new_draft_receipt(self):
        for stage, code in (('integration_blocked', 'mcp_externally_shared_channel_restricted'),
                            ('approval_blocked', 'approval_rejected')):
            for question in ('', 'Which Morgan Example should receive the escalation?'):
                with self.subTest(stage=stage, question=question):
                    flows = escalations.Workflows()
                    first = flows.execute('Escalate to Taylor Example', lambda *args: result(
                        stage, blocker_code=code), request_id='first')
                    handle = first['workflow_id']
                    revised = flows.execute('Escalate to Morgan Example instead.', lambda *args: result(
                        'needs_input' if question else 'prepared', question=question),
                        workflow_id=handle, action='reply', request_id='revision')
                    self.assertEqual(revised['workflow']['blocker_code'], code)
                    self.assertEqual(revised['workflow']['stage'], 'needs_input' if question else stage)
                    if question:
                        calls = []
                        answered = flows.execute('Morgan Example on the sales team', lambda *args: calls.append(args) or result('prepared'),
                            workflow_id=handle, action='reply', request_id='answer')
                        self.assertEqual(calls[0][1], 'draft')
                        self.assertEqual(answered['workflow']['blocker_code'], code)
                    flows.execute('send and post it', lambda *args:self.fail('Restriction was lost'),
                        workflow_id=handle, action='reply', request_id='retry')

    def test_escalation_shorthand_survives_required_merge_answer(self):
        calls = []
        def run(*args):
            calls.append(args)
            if len(calls) == 1:
                return result('needs_input', question='Which email should remain primary?')
            return result('prepared')
        flows = escalations.Workflows()
        query = 'Agent called about property damage; escalate to Kerry'
        first = flows.execute(query, run, request_id='escalate-before-merge')
        flows.execute('primary@example.test', run, workflow_id=first['workflow_id'],
                      action='reply', request_id='merge-answer')
        self.assertEqual(calls[0][:2], (query, 'send_and_post'))
        self.assertEqual(calls[1][:3], ('primary@example.test', 'send_and_post', 'native-session-one'))

    def test_native_plain_response_preserved_without_completion_claim(self):
        flows = escalations.Workflows()
        first = flows.execute('draft it', lambda *args: {'status':'finished', 'session_id':'native', 'result':NOTE}, request_id='plain')
        self.assertEqual(first['result'], NOTE)
        self.assertEqual(first['workflow']['stage'], 'prepared')
        second = flows.execute('send and post it', lambda *args: {'status':'finished', 'session_id':'native', 'result':'Sent and posted.'},
                               workflow_id=first['workflow_id'], request_id='post')
        self.assertEqual(second['result'], 'Sent and posted.')
        self.assertEqual(second['workflow']['stage'], 'uncertain')

    def test_verify_uses_fresh_live_context_not_recorded_receipts(self):
        from test_escalation_receipts import native
        first = server._escalation_workflows.execute('send and post it',
            lambda *args: {'status':'finished', 'session_id':'synthetic', 'result':'Sent and posted.'},
            request_id='legacy-warning', provider_id='codex-' + server.PROJECT_NATIVE_MODE)
        with patch.object(server, 'read_last_project_turn', side_effect=AssertionError('Historical receipt reuse')), \
                patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'fresh-read',
                    'result':'Live connection unavailable.'}) as model:
            repaired = server.execute_with_codex('verify', 'xa-quick-slack', query='',
                workflow_id=first['workflow_id'], workflow_action='verify', request_id='verify-recorded')
        self.assertIsNone(model.call_args.kwargs['resume_thread'])
        self.assertTrue(model.call_args.kwargs['project_native'])
        self.assertIn('still exist now, without making changes.', model.call_args.args[0])
        self.assertEqual(repaired['workflow']['stage'], 'uncertain')

    def test_legacy_session_cannot_receive_a_native_followup(self):
        flows = escalations.Workflows()
        first = flows.execute('draft it', lambda *args: result(), request_id='old', provider_id='codex')
        with patch('server.run_project') as native:
            response = flows.execute('post it', native, workflow_id=first['workflow_id'], request_id='new', provider_id='codex-project-native-v1')
        self.assertEqual(response['status'], 'error')
        native.assert_not_called()
        self.assertEqual(len(flows.items), 1)

    def test_native_request_has_no_router_behavioral_context(self):
        flows = escalations.Workflows()
        calls = []
        def run(*args):
            calls.append(args)
            return result('drafted')
        flows.execute('  exact shorthand\nwith spacing  ', run, request_id='native')
        self.assertEqual(calls[0][0], '  exact shorthand\nwith spacing  ')
        self.assertEqual(calls[0][3], '')

    def test_other_integration_blocker_is_not_mislabeled_as_externally_shared(self):
        workflows = escalations.Workflows()
        response = workflows.execute('escalation', lambda *args: result(
            'integration_blocked', blocker_code='channel_not_found', message='Required channel could not be found.'),
            requested='send_and_post', request_id='other-integration-blocker')
        self.assertEqual(response['workflow']['blocker_code'], 'channel_not_found')
        self.assertEqual(response['workflow']['message'], 'Required channel could not be found.')

    def test_draft_then_post_resumes_only_that_session(self):
        workflows = escalations.Workflows()
        calls = []
        def run(query, mode, thread_id, context):
            calls.append((query, mode, thread_id, context))
            return result() if len(calls) == 1 else result("complete", slack_url=SLACK, note_id="note-one", customer_url=CUSTOMER)
        first = workflows.execute("buyer info draft it", run, requested="send_and_post", request_id="first")
        self.assertEqual(calls[0][1], "draft")
        second = workflows.execute("post it", run, workflow_id=first["workflow_id"], request_id="second", action="reply")
        self.assertEqual(calls[1][1:3], ("post_note", "native-session-one"))
        self.assertEqual(calls[1][0], "post it")
        self.assertEqual(calls[1][3], "")
        self.assertEqual(second["workflow"]["stage"], "complete")
        duplicate = workflows.execute("", run, workflow_id=first["workflow_id"], request_id="third", action="post_note")
        self.assertEqual(duplicate["status"], "error")
        self.assertEqual(len(calls), 2)

    def test_plain_name_after_profile_answer_can_retain_a_blocked_send_draft(self):
        query = '202-555-0123\n123 Example Lane\nAgent called to discuss their final offer. escalate to Avery Example.'
        flows = escalations.Workflows()
        calls = []
        def run(*args):
            calls.append(args[:3])
            if len(calls) == 1:
                return {'status':'finished', 'session_id':'example-session',
                        'result':'Which primary email should I keep?\n- first@example.invalid\n- second@example.invalid'}
            return {'status':'finished', 'session_id':'example-session', 'result':'Draft saved. Slack blocked sending.',
                    'blockers':['slack_channel_restricted'], 'escalation_evidence':{'draft':{'draft_id':'example-draft'}}}
        first = flows.execute(query, run, project_native=True, request_id='plain-name')
        self.assertEqual(first['workflow']['stage'], 'needs_input')
        reply = flows.execute('first@example.invalid', run, project_native=True,
                              workflow_id=first['workflow_id'], action='reply', request_id='profile-choice')
        self.assertEqual(calls, [(query, 'send_and_post', None),
                                 ('first@example.invalid', 'send_and_post', 'example-session')])
        self.assertEqual(reply['workflow']['draft_id'], 'example-draft')
        self.assertFalse(reply['workflow'].get('slack_url') or reply['workflow'].get('posted_note'))

    def test_native_email_choice_without_state_marker_retains_continuation(self):
        question = 'Caller has two profiles. Which email should remain primary: **primary@example.invalid** or **alternate@example.invalid**?'
        for response in (
            {'result': question},
            {'result': question + '\nROUTER_INPUT: ' + json.dumps({'question': question})},
            {'result': question, 'needs_input': True, 'input_question': question},
        ):
            with self.subTest(response=response):
                flows = escalations.Workflows()
                calls = []
                def run(query, mode, session, context):
                    calls.append((query, mode, session))
                    return {'status': 'finished', 'session_id': 'retained-session', **response}
                first = flows.execute('Escalate caller; send and post it', run, requested='send_and_post', request_id='first')
                self.assertEqual(first['workflow']['stage'], 'needs_input')
                self.assertEqual(first['workflow']['question'], question)
                self.assertNotIn('ROUTER_INPUT:', first['result'])
                flows.execute('primary@example.invalid', run, workflow_id=first['workflow_id'], action='reply', request_id='reply')
                self.assertEqual(calls[1], ('primary@example.invalid', 'send_and_post', 'retained-session'))

    def test_bold_operator_question_keeps_original_prompt_and_excludes_quotes(self):
        prompt = '**Which email belongs to the caller?**'
        context = 'Both profiles share the caller’s number. Posting is pending.\n\n'
        self.assertEqual(escalations.native_question(context + prompt), prompt)
        self.assertEqual(escalations.native_question(context + '> ' + prompt), '')
        self.assertEqual(escalations.native_question(context + '```\n' + prompt + '\n```'), '')

    def test_native_email_question_preserves_following_choices(self):
        question = 'Which email should remain primary for Example Caller?'
        choices = '- primary@example.invalid\n- alternate@example.invalid\n- third@example.invalid'
        response = escalations.Workflows().execute('Escalate caller; send and post it', lambda *args: {
            'status': 'finished', 'session_id': 'retained-session',
            'result': question + '\n\n' + choices + '\n\nNothing sent yet.'},
            requested='send_and_post', request_id='listed-emails')
        self.assertEqual(response['workflow']['stage'], 'needs_input')
        self.assertEqual(response['workflow']['question'], question + '\n' + choices)

    def test_native_questions_are_not_limited_to_primary_email_wording(self):
        questions = [
            'I found duplicate profiles for Alex Example / Alex E. Should I keep primary@example.invalid as the primary email before merging and completing the send/post?',
            'Was the caller Alex Example (primary@example.invalid) or Jordan Example (no email listed)? Both profiles use this phone number.',
            'Which customer called?',
            'Can you confirm the property address?',
            'Where should this escalation go?',
            'Do you want the existing draft or the revised draft?',
            'Not posted. Please provide the caller email or customer-page link.',
            'The updated account is not returned by the lookup. Please send its OpsHub customer-page link.',
            'Please share the customer ID.',
            'Paste the record link here.',
            'Duplicate profiles found. Please choose the primary email.\n- primary@example.invalid\n- alternate@example.invalid',
        ]
        for question in questions:
            for status in ('finished', 'needs_input', 'partial'):
                with self.subTest(question=question, status=status):
                    flows = escalations.Workflows()
                    calls = []
                    def run(*args):
                        calls.append(args)
                        return {'status':status, 'session_id':'retained-session',
                                'result':question + '\n\nNothing sent or posted yet.'}
                    first = flows.execute('Escalate caller; send and post it', run, requested='send_and_post', request_id='first')
                    self.assertEqual(first['workflow']['stage'], 'needs_input')
                    self.assertIn(question, first['workflow']['question'])
                    flows.execute('Operator answer', run, workflow_id=first['workflow_id'], action='reply', request_id='reply')
                    self.assertEqual(calls[1][:3], ('Operator answer', 'send_and_post', 'retained-session'))

    def test_native_questions_do_not_override_receipts_or_restrictions(self):
        question = 'Should I keep primary@example.invalid as the primary email?'
        for stage in ('complete', 'integration_blocked', 'approval_blocked'):
            with self.subTest(stage=stage):
                response = escalations.Workflows().execute('Escalate caller; send and post it', lambda *args: result(
                    stage, text=NOTE + '\n\n' + question, slack_url=SLACK, note_id='note-one', customer_url=CUSTOMER),
                    requested='send_and_post', request_id='first')
                self.assertEqual(response['workflow']['stage'], stage)
        for text in (
            '```\nShould I keep primary@example.invalid as the primary email?\n```',
            '> Was the caller Alex or Jordan?\n\nThe quoted customer message is under review.',
            'Reference: https://example.invalid/?which=customer',
            'No question or confirmed receipt.',
        ):
            with self.subTest(text=text):
                self.assertEqual(escalations.input_question({'result':text}), '')

    def test_native_completion_and_copy_box_questions_do_not_become_pending_choices(self):
        for text in ('Account merge completed; primary email verified.', '```\nReason for Call: Which email should remain primary?\n```'):
            result = escalations.Workflows().execute('Escalate caller; send and post it', lambda *args: {
                'status':'finished', 'session_id':'retained-session', 'result':text},
                requested='send_and_post', request_id='first')
            self.assertEqual(result['workflow']['stage'], 'uncertain')

    def test_primary_email_reply_keeps_original_send_and_post_action(self):
        workflows = escalations.Workflows()
        calls = []
        def run(query, mode, thread_id, context):
            calls.append((query, mode, thread_id, context))
            return result("needs_input", text="Which email should remain primary?", question="Which email should remain primary?")
        first = workflows.execute("escalation; send and post it", run, requested="send_and_post", request_id="first")
        workflows.execute("keep primary@example.test", run, workflow_id=first["workflow_id"], action="reply", request_id="reply")
        self.assertEqual(calls[1][0:3], ("keep primary@example.test", "send_and_post", "native-session-one"))
        self.assertEqual(calls[1][3], "")

    def test_duplicate_request_and_concurrent_continuation_do_not_run_twice(self):
        workflows = escalations.Workflows()
        entered, release = threading.Event(), threading.Event()
        calls = []
        def run(*args):
            calls.append(args)
            entered.set()
            release.wait(2)
            return result()
        finished = []
        thread = threading.Thread(target=lambda: finished.append(workflows.execute("draft it", run, request_id="first")))
        thread.start()
        self.assertTrue(entered.wait(1))
        duplicate = workflows.execute("draft it", run, request_id="first")
        self.assertIn("already running", duplicate["message"])
        release.set()
        thread.join()
        again = workflows.execute("draft it", run, request_id="first")
        self.assertEqual(again, finished[0])
        self.assertEqual(len(calls), 1)
        entered.clear()
        release.clear()
        thread = threading.Thread(target=lambda: workflows.execute("post it", run, workflow_id=again["workflow_id"], action="reply", request_id="second"))
        thread.start()
        self.assertTrue(entered.wait(1))
        overlap = workflows.execute("post it", run, workflow_id=again["workflow_id"], action="reply", request_id="third")
        self.assertIn("still running", overlap["message"])
        release.set()
        thread.join()
        self.assertEqual(len(calls), 2)

    def test_pending_workflow_stays_with_its_selected_agent(self):
        workflows = escalations.Workflows()
        calls = []
        def run(*args):
            calls.append(args)
            return result()
        first = workflows.execute('draft it', run, request_id='first', provider_id='agent-a')
        response = workflows.execute('post it', run, workflow_id=first['workflow_id'], action='reply', request_id='second', provider_id='agent-b')
        self.assertEqual(response['status'], 'error')
        self.assertEqual(len(calls), 1)

    def test_expired_context_never_starts_a_fresh_post(self):
        calls = []
        response = escalations.Workflows().execute("post it", lambda *args: calls.append(args), workflow_id="not-found", action="reply", request_id="first")
        self.assertEqual(response["status"], "error")
        self.assertEqual(calls, [])

    def test_sent_slack_partial_success_does_not_offer_a_resend(self):
        workflows = escalations.Workflows()
        calls = []
        def run(*args):
            calls.append(args)
            return result("slack_sent", slack_url=SLACK)
        first = workflows.execute("escalation; send and post it", run, requested="send_and_post", request_id="first")
        self.assertEqual(first["workflow"]["slack_url"], SLACK)
        blocked = workflows.execute("", run, workflow_id=first["workflow_id"], action="send_and_post", request_id="send-again")
        self.assertEqual(blocked["status"], "error")
        self.assertEqual(len(calls), 1)
        workflows.execute("", run, workflow_id=first["workflow_id"], action="post_note", request_id="post-only")
        self.assertEqual(calls[-1][1], "post_note")

    def test_http_retains_a_question_instead_of_output_contract_error(self):
        httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with patch.object(server, "run_project", return_value=result("needs_input", text="Which email should remain primary?", question="Which email should remain primary?")) as native:
                conn = HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("POST", "/api/run", json.dumps({"query": "buyer info escalated to named owner", "escalation_mode": "send_and_post", "request_id": "http-test"}))
                response = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(response["status"], "partial")
                self.assertEqual(response["result"], "Which email should remain primary?")
                self.assertEqual(response["workflow"]["stage"], "needs_input")
                self.assertTrue(native.call_args.kwargs["retain_session"])
                self.assertTrue(native.call_args.kwargs["project_native"])
                self.assertNotIn("adapter_context", native.call_args.kwargs)
            with patch.object(server, "run_project") as native:
                conn = HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("POST", "/api/run", json.dumps({"query": "escalated to owner", "request_id": "hostile-origin", "escalation_mode": "send_and_post"}), {"Origin": "https://unrelated.example"})
                response = conn.getresponse()
                self.assertEqual(response.status, 403)
                response.read()
                conn.close()
                native.assert_not_called()
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    unittest.main()
