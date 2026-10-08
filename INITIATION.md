# Skill Router — Project Initiation

## Status

Initiated on October 2, 2026.

## Product owner

Sam Gutierrez

## Working name

Skill Router

## Purpose

Create a fast, agent-agnostic entry point for the current Codex skills used in XA operations. The app will route requests into the Zendesk, escalation, or XA note workflow without duplicating skill logic.

## Source-of-truth decision

Codex `SKILL.md` files are authoritative. Cursor `.mdc` files and Obsidian notes may be supported as references or adapters later, but they must not overwrite the Codex source.

## Boundary with existing projects

The existing `Documents/Cursor Transfer/xa-command-center` project is a separate dashboard for daily work and project status. Skill Router must not modify its files, data, activity hooks, or deployment configuration.

## Initial operating assumptions

- The app runs locally first.
- Search and routing are local and deterministic.
- Warm local routing targets under 100 ms.
- The normal request path uses one agent execution call, with no separate AI classifier.
- The UI shows the routed skill before agent execution begins.
- Only relevant skill sections are sent to the selected agent.
- Skill files are read dynamically from configured paths.
- Customer inputs are not stored unless explicitly added later.
- Copy-only handoff is the first provider mode.

## Initial deliverables

- `PRD.md`: product requirements and boundaries.
- `PLAN.md`: phased implementation plan.
- Skill registry and source-path configuration.
- Local indexer and validator.
- Search/routing interface.
- Provider-neutral prompt preview.

## Decisions still open

1. Exact escalation `SKILL.md` source path to use as canonical.
2. Whether the first UI should be a minimal browser page or a desktop shell.
3. Which Codex integration method to use after copy-only mode: SDK, local handoff, or another supported interface.
4. Whether Obsidian should receive generated documentation links, without becoming a runtime dependency.

## Definition of the first checkpoint

The first checkpoint is reached when a local user can enter one of the example requests, see the correct routed skill within the local latency target, inspect the source version, and copy a compact handoff prompt.

## Immediate next action

Implement the project scaffold and the first registry/indexer slice in this folder. Do not change the existing XA Command Center.
