# Reviewed Zendesk SMS transport

## Text file links, December 10, 2026

Verified text conversations can use the shared reply attachment picker. SMS
delivery carries the exact reviewed Zendesk attachment links in its message
body, not outbound MMS or speculative provider media fields. Explicit file
upload is separate from final message approval and never creates a ticket
comment or SMS send rule. Uncertain uploads cannot be automatically retried.
No file/access setting, webhook definition or shared trigger is changed.

The private local journal records upload identity and the fresh conversation
fingerprint before review. Final approval preserves the original draft selection
but displays the complete outgoing body and links, within 1,600 characters.
Final sending rechecks route/session/files, claims the files, reuses the exact
upload tokens in the ticket comment, and sends that reviewed body through the
existing provider. Comment attachment readback must also match each texted URL;
a saved comment does not replace the independent webhook handoff receipt.
Recipient access is controlled by Zendesk and may require sign-in. No public
hosting or handset-download/delivery guarantee is introduced.

Synthetic coverage: `scripts/test_text_attachments.py`, the attachment HTTP
contract tests and the extended `scripts/test_ticket_submit.mjs`. Activation
requires an explicitly approved idle service restart. No live upload or send
is used for validation. The `ticket_text_file_links` runtime capability identifies
the new backend. Daytime changes remain local until the scheduled GitHub sync.

## Verified Access Requests SMS replies — November 23, 2026

The Opendoor provider supports both known Support and Access Requests forms
without changing the ticket's form or the existing correct reply. An eligible
Access Requests SMS conversation uses the same verified provider, sender,
recipient and customer UUID as Support. Draft generation/wording is unchanged.
Unknown, missing and malformed form IDs remain blocked with a form-specific
explanation instead of the misleading combined administrator/requester warning.

The one-time trigger now uses the exact form from the reviewed ticket snapshot,
not the hard-coded Support ID. Fresh final validation still rejects a changed
form before rule creation or ticket update, even when both forms are supported.
Rule verification/recovery must also match that exact form. Nonce isolation,
requester/channel/STOP checks, operator/service identities, exact-body approval,
cleanup, handoff receipts and uncertain/duplicate-send guards are unchanged.

Synthetic coverage in `scripts/test_zendesk_sms_webhook.py` exercises both forms
through real context, review, one fake send and receipt verification, including
separate operator/service identities, unchanged reply text/form, stale approvals,
unknown forms, exact-rule recovery and retained requester/channel/STOP guards.
No customer data is included in the fixtures.

The new route/rule regressions fail against the prior implementation. All 104
focused SMS, connection, submission and operator tests pass, as do the isolated
reply-selection and full-page submission fixtures, submission-handler checks,
17 routing and nine fast-path cases, and whitespace checks. Browser fixtures
use bundled Playwright with fresh headless browsers and synthetic HTTP only.
Final full isolated run: 1,272 tests, one skip, no failures. An initial full run
observed unrelated owning-reader mirror drift; its standalone recheck and the
final full rerun passed without editing that reader or its owning sources here.

Saved locally in the canonical Router workspace on `codex/work`, reconciled with
fetched `origin/main` while preserving the accepted local receipt improvements.
Activation requires explicit permission for an idle service restart and a safe
operator refresh. No live customer conversation, draft, ticket, account rule,
working browser or service was changed. Publication remains with the scheduled
synchronization task; this is not a live-send or GitHub-synchronized claim.

Activation follow-up: Sam explicitly approved the idle restart. The exact
port-4178 service was terminated normally after verifying zero active requests,
ticket chats, Notes lanes, retained workflows, action submissions and request
connections. The healthy replacement uses the identical executable, arguments,
environment, working directory and existing log destination, with the current
SMS source unchanged across restart. All 8,734 checked non-log saved-state files
retain identical hashes, with zero added or removed files. No working browser
was refreshed and no customer action, message, account rule or saved draft was
changed. Backend activation is complete; preserve unsaved edits before a normal
operator refresh and fresh exact-payload review. Restart is not a send receipt.

## Stable reply selection — November 23, 2026

Background refreshes update native reply-option availability only when it
changes. Choosing SMS, internal note or status-only updates dependent controls
in place; it does not replace the focused action selector or its options. Late
delivery checks retain those controls, disposition/assignment edits and scroll.

