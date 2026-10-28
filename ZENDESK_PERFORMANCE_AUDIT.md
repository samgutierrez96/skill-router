# Zendesk draft performance audit

Date: 2026-10-20

## Outcome target

Keep the Zendesk draft correct and fully grounded, while making the normal draft
path finish in under 35 seconds where connector and provider health allow it.

## Evidence from the current implementation

- The deterministic router is already fast: the measured warm median for a
  representative ticket query was about 0.2 ms, with a worst observed sample
  below 4 ms.
- Handoff assembly is also local and fast: about 0.4 ms median in the same
  measurement.
- The Zendesk source used by the router is 161,650 characters across 41
  sections. A representative assessment query selected four sections and
  produced a 9,637-character handoff, approximately 2,409 tokens at a rough
  four-characters-per-token estimate.
- The regression suite currently passes 13/13 routing cases and 9/9 local
  fast-path cases.
- The UI already displays end-to-end elapsed time, but the server did not return
  stage timings or prompt-size data, so slow drafts could not be attributed to
  routing, prompt preparation, provider execution, or post-processing.

## Changes made in this audit

`server.py` now returns non-sensitive timing telemetry on `/api/run`:

- `routing_ms`
- `preparation_ms`
- `execution_ms`
- `total_ms`
- `prompt_chars`
- `prompt_estimated_tokens`
- `selected_sections`

The telemetry contains no customer input or connector output. It is intended to
make real Zendesk runs measurable without changing retrieval order, business
rules, or customer-facing drafts.

The worker now also prewarms the Zendesk connector profile at startup. This
removes agent/MCP profile creation from the first Zendesk request without
performing a customer lookup. A failed authentication or connector startup
remains non-fatal and is still surfaced when the request runs.

Zendesk section selection now always includes the playbook's speed/token,
triage, and lookup-order gates, then fills the remaining context slot using
query-aware heading matches. This prevents a broad recipe section from
displacing universal no-reply or retrieval-order rules and improves matching of
specific headings such as `Access codes`.

## Highest-value optimization targets

1. Measure at least 20 representative Zendesk drafts and separate provider/MCP
   time from local preparation time. The external execution phase is the only
   current phase with a plausible path to exceeding 35 seconds.
2. Compare the selected-section handoff against the full Zendesk skill. Keep
   the narrow context path, but add a load-bearing-section check for any recipe
   whose answer depends on a stage gate, trust/access rule, or no-reply gate.
3. Use the ticket shape before connector calls. The skill already documents
   early exits for STOP, rental scams, unsolicited marketing, closing
   acknowledgments, and pure policy questions. These should be treated as
   latency budgets, not merely prose guidance.
4. Prefer structured OpsHub calls and parallel independent lookups where the
   recipe permits them; reserve browser reads for page-only facts. This is the
   likely route to sub-35-second drafts without reducing verification quality.
5. Investigate source drift before changing the active Zendesk source. The
   registry points to the project copy under `Documents/ChatGPT Work/Zendesk`,
   while the PRD describes `~/.codex/skills` as canonical. The two files differ
   materially in size; silently switching them could improve token cost while
   accidentally removing current business rules. Resolve this as a controlled
   source-of-truth decision.

## Quality guardrails

- Do not skip customer/property retrieval when the draft asserts record-specific
  facts.
- Do not use prompt shrinking as a substitute for a required stage, trust, or
  privacy check.
- Keep connector failures visible; never present an unverified draft as verified.
- Treat the 35-second target as a performance objective, not permission to
  reduce correctness or omit the operator appendix.

## Next measurement gate

Run representative Zendesk tickets through the app and record the returned
`timing` object. The first optimization is justified only when the data shows
that a specific phase consumes enough time to affect the target.

The provider-free benchmark is available as
`python3 scripts/benchmark_zendesk.py`. Across five representative query
shapes and 50 warm iterations, local routing plus handoff assembly measured
0.83–0.94 ms median and 0.88–1.04 ms p95, with approximately 2,278–2,401
estimated prompt tokens. All five cases contained the required safety sections.
This confirms that local routing is not the source of a 35-second miss.

Earlier connector check: the original regression sample's Zendesk ticket
metadata and comments returned HTTP 403 even after the supported Chrome-cookie
refresh succeeded. Glean returned no indexed result for that sample ticket.
This was a ticket-specific access failure, not a general Zendesk MCP outage.

