# Less-scrolling workspace — November 11, 2026

November 19 reply-thread rail: the selected ticket's conversation now has its own
reading surface instead of living folded inside the draft's Details card. At
1200px and wider one chain renders in a third column beside the workspace; below
that width the same chain renders in place exactly as before and the rail waits
behind a `Thread` control. The rail is read-only and shows the retrieved
conversation only. A first pass also repeated the pending draft as an extra
bubble with its private note pinned below, and an internal note from the ticket;
all three were removed after review because the draft and its note already have
their own surface directly below and a private note is not part of what the
customer received. The message being answered stays in the main column when the
rail takes the conversation away, so draft evidence never depends on the rail
being open. See `design/reply-thread.md`. Saved locally on `codex/work`; the
browser suites still need a run where Playwright is installed, so no publication
claim is made here.

November 19 sidebar motion: the conversation sidebar now collapses with the same
motion as the reply thread. The navigation column animates between the full
panel and the 60px icon rail while the panel itself fades and clips, in place of
the old swap where the panel vanished with `display:none` and the workspace
jumped 260px sideways in one frame. Both panels declare the same 200ms duration
and easing. Two defects surfaced while doing it and are fixed: the rail's column
rule had been overriding the sidebar's own collapse width, so with a ticket open
the left panel no longer shrank to the icon rail at all; and the reduced-motion
override was losing to the state rules, so the icon rail kept animating. The two
files now share one `--shell-columns` value, and a single reduced-motion switch
at the end of the stylesheet disables every panel transition. Measured on a local
fixture at 1463 × 813: expanded `260px 831px 372px` with the transition on
`grid-template-columns`; collapsed `60px 1031px 372px` with the panel at opacity
0 and inert while the icon rail is visible. See `design/reply-thread.md`.

November 19 follow-up: the rail now comes in and out on `⌘⌥B` or the `Thread`
control, animating its own grid track to zero so the draft takes the reclaimed
width, and remembering the choice across reloads. It is also offered at every
window width: previously the control only existed where the rail could be shown
beside the workspace, so a narrower window left the conversation unreachable
entirely. Measured on a local fixture at 1463 × 813: collapsed columns resolve
to `264px 1199px 0px` with the control still offered, and the panel stands by
behind a drawer below 1200px. The bottom dock measures 235px there, which is
where the remaining narrow-window crowding comes from; that area is untouched
pending a decision.

November 18 next-step polish: preserve the existing red outcome, white note and
blue reply surfaces, using brand-aligned typography, outlined choices and a
clear “Your next step” heading. Every pending reply now keeps its original
guarded answer form outside the question scroller, including single-question
Notes, retained tasks/Account Merge and Escalations. Short prompts expose choices
without scrolling at the recorded 1463 × 697 desktop size; narrow windows can
scroll long choices without hiding the answer field or Submit answer. Single
pending tasks no longer hide custom entry behind an extra disclosure. Timing,
saved-time and Latest request remain available below the result, so secondary
metadata does not displace the outcome. No action semantics or source policy
changed, and no live tab, request or service was touched. Extended synthetic
coverage is in `scripts/test_workflow_dock.mjs`; source is saved locally on
`codex/work`, with publication deferred to the existing 7 p.m. sync.
Validation: 817 isolated Python tests, 26 routing/fast-path cases, submission,
workflow dock, supporting details, pending outcomes, adaptive composer, hierarchy,
theme and whitespace checks passed. An additional compatibility-only check in
`test_confirmation_decisions.mjs` fails its single-option-list expectation
(“Only one”); the parser was not edited by this presentation change. That separate
test discrepancy remains unresolved; this is not a claim that every suite passes.

November 17 supporting-details follow-up: completed Zendesk draft pairs no longer
render the redundant Operator context disclosure. The original response remains
in retained history; required questions, blockers, merge recommendations and
save/delivery status keep their existing separate surfaces. One collapsed
Details card below the draft groups Customer message and Latest request into
keyboard-accessible tabs. Selecting either panel shows its actual content with
no nested disclosure. The request tab appears only when a retained request is
available. Existing message/request nodes and handlers are moved, not cloned;
new/unmatched messages, stale output and other workflows restore their original
positions. A different ticket resets the Details view. Remaining supporting
disclosures use full-row targets, right-aligned chevrons and warm-grey surfaces;
motion respects reduced-motion preferences. No live browser/restart/reload or
customer action is part of this change. Synthetic coverage lives in
`scripts/test_supporting_details.mjs` alongside the existing draft/dock suites.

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
