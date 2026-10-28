# Skill Router — Project Context

## Current agreement — October 23, 2026

Skill Router should use an ongoing warmed chat for XA notes, and a fresh chat
per Zendesk or escalation case in the corresponding Codex project.
Use that project's AGENTS.md, authoritative workflow skill, recipes, and required
references together. The registry selects the source; the app must not substitute
an older installed global skill, a generic support agent, or local text templates.
Do not move the workflow out of its project or create Router-only business rules.
Independent runs can vary in wording; facts, required checks, professional voice,
and next actions must remain consistent. Desktop chat history is not inherited.

## Production execution

- Zendesk, XA post-call notes, and XA escalations run through `codex_runner.py`
  using persistent installed Codex app-server processes in their actual project
  directories. `app_server.py` owns transport; XA notes reuse one warmed native
  thread with per-call boundaries. Zendesk and escalation cases remain separate threads.
- `registry.json` points to the authoritative skill for each route.
- `server.py` routes requests, validates the output contract, and returns the result.
- `index.html` displays completed copy boxes. The submit handler blocks overlapping
  runs, and Clear prevents a pending result or error from repopulating the screen.
- The configured Codex model and reasoning settings are retained. Missing
  connectors are evidence gaps; never claim a lookup or action that failed.
- Retrieve ticket history, matching customer/property records, applicable company
  guidance, recent activity and relevant Slack updates as required by the workflow.
  Do not remove evidence gates to improve speed.
- A ticket number alone requests a draft. Sending, posting, merging, or modifying
  external records requires authorization under the applicable workflow.
- Do not store credentials, tokens, cookies, or raw connector payloads in this repo.

## Saved Zendesk corrections

The authoritative sources remain in `../Zendesk/`:

- `AGENTS.md`: customer replies retain verified referral dates and actionable
  destination emails. Internal notes distinguish resale COE from acquisition COE.
  Do not unnecessarily request already-signed release documents again.
- `skills/zendesk-record-retrieval/SKILL.md`: the “Remaining proceeds after resale”
  section defines the relevant retrieval and disbursement evidence checks.
- `skills/zendesk-record-retrieval/FAST-INDEX.md`: links that focused section.
- `AGENTS.md`: when the browse link answers a general buyer/investor inquiry,
  direct the customer to browse and stop; do not add city/area/budget questions
  unless needed to resolve a separate request or select a different next action.

These are shared project instructions, not a second set of Router rules.

## Verification checkpoint

- Provider-free Python adapter/contract/correction tests: 16 passed.
- UI delayed-response test: repeated submissions start one run; Clear suppresses
  pending output and errors (`node scripts/test_submission.mjs`).
- Routing regression suite: 13 routing and 9 legacy-helper cases passed. Legacy
  helper checks do not represent production generation.
- Fresh draft checks: #5124138 retained the Executive Experience email,
  October 15 referral date and verified July 17 resale date. #5124424 used the
  browse link without asking for a city/area. Tests sent or posted nothing.
- Observed latency varies. One #5124424 CLI trace finished in 35.34 seconds and a
  subsequent project-adapter run in 34.43 seconds; earlier screenshot showed
  48.23 seconds versus 27 seconds in the desktop project. No guaranteed speedup
  or definitive explanation of the original difference has been established.

## Next session

Test more Zendesk tickets, then XA escalations and XA post-call notes against
fresh chats in their corresponding projects. Compare required evidence, company
checks, relevant Slack updates, facts, output format and actual next actions;
exact wording need not match. Measure latency without weakening those checks.
Save output/voice corrections in the owning project's instructions and retrieval
corrections in its skill. Fix adapter/display problems in this app.

## Run locally

Run `python3 server.py` in this folder or open `start.command`.
Open http://127.0.0.1:4176/ and refresh to load UI changes.

## Ongoing notes chat checkpoint

Current port is 4176; keep 4174/4175 alive for their older pending workflows.
`notes_chat.py` owns the persistent notes thread and per-call IDs/intent. Ready
loads the full skill once; later calls use `resume_thread` without repeating the
skill attachment. New call / Follow-up / Clear / New notes chat have separate
meanings. Completed posting authorization is consumed; pending replies retain
their own intent. Concurrent turns, stale call/chat IDs and request replays are
rejected. State persists only handles/revisions/action flags (no customer text
or credentials); browser recent-response history is memory-only.

