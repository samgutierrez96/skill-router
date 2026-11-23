"""Same-origin private API, real local persistence, no customer connectors."""
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
import threading
import unittest
sys.path[:0]=[str(Path(__file__).resolve().parents[1]),str(Path(__file__).resolve().parent)]
import server
from test_support import isolate_app_state
from test_macro_learning import PHRASE


class LearningHttpTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        self.thread=threading.Thread(target=self.httpd.serve_forever,daemon=True);self.thread.start()
        self.addCleanup(self.httpd.server_close);self.addCleanup(self.httpd.shutdown)
        self.origin='http://127.0.0.1:'+str(self.httpd.server_port)

    def request(self, payload=None, *, origin=True, method=None, extra=None):
        connection=HTTPConnection('127.0.0.1',self.httpd.server_port)
        headers={'Content-Type':'application/json',**(extra or {})}
        if origin:headers['Origin']=self.origin if origin is True else origin
        body=None if payload is None else json.dumps(payload)
        connection.request(method or ('GET' if payload is None else 'POST'),'/api/macro-learning',body,headers)
        response=connection.getresponse();data=json.loads(response.read());status=response.status;connection.close()
        return status,data

    def seed(self, *, hook=False):
        if hook:server._chat_history.on_finish=server.observe_macro_history
        for i in range(3):
            server._chat_history.start(str(i),PHRASE,{'workflow_route':'xa-notes'})
            server._chat_history.finish(str(i),{'status':'finished','notes_chat':{'call_id':'synthetic-'+str(i)}})

    def test_get_is_private_read_only_and_does_not_initialize_chat_history(self):
        self.assertFalse(server._chat_history.path.exists());self.assertFalse(server._macro_learning.path.exists())
        status,data=self.request();self.assertEqual(status,200);self.assertEqual(data['patterns'],[])
        self.assertFalse(server._chat_history.path.exists());self.assertFalse(server._macro_learning.path.exists())
        status,data=self.request(origin='https://example.invalid');self.assertEqual(status,403);self.assertNotIn('patterns',data)
        self.assertEqual(self.request(extra={'Sec-Fetch-Site':'cross-site'})[0],403)

    def test_new_completed_calls_collect_but_do_not_approve_or_post(self):
        self.seed(hook=True)
        status,data=self.request();self.assertEqual(status,200);self.assertEqual(data['pending_count'],1)
        self.assertEqual(data['approved'],[]);self.assertFalse(data['collection_warning'])
        proposal=data['patterns'][0]
        payload={'action':'approve','id':proposal['id'],'expected_version':proposal['version'],
                 'label':'showing appointment question','body':'agent asked about the showing appointment',
                 'phrase':proposal['phrase'],'kind':'reason'}
        self.assertEqual(self.request(payload,origin=False)[0],403)
        status,data=self.request(payload);self.assertEqual(status,200);self.assertEqual(len(data['approved']),1)
        self.assertEqual(self.request(payload)[0],409,'The same old approval cannot be replayed')
        self.assertEqual(len(server._chat_history.list()),3)

    def test_saved_review_is_explicit_idempotent_and_never_replays(self):
        self.seed()
        before=server._chat_history.path.read_bytes()
        self.assertEqual(self.request()[1]['pending_count'],0)
        status,data=self.request({'action':'review_saved'});self.assertEqual(status,200);self.assertEqual(data['new_observations'],3)
        self.assertEqual(self.request({'action':'review_saved'})[1]['new_observations'],0)
        self.assertEqual(server._chat_history.path.read_bytes(),before)
        self.assertEqual(self.request({'action':'review_saved','run':True})[0],409)

    def test_invalid_storage_has_a_concrete_failure_without_reset(self):
        server._macro_learning.path.write_text('invalid synthetic data')
        status,data=self.request();self.assertEqual(status,409);self.assertNotIn('approved',data)
        self.assertEqual(server._macro_learning.path.read_text(),'invalid synthetic data')


if __name__=='__main__':unittest.main()
