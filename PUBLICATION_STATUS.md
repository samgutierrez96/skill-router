# Sidebar validation correction — October 28, 2026

The compact sidebar now preserves an open drawer when a delayed screen-size
notification arrives after Command+B or Control+B. Previously that notification
unconditionally closed it, producing an intermittent validation failure.
The deterministic browser check delivers the delayed notification after opening;
it fails against the old behavior and passes with the correction. The full
sidebar suite passed five consecutive runs after the fix. Publication guard,
160 Python tests, submission tests and 17 routing / 9 helper regressions pass.
The correction is included in the reviewed end-of-day integration; earlier
pending-publication entries below describe historical checkpoints.
No live send/post, deployment or service restart was performed for validation.

# End-of-day publication validation — October 28, 2026

The reviewed working snapshot is prepared for GitHub publication from an isolated
checkout. The active authoring checkout, branch/index and live service are unchanged.
The publication guard, 160 Python tests, submission handlers, 17 routing cases,
9 fast-path cases and whitespace validation passed. Other synthetic UI checks
passed after loading the bundled Playwright dependency.

Main integration is withheld: `scripts/test_sidebar.mjs` intermittently fails
its compact-view Control+B assertions (drawer versus rail), reproduced on two
separate runs. A successful rerun does not resolve this intermittent failure.
The working branch may be published for review; PR #1 remains pending until
that test or its underlying behavior is corrected and validated. No live sends,
posts, deployment or service restart were performed during synchronization.

Earlier dated local-save and validation entries below describe their own checkpoints.

# Call-notes session reuse — local changes, October 28, 2026

Saved in the canonical skill-router checkout on `codex/work`; origin was fetched
and main has no newer commits to reconcile. No commit, push or main integration
performed. Pending publication stays with the existing daily 7 p.m. sync.

New chat preserves ready notes sessions across workflow switches. Caller history
remains separate. Source freshness now includes the correction inventory's
project, skill/reference and agent files. Context rotation uses 80% of a reported
window, 100,000 context tokens without a window, or 40 calls without context
telemetry. Rotation preserves receipts/handles and blocks uncertain actions.
Escalation and Zendesk session behavior is unchanged.

Validation: 156 isolated Python tests, New Chat/automatic Ready/submission/history
Node tests, full-page notes reuse and sidebar browser tests, 17 routing cases and 9 helper cases pass. Tests use the configured
local authoritative packages; no live send/post was executed. Full publication
validation remains deferred to the scheduled task. The idle local service was reloaded on port 4178; its runtime endpoint confirms
`xa_notes_session_reuse`. Saved conversation state was preserved. Refresh the
browser to load the updated controls. No live model request was submitted.

Earlier release notes follow; descriptions of New chat resetting notes are
superseded by this change.

# Local New Chat and posting-receipt correction

The idle local service was restarted with this correction. The previously blocked
current call was reconciled through `thread/read` against its existing successful
note receipt. Its warning is cleared, post status is confirmed, and its original
thread/caller handles are unchanged. No model turn, send or post was replayed.

## New Chat and verified note posts — October 28, 2026

**New Chat** clears the visible workspace, selects Auto detect and does no
project/model work until the next request. After routing, the first XA notes
request explicitly starts a fresh notes session; it does not reuse the previous
call. The old session handles, posting receipts and deduplication history remain
preserved. An unresolved previous call still requires outcome verification.
**Next Caller** keeps the existing notes thread and loaded skill; **Follow-up**
keeps the current caller. Project instruction sources and behavioral rules are
unchanged by these controls.

Successful CONTACT-note posts are recognized from completed OpsHub
`CreateCustomerNote` tool results. The receipt must contain a note ID, a valid
customer context, and a hash matching the returned note body. No Router-specific
model confirmation line is required. Failed calls, prose claims and mismatched
bodies cannot unlock posting completion. The app retains only the note ID,
customer URL and body hash, never the raw connector result or operator token.
A read-only repair action can reconcile the prior missing-confirmation warning
against the latest completed native turn and its saved note, without running the
model or posting another note.

Validation: 136 Python tests and the submission, New Chat, history-view and
history-delete Node tests pass, along with 17 routing and 9 helper regressions.
All fixtures are synthetic; no live send or post is part of validation.
Changes are local and await the scheduled 7 p.m. GitHub synchronization.

# XA notes and escalation native-project extension — October 28, 2026

