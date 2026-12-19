"""Synthetic automatic draft guards; never access live state or providers."""
import copy
from contextlib import contextmanager
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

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
        for status in ('error','timeout','cancelled','needs_input','contract_error'):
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

    def test_runtime_reports_plain_text_draft_box_compatibility(self):
        conn = HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=4)
        self.addCleanup(conn.close)
        conn.request('GET', '/api/runtime')
        response = conn.getresponse()
        self.assertEqual(response.status, 200)
        runtime = json.loads(response.read())
        self.assertTrue(runtime['zendesk_plain_text_draft_boxes'])
        self.assertTrue(runtime['ticket_saved_auto_draft_revalidation'])

    def request(self, payload, *, streaming=False, path='/api/run'):
        conn = HTTPConnection('127.0.0.1',self.httpd.server_port,timeout=4)
        headers = {'Content-Type':'application/json'}
        if streaming:
            headers['Accept'] = 'application/x-ndjson'
        conn.request('POST',path,json.dumps(payload),headers)
        response = conn.getresponse()
        body = response.read()
        data = next(json.loads(line)['data'] for line in body.splitlines()
                    if json.loads(line).get('type') == 'result') if streaming else json.loads(body)
        result = response.status,data
        conn.close()
        return result

    def test_early_failures_preserve_ticket_binding_and_original_error_in_both_transports(self):
        for streaming in (False, True):
            with self.subTest(streaming=streaming), \
                 patch.object(server, 'execute_ticket_chat', side_effect=ValueError('Synthetic evidence expired.')):
                code, result = self.request(self.payload(request_id='early-' + str(streaming)), streaming=streaming)
                self.assertEqual(code, 200 if streaming else 400)
                self.assertEqual(result['ticket_id'], '5123456')
                self.assertEqual(result['route'], 'zendesk')
                self.assertEqual(result['message'], 'Synthetic evidence expired.')
                self.assertNotIn('result', result)

    def test_unexpected_failures_keep_ticket_identity_without_claiming_a_draft(self):
        with patch.object(server, 'execute_ticket_chat', side_effect=RuntimeError('Synthetic failure')):
            code, result = self.request(self.payload())
        self.assertEqual(code, 500)
        self.assertEqual(result['ticket_id'], '5123456')
        self.assertEqual(result['status'], 'error')
        self.assertNotIn('reply_check_draft', result)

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

    def preference(self, data, origin=True):
        host = '127.0.0.1:'+str(self.httpd.server_port)
        conn = HTTPConnection(host,timeout=5)
        headers = {'Content-Type':'application/json','Origin':'http://'+host if origin else 'https://example.invalid'}
        conn.request('POST','/api/inbox-browser',json.dumps(data),headers)
        response = conn.getresponse()
        result = response.status,json.loads(response.read())
        conn.close()
        return result

    def test_inbox_browser_manual_worker_and_stale_setting(self):
        with patch.object(server.inbox_browser,'approved_worker',return_value=None), \
                patch.object(server,'run_owned_project') as model:
            setting = dict(mode='experiment',revision='initial')
            self.assertEqual(self.preference(setting,False)[0],403)
            self.assertEqual(self.preference(setting)[0],409)
            self.assertEqual(self.preference({'action':'status'})[1]['mode'],'agent360')
            self.assertEqual(self.request(self.payload(browser_trial='gumloop'))[0],400)
            model.assert_not_called()

    def test_experiment_rotation_and_review_are_durable_and_draft_only(self):
        pin = 'b'*64
        def submit(ticket, incoming, key):
            review = AutomaticMessageDraftTests.review(self,incoming,ticket_id=ticket)
            handle = server.zendesk_review.snapshots.put(review)
            return self.request(self.payload(ticket_id=ticket,query=reply_check_query(ticket),
                automatic_incoming_id=incoming,request_id=key,zendesk_review_id=handle))[1]
        def run(prompt,*args,**kw):
            trial = 'gumloop_ticket' in kw
            self.assertEqual(trial,'Operator browser selection: Gumloop' in prompt)
            self.assertEqual(kw.get('inbox_worker'),pin if trial else None)
            calls = [{'kind':'mcp','server':'zendesk_gumloop','tool':'read_browser','outcome':'completed'}] if trial else []
            return {'status':'finished','thread_id':kw.get('resume_thread') or kw['runtime_scope'],
                'tool_receipts':{'version':1,'calls':calls,'gumloop_credits':7},
                'result':'```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```'}
        with patch.object(server.inbox_browser,'approved_worker',return_value=pin) as approval, \
             patch.object(server,'run_owned_project',side_effect=run) as model:
            change = dict(mode='experiment',revision='initial')
            code,settings=self.preference(change)
            self.assertEqual(code,200)
            self.assertEqual(self.preference(change)[0],409)
            model.assert_not_called()
            self.assertEqual(submit('5123456',101,'first')['inbox_browser']['provider'],'agent360')
            self.assertTrue(submit('5123456',101,'duplicate')['automatic_draft_skipped'])
            server._ticket_chats=TicketChats(server._ticket_chats.path)
            second=submit('5123457',102,'second')['inbox_browser']
            self.assertEqual(second['provider'],'gumloop')
            self.assertEqual(model.call_args.kwargs['gumloop_ticket'],'5123457')
            self.assertEqual(submit('5123457',103,'followup')['inbox_browser']['provider'],'gumloop')
            self.assertEqual(submit('5123458',104,'third')['inbox_browser']['provider'],'agent360')
            self.assertEqual(model.call_count,4)
            code,stats=self.preference({'sample':second['sample'],'score':'accurate'})
            self.assertEqual(code,200)
            self.assertNotIn('5123457',json.dumps(stats))
            self.assertNotIn('Synthetic',json.dumps(stats))
            direct,cloud,later=stats['summary']
            self.assertEqual((direct['assigned'],direct['observed'],direct['median_ms']),(2,0,None))
            self.assertEqual((cloud['accurate'],cloud['reviewed'],cloud['credits']),(1,1,7))
            self.assertEqual((later['group'],later['reviewed']),('followup',0))
            self.assertEqual(self.preference({'sample':'unknown','score':'accurate'})[0],409)
            self.assertEqual(model.call_count,4)
            code,forced=self.preference(dict(mode='gumloop', revision=settings['revision']))
            self.assertEqual(code,200)
            self.assertEqual(submit('5123456',105,'fourth')['inbox_browser']['provider'],'gumloop')
            self.assertIsNone(model.call_args.kwargs['resume_thread'])
            approval.return_value=None
            self.assertTrue(self.preference({'action':'status'})[1]['paused'])
            self.assertIn('access changed',submit('5123459',106,'paused')['message'])
            self.assertEqual(model.call_count,5)
            self.assertEqual(self.preference(dict(mode='agent360',revision=forced['revision']))[0],200)
            self.assertNotIn('inbox_browser',submit('5123459',107,'default'))
            self.assertNotIn('gumloop_ticket',model.call_args.kwargs)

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
            self.assertEqual(model.call_args.kwargs['timeout'],600)
            code,result = self.request(self.payload(zendesk_review_id=handle,request_id='other-tab'))
            self.assertEqual(code,200)
            self.assertTrue(result['automatic_draft_skipped'])
            self.assertEqual(model.call_count,1)

    def test_old_auto_draft_is_readable_without_retry_or_history_mutation(self):
        number = '5123456'
        handle = server.zendesk_review.snapshots.put(AutomaticMessageDraftTests.review(self))
        payload = self.payload(zendesk_review_id=handle)
        pair = '```\n[No reply recommended. Close ticket.]\n```\n\n```\nSynthetic payment #765432.\n```\n\nSynthetic appendix.'
        old = 'The response did not match the required two-box draft format.'
        with patch.object(server, '_zendesk_draft_issue', return_value=old), \
                patch.object(server, 'run_owned_project', return_value={
                    'status':'finished', 'turn_submitted':True, 'result':pair}):
            _, failed = self.request(payload)
            self.assertEqual(failed['status'], 'contract_error')
        store = TicketChats(server._ticket_chats.path)
        original = store.items[number]
        before = (store.path.read_bytes(), server._chat_history.path.read_bytes())
        with patch.object(server, '_ticket_chats', store), patch.object(server, 'run_owned_project') as model:
            for _ in range(2):
                _, history = self.request({'action':'list'}, path='/api/chat-history')
                row, = history['runs']
                chat, = history['ticket_history']
                self.assertEqual(row['state'], 'finished')
                self.assertTrue(row['data']['reply_check_draft'])
                self.assertNotIn('recovered_from_format_error', row['data'])
                self.assertNotIn('message', row['data'])
                self.assertEqual(row['data']['result'], pair)
                self.assertEqual(chat['turns'][-1]['text'], pair)
                self.assertEqual(chat['turns'][-1]['status'], 'finished')
                self.assertTrue(chat['turns'][-1]['reply_check_draft'])
                self.assertEqual(chat['draft_incoming_id'], 101)
                self.assertEqual(chat['draft_binding']['request_id'], payload['request_id'])
                self.assertEqual(store.list()[0]['draft_binding'], chat['draft_binding'])
                self.assertEqual(store.open(number)['turns'], chat['turns'])
            self.assertEqual(before, (store.path.read_bytes(),server._chat_history.path.read_bytes()))
            self.assertEqual(original['turns'][-1]['status'], 'contract_error')
            self.assertEqual(len(original['turns']), 2)
            for change in ({'id':'unrelated'}, {'ticketId':'5123457'}, {'query':'Check status.'}):
                stale = {**server._chat_history.list()[0], **change}
                server.ticket_chats.project_draft_history(stale, chat)
                self.assertEqual(stale['state'], 'error')
            for change in ('running','changed','incomplete','wrong-message','wrong-ticket','newer','action','mixed'):
                with self.subTest(change=change):
                    item = copy.deepcopy(original)
                    req = item['requests'][payload['request_id']]
                    if change == 'running': item['running'] = True
                    if change == 'changed': item['turns'][-1]['text'] += ' different'
                    if change == 'incomplete': req['response']['result'] = item['turns'][-1]['text'] = '```\nOne\n```'
                    if change == 'wrong-message': req['metadata']['automatic_incoming_id'] = 102
                    if change == 'wrong-ticket': req['response']['ticket_id'] = '5123457'
                    if change == 'newer': item['turns'].append({'role':'user','text':'Later request'})
                    if change == 'action': req['response']['recovery_required'] = True
                    if change == 'mixed': req['metadata']['correction_requested'] = True
                    self.assertIsNone(server.ticket_chats.current_draft(item))
            edited = store.save_draft(number, chat['draft_binding'], 'internal-note', 'Updated synthetic note.', 'manual-edit')
            self.assertTrue(edited['draft_saved'])
            self.assertIn('Updated synthetic note.', store.open(number)['turns'][-1]['text'])
            with self.assertRaises(ValueError):
                store.save_draft(number, chat['draft_binding'], 'internal-note', 'Stale update.', 'stale-edit')
            model.assert_not_called()

    def test_numbered_payment_is_not_a_ticket_and_no_reply_is_saved_once(self):
        handle = server.zendesk_review.snapshots.put(AutomaticMessageDraftTests.review(self))
        payload = self.payload(zendesk_review_id=handle)
        pair = '```\n[No reply recommended. Close ticket.]\n```\n\n```\nSynthetic payment #765432 received.\n```'
        with patch.object(server, 'run_owned_project', return_value={'status':'finished','result':pair}) as model:
            code, result = self.request(payload, streaming=True)
            self.assertEqual(code, 200)
            self.assertEqual(result['status'], 'finished')
            self.assertTrue(result['reply_check_draft'])
            restored = TicketChats(server._ticket_chats.path).open('5123456')
            draft = server.ticket_chats.latest_draft(restored['turns'])
            self.assertEqual((draft['text'], draft['incoming_id']), (pair, 101))
            self.assertNotIn('post_receipt', result)
            _, duplicate = self.request({**payload, 'request_id':'second-tab'})
            self.assertTrue(duplicate['automatic_draft_skipped'])
            self.assertEqual(model.call_count, 1)

    def test_text_labeled_automatic_draft_is_saved_once_in_both_transports(self):
        for streaming, reply in ((False, 'Synthetic customer reply.'),
                                 (True, '[No reply recommended. Keep current status.]')):
            with self.subTest(streaming=streaming):
                incoming = 201 + int(streaming)
                review = AutomaticMessageDraftTests.review(self, incoming=incoming)
                handle = server.zendesk_review.snapshots.put(review)
                canonical = '```\n'+reply+'\n```\n\n```\nSynthetic internal note.\n```'
                tagged = canonical.replace('```\n'+reply, '```text\n'+reply).replace(
                    '```\nSynthetic internal note.', '```text\nSynthetic internal note.')
                payload = self.payload(zendesk_review_id=handle, automatic_incoming_id=incoming,
                    request_id='text-labeled-'+str(incoming))
                with patch.object(server, '_ticket_chats', TicketChats(server.STATE_ROOT / ('text-labels-'+str(streaming)+'.json'))), \
                     patch.object(server, 'run_owned_project', return_value={
                        'status':'finished', 'result':tagged}) as model:
                    code, result = self.request(payload, streaming=streaming)
                    self.assertEqual(code, 200)
                    self.assertEqual(result['status'], 'finished')
                    self.assertTrue(result['reply_check_draft'])
                    self.assertEqual(result['result'], canonical)
                    draft = server.ticket_chats.latest_draft(result['ticket_chat']['turns'])
                    self.assertEqual(draft['text'], canonical)
                    self.assertEqual(draft['incoming_id'], incoming)
                    self.assertEqual(result['ticket_chat']['draft_incoming_id'], incoming)
                    self.assertEqual(draft['draft_update']['fields'], ['customer-reply', 'internal-note'])
                    self.assertNotIn('post_receipt', result)
                    restored = TicketChats(server._ticket_chats.path).open('5123456')
                    self.assertEqual(restored['draft_binding'], result['ticket_chat']['draft_binding'])
                    self.assertEqual(server.ticket_chats.latest_draft(restored['turns'])['text'], canonical)
                    _, duplicate = self.request({**payload, 'request_id':'other-tab-'+str(incoming)},
                        streaming=streaming)
                    self.assertTrue(duplicate['automatic_draft_skipped'])
                    self.assertEqual(model.call_count, 1)


