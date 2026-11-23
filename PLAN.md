# SMS send round trips — plan, November 19, 2026

Sam asked for the SMS send to be faster, on the condition that the ticket update
and the sent message stay identical. This is the call inventory for one SMS send
(`sms_reply`, `opendoor_webhook` route) and what each option preserves.

## Where the wait is

| Step | Requests | Work |
| --- | --- | --- |
| `context(force_schema=True)` | 8-9 GET | ticket, `/users/me`, requester, ticket form, ticket fields (1-2 pages), custom statuses, comments, SMS webhook |
| `create_rule` | 1 POST | the one-use SMS trigger |
| `put_submission` | 1 PUT | the ticket update, public comment and tag (this is the send) |
| `disable_rule` | 1 GET + 1 PUT | confirm, then disable the temporary trigger |
| `_verify` | 3-6 GET | audits, ticket, webhook invocations and attempts |

15-19 sequential requests. After the reported-ceiling pacing change (~0.15s per
call instead of 0.5s) the remaining cost is the number of round trips times
Zendesk's own latency. No single step is redundant; several are independent.

## Options, in value order

**A. Overlap trigger cleanup with verification.** `disable_rule` and `_verify`
touch different things (a trigger versus audits, the ticket and the webhook
receipt), so the two round trips look like they can move off the operator's
critical path. Roughly 1-2s of a 6-10s send.

