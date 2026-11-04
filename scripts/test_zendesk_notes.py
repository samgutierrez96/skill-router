"""Synthetic approved-private-note actions. No real Zendesk writes."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import zendesk_notes as notes
from test_support import isolate_app_state

BODY='Synthetic private note.'


class FakeAPI:
    session_hash='synthetic-session'
    def __init__(self):
        self.stamp='2026-11-03T15:00:00Z';self.actor_id=42;self.writes=[];self.saved=[]
        self.context_error=False;self.write_error=None;self.readback_error=False
        self.wait=None;self.started=threading.Event()

    def context(self,number):
        if self.context_error:raise notes.ReviewUnavailable('Synthetic read failed')
        value={'ticket_id':number,'subject':'Synthetic request','ticket_status':'open','stamp':self.stamp,
            'actor':{'id':self.actor_id,'name':'Alex Agent','email':'agent@example.invalid','role':'agent'},
            'requester':{'id':43,'name':'Jordan Example','email':'requester@example.invalid'}}
        value['fingerprint']=notes.digest(value)
        return value

    def put_note(self,row):
        self.writes.append(copy.deepcopy(row));self.started.set()
        if self.wait:self.wait.wait(3)
        audit={'id':77,'ticket_id':int(row['ticket_id']),'author_id':row['context']['actor']['id'],
            'metadata':{'custom':{'skill_router_note_action':row['id']}},
            'events':[{'id':88,'type':'Comment','body':row['body'],'public':False}]}
        if self.write_error is not notes.NoteConflict:self.saved.append(audit)
        if self.write_error:raise self.write_error('Synthetic uncertain write')
        return {'audit':audit}

    def audits(self,number):
        if self.readback_error:raise notes.ReviewUnavailable('Synthetic readback failed')
        return copy.deepcopy(self.saved)

    def _request(self,method,path):
        assert method=='GET' and path=='/api/v2/users/me.json'
        return {'user':{'id':self.actor_id}}


class NoteTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.path=Path(self.directory.name)/'actions.sqlite3';self.api=FakeAPI()
        self.actions=notes.NoteActions(self.path,lambda:self.api)

    def ready(self):return self.actions.prepare('5123456',BODY)
    def post(self,row,body=BODY):return self.actions.submit(row['approval_id'],'5123456',body)

    def test_review_reads_only_then_explicit_approval_posts_private_note_once(self):
        row=self.ready();self.assertEqual(row['state'],'ready');self.assertEqual(self.api.writes,[])
        result=self.post(row)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(result['comment_id'],88)
        self.assertFalse(result['public']);self.assertFalse(result['status_change_requested'])
        self.assertEqual(len(self.api.writes),1)
        self.assertEqual(self.post(row)['state'],'confirmed');self.assertEqual(len(self.api.writes),1)
        self.assertEqual(self.path.stat().st_mode & 0o777,0o600)

    def test_wrong_ticket_and_edited_body_never_write(self):
        row=self.ready()
        with self.assertRaises(notes.ReviewUnavailable):self.actions.submit(row['approval_id'],'5123457',BODY)
        with self.assertRaises(notes.NoteConflict):self.post(row,'An edited note.')
        self.assertEqual(self.api.writes,[])

    def test_changed_stamp_agent_or_session_consumes_approval_without_write(self):
        for field in ('stamp','actor_id','session_hash'):
            with self.subTest(field=field):
                row=self.ready();old=getattr(self.api,field)
                setattr(self.api,field,99 if field=='actor_id' else 'changed')
                self.assertEqual(self.post(row)['state'],'stale')
                self.assertEqual(self.api.writes,[]);setattr(self.api,field,old)

    def test_expired_or_failed_preflight_never_writes(self):
        row=self.ready()
        with patch.object(notes.time,'time',return_value=time.time()+301):self.assertEqual(self.post(row)['state'],'stale')
        row=self.ready();self.api.context_error=True
        self.assertEqual(self.post(row)['state'],'stale');self.assertEqual(self.api.writes,[])

    def test_timeout_is_durable_and_verification_never_replays(self):
        row=self.ready();self.api.write_error=TimeoutError
        self.assertEqual(self.post(row)['state'],'unconfirmed')
        reopened=notes.NoteActions(self.path,lambda:self.api)
        self.assertEqual(reopened.submit(row['approval_id'],'5123456',BODY)['state'],'unconfirmed')
        with self.assertRaises(notes.NoteUnconfirmed):reopened.prepare('5123456','Another note')
        self.assertEqual(reopened.verify(row['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_http_success_without_readback_is_not_a_confirmed_receipt(self):
        row=self.ready();self.api.readback_error=True
        self.assertEqual(self.post(row)['state'],'unconfirmed')
        self.assertEqual(self.post(row)['state'],'unconfirmed');self.assertEqual(len(self.api.writes),1)

    def test_collision_is_stale_not_an_automatic_retry(self):
        row=self.ready();self.api.write_error=notes.NoteConflict
        self.assertEqual(self.post(row)['state'],'stale')
        self.assertEqual(self.post(row)['state'],'stale');self.assertEqual(len(self.api.writes),1)

    def test_concurrent_duplicate_approvals_and_double_clicks_do_not_duplicate(self):
        first=self.ready();second=self.ready()
        self.api.wait=threading.Event()
        results=[]
        worker=threading.Thread(target=lambda:results.append(self.post(first)));worker.start()
        self.assertTrue(self.api.started.wait(2))
        self.assertEqual(self.post(first)['state'],'submitting')
        with self.assertRaises(notes.NoteUnconfirmed):self.post(second)
        self.api.wait.set();worker.join(3);self.assertFalse(worker.is_alive())
        self.assertEqual(results[0]['state'],'confirmed')
        self.assertEqual(self.post(second)['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_confirmed_receipt_cannot_be_downgraded_by_late_failure(self):
        row=self.ready();self.post(row)
        with self.actions._connect() as db:stored=self.actions._load(db,row['approval_id'],'5123456')
        self.assertEqual(self.actions._state(stored,'unconfirmed')['state'],'confirmed')

    def test_audit_must_match_marker_ticket_actor_body_and_private_flag(self):
        row=self.ready();self.post(row)
        with self.actions._connect() as db:stored=self.actions._load(db,row['approval_id'],'5123456')
        original=self.api.saved[0]
        for change in ('marker','ticket','actor','body','public'):
            audit=copy.deepcopy(original)
            if change=='marker':audit['metadata']['custom']['skill_router_note_action']='not-this-action'
            if change=='ticket':audit['ticket_id']=5123457
            if change=='actor':audit['author_id']=99
            if change=='body':audit['events'][0]['body']='Different note'
            if change=='public':audit['events'][0]['public']=True
            self.assertIsNone(self.actions._match(stored,audit))

    def test_recovery_after_crash_never_replays_inflight_write(self):
        row=self.ready()
        with self.actions._connect() as db:
            stored=self.actions._load(db,row['approval_id'],'5123456');stored['state']='submitting';self.actions._save(db,stored)
        reopened=notes.NoteActions(self.path,lambda:self.api)
        self.assertEqual(reopened.submit(row['approval_id'],'5123456',BODY)['state'],'submitting')
        self.assertEqual(reopened.verify(row['approval_id'],'5123456')['state'],'unconfirmed')
        self.assertEqual(self.api.writes,[])

    def test_note_validation_and_receipts_remain_ticket_scoped(self):
        for body in ('','   ','```\nbody\n```','x'*12001,None):
            with self.assertRaises(notes.ReviewUnavailable):self.actions.prepare('5123456',body)
        row=self.ready();self.post(row)
        self.assertEqual(self.actions.receipts('5123457')['actions'],[])
        self.assertEqual(len(self.actions.receipts('5123456')['actions']),1)
        self.assertEqual(self.actions.prepare('5123456',BODY)['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_api_payload_contains_only_private_note_stamp_actor_and_audit_marker(self):
        api=object.__new__(notes.NoteAPI);captured=[]
        api._request=lambda *args:captured.append(args) or {}
        row=self.ready()
        with self.actions._connect() as db:stored=self.actions._load(db,row['approval_id'],'5123456')
        api.put_note(stored)
        method,path,payload=captured[0]
        self.assertEqual((method,path),('PUT','/api/v2/tickets/5123456.json'))
        self.assertEqual(set(payload['ticket']),{'comment','safe_update','updated_stamp','metadata'})
        self.assertIs(payload['ticket']['comment']['public'],False)
        self.assertTrue(payload['ticket']['safe_update'])
        self.assertEqual(payload['ticket']['updated_stamp'],self.api.stamp)

    def test_live_context_validation_checks_actor_requester_ticket_and_stamp(self):
        api=object.__new__(notes.NoteAPI)
        actor={'id':42,'name':'Alex Agent','email':'agent@example.invalid','role':'agent','active':True}
        ticket={'id':5123456,'status':'open','requester_id':43,'updated_at':self.api.stamp,'subject':'Synthetic request'}
        requester={'id':43,'name':'Jordan Example','email':'requester@example.invalid'}
        def read(method,path):
            self.assertEqual(method,'GET')
            return {'user':actor} if '/users/me.' in path else {'user':requester} if '/users/' in path else {'ticket':ticket}
        api._request=read
        self.assertEqual(api.context('5123456')['actor']['id'],42)
        cases=[(actor,'role','end-user'),(actor,'id',True),(actor,'active',False),
            (ticket,'id',5123457),(ticket,'updated_at','unknown'),(ticket,'status','closed'),(requester,'id',44)]
        for obj,key,value in cases:
            old=obj[key];obj[key]=value
            with self.subTest(key=key,value=value),self.assertRaises(notes.ReviewUnavailable):api.context('5123456')
            obj[key]=old

    def test_api_write_boundary_rejects_public_comments_and_status_changes(self):
        api=object.__new__(notes.NoteAPI)
        with patch.object(notes.urllib.request,'Request',side_effect=AssertionError('No HTTP')):
            for payload in [
                {'ticket':{'comment':{'body':BODY,'public':True,'author_id':42},'safe_update':True,'updated_stamp':self.api.stamp,'metadata':{'skill_router_note_action':'a'*32}}},
                {'ticket':{'status':'solved'}},
            ]:
                with self.assertRaises(notes.ReviewUnavailable):api._request('PUT','/api/v2/tickets/5123456.json',payload)
            with self.assertRaises(notes.ReviewUnavailable):api._request('PUT','/api/v2/users/43.json',{})


class NoteHTTPTests(unittest.TestCase):
    def setUp(self):isolate_app_state(self)

    def test_exact_local_origin_and_explicit_note_only_action_are_required(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        origin=f'http://127.0.0.1:{httpd.server_port}'
        def request(data,headers=None):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/zendesk-notes',json.dumps(data),headers={'Content-Type':'application/json','Origin':origin,**(headers or {})})
            response=conn.getresponse();code=response.status;data=json.loads(response.read());conn.close();return code,data
        with patch.object(notes.NoteActions,'prepare',return_value={'status':'finished','state':'ready'}) as prepare, \
             patch.object(notes.NoteActions,'submit',return_value={'status':'finished','state':'confirmed'}) as submit, \
             patch.object(server,'run_project',side_effect=AssertionError('No AI')):
            self.assertEqual(request({'action':'prepare_note','ticket_id':'5123456','body':BODY})[0],200)
            prepare.assert_called_once_with('5123456',BODY)
            self.assertEqual(request({'action':'post_note','ticket_id':'5123456','approval_id':'a'*32,'body':BODY})[0],200)
            submit.assert_called_once_with('a'*32,'5123456',BODY);submit.reset_mock()
            for data in [dict(action='send_reply',ticket_id='5123456',body=BODY),
                dict(action='post_note',ticket_id='5123456',approval_id='a'*32,body=BODY,status='solved'),
                dict(action='post_note',ticket_id='5123456',approval_id='a'*32,body=BODY,public=True)]:
                self.assertEqual(request(data)[0],400)
            for headers in [{'Origin':''},{'Origin':'https://attacker.invalid'},{'Host':'attacker.invalid'}, {'Sec-Fetch-Site':'cross-site'}]:
                self.assertEqual(request({'action':'post_note','ticket_id':'5123456','approval_id':'a'*32,'body':BODY},headers)[0],403)
            submit.assert_not_called()


if __name__=='__main__':unittest.main()
