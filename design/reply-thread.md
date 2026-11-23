# Reply thread rail — November 19, 2026

## What it is

One reading surface for the selected Zendesk ticket's conversation, so a draft
can be confirmed as a reply without leaving the app or opening Zendesk.

The conversation used to render inside the main column's `Details` disclosure,
three recent messages at a time with earlier ones folded. The rail keeps the
same rendered chain and the same guards and gives it a surface with room to be
read: the retrieved messages between the customer and us, in order.

It deliberately does not repeat the draft. A first pass showed the pending reply
as an extra bubble with its private note pinned below, and that was pointless:
the draft and its note already have their own surface directly below, and an
internal note on the ticket is not part of the conversation being confirmed. The
rail shows the conversation and nothing else.

Owner: samgutierrez96/skill-router, application root.

## Placement

- At 1200px and wider the conversation renders in a third column, the reply
  rail, beside the workspace. The project's reading column is capped at 1000px
  inside a 1600px shell, so the rail uses space that was already empty instead
  of narrowing the draft.
- Below 1200px the same chain renders in place inside the main column, exactly
  as it did before this change, including its earlier-messages fold. The rail is
  offered behind a `Thread` control in the workspace header and opens as a
  drawer when the operator asks for it, built at that moment rather than
  populated behind a closed control.
- Placement follows the window, not the workflow, so crossing the boundary
  re-places the same conversation instead of waiting for the next poll.
- The rail is offered at every width, not only where it can be shown beside the
  workspace. Below its threshold the control appears and the panel is built when
  it is opened, so a narrower window never leaves the conversation unreachable.

## Controls

- `⌘⌥B` (Ctrl+Alt+B) shows or hides the thread, and the `Thread` control in the
  workspace header does the same. Plain `⌘B` stays the conversation sidebar's
  key, matching the editor; `⌘⇧B` was avoided because the browser owns it. The
  shortcut is matched on the physical key, since ⌥ changes the character, and is
  never taken from a field the operator is typing in.
- Showing and hiding animates: the rail's grid track goes to zero while its
  contents hold their width and clip, so the panel slides away and the draft
  takes the reclaimed space. Reduced-motion preferences skip the animation.
- The choice is remembered across reloads. A closed rail keeps its control
  visible; nothing is hidden without a way back to it.
- The rail's content is never a second copy of the draft, so opening and closing
  it is pure presentation: no read, save, send or post happens on toggle.

## What it shows

- The connector's retrieved public messages: customer messages on the left, our
  own public replies on the right, from Zendesk plus matching OpsHub SMS.
- The whole retrieved range in one scroll, rather than three recent messages
  with the rest folded; the narrow in-place chain keeps its fold.
- Omitted or clipped history stays visible in the coverage line, and a shortened
  message keeps its "open the source" link.

## What it deliberately leaves out

- The draft reply and the draft private note. They are on their own surface
  below, and repeating them here would ask the operator to confirm the same text
  twice.
- Internal notes on the ticket. A private note is not something the customer
  received, so it is not part of the conversation being read back.
- Attachments and HTML formatting, which still open at the source. The rail
  renders text and says when a message was shortened rather than showing a
  thinner message than the customer received.

## Invariants

- The rail is read-only. It contains no input, and its only interactive control
  is the collapse toggle. Nothing it renders is a delivery receipt, and reading
  or scrolling it performs no lookup.
- One conversation surface exists at a time. The chain is built once and
  placed; the main column does not keep a second copy, and the rail does not
  keep a second copy of the draft.
- Draft text, private notes and model output never enter the conversation. Only
  connector-provided public comments do.
- The rail never claims what a reply answers from proximity. It presents
  retrieved messages in the connector's order and says that order alone does not
  establish a reply relationship.
- Opening, collapsing, resizing or scrolling the rail never sends, posts, saves
  or replays anything.

## Open decisions

- The outside-context disclosure (`#conversation-snapshot`, messages from other
  tickets and channels) still renders in the main column. Consolidating it into
  this surface is the next step, not a silent duplicate.
- The narrow drawer is opened by hand. Auto-opening it when a draft appears is a
  product decision left open.

## Files

- `index.html` — rail markup and layout and the header control.
- `thread-rail.js` — visibility, collapse, width, drawer. Presentation only.
- `ticket-review.js` — conversation rendering, placement and coverage line.
- `ticket-review.css` — the chain's bubbles and rail surfaces.
- `server.py` — `/api/runtime` reports `reply_thread_rail`.
- `scripts/test_reply_thread_rail.mjs` — the surface; existing suite asset lists
  were updated for the new script.

## Validation

Local checks run: `scripts/check_publication.py`,
`scripts/safe_checks.py unittest` (945 tests locally), `scripts/safe_checks.py
regression` (17/17 routing, 9/9 fast paths), `scripts/test_submission.mjs`,
`git diff --check`.

The browser suites could not run in this environment because Playwright is not
installed here. The rail suites — including `scripts/test_reply_thread_rail.mjs`
and the moved assertions in `test_customer_message_chain.mjs`,
`test_draft_tabs.mjs` and `test_ticket_review.mjs` — must be run before this is
published, and the change should be read once at the recorded 1463 × 697 size.

Saved locally on `codex/work`; publication, commits and main integration stay
with the existing 7 p.m. America/New_York synchronization task.
