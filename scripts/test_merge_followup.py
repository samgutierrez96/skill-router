"""Post-merge stages use synthetic records and fake drafting/submission only."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

import merge_followup
import server
from test_support import isolate_app_state
from test_zendesk_merge import FakeConnector,CURRENT,SOURCE,TARGET,VERSION,NOTE
import zendesk_merge

DRAFT={'customer_reply':'Original unsent customer draft.','internal_note':'Original unsent private draft.'}


def outcome(number,request_id,no_reply=False):
    text='```\n'+('[No reply recommended. Keep current status.]' if no_reply else 'Fresh destination customer reply.')+'\n```\n\n```\nFresh destination private note.\n```'
    return {'status':'finished','ticket_id':number,'result':text,
        'ticket_chat':{'ticket_id':number,'turns':[{'role':'assistant','status':'finished','text':text,'request_id':request_id}]}}


class FollowupTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory();self.addCleanup(folder.cleanup)
        self.path=Path(folder.name)/'merge.sqlite3';self.connector=FakeConnector()
        self.merges=zendesk_merge.MergeActions(self.path,lambda:self.connector)
        self.build=Mock(side_effect=lambda row,kind,request:outcome(TARGET,request))
        self.flow=merge_followup.Followup(self.merges,self.build)

    def preview(self):return self.merges.prepare(CURRENT,SOURCE,TARGET,NOTE,VERSION,draft=DRAFT,followup=True)
    def merged(self):
        ready=self.preview();self.merges.submit(ready['approval_id'],ready['selection'],True)
        self.connector.verify_state='completed';return self.merges.verify(ready['approval_id'],CURRENT)

    def test_original_draft_retained_privately_and_preview_holds_both_tickets(self):
        ready=self.preview()
        for number in (SOURCE,TARGET):self.assertIsNotNone(self.merges.gate(number))
        self.assertNotIn('retained_draft',ready['follow_up'])
        with self.merges._connect() as db:stored=self.merges._load(db,ready['approval_id'],CURRENT)
        self.assertEqual(stored['follow_up']['retained_draft'],DRAFT)
        self.assertEqual(self.connector.writes,[])
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        self.build.assert_not_called()

    def test_no_response_choice_is_local_no_model_no_extra_notes_or_status_change(self):
        ready=self.merged();before=len(self.connector.calls)
        result=self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        self.assertEqual(result['follow_up']['state'],'done_no_response')
        self.assertIsNone(self.merges.gate(TARGET));self.assertIsNotNone(self.merges.gate(SOURCE))
        self.assertEqual(len(self.connector.calls),before);self.assertEqual(len(self.connector.writes),1)
        self.build.assert_not_called()

    def test_thread_receipts_are_read_only_verified_links_and_keep_followup_pending(self):
        ready=self.merged();before=self.path.read_bytes();calls=len(self.connector.calls)
        with patch.object(self.merges,'_connect',side_effect=AssertionError('No journal migrations during a display read')):
            receipts=self.merges.thread_receipts()
        self.assertEqual(len(receipts),1)
        self.assertEqual(receipts[0]['selection'],ready['selection'])
        self.assertEqual(receipts[0]['follow_up']['state'],'decision')
        self.assertNotIn('retained_draft',receipts[0]['follow_up'])
        self.assertEqual(self.path.read_bytes(),before);self.assertEqual(len(self.connector.calls),calls)
        self.build.assert_not_called()

    def test_closure_or_incomplete_receipt_cannot_combine_chats(self):
        ready=self.merged()
        with self.merges._connect() as db:
            row=self.merges._load(db,ready['approval_id'],CURRENT)
            row['result']['private_reciprocal_notes_verified']=False;self.merges._save(db,row)
        self.assertEqual(self.merges.thread_receipts(),[])

    def test_followup_revision_prevents_late_history_from_restoring_a_pending_reply(self):
        merged=self.merged();ready=self.flow.choose(merged['approval_id'],CURRENT,'internal_note')
        self.assertGreater(ready['revision'],merged['revision'])
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'internal_note'}
        self.flow.record_submission(TARGET,receipt,register=True)
        self.flow.record_submission(TARGET,{**receipt,'state':'confirmed','current_ticket_status':'solved'})
        finished=self.merges.thread_receipts()[0]
        self.assertGreater(finished['revision'],ready['revision'])
        self.assertEqual(finished['follow_up']['state'],'done')

    def test_missing_journal_display_read_creates_no_files(self):
        missing=self.path.parent/'missing.sqlite3'
        self.assertEqual(zendesk_merge.MergeActions(missing).thread_receipts(),[])
        self.assertFalse(missing.exists())

    def test_status_only_solve_cannot_finish_the_merge_reply_task(self):
        ready=self.merged()
        with self.assertRaisesRegex(zendesk_merge.ReviewUnavailable,'reply or internal note'):
            self.merges.assert_can_submit(TARGET,selection={'mode':'fields_only','status':'solved'})
        self.merges.assert_can_submit(TARGET,selection={'mode':'internal_note','status':'solved'})
        self.merges.assert_can_submit(TARGET,selection={'mode':'email_reply','status':'solved'})
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'confirmed','mode':'fields_only'}
        self.flow.record_submission(TARGET,receipt,register=True)
        self.assertEqual(self.flow.status(ready['approval_id'],CURRENT)['follow_up']['state'],'decision')
        self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        self.merges.assert_can_submit(TARGET,selection={'mode':'fields_only','status':'solved'})

    def test_normal_destination_review_after_merge_keeps_independent_submission_guard(self):
        ready=self.merged()
        self.assertIsNone(self.merges.gate(TARGET))
        self.assertIsNotNone(self.merges.gate(SOURCE))
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'email_reply'}
        self.flow.record_submission(TARGET,receipt,register=True)
        self.flow.record_submission(TARGET,{**receipt,'state':'unconfirmed'})
        self.assertIsNotNone(self.merges.gate(TARGET))
        self.flow.record_submission(TARGET,{**receipt,'state':'confirmed','current_ticket_status':'open'})
        self.assertIsNone(self.merges.gate(TARGET))
        self.assertEqual(self.flow.status(ready['approval_id'],CURRENT)['follow_up']['state'],'done')
        self.build.assert_not_called()

    def test_reply_draft_after_verified_merge_runs_once_only_on_destination(self):
        ready=self.merged();result=self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        self.assertEqual(result['follow_up']['state'],'ready')
        self.assertEqual(result['followup_ticket_chat']['ticket_id'],TARGET)
        self.assertEqual(self.build.call_args.args[0]['follow_up']['retained_draft'],DRAFT)
        self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        self.flow.choose(ready['approval_id'],CURRENT,'internal_note')
        self.assertEqual(self.build.call_count,1);self.assertEqual(len(self.connector.writes),1)
        self.assertIsNone(self.merges.gate(TARGET));self.assertIsNotNone(self.merges.gate(SOURCE))

    def test_no_reply_recommendation_is_not_a_sendable_reply(self):
        ready=self.merged();self.build.side_effect=lambda row,kind,request:outcome(TARGET,request,True)
        result=self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        self.assertTrue(result['follow_up']['no_reply_recommended'])
        self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        self.assertEqual(len(self.connector.writes),1)

    def test_late_draft_completion_cannot_undo_no_response_choice(self):
        ready=self.merged();fresh=self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        with self.merges._connect() as db:late=copy.deepcopy(self.merges._load(db,ready['approval_id'],CURRENT))
        late['follow_up']['state']='preparing'
        self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        result=self.flow._settle(late,outcome(TARGET,fresh['follow_up']['request_id']))
        self.assertEqual(result['follow_up']['state'],'done_no_response')
        self.assertEqual(len(self.connector.writes),1)

    def test_lost_draft_response_recovers_existing_request_without_another_model(self):
        ready=self.merged();self.build.side_effect=TimeoutError('Synthetic lost draft response')
        result=self.flow.choose(ready['approval_id'],CURRENT,'internal_note')
        request=result['follow_up']['request_id'];self.assertEqual(result['follow_up']['state'],'draft_unconfirmed')
        self.flow.choose(ready['approval_id'],CURRENT,'internal_note');self.assertEqual(self.build.call_count,1)
        self.flow.recover=lambda number,ident:outcome(number,ident) if ident==request else None
        recovered=self.flow.status(ready['approval_id'],CURRENT)
        self.assertEqual(recovered['follow_up']['state'],'ready');self.assertEqual(self.build.call_count,1)

    def test_assigned_elsewhere_or_missing_fact_blocks_draft_not_an_automatic_takeover(self):
        ready=self.merged();self.build.side_effect=None
        self.build.return_value={'status':'blocked','ticket_id':TARGET,'message':'Assigned elsewhere · Viewing only.'}
        result=self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        self.assertEqual(result['follow_up']['state'],'blocked');self.assertIn('Assigned elsewhere',result['follow_up']['message'])
        self.assertIsNotNone(self.merges.gate(TARGET));self.assertEqual(len(self.connector.writes),1)
        self.assertEqual(self.flow.choose(ready['approval_id'],CURRENT,'no_response')['follow_up']['state'],'done_no_response')

    def test_wrong_destination_or_unverified_merge_cannot_release_a_submission(self):
        ready=self.merged();self.build.side_effect=lambda row,kind,request:outcome('5123458',request)
        self.assertEqual(self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')['follow_up']['state'],'draft_unconfirmed')
        self.assertIsNotNone(self.merges.gate(TARGET))
        with self.merges._connect() as db:
            row=self.merges._load(db,ready['approval_id'],CURRENT);row['result']['private_reciprocal_notes_verified']=False;self.merges._save(db,row)
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.flow.choose(ready['approval_id'],CURRENT,'no_response')

    def test_cancel_and_superseded_previews_release_only_unsubmitted_holds(self):
        first=self.preview();second=self.preview()
        self.assertEqual(self.merges.submit(first['approval_id'],first['selection'],True)['state'],'dismissed')
        self.assertEqual(self.connector.writes,[])
        self.merges.dismiss(second['approval_id'],CURRENT)
        self.assertIsNone(self.merges.gate(TARGET));self.assertIsNone(self.merges.gate(SOURCE))

    def test_accepted_merge_cannot_be_cancelled_or_bypassed_with_no_response(self):
        ready=self.preview();self.merges.submit(ready['approval_id'],ready['selection'],True)
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.merges.dismiss(ready['approval_id'],CURRENT)
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        self.assertIsNotNone(self.merges.gate(TARGET));self.build.assert_not_called()

    def test_existing_five_column_receipt_schema_migrates_without_losing_data(self):
        old=Path(self.path.parent)/'old.sqlite3'
        db=sqlite3.connect(old);db.execute('CREATE TABLE merges(id TEXT PRIMARY KEY,ticket TEXT,source TEXT,state TEXT,data TEXT)')
        db.execute('INSERT INTO merges VALUES(?,?,?,?,?)',('a'*32,CURRENT,SOURCE,'completed','{"synthetic":true}'));db.commit();db.close()
        actions=zendesk_merge.MergeActions(old,lambda:self.connector)
        with actions._connect() as db:
            self.assertIn('target',{r[1] for r in db.execute('PRAGMA table_info(merges)')})
            self.assertEqual(json.loads(db.execute('SELECT data FROM merges').fetchone()[0]),{'synthetic':True})

    def test_destination_submission_receipt_is_separate_and_uncertainty_blocks_resend(self):
        ready=self.merged();self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'email_reply'}
        self.flow.record_submission(TARGET,receipt,register=True)
        self.flow.record_submission(TARGET,{**receipt,'state':'submitting'})
        self.assertIsNotNone(self.merges.gate(TARGET))
        held=self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        self.assertEqual(held['follow_up']['state'],'submission_unconfirmed')
        self.flow.record_submission(TARGET,{**receipt,'state':'confirmed','current_ticket_status':'solved'})
        done=self.flow.status(ready['approval_id'],CURRENT)
        self.assertEqual(done['follow_up']['state'],'done');self.assertEqual(done['follow_up']['ticket_status'],'solved')
        self.flow.record_submission(TARGET,{**receipt,'state':'submitting'})
        self.assertEqual(self.flow.status(ready['approval_id'],CURRENT)['follow_up']['state'],'done')

    def test_prepared_send_is_retired_by_no_response_choice_even_after_new_draft(self):
        ready=self.merged();self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'email_reply'}
        self.flow.record_submission(TARGET,receipt,register=True)
        self.flow.choose(ready['approval_id'],CURRENT,'no_response')
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.merges.assert_can_submit(TARGET,'d'*32)
        self.flow.choose(ready['approval_id'],CURRENT,'customer_reply')
        with self.assertRaises(zendesk_merge.ReviewUnavailable):self.merges.assert_can_submit(TARGET,'d'*32)

    def test_exact_submission_recovers_from_native_journal_not_another_send(self):
        ready=self.merged();self.flow.choose(ready['approval_id'],CURRENT,'internal_note')
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'internal_note'}
        self.flow.record_submission(TARGET,receipt,register=True);self.flow.record_submission(TARGET,{**receipt,'state':'unconfirmed'})
        self.flow.submission_lookup=lambda number,ident:{**receipt,'state':'confirmed','current_ticket_status':'open'}
        self.assertEqual(self.flow.status(ready['approval_id'],CURRENT)['follow_up']['state'],'done')
        self.assertEqual(len(self.connector.writes),1)


class ServerHandoffTests(unittest.TestCase):
    def setUp(self):isolate_app_state(self)

    def row(self):
        return {'selection':{'source_ticket_id':SOURCE,'target_ticket_id':TARGET},
            'preview':{'target':{'requester_id':42},'conversation':{'source':{'comments':[{'body':'Synthetic customer ask'}]}}},
            'result':{'operation_id':'a'*32},'follow_up':{'retained_draft':DRAFT}}

    def test_handoff_passes_fresh_destination_evidence_to_existing_draft_only_flow(self):
        snapshot={'ticket_id':TARGET,'requester_id':42,'draft_allowed':True,'draft_reuse_eligible':True}
        def draft(query,number,request_id,review_id=None):
            self.assertEqual(number,TARGET);self.assertEqual(query,server.ticket_chats.reply_check_query(TARGET))
            evidence=server.zendesk_review.snapshots.get(review_id,TARGET)
            self.assertFalse(evidence['draft_reuse_eligible'])
            self.assertEqual(evidence['post_merge_handoff']['retained_draft'],DRAFT)
            self.assertTrue(evidence['post_merge_handoff']['merge_verified'])
            return outcome(number,request_id)
        with patch.object(server.zendesk_review,'read_ticket',return_value={'ticket':snapshot}), \
                patch.object(server,'execute_ticket_chat',side_effect=draft) as run:
            result=server.build_merge_draft(self.row(),'customer_reply','c'*32)
        self.assertEqual(run.call_count,1);self.assertEqual(result['ticket_id'],TARGET)

    def test_owner_block_or_changed_requester_never_generates_or_posts(self):
        for snapshot in [{'ticket_id':TARGET,'requester_id':42,'draft_allowed':False,'draft_blocker':'Assigned elsewhere'},
                         {'ticket_id':TARGET,'requester_id':99,'draft_allowed':True}]:
            with self.subTest(snapshot=snapshot),patch.object(server.zendesk_review,'read_ticket',return_value={'ticket':snapshot}), \
                    patch.object(server,'execute_ticket_chat',side_effect=AssertionError('No model')):
                self.assertEqual(server.build_merge_draft(self.row(),'customer_reply','c'*32)['status'],'blocked')

    def test_pending_merge_blocks_both_normal_reply_and_note_http_paths_before_writes(self):
        actions=zendesk_merge.MergeActions(server.STATE_ROOT/'zendesk-merge-actions.sqlite3',lambda:FakeConnector())
        actions.prepare(CURRENT,SOURCE,TARGET,NOTE,VERSION,draft=DRAFT,followup=True)
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start();self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        origin=f'http://127.0.0.1:{httpd.server_port}'
        with patch.object(server.zendesk_submit.TicketActions,'prepare',side_effect=AssertionError('No reply preparation')), \
             patch.object(server.zendesk_notes.NoteActions,'prepare',side_effect=AssertionError('No note preparation')):
            for path,payload in [('/api/zendesk-submit',{'action':'prepare','ticket_id':SOURCE,'selection':{}}),
                                 ('/api/zendesk-notes',{'action':'prepare_note','ticket_id':TARGET,'body':'Synthetic'})]:
                conn=HTTPConnection('127.0.0.1',httpd.server_port)
                conn.request('POST',path,json.dumps(payload),headers={'Content-Type':'application/json','Origin':origin})
                response=conn.getresponse();body=json.loads(response.read());conn.close()
                self.assertEqual(response.status,400);self.assertIn('Finish the merge',body['message'])


if __name__=='__main__':unittest.main()
