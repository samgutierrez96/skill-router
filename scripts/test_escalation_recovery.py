"""Synthetic recovery, current-evidence and feedback routing. No live actions."""
import copy
from datetime import datetime, timezone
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
from test_escalation_receipts import native, URL, item, send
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

    def test_verification_excludes_incidental_search_and_read_targets(self):
        unrelated = URL.replace('1234567890123456', '1234567890777777')
        flows = escalations.Workflows()
        first = flows.execute('Buyer called, escalate to Alex Example.', lambda *args:{
            'status':'finished', 'session_id':'original', 'result':
                'Contact lookup incomplete. Nothing sent or posted.',
            'escalation_evidence':{'slack_urls':[unrelated],
                'slack_message_keys':['CTEST/p1234567890777777']}}, request_id='initial')
        prompts = []
        flows.execute('Verify current escalation', lambda *args:prompts.append(args[0]) or {
            'status':'finished', 'session_id':'checked', 'result':'No case-specific delivery recorded.'},
            workflow_id=first['workflow_id'], action='verify', request_id='verify')
        self.assertEqual(len(prompts), 1)
        self.assertNotIn(unrelated, prompts[0])
        self.assertNotIn('CTEST/p1234567890777777', prompts[0])
        self.assertNotIn('posted_note', flows.items[first['workflow_id']]['state'])

    def test_recovery_keeps_actual_send_and_note_bound_manual_delivery_only(self):
        unrelated = URL.replace('1234567890123456', '1234567890777777')
        for automatic in (True, False):
            with self.subTest(automatic=automatic):
                flows = escalations.Workflows()
                first = self.complete(flows)
                retained = flows.items[first['workflow_id']]
                retained['slack_urls'].append(unrelated)
                retained['slack_message_keys'] = ['CTEST/p1234567890777777']
                if not automatic:
                    retained['sent_slack_urls'] = []
                prompt = escalations.recovery_query('Verify without making changes.', retained)
                self.assertIn(URL, prompt)
                self.assertNotIn(unrelated, prompt)
                self.assertNotIn('CTEST/p1234567890777777', prompt)

    def test_unbacked_legacy_slack_marker_is_not_a_delivery_reference(self):
        retained = {'state':{'stage':'uncertain','slack_url':URL},
                    'slack_urls':[URL], 'slack_message_keys':['CTEST/p1234567890123456']}
        prompt = escalations.recovery_query('Verify without making changes.', retained)
        self.assertNotIn(URL, prompt)
        self.assertIn('does not prove no action occurred', prompt)

    def complete(self, flows, **kwargs):
        return flows.execute('send and post it', lambda *args: native(),
            requested='send_and_post', request_id='original', **kwargs)

    def complete_with_links(self, flows, *, caller, prop, url=URL, **kwargs):
        """A completed run whose own composed Slack message names the case."""
        saved = item()
        message = '<@UFAKE> [123 Example St](' + prop + ')\nSeller <' + caller + '|Synthetic Caller> called.'
        sent = send()
        sent.update(server='codex_apps', tool='slack.slack_send_message')
        sent['arguments'] = {'channel_id':'CFAKE', 'message':message}
        sent['result']['content'][0]['text'] = json.dumps({'message_link':url})
        saved['arguments']['variables']['body'] = saved['arguments']['variables']['body'].replace(
            'Follow Up Link: N/A', 'Follow Up Link: ' + url)
        parsed = codex_runner.parse_events('\n'.join(json.dumps({'type':'item.completed','item':value})
            for value in (sent, saved, {'type':'agent_message','text':'Sent and posted.'})))
        return flows.execute('send and post it', lambda *args: {'status':'finished', 'session_id':'synthetic', **parsed},
            requested='send_and_post', request_id='original', **kwargs)

    def test_recovery_carries_the_verified_caller_and_property_into_a_fresh_session(self):
        """A fresh recovery chat must not re-derive identity from search hits."""
        flows = escalations.Workflows()
        caller = 'https://opshub.apps.opendoor.com/customers/synthetic-customer'
        prop = 'https://opshub.apps.opendoor.com/property/synthetic-property'
        first = self.complete_with_links(flows, caller=caller, prop=prop)
        handle = first['workflow_id']
        caller = first['workflow']['customer_url']
        self.assertIn(caller, flows.items[handle]['case_links'],
                      'Composing the note records the verified caller identity')
        prompts = []
        def unavailable(query, *args):
            prompts.append(query)
            return {'status':'finished', 'session_id':'fresh', 'result':'Current records unavailable.'}
        flows.execute('I deleted this by mistake!! repost it', unavailable,
            workflow_id=handle, action='reply', request_id='restore')
        self.assertEqual(len(prompts), 1)
        # The identity is stated before the untrusted historical blob, and the
        # incidental Slack links are labelled as unverified search hits.
        self.assertIn('Verified case identity', prompts[0])
        self.assertIn(caller, prompts[0].split('Historical action context')[0])
        self.assertIn('unverified search hits', prompts[0])
        self.assertIn(caller, flows.items[handle]['case_identity'],
                      'Recovery snapshots the identity the request already verified')
        self.assertIn(prop, flows.items[handle]['case_identity'])
        # Recovery keeps a single fresh session for the remaining steps; the
        # identity snapshot travels with it rather than being re-derived.
        flows.execute('', unavailable, workflow_id=handle, action='post_note', request_id='post')
        self.assertNotIn('Verified case identity', prompts[-1],
                         'A retained session is reused rather than re-seeded')

    def test_note_on_an_unverified_account_is_blocked_not_completed(self):
        """A fresh session posting to another seller must not close as complete."""
        flows = escalations.Workflows()
        first = self.complete(flows)
        handle = first['workflow_id']
        other = 'https://opshub.apps.opendoor.com/customers/other-seller'
        wrong = native()
        receipt = wrong['escalation_evidence']['posted_notes'][0]
        receipt.update(customer_url=other, note_id='wrong-note')
        calls = []
        blocked = flows.execute('I deleted this by mistake!! repost it',
            lambda *args: calls.append(args) or wrong, workflow_id=handle,
            action='reply', request_id='restore')
        self.assertEqual(len(calls), 1)
        self.assertEqual(blocked['workflow']['stage'], 'blocked')
        self.assertNotIn('posted_note', blocked['workflow'])
        self.assertIn('different customer record', blocked['workflow']['message'])

    def test_recovery_links_do_not_become_this_requests_submitted_ticket(self):
        """Incidental search links must not be treated as this case's artifact."""
        unrelated = URL.replace('1234567890123456', '1234567890777777')
        flows = escalations.Workflows()
        first = self.complete(flows)
        handle = first['workflow_id']
        response = native()
        response['escalation_evidence']['slack_urls'] = [unrelated]
        response['escalation_evidence']['posted_notes'] = []
        response['escalation_evidence']['sent_slack_urls'] = []
        calls = []
        recovered = flows.execute('I deleted this by mistake!! repost it',
            lambda *args: calls.append(args) or response, workflow_id=handle,
            action='reply', request_id='restore')
        self.assertEqual(len(calls), 1)
        self.assertNotEqual(recovered['workflow'].get('stage'), 'complete')
        self.assertNotEqual(recovered['workflow'].get('slack_url') or '', unrelated,
                            'An unrelated search hit is not this request\'s Slack message')
        self.assertNotIn('posted_note', recovered['workflow'])

    def test_bulleted_independent_questions_and_generic_go_keep_choices_pending(self):
        question = ('- Was Alex the caller, using primary@example.invalid?\n'
                    '- Is this number legitimately shared with Taylor, or incorrectly attached to their account?')
        response = 'The current records conflict. Before I continue:\n\n' + question + '\n\nNothing sent or posted.'
        self.assertEqual(escalations.native_question(response), question)
        for action, command in [('reply', text) for text in ('go', 'go ahead', 'proceed', 'continue')] + [
                ('post_note', ''), ('send_and_post', '')]:
            with self.subTest(command=command, action=action):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to Alex Example', lambda *args: {
                    'status':'finished', 'session_id':'original-session', 'result':response},
                    requested='send_and_post', request_id='first', source_revision='old')
                self.assertEqual(first['workflow']['stage'], 'needs_input')
                pending = flows.execute(command, lambda *args:self.fail('Go cannot answer factual questions'),
                    workflow_id=first['workflow_id'], action=action, request_id='go', source_revision='new')
                self.assertEqual(pending['workflow']['question'], question)
                self.assertEqual(pending['execution_mode'], 'local')
                self.assertEqual(flows.items[first['workflow_id']]['mode'], 'send_and_post')
                self.assertNotIn('posted_note', pending['workflow'])

    def test_recheck_changed_sources_retains_session_scope_and_stops_for_answers(self):
        for action, query in (('reply', 'sorry check again'), ('recheck', '')):
            with self.subTest(action=action):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to Alex Example', lambda *args: {
                    'status':'finished', 'session_id':'original-session', 'result':'Which caller?\n- Alex\n- Taylor'},
                    requested='send_and_post', request_id='first', source_revision='old')
                calls = []
                def run(*args):
                    calls.append(args)
                    return {'status':'finished', 'session_id':'original-session',
                        'loaded_instruction_revision':'new',
                        'result':'Profile reread. Nothing sent or posted.\n\nWhich caller?\n- Alex\n- Taylor'}
                checked = flows.execute(query, run, workflow_id=first['workflow_id'],
                    action=action, request_id='recheck', source_revision='new')
                self.assertEqual(len(calls), 1)
                self.assertEqual(calls[0][1:3], ('recheck', 'original-session'))
                self.assertIn('This turn is read-only', calls[0][0])
                self.assertIn('then stop', calls[0][0])
                self.assertEqual(checked['workflow']['stage'], 'needs_input')
                item = flows.items[first['workflow_id']]
                self.assertEqual(item['mode'], 'send_and_post')
                self.assertEqual(item['source_revision'], 'new')
                self.assertNotIn('posted_note', checked['workflow'])
                flows.execute(query, run, workflow_id=first['workflow_id'],
                    action=action, request_id='recheck', source_revision='new')
                self.assertEqual(len(calls), 1, 'Duplicate recheck cannot add a model turn')
                flows.execute('Regarding “Which caller?”: Alex', run, workflow_id=first['workflow_id'],
                    action='reply', request_id='answer', source_revision='new')
                self.assertEqual(calls[1][1:3], ('send_and_post', 'original-session'))

    def test_clean_recheck_does_not_invent_a_contact_or_continue_question(self):
        flows = escalations.Workflows()
        first = flows.execute('Seller called; escalate to Example Advisor.', lambda *args: {
            'status':'finished', 'session_id':'original', 'result':'Escalation prepared.'},
            requested='send_and_post', request_id='original', source_revision='old')
        result = ('The retained caller matches the supplied contact details. No contact changes are needed. '
                  'Nothing was changed. The Showami workflow still requires manual submission; '
                  'submission and note posting are not confirmed.')
        calls = []
        checked = flows.execute('check again', lambda *args: calls.append(args) or {
            'status':'finished', 'session_id':'original', 'loaded_instruction_revision':'new', 'result':result},
            workflow_id=first['workflow_id'], action='recheck', request_id='checked', source_revision='new')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1:3], ('recheck', 'original'))
        self.assertFalse(checked.get('needs_input'))
        self.assertFalse(checked['workflow'].get('question'))
        self.assertEqual(checked['result'], result)
        self.assertEqual(flows.items[first['workflow_id']]['mode'], 'send_and_post')
        self.assertNotIn('posted_note', checked['workflow'])

    def test_server_recheck_refreshes_exact_sources_only_when_changed(self):
        flows = server._escalation_workflows
        first = flows.execute('Escalate to Alex Example', lambda *args: {
            'status':'finished','session_id':'retained','result':'Which caller?\n- Alex\n- Taylor'},
            requested='send_and_post', request_id='first', source_revision='old',
            provider_id='codex-' + server.PROJECT_NATIVE_MODE)
        for index in range(2):
            with patch.object(server, 'workflow_source_revision', return_value='new'), \
                    patch.object(server, 'run_owned_project', return_value={
                        'status':'finished','thread_id':'retained','source_attachment_sha256':'verified-source',
                        'result':'Which caller?\n- Alex\n- Taylor'}) as model:
                checked = server.execute_with_codex('check again', 'xa-quick-slack', query='check again',
                    workflow_id=first['workflow_id'], workflow_action='reply', request_id='recheck-'+str(index))
            self.assertEqual(checked['workflow']['stage'], 'needs_input')
            self.assertEqual(model.call_args.kwargs['resume_thread'], 'retained')
            self.assertEqual(model.call_args.kwargs['reasoning_effort'], 'low')
            self.assertEqual(model.call_args.kwargs.get('attach_source', False), index == 0)
            if index == 0:
                merge = next(row for row in server.load_registry() if row['id'] == 'xa-admin-account-merge')
                self.assertEqual(model.call_args.kwargs['native_refresh_sources'],
                                 (server.workflow_workspace('xa-quick-slack') / 'AGENTS.md',
                                  server.resolve_source(merge['source']),
                                  *server.lookup_runtime_sources(include_references=True)))
            else:
                self.assertNotIn('native_refresh_sources', model.call_args.kwargs)

    def test_final_factual_answer_after_recheck_keeps_send_and_post_scope(self):
        # Transport regression only: the owning skill decides when evidence is
        # sufficient. Its final-answer tool receipts must complete, not verify
        # again or silently change the retained request to a draft-only mode.
        flows = escalations.Workflows()
        both = ('Who called?\n- Alex Example\n- Jordan Example\n\n'
                'Who uses the phone?\n- Alex only\n- Shared')
        phone = 'Who uses the phone?\n- Alex only\n- Shared'
        first = flows.execute('Buyer called. Escalate to the assigned partner.', lambda *args:{
            'status':'finished','session_id':'original','result':both}, request_id='original')
        handle = first['workflow_id']
        calls = []
        def run(query, mode, session, context):
            calls.append((query,mode,session))
            return native() if query == 'Alex only' else {
                'status':'finished','session_id':'original','result':both if mode == 'recheck' else phone}
        flows.execute('check again',run,workflow_id=handle,action='recheck',request_id='reread')
        flows.execute('Alex Example',run,workflow_id=handle,action='reply',request_id='caller')
        done = flows.execute('Alex only',run,workflow_id=handle,action='reply',request_id='phone')
        self.assertEqual([call[1] for call in calls],['recheck','send_and_post','send_and_post'])
        self.assertEqual([call[2] for call in calls],['original']*3)
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertIn('posted_note',done['workflow'])
        self.assertEqual(flows.items[handle]['mode'],'send_and_post')
        again = flows.execute('Alex only',lambda *args:self.fail('No duplicate continuation'),
            workflow_id=handle,action='reply',request_id='phone')
        self.assertEqual(again,done)

    def test_supplied_property_link_after_verification_retains_pending_action_scope(self):
        link = 'https://opshub.apps.opendoor.com/property/11111111-1111-4111-8111-111111111111/flip/EXAMPLE123'
        for original, expected in [('Escalate to the closed homes team', 'send_and_post'),
                                   ('post it', 'post_note'), ('draft it', 'draft')]:
            with self.subTest(original=original):
                flows = escalations.Workflows()
                first = flows.execute(original, lambda *args:{'status':'finished', 'session_id':'original',
                    'result':'Property lookup failed. Nothing sent or posted.'}, request_id='initial', project_native=True)
                calls = []
                def run(query, mode, session, context):
                    calls.append((query, mode, session))
                    return {'status':'finished', 'session_id':'checked',
                            'result':'Verification is read-only. No case-specific delivery is recorded.'}
                flows.execute('Verify current escalation', run, workflow_id=first['workflow_id'],
                    action='verify', request_id='verify', project_native=True)
                self.assertEqual(flows.items[first['workflow_id']]['mode'], expected)
                query = link + '\n\nThe address does not appear in search; here is the property link, sorry.'
                flows.execute(query, run, workflow_id=first['workflow_id'], action='reply',
                    request_id='property', project_native=True)
                self.assertEqual(calls[-1], (query, expected, 'checked'))
                self.assertEqual(flows.items[first['workflow_id']]['mode'], expected)
                self.assertNotIn('posted_note', flows.items[first['workflow_id']]['state'])

    def test_property_link_reply_does_not_override_explicit_scope_or_source_feedback(self):
        link = 'https://opshub.apps.opendoor.com/property/11111111-1111-4111-8111-111111111111'
        for query in [link+' Draft only.', link+' Do not send or post.',
                      'Save this guidance: use '+link, 'Why did the OpsHub search fail? '+link,
                      'The caller said "'+link+'".', '> '+link, '```\n'+link+'\n```',
                      link+' Read-only verification only.', 'Just inspect '+link,
                      link+'.unrelated',
                      link.replace('opshub.apps.opendoor.com', 'opshub.apps.opendoor.com.example.invalid')]:
            with self.subTest(query=query):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to the closed homes team', lambda *args:{
                    'status':'finished','session_id':'original','result':'Property lookup failed.'}, request_id='initial')
                calls = []
                flows.execute(query, lambda *args:calls.append(args) or {
                    'status':'finished','session_id':'original','result':'No actions performed.'},
                    workflow_id=first['workflow_id'], action='reply', request_id='reply')
                self.assertEqual(calls[0][1], 'draft')

    def test_reviewed_draft_posts_in_same_workflow_with_fresh_sources_and_no_send(self):
        flows = escalations.Workflows()
        first = flows.execute('Draft synthetic workflow fields.',lambda *args: {
            'status':'finished','session_id':'old-session','result':'Original complete field pack.'},
            request_id='draft',source_revision='old')
        handle = first['workflow_id']
        flows.retain_reviewed_draft(handle,'Corrected complete field pack.','new')
        calls = []
        def runner(*args):
            calls.append(args)
            return {'status':'finished','session_id':'fresh-session','result':'No verified matching Slack ticket yet.'}
        response = flows.execute('',runner,workflow_id=handle,action='post_note',request_id='post',source_revision='new')
        self.assertEqual(response['workflow_id'],handle)
        self.assertEqual(calls[0][1:3],('post_note',None))
        self.assertTrue(calls[0][0].startswith('post it\n'))
        self.assertIn('Corrected complete field pack.',calls[0][0])
        self.assertEqual(flows.items[handle]['source_revision'],'new')
        self.assertNotIn('posted_note',response['workflow'])
        flows.execute('',runner,workflow_id=handle,action='post_note',request_id='post',source_revision='new')
        self.assertEqual(len(calls),1)

    def test_explicit_post_with_changed_sources_checks_current_state_without_replaying_send(self):
        flows = escalations.Workflows()
        first = flows.execute('Draft.',lambda *args: {'status':'finished','session_id':'old','result':'Fields.'},
            request_id='draft',source_revision='old')
        calls = []
        response = flows.execute('',lambda *args: calls.append(args) or {'status':'finished','session_id':'fresh','result':'Current records unavailable.'},workflow_id=first['workflow_id'],
            action='post_note',request_id='post',source_revision='new')
        self.assertEqual(calls[0][1:3],('post_note',None))
        self.assertIn('Verify the current CONTACT notes',calls[0][0])
        self.assertNotIn('posted_note',response['workflow'])

    def test_old_completion_does_not_confirm_new_ticket_post_or_hide_source_blocker(self):
        flows = escalations.Workflows()
        first = self.complete(flows,source_revision='old')
        handle = first['workflow_id']
        blocked = flows.execute('More details.',lambda *args: self.fail('Stale action replayed'),
            workflow_id=handle,action='reply',request_id='blocked',source_revision='new')
        self.assertEqual(blocked['workflow']['stage'],'blocked')
        self.assertNotIn('posted_note',blocked['workflow'])
        self.assertIn('posted_note',blocked['historical_workflow'])
        calls = []
        requested = flows.execute('post to opshub with the slack ticket please',lambda *args: calls.append(args) or {
            'status':'finished','session_id':'fresh','result':'Current record lookup unavailable.'},
            workflow_id=handle,action='reply',request_id='post-new-ticket',source_revision='new')
        self.assertEqual(calls[0][1:3],('post_note',None))
        self.assertNotIn('posted_note',requested['workflow'])
        self.assertEqual(flows.items[handle]['prior_outcome']['posted_note'],first['workflow']['posted_note'])
        duplicate = flows.execute('post to opshub with the slack ticket please',lambda *args:self.fail('Duplicate run'),
            workflow_id=handle,action='reply',request_id='post-new-ticket',source_revision='new')
        self.assertEqual(duplicate,requested)

    def test_revised_ticket_post_accepts_only_current_matching_note_and_then_skips_duplicate(self):
        flows = escalations.Workflows()
        first = self.complete(flows,source_revision='old')
        handle = first['workflow_id']
        existing = copy.deepcopy(first['workflow']['posted_note'])
        new_url = URL.replace('1234567890123456','1234567890888888')
        existing.update(note_id='current-ticket-note',body=existing['body'].replace(URL,new_url))
        existing['created_at'] = datetime.fromtimestamp(flows.items[handle]['created'], timezone.utc).isoformat()
        existing['body_sha256'] = server.note_receipts.body_hash(existing['body'])
        text = '```\n' + existing['body'] + '\n```'
        flows.retain_reviewed_draft(handle,text,'new')
        calls=[]
        response = flows.execute('',lambda *args: calls.append(args) or {
            'status':'finished','session_id':'fresh','result':text,
            'escalation_evidence':{'slack_urls':[new_url],'observed_notes':[existing]}},
            workflow_id=handle,action='post_note',request_id='check-current',source_revision='new')
        self.assertEqual(calls[0][1:3],('post_note',None))
        self.assertEqual(response['workflow']['stage'],'complete')
        self.assertEqual(response['workflow']['note_id'],'current-ticket-note')
        self.assertEqual(response['workflow']['slack_url'],new_url)
        self.assertEqual(flows.items[handle]['prior_outcome']['note_id'],first['workflow']['note_id'])
        duplicate=flows.execute('',lambda *args:self.fail('Confirmed matching note must not be posted again'),
            workflow_id=handle,action='post_note',request_id='duplicate',source_revision='new')
        self.assertEqual(duplicate['status'],'error')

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
            partial['escalation_evidence']['sent_slack_urls'] = [new_url]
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

    def test_read_only_recheck_reconciles_exact_note_and_prior_slack_read_without_reposting(self):
        flows = escalations.Workflows()
        prepared = native()
        receipt = prepared['escalation_evidence']['posted_notes'][0]
        prepared['result'] = '```\n' + receipt['body'] + '\n```\n\nPosting outcome unconfirmed.'
        prepared['escalation_evidence'] = {
            'note_targets':[{'customer_url':receipt['customer_url'], 'body_sha256':receipt['body_sha256']}],
            'case_links':[receipt['customer_url']],
            'slack_message_keys':['CTEST/p1234567890123456']}
        first = flows.execute('send and post it', lambda *args:prepared, request_id='original')
        handle = first['workflow_id']
        read = live_note(receipt)
        row = json.loads(read['result']['content'][0]['text'])
        row['notes']['searchNotes']['notes'][0]['createdAt'] = datetime.fromtimestamp(
            flows.items[handle]['created'], timezone.utc).isoformat()
        read['result']['content'][0]['text'] = json.dumps(row)
        evidence = codex_runner.parse_events(json.dumps({'type':'item.completed', 'item':read}))['escalation_evidence']
        calls = []
        checked = flows.execute('check again', lambda *args:calls.append(args) or {
            'status':'finished', 'session_id':'synthetic',
            'result':'The original CONTACT note is present and matches this request. No actions repeated.',
            'escalation_evidence':evidence}, workflow_id=handle, action='recheck', request_id='checked')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1], 'recheck')
        self.assertIn('This turn is read-only', calls[0][0])
        self.assertEqual(checked['workflow']['stage'], 'complete')
        self.assertEqual(checked['workflow']['posted_note']['note_id'], receipt['note_id'])
        self.assertEqual(checked['workflow']['slack_url'], URL)
        self.assertFalse(flows.items[handle].get('sent_slack_urls'), 'A read is not an automatic send')

    def test_source_change_auth_failure_and_recheck_keep_independent_receipts_across_restart(self):
        path = server.STATE_ROOT / 'synthetic-recheck.json'
        flows = escalations.Workflows(path)
        original = native()
        original.update(status='error', source_refresh_required=True,
            message='The authoritative skill changed during loading.')
        first = flows.execute('send and post it', lambda *args:original,
            request_id='original', source_revision='old')
        handle = first['workflow_id']
        receipt = first['workflow']['posted_note']
        flows = escalations.Workflows(path)
        failed = flows.execute('check again', lambda *args:{'status':'finished', 'session_id':'synthetic',
            'loaded_instruction_revision':'new', 'blockers':['opshub_auth_expired'],
            'result':'OpsHub authentication expired. Current note verification is unavailable.'},
            workflow_id=handle, action='recheck', request_id='auth-failed', source_revision='new')
        self.assertNotEqual(failed['workflow']['stage'], 'complete', 'A failed read must keep its real blocker')
        self.assertEqual(failed['workflow']['blocker_code'], 'opshub_auth_expired')
        self.assertEqual(failed['workflow']['posted_note'], receipt)
        self.assertTrue(failed['workflow']['slack_send_confirmed'])
        self.assertEqual(failed['workflow']['slack_url'], URL)
        flows = escalations.Workflows(path)
        evidence = codex_runner.parse_events(json.dumps({'type':'item.completed', 'item':live_note(receipt)}))['escalation_evidence']
        checked = flows.execute('check again', lambda *args:{'status':'finished', 'session_id':'synthetic',
            'result':'Authentication refreshed. The original CONTACT note is present and matches this request.',
            'escalation_evidence':evidence}, workflow_id=handle,
            action='recheck', request_id='auth-restored', source_revision='new')
        self.assertEqual(checked['workflow']['stage'], 'complete')
        self.assertEqual({key:checked['workflow']['posted_note'][key] for key in receipt}, receipt)
        self.assertTrue(checked['workflow']['slack_send_confirmed'])
        self.assertEqual(checked['workflow']['slack_url'], URL)
        self.assertNotIn('blocker_code', checked['workflow'])
        self.assertEqual(flows.items[handle]['sent_slack_urls'], [URL])

    def test_read_only_recheck_never_promotes_prose_or_another_callers_note(self):
        pending = {'question', 'auth', 'source', 'correction', 'input'}
        for variant in ('prose', 'wrong-caller', 'wrong-body', 'old-note', *sorted(pending)):
            with self.subTest(variant=variant):
                flows = escalations.Workflows()
                response = native()
                receipt = response['escalation_evidence']['posted_notes'][0]
                first = flows.execute('send and post it', lambda *args:{'status':'finished',
                    'session_id':'synthetic', 'result':'```\n'+receipt['body']+'\n```',
                    'escalation_evidence':{'case_links':[receipt['customer_url']],
                        'note_targets':[{'customer_url':receipt['customer_url'], 'body_sha256':receipt['body_sha256']}],
                        'slack_message_keys':['CTEST/p1234567890123456']}}, request_id='original')
                observed = {**receipt, 'created_at':datetime.now(timezone.utc).isoformat()}
                if variant == 'wrong-caller': observed['customer_url'] += '-other'
                elif variant == 'wrong-body':
                    observed['body'] += '\nChanged'
                    observed['body_sha256'] = escalations.note_receipts.body_hash(observed['body'])
                elif variant == 'old-note': observed['created_at'] = '2000-01-01T00:00:00Z'
                result = {'status':'finished', 'session_id':'synthetic',
                    'result':'The note is present and Slack was sent.',
                    'escalation_evidence':{'observed_notes':[] if variant == 'prose' else [observed]}}
                if variant == 'question': result['result'] += '\n\nWhich email should be kept?\n- One\n- Two'
                elif variant == 'auth': result['blockers'] = ['opshub_auth_expired']
                elif variant == 'source': result['source_refresh_required'] = True
                elif variant == 'correction': result['correction_save'] = {'status':'blocked'}
                elif variant == 'input': result['needs_input'] = True
                checked = flows.execute('check again', lambda *args:result,
                    workflow_id=first['workflow_id'], action='recheck', request_id='checked')
                self.assertNotEqual(checked['workflow']['stage'], 'complete')
                if variant not in pending: self.assertNotIn('posted_note', checked['workflow'])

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
