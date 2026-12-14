"""Saved correction recovery, including a later verification-only response."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
import workflow_resume
import note_receipts
import test_notes_corrections as fixtures


class CorrectionRetryTests(unittest.TestCase):
    def setUp(self):
        fixtures.CorrectionTests.setUp(self)
        self.history=server._chat_history
        self.query='Fix the note. I scheduled the in-home walkthrough.'
        self.context={'id':'chat','call_id':'call','action':'follow_up'}
        self.seed('edit',self.query,'contract_error')
        self.seed('generic','try again','contract_error')
        self.seed('verify','Verify the previous outcome without making changes.','partial')
        self.gate.begin('call','generic')
        row=self.history.items['verify']
        self.payload={'query':'retry','workflow_route':'xa-notes','request_id':'retry-edit',
            'notes_correction_retry':{'request_id':row['id'],'updated_at':row['updatedAt']},
            'notes_chat_context':self.context,
            'chat_binding':{'request_id':row['id'],'original_workflow_id':'notes:call'}}

    def seed(self,request,query,status):
        self.history.start(request,query,{'workflow_route':'xa-notes','notes_chat_context':self.context})
        self.history.finish(request,{'route':'xa-notes','status':status,'response_kind':'maintenance',
            'result':fixtures.OLD,'notes_chat':self.chat,'draft_edit_draft':False,
            'correction_save':{'status':'blocked'},'note_correction':{'state':'unresolved','posted':False}})

    def prepare(self,payload=None):
        return workflow_resume.prepare_correction_retry(self.history,payload or self.payload,self.gate.get)

    def test_verification_and_generic_retry_recover_original_edit_without_a_write(self):
        before=self.history.path.read_bytes();journal=self.gate.path.read_bytes()
        result=self.prepare()
        self.assertEqual(result['query'],self.query)
        self.assertEqual(result['review_context_id'],'verify')
        self.assertEqual(result['notes_correction_source']['request_id'],'edit')
        self.assertEqual(result['notes_chat_context'],self.context)
        self.assertEqual(self.history.path.read_bytes(),before)
        self.assertEqual(self.gate.path.read_bytes(),journal)

    def test_stale_missing_foreign_and_injected_targets_do_not_start(self):
        for changes in ({'notes_correction_retry':{'request_id':'missing','updated_at':1}},
                {'notes_correction_retry':{'request_id':'verify','updated_at':0}},
                {'notes_correction_retry':{'request_id':'verify','updated_at':float('nan')}},
                {'notes_chat_context':{**self.context,'call_id':'other'}},
                {'chat_binding':{'request_id':'edit','original_workflow_id':'notes:other'}},
                {'query':'Post a different note.'},{'workflow_route':'zendesk'},
                {'ticket_id':'5123456'},{'workflow_id':'other'},{'new_chat':True},
                {'notes_correction_source':{'request_id':'other','updated_at':1}}):
            with self.subTest(changes=changes),self.assertRaises(ValueError):
                self.prepare({**self.payload,**changes})

    def test_pending_question_saved_outcome_and_uncertainty_never_redraft(self):
        data=self.history.items['verify']['data'];before=copy.deepcopy(data)
        for changes in ({'needs_input':True},{'post_receipt':self.original_receipt},
                {'note_correction':{'state':'ready'}},{'note_correction':{'state':'posted'}},
                {'notes_chat':{**self.chat,'needs_input':True}}):
            self.history.items['verify']['data']={**before,**changes}
            with self.subTest(changes=changes),self.assertRaises(ValueError):self.prepare()
        self.history.items['verify']['data']=before
        for gate in ({'state':'unconfirmed','request_id':'generic'},
                {'state':'submitting','request_id':'generic'},
                {'state':'unresolved','request_id':'other'},
                {'state':'unresolved','request_id':'generic','post_request_id':'possible-write'}):
            with self.subTest(gate=gate),self.assertRaises(ValueError):
                workflow_resume.prepare_correction_retry(self.history,self.payload,lambda _:gate)

    def test_atomic_claim_survives_restart_and_keeps_same_call(self):
        first=self.prepare();second=self.prepare({**self.payload,'request_id':'duplicate'})
        self.history.start(first['request_id'],first['query'],first)
        self.assertEqual(self.history.items['retry-edit']['notesCallId'],'call')
        self.assertEqual(self.history.items['retry-edit']['notesCorrectionSource']['request_id'],'edit')
        with self.assertRaisesRegex(ValueError,'newer or running'):
            self.history.start(second['request_id'],second['query'],second)
        restored=server.chat_history.ChatHistory(self.history.path)
        with self.assertRaises(ValueError):
            workflow_resume.prepare_correction_retry(restored,self.payload,self.gate.get)

    def test_closed_and_missing_original_correction_are_not_guessed(self):
        self.history.preferences['notes:call']={'closed':True}
        with self.assertRaises(ValueError):self.prepare()
        self.history.preferences.clear()
        self.history.items['edit']['query']='Unrelated original call wording.'
        with self.assertRaisesRegex(ValueError,'original requested correction'):self.prepare()

    def test_claim_rejects_duplicate_even_if_clock_moves_backwards(self):
        prepared=self.prepare()
        self.history.start(prepared['request_id'],prepared['query'],prepared)
        claimed=self.history.items[prepared['request_id']]
        claimed.update(createdAt=1,updatedAt=2,state='error')
        with self.assertRaisesRegex(ValueError,'newer or running'):self.prepare()

    def test_http_retry_redrafts_then_updates_original_once_not_verification_or_new_call(self):
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic owning note instructions.')
        files={str(source):{'text':source.read_text(),'route':'xa-notes'}}
        server._notes_chat.state.update(id='unrelated-chat',call_id='unrelated-call',
            needs_input=True,attention=True)
        unrelated=copy.deepcopy(server._notes_chat.state)
        original_history=copy.deepcopy(self.history.items)
        revised=fixtures.OLD.replace('Directed caller to old.example.invalid.',
            'Scheduled the in-home walkthrough for December 9, 2026, at 10:30 AM MST.')
        receipt={**self.original_receipt,'body_sha256':note_receipts.body_hash(server.notes_corrections.body(revised))}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        def post(payload):
            connection=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('POST','/api/run',json.dumps(payload))
            response=connection.getresponse();result=json.loads(response.read());connection.close()
            return response.status,result
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'resolve_source',return_value=source), \
                patch.object(server,'notes_revision',return_value='rev'), \
                patch.object(server.correction_evidence,'complete',return_value={
                    'status':'finished','result':revised,'draft_evidence':{
                        'kind':'record','status':'checked','read_only':True,'reads':2}}) as draft, \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','note_receipts':[receipt]}) as update, \
                patch.object(server,'prepare_notes_chat',side_effect=AssertionError('No new caller')):
            catalog.return_value.snapshot.return_value=files
            code,result=post(self.payload)
            self.assertEqual(code,200,result)
            self.assertEqual(result['post_receipt'],receipt)
            self.assertEqual(result['note_action'],'updated')
            self.assertIn(self.query,draft.call_args.args[0])
            self.assertEqual(update.call_count,1)
            self.assertEqual(update.call_args.kwargs['mode'],'opshub-post')
            self.assertEqual(update.call_args.kwargs['payload']['update_receipt'],self.original_receipt)
            code,_=post({**self.payload,'request_id':'duplicate'})
            self.assertEqual(code,400)
            self.assertEqual(update.call_count,1)
        self.assertEqual(server._notes_chat.state,unrelated)
        self.assertEqual({key:self.history.items[key] for key in original_history},original_history)


if __name__=='__main__':unittest.main()
