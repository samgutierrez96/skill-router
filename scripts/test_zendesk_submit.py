"""Synthetic disposition/status/email approvals. Never write to Zendesk."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import zendesk_submit as submit
from zendesk_notes import NoteActions
from test_support import isolate_app_state


def field(ident,title,options,required=True):
    return {'id':ident,'title':title,'type':'tagger','required':required,'system':False,'editable':True,
        'options':[{'value':value,'name':label} for value,label in options]}


def selection(mode='internal_note',status='solved'):
    return {'mode':mode,'body':'' if mode=='fields_only' else 'Synthetic approved message.',
        **({'sms_provider':'zendesk_text'} if mode=='sms_reply' else {}),
        'status':status,'custom_status_id':700 if status=='solved' else None,
        'fields':{'101':'agent','102':'resolved'}}


class FakeAPI:
    session_hash='synthetic-session'
    def __init__(self):
        self.actor={'id':42,'name':'Alex Agent','email':'agent@example.invalid','role':'agent'}
        self.requester={'id':43,'name':'Jordan Example','email':'requester@example.invalid'}
        self.ticket={'id':5123456,'subject':'Synthetic request','status':'open','custom_status_id':600,
            'updated_at':'2026-11-03T15:00:00Z','assignee_id':42,'ticket_form_id':10,
            'custom_fields':[{'id':101,'value':None},{'id':102,'value':None},{'id':103,'value':None}]}
        self.schema={'form_id':10,'form_name':'Synthetic support form','fields':[
            {'id':1,'title':'Assignee','type':'assignee','system':True,'editable':False,'required':True,'options':[]},
            field(101,'Disposition contact',[('agent','Agent'),('seller','Seller')]),
            field(102,'Agent disposition',[('resolved','Resolved'),('clarify','Clarify')]),
            field(103,'Seller disposition',[('resolved_seller','Resolved seller')]),
        ],'conditions':[
            {'parent_field_id':101,'value':'agent','child_fields':[{'id':102,'is_required':True,'required_on_statuses':{'type':'SOME_STATUSES','statuses':['solved']}}]},
            {'parent_field_id':101,'value':'seller','child_fields':[{'id':103,'is_required':True,'required_on_statuses':{'type':'SOME_STATUSES','custom_statuses':[700]}}]},
        ],'statuses':[{'id':600,'agent_label':'Open','status_category':'open','active':True},
            {'id':700,'agent_label':'Solved','status_category':'solved','active':True},
            {'id':800,'agent_label':'Pending','status_category':'pending','active':True}]}
        self.email={'allowed':True,'reason':'Email thread unverified','to':[self.requester],
            'cc':[{'id':44,'name':'CC Example','email':'cc@example.invalid'}],'followers':[]}
        self.writes=[];self.saved=[];self.fail=None;self.notifications=True;self.force_reads=[]

    def context(self,number,force_schema=False,include_delivery=True):
        self.force_reads.append(force_schema)
        value={'ticket_id':number,'subject':self.ticket['subject'],'ticket_status':self.ticket['status'],
            'stamp':self.ticket['updated_at'],'actor':self.actor,'requester':self.requester,
            'ticket':self.ticket,'schema':self.schema,'email':self.email}
        value=copy.deepcopy(value);value['fingerprint']=submit.digest(value);return value

    def put_submission(self,row):
        self.writes.append(copy.deepcopy(row))
        payload={};api=object.__new__(submit.SubmitAPI);api._request=lambda method,path,value:payload.update(value) or {}
        api.put_submission(row)
        update=payload['ticket']
        existing={v['id']:v['value'] for v in self.ticket['custom_fields']}
        for item in update.get('custom_fields',[]):existing[item['id']]=item['value']
        self.ticket['custom_fields']=[{'id':key,'value':value} for key,value in existing.items()]
        events=[]
        old_values={str(v['id']):v.get('value') for v in row['context']['ticket']['custom_fields']}
        for item in update.get('custom_fields',[]):
            events.append({'type':'Change','field_name':str(item['id']),'previous_value':old_values.get(str(item['id'])),'value':item['value']})
        for key in ('status','custom_status_id','group_id','assignee_id'):
            if key in update and self.ticket.get(key)!=update[key]:
                events.append({'type':'Change','field_name':key,'previous_value':self.ticket.get(key),'value':str(update[key]) if key.endswith('_id') and update[key] is not None else update[key]})
            if key in update:self.ticket[key]=update[key]
        if 'comment' in update:events.insert(0,{'id':88,'type':'Comment',**update['comment']})
        if row['selection']['mode']=='email_reply' and self.notifications:events.append({'type':'Notification','via':{'channel':'email'},'recipients':[43,44]})
        audit={'id':77,'ticket_id':int(row['ticket_id']),'author_id':self.actor['id'],
            'metadata':{'custom':update['metadata']},'events':events}
        self.saved.append(audit)
        if self.fail:raise self.fail('Synthetic disconnect')
        return {'audit':audit,'ticket':copy.deepcopy(self.ticket)}

    def audits(self,number):return copy.deepcopy(self.saved)
    def _request(self,method,path):
        assert method=='GET'
        return {'user':self.actor} if '/users/me' in path else {'ticket':copy.deepcopy(self.ticket)}


class SubmissionTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.api=FakeAPI();self.path=Path(self.directory.name)/'actions.sqlite3'
        self.actions=submit.TicketActions(self.path,lambda:self.api)

    def test_exact_put_audit_avoids_redundant_read_but_recovery_reads_fresh(self):
        chosen=selection('email_reply');ready=self.actions.prepare('5123456',chosen)
        with patch.object(self.api,'audits',wraps=self.api.audits) as audits:
            result=self.actions.submit(ready['approval_id'],'5123456',chosen)
            self.assertEqual(result['state'],'confirmed');audits.assert_not_called()
            # Recovery cannot depend on a prior request's in-memory response.
            with self.actions._connect() as db:
                row=self.actions._load(db,ready['approval_id'],'5123456')
                row['state']='unconfirmed';self.actions._save(db,row)
            self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'confirmed')
            audits.assert_called_once()
        self.assertEqual(len(self.api.writes),1)

    def test_unrelated_put_audit_falls_back_to_verified_ticket_audits(self):
        chosen=selection('email_reply');ready=self.actions.prepare('5123456',chosen)
        put=self.api.put_submission
        def unrelated(row):
            result=put(row);result['audit']=copy.deepcopy(result['audit'])
            result['audit']['ticket_id']=5123457
            return result
        with patch.object(self.api,'put_submission',side_effect=unrelated), \
             patch.object(self.api,'audits',wraps=self.api.audits) as audits:
            self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'confirmed')
            audits.assert_called_once()

    def test_note_disposition_and_solved_are_one_approved_update(self):
        chosen=selection();ready=self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.writes,[]);self.assertEqual(ready['state'],'ready')
        result=self.actions.submit(ready['approval_id'],'5123456',chosen)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(len(self.api.writes),1)
        self.assertEqual(self.api.ticket['status'],'solved');self.assertFalse(result['public'])
        self.assertTrue(result['status_change_requested']);self.assertTrue(self.api.force_reads[-1])
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_email_reply_shows_verified_to_cc_and_does_not_claim_delivery(self):
        chosen=selection('email_reply');ready=self.actions.prepare('5123456',chosen)
        self.assertEqual(ready['context']['email']['cc'][0]['email'],'cc@example.invalid')
        result=self.actions.submit(ready['approval_id'],'5123456',chosen)
        self.assertEqual(result['state'],'confirmed');self.assertTrue(result['public'])
        self.assertEqual(result['delivery_state'],'notification_recorded')
        self.assertNotIn('delivered',result['delivery_state'])

    def test_public_comment_without_notification_is_not_labeled_sent_or_delivered(self):
        self.api.notifications=False;chosen=selection('email_reply');row=self.actions.prepare('5123456',chosen)
        result=self.actions.submit(row['approval_id'],'5123456',chosen)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(result['delivery_state'],'not_verified')
        self.actions.submit(row['approval_id'],'5123456',chosen);self.assertEqual(len(self.api.writes),1)

    def test_status_only_has_no_comment_and_can_solve_without_reply(self):
        chosen=selection('fields_only');row=self.actions.prepare('5123456',chosen)
        result=self.actions.submit(row['approval_id'],'5123456',chosen)
        self.assertEqual(result['state'],'confirmed');self.assertIsNone(result['comment_id'])
        self.assertFalse(any(event['type']=='Comment' for event in self.api.saved[0]['events']));self.assertEqual(self.api.ticket['status'],'solved')

    def test_required_disposition_branch_does_not_require_hidden_seller_field(self):
        context=self.api.context('5123456');chosen=selection()
        values,visible,required=submit.effective_fields(context['schema'],context['ticket'],chosen)
        self.assertIn('102',required);self.assertNotIn('103',visible)
        submit.submission_plan(context,chosen)
        chosen['fields']={'101':'seller','103':'resolved_seller'}
        submit.submission_plan(context,chosen)
        del chosen['fields']['103']
        with self.assertRaises(submit.ReviewUnavailable):submit.submission_plan(context,chosen)

    def test_missing_unknown_and_hidden_fields_never_prepare_a_write(self):
        for fields in ({},{'101':'agent'},{'101':'invented'},{'101':'agent','102':'invented'},
            {'101':'agent','102':'resolved','103':'resolved_seller'},{'999':'injected'}):
            chosen=selection();chosen['fields']=fields
            with self.subTest(fields=fields),self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.writes,[])

    def test_disposition_contact_is_required_before_review_for_every_status(self):
        contact=self.api.schema['fields'][1]
        contact['title']='Disposition Point of Contact';contact['required']=False
        for status,custom_id in [('unchanged',None),('open',600),('pending',800),('solved',700)]:
            chosen=selection(status=status);chosen['custom_status_id']=custom_id;chosen['fields']={}
            with self.subTest(status=status),self.assertRaisesRegex(submit.ReviewUnavailable,'Disposition Point of Contact'):
                self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.writes,[])

    def test_prefilled_contact_is_valid_and_hidden_contact_is_not_required(self):
        chosen=selection(status='unchanged');chosen['fields']={}
        self.api.ticket['custom_fields'][0]['value']='agent'
        self.actions.prepare('5123456',chosen)
        self.api.ticket['custom_fields'][0]['value']=None
        self.api.schema['fields'][2]['title']='Disposition Point of Contact'
        self.api.schema['fields'][1]['title']='Optional category'
        self.actions.prepare('5123456',chosen)

    def test_conditions_all_none_custom_status_and_unknown_fail_closed(self):
        context=self.api.context('5123456');rule=context['schema']['conditions'][0]['child_fields'][0]
        rule['required_on_statuses']={'type':'ALL_STATUSES'}
        chosen=selection(status='unchanged');chosen['fields']={'101':'agent'}
        with self.assertRaises(submit.ReviewUnavailable):submit.submission_plan(context,chosen)
        rule['required_on_statuses']={'type':'NO_STATUSES'};submit.submission_plan(context,chosen)
        rule['required_on_statuses']={'type':'unknown'}
        with self.assertRaises(submit.ReviewUnavailable):submit.submission_plan(context,chosen)

    def test_email_is_disabled_without_verified_delivery_or_with_no_reply_draft(self):
        self.api.email['allowed']=False
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',selection('email_reply'))
        self.actions.prepare('5123456',selection('internal_note'))
        chosen=selection('email_reply');chosen['body']='[No reply recommended. Close the ticket.]'
        with self.assertRaises(submit.ReviewUnavailable):submit.choices(chosen)

    def test_explicit_no_reply_placeholders_are_not_customer_messages(self):
        for text in ('[No reply recommended. Close the ticket.]','No customer reply needed.','No response needed.',
            'No outbound message needed.','No need to reply. Write the internal note.','N/A'):
            chosen=selection('email_reply');chosen['body']=text
            with self.subTest(text=text),self.assertRaises(submit.ReviewUnavailable):submit.choices(chosen)
        chosen=selection('email_reply');chosen['body']='Hi Alex, no need to reply to this confirmation.'
        self.assertEqual(submit.choices(chosen)['body'],chosen['body'])

    def test_shared_private_intents_fail_closed_before_email_or_sms_lookup(self):
        cases=json.loads((Path(__file__).parent/'fixtures/reply-intents.json').read_text())
        for case in cases:
            if not case['text'].strip():continue  # Empty bodies have their own validation.
            for mode in ('email_reply','sms_reply'):
                chosen=selection(mode);chosen['body']=case['text']
                with self.subTest(mode=mode,text=case['text']):
                    if case['kind']=='customer_reply':
                        self.assertEqual(submit.choices(chosen)['body'],case['text'])
                    else:
                        with patch.object(self.api,'context',side_effect=AssertionError('No delivery lookup allowed')):
                            with self.assertRaisesRegex(submit.ReviewUnavailable,'operator-only placeholder'):
                                self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.writes,[])
        self.assertEqual(self.actions.receipts('5123456')['actions'],[])

    def test_held_placeholder_cannot_reuse_a_previously_prepared_public_approval(self):
        for mode in ('email_reply','sms_reply'):
            chosen=selection(mode)
            chosen['body']='[Operator decision recorded. Await internal review.]'
            original_context=self.api.context
            def sms_context(*args,**kwargs):
                result=original_context(*args,**kwargs)
                result['sms']={'allowed':True,'route':'zendesk_text'}
                return result
            # Simulate the old parser accepting this exact body, preserving a
            # real ready approval. The current final-send guard must reject it.
            with patch.object(submit,'reply_intent',return_value={'kind':'customer_reply','reason':'reply'}), \
                 patch.object(self.api,'context',side_effect=sms_context):
                ready=self.actions.prepare('5123456',chosen)
            with self.subTest(mode=mode),self.assertRaises(submit.ReviewUnavailable):
                self.actions.submit(ready['approval_id'],'5123456',chosen)
            with self.actions._connect() as db:
                self.assertEqual(self.actions._load(db,ready['approval_id'],'5123456')['state'],'ready')
        self.assertEqual(self.api.writes,[])

    def test_private_note_review_keeps_status_and_exact_note_without_external_write(self):
        chosen=selection('internal_note','unchanged')
        chosen['body']='Synthetic internal handoff recorded. Awaiting specialist guidance.'
        ready=self.actions.prepare('5123456',chosen)
        self.assertEqual(ready['mode'],'internal_note')
        self.assertEqual(ready['body'],chosen['body'])
        self.assertEqual(ready['plan']['status'],'unchanged')
        self.assertFalse(ready['public'])
        self.assertEqual(self.api.ticket['status'],'open')
        self.assertEqual(self.api.writes,[])

    def test_edit_status_disposition_or_body_after_review_is_rejected(self):
        row=self.actions.prepare('5123456',selection())
        for key,value in [('body','Edited'),('status','pending'),('fields',{'101':'seller','103':'resolved_seller'})]:
            chosen=selection();chosen[key]=value
            with self.subTest(key=key),self.assertRaises(submit.NoteConflict):self.actions.submit(row['approval_id'],'5123456',chosen)
        self.assertEqual(self.api.writes,[])

    def test_new_message_recipients_or_schema_change_invalidates_approval(self):
        for change in ('stamp','cc','schema','session'):
            api=FakeAPI();actions=submit.TicketActions(self.path,lambda:api);row=actions.prepare('5123456',selection())
            if change=='stamp':api.ticket['updated_at']='2026-11-03T15:01:00Z'
            if change=='cc':api.email['cc'][0]['email']='changed@example.invalid'
            if change=='schema':api.schema['fields'][1]['options'][0]['name']='Changed label'
            if change=='session':api.session_hash='changed'
            self.assertEqual(actions.submit(row['approval_id'],'5123456',selection())['state'],'stale')
            self.assertEqual(api.writes,[])

    def test_lost_response_is_durable_and_verify_does_not_resend(self):
        chosen=selection('email_reply');row=self.actions.prepare('5123456',chosen);self.api.fail=TimeoutError
        self.assertEqual(self.actions.submit(row['approval_id'],'5123456',chosen)['state'],'unconfirmed')
        reopened=submit.TicketActions(self.path,lambda:self.api)
        self.assertEqual(reopened.submit(row['approval_id'],'5123456',chosen)['state'],'unconfirmed')
        self.assertEqual(reopened.verify(row['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_legacy_private_note_attempt_blocks_new_combined_submission(self):
        row=self.actions.prepare('5123456',selection())
        with self.actions._connect() as db:
            value=self.actions._load(db,row['approval_id'],'5123456');value['state']='unconfirmed';self.actions._save(db,value)
        with self.assertRaises(submit.NoteUnconfirmed):self.actions.prepare('5123456',selection('fields_only'))

    def test_write_cannot_change_requester_recipients_form_or_group(self):
        api=object.__new__(submit.SubmitAPI)
        for key in ['requester_id','email_cc_ids','follower_ids','ticket_form_id','group_id']:
            payload={'ticket':{'safe_update':True,'updated_stamp':'stamp','metadata':{'skill_router_submission_action':'a'*32},key:999}}
            with patch.object(submit.urllib.request,'Request',side_effect=AssertionError('No network')), \
                self.assertRaises(submit.ReviewUnavailable):api._request('PUT','/api/v2/tickets/5123456.json',payload)

    def test_later_reopen_does_not_erase_exact_historical_submission(self):
        row=self.actions.prepare('5123456',selection());self.api.fail=TimeoutError
        self.actions.submit(row['approval_id'],'5123456',selection());self.api.ticket['status']='open'
        result=self.actions.verify(row['approval_id'],'5123456')
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(result['current_ticket_status'],'open')
        self.assertTrue(result['ticket_update_verified'])
        self.assertEqual(len(self.api.writes),1)

    def test_current_matching_values_cannot_replace_missing_audit_changes(self):
        row=self.actions.prepare('5123456',selection());self.api.fail=TimeoutError
        self.actions.submit(row['approval_id'],'5123456',selection())
        self.api.saved[0]['events']=[e for e in self.api.saved[0]['events'] if e.get('type')!='Change']
        result=self.actions.verify(row['approval_id'],'5123456')
        self.assertEqual(result['state'],'unconfirmed')
        self.assertIn('audit does not verify',result['blocker'])

    def test_noop_and_unknown_status_or_extra_selection_keys_are_blocked(self):
        value=selection('fields_only','unchanged');value['fields']={}
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',value)
        for change in [{'custom_status_id':999},{'status':'closed'},{'requester':'injected'}]:
            value=selection();value.update(change)
            with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',value)

    def test_same_reply_cannot_be_resent_by_creating_a_fresh_approval(self):
        chosen=selection('email_reply');row=self.actions.prepare('5123456',chosen)
        self.actions.submit(row['approval_id'],'5123456',chosen)
        self.api.ticket.update(status='open',custom_status_id=600)
        with self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',chosen)
        self.assertEqual(len(self.api.writes),1)

    def test_stale_form_preparing_a_solved_ticket_returns_done_without_an_approval(self):
        self.api.ticket.update(status='solved',custom_status_id=700)
        result=self.actions.prepare('5123456',selection('email_reply','unchanged'))
        self.assertEqual(result['state'],'resolved')
        self.assertEqual(result['ticket_status'],'solved')
        self.assertNotIn('approval_id',result)
        self.assertEqual(self.actions.receipts('5123456')['actions'],[])
        self.assertEqual(self.api.writes,[])

    def test_sent_reply_restores_receipt_and_can_finish_without_another_comment(self):
        chosen=selection('email_reply','unchanged')
        ready=self.actions.prepare('5123456',chosen)
        sent=self.actions.submit(ready['approval_id'],'5123456',chosen)
        self.assertEqual(sent['state'],'confirmed')
        self.assertEqual(self.api.ticket['status'],'open')
        reopened=submit.TicketActions(self.path,lambda:self.api)
        options=reopened.options('5123456')
        self.assertEqual(options['context']['ticket_status'],'open')
        self.assertEqual(options['saved_actions'][0]['approval_id'],sent['approval_id'])
        self.assertNotIn('ticket',options['saved_actions'][0]['context'])
        with self.assertRaises(submit.ReviewUnavailable):
            reopened.prepare('5123456',selection('email_reply','solved'))
        finish=selection('fields_only','solved')
        approved=reopened.prepare('5123456',finish)
        self.assertEqual(len(self.api.writes),1,'Review never applies a status change')
        result=reopened.submit(approved['approval_id'],'5123456',finish)
        self.assertEqual(result['state'],'confirmed')
        self.assertEqual(self.api.ticket['status'],'solved')
        self.assertEqual(sum(e['type']=='Comment' for audit in self.api.saved for e in audit['events']),1)
        self.assertEqual(reopened.options('5123457')['saved_actions'],[],'Receipts are ticket-bound')

    def test_options_restore_uncertain_send_without_treating_solved_as_confirmation(self):
        chosen=selection('email_reply','solved')
        ready=self.actions.prepare('5123456',chosen);self.api.fail=TimeoutError
        self.actions.submit(ready['approval_id'],'5123456',chosen)
        options=self.actions.options('5123456')
        self.assertEqual(options['context']['ticket_status'],'solved')
        self.assertEqual(options['saved_actions'][0]['state'],'unconfirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_schema_ignores_explicitly_inactive_form_fields_not_unknown_fields(self):
        api=object.__new__(submit.SubmitAPI);api.session_hash='synthetic-inactive-schema'
        form={'id':10,'name':'Synthetic form','active':True,'ticket_field_ids':[101,102,103],
            'agent_conditions':[{'parent_field_id':101,'value':'agent','child_fields':[{'id':102},{'id':103}]}]}
        catalog=[{'id':ident,'title':'Synthetic disposition','type':'tagger','active':ident!=103,
            'removable':True,'agent_can_edit':True,'custom_field_options':[]} for ident in [101,102,103]]
        calls=[]
        def read(method,path):
            calls.append(path)
            if '/ticket_forms/' in path:return {'ticket_form':form}
            if '/ticket_fields.' in path:return {'ticket_fields':catalog}
            return {'custom_statuses':[]}
        api._request=read
        schema=api.schema(10,force=True)
        self.assertEqual([f['id'] for f in schema['fields']],[101,102])
        self.assertEqual(schema['conditions'][0]['child_fields'],[{'id':102}])
        calls.clear();api.schema(10);self.assertEqual(calls,[])
        form['ticket_field_ids'].append(999)
        with self.assertRaises(submit.ReviewUnavailable):api.schema(10,force=True)

    def test_email_gate_uses_inbound_delivery_not_ticket_creation_or_profile_email(self):
        api=object.__new__(submit.SubmitAPI)
        api.raw_ticket=copy.deepcopy(self.api.ticket)
        api.raw_ticket.update(via={'channel':'api'},email_cc_ids=[44],follower_ids=[],collaborator_ids=[44])
        api.requester_metadata={'active':True,'suspended':False}
        api.schema=lambda ident,force:copy.deepcopy(self.api.schema)
        incoming={'id':20,'public':True,'author_id':43,'via':{'channel':'email','source':{'from':{'address':'requester@example.invalid'}}}}
        cc={'id':44,'name':'CC Example','email':'cc@example.invalid','active':True}
        api._request=lambda method,path:{'comments':[incoming]} if '/comments.' in path else {'users':[cc]}
        basic={key:value for key,value in self.api.context('5123456').items() if key not in {'ticket','schema','email'}}
        with patch.object(submit.NoteAPI,'context',return_value=basic):
            self.assertTrue(api.context('5123456')['email']['allowed'])
            incoming['via']['channel']='api'
            self.assertFalse(api.context('5123456')['email']['allowed'])
            incoming['via']['channel']='email';incoming['via']['source']['from']['address']='different@example.invalid'
            self.assertFalse(api.context('5123456')['email']['allowed'])
            incoming['via']['source']['from']['address']='requester@example.invalid';cc['active']=False
            self.assertFalse(api.context('5123456')['email']['allowed'])
            cc['active']=True;api.raw_ticket['collaborator_ids']=[44,99]
            self.assertFalse(api.context('5123456')['email']['allowed'])

    def test_disposition_context_never_waits_for_customer_delivery(self):
        api=object.__new__(submit.SubmitAPI);api.raw_ticket=copy.deepcopy(self.api.ticket)
        api.raw_ticket.update(tags=['sms'],via={'channel':'api'})
        api.schema=lambda ident,force:copy.deepcopy(self.api.schema)
        api._request=lambda *args: self.fail('Disposition must not read comments, identities or SMS connections')
        basic={key:value for key,value in self.api.context('5123456').items() if key not in {'ticket','schema','email'}}
        with patch.object(submit.NoteAPI,'context',return_value=basic),patch.object(submit.zendesk_sms,'context',side_effect=AssertionError('No delivery probe')):
            result=api.context('5123456',include_delivery=False)
        self.assertTrue(result['sms']['deferred']);self.assertFalse(result['sms']['allowed'])
        self.assertTrue(result['email']['deferred']);self.assertEqual(result['schema']['form_id'],10)
        self.assertEqual(result['ticket_status'],'open')

    def test_deferred_options_and_delivery_endpoint_remain_read_only(self):
        with patch.object(self.api,'context',wraps=self.api.context) as context:
            result=self.actions.options('5123456',defer_delivery=True)
            context.assert_called_once_with('5123456',include_delivery=False)
        self.assertTrue(result['delivery_deferred'])
        self.assertTrue(result['disposition_autofill'],'New backend explicitly enables read-only autofill on Disposition opening')
        delivered=self.actions.delivery_options('5123456')
        self.assertEqual(delivered['ticket_id'],'5123456');self.assertEqual(delivered['form_id'],10)
        self.assertNotIn('schema',delivered['context']);self.assertNotIn('ticket',delivered['context'])
        self.assertFalse(self.api.writes)

    def test_nonreply_review_and_final_checks_skip_delivery_probes(self):
        for mode in ['internal_note','fields_only']:
            with self.subTest(mode=mode),patch.object(self.api,'context',wraps=self.api.context) as context:
                ready=self.actions.prepare('5123456',selection(mode))
                self.actions.submit(ready['approval_id'],'5123456',selection(mode))
                self.assertTrue(all(call.kwargs.get('include_delivery') is False for call in context.call_args_list))
            self.api.ticket['status']='open';self.api.ticket['custom_status_id']=600


class HTTPTests(unittest.TestCase):
    def setUp(self):isolate_app_state(self)
    def test_submission_endpoint_is_local_origin_and_exact_shape_only(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start();self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        origin=f'http://127.0.0.1:{httpd.server_port}'
        def request(body,headers=None):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/zendesk-submit',json.dumps(body),headers={'Content-Type':'application/json','Origin':origin,**(headers or {})})
            response=conn.getresponse();code=response.status;response.read();conn.close();return code
        with patch.object(submit.TicketActions,'prepare',return_value={'status':'finished'}) as prepare,patch.object(server,'run_project',side_effect=AssertionError('No AI')):
            body={'action':'prepare','ticket_id':'5123456','selection':selection()}
            self.assertEqual(request(body),200);prepare.reset_mock()
            for headers in [{'Origin':''},{'Origin':'https://attacker.invalid'},{'Host':'attacker.invalid'},{'Sec-Fetch-Site':'cross-site'}]:self.assertEqual(request(body,headers),403)
            self.assertEqual(request({**body,'requester_id':999}),400)
            prepare.assert_not_called()
        with patch.object(submit.TicketActions,'assignment_options',return_value={'status':'finished','ticket_id':'5123456','assignment':{'available':True}}) as directory:
            body={'action':'assignment_options','ticket_id':'5123456'}
            self.assertEqual(request(body),200)
            directory.assert_called_once_with('5123456');directory.reset_mock()
            self.assertEqual(request({**body,'assignee_id':42}),400)
            self.assertEqual(request(body,{'Origin':'https://attacker.invalid'}),403)
            directory.assert_not_called()
        options={'status':'finished','ticket_id':'5123456'}
        with patch.object(submit.TicketActions,'options',return_value=options), \
             patch.object(server,'disposition_source_revision',return_value='synthetic-rules'):
            self.assertEqual(request({'action':'options','ticket_id':'5123456'}),200)
            self.assertEqual(options['disposition_source_revision'],'synthetic-rules')
        def recommend(number,payload,run,*,source_revision,revision_check):
            self.assertEqual(number,'5123456')
            self.assertEqual(source_revision,server.disposition_source_revision())
            self.assertEqual(revision_check(),source_revision)
            return run('Synthetic disposition-only operator question.')
        with patch.object(server.zendesk_disposition,'recommend',side_effect=recommend) as proposal, \
             patch.object(server,'run_owned_project',return_value={'status':'finished','fields':{}}) as native:
            body={'action':'recommend_disposition','ticket_id':'5123456','form_id':10,'stamp':'synthetic-stamp',
                  'customer_reply':'Synthetic reply.','internal_note':'Synthetic note.','current_fields':{}}
            self.assertEqual(request(body),200)
            self.assertEqual(native.call_args.kwargs['runtime_scope'],'zendesk:5123456:disposition')
            self.assertIs(native.call_args.kwargs['retain_session'],False)
            self.assertNotIn('resume_thread',native.call_args.kwargs,'A proposal cannot resume the ticket action/draft thread')
            self.assertIs(native.call_args.kwargs['project_native'],True)
            proposal.reset_mock();native.reset_mock()
            self.assertEqual(request({**body,'submit':True}),400)
            self.assertEqual(request(body,{'Origin':'https://attacker.invalid'}),403)
            proposal.assert_not_called();native.assert_not_called()


if __name__=='__main__':unittest.main()