Editing a sent/no-reply draft re-evaluates an automatic fallback against the
current exact reply and incoming-message receipt. A new unsent draft can propose
the verified SMS/email route again; matching sent text cannot propose a resend.
Explicit action/status choices remain authoritative. An uncertain submission
still blocks another send, and review plus exact-payload approval remain required.
No selection or background refresh sends, replays or generates a message.

The synthetic `scripts/test_ticket_reply_selection.mjs` regression checks idle
menu mutations, retained control/option identity and focus, single-choice SMS,
edited-draft defaults, delayed delivery, explicit intent and uncertain-send gates.
Saved locally on `codex/work`; publication remains with the evening sync. No
working tab was refreshed or service restarted for this client-only correction.

Local validation passed: the new selection suite plus existing unified submit,
sent-reply recovery, dock, assignment, inline-save and merge-follow-up browser
suites; submission-handler and syntax checks; 1,185 isolated Python tests (one
skipped); 17 routing and nine fast-path fixtures; and whitespace checks. These
are synthetic/local results, not a live-send or GitHub-publication verification.

## Independent disposition, receipt recovery and latency — November 18, 2026

The UI requests `options` with `defer_delivery: true`, rendering the verified
Zendesk form/status and saved-action blockers before reading outbound delivery.
`delivery_options` runs separately and can only update the same ticket, view,
options generation, form, timestamp, operator and requester. Late replies do not
overwrite disposition/status/assignment edits or an explicit action choice.
Delivery failures offer an independent retry; they do not hide the form or block
internal-note/fields-only review. Those modes skip delivery probes in prepare
and final validation. Customer-reply modes still recheck the full fresh route.

Webhook invocation queries must pair `filter[from_ts]` with `filter[to_ts]`;
a lone start filter is rejected with HTTP 400. Search is bounded to the attempt
window and ordered oldest-first so subsequent account traffic cannot displace
the earliest relevant invocation. A previously payload-matched invocation goes
directly to its attempts; every receipt still requires the exact payload and a
successful 2xx response. An earlier failed provider attempt cannot hide a later
success. No send is retried by this read-only recovery.

The trigger fires from the ticket update, so the account can still be recording
the invocation while the send has already succeeded. A single immediate read
then reported an unconfirmed handoff for a text that did go out, leaving the
operator a "verify before anything else" blocker on a finished send - observed
on a real send on November 19, which the bounded re-read then resolved as
accepted. The receipt is therefore re-read a bounded number of times (3 reads,
1.5s apart) while nothing is recorded at all, and a recorded invocation is still
read exactly once with no pause. It remains GET-only and never resends.


Recovery verifies approved status, custom fields and assignment against the
original action's immutable audit, using its pre-update snapshot only for values
that did not change. Matching current ticket values are not proof of that action;
later reopen/reassignment does not erase a verified historical update. Current
ticket status is returned separately so historical success cannot mark a reopened
ticket complete. Reply/ticket confirmation and SMS handoff remain distinct;
handoff failure retains the exact verified audit/comment plus a visible blocker.
An older uncertain action blocks the whole ticket and stays visible above a new
draft, even when its text or incoming-message identity differs.

Pinned operator identity is reused only within the freshly constructed operation.
SMS can reuse that verified identity only for the identical authenticated token;
cookie/different-token sessions still get independent identity checks. There is
no cross-request authority cache and final approval/schema/collision safeguards
are unchanged. Verification has bounded waiting and explicit no-resend progress.

Changes are saved locally in the canonical Router workspace on `codex/work`.
Activation needs an explicitly approved idle service restart and an operator
refresh after preserving unsent work. Maintenance does not reload a live tab,
alter saved customer receipts, resend messages or modify account rules. GitHub
publication remains with the scheduled 7 p.m. America/New_York synchronization.

Activation follow-up: Sam approved the idle restart. The exact idle process was
gracefully replaced with its original configuration; read-only runtime health and
byte-matched client files were verified. All 8,672 non-log persisted files were
unchanged. No working tab was refreshed, saved receipt changed, rule modified or
message replayed. The operator must preserve unsent work before loading the new
client with a normal refresh. Live end-to-end send latency remains unmeasured.

## Rule response normalization and failure recovery — November 17, 2026

Zendesk's create response includes `operator: "is"` on `update_type` and
`comment_is_public`, even when the submitted condition omitted it. Router now
emits explicit operators and verifies normalized semantics rather than raw list
shape. Only those known default operators and condition order are normalized;
predicate counts, values, other operators, `all`/`any` membership, title, active
state and exact actions remain checked. The provider-free full-flow fake applies
the real default behavior and failed against the former implementation.

