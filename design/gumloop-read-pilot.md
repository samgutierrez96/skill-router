# Local Gumloop read-only pilot

## Automatic inbox drafts

Zendesk inbox → Automatic drafts → Agent 360 (default), Gumloop, or Experiment →
Apply. The server owns the setting across tabs and restarts. Changing it never
starts a draft. New eligible automatic draft claims take the saved mode under
the existing ticket lock, after access, freshness, duplicate and reuse checks.
Experiment alternates distinct tickets starting with Agent 360. A ticket keeps
its assignment through follow-ups in that experiment, including after reload.
No second arm runs on the same message. Manual Next check remains independent.
No client-supplied trial override is accepted on automatic work.

The current manual-only worker cannot serve automatic work. Before enabling
the two paid modes, obtain separate rollout authorization, replace its manual-only
restriction with explicit permission for verified, server-bound, read-only Router
inbox drafts under operator opt-in (marker ROUTER_INBOX_READ_ONLY_V1). Keep the
manual scope, origin, identity, read-only, evidence and stop rules. Verify the
deployed version, model and exact prompt hash and reconcile the private deployment
including workerContract.automaticInboxDrafts=true. Never set this flag to
represent desired rather than verified capabilities. A missing capability keeps
the default; losing approval after activation pauses new automatic drafts until
review or switching back to Agent 360. No automatic failover or replay.

The latest experiment separates initial drafts and follow-ups. Only observed
calls to the assigned browser qualify. Completion means an unblocked draft pair,
not accuracy. Median time is from the admitted draft runner to the returned pair,
not inbox discovery or raw browser latency. Count only reported credits and show
cost coverage. Rate the latest visible draft pair in the inbox after review;
unrated results remain unknown. Summaries use retained local request receipts;
deleted histories are not permanent benchmark storage. Changing away from the
experiment retains its summary until the next experiment begins. These observations
are not the controlled paired comparison below.

## Router: Next check

After loading the updated service and UI, select **Gumloop · Trial** next to
**Check for new replies** on a Zendesk ticket. This selects the browser for
one manual draft only. The control resets to Agent 360 on click or a change
of ticket. It does not opt the inbox, automatic drafts, ordinary prompts,
edits, actions or retries into Gumloop. An older service hides the control.
The normal preview, access recheck, saved history, reuse rules, evidence
expiry, instruction sources, planner and draft effort still apply. A reusable
draft can finish without a model or browser. Do not force another paid read.

The server accepts the option only on the exact draft query and matching
server-held review. Trial sessions have a separate continuation key. The
worker enables the project launcher with a per-ticket binding and disables
Agent 360 for this lease. An idle process cannot cross provider or trial
ticket boundaries. Only the bounded reader may start a paid interaction.
An unavailable tool or sign-in checkpoint is a blocker, not permission to
switch, resubmit, change settings or claim verification. No customer action
is part of the pilot. Use the supported sign-in handoff outside the draft.

Local run metrics separate browser selection from observed MCP calls, draft
pair availability, reuse and reported blocks. Tool duration sums are not
end-to-end or pure browser time. Worker credits, when visible, use cumulative
usage once per interaction. Missing receipts, costs or timing stay unknown.
Check content and evidence manually; no automated quality pass. Use the shared
timing protocol for separately authorized matched comparisons, including failed
attempts, interventions and complete request-to-both-drafts times. Start with
isolated fixtures. Never rerun a production ticket as a benchmark. Keep the
default unless separately approved after five or more balanced successful warm
pairs meeting the quality, cost, reliability and 25% median time criteria.

## Zendesk project handoff

The registered Zendesk project now has an explicit `zendesk_gumloop` MCP entry
through its thin `browser_handoff.py` launcher and the shared browser package's
`project_browser_mcp.py`. This does not call Router's customer/workflow endpoints
or add a second set of business rules. Select the trial in a fresh Zendesk
project chat with `Gumloop trial: Ticket #42` (synthetic example); ordinary chats
and other workflows retain their browser defaults. Sufficient connectors skip
the browser tool entirely. No production service restart is part of this setup.

The project tool exposes only `read_browser`, `wait_browser` and configuration
status. It checks explicit trial selection, exact ticket/customer/property paths
and a private profile bound to that project, then uses the adapter below. Its
inner transport disables this project MCP only in its own process to prevent
recursive exposure. Private deployment IDs, account data and journals stay out
of source. The owning project guide is the source for workflow use and rollout.

A fresh native project runtime discovered the tool, read configuration status
without starting a provider runtime, and rejected a synthetic mismatched ticket.
This is connection/guard acceptance, not a completed customer draft, SSO test or
speed comparison. Real read-only acceptance is the next stage; other workflows
are deliberately not enabled yet.

This is an explicit, isolated integration with Router's existing `AppServer`
transport. The manual draft option adds no separate customer-chat endpoint.
Agent 360 remains the production default. APIs/MCPs and the registry-selected
workflow remain first; the calling skill supplies only missing browser facts.
No workflow business rules live in this adapter.

## Components

Zendesk V2 uses the project's scoped readers. The exact bound path and the
deployed worker contract must both permit the read. Local reader support is
not deployment approval. New origins require verified worker scope, version,
model, prompt fingerprint and sign-in; do not just widen the local allowlist.

