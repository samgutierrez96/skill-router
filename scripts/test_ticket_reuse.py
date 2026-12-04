"""Synthetic reuse checks: no provider, connector, browser or live state."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import run_metrics
from ticket_chats import TicketChats, reply_check_query


class TicketReuseTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'tickets.json'
        self.store = TicketChats(self.path)
        self.now = 2000000000
        self.clock = patch('ticket_chats.time.time', side_effect=lambda:self.now)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.calls = []
        self.output = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```'
        self.response = {'status':'finished','result':self.output,'reply_check_draft':True,
            'execution_mode':'codex-app-server','usage':{'total':{'inputTokens':100}},
            'runtime_timing':{'completed_ms':87000},'activity':[{'label':'Old run'}],
            'tool_receipts':{'version':1,'calls':[]}}

    def review(self, **updates):
        value = {'ticket_id':'5123456','incoming_id':101,'requester_id':42,
            'latest_customer_message':{'id':101,'author_id':42},
            'checked_at':self.now,'draft_reuse_eligible':True,'evidence_fingerprint':'a'*64}
        return {**value, **updates}

    def run_model(self, *args):
        self.calls.append(args)
        return copy.deepcopy(self.response)

    def check(self, request, review=None, **options):
        review = review if review is not None else self.review()
        return self.store.execute('5123456',reply_check_query('5123456'),self.run_model,
            request_id=request,reply_check=True,
            metadata={'review_incoming_id':review.get('incoming_id')},
            review_snapshot=review,**{'instruction_mode':'native','source_revision':'rev-a',**options})

    def test_same_evidence_uses_zero_model_calls_and_new_receipt(self):
        first = self.check('first')
        self.now += 5
        result = self.check('reuse')
        self.assertEqual(len(self.calls),1)
        self.assertTrue(result['draft_reused'])
        self.assertEqual(result['model_calls'],0)
        self.assertEqual(result['execution_mode'],'local-draft-reuse')
        self.assertFalse(result['other_records_refreshed'])
        self.assertEqual(result['draft_evidence_checked_at'],self.now-5)
        self.assertEqual(result['ticket_checked_at'],self.now)
        self.assertEqual(result['ticket_chat']['draft_binding'],first['ticket_chat']['draft_binding'])
        self.assertEqual(len(result['ticket_chat']['turns']),2)
        for field in ('activity','usage','runtime_timing','tool_receipts','correction_save'):
            self.assertNotIn(field,result)
        restored = TicketChats(self.path)
        replay = restored.execute('5123456',reply_check_query('5123456'),
            lambda *_:self.fail('A reuse receipt is idempotent'),request_id='reuse',reply_check=True,
            metadata={'review_incoming_id':101})
        self.assertEqual(replay['result'],result['result'])
        self.assertTrue(replay['draft_reused'])

    def test_changed_instructions_or_mode_cannot_reuse(self):
        for options in ({'source_revision':'rev-b'},{'instruction_mode':'changed'}):
            with self.subTest(options=options):
                self.set_fresh_store()
                self.check('first')
                self.assertNotIn('draft_reused',self.check('changed',**options))
                self.assertEqual(len(self.calls),2)

    def test_changed_related_workflow_evidence_invalidates_reuse(self):
        def check(request, related=None):
            metadata = {'review_incoming_id':101}
            if related:
                metadata['related_context_sha256'] = related
            return self.store.execute('5123456', reply_check_query('5123456'), self.run_model,
                request_id=request, reply_check=True, metadata=metadata,
                review_snapshot=self.review(), instruction_mode='native', source_revision='rev-a')
        check('before-escalation')
        self.assertNotIn('draft_reused', check('after-escalation', 'a' * 64))
        self.assertEqual(len(self.calls), 2)
        self.assertTrue(check('same-escalation', 'a' * 64)['draft_reused'])
        self.assertNotIn('draft_reused', check('changed-escalation', 'b' * 64))
        self.assertEqual(len(self.calls), 3)
        self.assertNotIn('draft_reused', check('missing-escalation'))
        self.assertEqual(len(self.calls), 4)

    def set_fresh_store(self):
        self.store = TicketChats(self.path.with_name(f'fixture-{len(list(self.path.parent.iterdir()))}.json'))
        self.calls.clear()

    def test_changed_thread_body_note_status_or_requester_fingerprint_cannot_reuse(self):
        self.check('first')
        self.assertNotIn('draft_reused',self.check('changed',self.review(evidence_fingerprint='b'*64)))
        self.assertEqual(len(self.calls),2)

    def test_original_record_freshness_is_not_extended_by_checks(self):
        self.check('first')
        self.now += 50
        self.assertTrue(self.check('still-fresh')['draft_reused'])
        self.now += 11
        self.assertNotIn('draft_reused',self.check('expired'))
        self.assertEqual(len(self.calls),2)

    def test_missing_partial_old_future_or_mismatched_preview_never_reuses(self):
        changes = [dict(draft_reuse_eligible=False),dict(checked_at=self.now-31),
            dict(checked_at=self.now+1),dict(checked_at=float('nan')),
            dict(ticket_id='5123457'),dict(evidence_fingerprint=''),
            dict(latest_customer_message={'id':101,'author_id':43}),
            dict(latest_customer_message={'id':102,'author_id':42})]
        for index, values in enumerate(changes):
            with self.subTest(values=values):
                self.set_fresh_store()
                self.check('first')
                self.assertNotIn('draft_reused',self.check(f'bad-{index}',self.review(**values)))
                self.assertEqual(len(self.calls),2)

    def test_incoming_id_alone_or_legacy_draft_is_insufficient(self):
        self.check('first')
        self.store.items['5123456']['turns'][-1].pop('draft_evidence')
        self.assertNotIn('draft_reused',self.check('legacy'))
        result = self.store.execute('5123456',reply_check_query('5123456'),self.run_model,
            request_id='id-only',reply_check=True,metadata={'review_incoming_id':101})
        self.assertNotIn('draft_reused',result)
        self.assertEqual(len(self.calls),3)

    def test_intervening_operator_context_prevents_reuse(self):
        self.check('first')
        self.store.execute('5123456','Synthetic operator clarification',
            lambda *_:{'status':'finished','result':'Synthetic discussion.'},request_id='context')
        self.assertNotIn('draft_reused',self.check('after-context'))
        self.assertEqual(len(self.calls),2)

    def test_manual_edit_reuses_exact_current_text_without_refreshing_evidence_age(self):
        first = self.check('first')
        self.now += 10
        saved = self.store.save_draft('5123456',first['ticket_chat']['draft_binding'],
            'customer-reply','Exact synthetic operator wording.','manual')
        result = self.check('after-edit')
        self.assertTrue(result['draft_reused'])
        self.assertIn('Exact synthetic operator wording.',result['result'])
        self.assertIn('Synthetic internal note.',result['result'])
        self.assertEqual(result['reused_draft_binding'],saved['draft_binding'])
        self.assertEqual(result['draft_evidence_checked_at'],self.now-10)
        self.assertEqual(len(self.calls),1)

    def test_blockers_and_source_save_outcomes_do_not_become_reusable(self):
        original = copy.deepcopy(self.response)
        for change in ({'blockers':['Synthetic missing evidence']},{'needs_input':True},
                       {'correction_save':{'status':'pending'}}):
            with self.subTest(change=change):
                self.set_fresh_store()
                self.response = {**copy.deepcopy(original), **change}
                self.check('first')
                self.assertNotIn('draft_reused',self.check('retry'))
                self.assertEqual(len(self.calls),2)

    def test_local_reuse_metrics_have_zero_model_calls_and_no_old_usage(self):
        self.check('first')
        result = self.check('reuse')
        path = self.path.with_name('metrics.jsonl')
        self.assertTrue(run_metrics.record({**result,'route':'zendesk'},path))
        entry = json.loads(path.read_text())
        self.assertEqual(entry['model_calls'],0)
        self.assertEqual(entry['usage'],{})
        self.assertNotIn('Synthetic',path.read_text())

    def test_reuse_disk_failure_does_not_leave_a_false_receipt(self):
        self.check('first')
        before = self.store.open('5123456')
        with patch.object(self.store,'_save',side_effect=OSError('Synthetic disk failure')):
            with self.assertRaises(OSError):self.check('reuse')
        self.assertEqual(self.store.open('5123456'),before)
        self.assertNotIn('reuse',self.store.items['5123456']['requests'])
        self.assertTrue(self.check('reuse')['draft_reused'])
        self.assertEqual(len(self.calls),1)


if __name__ == '__main__':
    unittest.main()
