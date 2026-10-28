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


if __name__ == "__main__":
    unittest.main()
