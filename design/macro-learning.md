# Private macro learning and review

Implemented locally November 20, 2026 after Sam explicitly approved the planned
system. Activation requires the updated Python service and a safe page refresh;
maintenance does not restart the running service or reload an active work tab.
This replaces the earlier deferred status for the bounded learning/review layer.

## Scope

Only completed submitted operator requests in Notes (`xa-notes`) and Escalations
(`xa-quick-slack`) are considered. This is a deterministic private writing-pattern
queue, not model training, general language understanding, policy learning or an
action engine. Generated notes, receipts and connector responses are not used
as training examples. Zendesk, account merge and verification routes are excluded.
Owning skills, provenance inventories, approved team sheets and business rules
are unchanged. A user-approved macro is optional literal writing, not authority
or proof of any verification, appointment, post, send or account change.

## Collection and privacy boundary

`ChatHistory.finish` has an optional observer called after the normal saved
result and outside the history lock. It provides operator text and minimal
route/caller/workflow lineage, not generated note bodies, receipts, traces or
connector data. Its failure cannot replace a result or replay an action.
Imports and constructors do not read or write learning state.

`macro_learning.py` filters eligible operator wording as bounded reason,
concern or reported-action clauses, then keeps compatible safe clauses together
as one complete call template by default. Different explicit caller types are
never joined. The clause extractor remains the privacy boundary: private text,
action receipts and current-request authorization are never copied into a
template. A conservative vocabulary filter accepts
only reviewed general grammar and public macro vocabulary. Identifying lines,
names/unknown words, phone/email/URL/address/number clauses, code values, policy
or timing rules, instructions, and sensitive action/identity receipts are
withheld rather than stored as examples. This intentionally misses unfamiliar
but potentially valid wording; it is not an unrestricted PII-redaction model.
Only the generalized phrases that pass this filter may enter the queue or an
approval. Private or unsupported text typed into an approval form is rejected,
not silently saved. Existing source-derived identity wording stays in the
owning workflow, not learned as a new standing rule.

The public `macro-learning-catalog.json` is a derived, customer-free export of
the existing writing catalog, used for vocabulary and exact duplicate checks.
Its source hash must match `request-macros.js`; drift fails closed rather than
using stale data. It contains no private learned data. Rebuild/review the export
with `scripts/build_macro_learning_catalog.mjs` after changing the public macro
source, then run the builder with `--check`. This is application display data,
not another business-rule source.

Private state lives only in ignored `STATE_ROOT/macro-learning.json`. It stores
generalized wording, type, caller restriction, observed/approved route scope,
version, counts and bounded keyed origin/feedback hashes. Original customer or
request IDs are not persisted in it. The original conversation history remains
separate. Atomic writes use a private temporary file and process-wide per-path
locking. Invalid schema, unrecognized fields, privacy failures, catalog drift
or unreadable storage stay visibly unavailable and are not reset on read.

## Repetition and proposal states

The same matching pattern must occur in two separate caller/workflow groups
to move from `collecting` to `pending`. Unbound old requests are withheld; a
request ID alone does not prove a separate caller. First-turn Escalations use
their server-returned workflow handle, so their later follow-ups deduplicate too.
Repeated requests, retries and a same-call
Notes/Escalations handoff do not inflate its count. Identical action shorthand
for different explicitly supplied caller types is kept separate. An exact
existing-writing duplicate is marked `covered`, not proposed as a new macro.
Metadata is not evidence of successful customer actions.

The threshold was lowered from three to two on November 30, 2026. Older
`collecting` records already counted twice are projected as `pending` on read
and can be explicitly approved or combined without waiting for another call.
This does not rewrite the store, scan history, broaden caller/workflow scope,
or change approved, rejected, disabled, forgotten or covered patterns.

### Typo and request matching, December 24, 2026

Only the learning copy of submitted wording receives reviewed, whole-word
spelling repairs. Raw identifier screening runs first; corrected clauses must
still pass the privacy, receipt and vocabulary checks. Unknown words are not
guessed. No drafts, original requests, approval edits or composer triggers are
autocorrected. This is local matching, without an external model.

For reasons and full templates, equivalent request openings such as “seller
called wanting an update on their offer” and “seller asked for the status of
their offer” can contribute to one proposal. The comparison keeps the caller,
writing field, subject, negations and remaining template details. A proposal
retains the first eligible wording for explicit review. A variant cannot
expand an existing approval or undo a rejection. New forget decisions suppress
both the original and matching fingerprints.

Older counts are never added together. New observations and explicit **Review
saved work** use the selected proposal's original ID to count distinct calls,
including when a retry uses different wording. Older separate entries are not
deleted or rewritten on open. A previous skipped phrase requires a new
submission or explicit saved-work review to be considered again. Activation
requires an approved idle backend restart.

Collection defaults on once the updated service is activated. It is bounded to
500 patterns and 20,000 origin hashes, with no silent eviction/relearning loop.
At capacity the review shows a concrete limit warning. Pausing stops new
observations and usage feedback but does not silently remove already-approved writing.