## First real end-to-end sample

The broader Zendesk MCP was then verified healthy: `list_views` and
`search_tickets` worked, while the original sample ticket remained inaccessible
and `list_view_tickets` returned a separate 404 for the view endpoint. An
accessible unsolicited marketing ticket was used for a read-only draft test.

- Zendesk search: approximately 0.38 seconds.
- Parallel ticket metadata and comments: approximately 0.96 seconds.
- First correctly connected local draft: 40.5 seconds, approximately 104k
  input tokens, 2,149 handoff tokens.
- Second warm draft: 6.2 seconds, approximately 49k input tokens, 2,149
  handoff tokens.
- Both drafts reached the same no-reply / mark-spam-and-close disposition.

The first run exceeded the 35-second target because the provider context was
cold. The warm run met the target comfortably. The main implementation defect
was that the local worker's Zendesk profile omitted the `zendesk` MCP entirely;
adding it reduced the cold input context from roughly 394k tokens to 104k and
made the ticket evidence-backed instead of relying on an unavailable connector.

A second, retrieval-heavy assessment ticket was also tested. Its cold run
exceeded the 50-second client timeout and completed after the client disconnected;
the subsequent warm run completed in 6.4 seconds with approximately 68k input
tokens and 579 output tokens. The warm draft correctly answered the property
manager access question and preserved the requested follow-up details.

Conclusion: the under-35-second target is met on warm runs across both a
fast-lane marketing ticket and a property-specific assessment ticket. Cold
provider initialization remains the unresolved performance risk; it is not local
routing or Zendesk record retrieval, which together were under one second in
the direct MCP measurements.

## Fast-lane optimization result

The worker now performs a direct, read-only Zendesk ticket/comment read when an
exact ticket ID is supplied. If the verified record is clearly an unsolicited
marketing/STOP no-reply case with no property or transaction identifiers, the
agent receives the verified ticket context with only the Zendesk connector. A
property-specific or otherwise ambiguous ticket keeps the full connector profile.

On the same marketing ticket, the first fast-lane run completed in 34.9 seconds
and the warm repeat completed in 5.5 seconds. Warm input usage fell to roughly
27.7k tokens. The live status was rechecked as `solved`, and the disposition and
operator appendix were accurate.

For exact-ticket requests, the worker now also removes redundant Glean from the
agent profile after the Zendesk ticket/comment read succeeds. OpsHub and browser
remain available for property-specific verification. A fresh assessment-ticket
run still exceeded the 50-second client timeout, so this reduction is treated as
a safe token optimization, not evidence that cold complex drafts meet target.


## October 21, 2026 — approved package adapter and connector repairs

Zendesk access was restored with the supported session refresh and verified by
an exact-ticket read. No credentials are included in this report. The Router now
loads complete bundled AGENTS.md, ENTRY.md and FAST-INDEX.md; uses the package
working directory for recipe paths; retains policy/browser capabilities for
support tickets; and does not treat a footer alone as a standalone opt-out.

The Zendesk validator requires two non-empty plain copy boxes at the start.
A prose preamble can be moved intact after an otherwise valid pair, preserving
both boxes word for word. Missing, empty, interleaved, language-tagged or broken
boxes are withheld. Failed-format responses retain usage telemetry. This is a
structural gate, not a factual-quality certificate.

Checks: 4 contract/packaging test methods (including negative cases and missing
entry files); 13/13 existing routing cases; 9/9 existing fast-path cases; Node
syntax and Git whitespace checks passed. Full packaged handoff is about 7,342
estimated text tokens. The former 3,000-token cap omitted required rules and
excluded tool context; it is no longer a default acceptance gate. Provider-free
benchmarking verifies complete package inclusion, not live answer quality.

Live client measurements from submission through full response, n=1 per shape:

- Marketing: 21.388 seconds, structural pass. Internal note redundantly repeats
  spam/close instructions; not counted as a clean semantic quality pass.
- Assessment: 47.453 seconds, structural pass, speed failure. Required page-level
  Flags/Assessments evidence was not checked; the appendix reports that gap. Do
  not treat narrow negative completion fields as complete verification.
- Genuine agent partnership: 16.426 seconds, structural pass. Correctly directed
  to /agents and used the playbook's qualifying-program guidance; did not treat
  the sender as spam. Specific market/brokerage eligibility was not established.