The returned rule ID is journaled before validation can reject content. Cleanup
then has an exact action-owned target even if validation fails. A failed setup
with confirmed cleanup is not a failed/uncertain ticket write: write intent is
durable immediately before the PUT, and the explicit failure receipt says when
that step was never attempted. Cleanup failure or unknown rule creation stays
blocked, never an automatic retry. Cleanup outcome is saved before returning the
response, including exception paths.

Read-only recovery searches only the exact validated action nonce (one bounded
page, exact unique title and verified rule contents). A known ID uses its exact
GET instead. An active, changed, multiple, missing or incomplete result does not
unlock another send. Only the exact verified disabled rule resolves an interrupted
setup to a new-review-required state. Recovery performs no create, rule update,
ticket PUT or message send. Existing orphaned rules require explicit cleanup
authorization; no new send is implied by cleanup or by restarting the service.

The current attempt's unresolved outcome/blocker remains above the draft and in
the dock after the approval closes, across refreshes and saved-work reopening.
The ordinary draft heading uses an unconfirmed state instead of claiming an
uncertain attempt was not sent. A stale/not-attempted setup stays visibly distinct
from an uncertain ticket write, while the copyable draft remains available.

Approved activation follow-up: Sam authorized exact orphan-rule cleanup and the
idle restart. Original action ownership and exact rule semantics were rechecked;
only the approved orphaned rules were disabled, with inactive readback. Read-only
recovery saved the latest attempt as not-attempted/new-review-required, not a
send receipt. The idle service was gracefully restarted and healthy runtime plus
byte-matched corrected UI verified. All 8,669 non-log state files were unchanged
across restart after the authorized receipt update. No browser reload, ticket
PUT or message resend occurred. The operator must preserve unsent edits and
normally refresh, then create a fresh exact approval before any actual send.
Startup and rule cleanup do not prove SMS handoff or handset delivery.

## Operator-preserving API connection — November 17, 2026

The global API switch remains disabled so ticket ownership, email, drafting and
ordinary notes continue using the verified operator's existing session. Enabling
SMS must not silently replace that identity with the administrator from the
supplied token file. This supersedes the earlier single-actor activation setup.

The SMS provider configuration can explicitly pin an `api_connection` containing
positive `operator_id` and `service_actor_id` values. The disabled example uses
zeros as deliberately unusable placeholders; never copy a production identity
into a distributable file. The local owner-only configuration pins the two
identities verified with read-only API requests. No token, email, cookie or real
operator ID is part of the distributable example.

For this connection only, the existing token file supplies two independently
verified authentication snapshots: its configured administrator for the exact
existing webhook, reviewed one-time rule lifecycle and handoff receipts; and the
verified signed-in operator's email for the ticket PUT. Both `/users/me` results
must match their pinned identities, roles and active/non-suspended state. An
operator mismatch blocks before token loading. The operator's authenticated API
identity must match the current session ID/email/role; setting `author_id` alone
is never treated as authentication. There is no MCP SMS write or cookie-based
SMS ticket write, no global session/header rewrite and no ownership exception.

The connection fingerprint is bound into the exact approval and rechecked before
submission. Credential rotation, service/operator changes and disabled or changed
binding invalidate an approval. Recovery verifies the same operator and reconnects
read-only; it cannot recreate a rule or replay a ticket update. The final review
explains that the service manages only the sending rule and the reply is
authenticated as the operator. Options and review still perform GETs only.

Synthetic tests cover distinct cookie/operator-token/admin-token identities,
full options → review → one explicit SMS → receipt/cleanup, stale credentials,
wrong/inactive/suspended actors, unchanged global session and duplicate/recovery
guards. Live read-only checks verified both API identities and the exact active
webhook; they did not test SMS delivery or create any account rule. Deployment
requires an explicitly authorized idle service restart, then a normal panel
refresh after preserving unsent edits. No customer send is authorized by setup.

Activation follow-up: Sam approved the idle restart. The verified service was
gracefully restarted after checking saved workflow/request markers, submission
states and request connections. Healthy runtime and byte-matched SMS review UI
were verified; all 8,669 non-log saved-state files were unchanged. The browser was
not refreshed and no customer lookup, message or SMS rule was created. The
operator can preserve unsent edits and normally refresh the panel to use the
activated connection. These checks are not proof of an actual SMS handoff or
handset delivery.

