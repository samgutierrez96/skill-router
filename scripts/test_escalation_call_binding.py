"""Synthetic current-call recovery; no customer fixtures, models or live tools."""
import copy
from datetime import datetime, timezone
import json
import time
import unittest
from unittest.mock import patch

import escalations
import codex_runner
import note_receipts
import note_status
import server
from test_note_receipts import BODY, NOTE
from test_support import isolate_app_state


class CallBindingTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.query = '+1 202-555-0142\n123 Example St\nSeller called again about closing. Escalate to Example Advisor.'
        self.flows = server._escalation_workflows
        first = self.flows.execute(self.query, lambda *args:{'status':'finished',
            'session_id':'original-thread', 'result':NOTE + '\n\nDraft saved; not sent.',
            'blockers':['slack_channel_restricted'],
            'escalation_evidence':{'draft':{'draft_id':'retained-draft'}}},
            request_id='original', source_revision='old', provider_id='codex-' + server.PROJECT_NATIVE_MODE)
        self.workflow_id = first['workflow_id']
        self.history = server._chat_history
        self.history.start('original', self.query, {'workflow_route':'xa-quick-slack'})
        self.history.finish('original', first)
        self.history.start('unrelated', '+1 202-555-0199 Other caller.', {'workflow_route':'xa-quick-slack'})
        self.history.finish('unrelated', {'status':'finished', 'workflow_id':'other-workflow', 'result':'Unrelated unsent work.'})

    def test_fresh_session_after_restart_carries_original_call_time_and_full_note(self):
        reloaded = escalations.Workflows(self.flows.path)
        self.assertNotIn('public_result', reloaded.items[self.workflow_id])
        with patch.object(server, '_escalation_workflows', reloaded), \
                patch.object(server, 'workflow_source_revision', return_value='new'), \
                patch.object(server, 'run_owned_project', return_value={'status':'finished',
                    'thread_id':'fresh-thread', 'result':'Current evidence unavailable.'}) as run:
            result = server.execute_with_codex('Post OpsHub note', 'xa-quick-slack',
                query='Post OpsHub note', workflow_id=self.workflow_id,
                workflow_action='reply', request_id='post')
        prompt = run.call_args.args[0]
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertIn(self.query.replace('\n', '\\n'), prompt)
        self.assertIn(BODY.replace('\n', '\\n'), prompt)
        self.assertIn('"origin_request_id": "original"', prompt)
        self.assertIn('"created_at":', prompt)
        self.assertNotIn('Other caller', prompt)
        self.assertNotIn('Unrelated unsent work', prompt)
        self.assertEqual(result['workflow_id'], self.workflow_id)

    def test_history_rehydration_keeps_intervening_answers_and_note_edits(self):
        revised = NOTE.replace('Offer status.', 'A different current concern.')
        self.history.start('answer', 'Use the caller’s second email.',
            {'workflow_route':'xa-quick-slack','workflow_id':self.workflow_id})
        self.history.finish('answer', {'status':'finished', 'workflow_id':self.workflow_id, 'result':revised})
        self.history.start('current', 'Post OpsHub note',
            {'workflow_route':'xa-quick-slack','workflow_id':self.workflow_id})
        context = server.saved_escalation_context(self.workflow_id, exclude_request_id='current')
        self.assertEqual([row['request_id'] for row in context['turns']], ['original','answer'])
        self.assertEqual(context['turns'][-1]['result'], revised)

    def test_failed_original_turn_keeps_its_caller_and_uncertain_outcome(self):
        self.history.items['original'].update(state='error')
        self.history.items['original']['data']['status'] = 'error'
        self.history.start('retry', 'Check the existing outcome.',
            {'workflow_route':'xa-quick-slack','workflow_id':self.workflow_id})
        self.history.finish('retry', {'status':'partial','workflow_id':self.workflow_id,'result':'Outcome uncertain.'})
        context = server.saved_escalation_context(self.workflow_id)
        self.assertEqual(context['origin_request_id'], 'original')
        self.assertEqual(context['turns'][0]['query'], self.query)
        self.assertEqual(context['turns'][0]['status'], 'error')
        self.assertEqual(context['turns'][0]['state'], 'error')

    def test_unsupported_existing_note_claim_is_not_displayed_as_fact_or_completion(self):
        claim = 'The matching CONTACT note already exists on the caller’s record: `old-note`.\n\nNo duplicate note posted. Nothing sent to Slack.'
        context = server.saved_escalation_context(self.workflow_id)
        result = self.flows.execute('Post OpsHub note', lambda *args:{'status':'finished',
            'session_id':'fresh-thread', 'result':claim}, workflow_id=self.workflow_id,
            action='reply', request_id='post', source_revision='new',
            provider_id='codex-' + server.PROJECT_NATIVE_MODE, saved_context=context)
        self.assertNotEqual(result['workflow']['stage'], 'complete')
        self.assertNotIn('posted_note', result['workflow'])
        self.assertIn('unconfirmed for this call', result['result'])
        self.assertNotIn('already exists', result['result'])
        self.assertEqual(note_status.saved_note(result['result']), BODY)
        self.assertEqual(result['unverified_action_report'], claim)
        self.assertEqual(self.history.items['unrelated']['data']['result'], 'Unrelated unsent work.')

    def test_exact_body_on_same_customer_from_three_days_earlier_is_not_this_call(self):
        customer = 'https://opshub.apps.opendoor.com/customers/synthetic-caller'
        flow = self.flows.items[self.workflow_id]
        flow['case_links'] = [customer]
        flow['note_targets'] = {customer:note_receipts.body_hash(BODY)}
        context = server.saved_escalation_context(self.workflow_id)
        old = {'note_id':'old-note','customer_url':customer,'body':BODY,
            'body_sha256':note_receipts.body_hash(BODY),
            'created_at':datetime.fromtimestamp(flow['created']-3*86400, timezone.utc).isoformat()}
        result = self.flows.execute('', lambda *args:{'status':'finished', 'session_id':'fresh-thread',
            'result':'The matching CONTACT note already exists.',
            'escalation_evidence':{'observed_notes':[old]}}, workflow_id=self.workflow_id,
            action='post_note', request_id='post', source_revision='new',
            provider_id='codex-' + server.PROJECT_NATIVE_MODE, saved_context=context)
        self.assertNotIn('posted_note', result['workflow'])
        self.assertNotEqual(result['workflow']['stage'], 'complete')
        self.assertNotIn('already exists', result['result'])

    def test_thread_reply_without_links_still_retains_the_current_phone_verified_caller(self):
        customer = '00000000-0000-4000-8000-000000000042'
        profile = {'type':'mcp_tool_call','server':'opshub','tool':'call_operation','status':'completed',
            'arguments':{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':customer}},
            'result':{'content':[{'type':'text','text':json.dumps({'customerService':{'get':{'customer':{
                'uuid':customer,'primaryPhoneNumber':{'number':{'value':'+12025550142'}},'otherPhoneNumbers':[]}}}})}]}}
        parsed = codex_runner.parse_events(json.dumps({'type':'item.completed','item':profile}))
        flows = escalations.Workflows()
        first = flows.execute(self.query,lambda *args:{**parsed,'status':'finished','session_id':'thread',
            'result':NOTE,'blockers':['slack_channel_restricted'],
            'escalation_evidence':{**parsed['escalation_evidence'],'draft':{'draft_id':'threaded-draft'}}},
            request_id='threaded')
        self.assertEqual(flows.items[first['workflow_id']]['case_links'],
                         ['https://opshub.apps.opendoor.com/customers/'+customer])
        wrong = copy.deepcopy(profile)
        wrong['result']['content'][0]['text'] = wrong['result']['content'][0]['text'].replace('+12025550142','+12025550143')
        parsed = codex_runner.parse_events(json.dumps({'type':'item.completed','item':wrong}))
        other = flows.execute(self.query,lambda *args:{**parsed,'status':'finished','session_id':'other'},request_id='wrong-phone')
        self.assertEqual(flows.items[other['workflow_id']]['case_links'], [])

    def test_other_shared_phone_profile_is_not_a_verified_recovery_target(self):
        links = ['https://opshub.apps.opendoor.com/customers/00000000-0000-4000-8000-00000000004'+n for n in ('1','2')]
        review = {'version':1,'request_id':'original','workflow_id':self.workflow_id,'route':'xa-quick-slack',
            'records':[{'link':url,'phones':['202-555-0142']} for url in links]}
        original = self.history.items['original']['data']
        original.update(profile_review=review,workflow={'stage':'needs_input','question':'Who called?'})
        self.history.start('choice','Regarding “Who called?”: Riley Example',
            {'workflow_route':'xa-quick-slack','workflow_id':self.workflow_id})
        self.history.finish('choice',{'status':'partial','workflow_id':self.workflow_id,'result':'Thread verified.'})
        context = server.saved_escalation_context(self.workflow_id)
        self.assertTrue(context['shared_caller_phone'])
        flow = self.flows.items[self.workflow_id]
        flow.update(mode='draft',state={'stage':'prepared'},case_links=[links[1]],case_identity=[links[1]])
        calls = []
        def check(*args):
            calls.append(args)
            return {'session_id':'fresh','status':'finished','result':'No sent reply verified.',
                'escalation_evidence':{'customer_profiles':[{'uuid':links[1].split('/')[-1],
                    'primaryPhoneNumber':{'number':{'value':'+12025550142'}}}]}}
        self.flows.execute('Post it',check,workflow_id=self.workflow_id,action='post_note',request_id='check',
            source_revision='new',provider_id='codex-'+server.PROJECT_NATIVE_MODE,saved_context=context)
        self.assertEqual(calls[0][1:3],('post_note',None))
        self.assertIn('Riley Example',calls[0][0])
        self.assertNotIn(links[1],calls[0][0])
        self.assertEqual(flow['unverified_profile_links'],[links[1]])
        self.assertNotIn(links[1],escalations.retained_case_links(flow))
        self.assertNotIn('posted_note',flow['state'])
        review['records'][1]['phones']=['202-555-0143']
        self.assertNotIn('shared_caller_phone',server.saved_escalation_context(self.workflow_id))

    def test_unsupported_claim_keeps_the_latest_reviewed_note_and_separate_blocker(self):
        revised = NOTE.replace('Offer status.', 'Current closing request.')
        self.flows.retain_reviewed_draft(self.workflow_id, revised, 'new')
        blocker = 'Blocked: required contact cleanup is unresolved.'
        context = server.saved_escalation_context(self.workflow_id)
        result = self.flows.execute('',lambda *args:{'status':'finished','session_id':'fresh',
            'result':'The matching CONTACT note already exists.\n\n'+blocker},
            workflow_id=self.workflow_id,action='post_note',request_id='reviewed-post',source_revision='new',
            provider_id='codex-'+server.PROJECT_NATIVE_MODE,saved_context=context)
        self.assertEqual(note_status.saved_note(result['result']), note_status.saved_note(revised))
        self.assertIn(blocker, result['result'])
        self.assertEqual(result['workflow']['stage'], 'blocked')
        self.assertNotIn('already exists', result['result'])


if __name__ == '__main__':
    unittest.main()
