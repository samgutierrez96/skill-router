"""Synthetic live-taxonomy proposals; no model/provider/customer writes."""
import copy
import json
import re
import unittest
from unittest.mock import patch

import zendesk_disposition as disposition
from zendesk_review import ReviewUnavailable
from test_zendesk_submit import FakeAPI, field


class DispositionTests(unittest.TestCase):
    def setUp(self):
        self.api=FakeAPI()
        self.payload={'form_id':10,'stamp':self.api.ticket['updated_at'],
            'customer_reply':'Synthetic reply.', 'internal_note':'Synthetic context.', 'current_fields':{}}
        self.proposed={'101':'agent','102':'resolved'}
        self.prompts=[]
        disposition.proposals.items={}

    def propose_model(self, prompt):
        self.prompts.append(prompt)
        return {'status':'finished','result':json.dumps({'fields':self.proposed,'reason':'Synthetic evidence match.'})}

    def recommend(self):
        with patch.object(self.api,'_request',return_value={'comments':[
                {'public':True,'author_id':43,'body':'Synthetic request.'}]}):
            result=disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
        self.assertFalse(self.api.writes)
        return result

    def test_full_parent_and_dependent_branch_uses_live_ids_values_and_conditions(self):
        before=copy.deepcopy(self.api.ticket)
        result=self.recommend()
        self.assertEqual(result['fields'],self.proposed)
        evidence=json.loads(self.prompts[0].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertEqual({str(row['id']) for row in evidence['fields']},{'101','102','103'})
        self.assertEqual(evidence['conditions'],self.api.schema['conditions'])
        self.assertEqual(evidence['requester_messages'],[{'body':'Synthetic request.'}])
        self.assertEqual(before,self.api.ticket)

    def test_new_api_contact_type_and_nested_option_need_no_router_taxonomy(self):
        self.api.schema['fields'][1]['options'].append({'value':'dynamic_contact','name':'New contact type'})
        self.api.schema['fields'].append(field(104,'New disposition',[('new_nested','New category::New subcategory')]))
        self.api.schema['conditions'].append({'parent_field_id':101,'value':'dynamic_contact',
            'child_fields':[{'id':104,'is_required':False}]})
        self.proposed={'101':'dynamic_contact','104':'new_nested'}
        self.assertEqual(self.recommend()['fields'],self.proposed)

    def test_proposal_reuses_drafts_identity_description_and_recent_conversation(self):
        self.api.ticket.update(description='Synthetic original inquiry.',tags=['synthetic-context'])
        comments=[{'id':30,'public':False,'author_id':42,'body':'Synthetic property context.'},
                  {'id':29,'public':True,'author_id':43,'body':'Synthetic requester clarification.'},
                  {'id':28,'public':True,'author_id':44,'body':'Synthetic participant context.'}]
        with patch.object(self.api,'_request',return_value={'comments':comments}) as read:
            disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
        reads=[call.args[1] for call in read.call_args_list]
        self.assertEqual(reads[0],'/api/v2/tickets/5123456/comments.json?sort_order=desc&per_page=20')
        self.assertTrue(all(path.startswith('/api/v2/users/show_many.json?ids=') for path in reads[1:]),
            'Only the participant identity lookup may follow the bounded conversation read')
        evidence=json.loads(self.prompts[0].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertEqual(evidence['requester'],self.api.requester)
        self.assertEqual(evidence['ticket_description'],'Synthetic original inquiry.')
        self.assertEqual([row['id'] for row in evidence['recent_conversation']],[28,29,30])
        self.assertTrue(evidence['recent_conversation'][1]['requester'])
        self.assertFalse(evidence['recent_conversation'][-1]['public'])
        self.assertEqual(evidence['internal_note_draft'],self.payload['internal_note'])
        self.assertEqual(evidence['customer_reply_draft'],self.payload['customer_reply'])
        self.assertFalse(self.api.writes)

    def test_contact_names_and_roles_are_supplied_for_the_point_of_contact(self):
        users={'users':[{'id':43,'name':'Jordan Example','email':'requester@example.invalid','role':'end-user'},
                        {'id':44,'name':'Pat Agent','email':'agent@example.invalid','role':'agent'}]}
        comments=[{'id':30,'public':True,'author_id':43,'body':'Synthetic request.'},
                  {'id':29,'public':True,'author_id':44,'body':'Synthetic answer.'}]
        def request(method,path,payload=None):return users if 'show_many' in path else {'comments':comments}
        with patch.object(self.api,'_request',side_effect=request) as read:
            disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
        evidence=json.loads(self.prompts[0].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertEqual({row['name'] for row in evidence['participants']},{'Jordan Example','Pat Agent'})
        self.assertEqual({row['role'] for row in evidence['participants']},{'end-user','agent'})
        self.assertEqual({row['id']:row['author']['name'] for row in evidence['recent_conversation']},
            {29:'Pat Agent',30:'Jordan Example'})
        lookups=[call.args[1] for call in read.call_args_list if 'show_many' in call.args[1]]
        self.assertEqual(len(lookups),1,'Participant identities cost one bounded lookup')
        self.assertEqual(lookups[0],'/api/v2/users/show_many.json?ids=42,43,44')

    def test_suggestion_reuses_the_form_the_operator_already_loaded(self):
        self.recommend()
        self.assertEqual(self.api.force_reads,[False],
            'A suggestion must reuse the loaded ticket form instead of forcing a schema reload')

    def test_changed_ticket_returns_a_typed_read_only_refresh_signal_before_model(self):
        self.api.ticket['updated_at']='2026-12-07T17:02:00Z'
        with self.assertRaises(disposition.DispositionContextChanged) as caught:
            disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
        self.assertEqual(caught.exception.code,'disposition_context_changed')
        self.assertFalse(self.api.writes)
        self.assertFalse(self.prompts)

    def draft_time(self, proposal):
        disposition.proposals.prepare('5123456', self.api.context('5123456', include_delivery=False))
        return disposition.proposals.attach('5123456', proposal)

    def no_model(self, prompt):
        self.fail('A stored draft-time chain must not cost another model turn')

    def test_tagged_side_output_is_removed_and_reused_without_another_model_turn(self):
        draft=('```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```\n\n'
            '```zendesk-disposition\n{"fields":{"101":"agent","102":"resolved"},"reason":"Synthetic draft-time match."}\n```\n')
        cleaned,proposal=disposition.extract(draft)
        self.assertNotIn('zendesk-disposition',cleaned)
        self.assertEqual(len(re.findall(r'^```',cleaned,re.M)),4,'Only the two deliverable boxes remain')
        self.assertEqual(proposal,{'fields':{'101':'agent','102':'resolved'},'reason':'Synthetic draft-time match.'})
        self.assertTrue(self.draft_time(proposal))
        result=disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
        self.assertEqual(result['fields'],self.proposed)
        self.assertEqual(result['source'],'ticket-draft')
        self.assertFalse(self.api.writes)

    def test_rejected_or_stale_draft_time_chains_fall_back_to_a_live_suggestion(self):
        self.assertTrue(self.draft_time({'fields':{'999':'invented'},'reason':'Synthetic.'}))
        self.assertEqual(self.recommend()['fields'],self.proposed)
        self.assertEqual(len(self.prompts),1,'Only a rejected chain costs a live model turn')
        self.assertTrue(self.draft_time({'fields':{'101':'agent'},'reason':'Synthetic.'}))
        drafted=self.api.context('5123456',include_delivery=False);drafted['stamp']='drafted-before-this-update'
        disposition.proposals.prepare('5123456',drafted)
        disposition.proposals.attach('5123456',{'fields':{'101':'agent'},'reason':'Synthetic.'})
        self.assertEqual(self.recommend()['fields'],self.proposed)
        self.assertEqual(len(self.prompts),2,'A ticket that changed after drafting never reuses the stored chain')

    def test_unparseable_or_untagged_output_never_becomes_a_proposal(self):
        boxed='```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```'
        for text in ('Synthetic prose only.', boxed,
                     boxed+'\n\n```zendesk-disposition\nnot json\n```',
                     boxed+'\n\n```zendesk-disposition\n{"fields":{},"reason":"x","extra":1}\n```',
                     boxed+'\n\n```zendesk-disposition\n{"fields":{"101":["agent"]},"reason":"x"}\n```'):
            cleaned,proposal=disposition.extract(text)
            self.assertIsNone(proposal)
            self.assertNotIn('zendesk-disposition',cleaned)
        self.assertEqual(disposition.extract(boxed)[0],boxed,'An untagged result is left exactly as generated')
        disposition.proposals.items={}
        self.assertFalse(disposition.proposals.attach('5123456',{'fields':{}}),
            'A chain is only stored for a ticket whose draft turn prepared evidence')

    def test_draft_time_evidence_carries_live_ids_options_and_current_choices(self):
        context=self.api.context('5123456',include_delivery=False)
        context['ticket']['custom_fields'][0]['value']='seller'
        payload=disposition.evidence(context)
        self.assertEqual(payload['form_id'],10)
        self.assertEqual({str(row['id']) for row in payload['fields']},{'101','102','103'})
        self.assertTrue(all(row['options'] for row in payload['fields']))
        self.assertEqual(payload['current_values']['101'],'seller')
        self.assertEqual(payload['conditions'],context['schema']['conditions'])

    def test_optional_draft_time_read_never_blocks_a_draft(self):
        class Unavailable:
            def context(self,*args,**kwargs):raise disposition.ReviewUnavailable('Synthetic unavailable.')
        self.assertIsNone(disposition.prepare('5123456',Unavailable))
        self.assertNotIn('5123456',disposition.proposals.items)

    def test_an_unclosed_or_glued_tag_cannot_break_a_good_draft(self):
        boxed='```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```'
        cleaned,proposal=disposition.extract(boxed+'\n\n```zendesk-disposition\n{"fields":{"101":"agent"}')
        self.assertIsNone(proposal)
        self.assertEqual(cleaned,boxed,'An unclosed machine hint is dropped, never left to invalidate the boxes')
        inline='```\nSynthetic reply mentioning zendesk-disposition inline.\n```\n\n```\nSynthetic note.\n```'
        self.assertEqual(disposition.extract(inline),(inline,None),
            'Only a fence on its own line is the machine hint; draft text is never rewritten')

    def test_conversation_evidence_is_bounded_and_marks_truncation(self):
        comments=[{'public':True,'author_id':43,'body':'x'*8000} for _ in range(20)]
        with patch.object(self.api,'_request',return_value={'comments':comments}):
            disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
        evidence=json.loads(self.prompts[0].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertLessEqual(sum(len(row['body']) for row in evidence['recent_conversation']),24000)
        self.assertTrue(all(row['truncated'] for row in evidence['recent_conversation']))

    def test_unknown_values_unrelated_fields_and_mixed_branches_are_rejected(self):
        for proposed in ({'101':'invented'},{'1':'agent'},{'101':'seller','102':'resolved'},
                         {'102':'resolved'}, {'101':['agent']}):
            self.proposed=proposed
            with self.subTest(proposed=proposed),self.assertRaises(ReviewUnavailable):self.recommend()

    def test_persisted_choices_are_context_not_operator_locks(self):
        self.api.ticket['custom_fields'][0]['value']='seller'
        self.assertEqual(self.recommend()['fields'],self.proposed)
        packet=json.loads(self.prompts[-1].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertEqual(packet['current_values']['101'],'seller')
        self.assertEqual(packet['current_fields'],{},'Saved values are not current operator decisions')
        self.payload['current_fields']={'101':'agent'}
        self.assertEqual(self.recommend()['fields'],self.proposed,'Explicit operator selection overrides the persisted form value for a proposal only')
        self.assertEqual(self.api.ticket['custom_fields'][0]['value'],'seller')

    def test_manual_parent_and_child_cannot_be_replaced_or_hidden(self):
        for choices in ({'101':'seller'}, {'103':'resolved_seller'}):
            with self.subTest(choices=choices):
                self.payload['current_fields']=choices
                with self.assertRaises(ReviewUnavailable):self.recommend()
        self.assertFalse(self.api.writes)

    def test_reply_can_reclassify_complete_saved_chain_on_both_paths(self):
        self.api.schema['fields'][1]['options'].append({'value':'synthetic_misc','name':'General/Misc/Other'})
        self.api.schema['fields'].append(field(104,'General disposition',[('synthetic_junk','Spam/Junk')]))
        self.api.schema['conditions'].append({'parent_field_id':101,'value':'synthetic_misc',
            'child_fields':[{'id':104,'is_required':True,'required_on_statuses':{'type':'ALL_STATUSES'}}]})
        self.api.ticket['custom_fields']=[{'id':101,'value':'synthetic_misc'},
            {'id':104,'value':'synthetic_junk'},{'id':102,'value':None}]
        before=copy.deepcopy(self.api.ticket)
        for draft_time in (False,True):
            with self.subTest(draft_time=draft_time):
                disposition.proposals.items={}
                if draft_time:
                    self.assertTrue(self.draft_time({'fields':self.proposed,'reason':'Synthetic clarified request.'}))
                    result=disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
                else:
                    result=self.recommend()
                self.assertEqual(result['fields'],self.proposed)
                self.assertEqual(self.api.ticket,before,'A suggestion is not a ticket write')
                self.assertFalse(self.api.writes)

    def test_uncertain_choices_can_remain_empty(self):
        self.proposed={}
        self.assertEqual(self.recommend()['fields'],{})

    def test_stale_form_stamp_completed_ticket_or_invalid_draft_never_calls_model(self):
        for change in ('form','stamp','completed','draft'):
            before=copy.deepcopy((self.payload,self.api.ticket))
            if change=='form':self.payload['form_id']=99
            elif change=='stamp':self.payload['stamp']='old'
            elif change=='completed':self.api.ticket['status']='solved'
            else:self.payload['internal_note']='x'*12001
            with self.subTest(change=change),self.assertRaises(ReviewUnavailable):self.recommend()
            self.payload,self.api.ticket=before
        self.assertFalse(self.prompts)

    def test_malformed_needs_input_and_source_write_results_are_rejected(self):
        for response in ({'status':'finished','result':'bad JSON'},
                         {'status':'needs_input','result':'Which contact?'},
                         {'status':'finished','result':'{}','correction_save':{'status':'saved'}}):
            with patch.object(self,'propose_model',return_value=response),self.assertRaises(ReviewUnavailable):self.recommend()

    def test_point_of_contact_map_pairs_every_option_with_its_dependent_field(self):
        context=self.api.context('5123456',include_delivery=False)
        mapping=disposition.contact_map(context['schema'])
        self.assertEqual(mapping['field_id'],'101')
        self.assertEqual({option['value']:[row['field_id'] for row in option['dependent_fields']]
            for option in mapping['options']},{'agent':['102'],'seller':['103']})
        self.assertEqual(mapping['title'],'Disposition contact','A form that reveals the dependent fields is enough')
        payload=disposition.evidence(context)
        self.assertEqual(payload['point_of_contact'],mapping,'Drafting evidence carries the same pairing')

    def test_named_point_of_contact_and_structural_fallback_agree(self):
        context=self.api.context('5123456',include_delivery=False)
        self.api.schema['fields'][1]['title']='Disposition Point of Contact'
        named=disposition.contact_map(self.api.context('5123456',include_delivery=False)['schema'])
        self.assertEqual(named['field_id'],'101')
        self.assertEqual([row['field_id'] for row in named['options'][0]['dependent_fields']],['102'])
        self.assertEqual(named['required'],True)

    def test_compact_packet_preserves_every_option_label_value_and_condition(self):
        self.api.schema['fields'][2]['options'] += [
            {'value':f'new_value_{i}', 'name':f'New category::Subcategory {i}'} for i in range(100)]
        context=self.api.context('5123456',include_delivery=False)
        before=copy.deepcopy(context)
        packet=disposition.evidence(context)
        allowed=disposition.catalog(context['schema'])
        self.assertEqual({str(row['id']) for row in packet['fields']},set(allowed))
        for row in packet['fields']:
            original=allowed[str(row['id'])]
            self.assertEqual(row['title'],original['title'])
            self.assertEqual(row['required'],original['required'])
            self.assertEqual(row['options'],[[o['value'],o['name']] for o in original['options']])
        self.assertEqual(packet['conditions'],context['schema']['conditions'])
        self.assertEqual(packet['current_values'],{'101':None,'102':None,'103':None})
        self.assertEqual(context,before,'Compacting model input cannot change the review schema')
        old={**packet,'fields':list(allowed.values())}
        old.pop('option_format')
        self.assertLess(len(json.dumps(packet)),len(json.dumps(old))*.85)

    def test_separate_suggestion_uses_the_same_compact_contact_aware_packet(self):
        self.recommend()
        packet=json.loads(self.prompts[0].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertIsInstance(packet['fields'][0]['options'][0],list)
        self.assertEqual(packet['point_of_contact']['field_id'],'101')
        self.assertEqual(packet['point_of_contact']['options'][0]['dependent_fields'][0]['field_id'],'102')

    def test_an_unresolved_required_point_of_contact_is_stated_as_the_next_step(self):
        self.proposed={}
        reason=self.recommend()['reason']
        self.assertIn('Point of Contact is still required',reason,
            'An empty chain must tell the operator what is missing, not only that nothing was selected')
        self.assertEqual(self.recommend()['reason'],reason)

    def test_a_resolved_chain_reports_the_model_reason_unchanged(self):
        self.assertEqual(self.recommend()['reason'],'Synthetic evidence match.')

    def test_an_identical_repeat_costs_no_model_turn(self):
        first=self.recommend();second=self.recommend()
        self.assertEqual(second['fields'],first['fields'])
        self.assertEqual(second['reason'],first['reason'])
        self.assertEqual(second['stamp'],first['stamp'])
        self.assertEqual(len(self.prompts),1,'The same question cannot produce a different chain, so it is not asked twice')

    def recommend_revision(self, revision, run=None, revision_check=None):
        with patch.object(self.api,'_request',return_value={'comments':[
                {'public':True,'author_id':43,'body':'Synthetic assessment-photo request.'}]}):
            return disposition.recommend('5123456',self.payload,run or self.propose_model,lambda:self.api,
                source_revision=revision,revision_check=revision_check)

    def test_changed_guidance_invalidates_a_finished_suggestion_but_unchanged_guidance_is_free(self):
        first=self.recommend_revision('rules-before')
        self.assertEqual(self.recommend_revision('rules-before',self.no_model),first)
        self.proposed={'101':'seller','103':'resolved_seller'}
        updated=self.recommend_revision('rules-after')
        self.assertEqual(updated['fields'],self.proposed)
        self.assertEqual(updated['source_revision'],'rules-after')
        self.assertEqual(len(self.prompts),2,'A source correction is a new question even with identical drafts')
        self.assertFalse(self.api.writes)

    def test_changed_guidance_invalidates_the_original_draft_hint_too(self):
        context=self.api.context('5123456',include_delivery=False)
        disposition.proposals.prepare('5123456',context,'rules-before')
        self.assertTrue(disposition.proposals.attach('5123456',
            {'fields':{'101':'agent','102':'resolved'},'reason':'Synthetic old hint.'},'rules-before'))
        self.proposed={'101':'seller','103':'resolved_seller'}
        self.assertEqual(self.recommend_revision('rules-after')['fields'],self.proposed)
        self.assertEqual(len(self.prompts),1,'A draft-time hint cannot bypass source invalidation')
        self.assertFalse(self.api.writes)

    def test_current_draft_hint_still_avoids_a_second_model_turn(self):
        disposition.proposals.prepare('5123456',self.api.context('5123456',include_delivery=False),'current-rules')
        disposition.proposals.attach('5123456',{'fields':self.proposed,'reason':'Synthetic current hint.'},'current-rules')
        self.assertEqual(self.recommend_revision('current-rules',self.no_model)['fields'],self.proposed)

    def test_an_old_or_unversioned_hint_cannot_attach_to_a_new_source_binding(self):
        disposition.proposals.prepare('5123456',self.api.context('5123456',include_delivery=False),'rules-after')
        for revision in ('rules-before',''):
            self.assertFalse(disposition.proposals.attach('5123456',{'fields':self.proposed,'reason':'Synthetic.'},revision))
        self.assertIsNone(disposition.proposals.get('5123456',self.payload['stamp'],10,'rules-after'))

    def test_a_source_change_during_generation_rejects_the_result_without_remembering_it(self):
        revision=['rules-before']
        def run(prompt):
            result=self.propose_model(prompt)
            revision[0]='rules-after'
            return result
        with self.assertRaisesRegex(ReviewUnavailable,'guidance changed'):
            self.recommend_revision('rules-before',run,lambda:revision[0])
        key=disposition.suggestion_key('5123456',self.payload,{},'rules-before')
        self.assertIsNone(disposition.proposals.recall('5123456',key))
        self.assertFalse(self.api.writes)

    def test_a_source_change_during_cached_read_is_also_rejected(self):
        self.recommend_revision('rules-before')
        with self.assertRaisesRegex(ReviewUnavailable,'guidance changed'):
            self.recommend_revision('rules-before',self.no_model,lambda:'rules-after')

    def test_source_invalidation_still_preserves_explicit_selections(self):
        self.recommend_revision('rules-before')
        self.payload['current_fields']={'101':'seller'}
        self.proposed={'101':'agent','102':'resolved'}
        with self.assertRaisesRegex(ReviewUnavailable,'existing choice'):
            self.recommend_revision('rules-after')
        self.assertFalse(self.api.writes)

    def test_a_changed_draft_or_selection_is_a_new_question(self):
        self.recommend()
        self.payload['customer_reply']='Synthetic revised reply.'
        self.recommend()
        self.assertEqual(len(self.prompts),2,'A revised draft is a different question')
        self.payload['current_fields']={'101':'agent'}
        self.recommend()
        self.assertEqual(len(self.prompts),3,'A changed operator selection is a different question')

    def test_a_new_ticket_stamp_is_a_new_question(self):
        self.recommend()
        self.api.ticket['updated_at']='2026-11-03T16:00:00Z'
        self.payload['stamp']=self.api.ticket['updated_at']
        self.assertEqual(self.recommend()['fields'],self.proposed)
        self.assertEqual(len(self.prompts),2,'A ticket that changed after the last answer is asked again')

    def test_an_empty_suggestion_is_not_reused(self):
        self.proposed={}
        self.assertEqual(self.recommend()['fields'],{})
        self.assertEqual(self.recommend()['fields'],{})
        self.assertEqual(len(self.prompts),2,'Asking again after nothing was selected is a new attempt, not a repeat')

    def test_a_remembered_answer_never_leaks_across_tickets_or_drafts(self):
        self.recommend()
        self.assertIsNone(disposition.proposals.recall('9999999','irrelevant-key'),
            'A remembered chain is bound to its own ticket and question')
        self.assertIsNotNone(disposition.proposals.recall('5123456',
            disposition.suggestion_key('5123456',self.payload,self.payload['current_fields'])))

    def test_both_paths_keep_a_supported_fallback_without_inventing_a_dependent_choice(self):
        self.api.schema['fields'][1]['options'].append({'value':'synthetic_misc','name':'General/Misc/Other'})
        self.api.schema['fields'].append(field(104,'General disposition',[('synthetic_junk','Spam/Junk')]))
        self.api.schema['conditions'].append({'parent_field_id':101,'value':'synthetic_misc',
            'child_fields':[{'id':104,'is_required':True,'required_on_statuses':{'type':'ALL_STATUSES'}}]})
        self.proposed={'101':'synthetic_misc'}
        reason='Contact category unknown; no supported dependent category.'
        for draft_time in (False, True):
            with self.subTest(draft_time=draft_time):
                disposition.proposals.items={}
                if draft_time:
                    self.assertTrue(self.draft_time({'fields':self.proposed,'reason':reason}))
                result=self.recommend()
                self.assertEqual(result['fields'],{'101':'synthetic_misc'})
                self.assertNotIn('Point of Contact is still required',result['reason'])
                self.assertNotIn('104',result['fields'],'No-reply does not invent a spam category')
                self.assertFalse(self.api.writes)

    def test_answer_then_closing_thanks_chain_keeps_prior_reply_evidence_and_both_choices(self):
        self.api.schema['fields'][1]['options'].append({'value':'synthetic_misc','name':'General/Misc/Other'})
        self.api.schema['fields'].append(field(104,'General disposition',[('synthetic_junk','Spam/Junk')]))
        self.api.schema['conditions'].append({'parent_field_id':101,'value':'synthetic_misc',
            'child_fields':[{'id':104,'is_required':True,'required_on_statuses':{'type':'ALL_STATUSES'}}]})
        self.proposed={'101':'synthetic_misc','104':'synthetic_junk'}
        comments=[{'id':32,'public':True,'author_id':43,'body':'Thank you!'},
            {'id':31,'public':True,'author_id':42,'body':'Synthetic answer to the original request.'}]
        with patch.object(self.api,'_request',return_value={'comments':comments}):
            result=disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
        packet=json.loads(self.prompts[-1].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
        self.assertEqual([row['id'] for row in packet['recent_conversation']],[31,32],
            'The owner needs the prior answer, not the latest thanks in isolation')
        self.assertFalse(packet['recent_conversation'][0]['requester'])
        self.assertTrue(packet['recent_conversation'][1]['requester'])
        self.assertEqual(result['fields'],self.proposed)
        disposition.proposals.items={}
        self.assertTrue(self.draft_time({'fields':self.proposed,'reason':'Prior answer followed by closing thanks only.'}))
        result=disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
        self.assertEqual(result['fields'],self.proposed)
        self.assertFalse(self.api.writes)

    def test_both_paths_preserve_role_specific_assessment_photo_branches(self):
        # Transport QA only: the owning source, not Router code, chooses a role
        # and topic. Synthetic proposals must survive without a hardcoded map.
        self.api.schema['fields'][2]['options'].append({'value':'synthetic_agent_assessment','name':'Assessment'})
        self.api.schema['fields'][3]['options'].append({'value':'synthetic_seller_assessment','name':'Assessment'})
        for role,child in (('agent','102'),('seller','103')):
            expected={'101':role,child:f'synthetic_{role}_assessment'}
            self.proposed=expected
            for draft_time in (False,True):
                with self.subTest(role=role,draft_time=draft_time):
                    disposition.proposals.items={}
                    before=copy.deepcopy(self.api.ticket)
                    if draft_time:
                        self.assertTrue(self.draft_time({'fields':expected,'reason':'Synthetic assessment-photo issue.'}))
                        result=disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
                    else:
                        comments=[{'id':30,'public':True,'author_id':43,
                            'body':f'I am the {role}. The photo upload cannot be submitted from the form.'}]
                        with patch.object(self.api,'_request',return_value={'comments':comments}):
                            result=disposition.recommend('5123456',self.payload,self.propose_model,lambda:self.api)
                        packet=json.loads(self.prompts[-1].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
                        self.assertIn(f'I am the {role}',packet['requester_messages'][0]['body'])
                    self.assertEqual(result['fields'],expected)
                    self.assertEqual(self.api.ticket,before)
                    self.assertFalse(self.api.writes)

    def test_rental_scam_security_branch_survives_both_paths_without_a_router_classifier(self):
        # Transport QA only, not semantic-model QA. Values/IDs deliberately
        # differ from production; selection criteria stay in the source owner.
        self.api.schema['fields'][1]['options'].append({'value':'synthetic_security','name':'Securitas'})
        self.api.schema['fields'].append(field(109,'Securitas Disposition',[
            ('synthetic_scam','Feedback/Issues > Rental Scam'),
            ('synthetic_move_in','Feedback/Issues > Rental Scam - Move In')]))
        self.api.schema['conditions'].append({'parent_field_id':101,'value':'synthetic_security',
            'child_fields':[{'id':109,'is_required':True,'required_on_statuses':{'type':'ALL_STATUSES'}}]})
        self.payload.update(customer_reply='Synthetic scam-protocol draft.',
            internal_note='Suspected rental scam reported by a prospective renter.')
        for option in ('synthetic_scam','synthetic_move_in'):
            expected={'101':'synthetic_security','109':option}
            self.proposed=expected
            for draft_time in (False,True):
                with self.subTest(option=option,draft_time=draft_time):
                    disposition.proposals.items={}
                    before=copy.deepcopy(self.api.ticket)
                    if draft_time:
                        self.assertTrue(self.draft_time({'fields':expected,'reason':'Synthetic rental-scam route.'}))
                        result=disposition.recommend('5123456',self.payload,self.no_model,lambda:self.api)
                    else:
                        result=self.recommend()
                        packet=json.loads(self.prompts[-1].split('Live Zendesk catalog and ticket evidence (JSON):\n')[1])
                        security=next(row for row in packet['point_of_contact']['options'] if row['value']=='synthetic_security')
                        self.assertEqual(security['dependent_fields'],[{'field_id':'109','title':'Securitas Disposition'}])
                        self.assertEqual(packet['internal_note_draft'],self.payload['internal_note'])
                    self.assertEqual(result['fields'],expected)
                    self.assertEqual(self.api.ticket,before)
                    self.assertFalse(self.api.writes)
        # An explicit incompatible choice is never silently replaced/hidden.
        disposition.proposals.items={}
        self.payload['current_fields']={'101':'seller'}
        with self.assertRaises(ReviewUnavailable):self.recommend()

    def test_the_live_prompt_defers_selection_to_the_same_owner_as_draft_time(self):
        self.recommend()
        prompt=self.prompts[0]
        self.assertIn('point_of_contact map',prompt)
        self.assertIn('AGENTS.md → Disposition selection',prompt)
        self.assertNotIn('A usable chain is exactly one',prompt,
            'The transport must not tell the model to discard a supported contact when a child is uncertain')


if __name__=='__main__':unittest.main()
