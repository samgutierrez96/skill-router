"""Synthetic merge UI lifecycle/HTTP tests; no live reads, writes or model calls."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state
import zendesk_merge as merges

CURRENT='5123456'
SOURCE='5123456'
TARGET='5123457'
VERSION='a'*20
NOTE='Same verified concern; preserve the unanswered follow-up.'


class FakeConnector:
    def __init__(self):
        self.calls=[];self.writes=[];self.fail=False;self.fail_preview=False
        self.verify_state='pending';self.stale=False;self.previous=False;self.wrong=False
        self.connection='b'*64

    def call(self, tool, args, expected_connection=None):
        self.calls.append((tool,copy.deepcopy(args),expected_connection))
        if expected_connection is not None and expected_connection!=self.connection:
            raise merges.ReviewUnavailable('Synthetic connection changed')
        if tool=='merge_tickets':
            if args.get('confirmed'):
                self.writes.append(copy.deepcopy(args));self.previous=True
                if self.fail:raise merges.ReviewUnavailable('Synthetic lost response')
                value={'status':'stale_or_missing_preview'} if self.stale else {
                    'status':'submitted','operation_id':'c'*32,
                    'source_ticket_id':int(SOURCE),'target_ticket_id':int(TARGET)}
            elif self.fail_preview:
                raise merges.ReviewUnavailable('Synthetic preview failure')
            elif self.previous:
                value={'status':'previous_attempt','operation_id':'c'*32,
                       'source_ticket_id':int(SOURCE),'target_ticket_id':int(TARGET)}
            else:
                value={'status':'preview','errors':[],
                    'source':{'id':int(SOURCE),'status':'open','requester_id':9,'subject':'Synthetic source'},
                    'target':{'id':int(TARGET),'status':'solved','requester_id':9,'subject':'Synthetic destination'},
                    'expected_source_updated_at':'source-stamp','expected_target_updated_at':'target-stamp'}
        elif tool=='get_merge_status':
            value={'status':self.verify_state,'operation_id':'c'*32,'source_ticket_id':int(SOURCE),
                'target_ticket_id':5123458 if self.wrong else int(TARGET),
                'source_status':'closed','target_status':'solved','private_reciprocal_notes_verified':True}
        else:raise AssertionError('Unexpected tool')
        return {'connection_id':self.connection,'operator_id':42,'result':value}


class MergeTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.path=Path(temp.name)/'merges.sqlite3';self.connector=FakeConnector();self.version=VERSION
        self.actions=merges.MergeActions(self.path,lambda:self.connector,self.context)

    def context(self,current,version):
        if current!=CURRENT or version!=self.version:
            raise merges.ReviewUnavailable('Synthetic chat changed')

    def prepare(self):return self.actions.prepare(CURRENT,SOURCE,TARGET,NOTE,VERSION)
    def submit(self,ready):return self.actions.submit(ready['approval_id'],ready['selection'],True)

    def test_preview_is_one_read_only_tool_and_does_not_reopen_solved_destination(self):
        ready=self.prepare()
        self.assertEqual(ready['state'],'ready');self.assertEqual(ready['preview']['target']['status'],'solved')
        self.assertEqual(len(self.connector.calls),1);self.assertNotIn('confirmed',self.connector.calls[0][1])
        self.assertEqual(self.connector.writes,[])
        self.assertEqual(self.path.stat().st_mode & 0o777,0o600)

    def test_exact_approved_selection_submits_once_with_server_retained_stamps(self):
        ready=self.prepare();sent=self.submit(ready)
        self.assertEqual(sent['state'],'pending')
        self.assertEqual(self.submit(ready)['state'],'pending');self.assertEqual(len(self.connector.writes),1)
        self.assertEqual(self.connector.writes[0],{'source_ticket_id':int(SOURCE),'target_ticket_id':int(TARGET),
            'internal_note':NOTE,'confirmed':True,'expected_source_updated_at':'source-stamp',
            'expected_target_updated_at':'target-stamp'})

    def test_previewing_again_after_submission_returns_receipt_not_fresh_approval(self):
        ready=self.prepare();self.submit(ready);before=len(self.connector.calls)
        again=self.prepare()
        self.assertEqual(again['approval_id'],ready['approval_id']);self.assertEqual(again['state'],'pending')
        self.assertEqual(len(self.connector.calls),before)

    def test_no_confirmation_no_write(self):
        ready=self.prepare()
        with self.assertRaises(merges.ReviewUnavailable):self.actions.submit(ready['approval_id'],ready['selection'],False)
        self.assertEqual(self.connector.writes,[])

    def test_edited_direction_note_context_or_extra_public_field_cannot_submit(self):
        for key,value in [('source_ticket_id',TARGET),('target_ticket_id','5123458'),
                          ('internal_note','Different note'),('context_version','d'*20),('public_reply','No')]:
            ready=self.prepare();selected={**ready['selection'],key:value}
            with self.subTest(key=key),self.assertRaises(merges.ReviewUnavailable):
                self.actions.submit(ready['approval_id'],selected,True)
        self.assertEqual(self.connector.writes,[])

    def test_saved_chat_changes_or_expired_review_block_writes(self):
        ready=self.prepare();self.version='d'*20
        with self.assertRaises(merges.ReviewUnavailable):self.submit(ready)
        self.version=VERSION
        with patch.object(merges.time,'time',return_value=ready['expires_at']+1):
            self.assertEqual(self.submit(ready)['state'],'stale')
        self.assertEqual(self.connector.writes,[])

    def test_parallel_distinct_approvals_for_one_source_cannot_double_submit(self):
        one=self.prepare();two=self.prepare();self.submit(one)
        with self.assertRaises(merges.ReviewUnavailable):self.submit(two)
        self.assertEqual(len(self.connector.writes),1)

    def test_connection_change_is_unconfirmed_and_no_write(self):
        ready=self.prepare();self.connector.connection='e'*64
        self.assertEqual(self.submit(ready)['state'],'unconfirmed');self.assertEqual(self.connector.writes,[])

    def test_proven_pre_tool_connection_change_allows_fresh_preview_not_blind_retry(self):
        ready=self.prepare()
        with patch.object(self.connector,'call',side_effect=merges.MergeConnectionChanged('Changed before tool start')):
            self.assertEqual(self.submit(ready)['state'],'stale')
        self.assertEqual(self.connector.writes,[])
        self.assertEqual(self.prepare()['state'],'ready')

    def test_lost_response_is_recovered_read_only_without_replaying_merge(self):
        ready=self.prepare();self.connector.fail=True
        self.assertEqual(self.submit(ready)['state'],'unconfirmed')
        self.connector.verify_state='completed'
        receipt=self.actions.verify(ready['approval_id'],CURRENT)
        self.assertEqual(receipt['state'],'completed');self.assertEqual(len(self.connector.writes),1)
        self.assertTrue(all(not args.get('confirmed') for tool,args,_ in self.connector.calls[2:] if tool=='merge_tickets'))

    def test_previous_chat_merge_is_verified_instead_of_repeated(self):
        self.connector.previous=True;self.connector.verify_state='completed'
        receipt=self.prepare();self.assertEqual(receipt['state'],'completed')
        self.assertEqual(self.connector.writes,[])

    def test_different_actual_destination_is_not_a_success_for_requested_direction(self):
        self.connector.previous=True;self.connector.verify_state='completed';self.connector.wrong=True
        self.assertEqual(self.prepare()['state'],'unconfirmed');self.assertEqual(self.connector.writes,[])

    def test_queued_unknown_or_failed_verification_never_claims_complete_or_retries(self):
        ready=self.prepare();self.submit(ready)
        for status,state in [('pending','pending'),('unknown','unconfirmed'),('needs_review','unconfirmed')]:
            self.connector.verify_state=status
            self.assertEqual(self.actions.verify(ready['approval_id'],CURRENT)['state'],state)
        self.assertEqual(len(self.connector.writes),1)

    def test_completed_requires_exact_pair_closed_source_and_private_notes(self):
        for change in ({'source_status':'open'},{'private_reciprocal_notes_verified':False},
                       {'source_ticket_id':None},{'target_ticket_id':5123458}):
            ready=self.prepare()
            row={'selection':ready['selection']}
            result={'status':'completed','source_ticket_id':int(SOURCE),'target_ticket_id':int(TARGET),
                'source_status':'closed','private_reciprocal_notes_verified':True,**change}
            self.actions._apply(row,result)
            self.assertEqual(row['state'],'unconfirmed')

    def test_opening_destination_reconciles_original_uncertain_attempt_read_only(self):
        ready=self.actions.prepare(CURRENT,SOURCE,TARGET,NOTE,VERSION,
            draft={'customer_reply':'Unsent reply','internal_note':'Unsent note'},followup=True)
        self.connector.fail=True;self.submit(ready)
        self.assertIsNotNone(self.actions.gate(TARGET))
        self.connector.verify_state='completed'
        result=self.actions.current(TARGET)
        self.assertEqual(result['state'],'completed')
        self.assertEqual(result['follow_up']['state'],'decision')
        self.assertEqual(result['selection']['ticket_id'],CURRENT)
        self.assertIsNone(self.actions.gate(TARGET),'Normal reviewed reply does not require draft regeneration')
        self.assertIsNotNone(self.actions.gate(SOURCE))
        before=len(self.connector.calls)
        self.assertEqual(self.actions.current(TARGET)['state'],'completed')
        self.assertEqual(len(self.connector.calls),before,'Verified local receipts do not need repeated connector reads')
        self.assertEqual(len(self.connector.writes),1)
        self.assertIsNone(self.actions.current('5123459'))

    def test_completed_receipt_cannot_be_downgraded_by_late_pending_read(self):
        ready=self.prepare();self.submit(ready);self.connector.verify_state='completed'
        self.actions.verify(ready['approval_id'],CURRENT)
        self.connector.verify_state='pending'
        self.assertEqual(self.actions.verify(ready['approval_id'],CURRENT)['state'],'completed')

    def test_cross_ticket_review_and_malformed_directions_fail_closed(self):
        ready=self.prepare()
        with self.assertRaises(merges.ReviewUnavailable):self.actions.verify(ready['approval_id'],TARGET)
        for src,dst,note in [(SOURCE,SOURCE,NOTE),('https://example.invalid',TARGET,NOTE),('5123458',TARGET,NOTE),
                             (SOURCE,TARGET,''),(True,TARGET,NOTE)]:
            with self.subTest(src=src,dst=dst),self.assertRaises((merges.ReviewUnavailable,ValueError)):
                self.actions.prepare(CURRENT,src,dst,note,VERSION)
        self.assertEqual(self.connector.writes,[])


class MergeHTTPTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=self.httpd.serve_forever,daemon=True).start()
        self.addCleanup(self.httpd.server_close);self.addCleanup(self.httpd.shutdown)
        self.origin=f'http://127.0.0.1:{self.httpd.server_port}'

    def request(self,data,headers=None):
        conn=HTTPConnection('127.0.0.1',self.httpd.server_port,timeout=5)
        conn.request('POST','/api/zendesk-merge',json.dumps(data),headers={
            'Content-Type':'application/json','Origin':self.origin,**(headers or {})})
        response=conn.getresponse();code=response.status;payload=json.loads(response.read());conn.close()
        return code,payload

    def test_local_origin_exact_schema_and_explicit_confirmation_are_required(self):
        selection={'ticket_id':CURRENT,'source_ticket_id':SOURCE,'target_ticket_id':TARGET,
                   'internal_note':NOTE,'context_version':VERSION}
        with patch.object(merges.MergeActions,'prepare',return_value={'status':'finished','state':'ready'}) as preview, \
             patch.object(merges.MergeActions,'submit',return_value={'status':'finished','state':'pending'}) as submit, \
             patch.object(server,'run_project',side_effect=AssertionError('No model')):
            self.assertEqual(self.request({'action':'preview',**selection})[0],200)
            preview.assert_called_once_with(CURRENT,SOURCE,TARGET,NOTE,VERSION)
            payload={'action':'submit','ticket_id':CURRENT,'approval_id':'a'*32,'selection':selection,'confirmed':True}
            self.assertEqual(self.request(payload)[0],200);submit.assert_called_once();submit.reset_mock()
            for headers in [{'Origin':''},{'Origin':'https://attacker.invalid'},
                            {'Host':'attacker.invalid'},{'Sec-Fetch-Site':'cross-site'}]:
                self.assertEqual(self.request(payload,headers)[0],403)
            for malformed in [{**payload,'public_reply':'No'},{**payload,'status':'closed'},
                              {**payload,'ticket_id':TARGET},{'action':'merge','ticket_id':CURRENT}]:
                self.assertEqual(self.request(malformed)[0],400)
            submit.assert_not_called()

    def test_context_binding_does_not_create_or_resume_a_chat(self):
        with self.assertRaises(merges.ReviewUnavailable):server.merge_chat_context(CURRENT,VERSION)
        self.assertEqual(server._ticket_chats.items,{})
        chat=server._ticket_chats.open(CURRENT)
        server.merge_chat_context(CURRENT,chat['context_version'])
        with self.assertRaises(merges.ReviewUnavailable):server.merge_chat_context(CURRENT,VERSION)

    def test_v3_review_reopen_and_privacy_approval_routes_keep_exact_schema(self):
        selection={'ticket_id':CURRENT,'source_ticket_id':SOURCE,'target_ticket_id':TARGET,
                   'internal_note':NOTE,'context_version':VERSION}
        draft={'customer_reply':'Synthetic unsent reply','internal_note':'Synthetic unsent note'}
        with patch.object(merges.MergeActions,'prepare',return_value={'status':'finished','state':'blocked'}) as prepare, \
             patch.object(merges.MergeActions,'reopen_source',return_value={'status':'finished','state':'stale'}) as reopen, \
             patch.object(merges.MergeActions,'submit',return_value={'status':'finished','state':'pending'}) as submit:
            payload={'action':'preview',**selection,'flow_version':3,'draft':draft,'prefer_newer':True}
            self.assertEqual(self.request(payload)[0],200)
            prepare.assert_called_once_with(CURRENT,SOURCE,TARGET,NOTE,VERSION,draft=draft,
                followup=True,review_options=True,prefer_newer=True)
            self.assertEqual(self.request({**payload,'prefer_newer':'yes'})[0],400)
            approved={'action':'reopen_source','ticket_id':CURRENT,'approval_id':'a'*32,'selection':selection,'confirmed':True}
            self.assertEqual(self.request(approved)[0],200)
            reopen.assert_called_once_with('a'*32,CURRENT,selection,True)
            self.assertEqual(self.request({**approved,'action':'submit','approved_collaborator_ids':[7]})[0],200)
            submit.assert_called_once_with('a'*32,selection,True,[7])
            self.assertEqual(self.request({**approved,'target_ticket_id':'5123458'})[0],400)

    def test_v4_requester_review_and_separate_approvals_keep_exact_schema(self):
        selection={'ticket_id':CURRENT,'source_ticket_id':SOURCE,'target_ticket_id':TARGET,
                   'internal_note':NOTE,'context_version':VERSION}
        draft={'customer_reply':'Unsent reply','internal_note':'Unsent note'}
        with patch.object(merges.MergeActions,'prepare',return_value={'status':'finished'}) as prepare, \
             patch.object(merges.MergeActions,'submit',return_value={'status':'finished'}) as submit, \
             patch.object(merges.MergeActions,'reopen_source',return_value={'status':'finished'}) as reopen:
            payload={'action':'preview',**selection,'flow_version':4,'draft':draft,'prefer_newer':False}
            self.assertEqual(self.request(payload)[0],200)
            prepare.assert_called_once_with(CURRENT,SOURCE,TARGET,NOTE,VERSION,draft=draft,
                followup=True,review_options=True,prefer_newer=False,review_requesters=True)
            self.assertEqual(self.request({**payload,'prefer_newer':True})[0],400)
            approved={'action':'submit','ticket_id':CURRENT,'approval_id':'a'*32,'selection':selection,
                      'confirmed':True,'approved_collaborator_ids':[7],'approved_requester_ids':[41,42]}
            self.assertEqual(self.request(approved)[0],200)
            submit.assert_called_once_with('a'*32,selection,True,[7],[41,42])
            self.assertEqual(self.request({**approved,'public_reply':'Not authorized'})[0],400)
            reopen_payload={k:v for k,v in approved.items() if k!='approved_collaborator_ids'}
            reopen_payload['action']='reopen_source'
            self.assertEqual(self.request(reopen_payload)[0],200)
            reopen.assert_called_once_with('a'*32,CURRENT,selection,True,[41,42])
            self.assertEqual(self.request({**reopen_payload,'ticket_id':TARGET})[0],400)


if __name__=='__main__':unittest.main()
