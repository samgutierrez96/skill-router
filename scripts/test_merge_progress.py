"""Synthetic saved evidence only; no Admin, OpsHub or Slack requests."""
import copy
import json
import unittest
import threading
from types import SimpleNamespace
from unittest.mock import patch

import merge_progress as progress
import escalations


def uid(n):
    return f'00000000-0000-4000-8000-{n:012d}'


def browser(tool, result, **args):
    return dict(type='mcp_tool_call', server='browser-mcp', tool='browser_'+tool,
                status='completed',arguments=args,result={'content':[{'text':json.dumps(result)}]})


def view(**kwargs):
    return browser('execute_script',{'result':kwargs})


def editor(n,phone='+12025550101',extra=(),complete=True):
    customer=dict(uuid=uid(n),firstName='Jordan' if n==5 else 'Alex',lastName='Example',
        primaryEmail={'address':{'value':f'user{n}@example.invalid'}},otherEmails=[],
        primaryPhoneNumber={'number':{'value':phone}},
        otherPhoneNumbers=[{'number':{'value':p}} for p in extra])
    return view(state='editor-open',saved=dict(contactsComplete=complete,persisted=True,customer=customer))


def warning(n):
    return view(state='confirmation-ready',snapshot=dict(ready=True,keepingUuid=uid(1),
        keepingAdminId='999',duplicateUuid=uid(n),confirmationPresent=True,removingPresent=True,
        successVisible=False),identities={'keeping':{'uuid':uid(1)},'removing':{'uuid':uid(n)}},
        controls={'submit':'#submit'},warningText='This will disable the separate login.')


def clicked():
    return browser('click',{'ok':True,'landed':True},selector='#submit')


def saved_case():
    return {'source':{'request_id':'stopped'},'turns':[
        {'request':'Caller +1 202-555-0101'},
        {'request':'Keep user1@example.invalid. Jordan: different person, incorrectly attached number.'}]}


