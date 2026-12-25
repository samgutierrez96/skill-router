"""Confirmed escalation → one bound customer draft. Synthetic state only."""
import copy
import json
import threading
import time
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import server
from test_support import isolate_app_state

PAIR = '```\nThank you for your question. I have escalated the request for review.\n```\n\n```\nSynthetic request escalated. Answer pending; keep open for follow-up.\n```'
URL = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'


class EscalationReplyDraftTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.ticket = '5123456'
        server._ticket_chats.execute(self.ticket, 'Synthetic question',
            lambda *_: {'status':'finished', 'result':PAIR}, request_id='initial')
        server._ticket_chats.open('5123457')
        self.other = copy.deepcopy(server._ticket_chats.items['5123457'])
        self.reference = {'ticket_id':self.ticket,
            'context_version':server._ticket_chats.open(self.ticket)['context_version']}
        self.response = {'status':'finished', 'route':'xa-quick-slack', 'workflow_id':'synthetic-flow',
            'result':'Synthetic escalation confirmed.', 'workflow':{'stage':'complete', 'slack_url':URL}}
        server._escalation_workflows.items['synthetic-flow'] = {
            'state':copy.deepcopy(self.response['workflow']), 'sent_slack_urls':[URL], 'slack_urls':[URL]}
        self.finish('escalation')

    def finish(self, identity):
        history = server._chat_history
        history.start(identity, 'Send escalation and post note', {'workflow_route':'xa-quick-slack'})
        history.items[identity]['ticketEscalation'] = dict(self.reference)
        self.response['history_updated_at'] = history.finish(identity, self.response)

    def draft(self, identity='escalation', payload=None):
        return server.draft_after_ticket_escalation(identity, self.response,
            payload or {'workflow_action':'send_and_post'})

    def test_bound_to_original_ticket_with_receipts_and_no_other_actions(self):
        progress = []
        with patch.object(server, 'execute_ticket_chat', return_value={'status':'finished', 'result':PAIR}) as draft:
            result = server.draft_after_ticket_escalation('escalation', self.response, {}, progress.append)
        self.assertEqual(draft.call_args.args[:2], (server.workflow_switch.TICKET_FOLLOWUP_QUERY, self.ticket))
        self.assertEqual(draft.call_args.kwargs['expected_context_version'], self.reference['context_version'])
        self.assertIn(URL, draft.call_args.kwargs['related_context'])
        self.assertNotIn('5123457', draft.call_args.kwargs['related_context'])
        self.assertEqual(result['automatic_escalation_reply']['request_id'], 'escalation')
        self.assertEqual(server._chat_history.items[result['request_id']]['ticketId'], self.ticket)
        self.assertEqual(server._ticket_chats.items['5123457'], self.other)
        self.assertIn('drafting customer reply', progress[0]['label'])

    def test_real_draft_lane_is_isolated_from_action_session_and_source_saves(self):
        with patch.object(server, 'run_owned_project', return_value={'status':'finished', 'result':PAIR}) as model, \
             patch.object(server, 'execute_with_codex', side_effect=AssertionError('No action session')), \
             patch.object(server, 'execute_source_correction', side_effect=AssertionError('No source save')), \
             patch.object(server.zendesk_disposition, 'prepare', return_value=None):
            result = self.draft()
        self.assertEqual(result['status'], 'finished', result)
        self.assertIn('draft-edit', model.call_args.kwargs['runtime_scope'])
        self.assertIsNone(model.call_args.kwargs['resume_thread'])
        self.assertEqual(server._ticket_chats.items['5123457'], self.other)

    def test_correction_after_automatic_reply_preserves_the_original_incoming_message(self):
        store = server._ticket_chats
        review = {'ticket_id':self.ticket,'requester_id':42,'incoming_id':101,'status':'open',
                  'checked_at':1,'draft_allowed':True,
                  'latest_customer_message':{'id':101,'author_id':42,'body':'Synthetic question.'}}
        store.execute(self.ticket,server.ticket_chats.reply_check_query(self.ticket),lambda *_:{
            'status':'finished','reply_check_draft':True,'ticket_review':review,'result':PAIR},
            request_id='reviewed',reply_check=True,metadata={'review_incoming_id':101})
        self.reference['context_version'] = store.open(self.ticket)['context_version']
        server._chat_history.items['escalation']['ticketEscalation'] = dict(self.reference)
        flow = copy.deepcopy(server._escalation_workflows.items)
        revised = PAIR.replace('I have escalated the request for review.', 'Contact support@example.invalid.')
        query = 'dont let them know we are unsure. provide the support email'
        with patch.object(server, 'run_owned_project', side_effect=[
                {'status':'finished','result':PAIR,'turn_submitted':True},
                {'status':'finished','result':revised,'turn_submitted':True}]) as model, \
             patch.object(server,'execute_with_codex',side_effect=AssertionError('No action session')), \
             patch.object(server,'execute_source_correction',side_effect=AssertionError('No guidance save')), \
             patch.object(server.zendesk_disposition,'prepare',return_value=None):
            auto = self.draft()
            self.assertEqual(auto['ticket_chat']['draft_incoming_id'],101)
            self.assertFalse(server.source_save_requested(query,'zendesk',{'ticket_id':self.ticket}))
            result = server.execute_ticket_chat(query,self.ticket,'wording',
                exact_binding=auto['ticket_chat']['draft_binding'])
            self.assertEqual(model.call_count,2)
            self.assertIn('draft-edit',model.call_args.kwargs['runtime_scope'])
            self.assertIn(URL,model.call_args.args[0])
            self.assertTrue(result['draft_edit_draft'])
            self.assertEqual(result['draft_update']['base_request_id'],auto['request_id'])
            self.assertEqual(result['ticket_chat']['draft_incoming_id'],101)
            self.assertEqual(result['ticket_chat']['turns'][-1]['text'],revised)
            self.assertTrue(self.draft()['reused_attempt'])
            self.assertEqual(model.call_count,2)
        self.assertEqual(server._escalation_workflows.items,flow)
        self.assertEqual(store.items['5123457'],self.other)

    def test_one_attempt_across_continuations_and_reloaded_history(self):
        with patch.object(server, 'execute_ticket_chat', return_value={'status':'finished', 'result':PAIR}) as draft:
            first = self.draft()
            self.finish('later-post-completion')
            self.assertTrue(self.draft('later-post-completion')['reused_attempt'])
            server._chat_history = server.chat_history.ChatHistory(server._chat_history.path)
            self.assertEqual(first['request_id'], self.draft('later-post-completion')['request_id'])
        self.assertEqual(draft.call_count, 1)

    def test_concurrent_completions_claim_once_before_model(self):
        started, release = threading.Event(), threading.Event()
        def held(*args, **kwargs):
            started.set()
            self.assertTrue(release.wait(3))
            return {'status':'finished', 'result':PAIR}
        with patch.object(server, 'execute_ticket_chat', side_effect=held) as draft:
            worker = threading.Thread(target=self.draft)
            worker.start()
            try:
                self.assertTrue(started.wait(2))
                duplicate = self.draft()
                self.assertTrue(duplicate['reused_attempt'])
                self.assertEqual(duplicate['status'], 'working')
            finally:
                release.set()
                worker.join(3)
        self.assertEqual(draft.call_count, 1)

    def test_failed_attempt_is_retained_not_replayed(self):
        with patch.object(server, 'execute_ticket_chat', side_effect=RuntimeError('Synthetic offline')) as draft:
            self.assertEqual(self.draft()['status'], 'error')
            self.assertTrue(self.draft()['reused_attempt'])
        self.assertEqual(draft.call_count, 1)
        self.assertEqual(server._chat_history.items['escalation']['data']['workflow']['stage'], 'complete')

    def test_changed_ticket_blocks_without_overwriting_saved_work(self):
        store = server._ticket_chats
        store.execute(self.ticket, 'Synthetic newer edit',
            lambda *_:{'status':'finished', 'result':PAIR}, request_id='newer')
        before = copy.deepcopy(store.items)
        with patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('No model')):
            result = self.draft()
        self.assertEqual(result['status'], 'blocked')
        self.assertIn('changed', result['message'])
        self.assertEqual(store.items, before)
        with self.assertRaisesRegex(ValueError, 'original ticket context changed'):
            store.execute(self.ticket, server.workflow_switch.TICKET_FOLLOWUP_QUERY,
                lambda *_:self.fail('No stale draft'), request_id='stale-auto',
                expected_context_version=self.reference['context_version'], draft_edit=True)
        self.assertEqual(store.items, before)

    def refreshed_destination(self):
        store = server._ticket_chats
        now = time.time()
        review = {'ticket_id':self.ticket, 'requester_id':42, 'incoming_id':101,
                  'latest_customer_message':{'id':101,'author_id':42,'body':'Same question.','truncated':False},
                  'status':'open','draft_allowed':True,'checked_at':now-2,'read_only':True,
                  'omitted_comments':0,'evidence_fingerprint':'b'*64,'draft_reuse_eligible':False,
                  'post_merge_handoff':{'merge_verified':True,'destination_ticket_id':self.ticket}}
        def refresh(key):
            store.execute(self.ticket,server.ticket_chats.reply_check_query(self.ticket),lambda *_:{
                'status':'finished','reply_check_draft':True,'ticket_review':copy.deepcopy(review),
                'result':PAIR},request_id=key,reply_check=True,metadata={'review_incoming_id':101})
        refresh('merged')
        self.reference['context_version'] = store.open(self.ticket)['context_version']
        saved = server._chat_history.items['escalation']
        saved['ticketEscalation'] = self.reference.copy()
        saved['ticketEscalationContext'] = copy.deepcopy(server.workflow_switch.ticket_context(store.items[self.ticket],self.ticket))
        review.pop('post_merge_handoff')
        review.update(checked_at=now-1,draft_reuse_eligible=True)
        refresh('refresh')
        self.finish('posted')
        server._chat_history.items['posted']['createdAt'] = (time.time()+1)*1000
        return store.items[self.ticket],saved

    def test_confirmed_post_after_same_exchange_refresh_drafts_once(self):
        item, saved = self.refreshed_destination()
        previous = copy.deepcopy(item['turns'])
        frozen = copy.deepcopy(saved['ticketEscalationContext'])
        with patch.object(server,'run_owned_project',return_value={'status':'finished','result':PAIR,
                'turn_submitted':True}) as model, patch.object(server.zendesk_disposition,'prepare',return_value=None):
            result = self.draft('posted',{'workflow_action':'post_note'})
            self.assertEqual(result['status'],'finished',result.get('message'))
            self.assertTrue(self.draft('posted')['reused_attempt'])
        self.assertEqual(model.call_count,1)
        self.assertIn('draft-edit',model.call_args.kwargs['runtime_scope'])
        self.assertEqual(result['ticket_chat']['draft_incoming_id'],101)
        self.assertEqual(item['turns'][:-2],previous)
        self.assertEqual(saved['ticketEscalationContext'],frozen)
        self.assertEqual(server._ticket_chats.items['5123457'],self.other)

    def test_refresh_exception_does_not_accept_edits_new_messages_or_changed_identity(self):
        item, saved = self.refreshed_destination()
        frozen = saved['ticketEscalationContext']['saved_ticket']
        before = server._chat_history.items['posted']['createdAt']
        check = server.ticket_chats.unchanged_reply_refresh
        self.assertTrue(check(item,frozen,before))
        for target, change in ((item,{'running':True}),(item,{'pending_ticket_action':{'id':'other'}}),
                (item['turns'][-1],{'manual_edit':True}), (item['turns'][-1],{'incoming_id':102}),
                (item['turns'][0],{'text':'Changed original'}),(frozen,{'ticket_id':'5123457'}),
                (frozen['ticket_review'],{'requester_id':99}), (frozen['ticket_review'],{'incoming_id':102}),
                (frozen['ticket_review'],{'evidence_fingerprint':'c'*64}),
                (item['requests']['refresh']['response'],{'needs_input':True})):
            with self.subTest(change=change), patch.dict(target,change):
                self.assertFalse(check(item,frozen,before))
        self.assertFalse(check(item,frozen,1))
        self.assertFalse(check(item,None,before))

    def test_prepared_uncertain_blocked_or_prose_only_outcomes_do_not_draft(self):
        flow = server._escalation_workflows.items['synthetic-flow']
        for state, urls in [({'stage':'prepared', 'posted_note':{'note_id':'synthetic'}}, []),
                            ({'stage':'complete', 'slack_url':URL}, []),
                            ({'stage':'uncertain', 'slack_url':URL}, [URL]),
                            ({'stage':'blocked', 'slack_url':URL}, [URL])]:
            with self.subTest(state=state):
                flow.update(state=state, sent_slack_urls=urls, slack_urls=urls)
                self.assertIsNone(self.draft())

    def test_confirmed_slack_can_draft_while_note_question_stays_pending(self):
        server._escalation_workflows.items['synthetic-flow']['state']['stage'] = 'slack_sent'
        self.response['needs_input'] = True
        with patch.object(server, 'execute_ticket_chat', return_value={'status':'finished', 'result':PAIR}):
            self.assertEqual(self.draft()['status'], 'finished')

    def test_maintenance_acknowledgment_and_read_only_checks_do_not_draft(self):
        for kind in ('maintenance', 'review', 'acknowledgement'):
            self.response['response_kind'] = kind
            self.assertIsNone(self.draft())
        self.response.pop('response_kind')
        for action in ('verify', 'recheck', 'draft'):
            self.assertIsNone(self.draft(payload={'workflow_action':action}))

    def test_missing_or_conflicting_parent_never_substitutes_another_ticket(self):
        server._chat_history.items['escalation'].pop('ticketEscalation')
        self.assertIsNone(self.draft())
        server._chat_history.items['escalation']['ticketEscalation'] = self.reference
        self.finish('other-parent')
        server._chat_history.items['escalation']['ticketEscalation'] = {**self.reference, 'ticket_id':'5123457'}
        self.assertIsNone(self.draft('other-parent'))

    def test_http_completion_triggers_handoff_but_history_reads_do_not(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def post(path, body):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', path, json.dumps(body))
            response = conn.getresponse()
            status, value = response.status, json.loads(response.read())
            conn.close()
            return status, value
        with patch.object(server, 'execute_with_codex', return_value=self.response), \
             patch.object(server, 'draft_after_ticket_escalation', return_value={'status':'finished', 'result':PAIR}) as draft:
            code, value = post('/api/run', {'query':'Send escalation and post note',
                'workflow_route':'xa-quick-slack', 'workflow_id':'synthetic-flow',
                'workflow_action':'send_and_post', 'request_id':'http-completion'})
            self.assertEqual(code, 200, value)
            self.assertIn('customer_reply_draft', value)
            self.assertEqual(draft.call_args.args[0], 'http-completion')
            post('/api/chat-history', {})
            post('/api/ticket-chats', {'ticket_id':self.ticket})
            self.assertEqual(draft.call_count, 1, 'History reads never draft or replay actions')

        with patch.object(server, 'execute_with_codex', return_value=self.response), \
             patch.object(server, 'draft_after_ticket_escalation', side_effect=RuntimeError('Synthetic adapter failure')):
            code, value = post('/api/run', {'query':'Send escalation and post note',
                'workflow_route':'xa-quick-slack', 'workflow_id':'synthetic-flow',
                'workflow_action':'send_and_post', 'request_id':'http-failed-draft'})
        self.assertEqual(code, 200, value)
        self.assertEqual(value['workflow']['stage'], 'complete')
        self.assertIn('Automatic customer drafting could not start', value['output_warning'])
        self.assertEqual(server._chat_history.items['http-failed-draft']['state'], 'finished')
        self.assertEqual(server._chat_history.items['http-failed-draft']['data']['workflow']['stage'], 'complete')


if __name__ == '__main__':
    unittest.main()
