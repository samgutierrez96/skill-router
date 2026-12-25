# Related-ticket merge-review discovery

## Post-merge update not started, December 24, 2026

A verified merge and an updated draft pair are separate outcomes. The notice
uses the same checks as automatic drafting to explain an unsent message
(including a single character), a draft edit or save, an active request, or
an open dialog. It does not echo or discard unsent text. Clearing the blocker
enables **Update drafts** without starting work from a keystroke. The control
rechecks the selected view and verified merge revision and uses the existing
one-time draft request. It cannot merge or submit. Review of the previous
draft stays on hold. The normal automatic path is unchanged when unblocked.

The progress bar and elapsed time appear only during an active request. An
uncertain response retains **Check draft result** instead of offering a new
request. Run the isolated merged-ticket thread fixture with
`MERGED_DELAYED=paused` to cover a saved single-character message, clearing,
dialog blocking, duplicate clicks, progress, and review of the updated reply.

## Draft corrections, December 24, 2026

The ticket card and sidebar share the same pending review lookup. A corrected
draft can omit the review heading without dismissing the review. Follow only
saved local draft updates linked by ticket, request, parent request and the
same incoming message. A new review takes precedence. A changed message,
broken link, conflicting ticket reference, rejection or blocker stops recovery.
An ordinary new draft does not inherit old reviews. Completion checks still
use the existing merge receipts.

When corrected copy arrives before its save receipt, the matching final
response can restore the card in place without redrawing the editors. No
saved text, preview or consent is copied into the new draft. This display
change loads on a safe page refresh. Synthetic coverage: the ticket merge
recommendation, discovery and draft-first save tests.

## Post-merge progress and review, December 17, 2026

The merge notice and Disposition share an elapsed clock for the single
automatic draft request. The tab summary suppresses the earlier draft's
ready label and duration during the update. The clock does not poll or
estimate completion. A dropped response leaves review on hold with
**Check draft result** for the existing handoff.

On the same continuing ticket, a matching request, approval revision and
draft binding allow both cards to refresh in place with Disposition open.
Old approvals are retired. The existing form refresh preserves compatible
choices and rechecks identity. An unsent request or draft edit keeps the
old view intact with **Open updated drafts** and a review hold. Opening
the saved result does not regenerate, submit or repeat a merge.

Run `scripts/test_merged_ticket_thread.mjs` with `MERGED_DELAYED=dialog`,
`MERGED_DELAYED=composer` and `MERGED_DELAYED=disconnect` to exercise a
delayed SMS draft, retained input and recovery after a lost response.

## Private notes on another agent's continuing ticket, December 14, 2026

An exact verified merge can refresh the private note and show Disposition
without taking over the destination. The ordinary reply guard stays in force.
The old assignment refusal is eligible once on selection only if no earlier
draft turn or submission exists. The requester, operator, owner, group, ticket
status and update stamp must still match at execution and approval. The note
is bound to the saved draft lineage. No customer reply, attachment, reassignment
or standalone status change is allowed in this path. Active destinations may
explicitly choose Solved in the same reviewed note update; Solved destinations
keep status. Zendesk still decides whether the operator can write. Denials
are visible, not retried, and never treated as receipts.

Exercise the assigned destination with `MERGED_THREAD_KIND=internal_note` and
`MERGED_ASSIGNED_ELSEWHERE=1` in the merged-thread fixture. Add
`MERGED_ACTIVE=1` to exercise an explicitly selected note plus solve.

## Continuing-ticket review, December 14, 2026

After verification or explicit selection of an unfinished verified merge,
Router refreshes both destination drafts once. This includes a saved handoff
refused by the old Solved preflight before any drafting turn. The server
checks the exact pair, original saved context and receipt revision before
claiming the draft. History listing and polling do not initiate drafting.
An uncertain attempt, unrelated blocker or completed decision is not retried.
Late results cannot navigate a different ticket or view.

The normal destination tabs, Disposition and Review submission are shown
directly, with the internal note selected when no customer reply is needed.
Solved alone does not suppress warranted customer copy; sending it requires
separate reopening approval. Posting a note while keeping Solved requires
the exact continuing requester, current ownership checks, and a fresh note
bound to the merge and destination draft version. Only local edits descending
from that draft qualify. Final approval rechecks the binding and existing live
ticket fingerprint. This exception permits neither a public reply nor status
or assignment changes. Ordinary solved tickets and closed sources remain
ineligible. No-response is a local choice, not a note receipt.

