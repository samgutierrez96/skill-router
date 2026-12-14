# Skill Router canonical source and publication

## Ownership

Canonical application repository: https://github.com/samgutierrez96/skill-router
(public, explicitly confirmed by Sam on December 14, 2026). The active authoring and deployed workspace is
`/Users/sam.gutierrez@opendoor.com/Documents/ChatGPT Work/Skill Router`.
The application source is at the repository root. The skill packages loaded by
registry.json remain owned by their active projects and the separate agent-skills
repository; do not duplicate or silently replace those sources here.

## Browser transport preference and timing

Follow the global `browser-navigation` skill when an owning workflow actually
requires live UI. Prefer the new ChatGPT Chrome integration only when the
executing runtime exposes its documented tools and satisfies that workflow's
background-window constraints. A connection in the desktop chat does not prove
availability in the project's app-server, CLI or legacy SDK worker. Sam explicitly
re-enabled Agent 360 on November 12, 2026. Use its configured MCP connection for
required browser steps in Router while native Chrome remains unverified; keep
sufficient direct connectors first and never replay pending customer actions as
part of reconnecting. Report an actual Agent 360 blocker if it cannot connect;
never configure the desktop extension as an invented MCP server. Browser
selection and timing guidance live in the shared skill and owning projects,
not a Router-authored business-rule overlay. Existing direct-connector and
no-browser fast paths are unchanged. See `design/browser-navigation.md`.

## Live-work isolation — November 16, 2026

Maintenance approval is not permission to operate live tickets or the user's
browser. Do not stop/replay requests, reload an active work tab, or restart the
service without explicit action-specific permission. Use isolated synthetic
fixtures and `scripts/safe_checks.py`; never test by attaching to working Chrome.
Server imports must not initialize or rewrite persisted state. Bind each draft
edit to its ticket, originating request and draft version; reject mismatches and
stale saves. Background completion updates its original record only, never the
current ticket. Preserve unaffected fields and existing unsent work. A local
draft receipt is separate from a reusable-source-save receipt. Prefer zero-model
direct saves, existing context reuse and focused checks over repeated generation.

Maintenance explanations, diagnostics, test prompts and display/status-repair
instructions belong in Codex or isolated fixtures, never in production customer
conversations through the UI, `/api/run`, or another transport. A prompt that
makes no tool calls still changes saved chat history. Do not use Sam's working
composer to run agent-generated maintenance or display-only follow-ups.
After the authorized live action is verified, stop. A cosmetic warning,
completion badge or output-format issue is reported in Codex and tested in
isolation, not fixed by another live prompt, regeneration, repost or repair
without explicit direction for that action.

An explicitly authorized live run stays within the exact saved request, caller,
ticket/workflow and actions Sam placed in scope. Retain that original binding
before acting and verify it again immediately before submission; never derive
the target from whichever record is now open. A valid binding is not authority
to choose an unrelated conversation. A changed or uncertain target stops work
and is reported here, without a substitute submission. Never repair a misplaced
message by adding more prompts to either chat, rewriting history, deleting a
conversation or marking it handled. Report the mistake in Codex and obtain
direction for the exact repair. Preserve unrelated chats and unsent input.

## Direct-source correction boundary

Skill Router owns transport, request state, source ownership checks and verified
save receipts, not a second set of workflow instructions. Zendesk, XA Notes,
Escalations, Account Merge and Agent Verification use their registry-selected
Codex sources. Resolve editable owners from the existing agent-skills provenance
inventory; do not infer them from filenames or create a Router rule overlay.
Save reusable workflow corrections in their owning project, skill or registered
agent file. An application bug belongs in this repository, not a skill rule that
works around it. Unknown ownership, conflicting copies and incomplete validation
must stop a verified-save claim. Keep source content, canonical local mirrors and
inventory hashes consistent; do not publish during ordinary daytime saves.

## Pending-choice UI invariant

Finite answers offered by a workflow must render as buttons through the shared
pending-question controls, regardless of which workflow contains the question.
Explicit question-and-answer lists take precedence over prose compatibility
matchers; do not require an exact identity-question phrase. Keep independent
decisions separate so selecting a primary email cannot also confirm identity.
Unknown facts retain text entry. A choice continues only the retained caller or
workflow, under existing stale/duplicate/action-authorization guards; opening a
saved question performs no action. Regressions must cover Notes, retained tasks
and Escalations, not just a single screen or sentence. Workflow answer-generation
instructions belong to their registry/inventory-selected source, not this file.
Unresolved posting outcomes and their actual blockers must remain visible above
the note, not only inside collapsed context or a generic attention badge.
Operator input requests such as “Please provide…” do not require a question mark
to open the shared reply controls. Reported non-posting and unconfirmed outcomes
must stay distinct; neither prose nor a missing receipt proves a successful post.
When reply controls present a pending question, keep the full original response
collapsed instead of expanding a duplicate question above the reply box. Preserve
copyable notes and a visible, concise posting outcome/blocker; do not repeat listed
questions and choices inside that blocker, including single-decision follow-ups.