## Current scope: reviewed Opendoor SMS replies

Sam explicitly authorized the complete provider → review → send experience on
November 17, 2026. The owner-only, ignored `.runtime/zendesk-sms.json` now selects
`{"enabled":true,"mode":"opendoor_webhook","scope":"verified_existing_sms"}`.
The disabled distributable template is `zendesk-sms-opendoor.example.json`.
This scope replaces the earlier ticket-ID pilot only when explicitly selected;
the bounded `allowed_ticket_ids` configuration is still supported separately.
Unknown scopes, mixed scope/allowlist and malformed settings fail closed.

The UI exposes **SMS reply & disposition**, an **SMS provider** selector and the
exact to/from numbers. The selected provider is part of the reviewed payload;
changing it invalidates approval. Assignee/group and other required system fields
are checked before review using current/proposed values, including explicit
null/unassignment. Missing assignment is visible and opens the picker. A reply
can keep its current status; Solved is never a prerequisite for sending.

The existing Opendoor provider is limited to API-created Support or Access Requests SMS tickets,
the verified active end-user/requester and linked customer UUID, valid ticket
sender/recipient fields, a recent public requester API message, no recent STOP
request, the API administrator and the exact active webhook/subscription.
Native Text and mixed/email latest-message channels cannot use this provider.
There is no arbitrary provider URL, new recipient, phone edit, email fallback or
browser-session send. Provider-specific blockers stay visible; independent
disposition/internal-note actions remain available.

Only final explicit approval creates one temporary rule referencing the existing
webhook, performs the collision-protected ticket update, and disables that rule.
The nonce/action tag has its own required `current_tags includes` predicate:
`includes` is ANY-of, so combining `sms` and the nonce in one value is unsafe.
The rule uses documented boolean `comment_is_public`, Change-only updates and
API-channel conditions. Opening options, reviewing and verifying never mutate
account rules or tickets. Literal message JSON is bound to the reviewed sender,
recipient and customer; ambiguous outcomes are never replayed. The exact webhook
payload plus successful invocation is a handoff receipt, not handset delivery.

Read-only checks verified the API administrator and existing active Opendoor
webhook/subscription. Provider-free tests exercise the real context, approval,
transport and receipt classes against fake HTTP, in addition to browser fixtures.
No live delivery test, Zendesk mutation, browser reload or service restart was
performed. Local server/UI changes require a separately authorized idle restart
and normal refresh before live use. GitHub publication remains the evening task.

Activation follow-up: Sam authorized the idle restart. The exact service was
checked idle, gracefully restarted, and verified healthy with the byte-matched
new SMS controls. All 8,666 non-log saved-state files remained unchanged. The
browser was not refreshed and no customer action was performed; preserve unsent
edits before refreshing the panel. Live delivery remains untested.

## Independent disposition behavior

Sam clarified on November 17 that disposition/status controls for SMS tickets
must be restored. They do not require a native Text trigger or any SMS delivery
route. The panel stays available; when a public reply cannot be sent, default to
`fields_only` with an empty message body. Posting an internal note is an explicit
separate choice. Preserve required fields, exact review, stale/duplicate guards
and operator-selected status. Do not represent a disposition update as a sent
text. API authentication is enabled locally and verified against the configured
agent. The Opendoor provider above supersedes the disabled outbound pilot. The native-Text prototype below
describes sending only; none of its activation gates block disposition.

Saved locally November 17, 2026 in the canonical Skill Router repository, on
`codex/work`. No service restart, live ticket action, commit or push is part of
this implementation. The evening synchronization task owns publication.

## Separately configured native Zendesk Text provider

Transport decision confirmed by Sam on November 17, 2026: SMS uses the direct
Zendesk API connection with the local credentials file, not the Zendesk MCP.
Keep the MCP's existing use separate; do not add an MCP SMS action or substitute
MCP `update_ticket` for this reviewed API path. The SMS gate requires API-token
authentication and does not fall back to a browser session for SMS sending.

Native `sms_reply` uses the existing exact-payload review and durable action journal.
This provider is disabled until a Zendesk administrator verifies the Text route. Nothing is
sent by drafting, opening options, preparing a review, loading saved work or
checking an outcome. Approval applies to one exact ticket, message, requester,
phone, sender, trigger revision, agent, form and ticket timestamp. Native MMS,
new recipients, proactive/non-SMS tickets, arbitrary trigger conditions, profile
edits, tag writes and automatic escalation writes are not supported.

