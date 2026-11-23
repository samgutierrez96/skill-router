# Ticket escalation handoff and compact customer context

Local implementation handoff — November 20, 2026.

Presentation update: the later accepted one-ticket-thread requirement is
implemented in `ticket-thread-workflow-continuity-2026-11-20.md`. Execution
sessions still stay independent; a ticket-origin escalation is now displayed
inside the parent ticket rather than as a second sidebar conversation.

## Ownership and save

Canonical application: `samgutierrez96/skill-router`, repository-root source in
the active Skill Router workspace, existing branch `codex/work`. Origin/main was
fetched and inspected before edits. Existing uncommitted work was preserved.
No skill source, business workflow policy or action authorization was changed.
No commit, push or main integration; publication checks and GitHub integration
remain with the scheduled 7 p.m. America/New_York synchronization.

## Changes

- `index.html`: a selected saved ticket uses its existing ID/context-version
  handoff when the operator says `Escalate this` or uses the Escalate button.
  It no longer also sends a same-chat reply binding, which rejected the new
  escalation route. Missing saved context blocks the handoff and keeps the
  operator's text rather than silently starting a context-free escalation.
- `chat_continuity.py`: older page payloads containing both bindings are
  accepted only for the exact selected Zendesk ticket and escalation route.
  The existing ticket-handoff validator still checks command intent, context
  version, concurrent work and durable duplicate claims before dispatch.
  The new escalation gets its own conversation, not the ticket's reply lineage.
- `ticket-review.js` / `.css`: customer messages start as a compact two-line
  excerpt, including undrafted messages and solved history. Full message/thread
  access remains available on expansion. Manual expansion/collapse survives
  polling and asynchronous history replacements; delayed toggle events from
  detached disclosures cannot overwrite the replacement's manual state.
- The ticket header shows shared live status/ownership, including Solved/Closed,
  before the scrolling body. Stale/unavailable reads stay qualified. A verified
  solve hides obsolete inline drafting. This status is not a send/post receipt;
  separate unresolved action outcomes remain untouched.
- The narrow thread drawer no longer retains the desktop/sidebar grid track
  that squeezed the ticket into 60 pixels. Visual changes reuse the existing
  Opendoor palette and controls.

## Validation

Reproduced the original HTTP failure with synthetic selected-ticket history:
`This reply belongs to the selected chat. Open another chat to change workflows.`
The new bound-handoff HTTP test passes and a different selected ticket is rejected.

Passing checks:

- 987 isolated Python tests, one skipped, through `scripts/safe_checks.py`.
- `test_submission.mjs`, including the exact `Escalate this` request, selected
  saved-ticket context, missing-context blocker and retained follow-up guards.
- All 17 routing and nine fast-path cases, JavaScript syntax, `git diff --check`.
- Seven isolated browser suites: `test_ticket_handoff_layout`,
  `test_ticket_live_messages`, `test_customer_message_chain`,
  `test_reply_thread_rail`, `test_supporting_details`, `test_ticket_review`,
  `test_readability`.

The new handoff/layout suite checks separate escalation identity, draft-only
mode, exact ticket binding, compact solved/undrafted messages, header status
without scrolling, manual expansion, live solve, offline qualification, and
light/dark narrow layouts. All fixture servers use temporary loopback ports and
fresh headless browsers, with external navigation blocked. Cached Playwright was
reused without installation or attachment to working Chrome. No customer records
or observed customer conversations were copied into fixtures or documentation.

Broader browser checks are not blanket-green:

- `test_ticket_switch_layout`: composer shifts during a delayed ticket switch.
- `test_ticket_navigation`: draft-above-the-fold assertion.
- `test_ticket_empty_state`: waits for the old hidden empty-state Draft reply.
- `test_ticket_status_browser`: Today/Yesterday grouping assertion.
- `test_ticket_completion`: initial run passed; two repeat runs timed out waiting
  for Next open ticket to select the expected ticket.

Switch/navigation/empty-state failures were also reproduced with the new header
and compact-default changes removed from isolated fixture responses. Queue
changes from another chat appeared in `history-view.js`, README and publication
notes during validation, including a new Waiting on you/oldest-wait-first order.
Those unrelated edits were preserved, not reverted or worked around; the
broader queue/navigation checks need reconciliation with that concurrent work.
The eight-suite pass from the first validation is therefore not claimed as a
consistent final pass. This dedicated handoff avoids replacing the concurrently
updated README/publication notes.

## Activation and safety

A safe operator refresh loads the page-side fix. The server-side compatibility
path for older pages loads on the next authorized service restart. Neither a
refresh nor a restart was performed here. No working browser tab, live ticket,
pending request, service, customer action or persisted runtime data was operated.
Nothing was sent, posted, merged or replayed, and publication checks were deferred.