Instruction/config fingerprints trigger a fresh chat before the next new call.
Pending input or uncertain outcomes block replacement. A restart requires a
native Ready reconnection and preserves the same thread; in-flight restart state
becomes attention-required. Existing non-notes sessions remain unchanged.

Checks: 64 Python tests and existing UI handler tests passed; 14 routing and
9 legacy helper cases passed. Real warm-up, two synthetic drafts (4.15s, 3.49s),
and native reconnection after restart succeeded. Draft prompts were about 1.4 KB
rather than attaching the 126 KB skill again. No OpsHub calls/posts were made.
Live posting latency still needs representative authorized user calls.

## October 26 follow-up

### Persistent integration (current)

Production uses a long-lived app-server per owning project, with separate
threads for new cases and same-thread escalation continuations. Existing project
rules, source freshness, configured model/reasoning/tier, plugins and MCPs remain
authoritative. Explicit automatic approval review and workspace-write sandbox
match the former exec adapter. Verify project instruction loading and reviewer
before a turn. Never replay after uncertain outcomes or fall back silently.
Run details exposes effective configuration and phase timing; `.runtime/` holds
bounded metrics without customer text or connector payloads. App workflow IDs
remain in memory (12h / restart expiry); do not claim restart-durable handles.

Updated default port: 4175. Keep old 4174 process available for its pending
escalation; route new cases to 4175. `start.command` follows the updated default.
Two live synthetic XA drafts: 5.52s and 7.24s; second reused runtime. All three
project configurations and connector catalogs were checked. These checks made
no external writes and do not establish end-to-end posting latency parity.
Remaining acceptance: compare representative authorized real cases on required
evidence, output/destination/receipts and total timing; no guaranteed 20s.

### Earlier preload/UI change

Submission now clears the composer, preserves the submitted text separately,
shows live fixed-label Codex activity plus a timer, and provides run timing details.
The single request streams NDJSON; JSON callers are still supported. No raw
commands, reasoning, or tool payloads are shown. Clear suppresses the presentation
without canceling the external action. Do not automatically retry a posting run.

XA receives its complete current 124 KB authoritative skill in the initial prompt
to avoid serial file-reading turns, while keeping a fresh run and project rules.
Identical draft-only test: 35.96s before, 7.87s after; browser test: 7.46s total.
No external records were modified. User's target is approximately 20s for the
complete note-and-post workflow, based on the XA project. Live post parity is
still unverified; do not claim a guaranteed 20s or an exact diagnosis of the old
52.14s screenshot. Next authorized real post can be assessed via Run details.

## Verified sharing correction — October 26, 2026, 2 p.m.

Slack's live channel-details UI confirms `#support-hsa-escalations`
(`C025L6TL4CB`) is shared with Inspectify (2 external members; Can post & invite).
Opendoor Enterprise owns it (154 members); Sam is already a member. Earlier
saved instructions labeling it internal are stale. Do not repeat that claim or
suggest joining as a fix for `mcp_externally_shared_channel_restricted`.
The Slack send tool explicitly excludes Slack Connect. Plugin permissions
currently inherit Allow low-risk actions; this does not remove the tool limit.
Channel owner/admin must review the external connection; if it must remain,
supported connector capability is needed from the connector owner. No access,
permissions, external messages or existing notes were changed during diagnosis.
Adapter/UI improvements are saved but not live until server restart; preserve
the 4176 process's pending workflows. No end-to-end send fix has been verified.

## Escalation execution update — October 26

User clarified that Router Enter on an escalation should send Slack, retain its
real URL, then post the caller CONTACT note. Explicit "draft it" stays unsent;
after the XA sends it, the result has a "Slack sent — post OpsHub note" button
and a "Continue this escalation" box accepting "post it" or merge answers.
This is app execution authorization, not a rewrite of shared business rules.
Slack Connect remains draft-only, and missing primary-email choices still gate
merge/posting. Never replay the screenshot's old draft as part of testing.

Architecture preference: keep Router agent agnostic; Codex is the current adapter.
Escalation state accepts a provider callback and generic session IDs, binding each
pending workflow to its original provider. Only the Codex adapter knows thread IDs
and native resume arguments. The UI uses opaque workflow IDs. No second agent run
is launched to post after an already-completed send/note.

