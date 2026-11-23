"""Display resolution/grouping uses synthetic history only, never live actions."""
import copy
from pathlib import Path
import tempfile
import unittest
from chat_history import ChatHistory


class HistoryResolutionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.history = ChatHistory(Path(self.temp.name) / 'history.json')

    def add(self, request, workflow, status='partial', route='xa-quick-slack'):
        self.history.start(request, 'Synthetic same issue', {'workflow_id':workflow, 'workflow_route':route})
        self.history.finish(request, {'status':status, 'route':route,
            'workflow_id':workflow, 'result':'Synthetic result', 'needs_input':status == 'partial'})

    def test_mark_handled_is_version_bound_and_never_rewrites_receipts(self):
        self.add('old', 'original')
        before = copy.deepcopy(self.history.items)
        self.history.update_display('workflow:original', handled=True)
        self.assertEqual(self.history.items, before)
        saved = self.history.display_preferences()['workflow:original']['handled']['requests']
        self.assertEqual(saved, {'old':before['old']['updatedAt']})
        restored = ChatHistory(self.history.path)
        self.assertEqual(restored.display_preferences(), self.history.display_preferences())
        restored.update_display('workflow:original', handled=False)
        self.assertNotIn('handled', restored.display_preferences()['workflow:original'])

    def test_explicit_combination_preserves_operational_identity_and_history(self):
        self.add('old', 'original')
        self.add('done', 'original', 'finished', 'xa-admin-account-merge')
        self.history.items['done']['displayParentKey'] = 'workflow:replacement'
        self.assertEqual(len({row['historyDisplayKey'] for row in self.history.list()}), 2,
            'Legacy display splits can exist without changing the original workflow ID')
        before = copy.deepcopy(self.history.items)
        self.history.combine_display('workflow:original', 'workflow:replacement')
        self.assertEqual(self.history.items, before)
        self.assertEqual({row['historyDisplayKey'] for row in self.history.list()}, {'workflow:replacement'})
        self.assertEqual(self.history.conversation_key(self.history.items['old']), 'workflow:original')
        self.assertEqual(self.history.items['done']['data']['workflow_id'], 'original')
        self.assertEqual(set(self.history.display_preferences()['workflow:replacement']['handled']['requests']), {'old','done'})
        self.assertEqual(len(ChatHistory(self.history.path).list()), 2, 'Both original turns survive restart')
        self.assertEqual(self.history.delete_conversation('workflow:replacement'), 2)
        self.assertEqual(self.history.display_preferences(), {})

    def test_ticket_followup_disposition_is_local_persistent_and_message_bound(self):
        ticket = {'ticket_id':'5123456', 'running':False}
        before = copy.deepcopy(self.history.items)
        self.history.update_display('ticket:5123456', handled_reply=101, tickets=[ticket])
        restored = ChatHistory(self.history.path)
        self.assertEqual(restored.display_preferences()['ticket:5123456']['handledReplyId'],101)
        self.assertEqual(self.history.items,before,'A queue disposition never rewrites work or receipts')
        restored.update_display('ticket:5123456', handled_reply=False, tickets=[ticket])
        self.assertNotIn('handledReplyId',restored.display_preferences()['ticket:5123456'])
        for value in (True, '101', 0, -1, 1.5, 9007199254740992):
            with self.subTest(value=value), self.assertRaises(ValueError):
                restored.update_display('ticket:5123456',handled_reply=value,tickets=[ticket])
        with self.assertRaises(ValueError):
            restored.update_display('ticket:5123457',handled_reply=101,tickets=[ticket])
        with self.assertRaises(ValueError):
            restored.update_display('ticket:5123456',handled_reply=101,tickets=[{**ticket,'running':True}])
        self.add('notes','original')
        with self.assertRaises(ValueError):
            self.history.update_display('workflow:original',handled_reply=101)

    def test_working_ticket_invalid_and_cycle_links_are_rejected_atomically(self):
        self.add('old', 'original')
        self.add('done', 'replacement', 'finished')
        self.history.start('busy', 'Synthetic work', {'workflow_id':'replacement'})
        for fn in [lambda:self.history.combine_display('workflow:original','workflow:replacement'),
                   lambda:self.history.update_display('workflow:replacement', handled=True),
                   lambda:self.history.combine_display('workflow:original','workflow:original'),
                   lambda:self.history.combine_display([], 'workflow:original')]:
            with self.assertRaises(ValueError): fn()
        self.assertEqual(self.history.display_preferences(), {})
        self.history.finish('busy', {'status':'finished'})
        with self.assertRaisesRegex(ValueError, 'same original workflow ID'):
            self.history.combine_display('workflow:original','workflow:replacement')
        self.assertEqual(self.history.preferences,{})
        self.history.preferences={'workflow:original':{'combinedInto':'workflow:replacement'},
                                  'workflow:replacement':{'combinedInto':'workflow:original'}}
        with self.assertRaises(ValueError): self.history.combine_display('workflow:replacement','workflow:original')
        self.history.preferences={}
        self.history.start('ticket','Ticket #5123456', {'ticket_id':'5123456','workflow_route':'zendesk'})
        self.history.finish('ticket', {'status':'finished'})
        with self.assertRaises(ValueError): self.history.combine_display('workflow:replacement','ticket:5123456')
        with self.assertRaises(ValueError): self.history.update_display('ticket:5123456', handled=True)

    def test_anchored_correction_stays_in_original_display_without_execution_copy(self):
        self.add('old','original')
        payload={'workflow_route':'xa-quick-slack','review_context_id':'old'}
        self.history.start('fix','Fix the note for this case only',payload)
        self.assertEqual(self.history.items['fix']['displayParentKey'], 'workflow:original')
        self.assertIsNone(self.history.items['fix']['workflowId'])
        self.history.finish('fix', {'status':'error','message':'Synthetic source refresh needed'})
        self.assertEqual({row['historyDisplayKey'] for row in self.history.list()}, {'workflow:original'})
        self.history.start('new','Fix the note', {**payload,'new_chat':True})
        self.assertNotIn('displayParentKey', self.history.items['new'])
        self.history.finish('new', {'status':'finished'})
        self.history.start('caller','Seller called about a new issue', payload)
        self.assertNotIn('displayParentKey', self.history.items['caller'])


if __name__ == '__main__': unittest.main()