Raw SDK per-run usage (input / cache-read / output):
- Marketing: 32,340 / 19,506 / 600.
- Assessment: 335,588 / 303,878 / 4,613.
- Partnership: 133,505 / 123,156 / 1,406.
Cache-read is not added to input as unique or billable usage. SDK totalTokens
semantics are not used as a cost estimate. These totals include multiple model
steps and should not be confused with handoff text estimates.

The process was newly started; marketing and assessment were first requests on
their respective connector profiles, while partnership reused the support profile.
Provider cache/cold state is not established. Different connector health and code
mean the earlier 77.823-second failed run is not a controlled before/after test.
No reliable percentile or universal sub-25-second claim follows from this sample.
Drafting only: no send, close or record-write operation was requested. Operator
confirmation of semantic quality and the remaining representative cases are still
Not verified. No commit or push was made for these repairs.

## October 27, 2026 — production Zendesk context loading fixed

The saved slow run injected 200,728 characters (50,182 estimated tokens) into
`execute_ticket_chat`: `preload_source=True` loaded the entire 196,878-byte
playbook, contrary to the project's on-demand recipe entry path. This was real
production input, not the smaller legacy `build_handoff` measured previously.

Production now preloads the exact current `FAST-INDEX.md` and runs in the same
Zendesk project. The runtime still verifies that AGENTS.md and automatic approval
review are loaded. Required recipes and full-playbook sections are read on demand,
without changing the project rules, model, evidence gates or output contract.
The index is omitted on unchanged same-ticket follow-ups. Project, playbook,
index and recipe changes invalidate the instruction revision while preserving
thread identity, verified facts and successful-action receipts. Missing/empty
entry files fail rather than silently falling back to weaker instructions.

Five provider-free production-prompt checks measure 4,934–4,937 estimated tokens
(~90% less router-supplied text), with a 5,500-token regression cap. These counts
exclude runtime project rules, tool schemas, results and conversation history.
The benchmark now captures execute_ticket_chat rather than the unused handoff.
Actual provider total/last counters are retained separately in run metrics;
thread totals can span multiple operator turns and cached tokens must not be
added to input totals again. Existing conversations retain their previous
context; no thread is silently reset or stripped of receipts to improve numbers.

One fresh-thread, read-only validation on the previously slow ticket completed
in 45.191 seconds with 19,912 prompt characters, five tool steps and 11.917 seconds
of tool wall time. The returned two-box no-reply disposition was checked against
the actual Zendesk metadata and comments: solved, latest public response from the
operator, no newer customer inbound. No OpsHub or browser reads, writes or Slack
drafts occurred. The ticket had been answered since the 187.810-second baseline,
so this is NOT a matched latency comparison and does not verify an under-25-second
routine-ticket target or general quality parity across all ticket categories.
The actual new provider counters were input 317,525, cached input 281,216 and
output 626, summed across model calls in that fresh thread; they are not the
4,978-token handoff estimate and are not a billable-token calculation.

Regression verification covers complete entry preservation, no full-playbook
injection, production prompt-size cap, unchanged follow-up reuse, same-thread
instruction refresh, missing-entry failure, correction receipt ownership,
required two-box formatting and safe transport behavior. HTTP test state is
isolated from the operator's saved conversations and action receipts.

## October 27 — queue attribution and fresh-connector availability

For screenshot ticket #5143306, saved native duration was 64,847ms and HTTP
execution was 95,938ms. The native thread started at 16:41:20 UTC immediately
after the preceding ticket completed at 16:41:20 UTC. The ~31.1s difference was
pre-native contention, not an after-completion rendering delay. Existing pool
and reader/writer changes allow independent draft starts; the tests verify that
one ticket starts before the other is released and that stopping one does not
interrupt the other. Correction saves retain exclusive attribution.

Added `instruction_queue_ms` and `correction_verification_ms` and explicit UI
breakdown of instruction/pool/runtime queue waits. Runtime capability metadata
lets operators verify that the running process contains the concurrency fix.

A fresh read-only check took 122.512s with zero queue wait: Zendesk MCP was absent,
so the agent used Glean and browser. The configured uvx `--refresh` source was
unpinned Git HEAD. Pinning the connector commit already installed in active
sessions and eliminating forced refresh made initialize plus tool discovery take
1.45s in a direct MCP probe. Global native configuration backup is private; no
authentication material was changed. A second fresh production-path check uses
the pinned startup configuration. Ticket #5143306 is now answered/solved, so a
correct no-reply output cannot serve as matched validation of the screenshot's
unanswered compensation draft. No customer messages or operational writes were
performed in these checks.

