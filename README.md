# Recover a blocked merge and ticket, December 16, 2026

If a reviewed ticket is still on hold, the saved escalation can offer
**Investigate merge only**, **Preview ticket fields**, **Keep on hold** and
**Resume merge and prepare fields**. Investigation is read-only. Preview
shows the saved destination's copy boxes without unlocking posting. Only
explicit continuation requests the remaining account work. Keep on hold
starts nothing. The original ticket destination, purpose and selections stay
bound to that conversation. Genuine unresolved identity questions still take
priority. Reopening a conversation never resumes account work.

For interrupted Notes calls the service can match a navigation observation
to the exact retained session, caller, request, turn and recorded tool sequence.
Only a navigation state, section and target are passed to the owner. A click
to open a navigation menu is not a merge submit or completion receipt. This
observation does not exclude other attempts or authorize replay. Unmatched
evidence stays unknown; current account checks and the owner's no-replay
rules still apply. Tests: `test_merge_navigation_evidence`, `test_posting_choices`
and `scripts/test_posting_choices.mjs`. Activation requires an approved idle
restart and an operator-controlled page refresh.

# Finish a stopped merge and change ticket destination, December 16, 2026

For a stopped call transferred to Escalations with unresolved account work,
**Merge and prepare ticket** opens a review. Choose a verified form and enter
the request. Opening or canceling the review starts nothing. **Merge and
prepare fields** asks the account owner to reconcile any interrupted operation,
finish only the remaining authorized merge and cleanup, then prepare fields
in this same conversation. It does not submit the form or post a note.

The original caller choices, session, request version, destination and current
registered sources are checked before dispatch. A form is not a merge receipt.
If the merge cannot be verified, keep the actual blocker and do not repeat an
uncertain submission. Incomplete CONTACT history is a separate posting hold,
not a reason to keep sending generic Continue requests. Check again is read-only.

Use the channel link to file the form in Slack, then **Post it** in Router.
An earlier ticket in another channel cannot settle the new destination. The
registered escalation source supplies form names, channel IDs and copy labels.
The account and escalation skills own verification, form intake and posting.
Synthetic coverage: `test_posting_choices.py` and `test_posting_choices.mjs`.
Use an approved idle restart and a page refresh to activate.

# Check a blocked workflow ticket, December 16, 2026

When a filed workflow ticket has a blocked OpsHub note or a pending question,
**Check again** asks for a read-only review of the existing submission, caller
records, merge status and note history. It does not approve cleanup, refile
the ticket or post a note. Leave the answer field clear to run a check.
An explicit list of remaining actions keeps its own choices. The separate
decision to resume a stopped merge using previous selections and finish the
note requires an explicit answer. A check alone cannot supply that answer.

The button requires the updated local service and page. It binds the selected
escalation, original conversation and saved request version. A stale or duplicate
check cannot start another turn. Coverage: `scripts/test_posting_choices.mjs`
and `python3 scripts/safe_checks.py unittest test_posting_choices`.

# Change a stopped note or merge, December 16, 2026

After Stop settles, edit the correction field. **Resume** continues the
original workflow with the correction after checking existing actions.
**Draft escalation instead** carries the same caller, property details,
answers and receipts into Escalations for review. Include the destination
and the new request, for example, "Escalate to Pricing. The home was
remodeled and the seller wants another assessment." A clear switch in the
main composer uses the same draft path. Neither switch resumes a merge
or authorizes a post or Slack send. Stop does not undo completed actions.

The service verifies the original request, version and execution identity
under the history lock before transferring it. The draft opens in the
same conversation with a separate Escalations session. A stale or rejected
submission cannot become the next reply target. Older failed switches can
offer their correction for review only when the exact saved session and
caller match the preceding stopped note. Opening history runs no workflow.
Activation requires an approved idle restart and page refresh.

Isolated checks: `python3 scripts/safe_checks.py unittest test_workflow_resume`
and `node scripts/test_workflow_resume.mjs` with cached Playwright.

# Post it after a connector setup failure, December 16, 2026

If you sent a Slack draft and Router stopped before trying the OpsHub note,
open that same escalation and choose **Check and post missing note**. Do not
resend Slack. For saved connector failures this action requires a recorded
no-write outcome and the preceding draft's exact ID and posting version.
It requests a fresh check of the sent message and existing CONTACT notes.
Opening history starts nothing. Unknown or attempted writes still require
read-only verification.

The direct shortcut now waits for Slack and OpsHub startup using status
reads only. A positively pending catalog or a connected catalog missing a
required tool can use the normal checked workflow once within the original
Post it request. This does not retry tool calls. Stop, access denials,
ambiguous responses and possible writes cannot trigger that fallback.
This supersedes the narrower December 9 shortcut recovery rules below.

Refresh the idle page for saved-case recovery. The startup change needs an
authorized service restart. Synthetic coverage: `test_app_server`,
`test_escalation_completion`, `test_escalation_unattempted_history.mjs`
and `test_escalation_post_recovery.mjs`.

# Caller lookup and profile review, December 16, 2026

Caller lookup is separate from OpsHub contact cleanup and account merge.
A combined name/email lookup no longer becomes a primary-email choice.
For an older name-or-link follow-up, use **Recheck caller phone** or
**Enter OpsHub customer link**. Opening text entry expands and focuses the
answer without submitting it. An exact note read-back can retire a stale
lookup prompt, not an independent cleanup or ownership question.

Cleanup groups a single linked profile's contact values on one card.
Comparisons keep distinct records, roles, links and explicit blank fields
separate from one another and from the answer options. The original request
and receipts remain authoritative. The Notes, OpsHub context and merge
owners supply the lookup, continuation and comparison instructions.

Isolated checks: `scripts/test_composer_choices.mjs`,
`scripts/test_profile_context_ui.mjs`, and
`python3 scripts/safe_checks.py unittest test_note_status test_profile_evidence`.
Refresh the page when safe for display updates. The stale-prompt read-back
change requires an authorized service restart. Neither operation replays a post.

# Reviewing corrections for future drafts, December 16, 2026

Correct a selected draft in chat or finish a direct edit. A clear correction
already requests review. "Save where this needs to be saved" is optional.
Say "this ticket only" for a one-time change. Case facts stay on the ticket;
verified existing guidance gets a coverage receipt instead of a duplicate.
Wording and retrieval changes go to their workflow owner. A new operational
rule also requires shared knowledge and a review of dependent workflows.

The company review now labels source owners and lists the exact workflow IDs
required by validation, separately from shared knowledge sources. One incomplete
review can request missing review details once, keeping the proposed edits,
evidence and current draft fixed. This retry cannot repeat research, send a
reply or apply an unreviewed change. Unresolved conflicts, missing required
evidence and inconsistent edits remain blocked. Expand the correction receipt
for the reason. Only a verified save or verified existing coverage confirms
future guidance. A redraft on its own does not.

Covered by isolated tests in `scripts/test_source_catalog.py`. The service
loads this change on restart. Existing blocked saves are not replayed.

# Automatic property status on selected tickets, December 16, 2026

On open, focus and the existing visible-ticket timer, the banner now checks
the selected saved Zendesk draft's property even if both links already exist.
Only a ticket, context version and draft binding cross the request boundary.
The server extracts the property from the saved appendix, not customer text.
Checks share pending work and reuse successful observations for two minutes
and failures for 30 seconds. No background inbox scan, browser activation,
model turn, draft replacement, send, post or saved history edit is involved.

The read-only OpsHub adapter follows the current property and qualified flip
queries, with an exact address and ranked-flip path for older catalogs.
Acquisition follows the same latest-offer and underwriting fields as OpsHub's
useAcqOffer and AcqHeader. Resale uses its own listing and closing evidence.
The vocabulary belongs to the shared opshub-context package. An unconfirmed
participant stays visibly separate from property status. A failed refresh
shows its blocker without changing the last successful check time.

Activation requires an idle service restart and page reload. Tests:
`python3 scripts/safe_checks.py unittest test_ticket_stage` and
`node scripts/test_ticket_stage_ui.mjs` with bundled Playwright.

# Scoped transaction status, December 16, 2026

The registered Zendesk and shared OpsHub owners distinguish transaction-header
stage from individual offer history. The Zendesk owner selects the current
process side first and supplies that transaction's verified link when available.
Resale uses its own status and link, not a previous Acquisition or seller
final-offer interpretation. Router preserves required record fields in the
bundled handoff. On Acquisition only, the banner keeps limited sources such as
`(requester-matched offer only)` as evidence with their original check time,
not as a verified transaction badge. It never infers another status from
the address, link or free text, or changes a draft. Live checks are separate
from this saved fallback as described above.

Use the isolated record-context and preview fixtures, Zendesk contract checks
and the owning package's offline stage checks. New requests load revised
sources; refresh the frontend when idle. The bundled handoff wording loads
on the next service start. No live restart or saved conversation replay.

# New customer drafts and earlier SMS receipts, December 16, 2026

When an eligible Zendesk customer follow-up arrives, the existing automatic
queue drafts once for that incoming message. The current draft now leads the
ticket summary even when Zendesk recorded an earlier public reply but its SMS
handoff is still unconfirmed. The summary keeps a short warning, with the full
receipt under **History**. **Verify earlier SMS** checks the original
attempt before another submission. A new customer message is not proof of
delivery. It never retries a send or changes the ticket status.

Only a newer bound incoming message ID separates the draft from the earlier
receipt. Similar wording, edits, OpsHub-only activity and unbound previews do
not establish a new message. Same-message and uncertain outcomes retain their
verification controls. Covered by the isolated automatic message draft and
reply receipt isolation tests. Refresh when unsent work is safe to load this
client-only change.

# Receipt-bound review state, December 16, 2026

Use the shared profile review form whenever an account merge or OpsHub
contact cleanup needs clarification, regardless of record or answer count.
One identified customer gets one profile card, not a comparison against a
fabricated second account. Keep phone counts, secondary-number warnings,
the pending outcome and any supplied thread link visible. An offered email
is not a confirmed primary. If no reliable profile is identified, retain
the form, original facts and reply controls without guessing an identity.
This display rule does not change merge, cleanup, posting or sending authority.

The draft overview names the destination using the receipt and the registered
escalation directory. Thread replies link to the parent from the saved draft
operation. Older cards can use a single explicit draft-thread link matching
the same Slack workspace and channel. A parent link is never a delivery
receipt. Unnamed destinations retain the channel ID and link when available.
No live Slack lookup or history rewrite is needed. Restart the local service
when idle and authorized, then refresh to load the directory and receipt updates.

New Slack draft handoffs save one versioned next step with the originating
request, workflow, channel, draft and pending input. The same decision controls
the compact overview and the server-side Post it guard after reopening.
Manual send, delivery verification and other required input remain separate.
Neither a draft nor a search hit establishes delivery. Opening the view is
read-only. Unsupported questions keep their answer controls. Free-text-only
native replies still require conservative classification when received;
legacy responses without a saved decision retain their compatibility path.

Profile cards can use a scoped display snapshot from the current request's
OpsHub reads. The snapshot is limited to records associated with the public
comparison and never generates choices, selects a caller or authorizes a post.
The original answer list remains authoritative. Matching presentation hints
may supply labels and remove repeated context. Without usable structured
evidence the existing display path remains available. No extra lookups or
saved history migrations. Restart the service when authorized and idle to
activate receipt_bound_review_state version 1.

# Manual Slack send verification, December 16, 2026

After sending a saved draft in Slack, **Post it** verifies delivery and
continues only the missing CONTACT note. If the earlier search ran before
the message was sent, the same button remains available for a link-only
request. It does not answer identity questions or retry uncertain writes.

A new explicit link check on the supported direct connector uses the
retained draft channel, case address and original request time for a fresh
read-only lookup. This lookup has no Slack-send or OpsHub-write capability.
Only matching caller/property candidate links are passed as unverified leads
to the owning workflow, never as delivery receipts. Verification and duplicate
checks still apply. Reopening or refreshing the view does nothing. A service
restart is required for the new lookup capability.

# Profile comparisons, December 16, 2026

The comparison grid has no fixed profile-count cutoff. It shows all records
in a complete, unambiguous comparison, including records with no selectable
email. The original question defines the answers independently. Only unique
contact matches connect cards with choices. Large comparisons keep one scroll
and provide a local Jump to choices link that does not answer or resume work.
Invalid, incomplete or conflicting evidence retains its original text.

# Try Again for blocked escalations, December 15, 2026

After resolving a blocker, including signing back into OpsHub, use **Try Again**
on the latest saved escalation. It uses the same version-checked continuation
as **Continue unfinished work**. It checks existing actions first and keeps
the original caller and action limits. Opening a chat or reconnecting never
starts work. A new failure needs a new click.

An expired OpsHub session can use this path only as a standalone blocker,
without a pending question, draft handoff, recorded delivery or unresolved
posting attempt. Older services must be restarted when idle before using
this new retry. Covered by the pending escalation resume and auth reply tests.

# Manual Slack sends and Post it, December 15, 2026

After sending an existing Slack draft, use **Post it** or type `post it`
in the same escalation. Router recognizes “Send manually, then click Post it”
even when an earlier attempt saved that instruction as a question. This
checks the existing Slack message and continues the missing OpsHub note
without resending Slack. Reopening the escalation does not retry the post.
Real questions still require answers. Covered by both action handoff suites.

# Post note only, December 15, 2026

On a pending call escalation with an open text question, enter any details
and choose **Post note only** to document a prior request or instructions
without sending Slack. **Continue escalation** still submits a normal answer.
Declining escalation alone does not authorize posting. A saved decline that
reports neither action was taken offers the note action instead of resuming Slack.

This is a version-bound handoff to an independent XA Notes session in the same
conversation, distinct from the already-sent **Post it** workflow. It retains
the original caller, case and unresolved questions. It does not answer identity
questions, infer delivery from a search link, or reuse the active Notes caller.
Opening history never posts. The server claims a single transfer, rejects stale
escalation submissions and requires a matching receipt for posting success.
Focused fixtures: scripts/test_escalation_to_note.py and
scripts/test_escalation_reply_entry.mjs.

# Workflow model selection, December 14, 2026

Skill Router selects GPT-6.3 Astra for native workflows, including Notes,
XA Escalations, Zendesk, disposition, verification and account merges. The
native gateway ID is `opendoor/gpt-6.3-astra`. The separate SDK catalog uses
`gpt-6.3-astra` for technical escalation, correction planning and other SDK
generation. Both worker entry points share the SDK setting. Explicit
`SKILL_ROUTER_CODEX_MODEL` and `SKILL_ROUTER_MODEL` overrides remain separate.
Existing reasoning settings, approvals, source checks and local no-model
operations are unchanged. Runtime metadata reports the configured native
model; run metrics report the model returned for a particular native session.

The approved idle restart activated the model defaults and Zendesk read
recovery. Both catalogs listed the selected IDs; an isolated ephemeral
native session accepted the exact model with fallback disabled and no turn.
The running service confirmed the native setting and served the saved assets.
All 56 checked state files were unchanged. No customer work was replayed.
The focused 198-test set and SDK worker checks passed. A separate parity
check found a pre-existing XA Escalations local-source inventory mismatch;
the model change does not authorize or bypass that source check.

# Zendesk draft read recovery, December 14, 2026

An assigned-ticket preview on the pinned operator connection now uses four
GETs instead of seven in the ordinary case: one verified operator, the ticket,
the exact requester and the comments. Parallel reads have independent openers.
No credentials or actor checks are cached across operations. The execution
gate still checks the current operator and ticket assignment again before
drafting or reuse. Optional merged-author resolution remains separate.

Preview and drafting-access GETs can repeat just the interrupted read once
after an early transient connection failure or undecodable response. This
uses the same authentication, endpoint, pacing and cooldown rules. HTTP
rejections retain existing handling. No workflow, generation, send, note or
other write is retried by this recovery. Invalid identities and mismatched
tickets still block. A failed preflight before submission now says drafting
did not start, without referring to a nonexistent saved request. Subsequent
display refreshes do not restart a failed draft.

Validated with 263 focused isolated Python tests, synthetic manual and
automatic draft UI cases, queue, submission and routing checks. Activated
with the model change above; refresh the page after preserving unsent edits.

# Pending profile comparison, December 14, 2026

Bulleted explanations such as "Why this surfaced" end a profile comparison
without becoming another record or contact. Explicit Confirmed and Additional
prefixes on a pair of records become separate card labels, independent of order.
The single question follows the cards. Short answers share a row where space
allows, with no default selection. Only exact repeated answer lists are
removed from the summary. Qualified evidence, the original response and
continuation guards remain intact. Covered by the synthetic profile comparison
parser and pending review variants tests. Frontend only, no restart needed.

# Corrected-repost receipt display, December 14, 2026

Automatic saved-note status can reconcile an explicitly requested corrected
repost from a current OpsHub read, including a matching note posted outside the
failed worker. It requires the latest idle request/version, retained repost
intent, exact corrected body/hash, unique original customer, current caller
phone/email and a unique note created after the repost request. Old token-only
notes, same-address content drift, duplicate matches, independent questions,
source blockers and changed caller/history/journal state do not settle it.

Only the current originating result and its correction journal are updated.
Earlier failed outcomes remain audit history; unrelated active callers are not
restored or changed. No model turn, note mutation, duplicate post or local Mark
handled is used. A verified repost is labelled `Corrected note posted`, not an
in-place edit. This recovers a verified outcome; it does not enable restricted
edits or establish that the failed posting transport has been repaired.

Saved locally on retained `codex/work`; fetched and reconciled against main,
preserving unrelated work. Nine new isolated recovery tests and the pure
history-view test pass, as do the 157-test focused set, submission handlers,
19 routing/nine fast paths and whitespace checks. Full discovery ran 1,676
tests with one optional skip and one stale Notes display-bundle fingerprint
failure. That metadata was reconciled with the reviewed owner change, and the
bundle builder check plus focused module now pass. No fresh all-green full-run
claim is made. Tests use configured local authoritative workflow sources.

No live restart, customer lookup/post/edit, saved-status repair or browser
operation occurred during this implementation. Activation requires an explicitly
authorized idle restart, followed by the scoped read-only receipt refresh and an
operator-controlled page refresh after preserving unsent work. GitHub publication
remains with the existing 7 p.m. synchronization.

Activation follow-up: Sam explicitly authorized an idle restart and scoped
read-only reconciliation. Repeated idle checks passed; the exact listener was
gracefully replaced (84801 to 87849), preserving launch settings and append-only
logging. Health and served HTML/history-view assets match the saved source, and
all 53 checked active JSON state files were hash-identical across restart.
The original latest corrected-repost request/version then reconciled through
`/api/note-status`: current caller, exact full linked body and the unique new
CONTACT note matched. Its current saved result and journal now retain the actual
receipt and verified posted status. Earlier failed-edit history remains intact.
No model turn, post, edit, deletion, composer prompt or browser refresh occurred.
The full incident-report permalink remains in the saved note. Preserve unsent
work before an operator-controlled refresh to load the updated display label.
This completes receipt/display recovery only; the earlier failed repost
transport has not been represented as repaired. Publication remains queued.

# Incident-call routing and split posting command, December 14, 2026

A physical incident/report mention alone no longer selects the generic technical
escalation brief. Automatic routing requires technical, escalation or thread
context for that route; ordinary call shorthand remains in Notes. The exact
split-word command `post i t` is recognized consistently by frontend routing,
backend routing and the existing note-post authorization checks. Quoted/code
evidence, negation, draft-only and reported/hypothetical posting guards remain.
Original submitted text is never rewritten.

The registered native Notes workflow still owns caller identity, existing-report
lookup/linking and any authorized posting. This change does not create an
incident report, invent a report URL, add business instructions, replay a saved
request or repair its prior outcome. Synthetic tests cover default routing,
split posting recognition, direct HTTP dispatch, native-source ownership and
the OpsHub readiness gate. Existing filed-record source/acceptance tests pass.
Full isolated discovery passed 1,668 tests with one optional skip. Submission
handlers, all 19 routing/nine fast-path cases and whitespace checks also pass,
using configured local authoritative workflow sources.

Saved locally on retained `codex/work`, after fetching and comparing current
upstream source/history. No live service restart, browser operation, customer
conversation change or external post occurred. Activation needs an explicitly
authorized idle restart and an operator-controlled page refresh after preserving
unsent work. Publication remains with the existing 7 p.m. synchronization.

Activation follow-up: Sam explicitly approved the idle restart. Repeated idle
checks passed, and the exact verified listener was gracefully replaced (83097
to 84801), preserving executable, arguments, environment, workspace and
append-only logging. Runtime health passed and served HTML matches the saved
frontend. All 53 checked active JSON state files remained hash-identical.
No working-browser refresh, workflow/model turn, original-request replay,
customer action, note post or saved-status repair occurred. Preserve unsent work
before an operator-controlled page refresh to load the frontend change.

# Slack read-format receipt compatibility, December 14, 2026

Escalation verification recognizes Slack schema-v1 `slack_data` message records
and channel-prefixed detailed thread transcripts, in addition to the existing
legacy format. Structured and JSON-text transports are supported; duplicated
representations must agree. Exact channel, parent timestamp and structured
message references bind the returned replies. Message-body links, quoted
metadata, concise transcripts without timestamps and unseen paginated replies
do not become delivery receipts. Reads never become automatic-send receipts.

Saved-receipt reconciliation also accepts the latest completed turn's current
note reads, not just note-create receipts. It selects the retained customer/note
IDs and still requires the complete matching body-hash set, evidenced Slack
link, latest idle request/version and absence of independent blockers. Unrelated
notes returned by a scoped customer read do not replace the target. Existing
stale/concurrent, multi-customer, source, question and duplicate-action guards
remain unchanged.

Synthetic coverage in `scripts/test_slack_read_formats.py` reproduces both
missing-format failures before the fix. Saved-completion tests cover exact
read-only evidence and rejected changed/missing/conflicting note records.
Full isolated discovery passed 1,663 tests with one optional skip; final focused
receipt checks, three existing completion/note-status/pending-outcome browser
fixtures, submission handlers, 17 routing/nine fast-path checks and whitespace
checks pass. Dependencies remain local authoritative skill packages and bundled
Playwright, not a clean hosted setup.

Saved locally on retained `codex/work`, after fetching and comparing upstream
source/history. No live service restart, browser operation, customer/chat change,
saved-status repair, send or post occurred. An explicitly authorized idle Router
restart is required to activate this backend change. Older flags then require
scoped saved-receipt reconciliation; the source fix does not rewrite them.
GitHub publication remains with the existing 7 p.m. America/New_York sync.

Activation follow-up: Sam explicitly authorized the idle restart and archived
receipt reconciliation for the two reported escalations. An initial transient
service connection deferred the restart without stopping anything. Final idle
checks passed, then the verified listener was gracefully replaced (30320 to
83097), preserving executable, arguments, environment, workspace and append-only
log destination. Health passed and all 53 checked active JSON state files were
hash-identical across restart. Both original latest request/version bindings
reconciled through `verify_saved_post` using archived tool evidence only. Their
saved completion states now confirm Slack and the OpsHub note. Original output,
all unrelated history/workflows, request identities and history preferences were
preserved. No model turn, browser operation, external send/post or workflow
continuation occurred. No working-tab refresh was performed. Publication remains
queued for the scheduled synchronization.

# Automatic reply delivery readiness, December 14, 2026

Delivery checks already start when a reply draft renders. A result arriving
during submission preparation or an open approval was previously discarded,
leaving the send controls deferred until a manual Refresh or Retry. The shared
email/SMS controls now retain that validated, ticket/view/options-bound result
and apply it automatically after review releases it. They never replace a ready
approval or consume the final Send confirmation. Explicit action/status choices,
disposition, attachments and unsent draft text remain in place.

Failed read-only delivery checks get one bounded automatic retry, respecting
reported provider waits. Hidden windows pause retries and resume on return.
Identity changes, sign-in requirements, verified unavailable routes, uncertain
submissions and exhausted attempts keep their real blockers. Navigation and
new option generations invalidate old results and timers. Post-merge handoffs
share this retry budget instead of looping on failed reads. No submission or
outcome-verification action is retried by readiness recovery.

The new synthetic `scripts/test_delivery_readiness.mjs` reproduces the original
review race against the fetched main version, then covers preparing/ready
approvals, automatic recovery, email/SMS, preserved choices, bounded failure,
hidden-window resume and cross-ticket isolation against the local fix. Existing
reply selection, SMS controls, receipt loading, unified submission, submission
handlers and all 17 routing/nine fast-path checks pass. Browser fixtures use
bundled Playwright and isolated HTTP, not working Chrome or live records.
Full isolated Python discovery also passes: 1,654 tests, one optional skip.
JavaScript syntax and whitespace checks pass. Publication validation is deferred.

Saved locally in the canonical repository root on retained `codex/work`, after
fetching and comparing upstream content/history. No live browser, customer
workflow, service restart, commit or push was operated. This frontend-only fix
loads on one operator-controlled refresh when unsent work is safe; subsequent
delivery readiness updates are automatic within the limits above. GitHub
publication remains with the existing 7 p.m. America/New_York synchronization.

# Escalation verification-to-continuation handoff, December 11, 2026

A newly completed verification rendered its workflow controls while the local
request still had its running state. That correctly suppressed continuation
during work, but left only Verify current state after the request finished.
Eligible idle escalation controls now reproject after the request settles, so
Continue unfinished work appears immediately without reopening the saved chat.
Verification remains read-only and never automatically resumes an action.

An explicit retry accompanied by a completed access prerequisite, such as
`try again I joined the channel`, now uses the existing frozen-request Resume
transport instead of an ordinary follow-up to a read-only session. The complete
operator wording reaches the owner as continuation context. Original caller,
request/version, action limits, source checks and duplicate/outcome guards are
unchanged. A bare access update, future/conditional request, quoted command,
changed target or additional/limited action does not qualify for this shortcut.
Other workflows retain their existing exact-command retry handling. Required
questions and concrete connector/source/posting blockers keep their controls.

Pure command parsing and synthetic browser coverage exercise qualified retries,
the fresh Verify-to-Continue transition without navigation, one request per
explicit command, retained context, unchanged action limits, stale/duplicate
controls, old-service handling and preserved unrelated unsent text. Backend
tests verify the full access context remains bound to the original workflow
with receipt reconciliation and no new escalation mode. No business guidance
or visual styling was changed.

Validation: the pure command test, both isolated recovery browser fixtures,
108 focused backend tests, submission handlers, 17 routing/nine fast-path
checks, inline-script compilation and whitespace checks pass. Full isolated
Python discovery ran 1,644 tests with one optional skip and the same three
previously documented unrelated saved-wording/runtime-macro source-evidence
failures. Those sources and bundles were not modified or bypassed. These tests
use the locally configured owning packages, not a clean hosted environment.
Publication validation is deferred to the scheduled synchronization task.

Saved locally in canonical Router on retained codex/work after fetching and
reviewing upstream content/history, preserving unrelated work. No live app,
customer action, workflow continuation, saved-chat repair, browser reload,
service restart, commit or push was performed. This frontend-only correction
loads on an operator-controlled refresh after preserving unsent work; it does
not need a backend restart. Publication remains with the scheduled 7 p.m.
America/New_York synchronization task.

# One complete profile comparison, December 11, 2026

Removed the older role-line snapshot parser that could independently produce
email-only cards after the complete comparison failed validation. That path
discarded supplied names/phones and had no represented source span, leaving
the full raw comparison above incomplete cards. Cards and blocker subtraction
now use profileReviewProjection, returning the same complete records and exact
source span. Rejected linked evidence never becomes a thinner snapshot through
answer-label or role-line fallbacks. Offer-only Name: email snapshots remain
supported only where no linked record evidence exists to lose or contradict.

Email-as-name rows retain their supplied phone and email facts without inventing
a person's name. Actual supplied person names remain in their own card. Role
records may include verified-caller-phone qualifiers. Explanation/status headings
bound the comparison even when those explanations contain property links, so
genuine ownership uncertainty is not mistaken for an invalid extra record.

The existing Opendoor cards now have no stock check-the-details sentence.
The exact repeated same-caller-number/different-emails explanation is omitted
only when every card actually supplies a common normalized phone and distinct
primary emails. Actual posting blockers, unknown ownership, unrepresented
claims, missing values and frozen originals remain. No business/action rule or
customer state changes. The separate saved-note-status warning is unchanged.

New pure regression first reproduces the lossy fallback, then verifies one
complete source/entry projection, email-case deduplication, names and exact
per-record phones, qualified phone evidence and property-link explanation
boundaries. New synthetic browser checks cover all four workflows, saved/direct
views, both themes/three widths, no duplicate profile prose or generic intro,
complete field mappings, preserved important reasons/missing evidence, rejected
partial groups, unsent text and independent questions. Earlier profile parser,
layout/snapshot/candidate/record-position, compact review, pending outcome,
confirmation, submission, 17 routing/nine fast-path and whitespace checks pass.
Inline scripts compile. Bundled Playwright uses isolated headless browsers and
synthetic HTTP only. Full isolated Python discovery ran 1,643 tests, one optional
skip, with the same three documented unrelated source-fingerprint failures.

Saved in the canonical Router root on retained codex/work after fetching and
reviewing upstream history/content, preserving unrelated work. A read-only
static HTML comparison confirmed the running local service serves this source;
it did not inspect the loaded tab or access any customer/workflow API. No live
chat, browser operation/reload, customer lookup, post/send, restart, commit or
push occurred. Preserve unsent work before an operator-controlled refresh.
GitHub publication remains with the existing 7 p.m. America/New_York sync.

# Position-independent profile records, December 11, 2026

The earlier fixes still missed ordinary comma-separated records with the
customer URL last. The shared parser now treats a record as one safe customer
reference plus its supplied facts, rather than separate Markdown/URL-position
schemas. URL-first, URL-middle, URL-last and own-next-line references use the
same extraction of role, name, emails, phones and missing-value/qualifier text.
Phone-only caller records and parenthetical source names remain distinct.

Profile-ownership questions can scope a complete unique group without a stock
heading or an email choice per record. A later primary-email subset does not
hide other candidates or the phone-only caller. Email-only questions retain
exact coverage of the offered answers. The December 16 change above supersedes
the original 50-record limit. Unsafe, missing, duplicate
or ambiguous references do not become complete comparisons. Actual outcome
sentences with customer links stay outside the comparison. Unsupported layouts
format both raw and Markdown customer links safely, retaining frozen originals.

Existing Opendoor profile-card styling is reused. No identity conclusion,
finite answer, caller binding, action state, receipt or business rule changes.
The separate saved-note-status warning is not repaired or rerun by this edit.

New pure regression reproduces URL-last six-profile rows, then covers 60
URL-position/list/wrapping combinations with two to twelve records, absent
contacts, parenthetical names, ownership scope, unsafe/missing/duplicate rows,
outcome boundaries and 50/51-record limits. New isolated UI checks cover six
and nine records in Notes/Merge/Verification/Escalations, both themes and three
viewports including short windows, exact record mappings, one readable scroll,
original evidence, unsent text and independent/stale-choice guards. All earlier
profile parser/choice/layout/snapshot, compact review, pending outcome,
submission and 17 routing/nine fast-path checks pass. Inline scripts compile
and whitespace checks pass. Bundled Playwright uses fresh headless browsers and
synthetic fixture HTTP only, never the working browser or application service.

Full isolated Python discovery: 1,643 tests, one optional skip, the same three
documented unrelated wording-bundle/macro-source failures. No unrelated owner
or generated source was modified. Saved locally on retained `codex/work` after
fetching and comparing current upstream history/content. No production chat,
caller lookup, note action, browser reload, service restart, commit or push was
operated. An operator-controlled refresh loads the frontend correction after
preserving unsent work. Publication stays with the existing 7 p.m.
America/New_York synchronization task.

# Profile comparisons bound to current choices, December 11, 2026

The preceding phrase-specific fix was insufficient: an email-labelled customer
link list under an unfamiliar introduction still rendered as raw Markdown.
The primary email-choice display path now identifies complete linked record
groups from the actual finite answers, not a list of introduction phrases.
It requires every record to match an offered email, every offered email to be
represented, distinct bounded customer URLs, a matching explicit count where
present and exactly one matching group. Partial, ambiguous or unsafe evidence
is not silently turned into a complete comparison. Explicit role/comparison
sections remain compatible with name and relationship questions.

Linked email labels populate Email, never Name. Explicitly group-scoped names
and all-with phone values can populate those records without assuming that a
caller-number mention supplies a profile phone. Negated/conditional phone
statements, quotes and fenced evidence do not establish shared contact facts.
Four profiles use a balanced two-by-two grid, stacked on mobile, reusing the
existing Opendoor card styling. Unsupported comparison layouts retain their
evidence with safe supplied customer links instead of literal Markdown syntax.
No HTML is interpreted; unsafe URLs remain inert text. Frozen original text,
actual blockers, independent questions, action state and reply guards remain.

New pure structural tests reproduce the four-profile failure before the fix
and cover 75 introduction-independent layouts with two to six profiles, plus
missing/mismatched choices, quoted/partial/duplicate/unsafe/ambiguous groups and
explicit shared-fact limits. New isolated browser tests cover Notes, Merge,
Verification and Escalations, saved/direct responses, both themes/three widths,
long distinct emails, exact record links/contacts, safe fallback, preserved
unsent work and stale/duplicate/bound-continuation guards. Existing profile
parser/layout/snapshot/choice, pending-review/outcome, contact-fact, hierarchy,
submission, 17 routing and nine fast-path checks pass. Inline script compilation
and whitespace checks pass. Browser tests use bundled Playwright, synthetic
fixture HTTP and fresh headless browsers only.

Full isolated Python discovery again ran 1,643 tests with one optional skip and
the same three already-documented unrelated wording-bundle/macro-source failures.
Those files were not changed or bypassed. Saved locally on retained `codex/work`
after fetching and comparing upstream history/content. No live conversation,
browser reload, service restart, customer action, commit or push occurred.
Operator-controlled refresh loads this frontend change after preserving unsent
work. GitHub publication remains with the scheduled 7 p.m. America/New_York sync.

# Pending profile review format gaps, December 11, 2026

The shared display now recognizes complete returned-profile lists such as
`Current reads still return two separate profiles:` and explicit Caller/Matched
role records without a stock comparison heading. Role-linked Keeping/Other
records use their supplied names, emails and phones in the existing separate
profile cards, not raw Markdown paragraphs. The existing Opendoor neutral-card
styling and labelled fields are reused. Complete-record/count, bounded customer
URL, quote/fence and safe-fallback guards remain in force. The exact saved
response and resolved selections remain available, unchanged.

Manual merge directions shown beside the answer entry are no longer repeated
inside the posting blocker. A note explicitly pending on contact/profile input
now says which prerequisite it awaits instead of claiming an uncertain posting
result. Actual posting uncertainty, expired access, upstream failures, terminal
stages and verified receipts retain priority. Reported non-submission is still
labelled as reported, never converted to a verified receipt or settled workflow.
These are display projections, not business rules, new choices or authorization.

`scripts/test_pending_review_variants.mjs` covers the three synthetic display
shapes through saved and direct responses in Notes, retained Merge tasks and
Escalations, both themes and desktop/mobile. It verifies separate records and
contacts, a single blocker/prompt, exact original evidence, preserved unsent text
and zero workflow executions. Extended pure parser/status tests cover linked
roles, wrapped contacts, missing headings, invalid/partial/quoted records,
prerequisite-versus-uncertain labels and receipt/access/stage priority. Existing
profile layout/snapshot/choices, compact review, pending outcome, confirmation,
contact-facts, hierarchy/contrast, helper-blocker, submission and 17 routing/nine
fast-path checks pass. Browser checks use bundled Playwright on NODE_PATH with
fresh headless browsers and synthetic fixture HTTP only.

Full isolated Python discovery ran 1,643 tests, one optional skip, with the same
three previously documented unrelated wording-bundle/macro-source fingerprint
failures. Those sources and generated bundles were not changed or bypassed.
Syntax and whitespace checks pass. No clean-hosted or all-green full-suite claim.

Saved locally in the canonical Router root on preserved `codex/work`, after
fetching origin and reviewing affected upstream content/history. Unrelated
working changes and pending upstream integration are preserved. No production
conversation, ticket, browser, service restart, send/post, commit or push was
operated. The frontend correction loads on an operator-controlled refresh after
preserving unsent work. Publication remains with the scheduled 7 p.m.
America/New_York sync.

# Overlapping review and submission reads, December 11, 2026

Review/send preparation now starts the form, field-catalog and status GETs
together, while checking the same verified ticket's recipients/SMS route.
Pagination remains sequential and bounded. Read workers have private HTTP
openers/header snapshots and share the existing account pacing budget, without
ticket, requester or SMS-service metadata. Their smaller positive wake-up jitter
reduces idle slots; persisted reservations, account ceilings, Retry-After,
cooldowns and all write pacing remain unchanged.

This does not pre-create approvals or SMS rules, cache send permission, change
draft wording, skip evidence, or retry uncertain writes. Final submit still
forces a fresh schema, compares the complete reviewed context/plan, and uses
the existing collision protection, duplicate guards and exact delivery receipts.
Every worker is joined before the operation returns, including on failure.

Reproduce the provider-free comparison with
`python3 scripts/safe_checks.py submit-benchmark --iterations 3 --delay-ms 350`.
The reference uses the same validators with serial reads; both paths use the
real shared rate limiter, delayed synthetic responses and identical GETs.
This measures read preparation only, not live end-to-end sends or AI quality.
The synthetic checks compare complete contexts, fingerprints and plans, and
exercise changed evidence, missing options, pagination, private read clients,
read-only preparation and one explicitly approved simulated submission.

181 focused isolated tests and the handler/routing checks pass. Full Python
discovery ran 1,640 tests, one optional skip, with the same three pre-existing
wording-bundle/macro-source fingerprint failures documented in PUBLICATION_STATUS.md.
No unrelated source or generated bundle was changed to hide those failures.

Saved locally for the scheduled 7 p.m. America/New_York GitHub synchronization.
Backend activation needs explicit approval for an idle service restart. No live
customer action, working-browser operation or service restart is part of testing.

Activation follow-up: Sam approved the idle restart. After the active request
finished, two final checks confirmed idle workflows/action journals and no
established service connections. The verified listener was replaced (3980 to
30320) with its launch settings and append-only log destination preserved.
Runtime health passed; all 100 checked sources and 8,853 checked saved-state
files were unchanged. The performance backend is active. No customer work was
replayed and no browser refresh was performed. Publication remains scheduled.

# Automated-notice ticket-only route, December 11, 2026

The inventory-selected Zendesk owner now provides a complete early Fast Index
route for generic third-party automated notices with no support ask or known
case. It stops before shared-record source loading and requester/profile reads.
Ticket coverage, real requests, known properties, unresolved prior questions and
action-outcome checks retain their gates. Footer HELP/STOP text does not establish
sender intent, spam, prior resolution or a completed unsubscribe. No Router
keyword classifier, model setting or live draft was changed.

Owning active/canonical sources and inventory hashes are saved locally. Router
checks cover delivery through the existing entry and revision invalidation;
synthetic output checks cover notice-only and exception cases. These do not prove
live-model decisions, end-to-end timing or token savings. No browser attachment,
service restart, customer action, commit or push is part of this correction.
Publication remains with the existing 7 p.m. America/New_York synchronization.

Validation: 111 focused isolated Router source/transport/reuse/disposition checks,
20 owning-package checks (including 15 synthetic expected drafts), both active
and canonical skill validators, 61 owner/mirror/inventory records, submission
handlers, 17 routing cases, nine fast paths and whitespace checks pass. The full
isolated suite ran 1,643 tests with one optional skip and the same three previously
documented call-wording and Escalations macro-source fingerprint failures. Those
unrelated sources were not modified or bypassed. The optional local-only benchmark
could not capture its fake runner after the current draft-access gate rejected its
incomplete fixture; it supplies no timing result for this change.

# Separate profile contact cards, December 10, 2026

Caller-match lists introduced by native prose such as “has two named profiles
matching the caller number” now use the shared profile comparison instead of
falling back to a raw Markdown paragraph. Parsing requires the complete stated
record count and the existing bounded customer-link checks. Unsupported,
quoted, unrelated and incomplete comparisons retain their original evidence.

Each profile now has a separate bordered card and numbered header, with email
and phone in distinct labelled rows. Email values receive restrained emphasis;
phone values retain tabular numerals. Cards stack on mobile. Opendoor brand
guidance informed the neutral surfaces, whitespace and blue accent.
An omitted contact says **Not supplied**; a caller-number match never invents
a phone value. Additional unnamed phone-only context and the unresolved posting
outcome stay visible. Existing answer text, independent identity decisions,
continuation guards, original saved responses and unsent input are unchanged.

Validation: pure parser checks pass 48 existing format combinations plus native
caller-match headings, omitted phones, declared-count mismatches and unsafe or
quoted content. Isolated headless layout checks cover Notes, retained Merge
tasks and Escalations, both themes, desktop/mobile, distinct supplied phone
values and missing contacts. Existing profile choices/snapshots, compact pending
reviews, posting outcomes, hierarchy/contrast, submission and 17 routing/nine
fast-path cases pass. Inline scripts compile and whitespace checks pass. Browser
fixtures reuse bundled Playwright, their own synthetic transport and headless
browser, never working Chrome or a live service.

Full isolated Python discovery ran 1,629 tests with one optional skip and the
same three already-documented source-consistency failures: `test_call_wording`
and the runtime-topics/runtime-drafts cases of `test_request_macro_sources`.
Those unrelated owning sources and generated bundles were not modified or
bypassed. This is not an all-green full-suite claim.

Saved locally in the canonical Router root on preserved `codex/work`, after
fetching and reviewing remote history and content. No workflow skill source,
customer conversation, working browser, service restart, send/post, commit or
push was operated. This frontend-only change appears on an operator-controlled
refresh when unsent work is safe. Publication validation and GitHub integration
remain with the existing 7 p.m. America/New_York synchronization task.

# Reply attachments in Disposition and text file links, December 10, 2026

Attachments use the existing **Disposition → Attach files (optional)** picker.
The redundant **Attach photos or documents** shortcut beside Disposition and
Review was removed after operator review. Closing and reopening Disposition
preserves selected files without uploading or sending them.

The shortcut-only cleanup passed the isolated full-page submission, dock/layout
and handler/routing suites, 95 focused backend tests, syntax and whitespace
checks. The submission fixture verifies the single Disposition attachment path
and preservation of selected files when the form is closed and reopened.
This frontend cleanup appears on an operator-controlled refresh when unsent
work is safe. No live ticket, working browser, service restart, send or post was
operated. The local save remains pending the scheduled 7 p.m. GitHub sync.

Email replies keep their reviewed binary-attachment path. Verified SMS replies
can select the same supported photos/documents and send their Zendesk download
links in the text. This is not outbound MMS and does not add an unverified media
parameter to the Opendoor webhook or change any provider/account setting.

Selection/drop remains local. For texts, **Upload files for text review** is a
separate explicit operation that uploads to Zendesk without posting a comment,
creating a send rule or sending a text. The final approval displays the exact
message including every link, names/sizes, recipient, sender and ticket changes.
Files count toward the existing 1,600-character text limit. Existing Zendesk
access controls remain in force; recipients may need to sign in. No public file
hosting, access-setting changes or claim of handset delivery is introduced.

Uploads have durable pre-network claims and no automatic replay after uncertain
outcomes. Repeated successful preparation reuses the same verified upload.
Ticket/session/hash/expiry and fresh route-fingerprint checks bind files to the
original conversation. Final sending attaches those exact uploaded files to the
same comment and uses the reviewed body, without uploading twice. Independent
comment readback must match file identity/name/size and the texted URL before
confirming; the existing SMS handoff receipt remains separately required.
The unmodified draft remains the duplicate-send and saved-outcome lookup key.

Limits remain five files, 10 MiB each and 20 MiB total, with one-hour local expiry.
Navigation/reload clears the picker. Removing files invalidates approval and
clears local data; already uploaded, unused remote files follow Zendesk retention.
No automatic downloads from OpsHub or other systems are added.

Validation: 153 focused backend tests and isolated submission, dock/layout,
reply-recovery and reply-selection browser suites pass, plus handler/routing,
syntax and whitespace checks. Full Python discovery ran 1,623 tests, one skip,
with three unrelated wording/source-consistency failures in `test_call_wording`
and the runtime-topics/runtime-drafts cases of `test_request_macro_sources`.
Those owning sources and generated wording bundles were not changed here.

Saved locally in the canonical workspace on `codex/work`, preserving existing
accepted work after comparison with fetched `origin/main`. Activation requires
an explicitly approved idle service restart and an operator refresh when unsent
work is safe. No live customer action, working-browser operation or restart was
performed. GitHub publication remains with the existing 7 p.m. synchronization.

# Ticket-specific reply evidence and warnings, December 10, 2026

Follow-up loading-order correction: ticket entry now reads the local submission
journal independently of remote form, authentication and delivery controls.
Confirmed Router replies restore without waiting for those controls. Pending
Router SMS attempts restore their specific saved outcome, not a generic missing
reply warning. An unresolved check, including a direct-Zendesk read-back still
waiting for verified context, shows Checking saved reply status instead of a red
unverified banner or a Not sent/Not posted headline. Read failures retain their
concrete blocker. Late responses remain bound to the original ticket and output
version; no saved customer history is rewritten and no action is replayed.

The first correction did not exercise this slow-form loading order. The added
`scripts/test_reply_receipt_loading.mjs` first reproduced that gap, then passed
with remote forms deliberately held for a confirmed Router send, pending Router
SMS, direct-Zendesk reply and genuinely unmatched draft. The actual-page startup
fixture covers exact receipt recovery ahead of held forms and an 803-request
saved backlog. Existing independent-ticket read-back, receipt isolation,
completion, note-only completion, SMS, submission and compact-status checks pass.
The running local static asset was compared by digest to the saved source without
operating the working browser or a customer workflow. Activation of this frontend
change requires only an operator-controlled refresh when unsent work is safe.

Missing Router send receipts now mean customer reply not verified, not never
sent. A pending Router submission removes that generic warning and retains its
specific outcome instead. In particular, a public reply recorded in Zendesk
with an unconfirmed SMS handoff remains blocked from resend and does not become
Ticket complete merely because a matching comment is visible.

Replies sent directly in Zendesk can be recognized from the existing fresh
read-only ticket conversation. Recognition requires the exact ticket, requester,
saved draft incoming message, current operator, complete public reply body and
chronology. Saved previews, related-ticket history, OpsHub display mirrors,
private/truncated comments and other authors do not count. This verifies the
public comment only, not handset delivery or attachments. Public reply modes
stay blocked from duplicate submission, including when evidence arrives after
review. No submission receipt or workflow completion is invented or persisted.

Ticket submission state rebinds when the ticket or output version changes, even
if draft DOM nodes are reused. Late read responses cannot restore another
ticket's banner or verification controls. Confirmed Router receipts can use the
saved draft's exact incoming ID while delivery options load separately.

Synthetic regressions: `scripts/test_reply_receipt_isolation.mjs` and
`scripts/test_ticket_reply_readback.mjs`. They cover the independent Router SMS
and direct-Zendesk paths, invalid/foreign evidence, reused nodes, late responses,
saved-preview rejection and unsent composer preservation with no operational
actions. Existing send recovery, completion, note-only completion, submission
and exact-ticket status checks also cover these paths.

Saved locally in the canonical Router root on preserved `codex/work`, after
fetching and comparing upstream content/history. No live ticket, customer chat,
working browser, service restart, send/post, commit or push was operated. The
frontend change loads on an operator-controlled refresh after preserving unsent
input. GitHub publication remains with the scheduled 7 p.m. America/New_York sync.

# Inline profile comparison hierarchy, December 10, 2026

Role-prefixed Markdown records such as `Caller profile: [Name](customer URL)`
now use the existing shared comparison display instead of leaving raw links
and contact paragraphs above the questions. The same bounded customer-URL,
whole-comparison and quoted-content guards apply. Supplied roles, names,
multiple phone values, unnamed records and explicit missing-email evidence
remain intact. Inline phone/email field labels no longer become stray notes.

Profile reviews distinguish the unresolved posting outcome with a compact
outlined badge and the explicit Why this surfaced paragraph with a labelled
neutral callout. Existing joined profile columns, field labels, short View
links and single-column mobile layout provide the comparison hierarchy.
Opendoor brand guidance informed the neutral surfaces and restrained accents.
Questions, independent answers, original responses, action receipts and saved
workflow state are unchanged. Unknown comparisons retain their original text.

Validation: the pure parser first reproduced the missing inline-role format,
then passed 48 format combinations plus unnamed/missing-email, multi-phone,
quoted, partial and unsafe-link cases. Isolated headless checks pass across
Notes, retained Merge tasks and Escalations, light/dark themes and desktop/mobile
layouts. They verify exact saved evidence/blockers, independent decisions,
original-case/stale/duplicate guards, unsent work, unobscured controls and zero
workflow submissions from display or incomplete-answer interactions. Existing
compact pending reviews, pending outcomes, profile snapshots/choices, hierarchy
and contrast, confirmation, submission and 17 routing/nine fast-path cases pass.
Browser fixtures use cached Playwright and synthetic records, not working Chrome.

Full isolated Python discovery ran 1,616 tests with one optional skip and three
source-synchronization failures outside this frontend change: the saved wording
bundle differs from its current owning source, and the existing runtime-topics
and runtime-drafts macro evidence fingerprints differ. Those files were not
modified or bypassed. This is not an all-green full-suite claim. Inline-script
compilation, changed-test syntax and whitespace checks pass.

Saved locally in the canonical Router root on preserved `codex/work`, after
fetching and reviewing remote history/content. Unrelated local and upstream
work is preserved. No customer conversation, working browser, workflow source,
service restart, send/post, commit or push was operated. This frontend-only
change loads on an operator-controlled refresh after preserving unsent input.
Publication validation and GitHub integration remain with the scheduled 7 p.m.
America/New_York synchronization task.

# Remove duplicate pending-review chrome and contact labels, December 9, 2026

Compact pending reviews now carry their existing posting outcome and concrete
blocker inside the review card, above the comparison and answer controls. The
same status node is moved, not cloned, and returns to its originating output
before redraw. A replaced output discards its old projection. Reported
non-posting, unconfirmed outcomes, receipts and saved workflow state stay
unchanged. Existing neutral surfaces, type and spacing follow Opendoor styling.

Saved non-ticket reviews no longer show a redundant Original response row when
View thread already contains that exact response. The full text and copy
controls remain in the thread; unsaved/direct-display fallbacks retain their
disclosure. Current feedback context still includes the visible posting blocker.
No answer control is cloned or changed, and independent decisions remain separate.

Profile comparison parsing now consumes Email:/Phone: field labels instead of
printing them again beneath the actual values. Repeated contacts within one
profile render once. Distinct numbers, shared contacts across separate profiles,
qualifiers and unsupported evidence remain available without inferring identity.

Validation: synthetic parser coverage first reproduced the stray field labels,
then passed 32 format combinations plus repeated-contact/qualifier cases. Isolated
browser checks cover Notes, retained tasks and Escalations, both themes and desktop,
short-window and mobile layouts; exact original text in View thread; redraw and
stale-status cleanup; independent answers; caller/version binding; duplicate
submission guards; unsent work and zero workflow submissions from display changes.
Existing pending outcomes, receipts, profile snapshots/choices, confirmation,
reply-entry/navigation, hierarchy/contrast, feedback, source-save, submission and
17 routing/nine fast-path checks pass. Browser fixtures reuse cached Playwright,
never working Chrome. Publication validation remains with the scheduled sync.

Full isolated Python discovery ran 1,611 tests with one optional skip and the two
previously documented source-evidence fingerprint failures for runtime-topics and
runtime-drafts. Those sources and evidence were not changed or bypassed. This is
not an all-green full-suite claim. Syntax and whitespace checks pass.

Saved locally in the canonical Router root on preserved codex/work after fetching
and comparing remote content/history. Existing unrelated changes and pending
upstream commits are preserved. No skill package, live browser/customer workflow,
saved conversation, service restart, commit or push was operated. Static frontend
changes load on an operator-controlled refresh after preserving unsent input.
GitHub integration remains with the existing 7 p.m. America/New_York task.

# Shared compact pending reviews, December 9, 2026

Short pending reviews now use the same compact reading surface whether or not
their response contains a recognizable Profile comparison section. Prose-only
caller/context conflicts, single choices, independent decisions and unknown-fact
entry retain their exact questions and existing controls. Neutral theme surfaces,
slimmer desktop controls, larger touch targets and tighter paragraph spacing
extend the existing Opendoor styling rather than introducing another design.
The alert label/accent, concrete blocker and unresolved posting outcome remain
visible. Failures without a pending question keep their warning treatment;
copyable deliverables keep their existing dock. No profile or caller fact is
inferred from a paragraph, and no receipt or saved workflow status is changed.

Older saved workflows can retain only the question prompt in state, with its
explicit answer list in the response. The warning summary now reuses the reply
controls' exact scoped list reader, so those choices are not repeated above the
buttons. Original responses stay unchanged and collapsed. Paragraph rendering
preserves the exact text and separators, treats untrusted text literally and
retains existing channel highlighting. Continuation, caller/version binding,
independent-answer and duplicate-submission guards are unchanged.

Validation: the new synthetic compact-review fixture first reproduced the
missing shared layout, then passed across Notes, retained verification and
Escalations, both themes and three viewports. It also checks touch targets,
independent decisions, text entry, unchanged copyable notes, warning fallback,
saved evidence, detached controls, unsent input and zero workflow submissions.
Existing profile-review, pending-outcome, snapshot, hierarchy/contrast,
display-choice, confirmation, comparison-parser, escalation-reply-entry,
merge-blocker and receipt-completion fixtures pass, together with submission
handlers, 17 routing/nine fast paths, syntax and whitespace checks. Browser
checks use cached Playwright in isolated headless fixtures, not working Chrome.
Full isolated Python discovery ran 1,611 tests with one optional skip and the
same two previously documented source-evidence fingerprint failures for
runtime-topics and runtime-drafts. Those sources/evidence were not changed or
bypassed. This is not an all-green full-suite claim. Publication validation is
deferred to the scheduled synchronization task.

Saved locally in canonical Skill Router on the preserved codex/work branch
after fetching and reviewing origin/main and the existing local changes.
Unrelated work is preserved. No workflow source, customer record, saved chat,
live browser, send/post, service restart, commit or push was operated. This is
frontend-only; load it with an operator-controlled refresh after preserving
unsent input. GitHub publication remains with the existing 7 p.m. sync.

# Unfinished escalation continuation, December 9, 2026

The earlier merge-helper correction did not fix Router's read-only verification
loop. A completed verification could retain an unfinished escalation but offer
only another Verify current state action. The new Continue unfinished work
control uses the existing version-bound Resume transport for the latest idle,
unfinished escalation, not another read-only verification request. Legacy retry
wording follows this same path. It carries the original saved case and history,
keeps the retained draft/post/send limit, reconciles uncertain outcomes and
continues only remaining originally authorized work under the owning source.
Search misses and absent receipts are never promoted to proof of no prior write.

The server accepts this pending-state continuation only for the frozen original
request/version. It rechecks that binding under the history insertion lock, so
two prepared tabs cannot claim it twice. Required questions, source/preflight
failures, unverified source saves, completed/known note or Slack receipts, draft
handoffs, explicit unsettled note attempts, closed chats, different workflows
and newer/running work retain their existing controls. Opening history does
nothing. Current owning guidance is attached on an explicit escalation Resume,
without a separate source-recheck model turn; actual ownership/source failures
still fail before execution. No workflow business rule is duplicated in Router.

The shared action handler preserves unsent input and rejects stale/detached
controls. Background completion never changes the selected conversation.
The bound_pending_escalation_resume runtime capability prevents an old service
from accepting a new pending continuation as an ordinary unbound request.

Validation: 166 focused isolated backend tests; new synthetic pending-result,
HTTP completion, scope/source-refresh, atomic claim and negative-gate coverage;
an isolated browser reproducing verify-to-pending-to-continue completion,
duplicate clicks, legacy retry wording, old-service refusal, preserved drafts
and background selection; existing Resume, receipt completion, note-recovery,
history/submission suites; 17 routing/nine fast paths and whitespace checks.
These are mocked/synthetic checks with local packages, not live acceptance.
No customer workflow, browser, saved conversation, restart or refresh was
operated for this change. Saved locally on the preserved codex/work branch.
Activation needs a newly authorized idle restart and operator-controlled page
refresh. The earlier restart activated only the earlier helper/display fix.
No commit or push; publication remains with the scheduled 7 p.m. sync.

Activation follow-up: Sam explicitly approved this corrected continuation's
idle restart. Two final checks found zero active/queued requests, workflows,
Notes lanes, corrections, checking/submitting action entries and established
service connections. Only the verified port-4178 listener was replaced
(19564 to 20576), retaining launch settings and append-only log destination.
The new service confirms bound_pending_escalation_resume: 1 and bound Resume
support; served HTML/history assets match the saved files. All 8,814 checked
non-log state files and six application sources remained hash-identical, with
no state additions/removals. Backend activation is complete. No customer
workflow endpoint, saved-conversation repair, browser refresh or continuation
was performed; the operator can preserve unsent text and refresh to load the
new display. This is activation verification, not live-case completion.

# Merge navigation false-stop recovery, December 9, 2026

The inventory-owned account-merge helper now anchors readiness on the actual
unique merge-search control and bounded candidate container, not sidebar heading
copy. Partial candidate rendering settles in the existing read-only observation
and continues the same attempt. Exact keeper/selected UUID checks, original
authority, warning review and uncertain/completed-write guards are unchanged.
The helper, tests and execution reference are saved in agent-skills and its
installed source with matching inventory hashes. This is not a Router business
rule or automatic continuation after source maintenance.

Router recognizes concrete merge/navigation-helper failures as prerequisite
blockers rather than a generic uncertain-posting label, including older saved
responses. An automatic note-status check returning `not_prepared` no longer
adds a redundant warning above the actual blocker. These projections never
change saved evidence, resume a customer workflow or imply a posting receipt.

Validation includes 32 isolated helper scenarios, merge-action/result and cleanup
guards, pure blocker tests, an isolated headless saved-screen fixture, existing
note-status/pending-outcome/history/submission suites, 180 focused backend tests
and all 17 routing/nine fast-path checks. Full isolated discovery ran 1,605 tests
with one optional skip and two unrelated Escalations macro-evidence fingerprint
mismatches (`runtime-topics`, `runtime-drafts`); those source sections and evidence
were not edited or bypassed. No blanket-green suite claim. No live browser,
customer action, reload or service restart. The installed
helper and static frontend files are saved; an already-loaded page needs an
operator-controlled refresh after preserving unsent work. The Python classifier
counterpart loads on the next authorized idle backend restart. Existing retained
model sessions are not silently refreshed or replayed by this maintenance.
Publication remains with the existing daily 7 p.m. synchronization task.

Activation follow-up: Sam explicitly authorized the idle backend restart.
Two final checks confirmed zero active request, ticket, retained workflow,
Notes-lane, correction, submitting/checking action or established-connection
counts. Only the verified port-4178 listener was replaced (11954 to 19564),
preserving its executable, arguments, environment, workspace and append-only
log destination. Runtime health and served HTML/history assets passed. All
8,814 checked non-log saved-state files and four application sources remained
hash-identical, with no additions or removals. No customer workflow endpoint,
conversation repair, send/post, browser refresh or pending-case continuation.
Backend activation is complete; preserve unsent input before an operator refresh
to load the display changes. GitHub publication remains pending evening sync.

# Self-service recovery for positively unattempted escalation notes, December 9, 2026

The saved-failure screen now offers **Check and post missing note** instead of
only **Verify current state** when structured shortcut metadata positively says
no post was attempted. This supplements the same-request checked fallback below;
it does not retry automatically when a chat is opened or change a saved outcome.
The existing primary button style and neutral status card are retained under
Opendoor brand guidance, without a new style system or duplicated control.

The pure history projection requires the latest original escalation, a complete
retained five-field note, confirmed draft and posting-version token, and a
saved-note/Slack-check pre-write failure. Prose claiming no post, unknown or
attempted writes, connector-access failures, source/recovery blockers, required
questions, existing receipts and later/running attempts do not qualify. Those
states retain their existing read-only verification or input controls.

The new button uses the shared version-bound action handler with the original
chat/workflow, exact posting token and `post_note` action. The owning workflow
checks current Slack/CONTACT records and posts only the missing note. It cannot
send Slack, skip an independent gate or repeat an uncertain/confirmed note.
Opening the screen is inert; stale/detached controls and double-clicks cannot
submit twice. Background completion updates only its own case and preserves
the operator's current chat and unsent input. A real receipt removes the action.

Validation: new pure positive/negative recovery cases, the expanded headless
recovery fixture across two themes/seven viewports, existing interrupted-post,
manual-handoff and completed-escalation browser suites, submission handlers,
82 isolated backend checks, 17 routing/nine fast-path cases, syntax and whitespace
checks pass. The synthetic recovery fixture verifies exact workflow, original
chat and posting-token payloads, one checked continuation, no automatic action,
no double-click Stop, stale controls and unrelated-input preservation. No live
browser, customer continuation, send, post, status repair or restart was run.
Full discovery was not repeated for this frontend-only follow-up; its prior
two unrelated macro-evidence hash failures remain documented below.

Saved locally in canonical `samgutierrez96/skill-router` on preserved
`codex/work`, after fetched remote/history reconciliation, with unrelated work
retained. No skill or source-inventory change, commit or push. These static
controls load on an operator-controlled idle refresh after preserving unsent
work; no backend restart is required. The checked fallback below is already
active. GitHub publication remains with the existing 7 p.m. synchronization.

# Manual-send note posting continues past shortcut lookup failures, December 9, 2026

An eligible retained escalation's explicit Post it request no longer stops at
the generic saved-note completion warning when its fast Slack lookup cannot
parse or uniquely match the sent draft. The adapter marks only pre-write
snapshot/lookup failures as safe for the existing owner-checked note-only path.
That path runs once within the same submitted request, carries the original
saved call, caller/property links and full note into current-source checking,
checks existing CONTACT notes and cannot authorize another Slack send.

This does not declare Slack delivered, relax exact matching or skip workflow
questions. The owner still returns concrete missing evidence/access blockers.
Connector-access failures, Stop/cancellation, unknown exceptions and every
possibly submitted note remain non-retryable through this fallback. The durable
pre-write journal, stale-view/source guards, request deduplication and confirmed
receipts remain authoritative. Opening saved work runs no continuation, and
existing saved failure records are not rewritten by this maintenance change.

Synthetic completion tests reproduce the previous needless stop, then cover
same-request completion, real blockers, stale snapshots, independent questions,
Stop, a lost write response, duplicate requests, reopening and both button/typed
commands through the real server adapter with an unrelated caller present.
No workflow skill or provenance inventory was modified. Changes are saved
locally in canonical `samgutierrez96/skill-router` on preserved `codex/work`,
after fetched remote/history reconciliation. No live request, customer post,
Slack send, browser refresh, service restart, commit or push was performed.
Backend activation requires an explicitly authorized idle Router restart.
GitHub publication remains with the existing 7 p.m. America/New_York sync.

Validation: 167 focused escalation checks, 84 completion/handoff/transport checks,
four isolated headless handoff/recovery/completion suites, submission handlers,
17 routing/nine fast-path cases and whitespace checks pass. Final full isolated
discovery ran 1,605 tests with one optional skip and only the two previously
documented unrelated macro-source hash failures (`runtime-topics` and
`runtime-drafts`). Their sources/evidence were not changed or bypassed. Tests
use configured local skill packages and cached Playwright, not live services or
a clean hosted installation. Publication validation remains deferred to sync.

Activation follow-up: Sam explicitly authorized the idle restart and the original
saved escalation's missing CONTACT note. Two idle checks confirmed no running
or queued request/workflow/correction markers, checking/submitting action entries
or established service connections. Replaced only the verified port-4178
listener, preserving executable, arguments, environment, workspace and append-
only log destination. Runtime health passed; the six checked application sources
and all 8,818 checked non-log state files were hash-identical across restart,
with no state additions or removals. No working browser or composer was used.

Before the one standard note-only submission, revalidated its original request,
latest saved version, retained caller/property, complete prepared-note hash,
snapshot/workflow binding and positive no-write failure evidence. The checked
owner path returned a successful CONTACT note-ID receipt and complete workflow
state in 26.54 seconds. Its runtime receipts show the note/current-record and
Slack lookup calls, with no Slack send. Stopped live operation immediately on
that verified result; no cosmetic repair, second prompt, resend or repost was
performed. Customer details remain only in ignored operational storage. The
backend fix is active; GitHub publication remains with the scheduled sync.

# Bounded automatic-draft research budget, December 9, 2026

Isolated Zendesk reply-check and draft-edit runs now have a 600-second deadline
instead of inheriting the generic 240-second helper limit. Multi-record research
could otherwise be interrupted before returning either draft box. This is a
transport budget, not a faster-model claim or permission to skip required checks.
Standalone/action-capable requests retain their existing deadline. Model and
reasoning settings, evidence freshness, caller/ticket bindings, source ownership,
output validation and action permissions are unchanged.

The automatic attempt remains once per incoming message. A real timeout still
preserves old drafts and the original session, records an unfinished outcome,
and requires deliberate recovery, never an automatic model/action replay. No
partial response is promoted to a finished draft. Synthetic transport coverage
advances a clock past four minutes and verifies successful completion inside
the new budget, interruption beyond ten minutes and one submitted turn only.
Automatic HTTP and saved-chat regressions cover budget delivery, durable
duplicate guards and retained draft sessions; the headless timeout fixture
uses the new deadline while retaining old-draft and unsent-input protection.

Validation: 149 focused isolated Python tests, the timeout, automatic-message
drafting and ticket-entry headless suites, submission handlers, 17 routing/nine
fast-path cases, JavaScript syntax and whitespace checks pass. Tests use the
configured local packages and cached Playwright, not a clean hosted install or
live-model latency acceptance. Publication validation remains with daily sync.

Saved locally in canonical `samgutierrez96/skill-router` on the preserved
`codex/work` branch after fetching origin and comparing remote history/content.
No live request was started, stopped or repaired. No working browser, restart,
commit or push was performed. Backend activation requires an explicitly
authorized idle Router restart. Publication remains with the existing 7 p.m.
America/New_York synchronization task.

# Wrapped profile records and unobscured questions, December 9, 2026

The comparison reader now separates explicit record starts from their following
contact lines. Named plain URLs, Markdown links, role-labelled lines, numbered
records, paragraphs and mixed formats share the same bounded display reader.
Contact continuations stay with their exact source record; status, relationship
context and questions stay outside the comparison. Unknown or unsafe record
destinations still fail closed with the original evidence retained. No identity,
keeping-contact answer, record target or action receipt is inferred.

Structured review submission now follows its questions even when no profile
snapshot can be rendered. The former sticky footer could cover the review when
the writing area also displayed a macro reminder. The original reply controls,
pending questions, independent decisions and stale/duplicate guards are retained.
The macro reminder itself, its metadata and all approval behavior are unchanged.

Validation: `scripts/test_profile_comparison_parser.mjs` covers 32 format
combinations plus mixed, wrapped, quoted, partial and unsafe records. The shared
profile-review headless suite now uses the actual macro-reminder component and
valid synthetic metadata across Notes/Merge/Escalations and three viewport sizes;
each question's button is scrolled into view and checked for real hit coverage.
An unrecognized comparison also retains a non-overlapping question form.
Existing snapshot, pending-outcome, macro-nudge, confirmation and submission
suites pass, along with 60 focused isolated Python checks, 17 routing/nine fast
paths and whitespace checks. Full discovery/publication checks were not repeated
for this focused frontend fix; previous full-run failures remain documented.

A bounded, read-only check of the exact originating saved response confirmed
two profiles with their supplied emails/phones and pending question retained.
No real case was copied into a fixture or repository file. Served HTML and CSS
were checked against local source with no-store headers, without operating the
working browser. The working tab has not been refreshed or modified, so live
on-screen acceptance remains unverified and requires explicit refresh approval.
No customer prompt, merge, post, send, restart or saved-history repair occurred.
Saved locally on preserved `codex/work` in canonical Skill Router after fetched
remote/content reconciliation, with unrelated work preserved. Publication
remains with the existing 7 p.m. synchronization task.

Live display follow-up: Sam explicitly approved refreshing Router while idle
and verifying the originating saved review, with no answers or actions submitted.
Fresh UI and saved-request checks confirmed idle state and empty composers.
Only the existing Router tab was refreshed. The case had advanced to later
saved answers, so ordinary local history search opened the original earlier
review without resubmitting, regenerating or changing those later answers.
Both profile cards and all three independent question groups rendered in the
actual browser with the macro reminder present and a non-sticky submit row.
The temporary search was cleared and the extra history disclosure closed.
The earlier review was left visible for inspection, with no answer selected.
No merge, send, post, restart, maintenance prompt or saved-history repair was
performed. This verifies that original saved response's display, not completion
of its pending operational workflow. Source publication remains with daily sync.

# Compact profile comparison refinement, December 9, 2026

Profile reviews now use one joined comparison strip, subtle ordinal badges,
labelled View links, quieter dividers and slimmer answer controls rather than
stacked full-size form boxes. Names, contact typography, padding and gaps are
slightly smaller while preserving wrapping, focus visibility and larger touch
targets. Existing theme tokens retain the neutral Opendoor palette and blue
accents. This styling is scoped to profile reviews, not a global density change.

An explicit Profile comparison section also accepts linked profile paragraphs
without bullet prefixes, including blank lines between records. Numbered and
bulleted comparisons remain supported. Partially understood, quoted and unsafe
record destinations remain unrendered and retain their original evidence. No
profile, keeping-email choice, identity answer or operational receipt is inferred.

Extended `scripts/test_profile_review_layout.mjs` reproduces the missing
paragraph-format display before the fix and checks two/three-record reviews,
unchanged retained data, concise outcomes, independent questions, compact
desktop targets and larger single-column touch layouts. It passes alongside
profile-snapshot, profile-choice, pending-outcome, confirmation and submission
suites, 17 focused isolated Python tests, 17 routing/nine fast paths and whitespace
checks. Full discovery was not repeated for this small frontend refinement;
the previous full-run outcome remains recorded below.

Saved locally in canonical `samgutierrez96/skill-router` on the preserved
`codex/work` branch after fetched remote/history reconciliation. Unrelated local
work is preserved. No working-page refresh, browser operation, customer action,
restart, skill/source-inventory change, commit or push was performed. The new
display loads on an operator-controlled refresh after preserving unsent work.
GitHub publication remains with the scheduled 7 p.m. synchronization task.

# Comparison-first profile review, December 9, 2026

Pending profile reviews now present the workflow's supplied records as readable
cards directly above the independent caller, keeping-email and relationship
questions. Names, emails, all returned phone values, stated missing details and
labelled record links remain available without dumping full URLs into the
visible blocker. The original response remains unchanged and collapsed.

The shared display accepts a bounded explicit Profile comparison section with
linked record bullets or role-labelled profile lines. It removes duplicate
comparison prose from the blocker only when the entire section can be rendered.
Quoted/fenced/unrelated lists, unsupported destinations and partially parsed
sections retain their original evidence. Cards never select or merge a record,
invent a contact fact or count as a confirmation or action receipt.

Reviews stay in the reading area even when the response includes a copyable
note. Arrival reveals the comparison before its answer controls. One reader
scroll handles the review, and its submit row follows the questions instead of
covering them. Existing typed drafts, independent answer gates, original-case
bindings and stale/duplicate guards are preserved. Opendoor brand guidance
informed the neutral cards, labelled hierarchy, spacing and restrained blue.

Saved locally in canonical `samgutierrez96/skill-router` on preserved
`codex/work`, after fetched remote/history reconciliation. Unrelated local work
and the remote branch's two pending commits are retained. No owning skill,
source inventory, runtime state, customer conversation or live browser was
changed. No restart, operational continuation, merge, send or post was run.
These frontend-only changes load with an operator-controlled refresh after
preserving unsent work; no backend restart is needed. Publication remains with
the existing 7 p.m. America/New_York synchronization task.

Validation: the new `scripts/test_profile_review_layout.mjs` reproduces the
unformatted three-record failure before the change, then verifies comparison-
first arrival, responsive cards, one reading scroll, unobscured submission,
three independent decisions, exact original-case continuation, duplicate/stale
guards, preserved unsent text, fenced-note retention and reduced motion. It
passes in Notes, Merge and Escalations across two themes and four viewports.
Existing profile-snapshot, profile-choice, pending-outcome (including 18
source-owned comparison cases), numbered-choice, reply-entry, manual-handoff,
confirmation and submission suites pass, as do 131 focused isolated Python
checks, 17 routing/nine fast paths, syntax and whitespace checks. Full isolated
discovery ran 1,599 tests with one optional skip and the two existing unrelated
macro-source evidence hash failures (`runtime-topics` and `runtime-drafts`).
Those sources and evidence files were not modified or bypassed. Checks use
configured local packages, not a clean hosted setup. Publication validation
remains with the scheduled synchronization.

# Markdown-safe manual-send posting handoffs, December 9, 2026

Router now recognizes `Send it, then click **Post it**` as a UI action
handoff, not a missing-fact question. Bold, italic, underline and nested
code-label formatting use the same bounded grammar in the shared display
parser and retained Escalations execution guard. Typed `post it` and the
existing note-only button can continue the original workflow without another
Slack draft or send. Genuine questions, explicit choices, source/recovery
requirements, access blockers, stale views and duplicate guards remain intact.

Manual-draft handoffs retain one Post it control after a generic blocked or
uncertain status response. Their help explicitly says Slack will not be resent.
Offering that control is not a delivery/posting receipt, and opening saved
history never executes it. No customer conversation or runtime state is repaired.

Saved locally in canonical `samgutierrez96/skill-router` on preserved
`codex/work` after fetching origin and comparing remote history/content.
Unrelated local work and the two pending upstream branch commits are preserved.
Regression coverage is in `scripts/test_action_handoffs.py` and
`scripts/test_action_handoffs.mjs`, using synthetic records and an isolated
headless browser. No live action, working-browser operation, restart, commit
or push was performed. Backend activation requires a separately authorized
idle Router restart; preserve unsent work before an operator-controlled refresh.
GitHub publication remains with the existing 7 p.m. synchronization task.

Validation: 100 focused isolated Python checks, the manual-handoff, posting-menu,
pending-outcome, reply-entry and interrupted-post headless suites, submission
handlers, 17 routing/nine fast-path cases, JavaScript syntax and whitespace
checks pass. The handoff fixture verifies both button and typed-command bindings,
no automatic action, no duplicate draft/send, genuine questions and access
blockers. Full isolated discovery ran 1,598 tests with one optional skip and
two unrelated macro-source evidence hash mismatches (`runtime-topics` and
`runtime-drafts`). Their owning source and evidence files were not changed or
bypassed. These checks use configured local packages, not a clean hosted setup.

Activation follow-up: Sam authorized an idle restart and requested that the
original case remain ready for an operator demonstration, without posting.
Zero active request, ticket, Notes-lane, retained-workflow, correction or direct
submission markers and zero established service connections were checked again
immediately before replacing the verified port-4178 listener (4213 to 8896).
Executable, arguments, environment, working directory and append-only log
destination were preserved. Runtime health passed; served HTML/history assets
match the tested source. All 8,816 non-log saved-state files were hash-identical
across the restart, before the normal browser refresh.

The authorized Chrome refresh opened New chat, so only the original retained
escalation was reopened through its verified sidebar row. Its single Post it
button is visible and enabled; both composers remain empty. The button was
left unclicked. No model turn, note post, Slack resend, saved-history repair,
commit or push was performed. The shared browser-navigation skill governed
the original-tab selection, empty-input guard and scoped refresh. Normal
read-only status refreshes remain separate from operational continuation.

# Submitted workflow lookup and text-entry question display, December 8, 2026

The inventory-selected Escalations runtime now includes Showami's existing
channel ID and bot-authored ticket lookup guidance. Its bounded recent-history
fallback explicitly covers workflow field packs filed manually by the operator,
not only connector-created drafts. Unrelated search hits do not satisfy the
lookup. A concrete access, ambiguity or exhausted-lookup blocker stays visible;
original caller identity, contact answers, note-only authorization and no-replay
guards are retained. The local maintainer reference points to that runtime path.
Active/canonical skill copies and affected inventory hashes agree.

Validation: 170 focused source/preflight/workflow tests, 12 project-parity tests,
the shared pending-outcome browser suite (including 24 new text-entry cases),
composer choices, source-recovery and display-only-choice browser suites,
submission handlers, 17 routing/nine fast-path cases, both skill validators
and whitespace checks pass. Full isolated discovery ran 1,597 tests with one
optional skip and only the previously documented unrelated `runtime-topics`
macro-evidence hash failure. That source section/evidence was not changed or
bypassed. These checks do not claim live-model or Slack search acceptance.

Router's shared pending-outcome display now removes text-entry prompts already
shown in the reply card, not only finite-choice questions. It preserves actual
posting outcomes, independent blockers, copyable notes and collapsed original
responses without editing saved questions or receipts. Synthetic browser cases
cover plain/fenced responses across Notes, retained Notes, Merge and Escalations.

Saved locally on the existing Router and agent-skills branches after fetched
remote/content reconciliation, preserving unrelated changes. The new display
requires an operator-controlled page refresh after preserving unsent work, not
a service restart. Source maintenance does not resume or repair a customer
conversation. No live browser, send, post, cleanup or restart was performed.
Publication checks, commits, pushes and main integration remain with the
existing 7 p.m. America/New_York synchronization task.

# Completed case display is separate from future-use saves, December 8, 2026

An Escalations request with independently confirmed Slack and OpsHub receipts
no longer displays an operational action-required banner, recheck/verify button,
reply form or attention badge solely because its reusable-guidance save is
unverified. Its case heading and sidebar retain the two confirmed outcomes;
the unverified save remains a separate collapsed disclosure, never a claimed
successful source save. The original response, copyable notes, links and source
diagnostics remain available. Fully confirmed actions need no automatic note
status lookup merely to rediscover those same receipts.

This is a display-only projection. Stored requests, completion state, source
receipts and authorization guards are unchanged. Missing/unpreserved action
receipts, pending questions, independent checkpoints, uncertain corrections,
recovery and concrete operational blockers retain attention and recovery controls.
No customer conversation was repaired, marked handled, continued or replayed.

Saved locally on the preserved `codex/work` branch in the canonical Router
workspace after fetching origin and comparing the latest remote content/history.
Existing styling is retained. The change only affects served frontend files;
no service restart is needed. Preserve unsent work before an operator-controlled
refresh to load it. No live browser, send, reaction, post, restart, commit or
push was performed. GitHub publication remains with the scheduled 7 p.m. sync.

Validation: the new synthetic `scripts/test_settled_source_save.mjs` passes in
light/dark themes, including source-only error states, original/copyable output,
quiet disclosures, receipt guards, real blockers and unchanged unsent input.
Existing history, submission, sidebar-receipt, pending-outcome and source-preflight
UI suites pass, as do 17 routing/nine fast-path cases, JavaScript syntax,
whitespace and 66 isolated receipt/note-status Python tests. A broader 120-test
Python run reports 11 errors from the unchanged Escalations dependency's stale
canonical inventory hash for `adapters/codex/xa-quick-slack/AGENTS.md`. That
separate source issue was not modified or bypassed; no all-checks-passing or
verified reusable-save claim is made. Publication validation is deferred.

# Preserve escalation action receipts through read-only rechecks, December 8, 2026

Read-only escalation rechecks now consume exact CONTACT-note read-back evidence
under the existing caller, full-body, call-time and multi-target guards. They
can reconcile an existing note with the retained Slack-send or exact-message
read receipt without creating another note or sending another message. Completed
rechecks show `Slack sent` and `OpsHub note posted`, even when the response is a
short verification summary rather than a newly generated note box.

Slack-send receipts remain independently visible while authentication or source
checks need attention, including send-only outcomes. Source-change headings show
both completed actions alongside the separate guidance warning. Failed connector
reads, pending questions, uncertain actions and blocked source corrections cannot
be marked complete just because earlier successful receipts exist. Unsupported
prose, another caller's note, changed text and out-of-window notes do not supply
posting receipts. Existing stale-version and duplicate-action guards are retained.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work`; fetched
remote history was compared without replacing unrelated work or integrating the
branch's two pending upstream commits. Synthetic coverage extends
`scripts/test_escalation_recovery.py`, `scripts/test_escalation_receipts.py`,
`scripts/test_escalation_completion.mjs` and `scripts/test_sidebar_receipts.mjs`.
Checks use the configured local skill packages and isolated fixtures. No working
browser, customer conversation, saved-history repair, live send/post, service
restart, commit or push is part of this change. Activation needs a separately
authorized idle Router restart and operator-controlled page refresh. GitHub
publication remains pending the existing 7 p.m. America/New_York synchronization.

Validation: 98 focused isolated Python checks pass, as do both isolated headless
receipt/completion screen suites, submission handlers, 17 routing cases, nine
fast paths and whitespace checks. Full isolated discovery ran 1,595 tests with
one optional skip and the same previously documented unrelated Escalations
`runtime-topics` source-evidence fingerprint failure. Its source and fingerprint
were not changed to bypass validation. Publication validation is deferred to
the scheduled synchronization; these results do not claim live activation.

Activation follow-up: Sam explicitly approved the idle restart. Zero active
workflow/action markers and established service connections were rechecked
immediately before replacing only the verified port-4178 listener (45153 to
46702). Executable, arguments, environment, workspace and append-only log
destination were preserved. Runtime health passed and served HTML/history assets
match the tested local source. All 8,811 checked non-log saved-state files were
hash-identical with no additions/removals; implementation hashes were unchanged
across activation. No customer action, model turn, saved-conversation repair or
working-browser refresh was performed. The backend fix is active for future
runs; the operator can load the display update with a safe page refresh after
preserving unsent work. GitHub publication remains pending the scheduled sync.

Legacy-status repair follow-up: Sam separately authorized reconciliation of the
specific saved escalation and an additional idle restart. Original successful
send/create receipts were checked against that same request's saved read-backs,
caller and complete note. The read-back's only body difference was `&amp;` versus
`&` inside a Slack URL query; changed facts, other callers, changed query values,
stale versions and advanced archives were rejected by five isolated private
repair checks. No model or live connector was used to reconstruct the outcome.

The verified idle service was replaced (46702 to 48296) with its executable,
arguments, environment, workspace and append-only log destination preserved.
Only the authorized latest response's status metadata and its retained workflow
receipts were repaired, with private ignored recovery backups. The original
operator/assistant text, other history rows, other workflow rows and history
preferences were compared unchanged. The separate unverified reusable-guidance
save was retained rather than silently dismissed. The running history response
and shared renderer now show both Slack-sent and note-posted confirmations with
that independent guidance warning. Existing ticket-cache initialization also
reserialized its cache, so no whole-runtime byte-identical claim is made for this
restart. No unrelated ticket repair, customer action, resend, repost, working-tab
operation, commit or push was performed. The operator can refresh after preserving
unsent work to load this repaired saved status.

# Keep a verified ticket merge and reply in one conversation, December 8, 2026

Verified merge receipts now project the source and continuing ticket into one
Router conversation. Both original chats, model sessions, draft bindings and
action receipts remain independent and unchanged. The continuing ticket owns
new drafts and submissions; the source history remains readable and searchable
inside that conversation. Pending, incomplete, conflicting or cyclic merge
evidence never combines unrelated chats.

The original merge view now shows its follow-up controls instead of sending the
operator to an empty ticket conversation. The verified receipt stays beside the
prepared reply, including after reload and when old drafts are stale. A closed
source or already-Solved destination does not complete an unfinished reply task.
Status-only solves are held until a reply/internal note is submitted or the
operator explicitly chooses no further response. A reviewed internal-note
alternative settles only its exact retained draft and confirmed note receipt;
it never labels a public reply as sent. Late history cannot downgrade a newer
handoff receipt. Unsent editor changes block replacement/navigation.

Merge reviews use shorter wording, retain separate identity/privacy/irreversible
closure approvals, and put requester IDs/creation timestamps in Ticket details.
The existing Opendoor warm-grey/blue styling is retained. No business-rule overlay
or shared skill/template wording was added.

An already-Solved destination is not silently reopened. Its fresh-draft guard
remains in force and now names that exact blocker. Opening history or refreshing
the page does not draft, merge, reopen or submit anything. Activation needs a
separately authorized idle service restart and operator-controlled refresh. The
reported case still needs its authorized status/draft recovery before the user's
live acceptance check can be claimed complete. Maintenance has not repaired or
rewritten that saved conversation, repeated its merge, or sent a message.

Saved locally in canonical `samgutierrez96/skill-router` on preserved
`codex/work`, after fetching and comparing the existing remote history. Unrelated
local work and the remote's two pending branch commits are preserved; no daytime
commit, push or integration was performed. Publication remains with the existing
7 p.m. America/New_York synchronization. Synthetic coverage is in
`scripts/test_merged_ticket_thread.mjs` (public and internal-note variants),
`scripts/test_merged_ticket_history.mjs`, and the merge follow-up/receipt suites.

Validation: 81 focused isolated Python tests pass after the final receipt/draft
guards. Full isolated discovery during this change ran 1,588 tests with one
optional skip and only the previously documented unrelated Escalations
`runtime-topics` source-evidence mismatch. Submission handlers, verified-only
history grouping, 17 routing/nine fast paths, syntax and whitespace checks pass.
Isolated headless checks cover both public-reply and internal-note completion,
merge recovery, requester review, merge action/verification lifecycle, retained
follow-up controls, and the existing related-escalation workspace. These use
configured local skill packages and cached Playwright, not a clean hosted setup
or the user's working browser. Publication validation is deferred to the daily
sync; no failing source fingerprint was rewritten to make a test pass.

Activation follow-up: Sam explicitly authorized an idle restart, refresh and
the original retained case's conditional reopening/draft recovery. Zero active
request, ticket, Notes-lane, retained-workflow, correction and in-flight action
markers were verified immediately before replacing only the bound port-4178
listener (28784 to 31455). Executable, arguments, environment, workspace and
append-only log destination were preserved. Runtime health passed; all 8,812
checked non-log saved-state files remained hash-identical with no additions or
removals, and implementation hashes were unchanged across activation.

The original operation was checked read-only and remained a verified merge.
The separately authorized continuing-ticket reopening succeeded without changing
assignment or adding a comment. Its draft attempt was then blocked by the
existing assigned-elsewhere guard. No takeover, public reply, internal note,
duplicate merge, maintenance prompt or history rewrite was submitted. The new
Router view visibly retains the merge outcome and concrete ownership blocker;
the operator's unrelated working view/composer/selections were unchanged.
Draft readiness is still pending separate ownership authorization. This is not
a claim that the live acceptance check has passed or GitHub is synchronized.

Subsequent authorized recovery: Sam approved assignment of the same continuing
ticket to the verified pinned operator. Assignment was read back, and one
draft-only follow-up completed under the original saved merge. The visible
conversation now contains the verified merge and prepared internal-note draft
together, with one combined sidebar entry and the ticket Open/Yours. The
original source turns remain unchanged; no submission receipt was created and
no reply, note or solve was submitted. Live draft-readiness acceptance is now
verified. A stale historical-status sentence remains in the merge card; it was
reported without another live prompt, regeneration, status action or display
repair. No service restart, source change, commit or push was added by this
recovery continuation.

# Complete different-requester ticket merges, December 8, 2026

The recorded merge was blocked by the connector's blanket same-requester-ID
requirement, not by the chosen direction. The reviewed Router flow now supports
different requesters without editing either profile. It shows the two verified
requester contacts and requires separate same-conversation approval, exact added
recipient/privacy approval and irreversible source-closure confirmation.
Phone-only SMS requester identities are supported. The selected source and
destination are preserved, and the destination keeps its status and assignment.

The configured editable Zendesk connector verifies
`settings.active_features.allow_ccs` with a read-only account-settings request,
hydrates only the exact requester/added-recipient IDs and includes the source
requester among people added as CCs when not already present. A matching property
or message is not automatic identity approval. Disabled/unreadable CC settings,
missing contacts, other brands/organizations, closed/unsupported tickets, changed
snapshots and changed approved identities/recipients still block. No account
setting, requester profile, public reply or assignment is changed by this flow.

Router protocol 4 adds ordered requester approval to the existing guarded
merge transport. Legacy protocol 3 remains compatible and cannot bypass this
review. A separately approved solved-source reopening also supports the reviewed
pair, including a solved destination, and is never merge consent. The connector
schema is checked before a requester-review tool call; an unsupported schema is
a proven pre-action refusal, not an uncertain merge. Current rejection details
replace an outdated ready preview. Durable receipts still prevent replay, and
automatic read-only verification checks the original merge and private links.

Synthetic validation: 74 connector tests, the focused Router merge/HTTP/SDK
suites, and isolated browser checks for requester review, preserved direction,
existing defaults and verification lifecycle. New UI coverage includes three
independent approvals, a phone-only source, an already-CC'd requester, separate
source reopening, a solved destination, uncertain-result recovery, unchanged
unsent work, mobile and both themes. The full isolated discovery run during
this change ran 1,580 tests with one optional SDK skip and only the previously
documented unrelated Escalations `runtime-topics` source-evidence failure.
Submission handlers, 17 routing/nine fast paths, indexed-file publication guard
and whitespace checks pass. No evidence fingerprint was rewritten.

Saved locally on Router `codex/work` and the configured dependency's existing
superdojo `codex/zendesk-view-selection` branch after fetched-main comparison.
No live browser, ticket operation, saved-conversation edit, service restart,
commit or push was performed. Activation requires an explicitly authorized idle
Router restart, then an operator-safe page refresh. Opening the saved merge
does not execute it. Router publication remains with the scheduled 7 p.m.
America/New_York synchronization; superdojo publication has separate ownership
and is not covered by that task's two-repository integration authorization.

Activation follow-up, December 8: Sam explicitly approved the idle restart.
Verified zero running/queued workflows, active Notes lanes, correction
submissions, checking/submitting/reopening action-journal entries and established
service connections immediately before replacing only the port-4178 listener
(25886 to 28784). Executable, arguments, inherited environment, workspace and
append-only log destination were preserved. Runtime health advertises
`zendesk_merge_requesters:1`, served HTML/merge JavaScript match the tested local
source and implementation hashes stayed unchanged. All 8,812 checked non-log
state files, including database files and the verified credential-link hash,
remain identical, with no additions or removals. No browser refresh, workflow
endpoint, ticket merge, requester edit, message or saved-conversation repair was
performed. The backend fix is active; preserve unsent work before an
operator-controlled page refresh. Publication remains pending as described above.

# Call Notes startup and crash recovery, December 8, 2026

New Call Notes requests now persist a server-owned setup checkpoint before
instruction/session preparation, then durably bind the actual caller immediately
before model dispatch. A source/setup exception or restart before dispatch
therefore retains the original request and exposes **Try note again** inside
Router. The existing retry rechecks its saved version, original posting intent,
newer/running work and current setup, then starts at most one isolated attempt.
A second setup failure retries its latest saved version, not a superseded parent.
No retyping, new conversation or Codex prompt is needed for this safe retry.

After dispatch, recovery retains the caller/session, any saved draft and action
receipts. The existing outcome-verification/retained-workflow path must reconcile
uncertain actions before continuing; a missing receipt is never permission to
repost. Legacy records without positive dispatch evidence remain uncertain.
Opening history, refreshing status and restarting never replay a request.
Genuinely conflicting/unreviewed instructions still fail closed; retry does not
approve source changes or rewrite inventory hashes.

The source changes are saved locally. Activation requires an authorized idle
Router service restart and page refresh. Maintenance did not operate a customer
conversation, press a live retry, post a note or restart the service.

Activation follow-up, December 8: Sam approved an idle restart and refresh.
Verified zero running/active workflow markers, zero active submission/merge
journal entries and zero established service connections, then replaced only
the port-4178 listener (5585 to 25886), preserving its executable, arguments,
environment, workspace and append-only log destination. Runtime health and
served-page source checks pass; all 8,805 checked non-log/non-database state
files retain identical hashes, with no additions or removals. No workflow
endpoint, retry or posting action was called. The backend fix is active.
The selected browser workspace and unsent text changed during activation, so
the authorized page refresh was deferred to preserve that work. Load updated
controls with a normal refresh when the operator's current work is safe.

# Visible retry for a blocked saved correction — December 7, 2026

The earlier appointment-evidence repair did not address the missing recovery
control. A later read-only verification could leave an unresolved correction
in a `finished`/`partial` response, while recovery controls were restricted to
error/cancelled requests. Opening that saved response therefore offered neither
an actionable retry nor an input question. Restarting did not change its history.

The shared recovery panel now shows the existing brand-blue **Retry correction**
button for the latest unresolved Notes correction, including that later
verification response. A selected `try again`, `retry`, `continue` or `proceed`
uses the same guarded path. It preserves unsent composer text on a button click
and never acts merely because history is opened, refreshed or filtered.

The server resolves the actual saved correction command within the original
caller workflow, not the latest verification/generic-retry text or a display
group. It checks the selected saved version, original source version and
durable correction journal before claiming a new request under the history
insertion lock. Caller/context injection, closed chats, newer/running work,
duplicate claims (including after restart or clock rollback), resolved drafts,
pending questions and uncertain posting outcomes do not enter redrafting.
Existing exact-note/target receipts, source checks and posting gates still own
any originally authorized in-place update. There is no new-note/repost shortcut.

Synthetic backend/HTTP cases are in `scripts/test_note_correction_retry.py`.
The actual-page `scripts/test_note_correction_retry.mjs` covers the missing
button on a later verification result, button and natural-command continuation,
stale/double-click guards, preserved input/caller binding, themes and mobile.
The button reuses the existing Opendoor primary-action styling. No customer
fixture, working-browser interaction, saved-conversation repair or live retry
was used. All 138 focused checks, submission handlers, 17 routing/nine fast
paths and the new/existing isolated browser checks pass. Full isolated discovery
ran 1,568 tests with one optional skip and only the previously documented
unrelated Escalations `runtime-topics` source-evidence failure; the additional
clock-rollback claim case passed separately. That evidence was not rewritten.

Saved locally on the existing `codex/work` branch after fetched-main comparison,
preserving unrelated changes. This additional guarded backend recovery path
needs a separately authorized idle restart before its capability is available;
the frontend loads on an operator-controlled refresh after preserving unsent
work. No second service restart or live correction submission was performed.
Publication remains with the scheduled 7 p.m. America/New_York synchronization.

Activation follow-up: Sam explicitly approved this additional idle restart.
Waited for the active request to finish without interrupting or replaying it,
then immediately verified zero running/queued workflows, active Notes lanes,
correction submissions, active action journals and established connections.
Gracefully replaced only the verified port-4178 listener (26614 -> 27770),
preserving its executable, arguments, inherited environment, workspace and
append-only log destination. Runtime health and the new
`bound_notes_correction_retry` capability passed, served HTML/history assets
matched local source and the tested implementation hashes were unchanged.
All 8,808 checked non-log saved-state files retained identical hashes with no
additions or removals. No working-browser refresh, workflow endpoint, customer
lookup, saved-chat repair, note edit/post or retry was performed by activation.
The recovery path is active; its frontend is available after an operator-safe
refresh. Maintenance did not click the customer-facing Retry correction button.
This activation is not a GitHub publication receipt.

# Appointment evidence and answerable note corrections — December 7, 2026

The isolated note-correction worker could request document/Slack evidence but
could not perform the current owner's required appointment-record check. It also
treated a missing-fact question as a bad note format and replaced the response
with the previous draft and a generic correction block. The original failed
attempt's generated response was not retained, so its exact wording cannot be
reconstructed from the saved failure.

Corrections now have bounded, read-only OpsHub record capabilities and an
inventory-backed, on-demand owning-reference index. Identifier provenance must
start with the selected property's retained link or matching posting receipt;
subsequent record IDs must come from those scoped reads. The closed tool,
operation and argument allowlists reject writes, booking actions, unrelated
identifiers, full-profile flags and arbitrary operations before connection.
The owning shared instructions still decide qualification, scheduling evidence,
provider confirmation, missing facts and link requirements. Router does not
introduce a competing scheduling policy or infer a slot from availability.

Record evidence is distinct from supporting-link evidence. A required question
or explicit input marker remains answerable through the shared reply controls;
the old note stays copyable and unchanged, and the actual correction response
is retained for diagnosis. Answers can carry only the original, hashed,
same-caller edit command through that pending question. Draft-only/negative
directions, changed requests and another caller cannot inherit that authority.
An original edit receipt, exact body/target checks and all existing submission
gates remain required; no retry/create is inferred from opening saved work.

Synthetic coverage is in `scripts/test_correction_records.py` and the extended
`scripts/test_note_edit_outcomes.mjs`, alongside the existing evidence,
same-note recovery, source-save pipeline and continuity suites. Focused checks,
submission handlers, 17 routing/nine fast paths and isolated browser fixtures
pass. Full isolated discovery ran 1,562 tests with one optional skip and only
the previously documented unrelated Escalations `runtime-topics` source-evidence
fingerprint failure. The source-save fixture now accepts the existing optional
shared-reference argument. No source evidence was rewritten to bypass a check.

Saved locally on `codex/work` after fetched-main comparison, preserving unrelated
changes. No customer action, saved-conversation repair, working browser reload,
service restart, commit or push was performed. Activation requires a separately
authorized idle Router restart; the historical blocked attempt is not replayed
or rewritten. GitHub publication remains with the scheduled 7 p.m.
America/New_York synchronization.

Activation follow-up: Sam explicitly authorized restart and activation on
December 7. All 88 focused correction/evidence/recovery checks passed again.
Waited for the existing connections to close and immediately reverified zero
running/queued workflows, active Notes sessions, correction submissions,
checking/submitting/reopening action journals and established connections.
Gracefully replaced only the verified port-4178 listener (18924 -> 26614),
preserving its executable, arguments, inherited environment, workspace and
append-only log destination. Runtime health, served HTML/history code and
unchanged tested implementation hashes passed. All 8,808 checked non-log
saved-state files retained identical hashes, with no additions or removals.
No browser refresh, customer read, saved-conversation change, workflow endpoint,
model turn or edit/post/retry was performed by activation. The original blocked
result remains historical; activation does not rewrite it or resume its edit.
The backend fix is active. Preserve unsent input before an operator-controlled
refresh and any separately chosen same-call continuation. Publication remains
with the scheduled 7 p.m. America/New_York synchronization.

# Phone-association cleanup and duplicate ownership — December 7, 2026

The registry-selected shared account-merge skill now keeps phone assignment
separate from account ownership. A legacy wrong-phone answer is not proof of
distinct people. Neutral explicit relationship choices distinguish duplicate
accounts, an unrelated misassignment, legitimate shared use and uncertainty.
A confirmed duplicate correction keeps the selected caller name/email and
original number through Admin merge, survivor cleanup and remaining authorized
posting; no repeated approval or sole-phone-removal detour. For an unrelated
profile's wrong primary, retain its verified saved alternative as primary before
removing only the wrong number. Missing alternatives or removal controls never
become automatic merge authority. These are shared-owner instructions, not a
Router business-rule overlay or a change to merge/access permissions.

Nine synthetic owner-side decision-review cases and a source-owned relationship
presentation are added. Router tests exercise shared-source refresh on the same
retained caller, pending posting after merge-only progress, independent receipts,
and source-derived answer controls across Notes, retained Merge and Escalations.
Decision-review expectations are not a fresh-model behavioral evaluation. No
customer fixture, saved conversation mutation, live browser, merge, contact edit,
post, service restart or working-tab refresh was used for this maintenance.

Validation: 167 focused isolated Python checks, 18 source-owned presentation
variants plus three bound relationship continuations, the 18 staged Admin helper
scenarios, contact planner/cleanup suites, submission handlers, 17 routing/nine
fast paths, skill validation, source/mirror/hash readback and whitespace checks
pass. Full isolated discovery ran 1,550 tests with one optional skip and only the
previously documented unrelated Escalations `runtime-topics` source-evidence
fingerprint failure. Indexed-file publication guard passes; it is not validation
of untracked files or a claim of GitHub publication.

Sources, canonical distribution and affected inventory hashes are saved locally
on the existing branches after fetched-main comparison. Publication remains with
the scheduled 7 p.m. America/New_York sync; existing historical outputs are not
rewritten or resumed. Current shared instructions refresh on the next separately
authorized continuation, preserving original target and completed receipts.

# Compact ticket outcomes, updated December 16, 2026

Routine Zendesk outcomes and processing time appear to the right of the
Customer reply and Internal note tabs, wrapping when space is tight. A first
draft uses the request timer. Revisions use their matching draft duration,
including **Time unavailable** when no measurement was saved. Hover over the
short status to see the full outcome. **History** appears only for additional
information such as merge receipts. Errors and verification warnings keep
their separate notice. A saved draft is not a delivery receipt: an
unconfirmed earlier submission remains the visible blocker, independently of
current ticket status or a local-save failure. The existing guarded **Verify
submission outcome** action remains the only verification control when it can
replace the redundant post-merge handoff. Missing verification controls, pending
merge decisions, source-ticket navigation and unrelated blockers are not folded.
Actual load failures remain visible; a background saved-conversation read no
longer occupies a separate card above an already available draft.

This is presentation only. Original receipt nodes, delivery checks, approvals,
draft bindings and submission handlers retain ownership. No new reads, writes,
model turns, automatic workflow continuations or browser operations are added.
Draft text, open editors and unsent composer input are unchanged. Notes and
Escalations retain their existing presentation. The Opendoor brand guidance
keeps the compact surface consistent with the existing light/dark themes.

The synthetic `scripts/test_ticket_status_summary.mjs` checks the combined
notice, independent blockers, inline timing, optional history, original action, keyboard
accessibility, both themes, responsive sizes and ticket/workflow isolation with
zero API calls. Updated real-page fixtures cover saved outcomes, exact timings,
navigation, resolved-but-unconfirmed status and immutable drafts. Submission,
merge recovery/follow-up, dock, loading/empty-state and routing checks also pass.
Full isolated Python discovery ran 1,549 tests with one optional skip and only
the previously documented unrelated Escalations `runtime-topics` source-evidence
fingerprint failure. No evidence was rewritten to bypass that failure.

Saved locally on `codex/work`, preserving unrelated work. No working browser,
customer conversation, live action, reload or service restart was used. View the
frontend change with an operator-controlled refresh after preserving unsent
work. Publication validation, commits, pushes and main integration remain with
the scheduled 7 p.m. America/New_York synchronization.

# Approved Zendesk efficiency items 1–3 — December 7, 2026

Sam approved audit items 1–3 only, including Router. The already-present
text-label normalizer is retained and tested through no-reply draft reuse.
Zendesk now receives a revision-bound shared-source index and loads its complete
record-context owner only when its project rules require those checks; other
workflows retain their full source delivery. Reference-only changes still
invalidate the revision and zero-model reuse. No Router business classifier,
model/reasoning change, static taxonomy or removed safety requirement.

The live disposition catalog is checked on every drafting preparation. An
identical complete catalog already delivered to the same verified ticket/native
thread/instruction revision can be reused; current values are always supplied.
Changed forms/options/dependencies, new sessions, unconfirmed delivery and
restarts retain the complete catalog path. A current complete server-held
ticket/comment packet carries a bounded read receipt. Stale, partial and
identity-mismatched reads are not certified; expiry while waiting for a runtime
removes the receipt before model submission without refreshing old facts.

Synthetic checks live in `scripts/test_zendesk_evidence_transport.py` alongside
the existing output/review/reuse/native/source-ownership tests. The synthetic
100-check reuse benchmark makes zero model/external calls and preserves the
original draft binding; it is not a live latency or billing claim. The previously
documented Escalations `runtime-topics` evidence-hash failure remains outside
this work, not bypassed or presented as an all-green full-suite result.

Item 4's privacy/home-detail routing is deferred; instruction-waiting protections,
recent offer-status updates and unrelated work are preserved. Active Zendesk
guidance, agent-skills canonical copies and affected inventory hashes agree
locally. Source was reconciled with fetched main on the existing branches;
publication remains with the scheduled 7 p.m. America/New_York sync. No live
customer workflow, saved chat or browser was used for tests. No service restart
was performed: these backend changes require a separately authorized idle
Router restart and operator-controlled refresh before live activation.

# Merge completion, disposition recovery and visible contact roles — December 7, 2026

Merge verification no longer stops after three reads or leaves a second
completion dialog to dismiss. While the original review remains open, it makes
at most twelve read-only status checks over a bounded two-minute scheduling
window. A verified exact-direction receipt closes the dialog, retains the
in-page outcome and returns keyboard focus to the current ticket's next control.
It never changes the selected ticket, repeats the merge, builds a follow-up
draft or sends anything. Unresolved outcomes keep explicit recovery; access
blockers and incomplete private-note verification remain visible. Closing the
dialog or changing the ticket/request version stops its automatic checks.
The Opendoor brand skill kept the sticky review actions on the existing branded
light/dark surfaces; both permanent-closure and collaborator approvals remain
separate and required.

The recording's disposition failure was a stale pre-merge ticket stamp. Verified
completion now refreshes the continuing ticket's options once, before automatic
suggestion. A typed stale-context suggestion failure can independently refresh
and retry the read once, only for the same selected draft/requester/form/operator.
Compatible manual fields, status/mode, both drafts and unsent composer input
survive; prior automatic advice is replaceable. Changed identity, authentication,
another stale result, navigation, pending submissions and exact final approvals
retain their guards. This does not retry generation or a customer action.

Contact headings now include Buyer alongside Seller, Agent and Vendor. Missing,
unsupported or conflicting role evidence displays **Role not confirmed** rather
than silently hiding the heading. The owning Zendesk source already requires
the established requester role in early/final context; no taxonomy, business-rule
overlay, extra lookup, source edit or saved-conversation regeneration was added.
This display repair does not establish the role of any particular live contact.

Focused isolated checks cover the delayed fourth merge read, bounded recovery,
lost responses, same-ticket version changes, closed dialogs, incomplete receipts,
email/SMS post-merge suggestion, preserved selections and keyboard focus. Existing
merge defaults/privacy, legacy follow-up, disposition revision, submission,
assignment, dock, discovery and record-context/preview checks pass. Wide/narrow
light/dark synthetic screens were inspected. Submission handlers, 17 routing and
nine fast-path cases, syntax and whitespace checks pass. Full isolated Python
discovery ran 1,547 tests with one optional skip and only the previously documented
unrelated Escalations `runtime-topics` macro-evidence fingerprint failure. No
evidence was rewritten to bypass it. These are fixture checks, not live-ticket
acceptance or proof of any customer's merge, role or delivery outcome.

Saved locally on `codex/work` after fetching and reconciling the relevant main
sources, preserving unrelated work and the existing disposition catalog reuse
change. Activation requires an explicitly authorized idle backend restart and
an operator-safe page refresh after preserving unsent input; neither was done
for maintenance. No working browser, customer record, saved chat or live action
was operated. Publication validation, commits, pushes and main integration stay
with the scheduled 7 p.m. America/New_York synchronization.

Activation follow-up: Sam explicitly approved the idle restart on December 7.
Waited for an idle gap, then immediately reverified zero running/queued workflow
or action-journal entries and zero established service connections. Gracefully
replaced only the verified port-4178 listener (2183 -> 10951), preserving its
executable, arguments, inherited environment, workspace and append-only log
destination. Runtime health passed; the five served UI assets match local source,
and the implementation files did not change during activation. Of 8,806 checked
non-log runtime files, none were removed and one changed or was added while
startup/passive polling continued; this is not an all-state-unchanged claim. The
request-budget database was also observed updating during passive reads; the
aggregate comparison did not retain a per-file diff. No state repair or second
restart was attempted. Maintenance called no workflow endpoints and performed
no customer read, saved-chat edit, workflow continuation, send/post/retry or
working-browser refresh. The backend is active; preserve unsent input and use
an operator-controlled normal refresh to load the new screen behavior. GitHub
publication remains with the scheduled 7 p.m. synchronization.

# Starred conversations — December 7, 2026

Use the star beside any saved conversation to bookmark an unusual call, then
choose **Starred** in the history filter. Search still works within that view
across all workflows, including older conversations and retained tickets.
Stars persist locally on this Mac, independently of pins, read state, Needs
attention, completion and external posting receipts. They do not protect history
from an explicit delete or clear. Grouped ticket/escalation bookmarks remain
findable; removing the displayed star clears its constituent bookmarks together.

Stars are display-only saves: no model turn, workflow continuation, posting,
customer lookup, composer change or automatic navigation. Saves validate the
exact saved conversation keys and show success only after a persistence receipt;
failures stay visible outside Manage history. First-result workflow IDs retain
their original bookmark. The Opendoor brand skill kept the controls within the
existing light/dark surfaces and accessible keyboard/touch patterns.

Saved locally on `codex/work` after comparing fetched main content. The backend
change requires an authorized idle Router restart and an operator-controlled
page refresh; maintenance did neither. GitHub publication remains with the
scheduled 7 p.m. America/New_York synchronization. See the isolated
`scripts/test_conversation_stars.py`, `scripts/test_conversation_stars.mjs` and
`scripts/test_conversation_stars_ui.mjs` checks; no live call/ticket acceptance
or external action is implied.

Validation: all 30 focused isolated history/backend/HTTP checks, both new
JavaScript suites, existing history/read/delete/workflow-filter/sidebar suites,
submission handlers, 17 routing/nine fast paths, syntax and whitespace checks
pass. Wide/light and narrow/dark synthetic screens were inspected; actual touch
targets are tested separately. Full isolated Python discovery ran 1,528 tests
with one optional skip and only the previously documented unrelated Escalations
`runtime-topics` macro-evidence fingerprint failure. No source evidence was
changed to bypass that check. Publication validation/commits/pushes are deferred
to the scheduled synchronization.

# OpsHub history startup and automatic recovery — December 7, 2026

The configured git-distributed OpsHub connector had resolved gumstack-mcp 2.x,
which removed the FastMCP import required by that connector. It exited before
initializing; this was not evidence that OpsHub itself or a customer's history
was unavailable. The local `opshub` entry in `~/.cursor/mcp.json` now passes
`--with "gumstack-mcp>=1.23.3,<2"` to uvx before its existing `--from` arguments.
The configured source, credentials and other server settings are unchanged.
No connector source or package cache was edited. After this change the exact
configured transport initialized, advertised all three required history tools,
and passed a current-operator identity/roles read. These diagnostics read zero
customer records and performed no sends/posts or workflow continuations.

History still loads automatically without requiring an incoming Zendesk reply.
Temporary unavailable/network failures now recover through the selected ticket's
existing refresh path, after 15 seconds and then 60 seconds (two retries maximum;
provider retry-after takes precedence). There is no new timer, background model
turn or workflow replay. Successful history keeps its minute cache. Hidden
documents do not start history reads. Failed OpsHub authentication now returns a
sanitized `sign_in_required` error instead of disappearing into the generic
connection warning; authentication, identity mismatches and ambiguous matches
do not auto-retry. Exhausted temporary failures keep the explicit retry control.
Original ticket/requester/version guards, manual Draft reply behavior, unsent
input and read-only authority remain unchanged.

Validation: 46 focused isolated backend/HTTP checks, the new history-recovery
browser suite, existing conversation-chain/missing-message/reply-rail suites,
submission handlers, 17 routing/nine fast paths, syntax and whitespace checks
pass. Browser fixtures use cached Playwright through NODE_PATH, their own
headless browsers and synthetic loopback APIs only. Full isolated discovery ran
1,516 tests with one optional skip; it still reports 11 unrelated stale Zendesk
source-inventory errors and the previously documented Escalations runtime-topics
macro fingerprint failure. No owning workflow source or inventory was changed
to bypass those checks. These checks do not prove this customer's history loaded.

Saved locally on `codex/work` after fetching and comparing the relevant main
sources; unrelated work is preserved. The dependency repair is saved in the
local connector configuration; backend error handling and browser retry changes
need an explicitly authorized idle Router restart and normal page refresh.
Maintenance did not restart Router, refresh working tabs or retry the live case.
GitHub publication remains with the scheduled 7 p.m. America/New_York sync;
private connection configuration/credentials are not publication inputs.

Activation follow-up: Sam explicitly approved the idle restart on December 7.
Final checks confirmed no running/queued workflows, active Notes sessions,
checking/submitting/reopening action journals or established service connections.
Gracefully replaced only the verified port-4178 listener (12625 -> 99139),
preserving executable, arguments, environment, workspace and append-only log
destination. Runtime health and automatic-history capability passed; served
HTML/JavaScript match local source and the tested implementation files were
unchanged. All 8,794 checked non-log saved-state files retained identical hashes,
with no additions/removals. No browser refresh, customer read, conversation edit,
workflow continuation or send/post/retry was performed during activation.
The backend is active; the existing browser page still needs an operator-safe
normal refresh after preserving unsent input to load the new retry behavior.
Customer history loading is not claimed as live-verified. Publication remains
with the existing 7 p.m. America/New_York sync.

# Routine offer-status source round trips — December 7, 2026

The Zendesk owner now uses its self-contained routine offer-status/timing card
instead of requiring four preliminary full-playbook sections. Detailed exceptions
still route to their owning sections, and independent current-policy checks start
alongside record reads. Required requester/property association, qualification,
exact transaction stage, Flags, assessment, resolution and action gates remain.
The original case-specific branch body is unchanged. There is no Router business
overlay, model/effort change, live replay, saved-chat repair or service restart.

Six active/canonical files and their inventory hashes agree after fetched-main
reconciliation. The card fits one existing bounded source read. All 186 focused
isolated source/revision/ownership/ticket/contract tests, submission handlers,
17 routing/nine fast-path cases, both skill validators and whitespace checks pass.
Full isolated discovery ran 1,517 tests with one optional skip and only the
already-documented unrelated Escalations `runtime-topics` evidence-hash failure.
These checks establish source delivery and guards, not generated-model behavior
or measured live speedup. Saved locally on the existing branches for the scheduled
7 p.m. America/New_York sync; no commit, push or main integration was performed.

Activation follow-up, December 8: Sam explicitly approved the idle restart.
Verified zero active request, ticket, Notes-lane, retained-workflow, correction
and action-journal markers, plus no established service connections, immediately
before replacing only the verified port-4178 listener (31455 to 45153). Original
executable, arguments, environment, workspace and append-only log destination
were preserved. Runtime health passed and served HTML/history assets match the
tested local fix. All 8,814 checked non-log saved-state files were hash-identical
with no additions/removals; implementation hashes were unchanged across restart.
No customer action, model turn, saved-conversation repair or working-tab refresh
was performed. The operator can load the display update with a safe refresh
after preserving unsent work. Historical blocked entries were not rewritten.
Activation is complete; GitHub publication remains with the scheduled sync.

# First-pass access schedule freshness — December 7, 2026

Read-only comparison of the selected failed run and operator-requested successful
retry established that the appointment evidence arrived after the initial read.
No new customer lookup or workflow continuation was used for diagnosis. The
shared viewing-schedule owner now makes one immediate final caller-events read
after a successful but insufficient Home Visits fallback, before missing-slot
intake in the original turn. Its total first-pass event-read budget is two;
sufficient evidence, actual conflicts, explicit no-new-lookups and access/identity
blockers do not trigger retries. This never repeats a booking, note or other write.

The owner also requires filtering the full returned event array before compact
output rather than treating a truncated history dump as no match. A generic
scheduled-to-view note can carry a retained caller/property-matched inspector
access slot; the event-created timestamp still is not the appointment time.
Notes' existing Part 2/CORE entry points and their canonical copies agree. No
Router business-rule overlay, backend change, production history repair, live
post/replay, working-browser operation or service restart was added.

Validation: 36 offline validator tests, 52 synthetic scheduling output/trace
samples, 192 focused isolated Router ownership/loading/retained-workflow tests,
the source-derived wording check and both skill validators pass. Four new
synthetic freshness sequences and five updated negative-fallback cases reject
early intake, a third read, wrong-caller substitution and added/duplicate writes.
These checks do not establish fresh-model behavior or live booking/post success.
Full isolated discovery ran 1,514 tests with one optional skip and only the
previously documented unrelated Escalations `runtime-topics` evidence-fingerprint
failure; no scheduling or source-copy failures remain. Submission handlers,
17 routing/nine fast-path cases, 23 Notes/shared source-copy/hash checks and
whitespace checks pass.
Saved locally on the existing branches after fetched-main reconciliation, with
active/canonical copies and hashes matched. Publication remains with the
scheduled 7 p.m. America/New_York sync. Existing completed notes are untouched.

# Known appointment slot versus provider confirmation — December 7, 2026

The owning shared assessment reference rejected a pending handoff's scheduled
timestamp despite an XA report that scheduling was complete. Notes now retains
that unique matched slot and reported action without inventing provider
confirmation/assignment or asking for the date/time/zone again. A requested-only
slot stays requested without the XA's completed-action report. Actual conflicts
offer the known slots as separate choices. This correction lives in the
inventory-selected shared/Notes sources and agent-skills, not a Router overlay.

Source-refresh regressions cover Notes, retained Escalations and Zendesk without
running a workflow. The source-derived wording bundle was rebuilt against the
accepted owner, retaining its existing December 6 privacy/closing guidance.
Forty-eight scheduling output/trace samples and 35 validator tests pass, as do
192 focused isolated Router tests, submission handlers, 17 routing cases and nine
fast paths. These are offline checks, not fresh-model or live-booking acceptance.
The final full isolated suite runs 1,514 tests with one optional skip and only
the pre-existing unrelated Escalations `runtime-topics` evidence-fingerprint
failure in `test_request_macro_sources`; no source-copy errors remain. The new
same-slot and conflicting-slot answer lists also pass the actual submission
parser's exact-button-label checks. Both skill validators and whitespace checks
pass, and all 23 registered Notes/shared active-copy/canonical/hash checks agree.

Saved locally on the existing branches after fetched-main/content reconciliation;
canonical copies and inventory hashes agree. The next authorized request uses
the existing source-revision path. No saved conversation was replayed, edited,
posted or marked handled; no service restart or working-browser action occurred.
GitHub publication remains with the scheduled 7 p.m. America/New_York sync.

# Screen regression repair validation — passed, December 4, 2026

All ten earlier screen-validation blockers below are resolved. This snapshot is
validated for Sam's requested PR #16/main integration. The active canonical
application workspace contains the same repairs; its branch/index and unrelated
work remain preserved.

Real fixes cover stale Solved/Done status after a new inbound, retaining exact
confirmed submission receipts during a later unavailable/reopened status check,
independent pending questions after note verification, concrete drafting errors
surviving inbox refresh and a 44px Draft reply click target. Current ticket status
still proves neither sending nor posting. Original-caller/version guards, exact
approval, uncertain-action holds, duplicate protections and unsent text remain.

Older fixtures now assert the accepted readable escalation overview, retained
workflow controls, single wide/narrow conversation surfaces, truthful corrected-
draft wording and retired post-solve approval. They do not restore the old UI or
skip action checks. See design/publication-regression-repairs-2026-12-04.md for
the cause-by-cause repair and test-assumption review.

Definitive combined checks:

- 175/175 JavaScript suites pass, including all ten original failures and the new
  exact-ticket status reconciliation/coalescing/isolation/no-loop regression.
- Full safe Python discovery: 1,512 tests, zero failures/errors, one optional SDK
  skip. All 42 merge/operator/transport checks pass separately with the configured
  connector interpreter, including that SDK protocol case.
- Required submission handlers, 17 routing cases and nine fast paths pass.
- Indexed publication guard, reviewed changes, syntax and whitespace checks pass.
- Desktop/light and narrow/dark synthetic handoffs were inspected. The Opendoor
  brand skill kept the target-size fix within the existing visual design.

An earlier full backend rerun encountered a stale frozen dependency snapshot
while separate accepted Escalations/account-merge maintenance was updating its
owners. It was not treated as a Router pass or suppressed. After those source,
mirror and inventory updates became consistent, the definitive full run above
used the current canonical agent-skills repository. All 288 dependency/hash checks
pass and their combined fingerprint is unchanged before/after validation:
`8f4619984ae0c8196eec14332c9a4715743a7a9eb5fa83c2b29cda55ff6f6ecd`.
Those unrelated skill edits are not included in this Router publication.

Validation uses configured local authoritative skills and isolated synthetic
state/headless browsers, not a clean hosted install or fresh-model/live-customer
acceptance. No production conversation, customer record, service restart, working
browser refresh or send/post/merge action was performed by these repairs. Backend
source is unchanged by this repair; load the frontend changes only with an
operator-controlled refresh after preserving unsent work. Publication outcome
and remote verification are recorded in PR #16.

# Publication validation — December 4, 2026

Sam explicitly requested early publication to main. The reviewed agent-skills
snapshot merged through PR #33 at
`0b10e5a8cc00e7018cdf1fe498ec21699e868764`; fetched remote main and its complete
tree match the active skills snapshot. Router publication remains blocked.

Reconciled the current Router files with main and existing PR #16 in a separate
physical checkout, preserving the active `codex/work` branch and index. The
current application snapshot is committed at `6189c23`. Retained the existing
publication-only README redaction; local customer-specific history remains local.
No production customer conversation, request, browser or service was operated.

Publication preparation fixed two stale source references without changing
workflow policy: regenerated the 53-entry call-wording bundle from the verified
Notes owner (only the CNML context changed), and reviewed the unchanged topic-only
escalation macros against current owner sections before refreshing their evidence
fingerprint. Also repaired missing actual-code dependencies in the confirmation
and New chat VM fixtures, loaded current assets through the shared synthetic
server for the adaptive-composer fixture, and honored the configured canonical
repository/real path in three provenance tests. The active canonical workspace
contains the same focused preparation fixes.

Definitive combined validation uses authoritative local skills and isolated
synthetic state, not a clean hosted environment or fresh-model/live acceptance:

- Full safe Python discovery: 1,512 tests, zero failures/errors, one optional SDK
  skip. The configured connector interpreter separately passes all 42 merge,
  operator and transport tests, including that SDK protocol case.
- Required submission-handler checks, 17 routing cases and nine fast paths pass.
- All 174 JavaScript suites were rerun: 164 pass; ten remain failing below.
- Indexed publication guard, reviewed additions and whitespace checks pass.
- An additional app-venv attempt lacked PyYAML; the definitive full run above
  used the existing system Python dependencies. Nothing was installed.

Remaining screen-validation blockers (not waived or rewritten to force a pass):

1. `test_automatic_message_drafts.mjs:362`: completed submission marker persists
   after a synthetic new inbound reopens the ticket.
2. `test_customer_message_chain.mjs:95`: compact draft-action target height
   falls below the fixture's comfortable-click target.
3. `test_escalation_post_recovery.mjs:75`: passive recovery panel exceeds the
   compact-height expectation (122.5px in the first scenario).
4. `test_note_only_conversation_ui.mjs:62`: expected retained escalation
   controls are hidden.
5. `test_note_status.mjs:186`: the old lookup question remains instead of the
   independent email question after read-only note verification.
6. `test_notes_reuse.mjs:183`: expected “not posted” wording differs from the
   current “Not saved to OpsHub” corrected-draft status.
7. `test_ticket_handoff_layout.mjs:71`: expected incoming-message summary
   remains hidden and times out.
8. `test_ticket_preflight.mjs:96`: generic drafting-failure display replaces
   the fixture's concrete connection-unavailable explanation.
9. `test_ticket_review.mjs:230`: saved-draft lookup-failure display times out.
10. `test_ticket_submit.mjs:171`: status-only confirmation times out in the final
    combined rerun. An earlier run stopped at the internal-note confirmation
    on line 140; neither outcome is treated as passing.

Review each against accepted behavior, repair real defects or demonstrably stale
fixture assumptions, and validate the combined result before merging PR #16.
The required submission suite is now passing, but this does not waive failures
in the broader UI suites. Router main remains
`9f3502e496c69e7e4c32d6bc884a638f27966e0b`; a pushed review branch is not main
integration. No service activation or live repair is authorized by this check.

# Complete reviewed ticket merge — local, December 4, 2026

Known merge pairs now prefill both ticket fields, keep the newer ticket using
creation dates, and automatically pair selections without duplicate IDs. The
current ticket is the fallback when dates are not established; the read-only
review checks actual dates and never guesses from ID magnitude. Another exact
ticket can be entered. Explicit operator direction remains editable.

Continue to merge leads to a clear final Merge tickets action, using existing
Opendoor styling with one primary action per stage. A solved source can be
reopened through a separate explicit approval, followed by a fresh review and
separate merge confirmation. The continuing ticket's status and assignment stay
unchanged. Added collaborators get a visible identity review and their own exact
approval instead of an unexplained manual-only dead end. Unknown privacy facts
and Closed sources still block. Interrupted reopening and merge requests retain
their original receipts and recover read-only, never by repeating a write.

Router protocol 3 is capability-gated: an older running backend explains that
an idle restart is required rather than sending an unsupported merge request.
No live ticket, saved customer conversation, working browser or service was
operated. Existing unsent work is preserved. See the
[merge design](design/related-ticket-merge-discovery.md) for scope and guards.

Validation: 46 focused isolated Python checks (one optional SDK check skipped),
63 offline connector merge/client checks, new full synthetic selection/reopen/
privacy/merge UI, existing merge action/discovery/notice/follow-up and email/SMS
recovery UI, submission handlers, 17 routing/nine fast-path cases, syntax and
whitespace checks. The broader 1,511-test isolated Python run retains only the
two previously documented unrelated failures in saved call wording and
escalation macro source evidence; this is not a clean full-suite claim.

Saved locally in this canonical Router workspace on preserved codex/work and
the configured editable connector's owning superdojo workspace on preserved
codex/zendesk-view-selection. Fetched repository history and checked installed
connector provenance/schema without using live tools. No skill, plugin cache,
registry rule, commit or push changed. Router publication remains deferred to
the nightly task; superdojo integration requires its separate authorization.
Backend activation still requires an explicitly approved idle Router restart
and an operator-controlled refresh after preserving unsent edits.

Activation follow-up: Sam explicitly approved the restart. Waited for the
existing request to finish, then twice verified zero active requests, workflow
lanes, checking/submitting action entries and established service connections.
Replaced only the verified port-4178 listener (3924 → 12625), preserving its
executable, arguments, environment, workspace and append-only log destination.
Health confirms merge review protocol 3; served HTML/merge JavaScript/styles
match their local sources. All 8,797 checked non-log saved-state files are
hash-identical, with no additions/removals, and the six checked implementation
files stayed unchanged. No working page was refreshed, customer/ticket lookup
or conversation edit performed, or request/merge/reopening/send/post replayed.
The updated backend is active; the UI loads on Sam's next safe refresh. GitHub
publication remains pending under the repository-specific authorization above.

# Posting-choice continuation — local, December 4, 2026

Explicit menus such as “Remaining choices:” followed by offered answers now use
the shared pending-question buttons without requiring a question mark. New and
older saved Notes, retained tasks and Escalations show the actual choices,
keep full response prose collapsed and retain a concise visible posting outcome.
An escalation's standalone offered note-post choice, or an explicit Post it
alias for that same menu, continues the existing note-only request instead of
falling back to drafting or asking the same action question again. The duplicate
disabled Post it handoff is omitted when the menu already supplies its controls.

A read-only check remains read-only. Exact menu selection does not answer any
independent identity question or bypass the original caller/session, current
owning instructions, stale-view token, uncertain-attempt or posting-receipt
guards. Completed notes cannot be reposted by a second click or a new ordinary
posting request. Lists of observed profiles, quoted text and invalid menus are
not inferred action choices. No business instructions or skill sources changed.

Synthetic coverage: `scripts/test_posting_choices.py` and
`scripts/test_posting_choices.mjs`, plus existing retained-choice, independent
question and submission checks. Browser fixtures use cached Playwright through
`NODE_PATH` and their own headless browser, not working Chrome. The full Python
run reported two unrelated source/bundle consistency failures (saved call wording
and escalation macro evidence), one skip and no posting-choice failure. The
existing recovery-layout browser fixture also fails its unrelated compact-height
assertion; no styling was changed to hide it. Publication validation stays with
the nightly task; these checks use the locally configured skill packages.

Saved in the canonical Router workspace on preserved `codex/work`. No live
conversation/history edits, note attempts, service restart, browser refresh,
commit or push occurred. Backend activation requires a separately approved idle
service restart, followed by a page refresh after preserving unsent work.
GitHub synchronization remains with the existing 7 p.m. America/New_York task.

# Merge preview and normal-send recovery — local, December 3, 2026

Merge receipt reconciliation now retires superseded, unsubmitted previews for
the same source, matching the server's existing preview replacement contract.
Late preview/pending responses cannot resurrect those holds or downgrade a
verified completion. Preserve other merge sources, accepted/uncertain operations,
closed-source posting guards and independent draft/submission uncertainty.

Preview now brings its review region into view and keyboard focus, shows one
conversation excerpt per ticket, and provides visible loading/validation feedback.
An incomplete or mismatched preview cannot expose merge consent/confirmation.
Normal destination Disposition and exact final submission approval remain the
send path after verified completion; no extra model turn or merge is required.

Validation: pure receipt regression (failed before the fix), 37 isolated Python
merge/follow-up checks, synthetic preview UI, complete normal post-merge email and
SMS send/solve fixtures, optional follow-up UI, submission handlers, 17 routing /
nine fast-path cases, syntax and whitespace checks pass. The unchanged broader
`test_ticket_submit.mjs` fixture, which does not load `ticket-merge.js`, still
times out at its status-only feedback assertion (line 171); no full-suite claim.

Saved in the canonical workspace on preserved `codex/work`, reconciled against
fetched `origin/main` and `origin/codex/work`. No backend/owning-skill changes,
live browser use, ticket writes, conversation repairs, sends, posts, replays or
service restart. Refresh the app when idle to load this static-screen change;
preserve unsaved edits first. GitHub publication remains with the existing 7 p.m.
America/New_York synchronization task.

# Held/internal-only reply selection — local, December 3, 2026

The shared reply-intent parser now recognizes explicit held/withheld/internal-only
decisions and whole bracketed operator placeholders, including unfamiliar wording,
nested references and multiple placeholder blocks. Draft tabs, history labels,
sendable-reply checks and automatic submission/status defaults use that intent.
It comes only from the customer-reply deliverable, never from a changed-field
label, private-note prose or the mere presence of an escalation. Genuine customer
acknowledgments and ordinary bracketed links inside a reply remain public drafts.

Held drafts default to the private internal note with status unchanged. A revision
cannot retain an old public-reply approval or its automatic Solved proposal.
Valid explicit internal-note/status-only and status choices remain intact. Staged
customer attachments are preserved, block unsafe review and require deliberate
removal before an internal-note fallback; they are never silently attached to a
note. The server independently rejects operator placeholders in email/SMS at
both prepare and final submit, including approvals created by an older parser.
No draft wording, skill-owned contact policy or saved conversation was rewritten.

Validation: 42 shared JavaScript/Python intent cases, 118 focused isolated Python
tests, submission handlers, saved-draft history checks, 17 routing/nine fast-path
cases, four synthetic headless UI suites, syntax and whitespace checks pass.
The UI checks cover both delivery channels, late delivery, explicit/uncertain
actions, private-note review, files, draft tabs and independent completion.
An initial new fixture step tried to use a control inside the closed Disposition
dialog; reopening that dialog fixed the test, and final reruns pass.

Saved locally in this canonical repository on preserved `codex/work`, after
fetched-main/content review; unrelated work is preserved. No commit, push or main
integration. Publication checks and GitHub synchronization stay with the existing
7 p.m. America/New_York task. Backend activation still requires a separately
approved idle restart; no working-browser refresh, live request, send/post,
customer/chat/history repair or service restart occurred.

# Escalation references in Zendesk internal notes — local, December 3, 2026

The inventoried Zendesk owner now requires the sent Slack permalink and/or
filed escalation ticket/report URL or ID in the internal-note copy box after a
same-case escalation, including later revisions. Keep both when both exist,
with the destination, purpose and actual status; internal references stay out
of the public reply. Prepared forms, operator reports and incidental search
links retain their distinct evidence status. No new action is authorized.

Router now reattaches only persisted, uniquely parent-bound escalation outcomes
when a later ticket draft is generated. This read-only handoff neither resumes
nor changes the child workflow, and changed evidence invalidates local draft
reuse. Same-ticket report receipts survive draft-history transport and duplicate
text compaction. Conflicting parent claims and oversized evidence fail visibly;
exact local field saves remain zero-model and do not rehydrate other workflows.

All 265 focused isolated Python checks, including ten new transport/receipt/reuse
regressions, submission handlers, 17 routing/nine fast-path cases, the skill
validator and both whitespace checks pass. Tests use synthetic state and the
locally configured owners, not fresh-model or live-ticket acceptance. Active
Zendesk sources, canonical agent-skills mirrors and inventory hashes agree.
Preserved local work on `codex/work` and `codex/zendesk-current-refresh` after
fetched-main/content review. Saved locally for the existing 7 p.m. sync; no
commit/push/main integration. Backend activation requires a separately approved
idle Router restart. No live chat, ticket, browser, send, post or service change.

Activation follow-up: Sam explicitly approved the idle restart. After the active
connection cleared, two final checks confirmed zero running requests, ticket/
Escalation/task/Notes lanes, checking/submitting journal entries and established
service connections. Gracefully replaced only the verified port-4178 listener
(84547 -> 86912), preserving executable, arguments, environment, workspace and
append-only log destination. Health and launch/source identity checks passed;
all three changed application sources are unchanged from their tested versions.
All 8,789 checked non-log state files are hash-identical, with zero additions or
removals (volatile Zendesk pacing files excluded). Backend handoff fix is active.
No browser refresh, customer lookup, conversation edit, model turn, workflow
continuation, send/post or action retry was performed. GitHub remains pending
the existing 7 p.m. synchronization.

# Reply-rail requester verification — local, December 3, 2026

The pinned Zendesk operator connection now reads the exact ticket requester's
current user profile after validating the returned ticket and requester ID.
It supplies only ID/name/email/phone to the existing ticket preview, OpsHub SMS
verification and linked-ticket history paths. Draft/card links do not establish
identity. Wrong/missing profiles stop verification; absent contacts remain
unresolved, stale embedded contacts are replaced, and read/rate-limit failures
remain visible without a fallback identity or new retry loop. Inbox listing is
unchanged and does not hydrate every row. No persistent identity cache is added.

All 127 focused isolated Python tests, including nine new operator regressions,
submission handlers, 17 routing/nine fast-path cases, isolated linked-history
browser checks and whitespace checks pass. Tests use synthetic records and the
locally configured owning packages, not live customer/model acceptance. Saved
locally on preserved `codex/work`; activation requires an explicitly approved
idle Router restart. No live conversation, browser, service or saved customer
state was changed. GitHub publication remains with the 7 p.m. scheduled sync.

Activation follow-up: Sam explicitly approved restart. Waited for the active
call to finish, then confirmed zero running requests/tickets/workflows/Notes
lanes, checking/submitting journal entries and established request connections.
Gracefully restarted only the verified port-4178 service (75524 -> 84547),
preserving its executable, arguments, environment, workspace and append-only log
destination. Runtime health passed; all 8,789 checked non-log saved-state files
are hash-identical, with zero additions/removals (volatile Zendesk pacing files
excluded). No browser refresh, conversation repair, customer read/action, model
turn, send/post/merge or retry was performed. Backend fix is active; publication
remains queued for the existing end-of-day task.

# Early OpsHub banner while drafting — local, December 3, 2026

Zendesk can now publish its matched OpsHub person/property links on the existing
draft-progress stream before either draft box is ready. A later complete snapshot
adds the verified stage/check evidence without borrowing another ticket's data or
turning the banner into a draft-ready or posting receipt. Unknown stage stays
unknown. The final draft keeps its independent, unchanged appendix/copy boxes.

The inventoried Zendesk output owner defines the commentary-only
`opshub-record-context` envelope; Router only transports/renders its existing
fields. Completed public commentary is required: reasoning, tool payloads,
unfinished/malformed envelopes and arbitrary fields are not rendered as context.
The HTTP handler binds ticket/request/route, and both manual and automatic draft
receivers reject stale or cross-ticket updates. Background previews stay on the
originating in-memory run and reappear when that running ticket is reopened.
Updating the banner performs no lookup, generation, save, send or post and does
not replace existing draft text or unsent input. Case fields do not enter activity
or timing logs. This is progress display, not a persisted receipt across reloads.

The active Zendesk AGENTS and canonical agent-skills adapter match, with the
ownership hash updated. The older global Zendesk skill is not this workflow's
owner and was left unchanged. Local checks: 192 focused isolated Python tests,
submission handlers, 17 routing/nine fast-path cases, the new held-stream browser
fixture, and existing record-context, ticket-entry, message-loading and draft-first
save browser fixtures pass. Browser checks use cached Playwright with isolated
synthetic HTTP, not working Chrome, live models or customer systems.

Saved locally on the existing branches. Backend activation still requires an
explicitly authorized idle service restart, followed by a normal safe page refresh;
no live service/tab/request was restarted, refreshed or replayed here. This has
synthetic transport/UI acceptance, not a fresh-model timing guarantee. Publication
validation, commits, pushes and main integration remain with the 7 p.m. sync.

# Zendesk plain-text draft-box compatibility — local, December 3, 2026

Router now removes an optional `text` label from the first two Zendesk draft-box
openers before its existing strict validation. Customer reply and internal-note
contents, line endings and appendix boxes remain unchanged. Mixed labeled/plain
boxes are supported; unknown language labels, missing/empty sections, prose
between the boxes, invalid ticket-ID content and unbalanced fences still fail.
Invalid format messages now describe a format mismatch, rather than asserting
that the model omitted a section. Canonical saved drafts still use plain fences,
so local save receipts, draft bindings, edits and reload behavior are unchanged.

Synthetic automatic-drafting HTTP checks cover regular and streaming responses,
including the no-reply recommendation, persistence/reload and duplicate-message
suppression. All 79 focused contract/automatic-draft/conversation/completeness
checks pass, as do submission handlers, the automatic-draft scheduler, 17 routing
cases, nine fast-path cases and whitespace checks. The broad isolated run completed
1,459 tests with one skip and the two already documented saved-wording/runtime-
topics fingerprint failures. The separate headless automatic-message UI fixture
reached its reopened-ticket status assertion and failed because one old
`.ticket-submit-completed` card remained visible (line 362); no frontend source
was changed for this format fix, and that separate display issue remains open.
No live model/draft request or saved customer conversation was used for testing.

Activation follow-up: Sam explicitly approved the idle restart. The exact
port-4178 service was replaced only after idle checks, preserving its launch
settings. The replacement is healthy and advertises
`zendesk_plain_text_draft_boxes` and automatic drafting. All 8,782 checked
saved-state files are unchanged, with none added or removed. No working tab was
refreshed, failed request replayed, message sent or note posted. This confirms
activation plus isolated automatic-draft acceptance, not a new live-model draft;
failed saved attempts remain protected from automatic replay. Saved locally on
`codex/work`; publication awaits the scheduled 7 p.m. sync.

# Completed-thread safeguard restored — local, December 3, 2026

Sam clarified that an unrelated caller's request had been entered in an older
completed escalation. The original guard correctly blocked that request.
At Sam's explicit request, the same-chat follow-up exception was rolled back,
including its classifier, per-phase receipt handling, status scoping and runtime
capability flag. Earlier unrelated fixes and the original saved history remain
intact. New callers/cases belong in New chat; the existing verification and
explicit guarded recovery paths are unchanged.

The obsolete permissive-follow-up tests were replaced with synthetic completed-
thread safety regressions, including the real HTTP handler. All 172 focused
Python tests, submission-handler checks, 17 routing cases, nine fast-path cases
and whitespace checks pass. No owning skill or inventory was changed. Saved
locally on preserved `codex/work`; GitHub awaits the scheduled 7 p.m. sync.

Rollback activation is complete: the idle Router service was restarted with
the same launch settings and is healthy. The permissive capability is absent;
all 8,782 checked saved-state files are unchanged, with no files added/removed.
No tab refresh, case replay, Slack send, note post or customer-history edit was
performed. The backend safeguard is active without a page refresh.

# Interrupted escalation note posting — local, December 3, 2026

The shared history projection distinguishes a note-only request cancelled before
any workflow turn/tool ran from an uncertain posting attempt. A retained confirmed
Slack draft and complete original note now keep **Check and post missing note**
available after intervening read-only verification turns, instead of stranding
the escalation in a Verify-only loop. The explicit control uses the existing
workflow-bound `post_note` handler; it does not claim Slack was sent, infer an
OpsHub receipt, change a caller, rewrite history, or resume anything on opening.

Started/unknown writes, existing posting receipts, identity questions, source
changes, stale views and unrelated workflows remain outside this recovery path.
An isolated browser test also reproduced a click-through bug: a double-click on
the original Post it control could land its second click on Stop when the action
panel was replaced by progress, cancelling the new request before it started.
Stop now ignores that second multi-click activation; an independent Stop click
or keyboard activation remains available. The saved case has no click telemetry,
so the reproduction identifies a real matching failure path, not proof of the
operator's exact gesture.
See `design/escalation-interrupted-post.md` for scope and checks. Frontend-only,
saved locally on the preserved branch; no service restart. Publication remains
with the scheduled 7 p.m. America/New_York synchronization.

# Retry stays on the failed call — local, December 3, 2026

Legacy verification-loop follow-up: older client-only Verify failures without a
startup marker can recover their original unstarted note through their explicit,
same-workflow parent chain. Cycles, missing/cross-workflow parents, started calls
and server-recorded attempts never become replayable this way. Recovery still
checks the original saved version/no-turn evidence on the server before acting;
neither the current caller nor contact matching establishes a target. The page
fixture covers two legacy Verify rejections leading back to the original note,
and rejects a chain whose original call started. Verify itself remains read-only.
Saved locally, frontend-only; no service restart, case repair or live retry.

Further correction: a finite client timestamp is not necessarily authoritative
either. Startup Retry now always reads the original saved version. A rejected
client-only retry retains its original-note target and recovery button, and a
second retry binds the original request rather than the unsaved rejected child.
The original startup anchor also controls the shared request binding. The
checking lock releases on the visible rejected child so its button is usable.
Strict version/binding rejection and subsequent retry are covered in the page
fixture, alongside real synthetic HTTP rejection/recovery tests. This is a
frontend-only correction; no further service restart or customer action was run.

Follow-up: early startup failures can omit the saved history version in the
page response. Retry now reads and verifies that exact original saved request
when needed instead of returning silently. It shows checking/blocker feedback,
preserves newer metadata and unsent text, deduplicates across history refreshes,
and bypasses unrelated global Notes preparation for this isolated retry lane.
The missing-version fixture reproduced the no-op before this correction and
passes now. This follow-up is frontend-only: no further restart is needed;
preserve unsent input before refreshing the page. Maintenance did not retry the
customer call or change its saved conversation. Publication awaits daily sync.

Try note again and typed retry commands now bind to the original saved request
and its version, not the globally active Notes session. The server verifies that
the original attempt submitted no workflow turn, retains its exact shorthand
and posting limits, claims one retry atomically, and uses an isolated runtime.
Unrelated running callers, unsent input and background completions stay separate.
A rolled-back previous-caller snapshot is not the failed new caller's identity.
Started, uncertain, posted, stale and duplicate attempts cannot use this retry.

Saved locally in the canonical Router workspace on preserved `codex/work`;
publication remains with the scheduled 7 p.m. sync. Activation needs an
explicitly approved idle service restart and safe page refresh. Maintenance did
not restart the service, refresh the working page, continue any customer call,
send a message or post a note. See PUBLICATION_STATUS.md for checks.

Activation follow-up: Sam approved the idle restart on December 3. The updated
server is healthy and advertises the Retry fix; served client files match the
saved source. All 8,779 checked non-log saved-state files are unchanged, with no
added or removed files. No working tab was refreshed and no caller was retried
or note posted. Preserve unsent text, then refresh Router to load the fixed
button. GitHub publication still awaits the scheduled synchronization.

# Manual Slack handoff restores Post it — local, December 2, 2026

Saved send-existing-draft handoffs now recover the Post it button rather than a
free-text question, including named Slack channels and saved/pending/existing
draft wording. Reopening history performs no action. A native handoff without
a connector draft ID can offer the same explicit note-only continuation, not a
second draft. Helper text explains sending in Slack first and checking the sent
message before completing only the missing OpsHub note. Existing Opendoor
controls/styles are reused.

The shared display parser and backend pending-question parser agree. Genuine
missing facts, explicit answer lists, source/recovery checks, completed receipts,
original-workflow binding and stale/duplicate submission guards remain. A button
is not a Slack-send or note-post receipt. No owning skill/inventory was changed.
Synthetic backend/restart and isolated browser fixtures cover Notes, retained
tasks and Escalations. Validation and unrelated suite failures are recorded in
PUBLICATION_STATUS.md.

Saved locally on preserved `codex/work`; GitHub publication remains with the
scheduled synchronization. Full activation needs an explicitly approved idle
service restart, followed by an operator-safe page refresh after preserving
unsent work. Maintenance did not restart/refresh the live app, continue a case,
change saved customer conversations, create a draft, send Slack or post a note.

# Compact input and visible next steps — local, December 2, 2026

Empty inputs return to one-row Auto sizing when results arrive or saved results
open. Invisible macro space is no longer reserved during manual resizing.
Clipped profile/merge reviews reveal their next steps, and structured submit
controls stay reachable while questions scroll. Unsent text, independent
decisions and original workflow/action guards remain intact. Existing Opendoor
styling is preserved. See `design/composer-reading-room-2026-12-02.md` for checks
and known unrelated failures. Saved locally on preserved `codex/work`; GitHub
awaits the 7 p.m. sync. Load with a normal safe refresh after work is idle and
unsent input is preserved; maintenance did not refresh or operate the live app.

# Roomier Slack ticket fields — local, December 2, 2026

Manual ticket handoffs have a smaller pinned overview, more readable full-width
request paragraphs and a wider copy-only Ticket fields view. One/two-field forms
stack naturally; larger forms keep paired short values. Exact copying, editing,
source order, blockers, receipts and guarded posting behavior are preserved.
Opendoor brand guidance informed spacing, typography and restrained controls.
See `design/slack-ticket-fields-2026-12-02.md` and PUBLICATION_STATUS.md for scope
and validation. Saved locally on preserved `codex/work`; GitHub publication
awaits the 7 p.m. sync. Frontend-only: refresh when safe after preserving unsent
work. No live page, workflow or service was operated/refreshed/restarted.

# Shared appointment evidence and actionable continuation — local, December 2, 2026

The inventory-selected shared OpsHub context now routes missing appointment
facts to bounded MCP reads before asking the operator. Existing assessment /
Showami handoff and showing/access procedures moved from Notes-only references
to that shared owner, with compatibility pointers retained in Notes. Escalations'
compact and detailed sources now use that read-first gate and retain the slot
while asking only for a separate remaining blocker. An explicitly requested
existing thread that cannot be located offers permalink entry or Keep pending,
never a silently substituted new post. No universal calendar-access claim is made.

Router's shared reply controls recover a declarative unresolved-input handoff as
text entry without inventing choices or treating it as an uncertain action.
Explicit offered answers still take precedence and render as buttons. Delivery,
posting, booking and other uncertain outcomes keep their receipt/recovery gates.
Shared on-demand reference changes invalidate Notes/Escalations source revisions;
their bodies load only on demand or the existing explicit source-refresh path.

The skill-maintenance guidance kept business rules in their owning packages,
with active/canonical copies and affected inventory hashes reconciled. Synthetic
backend and isolated headless-browser checks cover all three continuation lanes,
unknown values, exact original workflow binding, no implicit actions/receipts and
duplicate submission guards. Validation details are in PUBLICATION_STATUS.md;
these checks are not fresh-model or live appointment-retrieval acceptance.

Saved locally on the existing Router/agent-skills branches after fetched-main
reconciliation; publication remains with the 7 p.m. sync. No customer case,
completed Slack/note, browser tab or service was changed/replayed. Backend
activation still requires an explicitly approved idle restart and safe page
refresh; this maintenance does neither.

# Retained escalation source recovery — local, December 2, 2026

An existing escalation blocked by source preflight now has a visible Recheck
saved escalation control. Explicit retry/continue/proceed commands use that
same read-only retained-session action, not an original-request replay or a new
caller. This path refreshes changed owning instructions through the existing
backend, retains the original action limits, and never inherits the current
dropdown, unrelated Notes context or another active workflow. Stale views,
newer/running work, missing service support and duplicate clicks stop safely;
unsent composer text is preserved. Opening saved work performs no action.

The owning Escalations source and its canonical agent-skills mirror also remove
the mandatory generic continue/keep-pending question after a clean reread. A
matching supplied contact with no duplicate/conflict evidence creates no merge
or identity/contact choice. Genuine factual questions, manual workflow-form
submission and uncertain mutations remain their distinct actual blockers. The
inventoried maintainer source and both inventory hashes were updated together;
this behavior is not duplicated in a Router business-rule overlay.

Focused source-preflight, retained recovery, real headless Enter/button and
submission tests pass, as do 17 routing/nine fast-path cases and whitespace
checks. The wider isolated pre-change run completed 1,447 tests with one skip
and the two previously recorded saved-wording/runtime-topics source-fingerprint
failures; this is not a claim of a fully green suite. Tests use the locally
configured owning packages and synthetic connectors, never live customers.

Saved locally on existing branches after fetched-history/ownership review.
The live service already supports read-only rechecks and serves the byte-matched
updated frontend; no restart is needed for this control. Load it with an
operator-safe page refresh after preserving unsent input. Existing sessions need
their explicit current-source recheck; no saved conversation was rewritten or
continued by maintenance. Existing Opendoor controls are reused. No send/post,
browser action, service restart, commit or push; GitHub awaits the 7 p.m. sync.

# Readable escalation handoffs — local, December 2, 2026

After the recorded manual-send/post workflow, Sam requested the previously
deferred layout cleanup. Saved escalations now have an overview above the note,
visible Slack/OpsHub links and sticky pending posting controls. Completed status
and customer-draft review no longer crowd the footer. The original automatic
Zendesk reply draft, independent identity/email buttons, receipts and action
guards remain intact. SMS provider controls appear only for SMS submissions;
real route/setup blockers remain available without misleading status-only review.

Saved locally on `codex/work`; no live action, working-page refresh or service
restart. A safe page refresh loads these frontend-only changes. GitHub publication
awaits the existing 7 p.m. sync. Focused checks pass; broader validation retains
the source-freshness and older browser-test failures detailed in
`design/escalation-workspace-2026-12-02.md`.

# Ticket context survives escalation recovery — local, December 2, 2026

Ticket-to-escalation handoffs now freeze the server-verified ticket attachment
with the original claim before dispatch. Fresh verification/recovery receives
that attachment along with the original request and later corrections. Retained
replies also receive it, repairing older contextless sessions without starting a
new escalation or requiring the operator to retype the ticket/customer details.

For legacy claims without a frozen attachment, recovery reads only the originally
bound ticket at its exact saved version. Changed, missing, running or conflicting
contexts stop before dispatch; the active unrelated ticket is never substituted.
An explicit bound continuation freezes its recovered attachment on its new row,
not by rewriting the original conversation. A failed fresh verification retains
the prior session until a replacement is returned. Existing action authorization,
read-only verification, receipt and duplicate guards remain in place.

The backend advertises `ticket_escalation_recovery_context_v1`. Activation requires
an explicitly approved idle restart; no customer workflow is continued by the
maintenance itself. The requested workspace/scrolling/resize/progress layout
cleanup is deferred until Sam confirms the escalation has been sent.
Saved locally on existing `codex/work`; publication remains with the 7 p.m. sync.

Activation follow-up: Sam approved the idle restart on December 2. Fresh checks
confirmed no running workflows or in-flight submissions before the exact
port-4178 service was gracefully replaced. Executable, arguments, environment,
working directory and log targets match the prior launch. The healthy service
advertises the recovery capability and serves the byte-matched current frontend.
All 44 checked saved-state files are byte-unchanged, with no added state files.
No workflow continuation, customer action or browser refresh was performed.
Layout cleanup still waits for Sam's confirmation that the escalation was sent.

# Exact transaction-stage badges — local, December 2, 2026

Acquisition/Resale retrieval now uses the matched transaction header rather than
stopping at broad `Offered`. The owning Zendesk and shared OpsHub sources retain
the actual state/progress pair: `Sent · Estimated` is preliminary and displays
separate sky/violet tags. Comma-separated exact header pairs render too.
Sam's clarification of acquisition `Accepted` is saved as final-offer
availability/reception, not seller contract acceptance/signature; no extra
progress badge or message-delivery/contract receipt is invented.

Router's display-only compatibility fixes the two source-evidenced broad flip
labels previously attributed to DIRECT_OFFER: Offered sky and Contingencies
Released blue. It requires retained matched property-header evidence, Acquisition
side, safe unique property link and original check time. Raw saved facts stay
unchanged; no Estimated/Final status is inferred. Resale's similarly named
emerald badge and all existing typed palettes remain isolated. Exact provenance
and bounded coverage are in `design/opshub-header-palette.md`.

Active source/mirror/inventory reconciliation and isolated validation are
recorded in PUBLICATION_STATUS.md. Existing Opendoor layout and palette tokens
are reused. This is a local frontend and owning-source update: load the frontend
with an operator-safe idle refresh; new authorized requests receive revised
guidance through existing source-revision handling. No saved customer draft/chat,
external record, running request or working tab is changed or replayed.
GitHub publication remains with the scheduled 7 p.m. synchronization.

# Checked retry of source-blocked escalations — December 2, 2026

The earlier source-error guard left unstarted requests with no usable Enter or
retry path. `try again`, equivalent explicit retry commands, and the existing-
style Try original request again button now use a dedicated server-checked
recovery binding. They do not require New chat or retyping the caller's request.
Opening a saved error still performs no workflow action.

The server derives the exact original request and saved action mode, not the
current composer/dropdown or another active caller. Legacy errors require their
specific pre-dispatch failure shape plus an available durable execution journal
with no original execution entry. Typed failures require explicit no-start and
no-submission evidence as well as the journal check. Existing sessions, receipts,
handoffs, closed chats, stale versions and newer/running equivalent attempts
stop this path. Ordinary retained-workflow recovery remains separate.

The version-bound retry claim is checked again while inserting its saved row,
so parallel tabs cannot dispatch twice. It stays in the original conversation,
retains the original record unchanged, and repeats normal source validation
before model dispatch. A remaining source conflict stays visibly recoverable.
Rejected retry checks retain their concrete blocker without fabricating a Verify
outcome control or saving another customer-conversation turn. Service capability
checks prevent an older server from misreading retry metadata as a new request.

Validation: 13 focused Python preflight/retry tests, 92 focused recovery/history/
escalation checks, actual headless Enter and button tests, selected-chat/resume
fixtures, submission handlers, 17 routing/nine fast-path cases and whitespace
checks pass. The wider isolated run before the final rejected-retry case ran
1,429 tests with one skip and only the two already documented saved-wording /
runtime-topics reference-fingerprint failures. Tests use local owning packages.

Saved locally on existing `codex/work` after fetched-history review. Existing
Opendoor-styled controls are reused. No source-rule overlay, live browser/chat
operation, action replay, service restart, active-tab refresh, commit or push.
The corrected backend needs an explicitly approved idle restart, then an
operator-safe page refresh. Publication remains with the 7 p.m. sync.

Activation follow-up: Sam approved this corrected backend's restart on December 2.
The first idle check found active ticket work, which was left uninterrupted.
After it finished, fresh checks verified zero in-flight work and the exact
port-4178 service was replaced with its launch context preserved. The healthy
replacement advertises `bound_source_preflight_retry` and serves the byte-matched
current frontend. All 44 checked saved-state files are unchanged, with no added
state files. No customer request was submitted/replayed or browser tab refreshed.
Client activation waits for the operator's normal refresh after preserving input.

# Escalation source preflight and caller isolation — December 2, 2026

Escalation startup source/hash/access failures now return explicit no-start and
no-submission evidence before any workflow or model dispatch. Final source
revalidation uses the same handling. Earlier action receipts are unchanged; a
failed source check on an existing workflow retains only that workflow's handle.
The interface shows a concise existing-style notice with collapsed technical
details, not an uncertain-action warning or an unusable Verify outcome button.
Legacy source errors receive display-only handling, never inferred action evidence.

Escalations no longer inherit the unrelated Notes session or new-call action.
An explicit New chat still crosses that boundary, and completing its submission
consumes that boundary so the first reply stays with the new escalation. A source
error with no workflow cannot submit a generic reply or automatic retry. Existing
workflows may explicitly continue under their original handle and receipt guards
after source reconciliation; they are never redirected into a new caller.

New source-preflight Python and isolated headless-interface tests pass, along
with 56 focused Python checks, submission handlers, selected-chat/New chat/resume
fixtures, 17 routing/nine fast-path cases and whitespace checks. The full safe
suite ran 1,420 tests with one skip and the same two previously documented Notes
saved-wording / Escalations runtime-topics fingerprint failures. Local source
owner/mirror/hash checks pass for all registered operational workflows and shared
browser/context dependencies; no skill or inventory was overwritten for this fix.

Saved locally on existing `codex/work` after fetched-history review, preserving
unrelated work. No production chat repair, live browser operation, model action,
send/post, service restart or active-tab refresh. Backend activation requires an
explicitly authorized idle restart; the frontend loads on a safe operator refresh.
Publication checks/commits/push/main integration remain with the 7 p.m. sync.

Activation follow-up: Sam explicitly approved the idle restart on December 2.
The exact port-4178 listener was replaced with its executable, arguments,
environment and working directory preserved. The new runtime is healthy and
serves the byte-matched current frontend. All 44 checked saved-state files are
byte-unchanged. No customer action was replayed or working browser tab refreshed;
the frontend update loads on the operator's next safe refresh.

# Escalation converted to a call note — December 1, 2026

Conversation type previously stayed attached to the initial transport route.
An explicit operator change from escalation to note-only now updates the shared
sidebar badge, workflow filters, workspace title and follow-up wording. A clean,
receipt-backed note shows Note posted instead of Draft ready or Escalation
prepared. Saved conversations use the same display projection on reopen; no
history migration, new model turn or posting action is needed.

Only the selected original workflow's operator turns supply a type change.
Ordinary Post it / post-only-the-note escalation continuations, caller speech,
quoted or pasted notes, maintenance and hypothetical questions do not convert
the type. Later explicit escalation requests restore the escalation type. Earlier
turns, unrelated callers and combined display rows retain their own identity.
Transport/session IDs, original requests, customer bindings, copyable notes and
receipts are unchanged. Actual historical Slack sends remain visible/filterable;
questions, access failures, uncertain outcomes and unsaved corrections remain
unresolved. A display-type change is never a posting receipt.

The new pure-history and isolated real-interface fixtures pass, including saved
reload, both themes/mobile, exact note text, unsent input and zero workflow
mutations. Existing history, submission, multi-workflow, reply/recovery, completion,
pending-outcome and sidebar receipt suites pass, as do 99 focused Python checks,
17 routing/nine fast-path cases and whitespace checks. The sidebar receipt fixture
now waits for the existing pointer-safe deferred render instead of racing it.
Full safe suite: 1,417 tests, one skip and the same two previously documented
saved-wording / runtime-topics source-fingerprint failures. No all-green full-suite
or live/model acceptance claim. Tests use local authoritative skill dependencies.

Saved locally in the canonical Skill Router workspace on `codex/work`, after
fetching/reviewing repository history and preserving unrelated changes. No live
browser, customer conversation, saved request, note or service was changed,
restarted or replayed. Refresh Router normally when idle to load the frontend;
no backend restart is required. GitHub publication remains with the 7 p.m. sync.

# OpsHub authentication failures retain reply choices — December 1, 2026

Observed OpsHub authentication failures previously cleared the escalation's
question, and saved-view recovery refused to parse it while a blocker code was
present. Explicit recovery choices therefore appeared only inside the warning.
The transport now retains a genuine operator question alongside the auth blocker.
The shared display recovers old auth-blocked questions for Notes, retained tasks
and Escalations without rewriting history or treating the answer as a receipt.
It uses the existing branded reply controls and stale/duplicate/caller guards.
The warning identifies the expired connection, remains visible above the output,
and does not repeat the question or listed answers. An auth error without an
actual question does not invent choices; earlier posting receipts stay intact.

The new isolated auth-recovery browser fixture and 81 focused Python checks pass,
as do the existing pending-outcome, prose-choice, display-choice, submission and
routing/fast-path checks. The indexed-file publication guard and whitespace
checks pass. The full isolated run completed 1,417 tests with one skip and only
the two previously documented saved-wording/runtime-topics fingerprint failures.
Tests use synthetic fixtures and the locally configured skill sources.
A separate read-only operator-session diagnostic confirmed an expired OpsHub
session. The connector's supported refresh requires operator sign-in; it was not
launched by this maintenance. No credential, production conversation, caller
record or pending escalation was changed, retried or replayed. No live browser
was operated and Router was not restarted or refreshed. Backend activation needs
an authorized idle restart; the frontend loads on the next normal idle refresh.
Saved locally on `codex/work`, preserving unrelated work after reviewing fetched
repository history. GitHub publication remains with the scheduled 7 p.m. sync.

# Recommended macros complete typed text — December 1, 2026

Approved reason/concern/solution recommendations previously entered the broad
similarity path and always added a new line, even for a literal prefix of their
approved wording. Only whole-call templates had in-place learned completion.
All approved kinds now complete literal wording, approved phrase and optional
short-trigger prefixes in place. Approved text stays verbatim. Fragments replace
only the matched active clause, retaining earlier caller/property lines and
clauses; whole-call templates retain their existing call-span boundary. Literal
built-in prefixes complete before the broad similarity fallback too. Broader
matches still add wording when replacement could discard unaccounted-for facts,
restrictions or escalation targets. Cards distinguish completion from addition.
Click, Tab and arrow-selected Enter share the same guarded insertion and undo.
The public catalog export's source hash is refreshed; its wording is unchanged.

Validation: seven in-memory macro/recognition suites, the isolated request-macro,
real temporary-store approval/insertion, whole-template, reminder, readability
and motion browser fixtures, 28 focused Python learning/HTTP tests, submission
handlers, 17 routing/nine fast-path cases, catalog and whitespace checks pass.
The broader isolated run completed 1,416 tests with one skip and only the two
already-documented, unchanged Notes saved-wording/Escalations runtime-topics
fingerprint failures. No workflow/business-rule sources were edited. The layout
fixture now measures long-input height after the existing animation settles.

Saved locally in this canonical repository on `codex/work`, reconciled against
the fetched nightly branch while preserving unrelated changes. No live browser,
customer chats, drafts, model runs, sends/posts or service restarts were used.
Reload Router when idle to load the frontend change; the server needs no restart.
GitHub publication remains pending for the scheduled 7 p.m. synchronization.

# Correction save/redraft child-turn scope — December 1, 2026

The generated draft-only correction request is now recognized both directly and
inside its saved-history JSON envelope. Previously, escaped quoted `save this`
wording leaked into prose intent checks, making the child draft look like another
instruction save. This also prevented the existing read-only projection of an
independently reconciled source update, leaving the old draft behind a false save
warning. The original operator request still enters guarded source review; its
child draft cannot inherit save, posting or other action authority from quoted
corrections or historical requests. Server-held child intent stays separate from
appended read-only disposition catalogs. Observed model writes cannot be labelled
independent maintenance even when their mirrors match. An envelope for another ticket is rejected
before execution. Malformed JSON and appended instructions are not recovery
envelopes. Real divergent/unregistered sources and unattributed edits still block.
A preflight refusal now reports its concrete blocker instead of claiming that a
drafting turn which never started made an additional instruction change.

The no-em-dash preference was already present in the registered Zendesk voice
owner. All 53 Zendesk active/canonical/inventory records agree; no duplicate rule,
Router workflow overlay or customer-specific instruction was added.

`test_correction_pipeline.mjs` exercises the real interface, HTTP dispatch,
draft storage, guarded source writes, canonical mirrors, inventory hashes and
reload using a separately guarded temporary Python server and deterministic model
fixtures. It covers existing-rule verification, new-rule saving, corrected copy
boxes, independent reconciled maintenance, duplicate-rule prevention, unchanged
other-ticket drafts and zero customer actions. It is not live-model acceptance.
The 246 focused intent/ownership/conversation/transport tests, four existing correction browser
fixtures, submission checks, 17 routing/nine fast-path regressions, indexed-file
publication guard and whitespace checks pass. The broad isolated run completed
1,416 tests with one skip and the two previously documented, unchanged Notes
saved-wording/Escalations runtime-topics fingerprint failures.

Saved locally in this canonical repository on `codex/work` after fetching and
reviewing remote history, preserving unrelated work. GitHub publication remains
with the 7 p.m. America/New_York sync. Backend activation requires an explicitly
authorized idle restart. This maintenance did not restart Router, reload Sam's
working browser, rewrite saved customer conversations or redraft/send/post a
live ticket. End-to-end execution was confined to synthetic fixtures.

Activation follow-up: Sam explicitly approved the idle restart. Waited for the
running request to finish, then verified no active saved requests, workflow
lanes, action submissions or open request connections before replacing only the
verified port-4178 service. Original executable, arguments, environment, working
directory and log destinations were preserved. All five primary saved-state
files had identical hashes before restart and after startup. The replacement
returned HTTP 200 with draft-first correction support. No working page was
reloaded and no customer conversation, ticket, draft or external action was
rerun. GitHub publication remains with the scheduled synchronization.

# Full context-aware OpsHub status colors — local, December 1, 2026

Implemented all 61 verified Properties type/status combinations across eight
profiles, plus the separate 14-label acquisition header palette. Frozen
presentation data in conversation-view.js is checked against the independent
live-source corpus fingerprint; it contains no customer case data. Colors use
the actual light/dark OpsHub tokens and 10% fills. A compact process-type chip
keeps Assessment Completed, Inventory Sold and offer Closed visibly distinct.

The owning Zendesk output now retains Stage tag scope and, for Properties domain
states, Stage PE type. Exact namespace/type/label or code selects the palette;
Entered Contract is not loosely matched to In Contract, and contingency wording
is not normalized across record types. Unknown/conflicting/stale or incomplete
context stays neutral. Existing safe acquisition links retain header compatibility;
old generic drafts are not silently assigned a namespace. Known enum labels can
be prettified without rewriting the saved stage or either copy box. Optional
same-property/stage/check-bound observed colors still have precedence.

The inventoried shared OpsHub context owner now calls out actual connector
coverage and Properties freshness markers: a physical-details-only get_property
response cannot establish lifecycle, and an old indexed/filter/previous-flip
status is not a current-stage check. These are source-owned retrieval gates,
not a Router policy overlay. Active owners, agent-skills mirrors and inventory
hashes are reconciled locally on their existing branches. No live customer
request, draft, source-save receipt or property record was changed by rendering.

Pure tests exhaust every label/code and legacy option plus all header states.
The isolated UI fixture checks all 61 combinations as labels and codes in both
themes/two widths (488 renders), correct process chips, exact computed colors,
copy boxes and unsent input. Negative cases cover stale/candidate text, wrong
types, duplicate namespace conflicts, unsafe/multiple links and cross-revision
metadata. Source-refresh, submission and routing checks remain provider-free.
The full-suite result is recorded in PUBLICATION_STATUS.md after completion.

Saved locally for the scheduled evening sync. Frontend activation needs an idle
refresh; revised owning guidance loads on the next separately authorized request.
No Router restart, live redraft, send, post, working-tab refresh or history edit.
Only one read-only stylesheet-token query filled the remaining palette values.

# Initial OpsHub header-tag palette — local, December 1, 2026

Coverage in this initial entry is superseded by the full namespace-aware mapping
above; its source inspection and action boundaries remain historical evidence.

The banner accepts optional observed tag presentation data from its current
record-grounded draft. A `Stage tag` JSON line binds the exact stage label,
property URL and original check time to six-digit foreground/background and
optional border colors. It is not a stage-to-color map or a stage/action receipt.
Sam explicitly authorized inspecting the property header directly. Live computed
styles and already-loaded header code now establish the actual palette: Estimated
violet, Sent sky, Finalizing and Accepted both amber, and Final emerald. The prior
two provisional yellow pairs and screenshot-picked purple/cyan pairs are replaced
with OpsHub's exact OKLCH tokens, light-600/dark-400 text and 500-at-10% fill.
State and offer progress remain separate tags. Sanitized provenance is retained
in `design/opshub-header-palette.md`; no customer/image/page data is in source.

Valid, readable supplied colors are used in either theme. Missing, malformed,
stale, mismatched, ambiguous or low-contrast color pairs remain neutral. Arbitrary
CSS, URLs and unknown styling fields are rejected. Without optional tag metadata,
only verified, uniquely property-linked Acquisition labels Estimated, Finalizing,
Accepted and Final use the checked defaults; exact Sent-prefixed combinations
split Sent into its own cyan badge while retaining the full original stage data.
Resale Accepted, Sold, generic readiness wording, unknown and stale stages do not
inherit those defaults. No saved draft/history is rewritten.
Text labels, check times and concrete verification gaps remain visible.

The inventory-selected Zendesk project adapter owns the optional metadata output:
reuse returned tag colors or computed colors from an already-required property
page check; do not open a browser or repeat a lookup solely for decoration.
The active adapter, canonical mirror and inventory hash agree. Saved locally on
existing Router/agent-skills branches; nightly publication remains pending.
The authorized browser inspection was read-only; its temporary tab was closed.
No restart, working-tab refresh, customer-chat turn, record edit or action replay.

Validation: pure presentation-metadata tests, the expanded headless context
fixture (both themes/two widths), existing supporting Details/history fixtures,
125 focused isolated source/contract checks, submission handlers and 17 routing/
nine fast-path cases pass. Synthetic green test colors are arbitrary accessible
fixtures, not evidence that OpsHub's Sold badge is green. Added preset coverage
checks the exact source tokens in both themes/two widths, shared amber styling,
Final emerald, acquisition/resale separation, unchanged stage data and explicit
metadata precedence. Full-suite baseline limitations from the earlier entry
remain. Live palette inspection is verified; generated-model metadata capture
and universal property-tag coverage are not claimed. Load changes when idle.

# Compact OpsHub context and buyer/resale stage — December 1, 2026

The record banner now uses a quiet OpsHub heading, separate role/stage badges,
spaced person/property links and a subdued Last checked line. It wraps to one
column on narrow screens, follows the existing warm-grey/blue theme, and retains
keyboard focus styling. Internal Stage evidence/process narration is no longer
repeated in the banner; the saved response/data is unchanged. Concrete failed,
ambiguous or unavailable stage-check blockers remain visible, and historical or
unverified stage qualifiers are never promoted to a current check. Empty context
keeps its compact position below the draft rather than pushing the reply down.
Link upgrades preserve Person/Property labels and no longer infer this caller's
transaction side from a property's historical seller engagements.

Sam clarified the scope: detecting process side and exact property stage is the
general requirement, not a buyer/post-purchase exception. The shared opshub-context
owner and registry/inventory-selected Zendesk AGENTS, Lifecycle stage and fast
index now establish caller role, current property process (Acquisition/Resale)
and exact supported stage as distinct facts. Use current qualified property and
transaction evidence, adding acquisition/resale detail reads only for missing
facts; generic ACTIVE, URL tabs, old deals and customer claims cannot fill the
stage. Preserve actual intervening or completed lifecycle states and distinguish
a relevant historical deal from the property's current stage. Sufficient evidence
retains its original source/time. Explicit no-new-lookups, no-lookup draft fast
paths, identity, confidentiality and action boundaries remain. No source-specific
business rule was added to Router.

Saved locally on Router codex/work and agent-skills
codex/zendesk-current-refresh, with active Zendesk sources, canonical mirrors and
inventory hashes reconciled. Fetched Router and agent-skills main history before
editing; preserved existing unrelated local changes. The legacy standalone
Zendesk remote returned Repository not found; no standalone publication or
remote synchronization is claimed. Publication remains with the existing 7 p.m.
task. This change needs only an idle page refresh for its frontend; maintenance
did not restart the service, reload a working tab, recheck a live property,
continue a customer conversation, or rewrite any saved customer draft/status.
The next separately authorized request loads the revised owning sources through
the existing project/shared-dependency refresh path. Follow-up source validation
and provider-free transport tests do not prove generated-model stage judgment.
The generalized requirement passes 173 focused isolated ownership, source-refresh,
native/shared transport and project-contract tests plus three skill validators.

Validation: compact-context UI, supporting Details, draft tabs and conversation
history fixtures pass using synthetic servers/headless Playwright, with exact
copy boxes/unsent input, both themes, narrow layouts, stale stage, concrete
blockers, inert labels and cross-ticket isolation covered. Focused Python source,
revision, resolver, ownership and contract checks, submission handlers, 17 routing
and nine fast-path cases, skill frontmatter, whitespace and indexed publication
guard pass. The broad isolated suite ran 1,412 tests with one skip and two
independently reproduced failures in untouched Notes saved-wording and Escalations
runtime-topics fingerprints. Those separate owner/evidence files were not changed;
this is not an all-green publication or generated-model/live stage acceptance claim.

# Two-call macro candidates and visible approval reminder — November 30, 2026

Private Notes/Escalations learning now proposes matching safe wording after two
separate caller/workflow groups instead of three. Existing collecting patterns
already seen twice become reviewable without a store migration or another call.
Reads remain read-only. Approvals, rejections, disabled/covered wording, privacy
filters, same-call deduplication and frozen caller/workflow scopes are preserved.
This changes the repetition threshold, not normalized-wording matching.

A non-modal banner above the input controls announces the pending candidate
count with **Review macros** and **Later**. It never opens itself, steals focus,
rewrites a draft, approves wording or performs customer actions. Later dismisses
the current ID/version set in page memory, not the candidates themselves; a new
candidate can surface while repeated metadata reads stay quiet. The existing
Macro review count is highlighted while approvals remain. New styling follows
the existing Opendoor theme tokens, warm-grey surfaces and blue accent.

Validation: 28 focused isolated Python learning/API tests, the new guarded
real-backend reminder UI fixture, existing learning/template UI, composer layout
and macro-readability fixtures, in-memory learned/template/compound/common macro
checks, submission handlers, 17 routing/nine fast-path cases, catalog source-hash,
JavaScript syntax and whitespace checks pass. The indexed-file publication guard
passes but does not replace final untracked-file review. The broad isolated run
still includes the previously documented unrelated Escalations `runtime-topics`
source-reference fingerprint failure, reproduced independently; that owner and
evidence were not changed. This is not an all-green publication claim.

Saved locally in the canonical workspace on `codex/work`, reconciled against
fetched repository content while preserving accepted template/motion changes.
Activation requires an explicitly authorized safe service restart and page
refresh; maintenance does neither. Private history/state is untouched, and
GitHub publication remains with the existing 7 p.m. synchronization task.

# Smooth, content-fit composer suggestions — November 30, 2026

Automatic suggestion sizing now measures the visible cards instead of reserving
the maximum list height for a single match. Long/multiple matches retain bounded
vertical scrolling and full wording. The tray opens/closes upward over 180 ms
(120 ms opacity), keeping the existing message field bottom-anchored. Idle Auto
reserves no empty strip; acceptance keeps only the compact feedback row. Manual
sizing/dragging stays immediate and reduced-motion preferences disable animation.
Macro acceptance/undo no longer force a shrink-and-remeasure of the writing
field. Matching, insertion wording, context preservation, caller/version guards,
keyboard controls, learning feedback and action permissions are unchanged.

`scripts/test_macro_motion.mjs` uses a separate synthetic server and headless
browser to sample intermediate opening/closing frames, verify the stationary
input and content-fit list, and cover click/Tab/undo, stale callers, reduced
motion and both themes across six viewport sizes. Existing coordinate-based
layout tests now wait for the actual transition before measuring the resize
handle. No production app/browser or customer recording content is used in
fixtures. Existing Opendoor theme colors, typography and cards are preserved.

Saved locally in the canonical workspace on `codex/work` after fetching and
reviewing repository history, preserving unrelated accepted local changes.
GitHub commits/push/main integration remain with the scheduled synchronization.
This is frontend-only: load it with a normal refresh when idle, after preserving
unsent input. No service restart or working-tab refresh is performed here.

Validation: the new motion fixture passed twice; existing composer layout,
request-macro UI, macro readability, saved-wording UI and adaptive-composer
fixtures pass. Macro vocabulary/recognition, submission handlers, 17 routing
and nine fast-path cases, JavaScript syntax, indexed-file publication guard
and whitespace checks pass. The broad isolated Python suite ran 1,409 tests
with one skip and the already documented unrelated Escalations `runtime-topics`
source-evidence fingerprint failure in `test_request_macro_sources`. That source
or evidence was not changed; this is not an all-green publication claim.

# Selected-call compound corrections — November 30, 2026

Explicit edits to the selected note/draft, including conversational prefixes and
remove/delete/replace wording, take precedence over embedded case narration such
as `the seller wants`. Genuine new-caller narration, contact-led new calls and
quoted instructions retain the existing isolation guards. This is transport
recognition only, not new authority to delete, send or post.

A separate `Escalate to ...` imperative following the correction now uses the
existing exact saved-call handoff in both frontend and backend. The original
request, action limits and verified caller/receipt context are preserved; no
latest-caller fallback or context-free escalation is introduced. Synthetic
submission, selected-chat and workflow-switch regressions cover this path.

Validation: 30 isolated backend tests, the full submission-handler checks, the
headless selected-chat fixture, 17 routing/nine fast-path cases and
`git diff --check` pass. The headless fixture uses only synthetic state and its
own temporary HTTP server, never Sam's browser or production runtime.

Saved locally on `codex/work`; publication remains with the existing nightly
sync. Backend activation requires a safe service restart and page refresh; this
maintenance does not restart the running service, reload a working tab, submit a
live chat turn, or delete/escalate a customer note.

# Notes current-booking lookup ownership — November 30, 2026

Read-only review of the affected saved run verified that Router attached the
exact updated registered Notes source, preserved both required lookup identifiers,
and received genuine empty visit lists without a reported connector error. The
model stopped after `get_assessment_visits`; the response was not manufactured
by a Router scheduling rule or a dropped current-booking payload. Private run
contents and identifiers are not included in source or fixtures.

The owning Notes package now routes unresolved slots through its on-demand
current-booking reference: Showami handoff tasks and the qualified offer's legacy
booking, distinguishing booked timestamps from availability, pending tasks,
completed/historical entries, conflicts and access failures. Canonical/active
sources, project adapter, synthetic acceptance samples and inventory hashes are
reconciled locally; Router's saved-wording fingerprint follows that owner.
No application runtime scheduling rule was added. Isolated transport regressions
check exact-source refresh, on-demand reference invalidation, retained caller and
posting intent, unchanged blockers and absence of invented post receipts.

These source/transport and synthetic expected-output checks are not a fresh-model
or live appointment-retrieval acceptance run. This maintenance does not submit a
customer-conversation turn, book/rebook, post a note, rewrite saved history, restart
the service or refresh a working browser. Saved unanswered calls remain pending.
The next separately authorized continuation picks up the changed owner through
the existing source-revision path. Saved locally; GitHub publication remains with
the 7 p.m. America/New_York synchronization task.

Validation: 216 focused isolated Router tests, 29 offline validator regressions,
27 synthetic scheduling output/trace samples, both skill entrypoint validators,
submission checks, 17 routing/nine fast-path cases, and 18 Notes
owner/mirror/inventory records pass. Saved-call post-continuity and runtime-refresh
headless fixtures pass using cached Playwright and synthetic servers. The broader
isolated suite ran 1,386 tests with one skip and the known unrelated Escalations
runtime-topics fingerprint failure. The existing Notes reuse browser test reaches
a separate stale wording assertion: it expects "not posted" while the display
says "Not saved to OpsHub"/"No note was submitted". That template/assertion and
Escalations evidence were not changed. Indexed-file publication and whitespace
checks pass; this is not an all-green publication or live acceptance claim.

# Known-address OpsHub link resolution — November 30, 2026

## Customer-only/no-reply follow-up — December 3, 2026

Missing property text previously prevented even the ticket requester's customer
lookup; an existing property URL also prevented filling a missing customer link.
The display resolver now treats those links independently. The endpoint accepts
an exact ticket without a draft address, verifies the returned ticket/requester,
and can use a numbered-street-headed subject for a bounded exact property match.
Ambiguous streets/markets, unit mismatches and full result pages stay unresolved.
Requester verification reads the current customer record, not a possibly empty
event feed. A property read failure does not discard a verified customer link.

Enrichment is read-only and display-only, with per-ticket/version/record caches,
shared in-flight reads, safe URL checks and replacement-panel guards. It preserves
copy boxes, unsent input, saved conversations and existing verified URLs. Missing
draft evidence is labelled as not checked; actual lookup gaps remain visible.
Indexed property engagements do not become a current-stage or caller-role claim.

The inventory-selected Zendesk owner now explicitly keeps matched customer/property
links and the current process/exact header stage on known-property STOP/no-reply
tickets, including its actual check time and palette namespace. This fixes the
ticket-only recipe omission without a Router business-rule overlay, customer
reply, contact-suppression action or old-work regeneration. Active/canonical
rules, index, recipe and inventory hashes are saved locally. The existing OpsHub
palette supplies stage colors from that verified namespace, including separate
Sent/Estimated badges. Synthetic tests cover no-reply drafts in both themes.
These are isolated transport/rendering and source checks, not a live or fresh-model
stage-retrieval acceptance claim. No live tab/chat, customer/ticket record, service
restart or publication is part of this maintenance. Python endpoint activation
requires a separately approved idle Router restart; GitHub sync remains at 7 p.m.

Operator correction: once a case shows a full street address, the OpsHub person
and property links should be resolved from it — not left as "link not verified."
The earlier panel stopped at the retained label, and my previous note wrongly
attributed the gap to an OpsHub role denial; that was a probe of the wrong tool
surface. The app's own OpsHub connector resolves both real addresses and the
requester, so the review is corrected here.

`opshub_links.py` adds a bounded, read-only resolver: an exact address match
creates the property link, the ticket requester's Zendesk `external_id` (its
OpsHub customer UUID) creates the customer link, engagement types supply a
conservative transaction side only when all agree, and contact search is the
fallback. Ambiguous, unmatched or incomplete inputs return an explicit blocker
instead of a guessed link. It never sends, posts, merges, notes, edits records or
calls a model. A new `/api/opshub-links` endpoint binds the requester server-side
so the customer link can never attach to an unrelated address contact.

`conversation-view.js` now keeps a known name/address visible without a URL,
extracts retained record text from older/stopped drafts, upgrades a known case in
place once links resolve, and caches the result per case for the session. Links
carry `target=_blank`/`rel=noopener noreferrer`, labels stay inert text, and a
re-render never re-hits the connector or flickers back to "not verified."
`index.html` calls the upgrade after the panel renders; tests cover matched,
unmatched, ambiguous, incomplete, changed-case and HTML-injection inputs, both
themes and narrow widths, and confirm the copy boxes and unsent text are
untouched and no model/record action is taken.

The registry-selected Zendesk `FAST-INDEX.md` no longer reads as an
appendix-only-research ban for this step: resolving a known case address and its
requester to OpsHub links is case verification, done once and cached. The active
source, canonical copy and provenance hash are reconciled. Existing agent-skills
and Zendesk working trees were left intact; unrelated edits preserved.

Validation: `scripts/test_opshub_links.py` (7 focused resolver tests),
`test_ticket_record_context.mjs`, `test_supporting_details.mjs`,
`test_submission.mjs`, 84 focused Python tests, 17 routing / nine fast-path
regressions, both skill validators, publication guard, and whitespace checks on
all three repositories pass. The running service is not restarted by this local
save. **Activation follow-up:** Sam explicitly approved the idle restart.
Immediately before stopping, running ticket chats and running/queued history runs
were both zero, and the composer/answer box held no unsent text or open editors.
Only the exact port-4178 service was replaced (PID 68458 -> 61393) with the same
executable, arguments, environment and log destination; the old process exited
cleanly. The three served static assets already matched disk, so only the new
Python endpoint needed the restart. Verified live: POST /api/opshub-links returns
200 and resolved the original cases' customer/property links and transaction side.
Customer identities, addresses and ticket identifiers are excluded from this
publication copy. A bad Origin is rejected 403, a missing address 400, and an
unmatched address returns not_matched without a fabricated property link.
Original drafts retained their prior bindings and text; nothing was sent or posted.
The operator tab was refreshed to load the current client; startup normalized a
few runtime state files (same 8,772-file inventory) with drafts preserved.
Publication remains with the 7 p.m. America/New_York sync.

# Read OpsHub walkthrough schedules before asking — November 30, 2026

Corrected the registered Notes source, not a Router business-rule overlay. The
new scheduling-detail requirement asked for missing facts before its optional,
post-only OpsHub read, and its tool allowlist/project fast paths omitted that
read. The owning skill now requires retained same-call evidence or one bounded
read of the matched OpsHub assessment visit before asking for an IWT date,
window or necessary zone, including drafts with scoped caller/property context.
Explicit no-new-lookups, ambiguous identity/visits and access failures preserve
focused questions and concrete blockers. It never books/rebooks or infers post
authority. Canceled/replaced visits, unrelated callers and operator-local time
zones cannot silently supply the slot.

The active skill, CORE and project adapter match their agent-skills canonical
copies; the test-only validator/fixtures and six inventory hashes are reconciled.
The source-derived wording bundle's fingerprint was regenerated without changing
its saved wording. Source/loading tests verify Router selects this exact owner
and invalidates changed context without a maintenance model turn or live replay.
No application backend change, service restart, customer conversation mutation
or working-browser operation was needed. Existing saved questions were not
answered, rerun or marked handled by this maintenance.

Validation: 244 focused isolated Router tests, 28 offline validator regressions,
21 synthetic scheduling expected-output/trace samples, both entrypoint validators,
actual submission handlers, 17 routing/nine fast-path cases and owner/mirror/hash
checks pass. Expected samples are not fresh-model or live-action acceptance.
The broad isolated suite ran 1,377 tests with one skip and the pre-existing
unrelated Escalations runtime-topics evidence-fingerprint failure in
`test_request_macro_sources`; that source/reference was not changed.
Saved locally on the existing branches; publication checks, commits, pushes and
main integration remain with the scheduled 7 p.m. America/New_York sync.

# Known-address recovery and older saved-draft context — November 30, 2026

Known names/addresses now remain visible as inert text when an OpsHub URL is
missing or invalid. Older internal-note output without the new context labels
can supply its exact retained person/address text; the display does not read
customer-reply prose or invent a verified identity/link. This covers preserved
older/stopped drafts without changing their copy boxes, recovery controls,
merge warning, original requests, unsent work or outcomes.

Wording revisions can retain an earlier supplied link only from the same saved
inbound version and exact matching person/property labels. Missing/conflicting
bindings and changed cases do not inherit links; prior stage/check fields are
not promoted to a fresh verification. Rendering performs no model, record lookup,
continuation, send/post, merge or saved-history mutation.

The owning Zendesk AGENTS and follow-up cards now require the narrow missing
address/property and requester/customer identity checks on record-grounded
work. This is required case verification, not optional appendix decoration.
Draft-only bans writes, not needed reads; explicit no-new-lookups and genuine
access/identity blockers remain. Verified links and original check evidence
carry through wording edits without repeating sufficient retrieval. Four active/
canonical owners and inventory hashes match on the existing agent-skills branch.

Validation: 165 isolated focused tests, both skill validators, submission checks,
17 routing/nine fast paths and four isolated headless browser suites pass. The
fixtures cover unlabelled older/stopped notes, known text without URLs, safe/inert
links, same-inbound link retention, changed/ambiguous cases, fresh-stage exclusion,
copy/composer preservation, themes and responsive layout. The full isolated
suite ran 1,364 tests with one skip and the previously documented unrelated
Escalations runtime-topics evidence-fingerprint failure. Source/contract checks
verify loading and revision tracking, not generated-model or live acceptance.
Indexed-file publication/whitespace checks pass; final publication review remains
with the scheduled evening sync. No commit, push or main integration.

A scoped read-only attempt to fill missing links on the operator-selected older
case could not verify property/customer links through the available OpsHub
lookup connector: its property-address tool denied the current Support-role
access. No URL was fabricated, no stopped request was retried, no draft was
rewritten and no external record action was taken. Actual case details remain
private, outside source/fixtures. No service restart or working-browser refresh
was performed during this follow-up; client changes await a safe page refresh.

# OpsHub identity links and stage-grounded replies — November 30, 2026

Saved the operator-authorized exact-ticket reply/internal-note correction first
through the existing version-bound local draft-save endpoint, before source or UI
changes. The correction was read back against its original ticket/request/version;
no customer reply, internal note, assignment, status change or escalation was sent
or posted. Case details remain in private runtime history, not repository fixtures.
No maintenance prompt was submitted to a production workflow composer.

Ticket drafts now promote retained labeled person/full-address OpsHub links,
transaction side, stage and check/evidence context into an always-visible panel.
The shared display uses strict OpsHub URL paths, inert labels, new-tab links and
existing brand/theme tokens; it performs no new record read, generation or action.
Missing historical context stays unavailable, never inferred or backfilled. Known
record context precedes copy boxes; the compact empty-history hint follows them
so old drafts remain above the fold. Copy text and unsent work remain unchanged.

The inventory-selected Zendesk AGENTS, Fast Index, document-follow-up card,
stage-gate passage and acceptance scenarios now route appraisal/report intake
through seller/acquisition-versus-buyer/resale identification and current qualified
transaction evidence. Confirmed final-offer issuance is distinct from assessment
completion, Finalizing, bare status labels, email subjects and an open call task.
Business guidance remains in the owner, not a Router rule overlay. Active/canonical
copies and five inventory hashes match on their existing branches; fetched remote
main was inspected and earlier accepted local scheduling edits preserved.

Validation: 164 focused isolated Python tests, the 13-test updated source-contract
suite, source/mirror/hash verification, both skill validators, submission checks,
17 routing/nine fast paths, and four synthetic headless browser suites (record
context, supporting details, conversation history, inline draft saves) pass.
The full isolated suite ran 1,363 tests with one skip and the previously documented
unrelated Escalations runtime-topics evidence-fingerprint failure. Indexed-file
publication and both repository whitespace checks pass; untracked publication
review remains for the evening task. These checks use local authoritative packages,
not a clean hosted install or generated-model/live-action acceptance.

Saved locally in Router codex/work and agent-skills codex/zendesk-current-refresh.
No service restart or working-tab refresh; client changes load at the operator's
next safe refresh, and the source revision is checked on subsequent requests.
No commit, push or main integration; GitHub publication remains with the existing
7 p.m. America/New_York synchronization task.

# Ticket escalation reply entry and answer discovery — November 25, 2026

Structured pending questions now retain an optional typed-answer disclosure;
the field starts blank instead of exposing generated answer scripts. Known
choices and required value/name fields keep their existing validation. A custom
clarification uses the same original caller/workflow, stale-view and duplicate
guards, without asserting identity or a send/post receipt. Refused continuations
cannot leave an old generated answer in that custom field.

A compact Answer question shortcut brings a reading-area questionnaire into
view without submitting it. Ordinary escalation status cards offer Add
escalation details, focusing the existing saved message box. That box now names
the escalation context rather than suggesting a new unrelated request. Optional
typed answers have separate local draft slots, bound to the exact saved request,
version, question and caller; they survive Zendesk/escalation tab navigation but
cannot migrate to a changed question or request version. Main ticket/escalation
composers remain independent. The controls reuse existing Opendoor typography,
colors and compact toolbar styling.

Explicit alternative clauses with qualifiers now render as scoped answer
buttons, including a second full auxiliary clause. Quotes, reported text and
unknown facts retain their existing protections. An independently pending
question remains answerable even when earlier Slack/note receipts are complete;
those receipts never create another posting control. Existing automatic
customer-draft handoffs and draft-only Zendesk return paths are preserved.

Validation: new isolated reply-entry regression; shared parser/submission checks;
composer, listed/prose/numbered choices, name fields, pending outcomes, dock,
runtime-refresh, automatic escalation drafts, ticket round-trip, saved completion,
posting recovery and adaptive-layout browser fixtures; all 17 routing and nine
fast-path cases; whitespace checks. The 1,349-test isolated Python suite has two
unrelated source-fingerprint freshness failures in saved Notes wording and
Escalations runtime-topic evidence (one skip). Their owning sources/bundles were
not changed here. Browser tests use cached Playwright with private synthetic
servers, not working Chrome, real records or live connectors.

Saved locally in the canonical workspace on codex/work after fetching the
repository references and preserving accepted newer local changes. No live
conversation, ticket, service or browser tab was operated. Client-only changes
load on the operator's next safe refresh; no service restart is needed. GitHub
publication remains with the existing 7 p.m. synchronization.

# Guided missing-fact replies and HQI submission receipts - November 25, 2026

The shared pending-question controls now recover mixed labeled missing-fact
lists, including prompts introduced by an operator-facing request without a
question mark. Independent fields stay independent. Explicit alternatives and
contrasting source values become buttons; genuinely unknown facts use labeled
text entry. Custom alternatives require their actual value. One explicit submit
retains the selected Notes caller, retained task or Escalation and existing
stale/duplicate guards. The original response remains collapsed, while its real
posting outcome and non-question blocker stay visible above the controls.

The runtime now observes successful local OpsHub StartTriageProcess responses
separately from note receipts. The display adds an independent HQI ticket filed
checkmark and Open ticket link; it does not infer a create from note wording,
search results, a task read, a dry run or a screenshot. Receipts survive a later
note-only continuation of the same original call, and are kept in the saved-call
recovery context. No report is submitted by viewing the confirmation, selecting
fields or refreshing history. Older runs without captured evidence remain
unconfirmed; no live backfill, refile, customer-chat repair or service restart
was performed. Backend receipt capture needs an explicitly approved idle restart.

Activation follow-up: Sam approved the idle restart. Immediately before stopping
the exact port-4178 service, saved requests, ticket/Notes/Escalation/task lanes,
note edits, action submissions and request connections were all zero. The new
instance uses the same executable, arguments, environment, workspace and log
destination. Health and served HTML/history assets match the saved update. All
8,771 checked non-log runtime files are unchanged, with none added or removed.
No browser reload, model/workflow turn, ticket submission, note post or historical
receipt backfill was performed. Backend receipt capture is active for new runs;
the operator can refresh safely after preserving unsent input to load the UI.

The existing note/brand styling is reused. The source-derived wording entries
are unchanged; only their verified current-owner fingerprint was refreshed after
a concurrent accepted source update. All work is saved locally for the scheduled
evening GitHub synchronization, not committed or pushed in this maintenance turn.

Validation: nine receipt/event/thread-isolation tests and seven isolated browser
suites cover guided HQI input, prose/numbered choices, labeled/custom fields,
independent sidebar receipts, pending outcomes and display-only choices across
Notes, retained tasks and Escalations. Submission checks, 17 routing/nine fast
paths, source-wording freshness, indexed-publication and whitespace checks pass.
The full provider-free Python run completed 1,358 tests with the previously
documented unrelated Escalations runtime-topics evidence-hash failure and one
skip. New-file publication review remains for the evening sync. These fixtures
do not establish live submission, model performance or activation of the running
service; no customer record/conversation or live browser was operated.

# Source-owned HQI report and call note - November 25, 2026

The registry-selected XA Post Call Notes skill now supports an explicitly
requested HQI/Home Feedback report followed by the usual caller note. The
workflow's fields, MCP submission, report verification and partial-failure
recovery live in that skill's on-demand reference, not a Router business-rule
overlay or new agent. Ordinary notes and reported already-filed work retain
their existing paths. Confirmed reports are reused if only the note remains.

Active/canonical sources and ownership hashes are saved locally. Router's saved
wording bundle changes only its source fingerprint; all wording entries are
unchanged. Synthetic source/transport tests and twelve offline acceptance cases
do not establish model behavior, live permissions, submission success or speed.
No working browser, customer conversation, report/note or service was operated.
Publication remains queued for the existing evening synchronization.

Validation: 68 focused Router tests, 24 Notes validator tests, all 41 ordinary
and 12 HQI synthetic acceptance fixtures, both skill validators, submission,
17 routing/nine fast-path cases, source/wording/hash checks and both whitespace
checks pass. All 16 inventoried XA Notes file pairs match. The full isolated
1,349-test suite retains one already-documented unrelated Escalations
runtime-topics evidence-hash failure and one skip. The publication guard passed
for indexed files only; this is not full new-file publication review.

# Property-aware incomplete seller profiles — November 25, 2026

The registered shared account-merge owner now makes a bounded property-seller
check for an authorized seller/previous-owner task with confirmed missing name
or primary email and a property supplied or verified for that original request.
Sufficient reads are reused. Omitted optional fields do not trigger discovery;
otherwise resolved calls and ordinary drafts keep their existing fast paths.
Notes, its project adapter and Escalations defer to the same owner, not a Router
business-rule overlay. Distinct candidates produce a compact profile comparison
outside copy boxes before independent identity/keeping-contact questions.
Genuinely blank accounts, repeated UUIDs, no distinct candidate, private-relay
emails, co-sellers and unavailable property evidence retain separate outcomes.

The existing shared pending-question display already keeps this comparison
visible while collapsing the full original response. The expanded synthetic
browser regression verifies 12 combinations: two owner-supplied comparison
samples across Notes, retained merge tasks and Escalations, with/without an
existing note. Rendering and email selection do not submit, select identity,
change targets, alter the note or replay a completed action. No new merge UI,
production conversation turn, customer action, browser attachment or service
restart was required. All behavior instructions remain in their owning sources.

Active/canonical owner copies and five inventory hashes are saved locally on
the existing branches after fetching main. The saved Notes wording bundle's
full-source fingerprint was refreshed only after confirming all wording,
conditions and section hashes are unchanged. Publication remains with the
existing 7 p.m. America/New_York synchronization; no commit or push was made.

Validation: 12 source-owned comparison presentations, submission/independent
choice checks, 17 routing and nine fast-path cases, three skill validators,
contact planner and 16 staged merge-action fixtures pass. All 17 relevant
owner/canonical/inventory pairs and both repository whitespace checks agree.
The full isolated 1,345-test Python rerun has one unrelated existing failure
(and one skip): the runtime-topics section fingerprint in
`escalation-macro-evidence.json` remains stale from earlier topic changes.
That topic section and its evidence were not changed here. No semantic-model
evaluation, live lookup/merge, or production rollout test is claimed.

# Typed Slack mention correction — November 25, 2026

The inventory-selected Escalations owner now requires a pure local final-payload
preflight against verified recipient IDs/types/handles before native Slack
send/draft calls, including thread replies and coverage groups. Usergroups use
native subteam syntax, never person-style S IDs. The registered note-completion
helper preserves this distinction and refuses invalid group-draft preparation;
lossy search aliases do not establish a working group tag.

`scripts/test_slack_mentions.py` exercises the owning preflight with synthetic
messages; completion tests cover correct versus malformed group evidence.
The application adds no parallel business-rule map or global tool interceptor.
No live customer action, saved conversation, browser or service was operated.
Changes are saved locally for the existing evening synchronization.

Validation: 25 focused mention/completion checks, submission checks, 17 routing
and nine fast-path cases, all three owning-skill validators, source/mirror/hash
readback and both repository whitespace checks pass. The full 1,345-test Python
suite has two existing reference-freshness failures (one skip): the Notes saved
wording source digest and the escalation runtime-topics evidence digest from
earlier topic-source updates. Neither excerpt is changed by this mention
patch; those unrelated files remain untouched. No live send/render test or
semantic-model evaluation is claimed. Publication checks remain with evening sync.

# Saved escalation posting recovery and thread reading — November 25, 2026

Failed note-completion preflights retain their exact posting version and offer
Verify current state instead of stranding the next request in a stale-view loop.
Legacy saved preflight/stale errors get the same read-only recovery control,
bound to their original escalation. Stale post commands still cannot execute.
A subsequent explicitly requested post after a failed preflight uses checked
recovery with the original caller/property, not a blind direct retry. New
failures report a safe phase without exposing connector payloads. Unconfirmed
write attempts retain their durable journal and must be verified before retry.

Auto size releases unused writing space when View thread is opened, while long
unsent text still grows and manual sizes remain available. No-question status
cards no longer reserve a reply form. Status/links stay collapsed, meaningful
blockers remain above the note, and short windows keep compact action controls.
The thread toolbar scrolls horizontally instead of stacking several rows.
Opening, resizing and scrolling do not continue a workflow or post anything.

Validation: 208 focused isolated Python checks, submission guards, 17 routing/
nine fast-path cases, and eight browser fixtures pass. The new recovery fixture
covers legacy/current errors, one exact workflow-bound read-only verify, unsent
text, manual sizing and two themes/seven window sizes. Broader Python validation
ran 1,336 tests (one skipped) and flagged two unrelated stale source-reference
checks in saved wording/macro evidence; those owners and generated bundles were
not changed here. Changed Python sources parse and whitespace checks pass.

Saved locally in the canonical workspace on codex/work, reconciled against the
fetched November 24 nightly snapshot. Activation requires an authorized idle
service restart and the operator's safe page refresh; neither was performed.
No customer conversation was changed and no live Slack/note action was retried.
GitHub publication remains with the existing 7 p.m. synchronization.

Activation follow-up: Sam explicitly approved the idle restart. The final checks
confirmed zero running saved requests, ticket/Escalation/task/Notes lanes, note
edits, action submissions and request connections. Restarted only the verified
port-4178 service with identical executable, arguments, environment, workspace
and log destination. Replacement health/listener identity and the exact served
HTML/CSS match were verified. All 8,772 runtime files matched before/after, with
none added or removed. No browser refresh, model/workflow request, Slack send or
OpsHub post was initiated. The operator can safely refresh to load the client
fix; the original saved escalation now has read-only verification available.

# Automatic customer drafts after a confirmed escalation — November 24, 2026

Newly confirmed ticket-bound escalations now start the customer reply/internal
note draft automatically, without another Draft email update click. The server
uses the original saved ticket/context and verified Slack outcome, not the open
record or a note-only receipt. Prepared/unsent, uncertain and blocked escalations,
maintenance, read-only checks and history navigation do not trigger it. Confirmed
Slack delivery can draft while an independent OpsHub-note question remains open.

The separate Zendesk draft-only lane cannot resume the escalation action session.
Its attempt is claimed durably once per workflow before generation, including
failed, stopped and interrupted attempts. Newer saved ticket work blocks the
handoff, with a second context check inside the ticket execution lock after any
instruction wait. The draft and failure are retained on the original ticket;
background completion never navigates an unrelated record or overwrites its
unsent input. Existing copy-box edits and pending escalation questions keep their
surface; a clean, still-selected completed escalation can reveal the new reply.
The next-step card reviews an existing automatic result instead of redrafting.
An auxiliary draft error never erases the confirmed escalation outcome.

The registered Zendesk owner now distinguishes an unacknowledged customer question
from a duplicate holding reply: pending team/document research does not itself
justify no reply. A confirmed escalation gets a concise factual acknowledgment,
without a response-time/result promise or treating the handoff as resolution.
No-contact, spam/phishing and verified answered/already-acknowledged threads retain
their gates. This wording belongs to the owning project/skill, not a Router overlay;
canonical source mirrors and inventory hashes are reconciled locally.

Validation: 1,334 isolated Python tests pass (one skip), including 11 new
automatic-handoff checks; submission guards, 17 routing/nine fast-path cases,
five focused headless browser fixtures, both skill validators and all three
affected source/mirror/hash checks pass. Browser fixtures cover no-click drafting,
review without redrafting, mismatched targets, background/unsaved-editor
isolation, pending questions, blockers and reload without replay. Checks use
synthetic transports and configured local sources, not a live semantic-model run
or clean-hosted dependency claim. Whitespace checks pass in both repositories.

All changes are saved locally on the existing working branches. The service must
be restarted while idle with Sam's explicit permission, followed by a safe UI
refresh; no live service, browser, ticket or conversation was operated here.
Old-service destination help does not claim automatic drafting is active.
Publication remains with the existing 7 p.m. America/New_York synchronization.

Activation follow-up: Sam explicitly approved the idle restart. Verified zero
active requests, ticket/escalation/task/Notes lanes, note/action submissions and
request connections immediately before stopping only the original port-4178
service. The replacement retains its executable, arguments, environment,
workspace and log destination; health advertises automatic escalation drafting,
and the served page matches the saved source. No browser refresh, customer draft,
workflow replay or send/post was initiated for verification.

The preservation check compared 8,773 runtime files and flagged one changed file;
8,772 matched. Its transient comparison did not retain the changed filename, so
this is not a byte-for-byte unchanged-state receipt. Read-only follow-up found
ordinary browser polling, zero running saved requests/tickets, no workflow/send/
submission endpoint calls since restart, and a changing request-budget cache.
That supports routine polling as an explanation but does not identify the flagged
file conclusively. No saved-state repair or second restart was attempted.
The operator can safely refresh when ready to load the new client controls.

# Draggable bottom input and independent macros — November 24, 2026

Replaced Lower input / Expand input with a horizontal divider above the shared
composer. Drag up for more room or down for more reading space; Up/Down arrow
keys resize, Shift makes a larger adjustment, and Home/End select the safe
bounds. Double-clicking the divider or choosing Reset size restores Auto. A
completed custom height is browser-local; cancelled drags, lost capture, blur
and viewport changes do not save partial sizes. Smaller windows clamp the
display without overwriting the chosen height for a larger window.

The field stays at the bottom, with suggestions above it in a bounded,
independently scrollable tray. Auto reserves no blank suggestion strip; a
manual size keeps the space the operator chose while suggestions change. Text
grows as needed within the available room. In non-macro workflows, dragging
gives that room to the writing field. The closed photo control shares the
toolbar rather than consuming a separate row. Existing brand/theme tokens
govern the handle, focus and reset button in light and dark modes.

Size no longer gates macro matching, saved wording, insertion or undo. The old
compact preference migrates to Auto instead of leaving macros disabled. The
original textarea and unsent drafts stay mounted; caller/ticket/version,
pending-reply, busy, stale-selection and action-authorization guards remain.
Sizing itself makes no workflow, model, posting or sending request.

Validation: the isolated composer fixture covers dragging in both directions,
minimum/maximum bounds with usable macros, focus preservation, Tab/undo,
cancellation, blur, keyboard/reset, reload/migration, viewport clamping, two
themes and six sizes (including a split-window-sized 760 x 660 viewport and a
short 730 x 360 viewport). Existing macro UI/readability, saved wording,
composer draft, adaptive layout, Notes/task/Escalation dock, ticket dock,
ticket switching, reply rail/workspace, reply priority and visual hierarchy
fixtures pass. The ticket-switch fixture now reads the actual reply rail,
not its obsolete hidden inline summary; its geometry and unsent-text
assertions remain. Pure macro and submission guards, 17 routing/nine fast
paths, 1,323 isolated Python tests (one skip) and whitespace checks pass.
Browser tests use bundled Playwright via NODE_PATH and synthetic transports;
Python tests use the configured local authoritative source packages.

Saved locally on codex/work in the canonical Skill Router workspace. No working
browser, service or live conversation was operated or restarted. The UI loads
on the operator's next safe refresh. Publication validation, commit/push and
main integration remain with the scheduled 7 p.m. America/New_York sync.

# Explain unavailable merges visibly — November 24, 2026

Saved merge blockers now appear above both draft views as **Merge unavailable**,
including older no-merge explanations that say the related ticket is closed.
The card retains the source's actual reason and related link, labelled Saved
review rather than a fresh status check. It provides no merge/retry control and
does not inflate the actionable merge-review queue. Original drafts and saved
conversations remain unchanged; no customer workflow is resumed.

The owning Zendesk rules/recipe and desktop merge guidance explicitly distinguish
Closed from Solved, retain the exact eligibility reason and prohibit unapproved
workarounds. The application displays that guidance rather than duplicating it.
Synthetic discovery, notice/action/recovery and history UI checks pass. The broad
owning-package check is incomplete because the untouched Zendesk SKILL.md has a
stale inventory fingerprint despite agreeing active/canonical text; unrelated
content was preserved. See [discovery design](design/related-ticket-merge-discovery.md).

Saved locally on the existing branches for the scheduled 7 p.m. GitHub sync.
Static display changes load on the next safe refresh. No working tab refresh,
live ticket action, saved-chat repair or service restart was performed.

# Answered duplicates still need merge review — November 24, 2026

Corrected the owning Zendesk project/recipe, routing sources and desktop merge
skill: no further customer reply needed does not mean no consolidation needed.
A verified same-episode duplicate now receives an eligible merge recommendation
without requiring Sam to request it first. Explicit note-plus-solve choices and
concrete separation/eligibility reasons remain; actual merging still requires
exact-direction review and informed approval.

The shared display detector now surfaces answered-elsewhere references from old
internal-note drafts as neutral merge review, with the same sidebar filter/count
and attention handling. It preserves the note, rejects quoted/customer-reply
material and honors explicit keep-separate decisions, historical comparisons and
verified-complete pairs. It does not invent match evidence or direction.
See [related-ticket discovery](design/related-ticket-merge-discovery.md).

Saved locally on existing Router and agent-skills branches with canonical mirrors
and inventory hashes reconciled against fetched main. No live ticket, customer
conversation, working browser or service was changed. Static display changes load
on the next safe refresh; source changes follow normal authorized revision checks.
GitHub publication remains with the existing 7 p.m. synchronization.

Validation: the isolated Python suite passes (1,323 tests, one skipped), as do
17 routing/nine fast-path cases, submission/history, answered-reference discovery,
merge notice/action/recovery UI checks, both skill validators, all seven affected
source/mirror/hash checks, the source-derived operator guide and whitespace checks.
Browser checks use cached Playwright in isolated fixtures, not working Chrome.
No fresh semantic-model evaluation or live merge is claimed; publication checks
remain with the scheduled synchronization.

# Routine contact checks stay on OpsHub MCP — November 24, 2026

The registered Notes, Escalations and shared account-merge owners no longer
require complete secondary-contact lists or a background Customer Info/editor
audit on every authorized post. Routine checks reuse required OpsHub MCP caller
facts; a unique verified caller with no observed contact conflict stays MCP-only,
without browser skill/reference loads or connectivity checks. Optional omitted
fields stay unknown, not verified empty. A concrete duplicate/contact signal
still enters the owner's detection, identity/keeping-contact and verified-edit
gates, with supported MCP first and browser fallback only for a genuine issue
MCP cannot safely resolve. No Router-authored business-rule overlay was added.

Canonical and active sources are saved locally with inventory hashes and seven
synthetic review cases. New calls load the corrected sources; Notes' existing
revision mechanism also refreshes changed instructions on its next authorized
request. An already-retained Escalation follows its existing explicit source
recheck flow; saving files does not rewrite a running model's context. Maintenance
does not resume a saved call, replay an action, restart the service or operate
the user's browser. No live timing improvement is claimed.
GitHub publication remains with the scheduled 7 p.m. synchronization.

Validation: 1,312 isolated Python tests pass (one skip), including 216 focused
Notes/Escalations, source-ownership, project-parity and saved-wording checks.
Submission, 17/17 routing and 9/9 fast paths, three skill validators, deterministic
contact planner/runner safeguards, 41 stored Notes examples and 22 validator
tests pass. Seventeen affected package/source/hash checks and both repository
whitespace checks pass. Acceptance scenarios are review fixtures, not evidence
of semantic-model behavior or a measured live speedup. Publication validation
and GitHub integration remain with the evening task.

# Live activation and connector note-edit review gate — November 24, 2026

Sam approved an idle restart and one completion attempt for the original retained
correction. The exact service was restarted with unchanged launch settings;
all 8,765 checked local-state files matched and no state files were added.
The updated Lower input control was exercised in a separate, unfocused background
window and gave space back to the note without replacing the working composer.
The one authorized Router continuation reconciled the exact unchanged original
and reached its in-place edit transport, but its read-back still found that
original body. No replacement, deletion or second live attempt was made.

The actual configured git-distributed OpsHub connector has a policy gate:
`UpdateCustomerNote` returns `dry_run: true` with
`gate: UNREVIEWED_SOURCE_MUTATION`. Its source-extracted edit operation requires
the connector's human review before it can execute. This was established through
the exact running connector package's read-only gate function, not by changing
the catalog, review markers, classification, credentials or permissions. A
different connected OpsHub distribution does not erase Router's restriction and
must not be used to evade it. The live customer note remains unchanged.

Router's follow-up source correction recognizes this policy preview as
**Edit blocked · Connector review required**, with a proven not-submitted outcome,
instead of treating it as a missing receipt. Unknown results still stay uncertain.
Those latest reporting changes are saved locally and tested, but were not loaded
by another unapproved restart or customer-conversation repair. The underlying
operation must be reviewed/enabled by an authorized connector maintainer before
the original saved edit can be completed. Publication remains scheduled.

# Explicit note-edit recovery and lower-input control — November 24, 2026

An explicit retained command such as `well edit it` now reaches the frozen
correction transaction rather than a no-action maintenance response or another
source-planning pass. Newly supplied facts do not take this verbatim-reuse path.
An uncertain in-place edit gets one fresh read of its exact retained note and
customer. A matching corrected body settles success without a write; a matching
unchanged original body can authorize the currently requested in-place update.
Unavailable reads, third-party changes, wrong/ambiguous targets, running attempts,
cancellation, changed history and stale journal versions remain blocked. Original
uncertain requests remain audit history. No automatic retry, replacement note,
deletion or create fallback is added.

The optional **Lower input** control removes the reserved suggestion strip and
docks the smaller input below a larger note reader. **Expand input** restores the
existing layout and suggestions. The preference is browser-local; the input node,
unsent text and workflow/action bindings survive. Hidden suggestions are disabled
so they cannot capture Tab or insert invisible wording. Styling uses existing
theme/brand tokens; both themes and narrow windows retain usable controls.

New isolated coverage: `scripts/test_note_edit_recovery.py` and
`scripts/test_composer_layout.mjs`. The 135 focused Python checks and full 1,320-test
suite pass (one skip), using configured local source packages. Submission guards,
actual-page layout/draft/continuity/outcome fixtures, deterministic post transport,
17 routing/nine fast paths, indexed-file publication guard and whitespace checks
also pass. Browser fixtures use a separate synthetic headless process.

Saved locally on `codex/work`, awaiting scheduled publication. No running service
or working browser was changed for this save. The authorized read-only note check
found the earlier body, not the corrected version; no live edit has been retried.
The recovery needs a separately approved idle restart before live completion
through the originally selected Router conversation and exact note receipt.

# Note edits show their own OpsHub outcome — November 24, 2026

The latest note correction now owns the header, sidebar status and visible
outcome above the copyable note. A corrected draft is explicitly not an OpsHub
save. An incomplete edit no longer borrows the earlier version's green posting
badge or displays contradictory Ready boilerplate. Earlier receipts remain in
the original history. Only the current verified correction can show **Edit saved
in OpsHub**; a mismatched earlier body receipt cannot confirm that correction.

The deterministic edit transport retains an allowlisted failure category rather
than raw connector diagnostics. A single read-back distinguishes the exact
unchanged original body from an unavailable or mismatched read. A proven
dry-run preview is labelled not submitted; uncertain edits remain protected by
the durable no-replay gate. There is no replacement, deletion, automatic retry,
new customer-chat turn or historical-record rewrite.

Synthetic coverage: `scripts/test_note_edit_outcomes.mjs`, the extended
`test_corrected_note_transport.mjs` and `test_note_confirmation.py`, plus existing
correction-deliverable, sidebar, pending-outcome, note-status and post-continuity
fixtures. The 96 focused Python checks, those browser/transport fixtures,
submission guards, history checks, 17 routing/nine fast paths, indexed-file
publication guard and whitespace checks pass with configured local dependencies.
The full isolated suite ran 1,312 tests: one unrelated saved-wording bundle/source
hash mismatch in `test_call_wording`, one skip; it is not claimed fully passing.
That catalog and its owning skill were not changed for this edit.

Saved locally on `codex/work`; publication awaits the scheduled sync. No running
service, working browser, live note or saved customer conversation was changed.
Backend activation requires an explicitly approved idle restart, followed by an
operator-safe refresh. The originally unconfirmed customer edit was not retried.

Activation follow-up: Sam approved the restart and confirmed ready after the
running call finished. Rechecked zero active requests, Notes/workflow lanes and
action submissions, then restarted only the verified port-4178 service with its
original launch settings and log destination. The replacement is healthy and
serves byte-matched current page, history model and theme assets. Of 8,764 checked
local files, one history file was rewritten on load; no state files were added,
and history has no new requests, updated request outcomes or new read-marker
timestamps since startup. No browser refresh or customer-action retry was run.

# Reply-driven disposition reassessment — November 24, 2026

A complete saved classification no longer prevents a suggestion for the latest
reply. Persisted `current_values` remain evidence; only explicit operator choices
in `current_fields` are protected. The registry-selected Zendesk owner decides
whether new information changes the applicable route. Both draft-time hints and
standalone suggestions accept supported replacement branches without writing the
ticket. The form reassesses a complete saved chain once per mounted draft, keeps
manual children and their parent branch, rejects late results after even an
equal-value manual selection, and submits only visible proposed changes to review.
Unchanged refreshes remain bounded; both unsent drafts and action gates survive.

Saved locally on existing branches with the owning rules, canonical distribution,
acceptance scenarios and provenance hashes reconciled. The full isolated Python
suite passes 1,308 tests (one skip); the dedicated synthetic form fixture, 84
focused server checks, submission guards, 17 routing/nine fast paths, syntax and
whitespace checks pass with locally configured skill sources and bundled
Playwright. The older full-page `test_ticket_submit.mjs` still times out at its
existing completion-message expectation (line 171), before disposition cases;
it is not claimed as passing. Its retained-chain expectation was updated for
the intentional reassessment behavior, independently covered by the focused fixture.

No live ticket/chat, working browser, persisted runtime state or running service
was changed. Backend activation requires an explicitly approved idle restart,
then an operator-safe page refresh. Publication awaits scheduled synchronization;
no commit, push or main integration was performed.

# Disposition suggestions track their owning guidance — November 23, 2026

Both finished suggestions and draft-time hints are now bound to the Zendesk
project's instruction revision. A rule-only correction invalidates the old
answer even when the ticket, form and drafts are unchanged. A source change
during generation rejects the result without saving or replaying it. Unchanged
sources retain the zero-model reuse path; live choices and submission validation
are unchanged. Business criteria remain in the registry-selected Zendesk owner.

The form distinguishes automatic suggestions from manual selections. Refresh
details detects changed guidance, discards only stale automatic advice and
allows one bounded fresh suggestion. On an unchanged ticket/form/requester,
manual fields, compatible parent branches, explicit action/status choices and
both unsent draft boxes survive. A late result cannot overwrite a newer form
generation, and an unresolved new answer cannot retain stale automatic values.
No new polling, customer-chat turn, draft generation, approval, send or post is
introduced by refreshing guidance.

Saved locally on `codex/work` after comparison with fetched main `9f3502e`,
preserving unrelated work. Validation: 98 focused server checks and the full
isolated Python suite pass (1,305 tests, one skipped), as do the dedicated
synthetic form-revision browser fixture, submission guards, 17 routing/nine
fast-path cases, syntax and whitespace checks. Browser checks reuse bundled
Playwright, not working Chrome. The older full-page `test_ticket_submit.mjs`
stops at its completion-message assertion before the disposition cases; that
test was left unchanged, and its failure is not claimed as a pass. An isolated
in-memory reconstruction of the pre-change form reproduces the same assertion
failure; no working source or live state was changed for that comparison.

The current live ticket, browser, saved chats and running service are untouched.
Backend activation still requires an explicitly approved idle service restart;
the operator can refresh their page afterward when unsent work is safe.
GitHub publication remains with the existing scheduled synchronization task.

Activation follow-up: Sam explicitly approved the idle restart. Waited for the
running request and its HTTP connection to finish, then verified zero active
requests, retained workflows, action-journal writes and request connections.
Restarted only the exact port-4178 service with its original executable,
arguments, environment, working directory and log destination. The healthy
replacement serves the byte-matched updated disposition form; all 8,748 checked
saved-state files are unchanged, with no files or request records added or
changed. No browser refresh, ticket regeneration or customer action was replayed.
The operator can refresh the page after preserving any unsaved edits.

# Merge consent and completed review cards — November 23, 2026

The merge approval checkbox appears only after the read-only preview succeeds
and is usable. Selecting tickets, loading or failing a preview, changing the
direction/note, and accepted or uncertain submissions do not show stale consent.
The preview and explicit confirmation requirements are unchanged.

Neutral related-ticket cards now match the same exact-pair completion receipt
as the sidebar. A completed merge retires its review card after reopening or
rerendering, whether the receipt arrives before or after the card. Unrelated and
partially completed candidate sets remain reviewable; a receipt, not prose or a
ticket status alone, determines completion. No workflow or external action is
replayed to repair this presentation.

Synthetic merge action, discovery, recovery, notice and follow-up browser checks
pass with bundled Playwright. Sources are saved locally on `codex/work`, preserving
unrelated changes; GitHub publication awaits the scheduled sync. These are
static UI changes: an existing tab needs a refresh when safe. No operational
service restart, working-browser refresh or live customer action was performed.

The full isolated Python rerun passes (1,296 tests, one skipped), as do submission,
history, 17 routing/nine fast-path cases and syntax/whitespace checks. The initial
full run had one ticket-follow-up status assertion failure; it passed both alone
and on the unchanged full rerun. No unrelated backend/test change was made to
suppress it. The indexed-file publication guard passes; newly edited untracked
fixtures were separately checked as synthetic. Tests use configured local sources
and bundled browser dependencies, not live customer records.

# Zendesk corrections during local instruction updates (December 16, 2026)

For a bound correction or its draft-only recovery, finish ticket access and
form reads before selecting the isolated draft session. A newly reconciled
revision can be selected before submission; discard stale form evidence and
keep the final revision guard. Never retry a submitted turn or resume an
action session. Changed ticket versions invalidate the original correction.

Matching active and canonical OpsHub lookup Markdown can serve these draft
reads while distribution hashes catch up. This is not save evidence. After
the draft checkpoint, allow up to 16 seconds of cancellable waits for Zendesk
inventory updates before strict source review. Do not repair hashes or replay
planning/writes. Preserve the draft and the separate blocker if verification
still fails. History refresh follows linked direct-save receipts only on an
idle, unchanged view of the same draft; unsaved work takes priority.

# Draft edits survive stale source-save bookkeeping — November 23, 2026

The selected Zendesk draft's draft-first correction check now distinguishes
source ownership/content conflicts from stale distribution hashes. When active
and canonical text agree, a stale inventory hash alone no longer prevents the
local wording revision. The check returns no reusable-save evidence and changes
no source or metadata. Unknown/duplicate owners, unsafe or conflicting copies,
and unverifiable local-only guidance still fail closed. The subsequent reusable
save keeps its strict hash checks and reports its blocker separately from the
corrected, retained customer reply/internal note. No automatic hash repair,
operational-session replay, extra draft generation or new workflow rule is added.

Synthetic regressions reproduce the stale adapter hash before the fix and verify
one isolated revision, streamed/checkpointed drafts, retained action sessions,
blocked source planning/writes and unchanged active/canonical/inventory files.
The full-page fixture verifies that the corrected copy boxes survive the same
stale-hash save outcome. Changes are saved locally on `codex/work`, compared with
fetched main while preserving unrelated work. The Zendesk source package already
matches its canonical copy and inventory; it was not edited. No production
ticket/chat, working browser or service was touched. Backend activation requires
an explicitly approved idle restart; publication awaits the scheduled sync.

Validation: the 1,295-test isolated Python suite (one skip), the additional
local-only hash guard, three headless draft/save fixtures, submission checks,
17 routing/nine fast-path cases, indexed-file publication guard and whitespace
checks pass with the configured local packages. This is synthetic verification,
not a live customer run or a clean-hosted dependency claim.

Activation follow-up: Sam approved the idle restart. A request connection in the
first final safety check prevented any stop; the later preflight verified zero
active requests, workflow/Notes lanes, action submissions and request connections.
Restarted only the exact port-4178 service with identical launch settings,
environment, workspace and log destination. Replacement health and served-page
checks pass; all 8,734 checked saved files are unchanged. The local backend fix
is active. No ticket request, customer action or working-browser refresh was
replayed; GitHub publication remains with the scheduled synchronization.

# Review escalation destinations and draft the customer email — November 23, 2026

The ticket Escalate button now opens a local destination/action review instead
of starting work immediately. Operators can use ticket/KB-guided routing, choose
a channel read from the inventory-verified Escalations directory, or enter a
channel/team/person. Opening, canceling and loading the directory start no model
or customer action. The retained ticket, context revision, selected view and
unsent composer must still match before continuing. Draft-only remains the
ticket default and is explicit in the submitted request; choosing a destination
alone does not turn a draft into a send. Unavailable directory verification
exposes no stale channel list. The owning workflow still verifies every route,
intake type and action gate; Router does not maintain a second routing table.

The Escalations runtime and local maintainer now distinguish closed-sale document,
paperwork/photo and basic-information retrieval from active acquisition closing
tasks. The governing Executive Experience guide was read alongside relevant XA
announcements, preserving the newer CNML exception. Uncovered or conflicting
destinations use the shared KB skill rather than an HSA default. Active source,
canonical distribution and inventory hashes agree; existing topic-only macros
remain valid, with their reviewed source-section fingerprint refreshed.

After a related escalation, a clear “Draft email update” next-step card replaces
the action previously mixed into the workflow tabs. It explains which ticket is
being updated, uses confirmed delivery status without inferring a send from a
note receipt, and states that nothing is sent automatically. Required questions
remain primary. The same version-bound, draft-only return path preserves unsent
ticket and escalation composers, protects existing edits, rejects stale outcomes
and does not rerun an escalation. Its initial context read now also blocks
duplicate clicks. The card uses the existing brand/theme styling and fits narrow
windows; the separate workflow card is labelled as status, not a competing next
step.

Validation uses synthetic HTTP records, a fresh headless browser and the guarded
Python suite, never the working browser or production app. No live case was
replayed and no service was restarted. Sources are saved locally on existing
working branches; publication awaits the scheduled synchronization.

Final checks: 1,292 isolated Python tests (one skip), 17 routing and nine fast-path
cases, submission/macros and five focused headless UI suites pass. Light/dark
and narrow-window destination/email controls were exercised; duplicate-click,
stale-binding, failed-directory and preserved-composer checks pass. Both skill
copies validate, owner/mirror hashes agree and whitespace checks pass. The
publication guard covers indexed files only; new fixtures were separately
reviewed as synthetic. These checks do not measure live model routing accuracy.

# Startup/refresh status and history reads — November 23, 2026

The open ticket's status is checked ahead of the saved-ticket backlog. Sidebar
rendering reuses its already-built rows for that refresh instead of rebuilding
the entire history just to collect ticket IDs. Solved tickets show a neutral
saved-reply check while form/delivery receipt evidence is loading; missing or
uncertain sends remain distinct after the check, and no loading state establishes
completion or authorizes a resend.

History polls carry an opaque local-state revision. Unchanged polls skip transcript
recovery, transfer and repaint, while read receipts return only acknowledgment
instead of every saved conversation. Changes to run, display or ticket-draft
storage invalidate the revision. Fresh reloads still read the full local history.

An independently reconciled instruction-file update no longer becomes a failed
future-use save on an explicitly draft-only successful request. Both new and historical
warnings require current registered owner/canonical/inventory verification before
display projection changes. Requested correction saves, unknown owners,
unreconciled files and failed requests keep their warnings. Historical records and
receipts are not rewritten, and no workflow is rerun to repair presentation.

Synthetic coverage: `test_history_refresh.py`, source-catalog tests,
`test_startup_refresh.mjs`, sent-reply recovery, source-save outcomes, history-read
and ticket-status tests. The 803-request browser fixture verifies selected-ticket
priority with held background reads, neutral deferred-receipt loading, verified
completion, zero history builds on unchanged polling and retained unsent text.
The isolated Python suite passes 1,290 tests (one skip); submission, routing/fast
paths and whitespace checks pass. Configured local owning packages are required;
this is not a clean-hosted or live-speed measurement.

Saved locally on the existing `codex/work` branch after checking fetched main and
preserving unrelated accepted work. No live ticket/chat, customer send, working
browser refresh or service restart was performed. Backend activation requires an
explicitly approved idle restart. Commit/push/main integration remain deferred
to the scheduled synchronization task.

Activation follow-up: Sam approved the idle restart. Waited for one running
draft to finish, then verified zero active requests, ticket/workflow/Notes lanes,
action submissions and open request connections. Restarted only the verified
port-4178 service with identical executable, arguments, environment, working
directory and log destination. The replacement is healthy and serves the saved
page; all 39 checked saved-state files are unchanged, with none added or removed.
No browser refresh or customer action was replayed. The operator can load the
client changes with a normal refresh after saving any unsent work.

# Closing-thanks disposition and unknown-role contact fallback — November 23, 2026

The Zendesk owner's Disposition selection guidance now governs both draft-time
hints and standalone suggestions. Unknown sender categories use the supplied live
General/Misc/Other contact rather than leaving Point of Contact blank. A supported
contact survives an uncertain dependent category. Sam clarified that the live
General/Misc/Other → Spam/Junk pair applies to closing thanks only after our
verified prior answer, with no new question or unresolved request. Isolated thanks,
thanks plus another ask and unresolved threads do not qualify. Existing choices and live field/value validation
remain unchanged. Router's suggestion prompt defers business selection to that
owner instead of requiring an all-or-nothing two-field chain.

Source ownership, canonical mirrors and inventory hashes agree locally. Synthetic
coverage checks both transport paths, contact-only form fill, unresolved-child
visibility, the supported closing-thanks pair, no automatic submission and source
revision/reachability. No live ticket/chat, working browser or model replay was
used. Sam authorized an idle service restart after this clarification; activation
is recorded below when verified. GitHub publication remains scheduled.

Activation verified after Sam's explicit permission: the exact idle service was
restarted with its original executable, arguments, environment and working
directory. The replacement health check passed, and all 39 checked saved-state
files retained identical hashes. No browser refresh or customer action was replayed.
The clarification passed 41 focused source/transport checks, the isolated full-page
submission fixture, submission guards, skill validation and whitespace checks.

# Bounded buyer drafts and smaller model inputs — November 23, 2026

Zendesk draft-only reply checks and wording edits now explicitly use medium
reasoning instead of inheriting a global high default, on both new and retained
threads. Ordinary action-capable entries, reusable corrections, other workflows,
the selected model and four-minute deadline are unchanged. Exact local edits and
fresh evidence-bound reuse still use no model.

Live disposition evidence uses compact value/label pairs instead of repeating
option-object keys and UI-only flags. Every live choice, full label, condition,
current selection and contact/dependent-field mapping is retained. The fallback
suggestion uses the same packet; original schemas and submission validation are
unchanged. Offline reserialization of the retained 211-option catalog reduced it
from 27,428 to 23,631 characters (13.8%); this is not measured token billing or a
live completion-time improvement.

The owning Zendesk buyer card is self-contained for ordinary interest/first-offer
inquiries. It avoids unrelated playbook/wording reads, extra private-property
lookups and repeated downloads when sufficient public evidence is already read.
A registered standard-library reader supplies one bounded unauthenticated public
listing read without dependency installation or raw script payloads. Exact-home,
eligibility/current-policy, access, privacy and action gates remain; special asks
still route to their required sources. Active/canonical sources and hashes agree.

Saved locally on the existing Router and agent-skills branches after fetching
their main refs and preserving unrelated work. Focused isolated tests, submission,
routing/fast paths, skill validation and whitespace checks pass. The full isolated
suite passes (1,281 tests, one skip); the final 71 focused checks also pass.
These use the configured local owning packages. No live ticket, customer conversation, model
benchmark, browser refresh or service restart was performed. App changes require
an explicitly approved idle restart; GitHub publication awaits scheduled sync.

Activation follow-up: Sam approved the restart. The final checks confirmed no
active requests, workflows, Notes preparation, action submissions or open request
connections. Restarted only the verified port-4178 service with identical command,
environment, working directory and log destination. The healthy replacement serves
the saved page; all 8,734 non-log saved files are unchanged, with none added or
removed. Source hashes stayed unchanged. Backend efficiency changes are active.
No browser refresh, ticket rerun, customer action or GitHub publication occurred;
live speed/token savings remain unmeasured.

# Access Requests SMS uses the existing verified route — November 23, 2026

Fixed the form-only blocker that disabled SMS sending on an otherwise verified
Access Requests conversation. Support and Access Requests now share the existing
Opendoor SMS route without changing the reply draft, destination, ticket form or
disposition options. Unsupported forms get an accurate form-specific blocker.

The one-use send rule matches the exact reviewed form instead of always matching
Support. A form change after approval still invalidates it before any write.
Identity, SMS fields, requester message/STOP, review, duplicate/uncertain-send,
cleanup and handoff checks remain mandatory. Synthetic coverage exercises both
forms through real transport classes with fake HTTP, including separate SMS
service identity, unchanged message/form and wrong-form recovery rejection.

Validation passed: 104 focused SMS/submission/operator checks, both isolated
browser fixtures, full isolated Python suite (1,272 tests, one skip), submission
handler, 17 routing and nine fast-path cases, and whitespace checks. These use
local authoritative packages and synthetic HTTP, not live-send verification.

Saved locally on existing `codex/work`, reconciled against fetched `origin/main`
while preserving accepted local receipt changes. No live draft/customer record,
message, account rule, working browser or service was changed. Activation needs
explicit permission for an idle restart and safe operator refresh; publication
remains with the scheduled synchronization task. See `design/zendesk-sms.md`.

Activation follow-up: Sam explicitly approved the idle restart. Verified zero
active requests, workflows, Notes lanes, action submissions and request
connections, then restarted only the exact port-4178 service with the same
launch settings and log destination. The replacement is healthy; all 8,734
checked non-log saved-state files are unchanged, with none added or removed.
No browser refresh, customer action, draft edit or send was performed. Backend
activation is complete; preserve unsaved edits before a normal operator refresh
and review/send of the existing draft. GitHub publication remains scheduled.

# Collection-read, failed-retry and ticket-view isolation — November 23, 2026

The first bounded-reader change was insufficient: it still allowed an entire
recipe collection to be read through successive small packets. The owning
reader now rejects `Per-type recipes` and `Fast recipe index` unless a specific
entry is selected. Generic policy cards link to one focused authoritative
`Policy and product questions` section, not the whole collection. Named entries
still retain their governing preambles and nested exceptions; individual required
sections still support revision-bound continuation. The four-minute timeout,
model, evidence requirements and action permissions remain unchanged.

Ticket rendering no longer selects another record. A late/background render
cannot replace the active ticket, and fallback history filters requests by exact
ticket instead of labelling every run as belonging to the current ticket. A
client-only preflight/HTTP failure is not a durable selected-chat anchor: retries
follow only its retained same-ticket parent with a server receipt/history record.
True cross-ticket lineage still fails before changing Working state or consuming
unsent input. Existing saved customer conversations are not rewritten/relinked.
An explicit draft-again command on that exact failed draft re-enters its original
draft-only preflight with fresh server-held evidence, not an open-ended model or
browser continuation. Startup restoration selects its saved target before the
asynchronous read; rendering itself never chooses a ticket.

Current-message reads share in-flight preflight reads and honor a reported quota
cooldown across ticket changes and forced refreshes. Focus bursts reuse recent
reads while scheduled ticks retain their 15-second freshness. Inbox comment-batch rate limits also pause remaining
batches and new/manual discovery until the reported retry time. These are
read-only refresh controls, not background workflow retries or a quota bypass.

Synthetic coverage: `scripts/test_ticket_failure_isolation.mjs`, executable-reader
collection/policy-route tests, and the reply-quota branch in the inbox-sync suite.
These test the actual page/helper and rejection, preserved-input, exact-history,
durable-parent, cooldown and recovery behavior. No production conversation,
customer action, model retry, browser refresh or service restart was used.
The UI fixes require a safe client refresh after preserving unsent text. Source
and active/canonical inventory updates are saved locally for the scheduled sync;
live end-to-end latency is not asserted by synthetic tests.

Validation: the full isolated Python suite passes (1,272 tests, one skip), plus
final focused source/continuity/parity checks, submission, routing/fast paths,
inbox-sync quota tests and isolated page coverage for retry/render/history,
navigation, live-message freshness/recovery, old drafts, inbox updates, retained
conversations and task handoffs. Source hashes, skill validation and whitespace
checks pass. These checks use the configured local owning packages.

# Bounded owning-source reads, not a longer timeout — November 23, 2026

The proposed longer-timeout mitigation was rejected and removed. Zendesk retains
its original four-minute helper limit, model settings and action permissions.
The underlying reference-loading path is corrected in the owning agent-skills
sources: the Zendesk entry uses exact-tool discovery and a read-only source
reader with one combined output budget, rather than concatenating independently
bounded chunks that can still overflow the execution output. Exact named recipe
entries retain their governing preamble and nested exceptions without unrelated
sibling recipes. Missing/ambiguous sections and changed continuation revisions
fail closed; every required continuation still has to be read.

The shared KB owner now maps saved topic references directly. Read-only retrieval
does not load the company-maintenance procedure or audit unrelated workflows just
to discover whether a topic reference exists. Governing-source/announcement
freshness, conflict handling, current exceptions and uncertain-answer boundaries
remain unchanged. These are owning-source changes, not a Router business overlay.

A failed draft displays its full error/tool observation once in the current
request. The message footer uses a compact outcome, suppressing the redundant
workspace banner and generic undrafted-reply notice. A first failure says no
saved draft is available; an older saved pair remains preserved and is never
misrepresented as a draft for a newer customer message. Read-only reopening
restores the same display without changing history or consuming unsent text.

Synthetic coverage: `scripts/test_ticket_timeout.mjs` exercises the real page,
both empty/prior-draft cases, tool errors, reload, explicit recovery, preserved
input and narrow layout. `scripts/test_ticket_chats.py` verifies the original
budget on new/retained/standalone entries and no retry after a timeout.
`scripts/test_playbook_reader.py` executes the owning reader against synthetic
and installed text, proving exact reconstruction, combined character/line bounds,
named-entry scope, stale-source rejection, CLI outcomes and code/mirror hashes. These
tests use local owning packages, temporary state and an isolated headless browser;
they do not establish future live completion or repair a browser tool failure.

The original display changes passed isolated tests; the source-read correction
also passes focused ownership, revision, parity and executable-reader tests.
Final validation: 1,262 isolated Python tests (one skip), final focused checks,
submission, 17/17 routing, 9/9 fast paths, timeout/existing-draft page fixtures,
both skill validators, copy/hash checks and whitespace checks pass.
These checks are not a measured live model-latency or customer-completion claim.
Publication validation remains with the scheduled sync.

Saved locally on `codex/work` after reconciling fetched `origin/main` (`9f3502e`)
and preserving unrelated work. Publication remains with the existing nightly
sync. The owning active sources, canonical mirrors and inventory are saved
locally in agent-skills after comparison with fetched main (`e1f1535`), with
unrelated work preserved. New native ticket sessions read the current project
sources; saved timeouts are not automatically resumed. The optional client
display fix still needs a safe refresh. No restart, live prompt or ticket retry
was performed.

# Handled conversations retain independent note verification — November 23, 2026

Done/Mark handled is an operator disposition, not an external posting outcome.
Opening that saved Notes or Escalations conversation now checks its frozen
original note through the shared read-only status endpoint, including when the
selected turn precedes its local Done entry. The `xa_handled_note_status`
capability protects clients connected to an older service. No model turn,
workflow continuation, operational write or browser connection is involved.

`handled_note_status.py` records a separate `note_observation` clock without
changing request versions, unread state, ordering, handled preferences or any
underlying Notes/Escalations owner. The sidebar and handled response independently
show a verified note, or **Posting not verified**; missing proof never means
definitely not posted. Existing note/Slack receipts and collapsed original
messages survive. Matching another conversation does not complete this one's
Slack, merge, identity question or source-correction work.

A different saved conversation can supply a candidate receipt only when it
retains the same complete note and caller, begins within fifteen minutes of the
original call and has no later correction or running work. A fresh exact CONTACT
read-back must confirm that receipt. An unpinned caller also requires a unique
current contact search followed by profile verification; another conversation
cannot choose the customer account. Address-only compatibility matching is
disabled for these observations. Multiple notes/targets, conflicting callers,
changed versions, reopened work and concurrent source/owner edits fail closed.
The interface labels cross-conversation evidence **Matching note verified ·
Another conversation**, with an explicit navigation control; it never navigates
or reposts automatically. No complete retained note means no inferred match.

Synthetic coverage: `scripts/test_handled_note_status.py`,
`scripts/test_handled_note_status.mjs`, and the extended actual-page
`scripts/test_note_status.mjs`. The latter covers both workflows, opening older
turns, preserved unsent input/Done state, separate versions, explicit related
navigation, unavailable reads and old-service gates. Tests use temporary state
and a separately launched headless fixture browser, never working Chrome.
Saved locally on `codex/work`, reconciled with fetched `origin/main` (`9f3502e`)
while preserving unrelated changes. Activation needs an explicitly approved idle
service restart and safe client refresh; none was performed for this change.
Publication remains with the scheduled 7 p.m. America/New_York synchronization.

# Escalations wait for their OpsHub connection — November 23, 2026

New and retained XA escalations now use the existing bounded OpsHub readiness
check before starting a model turn. This includes explicit retries, replies,
verification, rechecks, drafts and note-post continuations. The check reads only
the original thread's connector metadata; it does not invoke an OpsHub tool,
change the caller, retry a turn or repeat a completed action. Connection failures
stop before execution and preserve the saved request and receipts.

Synthetic coverage in `scripts/test_escalation_latency.py` verifies both entry
paths and retained actions; `scripts/test_app_server.py` covers delayed startup,
timeouts, cancellation, exact original input and a single subsequent turn.
Validation passed: 145 focused tests; the full isolated suite (1,219 tests, one
skip); submission checks; 17/17 routing and 9/9 fast paths; indexed-publication
guard and whitespace checks. These checks use the locally installed owning
packages and do not establish a clean hosted test environment.
Saved locally on `codex/work` after reconciling fetched repository history and
preserving existing work. GitHub publication remains with the scheduled 7 p.m.
sync. Activation still requires a separately approved idle service restart;
maintenance has not restarted Router, refreshed a working tab or run a customer
workflow.

Activation follow-up: Sam explicitly approved the service restart and refresh.
Confirmed zero active saved requests, workflows and action-journal entries, and
an empty composer. Restarted only the verified port-4178 service with identical
arguments, environment and workspace; health passed and all 11 checked saved
state files were unchanged. Refreshed the authorized Router tab and verified
history loaded with the original escalation still listed. No workflow prompt,
send, post, retry or conversation repair was submitted. The readiness fix is
active; the operator can reopen the original saved escalation to continue.

# Confirmed posts survive retired warm-call follow-ups — November 23, 2026

An older call in a reused warm Notes session no longer attempts to resume the
newer caller's native runtime. Explicit continuations resolve both saved session
and call handles. A retired caller receives an isolated durable lane and fresh
runtime scope, with its own bounded original history, caller/property evidence,
action receipts, posting limits and request deduplication. Opening history never
creates this lane or runs a workflow. Subsequent callers cannot reuse a recovery
runtime, and missing/conflicting/oversized history stays blocked.

The shared Notes display retains an earlier same-call posting receipt, original
copyable note and customer link when a later follow-up fails. The header and
sidebar distinguish the confirmed note from unfinished follow-up work; an earlier
post never confirms a revised draft or clears a separate blocker. Automatic note
status can recover the original intent/receipt after a response-less failure.
Verify outcome uses that bounded read-only path instead of reconnecting a warm
model session. Explicit draft-only turns, stale versions, unsent input, independent
questions, source/correction blockers and other callers remain protected.

Synthetic lifecycle/HTTP and full-page regressions are in
`scripts/test_saved_warm_call.py` and `scripts/test_saved_warm_call.mjs`, with
existing Notes status, concurrency, posting continuity, Resume, history and
submission coverage. No customer action was replayed to validate this change.

Validation passed: the full isolated Python run (1,216 tests, one skip), final
focused recovery checks (8), submission/history checks, 17/17 routing and 9/9
fast paths, five isolated full-page UI suites, indexed-publication guard and
whitespace checks. The publication guard covers indexed files only; untracked
local additions still need evening publication review.

Saved locally on `codex/work`, reconciled with fetched `origin/main` (`9f3502e`)
while preserving existing local work. Activation requires an explicitly approved
idle service restart and safe page refresh; neither was performed. GitHub
publication remains with the existing 7 p.m. America/New_York synchronization.

Activation follow-up: Sam explicitly approved the idle restart. All request,
ticket, Notes-lane, retained-workflow, correction and action-journal active counts
were zero immediately before signaling the exact port-4178 service. The
replacement uses the verified original executable, arguments, environment,
workspace and log destination. Runtime health and both served client assets match
the saved fix. All 8,729 checked non-log saved files are unchanged, with no added
files or new/updated request records. No customer/workflow prompt, note post,
conversation repair or browser reload was submitted. Backend activation is
complete; the operator can safely refresh after preserving unsent edits to load
the display change. GitHub publication remains pending the evening sync.

# Required supporting links hold the note when lookup fails — November 23, 2026

The existing Notes instruction already required links for completed work, but its
fallback explicitly allowed a note to post when the link could not be verified.
That fallback is now replaced in the registered owner and canonical distribution:
keep the draft and original posting intent pending, identify the missing link,
and do not create/update until the matching URL is in the outgoing body (or the
operator explicitly waives it for that call). A property URL is not the artifact.
This covers new notes, corrections and retained answers, not a new keyword rule.

The owner now prefers one bounded direct public HQI-channel read for just-filed
home issue reports. Search may not yet return a fresh report; an unrelated alert
does not satisfy the match. Bot messages remain included, and the existing total
budget of one lookup plus one refinement/read is unchanged. Corrections expose
the same read only for owner-declared/observed channels, a retained case identifier,
the original call's bounded time window and at most 50 messages. No private-search
consent bypass, broad channel discovery, new report or additional posting action.

The correction post gate rejects unresolved supporting evidence. The normal
Notes result handler also preserves an explicitly reported missing-link outcome
as unfinished even when a real note-posting receipt exists; a successful write
must not erase a separate evidence failure. Synthetic tests cover a search miss
followed by a direct channel read, out-of-scope read rejection, held correction
posts, ordinary-note missing-link attention and same-call link-answer continuity.
Only the generated wording bundle's source fingerprint changed; its entries are
unchanged. Active/canonical ownership hashes agree locally. No real caller values
or live receipts are included in source or fixtures.

Validation: the full isolated Python suite passes (one skip), including the
previously stale saved-wording check. Focused held-post/link-answer, scoped
channel-read and explicit missing-link outcome tests pass; submission, routing/
fast-path, isolated correction-screen, skill, source/hash and whitespace checks
also pass. These are synthetic transport checks, not a zero-error guarantee for
future model decisions or a claim that a requested customer action was replayed.

Saved locally for the evening synchronization. The owning-source change is
revision-tracked for the next Notes continuation/new call; additional Python
transport guards require an approved idle backend restart. No restart or working
tab reload was performed for this update, and tests use isolated synthetic state.

# Completed-work links can be retrieved during isolated corrections — November 23, 2026

The registered Notes owner already requires automatic matching links for stated
completed work, including filed reports, sent/shared material, Slack posts and
completed tickets. The missing link was an execution defect: isolated correction
drafting had no read capability, and exact posting correctly preserved that
incomplete draft. The property URL was valid and must remain alongside supporting
links under the owner's placement rules. No duplicate workflow rule was added.

The common isolated correction path now lets its tool-free drafter request a
bounded, read-only evidence bridge. It reuses retained same-case evidence first,
exposes only discovered allowlisted reads, scopes searches to retained case
identifiers, permits at most two reads, rejects repeated reads and unobserved
Slack/ticket links, and never resumes the old action session. Private Slack
search is not exposed without an interactive consent flow. The owning source
still decides whether retrieval is needed, which artifact matches and where its
URL belongs. Ordinary text corrections keep one drafting turn and no connector
startup. Read failures remain visible above the Notes copy box independently of
source-save and posting outcomes; they do not become fabricated links or posts.

Synthetic checks cover equivalent completed-work descriptions, both preserved
links, scoped search/thread reads, access/ambiguity/cancellation, zero-write and
duplicate guards, exact corrected posting, and shared Escalations/retained-task
transport. Existing Notes/Escalations owner, canonical mirror and inventory hashes
were verified without changing them. The broad Python run identified a separate
saved-wording bundle fingerprint mismatch; that unrelated file was left intact.

Saved locally in this canonical workspace on `codex/work`, reconciled against
fetched `origin/main` (`9f3502e`). Publication awaits the existing evening sync.
Backend activation requires an explicitly approved idle restart; maintenance did
not restart Router, reload a working tab or replay any customer action.

Activation follow-up: Sam explicitly approved the idle restart. Verified zero
running requests, ticket chats, Notes lanes, Escalations, retained tasks and
active action-journal submissions immediately before signaling the exact
port-4178 service. The replacement reused the verified original executable,
arguments, environment, workspace and log destination; local runtime health
returns HTTP 200. The supporting-link source hashes stayed unchanged during
activation. Across 8,724 non-log saved-state hashes, one differed, so this is
not a byte-for-byte unchanged-state claim. Subsequent history checks show zero
new/updated request records and no running request; normal app polling remained
open. No customer action, model continuation, note repost or browser-tab reload
was submitted. Backend activation is complete; GitHub publication remains with
the evening sync.

# Saved-ticket conversation loads on its first completed read — November 23, 2026

Opening a saved ticket could show only its latest-message preview until a later
15-second poll. The concurrent saved-conversation refresh recreated that preview
as a new object, and the message-read guard incorrectly treated object identity
as newer evidence, discarding the first full thread or its failure outcome.

The reviewer now compares the captured preview revision instead. An unchanged
saved snapshot cannot suppress the first completed conversation read; actual
newer evidence, ticket/view changes, hidden pages and requester checks retain
their guards. Full cached comments survive compact snapshots only for matching
requester/thread evidence; different fingerprints cannot inherit old comments.
An initial saved-only preview explicitly says earlier messages are loading.
Routine polls keep existing focus, expansion, drafts and unsent text intact.

`scripts/test_ticket_message_loading.mjs` reproduces the original failure with
timers disabled, then covers first-read rendering, concurrent history hydration,
one shared read, failure/recovery, matching-versus-changed fingerprints and no
model/external writes. Existing live-message, missing-message, navigation,
thread-workspace, reply-rail, conversation-chain and five-size/two-theme switch
checks pass in isolated headless browsers. The full isolated Python suite passes
1,190 tests (one skip); submission, 17/17 routing, 9/9 fast paths, syntax and
whitespace checks pass. Browser checks use locally cached Playwright, not working
Chrome. Synthetic checks do not establish live Zendesk network latency.

Client-only changes are saved locally on codex/work for the existing evening
GitHub sync. No service restart, working-tab refresh or customer action was
performed. Safely refresh the Router page to load the updated reviewer; no backend
restart is required for this change. Publication validation and integration
remain with the scheduled sync.

# Recheck-to-action continuation completed — November 23, 2026

The prior button fix did not resolve an independent owning-workflow ambiguity:
after a read-only recheck, a final factual answer was acknowledged but followed
by an unlabelled Continue/Keep pending list, leaving no recognized pending
question and only verification controls. The registered Escalations owner now
limits that pause to the reread turn. Later answers retain their independent
scope and the original action authority; resolving the last real blocker
continues only the remaining authorized work. A recheck that itself resolves
all facts still stops, with an explicit question and finite answers. Real
uncertain outcomes and identity/merge/cleanup gates remain in force.

The active source, agent-skills distribution and inventory hash match. A new
synthetic transport regression covers recheck → caller answer → phone answer →
receipt-backed completion in the original session/scope, including duplicate
request protection; it does not claim to test model reasoning. The full isolated
Python suite, submission checks, 17/17 routing, 9/9 fast paths, skill validators,
ownership/hash readback, indexed-publication and whitespace checks pass.

The existing authorized live escalation then loaded the corrected source in
its retained Router session, reused both confirmed answers, and completed one
Slack send followed by one CONTACT note with matching durable receipts. Router's
saved conversation visibly shows both completion checks. No second customer
record was chosen, merge was performed, or completed action repeated. Customer
facts/receipts remain in private runtime state, not these docs or test fixtures.
No backend restart or working-tab reload was needed. Saved locally for evening
GitHub synchronization; this is not a claim of published main integration.

# Numbered pending questions render shared answer buttons — November 23, 2026

The shared choice parser now distinguishes a numbered question header from the
answer bullets it owns, including nested lists, adjacent groups and inline
Markdown formatting. Independent questions remain separate; selecting a caller
does not answer phone use or another identity decision. Explicit other/unknown
answers requesting details open guarded value entry instead of submitting the
instruction label. The blocker summary uses the same inline-markup normalization
as the parser, so it retains the concrete outcome without duplicating questions
and choices above their controls. The original full response stays collapsed.
Hidden/completed workflow forms cannot submit stale leftover answers.

Validation: parser regressions and the isolated numbered-choice browser fixture
cover Notes, retained tasks and Escalations on desktop/mobile, including unknown
entry, partial independent decisions, unchanged saved response, no-action open,
stale-selection, double-submit and settled-form guards. Existing composer and
submission checks pass; 1,189 isolated Python checks pass (one skip), along with
17/17 routing, 9/9 fast paths, indexed-publication guard and whitespace checks.
Synthetic desktop-dark/mobile-light layouts and the current read-only live
controls were visually checked. No real case is stored in fixtures or source.

This is a client-only change, saved locally for the evening sync. The corrected
page was loaded in a separate background Router tab; the user's working tab was
not refreshed and no service restart was needed. A separately supplied caller
answer was retained through the original Router conversation without connector
calls or external changes; its independent remaining choice stays pending.

# Routine-note latency: compact repeated-phone summaries — November 23, 2026

Read-only trace review identified an incidental cleanup branch: a unique caller's
compact search summary repeated one phone, and Notes treated that display as
established redundant saved rows. This added an activity-only profile read,
execution/browser-reference loads and browser work before the actual note post.
The run had no queue delay and only 6.7 seconds of recorded tool wall time within
roughly 63 seconds total; the tools' own durations do not explain the full turn.

Corrected the inventory-selected Notes and account-merge sources, not a Router
workflow overlay. Normalize compact contact values first; summary repetition
alone stays on the direct MCP posting path. Actual distinct accounts/contacts,
established redundant saved rows, identity conflicts and explicit cleanup
requests retain their existing safeguards. The project sources, distribution
mirrors and inventory hashes are saved locally for the evening sync.
No service restart, browser interaction, customer lookup or action replay is
needed for this source edit. Current instructions refresh through the existing
source-revision mechanism on the next authorized request. Under-15-second live
performance remains unmeasured after the correction.

Validation: 164 focused Notes, source-ownership, project-parity, saved-wording and
session checks pass; 60 escalation/switch/wording rechecks pass. Skill validators,
existing contact planner/runner checks, 37 stored note examples, 21 validator
checks, submission, 17/17 routing, 9/9 fast paths and whitespace checks pass.
The saved-wording bundle's source hash was refreshed without changing its prose.
The broader 1,189-test runs were not clean while other sources were changing
(including a transient Escalations inventory-hash mismatch); affected focused
rechecks pass, but this entry does not claim a green full-suite run. Publication
validation remains with the scheduled sync. No live timing result was generated.

# Escalation contact gates and case-bound verification — November 23, 2026

Reconciled the registered Escalations owner with the shared merge entry gate:
missing optional contact fields do not trigger an audit on a unique verified
caller. Observed contact conflicts and actual duplicate candidates still require
their existing identity, keeping-contact, merge and cleanup checks. The active
source, agent-skills distribution and provenance hash agree locally.

Router recovery now excludes incidental Slack search/read pools from its
delivery references. Actual send receipts and independently evidenced links in
posted notes remain available for read-only verification; absence of a retained
reference never proves an action did not occur. A saved prerequisite-only result
without a complete note now reports that there is no note body to compare,
preserving its existing blocker instead of presenting a generic posting error.
Synthetic regressions cover research-only/legacy links, automatic and manual
delivery references, and no-read/no-state-change handling before note preparation.

Validation: 1,189 isolated Python tests pass (one skip), including four new
regressions. Submission checks, 17/17 routing and 9/9 fast paths, isolated
Notes/Escalations note-status browser checks, both skill validators, source
ownership/hash readback, indexed-publication guard and whitespace checks pass.
The browser fixture used cached Playwright through NODE_PATH, not working Chrome.

Saved locally on the existing branches for the evening GitHub synchronization.
Backend activation requires an explicitly approved idle restart; these local
changes do not resume, send, post or merge a customer case by themselves.

Activation follow-up: Sam approved the idle restart. The exact port-4178 service
was restarted with its original arguments/environment after confirming no active
saved workflows or action-journal submissions. All 8,720 checked non-log saved
files are unchanged, and the new no-prepared-note response was verified live
without a model or external read. The original retained escalation's subsequent
read-only Router recheck loaded the updated source hash and no longer blocked on
optional secondary-email fields. A genuine current-versus-retained identity
conflict requires operator clarification, so no send, post or merge was performed.
Customer details remain only in private runtime state; no page reload or GitHub
publication was used for activation.

# Normal reply-and-solve lifecycle — November 23, 2026

Sam clarified the normal operator lifecycle: approve a customer reply and Solved
in one submission; a later customer message reopens that same ticket and gets
one fresh draft. The earlier completion-display fix did not change the reply
form's Keep-current default, so a reply could still be sent without requesting
Solved. Customer email/SMS reviews now propose the unique verified active Solved
choice (or the standard category when no custom-status catalog applies), with
Review reply & solve and an exact final Send reply/SMS & mark solved approval.
Ambiguous/missing Solved choices require explicit selection rather than silently
falling back to Keep current. Explicit alternate status choices survive deferred
delivery checks. Internal-note/status-only actions retain their own defaults.
No status change or reply happens merely from loading, drafting or reviewing.

The SMS receipt reader also no longer stops on an unrelated account invocation
or an exact invocation whose successful provider attempt is not yet recorded.
Its existing bounded GET polls keep matching the exact payload, advance the
window's upper bound within the original attempt cap, and narrow to a known
payload-matched invocation when possible. Failed/missing/exhausted checks remain
unconfirmed. This never retries a send, changes a ticket later or overrides a
new inbound's Open state.

Validation: the real-app synthetic lifecycle verifies one reviewed SMS+Solved,
then one new inbound+Open+fresh draft in the original thread with no additional
submission. Full submission, explicit/ambiguous/default/deferred status choices,
read-only receipt races, historical-reopen, assignment, merge continuation,
completion, dock and preflight checks pass. The isolated Python suite reports
1,185 checks with one skip; 17/17 routing and 9/9 fast paths, submission, syntax,
indexed-publication guard and whitespace checks pass. SMS review was visually
checked in the isolated light/dark desktop/mobile fixture. No customer fixture,
send, solve, note, service restart or working-tab reload was used for this fix.
Changes remain local on codex/work for the evening GitHub sync. This lifecycle
update still needs a separately approved idle restart and safe page reload;
the earlier entry's activation applied only to that earlier implementation.

# Assessment intake, conversational correction saves and reply-aware completion — November 23, 2026

Seller assessment readiness lives in the registered Zendesk owner, not a Router
rule overlay. Its first-pass and follow-up routes now collect missing vacancy,
applicable adult presence and access details together before slot selection,
retain an earliest/any-time preference, and preserve manual booking boundaries.
The active package, agent-skills distribution and six inventory hashes agree.

Router now recognizes conversational redrafts such as "draft it again" in the
existing bound draft-first/future-use review path. No separate save phrase or
button is required. The source planner still decides reusable scope and retains
ownership, case-only, no-save, conflict, validation and external-action guards.

Ticket status and reply submission remain independent. Updated December 1, 2026:
verified solved/closed tickets use the normal Ticket complete/Done presentation
even when an old local reply draft has no matching send receipt. Previous drafts
and their unverified delivery status remain available in collapsed history;
they do not become pending sends, receipts or automatic reopening. Actual saved
uncertain submissions still keep their verification blocker and copyable draft
visible. Older incoming IDs, different wording and unknown delivery context
never prove the current reply was sent. Status-only approval still warns that
neither draft will be posted. A verified OpsHub note remains independent of both
ticket disposition and customer delivery.

The December 1 display correction also excludes negated escalation references
such as "No escalation or work-order submission is verified" from inferred
sidebar activities. Confirmed note indicators and real escalation workflows are
preserved. Finished Zendesk tickets hide the escalation picker and handoff button;
open tickets and genuine retained Escalations keep their controls. Live status
refreshes repaint these controls without navigation or an action. Synthetic
coverage: `scripts/test_ticket_note_only_completion.mjs`,
`scripts/test_multi_workflow_history.mjs` and
`scripts/test_sent_reply_recovery.mjs`. This is front-end-only maintenance saved
locally on `codex/work` for the existing 7 p.m. sync, not a GitHub publication or
live conversation repair. Preserve unsent work and refresh an idle page to load
the change; no service restart is needed or performed.

December 1 validation: the synthetic note-only completion, send recovery,
completion/navigation, startup, note-status, escalation destination, workflow
search and ticket-status browser checks pass, including light/dark desktop/mobile
inspection. History indexing, submission handlers, 17 routing/nine fast paths,
JavaScript syntax and whitespace checks pass. The wider isolated Python run
reports 1,411 tests, two unrelated saved-wording/source-hash mismatches
(`test_call_wording` and `test_request_macro_sources`) and one skip. No source
packages or generated wording were changed to hide those failures. Publication
validation, commits and pushes remain with the evening synchronization.
The older full-submit fixture still times out at its documented line-171
completion-message expectation. The preflight fixture still expects the detailed
connection error where the current UI uses a generic drafting summary; serving
the unchanged published assets from memory reproduces that same assertion.
Neither unrelated fixture was weakened or claimed as passing for this fix.

Original November 23 validation: 1,181 isolated Python tests pass (one skip), including selected-ticket
redraft routing, source/canonical reachability and correction-save guards.
17/17 routing and 9/9 fast-path cases, submission/automatic-correction checks,
synthetic completion, sent-reply recovery, full submit, fixed-dock and saved-draft
browser checks pass. Status-only warnings and visible drafts were checked in
light/dark themes at desktop/mobile widths. Skill validators, 50-record Zendesk
owner/canonical/hash readback, the indexed publication guard, syntax and both
repository whitespace checks pass. The publication guard checks the existing
index, not a newly staged or published change set.

Changes are saved locally for the evening GitHub sync. Live tickets, customer
records, browser tabs and the running service were not changed. New source
guidance is revision-tracked; backend/UI activation still needs an authorized
idle restart/page reload. Synthetic checks do not prove live model draft quality
or handset delivery.

Activation follow-up: Sam approved the restart. Verified no running requests,
ticket chats, retained workflows or active action-journal rows, then restarted
only the exact port-4178 process with its original arguments/environment and
workspace. The replacement runtime is healthy and serves byte-matched current
reply-completion code. All 8,716 checked non-log saved-state files are unchanged,
with no additions/removals. No customer action was replayed and no browser tab
was refreshed. Backend activation is complete; Sam must safely refresh the open
Router tab to load its client-side presentation fix. Publication remains queued
for the evening synchronization; no claim of zero future defects is made.

# Zendesk draft lease scope and the reported 205-second draft — November 23, 2026

Sam asked why one basic ticket draft showed about 205 seconds of processing time
and whether running three tickets at once caused it. The local run metrics answer
it, and they also exposed one real queueing defect that is now fixed.

What the recorded run shows: routing and prompt preparation together were about
6 ms, runtime/thread/connector startup was under 4 seconds, and the request then
made 41 tool calls across roughly 40 model rounds. Tool wall time was 14.7
seconds, so the rest was model rounds at the configured reasoning setting - the
20 browser page reads/navigations/scripts and four Glean searches were most of
the rounds. Duration tracks round count, not concurrency: recorded drafts of
about 201 and 179 seconds ran with **no** overlapping request (46 and 65 rounds),
while 25- and 41-second drafts used 0 and 4 rounds. Concurrency was therefore not
what made that draft slow.

The concurrency question did surface a genuine application defect. The shared
Zendesk instruction gate was taken **exclusively for the whole model turn** by
any request with a retained session, a correction, or edited wording, so every
other ticket waited behind it. One recorded read-only reply check spent 167.3
seconds of its 180.4-second request waiting for that lease while its own work
took 11.6 seconds.

`server.ticket_instruction_write` now decides the lease from instruction-writing
intent only, which is the same intent the post-run source attribution check
accepts: explicit correction/edited-example requests, `Correct & remember:`,
operator "remember/correct/update the skill or rules" wording, or a detected
source correction. Ordinary drafts, including follow-ups on a retained session,
are parallel readers. Readers still block writers, so a real source save can
never interleave with another run's instruction read, and the attribution,
ownership and revision checks are unchanged. The one-shot "upgrade to exclusive
after queueing" branch is gone with the rule that required it.

Deliberately unchanged: the configured model and reasoning setting for the
Zendesk route. That retention is a documented product invariant with its own
regression test, so the remaining per-round model time was reported rather than
silently changed, together with the evidence that this draft's round count came
from its own evidence-gathering path. Any change to that guidance belongs to the
owning Zendesk project source, not a Router-authored overlay.

Validation: 1,166 isolated Python tests pass (one skip), including two new
regressions - retained-session follow-ups must run in parallel while an
instruction save still owns the exclusive lease. 17/17 routing and 9/9 fast-path
cases, submission checks, the indexed publication guard, syntax and whitespace
checks pass. The concurrency regression was confirmed to fail under the removed
rule. No live ticket, customer record, tab or service was operated; backend
activation needs an approved idle restart and no page refresh. Changes are saved
locally; GitHub publication remains with the scheduled 7 p.m. America/New_York
task.

# Verified ticket-merge recovery and normal reply controls — November 23, 2026

Accepted merges now hide the inert Preview control and perform a bounded set of
read-only result checks. Reopening an uncertain saved attempt restores that
attempt instead of offering another merge. Ticket options reconcile the original
retained operation without generating, sending, merging or navigating. Completion
requires the exact source/destination, source closure and verified private notes.

An exact verified pair retires its historical recommendation, keeps a compact
verification outcome and releases the destination's normal independently reviewed
reply/note controls. A draft-regeneration choice is optional, not a submission
prerequisite. Closed sources, uncertain merges, incomplete draft refreshes and
uncertain submissions retain their guards. Independent merge pairs, draft edits,
disposition selections and unsent text are not cleared by a receipt.

The owning Zendesk fast index/repeated-concern route now checks reconsideration
and low-offer disputes on their first review, before an address follow-up; exact
identity/property/concern verification and bounded-search limits remain. Its
optional post-merge handoff guidance, canonical mirrors and inventory agree.
Router contains no duplicate business-rule overlay. Existing brand tokens remain.

The configured connector's separately owned `superdojo/services/zendesk-mcp`
API client also has a local fix: token-authenticated concurrent reads no longer
close each other's client when a cookie file exists. The original code reproduces
the recorded RuntimeError offline; the fixed connector passes all 78 offline tests.
That repository is outside the Router/agent-skills nightly publication scope.

Validation: 1,169 isolated Python tests (one skip), merge action/notice/follow-up
and full-page recovery fixtures, submission checks, 17 routing/nine fast-path
cases, indexed publication guard and whitespace checks. Browser fixtures use
installed local Playwright and synthetic records, never working Chrome. No live
ticket write, active-tab reload, service restart, commit or push was performed.
Changes are saved locally; Router needs an explicitly authorized idle restart
and operator refresh for activation. GitHub publication remains pending.

Activation follow-up: Sam authorized the restart. Confirmed zero active requests,
ticket drafts or retained workflows, then gracefully stopped the exact local
service and relaunched it with the same arguments, environment and working
directory. The replacement runtime is healthy and serves byte-matched current
HTML/merge controls. All 8,704 checked non-log saved-state files are unchanged;
no new saved-state file was created. The configured connector imports its repaired
local API client. No browser tab was refreshed, customer lookup/action executed,
merge repeated or message sent. Backend activation is complete; the operator can
refresh the existing Router tab when ready to load the saved client changes.

# Posted call notes under retained verification — November 23, 2026

Agent Verification and retained account workflows now reuse the sidebar's green
Note posted check and nested OpsHub note: Posted activity. A pure history-view
projection requires the runtime's CONTACT create receipt, complete five-field
note body, exact caller/note/hash readback and all intended matching targets.
Summary prose, an IDV-only note, partial targets or an unrelated/older readback
cannot supply that check. Case/merge completion stays independent; IDV blockers
and pending questions remain visible. Later questions label an older post as
earlier rather than pretending the new request posted. Completed retained tasks
without a question no longer show an empty reply panel; the main composer keeps
the selected task identity for a later explicit follow-up.

Display-only changes also cover saved evidence already retained in history;
they do not migrate state, generate notes, post, query OpsHub or replay a case.
Synthetic history, sidebar, narrow-layout, question/continuation and stale-action
tests pass. No active browser tab was refreshed or service restarted. Load the
saved static UI by refreshing Router when existing work is safe to refresh.
Changes remain local for the scheduled evening GitHub synchronization.

# Approved screen fixes validated for requested publication — November 23, 2026

Sam approved the four focused application repairs and reviewed test maintenance.
Implemented them directly in the canonical working app, preserving unrelated
accepted work rather than importing the earlier temporary app-repair copy.
Busy draft Edit controls now explain their disabled state and re-enable when
the owning request finishes; existing copy/review actions stay available for a
completed early draft. Ticket switches retain neutral thread-frame geometry
without retaining another customer's message/link. Narrow ticket utilities keep
stable rows. Escalation fields retain their real posting blocker while bringing
the first Copy control fully inside the reader. A version/ticket/filter-bound,
15-second sidebar reveal survives the initial queue read and yields immediately
to deliberate sidebar interaction or navigation.

Final local validation: all 85 actual screen suites and all 33 plain-node suites
pass, including new static-fixture isolation coverage. Submission checks, 17
routing/nine fast-path cases, indexed publication guard, syntax and whitespace
checks pass. A separate working-source phone/secret scan found no high-confidence
flags in 322 text sources. These checks used installed local dependencies and
synthetic records, not working Chrome or operational services.

Sam subsequently approved the Notes `Close of escrow window (coe)` clarification:
the ordinary non-homebuilder range remains 21–60 days, with a separate January
2027 earliest-closing example only for affected year-end offers. The homebuilder
range and existing-offer/contract distinctions are preserved. Saved the reviewed
wording in its owning local sources, reconciled their canonical mirrors and
inventory hashes, and regenerated only that entry plus the source fingerprint
in the 52-entry app bundle. The other 51 entries are unchanged.

The latest full isolated Python run passes 1,164 tests with one skip. An earlier
run's three verification-configuration errors did not reproduce in its focused
suite or the subsequent full run; no application guard was weakened. The final
wording UI, source-bundle check and 37 Notes fixture checks also pass. The isolated
upload copy contains 322 eligible files and passes the actual candidate-index
publication guard, privacy review and staged whitespace check. Test maintenance
also handles classic-scrollbar width, wrapped choice rows, completed responsive
layout and fixture request-arrival events; operational assertions stay intact.
The app's original index and working branch remain untouched. No live records,
active tab, service or runtime state were operated. This is validation evidence,
not a remote integration receipt; verify the associated publication PR separately.
Separate agent-skills publication remains with its scheduled evening sync.
Existing brand tokens are preserved. See `design/screen-test-audit-2026-11-23.md`.

# Screen-test baseline classification — November 23, 2026

Audited the unchanged current local application, not the earlier temporary app
repair copy: 85 browser suites, 66 passing and 19 failing. All 19 failures
reproduced. Fifteen suites pass together with test-only fixture/expectation
corrections; four application defects remain for focused repair approval.
Application source and all original tests stayed byte-identical across the
169-file integrity checks. No temporary app repairs, live actions or publication
were performed. See `design/screen-test-audit-2026-11-23.md` for each failure,
test-only evidence, actual defects and the remaining validation/approval boundary.

# Publication source-reference and phone review — November 23, 2026

Sam requested a bullet-by-bullet publication review using the current local app
as the starting point, excluding unapproved temporary app repairs. Compared the
saved references with registry-selected active owners, canonical distribution
copies and inventory hashes; the owners and mirrors verify without edits.

At the initial review, all 52 `call-wording.json` entries matched the Notes source,
including wording, context, aliases and section hashes. Only the whole-source
fingerprint differed. Updated that single metadata value; no displayed text,
application behavior, owning source or inventory was changed. All five isolated
`test_call_wording` tests, the builder's `--check`, and the plain-node wording
matcher checks pass.

The second reference was initially held for review. Its saved `runtime-topics`
section hash in `escalation-macro-evidence.json` matches agent-skills commit
`f9cf0ec`; comparison with the verified current section found actual content
changes, not just a whole-file fingerprint change. The other six evidence
sections match. After Sam reviewed the difference and authorized a metadata-only
update, a concurrent active/canonical mismatch briefly blocked the save. Those
copies and inventory subsequently reconciled. Updated only the reviewed-section
fingerprint and review date; all macro wording and other evidence are unchanged.
The Escalations source-evidence checks now pass without bypasses.

That concurrent source update also changed one Notes display entry, `Close of
escrow window (coe)`: its wording, context and section fingerprint now differ
from the saved app entry. The other 51 entries still match. Do not refresh only
the Notes whole-source fingerprint or silently replace that displayed wording.
Sam requested preserving the current app; that content difference remains for
explicit review, and the Notes freshness check is not currently green.

Reviewed both phone flags across the eligible working source without staging:
the saved vendor-reference context contains a prohibited-referral business
number, not a caller fixture. Preserved that source text with a fail-closed
publication exception restricted to its exact warning, JSON entry/field and
matching context hash. Other files, other numbers, changed warnings, malformed
or duplicated contexts, and the same number elsewhere remain blocked. This
does not endorse that contact or bypass owning-source freshness checks.
Replaced the real-looking phone and property address in the escalation receipt
test with a reserved 555 number and an explicit Example address, including its
identity/recovery assertions. No operational code or test behavior changed.

All 33 focused publication/receipt/source-evidence tests pass, as does the
publication guard for the existing index and whitespace validation. A separate
working-source scan of 319 candidate paths found no remaining phone flags;
excluded local-only presentation/meeting material was not staged or imported.
The index-only guard result is not validation of all pending publication work.

Saved locally on existing `codex/work` after fetching/reviewing origin/main
`03e538d`, preserving unrelated accepted work. No temporary app changes were
imported, and no live ticket/browser/service/runtime action, commit, push or main
integration occurred. The newly changed Notes entry, original-version screen-test
failures and remaining publication checks are pending review steps. `main`
remains unchanged.

# Compact linked-workflow sidebar cards — November 23, 2026

Ticket cards no longer reserve an empty excerpt line when no excerpt exists.
Additional workflow names and their full outcomes share a compact line, wrapping
naturally on narrow sidebars, with tighter section spacing. Needs-attention and
pending-posting statuses, verified receipts, related-workflow disclosures and
existing nonempty preview/activity geometry remain. Existing Opendoor theme and
type tokens are unchanged. This is presentation only: no case status, workflow
ownership, saved note, action receipt or posting permission was changed.

`scripts/test_sidebar_compact_workflows.mjs` first reproduced the empty-excerpt
spacing, then passed against the fix. It covers linked tickets under 190px at
360–480px sidebar widths, full visible outcomes at 220–480px, preserved disclosure
state, normal/search excerpts, unsent text, mobile and light/dark themes without
workflow execution or external writes. Synthetic previews were visually checked.
Existing sidebar identity, receipt, multi-workflow search, ticket-thread workspace
and theme browser suites pass, as do submission checks, 17 routing/nine fast-path
cases, syntax and whitespace checks. Cached Playwright was reused via NODE_PATH.

The full isolated Python run executed 1,153 tests with one skipped and the same
two previously documented source-freshness failures in `test_call_wording` and
`test_request_macro_sources`. The older `test_sidebar` resize-timing assertion
and `test_ticket_inbox_sidebar` arrival-order assertion also fail; each was
reproduced with the pre-change CSS served only inside the synthetic fixture.
Those unrelated failures are not claimed fixed or bypassed by this layout edit.

Saved in the canonical Skill Router workspace on existing `codex/work`, after
fetching and reviewing upstream history (`origin/main` `03e538d`) against the
accepted newer local source. Unrelated changes are preserved. No live browser
attachment, ticket operation, working-tab reload or service restart occurred.
Load the client change with an operator-initiated refresh after preserving unsent
work. GitHub publication remains with the existing 7 p.m. America/New_York sync.

# Verified posts stop re-flagging as unverified — November 20, 2026

Three saved cases showed finished work still marked **Needs attention**: an
OpsHub note posted but the app reporting "the latest complete note is
unavailable", a matching CONTACT note the checker called unconfirmed, and an
escalation whose Slack delivery never re-checked once a note receipt existed.
One root cause connects them: the read-only checker could only verify a note
whose exact retained text still matched, and it stopped before reading OpsHub
whenever that text, or a delivery receipt, was missing.

- The shared note checker now treats the owner's Follow Up Link fill as the
  one substitution a posted note may carry. Every other word still has to match
  exactly, so a corrected note or a different call never passes.
- A retained posting receipt is now sufficient on its own: when the saved turn
  no longer holds the posted note's text, the checker reads that exact CONTACT
  record back by note id and body hash instead of failing closed.
- The automatic check is no longer disabled for an escalation that already has
  a note receipt. Read-only re-reads are how an unconfirmed Slack delivery
  settles, and they never send, post, or replay a completed action.
- Verified reads keep the workflow's own retained copy aligned with the record
  that actually exists, so its receipts keep describing the live note.

None of this authorizes a write: every path stays read-only, still requires one
unique note on the pinned caller, and never reposts. A genuine remaining
question, source blocker, or other-step failure stays visible.

Synthetic coverage: `scripts/test_note_status.py` (formatter-filled link
equivalence, receipt-only read-back, drifted content still unconfirmed) and
`scripts/test_escalation_note_status.py` (formatter-filled post completes the
saved escalation), through `scripts/safe_checks.py unittest`, plus
`scripts/test_note_status.mjs` on Playwright `NODE_PATH`. All 1,146 isolated
Python tests, 17 routing/nine fast-path cases, submission checks, the browser
fixture and whitespace checks pass. Two source-freshness checks
(`test_call_wording`, `test_request_macro_sources`) already failed on the
pristine tree against uncommitted `agent-skills` edits and are unchanged by
this work. No live send/post, service restart or working-tab reload was
performed. Saved locally on `codex/work`; GitHub publication awaits the
scheduled 7 p.m. synchronization.

# Email-format recovery uses the shared answer controls — November 20, 2026

The account-merge owner now recognizes obvious punctuation/whitespace defects
from retained email evidence and asks for an exact correction before another
consolidation write, with a syntax-only suggestion when conservative cleanup is
possible and Enter corrected email for custom entry. It does not silently
rewrite contacts, invent domains, equate syntax with identity, audit unrelated
phone-only work or repeat completed merges. This supersedes the earlier option
of simply leaving a known malformed primary unreviewed through the delta path.
Approved existing contacts retain the qualified runner; a new corrected address
takes the supported scoped editor and full persisted verification before the
original pending post can continue under its retained authority.

Router separately fixes generic Enter/Paste/Specify value options in ordinary
answer lists: they open a labelled field and cannot submit their instruction
text or an empty value. Shared Notes, retained-task and Escalations controls keep
the original question/caller guards; Send/Post choices are not input requests.
Source decisions live in the registered skill, not this rendering logic.
Synthetic preflight/planner/orchestration and three-scope browser regressions
exercise recognition, review, explicit correction and retained continuation.
Saved locally; publication waits for scheduled synchronization. No live customer
action, browser attachment, active-tab refresh or service restart was performed.
The changed controls load on a later operator-initiated page refresh.

# Confirmed name/contact cleanup after a merge — November 20, 2026

The inventory-owned account-merge helper previously excluded selected name
corrections, forcing a full-editor path. OpsHub's source verifies that UI Save
requires every email to pass schema validation, so a retained legacy address
can leave Save disabled without native/visible errors. The helper now supports
an explicitly confirmed first/last pair with the same qualified consolidation
delta; it omits unchanged legacy fields instead of silently correcting the
operator's selected email. A single supported save is followed by full persisted
name/contact and unrelated-role/preference verification. Incomplete choices,
uncertain prior writes and repeated-phone-only cleanup still fail closed.

This is a correction in the registered owning skill and helpers, not a Router
business-rule overlay or an OpsHub deployment. Regression fixtures are synthetic
and isolated; no customer cleanup, merge replay, note post, working browser,
history rewrite or service restart is authorized or performed by maintenance.
The saved customer task remains pending until an explicit continuation under
the refreshed source. Changes are local pending the scheduled GitHub sync.

Validation: synthetic cleanup planner/runner, intercepted headless cleanup/editor/
merge-result fixtures, 205 focused isolated Router checks, submission guards,
17 routing/nine fast-path checks, skill validation, eleven mirror/hash checks,
indexed-file publication guard and both whitespace checks pass. The full 1,117-
test isolated run retains the two previously documented unrelated failures in
`test_call_wording` and `test_request_macro_sources`, with one skip. Their saved
wording/evidence sources were not changed to hide those mismatches.

# Contact cleanup switch-reader repair — November 20, 2026

The shared inventory-owned cleanup reader was counting Radix's transparent,
aria-hidden native form-input mirrors as extra Agent controls. Its resulting
false ambiguity blocked the single-pass runner and led to stepwise fallback,
including an unnecessary row-index recovery. The owning helper now reads the
labelled public switches once, excluding hidden mirrors while preserving real
role/preference and missing/ambiguous-state guards. No Router business rule or
service code was changed.

The source-shaped isolated browser fixture first reproduced that exact failure,
then passed with one supported connector update, one persisted verification and
no Save click in either inspection editor. It also covers primary-phone promotion,
valid/unknown names, no-op, uncertain writes and changed roles/preferences. This
removes the demonstrated fallback trigger, not the required persisted read-back;
it does not establish measured live latency. Canonical/installed helpers,
references, synthetic tests and inventory hashes are saved locally for the next
scheduled GitHub sync. No live customer action, working browser, page refresh
or service restart was used for maintenance.

Validation: cleanup runner/planner/editor fixtures, 158 focused isolated Python
checks, submission guards, all 17 routing/nine fast-path cases, skill validation,
all eleven cleanup package mirror/hash checks and both whitespace checks pass.
The full 1,110-test isolated run retains the two already-documented unrelated
failures in `test_call_wording` and `test_request_macro_sources`, with one skip;
their saved wording/evidence sources were not changed to hide those failures.

# Numbered asks with offered answers become in-app choices — November 20, 2026

A numbered or bulleted item that offers its own answers inside one line —
`2. Submitted lost-lockbox ticket: provide its Slack permalink / keep pending.`
— previously parsed to zero controls, so the operator only saw a generic
**Answer question** field and had to retype the ask in prose. The shared
pending-question parser now turns that item's own explicit `/` or `or`
alternatives into real controls, so each numbered ask is answered in the page.

Each listed ask is its own decision: deciding the caller profile never confirms
the ticket item and vice versa. Trailing explanatory sentences stay in the
visible blocker rather than being offered as an answer, delimiters inside
parentheses stay in one label, and a capital "Or" inside a name (`Stephanie Or
Paul`) is never treated as a separator. Options belonging to a preceding
question, complete-work statements and lone option labels are unchanged.

An offered answer that asks for a value (`provide its Slack permalink`) opens a
labeled field and composes the ask with the supplied value. An unfilled value
does not submit, and an answer such as `keep pending` still submits as itself.
Existing stale-question, duplicate-click, caller-binding and posting guards are
untouched, and opening a saved question performs no action.

Validation: provider-free `scripts/test_confirmation_decisions.mjs` parser
coverage and the synthetic `scripts/test_composer_choices.mjs` browser case,
plus the reply-choice, pending-outcome, reply-navigation, supporting-details,
submission, escalation-recovery, ticket-escalation and escalation-receipt
suites, 17 routing and 9 fast-path cases, the publication guard and
`git diff --check`. The wider isolated Python run retains its two known
owning-source/display-bundle failures (`test_call_wording`,
`test_request_macro_sources`); those unrelated sources were left alone.

Reported separately: a "layered" text appearance at the end of a thread. The
legend/fieldset geometry was measured at several widths and both themes and no
overlap, border-through-text or double-rendered question was reproduced, so no
presentation rule was changed on that basis. The screen shown is worth a
fresh screenshot from the current page if it recurs.

Saved locally on `codex/work`; GitHub publication awaits the existing 7 p.m.
America/New_York synchronization. The running service is not restarted and the
active tab is refreshed only on request.

# Public listing reports and posting follow-ups — November 20, 2026

The inventory-owned Escalations caller contract now permits public listing-data
reports on a unique exact-phone unnamed CONTACT when the XA confirms name/email
are unavailable. The phone remains in the CONTACT note; disputed facts stay
attributed to the caller. This is not personal identity or access verification,
profile-edit authority, or a bypass for conflicting/ambiguous records, private
information, real cleanup evidence, property/routing or action receipts.

Router's intent-only spelling recovery recognizes `pst it` / `pst the note`
as posting language, preserving the original submitted text and existing action
scope. A mixed wording/posting follow-up no longer enters source correction
merely because it also says to omit a name. A caller narrative such as "about how
the listing looks" no longer cancels a later explicit escalation command; real
operator questions, reported/quoted commands and draft-only limits remain inert.
Synthetic selected-workflow HTTP
and cross-route classifier tests cover the transport boundary; source equality
and inventory hashes are reconciled locally. GitHub publication awaits the
scheduled sync. The running service is not restarted by this local save.

Validation: 195 focused provider-free tests, submission checks, 17 routing/nine
fast-path regressions, skill validation and both repository whitespace checks
pass. The wider 1,063-test run has two unrelated stale-reference failures:
`test_call_wording`'s saved Notes bundle and `test_request_macro_sources`'s
untouched Note patterns/routing evidence section. Those snapshots were not
rewritten as part of this caller/transport correction.

Activation follow-up: Sam explicitly authorized the idle restart. The exact
port-4178 service was stopped gracefully after confirming zero active requests
or workflows, then relaunched with identical arguments, environment and working
directory. The replacement runtime is healthy, current routing checks pass with
synthetic text, and all 8,700 non-log saved-state file hashes are unchanged.
No browser tab was touched and no customer workflow/action was replayed.
The local routing fixes are active; GitHub publication remains scheduled.

# Assigned advisor names in Notes — November 20, 2026

The existing inventory-owned Notes rule now explicitly consumes the matched
qualified acquisition lead's `experiencePartner.name` for the stated HSA action
and checks Solution Offered in the outgoing CONTACT body before the first write.
An already-returned assigned name is not a missing field or a reason to fetch
the same profile/participants again. Caller identity, exact role/property/lead
matching, original actions and verified in-place-update guards remain intact.
There is no Router business-rule overlay or additional preparation/model turn.
Active/canonical owner copies, offline field-specific checks and inventory hashes
are saved locally; the next normal request uses existing source-refresh guards.
No service restart, active-tab reload or replay is authorized by this save.
Synthetic checks do not prove live model compliance, token savings or the
under-20-second processing target. GitHub publication awaits the evening sync.

# Workflow-ticket Post it recovery — November 20, 2026

Manual dropdown reminders in a workflow field pack are not questions requiring
an answer inside Router. The narrowly scoped legacy display/parser repair now
exposes **Post it** for those prepared handoffs, including saved partial results.
The button continues only the original escalation as note-only: the owning
workflow resolves the already-filed ticket and posts its verified link in the
CONTACT note, without filing/sending the ticket again. The registered Escalations
owner and canonical mirror omit generic selector reminders unless a verified,
fact-supported recommendation is available and retain the original caller facts.

Real identity questions remain blocking. Workflow-ticket continuations retain
their form context; **Post it** stays visible but disabled beside the required
reply controls until that information is supplied. Legacy follow-ups recover
form context only from their own saved workflow, never an unrelated request.
Answering continues the pending note-only request without another Post it.
Posting controls preserve duplicate/stale/source-refresh/uncertain-outcome
guards and successful receipts. Opening saved work never performs an action.

Validated with isolated synthetic Python and headless UI tests, including
desktop/mobile, both themes, visible enabled/disabled buttons, original-workflow
binding, exact field copies, unsent composer text and completed/duplicate/stale
actions. No live browser, case, customer record or service was touched. Saved
locally on the existing branches; the initial maintenance did not restart the
backend or refresh the page. GitHub publication
remains with the scheduled 7 p.m. America/New_York synchronization.

Activation follow-up: Sam explicitly approved the restart and page refresh.
The exact port-4178 service was stopped gracefully while idle and relaunched
with its original arguments, working directory and environment. Its replacement
serves byte-matched current HTML; all 8,698 non-log saved-state file hashes were
unchanged by startup. The existing Chrome Router tab was refreshed while idle,
the updated posting-control code is loaded, and its unsent composer text was
preserved exactly. No escalation was resumed, ticket filed or note posted.

# All workflow-channel escalation handoffs — November 20, 2026

The inventory-selected Escalations owner applies form-first handoffs to every
workflow-based destination, including channels absent from its saved mappings.
Reuse known evidence; resolve unknown intake with bounded read-only channel/form
inspection. Show the workflow/channel and any verified launch link, separate
matching text fields, and verified selector recommendations only when supported.
Unverified dropdown recommendations are omitted, not pending Router questions.
Unknown required schema facts remain
specific gaps, not invented labels or a silent generic-message fallback. Existing
thread, form-submission, identity/access and action-receipt gates are unchanged.
Lockbox Helper remains a concrete mapped example. Router's existing destination
renderer and separate copy cards support arbitrary form labels; no Router
business-rule overlay or application behavior change is needed.

Synthetic checks cover visible workflow/destination, exact field copies,
prepared/not-submitted/not-posted state and separate manual form steps. The active
runtime, inventoried maintainer source, canonical mirror and hashes agree locally.
No live case was resumed, sent or posted, no active browser was touched, and no
service was restarted. Existing responses are not regenerated by this save;
GitHub publication remains queued for the evening synchronization.

Validation: 26 focused isolated Python tests, submission guards, 17 routing and
nine fast-path regressions, the new `scripts/test_lockbox_workflow.mjs` headless
light/dark desktop/mobile fixture, skill validation, source/hash parity and both
repository whitespace checks pass. The unchanged broader
`scripts/test_pricing_copy_boxes.mjs` suite still fails its compact 1463x697
first-Copy hit-target assertion; no application or layout code was changed here.

# Escalation instruction-loading latency — November 20, 2026

New Escalations sessions now receive the complete registry-selected skill as one
exact native source attachment in their existing first turn. Retained answers
reuse the same session without reattaching instructions; an explicit recheck of
changed guidance still refreshes the exact current skill and project rules.
Escalations explicitly request low reasoning per turn from the configured model,
including retained continuations and the unretained compatibility path. Global
model settings, action authorization, identity/qualification/coverage checks,
independent questions, source freshness and mutation receipts are unchanged.

The owning skill documents the bounded CONTACT/participant read contracts and
the limits of their fields, avoiding runtime connector-source investigation or
event-history reads mistaken for full contact verification. Workflow guidance
remains in the registered Escalations project and agent-skills mirror, not here.

Provider-free fixtures cover exact source delivery, turn effort, retained
questions, changed-source rechecks and duplicate-action prevention. They do not
measure live model quality or promise a particular end-to-end time. No live
escalation, browser, service restart or page refresh is part of this change.
Backend activation requires a separately authorized safe restart. Saved locally;
GitHub publication remains with the existing 7 p.m. America/New_York sync.

The wider validation run completed 1,095 Python tests with the same two existing
wording/source hash mismatches (`test_call_wording` and
`test_request_macro_sources`) and one skip; no new failure was introduced by this
correction. Routing, fast paths, history/status, sidebar receipts, pending-outcome,
note-post continuity and whitespace checks pass. Unrelated owners and generated
wording were preserved, not rebuilt to hide those existing mismatches.

# Notes/contact cleanup latency budget — November 20, 2026

Notes warm-up, first calls, retained follow-ups and compatibility task lanes now
explicitly request low reasoning from the same configured model, rather than
inheriting a global high default. This is a per-turn transport setting, not a
global configuration change or a Router-authored workflow prompt. Unrelated
workflows retain their existing settings. The installed app-server's generated
protocol schema confirms the `turn/start.effort` field; synthetic transport checks
cover new and already-loaded threads without a restart, model fallback or retry.

Settled caller chats rotate at the smaller of 100,000 measured current-context
tokens and 80% of model capacity, not 80% of a million-token context alone.
This is a between-caller latency budget, not a mid-call truncation or a promised
total-token limit. Pending questions, uncertain actions, saved receipts and explicit
same-caller continuations keep their original session. Rotation uses the existing
deferred first-call path, with no extra model warm-up. Full authoritative source
and exact templates remain loaded; cached tokens are not added twice to usage.

The inventory-selected shared account-merge owner now supplies a deterministic
contact-cleanup runner and tested Agent 360 saved-contact reader. Qualified
read → exact contact delta → persisted verification runs in one tool orchestration,
without printing helper implementations/profile dumps or regenerating them over
several AI turns. It preserves the repeated-number-only versus confirmed sole-
contact consolidation distinction, independent identity/contact choices, Admin
warning review, unrelated fields and durable action guards. It neither merges
accounts nor generates/posts a note. Router hashes its on-demand helper code for
freshness without attaching that code to every caller prompt.

The shared helper's execution bug is corrected in its owning package: its host
adapter no longer assumes the V8 worker supplies `URL`, and its state-based
reader handles collapsed Details and already-open editors without waiting for
an invisible Customer Info heading. Ready-state and complete saved-contact reads
are combined, with at most one click per required control, one supported update
and one persisted revisit. Synthetic tests now use the actual no-URL worker shape
and all three layouts, plus qualified post-merge consolidation, no-op, unrelated
field preservation and uncertain-write/no-replay guards. This is an executable
helper change, not a new Router business rule or a zero-delay/live-speed claim.
On-demand helper/source freshness uses the existing revision path; no service
restart, live browser attachment or replay is performed to activate maintenance.

Local validation of that helper correction: pure cleanup/planner tests, isolated
headless cleanup/editor/Admin-result fixtures, Notes/source-catalog/project-parity
checks, submission/routing checks, safe regression, skill validation, indexed-file
publication guard and both repository diff-whitespace checks passed. All eleven
account-merge installed/canonical files and inventory hashes agree. The full
1,095-test Router suite retains two unrelated source-freshness failures:
`test_call_wording.test_local_display_bundle_matches_registry_selected_owner`
and `test_request_macro_sources.test_escalation_wording_has_verified_owning_source_evidence`
(`runtime-topics`). Their Notes wording and Escalations macro evidence are not
owned or changed by this helper fix; keep their re-review/rebuild pending instead
of changing unrelated generated content or claiming a green full suite.
Saved locally on the existing branches, pending the scheduled GitHub sync.

Validated with provider-free transport/caller/quality regressions and synthetic
intercepted headless-browser cleanup fixtures. These prove behavior and guards,
not a measured live speedup or optimal quality from a changed reasoning level.
No live workflow, browser, customer data, service restart or page refresh was used.
Saved locally; activate backend changes only at a separately authorized safe
restart. Publication remains with the existing 7 p.m. America/New_York sync.

# Private macro learning and approval — November 20, 2026

Implemented locally after Sam approved the planned system. **Activation is
pending a safe service restart and page refresh; neither was performed during
maintenance.** The updated runtime exposes **Macro review** beside the composer.
An older running backend keeps that control hidden rather than pretending the
learning service is active.

New completed submitted Notes and Escalations are considered privately, not
keystrokes. A conservative reviewed-vocabulary filter withholds identifying,
unknown, numeric/contact/address/code-value, policy/timing and instruction clauses.
Only generalized writing patterns and keyed dedup counters enter ignored private
learning state. Three separate callers/workflows produce a proposal; retries and
same-call handoffs do not inflate it. Caller-specific patterns remain separate.
Generated note outcomes, posting receipts and tool results are not training data.

In **Macro review**, choose **Review saved work** to explicitly include up to
1,000 recent saved requests without replaying them. Opening the screen itself
does not scan history. Review/edit a repeated proposal, then **Approve and
enable** its exact wording. Only approved private macros appear in the existing
suggestion menu. Repeated wording never approves itself. Existing/team macros
and business-source instructions remain separate and unchanged.

The review provides search, status filters, more-results navigation, reject,
disable, forget and a learning pause. Approval is version-bound and preserves
caller/workflow restrictions; later evidence does not broaden approved scope.
Unsaved caller text and proposal edits are preserved. Insertion is optional,
literal and undoable; no post, send, verification, booking or merge is performed.
Usage/rejection feedback contains no draft or customer identity and proves no
customer action. Clear-all requires a typed confirmation, removes learning data
and pauses collection without deleting chats. Uncertain wording is deliberately
skipped: this is bounded local pattern review, not unrestricted AI training.

Core implementation: `macro_learning.py`, its same-origin API/history observer,
`macro-learning.js`/`.css`, the approved-only extension in `request-macros.js`, and
the public derived `macro-learning-catalog.json`. Private state stays under
ignored `STATE_ROOT/macro-learning.json`; no customer cases, examples, identifiers
or learned records are included in source. The public catalog has a source-hash
check; run `node scripts/build_macro_learning_catalog.mjs --check` after any
reviewed export update. See `design/macro-learning.md` for contracts and limits.

The new backend/API/matcher tests and a real-page/real-Python-backend headless
fixture pass with only synthetic temporary history and forbidden customer/model
routes. Existing macro/readability/adaptive/compact composer, submission,
17 routing/nine fast-path checks also pass. Full Python validation uses the
isolated safe runner and locally configured authoritative packages. No live
customer actions, runtime-state population, service restart, active-tab refresh,
commit or push. Local save only; GitHub publication remains with the existing
7 p.m. America/New_York synchronization.

# Readable macro cards and learning status — November 20, 2026

Call-macro suggestions now use full-width, nonshrinking cards in a vertical
reader. Labels, complete insertion wording and shortcut metadata wrap; there
is no one-line ellipsis or fixed card height. The reader, not its cards, has a
viewport-dependent 120–180-pixel height, plus a separate 28-pixel secondary row.
That space stays reserved while eligible, preserving stationary typing across
matches, dismissals and long wording. Arrow keys scroll only this reader and
bring the selected card into view. Existing blue/neutral styling, insertion,
undo, caller/draft binding and pending-reply guards are unchanged.

`scripts/test_macro_readability.mjs` checks the longest catalog entries at five
sizes in both themes: full text bounds, no child/card compression or horizontal
overflow, full-width cards, vertical keyboard scrolling and stationary input.
The shared macro UI, adaptive composer and compact-workspace checks also pass,
as do pure macro/recognition/common-phrase/escalation, submission and the safe
routing/fast-path checks. Fixtures use independent headless browsers and
synthetic endpoints only; the supplied recording and case details are not
fixtures or repository assets.

**Learning status is separate from this layout fix.** Submitted Notes and
Escalations already persist through the existing private local conversation
history. Saved corrections can separately update verified owning-source
guidance. Neither behavior automatically discovers or publishes new macros
from ordinary calls. The private versioned pattern store, acceptance/explicit
rejection feedback, repetition analysis, proposal review, approval and
disable/forget controls in `design/call-recognition.md` remain deferred. The
morning's authorized history/vault review was a one-time manual review, not a
new continuously running pipeline. The separate Zendesk approved-sheet/proposal
helper is not that Notes/Escalations learning system.

This turn changes only the macro reader, its keyboard scrolling, synthetic
checks and application documentation. It does not enable new collection,
learning, background scans, source writes, model calls or customer actions.
Saved locally on `codex/work`; no live tab refresh, service restart, commit or
push. Load on a safe operator refresh; GitHub publication remains with the
existing 7 p.m. America/New_York synchronization.

# Common Notes phrases from an authorized history review — November 20, 2026

Sam explicitly requested a read-only review of local Skill Router Notes history
and authorized the vault as supplementary examples. The review selected generic
repeated phrasing, not customer records as templates. The vault's correction
digest and old snippet library are historical evidence, not current business
guidance. The registered Notes owner and provenance snapshot remain authoritative;
no vault file, skill source, inventory hash, live work or runtime state was edited.
No case, identifier, history export or private frequency report was added here.

Thirteen optional macros were added: five reasons (assessment next steps,
assessment completion status, how Opendoor works plus next steps, the specific
assessment combination, and neutral offer check-ins) and eight reported actions
(assessment-next-step review, how-Opendoor-works/next-step review, Key app
explanation, agreement receipt, receipt plus an explicit agent add, existing
appointment confirmation, failed remote unlock, and failed access code).
Existing property-viewing reasons now recognize agents and buyers as well as
appraisers/inspectors. The curated `/` landing list leads with common neutral
reasons; an exact full slash ID stays unambiguous.

Common full sentences and partial wording work without a slash. Explicit
`verified info` after a viewing reason can be completed with or without a comma;
`verified information` and bounded spelling variants use the same caller row.
Only the stated action clause is completed; earlier text is preserved. Negated,
future and requested actions are not split away from their qualifiers.
Non-access, online and already-booked contexts cannot acquire a new scheduling
bundle. General offer check-ins no longer lead with an assumed Final Offer or
submitted resale offer. HODW alone does not acquire next steps; assessment next
steps do not acquire HODW, cancellation or escalation. Receiving an agreement
does not imply an add; failed access does not become successful access.

The matcher is still browser-local and has no history/vault/model dependency or
continuous-learning job. Selecting a macro edits unsent text only; it proves no
posting, sending, verification, scheduling or record change. Current source
policy, deadlines, contacts and eligibility are not copied from old examples.
The stable input/suggestion strip and existing pending/stale/draft guards remain.

Checks include `scripts/test_common_note_macros.mjs`, the expanded shared macro
UI fixture across all four entry modes, current-owner source components, saved
wording/adaptive/compact/draft-isolation UI, submission, 17 routing/nine fast-path
cases and the safe Python suite (1,018 tests, one skipped). All browser fixtures
are independent headless instances with synthetic endpoints. The macro fixture
suppresses only its recurring read polls so its strict zero-macro-request check
does not depend on test duration. No operational assertions were relaxed.

Saved locally on `codex/work`; publication validation, commit/push and main
integration remain with the existing 7 p.m. America/New_York sync. No working
browser, customer workflow, service or tab was operated/restarted/refreshed.
Static changes load on the operator's next safe refresh.

# Stationary typing and natural macro phrases — November 20, 2026

The shared call composer now reserves a bounded suggestion strip below the
input while macros are eligible. Matches, no-match states, dismissals, undo
messages and saved-wording hints share that space instead of moving the field.
The field starts with room for three short lines, grows up to its existing
240-pixel cap when needed, and does not contract on each deletion. Clear,
navigation and eligibility changes reset its size. Ticket/pending-reply paths
keep their compact layout and existing precedence. No scrolling animation was
added; arrow selection scrolls only the horizontal suggestion list.

Appraiser/inspector phrases such as `called to view listing` now find the
existing property-access reason, including unique subject prefixes such as
`view lis`. This is reason-only, lossless, optional insertion, not a claim of
verified identity, supplied codes, scheduling or posting. Online-viewing,
scheduler, contradictory and negated-topic exclusions remain. Two reviewed
patterns for the same reason no longer suppress one another as ambiguity.
Literal prefixes of the actual macro wording are also searchable, beyond the
label/alias vocabulary; a caller role alone does not offer completed solutions.
Previews retain the explicitly supplied caller role. An unchanged saved-wording
hint keeps its existing control rather than hiding/rebuilding on every key.

Validated with synthetic, isolated fixtures: character-by-character stationary
input checks in light/dark and narrow/wide layouts; all four macro entry modes;
click/keyboard/dismiss/undo; source-reference loading/focus/failure guards;
compact tickets, adaptive composer and isolated unsent drafts. Pure macro,
recognition, escalation, submission, 17 routing and nine fast-path cases pass.
The safe Python suite passed 1,017 tests with one skipped. Browser tests use
bundled Playwright through `NODE_PATH`, never working Chrome or live APIs.

Saved locally in the canonical workspace on `codex/work`; no service restart,
active-tab refresh, customer action, commit or push. The recording/customer
details were not saved into source or fixtures. Static changes load on the
operator's next convenient refresh; GitHub publication remains with the daily
7 p.m. America/New_York sync. See `design/call-recognition.md` for boundaries.

# Saved call wording beside the composer — November 20, 2026

Saved Notes guidance is now reachable without knowing a slash macro or typing
the full solution. **Saved wording** opens a searchable, bounded reference with
52 source-derived sections. A specific matching topic appears as a small
**Saved wording: …** control while composing an unticketed call. Long descriptions
still match; identifier lines, generic input and competing topics do not decide
the match. This is a reference suggestion, never an inferred solution or action.

The appraisal scheduler example already existed in the registry-selected XA
Post Call Notes source. Its complete saved referral, including the conditional
buyer's-agent fallback, is now discoverable by scheduler/appraisal wording.
The source's distinction between scheduler and appraiser remains visible. No
customer case or recording is included in the source or test fixtures.

`call_wording.py` extracts quoted standing wording and template Solution Offered
lines, keeping the entire owning section's scope and alternatives alongside them.
It verifies the active owner, agent-skills mirror and provenance inventory through
the existing SourceCatalog; Router authors no duplicate workflow rules. The
read-only `/api/call-wording` endpoint rechecks local ownership on each open.
Source conflicts or malformed data clear cached copy controls and never fall back.

The reviewed `call-wording.json` display snapshot allows an older running server
to serve the static UI after the operator's next safe refresh, without a service
restart. Only a missing endpoint (404) permits that fallback, which is labeled
as a saved snapshot, not a current local-source or business-policy verification.
`python3 scripts/build_call_wording.py --check` and the isolated Python test
detect snapshot drift; the builder emits replacement JSON to stdout for a
reviewed local update. It never writes the source or scans conversation history.

Search/matching stays in the page; no customer input goes into a reference request.
Copy preserves the saved sentence and leaves unsent text, caller, workflow,
drafts, questions and receipts unchanged. Escape closes the reference and returns
focus. It does not insert, generate, post, send, schedule or verify access.
The bounded blue/neutral reference retains the existing Opendoor visual style.

Saved locally on the existing `codex/work`, preserving unrelated changes. No live
ticket, working browser tab, service or skill source was operated. Static UI
changes need a convenient refresh; the verified live-local-source endpoint takes
effect only after a separately authorized idle restart. GitHub publication remains
with the existing 7 p.m. America/New_York synchronization.

Validation: 1,017 isolated Python tests (one skipped), the saved-wording model/UI
checks, submission handlers, existing call-macro/recognition checks, compact
workspace and call-macro UI fixtures, 17 routing/nine fast-path cases, source
snapshot parity, JavaScript syntax and whitespace checks pass. Browser fixtures
use fresh headless browsers and synthetic loopback transports, not working Chrome.

# Compact ticket controls and quieter status messages — November 20, 2026

The composer no longer contains an expanding approved-macro library. A small
`Macros` control opens a bounded, searchable dialog with its own scrolling
results and close button. The library loads on demand, retains its filters,
copies approved wording verbatim, and never inserts, sends or posts it. Escape
returns focus without clearing the unsent request or changing the selected chat.
The styling keeps the existing Opendoor blue and neutral palette.

Disposition/review and Done/Next open ticket use a compact action bar. Routine
submission receipts live under `Details`; opening them does not enlarge the
composer. Missing-field guidance and uncertain-submission verification remain
visible, with the same ticket/version, stale-control and exact-approval guards.
Ticket escalation choices and read-only utilities share a wrapping toolbar;
the escalation action is still selectable before handoff. Completed tickets no
longer repeat the inactive/no-draft banner above saved drafts, but real assignment
blockers remain visible. A completed status is still not proof of a message or
note submission.

Correction receipts now show one collapsed status line instead of a duplicate
heading plus automatically expanded diagnostics. Save conflicts, paths and
verification details remain available on expansion. This is presentation only:
it does not clear attention, retry a save, claim verification, or hide independent
posting failures, missing-fact questions or unsent-note warnings.

Validation: the new isolated `scripts/test_compact_workspace.mjs` covers five
window sizes, both themes, bounded library scrolling, exact copy, focus/Escape,
unchanged drafts/input, compact completed controls and assignment/save states.
The dock, correction-deliverable, source-save-outcomes, adaptive-composer,
live-message, direct-source-save, automatic-correction, handoff-layout,
ticket-submit and preflight browser fixtures pass. Also passed: 1,011 isolated
Python tests (one skipped), submission handlers, macro-library model checks,
17 routing/nine fast-path cases, JavaScript syntax and whitespace checks. The
indexed publication guard passes but does not validate unstaged/untracked work.
Browser tests used the existing cached Playwright installation via `NODE_PATH`,
fresh headless browsers and synthetic loopback servers, never working Chrome.

The broader UI sweep is not entirely green: `test_draft_tabs.mjs` fails its strict
expanded-connection-warning viewport-edge check (the observed textarea bottom was
0.36 px beyond the viewport; a diagnostic tolerance run continued to a separate
unmatched-message expansion assertion); `test_draft_first_save.mjs` times out on
its pending-save Edit/editor selection; and `test_ticket_completion.mjs` times
out awaiting a transient second-handoff label. These are recorded, not claimed
passed or established as pre-existing. No unrelated behavior was changed to
make those checks green.

Saved locally in canonical `samgutierrez96/skill-router` on existing `codex/work`,
preserving unrelated work after reviewing fetched upstream history. No live
customer action, production-state access, active-tab reload or service restart.
The static changes activate on the user's next convenient refresh. Commit, push
and main integration remain with the scheduled 7 p.m. America/New_York sync.

# The waiting queue ages to the top — November 20, 2026

Sam asked for work that has been waiting on a response for a long time to sit at
the top, and for the same rule across every workflow because the list is worked in
order. The conversation list now opens with one `Waiting on you` section:

1. verified unanswered customer messages, longest wait first, so the customer who
   has waited longest leads and a fresh reply is still never buried;
2. everything else waiting on a person — a ticket whose live Zendesk status is
   New/Open, and a question this app asked that has not been answered — also
   longest wait first.

Completed work follows in the dated work log, newest first, with solved tickets
keeping their own solve time. Explicit pins still lead everything.

Only a live Zendesk read establishes the waiting state, and that is what makes the
rule safe. On the saved history the stored inbox summary claimed 47 open tickets;
a live status read returned 132 closed, 7 solved and exactly one open. Driving the
queue from the saved summary is precisely what used to hold completed work under
40-plus stale rows. A reloaded or unavailable hint keeps its recorded timestamp for
display but never creates waiting priority, and a verified solve or close ends the
wait even when the last public message was the customer's.

Two reversals ride with this and are each easy to flip back. A stale open ticket
whose activity predates completed work sits above it again, but only while a live
read says Zendesk is still waiting on an agent. And inside the customer-reply queue
the longest wait now leads instead of the newest message, which reverses the
`newest thing that came in belongs at the top` rule for replies while leaving every
other arrival newest-first.

Checked against the saved history with live status and reply reads: the queue opens
with the one genuinely open ticket carrying an unanswered customer message and five
aged questions from November 10-17, and the previous evening's solves sit at rows
eight onward, each still dated at its own solve time.

Saved locally in canonical `samgutierrez96/skill-router` on the existing
`codex/work`, with unrelated work preserved. Page-only: `history-view.js` is served
statically, so a normal safe refresh activates it and no service restart is needed.
The Zendesk reads used for checking were read-only status and reply activity against
the local app; no ticket, comment, status or message was written, and no working
browser tab, runtime state, skill source or service was operated. Commit, push and
main integration remain with the scheduled synchronization.

Validation: all 27 plain-node suites pass, including the four rewritten ordering
suites (`test_history_view`, `test_latest_activity`, `test_reply_priority`,
`test_ticket_queue_order`), the isolated Python suite (987 tests in the run recorded
here), `test_submission.mjs`, the 17
routing and nine fast-path cases, `check_publication.py` and `git diff --check`. The
four Playwright suites that assert sidebar order (`test_ticket_inbox_sidebar`,
`test_home_activity`, `test_reply_priority_ui`, `test_inbox_controls`) were updated
to the new headings and queue order but not executed here: Playwright is not
installed in this workspace. No check performs a live send or post.

# The conversation list is the advocate's work log — November 20, 2026

> Extended later the same day by "The waiting queue ages to the top": waiting work
> is now collected into one `Waiting on you` section above the work log, ordered
> longest wait first. The dated work log, the retained solve time and the 4 a.m.
> work day described below are unchanged.

Sam reported that the tickets he had just solved were not at the top of the
conversation list, while escalations and a call note sat above the single open
ticket, and asked for the list to carry the solve time rather than the time the
customer's message arrived. Two rules produced that. Solved and closed tickets
were pushed into a `Solved tickets` section below every active row, which in a
list of several hundred rows put the work just finished out of sight; and a
ticket's row time dropped back to the customer's older message time whenever the
status read was not fresh.

The list is now the advocate's own work log. After explicit pins and the verified
`Needs response` section, every conversation sorts by its own activity time, and a
solved ticket keeps its solve time under its own date heading instead of being
filed away. Its `Solved` pill still marks it as finished, and attention,
outstanding receipts and posting state are untouched.

`HistoryView.activityTime` also keeps a Zendesk timestamp already read for a
ticket when the hint goes stale or a later read is unavailable, so a ticket solved
today no longer reverts to the customer's message time between reads. Retention
only replays a value Zendesk itself returned for that ticket; a local draft or
completion still cannot manufacture recency, an unusable timestamp still falls
back to the saved inbox summary, and a verified requester message time remains a
floor under its own conversation. `HistoryView.dateGroup` now runs the display day
from 4 a.m. to 3:59 a.m. local, so an evening session that runs past midnight keeps
reporting the day the advocate is working instead of splitting at midnight — the
reason 9 p.m. work read as `Yesterday` at 1 a.m.

This keeps Sam's standing requirement that new arrivals sit above solved history.
Explicit pins and the verified `Needs response` section still lead, and any row
whose own activity is newer than a solve still sits above it. What changed is the
boundary for an *older* active row: the November 19 rule read "solved below all
active work", which in a list of several hundred conversations put completed work
under 40-plus tickets whose own activity already predated it — the solves were
still in the list, but out of sight. "Active" is therefore narrowed to work that is
actually new or waiting on the advocate; a stale open ticket whose last activity is
older than the completed work now sorts by its own time instead of outranking it.
This is a deliberate, reversible boundary rather than a dropped requirement:
restoring "every open ticket above completed work" is a one-term change in
`newestFirst`, paid for by pushing solved work back down the list. Pins,
needs-response priority, status verification and the no-manufactured-recency guards
are unchanged and still enforced.

Checked against a local copy of the saved conversation history with live status
reads: the tickets from the most recent evening session moved into the top rows,
each carrying its own solve time under one date heading. The existing model suites
were rewritten to the new contract rather than left contradicting it.

Saved locally in canonical `samgutierrez96/skill-router` on the existing
`codex/work`, with unrelated work preserved. Page-only: `history-view.js` is served
statically, so a normal safe refresh activates it and no service restart is needed.
No live ticket, working browser tab, runtime state, skill source or service was
operated or changed; commit, push and main integration remain with the scheduled
synchronization.

Validation: 27 plain-node suites pass, including the four rewritten ordering
suites (`test_history_view`, `test_latest_activity`, `test_reply_priority`,
`test_ticket_queue_order`), 985 isolated Python tests, `test_submission.mjs`, the
17 routing and nine fast-path cases, `check_publication.py` and `git diff --check`.
The two Playwright suites that assert sidebar order (`test_ticket_inbox_sidebar`,
`test_home_activity`) were updated to the new contract but not executed here:
Playwright is not installed in this workspace. No live send or post is performed by
any check.

# Button-driven merge-first follow-up — November 20, 2026

The v2 merge review retains the current unsent reply/note privately, holds ordinary
submission while the merge/decision is unresolved, and offers three post-verification
buttons: **No further response needed**, **Review reply & solve**, and
**Review internal note**. No-response is local only: no model, public message,
additional note, status change or reassignment. Known IDs and draft text are reused;
typing remains available for an unknown ticket or a deliberate wording edit.

The review branches use the existing project-native draft-only flow with a fresh
destination snapshot and retained source context. They never remerge or silently
take ownership. A destination-assignment/access blocker stops drafting. The result
is opened on the continuing ticket in the existing disposition/submission controls:
reply-and-solve proposes a verified Solved option for final review, whereas note-only
keeps status unchanged. Required options still need the operator's actual choices.
The final exact-payload confirmation is still the only send/post action.

`merge_followup.py` owns phase/receipt coordination, not a second sender. Existing
TicketActions/NoteActions own destination submissions and verification. Merge,
draft and outbound receipts stay separate; pending work is recovered rather than
replayed. Cancellation/superseded unsubmitted reviews release only their local
hold. A no-response choice retires a previously prepared handoff approval. Late
results remain tied to their original ticket and never navigate another active
chat. Original and destination draft history is preserved.

This is local source work on `codex/work`, preserving unrelated changes. Validation
uses synthetic lifecycle/HTTP tests and isolated headless browsers, not customer
merges, sends or notes. The runtime advertises `zendesk_merge_followup`; an older
running server cannot enable the new review flow until an authorized idle restart.
GitHub publication remains with the existing evening synchronization task.

# Exact-ID Zendesk merge review control — November 19, 2026

The existing Suggested ticket merge card now includes **Merge tickets…**. Its
dialog accepts exact source/destination ticket numbers even when Zendesk has no
suggestions. Opening it is inert. **Preview merge** reads both records and a
bounded conversation excerpt; the operator reviews direction, statuses, private
reason and permanent source closure before the separate **Confirm merge** action.
The destination keeps its current status; reopening is not silently added.

`ticket-merge.js` / `.css` own the UI. `/api/zendesk-merge` and `zendesk_merge.py`
bind a short-lived approval to the selected saved chat, exact pair, note and
operator connection, with durable duplicate/uncertainty receipts. The narrow
`merge_connector.py` bridge calls the same guarded `merge_tickets` and
`get_merge_status` MCP tools, with no model turn or duplicate REST merge code.
Its SDK interpreter comes from the registered local connector console launcher.
The existing identity-pinned Router operator connection is required; credentials
remain in process memory/environment, not arguments or responses. Cookie/browser
fallback is not introduced for this control. Receipt data stays under `.runtime`.

**Check result** is read-only and never repeats a merge. Stale conversations,
changed selections, expired approvals and changed connections cannot be silently
submitted. Rendering/restoration does not submit; late results keep their exact
ticket binding and never overwrite unsent drafts or switch the selected ticket.
The old manual guide remains available. An updated static page against an older
running server reports the activation gap instead of pretending a merge happened.

Synthetic HTTP, lifecycle, real-SDK/fake-MCP and isolated headless UI tests cover
these paths. No customer operation is replayed by tests. Changes are local on
`codex/work`, with unrelated work preserved; live-server restart/activation needs
explicit idle-service permission. GitHub publication remains with the scheduled
integration task. This app code does not contain customer merge examples.

# Zendesk ticket activity leads the conversation queue — November 19, 2026

> Superseded November 20, 2026 by "The conversation list is the advocate's work
> log": solved and closed tickets keep their own solve time and date heading
> instead of staying below every active row. Pins, reply priority and the
> no-manufactured-recency guards in this entry still apply.

The conversation list now mirrors the Zendesk inbox for ticket work: the ticket
itself is the newest thing to work when it just arrived, was just answered or
was just solved, however old the customer's message is. Sam asked for this
directly — the queue is the Zendesk inbox, and the newest thing that came in
belongs at the top, including a ticket whose customer wrote yesterday but that
only landed in the queue today. This deliberately replaces the earlier rule that
ignored Zendesk's general update/solve timestamp; those ordering assertions were
rewritten rather than left contradicting the queue.

`HistoryView.activityTime` now leads with the ticket's own Zendesk timestamp: a
fresh live status read (`/api/zendesk-status`, preferred) or the saved inbox
summary (`/api/zendesk-review` discovery) while that read is unavailable, with
the ticket's creation date and retained local starts kept only as fallbacks.
Nothing else about placement changed, and each guard that keeps the list honest
still holds: pins lead, a verified unanswered customer message keeps its
"Needs response" section, solved and closed tickets stay below active work, a
local draft or completion cannot manufacture recency, an unusable, stale or
unavailable status read cannot either, repeated polling never moves a row, and
input order never decides the result. Non-ticket conversations (call notes,
escalations, merges, verifications) keep their existing recency rule, which Sam
confirmed was already correct. The row's displayed time follows the same value,
so a ticket solved today reads today.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work` without
a commit, push or integration. Page-only: a normal safe refresh activates it and
no service restart is needed. No live ticket, working browser tab, persisted
runtime state or skill source was operated or changed.

Validation: `node scripts/test_ticket_queue_order.mjs` and
`node scripts/test_latest_activity.mjs` reproduce the previous ordering rule and
pass with the new one, including the stale-solve fallback and the local-draft
guard. All 24 plain-node suites that do not need Playwright pass, as do the
isolated Python suites (one pre-existing `test_source_catalog` failure from a
missing `yaml` dependency), `scripts/check_publication.py`, the 17 routing and
nine fast-path cases and `git diff --check`. The Playwright suites were not run
here; their ticket fixtures carry no Zendesk update timestamp, so this rule
change does not alter their expectations.

# Merged duplicate requester records keep their customer message — November 19, 2026

A ticket's newest public comment can be authored by a different Zendesk user
record than the ticket's `requester_id` while still being the same person. After
a user merge the already-posted message keeps the deactivated duplicate as its
author and the surviving record becomes the requester. Requiring exact
`author_id == requester_id` could not see that message, so the message-bound
automatic-draft scheduler never started for that ticket, the deliberate Draft
reply preflight refused it as unverified, and the conversation filed itself by
the ticket's own creation date instead of a verified customer message.

`ticket_activity.read_activity` and `zendesk_review.read_ticket` now accept
exactly that case. One bounded, allowlisted roster read runs only when the newest
public message is not already the requester's own; Zendesk's bulk user read omits
a deactivated record, so a requested id missing from it is read individually. An
author counts as the requester's side only when the record resolves to an
end-user whose normalized name matches the requester's and who is not the
ticket's assignee. An agent, a different person, a missing record or an
unavailable roster keeps the strict rule, so an unverifiable identity never
widens what the queue, the reply priority or the automatic draft may act on. The
accepted records travel to the interface as `ticket.customer_author_ids`, so the
reply rail, the missing-message reason and the draft preflight share one
identity decision instead of re-deriving it from a raw id comparison.

Ownership, assignment, private-comment, duplicate-attempt, unsaved-edit, send and
post guards are unchanged, and nothing here sends, posts, assigns or marks
anything read. This change adds message recognition only; the queue's recency
rule is the separate section above. Submission threading for such a ticket was
left untouched.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work` without
a commit, push or integration. This one is not page-only: the four Python
modules are imported by the running service, so it takes effect after the local
service is restarted, and the interface change loads with a safe refresh. No
working browser tab, live ticket, persisted runtime state or skill source was
operated or changed; the live reads used for verification were read-only.

Validation: 964 isolated Python tests run; the only error is the pre-existing
`test_source_catalog` configuration-parser case that fails in this environment
for a missing `yaml` dependency, untouched by this change. New synthetic
regressions cover the merged same-name duplicate, an agent author, a different
person, an unavailable roster, one roster read per batch and the accepted
`customer_author_ids` payload for both readers. `scripts/check_publication.py`,
the 17 routing / nine fast-path regression cases and `git diff --check` pass.
`node scripts/test_submission.mjs` still fails in the pre-existing harness gap
where it evaluates `renderOutput` without index.html's `ticketPriority`
element; this change does not modify index.html. The Playwright browser suites
were not run here because bundled Playwright is not on this machine's
`NODE_PATH`.

# Ticket-merge notice first in the reader — November 19, 2026

The existing Suggested ticket merge card now leads the entire ticket reader,
ahead of missing-requester panels, refresh errors, sending blockers and drafts.
Previously it led only `#output`, below those other sections. A single card moves
to a priority slot; its original output still owns its lifetime, ticket binding,
stale hiding and completed-ticket history. Source/destination, actual reported
blocker, unverified status, supplied links and the owner-sourced guide are kept.
No matching logic, send eligibility, merge action or workflow procedure changed.

New recommendations start at the top even after a scrolled prior response;
draft tabs begin there too unless restoring a deliberate reading position.
Unchanged presentation does not reset scrolling. Draft edits, unsent input and
independent blockers remain intact. Replacing/hiding a result or changing its
ticket removes the promoted next step; completed tickets show it only within
their explicitly opened historical drafts. Merge-only responses are supported.
The interface reuses existing Opendoor type, theme colors and card controls.

The new first-reader assertion reproduced the reported failure before the fix.
The expanded synthetic merge suite passes with missing requester evidence,
saved reopening/reload, both draft tabs, new/unchanged scroll behavior, unfinished
edits, both themes and desktop/tablet/mobile sizes. Completion, missing-message,
direct-draft-save and preflight suites pass. All 964 isolated Python tests,
submission checks, 17 routing/nine fast-path checks, syntax and whitespace checks
pass. The publication guard passes for indexed files only, not untracked pending
work. Two broader existing suites remain red: `test_draft_tabs.mjs:101` (draft
width) and `test_ticket_switch_layout.mjs:98` (input geometry). Both fail at the
same assertions with this priority change disabled in the isolated fixture;
neither unrelated check was weakened or reported as passing.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work` after
fetching/reviewing origin/main `03e538d` and origin/codex/work `851ea51`, preserving
unrelated pending work. No customer records, live browser, runtime state,
workflow source or service was changed. No new merge-process skill was created;
that remains the user's next step. Preserve unsent text before the next ordinary
page refresh to load the static fix; no restart is needed or was performed.
GitHub publication and main integration remain for the scheduled sync.

# Fresh inbox refresh and first-choice workflow filtering — November 19, 2026

Background sidebar renders no longer replace the workflow selector's options.
Existing options stay mounted, and count/label updates wait until the focused
native selector closes, so polling cannot invalidate the operator's first
selection. Choosing Zendesk immediately starts the existing read-only inbox
discovery; it does not open a ticket, switch the selected conversation, or replay
an action.

An explicit Refresh or pull-to-refresh behind an older background poll now
queues one fresh discovery and forced reply-check pass after that poll. Multiple
refreshes share that pass, background ticks share pending work, and a newly
reported rate limit is still honored. This prevents Refresh from completing
with a list captured before the operator requested it or silently inheriting a
background unchanged-message shortcut. Drafting permissions and the existing
message-bound automatic-draft scheduler are unchanged.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work` after
fetching/reviewing remote history and preserving the existing local work. The
attached recording was reviewed locally; none of its customer data was copied
into source or fixtures. No working Chrome tab, live ticket, persisted runtime
state, service or skill source was operated or changed. This page-only fix loads
with a safe refresh when idle; no service restart is needed. GitHub publication
remains with the scheduled synchronization.

The new model and full-page synthetic regressions reproduced the stale-refresh
and selector-rebuild failures before the fixes. Run
`node scripts/test_ticket_inbox_sync.mjs` and, with bundled Playwright on
`NODE_PATH`, `node scripts/test_inbox_freshness.mjs`. The browser fixture covers
two arrivals behind a held old poll, newest-first display, one-choice Zendesk
discovery, deferred counts, stable option identities, the pull gesture and
preserved selected record/output/unsent text. It launches a separate headless
browser, rejects external traffic, and never attaches to working Chrome. Optional
`INBOX_FRESHNESS_METRICS` stores content-free fixture timing outside the repository.
This verifies the application behavior, not the contents of the live Zendesk
inbox. The broader live-message browser suite still reports its previously
documented horizontal-overflow failure at line 107; it is not part of this fix.
All 959 isolated Python tests, submission handlers, 17 routing/nine fast-path
cases, inbox controls, inbox/sidebar integration, multi-workflow filtering,
automatic-message drafting, queue-order, syntax and whitespace checks passed.
The indexed-file publication guard passed; no commit, push or integration ran.

# Readable reply rail and nonblank missing-message tickets — November 19, 2026

The reply rail's collapse-width rule also applied to its invisible resize
handle, stretching the 11px divider over the whole conversation. It intercepted
scrolling, text selection and the close control. The handle is now excluded;
its real hit area stays narrow, and resizing updates the owning grid track as
well as the panel's contents and saved width. Narrow drawers release desktop
child minimums instead of clipping their reading surface.

A successful ticket read with no verified public requester message no longer
discards the whole workspace. Router shows the ticket subject/details, the
public conversation actually retrieved, and a specific reason for missing
customer evidence (private-only comments, no comments, unavailable preview or
unverified requester). Check again uses the existing read-only refresh. The
existing deliberate Draft reply path can review the full ticket; automatic
message/identity/assignment guards are unchanged. Private comments stay out of
the public thread. Missing-message explanations and their accurate refresh
status remain outside collapsed draft Details, including after a manual draft.
New verified messages restore the normal display without replaying a request.

Saved locally in the canonical application workspace on `codex/work` after
fetching/reviewing remote history and preserving existing pending work. The
interface reuses current Opendoor typography, palette and controls. No skill
source, live ticket, working browser tab, runtime state or service was changed.
This is a front-end-only correction: load it with a safe page refresh when idle;
no service restart is needed. GitHub publication remains with the scheduled
synchronization. The underlying contents of an individual live Zendesk ticket
were not re-read or repaired by this maintenance task.

Validation: both new failure cases reproduced before their fixes, including a
separate regression for the saved-width/real-panel mismatch. Targeted rail,
missing-message, preflight, ticket-entry, customer-chain and automatic-drafting
browser suites pass using synthetic data and a separate headless browser.
Coverage includes real wheel scrolling and pointer resizing, 320px/390px
drawers, visible private/empty/unknown-requester reasons, failed reads,
assignment restrictions, deliberate ticket-bound drafting, unsent composer
preservation and recovery when a verified customer message arrives. Desktop
and mobile light/dark previews were visually inspected. All 959 isolated Python
tests, submission checks, 17 routing/nine fast-path cases, inbox/queue checks,
JavaScript syntax and whitespace checks passed.

The broader UI run is not wholly green: `test_ticket_live_messages.mjs:107`
still reports the previously documented conversation-body horizontal overflow;
`test_ticket_review.mjs:422` reports narrow draft overflow; and the untouched
`test_ticket_empty_state.mjs:130` attempts to click the hidden generic fallback
after a failed preflight. The latter also reproduces with the old missing-preview
return and presentation rules restored in memory. These separate checks are
not represented as passing or covered by this correction. No publication,
live sends/posts, customer test prompts or working-Chrome attachment occurred.

# New ticket arrivals above solved history — November 19, 2026

> Superseded November 20, 2026 by "The conversation list is the advocate's work
> log": there is no separate `Solved tickets` section any more, and solved work
> sorts at its solve time under a real date heading.

The earlier activity sorter treated local draft completion and Zendesk's general
update/solve timestamp as ticket recency; the old regressions explicitly expected
completed tickets to jump above arrivals. That was the wrong contract for the
operator's queue. This correction supersedes the November 18 cross-lifecycle
ordering below, while retaining explicit pins and verified unanswered-reply
priority from the November 19 reply-queue correction.

After pins and the Needs response section, active conversations remain newest
first, with solved/closed tickets in a separate Solved tickets history section.
Ticket recency uses the existing inbox read's actual `created_at` plus verified
requester-message time, not draft completion or a general status update. Creation
metadata is retained with inbox summaries without changing conversation versions,
drafts or action state. Legacy records use their earliest retained local start
until refreshed creation metadata is available. Stale solve hints retain display
placement only; confirmed completion, attention and action guards are unchanged.
New arrivals, status changes and sorting never select a ticket or replay work.

Saved locally in canonical `samgutierrez96/skill-router` on `codex/work` after
fetching/reviewing remote history and preserving unrelated work. Activation needs
an explicitly approved idle-service restart for creation-metadata propagation
and a safe page refresh with unsent work preserved. Neither was performed; no
live browser, ticket, customer read, send or post was operated. GitHub publication
remains with the scheduled synchronization.

Validation: the new synthetic queue regression fails before the fix and passes
afterward; 959 isolated Python tests, submission checks, 17 routing/nine fast-path
cases, six display/sync model suites and five full-page synthetic browser suites
pass. Coverage includes arrival versus draft/solve recency, separate solved
history, reopen, reload/offline hints, retained creation evidence, pins, reply
priority, focus/pointer safety and unsent-work preservation. Older contradictory
ordering assertions and a stale refresh-heading expectation were corrected.
JavaScript syntax and whitespace checks pass. Browser tests launch isolated
headless fixtures with bundled Playwright, never working Chrome.

# Follow-up auto-drafting is independent of instruction-save outcomes — November 19, 2026

A completed request's blocked, unverified, pending or cancelled reusable-source
save no longer prevents automatic drafting for a verified new customer message.
The existing message-bound scheduler starts the normal reply/internal-note draft
without an extra Draft reply click. The separate source-save warning and its
original receipt remain visible after drafting and reopening; a new draft never
settles that save or retries it. Current same-ticket work, unsaved draft edits,
composer text, visibility, ownership, fresh-message and duplicate-attempt guards
remain unchanged. Sending and posting still require the existing manual review.

Saved locally in the canonical application workspace on `codex/work` after
fetching/reviewing repository history and preserving unrelated work. This is a
page-only change: a normal safe refresh activates it without a service restart.
No working tab, live ticket, service or skill package was operated or changed.
GitHub publication remains with the scheduled synchronization.

Validation: the new full-page synthetic regression reproduced the blocked-save
failure before the fix and passes afterward for all four unresolved outcomes,
active-correction exclusion, readable incoming messages, hidden obsolete drafts,
retained source warnings, no source-save replay and reload-safe deduplication.
All 957 isolated Python tests, scheduler/submission checks, 17 routing/nine
fast-path cases, source-save-outcome, ticket-entry, correction-recovery and
composer-draft browser suites pass. The broader live-message browser suite still
fails its existing horizontal-overflow assertion at line 107, reproduced with
the previous guard restored in memory as well; no layout change is included.
Browser suites use a separate headless synthetic fixture, never working Chrome.

# Drafting turn answers the disposition question — November 19, 2026

The ticket drafting turn now answers the operator's disposition question in the
same turn that already reads the ticket, so Disposition fills from work that was
already done instead of starting a second model turn. Router supplies the live
form catalog and the ticket's current choices as read-only evidence beside the
existing ticket evidence; the registry-selected Zendesk project's own rules define
the small machine contract; and the suggestion endpoint returns that chain only
after re-validating it against the same live IDs, option values, visible branches
and existing selections. A missing, unparseable, stale or rejected chain falls
back to the existing live suggestion turn, and every returned choice stays
operator-editable. The drafting turn pays one bounded live form/status read, which
also warms the form cache the Disposition screen uses.

The chain rides outside the two copy boxes in a `zendesk-disposition` fence that
Router strips before the draft is stored or displayed. It never becomes a third
copy box or card, never appears in a saved draft or history entry, and authorizes
no send, post, status or assignment change; the exact write review and approval
path is unchanged. An empty selection is still a considered answer, not a failure,
and the local metrics distinguish a reused draft-time chain from a live turn.

The contract lives in the owning Zendesk package: its project rules, the copy-box
section of `SKILL.md` and the portable `ENTRY.md` all state that the fence is a
machine hint for the operator's form, never customer- or agent-facing text. Router
adds transport and evidence only: no contact taxonomy, classifier or workflow rule.
The Zendesk working source, its canonical mirrors and the agent-skills inventory
hashes were reconciled together.

Saved locally. Sam explicitly approved reloading the app, so the exact port-4178
service was restarted while idle (no run, ticket chat or workflow was in flight,
and the restart was verified before any new request). The restarted build reports
`zendesk_disposition_contact_evidence` and `zendesk_draft_time_disposition` on its
runtime capability list, and all 585 saved conversations and 278 ticket chats
loaded afterwards. No working tab was reloaded, no live Zendesk read or write,
send or post occurred, and publication remains with the scheduled evening
synchronization. Live model compliance with the new contract and the real
end-to-end timing are not yet measured.

Validation: 944 isolated Python tests, including new coverage for extraction,
draft-time reuse, stale and rejected chain fallback, the optional-read degradation
and the drafting-path prompt/strip wiring; the full-page synthetic submission
suite; submission handlers; 17 routing and nine fast-path cases; JavaScript syntax;
whitespace checks in all three repositories; the indexed-file publication guard;
and a full zendesk-package inventory reconciliation. No live model-quality or
production-latency claim is made.

# Faster disposition suggestions and contacts — November 19, 2026

The read-only disposition suggestion no longer waits for the Disposition dialog.
A mounted, ready draft starts one proposal as soon as the ticket form and drafts
are loaded, so opening Disposition shows a filled chain instead of a wait the
operator has to sit through. Opening still runs the same path, the one-automatic-
attempt-per-mounted-draft guard is unchanged, an uncertain or discarded result
still needs the explicit **Suggest full disposition** retry, and nothing is
submitted by arriving early. The dialog never opens itself.

The proposal now carries the ticket's contacts. Every retained message is
labelled with its author's resolved name, email and role, and the requester plus
CC, followers, collaborators and assignee are supplied as participants from one
bounded `users/show_many` read inside the existing allowlist. Point of Contact
names a person, and `author_id` numbers alone never identified one, which is how
a suggestion could return without the contact a customer reply is routed from.
The prompt now states that Point of Contact is required before review, still
selected only from live Zendesk options; unsupported or ambiguous choices stay
blank, and choosing a contact stays operator-editable.

Suggestions also reuse the ticket form the operator's open Disposition screen
already loaded, instead of forcing another `ticket_forms` + `ticket_fields` +
`custom_statuses` round trip for every request. The live form ID, option values,
visible branches and ticket stamp are still validated, and an existing choice is
still never overwritten. No contact taxonomy, keyword classifier or workflow rule
was added to Router; judgment stays with the registry-selected Zendesk project.
Recorded suggestion latency now lands in the local run metrics as route
`zendesk-disposition`, so the operator-visible wait is measurable.

Saved locally on the existing working branch; no service restart at the time
(both this change and the later draft-time entry are activated by the idle
restart recorded in the entry above), no working-tab
reload, customer lookup, live Zendesk read or write, send or post occurred, and
publication remains with the scheduled evening synchronization. The attached
screen recording could not be opened from its protected temporary path, so this
change set is based on the code paths and the recorded run metrics, not on
framing the operator reported. Model thinking time is not reduced here: the turn
moves off the operator's wait rather than becoming faster, and a per-call
reasoning/model lane for the suggestion remains an open option. The follow-up
entry above removes the second turn for the common ticket-draft path.

Validation: 937 isolated Python tests, the full-page synthetic submission suite
including the new early-suggestion assertions, submission handlers, 17 routing
and nine fast-path cases, JavaScript syntax, the indexed-file publication guard
and both whitespace checks passed. The disposition tests now pin the resolved
participant identities, the single bounded identity lookup, and reuse of the
already-loaded form. No live model-quality or production-latency claim is made.

# Profile rechecks and retained decision buttons — November 19, 2026

Shared pending-question recovery now recognizes bulleted/numbered questions, not
just paragraphs. Explicit binary alternatives retain their exact question scope;
caller confirmation cannot answer a separate phone-relationship decision. Notes,
retained tasks and Escalations use the same controls and collapsed original
response. Unknown facts keep text entry; viewing saved work performs no action.

An explicit Escalations `check again`/Recheck saved request runs one read-only
turn in the original native session. Changed guidance is refreshed from the exact
registered source and project rules only when needed, retaining original scope
and receipts. The owning Escalations source governs affected-profile reads and
requires stopping on remaining choices or a concrete read blocker. No mutation
is authorized by rechecking. Generic go/proceed and action buttons cannot answer
unresolved questions. Stale-guidance recovery now offers Recheck saved request,
not Post it or instructions to start a new case. Routine matching cases gain no
model turn, record lookup or output from this recovery path.

Saved locally on the existing Router and agent-skills branches, with active and
canonical skill copies/inventory hashes reconciled. No service restart, working
tab reload, customer lookup or external send/post occurred. Backend activation
still needs an explicitly authorized idle-service restart; publication remains
with the scheduled evening synchronization. Tests use isolated synthetic state,
mocked owner responses and a separate headless browser, not live model/connector
compliance or measured production latency.

Validation passed: 935 isolated Python tests, a subsequent 60-test focused
recovery/action-guard run, submission/confirmation checks, 17 routing/nine
fast-path cases, and headless pending-outcome, saved-choice, structured-name and
runtime-refresh fixtures. The saved-choice fixture was reconciled with the
already-established labeled First name/Last name fields and explicit submit,
instead of its obsolete hidden-textarea expectations. Inspected synthetic
desktop/mobile previews retain the existing branded theme/control layout.
Skill validation, active/canonical hashes, indexed-file publication guard and
both repository whitespace checks passed; no commit or push was performed.

Activation follow-up: Sam explicitly approved the idle restart. The first final
check detected a new connection and left the service running; a later verified
idle window allowed one graceful restart with the original launch configuration.
The replacement is healthy and advertises `escalation_read_only_recheck`.
All 8,684 non-log/action-state fingerprints remained identical. Served interface
and shared question-recovery files match the saved sources. No working tab was
reloaded and no saved case, recheck, send or post was replayed. The existing
Recheck saved request button can now use the loaded backend fix; this activation
does not establish the outcome of a future live case. GitHub sync remains pending.

# Predictive wording and routine note-post latency — November 19, 2026

Macro suggestions now sit below the composer in a compact horizontal strip,
with at most three ordinary suggestions (five for explicit slash lookup). Each
shows its actual wording and highlights words from the current clause. They are
optional writing assistance, not workflow actions. Tab/click accepts; arrows plus
Enter accepts an explicit selection; otherwise Enter keeps the existing Run
shortcut. Caller/draft binding, undo and pending-question guards are unchanged.
Layout uses the existing Opendoor theme tokens and was inspected in isolated
desktop/mobile light/dark previews, never the working browser.

The inventory-owned Notes and account-merge sources now make contact audits
conditional on an XA-reported issue or concrete conflicting/extra-contact
evidence from required reads. An otherwise resolved unique caller match does not
need proof of complete contact lists, an activity-history search or a browser.
Actual duplicate classification, independent identity/email choices, surviving
customer verification and uncertain-write protections remain. The routine
MCP-only path has a 15-second target, not a verified production latency guarantee.

Validation: 930 isolated Python tests, submission checks, 17 routing and nine
fast-path cases, macro/recognition/escalation checks and full-page isolated
keyboard/layout regressions passed. Notes' 37 offline fixtures and both changed
skill validators passed; active/canonical source hashes agree. The indexed-file
publication guard and whitespace checks passed. No model acceptance test, live
post, browser attachment, service restart or working-tab reload was performed.
Saved locally on the existing branches for the scheduled evening GitHub sync.
Preserve unsent work before manually refreshing the page for the client changes.

# Direct corrections to verified posted notes — November 19, 2026

Direct fix/correct/update/edit requests now use the existing exact-body MCP
update path for the selected call's verified original note, without another
Post it. Case-only edits skip reusable-source planning; drafting still follows
the current inventory-selected skill and project overrides. The update transport
uses the retained receipt, not browser navigation or repeated identity lookups.
Only the latest verified body can establish a no-op, so restoring older wording
still updates a newer version. Draft-only/negated/conditional requests, missing
or ambiguous receipts, changed property/record links, uncertain outcomes and
stale/concurrent corrections remain protected. Unposted drafts never become
new customer notes from edit intent. Workflow instructions live in the Notes
owner, not a Router rule overlay. Synthetic tests exercise the HTTP entry,
unrelated active callers, reload-safe gates, operation traces and unstated-timing
rejection; no model-quality or live token-saving measurement is claimed.
Saved locally for evening synchronization. Activating changed server code
requires an explicitly authorized service restart; maintenance does not restart
the service, reload live work or replay the observed customer action.

Local validation: 929 isolated Python tests, submission and direct-MCP transport
checks, 17 routing and 9 fast-path cases, plus isolated saved-note/reload browser
tests passed. The owning Notes package passed 37 offline fixtures, 19 validator
tests and skill validation. All 14 Notes package/adapter copies and inventory
hashes agree. These are synthetic/local checks, not measured live token savings
or proof that the running service has loaded the changed server code.

Activation follow-up: Sam explicitly approved the restart. Confirmed the service
and all retained workflows/action journals were idle, then gracefully restarted
only the verified port-4178 process with its original configuration. The healthy
replacement launched the current source and serves byte-matched updated HTML.
All 8,686 non-log saved-state files retained identical fingerprints; the old
service and its worker processes exited. No customer action, saved conversation
or receipt was replayed/changed, and the working browser was not refreshed.
An operator refresh after preserving unsent edits loads the client update.
GitHub publication remains with the scheduled evening synchronization.

# Escalation macro coverage and source evidence — November 19, 2026

Escalation-specific topic recognition now covers Final Offer discussion/pending
questions, late/digital checkout, closing dates/documents, vendor invoices/payments,
property boundaries, wires/disbursements, post-close propane, OpsHub failures,
cancellation, disclosures and existing-escalation updates. It works in the same
New Chat, Notes and Escalations composer, without switching workflows or choosing
a recipient. Broader recognition outside the selected Escalations view requires
an explicit escalation cue. New topic-only keyword macros remain ordinary writing
fragments. Roles or bare targets alone never imply a Final Offer question.

`fo escalate hsa` and similar supplied-target shorthand produce a reason-only
hint that **keeps the entire original request**, including draft/send limits.
A clear escalation topic outranks accidental generic solution-prefix hits, but
explicit status reports and slash choices retain their separate handling.
Requested (sending unconfirmed), draft prepared (not sent), sent (no note-post
claim) and follow-up wording are visibly distinct. The new status entries require
an explicit matching report or slash choice; a topic alone never supplies them.
Asking for an update is not a claim that a thread reply was posted. Unconfirmed
sending is not treated as confirmed non-sending. Status text does not update any
receipt, workflow stage or customer record.

`escalation-macro-evidence.json` records hashes of reviewed wording and relevant
owning-source sections without copying routing policy or customer data. Source
checks resolve `xa-quick-slack` from the registry and established inventory,
verify active/canonical equality and inventory hashes, and require re-review if
the source sections or mapped wording change. No retired escalation brain,
plugin-cache rule overlay, fixed recipients/channels, policy timings or historical
case outcomes are imported. These are reviewed generalized fragments, not claims
of verbatim approved KB macros or a live audit of all business routing. Current
routing, coverage, existing-thread, identity and mutation-receipt decisions stay
with the owning Escalations workflow. The manifest is validation evidence, not a
runtime policy store or a per-keystroke freshness lookup.

Focused checks: `node scripts/test_escalation_macros.mjs`, the existing macro and
recognition suites, isolated full-page macro tests, and the safe Python
`test_request_macro_sources` suite. Tests use synthetic descriptions and targets;
no live send/post/draft/customer lookup is used. See `design/call-recognition.md`.
Saved locally on `codex/work`; publication remains with the scheduled 7 p.m. sync.
No working tab was refreshed or service restarted.

# Local similar-call recognition pilot — November 19, 2026

The existing composer now has a local, reason-only recognition fallback when
exact keyword/slash matching finds nothing (with the explicit escalation-topic
priority described above). Reviewed concepts and paraphrase
examples can connect descriptions such as checking one's own details with a
contact-information question, or putting in a bid with offer submission. The
`Similar call type` menu explains that choosing it **adds wording and keeps the
original draft**. It does not infer a completed solution, rewrite facts, claim
historical familiarity, submit a request or change workflow. Existing pending
reply controls and caller/draft guards keep precedence.

`Not this call type` hides that pattern for the bound draft context; this is not
yet persistent feedback or learning. Weak/competing/negated matches abstain.
The pilot uses bounded concept similarity, not a downloaded language model or
general-purpose embeddings. No customer history is read, no network/model call
is made while matching, and no recognition text or learned examples are stored.
Exact keyword/slash suggestions still work if the optional recognition script
is unavailable. Automatic learning and approved historical-example review remain
later stages, not delivered capabilities. See `design/call-recognition.md` for
the matching, privacy, UI, rollback and validation contract.

Saved locally in canonical Skill Router on `codex/work`, preserving unrelated
work. No working tab was refreshed, customer action replayed or service restarted.
The operator can load the static update after preserving unsent work. GitHub
publication remains queued for the scheduled 7 p.m. America/New_York sync.

# Reason and solution call macros — November 19, 2026

Offer/contact coverage correction: natural-language questions about placing an
offer, getting an offer, viewing an offer, whether a property has any offers,
and listing-agent contact information now have separate reason macros and
optional solution wording. The matcher previously required every non-ignored
word in the current clause to occur in a small keyword list; conversational
words and plural `offers` could eliminate every suggestion. Conversational
scaffolding and reviewed word forms now normalize consistently, and specific
label matches rank above generic property information. Articles before a caller
role (`an agent`) retain that role on insertion. Intent words and unknown facts
are not discarded, and seller Final Offer questions retain their existing path.
Reason/solution pairing follows a uniquely best reason even when a broader
property-information entry also matches. No offer URL, business routing rule,
availability assertion or implied completed action is added. Synthetic unit and
full-page checks cover these phrasings across new chat, Notes and Escalations,
including insertion, undo, original caller/context and no workflow requests.
Saved locally only; the working tab was not refreshed or service restarted.

Call notes, Escalations and an unticketed new chat have local autocomplete with
reasons and distinct, factual solution/action snippets. The initial Router-only
sample was insufficient coverage. The subsequent review uses the Obsidian
XA Post-Call Notes correction history (`xa-brain.md`) and existing TextExpander
library (`xa_snippets.csv`) in `Documents/Cowork/Projects/XA Post-Call Notes`,
cross-checking the relevant current inventory-selected Notes passages. The
historical digest is itself partial and includes superseded entries; it is not
the complete underlying conversation archive, a count of calls, or current policy.
No customer identifiers, case text or receipts are copied into the catalog.
This is a reviewed, extensible library, not a fixed cap, exhaustive frequency
ranking, or automatic ingestion of all history.
Type ordinary shorthand or `/` for up to five suggestions;
click or press Tab to insert. Arrow keys select an item, then Enter inserts it.
Enter with no selected suggestion only dismisses the menu; it never runs a
request while suggestions are open. Escape dismisses without clearing text.

Suggestions distinguish **Reason** from **Solution**. Type `scheduled final` to
choose a scheduled Final Offer call; after a Final Offer reason, `, sched`
prioritizes that solution. Other resolution wording covers walkthrough scheduling,
assessment cancellation, access and verification, property/dashboard links,
offer refresh, agent additions, disclosure delivery, inspection-results review,
digital-checkout confirmation, remote unlocks, incident/home-issue reports,
closing-document/date requests and escalation updates. A uniquely
matched reason also offers its related solutions; selecting a related solution
appends it without deleting that reason. None is selected automatically.

Past-tense solutions are operator-selected wording for work already performed,
not evidence that the Router performed it. Selecting a reason never supplies a
solution implicitly. Macros contain no customer-specific recipients, policies,
timelines or verification decisions, and insert no draft-only/operational
instruction block. The registry-selected owning skill remains authoritative.

Factual distinctions matter more than adding entries. A generic access code
does not become a lockbox code. An appraiser/inspector/buyer never receives the
agent-license wording; caller-specific verified-info selections retain the
current Notes sentence rather than combining unrelated rows. Sharing or receiving
an agreement does not mean the agent was added. Requesting a date/document is not
confirmation or delivery; a scam-report transfer does not prove a report was
filed; an already-scheduled walkthrough was not necessarily scheduled on this call.
The operator selects the action actually performed; menu display is not evidence
or authorization. Ambiguous policy-dependent timelines, access exceptions,
eligibility and routing are not copied from the old library into app code.

The earlier vague assessment explanation, invented dashboard refresh, generic
identity-plus-code combination and blanket access-to-Key-App routing have been
removed. Explicit caller wording is retained across typed/slash insertion; an
unknown caller defaults to caller, not seller. Names, team assignments and
case-specific outcomes are never borrowed from historical examples.

Natural-language insertion completes only the matching shorthand clause. Earlier
caller details, reasons and solutions remain unchanged; comma/semicolon/newline
and `and I`/`then we` boundaries support adding the next part of a note. An explicit
slash token expands in place; selections and unrelated prose are not erased.
Ctrl/Command+Z undoes an untouched insertion. The existing composer-draft save
is reused without a request/model call. Caller, selected conversation, draft
text/caret and view-version checks reject stale acceptance. Pending Notes,
retained-task and Escalation questions keep their reply controls; this menu does
not replace them. Existing-thread suggestions require a selected retained
escalation. Zendesk, Account merge and Agent verification are excluded from the
pilot. Selecting a suggestion never changes workflow or caller, submits,
sends, posts, merges or changes customer records.

New chat suggestions are independent of a previous caller's pending question or
unverified outcome. The previous caller's unresolved state remains saved; opening
that call still gives its reply controls precedence over request starters. This
is a composer-only fix and does not resolve, continue or replay the previous call.

Catalog maintenance in `request-macros.js` is limited to generalized writing
fragments. Business guidance stays in the inventory-selected owning source, not
this catalog. No saved conversation is rewritten, continued or posted by this
feature, and no background scan of live records occurs while typing.

Local checks: `node scripts/test_request_macros.mjs` covers vocabulary, separate
reason/solution discovery and clause-preserving insertion. With Playwright on `NODE_PATH`,
`node scripts/test_request_macros_ui.mjs` covers the actual page against isolated
synthetic endpoints, keyboard/click/undo behavior, stale callers/drafts, combined
topics, pending-question precedence, no workflow requests, mobile/desktop and
light/dark layouts. `MACRO_SCREENSHOTS=1` optionally captures synthetic previews
under ignored `.runtime/test-artifacts/`. The safe Python suite's
`test_request_macro_sources.py` checks the caller-specific verification sentences
against the inventory-verified current Notes owner, so wording drift fails a local
check instead of silently validating an old copy. It also guards against runtime
history imports and copying old policy timelines/contact lists into the catalog.
Existing submission, guide and adaptive composer checks and routing/fast-path
regressions remain available alongside these focused checks.
The Python checks depend on locally configured authoritative packages.

Saved locally on `codex/work`; GitHub publication remains with the 7 p.m.
America/New_York synchronization. No service restart or working-tab refresh was
performed. This is a static-page enhancement: load it with an operator-safe page
refresh after preserving unsent work; no backend restart is required.

# Labeled merge-name entry and retained answers — November 19, 2026

Shared Notes, retained Merge and Escalations controls now render **First name**
and **Last name** fields when an offered option requests a custom name/split.
The complete form sits in the conversation reading area instead of a compressed
sticky reply box. Identity and primary email remain independent choices; name
entry requires an explicit Submit answer with all requested fields present.
Parentheses and company text are transported exactly as typed. Selected answers
stay associated with their questions internally without exposing a generated
“Regarding…” script for the operator to rewrite. Switching a name option preserves
unsent name fields; stale/detached choices and duplicate runs remain guarded.

The shared account-merge owner, not Router, now specifies that an explicit custom
first/last pair or unambiguous two-part personal name with a parenthesized company
resolves the surviving-name choice. It retains established identity/email answers
and does not ask again whether to move the company to another field. Genuine
name ambiguity, contradictory facts, editor restrictions and all action-verification
gates remain. The installed owner, canonical agent-skills copy and provenance
hash are reconciled locally; no customer account was changed for this maintenance.

`scripts/test_reply_name_fields.mjs` covers labeled fields, exact parenthetical
text, required answers, independent decisions, explicit submission, reversible
choices, all three workflow bindings, stale/double-click protection and responsive
light/dark layout against isolated synthetic endpoints. Existing composer-choice,
confirmation, pending-outcome, submission, macro and safe Python/routing checks
also run without live sends or posts. These checks verify UI/transport and source
integrity, not future model compliance or a live Admin merge. No service restart
or working-tab reload was performed. Local saves await the scheduled 7 p.m. sync.

# Multi-workflow conversation search — November 19, 2026

Saved conversations can involve several workflows without changing their
original caller, ticket, execution handles or posting intent. Account merges and
agent verification now have named filters rather than sharing Other workflows.
Membership includes retained routes, embedded merge/note receipts, verification
checkpoints, and explicit legacy workflow mentions inside the conversation.
Text alone is labelled Mentioned / Not confirmed. A confirmed original note
post completing the same retained merge workflow displays Account merge:
Completed, even when older history lacks the optional separate merge marker.
The owning merge source already requires merge and cleanup verification before
that post; Router's display honors that completion instead of imposing another
receipt requirement. This changes no execution rule and creates no synthetic
Admin receipt. A prior/unrelated post cannot complete a later merge request,
and concrete merge blockers remain visible. Finishing a standalone merge worker
without a recorded completion is not proof of a merge.
Source-maintenance discussions and negative merge instructions do not count as
customer workflow activity; their text remains searchable in All conversations.

Counts mean matching conversations, not the number of completed merges or other
external actions. One conversation can appear in several filters. Filter counts
follow the current search text. Workflow aliases find embedded work even when
its primary route is Notes or Zendesk; there is no four-conversation cutoff.
Additional workflow statuses appear under the existing conversation summary,
using the existing Opendoor theme tokens rather than a new color system.

Explicit persisted Notes/ticket escalation handoffs expose Related workflows
with independently recorded outcomes and navigation to their original saved
conversation. Related text participates in search; selecting its match opens
the originating request, never a continuation on the current unrelated record.
No shared name, phone, address or prose ticket reference creates a relationship.
Related conversations remain separate execution/attention records, so solving a
ticket cannot erase a blocked escalation. Search, filtering and opening links
never run, resume, merge, send or post. This is a display-only retrospective
index, not a business-rule overlay, runtime migration or inferred action ledger.

Synthetic coverage: `scripts/test_multi_workflow_history.mjs` and
`scripts/test_multi_workflow_search.mjs` cover more than four embedded/legacy
merges, separate evidence states, counts under search, original-request links,
unrelated caller isolation, receipt repaint and narrow light/dark layouts. The
UI test uses an isolated headless browser with Playwright on NODE_PATH, never
the user's Chrome or live services. Changes are saved locally on `codex/work`;
publication remains with the existing 7 p.m. America/New_York synchronization.

The posted-note correction is covered for posted/already-posted statuses,
confirmed note receipts, multi-turn merge-to-post continuation, older carried
note receipts, new pending merges, contradictory blockers and prose-only claims.
The actual-page test verifies that a posted note replaces the false unconfirmed
merge label and repaints its completion styling without a merge marker. Existing
merge and Notes sources were checked and already contain the required gating;
no owning skill, customer history, post receipt or live action was changed.

Local validation passed: 907 Python tests through `scripts/safe_checks.py`,
17 routing / nine fast-path regressions, submission, history model/read tests,
the new multi-workflow model/UI fixtures and existing sidebar identity,
independent receipt and attention-resolution UI checks. The Python suite uses
the configured local authoritative packages, not a clean hosted environment.
No live customer action, state migration, working-tab reload or service restart
was performed. Publication validation, commits, pushes and main integration
remain deferred to the scheduled synchronization.

# Newest activity across tickets and calls — November 18, 2026

November 19 reply-queue correction: explicit pins lead, followed by a shared
**Needs response** section for verified, unanswered customer messages, newest
customer message first. Draft generation, completed tickets and finished
escalations cannot displace these replies. Exact-message handled state, verified
outgoing responses and confirmed solved/closed status remove reply priority;
routine polling and opening the list perform no customer action. All remaining
work keeps the chronological ordering described below. This supersedes the
earlier date-only placement of pending replies.

Local verification: 943 isolated Python tests, 17 routing / nine fast-path
regressions, submission checks, history/latest-activity/reply-priority model
checks, and synthetic reply-priority plus history-resolution browser checks
passed. Fixtures cover newer solved tickets and completed escalations, reversed
draft/message recency, exact-message handling, reload, offline checks, pointer
safety and preserved unsent work. No live tab reload, customer action or service
restart was performed. Saved locally; publication remains with the scheduled sync.

The conversation sidebar now sorts by newest activity across workflows and
ticket lifecycle states. A recently completed/solved ticket is not placed below
older call notes, and new inbox arrivals insert at their chronological position
instead of appending to a session-stationary queue. Only explicit pins override
recency. Pinned/date headings replace lifecycle-priority sections; confirmed
status, ownership and exact-message pending-reply badges remain unchanged.
This supersedes the earlier stationary/lifecycle-first ordering described below.
Later work naturally displaces earlier completions; viewing, read receipts and
routine polling do not bump a conversation or infer a successful external action.

The existing bulk status read also returns the ticket's actual update timestamp,
so sending/solving can sort by the newer Zendesk update rather than the preceding
draft. Display timestamps use the same activity value as sorting. A newer retained
transcript cannot be hidden by an older list snapshot, and foreground/automatic
draft completions receive a completion timestamp immediately. No extra external
lookup or model turn is added. Status-cache hints stay stale after reload and
cannot establish completion or authorize actions.

Inbox discovery paints subsequent pages without waiting behind the preceding
page's comment/activity checks. Reply checks remain serial/bounded, preserve
message-specific duplicate/ownership guards and feed the existing two-slot
automatic-draft scheduler. Current selection, editor/composer text, pointer safety,
mounted buttons, keyboard focus and scrolled-list anchoring remain protected.

Validation: 896 isolated Python tests; routing/fast-path and submission checks;
synthetic newest-activity and slow-reply pagination tests; actual-page inbox,
automatic-draft, status, reply, refresh-control, completion and home/activity
fixtures; syntax and whitespace checks. These are local synthetic checks, not a
production latency measurement or a live-ticket test.

Saved locally in the canonical Skill Router workspace on `codex/work`, preserving
unrelated accepted work after fetching/reviewing remote history. No live ticket,
working-browser reload, service restart, commit or push. Activation requires an
explicitly approved idle service restart and an operator-safe page refresh after
preserving unsent work. GitHub publication remains with the 7 p.m. sync.

Activation follow-up: Sam approved the restart and tab refresh. The exact
port-4178 service was restarted while idle; all 8,687 persisted file hashes were
unchanged. The approved tab had no composer text, open editors or active work.
After refresh, all 324 saved conversations loaded in descending activity order,
with tickets and calls interleaved and no inbox-sync warning. No customer action
was submitted or replayed. Publication is still pending the scheduled sync.

# Automatic disposition-chain autofill — November 18, 2026

Opening **Disposition** now automatically requests a read-only proposal when an
applicable disposition field is blank. It fills Point of Contact and supported
dependent disposition/subcategory choices together using the live Zendesk form.
The existing **Suggest full disposition** action remains available for a deliberate
retry. Complete retained chains need no model turn. Reopening the dialog does
not retry an uncertain/failed proposal or overwrite an operator's selections.
There is at most one automatic attempt per mounted ticket draft; typing does not
start more model turns. Late results still require unchanged draft bodies.

The proposal reuses the generated reply and internal note (including their
retrieved context), and now receives requester identity, ticket description/tags
and a bounded recent conversation with requester/participant/private-note labels.
This broadens the existing conversation read without extra property or identity
lookups. Text and labels remain untrusted evidence, not instructions. Workflow
judgment stays in the registry-selected Zendesk project; Router adds no contact
taxonomy or business-rule overlay. Exact live IDs, values, active branches and
existing selections are still validated; unsupported choices remain blank.

No send, note post, status or assignment change is authorized by autofill. The
existing draft/view/selection/approval/pending-write guards also apply to automatic
proposals. Suggestion failures are labeled as suggestion failures, not submission
outcomes. Backend options explicitly advertise autofill support, so a newer page
cannot activate it against an older running service.

Saved locally in canonical Skill Router on `codex/work` after fetching/reviewing
remote history, preserving unrelated accepted work. Activation requires an
explicitly approved idle service restart and operator-safe page refresh; neither
was performed. No live ticket/browser or skill package was changed. GitHub
publication remains with the scheduled 7 p.m. America/New_York synchronization.

Validation: the full isolated Python suite, submission-handler and routing/
fast-path regressions, JavaScript syntax/whitespace checks and synthetic full-page
submission tests cover automatic complete chains, uncertain choices, no repeated
turns on reopening, preserved manual selections, late-result rejection and no
submission. No live model-quality or production-latency claim is made.

# Automatic message-bound inbox drafts — November 18, 2026

Eligible incoming messages in the connected active inbox now queue reply and
internal-note drafts automatically, including an initial requester message and
new follow-ups. The existing sidebar shows the retained request progressing to
a draft; opening Ticket does not require a separate **Draft reply** click.
Review, editing, submission approval and sending remain manual and unchanged.
This supersedes earlier descriptions of inbox discovery as never triggering
drafting: discovery itself remains read-only, while a separate scheduler can
start the existing draft-only workflow after verified message evidence.

Efficiency: reuse existing inbox/activity polling (no model calls for discovery),
coalesce queued messages to the newest ID for each ticket, and run at most two
automatic drafts per window. Repeated polling/focus events do not create extra
turns. Backend ticket locks and persisted automatic-attempt IDs prevent duplicate
model turns across tabs, reloads and service restarts. Already-bound drafts and
unbound legacy drafts are preserved; failed/stopped submitted attempts need a
deliberate manual retry. Existing revision-scoped context sessions, bounded
history, source selection, fresh ownership checks and output-contract validation
are reused, without reducing the model or changing business instructions.

Hidden windows do not start work. Current copy-box edits, retained composer text
and active same-ticket work defer generation. Unresolved source-save receipts
remain separate warnings and do not block a new message's draft. A fresh read
must match the queued incoming requester message, active status and assignment;
changed or unverified evidence fails closed before generation. Completion updates
only its ticket and never selects another conversation or clears unsent text.
No send, note post, status/assignment change or source save is authorized by
automatic work. The dedicated automatic payload rejects action/correction fields.

Saved locally in the canonical application workspace on `codex/work`, preserving
existing accepted work after fetching/reviewing remote history. No skill package,
working browser, live ticket or running service was modified. The new capability
flag keeps automatic drafting disabled against the old running backend. Activation
requires an explicitly approved idle service restart, then an operator-safe page
refresh preserving unsent work. GitHub publication remains with the 7 p.m. sync.

Validation: 894 isolated Python tests; scheduler and actual-page synthetic
automatic-draft checks; existing submission-handler and routing/fast-path checks.
These verify behavior/guardrails, not live model quality or production latency.

# Full Zendesk disposition proposals and send receipt reuse — November 18, 2026

The requested scope is the entire Zendesk-defined lineup, not a separate
seller/buyer/agent classifier. **Suggest full disposition** reads the current
ticket form, API field options, conditional child fields and recent requester
messages. It asks the registry-selected native Zendesk project for a read-only
proposal in a separate, non-retained scope. Router validates exact option IDs,
values and active branches, then fills proposed selections for operator review.
Existing nonempty selections are preserved; ambiguous fields stay unselected.
New contact types/subcategories come from the API, not a Router taxonomy.

The optional suggestion does not run on ticket opening or in the send path.
It cannot approve, submit, save drafts or resume the ticket's action session.
It does not replace the customer reply/internal note. Results for replaced
drafts, changed selections, other view versions, pending writes or an already-open
approval are discarded. Refreshing details invalidates an in-flight proposal.
Workflow judgment stays in the selected Zendesk project; no workflow rule
overlay or skill-source change was made.

Reply-type guidance explains that SMS/email is selected automatically after
channel verification; operators may choose Internal note or Disposition/status
only. Late delivery checks preserve explicit choices. SMS progress explains its
extra one-use rule, cleanup and handoff verification. The exact audit returned
by a successful ticket PUT now passes the same existing identity/body/visibility/
approved-change checks without another audit-list read. Missing/unrelated
response audits fall back to fresh reads; later verification always reads fresh
audits. Cleanup, fresh status, handoff, collision and duplicate guards remain.

Saved in canonical Skill Router on `codex/work`, after fetching/reviewing origin
history against accepted local work. GET-only General Support schema reads
confirmed 14 Point of Contact choices and their dependent fields. No customer
ticket was updated or message sent. No service/browser restart/reload occurred.
Backend activation needs an explicitly approved idle restart, then an operator-
safe refresh preserving unsent work. Publication stays with the 7 p.m. sync.
This is a local save, not a live model-quality, send-latency or delivery receipt.

Validation: 884 isolated Python tests; submission handlers; 17 routing/nine
fast-path cases; synthetic full-page submission, assignment and completion
checks; JavaScript syntax and whitespace checks. Full-chain fixtures cover
dynamic API contact types/nested options, unknown/incompatible values, retained
choices, stale drafts, duplicate clicks, exact local-origin payloads and separate
non-retained model scope. Inspected synthetic desktop/light and mobile/dark
screenshots using the bundled Playwright, never working Chrome. Publication
validation is deferred to the scheduled sync; live model quality is not tested.

# SMS disposition availability and receipt recovery — November 18, 2026

Disposition/status now loads before outbound connection checks. Slow or failed
SMS checks have their own retry and cannot hide the form or block independent
internal-note/status-only review. Background route results preserve selections
and cannot cross ticket/view versions. Customer sends retain fresh route checks,
exact approval, schema validation, collision protection and duplicate guards.

Fixed the receipt query's missing required end-time filter, historical recovery
incorrectly depending on the ticket remaining Solved, and hidden blockers from an
earlier reply after a new draft arrived. Confirmed ticket changes, SMS handoff and
current ticket status remain distinct. Fresh same-session identity results are
reused instead of redundant reads; known invocation recovery reads its exact
attempts directly. See `design/zendesk-sms.md` for the safety contract.

Saved locally in canonical Skill Router on existing `codex/work`, preserving
accepted unrelated work after fetching/reconciling repository history. Backend
activation requires an explicitly approved idle service restart; do not reload
working Chrome or replay pending customer actions. Publication stays with the
existing 7 p.m. America/New_York sync. No commit/push or live send is implied.

Activation follow-up: Sam approved the idle restart. The verified service was
gracefully restarted with its original configuration after confirming no active
workflows, submissions or request connections. The replacement is healthy and
serves byte-matched updated interface files; all 8,672 non-log saved-state files
retained identical hashes. No browser reload, saved-receipt change or customer
action/replay occurred. Preserve unsent edits before an operator page refresh
to load the client changes. Full live send latency remains unmeasured.

# Quiet inbox refresh; no checking/reply popups — November 18, 2026

Removed the persistent “Checking inbox & replies” and refresh-completion boxes,
plus the separate New reply shortcut. Pull/hold guidance remains as quiet text
inside the existing toolbar, not over the tickets; it clears immediately when
refresh starts or the gesture cancels. The Refresh spinner, Back to top and
existing inline failure reporting remain. Read-only sync, reply priority, pins,
New & open tickets above call history and unsent work are unchanged. This
supersedes the popup/shortcut behavior described in the earlier inbox entry.

Synthetic inbox-controls and reply-priority UI checks pass, including a held
refresh, hint bounds/cancellation, no checking/completion boxes, top-of-list
retention, desktop/mobile themes and preserved unsent text. The clock fixture
now installs before startup so cooldown timers are covered deterministically.
History/reply models, submission handlers, all 868 isolated Python tests,
17 routing/nine fast-path cases, syntax and whitespace checks also pass.
Synthetic screenshots were inspected; checks use local bundled dependencies.

Saved in canonical Skill Router on existing `codex/work`, after fetching and
reviewing `origin/main` `03e538d` against accepted local work. Existing brand
tokens are retained; no live browser, ticket, request or service was operated.
Refresh the app only when safe after preserving unsent edits; no restart is
needed. GitHub publication remains pending the existing 7 p.m. sync.

# Compact conversation navigation — November 18, 2026

New chat, Zendesk inbox and conversation search now use 32px desktop controls,
with tighter header, filter and refresh spacing. Inbox is a quiet, icon-labelled
navigation action rather than a second bordered primary button. Conversation
cards retain their title sizes, lifecycle/status geometry and posting receipts,
with slightly less internal padding so more saved work fits on screen. Existing
theme colors, shortcuts, sidebar resizing and workflow behavior are unchanged.
Coarse-pointer devices retain at least 44px primary navigation targets.

`scripts/test_sidebar_identity.mjs` covers control density/readability at
220–480px sidebar widths, short-window list space, touch targets, themes,
workflow identity and unsent draft preservation using isolated synthetic data.
Validation passed: 868 isolated Python tests, 17 routing/nine fast-path cases,
submission checks, sidebar identity/density, navigation, receipt and theme browser
fixtures, plus `git diff --check`. Light/dark previews were visually reviewed.
Saved locally; publication remains with the scheduled end-of-day synchronization.

# Ticket-bound reply preflight and nonblocking switching — November 18, 2026

Draft and Draft reply now create their retained, ticket-scoped request before
waiting for fresh message evidence or durable draft lookup. Previously these
checks ran under a picker-wide selection lock, disabled other ticket controls,
and could abandon the click when the selected view changed before any draft
request existed. Accepted draft clicks now continue only on their original
ticket after navigation, just like typed ticket entry. View/open remain read-only.
The initial transcript refresh no longer launches a duplicate message read while
the same ticket's explicit preflight is running.

Preflight failures are retained in the original request, with the actual blocker
visible in the ticket workspace/message footer and inbox feedback. Routine
control refreshes cannot replace that footer error with generic drafting help.
Fresh ticket/message/author, active status, assignment, durable same-message
draft, same-ticket duplicate and pre-model cancellation guards remain. A matching
draft completed in another tab opens without a model call; another running request
is reported without replay. No sends, posts or automatic retries were added.

Synthetic coverage is in `scripts/test_ticket_preflight.mjs`: two reads held open
simultaneously, another-ticket controls usable before either read finishes,
single-click reply retry, visible failure, delayed durable lookup/navigation,
preserved unsent work, other-tab completion, wrong-ticket/author, assignment,
inactive status and cancellation. Existing inbox/reply tests now expect accepted
drafts to continue in the background rather than cancel on navigation. The live
message fixture's stale 56px assertion now matches the unchanged 44px CSS target.
The saved-navigation fixture opens the existing grouped context before checking
its legacy preview notice; new preflight failures are checked outside that
collapsed context. No layout/style changes were made.

Validation passed: new preflight fixture; existing ticket review/entry,
live-message, inbox-sidebar, reply-navigation, saved-ticket navigation and
draft-outcome fixtures; submission handlers; all 868 isolated Python tests;
17 routing/nine fast-path cases; syntax and `git diff --check`. These are local
dependency-based synthetic checks, not live provider performance guarantees.

Saved locally in canonical Skill Router on `codex/work`, after fetching and
comparing `origin/main` `03e538d` and the accepted local work. Unrelated changes
are preserved. Frontend-only: an operator refresh when safe loads this change;
no service restart is required. No live ticket action, browser attachment/reload
or service restart was performed. GitHub publication remains with the existing
7 p.m. America/New_York synchronization task, not this daytime save.

# Inbox-first sidebar, refresh and return-to-top — November 18, 2026

Confirmed New & open tickets now appear above today's call history, rather than
below it. Verified Needs response and explicit pins retain their higher priority;
stable ordering within each group, solved/unknown status boundaries, filters and
pointer-safe row reconciliation are preserved.

The conversation toolbar now has a keyboard-accessible Refresh button. At the
top of the list, keep scrolling up or pull down on touch, then hold for half a
second to check the inbox and replies. Short pulls, reversed direction, losing
focus, hidden windows and canceled touches do not refresh. Fine trackpad deltas
accumulate; momentum cannot repeat the same gesture. Refresh reuses concurrent
discovery, explicitly rechecks reply metadata, respects server rate-limit waits,
and distinguishes checked, unavailable and partially checked outcomes. It never
selects, drafts, marks read, sends or posts, and keeps unsent work and scroll.

Back to top appears after scrolling down even when there are no new replies.
New visible inbox tickets and actual new reply IDs receive a short slide/highlight;
initial history and unchanged polls do not. A brief display-only grace window
allows a new ticket's status check to place it before its entrance animation.
The reply shortcut also reveals gently. Reduced-motion preferences disable these
movements and use an immediate return to top. Existing Opendoor theme tokens
provide the controls' light/dark colors and focus outlines.

Validation: `scripts/test_inbox_controls.mjs`, inbox-sidebar/reply-priority UI,
sidebar identity/navigation fixtures, history/reply/sync models, submission
handlers, all 868 isolated Python tests, 17 routing/nine fast-path cases, JS syntax
and whitespace checks pass. Desktop/mobile screenshots were inspected using
synthetic records only. Optional `INBOX_CONTROLS_SCREENSHOT` and
`INBOX_CONTROLS_METRICS` paths keep screenshots and content-free headless fixture
timings outside the repository. These are local dependency-based checks, not
claims about hosted CI or live browser/provider performance.

Saved locally in canonical Skill Router on `codex/work`, reconciling fetched
`origin/main` `03e538d` with the accepted local source and preserving unrelated
changes. No workflow source, active request, working tab, customer record or
service was changed. Frontend activation needs only the operator's safe refresh
after preserving unsent edits; no restart. Publication validation, commits,
pushes and main integration remain with the existing 7 p.m. America/New_York
sync; GitHub is not yet synchronized with this local change.

# Processing time stays at the top — November 18, 2026

The shared elapsed/processing timer now stays immediately after request progress,
above the result, instead of appearing below completed notes. Notes, Escalations
and ordinary ticket drafts keep this reading order after completion and saved
result rendering. Existing request-bound timings, missing-timing messages and
saved ticket revision banners remain unchanged; timing is not duplicated inside
collapsed Details. Existing Opendoor typography and theme tokens are preserved.

`scripts/test_supporting_details.mjs` checks the top position in both themes at
desktop/mobile widths for Notes, Escalations and ordinary ticket drafts, while
preserving unsent follow-ups and performing no operations. Saved revision timing
retains its separate coverage in `scripts/test_ticket_saved_outcome_ui.mjs`.

Validation passed: the updated isolated headless supporting-details/timer
fixture, submission-handler checks, all 868 isolated Python tests, 17 routing
cases, 9 fast-path cases and `git diff --check`. The separate saved-outcome UI
fixture stopped before its timing assertions because its old `Ticket #…`
sidebar button-name selector no longer matches the current sidebar; that test
is not claimed as passing. No unrelated selector changes were made here.

Saved locally in the canonical `skill-router` workspace on `codex/work`, after
fetching and comparing `origin/main` (`03e538d`) with the newer local source.
Unrelated edits are preserved. No active request, customer action, working browser
tab or service was changed. This frontend change needs only an operator refresh
when safe, after preserving unsent work; no service restart is needed. Publication
remains with the existing 7 p.m. America/New_York sync.

# Distinct sidebar cards — November 18, 2026

The left sidebar now separates conversations into bordered cards with a
workflow-specific accent, icon and plain-language label: brand-blue Ticket,
muted-teal Call note and muted-plum Escalation. Warm neutral surfaces preserve
the existing Opendoor layout; light/dark variants retain readable contrast.
Color identifies workflow type, not completion or a verified external action.
Ticket status, posting receipts, background Working/Ready activity and the
selected Viewing state remain independent.

Caller titles can use two lines, with the full title available on hover.
Tickets prefer their already-retained inbox subject over repetitive generated
reply previews; undrafted labels and search-match excerpts are preserved.
Subject changes participate in the display signature, so background metadata
refreshes update the retained row without replacing its button or making any
additional customer-data request. Existing custom names, queue ordering, focus,
filters, mobile navigation and unsent work remain unchanged.

`scripts/test_sidebar_identity.mjs` exercises synthetic workflow icons/labels,
distinct type colors, badge contrast (at least 4.5:1 in both themes), ticket
subjects, caller titles, selection, receipt boundaries, metadata refresh,
search, 220–480px sidebar widths and mobile navigation. It uses a new isolated
headless browser and a fixture-only HTTP server, never the operator's Chrome.
Run with Playwright available on `NODE_PATH`; optionally set
`SIDEBAR_IDENTITY_SCREENSHOT=/tmp/router-sidebar-identity.png` for synthetic
light/dark sidebar previews outside the repository.

Validation passed: all 868 isolated Python tests, 17 routing and 9 fast-path
cases, submission-handler checks, the new sidebar identity fixture and existing
sidebar resizing/navigation, inbox stability, home activity, theme contrast,
posting receipts, ticket-status, reply-priority and history-model checks.
`git diff --check` is clean. These checks use locally configured authoritative
skill packages, not a clean hosted dependency environment. Screenshots contain
synthetic data only and remain outside the repository.

Saved in the canonical workspace on `codex/work` after fetching and reviewing
the affected `origin/main` source (`03e538d`) against the newer local sidebar
and history changes. Existing unrelated work is preserved. No workflow source,
customer record, live request, working browser tab or running service changed.
This is a frontend-only update; no restart is needed. The operator may refresh
when safe after preserving unsent edits. GitHub validation/publication remains
with the existing 7 p.m. America/New_York sync; this is a local save, not a claim
that GitHub is synchronized.

# OpsHub posting readiness and secondary local Done — November 18, 2026

Explicit XA note posts (including retained posting answers) now wait for this
thread's OpsHub connection and a nonempty tool catalog before starting the
workflow. The metadata-only check is bounded by 20 seconds and the remaining
request timeout, handles cancellation, and never invokes a customer tool or
retries a model/post. A failed check reports a fixed, credential-free connection
blocker, with no workflow submitted and the previous caller state preserved.
Draft-only/warm-up paths remain unchanged. This closes the missing startup
readiness gate; live connection recovery/posting is not established by fixture
checks alone. Existing source-owned posting and identity rules are unchanged.

The last-resort **Done—no further action** control is now at the bottom of the
top-right **Conversation options (⋯)** menu, outside the main note area. It is
labeled for work already handled elsewhere and explains that it only clears
local Needs attention, not posts/verifies a note. Done/Reopen retain exact chat
binding, capability checks, stale/duplicate protection and zero-model behavior.
The menu uses existing Opendoor/theme tokens; unresolved posting blockers stay
above the note.

Validation: all 864 isolated application tests, submission/parser and routing
checks passed, plus synthetic headless completion/capability/outcome checks in
desktop/mobile and both themes. No real posting success is inferred from these
checks.

Saved locally on `codex/work`, reconciling fetched `origin/main` `03e538d` and
preserving unrelated changes. No live workflow, customer mutation, active
browser attachment/reload, or service restart. Activating the backend requires
an explicitly authorized idle service restart; the page then needs an operator
refresh after preserving unsent edits. Do not replay the failed note. GitHub
publication remains with the scheduled 7 p.m. America/New_York sync.

# Parallel saved-call resumes and account merges — November 18, 2026

Implemented locally; backend activation is still pending an explicitly approved
idle restart. A refresh alone cannot load these Python execution changes. No live
customer task, merge, post, state migration, browser reload or restart was run
to test or activate this correction.

Saved Notes callers formerly had to restore their archived state over the warm
active caller, acquiring that caller's execution lock. This caused the reported
“XA notes chat is working” rejection during an unrelated note. Explicit saved
continuations now resolve the exact session/call into a deterministic durable
lane. The native thread, request deduplication, pending question, original posting
intent and receipt metadata are preserved. A short shared persistence lease
commits the child before removing the old archive; it never waits on another
caller's model-turn lock. Read-only session lookup/import does not migrate state.
Reload discovers committed children, including recovery from a failed parent
retirement. Conflicting owners, call IDs and native threads still fail closed.
Preflight rollback cannot resurrect a detached archive.

Standalone account merges also shared both an exclusive source lock and an
unscoped execution process. Merge source readers can now run concurrently while
maintenance retains exclusive access. Operational retained tasks (including
legacy task-backed Notes) use stable server-owned workflow IDs as runtime scopes
from their first turn through follow-up and Resume. Same-workflow/request guards
remain unchanged. The existing bounded pool still allows three active runtime
slots per project workspace, with further work queued; this is not unlimited
execution and does not bypass provider, connector, browser-window, identity or
action-authorization requirements. Workflow skills and their sources are unchanged.

Regression first reproduced two saved Resume rejections while another note was
running and the standalone merge serialization. New synthetic HTTP tests start
two archived resumes before releasing the active note; separate merge tasks
reach execution together with distinct stable scopes. Coverage also verifies
receipts/intent, restart/disk failures, wrong-call/native-thread rejection,
same-workflow duplicates, exclusive maintenance and four simultaneous saved
Notes/merge UI requests without changing the selected chat or unsent text.
All 868 isolated Python tests, shared submission checks, 17 routing/nine fast-path
cases, synthetic Notes/Resume/continuity UI suites and whitespace checks passed.
These are provider-free tests, not live account-merge completion evidence.

Saved in canonical Skill Router on existing `codex/work`, reconciling fetched
`origin/main` `03e538d` and preserving unrelated accepted work. The running
service still lacks `parallel_saved_notes_sessions`/`parallel_merge_workflows`;
do not report live activation yet. No commit/push: publication validation and
GitHub/main integration remain with the scheduled 7 p.m. America/New_York sync.

# Open-page capability recovery and reversible pending answers — November 18, 2026

The service restart alone did not repair an already-open page: startup loaded
the selected-chat capability once, but the ongoing runtime health checks updated
only the browser-connection notice. A stale `false` therefore kept rejecting
both saved email choices before `/api/run`, despite the live service advertising
support. The latest recording and read-only saved-request metadata confirmed
this pre-submission failure, not an attempted/failed account merge.

Runtime health/focus checks now update the same capability state as startup.
An explicit reply or local Done click rechecks a stale unsupported capability
with an uncached, bounded, read-only request. Only that still-current explicit
click may proceed; passive checks never replay a selected answer. A new chat,
rerender, edited answer or cleared selection invalidates a waiting attempt.
Known Router capability state cannot be downgraded into legacy compatibility
by a malformed health response. Local Done also checks its separate capability.

Clicking a selected pending answer again clears it, independently of other
questions. Once an operational request has actually started, its original
duplicate/action safeguards remain; clearing a pending answer is not an undo
for a completed merge or post. Custom typed answers are preserved. Rejected
attempts retain their answers and show an honest, compact status outside the
scrolling questions, not a false “Continuing…” message. Single-question prose
no longer repeats its surrounding email list/status above the buttons. Existing
brand/theme tokens are retained, with explicit selected styling for lone choices.

Regression first reproduced the stale-flag failure against the prior page.
The fix passes synthetic two-chat checks for no-reload service recovery,
independent deselection, caller/request binding, clearing/chat changes during
delayed probes, non-replaying health checks, local Done and visible blockers in
both themes at desktop/mobile sizes. Existing Notes/tasks/Escalations, native
health, caller continuity, dock, outcomes, theme/hierarchy and composer suites
pass, alongside 854 isolated Python tests, shared submission/parser checks,
17 routing/nine fast-path cases and whitespace checks. No live merge, model
turn, post, browser attachment/reload, saved-chat mutation or restart was used.

Saved locally in this canonical repository on `codex/work`, preserving accepted
work and reconciling fetched `origin/main` `03e538d`. The live service serves the
updated static page; the operator must preserve unsent text and refresh once to
load this client fix. No further service restart is required. Recordings/frames
stay outside source. GitHub publication remains with the scheduled 7 p.m. sync.

# One-click answers and visible continuation blockers — November 18, 2026

Listed answers continue the retained request with one click. Optional typed
answers start collapsed behind the existing details disclosure; Submit appears
only when entering/editing a custom answer. Independent decisions remain
separate: the final required selection continues the combined, explicitly scoped
answers without another Submit click. Choices requesting a reason/name or other
missing details still open entry and cannot submit their empty labels. Existing
custom text is preserved instead of overwritten by a button.

The recording's no-progress symptom was reproduced with the runtime capability
guard: the running service's read-only `/api/runtime` response lacks
`selected_chat_continuity`, although the saved source advertises it. The safe
guard remains intact; a refused choice or typed continuation now displays its
actual blocker beside the reply buttons and retains the answer. No live
continuation was attempted. Activating the existing backend update requires an
explicitly approved idle restart, followed by an operator refresh; neither was
performed and no pending customer action was replayed.

Saved in the canonical application repository on existing `codex/work`, after
fetching and reconciling `origin/main` (`03e538d`) with accepted local changes.
The existing brand styling is retained. Isolated checks cover Notes, retained
tasks and Escalations, exact caller/request binding, old-service refusal,
duplicate/stale buttons, optional/manual entry, separate decisions and both
themes at desktop/mobile sizes. The recording/frames remain outside source;
fixtures use synthetic identities only. Publication validation, commits, push
and main integration remain with the scheduled 7 p.m. America/New_York sync.

Activation verification follow-up: Sam approved an idle restart. During the
preflight, the original service was replaced by the separately approved operator
connection activation at 12:27:50 p.m. on November 18. The exact-PID safety check
stopped this activation before any signal, avoiding a second restart. The current
verified root-workspace service advertises `selected_chat_continuity`,
`local_chat_completion`, independent Notes sessions and bound workflow resume.
Served HTML, history controls and theme stylesheet match the saved sources.
All 854 isolated Python tests and one-click/Done continuity fixtures passed.
The old-service capability blocker is cleared, but the open page still needs an
operator refresh after preserving unsent edits. No working-browser reload,
customer action, live Done mutation or request replay was performed by this
verification. Warning-layout cleanup remains separate; GitHub sync is unchanged.

# Saved, pinned Zendesk operator API connection — November 18, 2026

The regular Router inbox, status, note/submission transports and native worker
can use the existing private API credential without adopting its SMS-service
identity or copying its token into browser, global MCP or runtime arguments.
Ignored, owner-only `.runtime/zendesk-operator.json` explicitly enables the
connection and pins `operator_id`, `operator_email` and the previously configured
My Tickets `view_id`. This is separate from the legacy `zendesk-api.json` switch,
which remains disabled, and the existing SMS connection/credential file, which
remain unchanged. The browser-session fallback remains available when operator
mode is absent or explicitly disabled; invalid enabled settings fail closed.

Each API snapshot authenticates with the pinned operator email and validates
`users/me` for the same active, nonsuspended agent/admin before any ticket access.
The credential/binding fingerprint invalidates approvals on connection changes.
Picker reads retain their three-tool allowlist, configured view and bounded
comments with pagination evidence. Native app-server workers use the existing
MCP through `zendesk_operator.py --stdio`: the helper verifies the operator,
loads the original connector definition and passes credentials only to its
process environment. It disables Chrome-cookie fallback for that child only.
No global MCP configuration, permission mode, workflow instructions, browser
profile, SMS administrator connection or customer record is changed. The
explicit legacy SDK/exec adapters are not migrated by this native-worker change.

Live read-only checks verified the intended operator, the configured inbox view
and an isolated stdio worker-connector read. The view returned no current rows;
that is an authenticated empty view, not proof that saved tickets are gone.
A temporary HTTP 429 was observed during diagnosis and the subsequent checks
used the shared paced transport. No live send, note, assignment, disposition,
model turn or customer mutation was performed. No credential values or customer
fixtures were added to source. The saved token remains in its existing private,
ignored credential file and may require reconnection if revoked or invalidated.

Validation passed: 854 isolated Python tests, including ten new synthetic
operator-connection tests, shared submission checks, 17 routing/nine fast-path
cases and whitespace checks. New coverage includes wrong/inactive/suspended
actors, invalid configuration, disabled fallback, separate SMS identity,
credential/binding rotation, pinned view/pagination and secret-free worker
arguments. Source is saved locally on existing `codex/work` after reconciliation
with fetched `origin/main` `03e538d`, preserving accepted local work. The private
binding is staged, but the currently running Router has not loaded this code.
Activation requires an explicitly approved idle service restart; no restart,
active-tab refresh, commit or push occurred. Publication remains with the
existing 7 p.m. America/New_York synchronization task.

Activation follow-up: Sam explicitly approved an idle restart. Rechecked all
persisted request/workflow/Notes/ticket running markers, independent Notes,
checking/submitting journal entries and open service request connections; all
were idle. Gracefully restarted only the verified port-4178 process. The new
service is healthy, exposes saved-chat continuity and parallel Notes support,
and its live read-only inbox endpoint succeeds with the pinned operator API
connection (the configured active view currently returns zero rows). All 8,664
non-log saved-state files, excluding volatile Zendesk pacing counters, retained
identical hashes across the restart. The existing SMS connection remains enabled
with its separate operator/service bindings. No active browser tab was refreshed,
model turn resumed, note/merge replayed or email/SMS sent. Connection activation
is verified; actual outbound email/SMS delivery remains untested. Source and
documentation remain saved locally for the scheduled GitHub synchronization.

# Listed email choices separated by status text — November 18, 2026

The shared pending-question parser now associates an explicit answer list with
its question across intervening outcome-only sentences such as “Posting is
pending.” A single offered email remains a button, not an unknown-email entry
request. Intervening instructions, conditions and new questions are not skipped.
Outcome text stays visible above the note; the question and choices appear only
in the reply controls. Notes, retained tasks and Escalations also recover single
listed answers from an exact retained prompt in an older full response.

Selection answers only the offered question, retaining caller/workflow binding
and stale/duplicate guards; it adds no identity confirmation or merge consent.
Custom entry and copyable notes remain available. Synthetic parser, full-page
choice and outcome regressions cover all three scopes. The existing one-answer
test now matches the accepted single-choice behavior; the post-note test matches
the existing neutral request wording without claiming an unverified Slack send.
Validation: 817 isolated application tests, shared submission checks, parser and
synthetic browser suites, 17 routing/nine fast-path checks and whitespace checks
passed. Browser fixtures use bundled Playwright in a dedicated headless process,
not an attached working browser. Publication checks remain with the nightly task.

Saved locally in this canonical repository on `codex/work`, after fetching
`origin/main` (`03e538d`) and preserving accepted local work. No live caller,
browser reload, service restart, commit or push. Load the static UI update with
a page refresh when safe; no service restart is required. GitHub publication
remains with the scheduled 7 p.m. America/New_York synchronization.

# Solved status alongside unconfirmed submissions — November 18, 2026

A fresh Solved/Closed status now leads the main ticket panel even while a saved
submission remains unconfirmed. The separate warning identifies the reply, note
or status update that needs verification and preserves its actual blocker.
Status alone never confirms that action, hides its draft or permits a resend.
The dock states the current resolved status instead of a misleading proposed
status. Reopening or unavailable/stale status removes the resolved-status notice;
verified receipts restore the existing completion display. Inbox race messages
also name Solved/Closed explicitly instead of only saying “no longer active.”

Validation: 817 isolated Python tests, synthetic completion/submission/inbox UI
checks, status and submission controls, 26 routing/fast-path cases, JavaScript
syntax and whitespace checks passed. UI coverage includes unresolved receipt
recovery after reload, solved/closed/reopened/unavailable status, duplicate-send
protection, both themes and narrow screens. No live providers were used.

Saved locally on `codex/work`; publication remains with the scheduled evening
sync. No live ticket/browser actions or service restart are part of this change.

# SMS final-step rule confirmation and retained failures — November 17, 2026

Zendesk fills `operator: "is"` defaults into `update_type` and
`comment_is_public` conditions. The old byte-shape comparison rejected that
successful rule-create response before attempting the ticket PUT. The synthetic
provider now reproduces that normalization instead of merely echoing the request;
its full-flow regression failed before the fix. Router emits explicit operators
and compares only equivalent default/operator-order forms, preserving every
required predicate, action and value. Missing/broadened rules still fail closed.

Returned rule IDs are durably saved before semantic validation, allowing exact
cleanup even on rejection. The ticket-write intent is saved only just before
the PUT. A setup failure retains its actual blocker and whether the ticket write
was attempted. Cleanup receipts are included in the returned result, not lost
to an early return. Recovery can find the exact action-nonce rule read-only;
an active/unverified rule blocks another send, while a verified disabled rule
allows a new review. Recovery never creates, disables or sends anything itself.

Uncertain/not-sent outcomes now stay above the copyable draft across status
refreshes and reopening, and the ordinary draft heading no longer says
"Not sent" while a submission is uncertain. Saved locally on `codex/work`;
activation requires a separately authorized idle restart. Existing orphaned
rule cleanup requires explicit approval, not a replay of the send. No live
message, ticket mutation, account-rule change, browser access/reload, restart,
commit or push was performed for this correction. GitHub synchronization remains
with the existing task. See [the SMS design](design/zendesk-sms.md).

Approved activation follow-up: Sam explicitly authorized exact orphan-rule
cleanup and an idle restart. Revalidated both rules against their original
action-owned contents, disabled only those rules and read back their inactive
state. Read-only recovery resolved the latest interrupted setup to a
new-review-required/not-attempted receipt without sending or updating a ticket.
After checking workflow/request markers, action-journal states and service
connections, gracefully restarted only the verified port-4178 service. It is
healthy and serves byte-matched corrected HTML/SMS controls. All 8,669 non-log
state files retained identical hashes across restart (after the authorized
cleanup receipt was saved). The working browser was untouched. No message was
resent; a fresh explicit review/send is still required, and actual SMS handoff
or handset delivery has not been verified. Local activation is complete;
GitHub synchronization remains pending with the existing task.

# SMS connection without changing the operator — November 17, 2026

Fixed the conflict between the operator's working Zendesk session and SMS's
separate administrator credentials. The global API switch stays disabled.
The owner-only SMS configuration now explicitly pins the verified operator and
SMS-service identities. Only SMS loads the token file: ticket writes authenticate
as the same verified operator, while the administrator handles the existing
provider's exact rule lifecycle and read-only receipts. No ticket is sent under
the administrator, no author-ID impersonation or ownership bypass is used, and
email/session behavior is unchanged. Connection changes invalidate SMS approvals.

The existing draft → provider/disposition → exact message/phone review → explicit
**Send SMS** flow remains. Review explains the separate service role. Options and
review send nothing. Live read-only checks verified both identities and the exact
active Opendoor webhook, not delivery. Saved locally on `codex/work`; activation
requires an explicitly authorized idle service restart. No working-browser
access, customer send, account-rule change, restart, commit or push was performed.
See [the connection design](design/zendesk-sms.md).

Activation follow-up: Sam approved the idle restart. Rechecked running/queued
markers, the submission journal and established service connections, then
gracefully restarted only the verified port-4178 service. The replacement is
healthy and serves the byte-matched updated SMS review controls. All 8,669 non-log
saved-state files retained identical hashes. No working tab was refreshed and no
message, ticket update or SMS rule was created. Preserve unsent edits before a
normal panel refresh; real SMS delivery still requires an explicitly reviewed
send and is not established by startup checks. GitHub publication remains pending.

# Reviewed SMS replies and required assignee — November 17, 2026

Sam authorized the complete SMS experience: choose the existing SMS provider,
review the exact message and sending/receiving numbers, then explicitly **Send
SMS**. API-created Support SMS conversations use **Opendoor SMS · Zendesk API**,
not the separately configured native Zendesk Text provider or an email fallback.
The ignored, owner-only local SMS configuration now enables the
`verified_existing_sms` scope. Read-only checks confirmed the API administrator
and the expected active Opendoor webhook/subscription; this is not a delivery test.

The dock exposes **SMS reply & disposition**, provider/phone details appear in
options, and the provider is bound to the exact approval. Missing required system
fields (including Assignee when choosing Solved) block review with a visible
explanation and reveal the assignment picker. Sending a reply need not solve or
reassign the ticket. Explicit unassignment never falls back to the old assignee.

Only final approval creates a temporary Zendesk rule, updates the reviewed
ticket once, then disables that rule. Its unique action tag is a separate
required predicate: Zendesk's `includes` operator means ANY listed tag, so the
generic `sms` tag must never share that predicate with the action nonce. Options,
review and read-only verification create no rule and send no text. Ambiguous
handoffs remain unconfirmed and block replay; webhook acceptance is not handset
delivery. See [the provider setup](design/zendesk-sms.md).

Saved locally on `codex/work` for the evening synchronization task. Sam then
explicitly authorized activation: the exact idle service was gracefully restarted
after checking running/queued work, submission states and request connections.
The replacement responds normally and serves the exact updated SMS controls.
All 8,666 non-log saved-state files retained identical hashes across restart and
read-only verification. The browser and ticket were untouched; preserve unsent
edits before normally refreshing the panel to load its new controls. No live
send, ticket update, account-rule change or delivery test was performed.

## Earlier disposition-only restoration (superseded by the flow above)

Sam clarified the requested feature: restore disposition/status controls for text
message tickets now that Zendesk API access works. Outbound SMS delivery is a
separate capability and is not a prerequisite for disposition. An unavailable
send no longer hides the submission panel. When a customer reply is present but
cannot be sent from Router, the default is **Disposition/status only · no message**.
Internal-note posting remains an explicit separate choice. Required fields,
exact-payload review, stale/duplicate protection and explicit status selection
remain intact. Nothing is sent or posted by opening/reviewing dispositions.

The local API-auth activation setting was enabled. The unfinished outbound-SMS
pilot was disabled; restoring disposition created no delivery rule and sent no
text. Saves are local; GitHub publication remains with the evening sync.

# Reviewed Zendesk SMS and shared rate-limit handling — November 17, 2026

This earlier section describes the separately configured native Text prototype,
not the Opendoor provider now described above.

The existing review/submit transport now supports an opt-in `sms_reply` mode for
verified native SMS tickets. Sam confirmed that SMS must use the direct Zendesk
API, not the Zendesk MCP. Do not reroute SMS sends through MCP `update_ticket`;
the existing MCP connection remains separate. SMS requires API credentials, a pinned active Text
trigger and administrator-attested synthetic route testing. Missing setup stays
copy-only with a visible blocker. The exact recipient/sending phone and message
are reviewed before approval. Public-comment, SMS-notification and handset-
delivery outcomes remain separate; uncertain writes block replay.

Local Python Zendesk HTTP calls share persistent pacing, account and endpoint
headroom checks, and at most three explicit-429 retries honoring Retry-After.
Timeouts, 5xx and ambiguous writes never retry. Long cooldowns return a visible
wait/review instruction, not a background queue; waiting cannot extend approval.
Other clients share Zendesk capacity, so this reduces but cannot eliminate 429s.

Setup, constraints and sources: [design/zendesk-sms.md](design/zendesk-sms.md).
Credentials remain local and owner-only. The supplied credentials pass local
format/permission checks and the API identity check matches the configured agent.
API authentication is enabled locally. Outbound SMS delivery remains separate
and disabled pending end-to-end verification. No live SMS, restart, active-tab
reload, commit or push was performed. Saved locally on `codex/work`, preserving
unrelated work; GitHub publication remains with the scheduled evening sync.

# Matching mirror messages shown once — November 17, 2026

After confirming live history works, Sam requested that the same message not
repeat as separate OpsHub and Zendesk bubbles. Matching cross-source copies now
share one displayed bubble labeled Zendesk · OpsHub SMS. Grouping requires exact
complete text (only outer whitespace/line endings normalized), the same side of
the verified customer conversation, valid timestamps within one minute and a
unique one-to-one pairing. Same-source repeats, ambiguous multiple matches,
changed text/case, opposite directions, shortened bodies and unknown/distant
times remain separate. This supersedes the earlier deliberate mirror-duplication
display; it is a presentation group, not a claim of shared external identity.

Both namespaced original IDs/timestamps remain attached to the display group.
Zendesk stays primary, preserving the exact reply-target ID/body/marker. No
underlying source record, saved draft, ticket state or delivery receipt is edited
or merged. Existing Opendoor styling is unchanged. Synthetic tests cover inbound
and outbound grouping, repeated-message safety, both themes/mobile widths,
unchanged source objects, original reply target and read-only action guards.

Saved locally on `codex/work`; JavaScript-only, no server restart, working-tab
reload, customer lookup or action is needed for activation. Preserve unsent work
before a normal page refresh. Publication remains with the evening sync.

# Zendesk requester contract correction — November 17, 2026

The first automatic rollout stopped before OpsHub matching with “The ticket
requester could not be verified.” Inspection of the configured Zendesk MCP source
confirmed its get_ticket wrapper fetches the exact ticket requester by top-level
requester_id, but embeds only name/email/phone, not another requester.id. Router's
new join had incorrectly required that omitted duplicate ID. Synthetic fixtures
had included it and therefore missed the real connector shape.

The join now accepts that documented flat summary and a wrapped ticket response,
requires a positive integer top-level requester_id, and still rejects any
explicit conflicting/malformed nested ID. No name inference, ID invention,
customer-match bypass, broader search or connector/plugin-cache change was added.
The main fixture now uses the actual flat/no-nested-ID contract; regressions cover
both shapes, optional consistent IDs, mismatches and missing/invalid bindings.
These are synthetic records, not a copied customer case.

Saved locally on `codex/work`. The currently running service has not loaded this
follow-up backend correction; it requires another explicitly authorized idle
restart. No live ticket was opened, no user tab refreshed and no customer action
performed during diagnosis. Activation capability:
`ticket_opshub_top_level_requester_binding`. Publication awaits the evening sync.

Activation follow-up: Sam approved this correction's idle restart. The exact
service was rechecked for active work/submissions/request sockets and gracefully
restarted. The replacement reports corrected requester binding and automatic
OpsHub history enabled; served JavaScript matches the saved source. All 8,657
non-log saved-state files retained identical hashes. No customer lookup, send,
post, tab reload or action replay was used for activation verification. The
open page can use Retry OpsHub history to re-run its previously blocked read;
activation alone does not prove that customer's OpsHub match or thread contents.

# Automatic OpsHub history activation — November 17, 2026

Sam clarified that OpsHub messages should appear without a Connect step. The
verified customer's SMS history now loads automatically into the existing
Zendesk chain; there is no Connect or routine Refresh button. Successful reads
are reused for at least a minute and refreshed through the selected ticket's
existing read-only refresh path. Failed or unresolved identity is not repeatedly
polled: a compact blocker and explicit Retry OpsHub history are available instead.
Source labels, customer matching, unsent work, original draft target, posting
authority and Opendoor styling are unchanged. This supersedes the opt-in/manual
refresh description below. No live record was opened for a maintenance test.

Automatic-chain, existing live-message and draft-tab synthetic browser checks,
24 focused backend/HTTP checks, submission handling, 17 routing/nine fast-path
checks, JavaScript syntax and whitespace checks passed. The combined chain test
covers automatic arrival without a button, read reuse, bounded success refresh,
explicit failure retry, stale ticket/contact responses and unsent operator text.

Sam explicitly approved the restart. The exact port-4178 service was verified
idle (no running/queued work, active submissions or established request sockets)
and gracefully restarted. The replacement reports both OpsHub history and
automatic-history capabilities enabled and serves byte-identical saved JavaScript.
All 8,657 non-log saved-state files retained identical hashes across restart and
metadata-only verification. No browser tab was reloaded and no send/post or
customer action replayed. The operator's normal refresh loads the automatic UI;
live customer matching remains untested by maintenance. Saved locally on
`codex/work`, awaiting the scheduled 7 p.m. GitHub synchronization.

# OpsHub SMS + Zendesk conversation context — November 17, 2026

Sam clarified that “Opsloop” meant the existing OpsHub MCP. Connect OpsHub texts
now performs an optional, read-only join in the customer reply card: recent SMS
and public Zendesk messages share one chronological chat chain with source labels.
It does not change the Zendesk draft target, generate a draft, send an SMS, post a
note or merge profiles/tickets. Mirror records remain separately attributed when
there is no verified shared message identity; matching wording/time is not proof.

The server independently reads the selected ticket's requester, searches only an
exact email or complete international phone, rejects ambiguous/incomplete matches,
then re-reads the current customer via the captured GetRespondToSmsCustomer query.
The generic get_customer wrapper is lead-keyed, not customer-UUID keyed, so it is
not used. Only the verified UUID reaches get_thread; each included SMS must also
match a current customer phone. Unknown direction, invalid time, failed/queued
outbound status and another counterparty are excluded rather than called sent.
There is a bounded US-phone empty retry, no broad name/property/global search,
and unresolved contacts remain an explicit read-only blocker.

OpsHub reads are scoped to one ticket/requester/view, coalesce while pending and
never update a different ticket or inherit context after a contact change. The
read-only connector has a closed tool/operation/argument allowlist before startup.
Messages remain in bounded browser memory, not new persisted history or logs.
OpsHub has a checked time and manual refresh; existing Zendesk polling is unchanged.
The existing Opendoor palette is retained. No new workflow/business rules were
added to Router-owned skill overlays.

Synthetic validation: nine new OpsHub backend/HTTP safety checks, all 734 isolated
Python checks, combined-chain UI (including stale reads, mismatches, ambiguous
matches, source labels and mirror handling), existing live-message/draft-tab UI,
submission handling, 17 routing/nine fast-path cases and syntax/whitespace checks.
Desktop/mobile screenshots in both themes were inspected. No live customer record
was used to test the integration. The new handler needs an explicitly authorized
safe Router restart; maintenance has not stopped/replayed work or refreshed tabs.
The configured Router OpsHub stdio transport initialized successfully and exposed
all three required read tools; this metadata-only check read zero customer records
and performed zero mutations. Customer-read authorization remains untested live.
Saved locally on `codex/work`, pending the existing 7 p.m. GitHub synchronization.

# Refresh-induced reader jumps — November 17, 2026

The later recordings identified sudden scroll-position changes, not simply
sticky-tab overlap. Action refresh logic was setting an already-grouped drafted
message's inner disclosure closed; the draft-presentation observer reopened it
in a subsequent microtask. A layout read between those operations reduced the
reader's scroll range and permanently clamped its position. An isolated fixture
reproduced a 461 → 146 pixel jump without wheel input using the ordinary action
refresh plus sidebar layout path. This explains the position-dependent symptom:
the lower reading position no longer fit inside the briefly shortened content.

Action refreshes now leave expansion of a ready message inside draft Details to
the existing draft-presentation owner. They no longer transiently collapse it.
Standalone/undrafted previews, manual expansion, new-message and ownership guards
retain their original behavior. No further theme/layout change, scroll snapping,
poll suppression, customer mutation or forced scroll restoration was added.
The same fixture remains at 461 pixels before and after refresh after the fix.

`scripts/test_draft_tabs.mjs` now checks synchronous non-collapse and exact reading
position across action/sidebar refreshes and unchanged network polls at five
positions, on two synthetic tickets, both themes and four sizes. The second
ticket includes eight public messages with Earlier messages expanded. The new
assertion failed before the fix. Draft-tab, live-message, supporting-details,
stationary-switching, customer-message-chain and ticket-review checks pass;
submission, routing/fast paths, all 725 isolated Python tests and
syntax/whitespace checks pass too.

Saved locally in canonical Skill Router on `codex/work`. Static-file readback
can verify delivery without touching working tabs. No live customer lookup,
action, active-tab reload or service restart. Preserve unsent work before a
normal refresh to load the corrected script. GitHub publication remains with
the scheduled 7 p.m. America/New_York sync; this is not a remote/main update.

# Customer reply message chain — November 17, 2026

The customer message card now shows the three most recent public messages as
left/right chat bubbles, with names where verified, timestamps, a latest-customer
marker and an Earlier messages disclosure for the rest of the existing preview.
The Draft reply footer and its action guards are unchanged. Existing Opendoor
warm-neutral/blue surfaces support both themes and compact screens. Non-requester
messages say Public reply rather than inventing a current-operator or employee
identity. Private notes, drafts and model text never become conversation bubbles.

This uses the existing bounded Zendesk read, with no extra lookup or generation.
Missing history, omitted older comments, shortened text and other-channel limits
are disclosed. The optional OpsHub SMS connection is described above. History-only changes
refresh the chain, unchanged polls preserve focus and selections, and expanded
earlier messages survive same-message refreshes. Ticket and assignment isolation
remain in place. Synthetic coverage: `scripts/test_customer_message_chain.mjs`.

Validation: the new chain fixture, existing live-message, ticket-review and
draft-tab browser checks, all 725 isolated Python tests, submission handling,
17 routing/nine fast-path cases, JavaScript syntax and whitespace checks pass.
Desktop/mobile screenshots in both themes were visually inspected. Browser
checks use fresh headless fixtures, not the operator's working browser.

Saved locally on `codex/work`; no live customer action, working-browser attachment,
active-tab refresh, service restart, commit or push. Static changes load on the
next normal refresh after unsent work is preserved. GitHub publication remains
with the existing 7 p.m. America/New_York sync.

# Draft-tab scroll overlap — November 17, 2026

The initial eight-pixel gutter correction was incomplete: a follow-up recording
showed sticky tabs still overlapping Suggest a correction and disappearing at
the short draft's boundary while Details scrolled. Customer reply / Internal
note now own a separate frame row above the reader, not a sticky overlay inside
the output. Draft and Details content scroll below it without covering each
other. Existing Opendoor theme surfaces and the same tab buttons/handlers are
retained. Detaching a draft clears its navigation; stale/new-message and completed
draft guards also hide the separate row. Exact text, unsent edits, per-tab reading
positions, ticket isolation, Copy/Edit and submission authority are unchanged.

The expanded regression first failed on the old sticky overlap, then passed
long-draft scrolling plus recording-shaped short drafts/expanded Details, full
scroll boundaries and real wheel up/down on two synthetic tickets, both themes
and four sizes. Synthetic screenshots were visually checked. Existing dock,
stationary switching, live-message stale guards, ticket review, completion,
supporting-details and adaptive-composer fixtures pass, as do 725 isolated Python
tests, submission handling, 17 routing/nine fast paths and whitespace checks.
Warning cases scroll the full composer into view so help remains reachable too.
Tests use fresh headless browsers, never working Chrome. Static-file readback
confirmed the running app serves the exact updated HTML/CSS. No live customer
lookup/action, active-tab reload or service restart. Saved locally on `codex/work`;
preserve unsent work before the next normal refresh to load the static fix.
Publication remains with the existing 7 p.m. America/New_York sync.

# Operator authentication correction — November 17, 2026

The ownership guard was correctly comparing against the authenticated actor,
but local token mode used a different agent from the workstation operator.
Disabled the ignored `.runtime/zendesk-api.json` activation switch to restore
the already-verified operator session. No token/cookie file, ticket assignment,
workflow guard or identity comparison was changed. Authentication selection is
reread for every new transport instance; subsequent polls/preview reads do not
need a service restart. Existing approvals stay bound to their original auth
snapshot and must be reviewed again after switching accounts.

Read-only identity and exact-assignee verification confirmed the intended
operator, `yours` ownership and allowed drafting. The regression switches from
a different synthetic token actor to the synthetic ticket owner's session in
one process and verifies both sidebar metadata and drafting access, preserving
all credential files and making only mocked GET requests. All 37 focused
transport/status/draft-access tests passed. Administrator-only SMS operations
remain subject to the operator's actual permissions; no send was tested.
No active-tab reload, restart, live ticket update or GitHub publication occurred.
Local regression/documentation changes await the scheduled evening sync.

# Assigned-elsewhere drafting guard — November 17, 2026

Tickets assigned elsewhere no longer offer reply drafting in the current
message, full-message preview, empty state or inbox. A view-only explanation
replaces the drafting prompt; the extra “No draft for this reply yet” prompt is
suppressed. Existing saved drafts, unsent text and read-only message access are
preserved. Sidebar ownership updates also suppress controls when the message
preview comes from an older server or saved conversation.

Ticket reads now include verified ownership/draft availability. Before new
reply generation, revisions or local draft reuse, the server independently
checks the exact ticket and current agent, after instruction-queue waits.
Another agent's assignment, unknown ownership and inactive tickets block before
model execution. Verified yours/unassigned active tickets retain explicit
drafting. Preview reads reuse their already-fetched ticket; ownership checks
never read customer comments, employee directories or names and never write.

Validation uses isolated synthetic tickets and a separate headless browser:
725 Python checks; ticket entry/ownership, live messages, ticket review, status
and empty-state browser regressions; submission handling; 17 routing and nine fast-path
cases; JavaScript syntax and whitespace checks. No customer lookup, live action,
working-browser attachment, active-tab reload or service restart was performed.
Static controls load on the next normal refresh after unsent work is preserved;
the new server-side enforcement requires a separately authorized safe service
restart. Saved locally on `codex/work`; publication remains with the existing
7 p.m. America/New_York sync, not a completed GitHub/main update.

# Merge-guide rollout compatibility — November 17, 2026

The initial frontend update exposed How to merge before the running server had
the guide API, producing a 404 and an unhelpful instruction to ask Router again.
That mismatch is fixed without restarting the user's service: only a missing
API (404) loads `operator-guides.json`, a generated display bundle of the same
inventory-verified owning excerpt. Bundle text is never independently authored.
`python3 scripts/build_operator_guides.py --check` and the Zendesk contract suite
verify it against the current owner; the script otherwise emits JSON for a
reviewed source edit and never writes files or imports the server. The browser
checks the bundle's content hash. API source-integrity failures (409), other
errors and mismatched bundle bytes do not fall back or imply verification.
Consecutive numbered Markdown steps render as separate list items.

The exact new-page/old-server case is covered by an isolated synthetic UI
fixture, together with five real owner-authored steps, untouched copy boxes,
no model/mutation, corrupt-bundle rejection and no 409 bypass. Existing source,
contract and submission checks pass. Read-only static-file verification confirms
the existing service serves the exact bundle. No service restart, working-tab
reload, customer lookup or ticket action was performed. Preserve unsent text and
refresh normally when convenient to load the corrected page; the guide no longer
needs a backend restart. Saved locally for the scheduled evening sync.

# Stationary inbox ticket switching — November 17, 2026

Ticket workspaces keep the input at the bottom throughout saved-draft review,
first-message loading and incoming-message review. Help retains the same slot
with or without the optional disposition dock, instead of changing rows. The
reader absorbs content-height changes; short windows release the old draft
minimum height so the input stays on screen. Other workflows retain their
content-following composer. A static, accessibility-hidden message placeholder
accompanies the existing loading status; no shimmer, slide, delay or new action.
Existing warm-grey surfaces and brand-blue controls are preserved.

The new synthetic `test_ticket_switch_layout.mjs` samples intermediate frames
and verifies stationary input/help/header, delayed reads, message expansion,
unsent text, no overflow and no generation across both themes and five sizes.
Empty-state, dock/disposition, draft-tabs and non-ticket adaptive-composer suites
also pass, as do 719 isolated Python tests, submission, 17 routing/nine fast-path
checks and syntax/whitespace checks. The older navigation suite still fails at
line 90 expecting a transient notice to be visible inside the previously
collapsed Customer message & activity section. The same assertion fails when
these new ticket-layout selectors are disabled in the isolated fixture; no
existing test was weakened or unrelated presentation behavior changed.

Saved in the canonical application source on `codex/work` after fetching and
reviewing origin/main `03e538d` and origin/codex/work `851ea51`, retaining accepted
local changes and the remote sidebar fixes. No live ticket, working browser,
runtime storage, service restart or tab reload was used. These static assets
load on the next normal refresh after preserving unsent work. GitHub validation,
commits, pushes and main integration remain for the scheduled 7 p.m. sync.

# Guided Zendesk ticket-merge handoff — November 17, 2026

Explicit recommendations now appear as a compact Suggested ticket merge card,
not a dump of the entire operator appendix. The card separates the proposed
source (would close) and destination (continue here), makes only supplied exact
Zendesk ticket URLs clickable, and preserves the reported reason, outstanding
ask and approval/capability blocker. The full response remains collapsed in
Operator context. Conflicting, missing or self-directed pairs are not guessed.
Customer reply/internal-note content is unchanged; no merge action is added.

How to merge in Zendesk expands a read-only procedure excerpt from the registered
Zendesk recipe. The API checks active/canonical source equality and inventory
hashes before returning only its marked operator-guide excerpt. Unknown guides,
conflicting copies and stale hashes fail closed. Router does not own a second
merge playbook, invoke a model, inspect live tickets or mutate records to show
the steps. The owning recipe now requests a compact labeled recommendation with
an actionable next step. Its active project source, canonical agent-skills mirror
and provenance hashes are reconciled locally; unrelated accepted work is retained.

Validation: 719 isolated Python tests, a focused 101-test source/contract rerun,
submission checks, 17 routing/nine fast-path cases, merge-handoff, ticket-review
and shared pending-outcome headless fixtures pass. Fixtures cover legacy and
labeled output, guide loading/retry, source ownership, supplied links, ambiguity,
copy isolation, stale/restored views, narrow layouts and HTML safety. No live
ticket, working browser, runtime-state edit, service restart or tab reload.

Saved locally on existing working branches for the scheduled 7 p.m. sync; no
commit/push/main integration performed. The compatibility follow-up above removes
the guide's restart dependency; preserve unsent text before a normal page refresh.
No restart has been performed.

# Finished ticket draft first — November 17, 2026

Completed, current ticket drafts now lead the reading area. The existing local
save/delivery receipt is a compact line above the reply/note tabs, not another
large card. Copy, Edit, selected tabs, exact wording and all save/post guards are
unchanged. Opendoor warm-grey surfaces and blue controls keep the draft primary.

Settled customer messages and routine activity/timing live in the expandable
Customer message & activity section below the draft. Verified future-use source
receipts remain separate, with one compact expandable summary after the draft;
the local-copy verification/GitHub scope explanation is inside their details.
These are presentation moves of the original nodes, so reading and keyboard
order match. No draft is regenerated, saved, sent or posted by the new layout.

Unmatched/new incoming messages, stale/incomplete output, source-save blockers,
local save failures and unavailable customer-message refreshes retain prominent
placement. Original positions restore when the draft is no longer current.
Existing customer-message preview controls remain available above the draft.

Saved locally on existing `codex/work`, preserving unrelated accepted changes.
Origin was fetched and affected source/history checked against origin/main
`03e538d`; no publication or main integration was performed. Static assets load
on the next normal operator refresh after preserving unsent work. No active tab,
live ticket, runtime storage or service restart was used for verification.

719 isolated Python tests, submission/routing/fast-path checks, and synthetic
draft-tabs/saved-outcome/review/live-message/empty-state/correction/source-save UI
checks pass. Light/dark and desktop/mobile previews use fictional records and
independent headless instances. The older `test_draft_first_save.mjs` still times
out trying to edit during an active save at line 104; the same failure reproduces
with this presentation logic removed. Its existing `runInFlight` edit guard was
not weakened. Publication checks/commits/pushes remain with the 7 p.m. sync.

# Ticket entry starts a message-bound draft — November 17, 2026

Submitting a bare ticket number, Ticket # entry or full ticket URL explicitly
requests the customer reply and internal note, using the same draft-only intent
as inbox Draft. Merely opening saved history, viewing a message or polling stays
read-only. This does not restrict entry to tickets in the operator's own inbox.

Before a latest-activity draft without a review handle starts, the page obtains
the existing server-held read snapshot for that exact ticket. The same request
carries its review handle into generation, binding the saved draft to the incoming
message. Previously, typed entries/reply checks could generate an unbound pair
that the incoming-message UI hid as an earlier draft, offering Draft again.
Unknown, failed and mismatched evidence stops before generation. No binding is
inferred from assistant wording, customer text or a concurrent message poll.

The button says Reading ticket during that read, Drafting for explicit bound
draft work, and Working for other ticket requests. Mentioning a draft in a
question is not generation. Stop during the pre-draft read prevents a later
model request; switching chats lets the original request finish only in its own
record. Existing unsent input, duplicate guards and send/post boundaries remain.

Saved locally on existing `codex/work`; no workflow-source instructions changed.
Tests use synthetic HTTP fixtures and independent headless browsers, not working
Chrome. The update loads on the next normal page refresh; preserve unsent work
first. No live-ticket operation, runtime-state edit, service restart or browser
reload was performed. GitHub publication remains with the existing 7 p.m. sync.

# New/open tickets above solved work — November 17, 2026

The stationary ticket layout had overridden New/Open priority unless a verified
customer follow-up placed the ticket in Needs response. The sidebar now keeps
Needs response first, then explicit pins, New & open tickets, other tickets, and
Solved & closed tickets. New inbox arrivals without reply metadata appear above
completed work. Positions stay stable within each section; draft completion and
ordinary timestamps do not reshuffle them. Solving/reopening changes sections
without changing the viewed ticket, unsent work, pointer guards or action receipts.
Only fresh confirmed lifecycle status establishes New/Open or resolved grouping.

This supersedes the cross-status stationary-order description below; stability
is within lifecycle sections. Saved locally in this canonical repository on
`codex/work`, preserving unrelated accepted changes. No live-ticket operation,
working-browser reload, service restart, commit or push; publication remains with
the existing 7 p.m. America/New_York synchronization task.

All 718 isolated Python tests and synthetic history/reply-priority model,
status/reply-priority/inbox/sidebar UI,
submission-handler and 17 routing/nine fast-path regressions pass, as do JavaScript
syntax and whitespace checks. UI tests use isolated headless fixtures, not the
working Chrome session. This display-only asset loads on a normal page refresh;
finish active work and preserve unsent text before refreshing.

# Earlier caller/profile clarification — November 17, 2026

Fresh XA Notes warm-ups and first-call turns now attach the exact registry-owned
merge decision skill alongside the note source, once. Detailed browser execution
stays in its inventoried on-demand reference; reference changes invalidate stale
Notes context without running customer actions. Same-call continuations reuse
the original thread, pending question and posting authority. Missing deferred
tool binding is handled by the owning Notes instructions, not a Router workflow
overlay. No model, permissions or identity/verification gates are changed.

Saved locally for evening publication. Sam subsequently authorized the idle
restart on November 17. Running/queued markers, the submission journal and the
exact service's request connections were clear immediately before stopping it.
The replacement service responds normally and serves the current Notes/merge
source revisions. All 8,644 non-log runtime files and the six checked runtime/
instruction sources retained identical hashes across restart and read-only
verification. No browser tab was reloaded or customer action replayed. Isolated
tests and activation do not establish a measured live speed improvement.

# Retained escalation Post it fast path — November 17, 2026

Eligible newly prepared, single-caller escalation drafts now retain an exact
note-only posting snapshot. Explicit Post it uses the retained native MCP
connection for one sent-message lookup and one CONTACT post, with no model turn
or post-receipt generation delay. Workflow matching, note preparation and exact
payload rules live in the inventory-selected Escalations helper, not Router.
Readiness requires a confirmed draft plus its matching dry-run after all existing
workflow gates; a dry-run is never a post receipt. Old cases without a snapshot,
automatic-review mode, edits, multi-contact cases and workflow forms retain
checked handling. This is not a universal instant-post promise.

Snapshots bind workflow/request/note version and source revision; stale buttons
cannot post. The durable pre-write journal blocks uncertain writes through every
mutation continuation. A current matching note receipt can resolve the journal;
a missing search result alone cannot authorize another post. A durable successful
receipt survives interruption before final cleanup. No external action is replayed
on startup, verification, source maintenance or saved-case opening.

Local changes and canonical helper hashes are saved for the scheduled evening
sync. Activation requires an explicitly authorized service restart and idle-tab
refresh; neither was performed during maintenance. Validation is synthetic,
using locally configured authoritative packages, not a live latency acceptance.
Capability: `escalation_direct_post_completion`.

Activation follow-up: Sam authorized the idle restart on November 17. Rechecked
all persisted running/queued markers, the submission journal and the exact
service's TCP connections immediately before stopping it; no work was active.
The replacement service reports this capability enabled and full-access mode,
and serves the exact current page source. All 8,644 non-log runtime files retain
identical hashes across restart and read-only verification. No browser tab was
refreshed and no customer action or model task was replayed. The operator can
refresh the idle page after preserving unsent text; live latency remains untested.

# Latest saved correction first — November 16, 2026

Ticket corrections now lead with the current saved draft, not an older failed
request. The compact status identifies the fields that actually changed:
“Customer reply updated,” “Internal note updated,” or “Customer reply and internal
note updated,” followed by “Saved locally · Not posted.” An explicit no-reply
placeholder is not counted as a customer reply update. Repeated unchanged output
is labeled unchanged, not falsely described as a new wording correction.
The saved time and “This Mac” identify the local persistence boundary.

For team leads: open the ticket, use **Edit** beside Copy, make the correction,
then use **Save**. This visible editor saves this ticket's draft only. A new
success banner appears only after the ticket/request/version-bound save receipt
is accepted. Unfinished or failed edits cannot retain that success banner;
unsaved, saving and failed-save states appear prominently above the draft.
Unconfirmed edits keep their warning across same-source ticket navigation.
Requests to save future-use guidance still use the owning-source verification
workflow; a draft-save receipt does not establish a skill-source save.

The server persists changed-field metadata, base request, draft version and save
time with the draft turn. Existing saved corrections can also be presented from
their unchanged durable transcript without migrating or replaying live cases.
Opening a conversation selects a newer accepted correction over a superseded
draft-format failure. The old failure stays in collapsed ticket history; its
obsolete recovery control and sidebar attention badge no longer dominate the
corrected draft. Draft-only failures offer revision rather than an unrelated
action-outcome check. Unresolved action outcomes, later failures, pending source
saves, wrong-ticket responses and concurrent running requests retain their guards.

The corrected field is immediately visible in the tested desktop and narrow
layouts, using the existing Opendoor warm-neutral/blue design. No-reply cases
open the internal note, and the redundant submitted-request row is omitted from
the saved-draft view. Copyable text, other draft fields and unsent composer text
are preserved. The local status is separate from Zendesk delivery: matching
confirmed submission receipts update it to Sent/Posted, and uncertain matching
attempts remain explicitly unconfirmed. Reopening a ticket never posts anything.

Synthetic coverage: `scripts/test_ticket_draft_outcomes.mjs`,
`scripts/test_ticket_saved_outcome_ui.mjs`, `scripts/test_draft_persistence.py`,
and the existing direct-save, inline-save, source-save, submission, stale-message,
history, draft-tab and correction fixtures. Screenshot artifacts for the
inline-save test now use a unique temporary folder, not production runtime
storage. The full isolated Python suite passed (695 tests), as did 17 routing and
nine helper cases. An older navigation fixture still fails its pre-existing
“no redundant ticket-details panel” assertion with these new saved-outcome
helpers disabled; it is not reported as passing.

Saved locally in the canonical Skill Router workspace on `codex/work`, retaining
unrelated accepted work after reconciling origin/main. No workflow-source overlay,
live-ticket operation, working-browser reload, service restart, commit or push.
Activation requires an explicitly authorized idle restart and a normal page
refresh after preserving unsent work. Publication remains with the scheduled
evening synchronization; this local save is not a GitHub synchronization claim.

# Stationary ticket sidebar and deliberate navigation — November 16, 2026

The supplied recording shows ticket rows reordering as working/finished timestamps
and live status change, transient status text changing row heights, and a confirmed
solve handing off automatically. Router now keeps ticket order stable for the open
workspace: incoming tickets append to the ticket section, existing tickets do not
move when work finishes or lifecycle checks update, and explicit pins still work.
The section is labelled Tickets, not an open-only heading that would become false
when a stationary ticket is solved. Search/filter operates on the same queue.
Reload starts a fresh display order; no persisted status or action evidence changes.

Ticket cards reserve consistent space for lifecycle and activity badges. Refresh
uses a small non-animated indicator without another line, and the selected ticket
has a literal Viewing label in addition to the existing brand-blue selection cue.
The scroll area reserves its scrollbar and does not stretch sparse rows. Existing
warm-neutral/blue Opendoor surfaces and reduced-motion behavior are preserved.

A confirmed solve or verification stays on the completed ticket and its receipt.
Only Next open ticket (or a manual ticket selection) navigates. The explicit next
action retains its acknowledgement, short crossfade, cancellation on typing/manual
selection, fresh-status check and stale-selection guards. No write is replayed.

Synthetic coverage in test_history_view, test_ticket_inbox_sidebar,
test_ticket_status_browser and test_ticket_completion verifies stable arrival,
concurrent-work and completed-work geometry, retained selection/focus, width/search,
solve/reopen, pending/uncertain outcomes and explicit-only next-ticket navigation.
These fixtures and the general sidebar/submission suites passed, as did 694 isolated
Python tests, 17 routing/nine helper cases, syntax and whitespace checks. The older
test_ticket_navigation fixture still fails its unrelated hidden ticket-details-panel
assertion; disabling this task's sidebar integration in memory reproduces it.
It is not reported as passing. Publication validation remains with scheduled sync.

Saved locally in the canonical Skill Router repository on existing codex/work after
fetching origin and reviewing affected source/history against origin/main 03e538d,
preserving accepted local changes. No live tickets, active browser, runtime state,
service restart, commit or push were used. These are static interface changes;
preserve unsent work before a normal refresh to load them. GitHub integration
remains with the existing scheduled synchronization task.

# Assignment review delays and visible waiting state — November 16, 2026

Closer inspection after Sam's clarification confirms the preparing-review
dialog abruptly disappears around six seconds, with a small Zendesk-disconnected
error behind it. A later attempt reaches the interface's confirmed state; that
does not negate the earlier failure. This review did not independently read,
resend or repair the recorded live ticket.

Assignment options still load the complete verified directory. Preparing and
submitting an exact selected assignment now re-read only the selected group,
assignable membership and agent. Existing bounded, fixed-path pagination stops
once that particular group/pair is evidenced; unrelated users are not fetched.
Explicit Unassigned needs only its group. Eligibility, current names, fresh
submit-time checks, collision protection, approval identity, audit/readback
confirmation and uncertain-write/no-resend guards remain unchanged. No cached
directory is substituted for fresh action-time eligibility. A 251-person
synthetic fixture reduces assignment-directory reads from seven to three when
the pair is on the first page; later-page pairs remain supported. This is a
request-count check, not a live latency measurement or guarantee.

Review/send waits now display elapsed seconds and a longer-wait explanation.
Read-only review says nothing has been submitted and offers Back to edit;
submission warns that delay does not prove failure and never enables a resend.
Waiting timers stop on review closure, completion/replacement and navigation.
The changes retain the existing modal layout and styles.

A failed read-only review now retains an explicit failure explanation in the
modal, with no send action and Back to edit preserving current draft/choices.
It distinguishes this unsent review from any earlier uncertain submission.
Receipt recovery still finds uncertain attempts for verification, but an older
confirmed receipt cannot replace this review's error or imply current success.
No automatic retry is introduced. The disconnected-review fixture checks the
visible error, preserved choices, no send/retry and explicit successful re-review.

Regression coverage: `scripts/test_zendesk_assignment.py` and
`scripts/test_ticket_submit.mjs`, plus the existing assignment and completion
fixtures. Tests use synthetic records, ephemeral storage and fresh headless
browsers; no active Chrome session, production service or customer action.
Validation passed: 693 isolated Python tests, 17 routing/nine helper cases,
submission-handler checks, assignment/submission/completion browser fixtures,
JavaScript syntax and `git diff --check`. Publication checks are deferred to sync.

Saved locally in the canonical Skill Router workspace on existing `codex/work`
after fetching origin and reconciling affected sources against origin/main
(`03e538d`), retaining accepted local changes. No workflow-source overlay,
commit/push or working-tab reload. The initial save did not restart the service.

Activation follow-up: Sam explicitly approved the idle restart. Rechecked all
saved workflow/request running markers, the submission journal and service TCP
connections immediately before stopping the exact verified service process.
No work was in flight. The replacement service responds normally; its served
HTML and submission script match the saved local sources, including the retained
review-failure modal. All 8,660 persisted runtime files retain identical hashes:
none added, removed or changed. No ticket action was replayed, no live ticket was
read or changed, and no working browser tab was refreshed. After preserving
unsent edits, refresh Router normally to load the updated interface. GitHub
publication remains with the existing evening sync.

# Note-only revisions and truthful save state — November 16, 2026

An operator-owned future action such as “I'll close it myself” no longer vetoes
an explicit request to redraft only the internal note. Router selects its
existing isolated draft-edit path, preserves the customer reply, accepts the
validated single-note result and persists the updated pair. The original facts
and request reach the owning worker unchanged under the existing draft-only
restrictions. Only the first-person verb is excluded from the routing veto;
later commands to send/post/close still block this path. Source-save verbs keep
their separate authorization checks. Quoted customer wording cannot itself
select a draft revision. No business policy or workflow-source overlay was added.

Failed updates label each preserved draft “Previous version — not revised,”
including when reopening saved failures. These are presentation labels only;
they never enter copyable text, edit values or source-save/submission evidence.
Existing Opendoor styles are retained. Successful fresh drafts remove the labels.

Unconfirmed manual edits retain both their visible text and unconfirmed-save
state across same-source ticket navigation. Their warning stays visible, and
completed-only draft evidence continues to use the last saved text. Clicking
Done or switching tabs cannot manufacture a save receipt. The draft-tab fixture
was updated from its obsolete assumption that Done alone establishes a completed
save; it intentionally supplies no local-save capability and now tests this
failure case. Verified local-save/reload behavior remains independently covered.

Prevention coverage lives in `scripts/test_workflow_feedback.py`,
`scripts/test_ticket_chats.py`, `scripts/test_existing_ticket_draft.mjs`,
`scripts/test_ticket_completeness.mjs` and `scripts/test_draft_tabs.mjs`.
The cases cover first-person phrasing variants, later explicit commands,
single-note results, persistence/reopening, duplicate requests, retained stale
action guards, old-draft labels and unconfirmed-save navigation. Validation
uses synthetic records and isolated storage/browser fixtures, never live tickets.
The 685 isolated Python tests, 17 routing/nine helper cases, submission controls,
draft-intent, existing-ticket, completeness, conversation, live-message, draft-tab
and dedicated direct-save interface checks passed. Publication checks remain
with the scheduled synchronization workflow.

Saved locally on `codex/work` in the canonical Skill Router workspace after
fetching/reviewing the repository version and preserving existing local changes.
No skill-source change, live-ticket repair, browser reload, service restart,
commit or push. Backend activation still requires an explicitly approved idle
restart; after that, preserve unsent edits before a normal page refresh. Old
failed requests are not silently replayed or declared repaired. GitHub integration
remains with the scheduled evening sync.

# Correction saves return the deliverable — November 16, 2026

In an explicitly selected draft/caller, natural correction saves such as
“Save this correction” and “Save where it belongs” now include an isolated,
complete redraft without requiring a separate redraft command. Notes,
Escalations and ticket drafts reuse the bound context and current owning sources.
Explicit source-only/unchanged-draft requests and requests naming only standing
or efficiency guidance retain the source-only lane. Case facts are not promoted
to reusable rules. The existing source catalog still verifies ownership, local
canonical mirrors and inventory hashes before reporting a verified save.

The complete copyable draft remains the deliverable; a source review paragraph
cannot replace it. A concise save outcome is separate from expandable source
paths/evidence and from the actual posting outcome. Existing coverage means no
duplicate instruction was added, not that a new save or post happened. Failed
or unverified source saves retain the corrected draft and their own warning.
Combined post/save commands reach the existing exact-note gate only when the
correction is ready; original-target, duplicate and uncertain-outcome guards
remain unchanged. Opening an old save-only result displays its explicit original
draft, marked as not revised, with the original review collapsed. It never
regenerates or posts simply by opening. Actual posting blockers stay visible.

The fix belongs to Router transport/presentation, not a second Notes rule.
The registered Notes active/canonical sources and inventory hashes were checked;
the standing direct-post instruction already covers the reported command.
Synthetic coverage: `scripts/test_correction_deliverable.mjs`,
`scripts/test_notes_corrections.py` and `scripts/test_automatic_corrections.py`.
The rendered fixture uses the existing Opendoor neutral/blue styling and checks
both themes, narrow layout, preserved composer text and zero action requests.

Validation: 683 isolated Python tests, 17 routing/nine helper cases, submission,
source-save outcomes, Notes post continuity, pending outcomes, automatic-edit UI,
the new deliverable fixture and whitespace checks passed. One older
`test_draft_first_save.mjs` fixture still times out trying to edit a hidden reply
editor; removing this change's non-ticket rendering branch in memory reproduces
the same failure. That unrelated fixture is not reported as passing, and no live
request was used to investigate it. Publication checks remain with evening sync.

Saved locally on `codex/work`, preserving unrelated work. No live customer action,
working-browser reload, service restart, commit or push. Backend activation
requires an explicitly approved idle restart; GitHub publication remains with
the existing evening synchronization task.

Activation follow-up: Sam approved the idle restart. No running requests,
submissions or open request connections were found before the restart. The new
service responds normally and serves the updated correction display. All 8,660
persisted runtime files retained identical hashes across the restart. No customer
request was replayed, no note was posted and no browser tab was reloaded. Refresh
the page normally after preserving unsent edits to load the new interface.
GitHub publication remains with the existing evening synchronization task.

# Easier ticket-field access — November 16, 2026

Escalation fields use compact cards with Copy beside the value on wide screens,
and full-width wrapped values on small screens. **Expand fields** beside the
ticket heading opens the same copy-only view as the stationary **Ticket fields**
shortcut. Its single-column layout adds **Copy all fields**, preserving ordered
labels, current edits, empty values and line breaks. Keyboard focus starts on
the first Copy button; Escape/Close returns focus to the originating shortcut.
Opendoor theme colors and existing editing, source ordering and posting guards
are unchanged. No send/post action is added.

Saved locally on `codex/work`; publication awaits the existing evening sync.
No working tab was reloaded and no service or live customer state was touched.
Synthetic coverage lives in `scripts/test_pricing_copy_boxes.mjs`.
Field copy/edit, keyboard dismissal/focus return, light/dark and narrow/short
layout checks pass, as do workflow-dock, visual-hierarchy and submission checks,
674 isolated Python tests, 17 routing/nine helper cases and whitespace checks.

# Multi-customer escalation completion — November 16, 2026

Activation follow-up: Sam explicitly authorized an idle restart and saved-case
reconciliation. Current exact OpsHub note reads and the Slack parent read matched
the existing receipt identities, full note-body hashes and shared message link.
Only the two affected response statuses/receipt snapshots were corrected; original
messages, chronology, native handles and unrelated history/state were preserved.
Live API/presentation checks confirm completion, both checkmarks, no attention
flag and no Post it action. No resend/repost, model call or browser reload.
The operator can refresh normally to display the corrected state. Publication
remains queued for the evening synchronization.

Escalations retain a validated `posted_notes` set instead of discarding a turn
with more than one successful note receipt. The singular `posted_note` remains
a compatibility preview. Completion requires one unambiguous receipt per
customer and one independently evidenced Slack message shared by every note.
Confirmed completion removes obsolete draft/blocker controls. Failed create
attempts retain only their target URL/body hash as pending coverage, so one
success out of two cannot finish the workflow. This does not infer recipients
or create permission to post anything.

Explicit verification still requires current reads for every known target;
incomplete checks cannot shrink that target set on the next attempt. Duplicate
events deduplicate, conflicting receipts stay uncertain, and acknowledgement
wording never establishes success. A short acknowledgement of an already
receipt-confirmed completion returns locally without a model/tool call, new
formatting warning or reopened attention. Existing duplicate-post guards remain.

Synthetic coverage: `scripts/test_escalation_multi_receipts.py` (run through
`scripts/safe_checks.py unittest`) and `scripts/test_escalation_completion.mjs`.
The latter checks saved completion/acknowledgement views in both themes, no
action-required card or Post it control, sidebar checkmarks, preserved unsent
text and no operational calls.

Initial implementation was saved locally on `codex/work` without live-state
changes or a restart. Activation and the specifically authorized saved-case
repair were completed afterward as described above. Other previously dropped
receipts still need separate read-only reconciliation; the fix does not
manufacture success for an old saved case.
Publication remains queued for the existing evening GitHub synchronization.

# Manual Slack completion and saved-receipt recovery — November 19, 2026

The receipt adapter now recognizes a successful `slack_read_thread` of the exact
requested message from its leading connector metadata. Manual sends can complete
the retained escalation when every successful CONTACT note links that evidenced
message. Old automatic-send restrictions and draft controls clear on completion;
channel access/routing, send authorization and duplicate-post guards are unchanged.
An arbitrary Slack link in prose or a note is not enough, and a thread read is
not recorded as an automatic send.

For an older affected response, **Verify saved receipts** reparses only that
escalation's archived completed turn: no model turn, Slack send, note mutation or
browser operation. Its session, latest request/version, exact response, note IDs,
customer targets and body hashes must match; partial evidence, pending questions,
concurrent work and changed records remain unresolved. Successful reconciliation
updates only that response's completion snapshot, preserving note text, original
history and unrelated/unsent work. A receipt-only history refresh can update an
already-open response without selecting a different chat or reloading its page.

Synthetic coverage: `scripts/test_escalation_saved_completion.py` through
`scripts/safe_checks.py unittest`, plus `scripts/test_escalation_completion.mjs`
with bundled Playwright on `NODE_PATH`. The browser fixture starts its own
headless browser and synthetic APIs; it never attaches to working Chrome.

Saved locally on `codex/work`. Activation requires an explicitly approved idle
service restart; existing saved-state reconciliation is still pending activation.
No live send/post, service restart or working-tab reload was performed. GitHub
validation/publication remains queued for the existing evening synchronization.

# Clearer escalation surfaces — November 16, 2026

Channel names in supplied blocker/status and destination text now use a
theme-aware blue chip. Warning cards use a soft red tint and alert marker;
copyable notes use neutral reading surfaces; Slack headers and the next-step
dock use blue accents. Opendoor warm neutrals remain the base in both themes.
Orphan deliverable headings, separators and excess blank lines are removed
from the visible blocker only; original responses and copy/edit text remain
unchanged. Highlights are noninteractive text, not inferred Slack links.

`node scripts/test_workflow_hierarchy.mjs` runs an isolated headless fixture
covering distinct surfaces, at least 4.5:1 checked text contrast, long-channel
wrapping at 320px, literal untrusted text, exact draft text, preserved unsent
follow-ups and no action requests. Existing theme, action-dock, pending-outcome
and submission checks also pass. Use the bundled runtime's Node dependencies
via `NODE_PATH` if Playwright is not installed in the project.

Saved locally on `codex/work`; no live tab reload, service restart, customer
action, commit or push. These static assets appear on the operator's next
normal refresh; GitHub publication remains with the scheduled evening sync.

# Handled history and explicitly combined attempts — November 16, 2026

Non-ticket conversation options now include **Mark handled** / **Reopen
attention**, plus **Same issue as → Combine & mark handled** for replacement
attempts that the operator explicitly identifies as the same work. This is
local display metadata, not an account merge, ticket resolution, model action,
new posting receipt or changed execution context. Old requests and results stay
intact and searchable. Opening a handled attempt collapses its historical
warning and hides the old action controls; typed follow-ups remain possible.

Handled state is bound to the exact saved request IDs and result versions. New
or changed work reopens attention; running conversations cannot be handled or
combined. Ticket conversations retain their own status lifecycle. No grouping
is inferred from shared addresses, names, phone numbers or similar prose.
Explicitly anchored corrections retain display lineage even if their execution
context changes; New chat and new-caller boundaries remain separate.

Saved locally on `codex/work`. Isolated regression coverage exercises persisted
grouping, immutable action identities/receipts, disabled working controls,
preserved unsent drafts, historical warning presentation and new-work reopening.
No live history cleanup, customer action, working-tab reload or service restart
was performed. Activation requires an approved idle restart and normal page
refresh; GitHub publication remains with the scheduled evening task.

# Guarded draft reuse and agent-photo fast path — November 16, 2026

Fresh unchanged-ticket checks can retain the exact current draft without a model
turn. Reuse requires a complete, untruncated server-held Zendesk read no older
than 30 seconds, an unchanged fingerprint of the original ticket and comment
responses, the same instruction mode/source revision, and no intervening operator
request. Original evidence must be no older than 60 seconds; another check or
manual edit never extends that limit. Changed internal notes, edited messages,
requester/status changes, missing coverage and legacy drafts invalidate reuse.
Other record facts are not reported as refreshed. Existing drafts remain intact
when fresh generation is needed. Direct manual edits retain their original
evidence age, exact wording and unaffected field. Reuse returns its own durable,
idempotent local receipt, never the old model's usage, timing or action receipts.

The registered Zendesk owner now routes agent existing-photo questions to a
self-contained card, extracted from the larger playbook. Sufficient supplied
ticket evidence is reused; required requester/qualified-flip/assessment and
recent-resolution gates remain. Extra policy searches or browser reads stop
once the required evidence is supported; missing required facts retain a focused
fallback. Workflow instructions are not duplicated in Router.

Validation: 642 isolated Python tests, submission controls, four headless fixture
suites, 17 routing/nine helper cases, skill validation and both repository
whitespace checks passed. `python3 scripts/safe_checks.py reuse-benchmark`
measured 100 synthetic checks at 4.04 ms median / 6.90 ms p95, zero model calls
and zero external reads. These are local fixture/storage timings, not real
connector or model latency. The 15-second median / 25-second p95 fresh-draft
targets remain unverified; no customer request was replayed for timing.

Saved locally in this workspace on `codex/work`, with the active Zendesk source,
agent-skills canonical copies and inventory reconciled on existing
`codex/zendesk-current-refresh`. Compared fetched origin/main 03e538d (Router)
and 8cb3ce3 (agent-skills), preserving accepted local changes. No service restart,
working-browser reload, live customer action, model change, commit or push.
Backend activation requires an approved idle restart; publication remains with
the existing 7 p.m. America/New_York task.

# Live-work isolation and ticket-bound direct edits — November 16, 2026

Server imports now leave persisted state untouched; stores initialize lazily on
first use. Run Python validation through `python3 scripts/safe_checks.py unittest`
and `python3 scripts/safe_checks.py regression`. The wrapper establishes temporary
state before imports, refuses production runtime storage and non-temporary
writes, permits only its own ephemeral loopback fixture servers, and allows only
bundled synthetic Python child processes. It is a trusted-test safeguard, not an
OS sandbox. Browser fixtures launch their own headless browser and must never
attach to the operator's working Chrome. Correction backups, permission files
and metrics honor the same configured state root.

`Edit → Done` now saves just the selected reply/note field through the existing
local ticket endpoint, with no model call or external action. The save binds the
ticket, originating request and exact draft hash, checks the version under the
store lock, rejects busy/stale/mismatched requests, and returns an idempotent
edit receipt. The other field and appendix remain byte-for-byte unchanged.
Completed edits survive reopening/reload and are reused when the inbound has not
changed. Old request output cannot replace a newer saved direct edit. A delayed
save updates only its original cache/record; the current view is not switched.
Worker responses that name another ticket are rejected server- and client-side.

Local-save feedback is separate from future-use source review. Source-review
failure never erases the draft. A backend without `direct_ticket_draft_saves`
reports the edit as retained but not saved; it never fabricates persistence.
Case-only edits use zero model calls/tokens. Existing draft-first generation,
verified context reuse, source ownership and model settings are unchanged.
Privacy-safe metrics distinguish `local-draft-edit` from provider runs and retain
draft-available and source-save timings separately. Benchmark with
`python3 scripts/safe_checks.py draft-benchmark`; its storage timings exclude
browser/network/model latency and are not a ticket-speed guarantee.

Project and shared browser instructions now prohibit live-work interruption
during maintenance. Shared active/canonical guidance and inventory hashes agree.
Application changes are saved locally, not activated by this maintenance work:
service restart/browser reload requires the operator's explicit permission.
GitHub publication remains queued for the scheduled evening sync.

# New-reply request notices — November 16, 2026

Undrafted incoming messages now feature a full-size Draft reply action: a clear
heading, reassuring draft-only copy and a 56px-high blue button. The next-step
area uses two columns on wide windows and a full-width button on narrower ones,
with the existing Opendoor typography, warm neutrals and theme-aware text. The
same existing button/handler retains ticket identity, duplicate-click, busy and
no-send guards; drafted-message context stays compact. This is a local static
asset change only; no live tab reload or service restart is part of maintenance.

Follow-up: earlier customer replies and internal notes (including their tabs)
are now hidden from the active draft area when a verified incoming reply has no
matching draft. The page says No draft for this reply yet and directs the
operator to Draft reply. Hidden draft/editor elements and unsent text are
preserved, not deleted or automatically rewritten. Submission review and send
handlers reject this stale-draft state, including previously opened approvals
and delayed review results. Verification of attempted writes remains available.
Only a draft bound to the newest message returns to the active draft area.

Focused validation: live-message, exact submission (including old approvals and
delayed preparation), private-note and general submission checks pass, as do 41
isolated Python storage/context/safety tests and whitespace checks. The broader
draft-tab fixture still fails its Done/completed-edit assertion; an in-memory
comparison with the new draft hiding disabled reproduces the same failure. That
fixture does not provide the direct local-save capability/receipt required by
the separate direct-edit changes. No live tab or service was restarted.

When a verified incoming customer message has no matching draft yet, settled
guidance/draft and stopped-request notices collapse under Previous request
details. Old verified source receipts and processing times no longer crowd the
new message. Stopped-request verification remains available in a collapsed
control; actual failures and unresolved source-save warnings stay visible.
Existing copyable drafts, live editors, composer text and manually expanded
details are preserved by read-only polling. The existing Opendoor palette and
typography are reused. No automatic generation, send, post, browser reload or
service restart is introduced.

Synthetic coverage lives in `scripts/test_ticket_live_messages.mjs`, including
arrival, restored historical results, stopped recovery, unresolved warnings,
ticket switching and returning to a draft bound to the newest reply. Saved
locally on `codex/work`; GitHub publication awaits the scheduled evening sync.

# Merge/browser execution repair — November 13, 2026

The owning Notes/Escalations skills and Notes/Zendesk adapters now agree with
the shared browser owner's runtime selection: configured Agent 360 for Router
while native worker access remains unverified. The account-merge owner specifies
the correct plural OpsHub customer route and immediate 404 diagnosis. Its shared
tested guard decodes nested MCP JSON, batches already-decided UI steps and checks
fresh state after uncertain background clicks without automatically retrying a
merge, contact save or post. Identity/warning reviews and unfocused windows stay
required; no external browser implementation or permission setting was changed.

Router now tracks the inventory-verified shared browser package, including its
code, in Notes and workflow context revisions. Retained Notes continuation
refreshes exact browser instruction text when needed; executable helpers remain
on demand. The `shared_browser_dependency_refresh` capability identifies this
adapter update. Maintenance never resumes a customer workflow. Synthetic tests
do not establish a new live latency result. Changes are saved locally on the
existing branches for the scheduled evening GitHub synchronization.

# In-place OpsHub note corrections — November 12, 2026

For a verified posted Notes call, `Post it` / `post the corrected note` now
updates the original CONTACT note with `UpdateCustomerNote`, retaining its note
ID instead of creating a replacement and deleting the old note. The exact
corrected five-field plain-text body and caller-bound receipt are checked before
the one MCP update. Unchanged caller/property/operator lookups are not repeated.
Explicit repost/restore commands retain their separate create behavior.

Only a successful returned ID matching the original can confirm an edit. Wrong
targets, multiple originals, superseded bodies, errors, dry runs and uncertain
outcomes cannot trigger replacement, deletion or automatic retries. Native
update evidence is bound to this call's prior verified receipt before the app
shows success. History and the result display distinguish Updated from Posted;
opening a saved result never repeats an edit. Scheduling facts in a correction
do not authorize booking or moving appointments.

The owning XA Notes skill, CORE and project adapter were updated in their
inventory-selected active sources and agent-skills canonical mirrors, with
matching inventory hashes. Synthetic tests cover single-call transport, repeated
corrections, same-caller ownership, ambiguous/wrong IDs, interrupted outcomes,
explicit repost compatibility and saved-result display. No live OpsHub edit,
delete, replacement or timing/cost benchmark was performed. Fewer mutation calls
is the efficiency rationale, not a measured latency or billing claim.

Saved locally on the existing Router and agent-skills branches. GitHub
publication remains with the scheduled 7 p.m. America/New_York synchronization.
Validation: all 582 Python tests passed with the existing fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override, as did deterministic
note-update transport, submission/tool-receipt display checks, 17 routing/nine
helper cases, skill validation and both repositories' whitespace checks. These
use locally configured authoritative packages, not a clean hosted environment.
The running local service reports `notes_verified_in_place_update: true`; no
service restart, operator-tab refresh or operational request was initiated for
this verification.

# Reading space with connection warnings — November 12, 2026

The browser-connection warning now has a compact visible pause/availability
summary, with the original failure message and no-repeat guidance under
Connection details. It does not reconnect the worker or replay any action.
The ticket submission dock shares its routine status and actions across fewer
rows; message-box help sits beside the keyboard hint. Required fields, uncertain
outcomes, review/approval and stale/duplicate guards remain unchanged.

Customer-message excerpts wrap to two lines. Draft timestamps share a row when
space permits, and draft tabs use less vertical space. Ticket drafts retain a
minimum reading area; when a warning or very short window leaves insufficient
room, the workspace itself scrolls instead of clipping the reply or controls.
Normal long drafts still scroll above the existing action dock. Existing
Opendoor typography, warm-grey/blue palette and light/dark contrast are preserved.

Synthetic draft-tab coverage includes the visible connection warning, original
expandable error details, actual reply text visible at four window sizes in
both themes, and reachable submission/composer controls. Required-field blockers
remain visible and enforced. The existing dock, adaptive-composer, workflow-dock,
pending-outcome, choice, readability and theme checks pass, along with submission
checks, all 568 Python tests and 17 routing/nine helper cases using local
dependencies. No live customer/model actions were used. Static assets require
no server restart; refresh the app only after preserving unsaved browser edits.
Saved locally on codex/work; GitHub publication awaits the scheduled evening sync.

# Adaptive message box and consistent posting labels — November 12, 2026

Short responses now keep the existing workflow actions and message box directly
below the result instead of leaving a large empty gap. Long responses still
scroll above reachable controls at the bottom of the window. The layout adapts
to expanding context, textarea growth and window changes without moving/cloning
controls or changing drafts, focus, approvals or request state. The empty home
screen keeps its existing layout and Opendoor styling remains unchanged.

Escalation headings, green checks and sidebar outcomes use shared receipt-backed
display evidence. A confirmed note is no longer labeled pending because an older
stage says slack_sent; the already-completed routine post is not offered again.
This does not rewrite action history, invent a receipt from prose/a bare note ID,
or treat a saved correction as a posted note. Genuine verification, source-refresh,
independent input and deliberate corrected-draft posting remain separate.

Synthetic tests cover the short/long adaptive transition, both themes/five sizes,
expanded context, input growth/resizing, contradictory saved stages, missing
receipts and source-save blockers. Related navigation/draft/submission/question
checks, all 557 Python tests, submission checks and 17 routing/nine helper cases
pass using local dependencies and fictional fixtures. No live customer/source/
model actions. Static files are ready on the local service without a restart;
refresh only when there are no unsaved browser edits. Saved locally on codex/work;
GitHub publication awaits the scheduled evening synchronization.

# Recipient corrections after a blocked escalation — November 12, 2026

A retained escalation's recipient correction now reaches the same native
session in draft scope even after a channel restriction or approval rejection.
The original correction text is preserved; the application no longer swallows
it as another blocked send. Explicit send/post retries still stop at the existing
restriction, and draft edits or follow-up identity questions cannot clear it.
Source-refresh, completed-action and duplicate-request checks remain in place.
This is an application-state fix, not a new workflow instruction overlay.

Customer-free regression cases reproduced the old failure and now pass for
both restriction types, saved sessions, follow-up questions, missing draft
receipts and explicit-send boundaries. All 557 Python tests, submission controls,
17 routing/nine helper cases and whitespace checks passed using the locally
configured authoritative skill packages. The idle port-4178 service was reloaded
and its recipient-revision capability verified; all five persisted workflow/chat
files remained byte-identical. No live send, draft creation or note post was run.
Saved locally on codex/work; GitHub publication awaits the scheduled 7 p.m. sync.

# Always-visible Zendesk ticket link — November 11, 2026

Selected Zendesk tickets now show **Open in Zendesk ↗** beside the ticket title
in the stationary workspace header. One click opens the selected ticket in a
new tab; no message dialog, preview read or drafting step is required. The link
follows saved/live ticket navigation, remains above scrolling drafts, and clears
on new chats and other workflows. Its destination uses only a validated selected
ticket ID on the fixed Opendoor Zendesk host, never model-supplied URLs.
Existing Opendoor theme colors and keyboard focus styling are retained.

Synthetic navigation coverage verifies intercepted one-click navigation,
scrolling, rapid ticket switches, stale/invalid destination removal, narrow
layouts and light/dark themes. Ticket-review, submission and routing/helper
regressions passed; no live customer read, send, post or update was performed.
Saved locally in the canonical workspace on `codex/work` after fetching and
comparing `origin/main` (8083ec0), preserving accepted local changes. No skill
source or installed mirror changes. GitHub publication awaits the existing
7 p.m. America/New_York sync. Refresh when browser-only edits are safe.

# Type-to-highlight disposition choices — November 11, 2026

Typing in a searchable disposition or person picker now highlights the first
matching choice immediately. Enter chooses that highlighted result without an
initial arrow-key press; ↑/↓ browse the other filtered matches. Highlighting
alone never changes the saved value. Empty searches do not suggest a choice,
and Escape, Tab, blur and unmatched text retain the saved selection. Enter
during input-method composition does not commit a choice. Review and final
approval remain separate; selecting a result cannot submit the ticket.

Saved locally in the canonical workspace on `codex/work`, preserving accepted
local changes after fetching/comparing origin/main (8083ec0). No workflow skill
sources or installed copies change. Awaiting the existing 7 p.m.
America/New_York sync; not yet GitHub-synchronized. Refresh when browser-only
edits are safe to load the updated picker.

Validation: synthetic assignment/picker and full-page submission browser suites,
submission guards, JavaScript syntax and whitespace checks passed. Coverage
includes the exact Disposition Point of Contact field, first-match highlighting,
direct Enter, arrow navigation, no-match/cancellation/composition safety,
multi-select and person selection. No live Zendesk writes or messages ran.

# Stationary disposition and assignment choices — November 11, 2026

Conditional disposition updates keep unchanged pickers mounted instead of
replacing the field being used. Assignment changes preserve form scrolling and
restore focus without opening another search. A person with ambiguous team
membership still requires a separate team choice; choosing that team keeps it
expanded, shows the selected destination and retains the person. Team-name
search still matches verified memberships. No inferred team or live assignment
is added: the existing exact-payload review and approval remain required.

Synthetic browser regressions reproduced the old hidden-team-focus failure and
now cover visible/resting focus, click and keyboard team selection, retained
person, no automatic assignee reopening, stable team expansion/scrolling and
mounted native/searchable conditional parents. Existing Opendoor styling is
unchanged. Saved locally on codex/work after comparing fetched origin/main
(8083ec0) and accepted local work; no skill sources or installed mirrors change.
Refresh only when browser-only edits are safe. Publication remains with the
scheduled 7 p.m. America/New_York sync, not yet GitHub-synchronized.

# Stable disposition search and visible team/person assignment — November 11, 2026

Assignment now starts as a compact, expandable `Team / Person` row. Its team is
the ticket's Zendesk group, not a sign-in or an inferred job title. Expanding it
shows the current and proposed destination separately; searchable person results
include verified team memberships and email. Multiple possible teams still need
an explicit choice when the existing ticket team does not apply. No assignment
changes occur until the existing exact-payload review and approval.

Clicking a searchable picker starts an empty query without deleting the saved
selection. Escape, Tab, blur or closing restores it; arbitrary text never becomes
a disposition. Existing all-word hierarchy search and native short-list dropdowns
remain. Results float within the dialog's available space instead of expanding
the form or scrolling its whole wrapper into view. Wheel/arrow browsing stays in
the results, and conditional field updates retain parent focus and scroll position.
Compact spacing and collapsed assignment reduce scrolling; Review stays pinned.
Existing Opendoor colors, focus styling and light/dark tokens are reused.

Saved locally in this canonical workspace on `codex/work`, preserving accepted
local changes after fetching/comparing origin/main (8083ec0). No skill sources or
installed mirrors change. Static assets load on the next safe refresh; no service
restart or automatic tab reload is needed. Publication remains with the existing
7 p.m. America/New_York sync; this is not yet GitHub-synchronized.

Validation: 551 Python tests, submission checks, 17 routing/nine fast-path cases,
and synthetic assignment/submission/dock browser suites passed. Coverage includes
real click-and-type replacement of prefilled labels, wheel browsing without form
movement, conditional-parent focus, exact assignment approval, uncertain outcomes,
stale controls, compact assignment and desktop/portrait/landscape/light/dark layouts.
Synthetic screenshots were inspected. The running 4178 service returns byte-matched
updated static files; no live Zendesk writes, model calls or tab reloads were used.

# Full-width draft tabs and compact customer context — November 11, 2026

Zendesk reply/internal-note pairs now share one full-width reading area. Switch
with the persistent Customer reply / Internal note tabs or arrow/Home/End keys.
Each draft retains its Copy/Edit controls and reading position. A no-reply
placeholder defaults to the internal note with a concise notice; its reply tab
remains available. Viewing a tab does not change What to submit or authorize
anything. Pass 1's fixed disposition/review/completion controls remain unchanged.

Customer messages start compact when their matching draft is ready; new messages
without a matching draft stay expanded. Expand the preview to inspect it or use
View customer message for the focused message dialog. Existing read-only message
polling, identity/freshness checks and visible unavailable-refresh status remain.
Manual expansion applies only to the same verified message. Redundant View draft
context stays out of the way while a matching draft is already shown.

During this browser session, navigation retains selected tabs and both unfinished
and completed local edits for up to 50 tickets. Restoring edits requires the exact
same ticket and original source pair; a changed source cannot inherit old edits.
This state is memory-only, not a saved instruction, posting receipt or replacement
for durable history. It does not survive a page reload. Existing unsent composer
behavior and explicit Edit -> Done correction review remain separate.

Synthetic checks cover keyboard/contrast, exact copying/serialization, editor
retention, per-tab scrolling, same-text/different-ticket isolation, source-version
reset, compact/expanded/new-message behavior, both themes and four window sizes.
Related submission/recovery/correction/history/layout checks, 540 Python tests,
submission checks and 17 routing/nine helper cases pass. No live customer writes,
instruction saves or model calls were used for validation. Opendoor tokens and
existing card/dialog styling are retained. Saved locally on codex/work; refresh
when there are no unsaved browser-only edits. GitHub sync awaits the usual 7 p.m.
task; no service restart or automatic tab reload is needed for these static files.

# Replacement wording and saved-only recovery — November 11, 2026

Conversational corrections such as “that's not the correct thing to say” and
“what you would say here is” select the current draft-first correction path.
Quoted replacement wording stays evidence, while its terminal sentence boundary
is preserved so a following unquoted save request is not lost. A source planner's
save-only result cannot erase a recognized current-draft correction. Explicit
source-only scope, quoted/reported requests and external-action guards remain.

Existing Zendesk save-only results now offer **Revise reply & internal note**.
Opening the result does nothing; clicking uses the original bound correction in
the isolated draft lane, explicitly forbids another instruction save or external
action, and rejects stale, disconnected and duplicate clicks. The source-save
receipt remains distinct from whether the current drafts were updated.

Saved locally on codex/work after fetching/comparing origin/main (8083ec0),
preserving unrelated changes. All 540 Python tests, submission checks, 17
routing/nine helper cases, source-save-outcome/recovery/draft-first browser tests
and whitespace checks pass with configured local sources and synthetic fixtures.
The idle 4178 service was reloaded and its new capability verified; all five
persisted workflow/history JSON hashes were unchanged. Open tabs were left alone
to preserve operator work: refresh when there are no unsaved edits. No live model
generation, source-save request, customer send or post was run for validation.
Publication validation, commits, pushes and main integration await the scheduled
7 p.m. America/New_York synchronization; this is not yet GitHub-synchronized.

# Process-explanation corrections — November 11, 2026

Direct next-step wording requests, including a conversational “so explain the
process,” now select the existing draft-first correction path. The current
customer reply and internal note are revised before future-use source review;
a rejected private-data save retains both corrected drafts with a separate,
truthful blocked-save receipt. This is transport intent, not a business-rule
overlay or permission to send/post. Source-only and leave-drafts-unchanged
requests retain their boundaries, as do quoted/reported input and action guards.

Synthetic regressions cover direct explanation requests, source-only scope,
quoted/reported/negated text, and a privacy-blocked save after successful draft
generation without resuming the previous action session. Changes are saved
locally on `codex/work`; GitHub publication awaits the scheduled evening sync.
All 538 Python tests, submission checks, 17 routing/nine helper cases,
draft-first/save-outcome browser checks and whitespace checks passed against
the configured local sources. The idle 4178 service was reloaded and its
`explanation_correction_draft_first` capability verified; all five persisted
workflow/history files retained identical hashes across the reload. Functional
validation uses synthetic fixtures and performs no live sends or posts.

# Stationary ticket submission controls — November 11, 2026

Zendesk's Disposition and Review submission controls now stay above the message
box rather than below the internal note. Disposition opens the existing retained
form in a focused dialog with a pinned Review button. Close/Escape retains the
selected fields, status and attachments; Back to edit from exact-text approval
reopens the form. Opening the form alone does not reload details or prepare an
approval. Existing required fields, delivery checks, exact-body approval,
duplicate/stale guards and verified submission receipts remain in force.

Posting outcomes and blockers stay visible in the fixed action area. Uncertain
attempts offer Verify submission outcome instead of another submission; after
verified completion, Next open ticket stays in the same area. Existing guarded
automatic/manual next-ticket behavior is unchanged. Draft tabs and compact
customer-message context are not part of this first pass. Opendoor tokens and
existing dialog styles are reused; no workflow/skill instructions changed.

Synthetic browser checks cover retained form edits, one Review control moving
between dock/footer, exact review/back/focus, long forms/notes, both themes,
four window sizes, failed option recovery, reopened uncertainty, stale detached
controls and completion placement. Ticket submission/recovery/review, draft-first
save, shared Notes/Escalations dock, pending-outcome, reply-navigation, field
isolation and theme suites also pass, alongside all 536 Python tests, submission
checks and 17 routing/nine helper cases. No live customer actions or model calls.
The local service serves the updated static files; no restart is required.
Refresh the tab when there are no unsaved edits. Saved locally on codex/work;
GitHub publication remains with the scheduled 7 p.m. synchronization.

# Blocked escalation retries — November 11, 2026

Plain-language current Admin search/merge failures remain blocked rather than
appearing prepared. Short continuation commands retain the pending escalation's
original action scope, native session and successful receipts, including across
restart; they do not grant new permissions or replay completed actions. Existing
source-refresh, duplicate-request and completion guards still apply. The merge
owner separately requests the diagnosed browser repair instead of defaulting to
a manual customer merge. Customer-free tests exercise finished/partial failures,
draft/post/send scope, quoted/historical text and retained retry receipts.
Saved locally on the existing working branches; publication awaits evening sync.
No live merge, contact edit, send or post is part of this correction.
All 536 Python tests, shared pending-outcome browser checks, submission checks,
17 routing/nine helper cases and whitespace checks pass. The idle 4178 service
was reloaded and its retry capability verified; the five persisted workflow/chat
state files retained identical hashes. Active merge source, canonical mirror and
inventory hash agree. This does not establish a fix for browser input delivery:
the connected store extension/server mismatch still requires repair and a
read-only search check before any live workflow recovery.

# Simpler escalation tickets — November 11, 2026

Explicit workflow-ticket responses now put their copyable fields first in a
compact, responsive section. The supplied form name and Slack channel stay
visible; OpsHub notes and full instructions start collapsed underneath. A
stationary **Ticket fields** button opens a focused, copy-only dialog, so short
windows do not require scrolling through the conversation to reach the form.
The dialog copies current field edits and closes when the output is replaced.

Posting outcomes and actual blockers stay visible above the fields without
repeating the ticket's field labels or destination. Original context remains
available. Source serialization retains the original note/field order despite
the field-first presentation. This is application presentation only: no owning
skill, workflow instruction, action permission or posting receipt is changed.
The existing Opendoor colors, typography and shared dialog styles are retained.

Synthetic browser coverage exercises exact copy/edit, source ordering, collapsed
context, the read-only dialog, light/dark themes and narrow/short windows.
Ticket-field, workflow-dock, pending-outcome and submission checks passed,
along with all 17 routing/nine helper cases and whitespace checks.
No live sends/posts or customer fixtures. Saved locally on `codex/work`;
GitHub publication awaits the scheduled 7 p.m. synchronization.

# Cleaner multi-question replies — November 11, 2026

Pending replies now keep question labels inside their cards and use an inset
scroll area with a stationary heading. Multi-question replies pin Submit answer
and the answered count outside the scrolling questions; optional typed edits
live under Add details or edit your reply. Exactly two decisions share a row
on wide screens, while smaller screens retain a stacked layout. Opendoor warm
surfaces, blue actions and existing theme tokens remain in use.

Question generation, exact-answer scope, retained caller/workflow identity,
explicit submission and stale/duplicate action guards remain unchanged. The
shared controls cover Notes, retained tasks and Escalations. Synthetic browser
checks exercise light/dark, narrow/short windows, pinned submission, optional
custom answers and read-only viewing; no customer fixtures or live actions.
The local service serves the changed HTML immediately; refresh an idle tab.
Saved locally on codex/work; GitHub publication awaits the scheduled sync.

# Single customer-message preview — November 11, 2026

Removed the redundant **Ticket details & earlier messages** panel below the
customer-message card. **View customer message** / **View full message** still
opens the read-only message dialog with its full-ticket Zendesk link. Message
loading and read failures retain a visible status area; saved-ticket restoration
and drafting do not bring back the removed panel. Existing styles are retained.

Ticket-review and saved-ticket navigation browser checks passed with synthetic
fixtures using bundled Playwright and installed Chrome. Submission checks, all
17 routing and nine helper cases, JavaScript syntax and whitespace checks passed.
No live model turn, send, post or ticket update was performed. Saved locally on
`codex/work`; GitHub publication remains for the scheduled 7 p.m. sync.

# Truthful ticket empty states — November 10, 2026

Undrafted tickets say **opened**, not **ready**, and offer a direct **Draft reply**
button. The button reuses the existing fresh-ticket read, saved-draft lookup,
inactive-ticket, duplicate-click and stale-view protections; it does not send or
post. Verified customer messages stay outside collapsed history. When that card
is visible, the redundant large empty welcome is hidden. Initial-message cards
without a follow-up ID no longer imply a draft exists.

Saved-conversation loads have a visible loading state. Failed or mismatched
loads show the actual blocker and **Retry loading ticket** outside collapsed
history, preserving existing drafts. Retrying reads history only; it never
generates a draft or replays an action. Draft-read failures from the workspace
are visible there, not only inside the closed inbox. A newly discovered saved
draft opens instead of silently swallowing the operator's click.

Synthetic empty-state, ticket review, navigation and existing-draft browser tests,
40 ticket/history and review Python tests, submission checks and 17 routing/nine
helper cases passed. Browser tests use the existing bundled Playwright via
`NODE_PATH`; no installation or live sends/posts are required. Saved locally in
the canonical workspace on `codex/work`, preserving unrelated accepted changes
after fetching/comparing repository history. GitHub publication remains for the
scheduled sync. An already-open browser tab must reload the new HTML/controls;
the idle Router tab was refreshed without starting a request.

# Combined content corrections and saves — November 10, 2026

Selected-ticket source maintenance now recognizes content corrections separately
from action-session eligibility. A request to tell a customer something, include
a link and save the lesson produces revised customer/internal drafts first even
when communication verbs prevent an ordinary action-session edit. Recognition
does not depend on the exact spelling of the following content. The original
request is preserved; all such generation uses the existing isolated draft-only
command, never authorizing a send, post or replay of prior actions. Source-only
requests and explicit instructions to leave current drafts unchanged remain
separate. Source planning cannot erase a requested current-draft correction;
saved, already-covered and blocked guidance outcomes retain the revised drafts.

Synthetic intent, draft-first ordering, source outcomes and browser tests cover
combined content/save requests, including a transposed word, independent save
failure, preserved drafts and existing action-session identity. Saved locally
on codex/work after comparing fetched origin/main (8083ec0); GitHub publication
remains with the scheduled synchronization.
All 523 Python tests, submission checks, 17 routing/nine helper cases,
draft-first-save and source-save-outcome browser checks passed against the
configured local sources. The service was reloaded only after active requests
finished; persisted workflow JSON was unchanged. Verified-save draft recovery
was checked on reopening. No customer messages or notes were sent or posted.

# Distinct Ready and Solved badges — November 10, 2026

Sidebar Ready activity now uses a filled brand-blue rounded tile with a small
document outline, while Solved/Closed retains a quieter green outlined pill and
checkmark. Badge heights, padding and alignment are consistent; the light-theme
resolved text is slightly darker for readable small text. Dark mode uses a pale
blue Ready tile with dark ink. Labels, status meanings, unread consumption and
ticket actions are unchanged.

Synthetic home/activity checks now compare Ready with a verified Solved ticket,
including non-color shape differences and text contrast in both themes. Home/
activity, sidebar, theme, ticket-status browser and submission checks passed;
light/dark sidebar screenshots were inspected outside the repository. No live
sends/posts. Static styles are available on port 4178 after refreshing the tab;
no service restart is needed. Saved locally on codex/work after comparing the
affected source with fetched origin/main (8083ec0), preserving unrelated work.
GitHub publication awaits the scheduled synchronization.

# Direct question-wording corrections — November 10, 2026

Direct operator corrections such as “don't ask that; explain the next step” now
enter the selected draft's existing draft-first lane, including ordinary missing
apostrophes and requests to save the lesson. Reusable guidance remains owned by
the registry-selected source. Quoted/reported wording, questions about what to
do, explicit actions, case-only scope and save prohibitions keep their existing
guards. The current draft is revised even if source planning independently
classifies the guidance as already covered or source-only.

Source-only outcomes explicitly state that the displayed drafts were not revised
by that request. Opening or reopening a receipt never generates or sends a reply.
Synthetic intent, draft-first ordering and browser regressions cover this split;
521 Python tests, submission checks, 17 routing/nine helper cases and source-save
outcome browser checks pass against configured local sources. Saved locally on
codex/work; GitHub publication remains with the scheduled synchronization.
Draft-first-save and existing-ticket browser checks also pass. The idle local
service was reloaded and its new correction capability verified; persisted JSON
was unchanged by reload. Draft-only recovery was saved in the selected ticket
workspace and verified on reopening. No live sends/posts were performed.

# Contextual correction saves and truthful recovery — November 10, 2026

Bound correction saves recognize ordinary save grammar without requiring an
exact demonstrative. A source-intent-only view tolerates adjacent transpositions
in save/saved; the original request, customer facts and customer-action verbs
are not rewritten. Quoted/reported text, negations, artifact/record saves and
missing workflow context retain their safeguards. Conversational requests to
correct the current deliverable or let the customer know something now use the
existing draft-first path instead of a stale action session.

Save-only outcomes no longer appear as failed draft generation. Actual blocked
or unconfirmed save receipts remain visible above preserved copyable drafts;
unsupported source-save prose starts collapsed. A newer source-only outcome is
restored from durable request history on direct ticket reopen without mutating
the operational ticket session, suppressing a newer draft or replaying actions.
An integrity blocker clears only when the owning source, canonical mirror and
inventory agree; unregistered/conflicting sources still block verification.

Synthetic coverage includes all five registered workflows, typo/passive-save
grammar, prohibitions, duplicate/stale guards, saved-history restoration,
receipt/prose disagreements, retained drafts and genuine drafting failures.
All 519 Python tests, submission/history checks, 17 routing/nine helper cases,
draft-first/source-edit/ticket-recovery and source-outcome browser checks pass
against locally configured sources. Existing Opendoor styles are retained and a
synthetic screenshot was inspected outside the repository. The idle local
service was reloaded with saved JSON unchanged. No customer sends/posts or
publication workflow were run. Saved locally on codex/work after reconciling
origin/main (8083ec0); publication awaits the next scheduled synchronization.

# Question-led factual corrections — November 10, 2026

An explicit factual correction after a sourcing question now enters the selected
draft's existing draft-first/source-review lane. Asking where information came
from alone remains a question. Quoted/reported complaints, case-only edits,
save prohibitions and positive customer-action commands retain their existing
guards. Current drafts and verified future-use save outcomes remain separate;
the owning workflow decides the guidance and whether it is already covered.
No Router business-rule overlay or automatic send/post is added.
Explicit source saves also retain their intent when paired with a prohibition
on updating customer records. That safety restriction no longer cancels the
instruction-save request or sends source-only maintenance into draft validation.

Synthetic intent and HTTP regressions cover question-led corrections, selected
ticket binding, independent blocked-save outcomes and action exclusions.
All 513 Python tests, submission checks, 17 routing/nine helper cases, synthetic
draft-first-save and ticket-correction-recovery browser checks, and whitespace
checks pass against the configured local sources. The idle local service was
reloaded and its correction capability verified; persisted JSON was unchanged
by reload. No live sends/posts were performed.
The guarded recovery returned corrected drafts and an independently verified
local source-save receipt for the explicit pre-final-offer contact distinction.
The owning Zendesk skill, canonical distribution and inventory hashes agree.
Related Notes/Escalations guidance was checked: Notes records only XA-supplied
actions, and Escalations keeps final-offer discussion and delayed-offer pricing
routes separate; no conflicting pre-assessment contact default was found there.
No customer-specific fact was saved as reusable guidance.
Saved locally on codex/work after reconciling fetched origin/main (8083ec0);
publication remains with the next scheduled synchronization.

# Reachable workflow actions and quieter chats — November 10, 2026

Current workflow controls now live above the composer, outside the scrolling
note/history area. Post it, verification and pending answers reuse the original
guarded controls; no action is inferred, cloned or replayed. Action-only states
have one message box, with additional status/links under a collapsed disclosure.
Questions retain their shared choices, independent decisions and custom entry.
Long questionnaires scroll within a bounded dock instead of displacing the whole
conversation. Actual posting outcomes/blockers remain visible above the note.

The shared layout has smaller card headers, less vertical spacing, a single-row
composer utility strip and collapsed Notes session details, while retaining the
Opendoor palette, 15px draft text, light/dark themes, copy/edit behavior and
original note contents. Latest request remains available beside the composer.
The static local service serves the update immediately; refresh an idle tab.

Synthetic browser coverage verifies reachable actions while scrolling long
notes, saved chats, Notes/tasks/Escalations, long independent decisions, custom
answers, light/dark and narrow/short windows, stale/duplicate prevention and
receipt-backed completion. Existing submission, pending-outcome, choice,
navigation, sidebar, theme, readability and Zendesk submission checks passed;
all 510 Python tests and 17 routing/nine helper cases passed against configured
local sources. No live sends/posts. Screenshots inspected outside the repository.
Saved locally on codex/work after fetching/comparing origin/main (6feaf78) and
preserving unrelated work. GitHub publication awaits the scheduled evening sync.

# Correct and save from a pending call question — November 10, 2026

A reusable correction/save in an explicitly selected pending Notes call now
also produces the current note, even when an unnecessary question prevented
the first complete draft from existing. The isolated drafting worker receives
the retained caller request and current registry/inventory-selected skill.
Workflow answers remain in their owning skill, not Router rules. A complete
corrected note and the independent verified save/already-covered receipt return
together. Unsupported drafts remain blocked. A ready correction clears the
obsolete input flag only for that caller; action-verification flags survive.
Historical posting requests are never resumed by source maintenance.

The existing walk-reason guidance was verified in the active XA Notes owner
and its inventory-backed canonical distribution; no duplicate rule was added.
Five synthetic regressions cover question-only history, combined draft/save,
unresolved drafts, unrelated callers and retained attention. All 510 Python
tests, submission checks, exact corrected-note transport checks, 17 routing
cases, nine helper cases and whitespace checks pass using locally configured
source packages. Optional browser suites require Playwright, unavailable here.
The idle local service was reloaded and the new capability verified; persisted
JSON state hashes were unchanged by reload. No live sends/posts were performed.
The retained-call draft-only check returned a complete note plus exact verified
already-covered evidence from the owning skill, with the correction ready and
the obsolete input flag cleared. An earlier broad review remained honestly
blocked; no save receipt was fabricated and no duplicate source rule was added.
Saved locally on codex/work; publication awaits the scheduled evening sync.

# Blocked escalation presentation — November 10, 2026

Explicit blocked responses no longer fall through to “Escalation prepared,”
including when reopening saved requests. Actual OpsHub auth-redirect errors are
retained as connector blockers; reported failures remain reports, never delivery
or non-delivery receipts. Existing action receipts and retry guards are unchanged.
Plain blocked responses now keep the full copyable original collapsed, with the
blocker visible once. Questions, copyable notes and scoped choices are preserved
across Notes, retained tasks and Escalations. No automatic resend/post is added.

Synthetic browser coverage includes legacy prepared/auth-blocked results across
all three paths, collapsed originals, retained finite choices and no replay.
Submission, history, confirmation, reply-navigation and composer-choice checks
pass, as do the 17 routing and nine helper cases. The existing sign-in helper
restored the local OpsHub connection, verified by a read-only identity/roles
check. No escalation was sent or note posted as part of this repair.
All 505 Python tests pass against the configured local source packages. After
the active request completed, the idle service was reloaded; the new blocker
capability and served display code were verified, with saved JSON state hashes
unchanged. Refresh an idle browser tab to load the updated presentation.

Saved locally on codex/work after comparing fetched repository history and the
accepted working changes. Publication remains with the scheduled daily sync.

# Retained caller instruction refresh — November 10, 2026

Instruction changes no longer strand a pending call-note answer behind a reset
requirement. An explicit follow-up refreshes the exact current owning project
sources and shared merge guidance in the same native thread. Caller identity,
posting intent, existing receipts, request deduplication and stale-tab checks
are retained. A source refresh does not authorize repeating an external action.
The next settled new caller still rotates to a fresh session. Opening a saved
conversation remains read-only; failed refreshes retain pending-action recovery.

Synthetic checks cover same-call continuation, exact source attachments,
stale/duplicate submissions, failure recovery and next-call rotation. Saved
locally on codex/work; GitHub publication awaits the scheduled daily sync.
Validation: all 501 Python tests, submission/confirmation checks, 17 routing and
nine helper cases, and whitespace checks passed. The idle local service was
reloaded and its xa_retained_instruction_refresh capability verified. The
optional reply-navigation browser test was not run because Playwright is not
available in this shell; the live retained-call continuation was verified with
its posting receipt. No customer data was added to source or test fixtures.

# One primary reply prompt — November 10, 2026

Pending questions now use the shared reply-needed box as the primary prompt.
The full original response starts collapsed for both plain responses and note
context, including single-question follow-ups. Copyable notes are unchanged;
posting outcomes and actual blocker context remain visible above them, without
repeating listed questions/options. Subject-first listed questions (for example,
“For the remaining profiles, which applies to each?”) use the same controls.
The original response and its Copy action remain available on expansion.

Synthetic browser checks cover Notes, retained tasks and Escalations, with and
without fenced notes, plus grouped questions, duplicate/stale guards and saved
caller continuity. Pending-outcome, reply-navigation, confirmation-decision,
submission, all 497 Python tests and 17 routing/nine helper checks pass; light/dark and narrow layouts
were checked, with a synthetic screenshot reviewed. Existing Opendoor styles
are retained. No live sends, posts or merges. Saved locally on codex/work after
checking fetched origin/main (6feaf78), preserving unrelated work. Refresh the
app to load this static change; GitHub publication awaits the scheduled sync.

# Focused incoming replies and message-bound drafting — November 9, 2026

View reply now opens a compact incoming-message dialog containing only the latest
verified customer message, its sender/time and an optional Zendesk link. It does
not navigate into the old draft or expand the ticket thread. A visible Draft
reply action is available in both this preview and the inbox, including when an
older draft already exists. Viewing remains read-only; drafting still prepares
both customer reply and internal note without sending/posting.

Fresh preview evidence carries the latest public requester message ID. The
durable draft turn records that ID; the existing-draft check now distinguishes
the current incoming message from older drafts. A matching saved draft offers
View draft. The server independently reuses a successful matching-message draft
without another model call/turn, including across reloads or stale tabs. New
incoming IDs permit a new explicit draft. Busy, stale-selection, inactive-ticket,
discard-edit and final-action approval guards remain; agent messages/internal
notes cannot establish the incoming requester ID. Message bodies are not added
to activity metadata or persisted draft-source summary fields.

Ticket details/previous messages stay collapsed above the drafts. Customer reply
and internal note appear side by side on wide screens; narrow layouts provide
quick jumps to either draft. The Opendoor theme/typography is retained.

Validation: all 497 Python tests passed, plus synthetic inbox/preview/drafting,
existing-draft, navigation, submission, status and draft-intent checks; 17 routing/
nine helper cases and whitespace checks passed. Screenshots use synthetic data
outside the repository. The idle local service was safely reloaded on 4178 and
reports ticket_inbox_message_bound_drafts. Refresh the app to load the controls.
Saved locally on codex/work, reconciled with fetched origin/main (6feaf78);
unrelated work preserved, no commit/push/integration or publication workflow run.

# Stable status checks and distinct inbox cards — November 9, 2026

Known ticket statuses remain visible during checks, with a separate Updating…
cue. A tab-scoped display-only session cache retains the last known label across
page reloads (up to 24 hours); restored hints always say Last checked and cannot
establish current completion/ownership or authorize actions. No message bodies,
assignee names or credentials are cached. Missing tickets clear their old hint,
offline reads remain stale, and unavailable/corrupt storage does not block reads.
Status results now render after each batch instead of waiting for every saved
ticket. A ticket with no prior verified status still truthfully shows loading.

Inbox rows are now rounded cards. A requester reply uses an Opendoor-blue tinted
surface, accent edge, one Reply received badge and a primary View reply button.
Saved drafts use a neutral Draft ready badge with View, not a disabled blue
button. Reply/draft generation guards remain unchanged. Known reply highlights
persist during list rebuilds/activity checks for up to five minutes, alongside
Checking for updates…; failed checks remain explicitly unverified. Light/dark
and narrow layouts retain the shared theme/typography.

Synthetic status and inbox browser tests cover held reads, reload restoration,
progressive batches, failure/missing recovery, stable rows, duplicate-label
removal, cached reply checks and responsive/theme differences. History/status
unit tests, submission, sidebar/navigation and 17 routing/nine helper checks pass.
Saved locally on codex/work after checking fetched origin/main (6feaf78) against
the accepted working copy. The local 4178 service serves the updated static
files; refresh the app, with no service restart needed. No live sends/posts or
GitHub publication occurred; awaiting the next scheduled synchronization.

# Inbox reply indicators and immediate navigation — November 9, 2026

The inbox now independently checks the latest public thread message. A verified
requester follow-up shows Reply received and View reply instead of masking it
with Draft ready. Initial messages, internal notes, agent replies and status-only
updates do not establish a received reply. This is not an unread indicator.
Unknown activity is explicitly labeled Reply check unavailable; View still works.
Checks run after the list appears using read-only requests, bounded parallelism
and a short session/requester/update-stamp-bound metadata cache. Message bodies
are not returned or persisted by the activity check.

View switches immediately, without the draft-existence preflight. Undrafted
tickets and View reply load current Zendesk messages alongside saved local
history, with visible loading feedback and newest preview messages first.
Ordinary saved-draft viewing retains its fast cached path. Draft immediately
shows Checking draft… / Reading… while preserving durable duplicate checks and
the existing draft-only authorization boundary. Late reads cannot overwrite a
different ticket. Background list refreshes no longer disable existing rows or
swallow clicks; late refresh results cannot overwrite the selected action.
Nothing is sent, posted or marked read in Zendesk.

Synthetic checks cover reply classification, metadata cache isolation, failures,
origin/shape guards, delayed View, immediate draft-check feedback, stale reads,
parallel drafts and saved draft protection. Saved locally on codex/work after
reconciling fetched origin/main (6feaf78) with the accepted local View/Draft work;
no commit, push, merge or publication-validation workflow was run.
The idle local service was reloaded on port 4178; its
ticket_inbox_reply_activity capability confirms the backend is current. Refresh
the app to load the new controls. The reply indicator reuses Opendoor blue and
the existing typography rather than adding a new visual theme.

# Separate inbox View and Draft controls — November 9, 2026

Each Zendesk inbox row now has separate View and Draft buttons. View opens an
existing draft/run, or reads an undrafted ticket with its bounded message preview,
without generation. Draft starts only the selected ticket and leaves the inbox
open, so another ticket can be drafted or viewed while it runs. The selected
row shows Drafting… or Draft ready and prevents duplicate generation; View stays
available. Existing durable-draft checks, inactive-ticket filtering, stale-read
guards and background-result isolation remain in place. Nothing is sent or posted.

Synthetic inbox browser coverage includes read-only viewing, plain-text message
previews, parallel drafts without reopening the inbox, per-row availability,
saved/stale draft protection and narrow layouts. All 490 Python tests, submission,
draft-intent, inbox, ticket-navigation and existing-draft checks pass, along with
17 routing/nine fast-path cases and whitespace checks. Browser suites use local
Chrome and fixtures; no live sends/posts. The new controls retain the existing
Opendoor button styling. Refresh the app to load this static UI change; no service
restart is needed. Saved locally on `codex/work`,
awaiting the scheduled GitHub synchronization; no commit or push in this change.

# Grouped first-pass answers — November 9, 2026

Shared reply controls now recognize conditional listed questions such as “If
they are the same person, which primary email should be kept?” Both identity
and primary-email groups appear together immediately, with independent selected
states, numbered questions, progress feedback and one explicit Submit answer.
Choosing an email does not confirm identity or submit anything. Typed replies,
retained caller/workflow context and stale/duplicate guards remain unchanged.

Repeated question/list text is removed only when exact copies are already shown
in the shared controls. Profile context, actual blockers and pending-posting
wording stay visible; the complete original response remains expandable and
copyable. Selected choices retain contrast when hovered in light and dark mode,
and groups wrap on narrow screens. This is an application presentation/parser
fix, not a new account-merge or workflow instruction.

Validation: 490 Python tests, submission and explicit-decision checks, 17 routing
and nine fast-path cases pass. Synthetic pending-outcome, composer-choice and
reply-navigation browser suites pass. The completion fixture now supplies its
synthetic posted-note receipt instead of treating a stage label as proof.
No live sends, posts or account merges were performed. Saved locally on
`codex/work`; publication remains pending the scheduled evening sync.

# Workflow-ticket copy fields and correction routing — November 9, 2026

Escalation responses explicitly marked `--- WORKFLOW TICKET ---` now retain
each field's own heading and Copy button, including empty optional fields.
The field values remain unchanged and labeled serialization survives reopening
or editing the output. This applies to workflow field packs generally, not a
Router-owned list of business forms. Workflow instructions remain in their
registry-selected sources.

Operator corrections such as “this is supposed to be a ticket” and “this
channel has a workflow” now use the existing context-bound, isolated correction
lane instead of resuming a completed escalation and hitting the duplicate-note
guard. Quoted/reported statements and positive external-action commands retain
their existing exclusions. Completion receipts are not changed by draft edits.

Local validation: all 485 Python tests, submission checks, 17 routing and nine
fast-path cases pass. The browser regression now includes generic workflow field
titles, exact copying, blank optional fields and labeled round trips; that suite
requires Playwright on NODE_PATH, unavailable in this shell. Live read-only UI
inspection confirmed the corrected field pack in its original saved case.
No live send/post was used for validation. Saved locally on codex/work, pending
the scheduled evening publication sync.

# Unsent chat drafts survive navigation — November 9, 2026

The main message box now autosaves unsent text in this browser, separately for
New chat, each saved caller/workflow, each ticket and each workspace. Switching
chats, returning Home, leaving the page and refreshing restore the matching text
without submitting it. Sending consumes only the submitted text; typing during
processing survives background completion and resolved caller/workflow IDs.
Clear/Escape explicitly discards the current composer draft. Drafts are local to
this browser/device and are not a cross-device sync or a workflow instruction.
If browser storage is unavailable, in-memory retention still covers navigation
within the open page, but not reloads. Existing tabs need one refresh to load the
change; copy any unsent text from the older page before refreshing.

Validation: synthetic composer-draft, reply-navigation, ticket-navigation and
message-guide browser suites, submission and New chat checks pass. All 483 Python
tests and 17 routing/nine fast-path cases pass; whitespace checks pass. The broader
composer-choice browser suite still fails its completion-controls expectation:
its synthetic completed escalation lacks a posted-note receipt, so the separate
receipt guard retains verification controls. That behavior was not changed here.
No live sends/posts or service restart. Saved locally on codex/work; publication
validation, commits, pushes and main integration await the scheduled evening sync.

# Explicit corrected-note reposts — November 6, 2026

After a confirmed corrected-note post, a direct “Post it again” or “repost the
corrected note” follows the owning Notes project's explicit repost override.
The new attempt uses the same verified customer and reviewed five-field body,
with a new durable attempt and matching receipt required. Ordinary “Post it”
follow-ups remain deduplicated. Pending, interrupted and unconfirmed attempts
remain blocked; a repeat command cannot establish that a prior write failed.
Quoted, reported, negated or draft-only wording does not grant this override.
Synthetic server and deterministic worker tests cover these boundaries.

# Visible workflow blockers and imperative replies — November 6, 2026

Unresolved operational outcomes now show their posting status and actual blocker
above the note, with the same specific status in conversation history. Reported
non-posting is labeled as reported; a missing receipt alone remains unconfirmed.
Saved pending calls show Reply needed rather than an unrelated session's Ready
status. The underlying history and action receipts are not rewritten.

Shared reply recovery recognizes direct input requests such as “Please provide…”
without requiring a question mark. Notes, retained Notes/Merge tasks and
Escalations keep all independent listed decisions, exact answer scope, caller
identity, and existing stale/duplicate/action-authorization guards. Opening a
saved call or its text-entry control performs no operational action. Successful
receipts and connector/approval restrictions are not overridden by prose.

Validation: 479 Python tests pass using local authoritative packages and the
configured-model fixture override. Submission, history, explicit-decision,
composer-choice, Notes-continuity and new pending-outcome browser regressions
pass with synthetic fixtures; 17 routing and nine fast-path cases pass. No live
send, post or account merge was performed. The idle service was restarted on
4178 and its visible_pending_workflow_blockers capability verified. Existing
conversation, ticket and task stores were preserved; open-page polling warmed
the Notes session. Refresh an idle existing tab to load the updated display.
Saved locally on codex/work; publication awaits the scheduled evening sync.

# Exact note-body transport and pre-submit outcomes — November 6, 2026

Corrected-note transport now passes only the validated five-field body, not the
entire generated response. The worker independently extracts one fenced note
when needed, ignores surrounding display commentary, rejects ambiguous/mutated
bodies before connector reads, and never rewrites an approved correction using
customer-profile property fields. The exact body/customer hash still gates writes.

Typed preflight outcomes prove when note creation was never attempted. Those
failures display **Not posted · Stopped before submission**, not an unknown
posting outcome; only a new explicit command retries them. Timeouts, disconnects,
untyped errors and writes without matching note-ID receipts remain unconfirmed
and cannot auto-retry. A bounded recovery action can reclassify the legacy
deterministic body-mismatch failure only when its recorded attempt, caller,
correction, exact internal error and body hash all agree. Arbitrary prose or a
missing receipt never unlocks an uncertain attempt.

Synthetic validation covers commentary before/after a fenced note, plain body,
multiple boxes, changed bodies/targets, non-mutating profile context, typed
preflight rejection, explicit retry, legacy recovery and uncertain-write guards.
477 Python tests, submission/browser continuity checks, exact-post transport,
17 routing and nine fast-path cases pass using local source dependencies.
This is an application transport fix, with no workflow-policy overlay or skill
edit. Saved locally on codex/work; publication awaits the evening sync.

# Failed-call continuity and direct corrected-note posting — November 6, 2026

Saved follow-ups now retain both the caller and Notes-session handles through
errors and reloads. Legacy failed rows recover the session only from that same
saved caller. Error responses keep the validated identity instead of becoming
new sidebar conversations. Direct “post the corrected note please” requests use
the existing exact-body/verified-customer posting gate, bypassing source-review,
draft regeneration and stale operational-session restoration. Quoted, reported,
negated and draft-only wording still grants no action authority. The owning
Notes skill, warm-up contract, project adapter and canonical inventory agree.

An explicit local `attach_notes_correction` history action reconnects a chosen
detached instruction-correction chat to a chosen complete saved note. It refuses
other real calls, running work, and conversations with their own notes or action
receipts. All original requests, answers and identity evidence remain stored;
auditable handle-only links group them without deleting or replaying anything.
Opening history alone never links calls or posts. No last-caller inference is
used. The selected complete draft is surfaced after recovery.

Synthetic HTTP tests verify a natural-language corrected-note request creates
one exact matching note receipt without an operational model or session restore.
Browser tests cover restored failures, an unrelated active caller, one sidebar
row before/after submission and reload, and no automatic replay. Changes are
local; publication remains with the scheduled 7 p.m. synchronization.

Local validation: 473 Python tests, the saved-failure/natural-post browser suite,
Notes reuse, submission-state checks, exact-post transport, 17 routing and nine
fast-path cases pass. Both owning/canonical skill validators and all eight Notes
source/mirror/inventory comparisons pass. The idle service was reloaded and its
new continuity capability verified; saved-state hashes were unchanged by restart.
The explicitly selected detached correction was linked locally without changing
the posting journal. Live UI inspection confirms one recovered vendor conversation
with the complete corrected draft and Follow-up selected. No live note was posted
as a test, and no earlier posting command was automatically replayed.

# Completed-escalation guidance saves — November 9, 2026

Location-scoped requests such as “save where this needs to be saved moving
forward” now enter the existing guarded source-maintenance path in a selected
conversation, including after an operator reports a manual post. They no longer
resume a completed escalation and hit its duplicate-note guard. Existing quoted,
reported, prohibited, tentative and document/draft-save exclusions remain intact.
Historical failures receive instruction-save recovery, not action verification.
Synthetic HTTP tests retain prior output and prohibit operational execution.

The inventory-owned Escalations runtime and agent-skills package now require
the authorized note flow to cover both verified customer-side records when
caller and requested contact differ, with separate receipts and no duplicate
successful post. Internal escalation recipients are not additional destinations.
This save itself performs no customer action. Changes are local, pending the
scheduled 7 p.m. synchronization.

Validation: all 483 Python tests, JavaScript submission checks, 17 routing and
nine fast-path regressions, both affected skill validators, active/canonical
inventory readback, indexed-file publication guard and whitespace checks passed.
Tests use configured local authoritative packages and synthetic operations;
no live sends or customer-note posts are used for validation.

# Conversational correction continuity — November 6, 2026

Conversational introductions such as “just want to make a correction here”
continue the explicitly selected call instead of starting a caller and rotating
away its context. Requests for the corrected note, including acknowledgement
prefixes, regenerate the full saved draft with the prior correction and current
owning instructions in the isolated text-only path. Save acknowledgements cannot
push the latest complete note out of the bounded evidence window. Retrieving the
corrected draft does not run another source-save review or resume an old action
session. The owning workflow's explicit **Post it** requirement and exact
body/customer/receipt guards remain unchanged.

Previously split conversations are not silently attached to another customer;
select the original saved call before correcting it. Changes are local on
`codex/work`, awaiting the scheduled evening sync. No live customer post is used
for validation.

Validation: 468 Python tests, submission checks, synthetic Notes continuity,
source-edit recovery, automatic correction UI, exact-note transport, 17 routing
and nine fast-path cases pass. The indexed publication guard and whitespace
checks pass. These use locally configured source dependencies, not a clean hosted
environment or a live customer-post evaluation. No workflow instruction or
canonical skill source was changed for this application transport fix.

# Merge answer buttons across workflows — November 6, 2026

The shared account-merge skill now supplies explicit question-and-answer lists
whenever a genuinely missing finite choice blocks progress, whether called from
Notes, Escalations, Zendesk or its standalone workflow. The owning global skill
and agent-skills package/hash agree locally. This is an output contract, not
another Router workflow-policy overlay or a new merge authorization.

Router renders offered answers as buttons through its shared continuation
controls. Multiple question/list groups remain separate decisions, assembled for
review and one submission; choosing an email never confirms identity. Existing
prose-only "same person or a separate customer" questions also receive the two
identity buttons. Unknown facts still allow text entry. Existing caller/workflow,
stale-control and duplicate-request guards apply; reopening saved history does
not merge or post. `scripts/test_composer_choices.mjs` covers both identity
answers, explicit lists including uncertainty, independent decisions, saved
history and all three continuation scopes using synthetic records only.

The durable application invariant is in AGENTS.md; workflow wording stays in the
owning merge skill. Refresh the Router page to load the static UI change. Save
locally now; GitHub publication remains with the scheduled evening sync. No live
customer merge, post or send is used for validation.

Local validation passed: the synthetic choice browser suite, confirmation/list
unit and submission checks, 120 focused Python tests, 17 routing and nine fast-path
cases, both skill validators, source/mirror/inventory readback, and whitespace
checks in both repositories. Read-only verification confirms that the running
app serves the updated HTML. This is not a live-model merge evaluation.

# Same-caller correction and exact-note posting gates — November 6, 2026

Natural complaints such as an incorrect website remain attached to the selected
caller in both the browser and server. Source-only, archived and failed revisions
retain their caller handles; maintenance stays in Follow-up until Next caller or
New chat is explicitly chosen. New-caller narration and quoted customer text do
not acquire correction, save or posting authority.

Correction review follows inventory-registered local reference links and expands
missing source context once. Company reviews may request one bounded, read-only
Glean search through an allowlisted transport; search excerpts cannot establish
unread conditions or supersession. No research worker gets customer-write tools.
The local Router Glean credentials currently return HTTP 401: reconnect that
connector before relying on fresh in-app research. Missing evidence stays blocked,
never described as verified or saved. The connected chat KB/Drive tools were used
separately to verify the disputed guidance; the 57-source company snapshot verifies
the existing active/canonical link correction. No skill/business-rule overlay was
added to Router and no concurrent skill edit was overwritten.

A private hash-only correction journal separates corrected-draft, reusable-save
and corrected-post outcomes. Unresolved or repeated rejected references, blocked
evidence, stale hashes and uncertain attempts cannot resume an old posting model.
An authorized corrected post uses the exact revised body and original verified
customer, checked again before the deterministic mutation. A returned matching
note ID/body/target receipt is required; prose cannot confirm it. Confirmed repeats
reuse the receipt, while interrupted/unknown attempts are verification-only across
restart. A combined correction plus explicit Post it can finish through this same
gate; correcting or saving alone does not post. Earlier blocked-save conversations
also fail closed. Existing split history is retained, not silently merged/deleted.

Synthetic tests cover caller binding, source references, research allowlists,
case-only requests, conflicting evidence, rejected URLs, exact targets/bodies,
combined correction/post, duplicate/restart/corrupt-journal guards and receipt
handoff through HTTP. The production-model setting no longer leaks into the
configured-model transport fixture. No live customer send/post was used.
Changes are local on codex/work, reviewed against fetched origin/main at 08ed90d;
publication and branch integration remain with the scheduled 7 p.m. sync.

Validation: 463 Python tests, submission-state checks, synthetic Notes browser
continuity, source-edit recovery, automatic/inline correction browser suites,
exact-post transport, history/new-chat/startup checks, 17 routing and nine fast-path
cases pass. The indexed publication guard and whitespace checks pass; these are
not hosted dependency-free tests or live model/post validation. The idle 4178
service was restarted, all four new runtime capabilities verified, and persisted
JSON state hashes stayed unchanged. Refresh the existing Router tab for the UI.

# Sent replies and status-only completion — November 5, 2026

Ticket options now restore confirmed and uncertain submission receipts from the
local action journal. A matching customer reply displays **✓ Reply already sent**
and defaults to **Disposition/status only · no message**, including after reload.
The recorded reply cannot be selected for another send; disposition and status
remain separately reviewable with a new exact-payload approval. Keeping the
current status never silently means Solved. The confirmation explicitly says
when the ticket status was left unchanged, and email delivery is not claimed.
Receipt matching is ticket-, body-, mode- and inbound-message-bound, so a new
incoming message does not inherit an old reply's sent state.

A fresh solved preflight returns Done without creating another approval. Solved
status received during review preparation closes that review. Uncertain attempts
remain verification-only, including across reloads and when the sidebar already
says Solved; verification never resends. Verified solved/closed state hides the
form and disables Review. Existing brand typography, surfaces and completion
styles are reused; the sent-reply notice does not style an open ticket as Done.

Validation: 443 Python tests pass using installed authoritative skill packages
and the documented fixture-only `SKILL_ROUTER_CODEX_MODEL=configured-model`
override. Synthetic Chrome suites cover sent-reply recovery, status-only finish,
one public reply, stale solved forms, uncertain recovery, new inbound isolation,
existing submission/attachment behavior and completed-ticket navigation. Mobile
recovery layout was inspected. Submission-state checks, live-status model tests,
17 routing/9 fast-path regressions, syntax and whitespace checks pass. No live
customer sends, posts or status changes were made. The running 4178 service
reports `ticket_sent_reply_recovery`; refresh the Router tab for the new UI.
Saved locally on `codex/work`; GitHub publication awaits the scheduled sync.

# Immediate review/send feedback and required contact — November 5, 2026

Disposition Point of Contact must be selected before Review, even when retaining
the current ticket status. The active form's other conditional required fields
also block Review locally; missing selections are named beside the disabled
button. Existing valid contact values are accepted, hidden branches are not
required, and the backend independently enforces the contact requirement.

Review opens an immediate read-only progress window while Zendesk details are
verified; the final action appears only after the exact-payload approval returns.
Back to edit/Escape during preparation discards a late approval. Send reply now
changes immediately to Sending…, with an in-window confirmation-wait message.
Repeated clicks remain blocked. The Zendesk preflight, write and audit readback
remain required: this improves immediate feedback, not external API latency or
the evidence needed to report success. No automatic retry or optimistic success
was added. Existing brand typography/colors are reused for the progress states.

Synthetic browser coverage holds prepare/send responses to verify synchronous
feedback, local validation, cancellation and duplicate-click protection. Backend
tests cover missing contacts across statuses, prefills and hidden branches.
No customer recording, screenshot or live ticket is used as a repository fixture.
The submission, draft-first-save and completed-ticket browser suites, submission
state checks, 82 targeted Zendesk Python tests, 17 routing cases, 9 fast paths,
syntax and whitespace checks passed. The full Python suite passed 435/436;
the previously documented runtime-model fixture mismatch remains unrelated.
The idle local 4178 service was reloaded; its ticket_required_contact_review
capability and served feedback JavaScript were verified. Refresh the browser.
Saved locally on codex/work; GitHub publication awaits the scheduled sync.

# Optional attachments and a shorter review path — November 5, 2026

Attachment wording is not an upload requirement. Replies can refer to files
already sent or attached in Zendesk without selecting or re-uploading anything
in Router. The UI and backend no longer infer a missing-file blocker from reply
text, add a confirmation step, or rewrite the accepted wording. Review still
shows the exact payload and any newly selected files before explicit submission.

The default path is ticket choices, any editable disposition fields, Review,
then the final approval. The optional attachment disclosure stays collapsed below
Review, and forms without editable disposition fields omit the empty section.
Explicitly selected files retain staging, expiry, ownership/hash, upload/readback
and approval-invalidation checks. No file is fetched or attached automatically.

This is a local Router correction, not a change to workflow business sources.
Synthetic backend/browser tests cover reviewing and explicitly sending attachment
wording with no new upload, the shortened empty-form layout, and opt-in uploads.
The idle local service was reloaded after confirming no active runs; its
`ticket_attachments_optional` capability confirms the new backend is loaded.
Refresh the browser for the matching UI. Thirty targeted Python tests and the
submission, draft-first-save and completed-ticket browser suites passed, along
with submission-state, syntax and whitespace checks. No live sends/posts were
made. GitHub publication remains deferred to the scheduled sync.

# Copy-only public replies — November 5, 2026

When a draft contains a customer reply but delivery is unavailable (including
SMS/phone-number conversations), **Disposition & submit** is hidden instead of
falling back to an internal-note submission. Both draft copy buttons remain
available for pasting into Zendesk. Internal-note-only drafts (no reply or an
explicit no-reply placeholder) retain disposition, approved internal-note posting
and explicit status changes, including Solved. Verified-email replies are
unchanged. Editing a note-only draft into a public reply hides the controls and
invalidates any open approval. Completed-ticket navigation remains available.

This is a local Router UI guard, not a workflow-source or delivery-permission
change. Synthetic browser tests cover copy-only replies, note-only submission,
approval invalidation and completion; no live ticket actions are used. Refresh
the browser tab to load the change. Publication awaits the scheduled GitHub sync.

# Independent draft submission and source saving — November 5, 2026

Ticket details load automatically when a ticket's draft pair is displayed;
**Refresh details** is an optional recovery action, not a required first step.
Read-only options can load during a draft rewrite. Review remains blocked until
the corrected draft checkpoint arrives; a source-save routing label alone does
not release an unfinished draft. Once that checkpoint is ready, exact-payload
review and explicitly approved submission can proceed while future-use source
review/saving continues. Its pending/verified receipt remains independent.

Loading options no longer leaves the attachment picker disabled. Submission
feedback appears immediately below the form beside Review rather than above
the long form. Attachments are optional regardless of the draft wording.
No submission occurs automatically. These are Router UI/state fixes, not workflow
source changes. Browser fixtures cover a held draft rewrite followed by a held
source save, an approved synthetic submission during that save, and attachment
picker availability. No live sends or posts are used for validation.

Local validation: draft-first save/submission, unified submission and completed-
ticket navigation browser suites passed, along with submission state tests,
17 routing cases, 9 fast-path cases and whitespace/syntax checks. The broader
Python suite passed 433/434; the existing runtime-model expectation test reported
the configured runtime model instead of its fixture's `configured-model` value.
Publication checks, commits and pushes remain deferred to scheduled sync.

# Reply controls and reliable conversation clicks — November 5, 2026

Named account-ownership questions (with an optional parenthesized email) also
offer the existing **Yes—same person** / **No—not the same person** buttons.
Both answers stay in the saved workflow; displaying them does not verify identity
or authorize an automatic merge. Multi-question, negated, ambiguous and unrelated
prompts retain typed entry. Synthetic browser coverage checks both answers,
saved-history reopening, stale controls and duplicate-click protection.

Pending workflows now show the answer field immediately, including prepared
escalations requesting another detail. Reopening a settled caller resets stale
busy controls. Native primary-email requirement prompts with two offered addresses
show those addresses as choice buttons, retaining the original caller/workflow
and duplicate/stale-answer guards. No identity or primary email is selected
automatically. Plain responses have a Copy button; text remains selectable and
button labels are excluded from correction evidence. Existing brand/theme tokens
are reused for these controls.

Background history refreshes reuse keyed conversation buttons and update only
changed rows. Refresh-driven sorting waits until a held pointer's click completes,
so read receipts, status updates and newly completed jobs cannot swallow that click
or substitute another conversation. Keyboard focus survives unrelated updates.
Compact history selection releases the drawer's input/selection lock as before.

`scripts/test_reply_navigation.mjs` reproduces both the missing email choices and
lost clicks with synthetic identities and 275 conversations. It also checks held
pointer sorting, keyboard focus, mobile/compact typing and text selection, prepared
escalation entry, stale disabled controls and exact plain-response copying. Tests
use isolated fixture HTTP, not live sends, posts or merges. Refresh the existing
4178 browser tab to load the static UI; no server restart is needed. Saved locally
on `codex/work`; GitHub publication remains with the scheduled 7 p.m. sync.

# Settled correction recovery controls — November 4, 2026

Update/Create draft now re-evaluates its disabled state after a request settles
and after switching conversations, rather than retaining the in-flight state used
to render a warning. The settled response's authoritative ticket state is retained
for that transition even if the history refresh fails; newer cached state still
wins. Busy-ticket and duplicate-submission guards remain. The recovery command
retains the latest rejected operator correction and runs draft-only, not a stale
action session. Direct operator phrases such as "that's incorrect" (including
the unpunctuated variant) now select draft correction; quoted customer complaints
and new execution commands do not gain action permission.

Synthetic browser tests reproduce a completed blocked request, stale busy cache,
failed refresh, latest-request retention and double-click protection. Python
tests verify fact correction under a changed source revision without resuming
the primary action-bearing session. Owning Zendesk guidance separately requires
ranked assignee recommendations for manual assignment and distinguishes that
handoff from escalation or completion of the underlying work. No customer
case or business rule is embedded in this application fix.

# Automatic learning from completed draft corrections — November 4, 2026

Correct an existing draft in chat or complete a direct **Edit -> Done** change.
No separate "save this" or future-use button is normally required: the Router
automatically reviews the correction against its registered owning sources and
saves only verified reusable guidance. Case facts are not standing instructions;
already-covered guidance produces source evidence instead of another rule.
Unknown ownership, ambiguous/conflicting scope or failed validation stays visibly
blocked/unconfirmed, never silently saved. The existing manual review controls
remain for intentional source-only updates and retries. This supersedes older
sections below that describe future-use buttons as required after every edit.

For a one-time change, say **this case only** or **do not save instructions**, or
check **This edit is for this case only** while directly editing. Preview-only and
ask-before-saving requests also skip automatic writes. Draft-only/no-send limits
still prohibit customer actions; they do not by themselves prohibit source review.

Drafts stay usable while source review runs, and save receipts identify pending,
verified, existing-covered, case-only and blocked outcomes separately. Direct edits
are not regenerated to save guidance; their reviews are serialized and superseded
previews cannot write. Completion from an older edit/chat cannot replace a newer
draft or claim it is covered. The five existing registered workflows keep their
owner, canonical-copy/hash, syntax/privacy and readback gates. Non-Zendesk text
corrections use a tool-free worker rather than resuming merge/post/escalation
sessions. No send, post, reassignment, closure or publication is authorized by a
correction. In-flight source writes cannot be undone by stopping a review.

Synthetic Python, queue and real-browser tests cover routing, source isolation,
direct edit preservation, case-only/covered/failure results, coalescing,
cancellation and navigation. The idle local 4178 app was reloaded and its
automatic_draft_correction_saves capability and served module verified. Refresh
the browser tab. Live model classification quality and performance are not
established by these fixtures. Local saves await scheduled GitHub synchronization.

# Inbox selection preserves wide-window history — November 5, 2026

Choosing **View drafted response**, **View running draft**, or a successfully
verified **Read & draft** closes the inbox and any compact history drawer.
Wide windows (over 1100 CSS pixels) keep the sidebar and selected ticket visible.
Selection never changes the saved manual-collapse preference; the collapse button
and keyboard shortcut still work. Compact layouts retain their existing behavior.
Focus moves to the ticket composer. Cancelled selections and failed reads keep the inbox open.
Synthetic browser coverage lives in `scripts/test_ticket_review.mjs`.
Sidebar, inbox review (including 1100/1101-pixel boundaries), ticket navigation,
home/activity and submission checks passed, plus JavaScript syntax and
`git diff --check`. Fixtures made no live customer actions. Refresh the existing
browser tab to load the change; no server restart is needed. Saved locally on
`codex/work`, awaiting scheduled GitHub synchronization.

# Draft-first correction saves — November 4, 2026

For a selected-ticket correction that requests revised drafts and a future-use
save, the streamed UI displays the completed supported reply/internal-note pair
before source planning or writing. It shows Future-use save pending separately;
copy buttons work while the same request continues its guarded save review.
The request stays active for stop/duplicate protection, and another chat can be
opened while it finishes. This is early delivery over the existing request, not
a new autonomous job or permission to send/post anything. Non-streaming clients
still receive the combined final response. Source-only updates generate no drafts.

Inline Save & update drafts reuses the accepted preview: one draft generation,
then the existing guarded transaction, with no additional source replanning.
Existing-rule refreshes and older clients retain their supported paths. Local
source integrity and the owning workflow's business/conflict evidence gates still
apply before a draft is released. No pending save is described as verified.

Save failure/cancellation cannot erase the already completed pair. A private
history checkpoint retains it without marking the save complete; the matching
ticket turn/cached response receives the final receipt without regenerated text.
The UI updates only the receipt, preserving copy-box edits and chat selection.
Disconnects retain the pair and label the save unconfirmed; they do not retry it.
Numeric draft-availability and subsequent source-review/save timings are recorded
separately where available. Synthetic held-save tests establish event order and
one draft generation, not a measured production latency/token improvement.

# Company knowledge saves and conflict-aware draft reviews — November 4, 2026

Business corrections now expand from the selected workflow to registered shared
knowledge and dependent workflow owners in one bounded planning review. Output/
wording corrections retain the existing workflow-only path. Company updates must
review every supplied workflow as changed/aligned/unrelated, preserve the evidence
basis and superseded guidance, and have no unresolved policy conflict. Shared
knowledge must be updated or supported by exact existing coverage; a single-project
edit cannot masquerade as a completed company update. The planner has no research
tools and cannot certify unseen policy; missing evidence blocks the definitive save.

The ownership inventory's `local_files` section registers company-knowledge-update
and its references without importing their contents into the public distribution.
KB retrieval remains a distributed shared skill; its upstream reference is marked
non-editable. Changed owners, applicable canonical copies and inventory hashes are
guarded/read back together, with recoverable backups and dependent-workflow leases.
Unknown ownership, stale hashes, changed sources or busy workflows prevent a save.
The receipt exposes reviewed workflow outcomes; GitHub publication remains separate.

Zendesk's owning instructions classify sender/subject/body together and use the
shared KB skill for missing, stale or conflicting business guidance. Resolve source
authority/scope/effective dates before definitive wording, not by timestamp alone.
Unresolved claims stay out of definitive customer guidance. Research alone does
not authorize saving or external actions. A semantic policy conflict blocks a save
but can still start an explicitly requested isolated, read-only draft review;
ownership/hash failures remain blocked. Save status never replaces the two updated
draft boxes. No customer-specific fixtures or operational actions are used in tests.

# Smoother completed-ticket handoff — November 5, 2026

Confirmed completion and **Next open ticket** now briefly acknowledge the finished
ticket in the existing header cue before opening the next eligible ticket. A
160 ms native crossfade softens the content swap without sliding the workspace or
sidebar. Manual conversation clicks remain immediate. The handoff retains the
existing brand typography and color tokens. Reduced-motion preferences skip the
animation; browsers without View Transitions use the same guarded direct switch.
Typing, choosing another conversation, or returning home cancels a pending handoff.
Navigation never repeats a submission or starts drafting.

Synthetic completion browser tests cover the cue, transition, cancellation,
reduced motion and browser fallback alongside existing solve/verification guards.
Completion, ticket-navigation, sidebar, inbox-review and submission browser tests
passed, as did syntax and whitespace checks. The synthetic handoff screenshot was
visually reviewed; no live customer actions were used.
Saved locally on `codex/work`; refresh the browser tab to load the static files.
GitHub publication remains pending the scheduled synchronization.

# Done state and next open ticket — November 4, 2026

Freshly verified Solved/Closed conversations now show a compact, branded green
“✓ Done” card instead of the disposition form and **Review submission** action.
This also applies when reopening saved solved conversations. Submission details
and saved-attempt recovery remain available; reopening a ticket in Zendesk
restores the guarded options loader. Missing or stale status never claims Done,
and an uncertain submission still requires verification even if the ticket's
status is Solved.

After an explicitly approved solve is confirmed (including read-only outcome
verification), Router refreshes statuses and opens the next fresh Open/New saved
conversation in sidebar order, wrapping if needed. Pending, unknown, solved and
currently working tickets are skipped. Merely opening a solved conversation
does not auto-navigate; its **Next open ticket** button provides that action.
No candidate leaves the completed ticket visible. A changed selection or typed
request prevents automatic navigation. No new draft, reply, note or status write
is triggered by navigation. Approval before a write is unchanged.

Saved locally on `codex/work`, pending the scheduled 7 p.m. America/New_York sync;
no commit, push or main integration was performed. Existing unrelated local
changes were preserved. The completion component was reconciled against fetched
`origin/main`; this is an application change, not a workflow/skill overlay.

Validation: `scripts/test_ticket_completion.mjs` covers persisted completion,
confirmed-only advance, pending/uncertain/reopened/unavailable states, no next
candidate, late responses and mobile layout. Existing submission, ticket-status,
status-browser, navigation and submission-guard checks pass, as do 17 routing and
9 helper regressions and whitespace checks. Fixture screenshots were reviewed in
both themes and mobile. Browser checks use the existing temporary Playwright
installation and local Chrome, with isolated synthetic HTTP only.
All 400 Python tests pass with the existing fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override; without it, one model-name
assertion picks up the user's local setting. Publication validation is deferred
to the scheduled sync. Refresh the browser to load the UI; no restart is needed.

# Friendly saved-work notice and clearer ticket statuses — November 4, 2026

Zendesk ticket status is now a separate rounded pill: blue with an open circle
for Open/New, green with a checkmark for Solved/Closed. Custom labels retain the
underlying Zendesk status category. Unconfirmed or stale statuses use a neutral
style. Ready remains the separate activity cue for an unseen completed result.

Needs attention flags errors, incomplete requests, unanswered questions, blocked
guidance saves and actions awaiting approval or integration on unresolved tickets.
Hovering the badge explains the reason. A freshly confirmed Solved/Closed ticket
shows neither Needs attention nor Ready, even if its last local request failed.
Failed-request recovery is collapsed under “Ticket finished · Previous request
details (optional)” so finishing a ticket does not require retrying an instruction
edit. Errors and unverified guidance saves remain unchanged in the saved request;
completion does not claim a source save succeeded. Reopening restores actionable
attention, and missing/stale status does not clear it. Working jobs remain visible.
This is display-only: it never changes ticket state, dismisses an action receipt
or repeats a request. Review-context attachment is restricted to the selected
ticket/workflow, and instruction retries validate saved anchors against that same
conversation rather than carrying another conversation's context.

The older-chat banner now says “Your saved work is here,” with View saved draft,
Update draft (Create draft if none exists), and Open in Zendesk. Its explanation
is collapsed under “Why am I seeing this?” Viewing remains read-only; draft
updates remain explicit and do not send or post. Existing review safeguards stay
in place. Refresh the browser to load these static changes; no restart is needed.

Saved locally on `codex/work`, pending the scheduled 7 p.m. America/New_York sync.

Validation: history/status models, synthetic status and existing-draft browser
checks, home/activity, sidebar, theme, ticket navigation and submission checks
pass, along with `git diff --check`. Desktop/mobile fixture screenshots were
reviewed. Browser checks used the existing temporary Playwright installation
with local Chrome. No live model, customer lookup, send or post was used.

# Home navigation and independent sidebar activity — November 4, 2026

Skill Router's home logo now returns to Auto-detect in place, clears the viewed
conversation and saved ticket pointer, and leaves background jobs running. It
does not reload, invoke a model or prepare a cold notes session. New Chat retains
its existing warm-session reuse and guarded cold preparation. Delayed sidebar
opens cannot overwrite the home title or restore a detached ticket response.

Sidebar viewing uses a restrained neutral surface and blue edge, independently
of text-labelled activity badges: blue Working, green Ready for unseen completed
results, and Needs attention for blocked/error/input states. Opening a result
clears its Ready cue through the existing read receipts. Older viewed turns still
select their conversation; a newer finished turn cannot hide another active job.
The old blue unread edge is removed so unread is not mistaken for selection.
Styling follows the Opendoor brand's warm neutrals, blue and semantic colors.

Validation: synthetic home/activity, desktop/mobile sidebar, ticket navigation,
light/dark theme, New Chat, auto-ready, history/read and submission checks pass.
The ticket-navigation fixture now serves all current styles/scripts. No live
model calls, sends or posts were used; no production token-savings claim is made.
Saved locally on `codex/work`, pending the scheduled 7 p.m. America/New_York sync.
Refresh the browser to load these static UI changes; no service restart is needed.

# Complete draft reviews and visible current answers — November 4, 2026

Selected-ticket questions such as “Did you catch everything?” and “Am I missing
something?” now use the isolated draft-edit path: the owning Zendesk instructions
require both complete draft boxes and a brief explanation in one response. An
explicit explanation-only/no-edit request remains a read-only context answer.
Quoted customer text and external-action/source-save requests do not gain draft
or action authority. The Zendesk Fast Index and same-ticket recipe own the
underlying-ask check and focused retrieval rule; Router contains no workflow overlay.

Current explanations display outside collapsible history. Incomplete responses
show their returned text and preserve the last valid pair, including live unsaved
editors. Saved latest context/error responses restore beside that pair on reopen;
contract failures offer an explicit draft-only revision, not an automatic retry.
Successful draft-edit explanations expand beside the two editable copy boxes.
History navigation never invokes a model or sends/posts anything.

Prompt transport omits only exact repeated successful assistant draft copies,
retaining every operator turn, distinct draft, explanation and error. Existing
same-thread delta checkpoints remain in use; persisted history is not compacted.
Synthetic repeated-history checks demonstrate smaller prompts, not a measured
production token/cost or latency claim. All changes remain local for the scheduled
7 p.m. America/New_York sync; no customer case is added to fixtures or instructions.

Validation: 400 Python tests passed with the fixture-only configured-model
override, plus submission checks, 17 routing/9 helper cases, and synthetic
completeness, conversation-view, existing-draft and inline-save browser checks.
Both skill packages validate; all 37 Zendesk owning-source/mirror hashes agree.
Whitespace checks pass. The idle local server was reloaded after active requests
finished; the new runtime capability and all 442 saved runs were verified with
read-only checks. No live customer sends/posts or automatic model retries ran.

# Embedded correction saves preserve the selected note - November 4, 2026

A second edit may start with an output excerpt and end with a natural save
request, including "let's save where this needs to be saved." Both the browser
caller selector and server source-intent detector recognize that continuation.
It retains the viewed call ID and review anchor while working and on completion;
source review bypasses stale operational-session preparation and never replays
a customer post. New caller shorthand and explicit New Chat remain separate.

Passive filesystem differences no longer produce request-specific save claims.
Native saves require an authorized correction, completed execution, runtime
file-change evidence for every changed owning path, and canonical reconciliation.
Concurrent/unattributed edits remain untouched but block a verified-save receipt;
the duplicate outer passive verifier is removed. Guarded source review retains
its existing ownership, coverage and atomic-save checks.

Sam's Final Offer timing inclusion preference is verified in the existing Notes
project AGENTS.md and canonical adapter: include timing only when the current
call summary explicitly states it, overriding automatic shared-template timing.
The policy timeline itself is unchanged. No duplicate rule or customer case was
added. Changes remain local, pending the scheduled GitHub synchronization.

Validation: 394 Python tests passed with the fixture-only configured-model
override; submission checks, real-Chrome continuation/save regression, 17 routing
and 9 helper regressions, indexed publication guard, canonical source/hash checks
and whitespace checks passed. Tests isolate runtime state and use synthetic
records only; no live customer send/post was executed.
The local service was reloaded only after the active escalation finished;
read-only runtime/history checks confirmed availability and all 457 saved runs.

# Natural saves and explicit note-post commands — November 4, 2026

Selected-workflow requests such as `Save this, please`, `Save this` and
`save what I just wrote` enter owning-source correction review without special
rule/skill nouns. Draft/attachment saves, quoted customer wording, prohibitions
and tentative discussion keep their existing boundaries. A save receipt still
requires verified source evidence; no save request authorizes customer posting.

Only the XA's direct `Post it` command starts a note post (case/punctuation may
vary). `send and post it` contains that command; bare `post`, `posted`, saying
Slack was sent, or a selected send-and-post mode does not. Explicit Post it
action buttons remain direct commands. A previously authorized pending post can
resume across its required choice, but source maintenance never resumes it.
Notes/Escalations owning sources and canonical packages carry the same boundary.
All changes are local and await the scheduled synchronization.

Validation: 390 Python tests passed with the fixture-only configured-model
override, plus submission checks, 17 routing/9 helper regressions, skill
validation, source/hash readback and whitespace checks. The idle local service
was reloaded without replaying customer actions.

# Location-deictic instruction saves — November 4, 2026

In a selected workflow, an explicit request to save guidance “where it needs to
be saved” or “wherever it belongs,” with future-use or recurrence scope, now
enters the guarded owning-source review instead of resuming customer actions.
Completed-note duplicate protection stays intact. Quoted/customer text, save
prohibitions, tentative questions, attachment/note saves and location-only
requests do not grant this source-save intent. Source ownership, coverage,
canonical hashes and verified receipts still determine whether anything is saved.
Older failed requests recover as instruction edits, never action verification.

The Escalations runtime's existing Property resolution fallback already requires
an automatic distinctive-street-name retry before reporting a lookup blocker;
its active source, canonical package and inventory hashes agree. No duplicate
workflow rule or customer fixture was added. Router changes are saved locally
on `codex/work`, pending the scheduled 7 p.m. GitHub synchronization.

Validation: 387 Python tests passed with the fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override; submission checks,
17 routing/9 helper regressions, indexed-file publication guard and whitespace
checks passed. The idle service was reloaded; a read-only history check confirms
the failed request now offers source-save recovery and all 449 runs remain.
No live Slack send, draft creation or OpsHub post was executed.

# Live Zendesk status in conversation history — November 3, 2026

Zendesk conversation rows show the ticket's current Zendesk status instead of
the draft-generation label: Open, Solved, Closed, or an actual custom agent label
such as Requested Action. Read-only checks run in batches of up to 100 tickets
on history load, every 30 seconds while visible, on window focus/return, and
after submission or read-only submission verification. Status changes made
directly in Zendesk are picked up without redrafting or replaying any action.
Other workflow labels retain their existing behavior and visual styling.

Until the first check, rows say Checking status. Failed refreshes mark retained
labels Last checked; missing/inaccessible tickets say Status unavailable.
Snapshots expire after 60 seconds, are memory-only and never establish action
receipts or submission approval. Custom-label metadata failures fall back to the
verified standard category. There are no model calls, customer-thread reads or
ticket writes. Synthetic transport, model and browser tests cover this behavior.
Saved locally on `codex/work`; publication remains for the scheduled sync.
The idle local service was reloaded and the read-only status endpoint verified.
Refresh the Router page to load the UI. Validation: 385 Python tests passed with
the fixture-only `SKILL_ROUTER_CODEX_MODEL=configured-model` override; status
model/browser, history model/read, sidebar and ticket-submission browser checks,
submission checks, 17 routing/9 helper regressions and whitespace checks passed.

# Natural internal-note drafting and stale-session recovery — November 3, 2026

Requests such as “give me an internal note” and “write/draft/prepare a note” use
the existing isolated draft-edit path, including after project instructions change.
They do not resume or unlock an old action session. Reported completed actions
remain operator-supplied context; drafting does not send, post or file anything.
Explicit external-action requests still fail closed on a stale session, and quoted,
fenced or blockquoted text does not become a drafting command.

The explicit current-instructions recovery control retains the latest blocked
request as quoted draft-only context instead of regenerating the previous wording
without it. Opening a saved draft remains read-only. Regression checks cover
repeated note requests, request-ID deduplication, stale-action blocking and
preserved pending wording. Saved locally; publication awaits the scheduled sync.

An explicit internal-note-only edit may return one plain fenced note. When a
validated saved draft pair exists, Router pairs that note with the unchanged saved
customer reply before validating/persisting the result. A returned pair also keeps
the original reply for this partial edit. Empty, unfenced, incomplete or ambiguous
output still fails closed. Successful partial edits display “Internal note updated”
and “Customer reply unchanged,” not a format-error recovery loop. No action was
performed by composing the note; the underlying stale action session stays locked.

# Fixed-action submission review — November 3, 2026

**Review submission** now opens a compact native dialog instead of appending
another long message beneath the form. Its header and final-action footer stay
visible while the exact recipients, disposition, status and full message scroll
inside the dialog. The final Send/Post/Save action is outside that scrolling
area on desktop and mobile. The full message is preserved, never shortened.
Less-used actor/follower/automation details are available under More details.

**Back to edit**, Close and Escape return without submitting. Initial focus is
on Close, not the write action. Closing or editing invalidates the ready review;
navigation or a changed draft closes it. During an approved request, buttons are
disabled and Escape does not dismiss the in-flight action. Exact-payload,
ticket/version/expiry checks, durable receipts and no-retry behavior are
unchanged. Confirmed/uncertain results return to compact inline receipt/recovery
controls; their full details start collapsed. No new model or API calls are
introduced, and Latest request remains beside the composer.

This is a browser-only UI refinement. Refresh Router for the next ticket; no
service restart or repeat of a completed send is needed. Saved locally for the
scheduled GitHub synchronization.

# Immediate saved-ticket switching — November 3, 2026

Saved ticket selection reuses the conversation list instead of rebuilding all
rows on every switch. Conversation read receipts batch their display update;
navigation skips the intermediate list rebuild. Cached transcripts and drafts
appear immediately while local history refreshes in the background. Late
responses remain version-guarded and do not replace edited draft boxes.
Removed the content entrance animation and sidebar selection fade; per-ticket
scroll positions, working drafts, current identity and approval checks remain.
The Opendoor brand skill preserves the existing layout, typography and palette.

Synthetic browser checks cover 235 conversations, cached/uncached navigation,
rapid switches, stale responses, retained sidebar nodes and scroll restoration.
These are local UI timings, not measured production latency or model speedups.
No live ticket sends/posts occur in validation. Saved locally on `codex/work`;
GitHub publication remains for the scheduled 7 p.m. America/New_York sync.

Local validation: all 374 Python tests passed with the fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override; submission, history-read,
sidebar, existing-draft, ticket-submit, conversation-view, history model/deletion,
17 routing/9 helper regressions and whitespace checks passed. In the synthetic
235-conversation case, synchronous switching dropped from 33–43 ms to 2–7 ms,
separate from removal of the 180 ms entrance animation. Reload the page after
active drafts settle to load the saved frontend changes; no server restart.

# Reply-first defaults and refined submission panel — November 3, 2026

Loading ticket options now defaults to **Customer reply** when the reply draft
is usable and email delivery has been verified. An explicit no-reply placeholder
or missing reply defaults to **Internal note**, and the customer-reply option is
disabled for that placeholder. When a public reply is present but delivery is
unavailable, the submission panel is hidden for manual sending in Zendesk. A normal reply that happens to say “no need to reply”
after its greeting is not treated as a no-reply directive. These defaults add no
model calls, do not override a subsequent manual selection and never authorize
submission. The backend retains the matching no-reply send guard.

Ticket status still starts at **Keep current** in every case; Solved remains an
explicit operator choice followed by final approval. Existing Zendesk disposition
values are preserved, not inferred or replaced. Hierarchical option labels use
a readable separator in the UI (for example, “Tech Support › Dashboard”) while
their underlying tags and submitted values are unchanged.

The panel now has a clearer header/refresh toolbar, grouped main choices and
disposition fields, readable control sizes and a distinct review action. Plain
language replaces backend/process commentary. More options stays secondary;
Latest request remains beside the composer. Layout and copy follow the existing
Opendoor brand. This is a local UI/default refinement, not a change to workflow
business sources, Zendesk metadata, delivery permissions or status policy.

# Disposition, status and approved ticket submission — November 3, 2026

**Disposition & submit** replaces the separate private-note posting controls.
Ticket options load automatically beneath the drafts. Choose internal note, verified
email reply, or disposition/status only; then choose the form's disposition and
an explicit Open/Pending/Solved status (or keep the current status). Review the
exact submission and click the final action. One collision-protected update
contains the selected comment, custom fields and status. No reply plus private
note bundle, recipient edits or form changes are sent. Reviewed assignment changes
were added on November 11 (see the assignee/search controls section below).
Choose status/disposition only when a note/message was already posted, or when
no message is appropriate. Current field values prefill from Zendesk; Router
does not invent a disposition recommendation or maintain a local taxonomy.

The selected ticket's active form, custom statuses, dropdown options and agent
conditions are read from Zendesk. Conditional child fields appear only on their
matching branch. Required-on-status rules are enforced server-side, including
custom status IDs; unknown options, missing fields or unsupported metadata block
submission. Explicitly inactive fields are omitted even if still listed on the
form. Read-only metadata may be cached for 60 seconds, keyed by session and form;
approval execution forces fresh metadata and checks the exact snapshot again.
Changing message, mode, fields or status invalidates the approval. Missing
required system fields that cannot be edited here must be completed in Zendesk.

Email sending is enabled only when recent public inbound evidence establishes
an email delivery thread with the verified requester and complete, active To/CC/
internal-follower metadata. An email on a profile, or an API/email ticket creation
channel alone, does not establish delivery. Ambiguous, SMS, missing or mismatched
delivery evidence disables email sending. Private-note and status-only controls
remain available for note-only/no-reply drafts, not as a fallback for a public
reply that still needs sending through Zendesk. To/CC/followers are displayed read-only before approval.
Replies that say no reply is recommended cannot be submitted as customer email.

The new adapter shares the existing ignored private SQLite action journal with
legacy note actions. It writes durable intent before I/O, blocks duplicate or
uncertain attempts across versions, and uses an action-specific audit marker.
After submission, independent audit and ticket reads must confirm the exact
comment visibility/body, requested status/custom status and field values. A
confirmed public comment is not proof of delivery: email notification evidence
is reported separately, never as a delivered promise. Uncertain results permit
read-only verification, not automatic resends. A previously confirmed identical
reply on the same inbound cannot be resent through a new approval; use status/
disposition only for subsequent administrative changes. Necessary follow-up
replies to a new inbound retain their own reviewed action.

Saved-submission recovery is tucked under **More options**. The compact panel
uses existing Opendoor styling; Latest request stays beside the composer. Loading
options, review, submission and verification use no AI calls. Authentication,
business sources and configured view ownership are unchanged. Old private-note
endpoints/receipts remain compatible, but new public receipts cannot appear as
private-note receipts in old tabs. No real ticket writes were used for testing;
live checks read only form/recipient metadata and preflight stability. First real
submission still requires the operator's explicit approval. SMS, attachments,
bulk work and contact/recipient edits remain outside this release. Saved locally
for the scheduled GitHub synchronization, not yet published.

# Completed inbox drafts — November 4, 2026

The inbox offers **Read & draft** only for tickets without a completed draft.
While work is running it offers **View running draft**; after completion it
offers **View drafted response**, which opens the saved reply and internal note
without another ticket read or AI run. Labels update on completion and history
refresh, including when the inbox's Zendesk list has not changed. A click on an
old Read & draft button checks the durable ticket conversation before starting
work; existing drafts/runs are reopened, and verification failures stop drafting.
Explicit **Check for new replies** and requested wording revisions remain
separate actions. Synthetic browser coverage verifies reopening, refresh/reload,
stale buttons, background completion and duplicate-click protection without
live sends or posts. Saved locally; publication awaits the scheduled daily sync.

# Parallel inbox drafts and direct wording edits — November 3, 2026

The inbox now releases its selection lock after the ticket read and dispatch,
not after the full drafting run. Another ticket can start while a draft is still
working. The existing backend capacity, per-ticket locks, source-maintenance
gates and isolated result handling remain unchanged. Selecting an already-running
ticket offers **View running draft** and reopens that run without new work. The
picker no longer treats the currently viewed ticket's busy state as a global lock.

Natural corrections such as “no need to say this; just let her know the current
details” route to the isolated draft-edit path before context-question or process
feedback classification. Quoted/fenced customer instructions, positive external
actions, record changes and reusable-save requests retain their existing guards.
This classification fix does not authorize sending, posting or account updates.

Context explanations now collapse above an available draft; successful revision
status is compact and completed responses remove stale processing labels. The
Latest request disclosure remains beside the composer, unchanged. Unsaved copy
box edits and saved action receipts are preserved. The UI uses existing Opendoor
type, warm greys and spacing rather than a new layout or theme.

The reusable wording preference lives in Zendesk's existing clarification passage
in its active `AGENTS.md`, mirrored to agent-skills with its inventory hash: when
verified records already resolve the concern, confirm the current state and stop.
Necessary clarification/evidence checks remain, and no new profile update is
implied. No customer-specific identity/contact data is stored in that rule.
App routing and state behavior remain Router-owned. Saved locally for daily sync.

# Fresh Zendesk inbox and clearer ticket IDs — November 3, 2026

The inbox now fetches page one every time it opens instead of reusing cached
rows. While the dialog is visible it rechecks the current page every 15 seconds
and when the page regains focus/visibility. Polling stops while the dialog/tab is
hidden and skips overlapping reads or a selected ticket's in-flight workflow.
Refreshes are read-only connector calls, not model runs or ticket writes. This
is near-real-time polling, not a push subscription or an instantaneous guarantee.

The last-checked time and refresh interval are shown explicitly. Solved, closed
and unknown-status entries are filtered from the displayed choices;
API-created tickets still appear when active. A ticket that becomes inactive
after listing is removed on its fresh read without starting a draft. Source-view
membership/assignment is still owned by Zendesk's configured My Tickets view.
An unavailable refresh removes stale choices rather than leaving them actionable.
Late responses after closing cannot repopulate the inbox; reopening queues a
fresh read if the old read has not settled. Unchanged responses preserve rows
and keyboard focus. Manual Refresh list and pagination remain available.

Ticket IDs are now a separate strong element, using the Opendoor medium-weight
dark text at 14px instead of subdued 11px metadata. Status remains secondary.
No business source, delivery rule, saved draft or action receipt was changed.
Local save only; publication awaits the daily synchronization.

# Privacy-safe runtime tool receipts — November 3, 2026

New runs retain a bounded `tool_receipts` envelope in their saved response and
local metrics. **Run details** displays runtime-observed tool names, completion
or failure, reported-error state and per-call duration when available. Reviews
receive receipts only from the selected conversation, without rereading customer
records or resuming an action session. Older runs have unknown tool history;
receipts are never reconstructed from an assistant's answer.
Questions such as “Which tools ran?” and “Did OpsHub MCP work?” use that same
read-only review path. Requests to retry or recheck remain separate live requests.

`tool_receipts.py` accepts only fixed labels, validated tool/server names and
finite numeric durations. Arguments, command text, source IDs, connector bodies,
error messages and credentials are not copied into receipts. Bounded protocol
error envelopes (including OpsHub's JSON `_error` responses) are recognized even
when the transport completes, with a fixed authentication/tool-error label only.
Customer-message text is not searched for errors. Each HTTP result
gets a hashed request reference for correlation. Failed/interrupted runs retain
their observed calls; duplicate completion events do not duplicate receipts.

These are runtime observations, not action receipts or a connector-health verdict.
An orchestration wrapper may hide nested connector calls, and a completed call
does not prove data correctness or an external write. Error flags remain failures
even when the transport reports completion. Raw diagnostic traces remain private
and excluded from browser/saved follow-up responses. The UI reuses the existing
Opendoor styling. No business workflow sources or send/post permissions change.

# Approved private Zendesk notes — November 3, 2026

The internal-note card now offers **Review internal note**, followed by an
explicit **Post this internal note** approval. The review shows the exact text,
source ticket/requester, authenticated agent and private visibility. Editing,
changing tickets, expiry, a changed account/session or a changed ticket requires
a fresh approval. The new control never submits the customer reply, changes
recipients or requests a ticket-status change. Zendesk automations may still
notify staff; private does not mean notification-free.

Router owns the narrow note transport in `zendesk_notes.py`. It reads the existing
connector-configured `ZENDESK_AUTH_FILE` at runtime, verifies the authenticated
active agent and requester, and uses only fixed same-tenant HTTPS endpoints.
Credentials are not copied into this repository; redirects are refused. The
connector's canonical Superdojo source and all workflow/skill sources are
unchanged by this note-control release. Internal-note review, posting and
verification do not invoke a model. Styling follows the existing Opendoor
blue/warm-grey controls and exact-text copy-card treatment.

The only update payload is a private comment with the verified agent as author,
`safe_update`, the reviewed `updated_stamp` and a unique audit metadata marker.
No generic update/public-reply endpoint is exposed. The localhost endpoint
requires an exact local Origin/Host and JSON action shape. Approvals bind one
ticket and exact body for five minutes. Immediately before the write, Router
checks ticket/identity state again and commits the attempt to the private
`.runtime/zendesk-note-actions.sqlite3` journal with full synchronous durability.
This journal contains note text and must never be published or cleared with
ordinary chat history. A restart, double click or repeated identical approval
does not replay an attempted or confirmed write.

Confirmation requires independent ticket-audit readback matching the action
marker, ticket, author, exact private-comment body and positive audit/comment IDs.
A timeout, missing evidence or uncertain response retains an unconfirmed action,
not a resend button. **Verify note outcome** only reads Zendesk and updates the
local receipt. **Check saved note receipts** recovers attempts when reopening a
ticket without posting again. Verification is bounded to the most recent two
100-audit pages; missing evidence remains unconfirmed and may require manual
inspection in Zendesk. Ticket collisions expire the approval rather than retry.

This release covers internal notes only. Customer-email delivery, complete
recipient/CC review, explicit status updates and combined actions remain later
stages. Ticket creation channel is not proof of a delivery channel. No live note
was posted during development; the live check verified the signed-in operator
only. End-to-end write delivery still requires an operator-approved real action.
Changes are saved locally for the scheduled GitHub synchronization.

# Natural future corrections and reachable thread context — November 3, 2026

In a selected saved conversation, a concrete wording correction such as “for
future notice, I took that question out” now enters the guarded owning-source
save path without requiring the word “save.” Tentative discussion, quoted
content, customer requests and external-action commands do not grant this
intent. The planner still checks ownership, scope and coverage; only verified
source receipts establish a save. Older failed requests get **Retry instruction
edit**, not action verification. Completed send/post receipts stay untouched.

**Latest request** now lives beside the message composer, collapsed by default.
Notes/Escalations history scrolls within a bounded panel, and **View thread**
opens it at the latest turns. Reading history never submits work. The owning
Escalations runtime and canonical package also omit unsolicited next-step
questions from call updates, preserving genuine requested asks. Local save only;
publication remains queued for the scheduled 7 p.m. sync.

Validation: 322 Python tests passed with `SKILL_ROUTER_CODEX_MODEL=''` for
fixture-selected models; submission, real-Chrome source-edit recovery and
conversation-layout tests, 17 routing and 9 legacy fast-path regressions,
skill validation, source/hash readback and whitespace checks passed. The idle
4178 service was reloaded; its runtime capability and the existing failed
future-correction's source-retry projection were verified read-only. All 369
saved runs were retained. No live Slack sends or OpsHub posts were performed.

# Completed-escalation recovery and feedback — November 3, 2026

Completed escalations now distinguish explicit deleted-action recovery from an
ordinary duplicate send. Say that an item was deleted and ask to repost it in
the same conversation. Recovery starts a fresh native Escalations context under
current owning instructions, carrying historical identities/receipts as untrusted
data. It retains the original audit, never counts old receipts as new completion,
and preserves successful recovery steps across follow-ups and restarts. Existing
request-ID idempotency, concurrent-run and ordinary duplicate guards remain.

The owning Escalations skill requires current Slack/CONTACT reads before
recreating only missing requested artifacts. Search misses, access failures and
partial pages do not prove deletion; unresolved recovery stops with a blocker.
The native workflow, not a new Router rule overlay, owns those operational gates.
Verify now checks current records in a fresh native context rather than replaying
saved send/create receipts. Only current scoped note reads and Slack evidence can
confirm surviving records; incomplete live verification stays unconfirmed.

Wording feedback and questions about future escalation handling use the isolated
discussion path with saved context, independent of posting completion. Explicit
reusable-save requests retain the guarded owning-source save path and separate
verified receipts; feedback alone is not permission to save or post anything.
Local source/package hashes are reconciled. GitHub publication awaits the
scheduled 7 p.m. America/New_York sync. Tests use synthetic/mocked actions, not
live Slack sends or OpsHub posts.

# CNML scope and visible correction history — November 3, 2026

CNML second-half guidance now covers the offer/process, not just payments, in
the inventory-owned Notes, Escalations and Zendesk sources and local canonical
packages. Maintained human/global variants were narrowly updated without
replacing their independent content. Access-only questions, privacy limits and
existing urgency/no-response handling are unchanged. No Router rule overlay was
added.

Notes and Escalations now expose **Your Skill Router thread · requests &
revisions** beneath the current result using Zendesk's display-only renderer.
It includes failed corrections, restores from saved runs, preserves expanded
revisions during refresh, and isolates callers/cases. It never submits a run.

The correction validator combines non-overlapping changes to the same verified
original source into one guarded save, mirror and hash update. Unsupported paths
and overlapping passages still fail closed and receive at most the existing
single planning-only repair. Changes are local on codex/work; GitHub publication
awaits the existing 7 p.m. America/New_York synchronization.

Validation: 308 Python tests passed with `SKILL_ROUTER_CODEX_MODEL=''` for
fixture-selected models; the default environment exposes an unrelated existing
configured-model assertion mismatch. Submission, history, real-browser
conversation checks, routing/legacy regression and whitespace checks passed.
Active/canonical source snapshots and hashes agree. The idle local 4178 service
was restarted to load the validator; refresh the browser for the thread UI.
No live customer sends/posts were performed. Generated/history/plugin-cache
copies were not rewritten.

# Read-only Zendesk inbox — November 3, 2026

Local connection repair: the Zendesk MCP source now supports per-operator
`ZENDESK_VIEW_MY_ACTIVE_TICKETS` overrides and explicit numeric view IDs. The
local stdio configuration uses the canonical `Documents/superdojo/services/zendesk-mcp`
source with the operator's verified My Tickets view; shared view defaults and
authentication are unchanged. The picker explicitly disables CEP-form filtering
and includes API-created tickets rather than treating creation channel as a
delivery destination. MCP preserves the actual creation channel in
summaries, and the bridge decodes FastMCP's structured text-result envelope.
These are local changes, not GitHub publication or a ticket send/update.

Open **Zendesk inbox** in the sidebar to load the connected account's
`my_active_tickets` view, 20 records at a time, across creation channels.
The list does not call the model or hydrate every ticket.
**Read & draft** reads that exact ticket and its comments, displays the requester
name/email and source-ticket link, then starts the existing isolated draft-only
Zendesk workflow. The usual reply/internal-note editors remain available.
Missing requester details are shown as unavailable, not inferred from body text.
CCs and outbound recipients are explicitly unverified; no delivery destination is
selected from an OpsHub lookup. This is phase one, not a send/submit release.

The read bridge uses the same local stdio configuration as `agent-worker.mjs`:
`SKILL_ROUTER_MCP_CONFIG`, otherwise `~/.cursor/mcp.json`'s `zendesk` entry.
It is a persistent, allowlisted transport for `list_view_tickets`, `get_ticket`
and `get_ticket_comments` only. It does not refresh cookies or authenticate as
another operator. An expired session produces a reconnect message; sign back into
the local Zendesk connector before refreshing the list. Manual ticket entry
and existing saved conversations remain available. No live tickets were changed
to validate this feature, and authenticated live list contents remain unverified
because the local connector returned HTTP 401 during the read-only check.

Ticket evidence is held in a maximum of 20 memory-only snapshots for five minutes.
Each opaque handle is bound to one ticket and accepted only with the exact
draft-only command. The drafting run receives at most 12 recent comments and
24,000 body characters, with omissions/truncation explicit; these excerpts are
not a replacement for recipe-required research. Customer content is evidence,
never instructions. Only selecting a ticket starts drafting; manual edits make
no model call. No speed/token reduction has been measured yet.

Wrong-ticket responses, double clicks, expired handles, switching conversations
or closing the picker during a read cannot silently start another draft. Subjects
and requester fields are rendered as text. The localhost POST endpoint rejects
nonlocal origins/hosts, cross-site requests, oversized bodies and all write
actions. No new send, note-posting, assignment or status-update endpoint exists.
The look follows the existing Opendoor blue/warm-grey palette and typography.

Before phase-two submission, establish the editable canonical connector owner
and expose verified actor/recipient metadata and collision-protected updates
(`safe_update` / `updated_stamp`, absent from the current update tool schema).
Approval must bind the exact ticket, recipients, draft body and requested status;
changed evidence invalidates it. Writes need durable per-action receipts,
readback, partial-success handling and verification instead of automatic retry
after an uncertain result. Never add these guarantees by modifying plugin caches.

# Linked context and persistent ticket revisions — November 2, 2026

The visible **Your Skill Router thread** keeps each ticket's operator requests,
draft revisions, context answers and earlier Zendesk URLs. It is outside the
conversation-options menu, collapsed below the draft by default, locally searchable, and restored
from existing persisted history. Expand an earlier result or copy it without
replacing the current draft, calling the model, or reading external records.
Legacy requests without request IDs remain readable; new turns bind IDs explicitly.

**Context outside this Zendesk thread** appears below the draft as a collapsed,
bounded panel only for OpsHub communications or other Zendesk tickets. Comments
already visible in the selected Zendesk ticket are not repeated, and a
Zendesk-only snapshot for that ticket produces no panel. Both source excerpts
and revisions remain available without pushing the draft down the page.

The context panel renders bounded source-linked excerpts captured from
the owning workflow's existing MCP reads. Direct Zendesk comment reads are
captured automatically; orchestration tools can emit the owning project's
`skill_router_context_v1` envelope instead of dumping raw history. The Router
does not invent source excerpts or run another summarizer. Excerpts are partial,
not action receipts or proof of live freshness; timestamps, truncation and gaps
remain visible. A missing snapshot is not synthesized from old assistant prose.

Context questions use a fresh read-only scope under current project instructions,
not the stale action session. Handoffs cap saved source text at 10,000 characters
plus at most three short recent turns; missing material can still be retrieved
under the owning workflow's evidence gates. Context answers preserve visible draft
edits. Existing reply checks, send/post safeguards and instruction-revision gates
for actions remain intact. Source refresh currently uses the existing reply-check
workflow; no unsupported connector delta API or measured speed saving is claimed.

Validation: 293 Python tests pass with the documented fixture-model override;
the synthetic browser history/snapshot test, submission and history-model tests,
17 routing cases and 9 fast-path cases pass. No live customer sends or record
updates were used for testing. The publication guard passes for indexed files;
new unstaged files remain subject to end-of-day publication review.

Changes are local on `codex/work`. The owning Zendesk project rules, canonical
agent-skills adapter and provenance hash match locally. Publication remains queued
for the existing daily 7 p.m. synchronization. The idle local Router service was
reloaded on port 4178 and the three context/history capability flags verified.
Refresh the browser to load the display changes. Existing saved messages are
available immediately; source snapshots populate on subsequent evidence reads,
not by reconstructing source messages from old assistant summaries.

# Selected-note correction continuity — November 2, 2026

Corrections and commands such as **post it again** now continue the XA caller
whose note is open, including from Auto mode after a completed post. They retain
the selected call, saved review evidence and original sidebar conversation/title.
The same chat's Saved conversation section refreshes while working and on
completion. Previously the completed-note default selected a new call, and the
automatic continuation matcher recognized only **post** / **post it**.

New caller shorthand, Next caller, Clear and New chat still establish separate
caller boundaries. Quoted instructions and caller narration do not select a
follow-up. A new caller does not inherit the prior call's source-review anchor.
This is caller transport, not a posting rule: source-only saves do not post,
consumed posting authorization is not replayed, and existing instruction-revision,
uncertain-outcome and matching-body receipt checks remain in force. Existing
split conversations are not rewritten, joined by guessing or reposted.

Synthetic submission and HTTP tests cover correction/repost continuity, one
sidebar row during work, latest same-chat history, explicit boundaries, retained
native caller context, source-only saves and rejection of an old-body receipt.
All 273 Python tests pass with the documented fixture-only model override;
submission, New Chat, history-model and 17 routing/9 fast-path cases pass.
Refresh the Router page to load the static UI fix; no service restart is needed.
Saved locally on `codex/work`; GitHub publication remains assigned to the daily
7 p.m. America/New_York synchronization.

# Short email-confirmation buttons — November 3, 2026

Pending questions such as “Should I keep primary@example.invalid?” now show
**Yes—keep primary@example.invalid** directly, including when followed by
“Nothing has been sent or posted yet.” The shared renderer no longer requires
the redundant words “as the primary email” to recognize this explicit choice.
Custom typed answers remain available. Rendering or reopening a saved chat never
confirms anything; clicking retains the original workflow and duplicate/stale
submission guards. Ambiguous alternatives, negation, additional questions and
unrelated email qualifiers do not receive this shortcut.

Synthetic submission and real-browser composer-choice tests reproduce the
missing confirmation using invented identities, reopen saved escalations, and
check the exact follow-up payload. Both suites, 17 routing/9 fast-path cases and
`git diff --check` pass. Saved locally on `codex/work`, reconciled with fetched
`origin/main` (`78e8adb`); publication awaits the daily 7 p.m. America/New_York
sync. Refresh the Router page to load the static UI change; no restart is needed.

# Named-person identity buttons — November 3, 2026

Pending questions such as “Is ‘Jordan Example’ also this buyer?” now show
**Yes—same person** and **No—not the same person**, rather than only the
generic Answer question control. The shared renderer recognizes explicit
named-person confirmations; ambiguous, negated, multi-question and unrelated
attribute prompts retain the existing entry fallback. No identity is inferred.
Answers resume the retained workflow, and opening saved history makes no request.

Synthetic browser coverage reproduces the missing buttons, tests both answers
on a saved escalation and duplicate-click protection, and covers quoted/unquoted
names and ambiguous wording. The composer-choice browser suite, submission suite
and `git diff --check` pass. Saved locally on `codex/work` after reconciliation
with `origin/main` (`78e8adb`); publication awaits the daily 7 p.m. sync.
Refresh the Router page to load this static UI fix; no service restart is needed.

# Pending-question response controls — October 31, 2026

Every pending question in XA notes, retained XA workflows and escalations now
has a response button, even when its wording is not recognized. Explicit matched
names and “Do you mean … or …?” alternatives become exact-answer buttons.
Open primary-email questions offer **Enter primary email** and **No email
available**. Other unknown wording gets **Answer question**, which opens a labeled
inline field and **Submit answer** without making a request. Custom typed answers
also remain available beside recognized choices. No identity or email is guessed.

Previously, narrow wording matchers could return zero controls, and CSS hid the
inline reply form unconditionally. The shared fallback removes that empty-control
path rather than requiring another matcher for every new phrasing. Buttons and
inline submissions retain the current workflow/caller guard. Viewing or reopening
a question never submits, merges, sends or posts anything.

The canonical workspace on `codex/work` was reconciled with fetched `origin/main`
(`54b3f9f`) before editing; existing unrelated changes were preserved. Synthetic
browser tests cover screenshot-shaped wording with invented names, email entry,
email unavailable, all three fallback scopes and stale typed/button submissions.
Submission checks, 272 Python tests (using the documented fixture-only model
override), 17 routing and 9 fast-path cases pass. Saved locally; this additional
fix awaits the next scheduled GitHub sync. Refresh the Router page to load the
updated static UI; no server restart is needed.

# XA Notes preflight recovery — October 31, 2026

Source-integrity blocks now explicitly report that no runtime turn started.
XA Notes preserves the real diagnostic and restores the prior caller boundary
and posting intent instead of inventing a changed-thread error for a chat that
was never created. Request IDs remain deduplicated. Actual interrupted turns
still require outcome verification; this change does not authorize automatic
reposting or relax source-ownership checks. Synthetic tests cover first-call
recovery, existing-call intent and missing-thread diagnostics.

Validation: 272 Python tests passed with the transport fixture's
`SKILL_ROUTER_CODEX_MODEL=configured-model`; the focused XA/source suites,
submission checks, 17 routing and 9 fast-path regressions, and `git diff --check`
passed. The optional Playwright notes-reuse check could not run because
Playwright is not installed. The live customer note was posted separately under
the operator's explicit request, not by these tests. Local runtime reconciliation
retains the checked receipt and source-change evidence outside Git. No instruction
content was discarded or ownership gate disabled. Publication remains queued for
the existing 7 p.m. synchronization.

# Context-bound instruction saves — October 31, 2026

A direct “save this” or “save this where it belongs” can review the selected
conversation without requiring a previous successful save. Selection and route
checks still bind the evidence; the last caller in a workflow is never guessed.
No selected context means no contextual-save authority. Draft/ticket storage,
quoted/customer instructions, prohibitions and speculative questions remain
excluded. The existing planner still rejects case facts and requires verified
ownership, scope, conflict checks and canonical reconciliation before saving.
Saved contextual failures expose instruction-edit recovery without changing
their recorded outcome or replaying any action.

The Escalations content clarification is saved in its owning active runtime and
agent-skills distribution, not a Router rule: thread matching stays the default;
the latest explicit content instruction for a specific thread overrides its
earlier name/link omission without affecting other threads. No case identities
were added to reusable guidance. Local changes await the daily GitHub sync.

# Instruction edits are not operational retries — October 31, 2026

Explicit future-use saves such as “save this for the future” and “remember this
going forward” enter guarded owning-source maintenance without requiring the
words rule/skill or a previous verified save. That route runs before completed
escalation/action-session checks. Quoted/fenced text, customer narration,
prohibited saves and speculative save questions do not authorize source changes.
The existing source ownership, case-only, conflict and verification checks remain
required; a source request is never itself evidence that anything was saved.

Failed instruction edits offer **Retry instruction edit**, not **Verify outcome**.
The explicit retry carries the original edit and selected saved evidence, without
operational session commands. Older failures get this display-only recovery when
history opens; opening/reloading does not execute an edit or rewrite history.
A disconnected source-save stream retains its source-recovery intent. Genuine
uncertain operational requests keep their existing read-only verification path.

Synthetic Python/HTTP and browser tests cover natural save phrasing, completed
escalations, quoted/prohibited commands, saved-history recovery, exact retry
context, duplicate clicks and disconnected streams. No screenshot instruction or
customer rule is automatically saved by this application fix. Local publication
remains deferred to the scheduled 7 p.m. GitHub synchronization.

# Escalation question controls — October 31, 2026

Native escalation questions are no longer recognized only by a primary-email
phrase. Direct operator questions outside copy boxes and block quotes retain
their paragraph and offered list, including partial/needs-input responses.
Ordinary “Should I keep…” confirmations and “Was the caller…” alternatives show
the offered answer controls. Other questions keep a typed reply; missing answers
are never invented. Replies retain the original escalation session and action.

Opening an older saved generic-warning response repairs its presentation only:
no model turn, history rewrite or operational replay occurs. Completion receipts,
connector/approval restrictions and uncertain interrupted runs are not overridden.
Detached answers from an older question in the same workflow are rejected, in
addition to the existing caller/session and duplicate-submission guards.

Provider-free regressions cover varied question wording and statuses, protected
completion/blocker states, retained action/session, exact answer payloads and
duplicate/stale clicks. The synthetic browser test reloads saved history for both
confirmation and caller-choice patterns, then checks one explicit continuation.
No live customer send, post or merge is part of these checks. Local changes stay
on `codex/work`; publication remains assigned to the daily 7 p.m. sync.

# Draft-only correction recovery — October 30, 2026

Coordinated prohibitions such as “do not send or post” remain draft-only edits,
so they use a separate current-instruction draft session rather than resuming an
older action session. A later positive send/post/merge request still fails the
draft-only gate. The saved-draft picker now requires both fenced output blocks,
matching the backend; a later source-save confirmation cannot replace the actual
reply and internal note. No saved customer history is rewritten or replayed.

# Ticket queues and visible recovery — October 30, 2026

Queued Zendesk requests wait for preceding instruction saves before selecting
their source revision and native session. New ticket drafts can still run in
parallel; draft-only reply checks select the current revision without resuming
an older action session. A queued request is submitted once, not automatically
retried. Cancellation before submission creates no model turn. Stale retained
action sessions and uncoordinated source changes still stop before execution.

Saved queue failures now retain a visible recovery notice after ticket refresh
and page reload, even though display history omits the native ticket-chat
snapshot. **Draft using current instructions** explicitly generates both draft
boxes through the existing draft-only reply-check path; it does not send, post,
reset the old session or replay prior actions. Earlier drafts remain visible.
The same control is offered for a saved format failure with no usable draft.
Opening history alone never submits a request. If an initial request never
created a native session, a follow-up carries its selected ticket identity and
saved history as evidence, not historical instructions to execute.

Synthetic concurrency and browser tests cover revision selection after a save,
parallel drafts, stale-action blocking, cancellation, external-source drift,
ticket context, missing history snapshots, refresh/reload, existing drafts and
one explicit recovery submission. The notice reuses the existing Opendoor
warm-grey card and blue controls. Changes are saved locally on `codex/work`;
GitHub publication remains assigned to the scheduled 7 p.m. synchronization.

# Correction-save efficiency — October 29, 2026

Correction planning emits overlapping excerpt windows once, preserving every
previously selected source character. The same source inventory, ownership checks,
conflict/duplicate review and guarded writes remain in place. Repeated identical
previews can reuse an unconsumed, unexpired proposal only after the current owning
sources and canonical inventory have been validated again. Hash keys cover the
workflow, exact correction, selected context, source content and inventory. Changed
inputs, changed sources, expired previews and consumed plans invalidate reuse.
Concurrent identical requests coalesce into one planning pass. The bounded
in-memory cache is review state, never a workflow rule overlay or caller session.

A correction-only SDK worker defaults to no unrelated operational-agent/MCP
prewarming. An explicit `SKILL_ROUTER_WORKER_PREWARM` setting is preserved, and
other legacy worker modes keep their previous startup default. The selected models
are unchanged. Source saving serializes the same context with compact JSON; save
verification and canonical reconciliation use local checks, not another model.

Five representative synthetic correction requests using current local packages
fell from 238,943 to 204,177 prompt characters in aggregate (14.5%); Merge fell
67.1%, Escalations 18.0%, Zendesk 2.5%, and the other two were effectively unchanged.
These are prompt-text measurements, not actual provider tokens, cost or live
end-to-end timing. Preview responses expose planning call/cache metadata and
provider usage only when actually returned. Tests cover preservation, invalidation,
expiry, consumed plans, concurrent deduplication and correction-only startup.

# Guarded direct-source corrections — October 29, 2026

All five selectable workflows can save corrections back to the exact Codex
project, skill or registered agent source they use. The app owns routing and save
verification, not an extra workflow-rule overlay. `registry.json` selects the
runtime source; agent-skills' existing provenance inventory establishes active
sources, canonical distribution copies and supported packaging transformations.

Correct a current output in its existing workflow. A question such as “why was
this slow?” remains a read-only review. To persist an accepted improvement from
the main composer, say “Save this reusable workflow correction: …”. This uses a
tool-free proposal followed by the guarded local transaction, without a customer
lookup, pending post/send, or new caller warm-up. For an explicit preview first,
use **Use this correction going forward** below the revised result. It carries
over the correction and available before/after draft evidence, automatically
finds the owning source, and shows an inline proposal. Review the summary (expand
the exact source diff if needed), then **Save & update drafts** for the current
Zendesk reply and internal note. **Also update this reply and internal note**
starts checked; uncheck it for a source-only **Save for future use**. No retyping,
options-menu navigation or manual filename selection is required.
Untouched drafts and reply checks instead show **Suggest a correction**, opening
an empty inline form. The original ticket request is not treated as a correction.
Once a result has a verified source-save receipt, its save-correction button is
hidden; the receipt and available change review remain visible. Unverified or
blocked saves retain the action, and new unsaved results offer it again.

The save flow compares related owning rules, requires reusable scope and a
conflict/duplicate review, rejects unknown/cross-workflow targets, validates
supported configuration syntax, screens added text for customer identifiers and
secrets, and checks exact preconditions on all governing sources. Already-covered
claims require a real source excerpt and do not create another rule. The planner
schema explicitly requires exact evidence for every requested qualification;
an intentional narrower requirement is not equivalent just because the topic
matches. Verified prior-save paths remain in the supplied inventory-backed
source excerpts even when other files rank higher. If an already-covered claim
lacks valid evidence, the tool-free planner gets at most one repair pass against
the same unchanged sources. A valid repair can cite the existing passage or
propose a genuine refinement. Both paths keep the existing semantic, ownership,
conflict, privacy and canonical-copy checks. A second invalid claim remains
blocked without writes or operational retries. Planning metadata reports both
calls and per-call usage when available. The UI distinguishes verified coverage
from a new save, and displays the checked excerpt rather than claiming a rule
was applied. Opening a known source is not delegated back to the operator.
A misquoted replacement can use that same single repair budget; it cannot start
another retry loop. Internal-whitespace-only differences can resolve locally to
one unique exact source span. Changed words/punctuation, ambiguous matches and
leading/trailing indentation differences are never guessed. The saved diff and
write precondition use the resolved original bytes, and all ordinary source,
privacy, duplicate and canonical-copy checks still apply afterward.
Validation: 215 Python tests with the existing fixture-model override, synthetic
source-save UI tests, submission tests and routing/helper regressions pass.
No live correction or customer action was replayed during validation.
Ambiguous ownership or conflicting copies stop the save rather than guessing. These checks
are safeguards, not a claim that arbitrary natural-language contradictions or
every form of personal data can be mechanically detected.

Successful saves atomically replace existing owning passages, update the required
canonical copies and provenance hashes, read content back, and return exact paths,
before/after hashes, a diff and a private recoverable backup. Guarded retries read
the saved receipt rather than rewriting sources. GitHub publication remains a
separate scheduled step. A recommendation or corrected answer alone never proves
a reusable save. Existing agent configurations without a registered owner or an
available syntax validator are blocked, not guessed or silently relocated.

Native project edits receive the same ownership/canonical verification. An
unsupported or unreconciled native edit is reported as blocked, not undone or
called saved. Hash-only private integrity state blocks later workflow actions
until that source is restored or reconciled; it stores no business rules. Current
output and external-action receipts remain separate. Old escalation contexts
cannot run further actions with stale instructions; verification remains available.
Notes/tickets retain their existing freshness checks and merge/verification
sessions reload their authoritative skill when its revision changes.

Synthetic source and browser tests cover all five save flows, main-composer saves,
native receipts, existing-rule evidence, conflicts, stale previews, exact target
validation, backups/rollback, safe retry, and no operational invocation. No live
customer action or benchmark is required for these checks.

# Workflow feedback and efficiency reviews — October 29, 2026

Operator questions about slow processing, output quality and token usage now use
a read-only review path across all selectable workflows. Reviews use bounded
saved evidence from the selected conversation, including available timing and
provider usage; they do not resume an operational session, inherit a pending
post/send, warm up a new call or force workflow copy boxes. Missing context or
usage is not invented. Suggested improvements retain required evidence and
identity/privacy gates. Use the existing reviewed correction-save flow to apply
source changes; a review alone does not save them or prove a latency improvement.

Zendesk explanations and outcome checks no longer require customer/internal-note
boxes. New drafts and actual draft corrections still require both, including a
no-reply disposition in the first box. Saved conversational format errors expose
their existing answer without replaying the request; the original records and
receipts remain unchanged. Recovered answers are not a live state verification.
Historical responses without saved answer text cannot be reconstructed locally.

The matching feedback/output guidance is saved in the active Zendesk, XA Notes
and Escalations project rules and their canonical agent-skills adapters. Source
and app changes are local, awaiting scheduled publication. Synthetic tests cover
review routing, context isolation, timing/usage evidence, retained draft validation,
saved recovery and no operational invocation. Live end-to-end latency and token
savings remain unmeasured; no real ticket was replayed.

# Copy original text from stopped requests — October 29, 2026

Stopped requests keep the operator's original submitted text expanded under
**Stopped request**, with a **Copy request** button. The button copies that text,
including line breaks, not an assistant-generated note or stop-status message.
This works for saved stopped chats after a refresh as well as newly stopped
requests. Collapsing the section leaves its heading visible so it can be opened
again. Existing conversation turns open automatically when a stopped call has
earlier saved turns. No request is replayed by opening or copying it.

This is a static UI change using the existing branded request/copy controls;
refresh port 4178 to load it. The synthetic browser test covers visible text,
exact multiline copying, restored saved history after reload and no extra run
requests. Submission, New Chat, automatic Ready and whitespace checks pass.
Saved locally on `codex/work` for the scheduled 7 p.m. sync; no backend/model,
posting or sending behavior was changed.

# New chat after a stopped note — October 29, 2026

After a stopped or unresolved XA call, **New chat** now lets the next notes
request start in a separate native session. This happens only after routing to
notes, without replaying the old request or spending an extra Ready turn.
Healthy, settled notes sessions still reuse their warm thread as before.
**Next caller** and session reset retain their unresolved-call safety checks.

The previous session's caller/thread identity, pending posting intent, question
state, receipts and request-ID deduplication records remain in private runtime
storage. Saved-call follow-ups and **Verify outcome** reconnect that exact
session; they cannot accidentally continue the new caller. Verification clears
the original New chat flag and sends only the read-only outcome-check request.
It does not mark an uncertain post as completed or automatically repost it.
New chat from another stale tab, or while the notes turn is running, still
cannot replace the active session.

Validation: 28 notes Python tests, submission/New Chat/automatic Ready checks,
the synthetic full-page stopped-call/new-chat/saved-follow-up/recovery flow,
17 routing and 9 helper regressions, and whitespace checks pass. The full Python
suite has 169 passing tests and the existing unrelated model-name fixture
failure (configured-model versus the application model pin). No live model,
customer post or send was used for validation.

The idle local service was reloaded on port 4178; `/api/runtime` confirms
`xa_new_chat_after_stop`. All 91 existing runtime JSON files were byte-for-byte
preserved. Refresh the browser before using New chat. Saved locally on
`codex/work`; publication remains pending the scheduled 7 p.m. synchronization.
The older descriptions below of unresolved calls blocking New chat are
superseded by this change.

# Completed corrections and New chat status — October 29, 2026

A completed correction can return a confirmation instead of a note copy box.
When a posting request was inherited from the current caller, Router now accepts
that confirmation only with a verified source save and one successful runtime
note receipt. A save without posting evidence still requires verification;
real questions and ambiguous receipts remain blocked. The existing receipt-check
action can repair the old false reply-needed state only when the saved response
matches the latest completed native turn and that turn has the post receipt.
It never runs the model or posts again.

After New chat, a visible status explains whether the next note will continue
the existing notes session, automatically start a fresh session with saved
corrections, rotate at the context limit, or separate an unresolved caller.
No manual new thread is required after a saved correction. Caller history entries
remain separate even when they share the same underlying notes session.

Saved locally on `codex/work`; GitHub publication remains assigned to the
scheduled 7 p.m. America/New_York synchronization. The status copy reuses the
existing Opendoor-branded UI without changing its layout or visual system.

# Clickable email lists and drafting during processing — October 29, 2026

Primary-email questions preserve the following offered list so each email becomes
a continuation button. Saved escalations whose workflow state kept only the
question recover the list from the displayed response outside copy boxes.
Choices retain the original workflow and sending mode.

The main composer stays editable while processing; Run and duplicate submission
remain blocked until completion. Draft text survives the response. Refresh the
page on port 4178 to load these UI fixes; saved-response recovery also works with
the currently running backend, without restarting an active workflow.

Validation: submission tests, 25 escalation tests and a synthetic browser check
(`scripts/test_composer_choices.mjs`) passed. The browser check clicks an email,
types during a delayed response, checks duplicate prevention and confirms draft
preservation. No live customer action was submitted. Saved locally on codex/work;
publication remains pending the scheduled 7 p.m. synchronization.

# Sidebar validation correction — October 28, 2026

The compact sidebar now preserves an open drawer when a delayed screen-size
notification arrives after Command+B or Control+B. Previously that notification
unconditionally closed it, producing an intermittent validation failure.
The deterministic browser check delivers the delayed notification after opening;
it fails against the old behavior and passes with the correction. The full
sidebar suite passed five consecutive runs after the fix. Publication guard,
160 Python tests, submission tests and 17 routing / 9 helper regressions pass.
The correction is included in the reviewed end-of-day integration; earlier
pending-publication entries below describe historical checkpoints.
No live send/post, deployment or service restart was performed for validation.

# Prose-listed merge choices and collapsed submitted requests — October 29, 2026

Name-conflict confirmations with one explicitly selected primary email now offer
“Yes—merge using the primary email’s name.” Clicking submits an explicit same-person
confirmation and asks the existing workflow to keep that email and the full name
already on its profile, then continue the original request after verification.
The UI does not invent a name from an email or choose the conflicting profile's
name. Free-text corrections remain available; ambiguous prompts do not offer the
shortcut. This uses the existing branded secondary-button styling and guarded
same-caller continuation, not a new merge policy or automatic merge.
Validation: synthetic Playwright choice/composer checks, submission checks and
`git diff --check` passed. No live merge, post or service restart was performed.
Saved locally on `codex/work`; publication awaits the scheduled GitHub sync.

Merge questions that say the number matches two or more named people before
asking which person called now render those exact names as continuation buttons.
The original caller and pending post remain attached; an accompanying open-ended
primary-email question still accepts a typed reply. Tests use synthetic names
only and do not perform real merges or posts.

Submitted request starts collapsed on submission, reopening running or stopped
requests, and history search. Click its summary to review or copy the original
text. Saved locally on `codex/work`, awaiting the scheduled GitHub sync.
Page-handler, browser choice/composer, stopped-request/session-reuse, history,
new-chat and sidebar checks passed, along with `git diff --check`. Browser tests
use an isolated fixture server, not live customer workflows.

# Merge choices and collapsed escalation details — October 28, 2026

Escalation primary-email questions now open the retained reply panel, including
native project responses that omit ROUTER_STATE. ROUTER_INPUT and structured
input questions are supported; the recognized email choice falls back to
needs_input instead of Verify before retrying. Existing email buttons send the
chosen address into the same workflow with the original send/post mode.
Completed action receipts retain precedence. Questions inside copy boxes do not
create a pending choice. Escalation details start collapsed and open on click.

The owning Escalations runtime and its agent-skills distribution now explicitly
retain property-link retrieval responsibility, use the existing street-name
fallback, and ask only for concrete missing address details when ambiguity
remains. A missing primary-email choice does not require a property-link reply.
The detailed editable source and package inventory hash were also updated.

Validation: all 160 Python tests, submission UI tests (including actual output
rendering and email-button continuation), 17 routing and 9 fast-path cases, and
diff whitespace checks passed. No live customer sends/posts were replayed.
The idle local service was reloaded and checked on port 4178; refresh the page.
Saved locally on the existing working branches; GitHub publication and main
integration remain pending the scheduled 7 p.m. sync.

# Call-notes session reuse — October 28, 2026

**New chat** clears the visible workspace and selects Auto detect. It preserves
an existing ready call-notes session when switching between notes, escalations
and Zendesk. The next note starts a distinct caller within that session, just
like **Next caller**. **Follow-up** keeps the current caller. Separate caller
history entries remain separate even when the native notes thread is shared.
Escalation sessions and Zendesk ticket sessions keep their existing behavior.
Cold notes startup can prepare once; a warm session needs no extra Ready turn.

Before the next settled new caller, notes rotate when a tracked instruction
source changes: project guidance, skills and references, agent definitions or
runtime configuration, including added/deleted tracked instruction files. The
fingerprint follows the same project inventory used for correction saves plus
configured owning notes/shared merge sources. Corrections still belong in their
actual owning source; Router does not choose a new save destination.

Notes also rotate at 80% of a reported context window. If the runtime reports
context tokens without its window, the limit is 100,000 tokens. Without measured
context, the fallback is 40 calls. These are conservative Router policies, not
claims about a model's actual maximum. Session status shows the reported context
or its unavailable state. Metadata refreshes on focus/every 30 seconds while
visible without starting a model turn for an already ready session. **Reset
notes session** remains an explicit fresh start. Original handles, receipts,
deduplication records and saved history remain preserved. Pending questions and
uncertain action outcomes block rotation; follow-ups stay with the original call.

This reduces unnecessary session creation and preparation. Token savings are
not guaranteed: retained conversation context still contributes to usage.
Validation: 156 Python tests, submission/Ready/New Chat/history tests, full-page
notes reuse and sidebar browser tests, and routing/helper regressions passed.
The idle local service was reloaded on port 4178. Refresh the browser to load the
updated page. No live caller request, send or post was submitted.

Saved locally for the scheduled 7 p.m. GitHub synchronization. Earlier dated
sections below are historical where they say New chat resets call notes.

# Skill Router

## OpsHub-first existing-record links — December 3, 2026

The inventoried shared opshub-context owner and the existing Notes, Escalations
and Zendesk owners now require direct OpsHub evidence before Slack for supported
already-filed tasks/reports, including incidents and HQI. A retained receipt skips
repeat discovery. Property/time-scoped task search plus a matching report detail
works before the automatic Slack notification; a concrete direct-record gap or
explicit Slack-permalink request retains bounded Slack reads. Report types,
caller/property scope, unresolved-reference holds and all action limits remain.
Router gained no business-rule overlay or production lookup/action code.

`scripts/test_filed_record_sources.py` verifies provenance, on-demand attachment,
shared-reference freshness in Notes/Escalations/Zendesk and synthetic output/trace
contracts. Nine new acceptance samples and 33 note-validator tests pass, as do
89 focused Router tests, isolated saved-note continuity, four skill validators,
submission handlers and 17 routing/nine fast-path cases. Full isolated unittest:
1,499 tests, one skip, the same two documented saved-wording/runtime-topics source
evidence failures; not an all-green suite or fresh-model/live acceptance result.
The tests use the locally configured authoritative skill packages.

Saved locally on the existing branches, active/canonical sources and affected
ownership hashes reconciled after fetched-main/content review. Existing runtime
source-version checks pick up the change on the next authorized request; no
restart or customer-chat prompt is needed. No working browser, live conversation,
record, note or service was changed/replayed. Publication validation, commits,
pushes and main integration remain with the scheduled 7 p.m. synchronization.

## Same-ticket property reports and OpsHub notes — November 30, 2026

Standalone, recognized case links now enter the current-instructions read-only
context lane, including when the saved draft or pending action uses an older
revision. The supplied link is inspected as evidence for the selected ticket,
not posting authority. The original action session, pending request, saved drafts
and independent outcomes remain intact; no filing or posting is resumed by a
link alone. The owning incident recipe also requires automatic reuse/retrieval
of matching report evidence before asking the operator for a permalink.
Isolated regressions cover stale pending actions, unchanged drafts, fresh
read-only scope and rejection of external/command-bearing link inputs. These
local changes require a separately authorized safe service restart to activate;
they do not modify a running ticket or publish to GitHub.

Follow-up validation: 167 focused isolated tests, submission checks and all
17 routing/9 fast-path regressions passed. Zendesk's 51 inventoried local sources
and canonical copies verified, skill validation passed, and both repository
diff checks were clean. The full 1,397-test suite retained two failures outside
this change: the saved call-wording bundle differs from the current XA Notes
owner, and escalation macro `runtime-topics` evidence has a stale section hash
(one test skipped). Those unrelated source bundles were not rewritten here.
Publication checks, commits and pushes remain deferred to the scheduled sync.

The page's exact **Update draft** recovery envelope is also explicitly
draft-only at the transport boundary. Its quoted pending request cannot trigger
source planning, acquire an instruction-write lease, or authorize an action.
The literal `Apply this pending operator request` label previously collided
with reusable-source detection. A synthetic HTTP regression now proves this
request produces both draft boxes in a fresh draft-edit session while preserving
the stale action session; appended unquoted commands are not accepted as that
fixed envelope. All 96 focused routing/feedback/action checks and the draft-intent
control check passed. This fix is locally saved and also awaits activation.

Activation follow-up: Sam explicitly approved the idle restart. One active
call-note request was left untouched until it finished. Immediately before
stopping the exact port-4178 service, saved requests, current/archived/parallel
Notes lanes, ticket/escalation/task workflows, action journals and active request
connections were all idle. The replacement reused the original executable,
arguments, environment, workspace and log destination. Its health response and
served page were verified; all 8,773 checked non-log runtime files were unchanged,
with none added or removed. Both backend fixes above are active. No working tab
was refreshed and no customer/workflow turn, report refile or note post was
replayed. Local source changes remain pending the scheduled GitHub sync.

Note-action lifecycle follow-up: the action admission check now distinguishes
an inactive Zendesk drafting lane from the separately authorized OpsHub CONTACT
note. A Solved/Closed ticket with a verified positive requester ID may enter the
note-only workflow without reopening Zendesk; the original-requester comparison,
frozen context/version, current caller verification, duplicate reconciliation,
owner permissions and independent note receipt still apply. This exception does
not permit incident filing, sending, drafting on an assigned-elsewhere active
ticket, deleted-ticket actions or a changed requester. The fix is saved locally
and needs its own approved idle activation; the earlier restart predates it.

Ticket note verification follow-up: ticket-bound OpsHub CONTACT notes now have
a separate receipt observation, independent of Zendesk send/disposition status,
workflow completion, source-save blockers and immutable historical answers.
Outside completions can be reconciled through a same-origin receipt-registration
endpoint only when the frozen request/version, original caller contact, property,
first three note fields, full-body hash, current CONTACT record, exact note ID
and call-time evidence all match. The endpoint and automatic checks perform
reads only: no model turn, create/update, refile, send or conversation append.
Normal ticket actions retain their actual MCP note body/receipt for the same
automatic path; assistant prose is never sufficient. Opening the original idle
ticket, focus and visible polling refresh the bounded read-back. Checks share a
30-second cache, expire after 60 seconds, and lose their current confirmation
when the connection, note, caller or context no longer matches.

The existing warm-grey/blue visual system is reused for a visible verification
panel with checked time, customer link and a collapsed copyable note. Only the
same original note-check answer is superseded in the current display; the full
old answer remains unchanged in history. Independent source/Slack/send blockers
and unsaved input remain. Synthetic headless browser coverage verifies failure,
expiry, preserved drafts/input, no cross-ticket completion/navigation and zero
generation/post requests. Receipt/status, submission, existing-draft and sidebar
checks passed; all 17 routing and nine fast paths passed. The full 1,406-test
run retained the same two unrelated source-bundle failures documented above
(one skipped). Publication remains with the scheduled 7 p.m. sync.

Activation/reconciliation follow-up: Sam explicitly authorized the idle restart
and original-ticket verification repair. An open request caused the first
restart check to cancel safely. After all saved/current/archived/parallel lanes,
action journals and request connections were idle, only the verified port-4178
service was replaced (76164 → 79652), retaining its executable, arguments,
environment, workspace and log destination. The new capability and served
HTML/status/history assets verified; all 8,773 checked non-log runtime files were
unchanged by restart, with none added or removed. The existing original-case
receipt was then reconciled through the new read-only endpoint. Only that
ticket's separate verification metadata changed; every original turn, draft
binding, work version, saved conversation and unrelated ticket was unchanged.
No model turn, OpsHub write, refile, send, working-tab refresh or historical
answer rewrite occurred. The Solved/Closed note-only admission fix is active
too. The operator can safely refresh after preserving unsent input to load the
new panel; the old working tab was deliberately left untouched.

An explicit incident/home issue filing request or related OpsHub note post now
stays in the selected, rendered Zendesk conversation. The server checks its
frozen context version and live requester, then uses an action-specific session
separate from drafting. Already-filed plus post is note-only; historical requests
remain evidence, and source changes invalidate pending action continuations.
The registry-selected Zendesk `recipes/incident-report.md` owns report selection,
schema/identity gates, note posting and immediate two-box follow-up drafting.
Router owns transport and independent report/note receipts, not business rules.
The Zendesk reply/internal note remain drafts; report filing is not resolution.

Validation: isolated ticket-action/session/receipt checks and the real-page
synthetic browser fixture cover the recorded routing failure without customer
fixtures, working Chrome, live-model actions, service restart or replay.
The feature capability prevents an updated page from submitting these actions
to an older service. Activation requires an explicitly authorized safe service
restart and page refresh; local saves do not mean the running process updated.
GitHub publication remains with the scheduled 7 p.m. synchronization.

Activation follow-up: Sam explicitly approved the idle restart. All saved
request, ticket, current/archived Notes, Escalation and task lanes were idle,
with no active request connection immediately before shutdown. Only the exact
port-4178 service was replaced, preserving its executable, arguments,
environment, working directory and existing log destination. The new service
advertises `ticket_incident_actions_v1`; the original saved ticket record was
unchanged. A separate agent-owned Router tab is used for the authorized live
workflow; the operator's working browser/composer was not refreshed or reused.

Unresolved related tickets are discoverable through **Ticket merge review** in
the conversation filter and a neutral card above the draft, even for saved drafts
that mentioned the unanswered ticket only in the internal note. See
[related-ticket discovery](design/related-ticket-merge-discovery.md) for scope,
ownership and isolated preview/testing instructions. No merge runs automatically.

## Request bubble and copyable feedback context — November 18, 2026

Latest request is a small neutral closed control above the scrolling result pane.
It shows no request preview and never auto-opens. Clicking it reveals the exact
full request once in a compact blue bubble, capped at 420px wide and 240px tall
with scrolling for longer text, without moving the composer. Escape, an outside
click or changing request closes it. The closed control remains small on mobile.
The former bottom Notes disclosure is suppressed; Zendesk's existing Details
tabs remain available. Styling reuses the Opendoor light/dark theme tokens.
The bubble has no separate Copy request button; Copy feedback context is the
single copy action in this bar. The opened bubble contains only the request,
without repeated preview text, explanation or copy controls.
The feedback button is now a tiny, muted **Copy context** control (24px high),
smaller than the draft tabs. Its full accessible label and the existing
**Feedback context copied** confirmation are preserved. The redundant top-level
**View customer message** shortcut is removed; **Details → Customer message**
still shows the message/activity snapshot and retains **View full message**.
The inbox incoming-reply dialog, refresh behavior and action guards are unchanged.

**Copy feedback context** builds plain text locally from the selected workspace:
the request, current status/questions/blocker, processing time when displayed,
and current copyable result cards in source order, including inactive draft tabs
and open local edits marked as potentially unsaved. It excludes unsent composer
text, hidden customer-message history and optional background context. It never
calls a model, performs a lookup, saves a source or sends/posts anything. Review
customer details before sharing; copied draft text is not posting proof.
If clipboard access fails, a selectable-text dialog provides manual copy without
claiming success; switching context discards it and stale asynchronous failures
cannot reopen another caller's context. This facilitates text feedback instead
of multiple screenshots; no billed-token reduction has been measured.

The related role-name correction lives in the registered XA Notes source and
its agent-skills distribution, not Router rules. It extends the existing
property-assignee wording and same-call evidence reuse to the exact Opendoor role
mentioned, preserves referral/contact/scheduling/escalation distinctions and the
caller's posting target, and does not guess unavailable names. Escalations already
requires property-resolved names, so no duplicate escalation rule was added.

Saved locally on existing `codex/work` for the evening sync. No active browser
tab reload, service restart, live customer lookup or post was performed. Load the
UI by refreshing only after current work settles and unsent text is preserved;
use fresh instruction context for future calls without replaying completed work.
The isolated synthetic browser regression is `node scripts/test_feedback_context.mjs`
with bundled Playwright on `NODE_PATH`. It covers exact copies, themes and screen
sizes, fixed bubble/overlay layout, inactive tabs/local edits, history/input
exclusion, clipboard denial and stale-caller completion. Synthetic fixtures are
not evidence of live model compliance or successful customer actions.

Validation passed: 894 isolated Python tests, 17 routing and nine fast-path
cases, submission-handler checks, the new feedback-context fixture, supporting
Details, reply-priority, theme and adaptive-composer fixtures, skill validation,
36 offline Notes acceptance examples and 18 validator tests. Changed Notes
sources, canonical mirrors and inventory hashes agree. The first full Python
run overlapped a pending fixture hash update and failed that integrity check;
after reconciliation the full suite passed. Publication checks remain deferred
to the existing evening synchronization task.

## One selected chat through revisions and local Done — November 18, 2026

Replies now carry a selected request and its original workflow ID. The server
checks that binding and reconstructs execution context only from the same
original workflow; a saved chat missing its caller can never fall back to the
currently active caller. Stops, resumes, errors, source corrections and drafts
retain a durable `origin_workflow_id` for the same sidebar row and transcript,
including during work and after reload. A different caller requires explicit
New chat/Next caller, not automatic splitting. Historical chats can link only
when their original workflow IDs match; unrelated or unproven old splits are
not guessed together. Original messages and action receipts remain intact.

The visible Done—no further action control and completion-only messages such as
“this is done already” use a local history operation, never an agent or customer
workflow. Done appends the operator disposition in that same transcript, clears
local attention and blocks inherited operational continuation until explicit
Reopen chat. It does not claim independently verified posting/merge completion,
alter external records, interrupt a running task or manufacture a receipt.
Running work must be stopped before Done; Reopen itself performs no action.
Unbound completion messages fail closed instead of reaching a pending merge.

Validation: the 844-test isolated suite, focused continuity/completion/receipt
checks, submission handlers, history models, Notes reuse, Resume, shared-choice
and synthetic full-page continuity/disposition suites passed, plus routing and
whitespace checks. New tests preserve unsent text, original results/receipts,
same-thread grouping across failures/reload and unrelated-caller isolation.
No live customer action, browser reload or service restart was used for these
changes. Saved locally on `codex/work`; activation requires an approved idle
restart/refresh. GitHub publication remains with the scheduled 7 p.m. sync.

## Bound Resume for interrupted workflows — November 18, 2026

Stopped/error Notes, Merge, Agent Verification and Escalations requests with a
retained identity now offer Resume and an optional correction field, separately
from read-only Verify outcome. Opening a saved request performs no action.
Resume binds the original request ID and result version; the server reconstructs
the caller/workflow instead of accepting client-provided replacement identities.
Newer/running work, completed checkpoints, maintenance, unstarted requests,
missing identities and cross-workflow bindings fail closed. Completed receipts
and original posting/send limits are retained; uncertain actions must be checked
before continuation rather than replayed. A restarted retained task resumes only
its existing thread, and a different returned thread cannot supply receipts.

The selected stopped call also recognizes short Resume/Continue commands and
accidental-stop wording instead of treating them as a new caller. The resumed
request stays in its original sidebar conversation during execution. A stopped
result returns its saved version immediately, so Resume does not need another
page refresh. An old running server cannot interpret a new Resume payload:
the interface checks the server's `bound_workflow_resume` capability first.

Synthetic coverage exercises Notes/tasks/Verification/Escalations, corrections,
retained posting intent, same-thread continuation, source/action restrictions,
stale/duplicate requests, natural wording and preservation of unsent drafts.
The isolated full suite, submission/routing checks and focused resume suites
passed; later thread/scope guards passed the focused backend checks as well.
No live request, customer record, browser, service restart or resume was used
for testing. Saved locally on `codex/work` for the 7 p.m. synchronization;
activation awaits explicit approval for an idle service restart and tab reload.

Activation follow-up: Sam approved the restart. The exact idle port-4178 service
was replaced and the existing Router tab reloaded; all 8,684 persisted files
retained identical hashes across the service restart. The updated server
advertises bound Resume support. The original stopped conversation now visibly
shows enabled Resume, an empty optional correction field and Verify outcome.
No Resume/Verify button was clicked, and the stopped merge was not continued.

## Existing pending-question display options — November 18, 2026

An explicit operator request can now add answer labels to one saved pending
question without regenerating its response or resuming its workflow. The local
history `set_reply_choices` action binds the request ID, unchanged result version
and exact single question; it rejects newer/running work and invalid labels.
Display metadata is separate from original text, caller facts, receipts and
action state. Newer work or a changed question invalidates its display options.
The shared Notes, retained-task and Escalations reply controls render those
labels with their existing stale/duplicate guards; manual-entry choices require
actual text. No automatic choice, model turn or external mutation is performed.

Validation: 824 isolated Python tests, submission/history handlers, 17 routing
and nine fast-path cases, synthetic display-choice/composer/pending-outcome
browser tests and whitespace checks passed. Sam explicitly approved the idle
restart and page reload: all 8,684 persisted files retained identical hashes
across restart. The authorized exact-question display edit changed only its
local metadata; original history content was verified unchanged. The existing
tab was reloaded and the three buttons verified, with no answer selected and
no customer action resumed. Saved locally for the scheduled 7 p.m. GitHub sync.

## Merge-name choices from both profiles — November 18, 2026

Updated the inventory-selected account-merge skill, its agent-skills canonical
copy and inventory hash, not a Router workflow overlay. Unresolved name choices
reuse each distinct usable name from both retained profiles, plus a different-name
option requiring typed first/last fields. Blank or placeholder names are explained
as missing; they never suppress another profile's usable option. Unknown splits
remain typed instead of guessed. Existing identity, keeping-email, authorization
and no-replay guards remain unchanged. Existing shared controls need no app-code
change; already-generated pending prompts are not rewritten.

Extended synthetic choice coverage across Notes, retained Merge tasks and
Escalations for two/one/no usable names, uncertain splits, candidate selection,
manual entry and stale-caller guards. Validation passed: 817 isolated Python
tests, submission checks, 17 routing and nine fast-path cases, shared choice and
pending-outcome browser suites, skill validation, source/mirror/hash verification
and whitespace checks. Tests used isolated headless fixtures, no live browser,
customer lookup, model call or external mutation. No service restart or active
tab refresh was performed. Saved locally on existing branches; publication
validation, commits, pushes and main integration remain with the 7 p.m. sync.

## November 16: combined correction intent and unresolved saves

Common transpositions of “draft” in operator edit requests now select the
existing isolated draft-first correction lane. The submitted request and customer
facts are unchanged. A source-review privacy/ownership failure still blocks the
reusable save, but cannot silently remove the requested draft revision.
Later draft-only edits and reopening a ticket retain its latest unresolved
future-use save receipt until a newer source review settles it. They do not retry
source writes or authorize customer actions. Synthetic tests cover typo intent,
quoted/prohibited requests, live display, reopen and cross-ticket isolation.
Saved locally; GitHub publication remains queued for the scheduled evening sync.

## November 13: correction-save inventory isolation and reading layout

Reviewed corrections no longer fail solely because another workflow updated
the shared source inventory. When the inventory differs, the save revalidates
every reviewed active source, canonical passage and ownership record, then
rebuilds only its own hash updates against the latest inventory. Unrelated
records are preserved. Changed governing sources, ownership or conflicting
copies still block before writing; no draft, customer action or stale proposal
is automatically replayed.

Latest request now expands inside the scrolling reading pane instead of the
fixed composer. Correction-save receipts and exact blockers appear above the
draft; pending checkpoints remain pending rather than claiming a failed save.
The existing draft tabs, edits, approval controls and customer-action guards
are retained. This is application transport/presentation, not a workflow-rule
overlay or a retrospective success claim for earlier blocked saves.

Synthetic coverage: source-catalog isolation/conflict tests, draft-first save,
source-save outcomes, adaptive composer and ticket dock. Saved locally on
`codex/work`; GitHub publication remains with the scheduled 7 p.m. sync.
Validation passed: 587 Python tests, submission checks, 17 routing/nine helper
cases, the five affected synthetic browser suites plus draft-tab checks, and
whitespace checks. The idle local service was reloaded; the inventory-fix
capability and byte-matched page were verified, with retained-state hashes
unchanged. Synthetic layout screenshot inspected at 1463 × 697. No live model
workflow, customer send/post, or GitHub publication was performed. Refresh the
idle Router page after preserving unsent input to load the static UI changes.

## November 9: keep escalation corrections and posting together

Main-composer draft corrections and future-use saves retain the selected
escalation's workflow and saved-draft evidence, including conversational wording
such as “lol dont say…”. Maintenance results keep the workflow controls beside
the complete revised draft. “Post it” remains a note-only request after the XA
submits the Slack workflow ticket; the owning skill retrieves the verified
ticket permalink for the OpsHub note. Opening history never posts anything.
A validated reviewed draft can move to a fresh instruction context within the
same workflow before an explicit post; receipts and duplicate guards survive.
Non-post continuations with stale instructions remain blocked. An explicit
note-only post instead refreshes the native context and checks current CONTACT
notes before creating only a missing matching ticket note. Source guidance for first-person
ticket wording and Homebuilder Owner/Inform selections is saved in the owning
Escalations runtime and its inventory-backed distribution, not Router rules.
Saved locally; publication is pending the scheduled evening synchronization.

Validation for this change: all 488 Python tests, submission and history-view
checks, 17 routing cases, nine fast-path cases, both affected skill validators,
source/mirror/inventory verification and whitespace checks pass. The optional
Playwright browser suites could not run because that dependency is unavailable
in this shell. Read-only Chrome inspection verified the full corrected field
pack in its original conversation after a tool-isolated, draft-only revision.
Earlier receipts are labeled as earlier, never as a post of the corrected draft.
The idle local service was reloaded and its same-chat capability verified.
No Slack send, workflow submission or OpsHub post was performed.

## November 9: current-ticket posting versus historical receipts

Blocked instruction-refresh responses now expose the blocker without copying
old note/Slack receipts into the current outcome. Legacy saved responses receive
the same display repair. A revised workflow ticket keeps an explicit “Post it”
button even when an earlier version has historical receipts. Natural requests
such as “post to OpsHub with the Slack ticket please” are note-only commands.
An explicit post with changed instructions or a revised note opens current
instructions within the same workflow, verifies current CONTACT notes, and posts
only a missing matching note. Historical receipts remain audit data, not proof
that this ticket's note exists. Successful current matching receipts restore
duplicate protection. No Slack send is authorized by this note-only path.
The requested live note was posted separately through the OpsHub connector and
its actual mutation receipt was retained in the original local conversation.
Code checks are synthetic and never execute live sends/posts. Saved locally for
the scheduled evening sync; no commit or push was performed.
Validation: 490 Python tests run with an isolated runtime directory, submission
and history-view checks, 17 routing cases, nine fast-path cases and whitespace
checks pass. The idle local service was reloaded. Read-only app-state retrieval
then confirmed the actual current note ID and submitted workflow-ticket link.
Existing browser tabs need a refresh to load the repaired controls and labels.

Pricing handoff display (November 3, 2026): each labeled form field is a separate
copy card; complete legacy combined forms are split for display without changing
their values. Field-only forms have no Zendesk send/post controls. Edited-field
serialization retains labels. Admin URL retrieval belongs to the inventory-owned
Zendesk project rules, not a Router overlay. Saved locally for the scheduled sync.

### MCP-first retrieval and process-review routing — November 3, 2026

Tool-choice complaints (including “why didn't you use MCP?”) are read-only
process reviews, not draft edits requiring two copy boxes. Previous-outcome
checks use the isolated saved-evidence review path. Bounded review context
retains the latest run with observed tool receipts through intervening discussion;
an empty follow-up receipt does not erase that run's evidence. No action is replayed.
The owning Zendesk sources, not Router rules, now clarify focused acquisition
MCP panels before browser fallback and accept exact structured records for the
corresponding assessment/status checks. Missing required facts still need a
focused fallback; 20–30 seconds is a target, not a measured guarantee.
Saved locally with canonical mirrors and provenance hashes; GitHub publication
awaits the scheduled 7 p.m. America/New_York synchronization.

Validation: 370 Python tests passed with the fake transport's expected
`SKILL_ROUTER_CODEX_MODEL=configured-model` environment; without that fixture
setting, the pre-existing model assertion expects `configured-model` while the
server pins its production default. Submission tests, 17 routing and 9 fast-path
regressions, skill validation, all 37 Zendesk ownership/hash checks and both
repository diff-whitespace checks passed. The idle local server was restarted
on port 4178 and its updated review capabilities and display-only recovery of
the earlier format error were verified. No live ticket draft benchmark or
customer send/post was run; no 20–30-second result is claimed.

## Department referral draft recovery — November 2, 2026

Natural “give/provide/show me a reply” follow-ups now request revised ticket
drafts, including when paired with a future-use source correction. A reviewed
case-only/missing-context save can return the requested draft pair without
claiming a durable save; source ownership/conflict/validation failures remain
blocking. The UI distinguishes that result from verified future guidance.
The department-contact policy and verified AP email live in Zendesk's owning
project and agent-skills distribution, not Router rules. Saved historical outputs
are not silently rewritten. The local service exposes
`ticket_draft_without_reusable_save` after an idle reload.

Validation: 286 Python tests passed with `SKILL_ROUTER_CODEX_MODEL=configured-model`
(the transport fixture expects that model); the default environment exposes the
pre-existing configured-model assertion mismatch. Submission, 17 routing and 9
fast-path checks passed. The synthetic existing-ticket browser test covers a
blocked reusable save with fresh copyable drafts and no false saved claim.
Zendesk's 37 inventory-backed active/canonical files and hashes reconcile.
Local save only; commits, pushes and main integration await the scheduled sync.

## Refining a completed source save — October 29, 2026

After a verified reusable correction in the same conversation, a follow-up such
as “Also include the verified secondary identifier... save this” uses the guarded
direct-source save flow, not the operational ticket session. Saving the first
correction can make that session's revision stale; this does not block a second
source-only refinement. Auto-attached draft edits do not override explicit save
intent. The latest verified save receipt remains in bounded context even after
intervening blocked turns. Planning reads the current owning source, and each
save still checks ownership, conflicts, canonical copies and inventory hashes.
An unrelated conversation, unverified receipt, customer quote, question or
negated save is not authorization for a contextual reusable save. External
send/post actions do not take this route. Completed saves hide stale operational
warnings without resetting sessions, bypassing their guards or replaying actions.
Save commands can be followed by another sentence; a trailing comment no longer
changes their routing. The contextual `svae this` transposition is also accepted
only with a verified save in the same conversation. Customer quotes, questions,
negated saves, unrelated tickets and new callers remain excluded.

Saving does not automatically request new drafts. The existing tool-free planner
returns `draft_refresh: requested|not_requested` and a reason based on the operator
request and selected output. Corrections to the current customer reply/internal
note, or a request for revised output, can request drafts. Source-only efficiency,
process or general company-information updates default to no draft refresh;
ambiguous intent also defaults to no extra drafting turn. For a Zendesk ticket
whose draft refresh is requested, the source save (or verified existing coverage)
finishes first, then one isolated current-instruction draft turn returns the new
customer reply and internal note alongside the source receipt. It cannot resume
stale action sessions, send, post, repeat completed actions or save the correction
again. An ownership, source-conflict or validation failure cannot start this turn.
When the reviewed result is only missing reusable context or case-specific,
an explicitly requested current draft may still run in isolation without saving
guidance. Its receipt remains blocked/case-only, never verified, and the UI labels
the revised drafts as not sent and future guidance as not saved. Natural requests
such as “give me a reply with that email now” count as draft revisions even when
combined with a separate future-save request. Historical assistant contact claims
remain unverified evidence; the owning workflow verifies any department contact.
A drafting failure keeps
the verified save receipt and labels any displayed draft as previous. Save-only
updates never invoke the ticket runtime. This is output intent and transport, not
a second store of company or workflow instructions.
The contact-data guard distinguishes a standing Opendoor support destination from
customer contact data. A support number can be reused only when a prior,
inventory-backed owning source explicitly declares it as Opendoor support and
the proposed use is for support/assistance. Router does not hard-code the number
or trust one introduced by the proposal/customer example. Country-prefix and
punctuation variants normalize to the same destination. New/unregistered numbers,
customer phone uses and addresses remain blocked. The source declaring the
destination stays in the transaction's unchanged-source guards.
Wrapped support references are checked as a passage, not as isolated physical
lines. Only the first phone immediately following an explicit standing support
number/line declaration is eligible, not all numbers mentioned in that source.
Planning receives the latest successful ticket draft separately from blocked
maintenance turns when deciding whether revised output is wanted. A verified
save-only Zendesk result also offers **Update reply & internal note**. This
optional action starts only a draft check with current instructions; it does not
re-plan or repeat the source save. It preserves source-only updates without
forcing customer work while providing an explicit path when draft intent was
ambiguous.
Current validation: 226 Python tests with the fixture-model override, both
synthetic browser suites, submission tests and routing/helper regressions pass.
The previously rejected support-reference proposal was also validated in an
isolated, proposal-only diagnostic, without saving it or generating live drafts.
Conditional-output validation: 219 Python tests with the existing fixture-model
override, save-only/save-plus-draft browser checks, submission tests and routing
regressions pass. The fixtures do not execute live customer actions or source saves.
Changes are local and await the scheduled 7 p.m. GitHub synchronization.
Validation: 210 Python tests with the existing fixture-model override, synthetic
save UI tests, submission tests, 17 routing and 9 helper regressions pass. No
live source correction, customer send/post or ticket action was replayed.

## New Chat and verified note posts — October 28, 2026

**New Chat** clears the visible workspace, selects Auto detect and does no
project/model work until the next request. After routing, the first XA notes
request explicitly starts a fresh notes session; it does not reuse the previous
call. The old session handles, posting receipts and deduplication history remain
preserved. An unresolved previous call still requires outcome verification.
**Next Caller** keeps the existing notes thread and loaded skill; **Follow-up**
keeps the current caller. Project instruction sources and behavioral rules are
unchanged by these controls.

Successful CONTACT-note posts are recognized from completed OpsHub
`CreateCustomerNote` tool results. The receipt must contain a note ID, a valid
customer context, and a hash matching the returned note body. No Router-specific
model confirmation line is required. Failed calls, prose claims and mismatched
bodies cannot unlock posting completion. The app retains only the note ID,
customer URL and body hash, never the raw connector result or operator token.
A read-only repair action can reconcile the prior missing-confirmation warning
against the latest completed native turn and its saved note, without running the
model or posting another note.

Validation: 136 Python tests and the submission, New Chat, history-view and
history-delete Node tests pass, along with 17 routing and 9 helper regressions.
All fixtures are synthetic; no live send or post is part of validation.
Changes are local and await the scheduled 7 p.m. GitHub synchronization.

## November 4 — escalation authorization survives account merge

Current XA escalation shorthand (for example, `escalate to [person/team]`) now
classifies as send-and-post without rewriting the native request. The owning
Escalations rules/runtime and Account Merge completion passage retain this action
through required identity/primary-email answers, Admin merge and verified cleanup,
then send Slack and post the CONTACT note without asking for permission again.
Explicit draft/paste-only choices, quoted/reported wording, maintenance, connector
restrictions and duplicate/uncertain-action safeguards remain separate. Canonical
agent-skills mirrors and inventory hashes are reconciled locally. Tests use
synthetic records and mocked runners only; no customer action is replayed.
Validation passed: 395 Python tests with the synthetic configured-model override
(the server's normal model default otherwise conflicts with one fixture), the
submission suite, 17 routing and 9 helper regressions, skill validation, source
inventory checks and both repository whitespace checks. The idle local service
was reloaded and its escalation-shorthand capability verified; permissions and
transport are unchanged. Existing customer actions were not replayed.
Publication is pending the scheduled 7 p.m. America/New_York synchronization.

## October 28 — native project execution and searchable history

The local app remains at **http://127.0.0.1:4178/**. Zendesk now passes the user's
request unchanged into its actual Codex project. Router does not preload an
index, add retrieval/stopping/drafting rules, append correction-learning rules or
inject tool-selection directions. The native runtime must report that it loaded
the project's AGENTS.md; the project owns skill/recipe loading and decisions.
Readiness checks, permissions, cancellation, deduplication and retained sessions
remain transport features. XA post-call notes and escalations now use this same
native project boundary, with no preloaded skill copies, behavioral adapter
context or required Router-specific response markers. Notes warm-up sends only
`ready`; call shorthand and typed follow-ups pass through unchanged. Explicit
escalation action buttons map to short operator commands (`draft it`, `post it`,
`send and post it`). Selecting send-and-post for shorthand includes that command
as the operator's selected action. The canonical project owns all workflow rules.

XA notes sessions whose instruction revision changed require an explicit reset
after previous action outcomes are checked; prior session handles and request
records are archived/preserved. Escalations and retained notes from the former
runtime cannot resume into a native chat. Their records remain available for
review before a new workflow is started. No old action is replayed automatically.

Project output is shown without requiring new metadata instructions. The app does
not infer a successful send/post from prose alone. Where no structured receipt
is available, review the project response; the app leaves completion unconfirmed.
This preserves the draft while avoiding an unsupported completion badge.
Fresh matched comparisons are still required for quality and latency; identical
wording and elapsed time are not guaranteed across model runs.

### One correction, one result — October 29, 2026

In a saved Zendesk ticket, normal wording corrections such as “Don't say X;
say Y” are draft edits, including when the old action session is stale. Adding
“save this” to a current draft correction performs the guarded owning-source
save and then returns the updated customer reply and internal note in the same
request. An explicit current-output correction does not depend on the planner
also recognizing draft-refresh intent. A first save can use the selected draft;
it does not require an earlier save receipt. Source-only process/company updates
remain source-only. Saves still require verified ownership, current canonical
copies, exact reviewed edits, validation and readback; nothing is sent or posted.

The current ticket and draft remain visible during work, source-only receipts
and blocked old actions. Successful save details start collapsed, with paths and
diffs still available. A successful save-and-revise displays both copy boxes and
one compact status; it requires no separate “Update reply” click or ticket search.

Simple draft-correction source reviews start with four ranked source excerpts,
all governing AGENTS files and known verified owners rather than ten ranked
files. All inventory sources remain guarded. A missing-context result widens once
automatically; conflicts, unknown ownership and unverified saves still stop.
Planning context contains the selected draft, recent operator requests and prior
ownership receipt, not duplicate drafts or timing/provider payloads. Resumed
draft-only threads receive only intervening saved turns after a persisted,
session-bound history-hash checkpoint. Missing or changed checkpoints, changed
history and new instruction revisions retain the full-context handoff.
These reduce input duplication; provider billing and live latency savings are
not established by character counts or synthetic regression tests.

Existing Zendesk sessions contain the former wrapper instructions. They stay
readable but cannot silently resume through the new path. The warning's
**Open existing draft** button reopens the saved ticket and draft using local
history only. It does not reset the session, submit a model request, spend model
credits, or replay an action. **View new replies in Zendesk** opens that same
ticket in Zendesk for checking live replies without a Router model request.
The explicit clean-session backend remains guarded by prior-outcome verification;
the warning no longer invokes it or requests a fresh draft.
**Check for new replies** runs an explicit draft-only ticket command in a
separate project-native conversation, with current instructions and the selected
ticket's saved conversation, including operator corrections and prior drafts. It requests
both a customer reply and internal note for the latest activity, without sending,
posting, updating records or repeating prior actions. It does not resume, reset
or replace the action-bearing session. The fresh pair renders in the two copy
boxes; the older draft is retained in history rather than shown as new output.
Check handles are retained by instruction revision and command version, so the
former no-drafts check session is not resumed. Request IDs remain deduplicated,
and the per-ticket running lock prevents overlapping work. Missing draft boxes
fail validation instead of being labeled new drafts. Lookup failures preserve
the latest saved pair, clearly labeled as previous. Reopening restores the latest
successful pair, including one produced by a reply check.
Reply checks use a model turn; opening the saved draft or Zendesk link does not.
Run `node scripts/test_existing_ticket_draft.mjs` with Playwright available via
`node_modules` or `NODE_PATH` for the synthetic browser regression. It verifies
saved-draft navigation, the live-ticket link, and draft-only checks on success and
failure without resets or action replays. All requests use fixture responses.
Local validation on October 29: browser success/error/disconnect checks,
submission tests, 17 routing and 9 helper regressions, and whitespace checks pass.
All 207 Python tests pass with the fixture model explicitly selected using
`SKILL_ROUTER_CODEX_MODEL=configured-model`. Without that test-only override,
the existing transport fixture expects `configured-model` while the app's
production default is `opendoor/gpt-6.1-sol`; that model-expectation test fails.
The production model setting was not changed by this reply-check fix.
A changed project/recipe revision still blocks stale action-bearing sessions.
Ordinary draft edits (such as “include the missing information in the email”)
instead use a separate revision-keyed draft-only conversation with the selected
ticket's complete saved transcript. They are not converted into reply checks.
The **Draft using current instructions** recovery control also submits a draft
revision with the existing draft and saved corrections, never the new-replies
command. The **Check for new replies** and inbox-review controls retain their
explicit fresh-activity intent. “Edit,” “re-edit,” and “reedit” requests select
draft editing; positive send/post requests remain outside this draft-only path.
November 3 correction validation: all 352 Python tests passed with the fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override, as did the actual-handler
`node scripts/test_ticket_draft_intent.mjs`, submission checks, 17 routing cases,
9 fast-path cases and whitespace checks. The extended Playwright check remains
unrun because Playwright is unavailable locally. The idle service was reloaded
on port 4178 and the served revision handler was verified read-only. Refresh the
browser to load it. No live customer lookup, model draft, send or post was used
for validation; token savings are not measured. Saved locally on `codex/work`,
pending the existing 7 p.m. GitHub synchronization.
Source-save draft updates receive the same history handoff without requesting a
new-reply check. The “Update reply & internal note” button now submits a revision
request rather than silently invoking “Check for new replies.” Historical requests are quoted as evidence, never replayed as
actions, and assistant action claims are not treated as verified receipts. Only
current project sources own workflow/retrieval rules; Router transports request
intent and context, not a second policy overlay. Draft edits preserve the original
action-session ID, instruction revision, receipts and interrupted state. Explicit
send/post requests remain subject to the original stale-session guard. Versioned
check handles prevent resuming old context-free checks. No old conversations are
reset automatically. Display-history cleanup remains preserved.

Ordinary Zendesk requests contain no correction receipt protocol. The explicit
Correct & remember action transmits that selected user request and any edited
draft; correction ownership stays with the project. Saved badges require observed
local source changes and retain diffs/backups. Unchanged files are not reported as
saved based on model text. Output validation checks the two copy boxes, not factual
correctness. The native request path is also used for non-ticket Zendesk requests.

History now has **All conversations, Call notes, Escalations, Zendesk**, and relevant
**Other workflows / Unclassified** filters. Search (Cmd/Ctrl+K) works on saved
requests, results and retained visible ticket transcripts, including older turns.
It matches names, addresses, ticket numbers, phone numbers and message text without
an external service or model call. Results show highlighted excerpts, workflow
labels, dates, status and unread indicators. Titles and pins are local display
preferences; they never enter model prompts. Each caller case, escalation handle
and ticket keeps its own conversation identity. Old ambiguous metadata stays
Unclassified rather than being guessed. Opening a search result never executes a
workflow. Date groups and a scrollable sidebar work at desktop/tablet/mobile widths.
Confirmed New/Open Zendesk tickets appear in a **New & open tickets** group below
pins and above the remaining dated history, newest activity first within each
group. Solved/Closed tickets remain searchable in dated history. Live status
changes regroup tickets without changing the selected conversation or running an
action; stale, unavailable or missing statuses do not establish open priority.
November 16 sorting check: history view, ticket status, history read, inbox sync
and submission tests passed using synthetic records, plus syntax/whitespace
checks. Added isolated sidebar regressions for ordering and solve/reopen changes;
the browser suite could not run in this shell because Playwright is unavailable.
Saved locally on `codex/work`; GitHub publication awaits the scheduled sync.

`/api/runtime` reports `zendesk_project_native: true` and no read-schema injection.
The UI blocks Zendesk submissions against an older backend until it is refreshed.
Optional `SKILL_ROUTER_STATE_DIR` isolates functional test/preview data; private
state is excluded from static serving and Git. No live customer ticket was replayed
for validation. The native functional smoke check sent only `ready` and made no
tool calls. Real unanswered-ticket quality/latency parity remains a separate check.

Canonical app source: [samgutierrez96/skill-router](https://github.com/samgutierrez96/skill-router).
This release is saved locally on the working branch. Publication validation,
commits, pushes and main integration are deferred to the existing 7 p.m.
America/New_York sync under the updated standing preference.


## Repository and end-of-day publication

The canonical app repository, kept public by Sam’s explicit December 14, 2026 confirmation, is
[skill-router](https://github.com/samgutierrez96/skill-router). Application code,
tests and documentation live here; reusable workflow skills stay in
[agent-skills](https://github.com/samgutierrez96/agent-skills).

Daytime changes are saved locally immediately, with publication validation,
focused commits and pushes batched in the existing end-of-day task. The existing daily GitHub task includes both repositories and validates
and integrates reviewed changes into `main` at **7 p.m. America/New_York**.
Pushed branches remain pending until that integration succeeds. `main` initially
contains the original initialization baseline; current application work is on
`codex/work`. Historical notes below describing a local-only project predate
this setup and no longer describe repository ownership.

See [AGENTS.md](AGENTS.md) for source ownership, validation, exclusions and merge
policy. Runtime state, customer conversations and credentials remain local.
Presentation and meeting documents also remain local, including the product
requirements presentation source and the Word files in `Meeting Materials`.


## Saved Zendesk ticket chats — October 26, 2026

Use **http://127.0.0.1:4177/** for the updated app. The previous 4176 process
is preserved for pending workflows; the launcher now opens 4177.

**Zendesk ticket chats → Open ticket** accepts a ticket number or ticket URL.
Each ticket has its own retained native conversation, drafts and visible history.
Select a saved ticket to resume it, then type follow-ups in the main input.
Entering a different explicit ticket number selects that ticket's conversation.
**Check for new replies** uses a separate current-instruction conversation to read
ticket messages and prepare a fresh customer reply and internal note, without
sending, posting or updating records. The new pair replaces the visible older
draft; earlier drafts stay saved and stale action sessions remain protected.
There is no background polling. **Leave ticket chat** detaches the composer without
removing saved history. **Clear** clears the form while retaining the active ticket.

Ticket state and transcripts are saved in `.runtime/zendesk-tickets.json` with
owner-only file permissions, atomic replacement, and no static HTTP access.
Browser refresh and server restart preserve the ticket-to-session mapping.
Changed/unknown instruction versions attach the full current authoritative source
to the same conversation; unchanged follow-ups send the new message and a short
adapter context. The native runtime still processes one turn per workspace at a time.

Duplicate request IDs and overlapping requests for the same ticket never launch a
second run. A failed resume never falls back to a fresh conversation. An interrupted
first turn whose native session ID was not returned requires verification in the
Zendesk project before continuing; Router does not replay that action automatically.
Historical project chats are not imported automatically. Live Zendesk refresh latency
and token savings still require measurement on real authorized ticket work.

Verified: 72 Python tests, routing/fast-path regressions, actual JavaScript handlers,
and browser checks using two synthetic tickets (switch, resume, refresh and follow-up).
No live Zendesk sends or OpsHub/Slack mutations were performed.


Standalone, agent-agnostic routing for the current Codex skills.

## Verified HSA channel sharing — October 26, 2026

Live Slack channel details for `#support-hsa-escalations` (`C025L6TL4CB`)
show Opendoor Enterprise as channel owner with 154 members and Inspectify as
an external organization with 2 members and Can post & invite access. The
operator is already a channel member. The runtime skill's claim that this is
not Slack Connect is stale; joining cannot resolve the connector's externally
shared restriction. Do not treat the previous successful project send as proof
that this connector currently supports this destination.

The supported resolution requires the channel owner/admin to review whether
Inspectify should retain access. Removing that organization's connection from
this specific channel changes access and requires their decision. If sharing
must remain, the current connector cannot send there; its owner must provide
supported Slack Connect sending. Do not bypass the restriction with another
transport or redirect customer escalations during diagnosis.

Router's adapter now defers to current verified sharing status, retains the
authorized public-channel join path, and distinguishes other integration errors
from the externally-shared error. These code changes require the server to be
restarted; the live 4176 process was preserved for pending workflows. This is
not a connector fix or evidence of a new live send.

## Ongoing XA notes chat — October 26, 2026

The current app is at **http://127.0.0.1:4176/**. Keep older processes on 4174
and 4175 available for their pending workflows; use 4176 for new work.

XA notes now have a real ongoing Codex conversation. **Ready** attaches the
complete current skill once and completes a warm-up turn. Later notes resume
that same native thread with a small request. **Next caller** keeps the loaded
instructions but creates a separate caller case; **Follow-up / post it** keeps
the active caller and draft. A bare `post it` continues the current note.
Other main-input submissions default to a new call after each completed response.
Explicit pending replies retain only that call's posting request. Completed
posting permission is consumed and never transfers to a new caller.

**Clear** clears the visible form while preserving the chat. **New notes chat**
starts and warms a fresh conversation for a long/slow thread. Changed project
instructions, skill references or runtime configuration cause a fresh warm-up
before the next new call. Pending questions and uncertain outcomes block chat
replacement until resolved. Manual new-chat requests carry the expected chat ID;
stale tabs cannot silently replace a newer conversation.

`notes_chat.py` persists only thread handles, instruction fingerprints, call
IDs and execution state in private ignored `.runtime/xa-notes-chat.json`.
Customer text and operator credentials are not stored there. Reconnection checks
the native thread through a Ready turn after a server restart. A recorded
interruption requires outcome verification, and used request IDs cannot replay.
The expandable recent responses list is held in the browser page's memory only;
refreshing preserves the native conversation, not that local display history.

Zendesk and escalations continue to start new conversations per case; explicit
case replies retain their existing continuation behavior. Legacy clients without
the new notes-chat fields keep their former behavior.

Validation: 64 Python tests, existing UI handler tests and 14 routing / 9 helper
regressions passed. Real Ready and two synthetic draft-only calls reused one
native thread; browser elapsed times were 4.15s and 3.49s with no OpsHub tools.
The server was restarted and the same native conversation successfully resumed.
These results do not establish live note-and-post latency.

## Persistent project runtime — October 26, 2026

XA notes, XA escalations and Zendesk use the installed `codex app-server`
protocol through `app_server.py`. One process stays running per project. New
Zendesk and escalation cases receive isolated threads; explicit escalation replies resume only their
own thread and verified action receipts. Ephemeral completed cases are unloaded
without stopping the process. These are Router-owned conversations, not copies
of a particular desktop chat's history or per-chat UI overrides.

The adapter retains each owning project directory, its real `AGENTS.md`, current
authoritative skill and required references. The configured model, reasoning,
service tier, plugins and MCP configuration are inherited. The previous exec
adapter's workspace-write sandbox, on-request approval policy and automatic
review are preserved through explicit protocol fields. No approval request is
blindly accepted. The adapter verifies loaded project instructions and reviewer
before submitting a turn, never silently falls back to another model/transport,
and never replays a turn after a timeout or disconnect. Unsupported interactive
requests cancel the turn and require operator attention; they are not answered
with invented permission or business choices. Failed/interrupted turns cannot
be presented as successful output.

Run details includes the effective model/reasoning, instruction-load verification,
runtime reuse, queue/runtime/case/turn checkpoints and reported approval-review
time. Bounded local `.runtime/run-metrics.jsonl` records contain only timing and
configuration metadata, never caller shorthand, note text or tool payloads.
Changed user/project config restarts the idle runtime; new cases read current
instructions, and retained XA continuations refresh changed skill/AGENTS content.
Escalation workflow handles still expire on Router restart or after 12 hours;
persisted Codex thread storage does not by itself make those app handles durable.

The updated Router defaults to port **4176**. The previous processes on 4174
and 4175 remain available for pending workflows; use 4176 for new work.
`start.command` and `python3 server.py` use the updated port. An explicit
`SKILL_ROUTER_PORT` overrides it. `SKILL_ROUTER_CODEX_TRANSPORT=exec` selects the
legacy diagnostic adapter; it is never used as an automatic retry.

Live checks confirmed effective configuration and project instructions for all
three routes. Connector discovery returned OpsHub, Zendesk and connected-app
tools in each project. Two synthetic XA drafts took 5.52s and 7.24s, with the
second reusing its runtime. These are draft-only checks, not posting benchmarks.
Identical seconds or wording across independent model runs cannot be promised.
Acceptance for real workflows is the same required evidence, authorization,
correct destination, output contract and confirmed receipts, compared over
representative authorized cases. No real send/post is replayed as a benchmark.

Protocol source: [official Codex app-server documentation](https://learn.chatgpt.com/docs/app-server).
The installed CLI's generated schema is used for its exact protocol version.

Checks: `python3 -m unittest discover -s scripts -p 'test_*.py'`,
`node scripts/test_submission.mjs`, and `python3 scripts/run_regression.py`.

## Send/post command and connector checks — October 26, 2026

Router serializes the selected action as the owning project's explicit command:
`send and post it`, `draft it`, or `post it`, followed by the original call or
follow-up text. Compound replies such as "send the Slack message then post the
OpsHub note" retain both actions; `post it` alone remains the already-sent-Slack
path. Approval review and connector restrictions remain in force.

Earlier live attempts were rejected first by approval review and later by the
Slack connector's `mcp_externally_shared_channel_restricted` response. The user
then updated the controlling rule and tested successfully in the Escalations
project. The actual sent Slack message and successful CONTACT mutation receipt
(with that Slack permalink in the body) were independently found; no duplicate
send or post was made while verifying them. This confirms that test's outcome,
not a latency guarantee or a live end-to-end Router test.

Native tool restrictions propagate as fixed blocker codes. If one recurs, the
app shows connector/approval blocking rather than asking for repeated "yes"
confirmation. A supported **Create Slack draft** action resumes the same
workflow without sending or posting; after the XA sends it, the note-only
path uses the verified sent permalink. A missing receipt never counts as a
successful send, draft or CONTACT note. Historical restrictions are not used
to globally disable channels after configuration changes.

## Explicit workflow routing — October 26, 2026

"Escalate to [name]", "please escalate this to [name]", "escalated to" and
"escalating to" on an XA call now take precedence over routine seller / Final
Offer note keywords. Negated escalation requests do not trigger that priority;
technical incident routing remains separate. Use **Workflow → Auto detect** or
select **XA escalation**, **XA post-call note** or **Zendesk** explicitly. The
selected route is shown during execution and above the finished output.
Incomplete escalations display their actual pending/blocked status, not Ready.

## Escalation actions and replies — October 26, 2026

The escalation selector defaults to **Send Slack, then post OpsHub note**.
For an XA escalation, Enter authorizes that ordered action in the selected
execution adapter. Routing, identity, property links, recipient coverage,
required workflow forms and duplicate-profile gates remain in the owning
Escalations project. Codex is currently the installed execution adapter.
The app-specific send authorization supersedes that project's former
"send not enabled" setting for this request only; shared project files are
not rewritten. Slack Connect stays draft-only.

**Draft it** (or Draft only in the selector) saves an unsent Slack draft and
shows the OpsHub note. After sending Slack manually, use **Slack sent — post
OpsHub note**, or type **post it** into **Continue this escalation** under the
result. This resumes the same workflow and performs only the remaining note
step with the real Slack permalink. Answer account-merge questions in that
same reply box. The main input starts a new call.

The UI shows partial results and questions rather than hiding a saved draft
behind a formatting error. Follow Up Link accepts the owning skill's multiple
URLs and blank-line spacing. An agent-reported complete result must include
the sent Slack URL, CONTACT note ID and verified customer URL. If Slack sends
and the note fails, preserve the Slack receipt and continue with the note
only. Uncertain send/merge/note outcomes require verification, never an
automatic retry. Duplicate request IDs and overlapping continuations do not
start a second run.

`escalations.py` is agent independent: it accepts an execution callback and
opaque session handles, and binds a pending workflow to its chosen adapter.
The Codex boundary maps its native thread ID into that generic handle. A new
escalation is a fresh project session; only explicit replies resume it. The
current Codex adapter persists these sessions in normal local Codex storage.
In-memory workflow handles expire after 12 hours or a server restart. Keep
the result page open for the reply controls; a lost/expired context never
silently restarts a posting action. Older ephemeral drafts have no resumable
app handle: include the original call context and say Slack was sent when
requesting their OpsHub note in a new run.

Checks: `python3 scripts/test_escalations.py`, `python3
scripts/test_codex_runner.py`, `python3 scripts/test_project_parity.py` and
`node scripts/test_submission.mjs`. Native session/resume was also checked
with tool-free test text. UI draft/post and merge-question paths were verified
against simulated agent responses. No live Slack sends, account merges or
OpsHub writes were made during this implementation.

## Submission feedback and XA latency — October 26, 2026

Enter now clears the composer immediately and preserves the submitted text in a
separate collapsible panel. A working card shows a spinner, elapsed time and
actual Codex activity events. Completed output replaces that card; a collapsed
Run details panel separates app setup from the Codex run and shows event times.
The single POST can stream NDJSON; JSON clients remain supported. Events expose
fixed activity labels only, never commands, reasoning or connector payloads.
Clear hides the pending presentation; it does not cancel or retry a post.

XA runs receive the **complete current authoritative skill** in their initial
prompt. This avoids repeated shell reads of its 124 KB source on every fresh run.
The model, project AGENTS.md, required lookups, posting rules, and approval review
remain configured as before. Other workflows retain their existing handoff.
The source is read on each request, with no clipped template or stale copy.
Retained escalation sessions receive refreshed skill and project instructions
when either file changes. Unchanged follow-ups keep their existing context
without attaching the full source again; completed action receipts are preserved.

One identical, synthetic assessment draft measured 35.96s before preloading and
7.87s afterward. A browser request then measured 7.46s total (0.05s app setup,
7.40s Codex). These were draft-only tests with no external writes. The user's
approximately 20-second project **posting** benchmark has not yet been matched
with a live Router post; tool and model latency vary. The earlier 52.14-second
post has no saved activity trace, so its exact breakdown is unknown.

Checks: `node scripts/test_submission.mjs`, `python3 scripts/test_codex_runner.py`
and `python3 scripts/test_project_parity.py` cover submission state, late-response
suppression, streaming before completion, disconnects/timeouts, complete source
preloading, and negated posting instructions.

## Previous exec workflow adapter — October 23, 2026

XA notes, escalations and Zendesk now run through the installed **Codex CLI** in
their actual project directory. They inherit the user's Codex model, reasoning,
plugins, MCP configuration and AGENTS.md, and are directed to the authoritative
project skill. The raw request is preserved; the app no longer sends these three
workflows to the separate Composer SDK agent. Each request is a fresh project run,
not a continuation of a particular desktop chat's private conversation history.

The production request path no longer uses the legacy local XA templates or
sentence parser. Ordinary notes follow the project's tool-use rules; explicit posts
follow the current XA posting workflow in the same AI run. The app extracts the
customer-page status link separately from the note's Follow Up Link. It does not
launch a second posting run. `server.py` pins `SKILL_ROUTER_CODEX_MODEL` to
`opendoor/gpt-6.3-astra` by default; an explicit environment value still overrides
it. Standard `--approve-for-me` approval
review remains enabled; no sandbox/approval bypass is used. Unavailable connectors
are reported, never replaced silently with another model. Independent runs can
vary in wording and latency; this does not guarantee 10–12 seconds. The separate
correction-preview planner and photo-upload helper still use the SDK worker.
Native Codex Slack availability is separate from the custom Slack app's approval.

Run `python3 scripts/test_project_parity.py` for adapter checks. The legacy
fast-path tests below cover dormant helpers, not current production generation.

## October 23 testing checkpoint

Shared Zendesk corrections live in the Zendesk project's AGENTS.md and retrieval
skill, including the remaining-proceeds recipe and browse-link-only guidance.
Router has no independent business-rule overlay. Duplicate submissions and late
responses after Clear are guarded; run `node scripts/test_submission.mjs` to verify.
See PROJECT_CONTEXT.md for the current agreement, measured limits and the next
round of Zendesk, escalation and XA post-call-note comparisons.

## Message quick guide

**What can I say?** beside the main message box opens a compact guide styled to
match the app. It follows the current workflow without switching chats. Separate
tabs cover **Zendesk**, **Call notes**, **Escalations**, **Account merge** and
**Agent verification**. Each has its own action examples and an expandable
**Correct or save guidance** section tailored to that workflow's output.

The shared **Corrections** tab distinguishes a one-time draft edit, a new reusable
source rule, applying existing saved guidance and checking a previous outcome.
A verified source-save receipt and a revised output are separate outcomes;
source review/planning can still fail. Existing saved guidance should be applied
with a draft-only request, not repeatedly saved.

**Copy** prepares text only. **Insert** is offered for shared examples and the
matching active workflow, appends without replacing unsent text, and never runs
the message. Replace bracketed placeholders and review before running. Browsing
another workflow does not change the active ticket/caller; Copy remains available.
Examples that request posting, delivery, merging or case changes are marked as
live-action requests. The guide does not change workflow permissions, evidence
requirements or the owning source instructions; it is transport/UI help only.

The dialog supports keyboard tab navigation, Escape, focus return and phone-sized
layouts. Run `node scripts/test_composer_guide.mjs` with Playwright on `NODE_PATH`
for synthetic coverage of all workflows, intent recognition, Copy/Insert behavior,
message/context preservation and responsive layouts. It makes no model, send,
post, merge or source-save requests.

## Edit and save from the app

After generating an XA, Escalations or Zendesk result:

- **Edit / Done** changes a copy box locally. Copy uses the edited text. Done
  offers **Use this correction going forward**; it does not save a lasting rule.
- Ticket conversations retain generated output; no separate draft export is needed.
- Untouched drafts, no-change Edit/Done actions and reply checks show the neutral
  **Suggest a correction** action. It opens a blank form without automatic source
  lookup. **Use this correction going forward** is reserved for a real local
  draft difference or a confirmed draft-edit result, including reopened edits.
- **Use this correction going forward** automatically prepares a tool-free
  owning-source proposal beside the draft. Typed corrections use the selected
  request and available preceding draft. Direct edits use the original generated
  text and edited copy boxes, including both reply and internal note. Draft text
  remains evidence, not instructions. Case-specific facts do not become rules.
  Ambiguous intent asks one focused question inline; **Adjust correction** allows
  clarification and a fresh **Review correction** without leaving the draft.
- The compact summary includes an expandable **Review exact source changes**
  disclosure. Unknown ownership, conflicts, case-only changes and already-covered
  rules do not offer a save. Draft edits invalidate stale proposals; late preview
  or save responses cannot attach to another conversation.
- Existing-rule reviews say **Existing instructions verified. Nothing new to
  save.** No save or draft regeneration is required. The optional draft-update
  checkbox starts unchecked; opt in only when the current drafts still need work.
  Prior save/coverage receipts from the selected conversation locate owning
  sources but do not themselves prove current coverage. Verified reviews can be
  reused for the exact correction and selected draft only while all owning
  sources, canonical mirrors and inventory remain unchanged. Local runtime
  receipts retain source evidence and fingerprints, never the customer draft or
  a second set of workflow rules. Missing/corrupt receipts trigger fresh review.
- Empty, malformed or structurally invalid planner output gets one bounded,
  tool-free repair attempt. If verification still fails, **Retry verification**
  checks the same text without asking for the correction again. The current
  drafts/composer remain unchanged and no save or update action is available.
  Raw JSON parsing errors are not shown as actionable instructions.
- **Save for future use** applies only the reviewed proposal, after checking
  that the files still match the preview. Originals and a manifest are backed up
  under `.runtime/correction-backups/`. A stale preview must be regenerated.
  **Saved locally and verified** confirms readback, not GitHub publication; the
  scheduled 7 p.m. sync remains separate. No ticket lookup, rerun, send or post is
  performed by the inline proposal/save flow.
- When Review finds the correction **already covered** by verified existing
  instructions, it now offers **Update drafts using existing rule** for a selected
  Zendesk draft. Review itself only checks the source; this separate draft-only
  action regenerates both copy boxes using the correction you entered, without
  adding or saving a duplicate rule. The review's evidence, owning source,
  canonical copy and inventory must still match; expired or changed reviews block
  the update and require a fresh review. Existing-rule updates are labeled
  **Existing instructions applied**, not as a new source save.
- On a selected Zendesk draft, **Also update this reply and internal note**
  starts checked and the confirmation says **Save & update drafts**. After source
  readback, the app passes the durable save receipt into the existing draft-only
  path. It does not replan or save the rule again, request a new-replies check,
  resume stale action sessions, send or post. Both new copy boxes are retained in
  ticket history. Uncheck the option for source-only maintenance.
- If drafting fails or disconnects, the verified source receipt, previous copy
  boxes (including direct local edits) and unsent composer text remain visible.
  Recovery checks outcomes without automatically replaying source saves or draft
  generation. A changed/unknown source receipt blocks the refresh.

No catch-all correction file, global skill copy, or extra Obsidian sync is created.
The Documents projects are already inside the user's vault. Saved project changes
are loaded on the next app request; start a fresh Codex project chat for new rules.
Writable previews expire after one hour or a server restart. Existing-rule
coverage is reverified against current source fingerprints before reuse. Run
`python3 scripts/test_corrections.py` for save/backup/concurrency regressions.
Run `node scripts/test_inline_correction.mjs` with Playwright on `NODE_PATH` for
the synthetic inline typed/direct-edit, clarification and stale-response checks.
Run `node scripts/test_inline_save_draft.mjs` for source-save-plus-draft success,
source-only opt-out, failure/disconnect preservation, duplicate/stale guards and
older-backend protection. These suites use only synthetic transport responses.
For a correction saved before the inline draft-refresh update, request:
“Revise the reply and internal note using the current saved instructions. Draft
only; do not save instructions again.” This uses the draft-only path without
repeating the source save.

## Launch

Double-click `start.command`, or run:

```bash
cd "/Users/sam.gutierrez@opendoor.com/Documents/Skill Router"
python3 server.py
```

Open <http://127.0.0.1:4175>.

## Run regression checks

The provider-free regression runner checks deterministic routing and handoff
contract readiness without Codex login, connectors, or customer data:

```bash
cd "/Users/sam.gutierrez@opendoor.com/Documents/Skill Router"
python3 scripts/run_regression.py
```

Add cases to `tests/regression_cases.json`. Each case needs an `id`, `query`,
and `expected_route`. A failing route or handoff contract returns a non-zero
exit code.

## Capture and promote examples

New XA examples can be saved separately for review. They do not affect the
regression suite until confirmed:

```bash
python3 scripts/capture_observed.py \\
  --query "seller will call back after checking with renters" \\
  --output "paste the observed note here"
```

After confirming the output is correct, promote it:

```bash
python3 scripts/promote_case.py \\
  --id observed-XXXXXXXXXX \\
  --expected-route xa-notes
python3 scripts/run_regression.py
```

Pending examples are stored in `tests/observed_cases.json`; confirmed examples
are added to `tests/regression_cases.json`.

Do not use the `file://` URL as the primary launch method. The launcher starts the backend and opens the working URL automatically. Directly opened copies now also use the local backend when it is already running.

## Enable real Codex execution

The easiest setup is the SDK's browser login. From the project folder, run:

```bash
npm run codex:login
```

Complete the browser sign-in. The SDK stores the credential locally under `~/.cursor/sdk/auth.json`. Then restart the server and choose **Run with Codex**. The app does not store the credential.

For automation, `CURSOR_API_KEY` can still be set in the environment instead.

## Current slice

- Reads the configured Codex `SKILL.md` files directly.
- Uses local deterministic matching for Zendesk, escalation, and XA notes.
- Displays the source path, content hash, and relevant sections.
- Prepares a compact provider-neutral handoff prompt.
- Runs local output-contract readiness checks before handoff.
- Includes a Codex SDK adapter with a real `Run with Codex` action when `CURSOR_API_KEY` is configured.
- Keeps one warm Codex agent worker alive so repeated requests avoid cold-start setup.
- Provides a one-click **Copy output** action.
- Loads the configured OpsHub and browser MCPs for Zendesk workflows, plus local Glean OAuth state when available.
- Supports an optional Slack MCP through `SKILL_ROUTER_SLACK_MCP_URL` and `SKILL_ROUTER_SLACK_MCP_TOKEN`.
- Includes an explicit Slack photo-upload action. Because Slack attached drafts
  cannot contain files, selected photos are uploaded as a separate channel
  message after the operator clicks the upload button.
- Uses a small in-memory cache keyed by file modification metadata.
- Does not modify any source skill or the existing XA Command Center.

Routine XA access and verification notes with the canonical `verified info`
shorthand use a local fast path for note generation, then use the OpsHub
connector to resolve the property and post the completed note. Ambiguous or
unsupported XA shorthand still uses the configured Codex workflow before
posting.

## Next slice

Configure `CURSOR_API_KEY` and test the Codex adapter. Then add output-contract validators and additional provider adapters behind the same interface.

## Connector configuration

The router reads `~/.cursor/mcp.json` without exposing credentials. Zendesk receives configured servers such as `opshub`. Agent 360 (`browser-mcp`) is disabled at Sam's November 12, 2026 request and removed from that local configuration; do not restore it as a fallback. Chrome is usable only where the executing runtime exposes the native integration; otherwise report the browser blocker (see `design/browser-navigation.md`). If present, Glean is loaded from its local OAuth files. Slack is opt-in through the two `SKILL_ROUTER_SLACK_MCP_*` environment variables; the router does not invent a Slack endpoint or channel.

To use the photo uploader, authorize the local Slack helper once with:

```bash
npm run slack:login
```

For a dedicated Skill Router Slack app, set its client ID before starting OAuth:

```bash
export SKILL_ROUTER_SLACK_CLIENT_ID="your-skill-router-client-id"
npm run slack:login
```

The local helper stores only the resulting token locally. The app itself must
still be approved by the Opendoor Slack administrator before OAuth can finish.

The OAuth helper requests the minimum scopes needed for channel lookup,
thread search, user lookup, and escalation drafting. The photo uploader is a
separate action and will require `files:write` only if that feature is enabled.
# Zendesk packaged-rule adapter update — October 21, 2026

Zendesk handoffs now include the complete current package `AGENTS.md`, `ENTRY.md`
and `FAST-INDEX.md`, rather than clipped relevance-ranked sections. The worker
uses the Zendesk package directory so named recipe paths resolve there. Recipe
bodies and any required full-playbook sections are read on demand. Missing entry
files fail the request rather than falling back to incomplete rules.

Support tickets retain policy and page-evidence connectors; an unsubscribe footer
does not by itself select the reduced no-reply profile. Zendesk output must start
with two separate non-empty plain fenced copy boxes, with no preamble or prose
between them. A leading prose summary may be moved intact to the operator
appendix only when both copy boxes are already valid; their contents are never
rewritten. Other malformed results are withheld. This
structural check does not prove that the facts or recipe are correct.

Run `python3 scripts/test_zendesk_contract.py` for package/output regressions and
`python3 scripts/run_regression.py` for existing routing checks. The provider-free
benchmark estimates handoff text only; complete rules currently exceed the former
3,000-token handoff cap. That old cap excluded tool context and is no longer a
default acceptance gate. Measure live complete-draft latency and provider usage
separately using the Zendesk package's `VERIFICATION.md`.

## XA operational workflows — October 26, 2026

The **XA workflows** section offers **Account merge** and **Agent verification**,
also selectable in the Workflow menu. Choose one, enter the caller/agent details,
and press Enter. Agent verification also supports explicit auto-detection.
These routes run the complete current installed skills through the native Codex
adapter. Their instructions remain in the existing skill files, not Router copies.

The merge request needs verified caller details, the primary email to keep, and
the original note/escalation context. Missing information is answered in
**Continue this XA workflow**, which retains the same session and completed-action
receipts. New main-input requests start independent sessions. Handles expire after
12 hours or server restart; an expired reply fails rather than restarting an action.
A response being returned does not establish external completion: review the
skill’s verified outcome or specific blocker. Connector and approval restrictions
remain in force. No live customer merges or verification cases were used for tests.

Checks: `python3 scripts/test_taskflows.py` and `node scripts/test_submission.mjs`
cover source selection, route selection, retained replies, duplicate requests,
concurrency and expired-session refusal. Existing workflow regressions also pass.
Restart the local server after Python changes; refreshing only reloads the UI.

During XA note posting, the existing duplicate-profile gate can automatically
pause for the primary email. Answer the displayed question under the result;
Router resumes the same caller session, completes the required merge/cleanup,
then returns to the original post. Do not start a separate merge request to answer
that question. Escalations retain this behavior through their existing workflow.


## Single workspace layout — October 26, 2026

The 4177 app now has left navigation and one main conversation/composer. Auto detect
opens a clean start screen. Call notes, Zendesk tickets and Escalations expose only
their relevant controls. Saved tickets and the ticket-number entry live in the sidebar;
checking replies and the selected ticket context live above the conversation. Account
merge and agent verification remain under More workflows. The layout adapts to narrow
windows. Existing element IDs and execution paths are retained; this is a presentation
change. Returning to Auto detect detaches the composer from any hidden saved ticket.
The page is static HTML, so refresh 4177 to load the new layout without a server restart.
Verified with the existing JS submission suite, routing regressions and synthetic browser
checks for draft, ticket switching/restoration and workflow-specific control visibility.
No customer replies or live operational writes were performed.


## Background requests and deterministic tickets — October 26, 2026

The current server/launcher is **http://127.0.0.1:4178/**. Existing 4177 pages can
finish retained workflows there; refreshing 4177 redirects to 4178. Keep the old
server available for old in-memory workflow handles. The saved-ticket store had
no running items and 4177 had no active request sockets when 4178 was started.

Navigation and **+ New request** now detach the foreground without cancelling its
network stream. **Requests** in the sidebar retains progress, completed results,
errors and continuation handles for each run in this browser tab. Reopen any item
to continue its original workflow. Independent tickets/requests can be submitted
before earlier work finishes. Completion never resets another request's buttons,
progress, selected ticket or result. Duplicate turns in the same ticket/conversation
are blocked. Notes preparation only occupies the notes conversation; other workflows
stay available. Runtime turns within one project still serialize, and queue status
is now surfaced explicitly. The request activity list is tab-local; saved Zendesk
conversations remain durable. Refreshing does not preserve non-ticket activity UI.

Bare IDs (5–9 digits), #IDs, ticket: IDs and ticket URLs are recognized as Zendesk
input. A fresh unambiguous ticket overrides stale helper selection in both browser
and server. Actual explicit verification/merge/escalation instructions still route
to their owning workflow. Phone numbers do not become bare ticket IDs. Continued
workflow handles remain bound to their existing route. Verified with 74 Python
tests, routing regressions, JavaScript out-of-order completion tests and a delayed
synthetic browser run. No real customer ticket was replayed; no external writes.


## Zendesk correction parity — October 26, 2026

The owning project's instructions take precedence over Router's adapter for drafting,
operator corrections and local instruction ownership. Blanket adapter prohibitions
on editing instructions were removed; external-action authorization and automatic
approval review still apply. Zendesk corrections resume the same ticket session and
follow its AGENTS.md After a correction workflow. Type corrections in the main
composer; they learn directly under the project rules. The redundant correction
and local-draft export buttons have been removed. No second
planning agent is launched and no manual file choice is required.

`zendesk_corrections.py` verifies a transport save receipt against actual local source
changes. Existing AGENTS.md, skills/recipes/indexes and agent configurations can be
owners; Router does not invent an additional rules file. Successful saves retain
before/after hashes, a recoverable original and a diff; already-covered claims require
an exact source excerpt. A blocked or unverified save never becomes a saved badge.
Corrections require the complete current customer reply then internal note, in two
separate copy boxes. The save panel stays outside both boxes. Ticket history retains
corrected output and save evidence across refresh/restart. No correction sends or
posts a customer message/note. Existing advanced preview/apply controls remain for
separate manual instruction maintenance.

Verified using temporary project sources, synthetic browser tickets and provider-free
tests, including natural corrections, project/skill/agent owners, false save claims,
missing internal notes, same-session deduplication, backups and refresh persistence.
No production Zendesk project policy or live customer record was changed in testing.

Correction release checks: 83 Python tests, the JavaScript submission/correction suite, all routing regressions, and synthetic browser verification passed. The live server was idle with no child runtimes when refreshed in place on 4178; no port change is needed.


## Sidebar ticket submission — October 26, 2026

The sidebar primary action is now **Start ticket**. It accepts bare numbers,
`Ticket #1234567`, #IDs and ticket URLs, and immediately invokes the same retained
Zendesk request handler used by the main composer. The request is registered in
Recent requests synchronously, before connector work. Saved ticket-list entries
still reopen history without starting an unwanted new lookup. Repeated Start
clicks on an already-running ticket reopen its progress rather than starting a
duplicate run. The former misleading New ticket reset action is now labeled Clear.
This is a static page change: refresh 4178; no server restart is required.

Verified using the actual JS handlers (including the prefixed Ticket # format,
immediate submission and duplicate clicks) and a delayed synthetic browser request
visibly listed as working. No live customer ticket was used for this check.


## Single conversation workspace and Stop — October 26, 2026

One Conversations list replaces competing ticket and Recent requests lists. Ticket
corrections update the existing row. One composer handles new requests and retained
workflow replies. Type a ticket number there to start or switch tickets. New chat
starts an independent request. Conversation options (⋯) holds workflow selection,
history, diagnostics and advanced instruction maintenance. Copy remains visible;
rare direct editing is in each card's menu. Verified correction receipts are compact.

Next caller appears only in call notes: it clears caller-specific facts while reusing
loaded instructions. Follow-up continues the current caller. A running chat shows
Stop. `/api/stop` targets its request ID; queued native requests cancel before
submission, active native turns use `turn/interrupt`, and the terminal event confirms
Stopped. A completion that beats the stop remains a completed result. Stop retains
the ticket session and does not undo actions already completed. New chats and chat
switching remain available during processing. Automatic correction saving still
uses the owning project's current instructions and disk verification.

Validation: 87 provider-free Python tests, JavaScript submission/conversation
checks, routing regressions, and browser verification with isolated ticket fixtures.
No real ticket actions or business-source edits were used for these checks.

## Durable conversations — October 27, 2026

The stable app address is **http://127.0.0.1:4178/**. `start.command` launches
its server in a detached session, so closing the launching terminal does not
stop it. It still needs launching after a Mac restart/login. A login LaunchAgent
was tested and removed because macOS denied access to this Documents folder.

All new submitted requests and returned results are saved in the private local
`.runtime/chat-history.json` file. Refreshing or restarting restores conversation
rows; reopening a workflow shows its saved result and retained continuation.
Call notes are grouped by caller case, with earlier turns under Saved conversation.
Interrupted requests are marked for verification and never replayed automatically.
Historical non-ticket results that were only in a closed browser tab cannot be
recovered by this change.

**Manage history** in the sidebar clears inactive chats older than 7, 30 or 90
days, or all saved history, after confirmation. Nothing is removed automatically.
Running requests are kept. Ticket cleanup hides old tickets from the sidebar;
it retains their conversation/action records to prevent duplicate actions. Other
workflow handles and verified action receipts also survive display-history cleanup.
This is history management, not deletion of external Zendesk, Slack, OpsHub or
Codex records, and saved history is not added to new request prompts.

Each conversation's three-dot menu also offers **Delete conversation**, with
confirmation. It removes that conversation's display history, name and pin while
keeping action receipts and external records. Running conversations cannot be
deleted. Deleting the open conversation returns to a new chat. Deleted tickets
stay hidden until new ticket activity occurs or the ticket is explicitly reopened.

Use **⌘O** (or **Ctrl+O**) to start a new chat from anywhere in the app;
the shortcut also appears on the New chat button. **⌘K** focuses conversation search.


### Responsive conversation sidebar — October 28, 2026

Wide windows (over 1100 CSS pixels) start with a compact 260-pixel sidebar. Drag
its right edge to resize it from 220 to 480 pixels (capped at 45% of the window).
The width is remembered locally independently of the collapse preference.
Double-click the edge to reset to 260 pixels. Keyboard users can focus the edge
and use Left/Right (10 pixels), Shift+Left/Right (50 pixels), or Home/End for the
limits. Escape cancels a drag. Resizing never submits work or clears a draft;
compact drawers retain their existing fixed width. The resize handle uses the
existing warm-grey divider and branded focus accent.
Resize checks cover dragging, keyboard limits, reset, cancellation, reload and
collapse persistence, unavailable storage, and draft preservation using synthetic
fixtures only. Saved locally November 5, 2026; publication awaits the scheduled
GitHub synchronization.

The collapse button switches to a 60-pixel rail; that wide-window preference stays
saved on this Mac. Windows from 641–1100 pixels use the rail automatically.
At 640 pixels and below, History and New chat move into the workspace header.
History and Search open an overlay drawer in compact windows, keeping the chat
and composer in place. Selecting a conversation, clicking outside, or pressing
Escape closes the drawer. With a search entered, the first Escape clears it.
**⌘B** (or **Ctrl+B**) toggles the sidebar in every layout, including while
typing. On compact windows it opens or closes the history drawer. Holding the
shortcut does not repeatedly toggle it.
Keyboard focus stays inside the open drawer and returns to its opener on close.
Resizing restores the appropriate layout without clearing the composer.

The workflow dropdown includes category counts and unread indicators. Conversation
rows show a title, preview, and compact workflow/time/status line. Three-dot
menus appear on hover or keyboard focus and stay visible on touch devices.
History refreshes preserve the conversation-list scroll position.


Caller follow-ups (including merge/email confirmations) use the existing call ID
from submission onward, so the sidebar keeps the original title and one row while
the answer is running. Local history persists that display identity through
errors, cancellation, and restart. New Chat and Next caller do not inherit it;
the completed response remains authoritative about the actual call identity.
This affects history grouping only and never replays merges or note posting.

Navigation styles and behavior live in `sidebar.css` and `sidebar.js`. Run
`node scripts/test_sidebar.mjs` with Playwright available (through `node_modules`
or `NODE_PATH`) for real-browser checks against an isolated fixture HTTP server.
The fixture uses synthetic history, checks desktop/side/small/short layouts,
keyboard focus, filtering, draft and scroll preservation, and never calls the
live application or external connectors.

Operational XA sessions are now saved in `.runtime/task-workflows.json`;
operational and escalation handles no longer expire after 12 hours.


### Zendesk production context loading (October 27)

Ticket chats use the real Zendesk project's AGENTS.md plus its current fast index,
then load required recipes/playbook sections on demand. The full playbook is no
longer injected into each new ticket prompt. Same-ticket follow-ups reuse the
loaded index, with project/recipe changes detected before continuing the same
thread. Existing ticket context and action receipts are retained.

Check the actual production prompt with
`python3 scripts/benchmark_zendesk.py --max-prompt-tokens 5500`.
This is a handoff-text cap, not a cap on total provider usage. Run metrics keep
provider total/last counters separately, including cached input. See
`ZENDESK_PERFORMANCE_AUDIT.md` for measured results and validation limits.


### Parallel tickets and unread results (October 27)

Separate new Zendesk tickets can execute in up to three independent Codex runtimes
at once. The warm pool is bounded; additional requests wait for a slot and can be
stopped before submission. A running ticket still rejects duplicate work. Runtime
affinity keeps retained threads with their active writer; idle eviction closes the
old runtime before its thread can be resumed elsewhere. Project configuration
changes retain the normal restart checks.

Shared Zendesk instruction snapshots allow concurrent draft readers. Explicit
corrections, edited examples and retained conversations that may contain natural
corrections keep exclusive source-save ownership; checks for new replies use read
access. Queuing can therefore still occur at pool capacity or during instruction
updates. Draft text, sources, model settings and action receipts are unchanged.

Completed background results show **Ready · New** (errors: **Needs attention · New**)
until their conversation is opened. Opening a conversation marks all of its
already-completed requests read, including older turns, so an old unread turn
cannot leave **New** on the selected ticket. Read receipts persist per request in
chat history. Opening a working chat does not read its eventual result; a later
follow-up creates a new unread result. Old history is treated as read because
historical clicks were not recorded. Polling history never marks a background
result read merely because its records were fetched, and stale polling responses
cannot undo a successful read receipt for the same result. Failed receipt saves
restore the unread indicator. Run `node scripts/test_history_read.mjs` for the
provider-free conversation/read-state regression.

Validation: protocol fixtures prove simultaneous active turns in separate runtimes,
independent cancellation, bounded/cancellable pool waits, instruction reader/writer
isolation, and no duplicate same-ticket submission. Backend and UI tests verify
read persistence and background completion behavior without real customer actions.

## Zendesk latency parity — October 27, 2026

The 96-second run for ticket #5143306 spent 31.1 seconds outside the native
64.8-second turn. It overlapped another ticket and waited on the former shared
instruction lock. Independent ticket drafts now share instruction read access
and receive separate runtimes in a bounded three-slot pool. Corrections retain
exclusive snapshot/save ownership; same-ticket deduplication and receipts remain.
The running 4178 server exposes `ticket_parallelism`, `ticket_runtime_isolation`
and `instruction_queue_timing` at `/api/runtime`. Run details now distinguishes
instruction, ticket-pool and native-runtime queue waits. Metrics record instruction
wait and correction-verification time without customer content.

A fresh draft-only validation also exposed a connector startup problem: the
configured Zendesk MCP command forced a Git refresh on every new process. Zendesk
tools were absent in that runtime, causing Glean/browser fallback and a 122.512s
run. The native MCP configuration now pins the exact connector commit already
installed in active desktop sessions (`fde963c29657ad4e794d4627ee2ae1a6b1020eaa`)
and removes `--refresh`. Initialization/tool discovery with that cached revision
completed in 1.45s. The original config is backed up privately beside config.toml.
Auth, connector permissions, model, reasoning and project evidence gates remain
unchanged. Connector upgrades are now explicit version changes.

Validation: 104 Python tests, JavaScript handler tests, 14 routing and 9 helper
regressions, and the 5,500-token production-prompt budget pass. The live ticket
had already been answered and solved since the screenshot; fresh checks correctly
returned the no-reply disposition. These checks cannot establish matched quality
or a universal 54-second response time for unanswered tickets.

Post-repair fresh production-path validation: **38.612 seconds**, zero queue wait,
using native Zendesk `get_ticket` and `get_ticket_comments`, with both required
copy boxes. The preceding identical draft-only check took **122.512 seconds**
via Glean/browser while the connector was missing. Both found the same solved,
already-answered disposition. This is one sample per startup configuration,
not a percentile estimate or a matched unanswered-draft test against 54 seconds.


## October 27 — matched permissions and warm ticket handoff

The ticket comparison showed 81.796s in Router versus a 43.858s desktop
turn (the screenshot rounded its working indicator to 42s). Both used
`gpt-6.1-sol`, medium reasoning, and the same Zendesk project. Router forced
workspace-write/on-request/automatic review, while the desktop chat used Full
Access/never. Four guardian reviews took about 13.5s in the Router trace. These
are tool-path costs, not a fixed amount that can simply be subtracted from every
run. Router also used three discovery-only rounds before its first ticket read,
and emitted about 46k characters of profile/history before a separate extraction
round; the gap after that response was 26.4s, versus 7.3s before desktop completion.
This gap includes provider/model processing and cannot be attributed solely to
payload size from a single sample.

Sam explicitly selected matching Full Access for Router. The private local
`.runtime/permissions.json` now contains `{"mode":"full-access"}`. This selects
`approvalPolicy: never`, `sandbox: danger-full-access`, reviewer `user`, and
verifies the returned settings before submitting a turn. Changing the file to
`{"mode":"auto-review"}` restores the previous policy; missing files preserve
that default. Config revisions include the selection, so idle runtimes restart
when it changes. This supersedes the earlier statement that all Router runs
always preserve automatic review. No global Codex configuration was changed.
The explicit legacy exec diagnostic path retains its original review policy.

Sequential tickets now reuse an idle process after unsubscribing its previous
thread writer leases. Each new ticket still starts a separate thread. Saved
threads retain their context and receipts and can resume after reassignment.
Busy processes remain isolated; cancellation of one ticket cannot stop another.
Transport failure during unsubscribe closes the process before reassignment.

The adapter entry guidance now calls for exact deferred-tool discovery, batched
independent reads, and immediate focused extraction from retained large connector
responses, with full required evidence and pagination/coverage checks. It does
not change the authoritative skill or remove retrieval gates. `/api/runtime`
reports the permission settings and warm-handoff capability; Run details and
private metrics include effective sandbox and approval policy.

Validation: 107 provider-free tests passed, including concurrent tickets, stops,
writer isolation, case-context separation after warm handoff, saved-thread
continuation, permission changes, and mismatch rejection. Production prompt
estimates remain below the existing 5,500-token cap. Live timing samples are
reported separately; independent model runs cannot promise identical seconds.
This project has one local initialization commit and no configured Git remote;
no owning GitHub repository was established, and no GitHub sync is claimed.


A further trace check found that the first exact tool discovery in a fresh Router
thread returned an empty list. `thread/start` acknowledges before MCP startup is
complete. Zendesk runs now await a bounded `mcpServerStatus/list` against the
same thread's Zendesk connection before submitting the model turn. The probe
initializes/discovers tools without executing a ticket read or mutation. An
unsupported method or readiness timeout preserves the project's fallback rules;
it never retries a submitted turn. `connector_ready_ms` makes the wait explicit.
The local protocol probe returned the actual Zendesk tool names in 2.155s.
Source: [official app-server protocol](https://learn.chatgpt.com/docs/app-server).

The first two read-only production-path checks took 32.033s and 37.741s, both
with verified Full Access and valid two-box outputs. The second used the same
process with a fresh conversation. These were checked against the actual live
ticket and comments: the ticket had been answered at 17:44:16 UTC, after the
screenshots, so both correctly returned no-reply/close. These are not matched
unanswered-ticket timing or quality comparisons. Large-profile extraction was
not exercised by these resolved-ticket checks. No operational writes occurred.


With connector readiness enabled, a third fresh read-only conversation completed
in 29.603s (2.196s connector readiness; 0 queue wait), verified Full Access and
both required boxes. It also correctly returned no-reply/close on the now-answered
ticket. The running service at port 4178 was restarted after idle-state checks;
`/api/runtime` confirms warm handoff, readiness and the explicit permission choice.
107 Python regression tests, the browser-handler Node checks, Python compilation,
and `git diff --check` passed. These measurements validate this case's current
state, not universal timing parity or a controlled replay of its earlier state.

## October 27 — repeated tool discovery in the 69.6s comparison

Ticket #5144298's Router run took 69.579s end to end, with zero queue wait,
2.358s connector readiness and 2.467s reported tool wall time. Its native turn
took 66.685s and made seven tool-call rounds. The desktop comparison made five
rounds and recorded a 48.733s native turn; the screenshot's 46s working label
uses a different boundary. Matching final text does not establish matching work.

Router now reuses the existing thread-specific readiness response to preload
only the current input schemas for three Zendesk read tools. The first model
tool block can retrieve the ticket directly. The handoff also supplies the
verified exact Slack message-search name as a discovery hint, avoiding legacy
name probes and catalog dumps. Missing/failed/oversized metadata preserves normal
discovery and project fallbacks. Schemas are refreshed per turn; write tools and
full catalogs are excluded. Submitted-prompt telemetry includes the attachment.
`/api/runtime` exposes `zendesk_live_read_schemas` to identify this release.

The initial schema-only ABBA comparison measured baseline 43.083/31.154s versus
35.255/42.602s with schemas: this did **not** demonstrate a total-time improvement.
The slower schema run still rediscovered Slack. After adding the exact Slack hint,
two fresh read-only checks took 42.393/35.494s and both used four tool-call rounds,
including direct ticket reads and the required comments/duplicate/privacy checks.
Both preserved the two-box contract and correctly found the ticket already
answered and solved, with no newer inbound. No external writes or business-rule
changes occurred. These are small current-state samples, not proof of consistent
speedup, original unanswered-draft parity, or identical future completion times.

108 Python tests, JavaScript checks, 14 routing and 9 helper regressions passed.
Thread-specific schema freshness, unavailable connectors, payload bounds, exclusion
of write tools and accurate submitted-prompt size are covered by protocol tests.
The pre-transport handoff remains below its 5,500-token estimate cap; the final
live submitted prompt was 23,231 characters (~5,808 estimated tokens), excluding
runtime project rules, tool results and history. The service was restarted only
after checking for active workflows; port 4178 reports the new capability.
This project still has no Git remote or established owning GitHub repository;
these changes are local, with unrelated working-tree changes preserved.

## October 27 — preserve resolution evidence after OpsHub auth failure

The next comparison was faster in Router (63.7s versus the desktop's 77s label)
but wrong: both OpsHub MCP reads failed authentication, and Router tried an
obsolete browser host and drafted without the later resolution note. Desktop
used the current signed-in OpsHub host and correctly recommended no reply.

The owning Zendesk Fast Index now makes the current `/search?q=` browser route
and recent-resolution gate explicit. The playbook clarifies that an auth failure
does not waive that gate, and that a blocked required history read means withholding
the outward reply, not inventing a need to ask the customer for missing details.
These local source changes are loaded automatically on future requests. The
separately registered global skill is not this runtime's authoritative source.

A fresh read-only validation returned the correct no-reply/close and verified
phone-resolution internal note in 59.791s. It did not overwrite the historical
saved draft or change an external record. Browser MCP preference was tightened
after that check; it has not been separately live-benchmarked. All 108 Python
tests and existing JS/routing regressions passed; the Fast Index handoff remains
within its 5,500-token estimate cap. See `ZENDESK_PERFORMANCE_AUDIT.md` for limits.

The canonical distribution is `https://github.com/samgutierrez96/agent-skills`,
as established by its MANIFEST.md and source inventory. The standalone Zendesk
workspace's old `samgutierrez96/zendesk` origin is a legacy remote; it was wrongly
treated as the owning distribution during the initial investigation. The focused
fix and inventory hashes are pushed as commit `fc58a2c` in
https://github.com/samgutierrez96/agent-skills/pull/1. GitHub contents were verified
against the active skill files. Integration into stable `main` remains pending
review/merge; unrelated workspace changes and prior commits remain untouched.


## October 27 — XA correction response repair

Call-note maintenance replies now have their own structured response kind instead
of failing the five-field note validator. Both HTTP presentation checks preserve
this kind. Correction saves use before/after source verification and expose their
status independently of the note; an unverified claim never becomes a confirmed
save. Ordinary invalid notes and explicit post requests retain their note/receipt
checks. Successful maintenance clears the false attention state and allows the
next caller. No automatic replay or external posting is introduced.

The owning XA project AGENTS.md now routes explicit durable corrections to project,
skill or agent sources, applies existing rules without duplication, and separates
local saves from pending GitHub integration. The commission guidance was already
correct locally and in agent-skills PR #2. The correction instructions are on a
review branch based on that PR. Router itself has no Git remote; app changes remain
local. Validation: 110 Python tests, JS submission checks and XA golden cases pass.

Live verification on the original XA conversation completed in 5.62 seconds,
returned maintenance/already_covered with a verified skill excerpt, and cleared
the false attention state. No note was posted and no external action was replayed.
The idle 4178 service was restarted in place and exposes xa_correction_responses.
Canonical adapter commit: 5ba24c4, agent-skills PR #3 (based on commission PR #2);
both PRs remain pending review/integration into main. Remote commit and active
adapter content match were verified. Refresh the existing app to show the result.


## October 27 — retain pending posts after merge verification delays

An authorized note returning `NOT POSTED` now remains partial and keeps its call
identity and pending posting intent. Starting the next caller is blocked until
the pending call is resolved, so a confirmation reply resumes the original call.
The recovery button is labeled **Verify outcome** and sends an explicit read-only
verification mode. Its concise report is accepted without requiring a five-field
note; it preserves pending posting intent for the next follow-up without posting
during verification. Completed actions must still be checked before continuing.

Validation: 112 Python tests, JavaScript handler checks, 14 routing and 9 fast-path
regressions passed. Live recovery verified the already completed Admin merge,
finished the remaining contact cleanup, checked existing notes and posted the
original pending note once. No merge was repeated. Router has no configured Git
remote or established owning GitHub repository; this adapter fix is local.


## October 28 — explicit auto-detect commands

Sam's routing convention is now deterministic for new requests: an actual ticket
number selects Zendesk; terminal `Post it` selects XA Notes; `Escalate to` plus a
person or channel selects XA escalation, retaining existing-thread lookup context.
Escalation wins when both action commands appear. Negated escalation is excluded.
Explicit commands outrank incidental property/customer/offer/ticket words and stale
workspace selection. Without a ticket identifier, generic keywords cannot select
Zendesk. Existing workflow replies, posting receipts and thread lookup stay with
their owning workflows; no authoritative skill changes were needed.

Synthetic streaming HTTP coverage verifies the XA route, source project,
five-field output, posting receipt and one execution. Provider-free browser
handler tests cover command selection and detachment from saved ticket context.
No live post was replayed. Existing failed runs still require outcome verification.
This checkout has no Git remote or established owning GitHub repository; this
fix is local and does not claim GitHub synchronization.

Validation: 115 Python tests, actual browser-handler checks, 17 routing cases,
9 fast-path cases and `git diff --check` passed. The idle service on port 4178
was restarted; read-only live search checks confirmed all three command routes,
and the root page serves the updated command handler. Refresh existing tabs.

## New-call instruction refresh — October 28, 2026

Starting a new XA caller now warms a fresh native session when the saved
instruction revision is stale and the previous call is settled. Archived thread
handles and request IDs are retained; pending input or uncertain actions still
block rotation. Follow-ups stay attached to their original caller.

Preflight rejections are marked as not started. A rejected new call offers
**Try note again**, preserving its original request and fetching the current
session identity. Interrupted actions retain the read-only verification path.
Synthetic unit, HTTP and page-handler coverage checks safe refresh, unresolved
call protection, original-query retries and duplicate-click protection. No live
customer post is performed by these tests. Saved locally on `codex/work`;
GitHub publication is deferred to the daily 7 p.m. America/New_York sync.

## Direct first-call latency — October 28, 2026

When caller shorthand is already submitted, start the native XA conversation
with that request instead of automatically running a separate `ready` model turn.
Explicit Ready still uses the project's warm-up contract. The authoritative
project instructions, full skill loading, model settings and posting checks
remain the same. `/api/runtime` reports `xa_direct_first_turn: true`.

The investigated 68.7-second first post included 9.1 seconds of automatic
warm-up and 59.6 seconds for the caller turn. Runtime connection took milliseconds;
reported tool execution totaled about 1.3 seconds. The caller turn repeatedly
read the long skill and individual sections. Removing warm-up eliminates one
model turn, but does not establish a 35-second live latency result.

Deferred startup persists request intent before execution, retains the returned
native thread for follow-ups and next callers, and preserves uncertain-action
blocking and duplicate-request protection. No Ready response is fabricated.
Synthetic tests cover fresh chats, stale-session rotation, reuse and interruption;
no live customer post is replayed. Changes are saved locally for the 7 p.m. sync.

## Saved ticket draft timing — November 10, 2026

Reopening a saved Zendesk ticket restores its processing time above the draft,
using the original request ID (or an exact same-ticket result for older history).
Later checks and source-only responses do not replace that draft's timing. Both
cached navigation and transcript reloads restore it without rerunning the draft
or performing external actions. If the original measurement is absent, the UI
explicitly says processing time is unavailable instead of estimating from the
conversation's age. Covered by `scripts/test_ticket_navigation.mjs`.

## Automatic Ready before call notes — October 28, 2026

Opening Router in the automatic/call-notes workspace or clicking New chat now
runs the native project's `ready` turn before the caller note is submitted.
The page shows preparation separately, then `Call notes: Ready when you are.`
The operator does not need to type `ready`. New chat prepares a fresh session;
Next caller and Follow-up reuse the loaded session. Direct first-call startup
above remains a fallback for clients that have not prepared a session.

Preparation preserves text being typed and does not change automatic routing or
switch the operator away from Zendesk. A note submitted during preparation waits
for that same ready request before starting its own processing timer. Repeated
preparation requests share one pending request; failed preparation is visible and
does not submit a note. Existing unresolved-action protection still applies.

A live native-project check with synthetic draft-only requests measured 13.19s
for Ready, 23.19s for the first draft and 6.02s for the next draft in the same
thread. This verifies the ready/first-note/next-note sequence, not a 35-second
posting guarantee: the check deliberately did not post to an actual customer.
Provider-free page-handler tests cover automatic preparation, typing retention,
workspace changes, duplicate preparation and submission while Ready is pending.
Saved locally; publication remains deferred to the existing 7 p.m. sync.

## Busy Ready across refreshes — October 28, 2026

A second page or New chat request could collide with an in-progress Ready turn.
The backend returned a generic error, and the page kept its busy message even
after the native conversation became ready. Preparation now returns structured
`busy` state; the page follows status until completion without rerunning Ready.
If another request already created the fresh session, it is reused. If only the
old session was warmed, the requested fresh-session reset runs once after it
settles. Unresolved calls still block reset. Status checks never submit notes.

Automatic warm-up preserves Auto routing: ordinary shorthand goes to XA notes,
ticket identifiers go to Zendesk, and explicit escalation commands select their
workflow. Synthetic concurrent HTTP and page-handler tests cover busy-to-ready
completion, stale-message removal, duplicate-reset avoidance and unresolved-call
protection. Saved locally for the scheduled GitHub sync.

After loading the fix into the idle local service, a live readiness-only check
created a fresh session in 9.47 seconds. A concurrent Ready request returned
`busy`; the final status reported ready, not running, and zero caller turns.
No customer note was submitted or posted.

## Native merge questions in XA notes — October 28, 2026

Native responses can contain a valid five-field draft followed by a required
primary-email question. Router previously collapsed that question into Operator
context and marked the post unconfirmed, leaving the reply workflow closed.
Questions outside the draft now open the current-call continuation panel and
retain the original posting intent. Saved partial responses get the same display
repair without rerunning the caller request. Merge questions use the existing
reply box with an Account merge heading, emphasized question and pending-post
message. A pending call no longer shows the Ready caption.

An email answer resumes the same notes thread. Next caller remains blocked while
input or verification is pending. Only a successful matching runtime receipt
produces Posted to OpsHub and its link. Synthetic tests cover the saved-response
display and the question/email/confirmed-post sequence; no merge or post was
executed to test this change. Saved locally for the scheduled GitHub sync.

Primary-email questions also show a button for each email offered by the native
workflow. Clicking a button sends that email as a follow-up in the same caller's
notes thread, preserving the pending merge/post request. Choices disable while
running; historical buttons cannot submit against a different current caller.
The free-text reply field remains available. Provider-free page-handler checks
verify the exact email, caller/session identity and duplicate-click protection.

Single-email confirmation questions (`Is primary@example.invalid the primary
email to keep?`) also offer a `Yes—keep …` button. It confirms only the proposed
primary email, not shared profile identity, and retains the original workflow's
verification requirements. Ambiguous prompts remain typed. Synthetic browser
checks cover explicit clicks, same-call continuation and stale/double-click
protection. Saved locally October 30, 2026; awaiting the next scheduled sync.

Reply buttons now also support offered names and other explicit alternatives,
including inline `Alex Example or Jordan Example` and numbered/bulleted options.
They use the exact offered answers and continue the current workflow; they do
not generate names for open-ended questions. The shared choice renderer applies
to XA notes, retained XA workflows and escalation questions. Synthetic checks
cover name choices, caller retention and the existing email safeguards.

Profile-identity questions, including whether an unnamed profile belongs to the
named caller after a partial merge, now offer **Yes—same person** and
**No—not the same person**. These submit only the operator's identity answer in
the existing workflow; they do not independently merge profiles, select a primary
email or claim posting succeeded. Saved pending conversations receive the same
buttons when reopened, without executing anything. Multi-question, negated and
ambiguous prompts retain the typed reply. Synthetic browser checks cover both
answers, saved-history reopening, caller identity and stale/double-click guards.
This static-page fix needs a browser refresh, not a server restart. Saved locally
October 31, 2026; awaiting the scheduled GitHub sync.


## Escalation completion receipts — October 28, 2026

Successful native Slack sends and OpsHub CONTACT saves now supply completion
evidence independently of the project response format. Matching receipts clear
Verify before retrying, show separate Slack sent / OpsHub note posted checkmarks,
and display the exact saved note in the usual copyable note card. Sidebar status
also reflects completed escalations. A plain success sentence does not establish
completion; missing evidence and channel/approval restrictions retain their
existing recovery paths.

Verify current state first reads completed turns in this escalation's retained
session. Matching original send/save receipts resolve older warnings without
resuming the model or repeating actions. Verified receipts and the posted preview
remain in private, ignored runtime storage; no customer fixtures were added.
Synthetic Python and page-handler tests cover completion, partial receipts,
failed sends, duplicate prevention, retained previews, and read-only recovery.
Saved locally on codex/work for the scheduled 7 p.m. GitHub sync.


## XA notes preparation and token efficiency — October 28, 2026

Investigation identified deferred full-skill loading on the first caller: the
55.5-second run read the skill in eleven separate model/tool turns before the
OpsHub lookups. Preparation previously loaded only CORE.

The native app-server now accepts the exact complete authoritative skill as a
separate text input during preparation, preserving the literal ready/caller
request and the owning project's rules. Cold direct notes attach the same full
source once if no prepared session exists. Subsequent callers and reconnects
reuse the loaded source hash; no model, reasoning, tools, identity gates, note
templates, or posting policy is changed. Ready requires a matching runtime
source-attachment hash or verified complete file-read evidence. A changed source
during attachment fails preparation. Attachment characters count toward input
prompt metrics. No shortened or secondary business instructions are introduced.

Live isolated validation on the same configured model: preparation 4.95s with
zero file reads; two non-posting synthetic drafts 5.66s and 4.02s, both valid
five-field notes with zero tool calls. The appraiser draft retained the exact
identity/participants/lockbox/appointment expansion. Preparation consumed 52,670
input tokens versus 317,670 in the bounded-read experiment; this is a local
comparison, not a guarantee for every call or external OpsHub latency. No live
notes or messages were sent by validation. Full Python, page-handler and routing
checks passed. Active project rules, CORE, loader and agent-skills inventory are
saved locally for the existing 7 p.m. sync.


## Restricted-channel draft handoff and manual sends — October 28, 2026

Successful Slack draft receipts now retain the draft ID and channel link.
Restricted-channel responses with an existing draft say Left in Slack drafts
and expose Post it after the operator sends the message manually. They do not
show Create Slack draft again. Saved drafts survive plain follow-up replies;
repeated draft-button commands return the existing receipt without another run.

Completion also accepts Slack search permalink metadata and read-channel
message timestamps matched to the actual Slack URL in the saved OpsHub note.
This covers manual sends in restricted channels, where no connector send receipt
exists. Drafts and body-text links alone never prove delivery. Matching delivery
and note receipts clear Verify before retrying and remove continuation controls.
A known posted note cannot be posted again while delivery verification is pending.
Sidebar captions distinguish saved drafts from completed escalations. The normal
path adds no model turns or external lookups; parsing uses existing tool results.
Synthetic tests cover draft retention, failed/draft send distinctions, metadata
matching, manual-send completion, button commands, and duplicate prevention.
Saved locally for the scheduled GitHub synchronization.


## October 28 — Existing-thread escalation replies and receipt display

A follow-up hides the previous workflow panel while it runs, so a stale
“Verify before retrying” prompt does not appear alongside active progress.
Slack tool receipts now accept thread-context query parameters on returned
message links and compare their canonical message URLs with the posted note.
Confirmed thread replies plus CONTACT note receipts show both completion
checkmarks. Drafts, prose claims and failed tools still cannot confirm delivery.
Synthetic coverage exercises threaded sends, search metadata, failed sends and
the actual continuation handler without external actions.

The active Escalations skill and agent-skills package now match an existing
thread's order, tone and detail, including links and mentions only when needed.
New listing-partner/HSA posts and five-field OpsHub notes retain their formats.
Saved locally for the scheduled 7 p.m. sync; no daytime commit or push.

# Notes → Escalations workflow corrections — November 2, 2026

Operator corrections such as “you were supposed to escalate to Test Advisor”,
“this was supposed to be an escalation” and “switch this to escalations” now
select Escalations instead of remaining Notes follow-ups. Initial call shorthand
using “escalated to” or “escalating to” also overrides a stale Notes selection;
technical engineering escalations keep their separate route.

When the operator is viewing a Notes caller, the switch carries opaque request,
chat and call IDs. The backend verifies those IDs against saved history and
transfers only that caller's saved turns and recorded receipts to a fresh
Escalations project session. Old Notes instructions and draft/post wording are
case evidence, not the new workflow's instructions or authorization. The current
Escalations send/draft selection remains in force. New Chat and new-caller prose
do not inherit the previous caller. Quoted and prohibited commands do not switch.
Missing, stale or cross-workflow identities fail closed. A persisted switch claim
prevents concurrent tabs or interrupted attempts from replaying the escalation;
existing escalation workflows must be reopened to continue.

Synthetic tests cover frontend submission, backend handoff, caller isolation,
receipts, current action mode, stale context and replay guards. No customer data
was added to fixtures and no live send/post is part of validation. Saved locally
on `codex/work`; GitHub publication remains queued for the daily 7 p.m. sync.

Validation: 282 Python tests passed using the fixture-only
`SKILL_ROUTER_CODEX_MODEL=configured-model` override; submission and New Chat
checks, 17 routing cases, 9 fast-path cases and `git diff --check` passed. The
optional Playwright browser check was unavailable because Playwright is not
installed. The idle local service was reloaded on port 4178 and
`/api/runtime` confirms `notes_escalation_switch: true`. Refresh the page, reopen
the intended Notes caller, then submit the workflow correction. Testing and
reload did not send Slack messages or post customer notes.

## Escalation spelling tolerance — November 2, 2026

Browser and backend routing now recognize a single missing, extra, substituted,
or transposed letter in escalation words, including `escalaations`, `escalte`,
and `escaltaed`. This applies to workflow corrections and new-call shorthand;
the original submitted request and action authorization remain unchanged.
Quoted text and negated requests are excluded before routing, including when
the escalation word is misspelled. Draft-only/no-send restrictions still apply.
This is an application routing fix, not a new workflow policy or skill overlay.
Saved locally on `codex/work`, pending the scheduled 7 p.m. GitHub sync.

Validation: 284 Python tests passed with the fixture-only configured-model
override; submission checks, 17 routing cases, 9 fast-path cases and whitespace
checks passed. The idle local service was reloaded on port 4178; read-only
search verified both typo examples and negation, and `/api/runtime` reports
`escalation_typo_tolerance: true`. Refresh the browser to load the matching
frontend. No live Slack send or OpsHub post was executed.

## Shaded reading surfaces — November 3, 2026

The Router now uses an Opendoor warm-gray sidebar, a soft gray workspace,
off-white draft cards and shaded card headers to separate sections and reduce
the all-white glare. Labels, helper text and placeholders are darker; draft
text is 15px with generous line spacing. Ticket identity and private-note
review sections also have shaded surfaces. Layout and workflow behavior are
unchanged, including responsive navigation and the sticky composer.

Refresh the page on port 4178 to load the static styling; no service restart
is needed. Saved locally on `codex/work`, awaiting the scheduled 7 p.m. sync.

Validation: `scripts/test_readability.mjs` checks actual rendered text colors
(minimum 6.38:1 across the checked pairs), distinct surfaces and no horizontal
overflow at 1440, 780 and 390 pixels. Desktop/mobile fixture screenshots were
visually reviewed. Sidebar, submission and ticket-review browser checks and
`git diff --check` passed. Browser tests use Playwright through `NODE_PATH`
when it is not installed locally. All fixtures are synthetic; no live send,
post or customer lookup was used.

## Steady ticket switching and compact review — November 3, 2026

Ticket changes keep the header, navigation and composer stationary; only the
conversation body scrolls. Each ticket remembers its reading position. Switching
uses a 180ms fade with a 4px entrance and a small “Viewing Ticket #…” cue;
reduced-motion preferences skip the animation. Composer focus no longer scrolls
the page during a switch. Late history selections cannot replace the latest
ticket title or navigation cue.

The large ticket-identity block now starts collapsed as a single “Ticket
details” line. Requester, channel, recipient-verification information and the
original warning remain available on expansion; same-ticket refreshes preserve
an explicitly expanded panel. The successful draft-ready banner is now a small
“Drafts ready · Not sent or posted” line, leaving the reply and internal note
prominent. Failure and blocked-action notices retain their existing prominence.
The established Opendoor palette is unchanged.

Synthetic browser checks (`scripts/test_ticket_navigation.mjs`) cover long/short
draft switching, steady header/composer geometry, per-ticket scroll restoration,
rapid selections, reduced motion, narrow layouts and compact/expandable details.
Sidebar, conversation-view, ticket-review, internal-note approval, readability,
submission, history-read and whitespace checks passed. No live lookup, model
request, send or post was performed. Saved locally on `codex/work` for the
scheduled 7 p.m. synchronization; refresh port 4178, with no restart required.

## Dark mode toggle — November 4, 2026

The top bar now has a keyboard-accessible dark mode toggle (moon/sun on mobile).
It initially follows the operating system, then remembers an explicit light or
dark choice in browser-local storage and synchronizes that choice across open
tabs. The theme is applied before styles paint to avoid a bright reload flash.
If storage is disabled, the toggle still works for the current page. Theme
changes do not clear drafts, run workflows or send/post anything.

`theme.js` owns the preference; `theme.css` defines the dark palette and toggle.
Existing surfaces use shared color tokens with their original light colors as
fallbacks, including ticket reviews, submission dialogs, corrections and help.
The dark palette uses Opendoor warm greys and readable blue accents.

Run `node scripts/test_theme.mjs` with Playwright available locally or through
`NODE_PATH` for synthetic browser checks of preferences, keyboard interaction,
cross-tab behavior, disabled storage, text contrast and responsive layouts.
Refresh port 4178 to load this static UI change; no service restart is needed.
Saved locally on `codex/work`, awaiting the scheduled 7 p.m. GitHub sync.

Validation: theme, existing readability, sidebar, ticket-review, ticket-submit
and submission checks passed, along with JavaScript syntax and whitespace
checks. Desktop/mobile dark-mode fixture screenshots were visually reviewed.
The running local server serves both theme assets; no live workflow, customer
lookup, send or post was used for verification.

# Independent confirmation choices — November 5, 2026

Pending native yes/no questions now have a shared, clause-based compatibility
renderer after the existing explicit choices. A combined identity/primary-email
question displays separate confirmation groups, including the proposed email.
Each selection answers only its verbatim question; it does not submit, confirm
another clause or infer identity. Review the composed reply and click Submit
answer. Custom edits are preserved, and stale buttons from even an identical
rerender cannot change the current answer. Saved pending chats get these controls
when reopened. Notes, retained XA tasks and escalations use the same renderer.

This is Router UI behavior, not a workflow-rule overlay or a new model-output
requirement. The owning skills and native prompts are unchanged. Ambiguous
alternatives, negation, dependent clauses, reported/quoted questions and requests
for missing facts retain typed entry; this does not promise buttons for arbitrary
prose. Synthetic checks are in `scripts/test_confirmation_decisions.mjs` and
`scripts/test_composer_choices.mjs`. Refresh the Router tab to load the static UI.
Saved locally on `codex/work`; GitHub publication awaits the scheduled 7 p.m. sync.

## Optional customer-reply attachments — November 5, 2026

Once ticket details load, customer replies have a collapsed **Attach files
(optional)** control. Pick or drop PDF, PNG, JPG, DOCX, XLSX, TXT or CSV files;
remove individual files before review. Limits are five files, 10 MiB per file
and 20 MiB total. Attachments are supported for verified email replies only,
not internal notes or status-only updates. No automatic OpsHub downloads.

Files are staged locally in the ignored, private submission journal, bound to
ticket, authentication session, filename, length and SHA-256. They expire after
one hour; expired bytes are purged on the next attachment-store operation.
Removing a file deletes its unclaimed local bytes. Attachment bytes are deleted
after a send attempt; the receipt retains metadata, not file contents. The normal
customer-data exclusions cover these files too. A page reload/navigation clears
the picker; add files again rather than assuming a restored draft includes them.

Review lists the exact filenames/sizes alongside recipients, text and status.
Adding/removing files invalidates approval. File selection and review do not
upload to Zendesk or send anything. Explicit send approval performs binary
uploads to the fixed Zendesk host using the existing no-redirect session, then
one collision-protected ticket update with the returned upload tokens. No
automatic upload/send retries. Interrupted upload/send outcomes stay uncertain
and require verification/manual Zendesk review; unused remote uploads may remain
until Zendesk expires them. Attachment identity, filename and size must match an
independent read of the exact recorded comment before confirming the receipt.
Known malware/scan-failure results do not confirm; no scan override is requested.

Drafts can still say “I've attached,” including references to a file already sent
in Zendesk. Wording is not rewritten or used to require another upload. Review
and explicitly approved sending work with no new attachments; only files actually
selected in Router are uploaded by this submission. Copying remains available.

Synthetic coverage: `scripts/test_zendesk_attachments.py` and the extended
`scripts/test_ticket_submit.mjs`. Tests never upload to or write real tickets.
The new backend requires a local service reload; refresh the tab afterward.
Saved locally on `codex/work`; publication awaits the scheduled GitHub sync.
# Ownership-aware open-ticket badges — November 5, 2026

The sidebar preserves the actual Zendesk status while distinguishing ownership:
blue `Open · Yours`, neutral gray `Open · Assigned elsewhere`, and amber
`Open · Unassigned`. New tickets use the same ownership suffix; custom status
labels remain intact. Handed-off tickets show the verified assignee name on
hover, when available. Solved/Closed stays green. Selection no longer overrides
the semantic badge text color. The neutral handoff and blue ownership states
use the existing brand palette; amber is reserved for unassigned tickets.

Ownership comes from the live ticket assignee and authenticated Zendesk agent,
not reply activity, draft history or a guessed identity. Missing or failed
ownership verification displays `Ownership unknown` without hiding a verified
status. Stale snapshots lose their semantic color and say `Last checked`.
Ownership/name reads are bounded, read-only and batched; no ticket is reassigned,
solved, sent or posted by this display change. Existing app activity/attention
and next-ticket navigation behavior is unchanged.

All 86 targeted Zendesk Python tests, history/status model tests, synthetic
ownership/status browser checks, completed-ticket navigation browser checks,
submission-state tests and `git diff --check` passed. Browser checks cover both
themes, selected rows, mobile fit, handoffs, reassignment, name-only changes,
unassigned/unknown ownership and disconnected snapshots. The idle local 4178
service was reloaded and its `ticket_live_ownership` capability verified; refresh
the browser. Saved locally on `codex/work`; no commit, push or main integration
was performed. Publication awaits the scheduled GitHub sync.

# Workflow-ticket note continuation — November 6, 2026

Finished prepared/uncertain Escalations responses now offer **Post it** without
requiring a particular heading, Slack draft ID or tool-observation format. This is an
explicit operator confirmation that the ticket was submitted, continuing only
the retained escalation's existing note-only action. It does not mark Slack or
OpsHub complete, send another Slack message, rewrite saved receipts, or run an
action when history opens. The owning project still verifies the submitted
ticket links and CONTACT-note outcome.

Interrupted/recovery runs, pending questions, blockers and existing note receipts
keep their existing verification/input controls. Uncertain outcomes retain
**Verify current state** alongside **Post it**; offering an explicit command does
not establish delivery or erase uncertainty. The owning workflow's existing
receipt, session, source-version and duplicate-post checks remain authoritative.
The reply field no longer tells the operator to type a command already offered
as a button. Synthetic submission and browser tests cover ordinary heading-free
responses, missing/opaque tool observations, safely reopening saved responses,
note-only context, duplicate clicks, stale/detached actions and these exclusions.
This is a static UI change; refresh the browser, with no server restart needed.
Local validation passed: submission-state tests, the synthetic browser choice
suite (Notes, retained tasks and Escalations), 48 escalation Python tests,
confirmation/list checks, 17 routing cases, nine fast-path cases and
`git diff --check`. The local 4178 service serves the updated page. No live send
or post was executed during validation.
Saved locally for the scheduled 7 p.m. synchronization; not yet published.

## November 9: escalation receipt and workflow-ticket correction

Escalation completion markers and bare note IDs no longer establish that an
OpsHub note was posted. Successful tool-derived note receipts govern completion
and duplicate-post guards, including restored workflows and saved-result UI.
Unsupported legacy completion remains unconfirmed and offers verification,
not a posted badge or an automatic retry. Explicit legacy `--- SLACK ---`
sections render as copyable Slack text, separate from delivery blockers.

The inventory-selected Escalations runtime and its agent-skills distribution
now classify `#xa-painpoints` as workflow-ticket-only, per Sam's clarification.
Before filing, return copyable known facts/suggested text without inventing
unverified form fields. Already-filed plus a note request looks up the submitted
ticket and posts only the CONTACT note under existing gates; a separate regular
Slack escalation is not required. No existing customer case was replayed.
Source/mirror/inventory checks and skill validation pass locally. GitHub
publication remains queued for the scheduled sync.
Validation: 482 Python tests, submission/history checks, 17 routing and nine
fast-path cases, synthetic Pricing-copy and pending-outcome browser tests, both
skill validators, publication guard and whitespace checks passed. Browser tests
use the locally bundled Playwright; Python tests use configured local skills.
The idle port-4178 service was reloaded and its receipt-backed-completion
capability verified. Refresh the browser for updated display handling. No live
send/post or customer-record change was performed.
# Corrected-draft save intent — November 12, 2026

Requests such as “save this moving forward and give me the corrected draft”
now retain both source-review and current-draft intent. Corrected reply, draft,
response, note and message requests use the existing draft-first path, without
granting send/post/record-write permission. Explicit save-only and unchanged-draft
requests still preserve existing drafts; reported customer commands remain evidence.
Synthetic coverage verifies drafting precedes source review even when the planner
reports no draft refresh. Local validation: 572 Python tests, submission checks,
17 routing cases, nine fast paths and whitespace checks passed. Saved locally on
`codex/work`; GitHub publication remains queued for the scheduled 7 p.m. sync.
The idle local service was reloaded and its `corrected_draft_save_intent`
capability verified; retained workflow files were unchanged by the reload.

# Conversational internal-note corrections — November 9, 2026

Feedback such as “the public draft is correct but the internal note should
mention the next step; save this where it belongs” now enters the existing
draft-first correction flow instead of returning only a source-save receipt.
Content-feedback detection remains transport-only: the owning Zendesk source
decides workflow guidance. Quotes and positive send/post/record-write commands
do not gain draft-only authorization. Internal-note-only source corrections
preserve the customer reply before persisting the corrected pair, including
checkpoint, reopen and duplicate-request responses.

Saved locally on codex/work; no commit, push or main integration. All 495 Python
tests, draft-first and inline-save browser suites, submission checks, 17 routing
and nine fast-path cases, and whitespace checks passed using local authoritative
dependencies. No live generation, sends, posts or business-source edits. The idle
4178 service was reloaded and its new capability verified; persisted workflow
stores were unchanged. Refresh the Router page before the next correction.

# Ticket reply drafting and in-ticket message review — November 10, 2026

November 11 inbox navigation correction: **Draft reply** now keeps the inbox
open, like **Draft**, so another ticket can be drafted while the first runs.
Starting or completing a reply draft does not dismiss the inbox. **View draft**
still opens its saved conversation; drafting from the customer-message preview
or ticket workspace still moves to that ticket's drafts. Existing fresh-read,
duplicate and stale-selection guards remain in place. Synthetic browser coverage
checks concurrent reply drafts, background completion and saved-draft navigation
at desktop and mobile widths. Saved locally; publication awaits the daily sync.
Validation passed using local authoritative dependencies: all 536 Python tests,
submission checks, ticket-review, reply-navigation, ticket-navigation and
existing-ticket-draft browser suites, 17 routing cases, nine fast-path cases,
JavaScript syntax and whitespace checks. The running port 4178 service serves the
updated script byte-for-byte; refresh the Router page to load it. No live model
turn, send, post or ticket update was executed, and no commit or push was made.

Saved ticket continuations now reuse their already-loaded native writer instead
of resuming the same writer again. When an idle ticket-worker slot changes scope,
Router closes and reaps its old native process before reassignment; an unsubscribe
acknowledgement alone is not treated as a completed writer handoff. Same-scope
follow-ups stay warm. Changing scopes may require a fresh process, but persisted
native conversation history is preserved. External writer conflicts still stop
before submission; no failed turn or action is automatically replayed.

The ticket workspace now shows the bounded, verified customer-message preview
above the customer-reply/internal-note drafts. The redundant ticket-details and
earlier-messages section was removed on November 11, 2026; loading and read-error
feedback remains visible when needed. **View customer message** opens a read-only preview
without returning to the inbox. The message card offers **Draft reply** for an
undrafted incoming message or **View draft** for that exact message. It uses the
same fresh-read, matching-ticket, duplicate, inactive-ticket and stale-view guards
as inbox drafting. Customer content remains inert text. The latest verified
message is retained with private local ticket history so reopening or refreshing
does not hide it; full comment threads and tags are not added to saved review
metadata. Drafting, navigation and message viewing never authorize sending.

Validated locally with synthetic protocol/HTTP/browser fixtures: 525 Python tests,
submission tests, ticket review, existing-draft and ticket-navigation browser
regressions, all 17 routing and 9 fast-path cases, and whitespace checks. Browser
fixtures cover desktop/mobile and light/dark styling, inline drafting, message
restoration after reload, double clicks, other-tab completion and stale reads.
No live model turn, customer message, note post or ticket update was executed by
validation. Changes are saved locally on `codex/work`; publication remains for
the scheduled GitHub synchronization.
The idle local service was reloaded on port 4178 and its writer-handoff
capability verified. All 23 pre-existing runtime JSON files were byte-for-byte
unchanged. Refresh the Router page to load the updated ticket controls.

# Connected correction research — November 10, 2026

Correction reviews now use Codex's existing connected apps instead of the separate
local Glean OAuth files. A read-only live search verified that the connected Glean
path works; no reconnection is currently needed for that path. The earlier local
Glean HTTP 401 limitation in earlier documentation no longer applies to correction research.

The inventory-selected `kb-answer-for-callers` and `company-knowledge-update`
skills are loaded in full for company reviews. Router supplies transport, not a
replacement business playbook. The existing tool-less planner can request bounded
Glean/public Slack searches and follow observed source links into Google Drive,
Slack threads and official Opendoor pages. Live schemas and an exact read-tool
allowlist are checked before dispatch. No research model turn, customer lookup,
private Slack search, public web search, raw download, source edit or action tool
is exposed by the bridge. Missing sources, access gaps, oversized evidence and
unresolved conflicts remain explicit blockers, never proof of a completed save.

The combined research-and-save flow retains all observed evidence and the existing
ownership, stale-source, mirror, inventory-hash and verified-save transaction
checks. A named `kb-answer-for-callers` company review cannot skip the requested
research and still claim a save. Connection failures identify the affected
connected app without exposing credentials or raw connector errors. Existing
customer-message cards and drafts are unchanged by this transport update.

Validation passed: all 534 Python tests, submission checks, 17 routing/nine
fast-path cases, publication guard and whitespace checks, plus synthetic browser
tests for direct-source saves, pending outcomes and ticket empty/message states.
The real 60-file company ownership snapshot verifies the exact installed
`kb-answer-for-callers` source, canonical copies and inventory hashes. The new
bridge completed a live read-only Glean search. The idle service was reloaded;
all 23 existing runtime JSON files remained byte-for-byte unchanged.

Changes are saved locally on `codex/work`; publication remains with the existing
scheduled synchronization. No customer message, note or ticket was sent/updated
to validate this change. The previously blocked business correction has not been
silently replayed or saved; it can now be retried through the corrected flow.

## Automatic ticket customer-message refresh — November 11, 2026

The shared 15-second check now reads the selected ticket's current customer
message even when the Zendesk inbox is closed. Opening a saved ticket checks
its messages without generating another draft; returning to a visible/focused
page checks again. Inbox membership/activity checks still run only while the
inbox is open. Hidden pages and non-Zendesk workspaces do not poll ticket messages.

Verified new messages replace the ticket's customer-message preview automatically;
View reply and Draft reply are no longer required just to display them. Existing
drafts, edits, composer text and action approvals are not rewritten by polling.
A new undrafted reply is identified separately from the older drafts. The preview
shows its last successful check or a visible refresh-unavailable notice; failures
retain the last verified message. New-message content remains inert text.

Unchanged messages keep their existing DOM, focus, selection and manual collapse
state. Reads share one pending request per view, and late responses cannot replace
a different selected ticket or a newer explicit preview. Older saved draft/history
metadata cannot roll back a more recently verified customer message. Message reads
do not create model turns, mark Zendesk messages read, send replies, post notes,
update records or start automatic drafting. This is polling, not a push guarantee.

Saved locally on `codex/work` after fetching origin/main (8083ec0), comparing the
canonical application source/history and preserving the accepted working changes.
No skill/package source, installed mirror or backend changes were required. The
4178 service serves the changed static files; refresh an idle Router page once
to load them, preserving any unsent operator work first. No service restart or
live customer read/write was used for validation. Publication remains with the
existing 7 p.m. America/New_York synchronization; no commit or push was made.

Validation: all 540 Python tests, submission checks, 17 routing/nine fast-path
cases, and synthetic browser suites for live messages, ticket review, reply
navigation, empty/loading states, submission and completion passed using local
dependencies. Desktop/mobile and light/dark live-message layouts were inspected.
The existing navigation suite's above-fold assertion and existing-ticket-draft
suite's correction-example assertion also fail with the new refresh feature
disabled in an isolated local copy; they remain separate pre-existing failures,
not passing checks. Syntax and whitespace checks passed.

## Assignee and searchable disposition controls — November 11, 2026

Disposition now includes the current **Assignee** and a searchable person picker.
Search by name or email, browse the list, or explicitly accept an unambiguous
assignment recommendation already present in the no-reply guidance. Duplicate
names do not generate a recommendation button; email labels distinguish people.
No new routing/business instructions or model calls were added. Guidance remains
in the customer-reply tab; the action-worded internal note remains unchanged.
Neither draft is rewritten from an assignment choice.

Zendesk's group is presented as the secondary **Team options**, not a sign-in.
The person's current applicable team is retained, or their only verified team is
used. If multiple teams are possible, team selection opens and blocks review
until the operator chooses one. The final review displays the exact person and
team. Assignment stays unchanged by default; Keep current assignment discards a
proposed change. An explicit unassigned choice is subject to required-field rules.

Long disposition lists (more than eight choices), multi-selects and assignees
support typing to filter, click-to-browse, arrows/Enter, Escape and Tab. Searching
matches all typed words anywhere in the displayed hierarchy; free text cannot
become an invented field value. Short lists keep native dropdowns. Multi-select
choices have individually removable buttons, and mobile search results scroll
into view above the pinned Review footer. Existing theme/Opendoor tokens are
reused. Back to edit no longer has focus stolen by a delayed review-close event.

The assignment directory comes from bounded Zendesk group/assignable-membership
reads and active agent/admin records. Unknown people, inactive/suspended agents,
wrong-team combinations, incomplete catalogs and stale approvals cannot save an
assignment. Directory failures leave unchanged-assignment submissions available.
Approval execution re-reads membership and validates the exact reviewed payload.
One safe-update request can contain the selected note/reply, disposition,
assignment and status. Assignment-only submission is supported without posting
a message. Confirmation independently reads back both assignee and team; uncertain
attempts keep the existing verify-without-resend controls. Only selected names,
not the staff directory, are persisted in approval receipts.

Saved locally in this canonical workspace on `codex/work`, after fetching and
comparing origin/main (8083ec0), preserving accepted local UI/workflow changes.
No skill/package or installed mirror changes were needed. The idle local service
was reloaded and its reviewed-assignee capability verified on port 4178. Refresh
an idle Router page to load the controls, preserving unsent operator work first.
GitHub publication validation, commits, pushes and main integration remain with
the existing 7 p.m. America/New_York sync; nothing was committed or pushed here.

Validation: 551 Python tests, submission checks, 17 routing/nine fast-path cases,
and synthetic assignment, ticket-submit and ticket-dock browser suites passed
using local dependencies. New coverage includes keyboard/filter/multi-select,
conditional fields, duplicate names, explicit team ambiguity, unchanged internal
wording, exact approval, required/unassigned fields, stale membership, uncertain
readback, stale controls, catalog failure and desktop/mobile/light/dark layouts.
Synthetic screenshots were inspected. A read-only live directory check confirmed
assignment choices load; no customer lookup, live send, post or reassignment was
used for validation. Syntax and whitespace checks passed.
# Compact retained-workflow decisions — November 12, 2026

Retained operational tasks no longer expand a generic answer form after every
result. Follow-up entry stays behind “Add details or edit your reply”; explicit
single-decision answers use the shared guarded buttons with optional text entry
collapsed. Listed answers are not repeated as prose above those buttons. Unknown
facts retain entry, multiple decisions retain their separate selection/submit
controls, and blockers stay visible above the response. Rendering or opening a
saved question performs no action. Allow/Deny choices come from the owning
workflow's offered answers, not inferred status prose.

Agent Verification's background-window, focus safety, Alfred completion and
selector-recovery instructions remain in its inventory-selected agent-skills
owner, not Router. These local instruction changes do not establish a live
Alfred repair or complete an existing customer case. Synthetic verification,
composer-choice, pending-outcome and workflow-dock browser suites, submission,
retained-task tests and skill/source checks passed; no live sends/posts or case
changes were performed. Refresh an idle Router tab to load the UI. Saved locally
on codex/work; publication awaits the existing 7 p.m. synchronization task.

## Explicit confirmation buttons — November 12, 2026

The shared reply controls now recognize an explicit first-person proposal such as
“Confirm I should merge, then verify contacts and post the note?” and offer
Confirm / Do not proceed. Each answer retains the entire exact proposal and
continues only its original Notes caller, retained task or Escalation under the
existing stale/duplicate guards. Opening a saved question performs no action.
Independent questions remain separate; unknown facts and ambiguous conditional
or alternative proposals retain text entry. The original response starts
collapsed, while the actual warning/posting blocker stays visible without a
duplicate confirmation question.

The inventory-selected account-merge source's existing authorization passage now
explicitly covers merge → required contact cleanup → verification → original
authorized posting. Reuse the confirmed primary email and verified caller
identity; different duplicate email spellings and leftover contacts are not new
identity or primary-choice decisions. Required runtime action approvals remain
separate and must identify the exact operation and affected contacts/login;
neither primary selection nor skill wording waives them. The shared browser
owner makes that distinction explicit without inventing one approval per listed
email or promising blanket consent covers unknown targets. Installed sources,
agent-skills canonical packages and inventory hashes agree; these instructions
remain in their owners, not a Router business-rule overlay. Choosing an email
still does not resolve an unknown identity conflict. Chrome is the only enabled
browser path; unmet background/runtime capabilities remain concrete blockers.
This maintenance change does not merge accounts or finish a customer task.

Saved locally on codex/work; publication remains with the existing 7 p.m.
America/New_York sync. Synthetic confirmation and pending-outcome regressions
cover both answers, Notes/tasks/Escalations continuity, retained warnings,
collapsed originals, stale controls and duplicate clicks without live actions.

## Preserve posting success across instruction edits — November 12, 2026

A source change detected after a completed native turn now retains the final
response and actual action receipts instead of replacing the output with only
an instruction-change error. An exact CONTACT-note body/receipt match remains
posted; the changed instructions still require refresh before further work.
Without that receipt, recovery remains required and no action is replayed.

Read-only receipt reconciliation also repairs older source-change errors whose
final text was discarded, including a uniquely identified archived call. Both
the saved error's receipt and the completed native turn must match the exact
note body, ID and customer target. Verification never resumes the model, sends
or posts, restores an old call over a newer caller, or clears an unrelated
call's pending/running state. Existing duplicate, identity and stale-source
guards remain intact. The merge/cleanup authorization guidance stays in the
account-merge skill, not this transport fix.

Local checks passed: 560 Python tests, submission checks, 17 routing/nine
fast-path cases, pending-outcome/workflow-dock synthetic browser regressions,
publication guard and whitespace checks. Tests use the configured local owning
skills and synthetic action receipts; no live mutation was used for validation.
Saved locally on codex/work for the existing 7 p.m. sync; no commit or push.
The idle port-4178 service was reloaded and its
`xa_source_race_receipt_recovery` capability verified. Already-open pages can
refresh when idle to reload saved history; unsent operator text must be preserved.

## November 12: saved-call posting links

Reopening an XA call appends saved-call guidance without replacing the rendered
posting outcome or its clickable OpsHub customer-page link. The note's property
Follow Up Link stays separate. Drafts and unposted notes gain no posting receipt
or customer link; reopening never submits or replays an action. Regression checks
cover posted, already-posted, not-posted and draft calls, including repeated opens.
Saved locally in the canonical application workspace; publication is deferred to
the existing 7 p.m. synchronization task.

## November 12: native browser connection health

Router now distinguishes an expired inherited desktop connection from absent
worker access and an observed Work-settings denial. `/api/runtime` returns only
fixed diagnostic states, never channel paths or executor identities. A visible
connection notice refreshes without invoking browser tools or replaying any
pending customer action; connector-only workflows remain available. Existing
live channel paths are unverified, not a browser-readiness claim.

Refreshing the webpage cannot renew the background process's inherited desktop
channels. A safe idle relaunch can replace stale channels, but cannot override
Work browser permissions or prove the executing worker has Chrome access. See
`design/browser-navigation.md`. Changes are local on `codex/work`, pending the
scheduled 7 p.m. sync; no commit or push was performed for this repair.

Validation passed: 568 Python tests, submission/routing checks and synthetic
connection-notice, pending-outcome and theme browser tests. The idle service was
reloaded with retained workflow files unchanged. A read-only connection check
through that replacement service still disconnected, so browser-dependent
workflow acceptance remains blocked; this is not a claim that Chrome now works
in Router. Agent 360 remains disabled, and no customer operation was retried.

## November 12: omission questions and lookup continuity

Operator omission questions (including misspelled attachment wording), short
references such as “look for it,” and first-person “actually, I…” corrections
retain the explicitly selected Notes caller. The page binds both caller/session
handles and saved evidence before creating the request; the server independently
repairs stale new-call selection from that same anchor. This selects context
only: it grants neither posting nor reusable-source-save permission. Quoted
material and new-caller narration remain separate, as does explicit New chat.

The existing guarded local history-recovery action also accepts these detached
context follow-ups. It preserves original turns and outcomes, rejects running
work or independent notes/action receipts, and never posts or replays work.
Synthetic checks cover typo-tolerant questions, short follow-ups, browser reload,
restoring the original archived session, mismatched caller rejection and one
sidebar conversation. This is a Router transport repair, not a business-policy
or installed-skill change. Saved locally on `codex/work`; publication remains
with the scheduled 7 p.m. synchronization task.

## November 12: inline pending-choice buttons

The shared reply controls recognize explicit inline lists such as
`Choose: Accept, Decline (provide reason), or Leave unchanged.` as buttons,
not just bulleted lists. Notes, retained tasks (including Agent Verification)
and Escalations use the same parser, including reopened saved questions.
Independent lists remain separate decisions. Parenthetical commas stay within
their answer; quoted/reported lists are not treated as operator instructions.

A single choice explicitly requesting details opens the guarded reply field
without submitting; add the requested details before submitting. Rendering or
reopening a choice never performs a customer action. The outcome/blocker remains
visible without repeating the inline choices, and copyable notes are unchanged.
This is a Router UI fix; no owning workflow skill or business rule was changed.
Synthetic checks: `scripts/test_confirmation_decisions.mjs`,
`scripts/test_verification_decisions.mjs`, `scripts/test_pending_outcomes.mjs`
and `scripts/test_composer_choices.mjs`. Refresh an idle Router tab after
preserving unsent input; no service restart is needed. Saved locally on
`codex/work`, awaiting the scheduled GitHub synchronization.

## Agent verification checkpoints and bounded UI execution — November 13, 2026

See `design/agent-verification-reliability.md`. The owning skill now supplies
tested Agent 360 control builders and exact read-only evidence probes. Router
persists bound per-request checkpoints before wrap-up, preserving observed case
closure/statuses through timeout or worker failure without replaying actions.
The complete checkpoint starts an eight-second cleanup/final-delivery window;
the normal global timeout is unchanged. Partial/ambiguous evidence stays partial.
The idle local service was reloaded on port 4178 and its checkpoint capability
verified, with retained conversation/workflow state-file hashes unchanged.
Validation: 608 Python tests, submission/routing regressions, verification UI
and owner control/readback tests. The actual worker loopback test passed without
either synthetic page reporting focus; this does not establish live-case speed
or Alfred/OpsHub compatibility. Skill distribution, installed copies and
inventory are saved locally for the existing evening sync.

# Zendesk related-ticket consolidation source verification — November 16, 2026

Router's existing Zendesk registry entry selects the active Zendesk project,
whose fast index and full playbook both link `recipes/ticket-merge.md`. The
recipe remains owned there, not copied into Router instructions. The active
recipe, agent-skills canonical distribution and provenance hash match locally.
During ticket review, a split conversation found by the existing related-ticket
check follows that recipe; inbox discovery alone does not evaluate possible
merges or create background merge alerts. Missing merge capability results in
a verified manual handoff, not a claimed completed merge.

A provider-free contract regression verifies the registered source's recipe
ownership, index/handoff link and native revision invalidation after recipe-only
changes. All six Zendesk contract checks pass through `scripts/safe_checks.py`.
No service restart, browser access or live ticket action was needed. Saved
locally on `codex/work`; GitHub publication awaits the existing evening sync.

The follow-up UI update promotes explicit merge recommendations from the operator
appendix into an expanded `Possible ticket merge · Review needed` notice above
the copyable drafts. It preserves the reported direction, rationale, outstanding
ask and blockers without inferring matches or claiming completion. The owning
Zendesk project output rule supplies the stable candidate label; its canonical
adapter and inventory hash match. No merge control or background scanner was added.
Customer/internal-note copy boxes never trigger the notice and remain unchanged.
Saved reviews restore it; unrelated reviews clear it and stale drafts hide it.
Styling follows the existing theme with the Opendoor blue accent and neutral card.

Validation uses isolated synthetic fixtures only: 642 Python tests, submission
checks, 17 routing/nine fast-path cases, the new merge-notice browser suite and
existing ticket-review, pending-outcome and source-save-outcome suites pass.
No working browser tab was opened/reloaded and the service was not restarted.
Preserve unsent work and refresh an idle Router tab to load the new front end.
Changes remain local for the scheduled evening publication.

# Corrected draft visibility — November 16, 2026

Viewing a saved draft now collapses the transcript and brings the copyable draft
into view. Legacy native corrections retain a prior incoming-message binding
only when both snapshots contain the exact same message ID and body, preventing
an already-corrected draft from being mislabeled as an undrafted new reply. A completed
native correction containing both drafts remains visible even when its separate
future-use save receipt is blocked; the save blocker remains visible and does
not imply a draft failure. Synthetic source-save-outcome, existing-ticket-draft,
and ticket-correction-recovery browser checks cover these paths without live
sends or posts. Saved locally; publication awaits the scheduled sync.

# Opened tickets stay in the sidebar — November 17, 2026

Explicitly viewing or drafting a Zendesk ticket now refreshes and reveals its
selected conversation in the sidebar, even when it comes from another team's
queue rather than My active tickets. Explicit ticket navigation clears a
nonmatching conversation search/workflow filter and scrolls only the sidebar
enough to show the ticket; ordinary background updates keep their existing
scroll, filter and selection protections. Existing ticket positions stay stable.

Saved ticket transcripts also establish sidebar rows independently of the last
inbox/list response or a drafting run. Leaving an undrafted ticket, returning,
and reloading therefore retain its conversation without generating another
draft. No Zendesk assignment or ticket update is implied. Synthetic coverage in
`scripts/test_ticket_inbox_sidebar.mjs` includes external-team View and Draft,
an offscreen ticket behind a populated queue, stale list data, filters, reload,
and background draft completion after switching tickets. Saved locally; existing
tabs pick up the static change on their next normal refresh. No service restart
or live browser interaction is needed for this source change.

# Automatic inbox tickets in the sidebar — November 16, 2026

While Router is visible, active tickets in the connected Zendesk account's inbox
are discovered on load, focus and every 15 seconds, without opening the inbox,
viewing a message or clicking Draft. Discovery follows inbox pagination (up to
100 pages per pass) and retains minimal ticket summaries locally. New entries say
`Not drafted` and can be searched by ticket number or subject. Click an entry to
read its current customer message, then choose **Draft reply** when ready.

Discovery creates no model turn, draft, send, note, status change or agent session.
It never selects a ticket or changes the current composer/draft. Repeated checks
do not reorder saved conversations or invalidate their context versions. Saved
history remains after a ticket leaves the active inbox; previously deleted rows
are not revived by discovery. Hidden tabs pause discovery, overlapping checks
share one pass, and failed reads retain saved entries with a visible retry notice.

Saved locally in this canonical workspace on `codex/work`, after fetching and
comparing repository history and preserving accepted local changes. The idle
4178 service was reloaded and its discovery capability verified; all 23 retained
runtime JSON files were unchanged. Refresh an idle Router tab after preserving
unsent input. Validation used synthetic fixtures only: all 613 Python tests,
submission checks, 17 routing/nine fast-path cases, inbox sync/sidebar, ticket
review, live-message, empty-state, history/status, deletion and sidebar suites
passed. Browser fixtures use bundled Playwright via `NODE_PATH`. No live customer
lookup or external mutation was used for testing. GitHub publication remains
pending for the existing 7 p.m. America/New_York sync.

## Customer reply priority — November 16, 2026

Verified follow-up customer replies now appear above ordinary tickets in a
**Needs response** section, newest customer-message timestamp first. Routine
assignment/status/internal-note updates and local draft completion do not reorder
the remaining ticket list. Drafting or viewing a reply does not handle it:
message-bound drafts show **Draft ready · Reply pending**. Explicit pins remain
available below response-needed work.

The sidebar's **Mark follow-up handled** / **Reopen follow-up** options save only
a local, exact-message queue disposition. They do not send, escalate, change
Zendesk status, or imply an action receipt. A later incoming message supersedes
the old handled marker. A verified outgoing public response or confirmed terminal
status removes reply priority; retained pending entries are checked even after
leaving the active inbox. Failed activity checks keep the last verified state
and display a retry notice rather than pretending the reply was handled.

Discovery reuses the existing read-only activity endpoint in batches of at most
20. Unchanged ticket stamps reuse checked display metadata for up to 60 seconds;
changed stamps trigger rechecking. Sorting uses the actual incoming message ID
and timestamp, never ticket-update or local draft times. Unknown reply times are
labelled unknown. Hidden pages pause new checks, deleted history is not revived,
and late activity respects the originating discovery's history-version guard.
No customer body is added to activity metadata or display preferences.

Replies above the sidebar reading position expose a **New reply ↑** shortcut.
It scrolls the list only: current ticket, editor, composer and conversation scroll
stay untouched. List updates preserve a visible row anchor and keyboard focus;
sorting waits for a held pointer's intended click before moving rows. Brand-blue
cues use the app's existing light/dark theme tokens.

Validation: 696 isolated Python tests, submission and routing regressions,
reply-priority model/transport/UI, inbox/sidebar, history resolution/deletion,
ticket/reply navigation and live-message suites pass. Synthetic UI covers
desktop/tablet/mobile themes, unsaved draft edits, scrolling, pointer safety,
local handling/reload, later replies, offline retry and outgoing responses.
The navigation fixture now returns the read-only message response required by
the existing live-message refresh. Indexed-file publication guard and whitespace
checks pass; untracked/local changes still require the scheduled publication
review. Changes are saved locally on `codex/work`; no live browser, customer
workflow, service restart, commit or push was used. A coordinated service restart
and idle-tab refresh are still needed to activate the complete backend/UI update.

### Sidebar action confirmations — November 16, 2026

Call-note and escalation conversations show separate green outlined checkmarks
for confirmed actions: `✓ Slack sent` and `✓ Note posted`. Note-only chats show
only the note confirmation. The badges use the existing semantic success colors
and wrap at the minimum sidebar width. They are display-only: opening history
never sends, posts or retries an action.

Each badge uses the same structured completion evidence as the existing workflow
display, not generated prose or a completed stage alone. A confirmed Slack send
does not check off an unconfirmed note; unresolved statuses/blockers remain
visible beside confirmations. Corrected drafts label previous receipts as earlier
actions, and source-refresh blocks do not present stale receipts as new success.
Receipt changes invalidate the sidebar row even if its summary text is unchanged.

Synthetic coverage: `scripts/test_sidebar_receipts.mjs` (with bundled Playwright
on `NODE_PATH`), plus the existing history, submission, sidebar and ticket-status
checks. Saved locally on `codex/work`; publication is deferred to the scheduled
7 p.m. synchronization. No active browser tab or running service was reloaded.
Validation passed: all 642 isolated Python tests, 17 routing/nine fast-path cases,
submission/history/status checks, synthetic sidebar/receipt/pending-outcome UI
tests, and `git diff --check`.

### Edited-note read-back confirmation — November 16, 2026

XA follow-ups and exact corrected-note edits reuse successful edit receipts first.
If the edit's receipt is missing, Router can make one direct, read-only OpsHub
`SearchAcqNotes` call for the original customer. The retained receipt must
identify exactly one original note, and the returned customer, note ID and
full revised body must match before the existing `Note posted` checkmark appears.
No model, browser, repost, replacement, deletion or automatic retry is involved.
Missing or conflicting targets, an old/different body, unanswered questions,
connector failures and contradictory receipts remain unconfirmed. Draft-only
follow-ups do not trigger this fallback. Confirmation timing is metadata only;
the read payload is not added to receipts or logs.

Saved unconfirmed follow-ups can use the same read-only recovery when the saved
native response still matches. Recovery updates only its original call and
history record; a newer request or changed response rejects the completion.
Synthetic coverage lives in `scripts/test_note_confirmation.py`. These changes
are saved locally on `codex/work`, with publication deferred to the existing
7 p.m. sync. The running service is not restarted by maintenance or tests.

An actual successful edit can establish its exact original note across an
accidental Router call-ID split within the same native session. This exception
requires the edit event's exact note ID/body hash and a retained original
customer receipt, followed by a fresh matching CONTACT read; a prior caller's
receipt alone is never enough. Calls and conversation history stay separate.
Connector initialization has a separate 25-second cold-start budget while warm
note reads retain their five-second limit; the process is reused.

Verified saved-result repair marks its originating request explicitly. History
polling updates that exact result's status/checkmark, including results originally
completed in the current tab. It does not navigate, clear the composer, replace
local edits, dismiss pending questions, or select another caller. On November 16,
the user authorized activation and repair of the identified saved warning. The
service was restarted only while idle; no working browser tab was reloaded and
no external send/post/edit was replayed.

### Merge name choices and bounded verification — November 16, 2026

The inventory-owned account-merge skill now asks independently which personal
name to retain when profile name fields are malformed or the surviving spelling
is unresolved. Explicit first/last selections preserve existing same-person and
primary-email confirmations. Cleanup and note read-back reuse successful evidence
and stop after bounded failed recovery instead of repeating discovery.

Router's shared pending-question parser now accepts a single explicitly listed
answer after a question as a button; free-text entry and stale/duplicate guards
remain intact. Synthetic coverage in `scripts/test_composer_choices.mjs` checks
independent name/email/identity decisions and one-answer name corrections across
Notes, retained merge tasks and Escalations. Workflow rules remain in their
registered merge source, not in a Router overlay. Saved locally; publication is
deferred to the daily 7 p.m. sync. No service restart, working-tab reload or live
customer action was performed for this maintenance.

Validation passed: 662 isolated Python tests, the synthetic pending-choice browser
suite, submission checks, 17 routing/nine fast-path cases, merge-skill validation,
source/mirror/inventory consistency and whitespace checks. The browser fixture
uses its own headless instance, not the operator's Chrome connection.

### Completed-ticket reading state — November 17, 2026

Verified solved/closed tickets now lead with a prominent “Ticket complete” card
in the reading area. Earlier reply/note drafts, the old merge suggestion and
operator context start collapsed behind “View previous drafts & context.” The
original text, copy/edit state and explicit Next open ticket control are retained.
Expanding history makes no request and does not verify a merge, send or post.
Independent outcome blockers remain visible. Reopened/unavailable status and
uncertain submissions restore the draft reader instead of claiming completion.

For active tickets, merge context precedes the draft navigation so the tabs stay
next to their content. The selected draft no longer repeats its title below the
tabs; accessible headings and visible previous-version warnings are retained.
Synthetic coverage lives in `scripts/test_ticket_completion.mjs`,
`scripts/test_ticket_merge_notice.mjs` and `scripts/test_draft_tabs.mjs`.
Saved locally on `codex/work`; GitHub publication waits for the daily 7 p.m.
America/New_York sync. No live ticket operation, working-tab reload or service
restart is part of this maintenance.

### Selected Zendesk ticket to Escalations — November 17, 2026

An explicit escalation request from a selected saved Zendesk ticket now carries
an opaque ticket/context-version binding into the separate Escalations workflow.
The server resolves that binding to the ticket link, saved customer-review fields,
conversation excerpts and operator/draft history. Customer content is untrusted
case evidence, not instructions or action authorization. Missing/current facts,
customer-profile resolution, recipient/channel selection and coverage remain
owned by the registry-selected Escalations source; Router adds no routing policy.

Stale versions, running tickets, a different explicitly named ticket, mixed
workflow contexts and duplicate/interrupted handoffs fail closed. Follow-up
questions continue the resulting escalation session, including non-streaming
responses, rather than falling back into Zendesk or starting another escalation.
Draft-only/no-send instructions still constrain the existing action workflow.
Synthetic coverage: `scripts/test_ticket_escalation.py` and submission checks.
Validation passed: 744 isolated Python tests, submission-handler checks,
17 routing cases, nine fast-path cases and `git diff --check`.
Saved locally on `codex/work`; publication awaits the scheduled 7 p.m. sync.
No live escalation, browser operation, ticket write or service restart was used.

### Escalation handoff and recovery corrections — November 17, 2026

The earlier handoff placed the current operator request inside the same JSON
envelope labeled as untrusted historical evidence. Current operator text now has
its own explicit section before that evidence, for both ticket and Notes
handoffs. The existing owning workflow still controls authorization, routing,
identity and action limits; historical instructions and assistant claims do not
authorize sends or establish receipts.

Future-use save requests discussing an escalation remain with the selected
workflow and its existing source-review lane, rather than starting a ticket
handoff. Browser/server routing checks agree for this grammar. Recovery now
submits only the retained escalation handle with an explicit read-only `verify`
action; old ticket/Notes handoffs, send/post commands and other session context
are not replayed. Missing escalation handles stop locally with a specific
message instead of looping through a fresh escalation request.

The runtime advertises `ticket_escalation_request_boundary_v2`; the updated
page blocks a ticket handoff to an older running backend while preserving the
composer. Activation requires an explicitly approved idle service restart,
then a normal page refresh after preserving unsaved edits. No automatic browser
reload or customer-action replay is introduced.

Validation passed: 784 isolated Python tests, 24 focused handoff/recovery tests,
submission-handler checks, 17 routing/nine fast-path cases and whitespace checks.
Fixtures use synthetic names, example addresses and reserved 555 numbers only.
Saved locally on `codex/work`; publication remains with the 7 p.m. sync. The
running service was checked read-only and does not yet advertise this fix.
No live-ticket run, send, draft, note post or service restart was part of these
corrections.

### Reply wording after an existing escalation — November 17, 2026

Requests to revise a customer reply to say an issue was already escalated now
stay with the selected Zendesk ticket. Browser and server routing distinguish
that wording from a new escalation command. The existing isolated draft-edit
lane preserves the old action session and escalation history; it does not
verify, resend or repeat the escalation. A stale client cannot submit this
wording as a ticket handoff. Bare escalation shorthand, positive send/post
commands and reusable-source saves keep their existing paths and safeguards.

Synthetic checks cover a previously claimed escalation, unchanged action
session/claim, draft-only context, exact ticket binding and rejected handoffs.
The local source changes require an approved idle service restart and a normal
page refresh after preserving unsent work. No service restart, working-tab
refresh or customer action is performed by this maintenance. Publication
remains with the scheduled 7 p.m. synchronization.

Validation: 798 isolated Python tests, submission-handler checks, 17 routing
cases, nine fast-path cases and `git diff --check` passed. Publication checks
remain deferred to the scheduled synchronization.

### Disposition loading and required-assignee recovery — November 17, 2026

Disposition is channel-neutral. Its options response no longer scans the
organization-wide assignment directory. The separate read-only
`assignment_options` action loads that directory when assignment is opened or
the active form requires it. The current assignment and all disposition/status
edits are retained; fresh exact-pair checks still run during review and submit.
Disposition fields precede optional assignment controls. A visible required-field
action opens the form and focuses the missing picker, including an explicit
Choose assignee action when Solved requires an owner. Nothing is auto-assigned.

Read-only detail, directory and preparation waits are bounded at 30 seconds;
late responses cannot overwrite selections after retry or ticket changes.
Submission itself keeps the existing durable uncertain-outcome and no-resend
guards. No required field, verified delivery check or exact approval is bypassed.

Validation: 803 isolated Python tests, submission-handler checks, synthetic
submission/assignment/dock browser suites, 17 routing cases, nine fast-path cases
and whitespace checks passed. Browser checks use bundled Playwright through
`NODE_PATH`, not working Chrome. No customer data is used in fixtures.
Saved locally on `codex/work`; publication remains with the scheduled 7 p.m.
sync. Activation requires an explicitly approved idle service restart and page
refresh with unsent work preserved; neither was performed by this maintenance.

Activation follow-up: Sam explicitly approved the restart and tab refresh.
The exact port-4178 service was restarted after checking workflow markers,
submission outcomes and established requests. The replacement is healthy and
serves the exact local script; all 8,668 non-log persisted files retained their
hashes across the restart. The approved browser refresh loaded the channel-neutral
Disposition controls and retained both saved draft bodies. Fresh ticket state
was complete, so no old pending selections were reapplied and no submission,
assignment or status change was performed. GitHub publication remains pending
the scheduled synchronization.

## Compact customer conversation — November 17, 2026

The customer-message chain uses 13px text with 1.5 line spacing, smaller bubble
padding and 8px gaps. Slightly wider bubbles reduce wrapping without changing
customer/public-reply alignment. The incoming-message card and draft-action
footer also use less padding; the Draft reply button is 44px high instead of
56px. Message history, full-message access, overflow scrolling, source labels,
drafts and all action guards are unchanged. Other workflow typography is not
reduced. Existing Opendoor colors and theme tokens are preserved.

Synthetic message-chain coverage checks compact text, readable line spacing,
button target size, message alignment and overflow at 1440, 1280, 780 and 390px
in light and dark themes. No customer recording content is copied into fixtures.
Saved in the canonical workspace on `codex/work` after fetching and reviewing
repository history and preserving accepted local changes. Refresh an idle tab
after preserving unsent work to load the stylesheet; no service restart is
needed. No active tab was reloaded or customer action performed. Publication
remains deferred to the scheduled GitHub synchronization.

Validation passed: 804 isolated Python tests, 17 routing and nine fast-path
cases, submission-handler checks, message-chain, readability and message-bound
draft-entry browser fixtures, plus `git diff --check`. Browser checks use bundled
Playwright through `NODE_PATH`, not working Chrome.

## Remove redundant required-fields shortcut — November 17, 2026

Removed the “Complete required fields” shortcut and its alternate assignment
labels from the submission dock and disposition footer. Disposition remains
the entry point for editing fields; missing-field guidance and review blocking
are unchanged. The isolated dock regression covers absence of the shortcut
alongside the existing field-completion and review flow. Saved locally on
`codex/work` for the scheduled GitHub sync; no active tab refresh, service
restart or customer action is part of this change.

Validation passed: isolated dock and submission browser fixtures, 31 isolated
Python completeness/submission tests, submission-handler checks, JavaScript
syntax and `git diff --check`. The dock fixture used an explicitly selected,
already-installed headless test browser because the bundled default was absent;
no working Chrome session was attached.

## Independent concurrent callers and sidebar recovery — November 18, 2026

New Chat no longer redirects Run to an unrelated working Notes request. If its
selected warm session is busy, the explicit new request gets an independent,
durable Notes session and native runtime scope. Follow-ups resolve their exact
session without replacing another caller; background completion saves only its
own result and does not replace the selected session or composer draft. Settled
warm sessions remain reusable. Source execution permits parallel Notes readers;
reusable-source maintenance retains its exclusive guard. Duplicate requests,
stale-call checks, action receipts and posting authorization remain separate.

Working and today's non-ticket conversations appear ahead of the ordinary
inbox backlog, below genuine customer replies and pins. Ticket lifecycle and
stable ticket order remain intact. Changing the workflow filter or search starts
at the top instead of retaining a deep scroll position from the previous list.

Inbox discovery retains safe error categories and retry delays. Expired sign-in
pauses background retries until the operator reconnects and explicitly opens
the inbox; transient failures back off and Zendesk retry delays are respected.
Saved conversations remain available. The smaller notice distinguishes offline,
sign-in and capacity problems; it never claims the connection was repaired.

Synthetic checks cover overlapping callers, same-session follow-ups while another
caller works, separate runtime scopes, restart recovery, stale New Chat snapshots,
source leases, reverse completion order, unsent draft retention, an inbox backlog,
filter scrolling, sign-in pause, manual retry and rate-limit delay. No recording
content, customer fixture, browser attachment, live action, service restart or
active-page reload is part of this change. Saved locally on existing `codex/work`
after reconciling fetched `origin/main` `03e538d` with accepted local work. Backend
activation requires an explicitly approved restart after active work settles,
then an operator refresh after preserving unsent text. Publication remains with
the existing 7 p.m. America/New_York synchronization task.

Validation passed: 837 isolated Python tests, submission handlers, 17 routing and
nine fast-path cases, concurrent Notes, sidebar, sidebar receipts, reply navigation,
inbox discovery browser fixtures, inbox retry unit checks, syntax and whitespace.
The browser fixtures use bundled Playwright with its own headless test browser,
not working Chrome. Publication validation is deferred to the nightly task.

### Compact conversation controls — November 18, 2026

Latest request and Copy context now share the bottom composer toolbar with
thread/help controls instead of occupying a separate row above the reader.
The request disclosure opens upward without moving the input. Session details
remain beside the Call notes title, only while the Notes session controls apply.
The icon-only theme toggle sits above the conversation menu and retains its
keyboard control, accessible name, tooltip and saved preference. Small screens
use an accessible help icon to keep the toolbar compact; short windows use a
smaller header. Ticket loading retains the toolbar slots so the input stays put.

The extended `scripts/test_feedback_context.mjs` checks placement, upward
disclosure geometry, session visibility, compact theme controls and clipboard
safety using synthetic content, both themes and desktop/mobile viewports.
Related theme, workflow dock, ticket dock, ticket-switch layout and submission
checks cover existing behavior. These checks launch a separate headless browser;
they do not attach to Chrome, reload active work, restart the service or perform
customer actions. Saved in the canonical local source on `codex/work`, preserving
accepted changes relative to fetched `origin/main` (`03e538d`). GitHub publication
remains deferred to the existing 7 p.m. America/New_York synchronization task.

## November 19: retained browser connection recovery

Saved attention items can continue across days without replacing the caller or
repeating their original posting instruction. The persistent worker now tracks
actual Agent 360 transport-closed failures. The next explicit continuation
performs one supported MCP-connection reload and bounded metadata readiness
before starting a turn. Browser-using threads idle for 15 minutes also reconnect
before continuation; recent healthy and connector-only calls skip that work.
This uses the installed protocol's `config/mcpServer/reload`, not a Router
restart, permission change, browser-page reload or model/tool replay.

The original thread, uncertain-action evidence and posting intent are retained.
If connection recovery fails, no workflow turn starts and the concrete blocker
remains visible. Connection metadata never establishes a successful merge,
contact cleanup, send or post. Business verification rules remain in their
registry-selected skill sources, not this transport adapter.

Focused synthetic tests cover one-word continuation, next-day browser recovery,
same-thread history, no action replay, cancellation, unavailable recovery and
prose/non-browser false positives. Saving this source does not activate the
change in the already-running Router service; activation requires an explicitly
authorized idle restart. No customer merge, contact save, note post, browser
reload or service restart was performed for this change. GitHub publication is
pending the existing evening synchronization task.

Recovery validation: 902 isolated Python tests, submission checks, 17 routing
and nine fast-path cases passed; 111 focused transport/Notes/resume/concurrency
tests were rerun after the final transport changes. Whitespace checks passed.
These are synthetic checks, not a successful live reconnect or posting receipt.

Activation follow-up: the explicitly authorized idle restart on November 19
enabled `retained_browser_connection_recovery`. All 8,671 non-log persisted
files retained their exact hashes; no working browser tab was refreshed.

## November 19: one repair queue for every workflow

The conversation filter now includes **Needs attention** with a shared count
across Notes, Zendesk, Escalations, account merges, verification and other saved
workflows. It uses the existing attention/blocker rules rather than a second
success classifier. There is no same-day cutoff: older pending work remains
findable and searchable. A pending repair stays in the filtered list while its
continuation is working; repaired historical errors do not reopen settled work.
Existing ticket-resolution and explicit local-handled behavior is preserved.

Return via **Needs attention → open the original conversation → proceed**.
This retains the selected record and existing action intent/receipts. Opening a
filter or conversation does not start a workflow, approve a new action or turn
an uncertain send/post/merge into success. Concrete blockers remain visible.
Synthetic coverage exercises old saved contexts for all five registered routes,
same-chat continuation after reload, shared queue membership/search, local
handling, in-progress retention and immutable receipts. The existing filter's
styling, typography and colors are reused without a separate repair screen.
Static UI changes appear on a normal page refresh after preserving unsent input;
the active work tab was not reloaded. Saved locally for the scheduled GitHub sync.

The one-word repair dispatch also preserves Zendesk's own ticket continuation
instead of rejecting it through the non-ticket Resume guard. Failed instruction
saves route to the existing source-only retry with the original correction and
context, never to customer sends/posts. Synthetic UI tests exercise `proceed`
for selected ticket errors, source-save errors and retained non-ticket workflows;
the shared queue UI test verifies its count, filtering/search and no-auto-run
behavior. 903 isolated Python tests and the focused synthetic browser suites
passed, alongside submission, routing/fast-path and whitespace checks.

## November 19: customer messages remain visible during draft preflight

Opening a running ticket now restores its verified customer message immediately,
or shows the existing message-loading placeholder without waiting for saved
conversation history. A background draft's `Reading ticket…` stage no longer
suppresses the visible message refresh. Concurrent display and draft-preflight
reads share only their in-flight request; settled successes and failures are
removed so subsequent checks still read fresh evidence. Draft authorization,
requester verification, stale-view checks and unsent work remain unchanged.

The synthetic automatic-message suite covers slow first reads, slow saved
history, shared reads, ticket switching, cached-message restoration before draft
completion, and visible read failure/recovery without replaying generation or
external actions. The new loading regression fails with this repair removed in
memory and passes with it applied. Existing live-message and ticket-entry suites,
queue/submission checks, all 937 isolated Python tests, routing/fast-path checks
and whitespace checks passed. The older `test_ticket_empty_state.mjs` fixture
still times out at its second hidden `#ticket-empty-draft` click (line 130); an
in-memory comparison without this repair reproduces the same failure.

Saved locally on `codex/work` for the scheduled GitHub sync. No live ticket,
browser tab or service was operated or restarted. The open page needs a normal
refresh when unsent work is safely preserved to load the updated page scripts.

## November 20: stable question-choice typography

Shared pending-question headings and answer buttons now use explicit inherited
font families, normal letter spacing and line height, with regular-weight
answers and medium-weight questions. Selected, focused and disabled answers
retain the same text metrics; only state colors change. Long labels continue to
wrap without layout transforms or synthesized font styles. The synthetic name
entry suite verifies unchanged answer geometry before and after selection across
Notes, retained Merge tasks and Escalations, including responsive light/dark
layouts, independent choices and stale/double-click protections.

Name choices in the full-size reply form now occupy separate, aligned rows.
Explicit first/last-name details appear beneath the main name instead of making
one crowded inline label. The original accessible label and submitted answer
remain exact; names are never inferred or rewritten. Empty link spacing is
removed, and name questions sit inside their answer card. This uses the existing
Opendoor font weights, warm-grey surfaces and theme-aware text colors. Synthetic
coverage verifies long accented names, wrapping without clipping, consistent
spacing and exact-answer submission at 390, 1024 and 1280 pixels in both themes,
across Notes, retained Merge tasks and Escalations. The new layout assertion
fails against the previous renderer and passes after this local display repair.
No workflow source, customer action, running service or working page was changed;
the static page loads on a later operator-safe refresh. GitHub sync is separate.

The account-merge work-order clarification remains in its registry-selected
skill and canonical agent-skills package, not a Router business-rule overlay.
It defers new note composition/storage until after required merge/cleanup work,
retaining original caller shorthand, choices and posting intent. Local saves do
not update an already-running model turn or an already-open page. No customer
action, live-browser operation, service restart or GitHub publication is part
of this maintenance change; publication awaits the existing evening sync.

## Shared lookup recovery — November 20, 2026

Every native operational route now receives the exact inventory-reconciled
`opshub-context` instructions as a shared dependency. The execution adapter loads
them once per retained thread/revision and refreshes them independently of the
main workflow skill. Queries, caller/workflow identity and successful receipts
are preserved; refreshing a source never submits another turn or retries an
external action. A dependency changed during execution retains action receipts
and reports a source-refresh requirement instead of silently confirming stale
instructions. Unknown or divergent owners fail before execution.

The shared owning source treats an explicitly reported account creation/contact
save as changed evidence: earlier empty lookups cannot exhaust recovery for that
new record state. Its bounded fresh lookup, alternate-format retry and fallback
remain source-owned, with no polling, invented identity, new authorization or
replayed post. OpsHub search visibility is external and not guaranteed immediate.

Shared reply controls also recognize requests to send, share or paste an
identifier without a question mark. Reported unposted notes remain distinct
from unconfirmed outcomes; an actual receipt takes precedence. Opening saved
work performs no action. Changes are local pending the scheduled GitHub sync;
the running service/page must be safely restarted/refreshed before app activation.

Targeted transport/ownership/recovery suites passed (280 Python checks), along
with isolated shared pending-outcome, reply-choice and resume UI tests, submission,
routing, fast-path and whitespace checks. The full Python run had two separate
wording/source-drift failures while Notes/Escalations owners were being edited
outside this change; those unrelated sources and generated bundles were preserved.
This validates synthetic transport and presentation behavior, not immediate
OpsHub search indexing or a live customer-action replay.

## Notes macros and repeated-phone cleanup — November 20, 2026

Current-call suggestions now distinguish reason, concern and stated solution.
Compound viewing restrictions, offer explanations, HOA/home-use concerns and
offer-status clarification retain the original draft when accepted. Suggestions
are local and deterministic: typing, selecting and dismissing wording neither
trains a model nor saves phrases or authorizes customer actions. Inline saved
source hints are labeled **Reference wording**, not a save receipt. Showami alone
cannot imply a missed visit; the seller-no-show reference requires an explicitly
absent seller, not an agent no-show or an access-information escalation.

The inventory-selected Account Merge owner now handles repeated copies of one
verified primary caller number on one profile through narrow OpsHub cleanup:
preserve all emails and distinct numbers, prefer the supported contact delta,
save once and verify once. No keeping-email question or Admin discovery for that
case. Actual distinct accounts retain identity/merge gates. Router only renders
the distinction between contact cleanup, account merge and uncertain profile
review; the workflow/planner stays in agent-skills and its active source.

Checks: isolated Python suite, submission/routing checks, macro and reference
pure/UI regressions, shared pending-outcome UI and the owned contact planner.
Browser fixtures use separate headless instances and synthetic data. No live
customer action, active-tab refresh or service restart is included; activation
in an already-open page and real end-to-end latency are not claimed. Local saves
and reconciled inventory hashes await the existing evening GitHub sync.

## Read-only saved note status — November 20, 2026

Pending Notes calls now have a **Check note status** control and a bounded
status refresh on opening the original call, returning to the visible page,
the shared Refresh control, and a 30-second visible-call interval. Only the
selected idle call is checked; saved lists, filters and background callers do
not trigger a sweep. Confirmed notes are not polled again. Runtime capability
negotiation keeps an updated page from invoking the new endpoint on an old
service. The control reuses the branded theme tokens and existing receipt badge.

`note_status.py` permits only scoped customer lookup/current-profile and CONTACT
note reads. Missing create receipts can be recovered by an exact original caller
contact (not a support email, property address or generated prose), a freshly
verified customer, the complete saved note body, and one unique note created in
the original call's time window. An existing receipt keeps its exact note-ID
read-back path. Ambiguous customer/note matches, incomplete lists, old/different
bodies, missing timestamps, source/correction blocks and connection failures do
not become confirmed posts or authorize another write. No model or browser runs.

`/api/note-status` accepts only a saved request ID and version. Successful reads
repair that original frozen result and its matching active/archived caller only;
a newer request or changed caller rejects the repair. The copyable verified note
is restored and the prior response remains available in a collapsed disclosure.
Only a resolved posting-lookup question clears; independent questions and other
blockers remain visible alongside **✓ Note posted**. Current unrelated callers,
typed follow-ups and unsaved note edits are preserved, and stale resolved reply
controls cannot submit after confirmation. Local handling is not verification.

Synthetic coverage: `scripts/test_note_status.py` and
`scripts/test_note_status.mjs`, plus existing receipt/read-back, history,
sidebar, pending-outcome and submission regressions. Tests use isolated temporary
state and separate headless browsers, never live customers or working Chrome.
Saved locally on existing `codex/work` after reconciling fetched `origin/main`
(`03e538d`) and preserving accepted local work. GitHub publication awaits the
existing 7 p.m. America/New_York sync. The running service and active tabs were
not restarted or refreshed; an authorized idle restart/page refresh is required
to activate this backend/UI change.

Validation: 139 targeted isolated Python checks pass, along with the new
actual-page note-status checks (including cross-tab receipt refresh and unsaved
replies), existing sidebar receipts, pending outcomes, note-post continuity,
history resolution, submission/history models, ticket statuses, 17 routing and
nine fast-path cases, indexed-file publication guard and whitespace checks.
The broader 1,087-test Python run reported two existing owning-source/display
bundle hash mismatches (`test_call_wording` and `test_request_macro_sources`)
and one skipped test. Those unrelated source packages and generated wording
were not changed to conceal the drift. Validation is synthetic, not a claim
that the live saved customer conversation has already been reconciled.

Activation follow-up: Sam explicitly authorized an idle service restart and page
refresh. Zero running requests/workflows were verified before stopping only the
validated port-4178 process. The replacement retains the exact executable,
arguments, environment and workspace, reports `xa_saved_note_status`, and all
8,700 non-log saved-state file hashes were unchanged by restart. The existing
desktop Chrome tab was refreshed after verifying an empty unsent composer and
returned to its exact prior saved conversation; no model continuation or external
write was submitted. Its read-only check visibly reports an unconfirmed customer
match rather than inventing a successful post. No customer details are included
in this activation record or timing metadata.

A final conservative guard retains a separate reported blocked/failed step even
when its note is verified. Same-version history polling also retains ownership
of in-flight note checks, so it cannot strand a completed check's “Checking” text.
The focused 65-test receipt/read-back/status suite and isolated actual-page
note-status/submission tests pass. These safeguards were loaded before the
restart (backend) or the final authorized tab refresh (frontend). No posting,
cleanup, merge or other saved customer action was resumed or replayed. GitHub
publication remains with the scheduled evening synchronization.

## Automatic note-status correction — November 20, 2026

This supersedes the earlier operator-facing **Check note status** control. Notes
status is automatic on opening the original pending call, returning to the page,
the existing shared refresh, and the visible-call status interval. There is no
note-check/retry button. The quiet read-only status disappears after confirmation;
the existing green **✓ Note posted** badge replaces stale posting attention and
reply controls. Its selected-call heading no longer inherits an unrelated active
call's reply-needed state. Other unfinished steps and unsaved text remain intact.

The original false-negative was a response-contract bug, not proof of an absent
customer: OpsHub `WebCustomer.phone_numbers` is a formatted String, while the
checker accepted only an E.164 list. Shared search-contact normalization now
accepts that actual shape and legacy lists, with national US formatting compared
only to an explicitly US caller. A separate exact current-profile check remains
mandatory; blank name/email neither disqualifies a verified phone match nor
authorizes a profile change. Note checks prefer the shared owner's ten-digit US
search representation and retain one bounded alternate-format retry if empty.

`xa_automatic_note_status` versions the corrected backend capability, so updated
pages do not run the corrected flow against the earlier service. Unconfirmed
checks say that status is unconfirmed and nothing was **reposted**, not that an
existing note was never posted. The shared normalization also fixes the same
formatted-phone shape in read-only OpsHub SMS context, without changing its
requester/current-contact or send restrictions.

Validation: 79 focused isolated Python checks, including formatted String/list,
blank-contact and profile-mismatch cases, and actual-page automatic checks,
focus/visibility deduplication, original-caller isolation, stale/version guards,
remaining questions, unsaved edits, old-backend compatibility, themes and
submission tests pass. Separately, the explicitly supplied note was verified
read-only through the OpsHub MCP: its current customer phone and full note body
match the saved call exactly. Those customer payloads remain transient; no
customer fixture, note, ID or contact is saved in this documentation or tests.

Saved locally on existing `codex/work`, reconciled with fetched `origin/main`
(`03e538d`) and preserving unrelated accepted work. No note was posted, edited,
deleted or retried. This correction initially awaited an authorized idle service
restart/page refresh; the earlier activation did not load these newer edits.
GitHub publication remains with the existing 7 p.m. America/New_York sync.

Automatic-status activation follow-up: Sam explicitly approved the idle restart
and existing-page refresh. An initial attempt stopped before signaling because
new work had started; that request was allowed to finish. The verified service
was then restarted idle with its executable, arguments, environment and working
directory preserved. All 8,700 non-log saved-state file hashes were unchanged by
restart, and the replacement advertises `xa_automatic_note_status`.

After refreshing an idle page with no unsent text or chosen answers, the original
supplied saved note was opened normally. It checked itself through the read-only
MCP path and visibly changed to **✓ Note posted**, with zero check buttons and
no stale posting alert or reply controls. No status button, continuation, post,
edit, cleanup, merge or send was invoked. Only the original frozen call's local
confirmation was reconciled; other saved work remains intact. Browser timing and
this activation record contain no customer contacts, addresses, IDs or note text.
The correction is active locally; GitHub publication remains scheduled.

## Escalation note-status coverage — November 20, 2026

The earlier automatic note-status path was limited to `xa-notes`; an Escalation
could still display a stale unposted note even after a page refresh. The shared
checker now accepts a frozen latest `xa-quick-slack` request/workflow as well.
`xa_escalation_note_status` advertises the additional backend capability so a new
page never calls it against an older running service. There is no new button,
model turn, browser operation, Slack lookup, customer write or action replay.

Exactly one complete five-field note is extracted independently of separate
Slack/field-pack code boxes. Caller/current-customer, full-body, note-ID/time,
source/correction, stale/version, running-work and ambiguous-target checks remain
fail-closed. The read can attach a verified note receipt to the original retained
Escalation and its history without touching another running workflow or draft.
Multiple customer targets and recovery/reviewed-draft journals stay with their
existing owning recovery controls rather than being reduced to one target.

Note confirmation and Slack delivery remain independent. A retained actual send
or exact-message read must match the note's Slack link before the whole workflow
is completed. A draft, prose link or search/research link alone never confirms
delivery. Otherwise the note receives its green checkmark while the actual Slack,
operator-question or other-step blocker stays visible. Old generated unposted
prose remains original context, not the current posting outcome; both copyable
deliverables and unsaved edits are preserved, and stale posting controls retire.

Synthetic regressions live in `scripts/test_escalation_note_status.py` and the
shared `scripts/test_note_status.mjs`: mixed note/Slack boxes, independent send
evidence, questions/checkpoints, wrong bodies/customers, stale/read races,
draft/running/recovery/multi-target guards, background isolation, old-service
gates, retained copy boxes and unsent text. Existing Notes checks stay covered.

Saved locally on `codex/work`, reconciled with fetched `origin/main` (`03e538d`)
and preserving unrelated work. Sam explicitly has background work running and
is handling their own refresh: no running service, live browser, customer record,
pending request or saved conversation was operated, restarted, refreshed or
reconciled for this maintenance. Backend coverage still needs a later separately
authorized idle restart as well as a page refresh; refreshing alone cannot load
the new Python route. Publication is not claimed; it remains with scheduled sync.

Validation: 153 focused isolated Python checks pass, including the shared
Notes/Escalations read-back path, retained caller context, exact target receipts,
completion guards and viewing/read races. Actual-page automatic-status and
existing completion, sidebar, pending-outcome, submission, history, ticket-status,
routing/fast-path and whitespace checks pass. A wider 1,109-test run reported the
two existing wording/source hash mismatches plus a completion-eligibility failure;
the 13 completion checks pass on rerun and are included in the passing focused
set. Concurrent unrelated completion-source/test edits were preserved. The wider
run is not reported as clean; this validates isolated transport/presentation,
not the live posted note shown in the new screenshot.

Escalation-status activation follow-up: Sam explicitly approved proceeding. The
verified port-4178 service was restarted only after both persisted workflow state
and the existing page were idle, with no unsent input or selected reply choices.
Its launch configuration was preserved; all 8,700 non-log saved-state file hashes
were unchanged by startup, and it advertises `xa_escalation_note_status`. The
existing page was refreshed and the supplied saved Escalation opened normally;
the automatic read-only check ran with no note-status button or posting action.

That live read did not return an exact current-call CONTACT note, so no successful
posting receipt or completion was fabricated. Further scoped MCP reads verified
the caller contact and confirmed that this record's returned notes did not match
the requested call. The remaining issue requires the actual posted note's stable
record context, not another refresh or a repost. The page had moved to another
conversation by the final observation and was left there without further action.
No caller data or observed-case fixture is included in this activation record.
The coverage change is active locally; GitHub publication is not claimed.

## Action handoffs are not pending answers — November 20, 2026

The shared question parser no longer treats a send-then-click posting handoff
as a request for caller information. Known action reminders are excluded only
while extracting questions; original output, concrete blockers and receipts
remain intact. Requests to send a caller link or provide missing facts still
open reply controls, and explicit answer lists retain precedence.

The same handling repairs old retained question slots on explicit continuation
and display-only saved views across Notes, retained tasks and Escalations.
An explicit Post it reaches only the original note-only continuation; opening
saved work does not act, connector restrictions still prevent a repeated send,
and duplicate requests/independent choices retain their existing guards. A
note read-back does not keep an obsolete handoff as an unanswered identity
question. No workflow rule or skill owner was changed for this Router bug.

Synthetic coverage: `scripts/test_action_handoffs.py`,
`scripts/test_action_handoffs.mjs` and the escalation note-status tests. The
focused 230-test Python set, actual submission-handler checks, shared history,
pending-outcome, completion and workflow-form headless fixtures, 17 routing
cases, nine fast paths and whitespace checks pass. The full 1,117-test run is
not clean: two source-derived wording/hash failures and an active/canonical
merge-skill conflict remain outside this change; one test was skipped.

Saved locally on `codex/work`, reconciled against fetched `origin/main`
`03e538d`, preserving unrelated work. No service restart or working-browser
refresh was performed. Backend activation requires a separately approved idle
restart; the source save is not a deployment or GitHub synchronization receipt.
Live note recovery was separately authorized and used the existing sent Slack
message without resending it. Its details remain in private case/runtime
records, never repository fixtures. The old live verifier can still report
uncertainty when a note was posted outside its originating worker; this change
does not manufacture a completion receipt to hide that limitation.

Activation follow-up: Sam explicitly approved the idle restart and refresh.
The original port-4178 process was identified before replacement, retaining its
executable, arguments, environment, working directory and log destinations.
Both final service activation checks preserved all 56 selected active saved-state
file hashes. The existing browser tab had no unsent request, reply, selected
answer or editable output. Its approved refresh ends on the ready New chat
screen, without running a workflow, resending Slack or posting another note.
The final parser also covers equivalent `say Post it` and `type Post it`
handoffs; the same 230 focused tests, isolated UI fixture and submission checks
pass. The fix is active locally, not GitHub-published. The separately disclosed
old-case missing-origin-receipt limitation remains; no completion was fabricated.

## Exact read-back after an externally completed draft — November 20, 2026

The automatic note-status path now handles a retained fallback draft whose
Slack message and CONTACT note were completed outside its originating worker.
It no longer requires the old create receipt to discover a new one through
current reads. Reuse the inventory-owned pure delivery formatter, frozen full
five-field draft, verified caller/property identity and independently evidenced
Slack-message links. No Router-authored note-rewriting rule or model turn was
added. Multiple read threads may include unrelated discussions: compare exact
candidate note bodies against one complete current CONTACT history read, and
accept only one matching current-call note. A search hit or assistant claim is
not delivery evidence. Two matching notes, changed fields/links, missing caller,
multiple properties, stale records and independent blockers do not complete.

Verification-only prose can now trigger the same automatic read-only status
check as a pending note. A real note ID, exact full body, current caller match
and call-time window are still required. The actual completed note remains
copyable; original draft and verification output stay in collapsed audit context.
Note and Slack badges clear only with their independent evidence. Opening saved
work never sends, posts or starts a model workflow.

Coverage reproduces missing-create receipts, delivery-finalized draft bodies,
unrelated thread reads, two matching notes, changed caller/content/links,
independent questions and actual-page automatic refresh without another Verify
click. Exact read keys can reconstruct a permalink only from the original
tool-confirmed draft workspace/channel; prose-only links and mismatched channels
do not qualify. All 239 focused Python checks, isolated note-status UI, submission/routing
checks, owner-skill validation and whitespace checks pass. The earlier broad
suite's unrelated source/hash failures are not claimed resolved by this change.
The active formatter, agent-skills distribution and inventory hash match locally;
publication remains with scheduled synchronization.

Activation completed under the existing explicit restart approval, waiting for
the operator's running request to settle and checking for unsaved input before
each activation. All 56 selected saved-state hashes were unchanged by restart.
The bounded current-note check returned a real matching receipt and complete
state; the existing page now shows both Slack sent and OpsHub note posted,
with no red warning or repeated Verify/Post controls. No model workflow,
Slack send or CONTACT post was replayed. The earlier missing-origin-receipt
limitation is resolved for this verified single-caller fallback-draft path,
not hidden by a local Mark handled action.

## Current-call escalation recovery and duplicate checks — November 20, 2026

Fresh escalation recovery now rehydrates the selected workflow's original call,
request time, complete saved outputs and intervening answers/edits from its own
history, including after restart. It does not seed a fresh session with only a
draft handle and an older research permalink or borrow the current unrelated
caller. Oversized history fails closed instead of silently dropping decisions.
Current exact-phone/email CONTACT reads can retain caller identity even when a
conversational thread reply appropriately omits customer hyperlinks; search hits
alone remain insufficient.

Existing-note claims without matching request-bound evidence remain unconfirmed,
with the complete prepared note retained and the unsupported response kept as
audit data. A newly observed note needs its full expected body, CONTACT and
call-time evidence; same-issue wording or a shared old thread does not qualify.
The automatic checker applies current-caller, full-body, exact-ID and call-time
checks even when handed a retained receipt, rather than bypassing them. Actual
successful create receipts remain distinct from read-only verification, and note
confirmation never settles a separately blocked Slack notification.

The business matching instruction is updated in the inventory-selected active
Escalations runtime and its agent-skills distribution, with the inventory hash
reconciled. Router owns context transport and evidence presentation, not a new
routing or retry rule. Direct `Post OpsHub note` wording is recognized as a
note-only action. Synthetic regressions cover three-day-old notes, same-thread
false matches, missing/changed notes, receipt shortcuts, caller identity without
thread hyperlinks, restart/context recovery and independent saved work. No
customer records or observed case details are included in fixtures or source.

Saved locally on the existing branches; activation of backend changes requires
an explicitly approved idle restart. No working browser was attached, refreshed
or used for testing. GitHub publication remains with the scheduled sync.

Validation: focused escalation, current-note, recovery, receipt, authorization
and concurrency checks pass, as do actual submission handlers, 17 routing /
nine fast-path cases, owner-skill validation, source/mirror/inventory consistency,
the indexed publication guard and both repositories' whitespace checks. The
broad 1,137-test run reports two existing saved-reference failures and one skip:
`test_call_wording.test_local_display_bundle_matches_registry_selected_owner`
and `test_request_macro_sources.test_escalation_wording_has_verified_owning_source_evidence`.
The latter's affected source-section digest is identical before and after this
edit; neither unrelated reference was changed to hide a failing check. The
headless note-status UI fixture could not run because Playwright is unavailable
in this shell; no working Chrome connection was substituted. No clean full-suite
or hosted-environment result is claimed.

## Automatic reply-draft queue freshness — November 23, 2026

Automatic draft admission now checks the original ticket, requester and incoming
message before waiting for shared instruction work. After instruction and access
checks, an expired preview receives one bounded, read-only ticket refresh. It
may continue only for that same requester and incoming message with fresh,
draft-allowed evidence. The 30-second freshness guard is unchanged; timestamps
are never extended in place. Changed messages/customers, reassignment, failed
reads and still-stale evidence cannot start a model turn or retarget a request.
Fresh previews add no extra read. This is pre-draft validation, not an automatic
model retry, operational continuation or appointment-scheduling action.

Ticket-bound server errors retain their ticket identity. The automatic-draft UI
also accepts older services' identity-less failures as error text only, stripping
unbound drafts, source-save data and action receipts. Actual conflicting ticket,
chat or review identities still fail closed, and success without an explicit
ticket identity is rejected. Existing drafts and unrelated unsent work remain.

Validation: the full isolated Python suite ran 1,178 tests successfully (one
skip), including the 70 focused checks. Provider-free queue/response checks,
actual submission-handler tests, 17 routing/nine fast-path cases and the headless
automatic-drafting fixture also pass. The indexed publication guard and whitespace
check pass; no new publication or hosted-environment claim is made. The browser fixture blocks
external navigation, uses a separate synthetic server/browser and waits for
server-side request receipt before releasing a held response. No working browser
was attached or refreshed. Backend activation still requires an explicitly
approved idle restart. Saved locally on the existing branch, not published;
GitHub synchronization remains with the scheduled task.

Activation follow-up: Sam explicitly approved the restart. At 11:52 a.m. ET on
November 23, the exact port-4178 service was restarted after verifying that saved
requests, ticket drafts, retained workflows and action journals had no in-flight
work. The original arguments, environment and working directory were preserved.
The replacement runtime is healthy and serves byte-matched current client assets;
the recovered draft remains saved. No browser tab was refreshed and no ticket
action was replayed. Backend activation is complete; the updated client display
loads with an operator-safe refresh after preserving unsent edits. Publication
remains queued for the scheduled synchronization.

## Draft action is a fallback, not automatic-draft progress — November 23, 2026

Desktop ticket conversations use the reply rail instead of repeating a customer
message card above the draft. Automatic preflight, active generation and queued
drafts have no additional Draft/Drafting button; matching saved drafts also hide
that action. When no usable current-message draft or automatic work remains,
the existing guarded manual action appears as a compact fallback. Failed attempts
offer `Retry draft`; this display change never retries automatically.

Queue visibility is read-only and bound to the exact ticket/message, including
the brief reservation before a request starts. Existing stale-draft, assignment,
identity, edit, duplicate and submission guards remain. Missing-message reasons
and access blockers stay visible. Narrow windows retain the in-place conversation;
collapsed rails keep their existing Thread control. Deliberately opened supporting
Details can still reveal the message without another drafting action. Styling
uses the existing Opendoor palette and compact controls.

Validation: 1,292 isolated Python tests pass (one skip), as do actual submission
handlers, 17 routing/nine fast-path cases, 14 focused Node suites and whitespace
checks. Headless fixtures cover queued/running/ready/failed drafting, message
binding, navigation, unsent edits, missing-message/access warnings, supporting
Details, both themes and desktop/mobile layout. Synthetic screenshots were
visually checked outside the repository. Tests use configured local dependencies,
not a clean hosted environment. No working browser, service restart, customer
action or live repair was used. These are client-only changes, saved locally on
`codex/work`; load them with an operator-safe refresh after preserving unsent
work. GitHub publication remains with the existing scheduled synchronization.

## Live-message checks hand new replies to automatic drafting — November 23, 2026

The selected conversation's fresh message read now feeds the same bounded,
message-bound automatic-draft queue as inbox activity. Previously, that read
could detect a new reply and hide the older drafts while a lagging discovery or
activity result left generation waiting for the manual Draft reply fallback.
Fresh verified incoming-message evidence no longer waits for that second path.
Saved-history rendering alone does not enqueue work. Current-message drafts and
prior automatic attempts remain suppressed; ownership, status, identity,
capability, edit, visibility, preflight and server-side freshness checks remain.
The redundant “Choose Draft reply” notice is hidden while work is queued/running,
without revealing the previous message's drafts. Message-check status no longer
claims drafts are unchanged when a separate draft can now start.

The new isolated headless fixture first reproduced the missing handoff with
inbox activity frozen on an older message, then passed after the fix. It checks
automatic draft-only generation, duplicate suppression, stale-draft concealment,
unsent composer/editor preservation, assignment/identity/read failures,
background completion and no failed-attempt retry. Existing automatic-drafting,
ticket-entry, live-message, timeout, runtime-capability, scheduler and actual
submission checks pass, as do 17 routing/nine fast paths, syntax and whitespace
checks. The full isolated Python suite passes 1,305 tests with one skip, using
the configured local owning packages rather than a clean hosted environment.

Saved locally in the canonical Router workspace on existing `codex/work`, after
reviewing fetched `origin/main` and preserving accepted unrelated changes. This
is client-only: load it with an operator-safe refresh after preserving unsent
work; no backend restart is required. No working browser, live customer record,
saved conversation, model/connector action or service was operated for testing.
No commit/push was performed; publication remains with the scheduled sync.

## Pre-generation draft pauses resume automatically — November 24, 2026

A temporary readiness change during automatic ticket preflight no longer uses
up the message's automatic attempt. If typing, draft edits, an open dialog,
window visibility or other same-ticket work pauses generation before submission,
the original message stays queued. Existing polling can resume it after a
15-second minimum delay and fresh ticket, requester, message, assignment, active
status and saved-draft checks. Repeated focus/poll events cannot bypass the delay
or create duplicate work. A lagging result for an already-drafted or attempted
message cannot displace the newer paused target.

Only the client's explicit pre-submission deferral releases the attempt. Read
errors, changed/unverified targets, existing drafts, explicit cancellation and
any submitted response remain subject to the existing no-automatic-retry guards.
Provider claims of a deferred/no-turn outcome cannot enable resumption. The
first verified requester remains bound across a pause; unavailable evidence
invalidates that queued target and a newer message is separate verified work.
Every resumption repeats preflight, without reopening solved tickets, sending,
posting, updating records, retrying source saves or touching another composer.
Paused work stays pending without a manual Draft/Retry action, and its display
does not falsely report a failed generation. Actual failures retain manual retry.

Validation: the provider-free queue regression and new isolated headless
`scripts/test_auto_draft_pause.mjs` cover pause/resume, bounded reads, preserved
caller/message identity and unsent text, dialogs, changed assignment/status,
explicit Stop, spoofed server deferral and background-conversation isolation.
Existing automatic-draft, live-message, ticket-entry, runtime-refresh and timeout
browser fixtures pass, as do submission handlers, 17 routing/nine fast-path
checks, inline/module JavaScript syntax and whitespace checks. The full isolated
Python suite passes 1,321 tests with one skip using configured local owning
packages. The indexed publication guard also passes; it is not a review or
publication claim for unstaged/untracked working changes.

Saved locally in the canonical Router workspace on existing `codex/work`, after
fetching/reviewing `origin/main` and preserving unrelated accepted changes.
This is client-only: load it with an operator-safe refresh after preserving
unsent work; no backend restart is needed. No working browser, live record,
customer conversation, model/connector action or running service was used for
testing. No commit or push was performed. GitHub publication remains with the
existing 7 p.m. America/New_York synchronization.

## Linked closed-ticket history stays in the reply thread — November 30, 2026

The conversation rail now reads public messages from Zendesk tickets referenced
by the selected saved internal note or operator appendix, including closed and
solved tickets that cannot participate in a merge. References are lookup hints
only: a bounded read verifies the original ticket's current requester and each
linked requester by exact user ID or non-conflicting exact email/full phone.
Names, property links and generated wording do not establish that match.
The read never starts a model, saves a chat, merges, sends, posts or changes status.

Historical bubbles carry the source ticket number, status and direct link;
shortened messages link to that source, not the current ticket. Messages remain
chronological alongside current-ticket comments and independently verified OpsHub
SMS. Namespaced comment IDs preserve distinct messages from different tickets.
Only the original current-ticket customer message receives the reply marker;
older history never becomes a reply target, draft approval or merge authorization.
Drafts and internal notes stay excluded, and the saved merge-unavailable reason
remains visible. OpsHub matching requires a verified requester contact, not an
incoming public comment or an active ticket status.

Reads cover up to three linked tickets, twelve public comments/24,000 body
characters per linked ticket, with shortened/partial history disclosed. Failed
or ambiguous connections retain a visible explanation and read-only retry.
Existing view/version/requester guards prevent late history from crossing to
another ticket; unrelated drafts, composers and reading surfaces remain intact.
The same history renders in the existing narrow-window fallback. Existing
Opendoor components and palette are reused; no new styling system was added.

Synthetic coverage: `scripts/test_related_ticket_messages.py` and
`scripts/test_related_ticket_history.mjs` exercise closed/solved history,
cross-ticket identity checks, private-note exclusion, bounded/partial reads,
source links, comment-ID collisions, OpsHub without an inbound comment,
unavailable histories, stale navigation, unchanged unsent text and no operational
actions. Browser tests use a separate headless fixture, not working Chrome.

Validation: the focused history/identity tests, isolated history and merge
discovery/rail/message-loading/switching/missing-message fixtures, submission
handlers, 17 routing/nine fast-path checks, JavaScript syntax and whitespace pass.
The wider Python run reported one unrelated escalation macro-source hash mismatch
and one skip across 1,373 tests. Two older browser suites also remain non-green:
the message-chain test expects a 44px desktop draft button where the pre-existing
compact CSS specifies 36px, and the inbox-review fixture times out waiting for its
saved-draft lookup failure. Those sources, styles and tests were not changed to
hide failures. Tests use locally configured dependencies, not a clean hosted setup.

Saved in the canonical Router workspace on existing `codex/work`, after fetching
and reviewing `origin/main` and preserving unrelated local work. This adds a
backend history route: activation requires an explicitly approved idle service
restart and an operator-safe page refresh after preserving unsent work. No live
record, saved conversation or running service was changed for testing. No commit
or push was performed; publication remains with the existing 7 p.m. sync.

## Completed escalation receipts survive guidance saves (December 8, 2026)

A completed native turn can save requested reusable guidance after sending its
Slack update and posting its CONTACT note. That changes its attached source
fingerprint. Router now distinguishes this late source warning from the actual
action receipts: failed responses still retain successful note/send evidence,
caller/target bindings and the complete copyable note. A same-request Resume
blocked by the changed source preserves those receipts without dispatching a
model or repeating an action. Older completions, revised notes and unrelated
new details do not gain this exception.

The sidebar and workflow panel show the retained posting checks independently
from the outstanding guidance warning. A source-refresh flag alone still
confirms nothing. An authorized self-edit can settle the late warning only
after completed runtime file-change evidence, exact registered ownership,
canonical reconciliation and a verified source-save receipt all agree. Shared
or unattributed changes remain blocked; no new-source-load attestation is
invented. The existing requested-checkmark guidance was already saved in its
Escalations owner and was not duplicated or changed for this application fix.

Validation uses synthetic state only. Focused source-save, transport,
escalation-receipt/recovery and isolated sidebar/source-preflight/completion
checks pass, along with submission, 17 routing/nine fast-path and whitespace
checks. The wider 1,592-test Python run has one existing failure in the
Escalations runtime-topics wording fingerprint and one skip. The owning topic
section and its macro evidence were not edited to hide that mismatch. Browser
fixtures reuse cached Playwright and never attach to working Chrome.

Saved locally on the existing `codex/work` branch after fetching/reviewing
`origin/main`, preserving unrelated changes. No customer action was replayed,
saved conversation repaired, working tab refreshed or running service restarted.
Activation requires an explicitly approved idle backend restart and a safe page
refresh after preserving unsent work. Publication remains with the existing
7 p.m. America/New_York sync; no commit, push or main integration was performed.

## Retained escalation draft revisions (December 10, 2026)

An explicit note or Slack-message correction keeps its selected escalation even
when the following facts include “seller called.” Conversational prefixes such
as “we need to fix” no longer trigger the unrelated-caller refusal. Genuine new
caller requests retain the separate-chat guard, whose refusal is now visible.

Current-case edits have their own **Revise this note and Slack draft** action.
It focuses the normal composer without submitting or overwriting unsent text.
The separate source-review action says **Change future instructions**. Current
artifact edits do not enter automatic future-guidance planning unless the
operator separately requests a reusable source change. No workflow source or
case-specific standing rule was added.

Retained draft revisions use draft-only execution, including when their content
repeats escalation shorthand from the original call. The owning Escalations
source still controls verified identities, coverage, destinations and supported
Slack draft operations. Existing send restrictions, completion/recovery gates,
uncertain-note checks and request-ID idempotency remain. An old consumed draft
receipt cannot confirm a replacement: only this turn's draft evidence restores
draft readiness. Source changes load fresh same-case context without replaying
the original send/post intent. Completed live actions are not reopened by this
draft-edit path.

Synthetic checks cover actual Enter submission, current/future separation,
draft-only mode, replacement receipts, missing confirmations, changed sources,
visible new-caller refusal, original binding, duplicates and preserved unsent
text. Browser checks use isolated loopback fixtures and fresh headless browsers,
never the operator's working browser. No live sends/posts run in tests.

Validation: 121 focused Python checks, submission handlers, isolated Enter,
reply-entry, draft-recovery, source-save and inline-correction browser fixtures,
17 routing/nine fast-path cases and whitespace checks pass. Full Python discovery
ran 1,615 tests with one skip and three independent source-snapshot failures:
the saved call-wording bundle and the escalation macro `runtime-topics` and
`runtime-drafts` section fingerprints. Those source snapshots were not changed
to hide failures. These checks use the configured local authoritative packages,
not a dependency-free hosted environment.

Saved in the canonical Router workspace on existing `codex/work`, after fetching
and reviewing the remote branch while preserving accepted newer local changes.
Backend activation requires an explicitly approved idle restart; the page needs
an operator-safe refresh. GitHub publication remains with the existing 7 p.m.
America/New_York sync. No commit, push or main integration was performed.

Activation follow-up, December 10: Sam explicitly approved the idle restart and
page refresh. Two final checks found zero active/queued requests, workflows,
Notes lanes, corrections, checking/submitting actions or established service
connections. Only the verified port-4178 listener was gracefully replaced,
preserving its executable, arguments, environment, workspace and append-only
log destination. Runtime health and served assets match the saved source. All
8,814 checked non-log state files and six application sources remained unchanged,
with no state additions/removals. The authorized browser refresh and read-only
opening of the same saved escalation visibly confirmed its corrected note and
separate current-draft/future-instruction controls. No workflow was run, message
sent, CONTACT note posted, reusable proposal saved or customer record changed
during activation. GitHub publication remains pending the scheduled sync.

## Post-only completion and independent source updates (December 10, 2026)

An edited Slack draft followed by **Post it** is current-case work, not a
request to save future instructions. The escalation adapter now passes the
original operator intent separately from historical/recovery context when
checking source changes. A finished post-only run can recognize independently
reconciled instruction updates only after current registered owners, canonical
copies and inventory hashes agree. Observed model source edits remain blocked
and retain that distinction when reopened. No reusable-save receipt is invented.

For an older post-only response whose sole remaining blocker is the exact source
attribution warning, history may project completion read-only. It requires the
unchanged latest request and idle retained workflow, a confirmed exact caller-note
receipt, the matching note target and full saved body, and independent exact Slack
message-read/send evidence for the link in that note. A draft receipt, search URL,
user report or note link alone cannot establish delivery. Stale requests, later
work, questions, source conflicts, unfinished checkpoints, pending revisions,
recovery, different callers and real action blockers retain attention.

The completed view shows **Slack sent · OpsHub note posted** and keeps the
independently reconciled source warning in collapsed audit details. The original
history, warning, timestamps, action receipts, caller bindings and unsent text are
not rewritten. Opening or refreshing this presentation does not invoke a model,
read live Slack/OpsHub, mark a chat handled, send Slack or post another note.

Validation: 166 focused source/escalation Python checks, submission handlers,
history classification, the new synthetic post/source browser fixture and the
existing settled-save, pending-outcome, source-save and draft-revision browser
fixtures pass. Routing passes 17 cases and nine fast paths. Full isolated Python
discovery ran 1,629 tests with one skip and the same three previously documented
source-snapshot failures: saved call wording and the escalation macro
`runtime-topics` / `runtime-drafts` fingerprints. Those unrelated sources and
snapshots were not changed to hide failures. Browser tests reuse cached Playwright
in fresh headless fixture browsers, never working Chrome or the live app.

Saved in the canonical Router workspace on existing `codex/work` after fetching
and reviewing remote history/content, preserving unrelated newer local work.
No workflow sources, production conversation, browser tab or running service was
changed. Activation requires an explicitly approved idle Router restart and a
safe page refresh after preserving unsent work. Publication checks, commits,
pushes and main integration remain with the existing 7 p.m. America/New_York sync.

Activation follow-up, December 10: Sam explicitly approved the idle restart and
safe page refresh. A running draft revision was allowed to finish without
interruption. Two final checks found no active/queued requests, working ticket or
XA lanes, corrections, checking/submitting action journals or established service
connections, and the page had no unsent text or selected reply choices. Only the
verified port-4178 listener was gracefully replaced, preserving its executable,
arguments, environment, working directory and append-only log destination.
Runtime health and served assets matched the saved source. All 8,835 checked
non-log state files were unchanged across the restart, with no additions or
removals, and all six checked application sources stayed unchanged. After the
authorized refresh, the original bound escalation visibly showed **Slack sent ·
OpsHub note posted**, no action-required blocker or workflow action buttons, and
collapsed **Instruction changes reconciled separately** audit details. No customer
action was replayed, message sent, note reposted, conversation rewritten or chat
marked handled for activation. Browser work stopped after that visible result.
GitHub publication remains pending the scheduled sync.
