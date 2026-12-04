# Escalation note continuation after a never-started request

## Ownership and scope

Application-owned transport/presentation in the canonical repository
`samgutierrez96/skill-router`, repository-root `history-view.js` and `index.html`,
on the existing `codex/work` branch. Inspected the origin metadata, two existing
upstream commits, overlapping history and newer local sources before editing.
Preserved unrelated work. No skill, business rule, source inventory, runtime
record, credential or installed workflow copy was edited. No publication,
checkout, service restart or working-browser refresh was performed.

The saved runtime cancellation proves the posting turn never started. An added
isolated browser test reproduced a matching failure path: double-clicking the
original Post it action moves Stop beneath the pointer when the page replaces
the action panel with progress; its second click submits a stop request. Before
the guard, the fixture records one `/api/stop`; afterward it records zero. The
case itself has no click telemetry, so this is not proof of the exact historical
gesture. Both the reproduced click-through and the recovery dead-end are fixed.

## Change

`HistoryView.interruptedEscalationPost` is a pure display projection. It offers
only the existing note-only continuation when all these facts agree:

- The latest idle response belongs to the same original escalation/workflow.
- That workflow retained a confirmed Slack draft and complete five-field note.
- Its explicit note-post request was cancelled with `turn_submitted: false`
  and no recorded tool calls.
- Any subsequent turns were successful read-only verification requests.
- No known note receipt, uncertain write, source-refresh requirement, required
  identity answer, concurrent run or later action attempt supersedes that state.

The page exposes **Check and post missing note** under the original workflow,
output-version and duplicate-click guards. It submits `Post OpsHub note` with
`workflow_action: post_note`, through the existing native request handler. The
owning source still verifies the actual Slack artifact and caller CONTACT,
checks uncertain outcomes and performs only remaining authorized work. This is
not an automatic retry, an alternative sending path or a success receipt.

The shared Stop handler ignores multi-click continuation events (`detail > 1`).
This prevents a second click from an action that just disappeared from being
interpreted as an independent cancellation. Single-click Stop and keyboard
activation are unaffected; no timer, delayed cancellation or ignored genuine
uncertain write is introduced.

The original verification report remains visible. The action heading explains
that the earlier note request never started and that Slack will not be resent.
Opening saved work, rendering controls, or sizing the page performs no posting.
Newly loaded pages use these static files without a backend service restart.

## Validation

- `test_escalation_interrupted_history.mjs`: positive cancelled/verified paths;
  started/unknown writes, tool activity, missing drafts/notes, posted receipts,
  different workflows/original chats, required questions, source changes,
  uncertain recovery, running/stale requests and later attempts rejected.
- `test_escalation_interrupted_post.mjs`: fresh isolated headless browser and
  synthetic HTTP fixture; one workflow-bound note-only action, double-click
  protection for both recovery and original Post it controls, no fall-through
  Stop, an independent deliberate Stop click, preserved unsent composer and removal of
  posting controls after a receipt-confirmed completion. No production data.
- Existing submission/history suites and 105 isolated backend tests covering
  escalation execution, recovery, receipts, call binding and saved completion.
- Existing responsive escalation workspace test; 17 routing and nine local
  fast-path regression cases; `git diff --check`.

One older broad layout check is not green: `test_escalation_post_recovery.mjs`
fails its line-75 legacy status-panel height limit (122.5px versus <105px).
An isolated in-memory baseline comparison removing only this change from the
fixture-served HTML fails with identical geometry/content. No application or
production file was changed for that comparison. The new recovery projection
does not qualify for that legacy fixture. This unrelated layout issue remains;
do not claim a blanket-green browser suite.

An explicitly authorized live continuation was separately bound to its original
saved request, latest saved version, caller and property immediately before
submission. It used only the standard note-only request through Router's normal
handler, not a diagnostic/repair prompt or another conversation. The existing
native path returned a successful CONTACT note-ID receipt and complete workflow
state, with no Slack send tool called. No further live action or display repair
was submitted. Case details/IDs remain solely in ignored operational storage.

The browser click path was verified in the synthetic fixture; the live action
used the same request handler directly. Do not describe this as a live click of
the newly rendered control or a separate OpsHub read-back. The successful create
receipt is the owning workflow's completion evidence.

The connected dependencies are local, not a clean hosted installation. Full
publication validation, commit, push and main integration remain deferred to
the existing daily synchronization task.