The second fresh check completed in **38.612s** (`completed_ms=38569`, native
`get_ticket` + `get_ticket_comments`, tool wall 7196ms, all queue fields zero,
correction verification 36ms). Both fresh checks returned the same no-reply
meaning and passed the two-box contract. This supports repairing the missing
connector path, with n=1 per condition; it does not prove universal latency
parity or the original screenshot draft's quality on an unanswered case.

## October 27 — ticket #5144298 and redundant discovery

The screenshot's Router total was 69.579s. Stored telemetry shows zero queue
wait, 2.358s connector readiness, 2.467s tool wall time and 44ms correction
verification. The native trace records a 66.685s turn versus the desktop's
48.733s, while the desktop working label showed 46s. These clocks do not share
the same boundary. Router made seven tool-call rounds versus five in desktop,
including discovery-only and repeated Slack metadata rounds. A 25.3s gap before
its final Slack read includes provider/model processing; the trace cannot assign
that entire gap to any one internal cause.

The existing readiness response now supplies bounded current input schemas for
`get_ticket`, `get_ticket_comments` and `search_tickets` to that same thread.
This eliminates a required discovery-only first round without prefetching customer
data, caching ticket evidence, changing models/permissions, or weakening evidence
gates. A verified exact Slack search name guides one narrow schema discovery
alongside independent reads; no broad connector catalog or write schema is added.
Unavailable metadata falls back normally, and no submitted turn is replayed.

An initial ABBA test yielded baseline 43.083/31.154s and schema-only
35.255/42.602s. Its mean did not improve; schema-only preloading was insufficient
to establish an overall latency win. After the exact Slack discovery hint,
two checks completed in 42.393/35.494s with four tool-call rounds each. All six
used the same read-only validation request, separate fresh ticket conversations,
the same project/model/medium reasoning/Full Access and zero queue wait. The first
run in each process was cold; subsequent threads reused its process. Provider
cache state and load were not controlled. Two samples after the final change do
not establish a latency distribution or causal total-time improvement.

The live ticket had been answered and solved after the screenshots. Every check
correctly returned no-reply/leave-solved and found no newer customer inbound;
both required copy boxes were present. The final traces show direct ticket reads,
comments, duplicate-ticket and required privacy/Slack evidence, with no external
writes. This is current-state validation, not a replay of the original unanswered
privacy draft. Representative unanswered work remains necessary to establish
quality and timing parity for that task. The implemented result is fewer avoidable
discovery rounds; identical completion times are not guaranteed.

Protocol tests cover live schema freshness, failed/unavailable metadata, bounded
attachment size, exclusion of other/write tools, and accurate final prompt counts.
108 Python tests, JS checks and 14 routing/9 helper regressions passed. The running
4178 service advertises `zendesk_live_read_schemas`. Runtime metadata records
whether schemas were actually attached. Private validation evidence stays in
ignored `.runtime/`; no customer content was added to standing instructions.

