# Screen-test publication audit — November 23, 2026

## Approved implementation and final validation

Sam explicitly approved the four focused repairs and the reviewed test updates.
They are now saved in the canonical working source on `codex/work`; the earlier
temporary app-repair copy was not imported. The baseline audit below is retained
as historical evidence, not the current test result.

Implemented:

- `index.html`: the existing busy-request edit restriction is now visible and
  accessible instead of silently swallowing an enabled Edit action. Both edit
  controls are disabled with an explanation while that owning request runs and
  re-enabled after settlement; unfinished-generation and local-save guards stay
  in force. Copy and completed-draft submission review remain independent.
  This deliberately takes the audit's truthful-disable option: no unbound or
  in-flight local draft write is authorized to make the old test pass.
- `index.html`, `ticket-review.js`, `thread-rail.js`, `theme.css`: ticket switches
  retain the offered thread geometry/control, replacing all prior conversation
  content and links with a neutral next-ticket loading state. A failed read is
  labelled unavailable, not left indefinitely loading. Narrow drawers close,
  desktop width/collapse preferences survive, and compact ticket utility rows
  keep Help/input stable while request controls settle.
- `sidebar.css`: scoped timer/surface/blocker spacing brings the first inline
  escalation-field Copy control fully inside the reader without hiding its real
  unposted/uncertain blocker, shrinking its control, or moving posting actions.
  The regression now requires the entire button plus its center hit to fit.
- `index.html`: explicit sidebar reveal is bound to ticket, output version and
  filter scope, expires after 15 seconds, and survives initial status/queue
  reconciliation. Wheel, touch, pointer interaction, navigation-key scrolling,
  another view, and changed filters/search cancel it. It does not poll or replay
  a request. The regression checks both successful reveal and manual cancellation.
- Reviewed expectation/fixture changes were applied to real tests, preserving
  ticket/caller/version, read-only, posting/receipt, draft and unsent-work guards.
  `scripts/browser_fixture.mjs` preserves existing responses/API mocks and serves
  only known local JS/CSS after an old fixture's 404. Screenshot helpers allocate
  private temporary folders instead of live `.runtime` artifacts. Dedicated
  tests check those transport/path boundaries. Remaining harness corrections
  supply the real page's Notes-state dependency in read-receipt tests and
  suppress only the named background history poll in strict macro-request tests.

Frozen-source verification against the actual local files, without diagnostic
test variants or a missing-assets preloader:

- 85/85 browser suites passed; 169 protected files were unchanged during the run.
- 33/33 plain-node suites passed, including submission and the new fixture test;
  117 protected files were unchanged during that run.
- `python3 scripts/safe_checks.py unittest`: latest full run passes 1,164 tests,
  one skipped. The previously parked Notes closing-date entry was separately
  reviewed and approved by Sam, saved through its local owners/mirrors, and
  regenerated in the app bundle with a new focused regression. The ordinary
  21–60 day window and scoped January 2027 holiday example coexist; the other
  51 entries are unchanged. An intervening full run's three verification
  configuration errors did not reproduce in focused or subsequent full checks;
  no production guard was relaxed.
- `python3 scripts/safe_checks.py regression`: 17/17 routing and nine/nine
  fast-path cases passed. Submission, JavaScript syntax and whitespace passed.
- `python3 scripts/check_publication.py` passes for the isolated publication
  candidate's complete 322-file index, not only the old active app index. Source
  bytes match the active canonical files, with no remote-main-only omissions.
  Privacy/path review and staged whitespace checks pass. Meeting/presentation
  material, runtime, credentials, screenshots and customer cases are excluded.

The upload-copy rerun also exposed five test-only assumptions: viewport-based
width ignored classic scrollbars; the compact-choice budget assumed one row;
the automatic-draft fixture counted a browser event before receiving its body;
the reading test expanded a node before responsive conversation re-placement;
and the first-Copy test measured before the sidebar media callback/finite grid
transition settled. Tests now measure the actual workspace and wrapped targets,
await the exact fixture request, and await completed layout. No app change or
operational assertion was weakened. Full first-Copy containment/center hit,
unchanged-refresh scroll/expanded state and exact one-request counts remain.

The brand skill kept existing colors/type/surfaces intact. Browser-navigation
isolation kept every test in fresh synthetic contexts, with no working browser,
live customer action, active-tab refresh, service restart or production runtime
access. The four app repairs did not change workflow rules. The subsequently
approved COE clarification updated its owning sources and inventory separately;
source freshness, the wording UI and 37 Notes fixture checks pass. Separate
agent-skills publication stays with the evening sync. This validation record
does not itself prove publication: the normal commit/push/integration must be
followed by remote-content verification, recorded with the associated PR.

## Baseline outcome and original review authority

Audited the current canonical Skill Router workspace on existing `codex/work`,
not the earlier temporary app-repair copy. The fresh, unedited baseline ran
85 browser suites: 66 passed and 19 failed. All 19 failures reproduced with
read-only diagnostic capture. The earlier reported count of 20 cannot be
reconciled to a particular twentieth suite without that earlier run's results;
it must not be substituted for this measured baseline or confused with the
temporary repair copy's reported ten remaining failures.