class AutomaticMessageQueueTests(unittest.TestCase):
    """Advance a synthetic clock; never wait, read live tickets or call models."""
    def setUp(self):
        isolate_app_state(self)
        self.number = '5123456'
        self.query = reply_check_query(self.number)
        self.clock = 1000.0
        self.delay = 154
        self.review = AutomaticMessageDraftTests.review(self, checked_at=self.clock)
        self.gate = Mock()
        self.gate.access.side_effect = self.queued
        self.steps = []

    @contextmanager
    def queued(self, *args, **kwargs):
        self.clock += self.delay
        yield True

    def refreshed(self, number):
        self.assertEqual(number, self.number)
        return {'status':'finished', 'ticket':{**self.review, 'checked_at':self.clock}}

    def execute(self, *, updates=None, refresh_error=None, access_delay=0):
        handle = server.zendesk_review.snapshots.put(self.review)
        def refresh(number):
            if refresh_error:
                raise refresh_error
            data = self.refreshed(number)
            data['ticket'].update(updates or {})
            return data
        def access(number):
            self.clock += access_delay
            return {'draft_allowed':True, 'ownership':'yours'}
        with patch.object(server, '_zendesk_instruction_gate', self.gate), \
             patch.object(server.time, 'time', side_effect=lambda:self.clock), \
             patch.object(server.zendesk_status, 'draft_access', side_effect=access), \
             patch.object(server.zendesk_review, 'read_ticket', side_effect=refresh) as read, \
             patch.object(server.zendesk_disposition, 'prepare', return_value=None), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished',
                 'result':'```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```'}) as model:
            self.read, self.model = read, model
            return server.execute_ticket_chat(self.query, self.number, 'synthetic-queued',
                self.steps.append, review_id=handle, automatic_incoming_id=101)

    def test_long_instruction_wait_refreshes_once_and_drafts_exact_original_message(self):
        result = self.execute()
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['ticket_review']['checked_at'], 1154)
        self.assertEqual(result['ticket_review']['incoming_id'], 101)
        self.assertEqual(self.review['checked_at'], 1000, 'Never restamp old evidence')
        self.read.assert_called_once_with(self.number)
        self.assertEqual(self.model.call_count, 1)
        self.assertTrue(any('Refreshing ticket evidence' in step['label'] for step in self.steps))
        self.assertEqual(server._ticket_chats.list()[0]['automatic_draft_incoming_ids'], [101])

    def test_assignment_read_can_expire_evidence_too(self):
        self.delay = 0
        self.assertTrue(self.execute(access_delay=31)['reply_check_draft'])
        self.read.assert_called_once_with(self.number)

    def test_fresh_evidence_adds_no_extra_ticket_or_model_calls(self):
        self.delay = 0
        self.assertTrue(self.execute()['reply_check_draft'])
        self.read.assert_not_called()
        self.assertEqual(self.model.call_count, 1)

    def test_changed_incoming_or_customer_never_retargets_the_queued_request(self):
        for update in ({'incoming_id':102}, {'incoming_id':None}, {'requester_id':43}):
            with self.subTest(update=update):
                result = self.execute(updates=update)
                self.assertTrue(result['automatic_draft_skipped'])
                self.assertFalse(result['turn_submitted'])
                self.assertEqual(result['model_calls'], 0)
                self.model.assert_not_called()
                self.assertEqual(server._ticket_chats.open(self.number)['turns'], [])

    def test_assignment_change_is_visible_and_cannot_draft(self):
        result = self.execute(updates={'draft_allowed':False, 'draft_blocker':'Assigned elsewhere.'})
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(result['message'], 'Assigned elsewhere.')
        self.model.assert_not_called()

    def test_failed_or_wrong_or_still_stale_refresh_never_retries_or_drafts(self):
        for update, failure in [({'ticket_id':'5123457'}, None), ({'checked_at':1000}, None),
                                ({'latest_customer_message':{}}, None),
                                ({}, server.zendesk_review.ReviewUnavailable('Synthetic connection unavailable.'))]:
            with self.subTest(update=update, failure=failure), self.assertRaises(ValueError):
                self.execute(updates=update, refresh_error=failure)
            self.read.assert_called_once_with(self.number)
            self.model.assert_not_called()

    def test_invalid_initial_identity_fails_before_queue_access_or_any_model_call(self):
        self.review['latest_customer_message']['author_id'] = 43
        with self.assertRaises(ValueError):
            self.execute()
        self.gate.access.assert_not_called()
        self.read.assert_not_called()
        self.model.assert_not_called()