Opening the review or refreshing its metadata is read-only. **Review saved
work** is a distinct explicit action covering at most the latest 1,000 saved
requests. It only reads their operator wording, uses the same filter/dedup and
makes one atomic private learning write. It never resumes those conversations,
replays tools or scans the vault. The separate one-time vault review does not
become a continuous data source.

## Approval, use and recovery

The Macro review dialog supports status filters, local search, more-results
navigation, exact wording review/edit, approve/re-approve, reject, disable and
forget. Unsaved proposal edits stay in browser memory across ordinary review
navigation, never in the pattern store until explicitly approved. Stale edits
cannot silently apply to a newer proposal version.

### Visible approval reminder — November 30, 2026

Pending candidates show a non-modal banner above the input controls, in addition
to the highlighted fixed-width **Macro review** count. It contains only the
number of candidates, **Review macros**, **Later**, and the explicit reminder
that nothing is enabled until approved. The banner never opens the dialog,
moves focus, changes the draft/selection or caller binding, submits a request,
or approves wording. **Review macros** explicitly opens the Needs approval
filter; ordinary review retains its existing navigation behavior.

**Later** dismisses the currently pending ID/version set for this page session
only. It does not reject candidates or write learning state. The same candidates
do not repeatedly announce or reappear on metadata polls, even as their counts
increase; a new pending ID/version may show a new reminder. A safe page reload
can show outstanding candidates again. Approval/removal/error updates the
reminder from the current snapshot; unavailable data hides stale reminders.
The existing foreground and visible-page 60-second metadata refresh is reused;
there are no extra requests attached to typing or operating-system notifications.

### Complete call templates — November 30, 2026

Compound calls produce one proposal and require one approval. Review shows a
live **When I type → suggest this complete wording** preview and an optional
short trigger (for example, `agent viewing`). Caller/workflow restrictions still
apply; a shortcut cannot infer the caller or expand scope. The writing-field
selector remains in Advanced. No automatic migration or reset runs when an
older store is opened. Existing approvals keep their wording, scope and feedback
until the operator explicitly changes them.

Select existing pending/approved fragments across filters to combine them in
an editable preview. Previewing, editing, cancelling, opening and filtering are
read-only. **Approve combined template** binds every selected ID/version,
validates the whole text/trigger, then atomically creates one approved template
and disables only those selected fragments. Original rows and feedback remain,
not deleted. Two to eight fragments must have compatible caller restrictions
and a shared workflow. Approved source scopes are intersected, never unioned.
Mismatched callers, disjoint scopes, stale sources, duplicates, unsafe text and
capacity failures leave every source untouched. The combination's displayed
count describes reviewed fragments, not proof the combination recurred. New
observed route scope increments a version so an older approval/combination
preview cannot silently enable an unreviewed workflow.

Whole-template matching uses retained call context across clause boundaries
and punctuation, ahead of smaller learned/built-in suggestions. Ambiguous
templates do not choose a smaller fallback. Already-present complete wording is
not offered again. Literal wording, approved-phrase and approved short-trigger
prefixes complete in place for reasons, concerns, solutions and whole-call
templates. A fragment replaces only its active matched clause; a whole-call
template uses its retained call span. Earlier identifying lines and clauses are
kept, and approved wording is copied verbatim. Other meaning-level matches add
text rather than discard extra facts. Undo, pending-input,
caller/view, approval-version and workflow guards remain. UI text distinguishes
in-place completion from additive insertion. Typing `post`, `post i`,
`post it` and supported send/note equivalents suppresses topic suggestions,
including accidental propane/post-sale hits. Authorization remains outside
saved templates and never runs through selection.

The snapshot advertises `template_learning: true`. New UI against an older
service keeps old approvals usable, hides unsupported template/combination
controls, sends legacy-compatible approval payloads and shows the safe-service-
restart requirement. Saving code never restarts the Python service or reloads
the working tab. Activation needs an explicitly authorized safe restart and
page refresh, preserving unsent/live work.

Opening review from a visible suggestion strip defers closing that strip until
the click is delivered, so layout changes cannot swallow the button click.
Queued dialog-close events do not steal focus after typing has resumed.

Mutations bind an exact pattern ID and version. Approval validates the complete
trigger, label, kind and literal body; existing/private duplicate wording,
unknown/private/policy text and caller-type changes are rejected. Approved route
scope is frozen at approval: later observations in another workflow do not
expand it without a new explicit review. Same-version repeat approval and stale
reject/disable requests fail rather than overwriting the newer definition.

Only approved generalized macros enter `RequestMacros.setApproved`. Matching
stays local, needs a strong phrase prefix or approved shortcut, and respects
the supplied caller and approved workflow scope. Existing pending/busy/ticket/correction/caret guards
still apply. Fragment acceptance adds literal wording without deleting any
operator facts; exact template completion and slash selection replace only
their proven prefix/shortcut or slash token. The current approval version is
checked before applying a visible suggestion, and
undo remains available. Malformed or unavailable learned data clears learned
suggestions, while built-in macros continue to work.

