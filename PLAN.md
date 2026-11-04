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
