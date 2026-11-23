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

    def test_existing_and_operator_selected_choices_are_preserved(self):
        self.api.ticket['custom_fields'][0]['value']='seller'
        with self.assertRaises(ReviewUnavailable):self.recommend()
        self.payload['current_fields']={'101':'agent'}
        self.assertEqual(self.recommend()['fields'],self.proposed,'Explicit operator selection overrides the persisted form value for a proposal only')
        self.assertEqual(self.api.ticket['custom_fields'][0]['value'],'seller')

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

    def test_the_live_prompt_requires_one_contact_with_its_dependent_disposition(self):
        self.recommend()
        prompt=self.prompts[0]
        self.assertIn('point_of_contact map',prompt)
        self.assertIn('never return a dependent disposition without its Point of Contact',prompt)


if __name__=='__main__':unittest.main()
