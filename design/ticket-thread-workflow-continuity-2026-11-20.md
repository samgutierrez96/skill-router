# One ticket conversation, independent related workflows

Local implementation handoff — November 20, 2026.

## Accepted requirement

Keep Zendesk and its explicitly related escalation/contact-cleanup work in one
visible ticket conversation. Workflow sessions, posting permissions, action
receipts and uncertain outcomes remain independent. This supersedes the earlier
presentation choice that gave a ticket-origin escalation its own sidebar row;
it does not put escalation actions into the Zendesk reply worker.

After escalation preparation or posting, offer a draft-only return to the same
Zendesk ticket with the saved outcome and receipts. The operator can then review
the customer reply or private internal note through the existing Zendesk controls.
A form-only Slack destination still requires its supported submission path:
preparing fields is not a Slack delivery receipt, and posting an OpsHub note is
not a Zendesk customer reply. No new sends, posts or automatic account merges
are authorized by this implementation.

## Diagnosed latency

Bounded read-only inspection of the supplied sequence and local timing records
showed separate requests, not queue contention:

- Initial escalation: about 175.8 seconds.
- First posting continuation: about 37.2 seconds, with a contact question.
- Confirmed contact-cleanup/posting continuation: about 128.4 seconds. The
  recorded outcome reported no account merge was needed; cleanup is not labeled
  as a completed merge here.
- Case-outcome draft correction: about 104.5 seconds total. The draft was
  available at about 34.1 seconds; a subsequent, unintended reusable-source
  review/save consumed about 70.3 seconds and was blocked.
- Subsequent explicit latest-activity drafting: about 17.6 seconds.

Recorded queue wait was zero. These runs used the locally configured high
reasoning setting. The remaining execution time is not all attributable to one
component from the available counters; do not describe it all as browser delay
or claim this change eliminates every model/tool wait. No customer action was
replayed for a benchmark. No customer identifiers, conversations or screenshots
are stored in these implementation notes or tests.

## Implementation

- `history-view.js` folds only explicitly linked ticket-origin escalation rows
  into the parent ticket. Original runs, keys, sessions, actions and receipts
  are not rewritten. `subworkflows`/`threadRuns` are presentation projections;
  a missing parent or ambiguous multi-ticket link does not silently absorb work.
  Child blockers and running/repairing work remain discoverable even when the
  Zendesk ticket is solved. Search retains the exact originating workflow/run.
- `index.html` shows Zendesk reply / Escalation views in the same ticket frame
  and offers **Draft Zendesk update** from the selected related outcome.
  Navigation is read-only. Each workflow keeps its own unsent composer; unsaved
  Zendesk editor changes block a replacement draft instead of being discarded.
- `conversation-view.js` includes linked workflow requests and outcomes in the
  ticket transcript, with escalation labels, without injecting those operations
  into the ticket action session.
- `workflow_switch.ticket_followup_context` accepts only the fixed draft-only
  request bound to the exact selected outcome, its update version, parent ticket
  and current ticket context version. It rejects stale, running, mixed-action,
  wrong-ticket or ambiguous references. Saved outcomes/receipts are supplied as
  untrusted case evidence to the existing isolated Zendesk draft worker. It does
  not restart an escalation, repeat a merge or post another note.
- `workflow_feedback.py` distinguishes a reported case outcome plus an explicit
  draft revision from reusable process feedback. A case update such as reporting
  a completed escalation and asking to fix the draft no longer starts source
  maintenance. Explicit future-use saves still win; general reusable wording
  corrections keep their existing review path.
- `ticket_chats.exact_draft_edit` accepts narrowly specified one-field verbatim
  replacements, for example `Set the customer reply to exactly: "Reviewed text."`.
  `server.execute_ticket_chat` applies them through the existing local
  compare-and-swap draft save, requiring ticket/request/draft-version binding.
  The other field is preserved, duplicate edit IDs retain their exact receipt,
  stale/unbound edits fail closed, and no model or external read/write runs.
  Mixed requests and additional action commands do not use this fast path.
  Run details and metrics identify local editing as zero-model work.
- `ticket-review.js` / `.css` retain the ticket header/status and use the existing
  Opendoor warm-grey/blue styling for the compact workflow navigation.

## Activation and ownership

Canonical repository: `samgutierrez96/skill-router`; active source is the
repository root in the shared Skill Router workspace, existing `codex/work`.
Origin/main was fetched and inspected before editing; unrelated pending work
was preserved. This is an application transport/presentation fix, not a new
Router business-policy overlay. Registry-selected skill owners were not changed.

New runtime capability: `ticket_thread_updates_v1`. Draft handoff and typed exact
replacement controls fail closed against an older service rather than sending a
request it can silently ignore. The page/grouping update needs a safe refresh;
the server draft paths and case-outcome routing need an explicitly authorized
idle-service restart. Neither restart nor working-tab refresh was performed.
No live ticket, caller, workflow request or persisted runtime state was mutated.

Saved locally only. Publication validation, commits, push and main integration
remain with the existing 7 p.m. America/New_York synchronization.

## Validation

- Final full isolated Python suite passed: 1,012 tests run, one skipped, using
  `scripts/safe_checks.py unittest` (61.8 seconds).
- Eight targeted Python transport tests cover outcome-vs-source intent, retained
  receipts, stale/wrong/running contexts, exact local saves and replay/version
  guards, plus HTTP dispatch with model/source-action paths forbidden.
- All 27 plain-node suites, including submission, workflow evidence/search,
  receipt and queue checks, passed. All 17 routing and nine fast paths passed.
- Isolated headless suites passed: `test_ticket_thread_workspace`,
  `test_multi_workflow_search`, `test_ticket_handoff_layout`,
  `test_ticket_direct_save`, `test_parallel_saved_workflows`,
  `test_conversation_view`, `test_escalation_completion`.
- The new workspace suite checks one sidebar ticket, independent retained
  escalation identity, unified history, read-only navigation, context-bound
  Zendesk drafting, separate unsent composers, exact edit binding, old-service
  gates, reload, and narrow/light/dark layouts. Cached Playwright was reused;
  no installation or working-browser attachment was used.
- Syntax and whitespace checks pass. This is not a blanket claim that every
  older browser suite is green; the previously documented broader
  layout/navigation/date assertions remain outside this targeted change.
- Publication checks were deferred to the scheduled synchronization.

## Activation follow-up — November 20, 2026

Sam explicitly approved restarting the local app after saving live work.
Verified the exact port-4178 service, its canonical working directory and
original command/environment. No requests, retained workflows, note preparation,
active submissions or app connections were in flight at the final checks.
Gracefully stopped only that process and started its replacement with the same
launch settings and log destination; the browser-opening launcher was not used.

The replacement is healthy and advertises `ticket_thread_updates_v1: true`.
Its served page matches the canonical saved `index.html`. All 15 checked core
persisted-state/journal files kept identical hashes. Existing pending and
uncertain outcomes were preserved, not retried or marked verified. No customer
action was submitted or replayed, and no working browser tab was refreshed.
An operator refresh is still needed to load the updated layout in an open tab.
GitHub publication remains pending the scheduled 7 p.m. synchronization.