This approach follows the official [latency optimization guidance](https://developers.openai.com/api/docs/guides/latency-optimization)
to reduce serial model requests and batch independent work. Timing conclusions
above come from local traces, not from the documentation. No GitHub owning remote
is configured for this local project, so no commit/push or synchronization is claimed.

## October 27 — speed without evidence parity is a failed comparison

The operator's next matched comparison, ticket #5145233, showed Router at 63.7s
and desktop at 77s, but only desktop found the later phone resolution and correctly
recommended no reply. The Router run is a quality failure, not a speed win.
Both native traces used the same model, medium reasoning and Full Access; both
OpsHub MCP customer lookups returned an expired/invalid cookie error. Router then
navigated to obsolete `opshub.opendoor.com`, mistook its error page for a failed
OpsHub browser session, and asked for information absent from its failed lookup.
Desktop used `opshub.apps.opendoor.com/search?q=`, opened the matching customer and
read the later note. This was a retrieval-path failure, not a model-setting gap.

The authoritative Zendesk workspace playbook already documented the current host
and search route, but that detail was not in Router's preloaded Fast Index. The
Fast Index now includes that exact route and the required recent-resolution gate,
prefers the available browser MCP read connector, and disallows browser/auth
debugging during the draft. The full playbook clarifies that MCP auth failure
does not waive the recent-history check: use the signed-in browser; if required
history remains unavailable, withhold the outward reply and identify the blocker
instead of asking for details merely absent from a failed read. A verified later
resolution still requires no reply and the verified handler in the internal note.
No customer details were added to standing rules.

One fresh production-path, draft-only check after the host/gate correction took
59.791s, with both copy boxes, no-reply/close and the correct handler/date/property
resolution supported by the actual observed customer note. It used the valid
host through CUA and incurred browser-connection recovery; the additional browser
MCP preference was added afterward and has not been separately live-benchmarked.
No Zendesk send/close, OpsHub write or Slack mutation occurred. The original saved
Router draft remains historical output; this isolated validation did not overwrite
its retained conversation or post anything. No general latency distribution or
quality guarantee follows from this single case.

108 Python tests, JS checks, 14 routing/9 helper regressions and skill validation
passed. The final pre-transport prompt remains under the 5,500 estimated-token
cap (about 5,471). The source files are read and revision-checked per request, so
future Router turns pick up the local instruction update without a server restart.

Canonical-source correction: `samgutierrez96/agent-skills` owns the distribution;
its MANIFEST.md and `shared/source-inventory.json` explicitly identify this
Zendesk workspace as the active source. The workspace's failing
`samgutierrez96/zendesk` origin is legacy metadata, not a repository-access blocker
for the canonical distribution. Its PROJECT.md now records this distinction.

After fetching the latest canonical main, the two skill files differed only by
this focused fix. They and their updated hashes/manifest are committed and pushed
as `fc58a2c61a16a240bba0d187cf2ccb70f08b55c8` in
https://github.com/samgutierrez96/agent-skills/pull/1. All 51 distribution hashes,
updated active-source parity, ENTRY layout transformation, package links, skill
validation and whitespace checks passed. Remote file bytes and commit identity
were verified. The PR is open against `main`; stable-main integration remains
pending review/merge. An unrelated builder closing-date correction in the active
AGENTS.md and the standalone workspace's two existing commits were left untouched.

## October 27 — unresolved asks and overly broad resolution matching

Two later operator comparisons failed quality despite working connectors.
On #5145774, Router (96.6s displayed) read the agent guidance but selected a
preliminary-assessment path and replaced the separate listing-agent identity
detail with a visit recap. Desktop (51s working label) asked for the other agent's
missing full name/email. On #5145711, Router (51.6s) treated later generic offer
submission/document instructions as resolution of the named home's emailed
offer and stopped without a property-status lookup. Desktop (59s working label)
verified that exact home had sold and answered the actual property concern.
These are interpretation/lookup-selection failures, not authentication failures.

The canonical Fast Index now routes every inbound ask and distinguishes scheduling
updates from agent identity and generic submission guidance from property-specific
offer status/availability. The seller-with-agent card and full Agents vs sellers
section explicitly cover a spouse/co-owner who is a different listing agent.
The offer-follow-up card and Public listings section require matching current
property availability and the actual concern before a no-reply disposition.
A verified later answer resolving that same concern still stops with no reply.
The pre-transport prompt remains below the original 5,500-token estimate cap
(approximately 5,490); no full-playbook injection or model/permission change.

Both tickets received the correct public replies at 20:53 UTC before post-change
verification. Their current solved state cannot validate the earlier unanswered
drafts. Three frozen synthetic evidence checks therefore tested the two decision
patterns plus a genuine same-property-resolution control. All returned the right
decision and both copy boxes. The snapshots supplied complete evidence and
required current source passages; they did not test live record retrieval,
channel-format parity, original-state end-to-end drafting or latency. No live
ticket sends, status changes or OpsHub writes were made by these checks, and no
customer details entered standing instructions or the public repository.

108 Python tests, JS checks, 14 routing/9 helper regressions and skill validation
passed. All 51 distribution hashes and active Zendesk package parity were checked.
The canonical source and supporting verification guide/inventory are pushed as
`e857c52` in https://github.com/samgutierrez96/agent-skills/pull/1, with remote bytes
verified. Stable-main integration remains pending review/merge. Local runtime
source is current and future requests detect its revision automatically; prior
saved drafts remain historical. Real-case quality/timing parity needs further
observations and is not established by these synthetic decision checks.
