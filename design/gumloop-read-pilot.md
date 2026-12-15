# Local Gumloop read-only pilot

This is an explicit, isolated integration with Router's existing `AppServer`
transport, not a production browser switch or an HTTP/customer-chat endpoint.
Agent 360 remains the production default. APIs/MCPs and the registry-selected
workflow remain first; the calling skill supplies only missing browser facts.
No workflow business rules live in this adapter.

## Components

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
own process command. No shared config, production runtime or browser default is
edited. Existing approval mode is enforced. Auto-review cannot be silently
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