class MergeProgressTests(unittest.TestCase):
    def setUp(self):
        self.turns=[[editor(1),editor(5),warning(2),clicked(),view(state='unverified',
            snapshot=dict(ready=True,keepingUuid=uid(1),keepingAdminId='999',
                          removingPresent=False,confirmationPresent=False))],
            [warning(3),clicked(),browser('execute_script',{'result':[
                '/customers/999/links',True,True,['Merged customers']]}),
             warning(4),clicked(),view(state='verified',evidence='merge-success-toast',
                snapshot=dict(ready=True,keepingUuid=uid(1),keepingAdminId='999')),warning(5)]]

    def test_only_distinct_bound_pairs_are_counted(self):
        status=progress.summarize(self.turns,saved_case())
        self.assertEqual(status,{'verified':3,'submitted':3,'login_warning':True,'sole_phone_match':True})
        self.assertNotIn('email',json.dumps(status))
        self.turns[1].pop(2)
        self.assertEqual(progress.summarize(self.turns,saved_case())['verified'],2)
        self.turns[1].extend([warning(3),clicked()])
        self.assertIsNone(progress.summarize(self.turns,saved_case()))

    def test_incomplete_or_multi_phone_not_classified_from_a_shared_number(self):
        for other in (editor(5,complete=False),editor(5,extra=['+12025550102']),editor(5,phone='+12025550102')):
            self.turns[0][1]=other
            self.assertFalse(progress.summarize(self.turns,saved_case())['sole_phone_match'])
        self.turns[0][1]=editor(5)
        case=saved_case()
        case['turns'][1]['request']='Keep user1@example.invalid. Jordan: shared legitimately.'
        self.assertFalse(progress.summarize(self.turns,case)['sole_phone_match'])

    def test_only_current_complete_distinct_readbacks_can_resolve_review(self):
        for other,ok in ((editor(5),False),(editor(5,phone='+12025550102'),True),
                         (editor(6,phone='+12025550102'),False),(editor(5,phone='+12025550102',complete=False),False)):
            review=progress.SeparateContactReview()
            progress.summarize(self.turns,saved_case(),review)
            review.observe({'type':'item.completed','item':editor(1)})
            self.assertFalse(review.verified())
            review.observe({'type':'item.completed','item':other})
            self.assertEqual(review.verified(),ok)
            review.observe({'type':'item.completed','item':editor(5)})
            self.assertFalse(review.verified(),'Conflicting fresh readings stay blocked')

    def test_display_is_read_only_and_scoped_to_the_plan(self):
        ctx=saved_case()
        plan={'details':'Reset after remodeling','channel':'#test','channel_id':'CTEST','request_id':'plan'}
        base=dict(route='xa-quick-slack',origin_workflow_id='notes:caller',workflowId='flow',state='finished')
        row=dict(base,id='latest',createdAt=3,updatedAt=4,ticketRecovery={'step':'continue_merge','original_request_id':'plan'},
            data={'workflow_id':'flow','result':'A separate login would be disabled.',
                  'workflow':dict(workflow_ticket=True,ticket_destination='#test',ticket_channel_id='CTEST',ticket_fields_ready=False)})
        original=dict(base,id='initial',createdAt=1,data={'workflow_id':'flow'},
            workflowSwitch=ctx['source'],stoppedCallContext=ctx)
        claim=dict(base,id='plan',createdAt=2,data={'workflow_id':'flow'},mergeTicket=plan)
        history=SimpleNamespace(lock=threading.RLock(),items={r['id']:r for r in (row,original,claim)})
        flows=SimpleNamespace(lock=threading.Lock(),items={'flow':dict(ticket_preparation=plan,session_id='thread')})
        before=copy.deepcopy(history.items)
        with patch.object(progress,'read',return_value=progress.summarize(self.turns,ctx)) as read:
            result=progress.project(history,flows,row,None)
            self.assertEqual(result['merge_progress']['verified'],3)
            self.assertNotIn('merge_receipt',result)
            self.assertEqual(history.items,before)
            claim['origin_workflow_id']='notes:other'
            self.assertNotIn('merge_progress',progress.project(history,flows,row,None))
            self.assertEqual(read.call_count,1)

    def test_login_hold_survives_preview_and_stops_generic_action(self):
        flows=escalations.Workflows()
        first=flows.execute('post it',lambda *_:dict(status='finished',session_id='same',result='Account blocked.'),
                            request_id='first')
        flow=first['workflow_id']
        item=flows.items[flow]
        item['state']=dict(stage='blocked',workflow_ticket=True,ticket_fields_ready=False,ticket_destination='#test')
        item['public_result']='A separate login would be disabled.'
        plan=dict(channel='#test',channel_id='CTEST',details='Example request',fields=['Context'])
        item['ticket_preparation']=dict(plan,ready=False,request_id='original')
        saved={'workflow_id':flow,'stopped_call':saved_case(),'turns':[{'request_id':'anchor'}]}
        run=lambda *_:dict(status='finished',session_id='same',result='--- WORKFLOW TICKET ---\nOpen **Example** in **#test**.\nContext\n```\nExample\n```')
        def step(name,key,runner=run):
            return flows.execute(name,runner,workflow_id=flow,action='reply',request_id=key,saved_context=saved,
                merge_ticket=dict(plan,step=name,original_request_id='original',anchor={'request_id':'anchor'}))
        preview=step('preview','view')
        self.assertTrue(preview['workflow']['ticket_preview'])
        self.assertTrue(preview['workflow']['login_review'])
        with self.assertRaises(ValueError):
            step('continue_merge','invalid',lambda *_:self.fail('Repeated a merge'))
        self.assertFalse(step('verify_fields','no-proof')['workflow']['ticket_fields_ready'])
        fixed=step('verify_fields','verified',lambda *_:{**run(),'_separate_contacts_verified':True})
        self.assertTrue(fixed['workflow']['separate_contacts_verified'])
        self.assertTrue(fixed['workflow']['ticket_fields_ready'])
        self.assertNotIn('posted_note',fixed['workflow'])
