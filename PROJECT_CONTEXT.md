# Skill Router — Project Context

## Purpose

Skill Router is a local, agent-agnostic app that turns short XA shorthand into the correct finished output. It is not an Obsidian-dependent app and it is not Cursor-only.

The canonical source for skill behavior is the current Codex skill set. Cursor copies may use `.mdc` files, but they are not treated as the primary source.

## Core workflows

### XA post-call notes

- Routes routine call shorthand to the XA notes skill.
- Produces the fixed five-field OpsHub note:
  - Property Address
  - Reason for Call
  - Customer Concerns
  - Solution Offered
  - Follow Up Link
- Preserves user-provided facts.
- Does not invent confirmations, reviews, callbacks, permissions, contacts, or outcomes.
- Uses the documented standing solution for an unverified buyer listing-access call:
  `Let the buyer know they need to return with a licensed agent to view the property. Access was not granted.`

### XA escalations

- Routes explicit escalations to the XA Quick Slack skill.
- Produces the OpsHub note plus the Slack escalation message.
- Uses the skill's channel-routing table, including `#support-listing-partner-escalations` and `#support-hsa-escalations`.
- The Slack message must contain only facts from the shorthand plus documented skill templates.
- A Slack message may be drafted without posting. Posting requires a verified Slack connector and an explicit user request.

### Zendesk

- Routes explicit ticket, case, or assessment requests to the Zendesk retrieval skill.
- Ticket-number detection requires explicit ticket/case/assessment wording or a `#12345` form; phone numbers and ZIP codes must not trigger Zendesk.
- Uses Glean, browser, and OpsHub connectors only when required and available.

## Product requirements

- One input box and Enter-to-run behavior.
- Agent-agnostic execution.
- Finished output first; no internal routing detail in the user-facing result.
- Copy-output button for every successful result.
- Clean display without Markdown fences, heading markers, or raw connector diagnostics.
- Fast response time through local routing, compact skill context, cached skill files, and warm agent profiles.
- Skill edits should be picked up automatically through file metadata checks; no code change should be required when a canonical skill changes.
- Failed connector calls must be reported clearly and must never be presented as completed actions.

## Connector status

- OpsHub: configured locally, but authentication may need refreshing in the MCP host.
- Browser MCP: configured locally for authenticated browser fallback.
- Glean: loaded from local OAuth files when available.
- Slack: approved Slack MCP configuration has been added locally, but interactive OAuth must be completed in Cursor before the local SDK worker can use it.
- Never store or commit tokens, cookies, or OAuth credentials in this project.

## Operating rules

- Use the canonical Codex skills under `~/.codex/skills` as the primary source.
- Read the relevant skill before changing routing or output behavior.
- Do not send Slack messages unless the user explicitly asks for posting.
- When posting is requested, post exactly the generated Slack draft to the channel selected by the skill.
- Do not guess a channel, contact, URL, status, or outcome.

## Current project layout

- `index.html` — local app UI.
- `server.py` — local API, skill routing, contract checks, and execution bridge.
- `agent-worker.mjs` — Cursor SDK worker and MCP selection.
- `registry.json` — canonical skill registry and routing triggers.
- `tests/` — regression and observed-case fixtures.
- `scripts/` — regression and case-promotion helpers.
- `PRD.md` — product requirements.
- `PLAN.md` — implementation plan.
- `INITIATION.md` — initial project brief.

## Run locally

```bash
cd "/Users/sam.gutierrez@opendoor.com/Documents/Skill Router"
python3 server.py
```

Open [http://127.0.0.1:4174](http://127.0.0.1:4174).

## Next milestones

1. Complete interactive OAuth for Slack in Cursor MCP settings.
2. Refresh and verify OpsHub MCP authentication.
3. Run regression cases for XA notes, escalation drafts, and Zendesk routing.
4. Add a verified post-to-Slack path that requires explicit confirmation/request semantics.