The escalation output validator now accepts multiple Follow Up Link URLs. Missing
notes/questions/partial results remain visible, with real workflow status and
continuation controls. Per-request deduplication and per-workflow concurrency
checks prevent duplicate runs; uncertain side effects must be verified. Handles
are in memory for a shift (12h), expire on restart, and never fall back to a fresh
posting session if missing. Keep the result page open to reply.

Provider-free flow tests, UI simulations and a native tool-free session/resume
check passed. No live Slack send, account merge or OpsHub post was tested; the
next authorized real escalation must verify that full path and latency.

## Imperative escalation routing fix — October 26, 11:36 a.m.

The first real auto-escalation attempt exposed a route bug: "escalate to [name]"
was not recognized, while "escalated to" was. Routine seller / Final Offer
keywords won and the request ran as XA Notes. The supplied screenshot did not
show a Slack send or CONTACT post; do not replay it during maintenance.

Routing now uses explicit XA escalation intent (imperative, past and continuous
forms, including "please escalate this to") ahead of routine note keyword scores.
Negated escalation instructions do not activate this rule, and technical incident
routing is retained. Workflow selection supports Auto detect, XA post-call note,
XA escalation and Zendesk. The chosen route appears during execution and with
the result; incomplete escalation states no longer display generic "Ready".

Provider-free HTTP tests cover the screenshot's sentence pattern using synthetic
contact details, asserting the Escalations workspace and send-then-post adapter
context. Manual workflow selection and existing regression cases pass. No live
Slack send or OpsHub write was performed while fixing this route bug.

## Send/post integration follow-up — October 26

Live logs showed an automatic-approval rejection, followed after confirmation
by `mcp_externally_shared_channel_restricted`. Do not bypass either using another
channel, raw Slack HTTP, browser sending or approval changes. The user reported
updating the controlling rule and testing successfully. A bounded channel-history
read found the exact sent escalation (search index had missed it); its source
session contained a successful CONTACT note receipt on the correct caller UUID,
with the exact sent Slack permalink in the mutation body. Both steps of that
existing project test are confirmed. Never resend/repost it to test Router.

The owning Escalations runtime skill was concurrently updated in its own chat
to support explicit `send and post it`. Router now serializes its selected action
using that command, rather than relying only on appended adapter context.
No shared project instructions or permission settings were modified here.

Compound send-then-post replies now prioritize explicit send intent over the
word post; "post it after" retains the original selected action. Actual connector
and approval failures propagate as fixed codes, suppress repeated confirmation
loops, and expose a supported Create Slack draft action. After a confirmed manual
send, post only the CONTACT note using the real permalink. These app changes were
verified without making additional live writes. The next distinct authorized
Router escalation still supplies the end-to-end live app check.

Retained escalation continuations now compare the current authoritative skill
and project AGENTS.md against the revision loaded into their native session.
Changed or unknown revisions attach the complete current instructions to that
same session, preserving verified records and completed action receipts.
Unchanged follow-ups avoid redundant source attachment. Provider-free tests
verify skill edits, AGENTS edits, unchanged follow-ups, missing-source failure
and retained session identity. No project business rules were copied or edited.

## XA operational workflow entries — October 26

Added an XA workflows section and manual routes for account merge and agent
verification. `taskflows.py` retains provider-neutral session handles and binds
replies to their original route. `server.py` uses the native adapter with complete
current installed skill sources and retained sessions. There is no business-rule
copy in Router. The UI presents operational results/questions without asserting
that returning text proves completion. Merge follow-ups can answer primary-email
questions in the same session; expired handles never fall back to a fresh run.
Provider-free backend/HTTP/UI tests pass; no live merge, case closure or note was
performed. End-to-end connector availability and live operational latency remain
unverified. Existing in-memory sessions are lost on server restart.

XA note duplicate-profile interruptions now retain the original native session,
posting intent and caller context through `taskflows.py`. The current notes skill
still owns when merges are required. Missing-input responses use a question-only
transport marker, displayed as a real primary-email question instead of being
rejected for lacking a five-field note. The explicit answer resumes that session;
posting receipts are processed even when the reply is only an email. Completed
ordinary notes do not retain an unnecessary question panel. Provider-free HTTP/UI
checks cover this path; no live merge/post was used. Escalations retain their
existing merge gate and continuation mechanism. Routine "verified info" shorthand
does not automatically create an Alfred agent-verification case.


## Saved Zendesk ticket chats — October 26

