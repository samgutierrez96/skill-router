# Local call-type recognition pilot — November 19, 2026

## Delivered scope

Stage one of the accepted recognition/learning plan adds an optional, entirely
client-side concept-similarity fallback to the existing call macro composer.
New Chat, Notes and Escalations use the same shared menu. Exact keyword and slash
matches keep their existing ordering and insertion behavior except for the
explicit escalation-topic priority described below. Account merge,
verification, Zendesk and pending workflow replies remain outside this pilot.

This is bounded recognition of reviewed concepts and paraphrases, **not** a
general-purpose language model, embedding service, history search or an ongoing
learning loop. There are no new packages, remote requests, background jobs,
backend changes or service restart requirements. No customer histories were
opened, imported or copied to build the pilot.

## Sources and ownership

`call-recognition.js` owns immutable, versioned, customer-free reviewed seeds.
Each seed contains a pattern ID, a reason macro ID, required concept groups,
excluded concepts, optional caller restrictions and paraphrase examples. Its
`reviewed-seed` status describes the shipped application library, not customer
approval, a posted-note receipt or authoritative business guidance.

Seeds reference the current wording in `request-macros.js` by macro ID, rather
than maintaining a second copy of note templates. Contact-information checking
and optional confirmed/updated contact wording are generalized writing fragments,
not instructions to inspect or edit profiles. Business rules and current policy
remain in the registry/inventory-selected owning skills; none were changed.

Seed topics cover contact-information checks, listing-agent contacts, agent
attachment, offer submission/request/viewing/competition/response, property entry,
walkthrough scheduling/rescheduling and dashboard difficulties.

## Matching and abstention

The matcher normalizes synonyms/phrases into distinct topic and intent concepts.
Reviewed examples are precomputed into binary concept vectors. A candidate must
satisfy every required concept group, have no excluded concepts, respect caller
restrictions and meet cosine similarity of at least 0.78. The leading candidate
must exceed a second candidate by at least 0.12; otherwise there is no hint.
Scores are internal heuristics, not calibrated confidence percentages.

Examples of distinct subjects are one's own contact details versus a listing
agent's contact details, and placing versus requesting versus viewing an offer.
Final Offer language is excluded from the resale-offer patterns. Weak subjects,
explicitly negated topics, several competing topics and operational commands
are conservatively suppressed. This is not exhaustive language understanding:
unmodeled wording may produce no suggestion. Negated phrases such as not having
heard back may also abstain, rather than guessing.

Only the current clause is matched, with a 600-character maximum. A caller role
can come from an explicit role in the current draft, never a historical customer
record. Runtime user text is neither indexed nor retained by the recognizer.
Matching runs synchronously, so there is no delayed model result to race a newer
draft. Existing context and caret guards still reject stale acceptance.

## Operator experience

When exact matching finds nothing, a strong recognized pattern appears as a
`Similar call type` hint marked `Reason · reviewed pattern · add wording`.
It never claims that the operator handled that call before. No solution is
inferred or offered through similarity matching. Existing explicit macros still
allow separately choosing a solution that accurately describes reported work.

Click, Tab, or arrow selection followed by Enter adds the reason on a new line.
The original draft is kept **in full**, including unmatched facts. This is
deliberately different from completing a fully matching keyword shorthand.
The menu explains the additive behavior. Undo restores the original text;
unselected Enter dismisses the menu without submitting the request.

`Not this call type` (or Shift+Escape) hides the pattern for the current bound draft context.
Editing the text does not immediately reoffer it, but an explicit slash lookup
remains available. Changing caller/workflow/draft context resets the exclusion.
This is session-only dismissal, not persistent negative learning. Escape simply
dismisses the current menu; neither action trains a model or updates a source.
Stale positive and negative selections cannot affect a new caller or edit.

Pending Notes, retained-task and Escalation reply controls take precedence.
Recognition never changes routes, resumes conversations, verifies identity,
merges accounts, posts notes or establishes action outcomes. The existing
composer draft persistence is reused only after explicit insertion or undo.

## Failure and rollback

