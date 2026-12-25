"""Automatic escalation note receipts against synthetic read-only MCP responses."""
import copy
import json
from datetime import datetime, timezone
import time
import unittest
from unittest.mock import patch

import note_receipts
import escalation_receipts
import note_status
import server
from test_note_receipts import BODY
from test_support import isolate_app_state

CUSTOMER='00000000-0000-4000-8000-000000000042'
CUSTOMER_URL='https://opshub.apps.opendoor.com/customers/'+CUSTOMER
SLACK='https://opendoor.slack.com/archives/CTEST/p1234567890123456'
NOTE_BODY=BODY.replace('Follow Up Link: N/A','Follow Up Link: '+SLACK)
NOTE='```\n'+NOTE_BODY+'\n```'
RESULT='--- OPSHUB NOTE ---\n\n'+NOTE+'\n\n--- SLACK ---\n\n```\nSynthetic unsent Slack draft.\n```\n\nNOT POSTED. Slack delivery is unconfirmed.'


class EscalationNoteStatusTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.calls=[]
        self.customer_phone='+12025550142'
        self.note_body=NOTE_BODY
        self.extra_notes=[]
        self.started=time.time()-60
        self.note_created_at=self.started+30
        self.flow={'created':self.started,'running':False,'mode':'send_and_post','session_id':'retained-synthetic-thread',
            'provider_id':'synthetic','state':{'stage':'integration_blocked','draft_id':'retained-draft',
                'blocker_code':'mcp_externally_shared_channel_restricted','message':'Slack send is blocked.'},
            'slack_urls':[SLACK],'sent_slack_urls':[],'slack_message_keys':[],'note_targets':{}}
        server._escalation_workflows.items['saved-escalation']=self.flow
        server._escalation_workflows._save()
        server._chat_history.start('saved-request','+1 202-555-0142 Seller called. Escalate to the synthetic team.',{'workflow_route':'xa-quick-slack'})
        server._chat_history.finish('saved-request',{'status':'partial','route':'xa-quick-slack',
            'workflow_id':'saved-escalation','workflow':copy.deepcopy(self.flow['state']),'result':RESULT})
        server._chat_history.items['saved-request']['createdAt']=self.started*1000
        self.version=server._chat_history.items['saved-request']['updatedAt']

    def reader(self,name,args):
        self.calls.append((name,copy.deepcopy(args)))
        if name=='list_customers':
            self.assertEqual(args,{'phone':'2025550142','limit':5})
            return {'web':{'searchCustomers':[{'uuid':CUSTOMER,'email':None,'full_name':'','phone_numbers':'202-555-0142'}]}}
        self.assertEqual(name,'call_operation')
        if args['operation_name']=='GetRespondToSmsCustomer':
            self.assertEqual(args['variables'],{'uuid':CUSTOMER})
            return {'customerService':{'get':{'customer':{'uuid':CUSTOMER,
                'primaryPhoneNumber':{'number':{'value':self.customer_phone}},'otherPhoneNumbers':[]}}}}
        self.assertEqual(args,{'operation_name':'SearchAcqNotes','variables':{'contextType':'CONTACT','contextIdentifiers':[CUSTOMER]}})
        rows=[{'id':'observed-note','body':self.note_body,
            'contextIdentifier':CUSTOMER,'createdAt':datetime.fromtimestamp(self.note_created_at,timezone.utc).isoformat()},*self.extra_notes]
        return {'notes':{'searchNotes':{'numResults':len(rows),'notes':rows}}}

    def check(self):
        with patch.object(note_status.client,'call',side_effect=self.reader),patch.object(server,'run_project') as model,\
                patch.object(server,'read_last_project_turn') as runtime:
            result=server.check_saved_note_status('saved-request',self.version)
        model.assert_not_called();runtime.assert_not_called()
        return result

    def test_prerequisite_blocker_without_prepared_note_is_not_a_posting_error(self):
        blocker = 'Required caller identity is unresolved. Slack and OpsHub remain unsent/unposted.'
        server._chat_history.items['saved-request']['data']['result'] = blocker
        before = copy.deepcopy(server._chat_history.items)
        flow = copy.deepcopy(self.flow)
        with patch.object(note_status.client, 'call') as read:
            response = self.check()
        self.assertEqual(response['state'], 'not_prepared')
        self.assertTrue(response['read_only'])
        self.assertEqual(response['request_id'], 'saved-request')
        self.assertEqual(response['expected_updated_at'], self.version)
        self.assertIn('Resolve the escalation blocker below', response['message'])
        self.assertEqual(server._chat_history.items, before)
        self.assertEqual(self.flow, flow)
        read.assert_not_called()

    def test_exact_note_with_separate_slack_box_gets_receipt_without_confirming_slack(self):
        before=RESULT
        result=self.check();data=result['run']['data'];state=data['workflow']
        self.assertEqual(result['state'],'confirmed');self.assertEqual(data['post_status'],'posted')
        self.assertEqual(data['result'],before,'Keep every original copyable note and Slack box')
        self.assertEqual(state['posted_note']['note_id'],'observed-note')
        self.assertEqual(state['stage'],'integration_blocked')
        self.assertEqual(state['draft_id'],'retained-draft')
        self.assertEqual(data['note_status']['pending_reason'],'slack_delivery')
        self.assertNotIn('slack_send_confirmed',state)
        self.assertEqual(self.flow['session_id'],'retained-synthetic-thread')
        self.assertEqual(self.flow['sent_slack_urls'],[])
        self.assertEqual([args.get('operation_name',name) for name,args in self.calls],
            ['list_customers','GetRespondToSmsCustomer','SearchAcqNotes'])

    def test_current_receipt_can_be_checked_with_archived_prior_version(self):
        current={'note_id':'observed-note','customer_url':CUSTOMER_URL,
            'body':NOTE_BODY,'body_sha256':note_receipts.body_hash(NOTE_BODY)}
        self.flow.update(prior_outcome={'stage':'complete','posted_note':{
            **current,'note_id':'earlier-note','body':NOTE_BODY.replace('Answered the question.', 'Earlier wording.'),
            'body_sha256':note_receipts.body_hash(NOTE_BODY.replace('Answered the question.', 'Earlier wording.'))}},
            state={'stage':'prepared','posted_note':current})
        server._chat_history.items['saved-request']['data'].update(result=NOTE,
            workflow=copy.deepcopy(self.flow['state']))
        result=self.check()
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(result['run']['data']['workflow']['posted_note']['note_id'],'observed-note')
        self.assertTrue(self.flow['prior_outcome'],'Keep the original audit receipts')

    def test_saved_preview_with_unfilled_link_confirms_the_formatter_filled_post(self):
        # The retained preview left Follow Up Link unfilled; the posted note on
        # OpsHub carries the evidenced Slack link the owner's formatter wrote.
        # It is one post, so the saved escalation completes instead of staying
        # stuck on a false "no single exact note from this call".
        preview = '```' + chr(10) + BODY + chr(10) + '```'
        self.note_body = BODY.replace('Follow Up Link: N/A', 'Follow Up Link: ' + SLACK)
        saved = '--- OPSHUB NOTE ---' + chr(10) + chr(10) + preview + chr(10) + chr(10) + 'NOT POSTED.'
        server._chat_history.items['saved-request']['data'].update(
            result=saved, workflow={'stage':'uncertain', 'message':'Posting unconfirmed.'})
        self.flow['state'] = {'stage':'uncertain', 'message':'Posting unconfirmed.'}
        self.flow['slack_message_keys'] = ['CTEST/p1234567890123456']
        server._escalation_workflows._save()
        result = self.check()['run']['data']
        self.assertEqual(result['post_status'], 'posted')
        self.assertEqual(result['workflow']['stage'], 'complete')
        self.assertEqual(result['note_status']['pending_reason'], 'complete')

    def test_old_same_thread_note_cannot_settle_latest_already_exists_claim(self):
        self.note_created_at = self.started - 3*86400
        self.flow.update(mode='post_note', state={'stage':'uncertain','message':'Posting unconfirmed.'},
            slack_message_keys=['CTEST/p1234567890123456'])
        claim = 'The matching CONTACT note already exists on the caller’s record: `old-note`, with the verified Slack thread link.'
        server._chat_history.start('latest', 'Post OpsHub note', {
            'workflow_route':'xa-quick-slack','workflow_id':'saved-escalation'})
        server._chat_history.finish('latest', {'route':'xa-quick-slack','status':'partial',
            'workflow_id':'saved-escalation','workflow':copy.deepcopy(self.flow['state']),'result':claim})
        latest = server._chat_history.items['latest']
        before = copy.deepcopy(server._chat_history.items)
        flow = copy.deepcopy(self.flow)
        # Even an identical full body and exact shared thread cannot turn a
        # three-day-old note into documentation of this separate call.
        result = self.check_verification(latest)
        self.assertEqual(result['state'], 'unconfirmed')
        self.assertIn('this call', result['message'])
        self.assertEqual(server._chat_history.items, before)
        self.assertEqual(self.flow, flow)
        self.assertNotIn('post_receipt', latest['data'])
        self.assertTrue(result['read_only'])

    def test_retained_actual_send_or_exact_message_read_can_complete_but_research_link_cannot(self):
        for field,value in [('sent_slack_urls',[SLACK]),('slack_message_keys',['CTEST/p1234567890123456'])]:
            with self.subTest(field=field):
                before=copy.deepcopy(self.flow)
                self.flow[field]=value
                result=self.check()['run']['data']
                self.assertEqual(result['workflow']['stage'],'complete')
                self.assertEqual(result['workflow']['slack_url'],SLACK)
                self.assertEqual(result['note_status']['pending_reason'],'complete')
                self.assertNotIn('blocker_code',result['workflow'])
                # Restore only this synthetic fixture for the other receipt type.
                self.flow.clear();self.flow.update(before)
                server._chat_history.items['saved-request']['data'].update(status='partial',result=RESULT,
                    workflow=copy.deepcopy(before['state']),post_receipt=None,post_status=None)
                self.version=server._chat_history.items['saved-request']['updatedAt']

    def thread_post(self):
        self.note_body = NOTE_BODY+'?thread_ts=1234567800.000001&cid=CTEST'
        source = server._chat_history.items['saved-request']
        state = {'stage':'slack_sent','slack_send_confirmed':True,'slack_url':SLACK}
        self.flow.update(state=state,case_links=[CUSTOMER_URL],sent_slack_urls=[SLACK],
            note_targets={CUSTOMER_URL:note_receipts.body_hash(self.note_body)})
        source['data'].update(result='```text\n'+self.note_body+'\n```',workflow=state,
            tool_receipts={'version':1,'truncated':False,'calls':[
                {'server':'codex_apps','tool':'slack.slack_send_message'},
                {'server':'opendoor-opshub','tool':'flip_note_add'}]})
        return source

    def test_thread_echo_keeps_target_hash_and_rejects_same_address_with_changed_link(self):
        self.thread_post()
        submitted = self.note_body
        self.note_body = submitted.replace('&cid=', '&amp;cid=OTHER')
        self.assertEqual(self.check()['state'],'unconfirmed')
        self.note_body = submitted.replace('&cid=', '&amp;cid=')
        verified = self.check()['run']['data']['workflow']
        self.assertEqual(verified['stage'],'complete')
        self.assertEqual(verified['posted_note']['body'],submitted)

    def test_archived_thread_echo_after_tool_free_post_followup(self):
        source = self.thread_post()
        server._chat_history.start('follow','Post OpsHub note',{'workflow_route':'xa-quick-slack',
            'workflow_id':'saved-escalation'})
        server._chat_history.finish('follow',{'route':'xa-quick-slack','status':'partial',
            'workflow_id':'saved-escalation','workflow':self.flow['state'],'result':'Already posted.',
            'tool_receipts':{'version':1,'truncated':False,'calls':[]}})
        latest=server._chat_history.items['follow']
        stamp=datetime.fromtimestamp(self.note_created_at,timezone.utc).isoformat()
        def event(kind,**extra):
            return {'type':'event_msg','timestamp':stamp,
                'payload':dict(type=kind,thread_id=self.flow['session_id'],turn_id='bound',**extra)}
        def tool(server,tool,args,result):
            return event('item_completed',item={'type':'McpToolCall','server':server,'tool':tool,
                'status':'completed','arguments':args,'result':{'content':[{'type':'text','text':json.dumps(result)}]}})
        args={'contextType':'CONTACT','contextIdentifier':CUSTOMER,'body':self.note_body}
        events=[event('task_started'),
            event('item_completed',item={'type':'UserMessage','content':[{'text':source['query']}]}),
            tool('codex_apps','slack.slack_send_message',{'message':CUSTOMER_URL},{'message_link':SLACK}),
            tool('opendoor-opshub','flip_note_add',args,{'tool':'flip_note_add','environment':'production',
                'data':{**args,'createdAt':stamp,'id':'receipt','body':self.note_body.replace('&','&amp;')}}),
            event('item_completed',item={'type':'AgentMessage','content':[{'text':source['data']['result']}]}),
            event('task_complete')]
        for change in (lambda e:e[1]['payload'].update(turn_id='other'),
                       lambda e:e[3]['payload']['item']['arguments'].update(contextIdentifier='different'),
                       lambda e:e[3]['payload']['item'].update(status='failed'),
                       lambda e:e[4]['payload']['item'].update(content=[{'text':'different'}]),
                       lambda e:e.insert(3,e[3]),lambda e:e.pop()):
            changed=copy.deepcopy(events)
            change(changed)
            with patch.object(escalation_receipts,'archive_projection',side_effect=lambda t,p,fn,root:fn(changed)):
                self.assertIsNone(escalation_receipts.recorded_thread_append(None,self.flow,[source,latest],source,self.note_body))
        with patch.object(escalation_receipts,'archive_projection',side_effect=lambda t,p,fn,root:fn(events)):
            data=self.check_verification(latest)['run']['data']
        self.assertEqual(self.calls,[],'No external check or mutation for a proven original append')
        self.assertEqual(data['workflow']['stage'],'complete')
        self.assertEqual(data['post_receipt']['note_id'],'receipt')
        self.assertEqual(data['note_status']['source_request_id'],source['id'])
        self.assertIn(self.note_body,data['result'])

    def test_remaining_independent_question_stays_pending_with_the_note_receipt(self):
        self.flow['state'].update(stage='needs_input',question='Which email should be primary?')
        data=server._chat_history.items['saved-request']['data']
        data.update(needs_input=True,input_question='Which email should be primary?')
        result=self.check()['run']['data']
        self.assertEqual(result['post_status'],'posted');self.assertTrue(result['needs_input'])
        self.assertEqual(result['workflow']['question'],'Which email should be primary?')
        self.assertEqual(result['note_status']['pending_reason'],'operator_question')

    def test_obsolete_send_handoff_cannot_keep_a_verified_note_in_reply_needed(self):
        reminder = 'Draft saved. Send the draft, then click Post it.'
        self.flow['state'].update(stage='needs_input', question=reminder)
        self.flow['slack_message_keys'] = ['CTEST/p1234567890123456']
        data = server._chat_history.items['saved-request']['data']
        data.update(needs_input=True, input_question=reminder)
        result = self.check()['run']['data']
        self.assertFalse(result['needs_input'])
        self.assertEqual(result['input_question'], '')
        self.assertEqual(result['workflow']['stage'], 'complete')
        self.assertEqual(result['note_status']['pending_reason'], 'complete')

    def test_other_workflow_blocker_is_not_completed_by_a_posted_note(self):
        server._chat_history.items['saved-request']['data']['workflow_checkpoint']={
            'version':1,'state':'partial','summary':'A separate profile check is unresolved.'}
        result=self.check()['run']['data']
        self.assertEqual(result['post_status'],'posted');self.assertEqual(result['workflow']['stage'],'blocked')
        self.assertIn('profile check',result['message'])
        self.assertEqual(result['note_status']['pending_reason'],'workflow_blocker')

    def prepared_then_verified(self):
        """A fallback draft was sent/posted outside the originating worker."""
        prop = 'https://opshub.apps.opendoor.com/property/synthetic-property'
        preview = BODY.replace('Answered the question.', 'Prepared an escalation to Example Advisor.').replace('Follow Up Link: N/A', 'Follow Up Link:')
        self.note_body = preview.replace('Prepared an escalation to', 'Escalated to') + ' ' + SLACK + '\n\n' + prop
        original = server._chat_history.items['saved-request']
        original['data']['result'] = '```\n'+preview+'\n```\n\nSend the draft, then click Post it.'
        self.flow.update(case_links=[CUSTOMER_URL, prop], slack_message_keys=['CTEST/p1234567890123456'],
            state={'stage':'uncertain', 'message':'Original receipt missing.'})
        server._chat_history.start('verification-request', 'Verify current escalation', {
            'workflow_route':'xa-quick-slack','workflow_id':'saved-escalation'})
        server._chat_history.finish('verification-request', {'route':'xa-quick-slack','status':'partial',
            'workflow_id':'saved-escalation','workflow':copy.deepcopy(self.flow['state']),
            'result':'Both currently exist, confirmed through live read-only checks. No changes made.'})
        latest = server._chat_history.items['verification-request']
        return preview, latest

    def check_verification(self, latest):
        with patch.object(note_status.client,'call',side_effect=self.reader),patch.object(server,'run_project') as model:
            result = server.check_saved_note_status(latest['id'],latest['updatedAt'])
        model.assert_not_called()
        return result

    def test_manual_post_without_original_receipt_matches_the_frozen_draft_after_delivery(self):
        preview, latest = self.prepared_then_verified()
        original = latest['data']['result']
        result = self.check_verification(latest)
        self.assertEqual(result['state'],'confirmed')
        data = result['run']['data']
        self.assertEqual(data['workflow']['stage'],'complete')
        self.assertEqual(data['workflow']['posted_note']['body'],self.note_body)
        self.assertEqual(data['workflow']['slack_url'],SLACK)
        self.assertEqual(data['note_status']['original_result'],original)
        self.assertTrue(data['note_status']['finalized_preview'])
        self.assertIn(self.note_body,data['result'])
        self.assertIn(preview,server._chat_history.items['saved-request']['data']['result'])
        self.assertEqual([args.get('operation_name',name) for name,args in self.calls],
            ['GetRespondToSmsCustomer','SearchAcqNotes'])

    def test_finalized_preview_cannot_accept_changed_content_wrong_links_or_caller(self):
        preview, latest = self.prepared_then_verified()
        wanted = self.note_body
        for wrong in ('content','slack','property','caller'):
            with self.subTest(wrong=wrong):
                self.note_body = wanted
                self.customer_phone = '+12025550142'
                if wrong=='content':self.note_body=wanted.replace('Offer status.','A different concern.')
                if wrong=='slack':self.note_body=wanted.replace(SLACK,SLACK+'0')
                if wrong=='property':self.note_body=wanted.replace('synthetic-property','another-property')
                if wrong=='caller':self.customer_phone='+12025550143'
                before=copy.deepcopy(server._chat_history.items)
                self.assertEqual(self.check_verification(latest)['state'],'unconfirmed')
                self.assertEqual(server._chat_history.items,before)

    def test_missing_or_ambiguous_delivery_does_not_project_a_draft_into_a_posted_note(self):
        _, latest = self.prepared_then_verified()
        wanted = copy.deepcopy(self.flow)
        for mutation in ('search-only','multiple-properties'):
            with self.subTest(mutation=mutation):
                self.flow.clear();self.flow.update(copy.deepcopy(wanted))
                if mutation=='search-only':self.flow['slack_message_keys']=[]
                if mutation=='multiple-properties':self.flow['case_links'].append('https://opshub.apps.opendoor.com/property/other-property')
                self.assertEqual(self.check_verification(latest)['state'],'unconfirmed')
                self.assertNotIn('post_receipt',latest['data'])

    def test_unrelated_thread_read_does_not_block_the_single_exact_current_note(self):
        _,latest=self.prepared_then_verified()
        self.flow['slack_urls'].append(SLACK+'0')
        self.flow['slack_message_keys'].append('CTEST/p12345678901234560')
        data=self.check_verification(latest)['run']['data']
        self.assertEqual(data['workflow']['stage'],'complete')
        self.assertEqual(data['workflow']['slack_url'],SLACK)

    def test_exact_read_keys_without_search_permalinks_use_the_confirmed_draft_channel(self):
        _,latest=self.prepared_then_verified()
        self.flow['slack_urls']=[]
        self.flow['slack_message_keys'].append('CTEST/p12345678901234560')
        original=server._chat_history.items['saved-request']['data']['workflow']
        original['draft_url']='https://opendoor.slack.com/archives/CTEST'
        data=self.check_verification(latest)['run']['data']
        self.assertEqual(data['workflow']['stage'],'complete')
        self.assertEqual(data['workflow']['slack_url'],SLACK)

    def test_read_keys_without_a_verified_workspace_or_with_another_channel_do_not_guess_links(self):
        _,latest=self.prepared_then_verified()
        self.flow['slack_urls']=[]
        original=server._chat_history.items['saved-request']['data']['workflow']
        for draft_url in ('','https://opendoor.slack.com/archives/COTHER'):
            with self.subTest(draft_url=draft_url):
                original['draft_url']=draft_url
                self.assertEqual(self.check_verification(latest)['state'],'unconfirmed')
                self.assertNotIn('post_receipt',latest['data'])

    def test_two_current_notes_matching_distinct_delivery_links_stay_ambiguous(self):
        _,latest=self.prepared_then_verified()
        self.flow['slack_urls'].append(SLACK+'0')
        self.flow['slack_message_keys'].append('CTEST/p12345678901234560')
        self.extra_notes=[{'id':'second-note','body':self.note_body.replace(SLACK,SLACK+'0'),
            'contextIdentifier':CUSTOMER,'createdAt':datetime.fromtimestamp(self.started+31,timezone.utc).isoformat()}]
        before=copy.deepcopy(server._chat_history.items)
        self.assertEqual(self.check_verification(latest)['state'],'unconfirmed')
        self.assertEqual(server._chat_history.items,before)

    def test_verified_manual_note_does_not_settle_an_independent_question(self):
        _, latest = self.prepared_then_verified()
        latest['data'].update(needs_input=True,input_question='Which email should remain primary?')
        result=self.check_verification(latest)['run']['data']
        self.assertEqual(result['post_status'],'posted')
        self.assertEqual(result['workflow']['stage'],'needs_input')
        self.assertEqual(result['input_question'],'Which email should remain primary?')

    def test_different_body_or_customer_stays_unconfirmed_without_local_writes(self):
        for kind in ['body','customer']:
            with self.subTest(kind=kind):
                before=copy.deepcopy(server._chat_history.items);flow=copy.deepcopy(self.flow)
                if kind=='body':self.note_body=NOTE_BODY+' changed'
                else:self.customer_phone='+12025550143'
                self.assertEqual(self.check()['state'],'unconfirmed')
                self.assertEqual(server._chat_history.items,before);self.assertEqual(self.flow,flow)
                self.note_body=NOTE_BODY

    def test_background_receipt_does_not_replace_unrelated_work_or_drafts(self):
        other={'running':True,'mode':'send_and_post','state':{'stage':'uncertain'},'session_id':'unrelated-thread'}
        server._escalation_workflows.items['other']=copy.deepcopy(other)
        server._chat_history.start('other-run','Unrelated synthetic request',{'workflow_route':'xa-quick-slack','workflow_id':'other'})
        self.assertEqual(self.check()['state'],'confirmed')
        self.assertEqual(server._escalation_workflows.items['other'],other)
        self.assertEqual(server._chat_history.items['other-run']['state'],'running')

    def test_stale_draft_only_running_corrected_recovery_and_multi_target_requests_never_read(self):
        mutations=[lambda:self.flow.update(running=True),lambda:self.flow.update(mode='draft'),
            lambda:self.flow.update(reviewed_draft=RESULT),lambda:self.flow.update(recovery_pending=True),
            lambda:self.flow.update(prior_outcome={'stage':'complete'}),
            lambda:self.flow.update(case_links=[CUSTOMER_URL,CUSTOMER_URL+'-other']),
            lambda:self.flow.update(note_targets={CUSTOMER_URL:note_receipts.body_hash(NOTE_BODY),
                CUSTOMER_URL+'-other':note_receipts.body_hash(NOTE_BODY)})]
        for change in mutations:
            with self.subTest(change=change):
                before=copy.deepcopy(self.flow);change()
                with patch.object(note_status.client,'call') as read,self.assertRaises(ValueError):
                    server.check_saved_note_status('saved-request',self.version)
                read.assert_not_called();self.flow.clear();self.flow.update(before)
        with patch.object(note_status.client,'call') as read,self.assertRaises(ValueError):
            server.check_saved_note_status('saved-request',self.version+1)
        read.assert_not_called()

    def test_changed_workflow_or_history_during_read_rejects_the_completion(self):
        original=self.reader
        def raced(name,args):
            value=original(name,args)
            if args.get('operation_name')=='SearchAcqNotes':self.flow['state']['question']='A new pending question'
            return value
        with patch.object(note_status.client,'call',side_effect=raced),self.assertRaises(ValueError):
            server.check_saved_note_status('saved-request',self.version)
        self.assertNotIn('post_receipt',server._chat_history.items['saved-request']['data'])

    def test_marking_the_original_response_read_does_not_invalidate_the_status_check(self):
        original=self.reader
        def viewed(name,args):
            result=original(name,args)
            if args.get('operation_name')=='SearchAcqNotes':server._chat_history.mark_read('saved-request')
            return result
        with patch.object(note_status.client,'call',side_effect=viewed):
            result=server.check_saved_note_status('saved-request',self.version)
        self.assertEqual(result['state'],'confirmed')

    def test_parser_ignores_non_note_fields_but_never_picks_one_of_multiple_notes(self):
        self.assertEqual(note_status.saved_note(RESULT),NOTE_BODY)
        self.assertIsNone(note_status.saved_note(RESULT+'\n\n'+NOTE))
        self.assertIsNone(note_status.saved_note('```\nOnly a Slack draft.\n```'))


if __name__=='__main__':unittest.main()