Synthetic coverage: `test_merge_followup.py`, `test_ticket_draft_access.py`,
`test_merge_followup.mjs` and both modes of `test_merged_ticket_thread.mjs`
(`MERGED_THREAD_KIND=internal_note` for the saved Solved case).

## Reviewed different-requester completion, December 8, 2026

Router protocol 4 opts into the configured connector's requester review without
changing the preserved source/destination direction. A read-only preview verifies
the actual `settings.active_features.allow_ccs` setting and reads the two exact
user identities. Both names and an email or phone are required. It shows those
contacts and the exact people who would be added as CCs, including the source
requester when not already on the continuing ticket. Same-property or same-message
matching is not an inferred operator approval and does not rewrite profiles.

The shared merge dialog keeps separate requester-identity, added-recipient and
irreversible-closure approvals. The server binds the ordered requester pair to
the saved chat/version, selected direction, private reason and connection;
confirmation revalidates current identities, CC availability, approved IDs and
both ticket timestamps. Fresh/changed reviews reset consent. Existing brand,
organization, closed/unsupported-ticket and durable no-replay gates remain.
Private reciprocal comments and source-closure verification remain mandatory.
The destination status/assignment stays unchanged, with no extra public response.

A solved source may be reopened only through the separate explicit control,
after requester review where needed. A solved destination is eligible and stays
solved. Reopening neither approves nor submits the merge. Lost responses keep
their existing bound read-only recovery. A missing connector schema is rejected
before tool execution; current rejection details remain visible in the dialog.

The new health capability is `zendesk_merge_requesters:1`; legacy review protocol
3 is retained. Updated controls choose protocol 4 only when the running service
advertises it. Backend activation needs an authorized idle restart, followed by
an operator-safe refresh. No live request is replayed by activation or opening.
The connector source remains owned by superdojo, not duplicated in Router.

Regression: `test_zendesk_merge_review.py`, `test_zendesk_merge.py`,
`test_merge_connector.py`, `test_ticket_merge_requesters.mjs` and the existing
direction/default/verification suites. Tests use synthetic people, fixture-only
transports and isolated headless browsers. The connector's own `tests/test_merge.py`
covers actual merge request construction, wrappers, CCs, identity/read failures,
separate reopening, private receipts and no replay. No live merge was performed.

## Retain the latest-reply destination, December 8, 2026

The Suggested ticket merge card's exact source and destination now prefill the
dialog unchanged, whether the current ticket is the source or the destination.
Conflicting or missing creation dates cannot flip that selection. Every dialog
preview sends `prefer_newer:false`, including the initial review, refreshes and
operator changes. Existing source eligibility, separate reopening, privacy
approval, exact-pair confirmation and uncertain-action recovery guards remain.
Opening the card still performs no action, and no destination is reopened by a
merge. Labels describe source/destination rather than asserting relative age.

The inventory-owned Zendesk merge recipe and desktop merge skill define the
continuing ticket as the eligible conversation with the latest verified public
reply, from the customer or Support. Creation time, IDs, internal notes and
assignment updates are not reply chronology. Missing or tied chronology remains
an owning-workflow direction question. Router preserves that recommendation;
it does not create a second matching-policy implementation.

This supersedes the creation-date default and first-review reordering below.
The neutral related-ticket picker retains provisional current-ticket selections
for operator review, not a verified latest-reply recommendation. Protocol 3 and
the backend remain compatible; this client correction needs only an operator-safe
page refresh. No live ticket operation, working-browser refresh or service
restart is part of this maintenance. Regression:
`node scripts/test_ticket_merge_direction.mjs` with Playwright on `NODE_PATH`.

## Newer-ticket default and complete reviewed action — December 4, 2026

Opening the merge dialog remains inert, but known two-ticket selections now
prefill both fields. Defaults keep the current ticket when dates are unavailable;
known creation dates choose the newer destination. The first read-only review
checks authoritative creation dates, never ID magnitude or update time. Explicit
operator direction overrides that default. Selecting either known ticket updates
its counterpart instead of leaving a duplicate pair. Multiple candidates retain
a real choice; an additional exact ticket number can also be entered.

The confusing Preview merge action is now Continue to merge, followed by a
visible, exact-direction Merge tickets confirmation. This is still a guarded
read-only review before an irreversible action, not permission inferred from
opening a card. Incomplete previews, changed chat versions/direction/notes,
double-clicks and accepted/uncertain operations remain protected.