If the optional browser recognition script does not load, keyword/slash macros
remain functional. Recognition has no access to history, storage, credentials,
external models or customer-action endpoints. There is no customer-data state
to migrate or remove. Removing the recognition script tag disables recognition
while preserving the existing menu. Do not refresh a working tab or restart the
service as part of maintenance; the operator can load the static changes after
preserving unsent work.

## Verification

- `node scripts/test_call_recognition.mjs`: reviewed examples and unfamiliar
  concept combinations, caller/negation/ambiguity boundaries, reason-only
  targets, lossless insertion, immutable metadata, browser keyword fallback,
  no-model/storage dependency and synthetic matching-time measurement.
- `node scripts/test_request_macros.mjs`: existing vocabulary, solution pairing,
  caller preservation and non-destructive keyword/similarity insertion.
- `node scripts/test_request_macros_ui.mjs` with local Playwright: the actual
  page against isolated synthetic endpoints, all four entry modes, positive
  and negative selection, no API/model/action requests while using hints,
  stale caller/draft guards, undo, pending-reply precedence, excluded workflows,
  mobile/desktop and light/dark layouts.
- `python3 scripts/safe_checks.py unittest scripts.test_request_macro_sources`:
  existing current-owner sentence checks and recognition dependency boundaries.

The full safe Python, routing/fast-path and submission suites remain applicable.
Local measurements are not production latency promises. No live browser or
customer action is used for verification.

## Escalation expansion — November 19, 2026

The same entry modes now recognize escalation subjects for Final Offer
discussion versus a pending offer, late/digital checkout, closing dates/documents,
vendor invoices/payments, property lines, wires/disbursements, post-close propane,
OpsHub failure, cancellation, disclosures and an existing-escalation update.
Each recognition target is a reason macro, not a recipient or routing decision.
Outside the selected Escalations view, these scoped patterns require explicit
escalation wording; they do not inherit escalation intent from an earlier call.
The topic-only keyword entries can still be selected as ordinary wording.

A clear explicit escalation subject can outrank an accidental keyword solution
hit (`fo` prefix-matching `forwarded`), but never an explicit action-status report
or slash choice. The similarity score excludes the escalation-context dimension
for these scoped patterns after the scope gate passes; independent topic/intent
concepts still determine eligibility, exclusions, score and ambiguity. An advisor
role alone is not a Final Offer subject. Tool failure is not treated as a Final
Offer discussion. No new person/channel is inferred from the topic.

New requested/drafted/sent status snippets are available separately through
explicit reported-stage shorthand or slash selection. They are not automatically
paired with reasons, and ordinary status insertion adds wording without deleting
the operator's report. Slash expansion replaces only the slash token. Existing
`thread-updated` wording is marked follow-up, and automatic discovery requires an
explicit completed-update report. A request for an existing escalation update is
a reason, not an assertion that a reply was posted. Uncertain/contradictory status
cannot select a new completed-status entry. Sending unconfirmed and confirmed
not-sent wording are distinct; neither establishes an OpsHub note-post receipt.

`escalation-macro-evidence.json` maps reason/status wording to the verified source
owner. It contains review hashes and section identifiers, not copied policy,
customer examples, employee names, channel IDs or contact destinations. The
Python source test resolves the runtime from `registry.json`, then uses
`SourceCatalog.snapshot` to verify canonical copies, local-only ownership and
inventory hashes. It checks the relevant normalized section hashes and each
reviewed macro's exact wording hash. Changed/missing/divergent source evidence
fails validation rather than validating old wording silently. This is a local
validation contract, not a claim that the browser continuously rechecks current
policy or that all business-routing rules were independently re-audited.

The owning runtime's Note patterns, Workflow commands, Draft safety, Vendor
payment support and Existing-issue thread check sections supply the relevant
topic/action distinctions; its inventory-selected local maintainer supplies
post-close propane and general callback context. These remain in their owning
projects. Glean source discovery was consulted, but older channel references and
KB snippets were not imported as current routing rules. No new business-routing
claim was encoded. Ongoing policy changes must still be checked through the
shared knowledge workflow and saved in the owning source when authorized.

