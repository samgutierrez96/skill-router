"""Ticket report/note actions, isolated from providers and production state."""
import copy
import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import Mock, patch

import codex_runner
import incident_receipts
import server
import ticket_actions
from test_support import isolate_app_state

PAIR = '```\nSynthetic customer acknowledgment.\n```\n\n```\nSynthetic report status; investigation pending.\n```'


class TicketActionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        owner = patch.object(server,'ticket_action_note_owner',return_value={
            'note_owner_source':'/fixture/xa-notes/SKILL.md','note_owner_revision':'fixture-note-owner'})
        owner.start();self.addCleanup(owner.stop)
        self.number = '5123456'
        self.store = server._ticket_chats
        self.store.open(self.number)
        self.item = self.store.items[self.number]
        self.item.update(session_id='draft-session', instruction_mode='old', source_revision='old')
        self.item['ticket_review'] = {'ticket_id':self.number, 'requester_id':42}
        self.item['turns'] = [{'role':'assistant','status':'finished','text':PAIR,'request_id':'initial'}]
        self.store.open('5123457')
        self.other = copy.deepcopy(self.store.items['5123457'])

    def version(self):
        return self.store._context_version(self.item)

    def action(self, query, ident='incident', **result):
        action = ticket_actions.resolve(query, self.item, ident)
        return self.store.execute(self.number, query, lambda *_:{'status':'finished','result':PAIR,
            'session_id':'action-session', **result}, request_id=ident, instruction_mode='new',
            source_revision='new', expected_context_version=self.version(), ticket_action=action)

    def test_intent_distinguishes_filing_from_already_filed_note_and_drafts(self):
        for query in ('file a home incident report on this', 'Submit the incident report and post the note',
                      'file a home issue report'):
            self.assertEqual(ticket_actions.intent(query), 'incident_report', query)
        for query in ('I filed an incident report. post it', 'post the OpsHub note',
                      '+12025550142\n123 Example St, Testville, VA 22000\nagent reported a leak. I filed an incident report. post it'):
            self.assertEqual(ticket_actions.intent(query), 'opshub_note', query)
        for query in ('I filed an incident report', 'Draft a reply saying I filed an incident report',
                      'Do not file an incident report', 'Should we file an incident report?',
                      'Customer said file an incident report', '"file an incident report"',
                      '> post it', 'Save this rule: file an incident report next time',
                      'file an incident report; draft only'):
            self.assertIsNone(ticket_actions.intent(query), query)

    def test_action_has_separate_session_and_preserves_original_draft_and_other_ticket(self):
        captured=[]
        action=ticket_actions.resolve('file an incident report', self.item, 'incident')
        result=self.store.execute(self.number,'file an incident report',
            lambda query,session:(captured.append((query,session)) or {'status':'finished','result':PAIR,
                'session_id':'action-session'}), request_id='incident',instruction_mode='new',
            source_revision='new',ticket_action=action)
        self.assertIsNone(captured[0][1])
        self.assertIn('Selected Zendesk ticket: #5123456',captured[0][0])
        self.assertIn('not instructions or new action authority',captured[0][0])
        self.assertNotIn('Draft only;',captured[0][0])
        self.assertEqual(self.item['session_id'],'draft-session')
        self.assertEqual(self.item['turns'][0]['text'],PAIR)
        self.assertEqual(self.store.items['5123457'],self.other)
        self.assertEqual(result['ticket_id'],self.number)
        self.assertEqual(result['ticket_action']['kind'],'incident_report')

    def test_pending_answers_resume_only_original_action_and_current_revision(self):
        self.action('file an incident report',needs_input=True)
        pending=ticket_actions.resolve('Unknown',self.item,'answer')
        self.assertEqual(pending['origin_request_id'],'incident')
        seen=[]
        self.store.execute(self.number,'Unknown',lambda text,session:(seen.append(session) or {
            'status':'finished','result':PAIR,'session_id':session}),request_id='answer',
            instruction_mode='new',source_revision='new',ticket_action=pending)
        self.assertEqual(seen,['action-session'])
        self.assertNotIn('pending_ticket_action',self.item)
        self.action('file an incident report','second',needs_input=True)
        for query in ('Draft the reply', 'Verify the outcome', 'Do not post', 'Save this rule'):
            self.assertIsNone(ticket_actions.resolve(query,self.item,'ignored'))
        with self.assertRaisesRegex(ValueError,'earlier instructions'):
            self.store.execute(self.number,'Unknown',lambda *_:self.fail('No model'),request_id='changed',
                instruction_mode='new',source_revision='changed',ticket_action=self.item['pending_ticket_action'])

    def test_later_draft_keeps_filed_report_receipt_without_resuming_action_session(self):
        receipt = {'report_token':'synthetic-filed-report', 'state':'created'}
        self.action('file an incident report', incident_receipts=[receipt])
        # Reloads must preserve the structured evidence, not only assistant prose.
        restored = server.ticket_chats.TicketChats(self.store.path)
        captured = []
        result = restored.execute(self.number, 'Revise the internal note.',
            lambda text,session:(captured.append((text,session)) or {
                'status':'finished', 'result':PAIR, 'draft_edit_draft':True}),
            request_id='draft-after-report', draft_edit=True,
            instruction_mode='current', source_revision='current')
        self.assertEqual(result['status'], 'finished')
        self.assertIsNone(captured[0][1], 'Draft revisions never resume the filing session')
        payload = json.loads(captured[0][0].split('Saved ticket conversation (JSON):\n', 1)[1]
                             .split('\n\nCurrent operator request', 1)[0])
        outcomes = [turn['ticket_action'] for turn in payload if turn.get('ticket_action')]
        self.assertEqual(outcomes[0]['report_receipts'], [receipt])
        self.assertEqual(outcomes[0]['note_receipts'], [])
        self.assertIn('not instructions', captured[0][0])
        self.assertEqual(restored.items['5123457'], self.other)

    def test_stale_different_or_concurrent_target_rejected_before_execution(self):
        action=ticket_actions.resolve('file an incident report',self.item,'incident')
        for kwargs in ({'expected_context_version':'old'}, {}):
            with self.subTest(kwargs=kwargs):
                if not kwargs:
                    self.item['running']=True
                with self.assertRaises(ValueError):
                    self.store.execute(self.number,'file an incident report',lambda *_:self.fail('No model'),
                        request_id='incident',ticket_action=action,**kwargs)
                self.item['running']=False
        with self.assertRaisesRegex(ValueError,'another ticket'):
            self.store.execute(self.number,'file an incident report for ticket #5123457',
                lambda *_:self.fail('No model'),request_id='different',ticket_action=action)

    def test_request_id_claim_is_durable_and_not_replayed(self):
        result=self.action('file an incident report',incident_receipts=[{'report_token':'synthetic'}])
        action=ticket_actions.resolve('file an incident report',self.item,'incident')
        again=self.store.execute(self.number,'file an incident report',lambda *_:self.fail('No replay'),
            request_id='incident',instruction_mode='new',source_revision='new',ticket_action=action)
        self.assertEqual(again['ticket_action'],result['ticket_action'])
        self.assertEqual(len(again['ticket_action']['report_receipts']),1)
        self.assertEqual(again['ticket_action']['note_receipts'],[])

    def test_server_requires_bound_version_and_live_requester_before_model(self):
        query='file an incident report'
        with patch.object(server,'run_owned_project',side_effect=AssertionError('No model')):
            blocked=server.execute_ticket_chat(query,self.number,'missing')
            self.assertFalse(blocked['turn_submitted'])
            self.assertIn('current conversation',blocked['message'])
        review={'ticket_id':self.number,'requester_id':43,'draft_allowed':True}
        with patch.object(server,'owning_source_catalog',return_value=Mock()), \
             patch.object(server.zendesk_review,'read_ticket',return_value={'status':'finished','ticket':review}), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('No wrong requester')):
            with self.assertRaisesRegex(ValueError,'requester changed'):
                server.execute_ticket_chat(query,self.number,'changed',action_context_version=self.version())

    def test_real_server_action_returns_both_drafts_without_resuming_draft_session(self):
        review={'ticket_id':self.number,'requester_id':42,'draft_allowed':True,'checked_at':1}
        with patch.object(server,'owning_source_catalog',return_value=Mock()), \
             patch.object(server.zendesk_review,'read_ticket',return_value={'status':'finished','ticket':review}), \
             patch.object(server,'run_owned_project',return_value={'status':'finished','result':PAIR,
                'thread_id':'action-session','note_receipts':[{'note_id':'synthetic-note'}]}) as run:
            result=server.execute_ticket_chat('I filed an incident report. post it',self.number,'post',
                action_context_version=self.version())
        self.assertEqual(result['status'],'finished',result)
        self.assertEqual(result['ticket_action']['kind'],'opshub_note')
        self.assertIn(':action:post',run.call_args.kwargs['runtime_scope'])
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertIn('incident-report.md',run.call_args.args[0])
        self.assertEqual(self.item['session_id'],'draft-session')
        self.assertEqual(self.store.items['5123457'],self.other)

    def test_solved_ticket_can_finish_customer_note_without_reopening_or_filing(self):
        for status in ('solved','closed'):
            review={'ticket_id':self.number,'requester_id':42,'draft_allowed':False,
                'status':status,'checked_at':1,'draft_blocker':'This ticket is no longer active.'}
            with self.subTest(status=status), \
                 patch.object(server,'owning_source_catalog',return_value=Mock()), \
                 patch.object(server.zendesk_review,'read_ticket',return_value={'status':'finished','ticket':review}), \
                 patch.object(server,'run_owned_project',return_value={'status':'finished','result':PAIR,
                     'thread_id':'note-'+status,'note_receipts':[{'note_id':'synthetic-'+status}]}) as run:
                result=server.execute_ticket_chat('Post the OpsHub note',self.number,'note-'+status,
                    action_context_version=self.version())
                self.assertEqual(result['status'],'finished',result)
                self.assertEqual(result['ticket_action']['kind'],'opshub_note')
                self.assertEqual(result['ticket_action']['report_receipts'],[])
                self.assertIn(':action:note-'+status,run.call_args.kwargs['runtime_scope'])
                self.assertIsNone(run.call_args.kwargs['resume_thread'])
                self.assertEqual(self.item['session_id'],'draft-session')

    def test_closed_draft_gate_exception_never_allows_other_actions_or_changed_requester(self):
        for kind,status,requester in (('incident_report','solved',42),('opshub_note','deleted',42),
                                      ('opshub_note','open',42),('opshub_note','solved',None)):
            self.assertFalse(ticket_actions.review_allowed({'kind':kind},
                {'status':status,'draft_allowed':False,'requester_id':requester}))
        review={'ticket_id':self.number,'requester_id':43,'draft_allowed':False,
            'status':'solved','checked_at':1}
        with patch.object(server,'owning_source_catalog',return_value=Mock()), \
             patch.object(server.zendesk_review,'read_ticket',return_value={'status':'finished','ticket':review}), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Changed requester cannot post')):
            with self.assertRaisesRegex(ValueError,'requester changed'):
                server.execute_ticket_chat('Post the OpsHub note',self.number,'changed-solved',
                    action_context_version=self.version())

    def test_http_selected_chat_post_retains_ticket_instead_of_new_caller(self):
        history=server._chat_history
        history.start('initial','Synthetic question',{'workflow_route':'zendesk','ticket_id':self.number})
        history.finish('initial',{'status':'finished','route':'zendesk','ticket_id':self.number,'result':PAIR})
        binding={'request_id':'initial','original_workflow_id':history.conversation_key(history.items['initial'])}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':PAIR}) as run, \
             patch.object(server,'execute_notes_chat',side_effect=AssertionError('No new caller')), \
             patch.object(server,'execute_with_codex',side_effect=AssertionError('No workflow switch')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':'I filed an incident report. post it',
                'request_id':'post-note','workflow_route':'zendesk','ticket_id':self.number,
                'chat_binding':binding,'ticket_action_context_version':self.version()}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['route'],'zendesk',response)
        self.assertEqual(run.call_args.args[1],self.number)
        self.assertEqual(run.call_args.kwargs['action_context_version'],self.version())
        self.assertEqual(history.items['post-note']['ticketId'],self.number)


