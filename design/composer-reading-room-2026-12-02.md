# Compact input and visible next steps — December 2, 2026

## Ownership and scope

Application presentation in samgutierrez96/skill-router, repository-root source
in the active workspace on the existing codex/work branch. Fetched origin and
reviewed main/application history before editing. The resizable composer is newer
accepted local work; preserve it and unrelated changes rather than replacing the
workspace with the older remote copy. No skill source, registry, business rule,
customer identity, workflow permission or receipt semantics changed.

Sam's recordings and screenshot are visual evidence, not permission to operate
their customer cases. Private frames and synthetic previews stay in temporary
storage outside the repository. No live tab, production state, customer composer,
workflow continuation, merge, send, post, service restart or refresh was used.

## Fix

- Empty inputs return to Auto when a result arrives or a saved result opens.
  An old expanded preference no longer crowds out the next step. Nonempty
  unsent text and its chosen writing size are not overwritten. A user can still
  deliberately resize after reading the result.
- Manual sizing does not reserve an invisible macro tray. Actual suggestions
  retain their bounded list, keyboard insertion, dismissal and undo behavior.
- The input minimum is a usable 42px single row. Extra text grows upward as
  needed rather than reserving an 80px empty field. Dragging/keyboard minimum
  can reclaim the former blank macro space.
- Keyboard resizing recomputes bounds after divider focus closes suggestions.
  Reset preserves input focus until its click lands, preventing the shrinking
  tray from moving the button away between pointerdown and pointerup.
- Structured merge/name/email forms keep their original guarded submit form
  sticky at the reader's bottom while questions scroll. Their outcome/response
  tools reuse the compact inline-review styling. Opendoor brand tokens and
  existing controls, font sizes and exact question/answer text are retained.
- Clipped structured and ordinary inline next steps reveal themselves within
  the current reader after rendering. A request-version and original reply-guard
  check reject stale scheduled reveals; a nonempty main draft prevents the
  automatic reveal. No focus, selection or continuation is generated. Original
  posting blockers and collapsed response evidence remain above the review in
  document order, and no receipt is inferred.

## Validation

The new test_composer_reading_room.mjs first reproduced the old expanded empty
panel. It now passes with actual assets in a fresh headless browser and fictional
loopback responses: old preference recovery, Notes/retained Merge/Escalations,
two themes/four sizes, initially visible structured Submit, independent identity
and email selection, scrolling, simple profile-review visibility, a one-row
manual minimum, no hidden macro tray, unchanged drafts/bindings and zero
operational requests. Synthetic previews were visually inspected.

Existing passing browser checks: test_composer_layout.mjs,
test_macro_motion.mjs, test_request_macros_ui.mjs, test_compact_workspace.mjs,
test_workflow_dock.mjs, test_profile_review_choices.mjs,
test_reply_name_fields.mjs and test_escalation_workspace.mjs. The macro-motion
assertion intentionally now checks the bottom edge when an accepted suggestion
adds a second text line: a single-row field may grow naturally, while opening
and closing the tray alone still cannot move it.

Submission handlers, all 17 routing/nine fast-path cases, the indexed-file
publication guard and whitespace checks pass. The full isolated Python run
completed 1,448 tests in 81.4 seconds with one skip and the two already recorded
source-freshness failures (test_call_wording and test_request_macro_sources).
Those owner/bundle files were not changed by this layout work.

The older test_adaptive_composer.mjs also fails its long-results guarded-action
visibility assertion at line 69; the same failure reproduces with these layout
changes disabled in fixture responses. The passing current workflow-dock and
escalation-workspace tests cover the newer overview layout. This is not a claim
that the complete suite is green. Tests use locally configured authoritative
skills and the bundled Playwright runtime, not a clean hosted installation.

## Activation and publication

Saved locally immediately. These frontend-only changes need a normal page
refresh after the current request is idle and unsent text is preserved; no
backend restart is needed. Maintenance does not perform that live refresh.
Commits, pushes and main integration remain with the existing 7 p.m.
America/New_York sync. A local save is not GitHub synchronization.
