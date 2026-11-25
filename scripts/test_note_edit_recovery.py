"""Explicit same-note recovery with synthetic reads/updates only."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import note_confirmation
import note_receipts
import workflow_feedback
import test_notes_corrections as correction_fixtures
OLD,NEW,TARGET=correction_fixtures.OLD,correction_fixtures.NEW,correction_fixtures.TARGET


class EditRecoveryTests(unittest.TestCase):
    setUp=correction_fixtures.CorrectionTests.setUp
    corrected=correction_fixtures.CorrectionTests.corrected
    post=correction_fixtures.CorrectionTests.post

    def uncertain(self):
        self.corrected()
        self.post({'status':'partial','message':'Synthetic missing edit response.'})
        self.assertEqual(self.gate.get('call')['state'],'unconfirmed')

    def read(self,text=OLD):
        return {'notes':{'searchNotes':{'notes':[{'id':'original-note','contextIdentifier':'synthetic-customer',
            'body':server.notes_corrections.body(text)}]}}}

    def receipt(self):
        return {**self.original_receipt,'body_sha256':note_receipts.body_hash(server.notes_corrections.body(NEW))}

    def test_explicit_edit_reconciles_unchanged_original_then_updates_once(self):
        self.uncertain();before=copy.deepcopy(server._chat_history.items)
        with patch.object(note_confirmation.client,'call',return_value=self.read()) as read:
            result,worker=self.post({'status':'finished','note_receipts':[self.receipt()]},
                query='well edit it',request_id='explicit-recovery')
        read.assert_called_once();self.assertEqual(worker.call_count,1)
        self.assertEqual(worker.call_args.kwargs['payload']['update_receipt'],self.original_receipt)
        self.assertEqual(worker.call_args.kwargs['note'],server.notes_corrections.body(NEW))
        self.assertNotIn('explicit_repost',worker.call_args.kwargs['payload'])
        self.assertEqual(result['note_action'],'updated');self.assertEqual(result['post_receipt'],self.receipt())
        self.assertEqual(result['correction_reconciliation']['reason'],'original_note_unchanged')
        self.assertTrue(result['correction_reconciliation']['read_only'])
        self.assertEqual(self.gate.get('call')['reconciled_by_request_id'],'explicit-recovery')
        self.assertEqual(server._chat_history.items,before,'The uncertain historical attempt is audit evidence, not rewritten')

    def test_already_corrected_note_is_verified_without_another_write(self):
        self.uncertain()
        with patch.object(note_confirmation.client,'call',return_value=self.read(NEW)) as read:
            result,worker=self.post(query='Edit the original note please.',request_id='already-corrected')
        read.assert_called_once();worker.assert_not_called()
        self.assertEqual(result['post_status'],'already_posted')
        self.assertEqual(result['post_receipt'],self.receipt())
        self.assertEqual(self.gate.get('call')['state'],'posted')

    def test_unavailable_mismatched_and_ambiguous_reads_never_unlock(self):
        self.uncertain();gate=self.gate.get('call')
        wrong_id=self.read();wrong_id['notes']['searchNotes']['notes'][0]['id']='other-note'
        wrong_customer=self.read();wrong_customer['notes']['searchNotes']['notes'][0]['contextIdentifier']='other-customer'
        duplicate=self.read();duplicate['notes']['searchNotes']['notes']*=2
        for payload in [{}, {'_error':'unavailable'},self.read(OLD.replace('Account request.','Other editor changed this.')),
                        wrong_id,wrong_customer,duplicate]:
            with self.subTest(payload=payload),patch.object(note_confirmation.client,'call',return_value=payload):
                result,worker=self.post(query='well edit it')
                worker.assert_not_called();self.assertEqual(result['status'],'partial')
                self.assertEqual(self.gate.get('call'),gate)

    def test_no_intent_repost_new_facts_and_draft_commands_cannot_reuse_the_old_edit(self):
        self.uncertain();gate=self.gate.get('call')
        for query in ['Check the outcome.','Post it again.','Edit it but do not post.',
                      'Edit the note. New information must be included.']:
            with self.subTest(query=query),patch.object(note_confirmation.client,'call') as read:
                result,worker=self.post(query=query)
                read.assert_not_called();worker.assert_not_called()
                self.assertEqual(result['status'],'partial');self.assertEqual(self.gate.get('call'),gate)

    def test_changed_request_or_gate_during_read_cannot_write(self):
        self.uncertain()
        def change(*_):
            server._chat_history.items['change']['updatedAt']+=1
            return self.read()
        with patch.object(note_confirmation.client,'call',side_effect=change),self.assertRaisesRegex(ValueError,'changed'):
            self.post(query='well edit it')
        self.assertEqual(self.gate.get('call')['state'],'unconfirmed')
        expected=self.gate.get('call');checked=note_confirmation.confirm(NEW,[self.original_receipt],lambda *_:self.read())
        stale={**expected,'post_request_id':'other-attempt'}
        with self.assertRaisesRegex(ValueError,'changed'):
            self.gate.reconcile_readback('call',stale,'new',checked,self.original_receipt)
        self.assertEqual(self.gate.get('call'),expected)

    def test_running_or_cancelled_request_stays_blocked(self):
        self.corrected();self.gate.start_post('call','in-flight',NEW)
        with patch.object(note_confirmation.client,'call') as read:
            result,worker=self.post(query='well edit it')
        read.assert_not_called();worker.assert_not_called();self.assertEqual(result['status'],'partial')
        self.gate.finish_post('call','in-flight')
        event=threading.Event();event.set()
        with patch.object(note_confirmation.client,'call') as read:
            server.request_context.cancel_event=event
            try:result,worker=self.post(query='well edit it')
            finally:server.request_context.cancel_event=None
        read.assert_not_called();worker.assert_not_called();self.assertEqual(result['status'],'cancelled')

    def test_http_followup_reuses_frozen_correction_and_unrelated_active_call_is_untouched(self):
        self.uncertain();archived=copy.deepcopy(server._notes_chat.state)
        server._notes_chat.state={'id':'unrelated','call_id':'unrelated-call','thread_id':'other-thread',
            'revision':'rev','requests':[],'archived_sessions':[archived]}
        unrelated=copy.deepcopy(server._notes_chat.state)
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'notes_revision',return_value='rev'), \
             patch.object(note_confirmation.client,'call',return_value=self.read()), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','note_receipts':[self.receipt()]}) as worker, \
             patch.object(server,'execute_source_correction',side_effect=AssertionError('No redraft/source save is needed')):
            payload={'workflow_route':'xa-notes','request_id':'http-recovery','query':'well edit it',
                'review_context_id':'change','notes_chat_enabled':True,
                'notes_chat_context':{'id':'chat','call_id':'call','action':'follow_up'}}
            connection=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('POST','/api/run',json.dumps(payload))
            response=connection.getresponse();result=json.loads(response.read());connection.close()
        self.assertEqual(response.status,200,result)
        self.assertEqual(result['post_receipt'],self.receipt());self.assertEqual(worker.call_count,1)
        self.assertEqual(server._notes_chat.state,unrelated)
        self.assertEqual(result['notes_chat']['call_id'],'call')


class EditIntentTests(unittest.TestCase):
    def test_only_standalone_bound_commands_reuse_a_saved_body(self):
        for query in ['well edit it','Edit it.','Please fix that now.','Update the original OpsHub note please.']:
            self.assertTrue(workflow_feedback.is_retained_note_update_command(query),query)
            self.assertTrue(workflow_feedback.is_notes_correction(query),query)
            self.assertFalse(workflow_feedback.is_note_repost_command(query),query)
        for query in ['Well edit it but do not post.','Edit it as a draft.','Edit the note to include another detail.',
                      'Buyer said edit it.','"well edit it"','> Edit it.','Why did you edit it?',
                      'Edit it for the new caller.','Edit it once I approve.']:
            self.assertFalse(workflow_feedback.is_retained_note_update_command(query),query)


if __name__=='__main__':unittest.main()
