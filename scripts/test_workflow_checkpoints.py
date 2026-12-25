"""Synthetic checkpoint evidence and interruption recovery. No live browser."""
import copy
import json
from pathlib import Path
import re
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

    def merged_result(self, *, answer=None, initial=None, other_session=False, case=False,
                      merge='verified', before=False):
        flows = taskflows.Sessions(server.STATE_ROOT/'pair.json')
        number = '+1 202-555-0123'
        rows = [{'uuid':key, 'email':mail, 'phone_numbers':numbers} for key,mail,numbers in [
            ('synthetic-customer','agent@example.invalid',number),
            ('other','other@example.invalid',['(202) 555-0123'])]]
        def search(matches, size):
            return {'type':'item.completed','item':{'type':'mcp_tool_call','server':'opshub',
                'arguments':{'phone':number,'limit':size}, 'tool':'list_customers','status':'completed',
                'result':{'content':[{'type':'text','text':json.dumps({'web':{'searchCustomers':matches}})}]}}}
        def run(text, session, *, workflow_id):
            context = flows.checkpoint_context(text_id, workflow_id)
            dependency = server.owning_source_catalog().runtime_snapshot
            observe = workflow_checkpoints.load(sources(), lambda v: flows.checkpoint(text_id, v),
                                                context, dependency=dependency)
            observe({'type':'thread.started','thread_id':'thread-'+workflow_id})
            if not session and text_id == 'lookup':
                value = observe(search(rows, 5))
                self.assertEqual(value['state'],'partial')
                self.assertNotIn('example.invalid',json.dumps(value))
                self.assertNotIn('555-0123',json.dumps(value))
                return {'status':'needs_input','session_id':'thread-'+workflow_id}
            customer = event('customer', **{'phone':number, **(initial or {})})
            if before or case:
                self.assertEqual(observe(customer)['state'], 'partial')
            if case:
                observe(event('case',closed=False))
            if merge:
                scripts = {Path(path).name:row['text'] for path,row in dependency('xa-admin-account-merge').items()}
                runner = scripts['merge_actions.js']
                # The adapter serializes observe.toString(), not the helpers
                # between observe and agent360 (including revealWarning).
                function, = re.findall(r'^  (function observe\(.*?^  \})$', runner, re.M | re.S)
                pair = {'keepingUuid':'synthetic-customer','duplicateUuid':'other','keepingAdminId':'42'}
                if merge == 'unrelated':
                    pair['duplicateUuid'] = 'different'
                options = {**pair,'submitted':True,'before':{'state':'confirmation-ready',
                    'snapshot':{**pair,'ready':True,'removingPresent':True,'confirmationPresent':True}}}
                options['knownAgentUuids'] = []
                code = '('+function+')(('+scripts['merge_result_probe.js']+'),'+json.dumps(options,separators=(',',':'))+',["verified"],10000)'
                observed = {'state':'unverified' if merge == 'uncertain' else 'verified',
                    'evidence':'submitted-pair-panel-cleared','snapshot':{'keepingAdminId':'42',
                    'keepingUuid':'synthetic-customer','ready':True},'errors':[]}
                probe = event('customer')
                probe['item']['arguments']['code'] = code + (' ' if merge == 'altered' else '')
                probe['item']['result']['content'][0]['text'] = json.dumps({'result':observed})
                self.assertIsNone(observe(probe))
            # The first post-merge customer read is the last event. No further
            # lookup, final probe, Alfred review, notes or worker wrap-up needed.
            observe(customer)
            return {'status':'timeout','recovery_required':True}
        text_id = 'lookup'
        first = flows.execute('agent-verification', number+' agent verification', run,
                              request_id=text_id, scoped_runner=True)
        flows = taskflows.Sessions(flows.path)
        text_id = 'choice'
        reply = ('Regarding “Do both profiles belong to the same person?”: Yes, same person\n'
                 'Regarding “Which primary email should we keep?”: Example Agent: agent@example.invalid')
        return flows.execute('agent-verification',answer or reply,run,request_id=text_id,scoped_runner=True,
            workflow_id=None if other_session else first['task_workflow_id'])

    def test_verified_survivor_needs_no_new_case_or_idv_receipt(self):
        result = self.merged_result()
        self.assertEqual(result['status'],'finished')
        checkpoint = result['workflow_checkpoint']
        self.assertEqual(checkpoint['outcome'],'already_verified_after_merge')
        self.assertIn('Fixed',result['result'])
        self.assertEqual(checkpoint['evidence'],{'customer_url':CUSTOMER,'home_access':'Allow','agent_status':'Verified'})
        self.assertFalse(result['recovery_required'])
        self.assertNotIn('post_receipt',result)

    def test_identical_pre_merge_read_is_not_terminal_or_a_reason_to_ignore_the_fresh_read(self):
        result = self.merged_result(before=True)
        self.assertEqual(result['workflow_checkpoint']['outcome'],'already_verified_after_merge')

    def test_merge_choice_or_one_good_status_cannot_complete_a_verification(self):
        for options in [{'answer':'The merge made it fully verified!'},
                        {'answer':'Regarding “Which primary email should we keep?”: agent@example.invalid'},
                        {'initial':{'url':CUSTOMER+'-other'}}, {'initial':{'email':'other@example.invalid'}},
                        {'initial':{'phone':'2025550199'}}, {'initial':{'agent_status':'Unverified'}},
                        {'initial':{'home_access':'Deny'}}, {'initial':{'phone':''}},
                        {'initial':{'agent_status':'Pending'}}, {'initial':{'home_access':''}},
                        {'merge':None}, {'merge':'uncertain'}, {'merge':'unrelated'}, {'merge':'altered'},
                        {'other_session':True}, {'case':True}]:
            with self.subTest(options=options), tempfile.TemporaryDirectory() as folder, patch.object(server,'STATE_ROOT',Path(folder)):
                result = self.merged_result(**options)
                self.assertNotEqual(result['status'],'finished')
                self.assertNotEqual(result['workflow_checkpoint']['state'],'complete')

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