A solved older source has a separate Reopen for merge button. It explicitly
authorizes only a collision-protected source status change. It does not merge,
reassign or send a reply; the destination stays unchanged. Source reopening is
durably reserved before the write. Lost responses survive reload; recovery reads
the original pair without replaying reopening. An observed active source permits
a fresh review, not automatic merge consent. Closed sources are not reopened.

Added collaborators are no longer an unexplained manual-only dead end when
their exact identities are readable. The opt-in connector preview shows each
name, email, role and ID. A separate privacy approval is required, and the server
and connector both check the exact additional ID set and ticket timestamps.
Unverified identities, organization/requester/brand differences and unsupported
ticket types still block merging. Private reciprocal merge comments and verified
closure/job receipts remain mandatory. No-response follow-up changes nothing.

Router uses merge review protocol 3. An older running backend shows explicit
idle-restart guidance and cannot initiate this updated flow. The configured
editable Zendesk connector dependency is owned by the separate superdojo
repository, not by a duplicated Router endpoint. Local changes were reconciled
on the existing Router codex/work and superdojo codex/zendesk-view-selection
branches; no publication, live action, browser refresh or service restart is
implied. The two-repository nightly authorization for Router/agent-skills does
not authorize integrating superdojo.

Synthetic coverage: test_zendesk_merge_review.py, merge HTTP schema tests,
test_ticket_merge_defaults.mjs, existing action/discovery/recovery/follow-up
checks and the configured connector's tests/test_merge.py. All browser tests
use isolated headless fixture processes, never working Chrome.

## Visible unavailable-merge explanations — November 24, 2026

A saved `Merge unavailable:` explanation renders above the copy boxes as a
non-actionable card, rather than disappearing with a rejected merge suggestion.
Legacy operator appendices that explicitly rule out a merge because the related
ticket is closed retain the same display-only explanation. Historical rejections,
quoted text and the customer-reply box do not create this card. Its label says
Saved review; it is not a fresh status check or a verified merge receipt.

The card displays the owning response's explanation and verified-format links;
Router does not author a second eligibility policy. An ambiguous note-only set
does not select a target. No merge button, guide, automatic preview, regeneration,
new turn or active merge-review count is added. Existing draft ownership,
stale/completed handling, exact-pair receipts and unrelated-ticket isolation stay.
Both original copy boxes remain unchanged, including old no-reply dispositions.

The owning Zendesk recipe and desktop merge skill now explicitly distinguish
Closed from Solved and require the precise blocked direction/status outside the
copy boxes. They preserve remaining work and separate action authorization; no
reopening, reversing, replacement ticket or automatic target substitution.

Synthetic model and full-page tests cover old/new explanation formats, no action
controls, both draft tabs, responsive layout, no replay and ticket isolation.
Sources and affected mirrors are saved locally for scheduled publication. The
current broad owner-package check has an unrelated stale inventory fingerprint
for the untouched Zendesk SKILL.md; its active/canonical copies agree. Do not
claim full-package validation until that separate discrepancy is reconciled.
No live customer conversation, browser tab or operational service was changed.

## Answer coverage does not settle consolidation — November 24, 2026

The owning Zendesk project/recipe and desktop merge skill now recommend an
eligible merge for a verified same-episode duplicate even when another ticket
already answers the question. The earlier no-merge default when consolidation
was not explicitly requested is replaced, not supplemented by a Router rule.
No repeat public reply is needed, but a standalone close recommendation waits
for the consolidation decision. Concrete separation/eligibility reasons and
Sam's explicit note-plus-solve choice remain distinct alternatives. Existing
identity, chronology, recipient/privacy, direction and action-approval gates stay.

Router's neutral discovery now includes answered/covered/duplicate references
from the generated internal note or operator appendix. It neither verifies the
relationship nor chooses a direction. Answered references are no longer rejected
solely as resolved; labels do not call them unanswered. Explicit keep-separate
decisions, historical negations and completed-pair receipts still retire their
own candidates without suppressing independent review pairs. Customer reply text
and quoted material remain outside discovery. The original copy boxes and saved
conversations are not rewritten, and opening a review performs no action.

