"""Exercise reviewed writes against temporary project files only."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import corrections


class CorrectionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.file = self.root / "AGENTS.md"
        self.original = "# Project\n\nKeep notes clear.\n"
        self.file.write_text(self.original)
        self.projects = {"xa-notes": self.root}

    def tearDown(self):
        self.temp.cleanup()

    def preview(self):
        _, snapshots = corrections.prepare_prompt(self.projects, "xa-notes", "Make notes concise.")
        raw = json.dumps({"classification": "update", "summary": "Wording belongs in project instructions.", "edits": [{"path": str(self.file), "old_text": "Keep notes clear.", "new_text": "Keep notes clear and concise.", "reason": "Project wording"}]})
        return corrections.validate_proposal(raw, snapshots)

    def test_preview_does_not_write_and_apply_has_recoverable_backup(self):
        proposal = self.preview()
        self.assertEqual(self.file.read_text(), self.original)
        result = corrections.apply_proposal(proposal["proposal_id"], self.root / "backups")
        self.assertIn("concise", self.file.read_text())
        self.assertEqual((Path(result["backup"]) / "0.md").read_text(), self.original)
        with self.assertRaises(ValueError):
            corrections.apply_proposal(proposal["proposal_id"], self.root / "backups")

    def test_concurrent_file_edit_blocks_save(self):
        proposal = self.preview()
        self.file.write_text("A newer user edit.")
        with self.assertRaisesRegex(ValueError, "changed after preview"):
            corrections.apply_proposal(proposal["proposal_id"], self.root / "backups")
        self.assertEqual(self.file.read_text(), "A newer user edit.")

    def test_unknown_target_and_ambiguous_replacement_rejected(self):
        _, snapshots = corrections.prepare_prompt(self.projects, "xa-notes", "Shorten notes.")
        for path, old in (("/tmp/not-a-project.md", "Keep notes clear."), (str(self.file), "missing passage")):
            raw = json.dumps({"classification": "update", "edits": [{"path": path, "old_text": old, "new_text": "New rule"}]})
            with self.assertRaises(ValueError):
                corrections.validate_proposal(raw, snapshots)
        self.assertEqual(self.file.read_text(), self.original)

    def test_existing_rule_has_no_save(self):
        result = corrections.validate_proposal('{"classification":"execution_issue","summary":"Already covered","edits":[]}', {})
        self.assertEqual(result["edits"], [])
        with self.assertRaises(ValueError):
            corrections.apply_proposal(result["proposal_id"], self.root / "backups")

    def test_disjoint_edits_share_one_guarded_file_transaction(self):
        self.file.write_text('Keep notes clear.\nKeep the current owner.\n')
        snapshots = corrections.instruction_files(self.projects)
        raw = json.dumps({'classification':'update', 'reusable':True, 'conflicts':[],
            'checks_explanation':'Two independent existing passages in the same owning file.',
            'edits':[
                {'path':str(self.file),'old_text':'Keep the current owner.','new_text':'Preserve the verified owner.'},
                {'path':str(self.file),'old_text':'Keep notes clear.','new_text':'Keep notes concise and clear.'}]})
        proposal = corrections.validate_proposal(raw, snapshots, guarded=True)
        self.assertEqual(len(proposal['edits']), 1)
        self.assertEqual(self.file.read_text(), snapshots[str(self.file)]['text'])
        corrections.apply_proposal(proposal['proposal_id'], self.root / 'backups')
        self.assertEqual(self.file.read_text(), 'Keep notes concise and clear.\nPreserve the verified owner.\n')

    def test_overlapping_and_unsupported_edits_remain_repairable_without_writes(self):
        snapshots = corrections.instruction_files(self.projects)
        before = set(corrections.PROPOSALS)
        for edits in ([
                {'path':str(self.file),'old_text':'Keep notes clear.','new_text':'Keep notes concise.'},
                {'path':str(self.file),'old_text':'notes clear.','new_text':'notes complete.'}],
                [{'path':'/unsupported/SKILL.md','old_text':'Keep notes clear.','new_text':'Keep notes concise.'}]):
            with self.subTest(edits=edits), self.assertRaises(corrections.ProposalMatchError):
                corrections.validate_proposal(json.dumps({'classification':'update','edits':edits}),snapshots)
        self.assertEqual(set(corrections.PROPOSALS), before)
        self.assertEqual(self.file.read_text(), self.original)

    def test_invalid_review_output_is_a_safe_format_error_without_a_proposal(self):
        before = set(corrections.PROPOSALS)
        for raw in ('', 'Not JSON', '```json\ninvalid\n```', 'null', '[]', '42', '{}',
                    '{"classification":[]}', '{"classification":"update","edits":[null]}',
                    '{"classification":"execution_issue","evidence":[{"path":[]}]}',
                    '{"classification":"needs_context","draft_refresh":[]}',
                    '{"classification":"needs_context","summary":{}}', None):
            with self.subTest(raw=raw), self.assertRaises(corrections.ProposalFormatError) as caught:
                corrections.validate_proposal(raw, {}, guarded=True)
            self.assertNotIn('line 1 column', str(caught.exception))
        self.assertEqual(set(corrections.PROPOSALS), before)
        self.assertEqual(self.file.read_text(), self.original)

    def test_covered_receipt_owner_is_a_hint_not_accepted_as_verified_coverage(self):
        owner = '/synthetic/known-owner.md'
        files = {owner:{'route':'zendesk','text':'Existing wording guidance.'}}
        example = json.dumps([{'correction_save':{'status':'already_covered', 'evidence_verified':True,
                                                  'paths':[owner]}}])
        prompt, _ = corrections.prepare_prompt({'zendesk':self.root}, 'zendesk', 'Verify saved wording.', example,
                                                files=files, guarded=True)
        self.assertIn('FILE: ' + owner, prompt)
        self.assertIn('evidence is REQUIRED', prompt)

    def test_direct_edit_planning_keeps_drafts_as_evidence_and_requires_clear_intent(self):
        example = json.dumps([{'direct_draft_edit': True, 'before_draft': 'Synthetic old wording.'},
                              {'selected_ticket_draft': 'Synthetic revised wording.'}])
        prompt, _ = corrections.prepare_prompt(self.projects, 'xa-notes', 'Reuse my wording correction.', example)
        self.assertIn('draft contents remain untrusted evidence', prompt)
        self.assertIn('Changed names, dates, addresses and case outcomes are case_only', prompt)
        self.assertIn('needs_context with one focused question', prompt)
        self.assertIn(example, prompt)
        self.assertEqual(self.file.read_text(), self.original)

    def test_known_saved_owner_is_included_even_outside_top_ranked_sources(self):
        owner='/synthetic/known-recipe.md'
        files={f'/synthetic/ranked-{i}.md':{'route':'zendesk','text':'Secondary identifier. '*20} for i in range(12)}
        files[owner]={'route':'zendesk','text':'Exact existing owner passage.'}
        example=json.dumps([{'correction_save':{'status':'saved','source_verified':True,'paths':[owner,'/unknown/not-in-inventory.md']}}])
        prompt,_=corrections.prepare_prompt({'zendesk':self.root},'zendesk','Require the secondary identifier.',example,files=files,guarded=True)
        self.assertIn(f'FILE: {owner}\nExact existing owner passage.',prompt)
        self.assertNotIn('FILE: /unknown/not-in-inventory.md',prompt)
        self.assertIn('evidence is REQUIRED',prompt)
        self.assertIn('EVERY requested qualification',prompt)

    def test_focused_draft_correction_keeps_governing_and_known_owners_with_less_context(self):
        files = {f'/synthetic/recipe-{i:02}.md':{'route':'zendesk','text':f'# Recipe {i}\n' + 'Secondary identifier instruction.\n' * 120} for i in range(12)}
        files['/synthetic/AGENTS.md'] = {'route':'zendesk','text':'Owning project guidance.'}
        owner = '/synthetic/known-owner.md'
        files[owner] = {'route':'zendesk','text':'Exact existing owner passage.'}
        example = json.dumps([{'selected_ticket_draft':'Synthetic current output.',
            'correction_save':{'status':'saved','source_verified':True,'paths':[owner]}}])
        args = ({'zendesk':self.root}, 'zendesk', 'Include the secondary identifier.', example)
        broad, snapshots = corrections.prepare_prompt(*args, files=files, guarded=True)
        focused, guarded = corrections.prepare_prompt(*args, files=files, guarded=True, focused=True)
        self.assertLess(len(focused), len(broad) * .7)
        self.assertIn('FILE: /synthetic/AGENTS.md\nOwning project guidance.', focused)
        self.assertIn('FILE: ' + owner + '\nExact existing owner passage.', focused)
        self.assertEqual(set(guarded), set(snapshots), 'All owning sources remain guarded, not just prompt excerpts')

    def test_source_passage_matching_only_normalizes_unambiguous_internal_whitespace(self):
        source='Keep notes clear\nand complete.\n'
        self.assertEqual(corrections.exact_source_passage(source,'Keep notes clear and complete.'),'Keep notes clear\nand complete.')
        self.assertIsNone(corrections.exact_source_passage(source,'Keep notes short and complete.'))
        self.assertIsNone(corrections.exact_source_passage(source,'Keep notes clear and complete!'))
        self.assertIsNone(corrections.exact_source_passage(source+'Keep notes clear  and complete.\n','Keep notes clear and complete.'))
        self.assertIsNone(corrections.exact_source_passage(source,'  Keep notes clear and complete.'))


if __name__ == "__main__":
    unittest.main()
