"""Read-only receipt recovery for a retained corrected repost, synthetic only."""
import copy
from datetime import datetime, timezone
import time
import unittest
from unittest.mock import patch

import note_receipts
import notes_corrections
import server
from test_support import isolate_app_state

CUSTOMER = '00000000-0000-4000-8000-000000000042'
URL = 'https://opshub.apps.opendoor.com/customers/' + CUSTOMER
PHONE = '+12025550142'
OLD = ('Property Address: 123 Example St, Example City, NY 10001\n\n'
       'Reason for Call: Caller reported an issue.\n\nCustomer Concerns: Access concern.\n\n'
       'Solution Offered: Filed a report, reference SYNTHETICREPORT.\n\n'
       'Follow Up Link: https://opshub.apps.opendoor.com/property/synthetic-property')
BODY = OLD.replace('reference SYNTHETICREPORT',
    'https://opendoor.slack.com/archives/CSYNTHETIC/p1796306400000002')
TEXT = '```\n' + BODY + '\n```'


class CorrectedRepostStatusTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.history = server._chat_history
        self.chat = {'id':'chat', 'call_id':'call', 'ready':True, 'running':False}
        server._notes_chat.state = {**self.chat, 'thread_id':'thread', 'requests':[]}
        self.original = {'note_id':'old-note', 'customer_url':URL,
            'body_sha256':note_receipts.body_hash(OLD)}
        self.receipt = {**self.original, 'note_id':'new-note',
            'body_sha256':note_receipts.body_hash(BODY)}
        self.seed('original', '+1 202-555-0142\nCaller reported an issue. Post it.',
            {'status':'finished', 'result':'```\n' + OLD + '\n```',
             'post_status':'posted', 'post_receipt':self.original}, 600)
        self.seed('correction', 'Fix the supporting link.',
            {'status':'finished', 'result':TEXT, 'response_kind':'maintenance'}, 500)
        self.gate = notes_corrections.Gate(server.STATE_ROOT / 'note-corrections.json')
        self.gate.begin('call', 'correction')
        self.gate.settle('call', 'correction', TEXT, True)
        self.gate.start_post('call', 'repost', TEXT, repost=True)
        self.gate.finish_post('call', 'repost')
        self.seed('repost', 'Post it again.', {'status':'partial', 'result':TEXT,
            'response_kind':'maintenance', 'correction_save':{'status':'case_only'},
            'note_correction':{**self.gate.get('call'), 'action':'repost', 'posted':False},
            'message':'Corrected-note posting is unconfirmed. No automatic retry will run.'}, 300)
        self.row = self.history.items['repost']
        self.version = self.row['updatedAt']
        self.notes = [{'id':'new-note', 'contextIdentifier':CUSTOMER, 'body':BODY,
            'createdAt':datetime.fromtimestamp(time.time() - 100, timezone.utc).isoformat()},
            {'id':'old-note', 'contextIdentifier':CUSTOMER, 'body':OLD,
            'createdAt':datetime.fromtimestamp(time.time() - 550, timezone.utc).isoformat()}]
        self.reads = []
        self.profile_phone = PHONE

    def seed(self, identity, query, data, age):
        self.history.start(identity, query, {'workflow_route':'xa-notes'})
        self.history.finish(identity, {'route':'xa-notes', 'notes_chat':self.chat, **data})
        row = self.history.items[identity]
        row['createdAt'] = (time.time() - age) * 1000
        row['updatedAt'] = row['createdAt'] + 1

    def reader(self, name, args):
        self.reads.append((name, copy.deepcopy(args)))
        self.assertEqual(name, 'call_operation')
        if args['operation_name'] == 'GetRespondToSmsCustomer':
            self.assertEqual(args['variables'], {'uuid':CUSTOMER})
            return {'customerService':{'get':{'customer':{'uuid':CUSTOMER,
                'primaryPhoneNumber':{'number':{'value':self.profile_phone}}, 'otherPhoneNumbers':[]}}}}
        self.assertEqual(args, {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':[CUSTOMER]}})
        return {'notes':{'searchNotes':{'notes':copy.deepcopy(self.notes), 'numResults':len(self.notes)}}}

    def check(self):
        with patch.object(server.note_status.client, 'call', side_effect=self.reader), \
             patch.object(server, 'execute_with_codex', side_effect=AssertionError('No workflow may run')), \
             patch.object(server, 'run_owned_project', side_effect=AssertionError('No model may run')):
            return server.check_saved_note_status('repost', self.version)

    def test_exact_new_note_settles_only_current_repost_without_a_write(self):
        earlier = copy.deepcopy({key:self.history.items[key] for key in ('original','correction')})
        result = self.check()
        self.assertEqual(result['state'], 'confirmed')
        self.assertTrue(result['read_only'])
        data = result['run']['data']
        self.assertEqual(data['result'], TEXT)
        self.assertEqual(data['post_receipt'], self.receipt)
        self.assertEqual(data['post_status'], 'posted')
        self.assertEqual(data['note_correction']['action'], 'repost')
        self.assertTrue(data['note_correction']['posted'])
        self.assertEqual(self.gate.get('call')['receipt'], self.receipt)
        self.assertEqual(earlier, {key:self.history.items[key] for key in earlier})
        self.assertEqual([args['operation_name'] for _,args in self.reads],
                         ['GetRespondToSmsCustomer','SearchAcqNotes'])

    def test_old_note_property_only_or_two_matches_cannot_settle(self):
        for notes in ([self.notes[1]], [dict(self.notes[0], body=OLD)],
                      [self.notes[0], dict(self.notes[0], id='another-new-note')]):
            with self.subTest(notes=len(notes)):
                self.notes = notes
                before = copy.deepcopy(self.history.items)
                gate = self.gate.get('call')
                self.assertNotEqual(self.check()['state'], 'confirmed')
                self.assertEqual(self.history.items, before)
                self.assertEqual(self.gate.get('call'), gate)

    def test_wrong_current_caller_or_note_before_repost_cannot_settle(self):
        self.profile_phone = '+12025550143'
        self.assertNotEqual(self.check()['state'], 'confirmed')
        self.profile_phone = PHONE
        self.notes[0]['createdAt'] = datetime.fromtimestamp(time.time()-700, timezone.utc).isoformat()
        self.assertNotEqual(self.check()['state'], 'confirmed')

    def test_stale_edit_source_blocker_and_changed_gate_stop_before_lookup(self):
        original = copy.deepcopy(self.row['data'])
        for change in ({'note_correction':{**original['note_correction'], 'action':'update'}},
                       {'correction_save':{'status':'blocked'}}, {'source_refresh_required':True},
                       {'note_correction':{**original['note_correction'], 'body_sha256':'0'*64}}):
            with self.subTest(change=change):
                self.row['data'] = {**copy.deepcopy(original), **change}
                self.reads = []
                with self.assertRaises(ValueError):self.check()
                self.assertEqual(self.reads, [])
        self.row['data'] = original
        with self.assertRaises(ValueError):server.check_saved_note_status('repost', self.version-1)

    def test_history_race_during_read_cannot_commit_receipt(self):
        read = self.reader
        def changed(name,args):
            result = read(name,args)
            if args['operation_name'] == 'SearchAcqNotes':self.row['updatedAt'] += 1
            return result
        gate = self.gate.get('call')
        with patch.object(server.note_status.client,'call',side_effect=changed), self.assertRaises(ValueError):
            server.check_saved_note_status('repost',self.version)
        self.assertEqual(self.gate.get('call'),gate)
        self.assertNotIn('post_receipt',self.row['data'])

    def test_caller_state_race_cannot_settle_the_journal(self):
        read = self.reader
        def changed(name,args):
            result = read(name,args)
            if args['operation_name'] == 'SearchAcqNotes':
                server._notes_chat.state['requests'].append('newer-action')
            return result
        gate = self.gate.get('call')
        with patch.object(server.note_status.client,'call',side_effect=changed), self.assertRaises(ValueError):
            server.check_saved_note_status('repost',self.version)
        self.assertEqual(self.gate.get('call'),gate)
        self.assertNotIn('post_receipt',self.row['data'])

    def test_archived_caller_receipt_never_restores_an_unrelated_active_call(self):
        archived = copy.deepcopy(server._notes_chat.state)
        active = {'id':'other-chat','call_id':'other-call','thread_id':'other-thread',
                  'requests':['unrelated-action'],'running':False}
        server._notes_chat.state = {**copy.deepcopy(active), 'archived_sessions':[archived]}
        self.assertEqual(self.check()['state'],'confirmed')
        self.assertEqual({key:server._notes_chat.state[key] for key in active},active)
        self.assertEqual(server._notes_chat.state['archived_sessions'][0]['post_receipts'][0]['note_id'],'new-note')

    def test_gate_rejects_wrong_body_or_foreign_receipt_without_writing(self):
        gate = self.gate.get('call')
        for receipt in ({**self.receipt,'body_sha256':'0'*64},
                        {**self.receipt,'customer_url':'https://example.invalid/customers/other'}):
            with self.subTest(receipt=receipt), self.assertRaises(ValueError):
                self.gate.confirm_observed_repost('call',gate,'repost',receipt)
        self.assertEqual(self.gate.get('call'),gate)

    def test_independent_saved_caller_question_is_never_cleared(self):
        server._notes_chat.state.update(needs_input=True,attention=True)
        gate = self.gate.get('call')
        with self.assertRaises(ValueError):self.check()
        self.assertEqual(self.reads,[])
        self.assertEqual(self.gate.get('call'),gate)
        self.assertTrue(server._notes_chat.state['needs_input'])


if __name__ == '__main__':unittest.main()