The API submits one collision-protected ticket PUT containing the public comment
and any reviewed disposition/status/assignment changes. It does not call a direct
SMS endpoint. A public-comment receipt, an SMS notification event and handset
delivery are separate facts. Only an exact `SmsNotification` body and sole
requester recipient records a notification receipt; even this is not proof of
handset delivery. Missing events remain `not_verified`, never permission to resend.

## Credentials

The default API credential path is `.runtime/zendesk.env`, ignored by Git. On this
workstation that path links to the existing owner-only token file Sam supplied.
The supplied file passes local format and owner-only permission checks,
but those checks do not establish that its authenticated agent is the operator.
On November 17, 2026, read-only checks found a different token actor from the
verified operator's existing saved session. The local owner-only
`.runtime/zendesk-api.json` was set to `enabled: false` to restore that session;
the credential files were not edited. New transport instances reread the switch,
so no service restart or browser reload is needed for subsequent reads.
Ownership badges and drafting guards must compare against the real authenticated
operator, not an impersonated ID or an exception to the assignment guard.
Before re-enabling token mode, verify `/api/v2/users/me.json` returns the intended
operator. Switching authentication never authorizes a customer message or enables
the outbound SMS pilot; administrator-only provider operations may be unavailable
under the operator's own permissions and must remain blocked when unauthorized.
An explicit
`SKILL_ROUTER_ZENDESK_ENV_FILE` bypasses this default-path activation switch.
`SKILL_ROUTER_ZENDESK_ENV_FILE` can select a different owner-only file. Format:

```
ZENDESK_SUBDOMAIN=opendoor
ZENDESK_EMAIL=
ZENDESK_API_TOKEN=
```

Fill the agent email and API token locally, never in chat. The loader accepts
literal values only, not shell commands. It uses HTTPS Basic authentication with
`email/token:token`, the fixed Opendoor host, and no redirects. Credentials are
never returned to the UI or written to receipts. Rotation invalidates old
approvals. Without explicit activation, an unfilled default token preserves the existing session; a nonempty
but incomplete/invalid configuration fails visibly instead of falling back to
another identity. An explicitly selected missing/invalid file also fails closed.
Read options to check the authenticated actor before approving any future action.

## Administrator activation gate (native Text only)

Copy `design/zendesk-sms.example.json` to the owner-only, Git-ignored
`.runtime/zendesk-sms.json` (or select a file with
`SKILL_ROUTER_ZENDESK_SMS_CONFIG`). Do not enable it merely because credentials
work. An administrator must identify the exact existing Text trigger, or create
one separately with the required authority. This implementation never creates,
edits or enables Zendesk triggers.

The narrow supported trigger has exactly these `all` conditions, in any order,
and an empty `any` list:

```
{"field":"via_id","operator":"is","value":"57"}
{"field":"update_type","value":"Change"}
{"field":"comment_is_public","value":true}
```

There must be exactly one action. The administrator must inspect its actual
Zendesk Text action, configured registered sending number, requester-only
recipient, exact latest-public-comment template, consent/opt-out handling, and
account trigger ordering/email exclusions. Test on a synthetic opted-in ticket
using API updates, not only manual UI replies. Confirm there is exactly one SMS,
no duplicate native Text notification, no unintended email and no notification
from internal notes or status-only updates. Carrier delivery/registration and
full business-rule evaluation are not discoverable from a ticket comment.

`admin_verified: true` is a human setup attestation of that successful test, not
an automatic verification claim. The code deliberately does not invent syntax
for undocumented Text action fields. It checks the complete approved action and
conditions by a pinned hash on every options/prepare/submit context read, and
rejects inactive, missing, changed or unsupported triggers. It does not enumerate
or validate every other account trigger; administrators own those interactions.

Populate the verified `trigger_id`, `sender` in E.164 format and
`trigger_sha256 = zendesk_sms.fingerprint(trigger)` from the exact read-only API
response. Set `enabled` and `admin_verified` true only after that review/test.
No native Text trigger ID, sender, approval or test receipt was supplied during
this implementation, so native Text remains disabled. This does not gate the
separate Opendoor webhook provider described above.