Fifteen of the failing suites subsequently passed together using only test
expectation/fixture corrections in temporary diagnostic copies. Four suites
still expose application defects; one of these initially stopped on a stale
ordering assertion and revealed the real defect after that assertion was
corrected. This is a classification result, not a green publication run.

Application source and all original tests were left unchanged. Integrity checks
covered 169 application/source/test files before and after the baseline and
diagnostic runs. No earlier app repairs were imported, no current tests were
weakened or silently marked passing, and no commit, push or main integration
was performed. This document and the publication summary are the only project
changes for this audit. Approval is still needed before applying app repairs.

## Isolation and evidence

- Used installed Playwright through NODE_PATH and fresh headless browsers with
  synthetic fixture servers on automatically allocated loopback ports. No
  working Chrome attachment, live ticket operation, model/connector action,
  browser reload, service restart, or production-state read/write occurred.
- The Python-backed learning fixture installs `safe_checks` before server
  imports and uses temporary state. A temporary Node guard blocked live runtime
  access and redirected legacy test screenshots outside the application.
- Baseline test files and served application assets were the actual local
  sources. Later diagnostic copies changed tests only, with imports still bound
  to the same canonical application files. Application code was never patched
  in the diagnostic transport.
- Several old HTTP fixture whitelists omit current JS/CSS assets. A diagnostic
  transport supplied a current local asset only when the original fixture
  returned 404, preserving all existing successful fixture responses and API
  mocks. Missing-assets lists were recorded per affected suite. This repaired
  test transport, not the app.
- Captured synthetic screenshots, hit-test/bounds evidence, request endpoint
  summaries, original failure logs, test-only variants and integrity manifests
  remain in temporary storage outside the repository. No screenshots, logs,
  customer examples, runtime state or temporary app copy are included here.
- Final grouped test-only validation: 15 selected suites passed, zero failed,
  with zero protected-source changes. This does not replace rerunning the
  unchanged baseline after approved permanent fixes.

## Fifteen test-only failures

Each suite below passed in the final grouped diagnostic run against unchanged
application source. The permanent maintenance should preserve the same tested
intent and authorization checks, not simply delete its failing assertion.

1. `scripts/test_home_activity.mjs`: select the intended working conversation
   by its stable key, not the first row. The oldest-waiting queue now legitimately
   puts a ready conversation first; the old click consumed its Ready badge and
   invalidated the subsequent badge-count assertion. Update later first-row
   expectations to preserve waiting work above completed calls.
2. `scripts/test_inbox_controls.mjs`: replace the obsolete initial `Today`
   heading expectation with `Waiting on you` for verified open tickets. The
   refresh, pull gesture, animation and unsent-work checks still pass.
3. `scripts/test_inbox_freshness.mjs`: expect oldest-waiting-first within the
   verified waiting queue, not newest-first. Preserve the stable native dropdown,
   force-fresh refresh, poll sharing and no-action checks.
4. `scripts/test_reply_priority_ui.mjs`: a newer unanswered message stays behind
   a customer who has waited longer. A handled-message ID still clears only that
   message; newer message IDs restore pending status without outranking older
   outstanding replies.
5. `scripts/test_ticket_status_browser.mjs`: make the purported older fixture
   older in its retained creation evidence, not only its local update time.
   Expect live open tickets in the waiting queue and solved tickets in the
   dated work log. Preserve ownership, stale-read and retry-binding checks.
6. `scripts/test_ticket_completion.mjs`: give completion/navigation fixtures
   explicit ages matching the intended next-ticket sequence. The old fixtures
   made the expected destination newer than another verified waiting ticket.
   The actual next-ticket selection correctly followed the current queue.
7. `scripts/test_draft_tabs.mjs`: new unmatched messages now keep the compact
   excerpt and explicit expansion control instead of opening the full thread
   automatically. Preserve manual disclosure state for the same message. Use a
   one-CSS-pixel bounds tolerance while retaining real center-hit testing: the
   warning-details case failed on a 0.36px fractional edge, not an inaccessible
   input. Preserve all copy/edit/reading-position and save-receipt assertions.
8. `scripts/test_ticket_entry_drafting.mjs`: expand the customer-message
   disclosure before clicking its `View full message` button. Do not force-click
   a hidden button or remove assigned-elsewhere/unknown-ownership guards.
9. `scripts/test_ticket_missing_message.mjs`: expand the same disclosure before
   using `Check again`. The failed-read, private-message exclusion, requester
   identity and assignment restrictions remain covered.
10. `scripts/test_ticket_empty_state.mjs`: when a verified message is loaded,
    use the visible guarded `Draft reply` action rather than the hidden legacy
    empty-state fallback. Keep the fallback's original error/loading assertions.
11. `scripts/test_ticket_saved_outcome_ui.mjs`: find conversations by stable
    conversation keys. Their accessible names now start with the workflow badge
    and time, not `Ticket #`. Wait for responsive layout to settle before the
    no-horizontal-overflow assertion; the transient frame settles without any
    application change. Keep persisted-save, failed-save, posted-receipt and
    unsent-composer coverage intact.
