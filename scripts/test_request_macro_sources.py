"""Read-only checks of source-derived wording, not a historical-policy importer."""
import json
import hashlib
import os
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source_catalog import SourceCatalog


class MacroSourceTests(unittest.TestCase):
    def test_posting_contact_check_sources_remain_inventory_owned(self):
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        catalog = SourceCatalog(repository, Path.home(), registry)
        # Router verifies ownership, not a second hard-coded business-rule copy.
        # Hidden-contact discovery and prechecked-snapshot reuse are exercised by
        # the owning merge package's isolated contact_cleanup browser regression.
        for route in ('xa-notes', 'xa-quick-slack', 'xa-admin-account-merge'):
            with self.subTest(route=route):
                owner = Path(next(row['source'] for row in registry
                                  if row['id'] == route)).expanduser().resolve()
                self.assertIn(str(owner), catalog.snapshot(route))
        for relative in ('contact_cleanup.js', 'contact_editor_probe.js',
                         'test_contact_cleanup_browser.mjs'):
            destination = 'skills/xa-admin-account-merge/scripts/' + relative
            records = [row for row in catalog.inventory['files']
                       if row['destination'] == destination]
            self.assertEqual(len(records), 1)
            record = records[0]
            canonical = (repository / destination).read_bytes()
            self.assertEqual(canonical, (Path.home() / record['source']).read_bytes())
            self.assertEqual(hashlib.sha256(canonical).hexdigest(), record['sha256'])

    def test_verification_sentences_match_registered_notes_owner(self):
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        owner = Path(next(row['source'] for row in registry if row['id'] == 'xa-notes')).expanduser().resolve()
        snapshot = SourceCatalog(repository, Path.home(), registry).snapshot('xa-notes')
        self.assertIn(str(owner), snapshot, 'Unknown/divergent ownership must not validate wording')
        notes = snapshot[str(owner)]['text']
        macros = (ROOT / 'request-macros.js').read_text()
        for macro_id, caller in [
            ('buyer-verified-scheduled', 'Buyer'),
            ('agent-verified-scheduled', 'Agent (viewing)'),
            ('appraiser-verified-scheduled', 'Appraiser'),
            ('inspector-verified-scheduled', 'Inspector'),
        ]:
            with self.subTest(macro=macro_id):
                row = re.search(r"\['" + re.escape(macro_id) + r"','[^']*','[^']*','([^']*)'", macros)
                self.assertIsNotNone(row, 'The reviewed solution row must remain identifiable')
                source = re.search(r'^\| ' + re.escape(caller) + r' \| (.+?) \|$', notes, re.M)
                self.assertIsNotNone(source, 'The owning-source table changed; review this macro')
                self.assertEqual(row[1], source[1], 'Source-derived wording drifted; reconcile before use')

    def test_history_is_not_a_runtime_policy_or_customer_data_dependency(self):
        macros = (ROOT / 'request-macros.js').read_text()
        self.assertNotIn('chat-history.json', macros)
        self.assertNotIn('xa-brain.md', macros)
        self.assertNotIn('xa_snippets.csv', macros)
        self.assertNotRegex(macros, r'\b(?:3 to 5|4 to 6|14 to 120|21 to 60)\b')
        self.assertNotIn('executive.experience@', macros)
        self.assertNotIn('homes@', macros)

    def test_common_note_components_stay_with_the_registered_owner(self):
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        owner = Path(next(row['source'] for row in registry if row['id'] == 'xa-notes')).expanduser().resolve()
        snapshot = SourceCatalog(repository, Path.home(), registry).snapshot('xa-notes')
        text = ' '.join(snapshot[str(owner)]['text'].lower().split())
        for component in (
            'agent called to view listing, verified info',
            'next steps to complete the assessment',
            'explained how opendoor works',
            'received the listing agreement from the agent, added them to the property',
            'already had a scheduled appointment',
            'code does not open the door',
            'seller called to check on the status of their offer',
        ):
            with self.subTest(component=component):
                self.assertIn(component, text, 'Review the current owner before preserving a historical phrase')

    def test_recognition_is_local_reviewed_patterns_not_a_history_or_policy_importer(self):
        recognition = (ROOT / 'call-recognition.js').read_text()
        for forbidden in ('fetch(', 'XMLHttpRequest', 'localStorage', 'sessionStorage',
                          'chat-history.json', '.runtime/', 'xa-brain.md', 'xa_snippets.csv',
                          'https://', 'http://', 'CreateCustomerNote', 'MergeCustomers'):
            with self.subTest(dependency=forbidden):
                self.assertNotIn(forbidden, recognition)
        page = (ROOT / 'index.html').read_text()
        self.assertLess(page.index('src="/call-recognition.js"'), page.index('src="/request-macros.js"'))

    def test_escalation_wording_has_verified_owning_source_evidence(self):
        registry = json.loads((ROOT / 'registry.json').read_text())['skills']
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
        route = 'xa-quick-slack'
        owner = Path(next(row['source'] for row in registry if row['id'] == route)).expanduser().resolve()
        # This verifies active sources, canonical distribution copies and their
        # inventory hashes before any source excerpt is accepted as evidence.
        snapshot = SourceCatalog(repository, Path.home(), registry).snapshot(route)
        self.assertIn(str(owner), snapshot)
        maintainers = [value for value in snapshot.values()
                       if value['record'].get('owner') == route and not value.get('canonical_path')]
        self.assertEqual(len(maintainers), 1, 'Missing/ambiguous inventoried maintainer ownership')
        sources = {'registered-runtime': snapshot[str(owner)]['text'],
                   'inventoried-local-maintainer': maintainers[0]['text']}
        evidence = json.loads((ROOT / 'escalation-macro-evidence.json').read_text())
        self.assertEqual(evidence['route'], route)
        self.assertEqual(evidence['version'], 1)
        sections = {row['id']: row for row in evidence['sections']}
        self.assertEqual(len(sections), len(evidence['sections']))
        for key, section in sections.items():
            with self.subTest(evidence=key):
                heading = section['heading']
                level = len(heading) - len(heading.lstrip('#'))
                excerpt = re.search(r'^' + re.escape(heading) + r'\n(.*?)(?=^#{1,' + str(level) + r'} |\Z)',
                                    sources[section['source_role']], re.M | re.S)
                self.assertIsNotNone(excerpt, 'The owning section moved; review rather than guessing')
                digest = hashlib.sha256(' '.join(excerpt[0].split()).encode()).hexdigest()
                self.assertEqual(digest, section['sha256'], 'The source section changed; re-review macro validity')
        covered = {row['id']: row for row in evidence['macros']}
        self.assertEqual(len(covered), len(evidence['macros']))
        macros = (ROOT / 'request-macros.js').read_text()
        recognition = (ROOT / 'call-recognition.js').read_text()
        for macro_id, row in covered.items():
            with self.subTest(macro=macro_id):
                self.assertRegex(macros, r"\['" + re.escape(macro_id) + r"','")
                self.assertTrue(row['evidence'])
                self.assertTrue(set(row['evidence']).issubset(sections))
                reason = re.search(r"^\s*'" + re.escape(macro_id) + r"':'([^']*)'", macros, re.M)
                solution = re.search(r"\['" + re.escape(macro_id) + r"','[^']*','[^']*','([^']*)'", macros)
                wording = reason[1] if reason else solution[1] if solution else None
                self.assertIsNotNone(wording, 'The reviewed output wording must remain identifiable')
                self.assertEqual(hashlib.sha256(wording.encode()).hexdigest(), row['wording_sha256'],
                                 'The macro wording changed; review against its owning evidence')
        for macro_id in re.findall(r"\{id:'[^']+',macroId:'([^']+)',scope:'escalation'", recognition):
            self.assertIn(macro_id, covered, 'Every escalation recognition target needs owning-source evidence')
        for macro_id in ('late-checkout', 'vendor-payment', 'property-boundary', 'wire-funds',
                         'propane-postclose', 'opshub-problem', 'escalation-status',
                         'escalation-requested', 'escalation-drafted', 'escalation-sent', 'thread-updated'):
            self.assertIn(macro_id, covered)


if __name__ == '__main__':
    unittest.main()
