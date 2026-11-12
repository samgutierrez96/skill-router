"""Connected knowledge bridge fixtures. No provider calls or customer actions."""
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import knowledge_research as knowledge


def schema(properties, required=()):
    return {'type':'object', 'properties':properties, 'required':list(required)}


STRING = {'type':'string'}
INTEGER = {'type':'integer'}
TOOLS = {
    knowledge.SEARCH:schema({'query':STRING, '_user_goal':STRING, 'num_results':INTEGER}, ('query', '_user_goal')),
    knowledge.DOCUMENT:schema({'url':STRING, 'download_raw_file':{'type':'boolean'}}, ('url',)),
    knowledge.THREAD:schema({'channel_id':STRING, 'message_ts':STRING, 'limit':INTEGER, 'cursor':STRING}, ('channel_id', 'message_ts')),
    knowledge.PUBLIC_SEARCH:schema({'keywords':{'type':'array','items':STRING}, 'limit':INTEGER, 'filters':STRING}),
    knowledge.WEBSITE:schema({'open':{'type':'array','items':schema({'ref_id':STRING, 'lineno':INTEGER}, ('ref_id',))},
        'response_length':STRING, 'system2_search_query':{'type':'array'}}),
    'slack.slack_send_message':schema({'text':STRING}),
}
DOC = 'https://docs.google.com/document/d/synthetic-policy/edit'
THREAD = 'https://example.slack.com/archives/CPOLICY/p1794000000123456'
WEB = 'https://www.opendoor.com/articles/synthetic-policy'


