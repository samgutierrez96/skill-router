"""Synthetic archived events only. No provider, browser, or working state."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

import merge_navigation_evidence as evidence


class NavigationEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.thread='00000000-0000-7000-8000-000000000001'
        self.row={'state':'cancelled','query':'Synthetic confirmed choices','createdAt':1,'updatedAt':2000,
            'data':{'tool_receipts':{'truncated':False,'calls':[
                {'tool':tool,'outcome':'completed'} for tool in ('browser_execute_script','browser_click')]}}}
        self.navigation={'section':'links','target':'merge','state':'open-menu'}
        def event(kind,**extra):
            return {'timestamp':'1970-01-01T00:00:01Z','type':'event_msg',
                'payload':dict(type=kind,thread_id=self.thread,turn_id='original',**extra)}
        def call(tool,args,result):
            return event('item_completed',item={'type':'McpToolCall','server':'browser-mcp','tool':tool,
                'arguments':args,'status':'completed','result':{'content':[{'text':json.dumps(result)}]}})
        self.events=[event('task_started'),
            event('item_completed',item={'type':'UserMessage','content':[{'text':self.row['query']}]}),
            call('browser_execute_script',{}, {'result':{**self.navigation,'selector':'synthetic-menu'}}),
            call('browser_click',{'selector':'synthetic-menu'},{'ok':True,'landed':True,'fallbackFired':False}),
            event('turn_aborted',reason='interrupted')]

    def test_only_return_navigation_facts_for_bound_abort(self):
        with tempfile.TemporaryDirectory() as path:
            root=Path(path).resolve()
            day=root/'1970/01/01'
            day.mkdir(parents=True)
            meta={'type':'session_meta','payload':{'id':self.thread,'cwd':str(root)}}
            file=day/('rollout-synthetic-'+self.thread+'.jsonl')
            file.write_text('\n'.join(json.dumps(event) for event in [meta,*self.events]))
            self.assertEqual(evidence.read(self.thread,self.row,root,root=root),self.navigation)
            self.assertIsNone(evidence.read(self.thread,self.row,day,root=root))
            self.assertIsNone(evidence.read(self.thread,{**self.row,'query':'Different'},root,root=root))
            self.assertIsNone(evidence.read(self.thread,{**self.row,'updatedAt':500},root,root=root))

    def test_unknown_submit_or_unmatched_selector_is_not_navigation(self):
        for change in ('click','submit','foreign','missing','extra','truncated','success'):
            events=copy.deepcopy(self.events)
            row=copy.deepcopy(self.row)
            if change=='click':events[-2]['payload']['item']['arguments']['selector']='confirmation'
            if change=='submit':events[-3]['payload']['item']['result']['content'][0]['text']=json.dumps(
                {'result':{**self.navigation,'state':'confirmation-ready','selector':'synthetic-menu'}})
            if change=='foreign':events[-2]['payload']['turn_id']='other'
            if change=='missing':events.pop()
            if change=='extra':events.insert(-1,events[-2])
            if change=='truncated':row['data']['tool_receipts']['truncated']=True
            if change=='success':events[-1]['payload']['type']='task_complete'
            with self.subTest(change=change):
                self.assertIsNone(evidence.navigation_tail(events,self.thread,row))
