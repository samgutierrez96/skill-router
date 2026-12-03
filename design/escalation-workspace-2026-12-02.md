# Readable escalation handoffs — December 2, 2026

## Ownership and local save

Application-owned presentation changes in `samgutierrez96/skill-router`,
repository-root source in the active Skill Router workspace on `codex/work`.
Fetched origin and inspected the two commits ahead of local HEAD and overlapping
application history before editing. Preserved the accepted newer local work;
no checkout, reset, commit, push or main integration was performed. Publication
remains with the existing 7 p.m. America/New_York synchronization.

This implements the layout cleanup previously deferred in the December 2 recovery
handoff. Sam subsequently supplied recordings and confirmed the manual Slack
send, then explicitly requested the cleanup. That authorizes local implementation,
not another live workflow continuation, send, merge, post, refresh or restart.

No registry-selected skill, installed workflow source, business rule, recipient,
or action authorization changed. No source mirrors or provenance hashes need an
update for these application-only changes. Recording frames remain private,
outside repository source; fixtures contain fictional records only.

## Changes

- `index.html` moves saved escalation status and the original guarded action
  controls into a readable overview above the note. Manual-send/post actions
  stick within the reader while a long note scrolls. Completed status scrolls
  normally instead of trapping the note above large pinned footer cards.
- Slack/OpsHub links are visible without opening Status & links. A generic
  confirmation may be omitted only when both receipt-derived outcomes are
  already shown and no pending outcome remains; concrete blockers are retained.
- The misleading Draft only creation selector is absent in an existing retained
  escalation. It remains available when creating an escalation. Pending identity
  and email decisions retain their shared independent reply controls.
- The manual-send instructions point to Slack's Drafts & sent section, then
  Post it. Opening history, links or a saved draft never submits a continuation.
- The existing bound automatic Zendesk draft after posting is preserved. Its
  customer-update card belongs to the reader, not the footer, and is not offered
  prematurely while the manual-send/post handoff is unfinished. On a solved
  ticket the label is Saved customer reply / View saved reply, with no claim that
  solved status proves sending. That explicit viewing action reveals the saved
  draft through the existing local disclosure instead of regenerating it.
- `escalation-destination.css` supplies the overview layout using existing
  Opendoor theme tokens, spacing, borders and responsive controls. This also
  removes the concatenated Escalation status heading seen in the old footer.
- `ticket-submit.js` shows the SMS provider only for an SMS submission, not an
  internal note or disposition/status-only update. Deferred verification says
  Checking SMS provider, not unavailable. A route explanation remains available
  in delivery details; failed/uncertain action banners and resend safeguards
  remain independent. A confirmed SMS receipt does not acquire a new route
  warning, and is still distinct from handset delivery confirmation.

## Validation

New `test_escalation_workspace.mjs` first reproduced the old oversized footer,
then passed for the overview, visible links, sticky Post it, long-note reading
space, solved-draft review and four light/dark viewport sizes. The new
`test_sms_controls.mjs` passes for selected-action relevance, deferred checks,
late results retaining explicit choices, verified prior SMS and real setup
failures. Both use fresh headless browsers, temporary synthetic loopback servers
and blocked external navigation; neither can execute a real action.

Other passing checks:

- `test_profile_review_choices.mjs`: Notes, retained tasks and Escalations;
  exact email buttons, independent identity decisions, optional entry and
  stale/duplicate guards.
- `test_workflow_dock.mjs`: overview expectation updated for this intentional
  layout change; original action reachability, multi/single-question controls,
  long notes, short/narrow windows, stale clicks and duplicate posting checks pass.
- `test_escalation_reply_drafts.mjs`, `test_ticket_thread_workspace.mjs`,
  `test_action_handoffs.mjs`, `test_pending_outcomes.mjs`, and
  `test_compact_workspace.mjs`.
- 102 focused isolated backend tests covering escalation return drafts,
  ticket handoffs, action handoffs, completion, SMS and reviewed submission.
- `test_submission.mjs`, 17 routing/nine fast-path cases, JavaScript syntax,
  and `git diff --check`.

Broader validation is **not** blanket-green:

- Full isolated Python discovery: 1,441 tests, two failures, one skip. Failures
  are the previously documented saved Notes wording bundle freshness check in
  `test_call_wording` and Escalations runtime-topic source fingerprint in
  `test_request_macro_sources`. Those owners/bundles were not changed here.
- The older `test_ticket_submit.mjs` times out at its line-171 completion-message
  expectation, before the SMS cases (also documented in earlier disposition
  work). Its later SMS visibility assertions were updated for the intended UI;
  the new dedicated SMS fixture independently exercises those behaviors.
- `test_ticket_handoff_layout.mjs` times out at line 71 waiting for the now-hidden
  old incoming-message summary on a solved ticket. The unchanged test/underlying
  message layout were not repaired as part of this escalation presentation task.

Checks use locally configured authoritative skill dependencies and the cached
Playwright runtime, not a clean hosted installation. Publication validation is
deferred to the scheduled synchronization rather than claimed complete here.

## Activation

These are frontend-only changes; a normal operator-safe page refresh loads them.
No backend restart is needed for this change. Maintenance did not refresh a live
tab, stop/replay work, restart the service, inspect production runtime records,
or operate any customer conversation. Finish current work/preserve unsent input
before refreshing. Local save is not a deployment or GitHub synchronization
receipt.