Implemented locally: both workflows execute in their canonical Codex project,
with no Router behavioral wrappers or preloaded skill copies. Notes warm-up,
shorthand and follow-ups preserve their exact text. Explicit escalation UI actions
map to literal operator commands. The project remains the workflow authority.
Legacy sessions are blocked from native continuation; notes reset is explicit
and preserves old native handles/request records. Escalation receipts/history
are retained. Plain project responses do not need Router transport markers;
completion remains unconfirmed if structured action evidence is unavailable.

Validation: 122 Python tests, Node submission/history tests and routing/helper
regressions pass. Actual native `ready` checks for both projects returned exactly
`Ready when you are.`, five request characters, project instructions loaded,
model `gpt-6.1-sol`, and zero MCP calls. These are instruction/transport checks,
not proof of matched live-case quality or speed. No live sends/posts were tested.
The idle local service was restarted successfully; all three native-workflow
capabilities are live at http://127.0.0.1:4178/. All four persisted conversation
and workflow state files remained byte-for-byte unchanged across the restart.
Publication remains deferred to the existing 7 p.m. synchronization task.

Earlier implementation notes follow for context; the prior statement that XA
execution remained unchanged is superseded by this extension.

# Local implementation status — October 28, 2026

The project-native Zendesk and workflow-aware history implementation is saved
locally. The initial published snapshot below was incomplete; its reported
native-session/correction test failures have been resolved by this local work.

Functional validation: 120 Python tests, existing browser-handler tests, the new
pure history-view tests, routing/helper regressions and whitespace checks pass.
Isolated browser verification covers filtering/search, rename persistence,
matching old ticket messages, legacy-session blocking, explicit clean starts and
layout at 1365/820/390 CSS pixels, with no browser errors. Exact runtime-input
fixtures prove no appended Router guidance on fresh/retained native requests,
even when connector schemas are available. A native tool-free `ready` smoke test
reported project instructions loaded and the expected response with five user
request characters. These checks do not establish general live answer-quality or
latency parity. No customer action was replayed or record changed for testing.

The idle local service was restarted with this implementation. Its runtime
metadata confirms native Zendesk mode. All 31 saved run records, 17 retained
ticket/action records and hidden-ticket settings were compared before/after and
preserved; a private local backup exists. Browser assets are served without cache.

Sam's updated standing preference defers publication validation, commits, pushes
and main integration to the existing 7 p.m. America/New_York task. No publication
claim is made for these unstaged implementation changes. That task must review
all current changes, run required publication checks and functional verification,
and verify remote content after publishing. Keep runtime state, customer records,
images/logs and local backups excluded. The old snapshot's status below remains
historical context, not the current test result.

## Earlier snapshot (historical)

# Initial working-branch snapshot — October 28, 2026

This upload establishes the private Skill Router application repository and its
end-of-day integration policy. The working branch includes the current app,
explicit XA/Zendesk/escalation routing, tests and documentation. Main starts at
the original initialization baseline; integration of this snapshot is pending.

Another active chat is implementing native Zendesk project execution in this
same workspace. The publication snapshot captures that code as work in progress;
it is not a claim that the native-execution migration is complete. Further
unstaged edits, including the in-progress implementation plan, are preserved
locally and must be reviewed before later publication.

Validation of the exact indexed snapshot: the publication guard, browser-handler
checks, 17 routing cases, 9 fast-path cases and diff whitespace check pass.
The Python suite runs 115 tests and has four failures and two errors involving
native instruction loading, retained ticket context and correction responses.
These failures block integration into main. Update this status or supersede it
with verified results after the owning work finishes. Do not merge merely
because the end-of-day schedule has fired.

No live customer action was replayed for publication. Runtime state, customer
conversations, logs, credentials and generated images are excluded. Regression
caller examples use synthetic addresses and reserved 555 phone numbers.

## Merge choice UI correction — October 28, 2026

Saved locally on codex/work: native escalation primary-email questions use the
reply panel and retain their session/action; escalation details start collapsed.
Owning Escalations runtime, editable source, agent-skills packaged runtime and
inventory hash now keep property lookup in the workflow. All 160 Python tests,
submission UI tests, 17 routing/9 fast-path regressions and diff checks pass.
Idle service reloaded on 4178; no live sends/posts. Publication validation,
commits, pushes and main integration remain for the scheduled 7 p.m. task.
