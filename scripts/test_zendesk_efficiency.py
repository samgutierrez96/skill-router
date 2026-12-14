"""Provider-free checks for the shared Zendesk source and on-demand guide graph.

These verify loading, ownership and revision invalidation, not model judgment,
live latency, token billing or customer-action outcomes. Run via safe_checks.py.
"""
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import server
from test_support import isolate_app_state


class ZendeskEfficiencyTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.item = next(row for row in server.load_registry() if row['id'] == 'zendesk')
        self.source = server.resolve_source(self.item['source'])
        self.package = self.source.parent
        self.project = server.workflow_workspace('zendesk')
        self.references = [self.package / 'ROUTING-DETAILS.md',
            self.package / 'recipes/offer-status.md',
            *(self.package / 'guides').glob('*.md'),
            *(self.package / 'recipes' / name for name in (
                'privacy-initial.md', 'privacy-follow-up.md', 'property-removal.md',
                'tenant-occupancy.md', 'document-follow-up.md'))]

    def test_native_workspace_and_all_new_references_have_verified_owners(self):
        self.assertEqual(self.project, self.source.parents[2])
        owned = server.owning_source_catalog().snapshot('zendesk')
        for path in self.references:
            with self.subTest(path=path):
                self.assertIn(str(path), owned)
                self.assertEqual(owned[str(path)]['text'], path.read_text())

    def test_specialist_bodies_remain_on_demand_not_in_initial_handoff(self):
        skill = server.read_skill(self.item)
        handoff = server.build_handoff(skill, 'Review a synthetic ticket. Draft only.', [])
        for path in (self.project / 'AGENTS.md', self.package / 'FAST-INDEX.md'):
            self.assertIn(path.read_text(), handoff)
        for path in self.references:
            self.assertNotIn(path.read_text(), handoff)

    def test_every_new_reference_is_reachable_from_the_runtime_entry(self):
        pending = [self.project / 'AGENTS.md', self.package / 'FAST-INDEX.md']
        visited = set()
        while pending:
            path = pending.pop().resolve()
            if path in visited:
                continue
            visited.add(path)
            for target in re.findall(r'\]\(([^)#]+\.md)(?:#[^)]*)?\)', path.read_text()):
                if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', target):
                    continue
                linked = (path.parent / target).resolve()
                self.assertTrue(linked.is_relative_to(self.project), str(linked))
                self.assertTrue(linked.is_file(), str(linked))
                pending.append(linked)
        self.assertTrue(set(self.references) <= visited)

    def test_guide_only_changes_invalidate_router_and_native_revisions(self):
        before = server.workflow_source_revision('zendesk')
        native_before = codex_runner.project_revision(self.project, self.source)
        original = Path.read_text
        for target in self.references:
            def changed(path, *args, **kwargs):
                text = original(path, *args, **kwargs)
                return text + '\nSynthetic revision only.\n' if path == target else text
            with self.subTest(path=target), patch.object(Path, 'read_text', changed):
                self.assertNotEqual(before, server.workflow_source_revision('zendesk'))
                self.assertNotEqual(native_before, codex_runner.project_revision(self.project, self.source))

    def test_stage_owner_changes_refresh_retained_context_without_a_live_turn(self):
        # This is source-delivery/revision coverage, not a generated-model or
        # property-stage acceptance test. No ticket or workflow is continued.
        before = server.workflow_source_revision('zendesk')
        native_before = codex_runner.project_revision(self.project, self.source)
        original = Path.read_text
        owned = server.owning_source_catalog().snapshot('zendesk')
        for target in (self.project / 'AGENTS.md', self.package / 'FAST-INDEX.md', self.source):
            self.assertEqual(owned[str(target)]['text'], original(target))
            def changed(path, *args, **kwargs):
                text = original(path, *args, **kwargs)
                return text + '\nSynthetic stage correction revision.\n' if path == target else text
            with self.subTest(path=target), patch.object(Path, 'read_text', changed):
                self.assertNotEqual(before, server.workflow_source_revision('zendesk'))
                self.assertNotEqual(native_before, codex_runner.project_revision(self.project, self.source))

    def test_notice_shortcut_is_delivered_in_the_existing_entry_not_a_new_read(self):
        # Source delivery only, not a claim about generated-model routing/latency.
        entry = (self.package / 'FAST-INDEX.md').read_text()
        route = entry.split('## Automated notice only\n', 1)[1].split('\n## ', 1)[0]
        self.assertLessEqual(len(route), 2200)
        self.assertNotRegex(route, r'\]\([^)]*\.md')
        self.assertLess(entry.index('## Automated notice only'), entry.index('## Always-required gates'))
        skill = server.read_skill(self.item)
        handoff = server.build_handoff(skill, 'Review a synthetic automated notice. Draft only.', [])
        self.assertIn(route, handoff)
        self.assertNotIn(self.source.read_text(), handoff)

    def test_fast_index_changes_invalidate_both_native_and_router_revisions(self):
        before = server.workflow_source_revision('zendesk')
        native_before = codex_runner.project_revision(self.project, self.source)
        target = self.package / 'FAST-INDEX.md'
        original = Path.read_text
        def changed(path, *args, **kwargs):
            text = original(path, *args, **kwargs)
            return text + '\nSynthetic notice-only revision.\n' if path == target else text
        with patch.object(Path, 'read_text', changed):
            self.assertNotEqual(before, server.workflow_source_revision('zendesk'))
            self.assertNotEqual(native_before, codex_runner.project_revision(self.project, self.source))

    def test_routine_offer_card_fits_one_complete_read_and_keeps_exception_targets(self):
        # Source-delivery checks only: this does not prove generated-model
        # routing, live latency, policy freshness or a customer-action outcome.
        card = self.package / 'recipes/offer-status.md'
        text = card.read_text()
        self.assertLessEqual(len(text), 12000)
        self.assertLessEqual(len(text.splitlines()), 200)
        sections = set(re.findall(r'^#{1,6} (.+?)\s*$', self.source.read_text(), re.M))
        targets = re.findall(r'\]\(\.\./SKILL\.md#([^)]*)\)', text)
        slug = lambda heading: re.sub(r'[^\w\s-]', '', heading.lower()).replace(' ', '-')
        self.assertGreaterEqual(len(targets), 4)
        for target in targets:
            self.assertIn(target, {slug(heading) for heading in sections})


if __name__ == '__main__':
    unittest.main()