`scripts/test_escalation_macros.mjs` covers typed topics, incomplete-but-clear
shorthand, operator-supplied targets and action limits, ambiguous/role-only
abstention, stage distinctions, slash behavior, no new routing/receipt claims and
evidence coverage. Full-page tests exercise the same cases across all entry modes
and pending-reply/exclusion guards, with no workflow/API/model/action calls.

## Stationary suggestions and professional viewing — November 20, 2026

The review of the operator-supplied recording exposed a no-match gap for a
common professional property-viewing phrase and a separate layout defect.
Neither the recording nor customer identifiers belong in the repository.
The application fixes use generalized synthetic fixtures only.

An explicit appraiser/inspector asking to view/see/inspect/appraise a listing,
property, home or house can suggest the existing `access` reason. A unique
three-character-or-longer prefix of those four physical subjects is recognized
in that verb phrase while typing. No caller role is inferred from a prior
record. Online/photos/portal wording, schedulers or acting on an appraiser's
behalf, contradictory topics and negations remain exclusions. Buyer/agent
`view listing` alone is still too ambiguous; explicit entry/tour/access wording
uses the established patterns. Equivalent patterns coalesce by target macro
before the distinct-topic ambiguity comparison. Similar insertion still keeps
every original fact and adds only reason wording, with no action claim.

The exact matcher also considers literal prefixes of the actual insertion,
after retaining the explicitly supplied caller role. This is separate from the
strict alias matcher used to authorize shorthand replacement; a solution must
not replace a full reason just because their wording shares words. Caller-role
fragments alone offer reasons, not completed solution bundles. No fuzzy
solution completion, learned history, new policy or source rewrite was added.

The eligible `.macro-anchor` reserves a viewport-dependent 120–180-pixel
suggestion reader plus a separate 28-pixel secondary row shared by dismissal,
accessible status and a saved-wording reference. After the operator's midday
clipping report, suggestions are full-width, nonshrinking, wrapping cards in a
vertically scrollable reader; titles, actual insertion text and shortcut
metadata are not ellipsized or fixed-height. The theme does not remove this
space when the menu is hidden. Status text remains complete for assistive
technology; the concise secondary status row still truncates rather than
shifting the field. Same-topic saved
references retain their existing button and refresh their binding, avoiding
hide/rebuild flicker while maintaining the stale-context check before opening.

Eligible request fields have an 80-pixel minimum. Ordinary input never sets
height back to auto: it grows only as needed up to 240 pixels and holds its size
when text is deleted. Clear/navigation/macro-eligibility changes remeasure the
field, so ticket and pending-work paths do not inherit the call field's height.
Keyboard selection changes only the list's vertical scroll position, not any
ancestor's scroll. No animation or motion preference override was introduced.

The expanded macro UI test measures the input's x/y/width/height through
per-character typing, matches, no-matches, dismissal, insertion and undo in
two themes and two widths. Source-reference UI tests cover asynchronous hint
appearance/removal and retaining its DOM identity for an unchanged topic.
Compact workspace, adaptive composer and composer draft-isolation checks cover
the neighboring layouts and retained unsent work. All browsers are independent
headless instances against synthetic loopback fixtures. No live window is
attached, refreshed or reloaded and no service restart is part of validation.

## Operator-authorized common-phrase review — November 20, 2026

After the stationary-input change, Sam explicitly requested review of his most
used local Notes phrases and authorized vault examples. This authorizes this
bounded read-only review and generalized macro additions, not an ongoing history
ingestion job, a learned customer-pattern database or customer actions. Neither
raw cases, private counts, identifiers nor an observed-customer fixture are kept
in this repository. The vault correction digest and retired snippet library
provide historical topic/wording evidence only. Current registered-source
components are checked through `SourceCatalog.snapshot`; policy conflicts are
not resolved in favor of the old examples. Owning skills and inventory remain
unchanged.

Thirteen new entries cover five explicit reasons and eight optional reported
actions. See README for the list. Generic offer check-ins are distinct from
Final Offer discussions and submitted-offer/counteroffer status. HODW alone,
HODW/next steps, and HODW/assessment next steps remain distinct. An assessment
question cannot independently imply an explanation, cancellation or escalation.
Agreement receipt does not imply an agent add; the combined completion requires
an explicit reported add. Failure snippets require reported failure and do not
complete to a successful unlock or code delivery. These are selectable text,
never evidence or authority for an external action.

