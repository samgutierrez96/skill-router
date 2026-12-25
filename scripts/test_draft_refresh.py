"""Local-only ticket revisions during a simultaneous distribution update."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state, owning_catalog_fixture


class DraftRefreshTests(unittest.TestCase):
    number = '5123456'
    original = '```\nOriginal reply.\n```\n\n```\nOriginal note.\n```'
    revised = original.replace('Original reply.', 'Updated reply.')
    query = ('Revise the customer reply and internal note for ticket #5123456 using my saved corrections '
             'and the existing draft. This is a draft edit, not a request to check for new replies. '
             'Draft only: do not send, post, update records, or repeat previous actions.')

    def setUp(self):
        isolate_app_state(self)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        project = root / 'project'
        skill = project / 'skills/zendesk-record-retrieval/SKILL.md'
        guide = skill.parent / 'guides/routing.md'
        guide.parent.mkdir(parents=True)
        skill.write_text('Synthetic owner.')
        guide.write_text('Original reference.')
        self.guide = guide
        self.catalog = owning_catalog_fixture(self, root, 'zendesk', skill, [skill, guide])
        self.shared = {str(root/'shared.md'):{'text':'Original.',
            'record':{'destination':'skills/opshub-context/references/example.md'},
            'canonical_path':str(root/'mirror.md')}}
        for name, kw in (
            ('load_registry', dict(return_value=[{'id':'zendesk','source':str(skill)}])),
            ('owning_source_catalog', dict(side_effect=self.catalog)),
            ('lookup_runtime_sources', dict(side_effect=lambda **_:copy.deepcopy(self.shared))),
            ('project_revision', dict(return_value='synthetic'))):
            mocked = patch.object(server, name, **kw)
            mocked.start()
            self.addCleanup(mocked.stop)
        self.chats = server._ticket_chats
        self.chats.execute(self.number, 'Synthetic first draft', lambda *_:{
            'status':'finished', 'result':self.original,'session_id':'action-thread'},
            request_id='original', source_revision='old', instruction_mode='old')
        self.binding = self.chats.open(self.number)['draft_binding']

    def model(self, *args, **kwargs):
        key = next(iter(self.shared))
        self.shared[key]['text'] = 'Updated.'
        self.guide.write_text('Distributed update.')
        if not getattr(self, 'conflict', False):
            catalog = self.catalog()
            record = catalog.inventory['files'][1]
            (catalog.repository / record['destination']).write_text(self.guide.read_text())
            record['sha256'] = server.source_catalog.digest(self.guide.read_text())
            catalog.inventory_path.write_text(json.dumps(catalog.inventory))
        return dict({'status':'error', 'source_refresh_required':True,'recovery_required':True,
            'turn_submitted':True, 'result':self.revised,'thread_id':'editing',
            '_completed_source_change':[key]}, **getattr(self,'extra',{}))

    def edit(self, query=None):
        query = query or self.query
        with patch.object(server,'run_project',side_effect=self.model) as model:
            result = server.execute_ticket_chat(query,self.number,'edit',exact_binding=self.binding)
        model.assert_called_once()
        history = server._chat_history
        history.start('edit',query,{'workflow_route':'zendesk','ticket_id':self.number})
        history.finish('edit',result)
        return result

    def check(self):
        with patch.object(server,'run_project',side_effect=AssertionError('No model verification')):
            return server.execute_workflow_review('Check the outcome of my previous request.', 'zendesk',
                {'ticket_id':self.number,'review_context_id':'edit'})['result']

    def test_distributed_changes_keep_bound_revision_without_replay(self):
        result = self.edit()
        self.assertTrue(result['draft_edit_draft'], result)
        self.assertEqual(result['draft_update']['base_request_id'],'original')
        self.assertEqual(result['draft_update']['fields'],['customer-reply'])
        self.assertNotIn('correction_save',result)
        self.assertTrue(result['instruction_refresh_pending'])
        self.assertNotIn('editing',self.chats.items[self.number].get('reply_check_sessions',{}).values())
        self.assertEqual(self.chats.items[self.number]['session_id'],'action-thread')
        self.assertIn('current draft',self.check())
        self.chats.save_draft(self.number,result['ticket_chat']['draft_binding'],'internal-note','New note.','manual')
        self.assertIn('newer draft',self.check())
        server._chat_history.items['edit']['data']['draft_update']['draft_version'] = 'mismatch'
        self.assertIn('could not verify',self.check())

    def test_conflict_preserves_previous_draft_and_review_ignores_generated_copy(self):
        self.conflict = True
        result = self.edit()
        self.assertFalse(result['draft_edit_draft'])
        self.assertEqual(result['ticket_chat']['draft_binding'],self.binding)
        self.assertIn('not saved',self.check())
        self.assertIn('not verified',self.check())

    def test_model_edits_are_not_independent(self):
        self.extra = {'source_edit_paths':[str(self.guide)]}
        self.assertFalse(self.edit()['draft_edit_draft'])

    def test_action_evidence_never_settled_by_reference_check(self):
        self.extra = {'post_status':'unconfirmed'}
        result = self.edit()
        self.assertTrue(result['recovery_required'])
        self.assertEqual(result['ticket_chat']['draft_binding'],self.binding)

    def test_unregistered_dependency_cannot_clear_recovery(self):
        self.extra = {'_completed_source_change':['unknown.md']}
        self.assertFalse(self.edit()['draft_edit_draft'])

    def test_stale_selection_never_runs(self):
        with patch.object(server,'run_project') as model, self.assertRaisesRegex(ValueError,'selected ticket draft changed'):
            server.execute_ticket_chat(self.query,self.number,'edit',exact_binding={**self.binding,'draft_version':'stale'})
        model.assert_not_called()

    def test_bad_pair_never_replaces_draft(self):
        self.extra = {'result':'Only a reply.'}
        result = self.edit()
        self.assertEqual(result['status'],'contract_error')
        self.assertEqual(result['ticket_chat']['draft_binding'],self.binding)

    def test_natural_tone_edit_is_isolated_but_positive_actions_are_not(self):
        text = 'Tell them the link is a good starting point, dont be so dry'
        self.assertTrue(server.workflow_feedback.is_ticket_draft_edit(text))
        self.assertFalse(server.workflow_feedback.is_ticket_draft_edit(text + ' and send it'))
        self.assertFalse(server.workflow_feedback.is_ticket_draft_edit(text + ' and save this rule'))
        self.assertTrue(self.edit(text)['draft_edit_draft'])