The updated app is on 4177; preserve 4176 for pending workflows. `ticket_chats.py`
provides persistent provider-neutral ticket-to-session mappings, request deduplication,
per-ticket concurrency gates, and transcript history. `server.py` binds it to native
Zendesk sessions with current source preloading/version checks. Ticket chat follow-ups
can return questions or “no new replies” without requiring the initial draft shape.
The authoritative project still governs customer reply formatting and action rules.

The UI accepts ticket numbers/URLs, lists saved tickets, restores the selected ticket,
and uses the main composer to continue its own chat. Check for new replies explicitly
requests an authoritative current read and a draft; it never authorizes a send/update.
Ticket histories survive refresh/restart in owner-only `.runtime/zendesk-tickets.json`;
HTTP static access to runtime state is blocked. No background polling or old-chat import.
The current native adapter serializes turns within a workspace. Initial turns interrupted
before a session handle is returned are blocked from automatic replay. Synthetic browser
checks and all 72 Python tests plus routing and JS regressions passed; live connector
refresh and token/latency benefits remain unmeasured. No live external writes were made.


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


## Notes runtime writer conflict — October 26, 2026

XA preparation failed because the saved native thread still had an active writer
in the idle notes runtime owned by the old 4176 Router. Only that idle notes child
was released; the old server and its escalation/Zendesk runtimes were preserved.
A read-only native resume then confirmed the same saved thread, owning project
AGENTS.md, on-request approval and auto review. The adapter now classifies this
known conflict with a specific safe message rather than the generic configuration
error. Fresh loads on 4174/4176/4177 redirect to 4178. Never automatically start a
fresh caller thread or replay posting requests to work around a writer conflict.

## XA merge timeout and visible receipts — October 26, 2026

The real XA merge turn was interrupted at the adapter's default 240 seconds,
just after Admin's irreversible confirmation. Customer history independently
confirmed MERGE, while contact cleanup and the pending note had not completed.
The recovery resumes the original native thread/call, verifies current state,
and completes only remaining authorized steps; it never replays the merge.

Posting turns in the warm notes chat now allow 900 seconds (ordinary drafts keep
240), with Stop still available. Timeout errors identify the limit and retain
an actionable same-call Verify & continue control. Native completion can report
ROUTER_MERGE outside the note. Router exposes that receipt only with a successful
post receipt and identical surviving-customer URL. The previously hidden post
status now appears visibly with primary email/phone when merge verification is
reported, and a direct OpsHub customer link. The latest note response is held
in memory and can be reopened with ?new=1&notes=1; no additional note text is
persisted to disk. Validation: 88 Python tests, JS checks, routing regressions,
and isolated browser verification of the receipt UI.

The pending call recovery completed successfully. Independent fresh customer-event
verification confirmed the prior Admin merge and the newly posted original note
on the same surviving customer. The live UI was verified to display Profiles
merged, contact details, Posted to OpsHub, and the surviving customer-page link.
Recovery receipt is available at /?new=1&notes=1&v=merge-complete while this server
retains its latest response. No second Admin merge was performed.

## Shared merge instruction updates

Notes revision tracking now includes the registry-owned XA merge SKILL.md in
addition to the owning notes project and runtime configuration. Editing that
shared skill triggers the existing safe fresh-chat warm-up before the next new
caller. A same-call follow-up preserves completed actions and explicitly reloads
the current merge source when its dependency revision changed. A provider-free
regression covers shared-file edits. The idle app was refreshed while retaining
its completed-note response in process memory; no merge/note was repeated.

## Escalation and standalone merge timeout coverage — October 26, 2026

The Rosecourt escalation still hit 240 seconds because the earlier 900-second
change covered only the warm XA notes path. Native history showed Admin's final
merge completed, then the turn was interrupted while opening OpsHub Details/Edit.
Independent customer history confirmed MERGE; no new CONTACT note existed at the
check. No completed merge was repeated in the repair.

Escalation turns and standalone account-merge turns now explicitly allow 900
seconds. Escalations pass the current shared merge SKILL.md as a dependency;
its exact content refreshes on change in the SAME native conversation without
reloading the unchanged primary project skill on each follow-up. Ownership and
approval rules remain unchanged.