Synthetic regression covers the previous missing-card result, saved turn/run
attention, explicit appendix decisions, exact-candidate exclusions, visible
neutral review, known-ID choices, unchanged notes and zero customer actions.
Owner/mirror/inventory copies are saved locally for the scheduled synchronization.
The display update loads on the next safe page refresh; no live refresh, service
restart or saved-customer follow-up is part of maintenance. Existing sessions
receive source revisions only through their normal authorized request path.

## Negated-comparison correction — November 24, 2026

The shared display detector excludes negated comparisons such as "not an active
split conversation" before dividing text into sentences or lines. A rejected
historical reference must not become a Suggested ticket merge card, sidebar
badge, merge-review filter entry or merge attention reason. The internal-note
link-discovery fallback also excludes the rejected paragraph rather than
reintroducing it as an unresolved related ticket. This is presentation logic,
not an age cutoff or a new workflow matching rule.

Genuine affirmative recommendations, independent candidate paragraphs and
unresolved related-ticket discovery remain available. "No merge was performed"
remains an action disclaimer, not a decision to reject a suggested merge.
Saved responses and draft text are not rewritten. The owning merge skill,
preview, consent, submission and receipt guards are unchanged.

Synthetic regressions: `node scripts/test_ticket_merge_recommendation.mjs`,
`scripts/test_ticket_merge_notice.mjs` and
`scripts/test_ticket_merge_discovery.mjs`. The browser fixtures use a separate
headless process and fixture-only transport, not working Chrome or live tickets.
This client-only change loads on the operator's next safe page refresh; no
backend restart, live follow-up prompt or saved-chat repair is needed.

## Existing discovery behavior

The existing merge notice depended on explicit operator-appendix recommendation
wording. A draft could cite an unanswered related ticket only in its internal
note and show no merge-review entry. The older prompt also left the meaning of
independent versus complementary support questions implicit.

The owning Zendesk project and merge recipe now require an explicit consolidation
decision whenever the draft cites another unanswered ticket. Verified split cases
use the existing Possible ticket merge handoff; missing evidence stays a review
blocker, and genuinely independent issues stay separate. Complementary questions
in the same verified case are not independent solely because their wording differs.
These workflow decisions remain in the agent-skills inventory-selected sources.

Router's shared display model promotes unresolved, exact Zendesk links from the
generated internal-note box or operator appendix to a neutral review card. It does
not inspect customer reply text, establish a match or select a merge direction.
The operator selects known source/destination IDs before a read-only preview;
existing identity, context-version, privacy, consent and submission guards remain.
Explicit recommendations keep their existing directional presentation.

Consent is hidden until the read-only preview is ready, rather than exposing a
disabled checkbox on ticket selection. Invalidated, loading, failed and accepted
previews do not offer consent. Completion matching uses the retained review
identity, not direction attributes a neutral card intentionally does not have.
The shared matcher returns the verified receipt for both sidebar classification
and visible-card retirement, including delayed receipt reads and fresh output
renders after reload. A receipt for another pair or only part of a candidate set
cannot clear the review. No generation, saved-chat mutation or merge replay is
needed for these presentation updates.

Ticket merge review is a separate sidebar filter with counts and row cues, also
included in Needs attention. It uses the latest saved draft, including retained
conversations outside the inbox and across days, without generating another turn,
editing saved chats or searching Zendesk. Resolved tickets, superseded drafts and
known completed merge pairs do not retain an active review cue. Account merges
remain a separate workflow. This is not a complete duplicate scan of Zendesk.

Validation uses scripts/test_ticket_merge_discovery.mjs and the existing merge,
history and submission regressions. scripts/merge_review_fixture.mjs serves the
actual local UI with synthetic records on an automatically allocated loopback
port. It imports no operational service, uses no persisted customer state, and
rejects generation, saved-chat writes, submissions and all live mutations. The
preview banner identifies it as isolated; it is not production activation.

Local sources and affected canonical skill mirrors are saved immediately;
GitHub publication remains with the existing scheduled synchronization. Existing
live tabs are not refreshed and the operational service is not restarted.

Validation: 1,292 isolated Python checks pass (one skipped), 17 routing and nine
fast-path cases pass, and submission/history plus discovery, merge action,
notice/recovery, inbox-sidebar and compact-workflow browser checks pass. The four
affected source/mirror pairs match their inventory hashes; both skill validators,
the source-derived operator-guide check, publication guard and whitespace checks
pass. Browser checks use the configured bundled Playwright and synthetic fixtures;
these results do not establish a live merge or hosted-environment compatibility.
