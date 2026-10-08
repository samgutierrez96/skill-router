# Skill Router — Product Requirements Document

## 1. Product summary

Skill Router is a local, agent-agnostic application that gives one search box access to the most current Codex skills. It identifies the intended workflow, loads only the relevant instructions, and prepares a compact handoff for an agent such as Codex, Cursor, or ChatGPT.

The first supported workflows are:

- Zendesk record retrieval and reply drafting
- Customer escalation packaging
- XA post-call notes

The existing XA Command Center is a separate dashboard and is not modified by this project.

## 2. Problem

The same operational workflows exist across different agent environments and file formats. Finding the right skill, remembering its exact trigger, and loading the full instruction file wastes time and tokens. Updating one environment can also leave another stale.

## 3. Goals

- Provide one fast search entry point for the three workflows.
- Treat Codex skill files as the canonical source of truth.
- Detect skill edits without requiring app code changes.
- Route requests deterministically whenever possible.
- Use one agent execution call per request rather than separate classifier and executor calls.
- Load only the relevant skill sections to reduce token usage.
- Preserve each skill's output contract, especially the strict XA note format.
- Remain independent of Cursor, Obsidian, and any single agent provider.

## 4. Non-goals for the first release

- Replacing Zendesk, OpsHub, Slack, or browser tools.
- Editing Codex skills from inside the app.
- Synchronizing or overwriting Cursor `.mdc` files.
- Becoming a general-purpose notes or project dashboard.
- Running unattended customer-facing actions.

## 5. Users and primary use cases

### XA operator

The operator types shorthand such as `iwt reschedule seller`, selects the suggested XA note workflow if needed, and receives the correct structured note.

### Support operator

The operator enters a ticket number or customer question, selects Zendesk retrieval, and receives a compact handoff that tells the selected agent which workflow to execute.

### Escalation owner

The operator enters an issue summary and impact details, selects escalation, and receives a structured escalation brief.

## 6. Functional requirements

### Search and routing

- Provide one primary search box.
- Accept shorthand, ticket IDs, full issue descriptions, and natural language.
- Match using local metadata and trigger patterns first.
- Show the best match, confidence, and alternate matches when relevant.
- Allow manual skill selection.
- Never silently combine incompatible output contracts.

### Skill source management

- Read canonical Codex `SKILL.md` files from configured paths.
- Store file modification time and content hash.
- Refresh the index when a source file changes.
- Keep the last valid version active if a new edit fails validation.
- Show source path and last indexed time.

### Selective context loading

- Parse headings and section boundaries.
- Select relevant sections using the routed skill and detected terms.
- Include the minimum context needed for execution.
- Allow a full-skill fallback for ambiguous or complex requests.

### Agent handoff

- Produce a provider-neutral execution prompt.
- Include the source skill path and selected sections.
- Support copy-to-clipboard in the first release.
- Keep provider adapters behind a stable interface for later Codex, Cursor, and ChatGPT integrations.

### Output validation

- Validate the XA five-field format.
- Validate escalation headings and required fields.
- Validate Zendesk handoff requirements and visible limitations.
- Never claim a connector lookup occurred when the selected agent did not perform it.

## 7. Non-functional requirements

- Local-first and privacy-conscious.
- Search routing should feel immediate: target under 100 ms for local matching on a warm index.
- The first useful UI response should appear without waiting for an agent call.
- The normal request path should use one agent execution call, with no separate AI classification call.
- Skill sections should be cached in memory after indexing.
- The handoff should contain only the selected skill context needed for the request.
- No network dependency for indexing or routing.
- One agent call per request in the normal path.
- No customer records stored by default.
- Clear error states when a skill source is missing or invalid.
- Preserve the previous valid skill version during edits.

## 8. Initial source registry

- Zendesk: `~/.codex/skills/zendesk-record-retrieval/SKILL.md`
- XA notes: `~/.codex/skills/xa-notes/SKILL.md`
- Escalation: configured Codex customer-escalation skill path

The exact source paths should live in a local registry rather than in application code.

## 9. Success measures

- A user can see the routed skill and confidence in under 100 ms on a warm local index.
- A user can route a typical request in under one second before agent execution.
- The normal path makes one agent execution call rather than separate routing and execution calls.
- Typical handoffs contain no unnecessary full-skill text.
- A skill edit is reflected after refresh or watcher reload without code changes.
- Typical requests use one agent execution call.
- XA notes pass format validation before copying.
- The app never modifies the existing XA Command Center.

## 10. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Skill format changes | Parse defensively and keep the last valid version. |
| Wrong workflow selection | Show confidence and alternate matches; allow manual selection. |
| Token growth | Select sections instead of sending full files. |
| Provider-specific behavior | Keep adapters outside the routing core. |
| Sensitive customer data | Do not persist request contents by default. |

## 11. Release definition

The first release is complete when the local app can index the three Codex skills, route example inputs, show the selected source and relevant sections, generate a compact provider-neutral handoff, and validate the output contracts without touching the existing dashboard.
