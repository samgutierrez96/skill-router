"""Synthetic linked closed-ticket history; no live connections or mutations."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import related_ticket_messages as history
import server
from test_support import isolate_app_state


class RelatedHistoryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.calls=[]
        self.tickets={number:{'id':number,'status':status,'requester_id':42,
            'requester':{'name':'Alex Example','email':'alex@example.invalid','phone':'+12025550142'}}
            for number,status in ((5123456,'open'),(5123457,'closed'),(5123458,'solved'))}
        self.comments=[{'id':1,'author_id':42,'public':True,'body':'Historical question',
                'created_at':'2026-11-28T12:00:00Z'},
            {'id':2,'author_id':43,'public':True,'body':'Historical public reply',
                'created_at':'2026-11-28T12:01:00Z'},
            {'id':3,'author_id':43,'public':False,'body':'PRIVATE SENTINEL'}]

    def read(self,name,args):
        self.calls.append((name,args))
        if name=='get_ticket':return {'ticket':copy.deepcopy(self.tickets[args['ticket_id']])}
        if name=='get_ticket_comments':return {'ticket_id':args['ticket_id'],'comments':copy.deepcopy(self.comments)}
        self.fail('Unexpected tool '+name)

    def run_read(self,ids=None):
        return history.read_threads('5123456',ids or ['5123457'],self.read)

    def test_closed_and_solved_history_are_readable_and_never_submission_evidence(self):
        result=self.run_read(['5123457','5123458'])
        self.assertEqual([row['status'] for row in result['tickets']],['closed','solved'])
        self.assertTrue(result['read_only'])
        self.assertEqual(result['requester_id'],42)
        self.assertEqual(result['tickets'][0]['customer_author_ids'],[42])
        self.assertEqual([row['id'] for row in result['tickets'][0]['comments']],[1,2])
        self.assertNotIn('PRIVATE',json.dumps(result))
        self.assertNotIn('review_id',result)
        self.assertNotIn('incoming_id',result['tickets'][0])
        self.assertEqual([name for name,_ in self.calls],['get_ticket','get_ticket','get_ticket_comments','get_ticket','get_ticket_comments'])

    def test_same_name_or_property_or_conflicting_contact_never_connects(self):
        candidate=self.tickets[5123457]
        candidate['requester_id']=99
        for contact in ({'name':'Alex Example'},{'name':'Alex Example','email':'other@example.invalid'},
                {'email':'alex@example.invalid','phone':'+12025550199'}):
            with self.subTest(contact=contact):
                self.calls=[];candidate['requester']=contact
                result=self.run_read()
                self.assertEqual(result['tickets'],[])
                self.assertIn('Requester match',result['unavailable'][0]['message'])
                self.assertNotIn('get_ticket_comments',[name for name,_ in self.calls])

    def test_exact_current_contact_can_verify_an_old_requester_id(self):
        self.tickets[5123457]['requester_id']=99
        self.assertEqual(len(self.run_read()['tickets']),1)
        self.tickets[5123457]['requester'].pop('email')
        self.assertEqual(len(self.run_read()['tickets']),1)
        self.tickets[5123457]['requester']['phone']='2025550142'
        self.assertEqual(self.run_read()['tickets'],[])

    def test_requester_id_alone_matches_but_nested_id_cannot_conflict(self):
        self.tickets[5123457]['requester']={}
        self.assertEqual(len(self.run_read()['tickets']),1)
        self.tickets[5123457]['requester']={'id':99}
        self.assertEqual(self.run_read()['tickets'],[])
        self.tickets[5123456]['requester_id']=True
        with self.assertRaises(history.ReviewUnavailable):self.run_read()

    def test_wrong_ticket_and_thread_binding_and_missing_history_stay_unavailable(self):
        original=self.read
        for response in ({'ticket_id':5123458,'comments':self.comments},{'comments':None}):
            with self.subTest(response=response),patch.object(self,'read',side_effect=lambda name,args:
                    response if name=='get_ticket_comments' else original(name,args)):
                result=self.run_read()
                self.assertEqual(result['tickets'],[])
                self.assertEqual(len(result['unavailable']),1)
        self.tickets[5123457]['id']=5123458
        self.assertEqual(self.run_read()['tickets'],[])

    def test_public_history_is_bounded_and_truncation_is_visible(self):
        self.comments=[{**self.comments[0],'id':i+1,'body':'x'*7000} for i in range(20)]
        result=self.run_read()['tickets'][0]
        self.assertEqual(sum(len(row['body']) for row in result['comments']),24000)
        self.assertTrue(all(row['truncated'] for row in result['comments']))
        self.assertEqual(result['omitted_comments'],16)
        self.comments=[{**self.comments[0],'id':i+1,'body':'Short history'} for i in range(20)]
        self.assertEqual(len(self.run_read()['tickets'][0]['comments']),12)

    def test_duplicate_comment_ids_do_not_create_repeated_bubbles(self):
        self.comments=self.comments*2
        self.assertEqual([row['id'] for row in self.run_read()['tickets'][0]['comments']],[1,2])

    def test_partial_pages_are_labelled_and_error_payloads_are_never_history(self):
        original=self.read
        for fields in ({'has_more':True},{'count':100},{'meta':{'has_more':True}}):
            with self.subTest(fields=fields),patch.object(self,'read',side_effect=lambda name,args:
                    {**original(name,args),**fields} if name=='get_ticket_comments' else original(name,args)):
                self.assertTrue(self.run_read()['tickets'][0]['partial'])
        for fields in ({'error':'Unavailable'},{'_dry_run':True},{'isError':True}):
            with self.subTest(fields=fields),patch.object(self,'read',side_effect=lambda name,args:
                    {**original(name,args),**fields} if name=='get_ticket_comments' else original(name,args)):
                self.assertEqual(self.run_read()['tickets'],[])

    def test_invalid_scope_is_rejected_before_any_reads(self):
        for ids in ([],None,'5123457',['5123456'],['5123457']*4,[True],['https://example.invalid']):
            with self.subTest(ids=ids),self.assertRaises(history.ReviewUnavailable):
                history.read_threads('5123456',ids,self.read)
        self.assertEqual(self.calls,[])

    def test_route_is_read_only_and_does_not_save_or_resume_a_chat(self):
        http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
        try:
            with patch.object(history.client,'call',side_effect=self.read),patch.object(server,'run_owned_project') as run:
                conn=HTTPConnection(*http.server_address)
                conn.request('POST','/api/zendesk-review',json.dumps({'action':'related-threads',
                    'ticket_id':'5123456','related_ticket_ids':['5123457']}),{'Content-Type':'application/json'})
                response=conn.getresponse();result=json.loads(response.read());conn.close()
                self.assertEqual(response.status,200)
                self.assertEqual(result['tickets'][0]['status'],'closed')
                run.assert_not_called()
        finally:
            http.shutdown();http.server_close();thread.join()


if __name__=='__main__':unittest.main()
