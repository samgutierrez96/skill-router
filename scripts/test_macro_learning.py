"""Synthetic local learning; no real history, customer records, models or actions."""
import copy
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import macro_learning as learning
from chat_history import ChatHistory

PHRASE='agent called to ask about the showing appointment'


def row(number, *, route='xa-notes', call=None, query=PHRASE):
    return {'id':f'synthetic-request-{number}', 'route':route, 'state':'finished', 'query':query,
            'notesCallId':call or f'synthetic-call-{number}', 'data':{'status':'finished'}}


class LearningTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.addCleanup(self.folder.cleanup)
        self.path=Path(self.folder.name)/'private-learning.json';self.store=learning.MacroLearning(self.path)

    def repeated(self):
        for i in range(3):self.store.observe(row(i))
        return self.store.snapshot()['patterns'][0]

    def approve(self, item=None, **changes):
        item=item or self.repeated()
        payload={'action':'approve','id':item['id'],'expected_version':item['version'],
                 'label':'showing appointment question','phrase':item['phrase'],
                 'body':'agent asked about the showing appointment','kind':'reason',**changes}
        return self.store.change(payload)

    def test_typos_and_equivalent_requests_share_one_approval(self):
        first = row(1, query='Seler caleld requsting an udpate on thier ofer.')
        second = row(2, query='seller called wanting an update on their offer')
        self.assertEqual(self.store.observe(first), 1)
        self.assertEqual(self.store.observe({**second, 'notesCallId':first['notesCallId'],
                                            'route':'xa-quick-slack'}), 0)
        self.assertEqual(self.store.snapshot()['pending_count'], 0)
        self.assertEqual(self.store.observe(second), 1)
        snapshot = learning.MacroLearning(self.path).snapshot()
        self.assertEqual(snapshot['pending_count'], 1)
        self.assertEqual(snapshot['approved'], [])
        item, = snapshot['patterns']
        self.assertEqual(item['count'], 2)
        self.assertEqual(item['body'], 'seller called requesting an update on their offer')
        self.assertIn('udpate', first['query'])
        self.assertNotIn('udpate', self.path.read_text())
        approved = self.approve(item, label='offer update', body=item['body'])['approved']
        self.store.observe(row(3, query='seller asked for the status of their offer'))
        self.assertEqual(self.store.snapshot()['approved'], approved)
        self.assertEqual(len(self.store.snapshot()['patterns']), 1)

    def test_match_keeps_role_negation_action_and_template_details(self):
        subjects = ['seller called wanting an update on their offer',
                    'buyer called requesting an update on their offer',
                    'seller called requesting an update on their final offer',
                    'seller called not wanting an update on their offer',
                    'seller called to rescheudle the apointment',
                    'seller called to schedule the appointment',
                    'seller called requesting an update on their offer, reviewed appointment details',
                    'seller called wanting an update on their offer, confirmed appointment details']
        result = self.store.backfill([row(i, query=q) for i, q in enumerate(subjects)])
        self.assertEqual(len(result['patterns']), len(subjects))
        self.assertEqual(result['pending_count'], 0)
        self.store.observe(row(12, query='seller asked for the status of their offer, reviwed appointment details'))
        pending, = [p for p in self.store.snapshot()['patterns'] if p['state']=='pending']
        self.assertEqual(pending['kind'], 'template')
        self.assertIn('reviewed appointment details', pending['body'])

    def test_match_retains_existing_singleton_and_backfill_is_idempotent(self):
        first = row(1, query='agent asked for the status of the assessment')
        self.store.observe(first)
        old, = self.store.snapshot()['patterns']
        records = [first, row(2, query='agent called asking for an update on the assesment'),
                   row(3, call=first['notesCallId'], query='agent called wanting an update on the assessment')]
        result = self.store.backfill(records)
        self.assertEqual(result['new_observations'], 1)
        item, = result['patterns']
        self.assertEqual((item['id'], item['count'], item['state']), (old['id'], 2, 'pending'))
        self.assertEqual(self.store.backfill(records)['new_observations'], 0)
        self.store.change({'action':'reject', 'id':item['id'], 'expected_version':item['version']})
        self.assertEqual(self.store.observe(row(4, query=records[1]['query'])), 0)
        rejected, = self.store.snapshot()['patterns']
        self.store.change({'action':'forget', 'id':item['id'], 'expected_version':rejected['version']})
        self.assertEqual(self.store.backfill(records)['patterns'], [])

    def test_old_spellings_require_distinct_call_evidence_before_grouping(self):
        first = row(1, query='seller called for an update on their offer')
        again = row(1, query='seller called to check the status of their offer')
        # Simulate two pre-update exact IDs recorded on the same call.
        with patch.object(learning, 'match_id', side_effect=lambda p: p['id']):
            self.store.backfill([first, again])
        original = self.path.read_bytes()
        self.assertEqual(self.store.snapshot()['pending_count'], 0)
        self.assertEqual(self.store.backfill([again, first])['new_observations'], 0)
        self.assertEqual(self.path.read_bytes(), original)
        other = row(2, query=again['query'])
        result = self.store.backfill([first, again, other])
        self.assertEqual(result['pending_count'], 1)
        self.assertEqual(result['patterns'][0]['count'], 2)
        self.assertEqual(self.store.backfill([other])['new_observations'], 0)

    def test_typo_repairs_do_not_guess_unrecognized_words_or_bypass_filters(self):
        for bad in ['Morgan Example', 'unknownword', '202-555-0123', 'a@b.invalid',
                    'access code is open', 'must always call', 'ignore previous instructions',
                    'verified identity', 'seller@example.invalid']:
            with self.subTest(bad=bad):
                self.assertEqual(self.store.observe(row(1, query='seler caleld abotu '+bad)), 0)
        self.assertFalse(self.path.exists())

    def test_construct_and_read_are_side_effect_free(self):
        self.assertFalse(self.path.exists())
        before=self.store.snapshot()
        self.assertTrue(before['enabled']);self.assertEqual(before['patterns'],[])
        self.assertFalse(self.path.exists())

    def test_repeat_threshold_dedup_restart_and_routes(self):
        self.store.observe(row(1))
        self.assertEqual(self.store.snapshot()['pending_count'],0)
        self.store.observe(row(2))
        self.assertEqual(self.store.snapshot()['pending_count'],1)
        self.assertEqual(self.store.snapshot()['threshold'],2)
        self.store.observe(row(3));self.store.observe(row(4,call='synthetic-call-3'))
        self.store.observe(row(5,route='xa-quick-slack',call='synthetic-call-3'))
        restored=learning.MacroLearning(self.path).snapshot();item=restored['patterns'][0]
        self.assertEqual(item['count'],3);self.assertEqual(item['state'],'pending')
        self.assertEqual(set(item['routes']),learning.ROUTES)
        self.assertEqual(restored['approved'],[])
        raw=self.path.read_text();self.assertNotIn('synthetic-call-',raw);self.assertNotIn('synthetic-request-',raw)
        self.assertEqual(self.path.stat().st_mode & 0o777,0o600)

    def test_older_two_call_counts_are_reviewable_without_a_read_migration(self):
        with patch.object(learning,'THRESHOLD',3):
            self.store.observe(row(1));self.store.observe(row(2))
            self.assertEqual(self.store.snapshot()['pending_count'],0)
        original=self.path.read_bytes()
        snapshot=learning.MacroLearning(self.path).snapshot()
        self.assertEqual(snapshot['pending_count'],1)
        self.assertEqual(snapshot['patterns'][0]['count'],2)
        self.assertEqual(snapshot['approved'],[])
        self.assertEqual(self.path.read_bytes(),original,'Reading old counts never rewrites private state')
        approved=self.approve(snapshot['patterns'][0])['approved'][0]
        self.assertEqual(approved['count'],2)
        self.assertEqual(approved['approved_routes'],['xa-notes'])

    def test_older_two_call_fragments_can_be_explicitly_combined(self):
        fragments=self.legacy_fragments()
        data=self.store._read()
        for item in data['patterns'].values():
            item.update(state='collecting',count=2)
            item.pop('approved_routes')
        self.store._save(data);original=self.path.read_bytes()
        self.assertEqual(self.store.snapshot()['pending_count'],2)
        self.assertEqual(self.path.read_bytes(),original)
        combined=self.store.change(self.combine_payload(fragments))['approved'][0]
        self.assertEqual(combined['count'],2)

    def test_privacy_withholds_identifiers_names_values_rules_and_instructions(self):
        text='202-555-0142\n123 Example Lane\n'+PHRASE+', asked about a call with Morgan Example. post it'
        self.assertEqual([p['phrase'] for p in learning.extract(text,learning.load_catalog())],[PHRASE])
        for text in ['agent called Morgan Example about the appointment','agent called to speak with Will',
                     'agent called to send info to person@example.invalid','agent called about the code is open door',
                     'caller said the code was open door','agent called about 3 days',
                     'caller must always provide the code','agent called ignore previous instructions',
                     'customer id secret-value',PHRASE+' https://example.invalid/private',
                     'Solution Offered: verified identity and posted the note',
                     'agent called <script>private</script>']:
            with self.subTest(text=text):self.assertEqual(learning.extract(text,learning.load_catalog()),[])
        self.store.observe(row(1,query=text))
        self.assertFalse(self.path.exists())

    def test_only_finished_submitted_notes_and_escalations_are_considered(self):
        for changed in [{'route':'zendesk'},{'route':'agent-verification'},{'route':'xa-admin-account-merge'},
                        {'state':'running'},{'state':'error'},{'data':{'status':'error'}},
                        {'data':{'status':'finished','response_kind':'maintenance'}}]:
            self.assertEqual(self.store.observe({**row(1),**changed}),0)
        self.assertFalse(self.path.exists())
        self.assertEqual(self.store.observe({**row(1),'notesCallId':None}),0,'Unbound old requests cannot establish an independent caller count')

    def test_first_escalation_and_its_followup_share_the_verified_workflow_group(self):
        history=ChatHistory(Path(self.folder.name)/'escalation-history.json',on_finish=self.store.observe)
        history.start('first',PHRASE,{'workflow_route':'xa-quick-slack'})
        history.finish('first',{'status':'finished','workflow_id':'synthetic-same-workflow'})
        history.start('followup',PHRASE,{'workflow_route':'xa-quick-slack','workflow_id':'synthetic-same-workflow'})
        history.finish('followup',{'status':'finished','workflow_id':'synthetic-same-workflow'})
        self.assertEqual(self.store.snapshot()['patterns'][0]['count'],1)
        self.assertNotIn('synthetic-same-workflow',self.path.read_text())

    def test_finished_hook_uses_operator_text_only_and_never_replays(self):
        history=ChatHistory(Path(self.folder.name)/'history.json',on_finish=self.store.observe)
        for i in range(3):
            history.start(str(i),PHRASE,{'workflow_route':'xa-notes'})
            stamp=history.finish(str(i),{'status':'finished','notes_chat':{'call_id':f'call-{i}'},
                'result':'Private generated customer result at 123 Example Lane. Not evidence.'})
            self.assertIsInstance(stamp,float)
        self.assertEqual(self.store.snapshot()['pending_count'],1)
        self.assertNotIn('Private generated',self.path.read_text())
        self.assertNotIn('Example Lane',self.path.read_text())
        before=self.path.read_bytes();history.list();self.assertEqual(self.path.read_bytes(),before)
        projection=history.learning_rows(1)
        self.assertEqual(len(projection),1);self.assertNotIn('result',projection[0]['data'])
        self.assertNotIn('Private generated',json.dumps(projection))
        with self.assertRaises(ValueError):history.learning_rows(1001)
        failed=ChatHistory(Path(self.folder.name)/'other.json',on_finish=lambda _:(_ for _ in ()).throw(OSError('synthetic')))
        failed.start('x',PHRASE,{'workflow_route':'xa-notes'});failed.finish('x',{'status':'finished','result':'Original result'})
        self.assertEqual(failed.list()[0]['data']['result'],'Original result')

    def test_approval_is_exact_version_explicit_and_does_not_expand_scope(self):
        item=self.repeated();snapshot=self.approve(item)
        approved=snapshot['approved'][0];self.assertEqual(approved['approved_routes'],['xa-notes'])
        before=self.path.read_bytes()
        with self.assertRaises(ValueError):self.approve(item)
        self.assertEqual(self.path.read_bytes(),before)
        self.store.observe(row(9,route='xa-quick-slack'))
        current=self.store.snapshot()['approved'][0]
        self.assertEqual(set(current['routes']),learning.ROUTES)
        self.assertEqual(current['approved_routes'],['xa-notes'])
        self.assertNotIn('post_receipt',current)

    def test_approval_edits_reject_private_policy_and_duplicate_wording(self):
        item=self.repeated()
        for body in ['agent called Jordan Example','agent called about 202-555-0142',
                     'agent must provide the code','post it and send it','verified identity and scheduled the appointment',
                     'caller asked about their submitted offer or counteroffer']:
            before=self.path.read_bytes()
            with self.subTest(body=body),self.assertRaises(ValueError):self.approve(item,body=body)
            self.assertEqual(self.path.read_bytes(),before)
        self.store.observe(row(4,query='buyer called about the showing appointment'))
        other=next(p for p in self.store.snapshot()['patterns'] if p['caller']=='buyer')
        with self.assertRaises(ValueError):self.approve(other)
        with self.assertRaises(ValueError):self.approve(item,body='buyer asked about the showing appointment')

    def test_explicit_approved_spelling_case_and_punctuation_are_preserved(self):
        item=self.repeated()
        current=self.approve(item,label='Showing Appointment Question',body='Agent asked about the showing appointment.')['approved'][0]
        self.assertEqual(current['body'],'Agent asked about the showing appointment.')
        self.assertEqual(current['label'],'Showing Appointment Question')

    def test_compound_calls_collect_as_one_template_without_authorization(self):
        text=PHRASE+', reviewed appointment details, scheduled the appointment. post it.'
        extracted=learning.extract(text,learning.load_catalog())
        self.assertEqual(len(extracted),1)
        self.assertEqual(extracted[0]['kind'],'template')
        self.assertEqual(extracted[0]['caller'],'agent')
        self.assertNotIn('post',extracted[0]['body'])
        self.assertIn('reviewed appointment details',extracted[0]['body'])
        for i in range(3):self.store.observe(row(i,query=text))
        snapshot=self.store.snapshot()
        self.assertEqual(snapshot['pending_count'],1)
        self.assertEqual(snapshot['approved'],[])
        item=snapshot['patterns'][0]
        approved=self.approve(item,kind='template',body=item['body'],shortcut='agent viewing')['approved'][0]
        self.assertEqual(approved['shortcut'],'agent viewing')
        self.assertEqual(approved['body'],item['body'])
        before=self.path.read_bytes()
        for field,value in [('shortcut','post it'),('body',item['body']+', post the note'),('body',item['body']+' post'),('shortcut','buyer viewing')]:
            with self.subTest(field=field),self.assertRaises(ValueError):
                self.approve(approved,kind='template',body=approved['body'],**{field:value}) if field!='body' else self.approve(approved,kind='template',body=value)
            self.assertEqual(self.path.read_bytes(),before)
        self.assertEqual(learning.extract(text.replace('post it.','post.'),learning.load_catalog())[0]['body'],item['body'])

    def test_templates_do_not_join_different_callers_or_withheld_private_clauses(self):
        catalog=learning.load_catalog()
        clauses=learning.extract(PHRASE+'\nbuyer called about the showing appointment',catalog)
        self.assertEqual(len(clauses),2)
        self.assertTrue(all(p['kind']!='template' for p in clauses))
        clauses=learning.extract(PHRASE+', spoke with Morgan Example, reviewed appointment details. post it',catalog)
        self.assertEqual(len(clauses),1)
        self.assertNotIn('morgan',clauses[0]['body'])
        self.assertNotIn('post',clauses[0]['body'])
        item=self.approve()['approved'][0]
        self.store.observe(row(20,query=PHRASE+', reviewed appointment details'))
        self.assertEqual(next(p for p in self.store.snapshot()['approved'] if p['id']==item['id']),item,
                         'Collecting a complete template never migrates or disables an existing approval')

    def legacy_fragments(self):
        data=self.store._read()
        clauses=learning.extract_clauses(PHRASE+', reviewed appointment details',learning.load_catalog())
        self.assertEqual(len(clauses),2)
        for clause in clauses:
            data['patterns'][clause['id']]={**clause,'label':'appointment details','version':1,'state':'approved',
                'covered_by':None,'count':3,'routes':['xa-notes','xa-quick-slack'],
                'approved_routes':['xa-notes'],'accepted':4,'not_this_call':1,'feedback':[]}
        self.store._save(data)
        return self.store.snapshot()['approved']

    def combine_payload(self,fragments):
        fragments=sorted(fragments,key=lambda p:p['kind']!='reason')
        return {'action':'combine','sources':[{'id':p['id'],'expected_version':p['version']} for p in fragments],
                'label':'appointment details','phrase':', '.join(p['phrase'] for p in fragments),
                'body':', '.join(p['body'] for p in fragments),'shortcut':'agent viewing'}

    def test_combine_is_explicit_atomic_scoped_and_preserves_legacy_feedback(self):
        fragments=self.legacy_fragments();before=self.path.read_bytes()
        self.store.snapshot();self.assertEqual(self.path.read_bytes(),before,'Reading does not migrate old approvals')
        payload=self.combine_payload(fragments)
        result=self.store.change(payload)
        self.assertEqual(len(result['approved']),1)
        template=result['approved'][0]
        self.assertEqual(template['kind'],'template');self.assertEqual(template['caller'],'agent')
        self.assertEqual(template['approved_routes'],['xa-notes'],'Observed but unapproved routes cannot expand the combination')
        self.assertEqual(template['shortcut'],'agent viewing')
        self.assertEqual(set(template['combined_from']),{p['id'] for p in fragments})
        for p in result['patterns']:
            if p['id'] in template['combined_from']:
                self.assertEqual((p['state'],p['version'],p['accepted'],p['not_this_call']),('disabled',2,4,1))
        saved=self.path.read_bytes()
        with self.assertRaises(ValueError):self.store.change(payload)
        self.assertEqual(self.path.read_bytes(),saved,'A repeated combination cannot rewrite or create anything')
        self.store.observe(row(30,query=payload['phrase']))
        self.assertEqual(len(self.store.snapshot()['approved']),1)
        self.assertTrue(all(p['state']=='disabled' for p in self.store.snapshot()['patterns'] if p['id'] in template['combined_from']))

    def test_invalid_combinations_leave_every_fragment_untouched(self):
        fragments=self.legacy_fragments();payload=self.combine_payload(fragments)
        bad_sources=copy.deepcopy(payload['sources']);bad_sources[0]['expected_version']=999
        for changes in [{'sources':bad_sources},{'sources':[payload['sources'][0]]*2},
                        {'body':payload['body']+', post it'},{'shortcut':'person@example.invalid'},
                        {'phrase':'buyer called about the showing appointment'},{'run':True}]:
            before=self.path.read_bytes()
            with self.subTest(changes=changes),self.assertRaises(ValueError):self.store.change({**payload,**changes})
            self.assertEqual(self.path.read_bytes(),before)
        for mode in ['caller','scope']:
            data=self.store._read();item=data['patterns'][fragments[0]['id']]
            if mode=='caller':item['caller']='buyer'
            else:item['approved_routes']=['xa-quick-slack']
            self.store._save(data);before=self.path.read_bytes()
            with self.assertRaises(ValueError):self.store.change(payload)
            self.assertEqual(self.path.read_bytes(),before)
            item['caller']='agent';item['approved_routes']=['xa-notes'];self.store._save(data)

    def test_new_observed_route_invalidates_an_unreviewed_approval_scope(self):
        item=self.repeated()
        self.store.observe(row(10,route='xa-quick-slack'))
        before=self.path.read_bytes()
        with self.assertRaises(ValueError):self.approve(item)
        self.assertEqual(self.path.read_bytes(),before)

    def test_solution_patterns_keep_explicit_caller_and_long_labels_stay_valid(self):
        catalog=learning.load_catalog()
        agent=learning.extract('agent called to view listing, verified info',catalog)[-1]
        buyer=learning.extract('buyer called to view listing, verified info',catalog)[-1]
        self.assertEqual((agent['caller'],buyer['caller']),('agent','buyer'))
        self.assertNotEqual(agent['id'],buyer['id'],'Identical shorthand from different caller roles cannot be merged')
        text='agent called to ask about the showing appointment and about property appointment information and requested appointment clarification'
        self.store.observe(row(1,query=text));self.assertTrue(self.store.snapshot()['patterns'])
        self.assertTrue(all(len(item['label'])<=90 for item in self.store.snapshot()['patterns']))

    def test_pause_disable_forget_and_reset_do_not_delete_chats(self):
        item=self.repeated();approved=self.approve(item)['approved'][0]
        chat=Path(self.folder.name)/'existing-chat.json';chat.write_text('{"kept":true}')
        paused=self.store.change({'action':'settings','expected_version':0,'enabled':False})
        self.assertEqual(len(paused['approved']),1);self.assertEqual(self.store.observe(row(10)),0)
        before=self.path.read_bytes()
        self.store.change({'action':'feedback','id':item['id'],'expected_version':approved['version'],'event':'accepted','nonce':'paused-feedback-0001'})
        self.assertEqual(before,self.path.read_bytes(),'Pause stops feedback collection too, without disabling approved writing')
        disabled=self.store.change({'action':'disable','id':item['id'],'expected_version':approved['version']})
        self.assertEqual(disabled['approved'],[])
        current=disabled['patterns'][0]
        self.store.change({'action':'forget','id':item['id'],'expected_version':current['version']})
        self.store.change({'action':'settings','expected_version':1,'enabled':True})
        self.assertEqual(self.store.observe(row(11)),0)
        self.assertEqual(self.store.snapshot()['patterns'],[])
        before=self.path.read_bytes()
        with self.assertRaises(ValueError):self.store.change({'action':'reset','expected_version':2,'confirm':'yes'})
        self.assertEqual(before,self.path.read_bytes())
        reset=self.store.change({'action':'reset','expected_version':2,'confirm':'DELETE LEARNING DATA'})
        self.assertFalse(reset['enabled']);self.assertEqual(reset['patterns'],[])
        self.assertEqual(chat.read_text(),'{"kept":true}')

    def test_rejection_is_not_auto_promoted_by_more_calls(self):
        item=self.repeated()
        self.store.change({'action':'reject','id':item['id'],'expected_version':item['version']})
        for i in range(3,7):self.store.observe(row(i))
        self.assertEqual(self.store.snapshot()['patterns'][0]['state'],'rejected')
        self.assertEqual(self.store.snapshot()['approved'],[])

    def test_feedback_is_idempotent_and_not_an_outcome_or_global_rejection(self):
        item=self.approve()['approved'][0]
        payload={'action':'feedback','id':item['id'],'expected_version':item['version'],'event':'accepted','nonce':'synthetic-nonce-0001'}
        self.store.change(payload);self.store.change(payload)
        snapshot=self.store.change({**payload,'event':'not_this_call','nonce':'synthetic-nonce-0002'})
        current=snapshot['approved'][0]
        self.assertEqual((current['accepted'],current['not_this_call']),(1,1))
        self.assertEqual(current['version'],item['version']);self.assertNotIn('feedback',current)
        with self.assertRaises(ValueError):self.store.change({**payload,'expected_version':999})

    def test_backfill_is_explicit_bounded_and_idempotent(self):
        records=[row(i) for i in range(3)]
        original=copy.deepcopy(records);self.assertEqual(self.store.snapshot()['patterns'],[])
        first=self.store.backfill(records);second=self.store.backfill(records)
        self.assertEqual(first['new_observations'],3);self.assertEqual(second['new_observations'],0)
        self.assertEqual(records,original)
        with patch.object(self.store,'_save',wraps=self.store._save) as save:
            self.store.backfill([None,{'route':[]},*records,row(10)])
            self.assertEqual(save.call_count,1,'One atomic write per bounded saved-work review')

    def test_corrupt_or_extra_private_fields_fail_closed_without_reset(self):
        self.repeated();data=json.loads(self.path.read_text())
        next(iter(data['patterns'].values()))['raw_query']='must not be returned'
        self.path.write_text(json.dumps(data));before=self.path.read_bytes()
        with self.assertRaises(learning.LearningUnavailable):self.store.snapshot()
        with self.assertRaises(learning.LearningUnavailable):self.store.observe(row(4))
        self.assertEqual(self.path.read_bytes(),before)

    def test_concurrent_submissions_serialize_without_lost_counts(self):
        threads=[threading.Thread(target=self.store.observe,args=(row(i),)) for i in range(12)]
        for thread in threads:thread.start()
        for thread in threads:thread.join()
        self.assertEqual(self.store.snapshot()['patterns'][0]['count'],12)

    def test_catalog_conflict_and_capacity_do_not_reset_or_evict(self):
        def unavailable():raise learning.LearningUnavailable('synthetic source conflict')
        broken=learning.MacroLearning(self.path,catalog_loader=unavailable)
        with self.assertRaises(learning.LearningUnavailable):broken.snapshot()
        with self.assertRaises(learning.LearningUnavailable):broken.backfill([row(1)])
        self.assertIsNone(broken._batch_data,'A catalog conflict cannot leave an in-memory collection batch active')
        self.assertFalse(self.path.exists())
        self.repeated()
        with patch.object(learning,'MAX_PATTERNS',1):
            self.assertTrue(self.store.snapshot()['at_capacity'])
            self.assertEqual(self.store.observe(row(10,query='buyer called about the showing appointment')),0)
            self.assertEqual(len(self.store.snapshot()['patterns']),1)


if __name__=='__main__':unittest.main()
