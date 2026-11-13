# Skill Router canonical source and publication

## Ownership

Canonical application repository: https://github.com/samgutierrez96/skill-router
(private). The active authoring and deployed workspace is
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

Never commit credentials, secrets, customer conversations, real caller fixtures,
observed customer cases, runtime state, logs, exports, screenshots, backups,
node_modules, or .venv. Use synthetic fixtures and reserved 555 phone numbers.
Keep .runtime and local credential storage ignored. Review added files and Git
history before a first publication; ignored files must not already be tracked.

## Validation

Run `python3 scripts/check_publication.py`,
`python3 -m unittest discover -s scripts -p 'test_*.py'`,
`node scripts/test_submission.mjs`, `python3 scripts/run_regression.py`, and
`git diff --check`. The current tests use the locally configured authoritative
skill packages; do not claim they run in a clean hosted environment without
installing those dependencies. Validation must not execute live sends or posts.