Reading the code changed this from "free" to "needs a scoped change". The cleanup
result is not just a return value: `_state` persists `sms_cleanup_pending`, and it
deliberately refuses to write once the row is `confirmed` ("a later timeout can
never erase a verified receipt"). Today the flag is written before `_verify`
concludes, so it always lands. If cleanup is merely moved to a thread, it can
finish after `_verify` has confirmed and its write is then correctly skipped -
which would silently drop the "your temporary SMS rule is still active" warning
that matters when cleanup actually fails. Preserving behavior needs `_verify`
split into read-then-conclude (join before the conclusion), or a narrow field
update that bypasses the confirmed guard for that one additive key, plus a second
transport instance so the cleanup thread does not share one `api` opener.

Not worth doing blind in a send path for ~1-2s. It is a real, bounded piece of
work with its own test plan, not a one-line move.

**B. Reuse the reviewed form schema at submit.** The submit-time context re-reads
the form, the whole field catalog and the custom statuses that the operator's
review had just loaded and that are already stored on the action row. Reusing
them removes 3-4 round trips (~2-3s). The ticket itself is still re-read and
`safe_update` + `updated_stamp` still protect the write, so the sent message and
the ticket update are byte-identical. What is given up is the explicit
"the form configuration changed between review and approve" re-check. A test
pins the forced re-read, so this is a deliberate decision rather than a
refactor, and it is the only option that weakens a verification guarantee.

**C. Drop the pre-read in `disable_rule`.** Saves ~0.5s; the pre-read is what
confirms the stored trigger id is still ours before disabling it. Low value for
a real, if small, risk.

**D. Read fewer audits.** Payload only, not round trips. Marginal.

## Recommendation

Do A: it needs no change to what is verified or sent. Treat B as the item worth
deciding on if 2-3s matters more than the form-change re-check, since the send
itself is unaffected either way. Leave C and D alone.

Nothing here is implemented yet; the operator's answer on B is the gate.

# Stationary ticket composer — November 17, 2026

Implemented locally on `codex/work`: ticket navigation now anchors the composer
through first-message loading, message review and saved drafts. Help retains its
slot regardless of disposition-dock presence. Short-window ticket readers shrink
without pushing typing controls below the viewport. Non-ticket content-following
placement stays unchanged. A static loading placeholder uses existing brand
surfaces; no action, persistence, transport or workflow source is changed.

Frame-sampled synthetic switching passes in both themes/five sizes, alongside
empty-state, dock, tabs, adaptive-composer, 719 isolated Python tests, submission,
routing/fast-path and syntax/whitespace checks. Existing navigation assertion at
line 90 independently fails inside previously collapsed draft context; reproduced
with new layout rules disabled. Details are in README/PUBLICATION_STATUS.
No live browser/ticket/restart/reload; activation is the operator's next normal
refresh after preserving unsent work. Publication stays with the 7 p.m. task.

# Adaptive composer and receipt-consistent outcomes — November 12, 2026

Implemented locally. The reading surface now takes only its natural content
height for short results, keeping the existing action panel/composer directly
below them. Long results shrink to available space and scroll above the same
controls at the viewport bottom. Empty/home behavior stays unchanged. CSS flex
sizing adapts to expanding context, editing, textarea growth and resizing; no
controls are cloned/reparented and no new action handlers or stored state exist.

Escalation outcome headings and sidebar labels now share receipt-backed display
evidence. A posted_note receipt overrides an outdated slack_sent stage's pending
label and suppresses its routine duplicate-post prompt/button. Stored stages and
receipts are not rewritten. Bare IDs, prose and user reports cannot create green
posting checks; absent receipts retain pending/verification. Explicit revised-
draft posting, independent input requests and source-refresh guards remain.
Blocked instruction saving remains distinct from an already confirmed note.

Owner: samgutierrez96/skill-router, root application sources, codex/work. Fetched
origin/main (0e04bbd); history-view.js and sidebar.css matched it byte-for-byte
before editing. Preserved the accepted local verification/task UI changes in
index.html and unrelated work. No owning workflow/skill or backend was changed.

Synthetic adaptive-composer checks cover five sizes including a tall desktop,
both themes, short/long results, expanding/collapsing context, growing input,
resizing, stale stage/positive receipt, missing receipt, source-save blockers,
independent questions, source-refresh isolation and zero operational requests.
History, submission, sidebar, draft-tabs, ticket-dock/submission/completion,
sent-reply recovery, workflow/pending/verification choices, Pricing-field,
composer, theme, home/activity and reply-navigation checks pass, plus all 557
Python tests, 17 routing/nine helper cases and syntax/whitespace checks.

Static service HTML/CSS/JavaScript matches source. No live sends/posts, customer
record changes, instruction saves, model calls, server restart or forced browser
reload. Saved locally; publication validation, commits/pushes/main integration
remain with the existing 7 p.m. America/New_York synchronization task.

# Less-scrolling workspace pass 2 — November 11, 2026

Implemented locally. Zendesk draft pairs use full-width Customer reply / Internal
note tabs at all window sizes. Tabs stay reachable within long drafts, support
keyboard navigation and keep independent reading positions. Both existing card
elements, Copy/Edit controls, source serialization and submission handlers remain
in place. Viewing a different draft does not change the selected delivery mode
or complete an edit. Shared no-reply detection defaults placeholders to the note
with a small notice; the reply tab stays available for inspection/editing.

Verified customer context is expandable. Matching drafted messages start compact;
new/undrafted messages stay open with their drafting action visible. Manual
expansion follows only the same verified message. Newer local read-only polling,
freshness guards and unavailable-refresh feedback are preserved, not replaced.

Up to 50 tickets retain draft selection, independent reading positions and
unfinished/completed local edits in session memory only. Restoration requires
the same ticket AND exact original draft source; new source versions cannot be
overwritten by stale view state. Reopening/restoring does not send, post, prepare
approval or save an instruction. Done retains its existing explicit correction
review behavior, including completed-only evidence and case-only scope.

Reconciled fetched origin/main (8083ec0), prior pass 1, accepted empty-state and
message-preview changes and newer concurrent live-message work on codex/work.
Owning workflow instructions/backends are unchanged. New synthetic draft-tabs
checks cover exact copy/edit/serialization, keyboard/contrast, per-tab position,
same-source ticket isolation, new-source reset, compact/new-message context and
four sizes in both themes. Submission/recovery, exact-note fallback, live-message,
ticket review/empty-state, automatic/inline corrections, draft-first/inline save,
composer, shared workflow/pending-outcome, theme/readability and Pricing-field
checks pass, plus 540 Python tests, submission checks, 17 routing/nine helper
cases and whitespace/syntax checks. No live customer/source/model actions.

Saved locally. Static service files match source; existing tabs are not refreshed
automatically. Refresh only after saving any browser-only edits: session view
state survives navigation, not a page reload. Publication remains with the
scheduled evening sync; no commit, push or main integration performed.

# Less-scrolling workspace pass 1 — November 11, 2026

Implemented locally after layout review. Zendesk submission now has one compact
surface above the composer: delivery/proposed-status summary, Disposition,
Review submission, visible outcome/blocker and the existing Next open ticket.
The retained form opens in a focused dialog; the same guarded Review button
moves into its fixed footer and returns to the dock on close. Exact-payload
approval remains separate; Back to edit restores the form and its selections.
Unconfirmed attempts expose the existing verification path rather than another
submission. Closing/opening the form does not reload, reset, prepare or submit.

This pass does not add draft tabs, collapse customer messages, change workflow
instructions, or alter existing next-ticket handoff behavior. Stale controls are
bound to their originating panel/ticket; replacing output removes the old form.
Source ownership/history was reconciled against fetched origin/main (8083ec0)
on codex/work. The existing submission JavaScript/CSS matched main byte-for-byte
before editing; unrelated local index.html changes remain preserved.

Validation: isolated ticket-dock, submission, completion, sent-reply recovery,
ticket-review, draft-first-save, shared workflow-dock, pending-outcome,
reply-navigation, Pricing-field and theme browser checks; all 536 Python tests;
submission checks, 17 routing/nine helper cases and whitespace/syntax checks.
Long-form/light/dark/short/narrow screenshots were inspected outside the repo.
No live customer reads, sends/posts, model calls or server restart were needed.
Static local service files match the edited source; refresh when there are no
unsaved edits. Publication validation, commit/push/main integration remain with
the scheduled evening sync. Saved locally, not GitHub-synchronized.

# Less-scrolling workspace concept — November 11, 2026

Phase one: isolated, fictional-data layout concept saved in
`design/workspace-layout.html`, with the proposal and implementation acceptance
checks in `design/WORKSPACE_LAYOUT.md`. Full-width draft tabs, compact customer
context, fixed review/disposition controls, focused exact-review dialog and
verified-completion placement are demonstrated without changing the live app.
Missing-input and unconfirmed states retain visible blockers. All displayed
receipts/actions are explicitly simulated; no operational endpoints are used.

Reviewed against fetched origin/main (8083ec0) on codex/work; this PLAN baseline
matches main and unrelated existing edits are preserved. Opendoor brand guidance
informs colors, typography and restrained surfaces. Fixture-only browser checks
cover five states, long/no-reply variants, both themes, four window sizes,
keyboard/focus, draft retention and no network actions. Prototype validation is
separate from live-app integration validation. Layout review comes before live
implementation. Local save only; publication awaits scheduled evening sync.

# Shared merge-choice output and continuation controls — November 6, 2026

Implemented locally. The registry-owned shared merge skill now emits explicit
finite answer lists in every containing workflow, with independent groups for
several required decisions. Installed source, agent-skills package and inventory
hash match. Router owns the shared list renderer, independent-selection review,
compatibility for saved same-person/separate-customer prose, and the durable UI
invariant in AGENTS.md; no parallel merge-policy source was added here.

Validation passed: synthetic browser choices in Notes, retained tasks and
Escalations (both identity answers, uncertainty, reopening, caller/workflow IDs,
independent decisions, duplicate/stale controls), confirmation/list unit checks,
submission checks, 120 focused Python tests, 17 routing and nine fast-path cases,
both skill validators, source/mirror/inventory readback and both whitespace checks.
The running local app serves the exact updated HTML. No live merge/post/send or
model behavioral evaluation ran. Refresh the browser to load the UI; publication
and full end-of-day checks remain with the existing 7 p.m. synchronization task.

# Correction recovery loop — November 4, 2026

Implemented locally: re-enable Update/Create draft after settled requests and
conversation switches using authoritative returned ticket state, retain the
latest rejected correction, and recognize direct operator fact corrections as
isolated draft edits. Busy/duplicate guards remain. Synthetic browser coverage
includes stale-cache/failed-refresh recovery and one draft-only resubmission;
Python coverage preserves the stale primary action session while a changed-source
fact correction uses a separate draft session. The owning Zendesk source and
canonical adapter separately clarify manual ranked assignment and handoff scope.
No workflow overlay, fixed personal list, customer write or action replay added.

# Automatic review of completed draft corrections — November 4, 2026

Status: implemented locally; synthetic regression checks pass. The idle local app
was reloaded and its runtime capability and served UI verified read-only. Live
model classification quality and production latency remain unmeasured.
Owner: samgutierrez96/skill-router, application root, current codex/work branch.
Workflow rules remain in the registry/inventory-selected project, skill or
registered agent source; no Router instruction overlay or fixed business rules.

## Intended behavior

A completed operator draft correction should not require a separate save command
or future-use button. Review the correction automatically, then save only its
verified reusable portion through the existing guarded owning-source transaction.
Keep the revised draft usable independently of whether the future-use save passes.
Do not describe merely edited draft text as a saved instruction.

## Implementation sequence

1. Add a shared, conversation-bound correction-review entry point. Cover actual
   chat revision requests and changed copy-box text completed with Edit -> Done,
   across the five existing supported workflows. A no-op Done, new customer case,
   quoted instruction, question/review, or restored history is not a new correction.
   Preserve explicit this-case-only / do-not-save scope. Draft-only/no-send limits
   still prohibit customer actions; do not confuse those with do-not-save.
2. Reuse the existing tool-free owning-source planner and guarded save path.
   Supply the operator request, before/after draft and exact selected conversation.
   The planner owns reusable versus case-only meaning; transport regexes must not
   become workflow policy. Reusable updates require exact owner, related-rule
   review, canonical-copy reconciliation, inventory hashes, validation and readback.
   Already-covered guidance needs verified source evidence, not another rule.
   Ambiguity/conflict/unknown ownership stays visibly blocked or asks one focused
   question; never guess a rule or make an unregistered agent writable.
3. Preserve the draft-first UX. Show revised drafts immediately when supported,
   with future-use review pending separately. For direct text edits, retain the
   exact edited text rather than regenerating it solely to save guidance. On Done,
   coalesce the completed edit batch; do not save every keystroke or overlap source
   writers. Bind completion to the original output/conversation so navigation,
   later edits and pending saves cannot overwrite another draft or show a stale
   receipt as coverage of newer text. Preserve manual preview/retry controls for
   blocked reviews and intentional source-only changes.
4. Route all automatic reviews through a non-operational path. Never resume a
   completed action or pending send/post, create a Slack draft, merge profiles,
   reassign tickets, submit, close or publish as a side effect. Explicit execution
   commands keep their separate authorization checks. Maintain caller isolation,
   cancellation, duplicate/concurrent request protection and honest recovery.
5. Show distinct outcomes: reviewing; saved locally and verified; already covered
   with evidence; current case only; needs clarification/blocked; stopped or
   unconfirmed. Keep the draft available for every outcome. Update help text and
   documentation so the future-use button is not presented as normally required.

## Acceptance checks

- Chat wording/formatting correction without save words reaches guarded review.
- Direct changed Edit -> Done does the same once, without rewriting the text;
  unchanged Done, typing and restored history do not trigger writes.
- Changed names, addresses, dates and case outcomes remain case-only; a mixed edit
  saves only independently supported reusable guidance, never customer data.
- Existing guidance produces verified coverage without another source mutation.
- This case only / do not save skips durable changes. Explanation-only questions,
  new callers and quoted customer commands do not enter automatic save review.
- Unknown owners, conflicting copies, failed validation/readback and missing
  syntax validators cannot produce a verified-save claim.
- Save failure, cancellation or disconnect preserves corrected drafts and reports
  the actual save state. Repeat/retry/concurrent requests cannot duplicate writes.
- Subsequent edits during a pending save require their own current evidence;
  navigation cannot change another conversation's draft or receipt.
- All five registered workflows remain isolated from completed/pending customer
  actions. Use only synthetic fixtures and mock connectors; no live sends/posts.

Run focused Python routing/source-save tests and browser tests first, then the
required repository regression suite. Verify the running local app loads the
updated capability before claiming deployment. Save locally immediately;
publication checks/commits/push/main integration remain with the scheduled sync.

## Implementation notes

Chat revision intent in a bound existing conversation now automatically enters
the guarded source-correction lane without requiring save words. Zendesk retains
its draft-first path and preserves the customer reply on internal-note-only edits.
Other registered workflows revise existing text in the tool-free worker rather
than resuming a completed operational session. New callers, display/review-only
questions, execution commands, explicit case-only/preview-only/no-save scope and
unknown conversation references retain their separate boundaries.

`automatic-corrections.js` serializes completed direct edits through the existing
preview/apply APIs. It coalesces superseded previews, preserves exact draft text,
supports an explicit case-only checkbox and stopping before a source write, and
binds receipts to the specific rendered edit. A pending older save cannot claim
coverage of a newer edit. Manual source review/retry remains available. Existing
ownership, syntax, privacy, canonical/hash reconciliation and readback checks are
unchanged; no separate workflow instructions were added to the Router.

Validation uses synthetic drafts, source fixtures, mocked connectors and local
browser fixtures, not live customer requests or source-save replays. Reload checks
confirmed no running requests/tickets/notes or unresolved ticket writes and
unchanged persisted conversation-state hashes. Refresh the Router browser tab to
load the automatic-review controls. GitHub publication remains separate.

# Draft-first delivery and independent save status — November 4, 2026

Implemented in the active Router: existing streamed requests emit a complete
supported draft pair before source planning/writing, persist a pending checkpoint,
then settle the guarded save and its receipt. Current-draft correction intent or
an accepted inline draft-refresh preview is required; source-only requests retain
their no-draft path. Inline accepted proposals are reused without replanning.
Copying/switching chats is available during save review; request completion still
tracks the save so stops and duplicate protection remain meaningful. This does
not launch autonomous jobs, send messages, post notes or expand source ownership.

Held-save tests cover early pair availability, one generation, pending/verified
separation, blocked saves, cancellation, disconnects, operator edits and navigation.
Read-only source integrity and owning-workflow fact/conflict checks remain before
early delivery. Production speed/token savings remain unmeasured; publication
and idle local deployment verification are recorded in PUBLICATION_STATUS.md.

# Company knowledge and conflict resolution — November 4, 2026

Implemented locally: project-owned intent recognition/KB conflict checks,
inventory-backed combined company saves, local-only shared-knowledge ownership,
dependent-workflow review/leases, source/hash readback and reviewed-workflow receipts.
Business scope can expand once from the workflow-only planner without introducing
Router business rules. Missing evidence blocks definitive policy saves. Requested
drafts remain a separate isolated read-only path, including semantic-conflict cases;
physical ownership/validation failures do not authorize use of an unverified source.
No automatic send/post, customer-record change or publication was added.

Verification uses synthetic source transactions, rollback/concurrency checks,
same-turn draft tests and the existing browser/transport regressions. Real-ticket
research quality and end-to-end latency require subsequent live observation; tests
do not establish that every natural-language conflict can be detected. Local
deployment/publication results are recorded separately in PUBLICATION_STATUS.md.

# Zendesk ticket-bound review and submission — November 3, 2026

Phase one is implemented locally: active-ticket picker, exact-ticket read and
identity display, bounded server-held evidence, one existing draft-only run and
local reply/internal-note editing. Authentication and live lookup/drafting were
subsequently confirmed by the operator. Creation channels do not select delivery.

The internal-note phase is now implemented: exact-body review/approval, verified
agent/requester state, collision-protected private comments, a durable private
action journal, audit readback and read-only recovery. Router owns this narrow
transport; no connector cache, canonical Superdojo file or workflow skill was
edited. Live verification checked the operator identity, not a customer write.
Synthetic tests cover the update/receipt path; first live posting requires the
operator's explicit approval of a real note in the interface.

The next step is now implemented locally: verified in-thread email or private
note, conditional form dispositions and explicit Open/Pending/Solved/custom
status in one approved update. A status/disposition-only path avoids reposting
an already-handled message. Email is disabled without verified delivery evidence;
metadata, required fields, exact selections and fresh recipients are rechecked.
Notification evidence is separate from confirmed comment/field/status results.
The existing action journal prevents retries of uncertain attempts, and recovery
is under More options. Live checks are read-only; first real combined submission
requires operator approval. SMS, attachments, requester/recipient/form edits,
bulk work and reply-plus-private-note bundles remain outside this release.

Keep business wording/retrieval in Zendesk's owning project; Router owns only
selection, evidence transport, review state and verified execution controls.
Measure draft latency/model calls/tokens, edit rate and receipt-verification time
before claiming an efficiency improvement. Local saves await the scheduled sync.

# Call-notes session reuse — October 28, 2026

Implemented in the canonical Skill Router source on `codex/work` after fetching
origin and confirming no newer main commits. Preserve the existing local work;
publication remains assigned to the daily 7 p.m. America/New_York sync.

1. Decouple the blank workspace/new caller from the retained native notes thread.
   New chat and Next caller reuse a ready notes session; each caller retains a
   distinct call ID and history row. Escalations and Zendesk behavior stay as-is.
2. Fingerprint the same local project/skill/agent instruction inventory used by
   correction saves, plus configured owning notes/shared merge sources and runtime
   configuration. Content, additions and removals determine freshness.
3. Rotate before a settled new caller when instructions changed, context reaches
   80% of a reported window, or the operator explicitly resets. If no window is
   reported, use 100,000 reported context tokens; if context is unmeasured, use
   40 calls. Cumulative billing usage is never a context-size estimate.
4. Preserve original handles, request IDs and receipts on rotation. Pending
   questions/uncertain actions block replacement; follow-ups retain caller identity.
5. Show session/context status in call notes and refresh metadata on focus/every
   30 seconds while visible. Source fingerprinting is read-only; it does not choose
   where a correction belongs or change the owning instructions.
6. Validate with isolated synthetic HTTP, state and page-handler tests and routing
   regressions. Reload the local service only while idle; preserve runtime state.

Earlier plans below are historical where they describe New chat resetting notes.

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
Publication remains deferred to the existing 7 p.m. synchronization task.

Earlier implementation notes follow for context; the prior statement that XA
execution remained unchanged is superseded by this extension.

# Current implementation — October 28, 2026

## Acceptance boundaries

- Zendesk requests enter their actual Codex project unchanged. Router adds no retrieval, stopping, drafting, correction or tool-selection instructions.
- Native project instruction loading is verified. Existing legacy/stale sessions cannot silently continue or reset; history and action receipts stay intact.
- Correction saves are verified from local file changes, not a model-authored receipt requirement. Presentation validation does not certify factual correctness.
- History navigation/search uses saved metadata and text locally, without model calls or external actions. Notes, escalations, tickets and other/unknown workflows stay distinguishable.
- Call notes and escalations retain their existing execution behavior during this first Zendesk cleanup.

## Implementation steps

1. Add a native-project-only execution path, source fingerprint checks and explicit clean-session migration.
2. Remove Zendesk prompt wrappers and schema directives; preserve transport/session/cancel/dedup functionality.
3. Add persisted display titles/pins, workflow-aware conversation grouping, full saved-text search and matching-turn navigation.
4. Build accessible, responsive sidebar filters, search previews, date groups and conversation actions.
5. Validate exact outbound prompts, legacy/stale-session safety, correction verification, history persistence/search and real UI handlers with isolated fixtures. Do not replay answered customer tickets as old-state proof.
6. Review changes, show the UI, and update the idle running service only after checks. Preserve unrelated work. This local Router project has no configured Git remote; the separate agent-skills repository owns reusable skill sources, which this implementation does not change.

## Local implementation result

- Project-native Zendesk boundary, explicit legacy/stale-session clean starts and passive source-save verification implemented.
- Display-only workflow filters, full saved-text search, matched-turn navigation, date groups, local rename/pins and responsive layout implemented.
- Functional checks cover exact native input, source-change/session guards, persistence and isolated browser behavior. The native smoke check is tool-free; general live ticket parity is not claimed.
- Local rollout completed after idle-state checks; all existing saved runs, ticket/action records and hidden-history settings were preserved. GitHub publication is deferred to the existing 7 p.m. synchronization task under the October 28 updated standing preference.

## Earlier plan (historical)

# Skill Router — Implementation Plan

## Guiding decision

Build a separate local web application. Codex skills are the canonical source. The core is provider-neutral; agent-specific integrations are adapters.

## Performance principles

- Keep the skill index in memory after startup.
- Use deterministic local routing before considering any model call.
- Render the selected skill immediately, then prepare the handoff.
- Make one agent execution call in the normal path.
- Send only relevant sections, not the entire skill file.
- Measure warm routing latency, cold startup time, handoff size, and agent response time separately.

## Phase 0 — Foundation

- Create the standalone project folder.
- Add a local registry for skill source paths and trigger patterns.
- Define the internal skill model: id, name, source, triggers, output contract, version, and indexed sections.
- Add a safe path policy so the app reads only explicitly configured skill files.

## Phase 1 — Indexer and validator

- Read frontmatter and Markdown headings.
- Split each skill into addressable sections.
- Compute content hashes and modification times.
- Validate required metadata and output contracts.
- Persist only the index metadata and section map; do not persist customer input.
- Add a refresh command and a file-watcher path for development.

## Phase 2 — Deterministic router

- Normalize input text.
- Detect direct signals such as ticket IDs, `iwt`, `rental scam`, `escalate`, and `severity`.
- Score skills using trigger weights and section matches.
- Return the top match plus alternatives and reasons.
- Require manual confirmation when confidence is low or two skills are close.
- Target under 100 ms for warm local routing.

## Phase 3 — Local user interface

- Add one primary search box.
- Show skill suggestions with confidence.
- Show the selected skill, source path, version, and relevant sections.
- Add a compact provider-neutral prompt preview.
- Add copy-to-clipboard.
- Add a source-file link for inspection.

## Phase 4 — Output contracts

- Add XA note validator for the five required fields and blank address/follow-up fields.
- Add escalation brief validator for severity, target, impact, issue, and ask.
- Add Zendesk handoff validator for ticket context, retrieval steps, and limitations.
- Display validation warnings before copy.

## Phase 5 — Provider adapters

- Define a common adapter interface: `prepare`, `send`, `status`, and `result`.
- Start with copy-only mode so the product remains agent-agnostic.
- Add Codex adapter when the local SDK/interface is selected.
- Add Cursor and ChatGPT adapters only behind the same interface.
- Keep provider-specific instructions out of the routing core.

## Phase 6 — Verification and hardening

- Test representative inputs for all three skills.
- Test skill edits, malformed edits, missing files, and ambiguous matches.
- Measure warm/cold routing latency, context size, and end-to-end output time.
- Confirm the normal path uses one agent call.
- Confirm the existing XA Command Center remains unchanged.
- Add a small audit log containing only skill IDs, versions, and timestamps.

## Initial examples

| Input | Expected route |
|---|---|
| `iwt reschedule seller` | XA notes |
| `rental scam Facebook 1200 sent` | XA notes |
| `ticket 4910953 asking about assessment` | Zendesk |
| `customer wants to know where offer stands` | Zendesk |
| `API error affecting three customers` | Escalation |
| `seller threatening to churn, SLA breach` | Escalation |

## First implementation slice

The first coding slice should implement only:

1. Project scaffold.
2. Skill registry.
3. Markdown indexer.
4. Deterministic router.
5. Minimal search UI.
6. Skill source/version display.

It should not yet attempt live Zendesk, OpsHub, Slack, or browser actions.
