"""Offline scheduling source/transport checks, never a live workflow or model."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import server
from source_catalog import SourceCatalog
from test_support import isolate_app_state


ROOT = Path(__file__).resolve().parents[1]


class SchedulingNotesSourceTests(unittest.TestCase):
    def setUp(self):
        self.lookup = server.lookup_runtime_sources
        isolate_app_state(self)
        self.registry = server.load_registry()
        self.owner = server.resolve_source(next(row['source'] for row in self.registry
                                                if row['id'] == 'xa-notes'))
        self.project = self.owner.parents[2]

    def test_registered_owner_and_acceptance_evidence_are_reconciled(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY',
                                         ROOT.parent.parent / 'agent-skills'))
        snapshot = SourceCatalog(repository, Path.home(), self.registry).snapshot('xa-notes')
        self.assertIn(str(self.owner), snapshot)
        self.assertIn(str(self.project / 'AGENTS.md'), snapshot)
        cases = self.project / 'tests/scheduling_cases.json'
        self.assertIn(str(cases), snapshot)
        reference = self.owner.parent / 'reference/assessment-schedule.md'
        self.assertIn(str(reference), snapshot)
        self.assertIn(str(self.owner.parent / 'reference/viewing-schedule.md'), snapshot)
        self.assertGreaterEqual(len([case for case in json.loads(cases.read_text())
                                     if 'expected_tool_trace' in case]), 8)

    def test_shared_schedule_owner_is_registered_without_eager_reference_loading(self):
        reference = str(Path.home() / '.codex/skills/opshub-context/references/assessment-schedule.md')
        shared = server.owning_source_catalog().runtime_snapshot('opshub-context')
        self.assertEqual(shared[reference]['record']['destination'],
                         'skills/opshub-context/references/assessment-schedule.md')
        self.assertNotIn(reference, self.lookup())
        self.assertIn(reference, self.lookup(include_references=True))

    def test_shared_slot_rule_refreshes_all_consumers_without_running_a_workflow(self):
        reference = str(Path.home() / '.codex/skills/opshub-context/references/assessment-schedule.md')
        shared = self.lookup(include_references=True)
        changed = {name: {**row, 'text': row['text'] + '\nSynthetic slot-evidence revision.\n'}
                   if name == reference else row for name, row in shared.items()}
        with patch.object(server, 'browser_runtime_sources', return_value={}), \
                patch.object(server, 'owning_source_catalog') as catalog, \
                patch.object(server.app_server, 'config_revision', return_value='synthetic-config'), \
                patch.object(server, 'run_project', side_effect=AssertionError('No model allowed')):
            catalog.return_value.completion_snapshot.return_value = {}
            for route in ('xa-notes', 'xa-quick-slack', 'zendesk'):
                revision = (server.notes_revision if route == 'xa-notes'
                            else lambda: server.workflow_source_revision(route))
                with self.subTest(route=route), \
                        patch.object(server, 'lookup_runtime_sources', return_value=shared):
                    before = revision()
                with patch.object(server, 'lookup_runtime_sources', return_value=changed):
                    self.assertNotEqual(before, revision())

    def test_missing_slot_routes_to_exact_registered_source_without_app_overlay(self):
        query = 'Seller called, scheduled iwt. Post it.'
        self.assertEqual(server.search(query)[0]['id'], 'xa-notes')
        with patch.object(server, 'run_owned_project', return_value={
                'status': 'finished', 'result': 'Synthetic fixture response'}) as run:
            server.execute_with_codex(query, 'xa-notes', query=query)
        self.assertEqual(run.call_args.args[0], query)
        self.assertEqual(run.call_args.args[2], self.owner)
        self.assertNotIn('adapter_context', run.call_args.kwargs)

    def test_followup_refreshes_exact_owner_without_changing_caller_or_post_intent(self):
        chat = server._notes_chat
        chat.prepare('prior-skill', lambda thread: {
            'status': 'finished', 'result': 'Ready when you are.',
            'thread_id': 'synthetic-original-thread'})
        current = chat.public()
        question = 'What date and time was the in-home walkthrough scheduled for?'
        chat.execute('Seller at 123 Example Lane, scheduled iwt. Post it.', 'prior-skill',
            lambda *args: {'status': 'finished', 'result': question,
                           'needs_input': True, 'thread_id': 'synthetic-original-thread'},
            chat_id=current['id'], call_id=current['call_id'], action='new_call',
            request_id='synthetic-original-request', post_requested=True)
        bound = chat.public()
        output = {'status': 'finished', 'result': question,
                  'thread_id': 'synthetic-original-thread',
                  'source_attachment_sha256': hashlib.sha256(self.owner.read_bytes()).hexdigest()}
        with patch.object(server, 'notes_revision', return_value='current-scheduling-revision'), \
                patch.object(server, 'run_project', return_value=output) as run:
            result = server.execute_notes_chat('Find the existing appointment.', {
                'notes_chat_id': bound['id'], 'notes_call_id': bound['call_id'],
                'notes_action': 'follow_up', 'request_id': 'synthetic-slot-followup'})
        self.assertEqual(run.call_count, 1)
        args, options = run.call_args
        self.assertEqual(args[:3], ('Find the existing appointment.', self.project, self.owner))
        self.assertTrue(options['project_native'])
        self.assertTrue(options['attach_source'])
        self.assertEqual(options['resume_thread'], 'synthetic-original-thread')
        self.assertIn(str(self.owner.parent / 'reference/assessment-schedule.md'),
                      options['native_refresh_sources'])
        self.assertIn(str(self.owner.parent / 'reference/viewing-schedule.md'),
                      options['native_refresh_sources'])
        self.assertNotIn('adapter_context', options)
        self.assertEqual(result['notes_chat']['id'], bound['id'])
        self.assertEqual(result['notes_chat']['call_id'], bound['call_id'])
        self.assertTrue(result['task_post_requested'])
        self.assertTrue(result['needs_input'])
        self.assertEqual(result['result'], question)
        self.assertNotIn('post_receipt', result)
        self.assertEqual(chat.state['loaded_instruction_revision'], 'current-scheduling-revision')

    def test_plain_runtime_blocker_is_preserved_not_replaced_with_scheduling_rules(self):
        query = 'Seller called, scheduled iwt. Post it.'
        blocker = 'The Showami booking lookup was denied. What time was confirmed?'
        output = {'status': 'finished', 'result': blocker, 'needs_input': True,
                  'input_question': 'What time was confirmed?'}
        with patch.object(server, 'run_owned_project', return_value=output):
            result = server.execute_with_codex(query, 'xa-notes', query=query)
        self.assertEqual(result['result'], blocker)
        self.assertTrue(result['needs_input'])
        self.assertNotIn('post_receipt', result)

    def test_source_edit_changes_next_request_context_without_live_refresh(self):
        with tempfile.TemporaryDirectory() as directory:
            project = Path(directory)
            owner = project / 'skills/xa-notes/SKILL.md'
            owner.parent.mkdir(parents=True)
            owner.write_text('Synthetic instruction version one.\n')
            merge = project / 'merge.md'
            merge.write_text('Synthetic identity guidance.\n')
            registry = [{'id': 'xa-notes', 'source': str(owner)},
                        {'id': 'xa-admin-account-merge', 'source': str(merge)}]
            with patch.object(server, 'workflow_workspace', return_value=project), \
                    patch.object(server, 'load_registry', return_value=registry), \
                    patch.object(server, 'browser_runtime_sources', return_value={}), \
                    patch.object(server.app_server, 'config_revision', return_value='fixture-config'), \
                    patch.object(server, 'run_project', side_effect=AssertionError('No model allowed')):
                before = server.notes_revision()
                owner.write_text('Synthetic instruction version two.\n')
                self.assertNotEqual(before, server.notes_revision())
                reference = owner.parent / 'reference/assessment-schedule.md'
                reference.parent.mkdir()
                reference.write_text('Synthetic current-booking read version one.\n')
                added = server.notes_revision()
                reference.write_text('Synthetic current-booking read version two.\n')
                self.assertNotEqual(added, server.notes_revision(),
                                    'On-demand schedule edits must invalidate retained source context')
                viewing = owner.parent / 'reference/viewing-schedule.md'
                viewing.write_text('Synthetic showing read version one.\n')
                showing_revision = server.notes_revision()
                viewing.write_text('Synthetic showing read version two.\n')
                self.assertNotEqual(showing_revision, server.notes_revision(),
                                    'Showing schedule edits must invalidate retained source context')


if __name__ == '__main__':
    unittest.main()
