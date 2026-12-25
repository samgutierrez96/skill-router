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
from zendesk_status import draft_access as check_ownership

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

    def test_draft_pair_is_scoped_to_one_eligible_revision_and_never_restarts(self):
        verified=self.merged();ident=verified['approval_id']
        auto={**verified['selection'],'revision':verified['revision']}
        with self.assertRaises(zendesk_merge.ReviewUnavailable):
            self.flow.choose(ident,CURRENT,None,automatic={**auto,'target_ticket_id':'5123458'})
        self.flow.choose(ident,CURRENT,None,automatic={**auto,'revision':0})
        self.build.assert_not_called()
        self.assertTrue(verified['needs_draft_pair'])
        ready=self.flow.choose(ident,CURRENT,None,automatic=auto)
        self.assertFalse(ready['needs_draft_pair'])
        self.assertEqual(ready['follow_up']['kind'],'customer_reply','Solved is not proof of no reply')
        self.flow.choose(ident,CURRENT,None,automatic=auto)
        stopped=self.flow.choose(ident,CURRENT,'no_response')
        self.flow.choose(ident,CURRENT,None,automatic={**auto,'revision':stopped['revision']})
        self.assertEqual(self.build.call_count,1)
        self.assertEqual(len(self.connector.writes),1)

    def test_other_blocks_and_uncertain_drafts_are_not_retried(self):
        verified=self.merged();ident=verified['approval_id']
        for state in ['blocked','preparing','draft_unconfirmed','submission_unconfirmed','done','cancelled']:
            with self.merges._connect() as db:
                row=self.merges._load(db,ident,CURRENT)
                row['follow_up'].update(state=state,message='Assignment could not be verified.')
                self.merges._save(db,row)
            self.flow.choose(ident,CURRENT,None,automatic={**verified['selection'],'revision':row['revision']})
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
        for unrelated in [receipt,{**receipt,'private_merge_id':'f'*32}]:
            self.flow.record_submission(TARGET,unrelated,register=True)
            self.assertNotIn('submission_id',self.merges.thread_receipts()[0]['follow_up'])
        receipt['private_merge_id']=merged['approval_id']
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
        receipt={'ticket_id':TARGET,'approval_id':'d'*32,'state':'ready','mode':'internal_note',
                 'private_merge_id':ready['approval_id']}
        self.flow.record_submission(TARGET,receipt,register=True);self.flow.record_submission(TARGET,{**receipt,'state':'unconfirmed'})
        self.flow.submission_lookup=lambda number,ident:{**receipt,'state':'confirmed','current_ticket_status':'open'}
        self.assertEqual(self.flow.status(ready['approval_id'],CURRENT)['follow_up']['state'],'done')
        self.assertEqual(len(self.connector.writes),1)


