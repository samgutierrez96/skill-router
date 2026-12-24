"""Selected-chat synthetic fixtures. No model, Chrome or network."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import chat_history
import chat_continuity
import note_receipts
import saved_note_actions as actions
import server

URL = 'https://opshub.apps.opendoor.com/customers/fixture'
BODY = 'Property Address: N/A\nReason for Call: Test\nCustomer Concerns: Example\nSolution Offered: Called Monday.\nFollow Up Link: N/A'
RECEIPT = dict(note_id='one',customer_url=URL,body_sha256=note_receipts.body_hash(BODY))


class SavedNotes(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        self.enter(patch.dict(os.environ, SKILL_ROUTER_CODEX_BIN='fixture',SKILL_ROUTER_CODEX_MODEL='fixture'))
        self.enter(patch.object(actions.app_server,'permission_settings',return_value={'approvalPolicy':'never'}))
        self.lease = self.enter(patch.object(actions.app_server,'client_lease'))
        runtime = self.lease.return_value.__enter__.return_value
        runtime.direct_tools.return_value.__enter__.return_value.side_effect = self.call
        self.writes = []
        self.operator = 'fixture'
        self.success = True
        self.missing = False
        self.revision = 'one'
        self.sequence = 0
        self.select('xa-notes')

    def enter(self, context):
        self.addCleanup(context.__exit__,None,None,None)
        return context.__enter__()

    def select(self, route):
        self.row = dict(contextIdentifier='fixture',body=BODY,id='one',updatedAt='v1')
        self.sequence += 1
        self.history = chat_history.ChatHistory(self.path/f'{route}-{self.sequence}.json')
        data = dict(status='finished',route=route,result=BODY,note_receipts=[RECEIPT])
        self.payload = dict(workflow_route=route)
        if route == 'xa-notes':
            data.update(notes_chat=dict(id='session',call_id='call'),post_receipt=RECEIPT,post_status='posted')
        elif route == 'xa-quick-slack':
            data.update(workflow_id='flow',workflow=dict(stage='complete',posted_notes=[dict(RECEIPT,body=BODY)]))
            data.pop('note_receipts')
        elif route == 'zendesk':
            self.payload['ticket_id']='123456'
            data.update(ticket_id='123456')
        else:
            data.update(task_workflow_id='task')
        self.history.start('origin','synthetic',self.payload)
        self.history.finish('origin',data)

    def call(self, server_name, tool, args):
        if server_name!='opendoor-opshub':
            raise AssertionError()
        op = args.get('id')
        name = 'DeleteCustomerNote' if op=='delete-customer-note' else 'UpdateCustomerNote'
        if tool=='opshub_execute_action' and op=='get-current-human':
            data={'webHuman':{'getCurrentHuman':{'human':{'token':self.operator,'email':'fixture@opendoor.com'}}}}
        elif tool=='opshub_whoami':
            data={'authenticated':True,'email':'fixture@opendoor.com'}
        elif tool=='opshub_execute_action' and op=='search-acq-notes':
            rows=[self.row] if self.row else []
            missing = self.missing is True or self.missing == 'after' and bool(self.writes)
            data={'notes':{'searchNotes':{'notes':rows,'numResults':len(rows)+int(missing)}}}
        elif tool=='opshub_describe_action':
            keys=['id','contextType']+(['body'] if name.startswith('Update') else [])
            data=dict(id=op,kind='mutation',operationName=name,confirmedRequired=True,variables=[dict(name=k) for k in keys])
        elif tool=='opshub_execute_mutation' and 'confirmed' not in args:
            values=dict(args['variables'])
            if 'body' in values:
                values['body']=values['body'][:80]+'…'
            data=dict(status='preview_only',nothingChanged=True,action=dict(
                actionId=op,kind='mutation',operationName=name,variables=values))
        else:
            self.writes.append((tool,args))
            if op=='delete-customer-note':
                self.row=None
                data={'notes':{'deleteNote':{'success':self.success}}}
            else:
                self.row['body']=args['variables']['body']
                data={'notes':{'updateNote':{'note':self.row}}}
        return {'content':[{'type':'text','text':json.dumps(dict(tool=tool,data=data,environment='production'))}]}

    def send(self,text,anchor=None):
        h=self.history
        row=anchor or list(h.items.values())[-1]
        binding=dict(request_id=row['id'],original_workflow_id=chat_continuity.original_workflow(h,row))
        p=chat_continuity.bind_reply(h,dict(self.payload,query=text,chat_binding=binding,request_id='r'+str(len(h.items))))
        h.start(p['request_id'],text,p)
        result=actions.execute(h,p,actions.selected_command(h,p,text),threading.Event(),lambda route:self.revision)
        h.finish(p['request_id'],result)
        return result

    def http_fixture(self):
        from test_support import isolate_app_state
        isolate_app_state(self)
        self.enter(patch.object(server,'_chat_history',self.history))
        dispatch = self.enter(patch.object(server,'run_project',side_effect=AssertionError('Unexpected model')))
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def request(text, anchor=None):
            previous=anchor or list(self.history.items.values())[-1]
            binding=dict(request_id=previous['id'],original_workflow_id='notes:call')
            data=dict(query=text,workflow_route='xa-notes',notes_chat_enabled=True,
                      request_id='op-'+str(len(self.history.items)),chat_binding=binding,
                      review_context_id=previous['id'],notes_chat_context=dict(id='session',call_id='call',action='follow_up'))
            connection = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            try:
                connection.request('POST','/api/run',json.dumps(data),{'Accept':'application/x-ndjson'})
                return json.loads(connection.getresponse().read().splitlines()[-1])['data']
            finally:
                connection.close()
        return request,dispatch

    def test_http_bound_preview_only_and_no_fallthrough(self):
        request,dispatch = self.http_fixture()
        self.assertTrue(request('Delete the posted OpsHub note')['needs_input'])
        self.assertEqual(request('Post it')['note_action'],'not_submitted')
        self.assertFalse(self.writes)
        self.assertTrue(request('Delete the posted OpsHub note')['needs_input'])
        self.assertEqual(request('Confirm note deletion')['note_action'],'deleted')
        self.assertEqual(len(self.writes),1)
        dispatch.assert_not_called()

    def test_correction_preview_cancel_then_confirm_after_switch_never_appends(self):
        request,dispatch = self.http_fixture()
        self.operator = '[redacted]'
        current = BODY.replace('\n','\n\n')
        self.row['body'] = current
        receipt = dict(RECEIPT,body_sha256=note_receipts.body_hash(current))
        self.history.items['origin']['data'].update(result='```\n'+current+'\n```',
            post_receipt=receipt,note_receipts=[receipt])
        revised = current.replace('Called Monday.', 'Scheduled a walkthrough for December 2, 2026, at noon CT.')
        draft = self.enter(patch.object(server.correction_evidence,'complete',return_value={
            'status':'finished','result':'```\n'+revised+'\n```',
            'draft_evidence':{'kind':'record','status':'checked','read_only':True,'reads':3}}))
        first = request('Edit the note, I scheduled an IWT.')
        self.assertEqual(first.get('preflight_error'),'update_preview',first)
        self.assertEqual(first['edit_review']['current'],current)
        self.assertTrue(first['needs_input'])
        self.assertFalse(self.writes)
        self.assertIn('cancelled',request('Cancel this edit')['note_correction']['message'])
        self.assertFalse(self.writes)
        preview = request('post the note')
        self.assertIn('Confirm this edit',preview['input_question'])
        self.assertFalse(self.writes)
        anchor=list(self.history.items.values())[-1]
        self.history.start('different','Another call',self.payload)
        self.history.finish('different',dict(route='xa-notes',status='finished',
            notes_chat=dict(id='other-session',call_id='other-call'),result='Other call.'))
        final = request('Confirm this edit',anchor)
        self.assertEqual(final.get('note_action'),'updated',final)
        self.assertEqual(final['post_receipt']['note_id'],RECEIPT['note_id'])
        self.assertEqual(self.row['body'],revised)
        self.assertEqual(len(self.writes),1)
        self.assertEqual(self.writes[0][1]['id'],'update-customer-note')
        self.assertTrue(self.writes[0][1]['confirmed'])
        self.assertEqual(self.history.items['different']['data']['result'],'Other call.')
        draft.assert_called_once()
        dispatch.assert_not_called()

    def test_registered_sources(self):
        for route in ['xa-notes','xa-quick-slack','agent-verification','xa-admin-account-merge','zendesk']:
            self.assertTrue(server.workflow_source_revision(route))
            self.assertTrue(server.owning_source_catalog().snapshot(route))

    def test_explicit_only(self):
        for text in ['Post it','delete the draft','delete my account','Can I delete a note?',
                'do not delete the note','"delete the note"','caller said delete the note',
                'remove the typo from the note','confirm','proceed','delete the note and post it']:
            self.assertIsNone(actions.command(text),text)

    def test_all_owners(self):
        for route in ['xa-notes','xa-quick-slack','agent-verification','xa-admin-account-merge','zendesk']:
            with self.subTest(route=route):
                self.select(route)
                self.writes.clear()
                view=self.send('Delete the posted OpsHub note')
                self.assertIn(BODY,view['result'])
                self.assertTrue(view['needs_input'])
                self.assertFalse(self.writes)
                result=self.send('Confirm note deletion')
                self.assertEqual(result['note_action'],'deleted',result)
                self.assertNotIn('post_receipt',result)
                self.assertEqual(self.writes,[('opshub_execute_mutation',dict(id='delete-customer-note',
                    confirmed=True,variables=dict(id='one',contextType='CONTACT')))])
                self.assertEqual(self.send('Confirm note deletion')['status'],'partial')
                self.assertEqual(self.send('Delete the note')['status'],'partial')
                self.assertEqual(len(self.writes),1)

    def test_in_place(self):
        view=self.send('Edit the posted note: replace "Monday" with "Tuesday"')
        self.assertIn('Tuesday',view['result'])
        self.assertFalse(self.writes)
        self.assertEqual(self.send('Confirm note edit')['note_action'],'updated')
        self.assertIn('Tuesday',self.send('Delete the note')['result'])
        self.assertEqual(len(self.writes),1)

    def test_cancel_and_stale(self):
        self.send('Delete the note')
        preview=list(self.history.items.values())[-1]
        self.assertIn('Cancelled',self.send('Cancel note deletion')['result'])
        self.assertEqual(self.send('Confirm note deletion',preview)['status'],'partial')
        self.send('Delete the note')
        self.operator='changed'
        self.assertEqual(self.send('Confirm note deletion')['status'],'partial')
        self.send('Delete the note')
        self.row['updatedAt']='v2'
        self.assertEqual(self.send('Confirm note deletion')['status'],'partial')
        self.send('Delete the note')
        self.revision='two'
        self.assertEqual(self.send('Confirm note deletion')['status'],'partial')
        self.assertFalse(self.writes)

    def test_multiple_targets(self):
        self.history.items['origin']['data']['note_receipts']=[RECEIPT,dict(RECEIPT,note_id='two')]
        self.assertEqual(self.send('Delete the note')['status'],'partial')
        self.lease.assert_not_called()
        self.assertTrue(self.send('Delete the note #one')['needs_input'])
        self.assertFalse(self.writes)

    def test_next_post_never_approves_or_replays(self):
        for reply in ('Post it','Proceed','yes','Confirm note edit'):
            self.send('Delete the note')
            self.assertEqual(self.send(reply)['note_action'],'not_submitted')
        self.assertFalse(self.writes)

    def test_incomplete_before_delete(self):
        self.send('Delete the note')
        self.missing=True
        self.assertEqual(self.send('Confirm note deletion')['note_action'],'not_submitted')
        self.assertFalse(self.writes)

    def test_uncertain_readback(self):
        self.send('Delete the note')
        self.missing='after'
        result=self.send('Confirm note deletion')
        self.assertEqual(result['note_action'],'unconfirmed')
        self.assertNotIn('note_deletion',result)
        self.assertEqual(len(self.writes),1)

    def test_failed_delete(self):
        self.send('Delete the note')
        self.success='true'
        result=self.send('Confirm note deletion')
        self.assertEqual(result['note_action'],'unconfirmed')
        self.assertNotIn('note_deletion',result)
        self.assertEqual(len(self.writes),1)