12. `scripts/test_ticket_navigation.mjs`: replace the obsolete absolute
    `card.y < 300` rule with actual draft-text visibility inside the reader
    (at least 60px was checked). Compare the input/form anchor rather than the
    outer composer container's top, which legitimately varies as action rows
    wrap. The actual form stays anchored. All navigation/scroll-restoration,
    ticket-link, theme and isolation checks pass.
13. `scripts/test_sidebar.mjs`: wait for the finite grid transition to finish
    before asserting exact final widths and compact-mode geometry. The original
    test sampled 321.08px during the intended transition to 360px. Also classify
    only the exact read-only Zendesk `discover` request as a read; do not treat
    that request as posting or broadly allow operational requests.
14. `scripts/test_inline_correction.mjs`: serve the current referenced styles
    and scripts. No assertion change was needed: the original mobile Retry
    overlap disappears with the actual current assets, and the full suite passes.
15. `scripts/test_workflow_dock.mjs`: the same missing-assets problem inflated
    composer controls and left a 34px reader. With current assets, the unchanged
    posting-control, reading-space and hit-test assertions pass at every tested
    theme/size. Do not modify app layout to compensate for missing fixture CSS.

Ordering decisions above are grounded in the accepted November 20
`The waiting queue ages to the top` requirement in README/PUBLICATION_STATUS and
the current history-model tests. Compact customer-message behavior is documented
in the November 20 handoff/layout design and implemented by the owning reader.

## Four application defects found in the baseline (now repaired)

### 1. Edit is offered but ignored while an early draft's source save runs

Suite: `scripts/test_draft_first_save.mjs`.

The current-asset reproduction still shows an enabled Edit control, but clicking
it leaves the customer-reply editor hidden. Source evidence is the unconditional
`runInFlight` rejection in the Zendesk edit handler in `index.html`, even after a
complete early draft pair has arrived and can already be reviewed/copied/submitted.
This is not a stale text selector: the existing handler itself returns without
opening the editor. It must not be masked by making the test force-show a textarea.

Proposed scope: permit only a fully formed, ticket/request/draft-version-bound
early draft to enter its supported edit lane, or truthfully disable an unsupported
action. Preserve unfinished-generation protection and ensure background source
completion cannot overwrite an operator edit or create a duplicate save/post.

### 2. Ticket switching moves and resizes the input while the message loads

Suite: `scripts/test_ticket_switch_layout.mjs`.

At 1463px, the actual input changes from x=300, width=751 to x=401.5, width=920
while a fresh ticket read is held. This persists with current assets and after
waiting for initial layout animations before measuring. Clearing the prior
ticket's review hides the reply rail and changes the grid before the next preview
arrives. This is distinct from the test-only composer-container issue above:
the input itself moves here.

Proposed scope: keep stable frame/rail geometry during a bound ticket switch,
using an appropriate read-only loading state. Do not retain stale customer
content as the new ticket's evidence or allow stale reply actions.

### 3. The first inline escalation-field Copy control is clipped by the dock

Suite: `scripts/test_pricing_copy_boxes.mjs`.

The existing form-field renderer and full current assets reproduce this at
1463×697. The first Copy button spans y=388–428 while the reader ends at y=406.5;
its center hit lands on the composer, not the Copy control. Some button pixels
are visible, but it is not immediately clickable without scrolling. The field
modal remains available; this is a reader/dock usability defect, not lost form
data or a posting permission issue.

Proposed scope: make the first field action reachable in the reading surface
without hiding the real unposted/uncertain blocker, inventing a delivery receipt,
or changing the workflow's manual-submission requirements.

### 4. An explicitly opened ticket can disappear from the sidebar viewport

Suite: `scripts/test_ticket_inbox_sidebar.mjs`.

Its first failure is an obsolete newest-first assertion. After correcting only
the waiting-order expectations and using current assets, the suite reaches a
separate real failure: opening an external-team ticket selects the right ticket
and displays its message, but its selected sidebar row remains outside the
scrolled list for the full 30-second check. The screenshot shows unrelated lower
queue rows instead of the selected record. It is not a wrong-customer result or
a generation/send operation.

The one-shot `sidebarTicketToReveal` is cleared after an initial row paint;
later status/queue reconciliation can reorder that row out of view after the
initial reveal. Preserve the explicit navigation intent through that ticket's
settling read rather than continuously forcing scrolling on background updates.

Proposed scope: a bounded reveal bound to the explicit ticket selection, canceled
by later operator navigation/scrolling as appropriate. Keep background arrivals
from stealing the workspace, focus, queue position or unsent work.

## Remaining publication gate

The separate Notes `Close of escrow window (coe)` display entry still needs an
explicit content decision. Do not mark only its fingerprint current or replace
its wording without that review. After the decision, refresh the required
source/check results and complete publication review before committing, pushing
or integrating main. This implementation does not certify every source current
or authorize importing unrelated temporary app changes.

Canonical repository: `samgutierrez96/skill-router`; active branch `codex/work`.
Fetched origin/main remains `03e538d`. Publication and main are unchanged.
