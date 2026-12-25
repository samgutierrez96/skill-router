"""Synthetic hosted-only requests. No browser, model or live provider."""
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import hosted_notes as notes
import hosted_opshub as ops
import note_receipts

BODY = 'Property Address: N/A\nReason for Call: Test\nCustomer Concerns: Example\nSolution Offered: Explained.\nFollow Up Link: N/A'
URL = 'https://opshub.apps.opendoor.com/customers/fixture'


class Transport(unittest.TestCase):
    def test_masked_operator_token_requires_matching_authenticated_session(self):
        def identity(email, session_email, authenticated):
            def call(server,tool,args):
                data = ({'webHuman':{'getCurrentHuman':{'human':{'token':'[redacted]','email':email}}}}
                        if tool == notes.READ else {'authenticated':authenticated, 'email':session_email})
                return self.envelope(tool,data)
            return notes.edit_operator_binding(call)
        one, two = 'fixture.one@opendoor.com', 'fixture.two@opendoor.com'
        self.assertNotEqual(identity(one,one,True),identity(two,two,True))
        self.assertNotIn(one,identity(one,one,True))
        for args in ((one,two,True),(one,one,False),(None,None,True),('[redacted]','[redacted]',True)):
            with self.assertRaises(ValueError):
                identity(*args)

    def test_official_reads(self):
        calls=[]
        def call(tool,args):
            calls.append((tool,args))
            return {}
        ops.read(call,'list_customers',{'email':'test@example.invalid','limit':5})
        ops.read(call,'get_thread',{'customer_uuid':'fixture','limit':50})
        ops.read(call,'call_operation',{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':'fixture'}})
        self.assertEqual([t for t,a in calls],[ops.QUERY]*3)
        self.assertEqual([a['id'] for t,a in calls],['search-customers','get-sms-thread','get-customer'])
        self.assertEqual(calls[1][1]['variables'],{'customerId':'fixture'})
        with self.assertRaises(ops.ReviewUnavailable):
            ops.read(call,'call_operation',{'operation_name':'CreateCustomerNote','variables':{}})
        self.assertEqual(len(calls),3)

    def test_offer_pages_are_complete_and_cannot_mix_offers(self):
        def response(task, offer, more):
            return {'tasksV1':{'search':{'tasks':[{'id':task,'sources':[{'type':'OFFER','id':offer}]}],
                'paginationResponse':{'hasNextPage':more,'cursors':['next']}}}}
        def page(action, variables):
            self.assertEqual(action,'search-acq-tasks')
            return (response('second','offer',False) if variables['pagination'].get('after') == 'next'
                    else response('first','offer',True))
        rows = ops.offer_tasks(page,'offer')['tasksV1']['search']['tasks']
        self.assertEqual([row['id'] for row in rows],['first','second'])
        for record in (response('one','other',False),response('one','offer',True)):
            with self.assertRaises(ops.ReviewUnavailable):
                ops.offer_tasks(lambda *_:record,'offer')

    def test_phone_search_requires_current_numbers_and_stops_on_ambiguity(self):
        def call(tool,args):
            if args['id']=='search-customers-by-phone':
                return {'customerService':{'search':{'customers':[{'uuid':'abc'}]}}}
            self.assertEqual(args,{'id':'get-customer','variables':{'uuid':'abc'}})
            return {'customerService':{'get':{'customer':{'uuid':'abc',
                'primaryPhoneNumber':{'number':{'value':'+12025550123'}}}}}}
        value=ops.read(call,'list_customers',{'phone':'2025550199'})
        self.assertEqual(value['web']['searchCustomers'][0]['phone_numbers'],['+12025550123'])
        with self.assertRaises(ops.ReviewUnavailable):
            ops.read(lambda *a:{'customerService':{'search':{'customers':[{'uuid':'a'},{'uuid':'b'}]}}},
                     'list_customers',{'phone':'2025550199'})

    def test_address_scoped_newest_denial_and_pagination(self):
        def call(tool,args):
            self.assertEqual(tool,ops.QUERY)
            if args['id']=='get-primary-flip-for-address':
                return {'property':{'addressId':'home','primaryFlip':{'id':'older'}}}
            self.assertEqual(args['id'],'list-flips-for-address')
            page2 = args['variables']['flipsInput'].get('after')=='next'
            return {'property':{'id':'home','flips':{'nodes':[
                dict(id='older' if page2 else 'newest',state='LISTED' if page2 else 'DENIED',
                     hasQualifiedAcquisitionLead=page2)],
                'pageInfo':{'hasNextPage':not page2,'endCursor':'next'}}}}
        data=ops.read(call,'call_operation',{'operation_name':'ListRankedFlipsByAddress','variables':{'addressToken':'home'}})
        rows=data['webFlip']['listRankedFlipsForAddress']['rankedFlips']
        self.assertEqual([r['token'] for r in rows if r['isHighestRanked'] and r['isQualified']],['older'])

    def test_mismatched_or_incomplete_history_cannot_prove_absence(self):
        for data in ({'truncated':True,'preview':'partial'},{'errors':['denied']},{'status':'preview_only'}):
            with self.assertRaises(ValueError):
                notes.query(lambda *a:self.envelope(notes.READ,data),'search-acq-notes',{})

    @staticmethod
    def envelope(tool,data):
        return {'content':[{'type':'text','text':json.dumps(dict(tool=tool,data=data,environment='production'))}]}

    def test_edit_requires_preview_but_explicit_repost_appends_once(self):
        for edit in (True,False):
            calls=[]
            prior={'customer_url':URL,'note_id':'note','body_sha256':note_receipts.body_hash('old')}
            payload={'customer_url':URL,'corrected_note':True,'body_sha256':note_receipts.body_hash(BODY),
                     'binding':['call','revision'],'post_request_id':'post-one','explicit_repost':not edit,'update_receipt':prior if edit else None}
            op='UpdateCustomerNote' if edit else 'CreateCustomerNote'
            fields=['body','contextType']+(['id'] if edit else ['contextIdentifier','createdByToken'])
            def call(server,tool,args):
                self.assertEqual(server,'opendoor-opshub')
                calls.append(args)
                if tool==notes.READ:
                    data={'get-current-human':{'webHuman':{'getCurrentHuman':{'human':{'token':'fixture'}}}},
                          'get-customer':{'customerService':{'get':{'customer':{'uuid':'fixture'}}}},
                          'search-acq-notes':{'notes':{'searchNotes':{'notes':[
                              {'contextIdentifier':'fixture','id':'note','body':'old'}]}}}}[args['id']]
                elif tool=='flip_note_add':
                    self.assertFalse(edit)
                    self.assertNotIn('confirmed',args)
                    self.assertNotIn('createdByToken',args)
                    self.assertEqual(args['contextType'],'CONTACT')
                    self.assertEqual(args['contextIdentifier'],'fixture')
                    data={'id':'repost','body':BODY}
                elif tool=='opshub_describe_action':
                    data=dict(id=args['id'],kind='mutation',confirmedRequired=True,operationName=op,
                              variables=[{'name':k} for k in fields])
                elif args.get('confirmed') is True:
                    data={'notes':{'updateNote' if edit else 'createNote':{'note':{'id':'note'}}}}
                else:
                    values={**args['variables'],'body':BODY[:80]+'…'}
                    if not edit:
                        values['createdByToken']='[redacted]'
                    data=dict(status='preview_only',nothingChanged=True,action=dict(
                        actionId=args['id'],kind='mutation',operationName=op,variables=values))
                return self.envelope(tool,data)
            with patch.dict(os.environ,SKILL_ROUTER_CODEX_BIN='fixture',SKILL_ROUTER_CODEX_MODEL='fake'), \
                    patch.object(notes.app_server,'permission_settings',return_value={'approvalPolicy':'never'}), \
                    patch.object(notes.app_server,'client_lease') as lease:
                client = lease.return_value.__enter__.return_value
                client.direct_tools.return_value.__enter__.return_value.side_effect=call
                first=notes.corrected(BODY,payload)
                if not edit:
                    self.assertEqual(first['note_receipts'][0]['note_id'],'repost')
                    self.assertEqual(len(calls),2)
                    self.assertEqual(calls[0]['id'],'get-customer')
                    self.assertEqual(len(calls[1]['idempotencyKey']),64)
                    continue
                self.assertFalse(first['post_attempted'])
                approval=first['hosted_preview']
                for bad in ({'key':'other','time':approval['time']},{**approval,'time':0}):
                    self.assertFalse(notes.corrected(BODY,{**payload,'approval':bad})['post_attempted'])
                self.assertFalse(any(a.get('confirmed') for a in calls))
                result=notes.corrected(BODY,{**payload,'approval':approval})
                self.assertEqual(result['note_receipts'][0]['customer_url'],URL)
                self.assertEqual(sum(a.get('confirmed',False) for a in calls),1)
                self.assertEqual(calls[-2]['id'],'search-acq-notes')
                self.assertEqual(calls[-1]['variables'],calls[-3]['variables'])