Even with configuration, Router requires an existing native SMS ticket, a recent
requester-authored SMS, exact inbound/source sender matching, an active end-user,
and exactly one matching requester phone identity. Missing source phone fields,
multiple numbers, mixed latest requester channels, recent STOP keywords or
incomplete reads block SMS without changing any record. The bounded 20-comment
window deliberately fails closed rather than scanning the whole conversation.
Zendesk's configured route remains responsible for authoritative opt-out state;
keyword inspection is an additional safeguard, not a complete consent registry.

## Rate limits and failure behavior

Every local Python Zendesk HTTP call in NoteAPI/SubmitAPI, including uploads,
passes through `zendesk_transport.open_response` after its existing allowlist.
MCP connectors are separate clients; this wrapper cannot govern their requests.

A lazily created owner-only SQLite budget coordinates local threads/processes
and survives restart. Account pacing follows the ceiling Zendesk reports with
each response (700/minute for this account), staying under half of it and
easing off when the last reported headroom falls below a quarter; a fixed
120/minute gate previously added seconds to every multi-step send while the
account sat near a tenth of its quota. Ticket PUTs stay at most 20/minute, and
one ticket to one PUT per 21 seconds. These ceilings leave headroom, not a
reservation of shared account capacity. Other bots and agent activity can still
cause 429s.

Both account remaining/reset headers and endpoint remaining/reset headers are
consumed on success and HTTP failure. Low account headroom pauses calls; low
ticket-update headroom pauses PUTs while allowing audit reads. The SQLite journal
stores aggregate call/response/update/rejection counts, minimum and
last-reported headroom, plus cooldowns and hashed per-ticket pacing keys, never
bodies, phones or auth.
`Budget.snapshot()` exposes aggregate diagnostics without extra network calls.

Only explicit 429 rejections are automatically retryable, at most three retries.
Honor numeric or HTTP-date Retry-After, default 30 seconds, plus pacing/jitter.
No inline operation spends more than 35 seconds sleeping; a longer cooldown
returns a visible blocker with the wait and requires fresh review. The full
Retry-After is retained in the shared budget, never shortened to the inline cap.
There is no cron, persistent outbound queue or scheduled replay.
The original five-minute approval also bounds retries; waiting never extends
permission to write after the approval expires.

409 consumes the approval as stale. Timeouts, connection failures, 5xx,
malformed/oversize responses and uncertain writes are never retried. They remain
durably unconfirmed and block new sends until read-only verification. Rate
limiting during readback does not reclassify an attempted write as not sent.
Failures do not create additional error notes/tags and compete for more writes;
the operator sees the per-action outcome in the existing review/recovery flow.

## Verification

Local verification completed November 17, 2026: all 803 isolated Python tests
passed, including the real API-class fake-HTTP provider flow. The headless
synthetic ticket-submit UI (SMS provider, review/send, required assignee and
desktop/mobile dark/light fixtures), assignment, dock and completion suites
passed, as did shared submission checks and 17/17 routing plus 9/9 fast-path
regressions. JavaScript syntax and `git diff --check` passed.
The two existing HTTP-response fixtures were updated with header/status metadata
required by the shared limiter. These results do not establish live delivery.

Synthetic suites cover pacing across instances/concurrency, persisted cooldowns,
account/endpoint thresholds, numeric/date/missing Retry-After, bounded retries,
ambiguous-write non-replay, token-file validation, SMS identity/route guards,
exact approval, stale sender/trigger/requester, no-reply/size/attachment rejection,
and independent comment-versus-notification receipts. No test sends an SMS.

Live delivery and administrator trigger validation remain unverified. Activate
new Python code only at an operator-approved idle service restart; an HTML refresh
alone does not reload the server. Restarting must never replay saved actions.

## References

- Internal design input: https://docs.google.com/document/d/1VL9DnU2LI73KlljPVZB_s4dpKIQxHYbzzLyaf2ksLVM/edit
- Zendesk API SMS limitation: https://support.zendesk.com/hc/en-us/articles/4408819464986
- Text-trigger considerations: https://support.zendesk.com/hc/en-us/articles/4408885601178
- Rate-limit headers: https://developer.zendesk.com/documentation/api-basics/best-practices/best-practices-for-avoiding-rate-limiting/
- Audit notification events: https://developer.zendesk.com/documentation/ticketing/reference-guides/ticket-audit-events-reference/
- Trigger condition types and ANY-of tag matching: https://developer.zendesk.com/documentation/ticketing/reference-guides/conditions-reference/
- Trigger creation: https://developer.zendesk.com/api-reference/ticketing/business-rules/triggers/
