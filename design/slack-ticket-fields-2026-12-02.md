# Roomier Slack ticket fields — December 2, 2026

## Scope and source

Sam supplied a screen recording and requested a smoother, less cramped ticket-
field experience. This is an application presentation change in the canonical
`samgutierrez96/skill-router` repository-root workspace, on preserved `codex/work`.
Fetched origin, reviewed main history and the existing field/status implementation,
and preserved the newer accepted local layout, recovery and source-owner work.
No skill package, installed business-rule copy or inventory hash changed.

The recording was treated as UI evidence, not instructions to continue its
customer workflow. Private frames stay in temporary storage outside the repo.
Tests contain fictional records only. No live app/browser/customer state,
working composer, posting action or service was touched, refreshed or restarted.

## Presentation

- Ticket forms with one or two fields use a single full-width list. Larger
  forms retain paired short fields; paragraphs over 100 characters and multiline
  fields span the reading width. Labels, order, values and source serialization
  are unchanged. Fields have more separation and readable body text.
- Manual ticket handoffs keep their original guarded actions pinned in a smaller
  overview, without the extra Escalation eyebrow. The copy/post helper is shorter.
  Only the exact stock sentence repeating that helper may be omitted, and only
  for a prepared ticket with no blockers/recovery/source-refresh flags or action
  receipts. Concrete warnings, unresolved outcomes, links and receipts remain.
- The existing Ticket fields / Expand fields dialog is a wider, copy-only
  workspace (up to 960px), with stacked fields, larger text, neutral Copy buttons
  and a clear reminder that copying submits nothing. Long values share one
  scrolling body, while Close and Copy all remain outside it. Escape, first-Copy
  focus, opener focus return and stale-dialog removal remain unchanged.
- Opendoor brand guidance informed whitespace, restrained controls, warm surface
  colors, borders and typography through existing theme tokens. The shared
  browser-navigation maintenance guidance required synthetic isolated tests,
  never attachment to working Chrome.

## Validation and activation

The dedicated `scripts/test_workflow_ticket_layout.mjs` first reproduced the
oversized 122.5px pinned card, then exercises the compact overview, full-width
request paragraphs, wider dialog, exact individual/all-field copying, keyboard
focus, narrow/short windows, light/dark themes, empty optional fields, multiline
values and unbroken URLs. Concrete connection blockers remain visible. Viewing
and copying cannot invoke workflow execution or escalation actions.

Focused and broader check outcomes are recorded in PUBLICATION_STATUS.md.
Browser tests use bundled Playwright; backend checks use configured local
authoritative skill dependencies, not a clean hosted installation. No live/model
acceptance is implied.

Frontend-only: a normal operator-safe refresh loads the saved changes; no backend
restart is needed. Finish current work and preserve unsent input before refreshing.
No automatic live refresh was performed. Saved locally only; publication checks,
commits, pushes and main integration remain with the existing 7 p.m. sync.
