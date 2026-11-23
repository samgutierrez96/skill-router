# Approved Zendesk macro panel

Read-only reference surface for the team-lead approved Zendesk macros. Built
November 20, 2026. Local save only; publication rides the existing evening sync.

## What it is

A small collapsed panel beside the composer ("Approved macros"). Search, filter by
channel and category, then copy the approved wording.

## Contract

- **Read-only.** Choosing a macro copies text. Nothing sends, posts, schedules,
  escalates or edits a record. There is no action entry point, and the module test
  asserts the exported surface is lookups only.
- **Verbatim.** Approved wording is copied unchanged - never summarised or improved.
  Placeholders such as `[ADDRESS]` stay in the text.
- **Zero model calls.** Filtering happens in the browser over a preloaded file, so
  browsing the library costs no tokens. Only the copied text is used.
- **Flags surface to the operator.** A macro that still needs a value filled in says
  so on its card; a seasonal macro carries its removal note.
- **A missing library is normal.** The route returns `available: false` and the panel
  stays closed rather than erroring.

## Where the data lives

`macro-library.js` reads `GET /api/macro-library`; `server.py` serves
`STATE_ROOT/zendesk-macro-library.json` (`.runtime`, gitignored). The library is
generated reference data and is deliberately not committed - the approved sheet
stays the source of truth, so a committed copy would go stale silently.

## Refreshing after a sheet change

    cd "ChatGPT Work/Approved Zendesk Macros 2026-11-19"
    python3 build_library.py source/<new-export>.xlsx . \
        --state-dir "ChatGPT Work/Skill Router/.runtime"

`build_library.py` keeps the approved rows, drops archived, applies the documented
editorial rules and reports each rule's changes. A rule that stops matching prints
`NO LONGER MATCHES - retire me`, which is the signal that the sheet has caught up
and the rule can be deleted.

## Moving to a hosted backend

The panel reads the library through one URL constant. When engineering hosts it,
change that URL and keep the JSON shape in `LIBRARY_CONTRACT.md`; the panel and any
server-side use stay compatible.

## Status

Panel and refresh script are built and running (November 20, 2026). The panel was
confirmed live against the running service: `/api/macro-library` returns 202
macros, and the page loads `macro-library.js` and `macro-library.css`.

## Proposing a new macro - deferred, pending team alignment

The approved design is that **a team lead approving a macro in the sheet is the
only thing that makes it available**; the refresh script carries it into the
panel. There is deliberately no second approval system to drift out of sync.

`macro-proposal.js` (built, tested) turns an XA's draft wording into a lead-ready
proposal message plus a row ready to paste into the approved sheet. It validates
the proposal, refuses one with a leftover placeholder, and warns when the library
already covers the request.

Not built, and not to be built until Sam has run it past the team:

- **Where a proposal should go** - which Slack channel, or somewhere else.
- **Whether leads should be contacted at all** for each proposal, or only batched.
- **Delivery** - the preference is for the app to create an unsent Slack draft
  (the escalation flow's pattern) rather than the XA copy-pasting. Nothing sends
  automatically under either option.

The remaining wiring is a form in the panel that calls `validate`, then
`toProposalMessage` / `toSheetRow`. It should stay unbuilt until those questions
are settled, because the destination decides the form's shape.
