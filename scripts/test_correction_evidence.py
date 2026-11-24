"""Synthetic correction evidence; no live model, browser or customer actions."""
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import correction_evidence as evidence
import knowledge_research as knowledge
from test_knowledge_research import TOOLS, schema, STRING

PROPERTY = 'https://opshub.apps.opendoor.com/property/synthetic-property'
THREAD = 'https://example.slack.com/archives/CSYNTHETIC/p1794000000123456'
NOTE = ('```\nProperty Address: 123 Example Lane, Example City, TX 75001\n\n'
        'Reason for Call: Buyer called about access.\n\n'
        'Customer Concerns: Buyer could not get inside.\n\n'
        'Solution Offered: Remotely unlocked the door and provided the keypad code. Filed a home issue report.\n\n'
        'Follow Up Link: '+PROPERTY+'\n```')
LINKED = NOTE.replace('Follow Up Link: '+PROPERTY, 'Follow Up Link: '+PROPERTY+'\n\n'+THREAD)
SCOPE = {'selected_draft':NOTE, 'operator_correction':'Filed a home issue report; include the link.'}
REQUIRED = {'status':'finished','result':'{"draft_evidence_required":true}'}
REQUEST = {'tool':knowledge.PUBLIC_SEARCH,'arguments':{'keywords':['123 Example Lane','access']}}


def read_request(request=REQUEST):
    return {'status':'finished','result':json.dumps({'draft_read_request':request})}


class CorrectionEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.runtime = Mock(workspace='/synthetic/project')
        self.tools = {**TOOLS, 'slack.slack_search_public_and_private':schema({'keywords':{'type':'array','items':STRING}})}
        self.tools[evidence.CHANNEL]=schema({'channel_id':STRING,'oldest':STRING,'latest':STRING,
            'limit':{'type':'integer'},'response_format':STRING},('channel_id',))
        self.response = {'content':[{'type':'text','text':json.dumps({'url':THREAD,
            'text':'123 Example Lane access home issue report filed by the operator today.'})}]}
        def call(method, params, **kwargs):
            if method == 'thread/start':return {'thread':{'id':'isolated-correction-read'}}
            if method == 'mcpServerStatus/list':return {'data':[{'name':'codex_apps',
                'tools':{name:{'inputSchema':value} for name,value in self.tools.items()}}]}
            if method == 'mcpServer/tool/call':return self.response
            raise AssertionError('Unexpected runtime action: '+method)
        self.runtime.call.side_effect = call
        for target, value in [('AppServer',self.runtime)]:
            replacement = patch.object(knowledge.app_server,target,return_value=value)
            replacement.start();self.addCleanup(replacement.stop)
        binary = patch.object(knowledge.shutil,'which',return_value='/synthetic/codex')
        binary.start();self.addCleanup(binary.stop)

    def complete(self, replies, scope=SCOPE, **kwargs):
        worker = Mock(side_effect=replies)
        result = evidence.complete('Inventory-verified owning instructions and retained case. ',
            generate=worker,workspace='/synthetic/project',scope=scope,**kwargs)
        return result,worker

    def calls(self):
        return [call for call in self.runtime.call.call_args_list if call.args[0]=='mcpServer/tool/call']

    def test_text_edit_and_retained_link_reuse_have_no_connector_startup(self):
        for draft in (NOTE, LINKED):
            result,worker = self.complete([{'status':'finished','result':draft}],scope={'selected_draft':draft})
            self.assertEqual(result['result'],draft)
            self.assertEqual(worker.call_count,1)
        self.runtime.ensure_started.assert_not_called()

    def test_scoped_read_supplies_both_links_without_changing_property(self):
        progress = Mock()
        result,worker = self.complete([REQUIRED,read_request(),{'status':'finished','result':LINKED}],on_progress=progress)
        self.assertEqual(result['result'],LINKED)
        self.assertEqual(result['result'].count(PROPERTY),1)
        self.assertEqual(result['result'].count(THREAD),1)
        self.assertEqual(result['draft_evidence'],{'read_only':True,'reads':1,'status':'checked'})
        self.assertEqual(len(self.calls()),1)
        self.assertEqual(self.calls()[0].args[1]['tool'],knowledge.PUBLIC_SEARCH)
        self.assertIn(THREAD,worker.call_args.args[0])
        self.assertIn('Preserve existing valid links',worker.call_args.args[0])
        self.assertNotIn('slack.slack_send_message',worker.call_args.args[0])
        self.assertNotIn('slack.slack_search_public_and_private',worker.call_args.args[0])
        self.assertNotIn('observed_evidence',result,'Raw search content must not enter saved workflow state')
        self.runtime.close.assert_called_once()
        progress.assert_called_once()

    def test_equivalent_completed_work_uses_the_same_bridge_without_keyword_routing(self):
        for statement in ('I filed a home issue report.', 'I sent it through Slack.',
                'I posted an update.', 'I completed the ticket.', 'I replied to the thread.',
                'I submitted a TPM request.', 'I shared the inspection report.'):
            with self.subTest(statement=statement):
                self.runtime.call.reset_mock()
                result,_ = self.complete([REQUIRED,read_request(),{'status':'finished','result':LINKED}],
                    scope={**SCOPE,'operator_correction':statement})
                self.assertEqual(result['result'],LINKED)
                self.assertEqual(len(self.calls()),1)

    def test_source_example_link_is_not_this_cases_artifact(self):
        worker = Mock(return_value={'status':'finished','result':LINKED})
        result=evidence.complete('Owner policy/example source: '+THREAD,generate=worker,
            workspace='/synthetic/project',scope=SCOPE)
        self.assertEqual(result['status'],'error')
        self.runtime.ensure_started.assert_not_called()

    def test_old_search_hit_cannot_supply_a_new_search_scope(self):
        scope={'selected_draft':'No case identifier', 'retained_evidence':[{'answer':PROPERTY}]}
        self.assertEqual(evidence.scope_anchors(scope),set())

    def test_search_miss_can_use_one_bounded_declared_channel_read(self):
        channel={'tool':evidence.CHANNEL,'arguments':{'channel_id':'CSYNTHETIC',
            'oldest':'1794000000','latest':'1794001800','limit':50}}
        scope={**SCOPE,'allowed_evidence_channels':['CSYNTHETIC'],
            'lookup_window':{'oldest':'1794000000','latest':'1794001800'}}
        original=self.runtime.call.side_effect
        def call(method,params,**kwargs):
            if method=='mcpServer/tool/call' and params['tool']==knowledge.PUBLIC_SEARCH:
                return {'content':[{'type':'text','text':'One unrelated alert; no matching report.'}]}
            return original(method,params,**kwargs)
        self.runtime.call.side_effect=call
        result,_=self.complete([REQUIRED,read_request(),read_request(channel),
            {'status':'finished','result':LINKED}],scope=scope)
        self.assertEqual(result['result'],LINKED)
        self.assertEqual(result['draft_evidence']['reads'],2)
        self.assertEqual([c.args[1]['tool'] for c in self.calls()],[knowledge.PUBLIC_SEARCH,evidence.CHANNEL])

    def test_channel_read_rejects_unknown_channel_missing_case_and_wide_time_range(self):
        base={'tool':evidence.CHANNEL,'arguments':{'channel_id':'CSYNTHETIC',
            'oldest':'1794000000','latest':'1794001800','limit':50}}
        scope={**SCOPE,'allowed_evidence_channels':['CSYNTHETIC'],
            'lookup_window':{'oldest':'1794000000','latest':'1794001800'}}
        for changed in ({'channel_id':'CUNKNOWN'},{'oldest':'1793990000'},{'limit':51},{'cursor':'unbounded'}):
            with self.subTest(changed=changed):
                self.runtime.call.reset_mock()
                request={**base,'arguments':{**base['arguments'],**changed}}
                result,_=self.complete([REQUIRED,read_request(request),{'status':'finished','result':NOTE}],scope=scope)
                self.assertEqual(self.calls(),[])
                self.assertEqual(result['draft_evidence']['status'],'unavailable')
        self.assertEqual(evidence.owner_channels({'owner':'<!-- supporting-link-channel: CSYNTHETIC -->',
            'other':'Unrelated example https://example.slack.com/archives/COTHER/p123'}),['CSYNTHETIC'])

    def test_reported_missing_link_is_distinct_from_note_words_and_success(self):
        for text in ('Posted to OpsHub. The report link could not be verified.',
                     'Supporting link needed; note not posted.', 'Unable to find the ticket link.'):
            self.assertTrue(evidence.reported_link_gap(text))
        for text in (NOTE,'The report link was verified.','The report link is not missing.',
                     'The report link is not required.','```\nThe report link could not be verified.\n```'):
            self.assertFalse(evidence.reported_link_gap(text))

    def test_search_then_one_observed_thread_read_and_no_third_lookup(self):
        thread = {'tool':knowledge.THREAD,'arguments':{'channel_id':'CSYNTHETIC','message_ts':'1794000000.123456'}}
        result,_ = self.complete([REQUIRED,read_request(),read_request(thread),{'status':'finished','result':LINKED}])
        self.assertEqual(result['draft_evidence']['reads'],2)
        self.assertEqual(len(self.calls()),2)
        self.runtime.call.reset_mock()
        third = {'tool':knowledge.PUBLIC_SEARCH,'arguments':{'keywords':['123 Example Lane','refine']}}
        result,_ = self.complete([REQUIRED,read_request(),read_request(thread),read_request(third),
            {'status':'finished','result':NOTE+'\nReport link could not be verified.'}])
        self.assertEqual(len(self.calls()),2)
        self.assertEqual(result['draft_evidence']['status'],'unavailable')

    def test_broad_write_private_and_unobserved_reads_stop_before_dispatch(self):
        invalid = [
            {'tool':knowledge.PUBLIC_SEARCH,'arguments':{'keywords':['home issue report']}},
            {'tool':'slack.slack_send_message','arguments':{'text':'not authorized'}},
            {'tool':'slack.slack_search_public_and_private','arguments':{'keywords':['123 Example Lane']}},
            {'tool':knowledge.THREAD,'arguments':{'channel_id':'COTHER','message_ts':'1794000000.123456'}},
            {'tool':knowledge.DOCUMENT,'arguments':{'url':'https://docs.google.com/document/d/unobserved/edit'}},
            {'tool':knowledge.PUBLIC_SEARCH,'arguments':{'keywords':['123 Example Lane'],'limit':True}},
        ]
        for request in invalid:
            with self.subTest(request=request):
                self.runtime.call.reset_mock()
                result,_ = self.complete([REQUIRED,read_request(request),{'status':'finished','result':NOTE}])
                self.assertEqual(self.calls(),[])
                self.assertEqual(result['draft_evidence']['status'],'unavailable')

    def test_ambiguous_and_empty_evidence_do_not_invent_a_link(self):
        self.response = {'content':[{'type':'text','text':'No unique matching report found.'}]}
        result,_ = self.complete([REQUIRED,read_request(),{'status':'finished','result':NOTE+'\nNo unique report link was verified.'}])
        self.assertNotIn(THREAD,result['result'])
        self.assertEqual(result['draft_evidence']['status'],'not_found')
        self.assertIn('Supporting link was not verified',evidence.notice(result))
        result,_ = self.complete([REQUIRED,read_request(),{'status':'finished','result':LINKED}])
        self.assertEqual(result['status'],'error')
        self.assertNotIn('result',result)

    def test_access_failure_is_visible_sanitized_and_never_retried(self):
        self.response = {'isError':True,'content':[{'type':'text','text':'HTTP 403 private-secret-do-not-show'}]}
        result,worker = self.complete([REQUIRED,read_request(),{'status':'finished','result':NOTE+'\nReport link lookup requires access.'}])
        self.assertEqual(len(self.calls()),1)
        self.assertEqual(result['draft_evidence']['status'],'unavailable')
        self.assertIn('access',result['draft_evidence']['message'])
        self.assertNotIn('private-secret-do-not-show',json.dumps(result))
        self.assertNotIn('private-secret-do-not-show',worker.call_args.args[0])

    def test_duplicate_read_is_not_replayed(self):
        result,_ = self.complete([REQUIRED,read_request(),read_request(),{'status':'finished','result':LINKED}])
        self.assertEqual(len(self.calls()),1)
        self.assertIn('not repeated',result['draft_evidence']['message'])

    def test_cancel_before_start_and_between_reads_prevents_more_work(self):
        stop = threading.Event();stop.set()
        result,worker = self.complete([],cancel_event=stop)
        self.assertEqual(result['status'],'cancelled')
        worker.assert_not_called()
        self.runtime.ensure_started.assert_not_called()
        stop.clear()
        def cancelled_read(method, params, **kwargs):
            if method=='thread/start':return {'thread':{'id':'read'}}
            if method=='mcpServerStatus/list':return {'data':[{'name':'codex_apps','tools':{
                knowledge.PUBLIC_SEARCH:{'inputSchema':TOOLS[knowledge.PUBLIC_SEARCH]}}}]}
            if method=='mcpServer/tool/call':stop.set();return self.response
            raise AssertionError(method)
        self.runtime.call.side_effect=cancelled_read
        result,worker = self.complete([REQUIRED,read_request()],cancel_event=stop)
        self.assertEqual(result['status'],'cancelled')
        self.assertEqual(worker.call_count,2)
        self.assertEqual(len(self.calls()),1)


if __name__ == '__main__':unittest.main()
