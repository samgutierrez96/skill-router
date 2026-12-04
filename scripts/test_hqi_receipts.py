"""Synthetic receipt events only; never calls OpsHub or inspects a live case."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

import codex_runner
import hqi_receipts
from notes_chat import NotesChat


def event():
    return {'type':'mcp_tool_call', 'server':'opshub', 'tool':'call_operation', 'status':'completed',
        'arguments':{'operation_name':'StartTriageProcess', 'variables':{'input':{
            'flipToken':'SYNTHETICFLIP01', 'source':{'message':
                'Severity: High\n\nIssue: Door failed\n\nArea: Front door\n\n'
                'Notes: Synthetic appointment; remote unlock failed.\n\nAble To Access: No'}}}},
        'result':{'content':[{'type':'text','text':json.dumps({
            'homework':{'startTriageProcess':{'taskId':'synthetic-hqi-task'}}})}]}}


class HqiReceiptTests(unittest.TestCase):
    def test_actual_completed_intake_returns_payload_free_receipt(self):
        item=event(); original=copy.deepcopy(item)
        receipt=hqi_receipts.from_item(item)
        self.assertEqual(receipt['task_id'],'synthetic-hqi-task')
        self.assertEqual(receipt['task_url'],'https://opshub.apps.opendoor.com/tasks/synthetic-hqi-task')
        self.assertEqual(receipt['state'],'created')
        self.assertNotIn('Notes:',json.dumps(receipt))
        self.assertEqual(item,original)

    def test_wrapped_graphql_and_structured_result(self):
        for wrapped in (False,True):
            item=event()
            data=json.loads(item['result']['content'][0]['text'])
            data={'data':data} if wrapped else data
            item['result']={'structuredContent':data}
            self.assertIsNotNone(hqi_receipts.from_item(item))

    def test_prose_task_lookup_and_note_do_not_prove_a_report_create(self):
        for operation in ('CreateCustomerNote','GetTask','HqiActionGetTriageProcess'):
            item=event(); item['arguments']['operation_name']=operation
            self.assertIsNone(hqi_receipts.from_item(item))
        item=event(); item['result']['content'][0]['text']='Filed a report: https://opshub.apps.opendoor.com/tasks/synthetic-hqi-task'
        self.assertIsNone(hqi_receipts.from_item(item))

    def test_errors_previews_and_incomplete_results_never_confirm(self):
        for key,value in (('errors',['denied']),('_dry_run',True),('_error','failed'),('sessionExpired',True)):
            item=event(); data=json.loads(item['result']['content'][0]['text']); data[key]=value
            item['result']['content'][0]['text']=json.dumps(data)
            self.assertIsNone(hqi_receipts.from_item(item))
        for change in ({'status':'failed'},{'status':'in_progress'},{'error':'timeout'},
                       {'result':{'isError':True}},{'result':{'content':{}}}):
            item=event(); item.update(change)
            self.assertIsNone(hqi_receipts.from_item(item))
        item=event(); item['arguments']['dry_run']=True
        self.assertIsNone(hqi_receipts.from_item(item))

    def test_work_order_override_or_empty_intake_does_not_confirm_hqi(self):
        item=event(); item['arguments']['variables']['input']['overrideResult']='SendToLwo'
        self.assertIsNone(hqi_receipts.from_item(item))
        for text in ('','   '):
            item=event(); item['arguments']['variables']['input']['source']['message']=text
            self.assertIsNone(hqi_receipts.from_item(item))

    def test_report_field_rules_stay_in_the_owning_skill_not_the_receipt_parser(self):
        item=event(); item['arguments']['variables']['input']['source']['message']='Synthetic home-condition report.'
        self.assertIsNotNone(hqi_receipts.from_item(item))

    def test_ambiguous_ids_and_untrusted_task_paths_fail_closed(self):
        for task in ('../different','https://example.invalid/task',''):
            item=event(); item['result']['content'][0]['text']=json.dumps({
                'homework':{'startTriageProcess':{'taskId':task}}})
            self.assertIsNone(hqi_receipts.from_item(item))
        item=event(); item['result']['content'].append({'type':'text','text':json.dumps({
            'homework':{'startTriageProcess':{'taskId':'another-task'}}})})
        self.assertIsNone(hqi_receipts.from_item(item))

    def test_codex_event_parser_retains_report_separately_from_note_receipts(self):
        raw='\n'.join(json.dumps(row) for row in [
            {'type':'thread.started','thread_id':'synthetic-thread'},
            {'type':'item.completed','item':event()},
            {'type':'item.completed','item':{'type':'agent_message','text':'Note posting is blocked.'}},
            {'type':'turn.completed'}])
        parsed=codex_runner.parse_events(raw)
        self.assertEqual(len(parsed['hqi_receipts']),1)
        self.assertEqual(parsed['note_receipts'],[])

    def test_a_changed_native_thread_cannot_supply_another_call_report_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            chat=NotesChat(Path(directory)/'notes.json')
            chat.prepare('fixture',lambda thread:{'status':'finished',
                'thread_id':'original-thread','result':'Ready when you are.'})
            response=chat.execute('Synthetic call. Draft only.','fixture',
                lambda *args:{'status':'finished','thread_id':'different-thread',
                    'hqi_receipts':[hqi_receipts.from_item(event())]},
                chat_id=chat.state['id'],call_id=None,action='new_call',
                request_id='synthetic-request',post_requested=False)
            self.assertNotIn('hqi_receipts',response)
            self.assertEqual(response['status'],'error')


if __name__=='__main__':
    unittest.main()