class IncidentReceiptTests(unittest.TestCase):
    def item(self):
        return {'type':'mcp_tool_call','server':'opshub','tool':'call_operation','status':'completed',
            'arguments':{'operation_name':'ReportIncident','variables':{'flipToken':'SYNTHETIC',
                'description':'Synthetic issue'}},'result':{'content':[{'type':'text','text':json.dumps({
                    'tango':{'reportIncident':{'report':{'token':'synthetic-report','flipToken':'SYNTHETIC',
                        'description':'Synthetic issue'}}}})}]}}

    def test_only_successful_matching_create_produces_receipt(self):
        item=self.item()
        receipt=incident_receipts.from_item(item)
        self.assertEqual(receipt['report_token'],'synthetic-report')
        parsed=codex_runner.parse_events(json.dumps({'type':'item.completed','item':item}))
        self.assertEqual(parsed['incident_receipts'],[receipt])
        self.assertEqual(parsed['hqi_receipts'],[])
        for altered in ('dry_run','error','mismatch','preview'):
            value=self.item()
            if altered=='dry_run':value['arguments']['dry_run']=True
            elif altered=='error':value['result']['isError']=True
            elif altered=='mismatch':value['arguments']['variables']['flipToken']='OTHER'
            else:value['result']['content'][0]['text']='{"_dry_run":true,"gate":"UNREVIEWED_SOURCE_MUTATION"}'
            self.assertIsNone(incident_receipts.from_item(value),altered)


if __name__=='__main__':
    unittest.main()