Escalation handles/action receipts now survive app restarts in a private 0600
.runtime/escalation-workflows.json file. It excludes original call text and copy
boxes. Interrupted work becomes uncertain, never a fresh replay. Existing verified
Slack/contact/note receipts survive later errors. A Verify current state action
uses an explicit read-only native mode, prohibits writes/drafts and preserves the
original send/post mode for a later operator continuation. The failed Rosecourt
conversation was reattached to its original native thread under a fresh opaque
app handle because the older app had only in-memory handles. The restoration URL
uses ?new=1&escalation=<opaque-handle>; native session IDs are never exposed to UI.
The previous live tab's pre-upgrade handle is obsolete; use the restored link.

Validation: 91 Python tests, JavaScript submission/continuation checks, routing
regressions and isolated browser verification of read-only recovery. No speed
claim for a new live merge has been made; source improvements still require a
representative future merge to measure end-to-end latency.

Read-only live verification finished for the preserved Rosecourt escalation:
Admin/OpsHub MERGE was confirmed, extra email and phone remain, no matching Slack
send/draft receipt or CONTACT note was found. No records were changed during this
check. The restored browser conversation displays these verified pending steps
instead of the duplicated timeout error; it is marked Needs attention. Continue
only in that preserved conversation, never by repeating the original merge.

## Confirmed completion must survive presentation checks

The continued Rosecourt escalation completed merge/contact cleanup, Slack send
and CONTACT note posting. Router falsely changed its complete state to uncertain
because the native note used a text-labelled Markdown fence. XA display validation
now accepts plain/text fences while retaining field checks; Zendesk's separate
plain-fence contract is unchanged. A malformed copy box can produce an output
warning, but must never downgrade verified complete action receipts or suggest
retrying completed actions. Completed views hide Verify current state and the
continuation prompt, and show Slack sent / OpsHub note posted with their links.

Native public assistant commentary now streams as progress detail. The visible
stage detail survives subsequent generic tool events and chat switching; private
reasoning, final-answer text and connector payloads are excluded. This addresses
opaque Running a workflow tool screens, without asserting runtime speed gains.
Validation: 93 Python tests and the JS stream/submission suite. The existing
completed result was refreshed in place; no merge, send or post was repeated.

## Conversation persistence — October 27, 2026

`chat_history.py` saves every new `/api/run` request/result atomically in private
`.runtime/chat-history.json`. `/api/chat-history` lists rows or clears inactive
display history by age (7/30/90 days or all); running requests are kept and ticket
rows are hidden while action/session records remain. The UI restores rows,
polls for detached completion, groups notes by call ID, and shows previous
workflow turns in Saved conversation. Opening an older notes call does not enable
continuation into a different current caller case. Previously closed non-ticket
browser-only results cannot be reconstructed.

`taskflows.Sessions(path)` persists session handles and request deduplication;
interrupted sessions block blind resubmission. Removed 12-hour eviction from XA
and escalation sessions. History is not injected into new prompts.

`start.command` now detaches its Python process with `start_new_session=True`.
A login LaunchAgent could not access this Documents folder under macOS privacy
controls; the failed service was removed. Automatic login startup is not enabled.


### October 27 — current permission choice and ticket runtime reuse

Sam explicitly approved matching the desktop project's Full Access after the
81.8s versus 42s screenshot comparison. The private `.runtime/permissions.json`
selects full-access; absent configuration preserves the previous auto-review
policy. See the final README section for exact settings, evidence and validation.
New sequential ticket chats reuse idle processes after releasing old writer
leases, while preserving separate threads and retained receipts. Effective
sandbox and approval policy are verified before turn submission and exposed in
runtime details. Large responses should be retained and excerpted in one tool
call under the current evidence/coverage gates. No global configuration or
canonical Zendesk skill was edited for this app fix. No Git remote is configured
for this project, so its current changes are local.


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


## October 28 — canonical app repository and nightly main integration

## Repository and end-of-day publication

The private canonical app repository is
[skill-router](https://github.com/samgutierrez96/skill-router). Application code,
tests and documentation live here; reusable workflow skills stay in
[agent-skills](https://github.com/samgutierrez96/agent-skills).

Daytime changes are committed and pushed to `codex/work` or focused `codex/`
branches. The existing daily GitHub task includes both repositories and validates
and integrates reviewed changes into `main` at **7 p.m. America/New_York**.
Pushed branches remain pending until that integration succeeds. `main` initially
contains the original initialization baseline; current application work is on
`codex/work`. Historical notes below describing a local-only project predate
this setup and no longer describe repository ownership.

See [AGENTS.md](AGENTS.md) for source ownership, validation, exclusions and merge
policy. Runtime state, customer conversations and credentials remain local.
