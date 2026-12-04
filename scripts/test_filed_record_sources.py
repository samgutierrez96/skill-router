"""Isolated ownership/freshness contracts; no model, browser or live connectors."""
import json
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state


class FiledRecordSourceTests(unittest.TestCase):
    def setUp(self):
        self.lookup = server.lookup_runtime_sources
        isolate_app_state(self)
        self.catalog = server.owning_source_catalog()
        self.reference = str(Path.home() / '.codex/skills/opshub-context/references/filed-record-links.md')
        self.owner = server.resolve_source(next(row['source'] for row in server.load_registry()
                                               if row['id'] == 'xa-notes'))
        self.project = self.owner.parents[2]

    def test_shared_reference_is_registered_and_versioned_without_eager_attachment(self):
        shared = self.catalog.runtime_snapshot('opshub-context')
        self.assertIn(self.reference, shared)
        self.assertEqual(shared[self.reference]['record']['destination'],
                         'skills/opshub-context/references/filed-record-links.md')
        self.assertNotIn(self.reference, self.lookup())
        self.assertIn(self.reference, self.lookup(include_references=True))

    def test_all_filed_record_consumers_route_to_the_registered_shared_procedure(self):
        for route in ('xa-notes', 'xa-quick-slack', 'zendesk'):
            owner = server.resolve_source(next(row['source'] for row in server.load_registry()
                                               if row['id'] == route))
            with self.subTest(route=route):
                self.assertIn('opshub-context/references/filed-record-links.md', owner.read_text())
        notes = self.catalog.snapshot('xa-notes')
        cases = str(self.project / 'tests/filed_record_cases.json')
        self.assertIn(cases, notes)
        self.assertEqual(notes[cases]['record']['destination'],
                         'adapters/codex/xa-notes/tests/filed_record_cases.json')

    def test_shared_reference_edit_invalidates_next_authorized_request_for_all_consumers(self):
        shared = self.lookup(include_references=True)
        changed = {name: {**row, 'text': row['text'] + '\nSynthetic revised read procedure.\n'}
                   if name == self.reference else row for name, row in shared.items()}
        # Unrelated browser and completion dependencies are not the subject here.
        # No saved conversation is opened, changed, dispatched or continued.
        with patch.object(server, 'browser_runtime_sources', return_value={}), \
                patch.object(server, 'owning_source_catalog') as catalog, \
                patch.object(server.app_server, 'config_revision', return_value='synthetic-config'):
            catalog.return_value.completion_snapshot.return_value = {}
            for route in ('xa-notes', 'xa-quick-slack', 'zendesk'):
                revision = server.notes_revision if route == 'xa-notes' else lambda: server.workflow_source_revision(route)
                with self.subTest(route=route), \
                        patch.object(server, 'lookup_runtime_sources', return_value=shared):
                    before = revision()
                with patch.object(server, 'lookup_runtime_sources', return_value=changed):
                    self.assertNotEqual(before, revision())

    def test_synthetic_acceptance_contract_requires_direct_reads_and_preserves_action_scope(self):
        validate = runpy.run_path(str(self.project / 'scripts/validate_xa_notes.py'))['validate_case']
        cases = json.loads((self.project / 'tests/filed_record_cases.json').read_text())
        self.assertEqual(len(cases), len({row['id'] for row in cases}))
        self.assertGreaterEqual(len(cases), 9)
        for case in cases:
            with self.subTest(case=case['id']):
                self.assertTrue(case['context']['synthetic'])
                self.assertEqual(validate(case, case['expected'], case['expected_operations'],
                                          case['expected_tool_trace']), [])
                self.assertTrue(validate(case, case['expected'],
                    [*case['expected_operations'], 'ReportIncident'], case['expected_tool_trace']))
                self.assertTrue(validate(case, case['expected'], case['expected_operations'],
                    ['slack_search_public', *case['expected_tool_trace']]))


if __name__ == '__main__':
    unittest.main()