Optional insertion and explicit “Not this call type” feedback send only an
approved ID/version, event and random nonce, never the draft or caller identity.
Recent duplicate feedback is idempotent. Feedback is writing-use information,
not a posting receipt, automatic global rejection or authorization to promote
anything. Plain Escape is not negative learning. Periodic visible-page metadata
refresh and foreground refresh update the badge/approved set; unchanged data
does not repaint the composer, and the badge has a fixed width.

Rejecting a proposal is not undone by more repetitions. Disable removes an
approved macro from suggestions. Forget removes its wording and retains only a
set of suppression fingerprints so it is not immediately relearned. **Delete learning
data and pause** requires the typed confirmation `DELETE LEARNING DATA`, clears
the private patterns, approvals and feedback, rotates the origin salt, and
pauses collection. It does not delete original chats or alter built-in/team
macros. Inconsistent/unreadable stores require repair rather than destructive
automatic recovery.

## API and activation

The same-origin `/api/macro-learning` read and JSON mutations have host/origin,
content-type, bounded payload and exact-field checks. No action accepts a
customer destination, tool instruction, arbitrary path or caller draft. The
existing workflow executor is not an entry point for this feature.

The runtime advertises `private_macro_learning`. Older running services do not
show an unworking review control or start collection from new static files.
The feature is implemented and tested locally, not live-activated merely by
saving code. Obtain action-specific permission before restarting the service;
preserve active calls, in-flight work and unsent drafts. Never restart/replay
customer work to seed or test learning.

## Verification

Use `python3 scripts/safe_checks.py unittest` for the complete provider-free
suite, including `test_macro_learning.py`, `test_macro_learning_http.py` and
existing history/source/action isolation. The focused Python tests cover privacy,
threshold/dedup, concurrency, atomic saved review, exact approval versions,
caller/scope boundaries, duplicate checks, pause/forget/reset, source drift,
corrupt stores, same-origin protection and observer-failure isolation.

`node scripts/test_learned_macros.mjs` checks the approved-only browser matcher.
`node scripts/test_call_templates.mjs` covers whole-call priority, punctuation,
shortcuts, exact completion, retained facts, duplicate/ambiguity suppression,
caller/workflow scope and authorization isolation. With bundled Playwright on
`NODE_PATH`, `node scripts/test_call_templates_ui.mjs` exercises the real guarded
backend/page: collection/approval, live preview, shortcut insertion/undo,
preview/cancel/stale/atomic combine, cross-filter selection, legacy-service
compatibility and light/dark/mobile layout. Synthetic screenshots and measured
verification timing stay outside the repository.
With bundled Playwright on `NODE_PATH`, `test_macro_learning_ui.mjs` exercises
the actual page and real Python backend in a fresh headless browser. Its bundled
`fake_macro_learning_server.py` installs safe-check guards before imports, binds
an allocated loopback port, seeds only synthetic temporary history and forbids
all model/customer-action routes. It covers explicit saved review, approval,
insertion/undo, original draft/context preservation, the new-submission hook,
pending guards, stale saves, disable/pause/reset and responsive themes. Screenshots
remain outside the repository. Existing macro, readability, adaptive/compact
composer, submission and routing suites remain applicable.

November 30 local verification: 26 focused Python learning/API tests passed;
both guarded learning UI suites, common macro UI/readability suites, in-memory
template/learned/compound/common matcher checks, submission checks, catalog hash
validation, syntax/whitespace checks and all 17 routing / 9 fast-path regressions
passed. The full Python suite ran 1,363 tests with one failure and one skip.
The remaining failure is the unrelated `runtime-topics` section-reference hash
in `test_request_macro_sources` for Escalations. No owning business source or
its evidence file was changed for this feature; re-review that reference before
claiming full publication validation. The indexed-file publication guard passed,
but that is not a manual/untracked-file review or a GitHub publication receipt.

No production state was populated, no live tab was refreshed, and no service was
restarted during implementation. Publication stays with the existing 7 p.m.
America/New_York sync; private learning state never belongs in GitHub.

November 30 two-call/reminder follow-up: 28 focused Python learning/API tests
pass, including side-effect-free projection and explicit approval/combination
of older two-call collecting records. `scripts/test_macro_learning_nudge.mjs`
uses the guarded temporary Python fixture and a fresh headless browser to cover
one-versus-two calls, both eligible routes, non-modal display, stationary input,
focus/selection/context preservation, quiet repeated reads, Later/new-candidate
behavior, opening review while suggestions are visible, explicit approval,
unavailable data and six light/dark viewport layouts. Its only learning mutation
is the synthetic operator's explicit approval; it cannot use live customer tools.
Existing learning/template UI, composer layout/readability, matcher, submission,
catalog and routing/fast-path checks pass. The existing unrelated `runtime-topics`
source-evidence failure remains; no business source or evidence was changed.
