"""Source-derived UI data only; no customer state or external services."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from http.client import HTTPConnection
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'scripts')]
from call_wording import bundle, excerpts
from source_catalog import SourceCatalog


SYNTHETIC = '''# SHORTHAND INDEX
| The XA types | Answer lives in |
| appraisal scheduler, appraisal scheduling company | Part 4, "Appraisal scheduler referral" |
# PART 1 — Output discipline
## Not operator wording
> Do not distribute runtime instructions.
# PART 4 — Access
## Appraisal scheduler referral
Keep the scheduler distinct from the appraiser. Do not claim scheduling.

> Have the appraiser call directly.
> If unable, contact the buyer's agent.

Source: Synthetic approved wording.
## Alternatives
Use the matching branch only.

> First branch.

> Second branch.
# PART 9 — Templates
## Example note
Use only when this happened. This is not an action receipt.

```
Property Address:

Reason for Call: Synthetic inquiry.

Customer Concerns: Synthetic concern.

Solution Offered: Recorded only the stated action.

Follow Up Link:
```

Do not infer an additional action.
# PART 10 — Checks
## Not a call example
> Internal runtime checklist.
'''


class CallWordingTests(unittest.TestCase):
    def test_extracts_quotes_and_solutions_with_full_source_scope(self):
        entries = excerpts(SYNTHETIC)
        self.assertEqual(len(entries), 3)
        scheduler, alternatives, example = entries
        self.assertEqual(scheduler['title'], 'Appraisal scheduler referral')
        self.assertEqual(scheduler['wording'], ["Have the appraiser call directly. If unable, contact the buyer's agent."])
        self.assertEqual(scheduler['aliases'], ['appraisal scheduler', 'appraisal scheduling company'])
        self.assertIn('Do not claim scheduling.', scheduler['context'])
        self.assertIn('Source: Synthetic approved wording.', scheduler['context'])
        self.assertEqual(alternatives['wording'], ['First branch.', 'Second branch.'])
        self.assertIn('Use the matching branch only.', alternatives['context'])
        self.assertEqual(example['wording'], ['Recorded only the stated action.'])
        self.assertIn('Use only when this happened.', example['context'])
        self.assertIn('Do not infer an additional action.', example['context'])
        self.assertNotIn('runtime checklist', json.dumps(entries))
        self.assertNotIn('distribute runtime', json.dumps(entries))

    def test_malformed_non_notes_blocks_are_not_copyable_solutions(self):
        self.assertEqual(excerpts('# PART 9 — Templates\n## Other\n```\nSolution Offered: Not a complete template.\n```'), [])

    def test_owner_mirror_hash_and_registry_are_required_before_bundling(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home, repository = root / 'home', root / 'distribution'
            source = home / 'active/SKILL.md'
            canonical = repository / 'skills/xa-notes/SKILL.md'
            inventory = repository / 'shared/source-inventory.json'
            for path in (source, canonical, inventory):
                path.parent.mkdir(parents=True, exist_ok=True)
            source.write_text(SYNTHETIC); canonical.write_text(SYNTHETIC)
            inventory.write_text(json.dumps({'files':[{'source':'active/SKILL.md',
                'destination':'skills/xa-notes/SKILL.md',
                'sha256':hashlib.sha256(SYNTHETIC.encode()).hexdigest()}]}))
            def catalog():
                return SourceCatalog(repository, home, [{'id':'xa-notes', 'source':str(source)}])
            result = bundle(catalog())
            self.assertEqual(result['source']['path'], 'active/SKILL.md')
            self.assertEqual(source.read_text(), SYNTHETIC, 'Building a reference never edits the owner')
            source.write_text(SYNTHETIC + '\nUnreconciled change.')
            with self.assertRaisesRegex(ValueError, 'Conflicting'):
                bundle(catalog())
            source.write_text(SYNTHETIC)
            data = json.loads(inventory.read_text()); data['files'][0]['sha256'] = 'stale'
            inventory.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, 'hash is stale'):
                bundle(catalog())

    def test_local_display_bundle_matches_registry_selected_owner(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        expected = bundle(SourceCatalog(repository, Path.home(), registry))
        actual = json.loads((ROOT / 'call-wording.json').read_text())
        self.assertEqual(actual, expected, 'Rebuild saved wording after a reviewed owning-source change')
        scheduler = next(entry for entry in actual['entries'] if entry['title'] == 'Appraisal scheduler referral')
        self.assertIn('If the appraiser is unable', scheduler['wording'][0])
        self.assertIn('not completed verification or scheduling', scheduler['context'])
        self.assertTrue(all(len(entry['section_sha256']) == 64 for entry in actual['entries']))

    def test_http_reference_is_read_only_and_fails_closed_on_conflict(self):
        import server
        from test_support import isolate_app_state
        isolate_app_state(self)
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        payload = {'format':1, 'entries':excerpts(SYNTHETIC)}
        with patch.object(server, 'owning_source_catalog', return_value=object()), \
             patch.object(server.call_wording, 'bundle', return_value=payload), \
             patch.object(server, 'run_owned_project', side_effect=AssertionError('No model allowed')):
            connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            connection.request('GET', '/api/call-wording')
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read()), payload)
        with patch.object(server, 'owning_source_catalog', side_effect=ValueError('Conflicting owners')):
            connection.request('GET', '/api/call-wording')
            response = connection.getresponse()
            self.assertEqual(response.status, 409)
            self.assertNotIn('entries', json.loads(response.read()))
        connection.close()

    def test_closing_window_preserves_standard_range_and_scoped_holiday_example(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        current = bundle(SourceCatalog(repository, Path.home(), registry))
        entry = next(item for item in current['entries'] if item['title'] == 'Close of escrow window (coe)')
        self.assertEqual(len(entry['wording']), 2, 'Standard and stated holiday calls need separate choices')
        standard, holiday = entry['wording']
        self.assertIn('21 to 60 days', standard)
        self.assertNotIn('January', standard, 'Do not insert holiday timing into an ordinary call')
        self.assertIn('21 to 60 days', holiday)
        self.assertIn('January 2027', holiday)
        self.assertIn('affected offer', holiday)
        context = ' '.join(entry['context'].lower().split())
        self.assertIn('21 to 120 day baseline', context, 'Keep the separate homebuilder scope')
        self.assertIn('use the holiday example only when the xa stated', context)
        self.assertIn('never add january', context)


if __name__ == '__main__':
    unittest.main()