class ResearchTests(unittest.TestCase):
    def setUp(self):
        self.runtime = Mock(workspace='/synthetic/project')
        self.result = {'content':[{'type':'text','text':'Synthetic evidence: ' + DOC + ' ' + THREAD + ' ' + WEB}]}
        def call(method, params, **kwargs):
            if method == 'thread/start': return {'thread':{'id':'isolated-read-session'}}
            if method == 'mcpServerStatus/list': return {'data':[{'name':'codex_apps', 'runtimeStatus':'starting',
                'tools':{name:{'inputSchema':value} for name,value in TOOLS.items()}}]}
            if method == 'mcpServer/tool/call': return self.result
            raise AssertionError('No model turns or other RPCs are permitted: ' + method)
        self.runtime.call.side_effect = call
        self.spawn = patch.object(knowledge.app_server, 'AppServer', return_value=self.runtime)
        self.spawn.start(); self.addCleanup(self.spawn.stop)
        binary = patch.object(knowledge.shutil, 'which', return_value='/synthetic/codex')
        binary.start(); self.addCleanup(binary.stop)

    def test_uses_connected_apps_not_local_oauth_and_never_submits_a_model_turn(self):
        with patch.object(Path, 'read_text', side_effect=AssertionError('Do not read local credentials')):
            evidence = knowledge.research(['Synthetic policy'], workspace='/synthetic/project')
        self.assertEqual(evidence['connection'], 'codex_connected_apps')
        self.assertEqual(evidence['skill'], 'kb-answer-for-callers')
        self.assertTrue(evidence['reads'][0]['read_only'])
        self.assertNotIn('slack.slack_send_message', evidence['available_read_tools'])
        self.assertNotIn('system2_search_query', evidence['available_read_tools'][knowledge.WEBSITE]['properties'])
        start = next(call.args[1] for call in self.runtime.call.call_args_list if call.args[0] == 'thread/start')
        self.assertEqual(start['sandbox'], 'read-only')
        self.assertTrue(start['ephemeral'])
        self.runtime.close.assert_called_once()

    def test_linked_document_thread_and_official_page_follow_search_evidence(self):
        initial = knowledge.research(['Synthetic policy'], workspace='/synthetic/project')
        for tool, arguments in [
            (knowledge.DOCUMENT, {'url':DOC}),
            (knowledge.THREAD, {'channel_id':'CPOLICY','message_ts':'1794000000.123456'}),
            (knowledge.WEBSITE, {'open':[{'ref_id':WEB}]}),
        ]:
            with self.subTest(tool=tool):
                observed = knowledge.research(workspace='/synthetic/project', evidence=initial['reads'],
                    requests=[{'tool':tool, 'arguments':arguments}])
                self.assertEqual(observed['reads'][0]['tool'], tool)

    def test_write_private_search_public_web_and_unobserved_reads_fail_before_dispatch(self):
        initial = knowledge.research(['Synthetic policy'], workspace='/synthetic/project')
        for tool, arguments in [
            ('slack.slack_send_message', {'text':'Not authorized'}),
            ('slack.slack_search_public_and_private', {'keywords':['policy']}),
            (knowledge.DOCUMENT, {'url':'https://docs.google.com/document/d/unobserved/edit'}),
            (knowledge.DOCUMENT, {'url':DOC,'download_raw_file':True}),
            (knowledge.THREAD, {'channel_id':'COTHER','message_ts':'1794000000.123456'}),
            (knowledge.WEBSITE, {'system2_search_query':[{'q':'policy'}]}),
            (knowledge.WEBSITE, {'open':[{'ref_id':'https://example.invalid/policy'}]}),
            (knowledge.SEARCH, {'query':'policy', 'invented_argument':'bad'}),
            (knowledge.SEARCH, {'query':'policy', 'num_results':True}),
            (['malformed-tool'], {}),
            (knowledge.PUBLIC_SEARCH, {'keywords':[{'not':'a string'}]}),
            (knowledge.WEBSITE, {'open':[{'ref_id':[]}]}),
        ]:
            with self.subTest(tool=tool, arguments=arguments):
                self.runtime.call.reset_mock()
                with self.assertRaises(ValueError):
                    knowledge.research(workspace='/synthetic/project', evidence=initial['reads'],
                        requests=[{'tool':tool,'arguments':arguments}])
                self.assertFalse(any(call.args[0] == 'mcpServer/tool/call' for call in self.runtime.call.call_args_list))

    def test_auth_failure_is_connector_specific_and_never_retried(self):
        for tool, arguments, connector in [(knowledge.SEARCH, {'query':'Synthetic policy'}, 'Glean'),
                (knowledge.DOCUMENT, {'url':DOC}, 'Google Drive')]:
            self.result = {'isError':True,'content':[{'type':'text','text':'HTTP 401 session expired secret-do-not-expose'}]}
            self.runtime.call.reset_mock()
            with self.assertRaisesRegex(ValueError, f'connected {connector} read requires sign-in') as raised:
                knowledge.research(workspace='/synthetic/project', evidence=[{'content':DOC}],
                    requests=[{'tool':tool,'arguments':arguments}])
            self.assertNotIn('secret-do-not-expose', str(raised.exception))
            self.assertEqual(sum(call.args[0] == 'mcpServer/tool/call' for call in self.runtime.call.call_args_list), 1)

    def test_missing_connector_discloses_actual_connection_needed(self):
        self.runtime.call.side_effect = [{'thread':{'id':'isolated'}}, {'data':[]}]
        with self.assertRaisesRegex(ValueError, 'Connect Glean in Codex'):
            knowledge.research(['Synthetic policy'], workspace='/synthetic/project')
        self.runtime.close.assert_called_once()

    def test_budgets_cancel_and_glean_first_are_enforced(self):
        stop = threading.Event(); stop.set()
        with self.assertRaisesRegex(ValueError, 'Stopped'):
            knowledge.research(['Synthetic policy'], workspace='/synthetic/project', cancel_event=stop)
        self.runtime.ensure_started.assert_not_called()
        with self.assertRaisesRegex(ValueError, 'start with connected Glean'):
            knowledge.research(workspace='/synthetic/project', requests=[{'tool':knowledge.PUBLIC_SEARCH,'arguments':{'keywords':['policy']}}])
        with self.assertRaisesRegex(ValueError, 'needs more evidence'):
            knowledge.research(['Synthetic policy'], workspace='/synthetic/project', evidence=[{}]*8)
        self.result = {'content':[{'type':'text','text':'x'*60001}]}
        with self.assertRaisesRegex(ValueError, 'bounded review size'):
            knowledge.research(['Synthetic policy'], workspace='/synthetic/project')

    def test_identifier_queries_and_unbounded_research_are_rejected(self):
        for value in ([], ['one','two','three'], ['customer@example.invalid'], ['ticket 5123456'],
                ['202-555-0112'], ['https://example.invalid'], ['policy\nquery']):
            with self.subTest(value=value), self.assertRaises(ValueError): knowledge.queries(value)


if __name__ == '__main__': unittest.main()