class ServerHandoffTests(unittest.TestCase):
    def setUp(self):isolate_app_state(self)

    def assigned_note_review(self,status='solved',changed=False):
        from test_zendesk_submit import FakeAPI,selection
        api=FakeAPI()
        api.ticket.update(id=int(TARGET),requester_id=9,group_id=18,assignee_id=77,status=status,
                          custom_status_id=700 if status=='solved' else 600)
        api.actor['active']=True;api.requester['id']=9
        connector=FakeConnector()
        merges=zendesk_merge.MergeActions(server.STATE_ROOT/'zendesk-merge-actions.sqlite3',lambda:connector)
        version=server._ticket_chats.open(CURRENT)['context_version']
        preview=merges.prepare(CURRENT,SOURCE,TARGET,NOTE,version,draft=DRAFT,followup=True)
        ident=preview['approval_id']
        merges.submit(ident,preview['selection'],True);connector.verify_state='completed'
        merges.verify(ident,CURRENT)
        with merges._connect() as db:
            row=merges._load(db,ident,CURRENT)
            row['result']['target_status']=status
            row['preview']['target']['status']=status
            row['follow_up'].update(state='blocked',automatic_pair=True,kind='internal_note',request_id='e'*32,
                private_only=status=='solved',message='Assigned elsewhere · Viewing only. Reply drafting is unavailable while another agent owns this ticket.')
            merges._save(db,row)
        self.assertTrue(merges.current(CURRENT)['needs_draft_pair'])
        def access(number,**kwargs):
            kwargs['api_factory']=lambda:api
            return check_ownership(number,**kwargs)
        def read(number,**kwargs):
            def reader(name,params):
                return {'ticket':copy.deepcopy(api.ticket)} if name=='get_ticket' else {'comments':[]}
            result=original_read(number,reader,**kwargs)
            self.assertEqual(result['ticket']['draft_allowed'],status!='solved')
            if changed:api.ticket['assignee_id']=88
            return result
        original_read=server.zendesk_review.read_ticket
        auto={**row['selection'],'revision':row['revision']}
        with patch.object(server.zendesk_status,'draft_access',side_effect=access), \
             patch.object(server.zendesk_review,'read_ticket',side_effect=read), \
             patch.object(server.zendesk_disposition,'prepare',return_value=None), \
             patch.object(server,'run_owned_project',return_value={'status':'finished','result':outcome(TARGET,'x')['result']}) as model:
            ready=server.merge_followups().choose(ident,CURRENT,None,automatic=auto)
            self.assertFalse(ready['needs_draft_pair'])
            if changed:
                model.assert_not_called();self.assertEqual(ready['follow_up']['state'],'blocked');return
            self.assertEqual(ready['follow_up']['state'],'ready',ready['follow_up'])
            self.assertTrue(ready['follow_up']['assigned_note'])
            self.assertTrue(ready['follow_up']['private_only'])
            self.assertEqual('Fresh destination customer reply.' in ready['followup_ticket_chat']['turns'][-1]['text'],status!='solved')
            if status=='open':
                self.assertEqual(ready['follow_up']['kind'],'internal_note')
                self.assertIn('for reference',ready['follow_up']['message'])
                self.assertIn('Only the note is eligible',model.call_args.args[0])
            server.merge_followups().choose(ident,CURRENT,None,automatic=auto)
            self.assertEqual(model.call_count,1)
        actions=server.zendesk_submit.TicketActions(server.STATE_ROOT/'zendesk-note-actions.sqlite3',lambda:api)
        actions.private_note_check=server.verified_private_note
        chosen={**selection(status='unchanged' if status=='solved' else 'solved'),'body':'Fresh destination private note.'}
        for bad in [{**chosen,'mode':'email_reply'},{**chosen,'status':'pending','custom_status_id':800},
                    {**chosen,'assignment':{'assignee_id':42,'group_id':18}}]:
            with self.assertRaises(server.zendesk_review.ReviewUnavailable):
                server.merge_actions().assert_can_submit(TARGET,selection=bad)
                actions.prepare(TARGET,bad)
        self.assertEqual(api.writes,[])
        review=actions.prepare(TARGET,chosen)
        server.merge_followups().record_submission(TARGET,review,register=True)
        self.assertEqual(review['state'],'ready');self.assertFalse(review['public'])
        server.merge_actions().assert_can_submit(TARGET,review['approval_id'],selection=chosen)
        return api,actions,chosen,review['approval_id']

    def test_assigned_elsewhere_solved_recovery_keeps_status_and_owner(self):
        api,actions,chosen,ident=self.assigned_note_review()
        result=actions.submit(ident,TARGET,chosen)
        self.assertEqual(result['state'],'confirmed');self.assertFalse(result['status_change_requested'])
        self.assertFalse(api.saved[0]['events'][0]['public']);self.assertNotIn('assignment',api.writes[0]['plan'])
        self.assertEqual((api.ticket['status'],api.ticket['assignee_id'],api.ticket['group_id']),('solved',77,18))
        server.merge_followups().record_submission(TARGET,result)
        self.assertIsNone(server.merge_actions().latest_followup(TARGET))
        actions.submit(ident,TARGET,chosen);self.assertEqual(len(api.writes),1)

    def test_assigned_elsewhere_open_allows_exact_note_and_solve(self):
        api,actions,chosen,ident=self.assigned_note_review('open')
        result=actions.submit(ident,TARGET,chosen)
        self.assertEqual(result['state'],'confirmed');self.assertTrue(result['status_change_requested'])
        self.assertEqual((api.ticket['status'],api.ticket['assignee_id'],api.ticket['group_id']),('solved',77,18))
        self.assertEqual(len(api.writes),1);self.assertFalse(api.saved[0]['events'][0]['public'])

    def test_assigned_elsewhere_owner_change_blocks_model(self):
        self.assigned_note_review(changed=True)

    def test_assigned_elsewhere_changed_owner_stops_final_approval(self):
        api,actions,chosen,ident=self.assigned_note_review()
        api.ticket['assignee_id']=88
        self.assertEqual(actions.submit(ident,TARGET,chosen)['state'],'stale')
        self.assertEqual(api.writes,[])

    def test_assigned_elsewhere_denial_never_retries(self):
        api,actions,chosen,ident=self.assigned_note_review()
        with patch.object(api,'put_submission',side_effect=server.zendesk_review.ReviewSignInRequired('Denied')) as put:
            result=actions.submit(ident,TARGET,chosen)
            self.assertEqual(result['state'],'stale');self.assertIn('denied',result['blocker'])
            actions.submit(ident,TARGET,chosen);self.assertEqual(put.call_count,1)
            self.assertEqual(api.writes,[])

    def private_review(self,legacy=False,reply_needed=False):
        from test_zendesk_submit import FakeAPI,selection
        connector=FakeConnector()
        merges=zendesk_merge.MergeActions(server.STATE_ROOT/'zendesk-merge-actions.sqlite3',lambda:connector)
        version=server._ticket_chats.open(CURRENT)['context_version']
        preview=merges.prepare(CURRENT,SOURCE,TARGET,NOTE,version,
            draft={**DRAFT,'customer_reply':'[No reply recommended. Merge review pending; keep current status.]'},followup=True)
        ident=preview['approval_id']
        merges.submit(ident,preview['selection'],True)
        connector.verify_state='completed'
        self.assertTrue(merges.verify(ident,CURRENT)['follow_up']['source_no_reply'])
        if legacy:
            with merges._connect() as db:
                row=merges._load(db,ident,CURRENT)
                row['follow_up'].update(state='blocked',kind='internal_note',request_id='e'*32,
                    message=f'The continuing ticket #{TARGET} is Solved. Reopen that ticket with separate approval before preparing a fresh reply or internal note. Nothing was sent or reopened.')
                merges._save(db,row)
            self.assertTrue(merges.current(CURRENT)['needs_draft_pair'])
        live={'ticket_id':TARGET,'requester_id':9,'status':'solved','draft_allowed':True,'checked_at':server.time.time()}
        with patch.object(server.zendesk_review,'read_ticket',return_value={'ticket':live}) as read, \
             patch.object(server.zendesk_disposition,'prepare',return_value=None), \
             patch.object(server,'run_owned_project',return_value={'status':'finished','result':outcome(TARGET,'x',legacy and not reply_needed)['result']}) as model:
            ready=server.merge_followups().choose(ident,CURRENT,'internal_note',
                automatic={**row['selection'],'revision':row['revision']} if legacy else None)
            read.assert_called_once_with(TARGET,solved_note_requester=9)
            server.zendesk_status.draft_access.assert_called_once_with(TARGET,solved_note_requester=9)
            self.assertEqual(ready['follow_up']['state'],'ready',ready['follow_up'])
            self.assertTrue(ready['follow_up']['private_only'])
            self.assertEqual(model.call_count,1)
            self.assertEqual('Fresh destination customer reply.' in ready['followup_ticket_chat']['turns'][-1]['text'],reply_needed)
            if legacy:
                self.assertEqual(ready['follow_up']['no_reply_recommended'],not reply_needed)
                self.assertFalse(ready['needs_draft_pair'])
        api=FakeAPI();api.ticket.update(id=int(TARGET),status='solved',custom_status_id=700)
        api.requester['id']=9
        actions=server.zendesk_submit.TicketActions(server.STATE_ROOT/'zendesk-note-actions.sqlite3',lambda:api)
        actions.private_note_check=server.verified_private_note
        chosen={**selection(status='unchanged'),'body':'Fresh destination private note.'}
        return api,actions,chosen

    def test_solved_private_review_and_final_approval_only_on_verified_destination(self):
        api,actions,chosen=self.private_review(legacy=True)
        for change in [{'mode':'email_reply'},{'status':'open','custom_status_id':600},{'body':'Stale source note.'}]:
            with self.assertRaises(zendesk_merge.ReviewUnavailable):actions.prepare(TARGET,{**chosen,**change})
        with self.assertRaises(zendesk_merge.ReviewUnavailable):server.merge_actions().assert_can_submit(SOURCE)
        review=actions.prepare(TARGET,chosen)
        server.merge_followups().record_submission(TARGET,review,register=True)
        self.assertEqual(review['state'],'ready');self.assertEqual(api.writes,[])
        result=actions.submit(review['approval_id'],TARGET,chosen)
        self.assertEqual(result['state'],'confirmed');self.assertFalse(result['public'])
        self.assertFalse(result['status_change_requested']);self.assertEqual(api.ticket['status'],'solved')
        self.assertEqual(api.writes[0]['ticket_id'],TARGET)
        self.assertFalse(api.saved[0]['events'][0]['public'])
        server.merge_followups().record_submission(TARGET,result)
        self.assertIsNone(server.merge_actions().latest_followup(TARGET))
        actions.submit(review['approval_id'],TARGET,chosen)
        self.assertEqual(len(api.writes),1)

    def test_solved_draft_pair_retains_needed_public_copy_but_cannot_send_it(self):
        api,actions,chosen=self.private_review(legacy=True,reply_needed=True)
        with self.assertRaises(zendesk_merge.ReviewUnavailable):
            actions.prepare(TARGET,{**chosen,'mode':'email_reply','body':'Fresh destination customer reply.'})
        self.assertEqual(actions.prepare(TARGET,chosen)['state'],'ready')
        self.assertEqual(api.writes,[])

    def test_solved_private_review_rechecks_assignment_and_draft_before_post(self):
        api,actions,chosen=self.private_review()
        api.ticket['assignee_id']=99
        with self.assertRaises(zendesk_merge.ReviewUnavailable):actions.prepare(TARGET,chosen)
        api.ticket['assignee_id']=42
        review=actions.prepare(TARGET,chosen)
        server.merge_followups().record_submission(TARGET,review,register=True)
        binding=server._ticket_chats.open(TARGET)['draft_binding']
        server._ticket_chats.save_draft(TARGET,binding,'internal-note','Revised private note.','f'*32)
        self.assertEqual(actions.submit(review['approval_id'],TARGET,chosen)['state'],'stale')
        self.assertEqual(api.writes,[])
        self.assertEqual(actions.prepare(TARGET,{**chosen,'body':'Revised private note.'})['state'],'ready')

    def row(self):
        return {'selection':{'source_ticket_id':SOURCE,'target_ticket_id':TARGET},
            'preview':{'target':{'requester_id':42},'conversation':{'source':{'comments':[{'body':'Synthetic customer ask'}]}}},
            'result':{'operation_id':'a'*32},'follow_up':{'retained_draft':DRAFT}}

    def test_handoff_passes_fresh_destination_evidence_to_existing_draft_only_flow(self):
        snapshot={'ticket_id':TARGET,'requester_id':42,'draft_allowed':True,'draft_reuse_eligible':True}
        def draft(query,number,request_id,review_id=None):
            self.assertEqual(number,TARGET);self.assertEqual(query,server.ticket_chats.reply_check_query(TARGET))
            evidence=server.zendesk_review.snapshots.get(review_id,TARGET)
            self.assertTrue(evidence['draft_reuse_eligible'])  # Original read completeness survives.
            self.assertIsNone(server.ticket_chats.draft_evidence(number,evidence,'native','rev'))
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
