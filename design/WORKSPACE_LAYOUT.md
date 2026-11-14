# Less-scrolling workspace — November 11, 2026

Status: passes 1 and 2 implemented in the local app after layout review. The standalone
HTML remains a fictional concept, not a live app or a production receipt.
Pass 1 implements docked review/disposition/completion controls and a retained
form dialog. Pass 2 implements full-width draft tabs, compact/expandable customer
context and source-bound, session-only edit/reading-position retention. The live
app preserves exact draft elements and delivery controls rather than using the
mockup's simulated actions. No new workflow policy or automatic submission.
November 12 follow-up: the live composer/action surface now follows short
results directly and stays at the viewport bottom for long content. This
adaptive sizing supersedes the mockup's always-bottom placement for short
results. Receipt-backed completion labels supersede stale stage-only labels;
no operational state or receipt is rewritten by this presentation change.
Owner: samgutierrez96/skill-router, application root; authoring on codex/work.
November 13 follow-up: Latest request is a collapsed disclosure in the scrolling
reading pane, not the fixed composer. Expanding it must not resize or crowd the
submission dock. Source-save receipts and exact blockers precede the draft;
pending saves are labeled pending, not failed. Existing draft tabs, exact-body
approval and unsent input are unchanged.
Fetched origin/main (8083ec0), reviewed history and the current working UI before
adding this concept. The new design paths do not exist in origin/main; existing
PLAN.md matches fetched main. Unrelated local changes remain untouched.

## Goal

Scroll to read long content, never merely to find the next action. Preserve
explicit approval, exact-ticket/caller binding, honest receipts and existing
shared pending-question behavior. This is application presentation, not a new
workflow policy or skill overlay.

## Proposed layout

- Keep navigation and the overall header familiar; make the header compact.
- Start with an expandable customer-message preview and visible outcome/blocker.
- Use a full-width draft with accessible Customer reply / Internal note tabs.
  Keep each draft's Copy/Edit controls adjacent to it in the real implementation.
  A no-reply recommendation becomes a notice rather than an empty reply column.
- Keep a small, stationary action bar immediately above the existing composer.
  Show delivery/proposed status, disposition access and Review submission there.
- Open the existing ticket-bound disposition controls in a focused dialog with
  independently scrolling content and fixed next/back buttons. Reuse the actual
  form metadata, exact-body review and approved submission path; never hardcode
  the illustrative fields from this concept into the live app.
- After verified completion, replace Review with Next open ticket in the same
  location. Unconfirmed outcomes instead expose existing read-only recovery;
  neither missing receipts nor model prose can establish success.
- Keep full history, processing details and supporting context collapsed. Never
  hide the actual current posting blocker or duplicate choice lists above the
  shared reply controls.

## Review the concept

Open `workspace-layout.html` in a browser. It is self-contained, uses fictional
content only and prohibits network connections with Content Security Policy.
No backend, model, source save, customer write or credential is involved.
State controls demonstrate Draft ready, Missing information, Review, Completed
and Unconfirmed outcome, with long-draft and no-reply variants and both themes.
“Simulate confirmation” only changes the fictional local preview. It does not
establish a production receipt or implement any real submission behavior.

## Implementation sequence after layout review

1. Implemented: extract/reposition the current ticket-bound disposition UI without recreating
   its action handlers. One guarded action surface, no duplicate submit buttons.
2. Implemented: add the compact dock summary and persistent review/completion/recovery entry
   points. Do not stack a large ticket panel on top of existing reply controls.
3. Implemented: add draft tabs and compact customer-message preview. Preserve exact edited
   bodies, copy behavior, unsaved composer text, source save status and reading
   positions independently for each retained conversation and draft.
4. Keep Notes, retained tasks and Escalations on the existing shared dock. Test
   independent finite decisions, optional text entry and long questionnaires.
5. Verified synthetic long-content, keyboard focus/return, both themes, short/narrow
   windows, stale navigation, uncertain outcomes and duplicate-action guards.
   Actual operator use at preferred browser zoom remains useful follow-up QA.

## Acceptance checks

- At the recorded-size target (1463 × 697), review and the composer remain
  visible at the beginning, middle and end of a long draft.
- At 900 × 720, 640 × 500 and 390 × 640, primary controls remain reachable with
  no page-level horizontal overflow and useful reading space.
- Only reading content, long question interiors and dialog bodies scroll;
  dialog actions never require reaching the bottom of the text.
- Opening/reopening any preview, question or review performs no real action.
- Status/disposition selection is a proposed change until exact approval and
  verified server receipts; an uncertain result does not offer resubmission.
- Manual ticket navigation and supported queued handoff preserve existing guards;
  no auto-next or automatic customer submission is introduced.

## Validation and publication

Run `node scripts/test_workspace_prototype.mjs` with the locally available
Playwright on NODE_PATH for the isolated concept checks. Before implementation
handoff, run affected ticket/dock regressions and repository-required functional
checks. Full publication validation, commits, pushes and main integration stay
with the existing 7 p.m. America/New_York synchronization task. This concept is
saved locally only; it is not a deployed UI change.