## Cross-workflow attention recovery — November 19, 2026

Needs-attention recovery is shared across Zendesk, Notes, Escalations, account
merges, verification and other retained workflows, not a Notes-only exception.
Keep unfinished saved conversations discoverable across days through the shared
attention filter and count. Opening/filtering saved work performs no action.
An explicit continuation such as `proceed` binds to that selected conversation's
original ticket/caller/workflow, posting intent and receipts, never the most
recent unrelated active record. Reconcile uncertain outcomes before any write;
continue only remaining authorized steps under the selected owning source.
Keep a repairing conversation discoverable while it runs. Preserve concrete
missing-fact/access/action-outcome blockers instead of clearing attention to
make the queue look finished. Local Mark handled is not a posting/send receipt.

Saved note status may refresh through a bounded, read-only OpsHub check when
the original pending call is opened or visible, including shared focus/history
refreshes. This is automatic status, like Zendesk ticket status; do not add a
separate Check note status button or require a click to discover a posted note.
This is not a workflow continuation: never generate, post, edit or replay an
action to discover its outcome. Verify the original caller, full saved note and
call-time evidence before recording a checkmark. Repair only that frozen
request/version; retain unrelated questions, source/correction blockers and
unsaved edits. A matched note does not prove another workflow step completed.
Honor the actual OpsHub MCP response schema: WebCustomer.phone_numbers can be
a formatted String; legacy lists are compatible, not the only accepted shape.
Verify the current customer after normalizing the search contact. A blank
name/email is not a missing identity when the current full caller phone matches.
The shared note-status path covers Call notes and Escalations; do not gate
verified note badges to `xa-notes` alone. A note read-back can settle the note
without settling Slack delivery. Keep original note/Slack copy boxes, independent
questions, multi-customer target ambiguity and concrete remaining blockers.
Update only the originating idle workflow/request/version; background receipt
completion must not navigate, overwrite edits, or replay a posting action.

## Recovery carries verified case identity — November 20, 2026

A fresh recovery or verification session must reuse the caller and property the
retained request already verified. Record that identity from the message the
workflow itself composed, which the owning skill requires to carry both the
caller link and the property link. Do not let a new session re-derive identity
from a search hit; a property-linked contact is not automatically the caller.

Incidental Slack links gathered during thread and research checks are unverified
search hits, not evidence that this request already has a submitted ticket. Keep
them labelled as such, and never let a lookup result stand in for this case's
artifact or change which customer a note is posted to. Recovery must not close
as complete on a note that reached none of the callers the request already
verified; keep such a note visible as audit evidence instead.

## Daytime work and end-of-day integration

Sam updated this workflow on October 28, 2026: save changes locally immediately.
Perform lightweight checks and any functional checks needed for safe local use.
Batch publication validation, focused commits, pushes and main integration in the
existing 7 p.m. task. Do not commit or push every daytime edit, or update main
during routine daytime work. Publish sooner only when Sam explicitly requests it.
Report daytime changes as saved locally and awaiting the scheduled sync.
This supersedes earlier instructions to commit and push each routine edit.

The existing daily GitHub task runs at 7 p.m. America/New_York and includes both
this repository and samgutierrez96/agent-skills. Sam authorizes that task to
commit remaining reviewed work, push working branches, validate, and integrate
reviewed changes into main at end of day, respecting protection and required PR
checks. Fetch before reconciliation. Prefer safe fast-forward integration; if a
PR is required, create or update it and merge only after required checks pass.
Never force-push, discard unrelated work, resolve conflicting authoritative
copies by guessing, or bypass branch protection. A pushed branch or open PR is
pending integration, not an updated main branch. Verify remote commits and
content after each push or integration.

## Publication exclusions

Sam excludes Skill Router presentation and meeting documents from GitHub.
Keep the local files, including `design/skill-router-product-requirements.md`
and the Word documents in the sibling `Meeting Materials` folder. Do not copy
them into this repository or include them in the daily synchronization.
Presentation/meeting folders and slide decks are local-only; application
documentation and implementation design references remain eligible for review.

Never commit credentials, secrets, customer conversations, real caller fixtures,
observed customer cases, runtime state, logs, exports, screenshots, backups,
node_modules, or .venv. Use synthetic fixtures and reserved 555 phone numbers.
Keep .runtime and local credential storage ignored. Review added files and Git
history before a first publication; ignored files must not already be tracked.

## Validation

Run `python3 scripts/check_publication.py`,
`python3 scripts/safe_checks.py unittest`,
`node scripts/test_submission.mjs`, `python3 scripts/safe_checks.py regression`, and
`git diff --check`. The current tests use the locally configured authoritative
skill packages; do not claim they run in a clean hosted environment without
installing those dependencies. Validation must not execute live sends or posts.