Only an explicit get_session transport TimeoutError is retried. The bridge
passes a classification without error bodies. The coordinator rechecks that
same receipt at most twice within the wait budget. Never retry a paid start.
Use the shared timing guide's matched draft cohorts with both boxes, quality,
interventions, failures and actual costs. No production default changes.

- `browser_pilot.py` binds an isolated retained thread, verified SourceCatalog
  owner/browser revisions and the existing permission-aware direct-tools lease.
- `browser-transport/gumloop-pilot.mjs` loads the canonical shared coordinator
  and verifies the selected worker's version, model and prompt hash. It never
  creates/edits agents, authorizes checkpoints or starts a Codex model turn.
- `browser-transport/gumloop-bridge.mjs` is a private JSONL tool bridge, not a
  second MCP server. The existing Router client executes its allowlisted calls.
- `scripts/browser_read_pilot.py` is the explicit operator entry. Preparation is
  the default. `--execute` creates a fresh ephemeral transport thread, not an
  operational customer conversation. It does not import the production server.

The isolated AppServer instance adds the existing Gumloop endpoint only to its
own process command. No shared config or browser default is edited.
Existing approval mode is enforced. Auto-review cannot be silently
upgraded to full access; unsupported direct execution reports a blocker.
Start calls have a bounded 45-second RPC limit, status reads 10 seconds; other
Router direct tools retain their existing 20-second default. No retries are
inferred from transport timeouts.

## Private configuration and preparation

Keep deployment and journal files outside public repositories. Deployment mode
must be 600 and contain `enabled:true`, the isolated `agentId`, `agentVersion`,
`modelName`, `promptSha256`, and `workerContract` with exact `allowedOrigins`,
`allowedKinds`, `requiredBindingFields` and, for ticket-bound jobs, `ticketOrigin`.
These must describe the actual deployed worker, not desired capabilities.
Do not copy account IDs, customer cases, cookies, OAuth responses or sessions
into source or example fixtures. A configured model is not proof it is available.

Run `python3 scripts/browser_read_pilot.py --repository /path/to/agent-skills
--deployment /private/path/deployment.json --journal /private/path/journal.json`
as one command. It accepts JSONL commands with `action:"prepare"` and `input`
matching shared `buildReadJob`. Prepare does not request connector access.
Only separately authorized use adds `--execute` and submits `action:"read"`;
`action:"wait"` reconciles the returned interaction without resubmission.
Keep one pilot process warm and reuse its canonical instruction revision.

The isolated transport defaults to the requested `opendoor/gpt-6.3-astra` and
checks the returned model, with no fallback. The Gumloop worker has its own
platform model identifier, verified against the private deployment. Confirm
that it represents the intended model before comparing runs; Router's setting
does not change the remote worker. Record both models and effort with results.

December 14 model gate: the running Router reports `opendoor/gpt-6.3-astra`.
The configured Gumloop account's `list_models` result does not list GPT-6.3
Astra. It lists `gpt-6.2-astra`, and `gpt-astra-latest` explicitly maps to that
6.2 model. The isolated worker remains on GPT-6.1 Sol; no model update or new
agent run was submitted after this availability check. Do not silently use the
latest alias or a 6.2 substitution for the requested 6.3 target. A model-matched
paid comparison requires Gumloop to expose 6.3, or a separate operator decision
about the browser-worker model. This observation is account/date-scoped, not a
permanent availability rule.

Sam subsequently authorized using the appropriate already-available model for
the isolated worker. The local pilot is pinned to its verified GPT-6.1 Sol
deployment; Router remains on GPT-6.3 Astra. GPT-6.2 Astra also showed Request
in the product picker, so it is not treated as enabled account access. This is
an explicit mixed-model deployment, not a model-matched engine comparison or
a silent fallback. A future performance test must record both model choices.

## Reuse, recovery and evidence

Optional reuse must name the exact owner-and-browser source revision returned
by the adapter, case scope, evidence key, authoritative record revision, original
check time and expiry under the owning recipe. Only complete native read evidence
is automatically reused; missing/partial/conflicting evidence remains a gap.
Source/record/target/task changes or expiry invalidate reuse. Original timestamps
are never advanced by reopening a case. Existing Router instruction-version
tracking is preserved, not replaced with another prompt or business-rule layer.

A private mode-600 journal durably claims a hashed original job/continuation
key before submission and records a returned receipt. It contains no customer
text, address, phone, ticket number, prompt or browser payload. A process restart
or second adapter cannot resubmit that job, even with a changed target. If a
receipt was lost, report uncertainty for reconciliation, not a new paid start.
The journal never authorizes a customer write. Keep it for pending runs.

## Local verification and rollout boundary

Run Node checks with `GUMLOOP_SHARED_MODULE` pointing to the verified canonical
`gumloop_coordinator.mjs`, then `node --test scripts/test_gumloop_pilot.mjs`.
Run Python checks through `python3 scripts/safe_checks.py unittest
scripts.test_browser_pilot scripts.test_app_server scripts.test_codex_runner`.
The JSONL bridge test injects fake MCP results; it starts no live browser/model.

These local checks establish routing/transport invariants, not SSO, remote model
availability, credits, real browser speed or team readiness. Measure matched
request-to-draft workloads only after the isolated worker's configuration passes.
Do not replay a customer mutation, attach to working Chrome, change production
routing or restart a working Router service during maintenance. Activation and
any real run retain their exact user authorization and original target.
