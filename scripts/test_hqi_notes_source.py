"""Source/transport integration only: no model, live report, note or browser."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import server
from notes_chat import NotesChat
from source_catalog import SourceCatalog
from test_support import isolate_app_state


ROOT = Path(__file__).resolve().parents[1]


class HqiNotesSourceTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.registry = server.load_registry()
        self.owner = server.resolve_source(next(row['source'] for row in self.registry
                                                if row['id'] == 'xa-notes'))
        self.project = self.owner.parents[2]
        self.cases = {case['id']: case for case in json.loads(
            (self.project / 'tests/hqi_cases.json').read_text())}

    def test_on_demand_reference_is_part_of_the_existing_verified_owner(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY',
                                         ROOT.parent.parent / 'agent-skills')).resolve()
        sources = SourceCatalog(repository, Path.home(), self.registry).snapshot('xa-notes')
        reference = self.owner.parent / 'reference/hqi-report-and-note.md'
        self.assertIn(str(self.owner), sources)
        self.assertIn(str(reference), sources)
        self.assertIn('reference/hqi-report-and-note.md', sources[str(self.owner)]['text'])
        self.assertEqual(sources[str(reference)]['canonical_path'],
                         str(repository / 'skills/xa-notes/reference/hqi-report-and-note.md'))

    def test_hqi_command_reaches_native_call_notes_without_an_app_rule_overlay(self):
        query = 'Agent access call at 123 Example Ln. File the HQI report and post it.'
        self.assertEqual(server.search(query)[0]['id'], 'xa-notes')
        with patch.object(server, 'run_owned_project', return_value={
                'status': 'finished', 'result': self.cases['hqi-create-then-post']['expected']}) as run:
            server.execute_with_codex(query, 'xa-notes', query=query)
        self.assertEqual(run.call_args.args[0], query)
        self.assertEqual(run.call_args.args[2], self.owner)
        self.assertNotIn('adapter_context', run.call_args.kwargs)

    def test_on_demand_report_changes_invalidate_notes_context_without_running_it(self):
        with tempfile.TemporaryDirectory() as directory:
            project = Path(directory)
            source = project / 'skills/xa-notes/SKILL.md'
            reference = source.parent / 'reference/hqi-report-and-note.md'
            reference.parent.mkdir(parents=True)
            source.write_text('Synthetic owning skill.\n')
            reference.write_text('Synthetic report procedure version one.\n')
            merge = project / 'merge.md'
            merge.write_text('Synthetic identity guidance.\n')
            registry = [{'id': 'xa-notes', 'source': str(source)},
                        {'id': 'xa-admin-account-merge', 'source': str(merge)}]
            with patch.object(server, 'workflow_workspace', return_value=project), \
                    patch.object(server, 'load_registry', return_value=registry), \
                    patch.object(server, 'browser_runtime_sources', return_value={}), \
                    patch.object(server.app_server, 'config_revision', return_value='fixture-config'), \
                    patch.object(server, 'run_project', side_effect=AssertionError('No model allowed')):
                before = server.notes_revision()
                reference.write_text('Synthetic report procedure version two.\n')
                self.assertNotEqual(before, server.notes_revision())

    def test_pending_report_note_stays_on_original_caller_and_duplicate_request_is_not_run(self):
        with tempfile.TemporaryDirectory() as directory:
            chat = NotesChat(Path(directory) / 'notes.json')
            chat.prepare('synthetic-revision', lambda thread: {
                'status': 'finished', 'result': 'Ready when you are.', 'thread_id': 'original-thread'})
            calls = []

            def runner(query, thread, action, post, call_id):
                calls.append((query, thread, call_id, post))
                pending = len(calls) == 1
                return {'status': 'partial' if pending else 'finished', 'thread_id': thread,
                        'result': self.cases['hqi-report-success-note-failure' if pending
                                             else 'hqi-note-only-recovery']['expected']}

            def submit(query, request, action, post):
                return chat.execute(query, 'synthetic-revision', runner,
                    chat_id=chat.state['id'], call_id=chat.state.get('call_id'),
                    action=action, request_id=request, post_requested=post)

            first = submit('File the HQI report and post it.', 'original-request', 'new_call', True)
            self.assertTrue(first['notes_chat']['attention'])
            call_id = chat.state['call_id']
            duplicate = submit('File the HQI report and post it.', 'original-request', 'new_call', True)
            self.assertEqual(len(calls), 1, 'A duplicate submission must not dispatch a second turn')
            self.assertEqual(duplicate['status'], 'error')
            submit('The note connector works now. Post it.', 'note-recovery', 'follow_up', None)
            self.assertEqual(len(calls), 2)
            self.assertEqual(calls[1], ('The note connector works now. Post it.',
                                        'original-thread', call_id, True))


if __name__ == '__main__':
    unittest.main()
