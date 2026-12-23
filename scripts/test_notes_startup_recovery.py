"""Durable startup/dispatch evidence. Synthetic records and fixture HTTP only."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

import server
import workflow_resume
from chat_history import ChatHistory
from test_support import isolate_app_state


class NotesStartupRecoveryTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.query = '+1 202-555-0123 Synthetic caller. Post it.'

    def start(self, request_id='original', **payload):
        self.history.start(request_id, self.query, {'workflow_route':'xa-notes', **payload})
        return self.history.items[request_id]

    def retry(self, row, request_id='retry'):
        return {'query':'retry', 'workflow_route':'xa-notes', 'request_id':request_id,
            'notes_startup_retry':{'request_id':row['id'], 'updated_at':row['updatedAt']},
            'chat_binding':{'request_id':row['id'],
                'original_workflow_id':server.chat_continuity.original_workflow(self.history,row)}}

    def test_restart_before_dispatch_keeps_original_request_and_in_app_retry(self):
        self.start()
        self.history.mark_notes_preflight('original')
        restored = ChatHistory(self.history.path)
        row = restored.items['original']
        self.assertEqual(row['state'], 'error')
        self.assertFalse(row['data']['request_started'])
        self.assertFalse(row['data']['turn_submitted'])
        self.assertEqual(row['data']['recovery_action'], 'new_call')
        self.assertIn('before this note started', row['data']['message'])
        self.assertEqual(row['query'], self.query)
        result = workflow_resume.prepare_notes_retry(restored,self.retry(row))
        self.assertEqual(result['query'], self.query)
        self.assertNotIn('notes_chat_context', result)
        self.assertIsNone(row['notesCallId'])

    def test_restart_after_dispatch_keeps_caller_draft_and_receipt_and_never_enables_retry(self):
        self.start()
        self.history.mark_notes_preflight('original')
        self.history.mark_notes_execution('original','caller-session','caller-call')
        draft = {'status':'partial', 'result':'Synthetic retained draft.',
            'post_receipt':{'note_id':'synthetic-note'}, 'post_status':'posted'}
        self.history.checkpoint('original',draft)
        restored = ChatHistory(self.history.path)
        row = restored.items['original']
        self.assertEqual(row['data']['result'],draft['result'])
        self.assertEqual(row['data']['post_receipt'],draft['post_receipt'])
        self.assertEqual(row['data']['notes_chat']['id'],'caller-session')
        self.assertEqual(row['data']['notes_chat']['call_id'],'caller-call')
        self.assertNotIn('recovery_action',row['data'])
        self.assertIsNot(row['data'].get('request_started'),False)
        with self.assertRaisesRegex(ValueError,'not verified as unstarted'):
            workflow_resume.prepare_notes_retry(restored,self.retry(row))

    def test_missing_checkpoint_or_source_error_prose_never_proves_safe_retry(self):
        self.start()
        restored = ChatHistory(self.history.path)
        row = restored.items['original']
        self.assertIsNot(row['data'].get('request_started'),False)
        row['data']['message']='Local knowledge ownership/hash needs reconciliation: synthetic.md'
        with self.assertRaisesRegex(ValueError,'not verified as unstarted'):
            workflow_resume.prepare_notes_retry(restored,self.retry(row))

    def test_client_cannot_supply_checkpoint_and_mismatched_request_or_evidence_fails_closed(self):
        checkpoint={'version':1,'request_id':'original','phase':'notes_preflight'}
        row=self.start(executionCheckpoint=checkpoint)
        self.assertNotIn('executionCheckpoint',row)
        self.history.mark_notes_preflight('original')
        original=copy.deepcopy(row)
        for changes in ({'executionCheckpoint':{**checkpoint,'request_id':'other'}},
                        {'notesCallId':'other-call'}, {'workflowId':'other-workflow'},
                        {'data':{'turn_submitted':True}}, {'data':{'post_receipt':{'note_id':'known'}}},
                        {'data':{'tool_receipts':{'calls':[]}}}):
            with self.subTest(changes=changes):
                candidate={**original,**changes}
                self.assertIsNone(ChatHistory.notes_startup_failure(candidate,'Synthetic failure'))

    def test_dispatch_identity_cannot_move_to_another_caller(self):
        self.start()
        self.history.mark_notes_preflight('original')
        self.history.mark_notes_execution('original','session-a','call-a')
        before=self.history.path.read_bytes()
        with self.assertRaisesRegex(ValueError,'do not match'):
            self.history.mark_notes_execution('original','session-b','call-b')
        with self.assertRaisesRegex(ValueError,'cannot be marked'):
            self.history.mark_notes_preflight('original')
        self.assertEqual(self.history.path.read_bytes(),before)

    def test_dispatch_checkpoint_runs_before_model_and_failed_persistence_blocks_model(self):
        calls=[]
        def dispatch():
            calls.append('dispatch')
        def run(*args,**kwargs):
            calls.append('model')
            self.assertNotIn('dispatch_checkpoint',kwargs)
            return {'status':'finished'}
        with patch.object(server.corrections,'instruction_files',return_value={}), \
             patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'source_integrity',return_value=None), \
             patch.object(server,'lookup_runtime_sources',return_value={}), \
             patch.object(server,'run_project',side_effect=run) as model:
            catalog.return_value.snapshot.return_value={}
            server.run_owned_project('Synthetic request',Path('/tmp'),Path('/tmp/fixture.md'),
                owner_route='xa-notes',dispatch_checkpoint=dispatch)
            self.assertEqual(calls,['dispatch','model'])
            with self.assertRaises(OSError):
                server.run_owned_project('Synthetic request',Path('/tmp'),Path('/tmp/fixture.md'),
                    owner_route='xa-notes',dispatch_checkpoint=lambda:(_ for _ in ()).throw(OSError('Synthetic disk failure')))
            self.assertEqual(model.call_count,1)

    def test_setup_failure_retries_from_router_and_repeated_failure_keeps_latest_anchor(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker=threading.Thread(target=httpd.serve_forever,daemon=True)
        worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        def post(payload):
            conn=HTTPConnection(*httpd.server_address,timeout=5)
            try:
                conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                response=conn.getresponse()
                return response.status,json.loads(response.read())
            finally:
                conn.close()
        # A late setup exception used to become an unclassified Verify outcome
        # card, even though no caller/model/tool turn had been dispatched.
        with patch.object(server,'notes_revision',side_effect=ValueError('Local knowledge ownership/hash needs reconciliation: synthetic.md')), \
             patch.object(server,'run_owned_project') as model:
            status,result=post({'query':self.query,'workflow_route':'xa-notes','request_id':'original',
                'notes_chat_enabled':True,'new_chat':True})
            self.assertEqual(status,400,result)
            self.assertEqual(result['response_kind'],'notes_preflight')
            self.assertFalse(result['request_started'])
            self.assertFalse(result['turn_submitted'])
            self.assertEqual(result['recovery_action'],'new_call')
            self.assertIn('synthetic.md',result['setup_error'])
            self.assertIn('history_updated_at',result)
            self.assertEqual(model.call_count,0)
            first=self.history.items['original']
            status,second=post(self.retry(first))
            self.assertEqual(status,400,second)
            self.assertFalse(second['request_started'])
            latest=self.history.items['retry']
            self.assertEqual(latest['origin_workflow_id'],'notes:original')
            self.assertEqual(latest['query'],self.query)
            next_payload=self.retry(latest,'retry-repaired')
        with patch.object(server,'notes_revision',return_value='synthetic'), \
             patch.object(server,'run_owned_project',return_value={'status':'finished',
                'thread_id':'synthetic-thread','result':'Which synthetic detail is missing?'}) as model:
            status,repaired=post(next_payload)
            self.assertEqual(status,200,repaired)
            self.assertEqual(model.call_count,1)
            self.assertEqual(model.call_args.args[0],self.query)
            self.assertEqual(model.call_args.kwargs['ready_mcp'],'opendoor-opshub')
            status,rejected=post({**next_payload,'request_id':'duplicate'})
            self.assertEqual(status,400,rejected)
            self.assertEqual(model.call_count,1)


if __name__ == '__main__':
    unittest.main()
