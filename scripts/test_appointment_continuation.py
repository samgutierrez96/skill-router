"""Synthetic appointment-source and retained-input checks; no live/model calls."""
import copy
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import escalations
import server
from source_catalog import SourceCatalog
from test_support import isolate_app_state

ROOT = Path(__file__).resolve().parents[1]
REQUIREMENT = 'Only the required case reference remains unresolved.'
FOUND = ('The confirmed assessment is December 9, 2026, at 10:30 AM MST. '
         'Provider handoff is confirmed; no agent is assigned.\n\n' + REQUIREMENT)
QUESTION = ('How would you like to continue?\n'
            '- Paste the existing Slack thread permalink\n- Keep pending')


class AppointmentContinuationTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_remaining_input_opens_entry_without_inventing_choices_or_receipts(self):
        self.assertEqual(escalations.native_question(FOUND), REQUIREMENT)
        self.assertEqual(escalations.native_question(FOUND + '\n\n' + QUESTION), QUESTION)
        calls = []
        def run(*args):
            calls.append(args)
            return {'status':'finished', 'session_id':'synthetic-session', 'result':FOUND}
        flows = escalations.Workflows()
        first = flows.execute('Synthetic seller, appointment rescheduled; escalate to Example Team.',
            run, requested='send_and_post', project_native=True, request_id='original')
        self.assertEqual(first['workflow']['stage'], 'needs_input')
        self.assertEqual(first['workflow']['question'], REQUIREMENT)
        retained = copy.deepcopy(flows.items[first['workflow_id']])
        flows.execute('proceed', run, workflow_id=first['workflow_id'],
            project_native=True, request_id='generic')
        self.assertEqual(len(calls), 1, 'Generic proceed cannot answer a missing fact')
        self.assertEqual(flows.items[first['workflow_id']]['session_id'], retained['session_id'])
        answer = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'
        result = flows.execute(answer, run, workflow_id=first['workflow_id'],
            action='reply', project_native=True, request_id='answer')
        self.assertEqual(calls[-1][:3], (answer, 'send_and_post', 'synthetic-session'))
        self.assertEqual(result['workflow_id'], first['workflow_id'])
        self.assertNotIn('posted_note', result['workflow'])
        self.assertNotIn('slack_url', result['workflow'])

    def test_uncertain_actions_and_record_quotes_are_not_input_declarations(self):
        for text in ('Only the Slack delivery remains unresolved.',
                     'The note posting outcome is still unresolved.',
                     'The booking remains unresolved.',
                     'Only the issue remains unresolved.',
                     'The appointment status is still unresolved.',
                     'The thread delivery remains unresolved.',
                     'The send receipt remains unresolved.',
                     '> ' + REQUIREMENT, '```\n' + REQUIREMENT + '\n```',
                     'The case reference was unresolved yesterday. It is resolved now.'):
            with self.subTest(text=text):
                self.assertEqual(escalations.native_question(text), '')
        result = escalations.Workflows().execute('Escalate to Example Team', lambda *args:{
            'status':'finished', 'session_id':'synthetic',
            'result':'Only the Slack delivery remains unresolved.'},
            requested='send_and_post', project_native=True, request_id='uncertain')
        self.assertEqual(result['workflow']['stage'], 'uncertain')

    def test_shared_reads_and_notes_compatibility_references_are_inventory_owned(self):
        registry = server.load_registry()
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY',
                                         ROOT.parent.parent / 'agent-skills'))
        catalog = SourceCatalog(repository, Path.home(), registry)
        shared = catalog.runtime_snapshot('opshub-context')
        shared_root = Path.home() / '.codex/skills/opshub-context'
        entry = shared[str(shared_root / 'SKILL.md')]['text']
        self.assertIn('Appointment evidence before operator intake', entry)
        self.assertIn('references/assessment-schedule.md', entry)
        self.assertIn('references/viewing-schedule.md', entry)
        for name in ('assessment-schedule.md', 'viewing-schedule.md'):
            self.assertIn(str(shared_root / 'references' / name), shared)
        viewing = shared[str(shared_root / 'references/viewing-schedule.md')]['text']
        self.assertIn('Home Visits fallback before operator intake', viewing)
        self.assertIn('browser-navigation', viewing)
        self.assertIn('not the operator\'s current tab', viewing)
        self.assertNotIn('do not repeat unchanged reads when the XA answers, browse,', viewing)
        assessment = shared[str(shared_root / 'references/assessment-schedule.md')]['text']
        self.assertIn('get-assessment-steps', assessment)
        self.assertIn('get-assessment-slots', assessment)
        self.assertIn('an empty result cannot rule out a booking', assessment)
        notes = catalog.snapshot('xa-notes')
        for name in ('assessment-schedule.md', 'viewing-schedule.md'):
            wrapper = next(row['text'] for row in notes.values()
                if row['record'].get('destination') == 'skills/xa-notes/reference/' + name)
            self.assertIn('~/.codex/skills/opshub-context/references/' + name, wrapper)
        owner = server.resolve_source(next(row['source'] for row in registry
                                           if row['id'] == 'xa-quick-slack'))
        runtime = catalog.snapshot('xa-quick-slack')[str(owner)]['text']
        self.assertIn('Appointment evidence before', runtime)
        self.assertIn('Paste the existing Slack thread permalink', runtime)
        self.assertIn('Keep pending', runtime)

    def test_exact_shared_entry_reaches_escalations_without_a_scheduling_overlay(self):
        owner = server.resolve_source(next(row['source'] for row in server.load_registry()
                                           if row['id'] == 'xa-quick-slack'))
        query = '+1 202-555-0149, 123 Example Lane. Showami rescheduled; escalate to Example Team.'
        shared = str(Path.home() / '.codex/skills/opshub-context/SKILL.md')
        with patch.object(server, 'lookup_runtime_sources', return_value={shared:{}}), \
                patch.object(server, 'run_project', return_value={
                'status':'finished', 'result':FOUND}) as run:
            server.run_owned_project(query, server.workflow_workspace('xa-quick-slack'), owner,
                owner_route='xa-quick-slack', project_native=True, attach_source=True)
        self.assertEqual(run.call_args.args[0], query)
        self.assertEqual(run.call_args.args[2], owner)
        self.assertIn(str(Path.home() / '.codex/skills/opshub-context/SKILL.md'),
                      run.call_args.kwargs['native_shared_sources'])
        self.assertNotIn('adapter_context', run.call_args.kwargs)

    def test_reference_edits_invalidate_notes_and_escalations_without_preloading(self):
        with tempfile.TemporaryDirectory() as folder:
            references = [Path(folder) / name for name in
                          ('assessment-schedule.md', 'viewing-schedule.md')]
            for reference in references:
                reference.write_text('Synthetic schedule read version one.\n')
            def sources(*, include_references=False):
                return {str(reference):{'text':reference.read_text()}
                        for reference in references} if include_references else {}
            with patch.object(server, 'lookup_runtime_sources', side_effect=sources), \
                    patch.object(server, 'run_project', side_effect=AssertionError('No model allowed')):
                self.assertEqual(server.lookup_runtime_sources(), {}, 'References stay on demand')
                for reference in references:
                    with self.subTest(reference=reference.name):
                        before = (server.notes_revision(), server.workflow_source_revision('xa-quick-slack'))
                        reference.write_text('Synthetic schedule read version two.\n')
                        after = (server.notes_revision(), server.workflow_source_revision('xa-quick-slack'))
                        for old, new in zip(before, after):
                            self.assertNotEqual(old, new)


if __name__ == '__main__':
    unittest.main()
