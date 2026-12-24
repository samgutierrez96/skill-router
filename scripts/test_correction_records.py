"""Synthetic retained-record correction bridge. No live connector or model."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

import correction_evidence as evidence
import correction_records as records
import hosted_opshub
import note_receipts
import server
import test_notes_corrections as fixtures

PROPERTY = 'https://opshub.apps.opendoor.com/property/synthetic-property'
SOURCE = '/synthetic/owner/references/assessment-schedule.md'
SCOPE = {'selected_draft': fixtures.OLD.replace('Follow Up Link: N/A', 'Follow Up Link: ' + PROPERTY),
         'operator_correction': 'Edit the note. I scheduled an IWT.'}
QUESTION = 'The appointment read is unavailable. What date and time was confirmed for the in-home walkthrough?'


def request(name, args):
    return {'status': 'finished', 'result': json.dumps({'draft_read_request': {'tool': name, 'arguments': args}})}


def operation(name, **variables):
    return request('opshub.call_operation', {'operation_name': name, 'variables': variables})


class RecordTests(unittest.TestCase):
    def test_official_readiness_and_scoped_assessment_timing_without_a_model_or_customer(self):
        client = records.RecordReadClient()
        self.addCleanup(client.close)
        calls = []
        def rpc(method, params, **kwargs):
            if method == 'thread/start':
                self.assertTrue(params['ephemeral'])
                self.assertEqual(params['sandbox'],'read-only')
                return {'thread':{'id':'fixture'}}
            if method == 'mcpServerStatus/list':
                return {'data':[dict(name='opendoor-opshub',runtimeStatus='connected',
                                     tools={'opshub_execute_action':{}})]}
            self.assertEqual(method,'mcpServer/tool/call')
            self.assertEqual(params['tool'],'opshub_execute_action')
            action = params['arguments']['id']
            calls.append(action)
            if action == 'search-acq-tasks':
                filters = params['arguments']['variables']['searchFilters']
                self.assertEqual(filters,[{'sources':[{'type':'OFFER','id':'current-offer'}],
                    'sorting':{'primarySortingRule':{'field':'RESOLUTION_SLA','direction':'ASCENDING'}}}])
            data = {
                'list-flips-for-address':{'property':{'id':'synthetic-property','flips':{
                    'nodes':[dict(id='wrong',hasQualifiedAcquisitionLead=False),
                             dict(id='correct',hasQualifiedAcquisitionLead=True)],
                    'pageInfo':{'hasNextPage':False}}}},
                'get-acq-offer-by-flip-token':{'sellDirect':{'getLead':{'lead':{
                    'latestOffer':{'id':'current-offer'},'token':'[redacted]'}}}},
                'search-acq-tasks':{'tasksV1':{'search':{'tasks':[
                    {'id':'scheduled-task','handoff':{'id':'handoff'},
                     'sources':[{'type':'OFFER','id':'current-offer'}]},
                    {'id':'not-a-handoff','sources':[{'type':'OFFER','id':'current-offer'}]}],
                    'paginationResponse':{'hasNextPage':False}}}},
                'get-assessment-steps':{'odProtosAbraV0ServicesAssessment':{'assessmentSteps':{'steps':[
                    {'taskId':'scheduled-task','handoffId':'handoff','showamiHandoff':{'status':'PENDING'}}]}}},
                'get-task-handoff-and-timing':{'tasksV1':{'getTask':{'task':{'id':'scheduled-task',
                    'status':'PENDING','taskTiming':{'scheduledStart':'2026-12-02T18:00:00Z'}}}}}
            }[action]
            value = dict(tool=params['tool'],environment='production',data=data)
            return {'content':[{'type':'text','text':json.dumps(value)}]}
        reads=[]
        def get(name, **variables):
            reads.append(records.read('opshub.call_operation',dict(operation_name=name,variables=variables),
                                      scope=SCOPE,evidence=reads,reader=client.call))
        # Leave the real readiness method in place, including its required keyword arguments.
        with patch.object(hosted_opshub.shutil,'which',return_value='fixture'), \
             patch.object(hosted_opshub.app_server.AppServer,'ensure_started',return_value=True), \
             patch.object(hosted_opshub.app_server.AppServer,'call',side_effect=rpc):
            get('ListFlipsForAddress',addressId='synthetic-property')
            with self.assertRaises(ValueError):
                get('GetAssessmentSteps',flipToken='wrong')
            get('GetAcqOfferByFlipToken',flipToken='correct')
            with self.assertRaises(ValueError):
                get('SearchAcqTasks',offerId='other-offer')
            get('SearchAcqTasks',offerId='current-offer')
            for task in ('handoff','another-task','not-a-handoff'):
                with self.assertRaises(ValueError):
                    get('GetTaskHandoffAndTiming',taskId=task)
            get('GetTaskHandoffAndTiming',taskId='scheduled-task')
            get('GetAssessmentSteps',flipToken='correct')
        self.assertEqual(calls,['list-flips-for-address','get-acq-offer-by-flip-token',
            'search-acq-tasks','get-task-handoff-and-timing','get-assessment-steps'])
        self.assertIn('scheduledStart',json.dumps(reads[-2]))
        self.assertIn('showamiHandoff',json.dumps(reads[-1]))

    def test_closed_transport_rejects_mutations_and_extra_fields_before_connection(self):
        client = records.RecordReadClient()
        with patch.object(client, '_start') as start:
            for name, args in [('whoami', {}), ('call_operation', {'operation_name':'UpdateCustomerNote', 'variables':{}}),
                    ('call_operation', {'operation_name':'GetAssessmentSlots', 'variables':{'offerId':'offer','calendarType':'IPW'}}),
                    ('get_property', {'address_token':'property','full':True}),
                    ('get_customer_profile', {}), ('get_property', {'address_token':None}),
                    ('get_customer_profile', {'address_token':'one','customer_uuid':'two'})]:
                with self.subTest(name=name, args=args), self.assertRaises(ValueError):
                    client.call(name, args)
            start.assert_not_called()

    def test_read_identifiers_are_reachable_only_from_the_retained_property(self):
        reader = Mock(return_value={'property':{'flips':[{'token':'qualified-flip'}]}})
        first = records.read('opshub.get_property', {'address_token':'synthetic-property'},
            scope=SCOPE, evidence=[], reader=reader)
        second = records.read('opshub.call_operation', {'operation_name':'GetAcqOfferByFlipToken',
            'variables':{'flipToken':'qualified-flip'}}, scope=SCOPE, evidence=[first],
            reader=lambda *_: {'sellDirect':{'getLead':{'lead':{'latestOffer':{'id':'current-offer'}}}}})
        records.read('opshub.call_operation', {'operation_name':'GetAssessmentSlots',
            'variables':{'offerId':'current-offer'}}, scope=SCOPE, evidence=[first,second], reader=reader)
        for name, args in [('opshub.get_property', {'address_token':'another-property'}),
                ('opshub.call_operation', {'operation_name':'GetAssessmentSlots','variables':{'offerId':'qualified-flip'}}),
                ('opshub.get_customer_profile', {'customer_uuid':'unrelated-customer'})]:
            reader.reset_mock()
            with self.subTest(args=args), self.assertRaises(ValueError):
                records.read(name, args, scope=SCOPE, evidence=[first, second], reader=reader)
            reader.assert_not_called()
        with self.assertRaises(ValueError):
            records.read('opshub.get_property', {'address_token':'synthetic-property'},
                scope={'operator_correction':PROPERTY}, evidence=[], reader=reader)

    def test_source_and_record_requests_need_no_connected_slack_runtime(self):
        worker = Mock(side_effect=[request(evidence.SOURCE_TOOL, {'path':SOURCE}),
            request('opshub.get_property', {'address_token':'synthetic-property'}),
            operation('GetAssessmentHandoffTasks', flipToken='qualified-flip'),
            {'status':'finished','result':fixtures.NEW}])
        read = Mock(side_effect=[{'flips':[{'token':'qualified-flip'}]},
            {'customerFacing':{'tasks':{'tasks':[{'status':'OPEN','taskTiming':{
                'scheduledStart':'2026-12-09T10:30:00-07:00'}}]}}}])
        with patch.object(evidence, 'Client') as connected, patch.object(records.client, 'call', read):
            result = evidence.complete('Current owning instructions.', generate=worker, workspace='/synthetic',
                scope=SCOPE, sources={SOURCE:{'text':'Synthetic shared current-booking read procedure.'}})
        connected.assert_not_called()
        self.assertEqual(read.call_count,2)
        self.assertEqual(result['draft_evidence'], {'read_only':True,'reads':2,'kind':'record','status':'checked'})
        self.assertNotIn('observed_evidence',result)
        self.assertIn('scheduledStart',worker.call_args.args[0])

    def test_unavailable_read_keeps_actual_question_and_not_a_fake_link_requirement(self):
        worker=Mock(side_effect=[request('opshub.get_property',{'address_token':'synthetic-property'}),
            {'status':'finished','result':QUESTION}])
        with patch.object(records.client,'call',side_effect=records.ReviewUnavailable('private payload')):
            result=evidence.complete('Owner instructions.',generate=worker,workspace='/synthetic',scope=SCOPE)
        self.assertEqual(result['result'],QUESTION)
        self.assertEqual(result['draft_evidence']['status'],'unavailable')
        self.assertIn('record evidence',evidence.notice(result))
        self.assertNotIn('Supporting link',evidence.notice(result))
        self.assertNotIn('private payload',json.dumps(result))

    def test_no_new_lookups_and_unindexed_sources_never_connect(self):
        for scope, first in [({**SCOPE,'operator_correction':'Edit the note, no new lookups.'},
                request('opshub.get_property',{'address_token':'synthetic-property'})),
                (SCOPE,request(evidence.SOURCE_TOOL,{'path':'/unowned/secret.md'}))]:
            worker=Mock(side_effect=[first,{'status':'finished','result':QUESTION}])
            with patch.object(records.client,'call') as reader, patch.object(evidence,'Client') as connected:
                evidence.complete('Owner instructions.',generate=worker,workspace='/synthetic',scope=scope)
            reader.assert_not_called();connected.assert_not_called()


class CorrectionQuestionTests(unittest.TestCase):
    setUp=fixtures.CorrectionTests.setUp
    corrected=fixtures.CorrectionTests.corrected

    def test_pending_question_preserves_response_and_original_note_without_posting(self):
        before=copy.deepcopy(server._chat_history.items['before'])
        result=self.corrected(query='Fix the note. I scheduled an IWT.',text=QUESTION)
        self.assertEqual(result['status'],'partial')
        self.assertTrue(result['needs_input'])
        self.assertEqual(result['input_question'],QUESTION)
        self.assertEqual(result['result'],QUESTION)
        self.assertEqual(result['correction_response'],QUESTION)
        self.assertEqual(result['previous_draft_text'],fixtures.OLD)
        self.assertEqual(result['notes_chat']['call_id'],'call')
        self.assertTrue(result['notes_chat']['needs_input'])
        self.assertFalse(result['draft_edit_draft'])
        self.assertFalse(result['note_correction']['posted'])
        self.assertEqual(server._chat_history.items['before'],before)
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])
        self.assertEqual(self.planner_calls,[])
        self.assertEqual(self.gate.get('call')['state'],'unresolved')

    def test_marker_question_is_not_discarded_as_an_invalid_note(self):
        result=self.corrected(query='Fix the note.', text='ROUTER_INPUT: '+json.dumps({'question':QUESTION}))
        self.assertTrue(result['needs_input'])
        self.assertEqual(result['input_question'],QUESTION)

    def test_record_evidence_allows_exact_corrected_update_without_a_slack_link(self):
        revised=fixtures.OLD.replace('Directed caller to old.example.invalid.',
            'Scheduled the in-home walkthrough for December 9, 2026, at 10:30 AM MST.')
        receipt={**self.original_receipt,'body_sha256':note_receipts.body_hash(server.notes_corrections.body(revised))}
        with patch.object(evidence,'complete',return_value={'status':'finished','result':revised,
                'draft_evidence':{'read_only':True,'reads':2,'kind':'record','status':'checked'}}):
            result=self.corrected(text=revised,query='Fix the note. I scheduled an IWT.',posted_receipt=receipt)
        self.assertEqual(result['post_receipt'],receipt)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['opshub-post'])

    def test_answer_finishes_only_the_retained_edit_without_another_source_review(self):
        pending=self.corrected(query='Fix the note. I scheduled an IWT.',text=QUESTION)
        intent=pending['note_update_intent']
        self.assertEqual(intent['request_id'],'change')
        revised=fixtures.OLD.replace('Directed caller to old.example.invalid.',
            'Scheduled the in-home walkthrough for December 9, 2026, at 10:30 AM MST.')
        receipt={**self.original_receipt,'body_sha256':note_receipts.body_hash(server.notes_corrections.body(revised))}
        result=self.corrected(text=revised,query='December 9, 2026 at 10:30 AM MST.',
            request_id='slot-answer',posted_receipt=receipt)
        self.assertEqual(result['post_receipt'],receipt)
        self.assertEqual(result['note_action'],'updated')
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan','opshub-post'])
        self.assertEqual(self.planner_calls,[])
        self.assertEqual(result['notes_chat']['call_id'],'call')

    def test_draft_only_answer_cannot_reuse_prior_edit_authority(self):
        self.corrected(query='Fix the note. I scheduled an IWT.',text=QUESTION)
        result=self.corrected(query='December 9 at 10:30 AM MST. Draft only.',request_id='draft-answer')
        self.assertNotIn('post_receipt',result)
        self.assertNotIn('note_update_intent',result)
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])

    def test_changed_original_request_cannot_lend_edit_authority_to_an_answer(self):
        self.corrected(query='Fix the note. I scheduled an IWT.',text=QUESTION)
        server._chat_history.items['change']['query']='Changed original instruction.'
        result=self.corrected(query='December 9 at 10:30 AM MST.',request_id='stale-answer')
        self.assertNotIn('post_receipt',result)
        self.assertEqual([call.kwargs['mode'] for call in self.transport_calls],['correction-plan'])

    def test_failed_draft_keeps_original_diagnostic_response(self):
        result=self.corrected(query='Fix the note.',text='Unsupported draft response.')
        self.assertEqual(result['status'],'contract_error')
        self.assertEqual(result['correction_response'],'Unsupported draft response.')
        self.assertEqual(result['result'],fixtures.OLD)
        self.assertIn('format',result['note_correction']['message'])


if __name__=='__main__':unittest.main()
