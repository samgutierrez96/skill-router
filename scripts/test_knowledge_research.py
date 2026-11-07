"""Read-only evidence transport fixtures. No connector or provider calls."""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import knowledge_research as knowledge


class ResearchTests(unittest.TestCase):
    def client(self):
        client=knowledge.Client.__new__(knowledge.Client)
        client.next_id=0;client.headers={};client.url='https://knowledge.example.invalid/mcp'
        return client

    def test_search_only_allowlist_and_schema_are_enforced(self):
        client=self.client()
        tools={'tools':[{'name':'search','inputSchema':{'properties':{'query':{'type':'string'}},'required':['query']}},
                        {'name':'send_message','inputSchema':{}}]}
        def rpc(method,params):
            if method=='tools/list':return tools
            if method=='tools/call':
                self.assertEqual(params['name'],'search')
                self.assertEqual(params['arguments'],{'query':'Synthetic policy portal'})
                return {'content':[{'type':'text','text':'Synthetic evidence, not a write receipt.'}]}
            return {}
        with patch.object(client,'rpc',side_effect=rpc) as calls:
            evidence=client.search(['Synthetic policy portal'])
        self.assertTrue(evidence[0]['read_only'])
        self.assertEqual(calls.call_count,4)
        with self.assertRaises(ValueError):client.rpc('tools/call',{'name':'send_message'})
        with self.assertRaises(ValueError):client.rpc('arbitrary/mutate',{})

    def test_missing_or_unsupported_search_never_falls_back_to_chat_or_writes(self):
        for tool in ({'name':'chat','inputSchema':{}},
                     {'name':'search','inputSchema':{'properties':{'query':{'type':'string'}},'required':['unknown']}}):
            client=self.client()
            with patch.object(client,'rpc',return_value={'tools':[tool]}) as calls:
                with self.assertRaisesRegex(ValueError,'unsupported'):client.search(['Synthetic policy portal'])
                self.assertFalse(any(call.args[0]=='tools/call' for call in calls.call_args_list))

    def test_identifier_queries_and_unbounded_research_are_rejected(self):
        for value in ([],['one','two','three'],['customer@example.invalid'],['ticket 5123456'],
                      ['202-555-0112'],['https://example.invalid'],['policy\nquery']):
            with self.subTest(value=value),self.assertRaises(ValueError):knowledge.queries(value)

    def test_rpc_never_accepts_a_prose_success_or_unmatched_response(self):
        client=self.client()
        class Response:
            headers={}
            def __enter__(self):return self
            def __exit__(self,*args):pass
            def read(self,size):return json.dumps({'id':999,'result':{'claimed':'success'}}).encode()
        client.opener=unittest.mock.Mock()
        client.opener.open.return_value=Response()
        with self.assertRaisesRegex(ValueError,'incomplete'):client.rpc('tools/list',{})


if __name__=='__main__':unittest.main()
