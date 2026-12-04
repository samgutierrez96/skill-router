"""Execute the owning source reader on synthetic/installed text; no model/network."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shlex
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = json.loads((ROOT / 'registry.json').read_text())['skills']
SOURCE = Path(next(row['source'] for row in REGISTRY if row['id'] == 'zendesk'))
READER = SOURCE.parent / 'scripts/read_playbook.py'
spec = importlib.util.spec_from_file_location('owned_playbook_reader', READER)
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class PlaybookReaderTests(unittest.TestCase):
    def test_exact_sections_keep_nested_conditions_and_exclude_siblings(self):
        text = '# Book\n## Required\nRule.\n### Exception\nKeep it.\n## Other\nUnrelated.\n'
        result = reader.packet(text, ['Required'])
        self.assertTrue(result['complete'])
        self.assertEqual(result['text'], '## Required\nRule.\n### Exception\nKeep it.\n')
        self.assertNotIn('Unrelated', result['text'])

    def test_named_recipe_keeps_governing_preamble_and_every_nested_condition(self):
        text = '## Recipes\nRequired scope.\n- **First.**\nNo.\n- **Requested\nentry.**\nYes.\n  - Nested exception.\n- **Third.**\nNo.\n'
        result = reader.packet(text, ['Recipes'], entry='Requested entry')
        self.assertEqual(result['text'], '## Recipes\nRequired scope.\n- **Requested\nentry.**\nYes.\n  - Nested exception.\n')

    def test_all_pages_reassemble_exact_material_with_one_combined_budget(self):
        text = '## First\n' + 'Required first rule.\n' * 500 + '## Second\n' + 'Required second rule.\n' * 500
        parts, kwargs = [], {}
        while True:
            result = reader.packet(text, ['First', 'Second'], **kwargs)
            parts.append(result['text'])
            self.assertLessEqual(len(result['text']), 4000)
            self.assertLessEqual(len(result['text'].splitlines()), 200)
            self.assertLess(len(json.dumps(result)), 8000)
            if result['complete']:
                self.assertIsNone(result['next_offset'])
                break
            args = shlex.split(result['continue_with'])
            kwargs = {'offset':int(args[args.index('--offset') + 1]),
                      'revision':args[args.index('--revision') + 1]}
        self.assertEqual(''.join(parts), reader.select(text, ['First', 'Second']))
        self.assertGreater(len(parts), 1)

    def test_missing_ambiguous_or_changed_sources_fail_without_partial_success(self):
        for text, names in [('## Present\nRule.', ['Absent']),
                            ('## Same\nFirst.\n## Same\nSecond.', ['Same'])]:
            with self.assertRaises(ValueError):
                reader.packet(text, names)
        with self.assertRaises(ValueError):
            reader.packet('## Same\nChanged.', ['Same'], offset=1, revision='old')
        with self.assertRaises(ValueError):
            reader.packet('## Same\nRule.', ['Same'], offset=1)
        for limit in (0, 6001, True):
            with self.assertRaises(ValueError):
                reader.packet('## Same\nRule.', ['Same'], limit=limit)

    def test_long_lines_and_short_line_floods_stay_bounded(self):
        for text in ('## Required\n' + 'x' * 10000, '## Required\n' + 'x\n' * 10000,
                     '## Required\n' + 'x\n' * 199 + 'last line without newline'):
            page = reader.packet(text, ['Required'])
            self.assertFalse(page['complete'])
            self.assertLessEqual(len(page['text']), 4000)
            self.assertLessEqual(len(page['text'].splitlines()), 200)

    def test_installed_playbook_returns_exact_requested_source_not_an_approximation(self):
        text = SOURCE.read_text()
        page = reader.packet(text, ['Public listings'])
        self.assertEqual(page['source_sha256'], hashlib.sha256(text.encode()).hexdigest())
        chunks = [page['text']]
        while not page['complete']:
            page = reader.packet(text, ['Public listings'], offset=page['next_offset'], revision=page['source_sha256'])
            chunks.append(page['text'])
        section = ''.join(chunks)
        self.assertEqual(section, reader.select(text, ['Public listings']))
        self.assertNotIn('## Timing answers', section)
        self.assertLess(len(section), len(text) // 10)

    def test_recipe_collections_cannot_be_paged_as_if_they_were_one_required_rule(self):
        text = SOURCE.read_text()
        for collection in ('Per-type recipes', 'Fast recipe index'):
            with self.assertRaisesRegex(ValueError, 'recipe collection'):
                reader.packet(text, [collection])
        result = reader.packet(text, ['Policy and product questions'])
        self.assertTrue(result['complete'], 'Generic policy routing must not require a collection page walk')
        self.assertLess(len(result['text']), 1500)
        self.assertNotIn('continue_with', result)

    def test_collection_rejection_does_not_disable_a_needed_specific_entry(self):
        text = '## Per-type recipes\nGoverning rule.\n- **Required**\nKeep.\n  - Exception.\n- **Other**\nSkip.'
        page = reader.packet(text, ['Per-type recipes'], entry='Required')
        self.assertEqual(page['text'], '## Per-type recipes\nGoverning rule.\n- **Required**\nKeep.\n  - Exception.\n')

    def test_cli_reports_required_continuation_and_unavailable_source(self):
        output = io.StringIO()
        with patch.object(reader, 'PLAYBOOK', SOURCE), contextlib.redirect_stdout(output):
            self.assertEqual(reader.main(['--section', 'Public listings', '--limit', '1000']), 0)
        self.assertFalse(json.loads(output.getvalue())['complete'])
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.assertEqual(reader.main(['--section', 'Not a real section']), 1)
        self.assertIn('error', json.loads(output.getvalue()))

    def test_runtime_and_canonical_code_and_hash_agree(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY',
                                         ROOT.parent.parent / 'agent-skills')).resolve()
        inventory = json.loads((repository / 'shared/source-inventory.json').read_text())
        rows = [row for row in inventory['files'] if row['destination'] == 'skills/zendesk-record-retrieval/scripts/read_playbook.py']
        self.assertEqual(len(rows), 1)
        canonical = repository / rows[0]['destination']
        self.assertEqual(READER.read_bytes(), canonical.read_bytes())
        self.assertEqual(hashlib.sha256(canonical.read_bytes()).hexdigest(), rows[0]['sha256'])


if __name__ == '__main__':
    unittest.main()
