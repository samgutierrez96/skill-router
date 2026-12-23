"""Provider-free regression checks for the Zendesk adapter's public output contract."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class ZendeskContractTests(unittest.TestCase):
    valid = "```\nHi Alex,\n\nPlease share your question.\n```\n\n```\nCustomer requested assistance.\n```"

    def test_valid_reply_and_appendix(self):
        for tail in ("", "\n\nAppendix: lookup unavailable.", "\n\n```\nSeparate report\n```"):
            with self.subTest(tail=tail):
                self.assertTrue(server.output_contract_ok("zendesk", self.valid + tail))

    def test_distinguish_labeled_references_from_ticket_numbers(self):
        for reference in ('agent payment #765432', 'Invoice # 7654321', 'MLS #7654321'):
            with self.subTest(reference=reference):
                pair = self.valid.replace('Customer requested assistance.', reference)
                self.assertTrue(server.output_contract_ok('zendesk', pair))
                self.assertFalse(server._zendesk_draft_issue(pair, '5123456'))
        for reference in ('#7654321', 'ticket ID: 7654321', 'Ticket #5123456',
                          'Payment #5123456', 'Payment #765432, see #5123456',
                          'Invoice #765432, ticket number 5123456'):
            with self.subTest(reference=reference):
                pair = self.valid.replace('Customer requested assistance.', reference)
                self.assertIn('ticket number', server._zendesk_draft_issue(pair, '5123456'))

    def test_text_box_labels_normalize_without_changing_draft_contents(self):
        appendix = '\n\nAppendix: preserve this separate report.\n```text\nReport contents.\n```'
        for reply_label, note_label in (('text', 'text'), ('text', ''), ('', 'text'), ('text \t', 'text')):
            for newline in ('\n', '\r\n'):
                with self.subTest(reply=reply_label, note=note_label, newline=repr(newline)):
                    original = self.valid.replace('```\nHi', '```'+reply_label+'\nHi').replace(
                        '```\nCustomer', '```'+note_label+'\nCustomer') + appendix
                    original = original.replace('\n', newline)
                    expected = (self.valid + appendix).replace('\n', newline)
                    fixed = server.sanitize_result('zendesk', 'Synthetic draft only.', original)
                    self.assertEqual(fixed, expected)
                    self.assertTrue(server.output_contract_ok('zendesk', fixed))
                    self.assertEqual(server.sanitize_result('zendesk', 'Synthetic draft only.', fixed), fixed)

    def test_text_boxes_and_leading_summary_normalize_together(self):
        original = 'Evidence summary.\n\n' + self.valid.replace('```\nHi', '```text\nHi').replace(
            '```\nCustomer', '```text\nCustomer')
        expected = self.valid + '\n\nOperator context (moved from preamble):\nEvidence summary.'
        self.assertEqual(server.sanitize_result('zendesk', 'Synthetic draft only.', original), expected)

    def test_text_label_normalization_does_not_rescue_invalid_drafts(self):
        tagged = self.valid.replace('```\nHi', '```text\nHi').replace('```\nCustomer', '```text\nCustomer')
        invalid = [
            tagged.replace('```text\nHi', '```python\nHi'),
            tagged.replace('```text\nCustomer', '```json\nCustomer'),
            '```text\nOnly one section.\n```',
            '```text\nReply.\n```\n\n```text\n \n```',
            tagged.replace('```\n\n```text', '```\nCommentary between boxes\n```text'),
            tagged[:-3],
            tagged + '\n\n```text\nUnclosed report.',
            tagged.replace('Customer requested assistance.', 'Ticket #5123456 requested assistance.'),
        ]
        for original in invalid:
            with self.subTest(original=original):
                fixed = server.sanitize_result('zendesk', 'Synthetic draft only.', original)
                self.assertEqual(fixed, original.strip())
                self.assertFalse(server.output_contract_ok('zendesk', fixed))

    def test_rejects_wrong_box_order_or_shape(self):
        invalid = [
            "Appendix first\n" + self.valid,
            "```\nReply and note together\n```",
            "```\nReply\n```\n\n```\n \n```",
            self.valid.replace("```\n\n```", "```\nCommentary between boxes\n```"),
            self.valid.replace("```\nHi", "```text\nHi"),
            self.valid + "\n\n```\nUnclosed report",
            self.valid.replace("Customer requested assistance.", "Ticket #5102608 requested assistance."),
        ]
        for text in invalid:
            with self.subTest(text=text):
                self.assertFalse(server.output_contract_ok("zendesk", text))

    def test_reads_current_package_and_fails_if_a_rule_file_is_missing(self):
        item = next(x for x in server.load_registry() if x["id"] == "zendesk")
        skill = server.read_skill(item)
        base = Path(skill["source"]).parent
        paths = (base.parent.parent / "AGENTS.md", base / "ENTRY.md", base / "FAST-INDEX.md")
        prompt = server.build_handoff(skill, "ticket 5102608", [])
        for path in paths:
            self.assertIn(path.read_text(), prompt)
        actual_read = Path.read_text

        def missing_entry(path, *args, **kwargs):
            if path == base / "ENTRY.md":
                raise FileNotFoundError("missing entry contract")
            return actual_read(path, *args, **kwargs)

        with patch.object(Path, "read_text", missing_entry):
            with self.assertRaises(FileNotFoundError):
                server.build_handoff(skill, "ticket 5102608", [])

    def test_ticket_merge_recipe_is_indexed_owned_and_versioned(self):
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        skill = server.read_skill(item)
        source = Path(skill['source'])
        recipe = source.parent / 'recipes/ticket-merge.md'
        owned = server.owning_source_catalog().snapshot('zendesk')
        # Snapshot verifies the active source, canonical mirror and inventory hash.
        self.assertIn(str(recipe), owned)
        self.assertEqual(owned[str(recipe)]['text'], recipe.read_text())
        self.assertIn('(recipes/ticket-merge.md)', source.read_text())
        prompt = server.build_handoff(skill, 'Review this synthetic split conversation.', [])
        self.assertIn('(recipes/ticket-merge.md)', prompt)
        self.assertIn('Missing capability → verified manual handoff.', prompt)
        guide = server.owning_source_catalog().operator_guide('zendesk','ticket-merge')
        self.assertTrue(guide['source_verified'])
        self.assertIn('Merge into another ticket',guide['guide'])
        self.assertIn('cannot be undone',guide['guide'])
        self.assertNotIn('## Execute once',guide['guide'])
        from build_operator_guides import bundle
        import json
        self.assertEqual(json.loads((server.ROOT / 'operator-guides.json').read_text()),
                         bundle(server.owning_source_catalog()))

        # Existing native sessions must detect recipe-only changes too, without
        # modifying the owning source or contacting any live service.
        before = server.workflow_source_revision('zendesk')
        actual_read = Path.read_text

        def changed_recipe(path, *args, **kwargs):
            text = actual_read(path, *args, **kwargs)
            return text + '\nSynthetic recipe revision.\n' if path == recipe else text

        with patch.object(Path, 'read_text', changed_recipe):
            self.assertNotEqual(before, server.workflow_source_revision('zendesk'))

    def test_exact_transaction_header_owner_is_loaded_and_revision_tracked(self):
        item = next(row for row in server.load_registry() if row['id'] == 'zendesk')
        skill = server.read_skill(item)
        source = Path(skill['source'])
        rules = source.parent.parent.parent / 'AGENTS.md'
        owned = server.owning_source_catalog().snapshot('zendesk')
        shared = server.owning_source_catalog().runtime_snapshot('opshub-context')
        self.assertIn(str(source), owned)
        self.assertTrue(any(path.endswith('/opshub-context/SKILL.md') for path in shared))
        prompt = server.build_handoff(skill, 'Synthetic exact transaction-stage check.', [])
        self.assertIn(owned[str(rules)]['text'], prompt,
                      'Actual handoff receives the verified output namespace/Accepted owner')
        self.assertIn('Current stage: Sent · Estimated', prompt)
        self.assertIn('Current stage: Accepted', prompt)
        self.assertNotIn('Include an operator appendix only when', prompt)
        self.assertIn('Contact role: ...', prompt,
                      'The actual workflow must emit the role field, not only the renderer accept it')
        self.assertIn('Stage tag scope: flip', prompt)
        # Header display and stage retrieval corrections both invalidate an old
        # context; this check cannot dispatch a model or edit saved conversations.
        before = server.workflow_source_revision('zendesk')
        original = Path.read_text
        for changed in (source, rules, source.parent / 'recipes/current-stage.md',
                        source.parent / 'recipes/offer-status.md'):
            def revised(path, *args, **kwargs):
                text = original(path, *args, **kwargs)
                return text + '\nSynthetic header-owner revision.\n' if path == changed else text
            with self.subTest(owner=changed.name), patch.object(Path, 'read_text', revised):
                self.assertNotEqual(before, server.workflow_source_revision('zendesk'))

    def test_disposition_selection_owner_is_verified_loaded_and_revision_tracked(self):
        item=next(x for x in server.load_registry() if x['id']=='zendesk')
        skill=server.read_skill(item)
        source=Path(skill['source'])
        rules=source.parent.parent.parent/'AGENTS.md'
        owned=server.owning_source_catalog().snapshot('zendesk')
        text=owned[str(rules)]['text']
        selection=text.split('## Disposition selection\n',1)[1].split('\n## ',1)[0]
        handoff=server.build_handoff(skill,'Synthetic acknowledgment-only disposition review.',[])
        self.assertIn(selection,handoff,'The draft-time path receives the actual verified owner')
        self.assertIn('AGENTS.md` → Disposition selection',source.read_text())
        before=server.workflow_source_revision('zendesk')
        original=Path.read_text
        def changed(path,*args,**kwargs):
            value=original(path,*args,**kwargs)
            return value.replace(selection,selection+'\nSynthetic selection revision.\n') if path==rules else value
        with patch.object(Path,'read_text',changed):
            self.assertNotEqual(before,server.workflow_source_revision('zendesk'),
                'Retained sessions must invalidate their old disposition guidance')

    def test_reply_disposition_owner_separates_saved_values_from_current_review_choices(self):
        item=next(x for x in server.load_registry() if x['id']=='zendesk')
        skill=server.read_skill(item)
        source=Path(skill['source'])
        rules=source.parent.parent.parent/'AGENTS.md'
        owned=server.owning_source_catalog().snapshot('zendesk')
        selection=owned[str(rules)]['text'].split('## Disposition selection\n',1)[1].split('\n## ',1)[0]
        self.assertIn('**Reassess after a reply:**',selection)
        self.assertIn('current_values',selection)
        self.assertIn('current_fields',selection)
        self.assertIn('not immutable operator selections',selection)
        self.assertIn('Do not retain Spam/Junk',selection)
        self.assertNotIn('preserve existing nonempty choices',selection)
        self.assertIn(selection,server.build_handoff(skill,'Synthetic reply with new information.',[]))
        self.assertIn('### Reply-driven disposition checks',owned[str(source.with_name('VERIFICATION.md'))]['text'])

    def test_assessment_photo_disposition_separates_sender_role_from_issue(self):
        item=next(x for x in server.load_registry() if x['id']=='zendesk')
        skill=server.read_skill(item)
        source=Path(skill['source'])
        rules=source.parent.parent.parent/'AGENTS.md'
        owned=server.owning_source_catalog().snapshot('zendesk')
        selection=owned[str(rules)]['text'].split('## Disposition selection\n',1)[1].split('\n## ',1)[0]
        photo=selection.split('**Assessment photo submission:**',1)[1].split('**Closing thanks',1)[0]
        for required in ('Zendesk sender', 'disabled Submit button',
                         'Seller → Assessment or Agent → Assessment',
                         'does not by itself make the sender a Seller',
                         'missing role rather than substituting General/Misc/Other',
                         'digital checkout or listing photos'):
            self.assertIn(required,photo)
        self.assertIn(photo,server.build_handoff(skill,'Synthetic photo-submission disposition review.',[]))
        verification=source.with_name('VERIFICATION.md')
        self.assertIn(str(verification),owned)
        self.assertIn('### Assessment-photo disposition checks',owned[str(verification)]['text'])

    def test_rental_scam_disposition_owner_uses_security_branch_for_both_suggestion_paths(self):
        item=next(x for x in server.load_registry() if x['id']=='zendesk')
        skill=server.read_skill(item)
        source=Path(skill['source'])
        rules=source.parent.parent.parent/'AGENTS.md'
        owned=server.owning_source_catalog().snapshot('zendesk')
        selection=owned[str(rules)]['text'].split('## Disposition selection\n',1)[1].split('\n## ',1)[0]
        rental=selection.split('**Rental-scam disposition:**',1)[1].split('\n**',1)[0]
        for required in ('suspected or confirmed rental scam', '`Securitas`',
                         '`Feedback/Issues > Rental Scam`', 'not the sender',
                         'General/Misc/Other', 'not require the requester to be a security employee',
                         '`Feedback/Issues > Rental Scam - Move In`', 'already moved into',
                         'existing tenants or vacancy at closing', 'explicit current-review choices',
                         'missing live option'):
            self.assertIn(required,rental)
        self.assertIn(rental,server.build_handoff(skill,'Synthetic rental-scam disposition review.',[]))
        self.assertIn('### Rental-scam disposition checks',owned[str(source.with_name('VERIFICATION.md'))]['text'])
        before=server.disposition_source_revision()
        original=Path.read_text
        def changed(path,*args,**kwargs):
            value=original(path,*args,**kwargs)
            return value.replace(rental,rental+'\nSynthetic rental-rule revision.\n') if path==rules else value
        with patch.object(Path,'read_text',changed):
            self.assertNotEqual(before,server.disposition_source_revision(),
                'Both stored hints and remembered suggestions must invalidate after an owner correction')

    def test_focused_agent_photo_card_is_owned_linked_and_revision_tracked(self):
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        source = Path(item['source'])
        card = source.parent / 'recipes/agent-assessment-photos.md'
        owned = server.owning_source_catalog().snapshot('zendesk')
        self.assertIn(str(card),owned)
        for path in (source,source.with_name('FAST-INDEX.md'),source.with_name('ROUTING-GATES.md')):
            self.assertIn('agent-assessment-photos.md',path.read_text())
        before = server.workflow_source_revision('zendesk')
        original = Path.read_text
        def changed(path,*args,**kwargs):
            text = original(path,*args,**kwargs)
            return text+'\nSynthetic recipe revision.\n' if path == card else text
        with patch.object(Path,'read_text',changed):
            self.assertNotEqual(before,server.workflow_source_revision('zendesk'))

    def test_seller_scheduling_intake_is_reachable_on_first_and_followup_drafts(self):
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        skill = server.read_skill(item)
        source = Path(skill['source'])
        owned = server.owning_source_catalog().snapshot('zendesk')
        # Verify actual registry owners, canonical copies and hashes, not a Router
        # business-rule overlay. This is reachability/revision QA, not model QA.
        paths = [source, source.with_name('FAST-INDEX.md'),
            source.parent/'recipes/same-ticket-follow-up.md',
            source.parent/'recipes/assessment-provider.md',
            source.parent/'guides/operator-feedback.md', source.with_name('VERIFICATION.md')]
        for path in paths:
            self.assertEqual(owned[str(path)]['text'], path.read_text())
        for path in paths[2:4]:
            self.assertIn('../SKILL.md#assessment-reschedules-and-confirmations', path.read_text())
        handoff = server.build_handoff(skill, 'Synthetic seller assessment scheduling follow-up.', [])
        self.assertIn(source.with_name('FAST-INDEX.md').read_text(), handoff)
        before = server.workflow_source_revision('zendesk')
        original = Path.read_text
        def changed(path, *args, **kwargs):
            text = original(path, *args, **kwargs)
            return text+'\nSynthetic intake change.\n' if path == source else text
        with patch.object(Path, 'read_text', changed):
            self.assertNotEqual(before, server.workflow_source_revision('zendesk'))

    def test_leading_summary_moves_without_changing_copy_boxes(self):
        original = "Internal evidence summary.\n\n" + self.valid + "\n\nAppendix: known gap."
        fixed = server.sanitize_result("zendesk", "ticket 5102608", original)
        self.assertTrue(server.output_contract_ok("zendesk", fixed))
        self.assertTrue(fixed.startswith(self.valid))
        self.assertIn("Appendix: known gap.", fixed)
        self.assertTrue(fixed.endswith("Internal evidence summary."))
        self.assertEqual(server.sanitize_result("zendesk", "ticket 5102608", fixed), fixed)
        broken = "Summary.\n```\nReply only\n```"
        self.assertEqual(server.sanitize_result("zendesk", "ticket 5102608", broken), broken)

    def test_internal_note_only_merge_keeps_reply_and_validates_note(self):
        note = 'Filed the synthetic Pricing request.'
        for result in ('```\n'+note+'\n```', 'Internal note\n```\n'+note+'\n```',
                       self.valid.replace('Hi Alex,\n\nPlease share your question.', 'Unrequested reply change.').replace('Customer requested assistance.', note)):
            merged = server.merge_internal_note_edit(self.valid, result)
            self.assertTrue(server.output_contract_ok('zendesk', merged))
            self.assertIn('Hi Alex,\n\nPlease share your question.', merged)
            self.assertIn(note, merged)
            self.assertNotIn('Unrequested reply change.', merged)
        for result in ('Unfenced note.', '```\n \n```', '```\nUnclosed note',
                       'Error retrieving note.\n```\nSomething else.\n```',
                       '```text\nWrong fence\n```', '```\nTicket #5123456 was updated.\n```'):
            self.assertIsNone(server.merge_internal_note_edit(self.valid, result), result)
        self.assertIsNone(server.merge_internal_note_edit('No previous validated reply.', '```\n'+note+'\n```'))

    def test_mobile_app_account_deletion_returns_a_customer_answer(self):
        item = next(x for x in server.load_registry() if x['id'] == 'zendesk')
        skill = server.read_skill(item)
        package = Path(skill['source']).parent
        initial = package / 'recipes/privacy-initial.md'
        follow_up = package / 'recipes/privacy-follow-up.md'
        owned = server.owning_source_catalog().snapshot('zendesk')
        # Snapshot verifies the active sources, canonical mirrors and inventory hashes.
        for path in (initial, follow_up):
            self.assertIn(str(path), owned)
            self.assertEqual(owned[str(path)]['text'], path.read_text())
        self.assertIn('Mobile-app account deletion is a customer answer, not a hold.',
                      initial.read_text())
        self.assertIn('a bare hold is not', follow_up.read_text())
        self.assertIn('A failed in-app account deletion still has a supported customer answer.',
                      follow_up.read_text())
        self.assertIn('support@opendoor.com', follow_up.read_text())
        self.assertIn('privacy.opendoor.com', follow_up.read_text())
        # The delivered handoff must route the case to a draft, not a bare hold.
        prompt = server.build_handoff(skill, 'ticket 5284025', [])
        for needle in ('(recipes/privacy-initial.md)', '(recipes/privacy-follow-up.md)',
                       'support@opendoor.com', 'privacy.opendoor.com', 'not a hold'):
            self.assertIn(needle, prompt)


    def test_report_intake_context_is_owned_loaded_and_revision_tracked(self):
        item = next(row for row in server.load_registry() if row['id'] == 'zendesk')
        source = Path(item['source'])
        package = source.parent
        rules = package.parent.parent / 'AGENTS.md'
        recipe = package / 'recipes/document-follow-up.md'
        owned = server.owning_source_catalog().snapshot('zendesk')
        for path in (rules, recipe, package / 'FAST-INDEX.md', package / 'VERIFICATION.md',
                     package / 'recipes/same-ticket-follow-up.md'):
            self.assertEqual(owned[str(path)]['text'], path.read_text())
        prompt = server.build_handoff(server.read_skill(item), 'Review a synthetic shared appraisal.', [])
        self.assertIn('Record-grounded replies and visible OpsHub context', prompt)
        self.assertIn('Shared appraisal/inspection report', prompt)
        self.assertIn('`OpsHub customer: [Verified name](verified URL)`', prompt)
        self.assertIn('A known case address is a lookup key', prompt)
        self.assertIn('draft-only prohibits writes—not required reads', prompt)
        self.assertIn('Property-linked people are candidates', prompt)
        self.assertIn('Wording-only revisions retain the same case', prompt)
        before = server.workflow_source_revision('zendesk')
        original = Path.read_text
        def changed(path, *args, **kwargs):
            text = original(path, *args, **kwargs)
            return text + '\nSynthetic report-intake revision.\n' if path == recipe else text
        with patch.object(Path, 'read_text', changed):
            self.assertNotEqual(before, server.workflow_source_revision('zendesk'),
                'Existing sessions must not silently reuse an older report-intake recipe')


if __name__ == "__main__":
    unittest.main()
