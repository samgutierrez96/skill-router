"""Synthetic direct-edit persistence, identity, quality and import isolation."""
import importlib
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from http.client import HTTPConnection

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ticket_chats import TicketChats, latest_draft, reply_check_query
from runtime_state import LazyState
import server
from test_support import isolate_app_state

PAIR = '```\nOriginal reply.\n```\n\n```\nOriginal internal note.\n```\n\nOperator appendix stays exact.'


class DraftPersistenceTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.store = server._ticket_chats
        for ticket in ('5123456','5123457'):
            self.store.execute(ticket,'Synthetic draft',lambda *a:{'status':'finished','result':PAIR},request_id='original')

    def save(self, ticket='5123456', binding=None, edit='edit-1', field='customer-reply', text='Corrected reply.'):
        return self.store.save_draft(ticket,binding or self.store.open(ticket)['draft_binding'],field,text,edit)

    def test_persists_one_field_preserves_note_appendix_and_other_ticket(self):
        other = self.store.open('5123457')
        before = self.store.open('5123456')
        result = self.save()
        actual = latest_draft(TicketChats(self.store.path).open('5123456')['turns'])
        self.assertEqual(actual['text'],PAIR.replace('Original reply.','Corrected reply.'))
        self.assertEqual(actual['request_id'],'edit-1')
        self.assertEqual(result['draft_binding']['request_id'],'edit-1')
        self.assertEqual(self.store.open('5123457'),other)
        self.assertEqual(before['turns'][-1]['text'],PAIR)

    def test_stale_cross_ticket_busy_and_duplicate_edits_fail_closed(self):
        binding = self.store.open('5123456')['draft_binding']
        self.save(binding=binding)
        count = len(self.store.open('5123456')['turns'])
        self.assertTrue(self.save(binding=binding)['draft_edit_reused'])
        self.assertEqual(len(self.store.open('5123456')['turns']),count)
        for ticket,edit,text in [('5123456','new','Stale text.'),('5123457','new','Wrong ticket.'),('5123456','edit-1','Changed retry.')]:
            with self.assertRaises(ValueError):self.save(ticket,binding,edit,text=text)
        self.store.items['5123456']['running']=True
        with self.assertRaises(ValueError):self.save(edit='busy')
        self.assertEqual(latest_draft(self.store.open('5123456')['turns'])['text'],PAIR.replace('Original reply.','Corrected reply.'))

    def test_sequential_note_save_preserves_corrected_reply(self):
        self.save()
        self.save(edit='edit-2',field='internal-note',text='Corrected internal note.')
        self.assertEqual(latest_draft(self.store.open('5123456')['turns'])['text'],
            PAIR.replace('Original reply.','Corrected reply.').replace('Original internal note.','Corrected internal note.'))

    def test_update_receipt_is_bound_and_persisted_with_exact_changed_field(self):
        saved = self.save(field='internal-note', text='Corrected internal note.')
        receipt = saved['draft_update']
        self.assertEqual(receipt['ticket_id'], '5123456')
        self.assertEqual(receipt['request_id'], 'edit-1')
        self.assertEqual(receipt['base_request_id'], 'original')
        self.assertEqual(receipt['fields'], ['internal-note'])
        self.assertEqual(receipt['destination'], 'local-ticket-draft')
        self.assertEqual(receipt['draft_version'], saved['draft_binding']['draft_version'])
        restored = TicketChats(self.store.path).open('5123456')
        self.assertEqual(latest_draft(restored['turns'])['draft_update'], receipt)

    def test_generated_update_receipt_tracks_both_changed_fields(self):
        updated = PAIR.replace('Original reply.', 'Revised reply.').replace('Original internal note.', 'Revised note.')
        result = self.store.execute('5123456', 'Revise the reply and internal note.',
            lambda *_:{'status':'finished','draft_edit_draft':True,'result':updated},
            request_id='both', draft_edit=True)
        self.assertEqual(result['draft_update']['fields'], ['customer-reply','internal-note'])
        self.assertEqual(latest_draft(result['ticket_chat']['turns'])['draft_update'], result['draft_update'])

    def test_incomplete_generation_cannot_get_a_saved_update_receipt(self):
        result = self.store.execute('5123456', 'Revise the internal note.',
            lambda *_:{'status':'contract_error','result':'```\nIncomplete synthetic output.\n```'},
            request_id='incomplete', draft_edit=True)
        self.assertNotIn('draft_update', result)
        restored = TicketChats(self.store.path).open('5123456')
        self.assertEqual(latest_draft(restored['turns'])['request_id'], 'original')
        self.assertNotIn('draft_update', restored['turns'][-1])

    def test_disk_failure_cannot_become_a_successful_retry_receipt(self):
        before=self.store.open('5123456')
        with patch.object(self.store,'_save',side_effect=OSError('Synthetic disk failure')):
            with self.assertRaises(OSError):self.save()
        self.assertEqual(self.store.open('5123456'),before)
        self.assertTrue(self.save()['draft_saved'])

    def test_edit_id_cannot_overwrite_existing_request_provenance(self):
        with self.assertRaises(ValueError):self.save(edit='original')
        self.assertEqual(self.store.items['5123456']['requests']['original']['query'],'Synthetic draft')

    def test_reply_check_with_no_new_inbound_reuses_the_manual_draft_without_model(self):
        snapshot = {'ticket_id':'5123456','incoming_id':70,'requester_id':42,
            'latest_customer_message':{'id':70,'author_id':42},'checked_at':time.time(),
            'draft_reuse_eligible':True,'evidence_fingerprint':'a'*64}
        self.store.execute('5123456',reply_check_query('5123456'),
            lambda *_:{'status':'finished','reply_check_draft':True,'result':PAIR},
            request_id='verified-draft',reply_check=True,metadata={'review_incoming_id':70},
            instruction_mode='native-test',source_revision='rev-a',review_snapshot=snapshot)
        self.save()
        def unexpected(*args):raise AssertionError('Unchanged inbound must not regenerate the direct edit')
        result=self.store.execute('5123456',reply_check_query('5123456'),unexpected,
            request_id='same-inbound',reply_check=True,metadata={'review_incoming_id':70},
            instruction_mode='native-test',source_revision='rev-a',review_snapshot=snapshot)
        self.assertTrue(result['draft_reused'])
        self.assertIn('Corrected reply.',result['result'])

    def test_worker_cannot_change_ticket_or_thread_identity_in_its_response(self):
        result=self.store.execute('5123456','Revise the draft.',lambda *args:{
            'status':'finished','ticket_id':'5123457','session_id':'wrong-thread','result':'Wrong ticket draft.'},
            request_id='wrong-ticket-response',draft_edit=True)
        self.assertEqual(result['status'],'error')
        self.assertIn('another ticket',result['message'])
        self.assertNotIn('wrong-thread',json.dumps(self.store.items['5123456']))
        self.assertEqual(latest_draft(self.store.open('5123456')['turns'])['text'],PAIR)

    def test_http_edit_calls_no_model_and_records_content_free_latency(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        payload={'action':'save_draft','ticket_id':'5123456','binding':self.store.open('5123456')['draft_binding'],
                 'deliverable':'customer-reply','text':'Corrected synthetic reply.','edit_id':'http-edit'}
        with patch.object(server,'execute_with_codex',side_effect=AssertionError('No model')), \
                patch.object(server.run_metrics,'record') as metrics:
            conn=HTTPConnection('127.0.0.1',httpd.server_port)
            conn.request('POST','/api/ticket-chats',json.dumps(payload),{'Content-Type':'application/json'})
            response=conn.getresponse();result=json.loads(response.read());conn.close()
            self.assertEqual(response.status,200);self.assertTrue(result['draft_saved'])
            measurement=metrics.call_args.args[0]
            self.assertEqual(measurement['execution_mode'],'local-draft-edit')
            self.assertNotIn('Corrected synthetic',json.dumps(measurement))
            self.assertNotIn('5123456',json.dumps(measurement))


class ImportIsolationTests(unittest.TestCase):
    def test_lazy_state_has_no_constructor_side_effect_until_access(self):
        calls=[]
        class Store:
            value=1
        proxy=LazyState(lambda:calls.append(True) or Store())
        self.assertEqual(calls,[])
        self.assertEqual(proxy.value,1);proxy.value=2
        self.assertEqual(proxy.value,2);self.assertEqual(calls,[True])

    def test_server_reload_does_not_touch_running_persisted_history(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'chat-history.json'
            original=json.dumps({'items':{'synthetic':{'state':'running','route':'zendesk'}}})
            path.write_text(original)
            # Reload only in an isolated module namespace, never the test server.
            spec=importlib.util.spec_from_file_location('isolated_server_import',server.__file__)
            module=importlib.util.module_from_spec(spec)
            with patch.dict('os.environ',{'SKILL_ROUTER_STATE_DIR':folder}):spec.loader.exec_module(module)
            self.assertEqual(path.read_text(),original)
            self.assertIsNone(module._chat_history._value)
