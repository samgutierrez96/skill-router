"""Synthetic multi-customer completion. No live state, connectors or models."""
import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from http.client import HTTPConnection
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import escalations
import note_receipts
from test_escalation_receipts import send, URL
from test_note_receipts import item
from test_support import isolate_app_state
import server


def multiple(*, failed_second=False):
    first = item()
    first['arguments']['variables']['body'] = first['arguments']['variables']['body'].replace('Follow Up Link: N/A', 'Follow Up Link: ' + URL)
    second = copy.deepcopy(first)
    second['arguments']['variables']['contextIdentifier'] = 'synthetic-second-customer'
    second['result']['content'][0]['text'] = json.dumps({'notes':{'createNote':{'note':{'id':'synthetic-second-note'}}}})
    if failed_second:
        second.update(status='failed',error={'message':'Synthetic failure'},result={'isError':True})
    events = [{'type':'item.completed','item':event} for event in (send(),first,second,
        {'type':'agent_message','text':'Posted notes to both customer records.'})]
    return {'status':'finished','session_id':'synthetic-session',
        **codex_runner.parse_events('\n'.join(json.dumps(event) for event in events))}


class MultiReceiptTests(unittest.TestCase):
    def complete(self, flows):
        return flows.execute('send and post it',lambda *args:multiple(),request_id='first')

    def test_two_create_receipts_complete_and_clear_old_draft_controls(self):
        flows = escalations.Workflows()
        first = flows.execute('send and post it',lambda *args:{'status':'finished','session_id':'synthetic-session',
            'result':'Draft saved.','blockers':['slack_channel_restricted'],
            'escalation_evidence':{'draft':{'draft_id':'synthetic-draft','draft_url':'https://example.invalid/'}}},request_id='draft')
        done = flows.execute('',lambda *args:multiple(),workflow_id=first['workflow_id'],action='post_note',request_id='posted')
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertEqual(len(done['workflow']['posted_notes']),2)
        self.assertEqual(done['workflow']['posted_note'],done['workflow']['posted_notes'][0])
        self.assertEqual(done['workflow']['slack_url'],URL)
        for field in ('blocker_code','question','draft_id','draft_url'):
            self.assertNotIn(field,done['workflow'])
        self.assertIn('2 OpsHub notes',done['workflow']['message'])
        self.assertNotIn('PRIVATE-TOKEN',json.dumps(done))
        duplicate = flows.execute('',lambda *args:self.fail('Do not repost'),
            workflow_id=done['workflow_id'],action='post_note',request_id='duplicate')
        self.assertEqual(duplicate['status'],'error')

    def test_saved_receipt_set_and_acknowledgement_survive_reopen(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'synthetic-workflows.json'
            flows = escalations.Workflows(path)
            first = self.complete(flows)
            handle = first['workflow_id']
            flows = escalations.Workflows(path)
            state = copy.deepcopy(flows.items[handle])
            for index,text in enumerate(("ok we're good",'All set.','Thanks!','okay, thank you.')):
                response = flows.execute(text,lambda *args:self.fail('Acknowledgement must not call a model'),
                    workflow_id=handle,action='reply',request_id=f'ack-{index}')
                self.assertEqual(response['status'],'finished')
                self.assertEqual(response['workflow']['stage'],'complete')
                self.assertEqual(response['result'],'All set.')
                self.assertEqual(response['execution_mode'],'local')
                self.assertEqual(flows.items[handle],state,'No thread, receipt or workflow mutation')
                self.assertEqual(flows.execute(text,lambda *args:self.fail('Duplicate ack'),
                    workflow_id=handle,action='reply',request_id=f'ack-{index}'),response)
            self.assertEqual(len(escalations.Workflows(path).public(handle)['workflow']['posted_notes']),2)

    def test_acknowledgement_never_confirms_unfinished_work(self):
        flows = escalations.Workflows()
        first = flows.execute('Draft.',lambda *args:{'status':'finished','session_id':'synthetic-session','result':'Draft ready.'},request_id='draft')
        calls=[]
        response=flows.execute("ok we're good",lambda *args:calls.append(args) or {
            'status':'finished','session_id':'synthetic-session','result':'All set.'},
            workflow_id=first['workflow_id'],action='reply',request_id='ack')
        self.assertEqual(len(calls),1)
        self.assertNotEqual(response['workflow']['stage'],'complete')
        self.assertNotIn('posted_note',response['workflow'])
        for text in ('Thanks, post it.','All set?','The caller said all set.',
                     '"All set"','```\nthanks\n```','Thanks. Repost both.'):
            self.assertFalse(escalations.acknowledges_completion(text),text)

    def test_current_reads_must_cover_both_targets_even_after_incomplete_verification(self):
        flows=escalations.Workflows()
        first=self.complete(flows)
        notes=first['workflow']['posted_notes']
        for index,observed in enumerate(([notes[0]],[notes[0]],notes)):
            response=flows.execute('',lambda *args:{'status':'finished','session_id':'verified',
                'result':'Current check finished.','escalation_evidence':{'slack_urls':[URL],'observed_notes':observed}},
                workflow_id=first['workflow_id'],action='verify',request_id=f'verify-{index}')
            self.assertEqual(response['workflow']['stage'],'complete' if index==2 else 'uncertain')
            self.assertEqual(len(response['workflow']['posted_notes']),len(observed))

    def test_receipts_for_unrelated_customers_and_new_creates_are_not_verification_reads(self):
        for variant in ('other-customer','create-only','no-reads'):
            with self.subTest(variant=variant):
                flows=escalations.Workflows()
                first=self.complete(flows)
                note=copy.deepcopy(first['workflow']['posted_notes'][0])
                note['customer_url']='https://opshub.apps.opendoor.com/customers/unrelated'
                evidence={'slack_urls':[URL],**({'observed_notes':[note]} if variant=='other-customer'
                    else {'posted_notes':first['workflow']['posted_notes']} if variant=='create-only' else {})}
                response=flows.execute('',lambda *args:{'status':'finished','session_id':'verified','result':'All set.',
                    'escalation_evidence':evidence},workflow_id=first['workflow_id'],action='verify',request_id='verify')
                self.assertNotEqual(response['workflow']['stage'],'complete')
                self.assertNotIn('posted_note',response['workflow'])

    def test_ambiguous_or_invalid_multi_receipts_cannot_complete(self):
        for variant in ('same-customer','different-slack','invalid-hash','malformed','url-prefix'):
            with self.subTest(variant=variant):
                response=multiple()
                notes=response['escalation_evidence']['posted_notes']
                if variant=='same-customer': notes[1]['customer_url']=notes[0]['customer_url']
                elif variant in {'different-slack','url-prefix'}:
                    notes[1]['body']=notes[1]['body'].replace(URL,URL+'9')
                    notes[1]['body_sha256']=note_receipts.body_hash(notes[1]['body'])
                    if variant=='different-slack': response['escalation_evidence']['slack_urls'].append(URL+'9')
                elif variant=='invalid-hash': notes[1]['body_sha256']='invalid'
                else: notes.append('not-a-receipt')
                done=escalations.Workflows().execute('send and post it',lambda *args:response,request_id=variant)
                self.assertNotEqual(done['workflow']['stage'],'complete')

    def test_duplicate_events_deduplicate_without_dropping_a_customer(self):
        response=multiple()
        response['escalation_evidence']['posted_notes']*=2
        done=escalations.Workflows().execute('send and post it',lambda *args:response,request_id='deduplicate')
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertEqual(len(done['workflow']['posted_notes']),2)

    def test_failed_second_create_stays_unconfirmed_and_can_continue_without_reposting_first(self):
        flows=escalations.Workflows()
        response=multiple(failed_second=True)
        self.assertEqual(len(response['escalation_evidence']['posted_notes']),1)
        self.assertEqual(len(response['escalation_evidence']['note_targets']),2)
        first=flows.execute('send and post it',lambda *args:response,request_id='one-failed')
        self.assertEqual(first['workflow']['stage'],'uncertain')
        self.assertEqual(len(first['workflow']['posted_notes']),1)
        missing=multiple()
        missing['escalation_evidence']['posted_notes']=missing['escalation_evidence']['posted_notes'][1:]
        missing['escalation_evidence']['note_targets']=missing['escalation_evidence']['note_targets'][1:]
        calls=[]
        done=flows.execute('',lambda *args:calls.append(args) or missing,
            workflow_id=first['workflow_id'],action='post_note',request_id='missing-only')
        self.assertEqual(len(calls),1,'One posted target must not suppress the missing-target continuation')
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertEqual(len(done['workflow']['posted_notes']),2)

    def test_failed_create_target_can_be_resolved_by_an_exact_current_note_read(self):
        flows=escalations.Workflows()
        first=flows.execute('send and post it',lambda *args:multiple(failed_second=True),request_id='one-failed')
        notes=multiple()['escalation_evidence']['posted_notes']
        for row in notes:
            row['created_at']=datetime.fromtimestamp(flows.items[first['workflow_id']]['created'],timezone.utc).isoformat()
        done=flows.execute('',lambda *args:{'status':'finished','session_id':'verified','result':'Current records verified.',
            'escalation_evidence':{'slack_urls':[URL],'observed_notes':notes}},
            workflow_id=first['workflow_id'],action='verify',request_id='verified')
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertEqual(len(done['workflow']['posted_notes']),2)

    def test_real_pending_question_is_not_erased_by_note_receipts(self):
        response=multiple()
        question='Which remaining profile should be reviewed?'
        response['result']=question
        done=escalations.Workflows().execute('send and post it',lambda *args:response,request_id='question')
        self.assertEqual(done['workflow']['stage'],'needs_input')
        self.assertEqual(done['workflow']['question'],question)

    def test_invalid_plural_saved_state_does_not_fall_back_to_valid_singular(self):
        response=multiple()
        first=escalations.Workflows().execute('send and post it',lambda *args:response,request_id='complete')
        state=copy.deepcopy(first['workflow'])
        state['posted_notes'][1]['body_sha256']='invalid'
        repaired=escalations.receipt_backed_state(state)
        self.assertEqual(repaired['stage'],'uncertain')
        self.assertNotIn('posted_note',repaired)


class MultiReceiptHttpTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_multi_customer_completion_then_acknowledgement_through_actual_handler(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        def request(payload):
            connection=HTTPConnection('127.0.0.1',httpd.server_port)
            try:
                connection.request('POST','/api/run',json.dumps({'workflow_route':'xa-quick-slack',**payload}))
                return json.loads(connection.getresponse().read())
            finally:
                connection.close()
        try:
            response=multiple()
            response['thread_id']='synthetic-session'
            with patch.object(server,'run_project',return_value=response) as runner:
                done=request({'query':'Escalate to synthetic owner. Send and post it.','request_id':'http-multi'})
                self.assertEqual(done['status'],'finished')
                self.assertEqual(done['workflow']['stage'],'complete')
                self.assertEqual(len(done['workflow']['posted_notes']),2)
                acknowledgement=request({'query':"ok we're good",'workflow_id':done['workflow_id'],
                    'chat_binding':{'request_id':'http-multi','original_workflow_id':'workflow:'+done['workflow_id']},
                    'workflow_action':'reply','request_id':'http-ack'})
                self.assertEqual(runner.call_count,1,'The acknowledgement never runs the model or a customer action')
                self.assertEqual(acknowledgement['status'],'finished')
                self.assertEqual(acknowledgement['response_kind'],'local_completion')
                self.assertNotIn('post_receipt',acknowledgement,'Local Done never manufactures a posting receipt')
                self.assertEqual(server._escalation_workflows.items[done['workflow_id']]['state']['stage'],'complete')
                self.assertEqual(len(server._escalation_workflows.items[done['workflow_id']]['state']['posted_notes']),2)
                self.assertNotIn('output_warning',acknowledgement,'An intentional acknowledgement is not a malformed copy box')
                self.assertNotIn('needs_input',acknowledgement)
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__=='__main__':
    unittest.main()
