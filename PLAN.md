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
