"""Synthetic automatic draft guards; never access live state or providers."""
import copy
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state
from ticket_chats import TicketChats, reply_check_query


class AutomaticMessageDraftTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = Path(self.folder.name) / 'tickets.json'
        self.store = TicketChats(self.path)
        self.calls = []
        self.output = '```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```'

    def review(self, incoming=101, **updates):
        return {'ticket_id':'5123456','incoming_id':incoming,'requester_id':42,
            'latest_customer_message':{'id':incoming,'author_id':42,'body':'Synthetic question.'},
            'checked_at':time.time(),'status':'open','draft_allowed':True,**updates}

    def model(self, *args):
        self.calls.append(args)
        return {'status':'finished','result':self.output,'reply_check_draft':True,'session_id':'synthetic-session'}

    def submit(self, request='first', incoming=101, review=None, **options):
        return self.store.execute('5123456',reply_check_query('5123456'),self.model,
            request_id=request,reply_check=True,metadata={'review_incoming_id':incoming},
            review_snapshot=review or self.review(incoming),automatic_incoming_id=incoming,
            instruction_mode='native',source_revision='synthetic-revision',**options)

    def test_exact_message_drafts_once_across_tabs_reload_and_time(self):
        first = self.submit()
        self.assertTrue(first['reply_check_draft'])
        self.store = TicketChats(self.path)
        before = copy.deepcopy(self.store.items)
        for request in ('other-tab','after-reload'):
            result = self.submit(request)
            self.assertTrue(result['automatic_draft_skipped'])
            self.assertEqual(result['model_calls'],0)
        self.assertEqual(self.store.items,before)
        self.assertEqual(len(self.calls),1)
        summary = self.store.list()[0]
        self.assertEqual(summary['draft_incoming_id'],101)
        self.assertEqual(summary['automatic_draft_incoming_ids'],[101])
        self.assertNotIn('Synthetic question',json.dumps(summary))

    def test_genuine_new_message_reuses_the_existing_draft_context_session(self):
        self.submit()
        self.submit('new-message',102)
        self.assertEqual(len(self.calls),2)
        self.assertEqual(self.calls[-1][1],'synthetic-session')
        self.assertIn('New saved ticket turns since your last request',self.calls[-1][0])
        self.assertEqual(self.store.list()[0]['automatic_draft_incoming_ids'],[101,102])

    def test_new_message_keeps_unresolved_source_save_separate_and_unchanged(self):
        for status in ('blocked','unverified','pending','cancelled'):
            with self.subTest(status=status):
                self.store = TicketChats(self.path.with_name(status + '-source.json'))
                receipt = {'status':status,'source_verified':False,
                           'message':'Synthetic reusable-source save remains unresolved.'}
                original_model = self.model
                def corrected(*args):
                    return {**original_model(*args),'correction_save':receipt}
                with patch.object(self,'model',side_effect=corrected):
                    self.submit()
                self.store = TicketChats(self.store.path)
                before = copy.deepcopy(self.store.items['5123456']['turns'])
                result = self.submit('new-message',102)
                self.assertTrue(result['reply_check_draft'])
                self.assertEqual(self.store.list()[0]['draft_incoming_id'],102)
                turns = self.store.items['5123456']['turns']
                self.assertEqual(turns[:len(before)],before)
                self.assertEqual(turns[len(before)-1]['correction_save'],receipt)
                self.assertIsNone(turns[-1].get('correction_save'))
                call_count = len(self.calls)
                self.assertTrue(self.submit('repeat',102)['automatic_draft_skipped'])
                self.assertEqual(len(self.calls),call_count)

    def test_failed_stopped_and_interrupted_attempts_are_not_automatically_replayed(self):
        for status in ('error','cancelled','needs_input','contract_error'):
            with self.subTest(status=status):
                self.store = TicketChats(self.path.with_name(status + '.json'))
                with patch.object(self,'model',return_value={'status':status,'message':'Synthetic failure'}):
                    self.submit()
                self.store = TicketChats(self.store.path)
                self.assertTrue(self.submit('again')['automatic_draft_skipped'])
        self.assertEqual(self.calls,[])
        self.store.items['5123456']['requests']['first'].pop('response')
        self.store.items['5123456']['running'] = True
        self.store._save()
        self.store = TicketChats(self.store.path)
        self.assertTrue(self.submit('after-interruption')['automatic_draft_skipped'])

    def test_manual_retry_is_still_available_after_failed_auto_attempt(self):
        with patch.object(self,'model',return_value={'status':'error','message':'Synthetic offline'}):
            self.submit()
        result = self.store.execute('5123456',reply_check_query('5123456'),self.model,
            request_id='manual',reply_check=True,metadata={'review_incoming_id':101})
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(len(self.calls),1)

    def test_existing_manual_and_unbound_legacy_drafts_are_preserved(self):
        for incoming in (None,101):
            with self.subTest(incoming=incoming):
                self.store = TicketChats(self.path.with_name(str(incoming) + '.json'))
                self.store.execute('5123456','Synthetic original',self.model,request_id='manual')
                self.store.items['5123456']['turns'][-1]['incoming_id'] = incoming
                before = copy.deepcopy(self.store.items)
                self.assertTrue(self.submit()['automatic_draft_skipped'])
                self.assertEqual(self.store.items,before)

    def test_stale_wrong_unknown_and_outbound_evidence_costs_no_model_call(self):
        invalid = [dict(ticket_id='5123457'),dict(incoming_id=102),dict(draft_allowed=False),
            dict(status='solved'),dict(checked_at=time.time()-31),dict(checked_at=float('nan')),
            dict(requester_id=None),dict(latest_customer_message={'id':101,'author_id':43,'body':'Agent reply.'})]
        for update in invalid:
            with self.subTest(update=update),self.assertRaises(ValueError):
                self.submit(review=self.review(**update))
        self.assertEqual(self.calls,[])
        self.assertEqual(self.store.items,{})

    def test_inflight_ticket_cannot_start_a_second_model_turn(self):
        started, release = threading.Event(), threading.Event()
        def held(*args):
            started.set()
            self.assertTrue(release.wait(3))
            return {'status':'finished','result':self.output,'reply_check_draft':True}
        with patch.object(self,'model',side_effect=held):
            worker = threading.Thread(target=self.submit)
            worker.start()
            try:
                self.assertTrue(started.wait(2))
                with self.assertRaisesRegex(ValueError,'still working'):
                    self.submit('other-tab')
            finally:
                release.set(); worker.join(3)
        self.assertTrue(self.submit('after-finish')['automatic_draft_skipped'])


class AutomaticMessageHTTPTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=self.httpd.serve_forever,daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def request(self, payload):
        conn = HTTPConnection('127.0.0.1',self.httpd.server_port,timeout=4)
        conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
        response = conn.getresponse()
        result = response.status,json.loads(response.read())
        conn.close()
        return result

    def payload(self, **updates):
        return {'query':reply_check_query('5123456'),'workflow_route':'zendesk','ticket_id':'5123456',
            'request_id':'synthetic-automatic','zendesk_review_id':'a'*32,'automatic_incoming_id':101,**updates}

    def test_automatic_payload_cannot_turn_into_an_action_correction_or_other_workflow(self):
        for update in ({'query':'Send it and close the ticket'},{'workflow_action':'send_and_post'},
                       {'ticket_correction':True},{'notes_chat_id':'synthetic'},
                       {'automatic_incoming_id':True},{'workflow_route':'xa-notes'},
                       {'zendesk_review_id':None},{'saved_correction_id':'synthetic'}):
            with self.subTest(update=update),patch.object(server,'run_owned_project') as model:
                self.assertEqual(self.request(self.payload(**update))[0],400)
                model.assert_not_called()

    def test_valid_payload_uses_normal_output_contract_and_durable_duplicate_guard(self):
        review = AutomaticMessageDraftTests.review(self)
        handle = server.zendesk_review.snapshots.put(review)
        text = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```'
        with patch.object(server,'run_owned_project',return_value={'status':'finished','result':text}) as model:
            code,result = self.request(self.payload(zendesk_review_id=handle))
            self.assertEqual(code,200)
            self.assertTrue(result['reply_check_draft'])
            self.assertEqual(model.call_count,1)
            self.assertIn('Draft only',model.call_args.args[0])
            code,result = self.request(self.payload(zendesk_review_id=handle,request_id='other-tab'))
            self.assertEqual(code,200)
            self.assertTrue(result['automatic_draft_skipped'])
            self.assertEqual(model.call_count,1)