The viewing seed now includes agents and buyers because the reviewed writing
pattern and registered Notes owner support their physical-viewing phrase too.
The earlier narrower caller limit is intentionally superseded. Explicit online,
website/photos, scheduler, conflicting and negated contexts remain exclusions.
Only a reason is proposed through concept recognition, and acceptance preserves
the full original text. New concept seeds cover access hardware difficulties,
assessment next steps/completion questions and the two process/next-step topics.

Exact matching normalizes a small reviewed word-form/spelling map, not arbitrary
fuzzy actions. In particular, `information` can match `info`, while `unverified`
and all negations remain untouched. An explicitly reported verification,
agreement receipt or home-issue filing can start a new clause without a comma.
Clause detection refuses to cut off a preceding negative/future/requested-action
qualifier. Caller-specific verified-info wording still references the existing
source-derived row; non-access, online or already-booked framing blocks a new
scheduling bundle. Meaning, source ownership and caller restrictions outrank
frequency. No topic silently supplies a solution.

Common neutral reasons lead the empty slash menu. A complete valid slash ID
resolves to that entry after the existing scope/caller guards; prefix/keyword
browsing remains available. Previews, optional selection, no-model matching,
undo, stable strip geometry, draft/context guards, and pending-reply precedence
are shared across New Chat, Notes and Escalations.

`scripts/test_common_note_macros.mjs` covers generalized positive and negative
phrases without reading any customer store. Expanded UI checks cover full
sentences, missing commas, bounded spelling variants and all four entry modes,
alongside the existing static input bounds and no-action assertions. The macro
fixture's long recurring read polls are no-ops so they cannot race its strict
no-macro-request count; short timers and action prohibitions are unchanged.
Source-component tests re-resolve the registered owner and provenance. This is
not a new policy re-verification or an external lookup performed during typing.

## Private learning/review implementation — November 20, 2026

Sam subsequently approved building the planned layer. The bounded private
pipeline is now implemented locally; the earlier deferred/not-built status
below is historical, not the current implementation status. Activation still
requires action-specific permission for a safe running-service restart and
page refresh. Neither was performed as maintenance.

See `design/macro-learning.md` for the full contracts. Submitted operator wording
in Notes and Escalations is conservatively filtered, repeated across three
separate callers/workflows, and queued for explicit exact-version review. Only
approved generalized literal wording is loaded into the existing suggestion
menu. Original chats, business/skill sources, team-approved macros and action
receipts remain separate. There is no per-keystroke upload, model training,
automatic policy learning or customer action. Unknown/sensitive clauses are
withheld, not copied into learned examples. Approvals retain caller and workflow
scope; new observations do not expand approved scope automatically.

The review provides search, more-results navigation, approve/re-approve, reject,
disable, forget, pause and confirmed clear-all. An explicit saved-work review
considers up to 1,000 recent saved requests without replaying them. Reading the
queue is side-effect-free. Private state is ignored local runtime data; source
contains only implementation, public writing vocabulary and synthetic fixtures.

## Earlier deferred design (superseded by the implementation above)

Status reconfirmed November 20: submitted Notes/Escalations are already saved
by the private local conversation-history subsystem; verified correction
learning separately saves reusable guidance to its owning source. Neither
automatically converts ordinary submitted calls into new macros. The morning's
explicitly authorized history/vault review was a one-time reviewed addition.
The separate approved Zendesk sheet and proposal helper are not this pipeline.
The midday question clarified status and did not enable a new learning system.

Stage two adds a private, versioned approved-pattern store, acceptance/rejection
feedback and a review queue, with disable/forget controls. These do not exist in
this pilot. Acceptance may inform ranking, not prove a completed customer action;
ordinary dismissal must not be interpreted as negative learning.

Stage three reviews selected historical examples with de-identification and
explicit approval before making them reusable. A posted note alone is not
approval or proof of correct guidance. Derived private records and examples
must remain outside GitHub. No bulk history scan, model download or external
processing is authorized merely by loading this feature.

Saved locally on the existing `codex/work` branch in the canonical Skill Router
workspace. Publication remains with the established 7 p.m. synchronization.
