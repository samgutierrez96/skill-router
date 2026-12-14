# Explicit additions to previously posted escalation notes

## Ownership and local save

Application transport, retained receipt state and presentation belong to
`samgutierrez96/skill-router`, in the repository-root application sources in the
active Skill Router workspace on `codex/work`. Fetched origin, inspected current
remote history and compared overlapping application sources with
`origin/codex/nightly-2026-12-07` before editing. Preserved newer local changes
and unrelated work. No workflow skill, registered owner, source inventory,
canonical skill mirror, customer record or production runtime file was edited.

This is a local save, not GitHub synchronization or live activation. Publication
checks, commit, push and main integration remain with the existing scheduled
sync. No service restart, working-browser refresh, live conversation turn,
Slack send, note post or historical-record repair was performed.

## Change

`escalations.py` recognizes explicit requests to post an addition to the retained
note, including post-with, repost-including and add-to-note-then-post wording.
These are note-only continuations, not a new case or permission to resend Slack.
Quoted/reported text, questions about posting, deferred approval, negation,
different callers and unchanged generic retries retain their existing guards.
Independent pending questions and stale posting views cannot be bypassed.

The prior version's full receipt-backed state is retained in revision history.
The current request carries the original verified caller/property into the
existing owning-workflow recovery path. The owner still checks current records
and performs any authorized note action. The adapter does not create an
alternative writer or author new business instructions.

Earlier body hashes cannot settle the requested revision. A revision requires
its own valid create receipt or an exact current read of its revised full body
on the original customer targets. Current successful targets survive partial
multi-customer posting; remaining targets are retained for explicit continuation.
Read-only verification after a restart uses the current revision, not the
archived earlier note. A repeated request ID remains idempotent.

`server.py` and `confirm_note_readback` permit the existing bounded read-only
status check when an exact current note receipt matches the selected saved
response, even if prior-version audit state exists. A prior receipt alone still
cannot unlock changed or unresolved work. Customer, body, request/version,
concurrency and independent-work checks remain in place.

`index.html` and `history-view.js` show the actual note-posted outcome even if
the native response retained the generic prepared stage. The generic
unconfirmed-action sentence is replaced only when a note receipt is present.
Slack remains independently unconfirmed until its own evidence is available.
Actual blockers and questions, corrected unposted drafts and unsaved input
remain separate. Existing Opendoor theme, layout and controls are reused.

## Validation

- Added `scripts/test_escalation_note_revision.py`, including a real isolated
  HTTP request through the normal handler with a mocked owning worker.
- Added `scripts/test_escalation_note_revision.mjs`, using fictional history,
  a fresh headless browser, an allocated loopback fixture port and blocked
  external navigation. It checks one bound correction submission, receipt-first
  labels, independent Slack status, pending revisions and preserved questions.
- Extended `scripts/test_escalation_note_status.py` for exact current receipt
  checks with an archived earlier version.
- Final focused isolated Python run: 202 tests passed across revision,
  completed-guard, draft-revision, recovery, multiple-receipt, note-status,
  completion, saved-completion, call-binding, receipt, source-preflight and
  escalation suites.
- Browser suites passed: new note revision, escalation completion, escalation
  workspace, escalation draft revision, automatic note status and shared
  pending outcomes. Inspected the synthetic revision screenshot. Tests reuse
  the cached Playwright package through NODE_PATH, never working Chrome.
- `node scripts/test_submission.mjs`, all 17 routing and nine fast-path cases
  through `python3 scripts/safe_checks.py regression`, and `git diff --check`
  passed.

The full Python discovery run completed 1,650 tests with one skip and three
failures in unchanged source-freshness comparisons: the saved call-wording
bundle, and the runtime-topics/runtime-drafts macro evidence hashes. These
owning sources and bundles were not changed as part of this fix. This run
preceded the last added targeted regressions, which passed in the final focused
run. Do not describe the complete repository suite as green.

Checks use locally configured authoritative workflow packages, not a clean
hosted environment. A safe service restart and subsequent operator-safe page
refresh are needed to activate all changes; neither was performed during
maintenance. The already completed live case must not be replayed to test them.
