"""Synthetic checkpoint evidence and interruption recovery. No live browser."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import taskflows
import workflow_checkpoints
from test_support import isolate_app_state

CUSTOMER = 'https://opshub.apps.opendoor.com/customers/synthetic-customer'
CASE = 'https://alfred.ops.opendoor.com/user-reviews/synthetic-case'
PROTOCOL = 'agent-verification-observation-v1'


def sources():
    # Tests use the inventory-selected package, just like the production route.
    return server.owning_source_catalog().runtime_snapshot('agent-verification')


def event(page, **changes):
    name = {'customer':'read_customer.js', 'case':'read_case.js', 'final-customer':'final_customer.js'}[page]
    source = next(row['text'] for path, row in sources().items() if path.endswith('/' + name))
    data = {'protocol':PROTOCOL, 'page':page, 'url':CASE if page == 'case' else CUSTOMER,
        'email':'agent@example.invalid', 'license_number':'SYNTHETIC-LICENSE',
        'home_access':'Allow', 'agent_status':'Verified'}
    if page == 'case':
        data.update(closed=True, customer_urls=[CUSTOMER])
    data.update(changes)
    return {'type':'item.completed', 'item':{'type':'mcp_tool_call', 'id':page,
        'server':'browser-mcp', 'tool':'browser_execute_script', 'status':'completed',
        'arguments':{'code':source},
        'result':{'content':[{'type':'text','text':json.dumps({'result':data, 'method':'debugger'})}]}}}


def observer(save):
    observe = workflow_checkpoints.load(sources(), save, {'query':'Verify agent@example.invalid'})
    observe({'type':'item.completed','item':{'type':'mcp_tool_call','server':'opshub',
        'tool':'list_customers','status':'completed','result':{'content':[{'type':'text',
            'text':json.dumps({'web':{'searchCustomers':[{'uuid':'synthetic-customer',
                'email':'agent@example.invalid','phone_numbers':'+1 202-555-0123'}]}})}]}}})
    return observe


class CheckpointTests(unittest.TestCase):
    def setUp(self):
        self.values = []
        self.observe = observer(self.values.append)

    def complete(self):
        for page in ('customer', 'case', 'final-customer'):
            self.observe(event(page))
        return self.values[-1]

    def test_completed_readback_survives_timeout_without_claiming_a_replay(self):
        value = self.complete()
        response = workflow_checkpoints.apply({'status':'timeout','message':'Everything unconfirmed',
            'recovery_required':True}, value)
        self.assertEqual(response['status'], 'finished')
        self.assertEqual(response['runtime_status'], 'timeout')
        self.assertFalse(response['recovery_required'])
        self.assertNotIn('message', response)
        self.assertIn('Outcome: Allow', response['result'])
        self.assertIn('Do not repeat', response['wrap_up_warning'])
        self.assertNotIn('agent@example.invalid', json.dumps(value))
        self.assertNotIn('SYNTHETIC-LICENSE', json.dumps(value))

    def test_prose_click_acknowledgement_and_modified_probe_cannot_confirm(self):
        for change in [
                {'item':{'type':'agent_message','text':'Case closed and verified'}},
                {'item':{**event('customer')['item'],'tool':'browser_click'}},
                {'item':{**event('customer')['item'],'server':'untrusted'}},
                {'item':{**event('customer')['item'],'arguments':{'code':'({claimed:true})'}}},
                {'item':{**event('customer')['item'],'status':'failed'}},
                {'type':'item.started'},
                {'item':{**event('customer')['item'],'error':{'message':'failed'}}}]:
            self.assertIsNone(self.observe({**event('customer'), **change}))
        self.assertEqual(self.values, [])

    def test_partial_progress_is_not_completion_and_does_not_leak_pages(self):
        self.observe(event('customer'))
        self.observe(event('case'))
        response = workflow_checkpoints.apply({'status':'timeout','recovery_required':True}, self.values[-1])
        self.assertEqual(response['status'], 'timeout')
        self.assertTrue(response['recovery_required'])
        self.assertIn('Final OpsHub', response['message'])
        self.assertTrue(response['workflow_checkpoint']['evidence']['case_closed'])

    def test_wrong_customer_case_or_statuses_cannot_complete(self):
        for change in [{'url':CUSTOMER+'-other'}, {'email':'other@example.invalid'},
                       {'license_number':'OTHER'}, {'home_access':'Deny'}, {'agent_status':'Pending'}]:
            with self.subTest(change=change):
                values=[]; observe=observer(values.append)
                observe(event('customer')); observe(event('case')); observe(event('final-customer',**change))
                self.assertNotEqual(values[-1]['state'],'complete')

    def test_ambiguous_case_identity_latches_blocker_even_if_later_data_matches(self):
        self.observe(event('customer'))
        self.observe(event('case', customer_urls=[], email='other@example.invalid'))
        self.observe(event('case'))
        self.observe(event('final-customer'))
        self.assertEqual(self.values[-1]['state'], 'blocked')

    def test_email_and_license_can_bind_case_when_no_customer_link(self):
        self.observe(event('customer'))
        self.observe(event('case', customer_urls=[]))
        self.observe(event('final-customer'))
        self.assertEqual(self.values[-1]['state'], 'complete')

    def test_duplicates_and_malformed_results_cannot_create_completion(self):
        self.observe(event('customer')); self.observe(event('customer'))
        self.assertEqual(len(self.values),1)
        for result in [None, {'isError':True}, {'content':[]},
                       {'content':[{'type':'text','text':'not JSON'}]},
                       {'content':[{'type':'text','text':json.dumps({'ok':False,'result':{}})}]}]:
            value=event('case'); value['item']['result']=result
            self.assertIsNone(self.observe(value))

    def test_no_completion_without_both_bound_reads(self):
        self.observe(event('final-customer'))
        self.assertEqual(self.values[-1]['state'], 'blocked')

    def test_durable_save_must_succeed_before_completion_is_returned(self):
        observe=observer(lambda value: (_ for _ in ()).throw(OSError('disk full')))
        with self.assertRaises(OSError):
            observe(event('customer'))

    def test_resolver_is_required_and_cannot_borrow_a_different_input_account(self):
        values=[]
        observe=workflow_checkpoints.load(sources(),values.append,{'query':'other@example.invalid'})
        observe(event('customer'))
        self.assertEqual(values[-1]['state'],'blocked')
        self.assertNotIn('agent@example.invalid',json.dumps(values))

    def test_native_thread_identity_is_added_by_bridge_not_page_content(self):
        self.observe({'type':'thread.started','thread_id':'native-synthetic-thread'})
        self.complete()
        self.assertEqual(self.values[-1]['thread_id'],'native-synthetic-thread')


class DurableRequestTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_checkpoint_saved_during_request_and_recovered_after_restart(self):
        path=server.STATE_ROOT/'durable.json'
        flows=taskflows.Sessions(path)
        value={'version':1,'state':'complete','summary':'Verified synthetic completion.'}
        def run(query, session):
            flows.checkpoint('one',value)
            saved=taskflows.Sessions(path)
            self.assertEqual(saved.requests['one']['response']['status'],'finished')
            return {'status':'timeout','message':'generic timeout','session_id':'synthetic-session'}
        result=flows.execute('agent-verification','synthetic',run,request_id='one')
        self.assertEqual(result['status'],'finished')
        calls=[]
        again=taskflows.Sessions(path).execute('agent-verification','synthetic',
            lambda *args:calls.append(args),request_id='one')
        self.assertEqual(again,result)
        self.assertEqual(calls,[])

    def test_checkpoint_cannot_be_attached_to_unknown_or_finished_request(self):
        flows=taskflows.Sessions()
        value={'version':1,'state':'complete','summary':'Synthetic'}
        with self.assertRaises(ValueError): flows.checkpoint('unknown',value)
        flows.execute('agent-verification','synthetic',lambda *args:{'status':'finished'},request_id='one')
        with self.assertRaises(ValueError): flows.checkpoint('one',value)

    def test_progress_is_not_carried_into_a_different_request(self):
        flows=taskflows.Sessions()
        def first(*args):
            flows.checkpoint('one',{'version':1,'state':'complete','summary':'Synthetic completed case.'})
            return {'status':'finished','session_id':'synthetic-thread'}
        result=flows.execute('agent-verification','synthetic',first,request_id='one')
        second=flows.execute('agent-verification','different request',
            lambda *args:{'status':'timeout','message':'unconfirmed'},request_id='two',workflow_id=result['task_workflow_id'])
        self.assertEqual(second['status'],'timeout')
        self.assertNotIn('workflow_checkpoint',second)

    def test_checkpoint_binds_native_thread_before_worker_returns(self):
        flows=taskflows.Sessions(server.STATE_ROOT/'thread-checkpoint.json')
        def run(*args):
            flows.checkpoint('one',{'version':1,'state':'partial','summary':'Synthetic progress.',
                'thread_id':'synthetic-native-thread'})
            item=next(iter(taskflows.Sessions(flows.path).items.values()))
            self.assertEqual(item['session_id'],'synthetic-native-thread')
            with self.assertRaises(ValueError):
                flows.checkpoint('one',{'version':1,'state':'complete','summary':'Wrong thread.',
                    'thread_id':'other-thread'})
            return {'status':'timeout'}
        result=flows.execute('agent-verification','synthetic',run,request_id='one')
        self.assertEqual(result['status'],'timeout')
        self.assertIn('task_workflow_id',result)


if __name__ == '__main__': unittest.main()
