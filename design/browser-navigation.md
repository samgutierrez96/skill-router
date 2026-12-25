# Browser preference rollout — November 12, 2026

## Saved-call connection recovery — November 19, 2026

Saved attention items retain their caller, thread, action intent and receipts
across days. A date change is not a reason to start a different caller or ask
for the same posting instruction again. Connection health is separate from
workflow completion: a failed connection neither proves an action failed nor
authorizes repeating it.

The persistent transport records only fixed connection state from actual
`browser-mcp` tool failures, not assistant prose. On the next explicit retained
continuation, a closed browser transport—or a browser-using thread idle for at
least 15 minutes—gets one supported `config/mcpServer/reload` followed by bounded
connection-metadata readiness before any model turn. The installed protocol
reload takes null parameters and reloads this idle worker's MCP connections;
it does not restart Router, change permissions, open a page, or retry a tool or
turn. The runtime lease prevents recovery during another turn in that worker.
Fresh workers and recent healthy or connector-only calls skip this recovery.

A failed recovery returns before turn submission, preserves the saved caller
and pending intent, and reports the connection blocker. Readiness metadata is
not proof of browser/task success. The owning workflow still verifies uncertain
merges, contact saves, messages and notes before continuing; no completed action
is replayed. Synthetic tests cover next-day continuation, exact retained history,
one reload/one turn, cancellation, unavailable recovery and non-browser/prose
false positives. Activation in the already-running Router process requires an
explicitly authorized service restart; saving source alone does not activate it.

## Current state: Agent 360 restored

Sam explicitly requested Agent 360 re-enablement later on November 12, 2026.
Its existing Codex MCP entry is enabled again, and the original default legacy
MCP entry is restored. The global/project guidance and shared browser owner now
select Agent 360 for required Router UI work while native Chrome worker access
remains unverified. Sufficient direct connectors remain first. Background-window,
identity, action-time approval and duplicate-action safeguards are unchanged.
Connection restoration never resumes or repeats a saved customer action.

The native diagnostic notice is hidden when Agent 360 is explicitly configured
again. Configuration state is not proof of extension connectivity. A read-only
check through Router loaded `browser-mcp` as connected, but its public-page
navigation check reported the extension disconnected before creating a test tab.
No customer records or saved workflow were opened. The historical Chrome-only
diagnostics below do not describe the current Agent 360 authorization state.

Shared owner: `samgutierrez96/agent-skills`, `skills/browser-navigation/`.
Installed owner: `~/.codex/skills/browser-navigation/SKILL.md`.
The global Codex AGENTS rule applies the preference across projects; each of
the nine custom workflow skills references this owner. Explicit Agent 360-only
instructions in Notes, Zendesk and Account Merge are made surface-aware.

## Runtime boundary

The connected desktop ChatGPT Chrome extension is preferred for required browser
work. The normal Router project execution uses the current project AGENTS and
actual Codex app-server tools; its global/project source changes select the
native integration only where exposed. Neither project instructions nor a
desktop discovery result adds browser capabilities to a headless worker.

Sam subsequently disabled Agent 360 on November 12, 2026 to validate Chrome
without a fallback. The Codex `browser-mcp` server is disabled and its entry
has been removed from the legacy worker's default `~/.cursor/mcp.json`.
Existing processes may retain loaded tools until reloaded; instructions prohibit
using or re-enabling them. This does not uninstall the Agent 360 extension.
The legacy `agent-worker.mjs` still selects only separately configured MCP
servers: no native desktop MCP endpoint is invented and no headless migration
is claimed. Workers without Chrome must report a concrete browser blocker.
Other connector settings and credentials are unchanged. Custom
`SKILL_ROUTER_MCP_CONFIG` files must not reintroduce Agent 360. Validate actual
runtime capability when browser work is needed; log `unavailable` as appropriate.

## Native connection diagnostics — November 12, 2026

The Router process can outlive the desktop session that launched it. Its
inherited native channel paths can then expire; refreshing the webpage does not
replace the background process environment. Relaunch only after confirming that
no workflow is running. Preserve all retained state and receipts, and never
replay a customer action as a connection test.

`/api/runtime` now exposes metadata-only `native_browser_connection` status and
the page shows an explicit blocker notice. Health polling makes no browser calls
and does not disable sufficient direct connectors. Live inherited paths are
**unverified**, not proof of Chrome capability. Actual failed native tool calls
can classify disconnection or the exact Work-settings denial; assistant prose
cannot establish either. Paths, executor identities and arbitrary tool results
are not retained in this diagnostic state or returned in health responses.

An observed fresh-worker test reached the native service but returned “Local
browser use is disabled in Work settings,” while the initiating desktop chat
could list the Chrome integration. Therefore replacing an expired channel is
not sufficient to claim worker browser readiness. Do not disable signature or
access checks, impersonate another executor, reuse approval, or install a proxy
to bypass that denial. Supported runtime access remains a separate requirement.

The idle service was subsequently relaunched from a live desktop context with
all retained workflow-state file hashes unchanged. An explicit read-only test
through the replacement service still returned “native pipe closed before
response”; the worker notice classified it as disconnected. No customer action
was replayed. Native Chrome access in the initiating desktop chat does not
establish native Chrome access in the replacement app-server worker.

Local checks: 568 Python tests, submission checks, 17 routing and nine fast-path
cases, isolated native-connection/pending-outcome/theme browser tests, indexed
publication guard and whitespace checks passed. Browser tests used the existing
bundled Playwright via `NODE_PATH`, synthetic APIs only. The live read-only check
establishes a remaining connection blocker, not operational acceptance.

## Transport-only requirement and startup probe — November 12, 2026

Sam requires the existing Router interface, workflows, selected source packages,
retained conversations and business rules to remain unchanged. The requested
change is the browser transport only: ChatGPT Chrome instead of Agent 360. A
desktop handoff/redesign has not been selected or authorized as the solution.

A subsequent process check found live browser and app-tools channel paths, with
the same inherited context throughout the inspected Router worker tree. No
static override of those environment keys was found in the user configuration.
An isolated read-only probe supplied Router's existing client identity through
the installed CLI's `--startup-client-info` option as well as `initialize`.
`configRequirements/read` returned no explicit browser/computer-access ban; the
native `cua.listBrowsers()` call still returned the Work-settings denial. That
startup experiment was not applied to production because it did not fix access.

These results establish a continuing worker-specific access failure, not that
the user's desktop Chrome switch is off, nor that all external-worker
integration is categorically unsupported. A supported worker authorization and
connection path is still needed. No workflow was replayed or changed, no
handoff was implemented, and no browser-access checks were bypassed.

## Conversation-scoped access investigation — November 12, 2026

Read-only follow-up checks ruled out two additional explanations:

- An isolated worker with the separately configured legacy `node_repl` server
  disabled still received the native Work-settings denial. No machine setting
  was changed for this isolation test.
- `plugin/list` reports Chrome, Browser and Unified Computer Use installed,
  enabled and available. Explicitly selecting the returned Chrome plugin ID
  through a schema-supported mention input still received that denial. Plugin
  installation/selection alone is therefore not a demonstrated fix.

The browser-related environment settings in the inspected working desktop
native process and Router native process matched. The bundled native browser
service performs a signed access check using the current session and turn, as
well as the inherited executor context. Live shared channel paths consequently
do not establish authorization for a separately created Router conversation.
This is evidence about the failing access check, not permission to construct
private requests, borrow another conversation's identifiers, skip signature
verification or alter the vendor runtime.

The installed protocol exposes ordinary plugin discovery/selection and
platform-selected capability roots, but the inspected schema did not identify
a browser/Work-settings enrollment operation for this client. Capability-root
identifiers must come from their selecting platform; none were invented. The
remaining task is a supported authorization path for Router's own native
session/turn, with the existing workflows and approvals preserved. The goal
remains incomplete; these diagnostic results are not browser acceptance.

### Retained lifecycle check

Earlier native availability probes were ephemeral, whereas operational Router
cases retain their conversations. A synthetic retained conversation was tested
separately, then its worker was closed and that exact conversation resumed in a
new worker. Both native `cua.listBrowsers()` calls returned the Work-settings
denial; the resume retained the same thread identity. No customer records were
read and no business action was executed. Persistence and ordinary resume alone
are therefore not a demonstrated authorization fix. Do not present ephemeral
test failures as the only evidence for retained operational cases.

### Blocker audit

The same worker-specific native access failure remained through the original
goal turn and two continuations. The final read-only state check found Router
running on app-server, live inherited channel paths, native browser/computer
features enabled, Agent 360 disabled, and no running managed control socket at
the installed CLI's documented default location. No changed condition justified
another identical model/browser probe.

The requested replacement has **not** passed acceptance. It still needs a
supported way for the native desktop host to authorize Router's own session
and turn, followed by verification through Router itself of browser availability,
the required unfocused task window, reads/navigation, retained resume and
required action-time approvals. Direct-connector-first routing, workflow source
ownership, caller isolation and completed-action receipts must remain unchanged.
Desktop-chat success and synthetic regression tests alone cannot satisfy this.

The investigation is blocked pending supported integration/enrollment guidance
or an equivalent product-side authorization change. This is not a conclusion
that every external-worker integration is impossible. No handoff redesign,
identity borrowing, guard bypass, vendor-cache patch or Agent 360 fallback was
implemented. A support escalation, if requested, should contain only the
synthetic reproduction and fixed diagnostic outcomes above, not customer cases,
channel paths, executor identities, credentials or browsing history.

## Guarded execution repair — November 13, 2026

The inventory-owned browser package supplies a tested orchestration guard for
Agent 360, not a Router workflow overlay. It decodes nested MCP JSON, groups
already-decided sequential steps and resolves uncertain background-click results
only through fresh read-only postconditions. It never retries an action or
selects a customer. Native-first wording was reconciled in the owning workflow
sources; the merge owner specifies the plural OpsHub customer route.

Router includes the shared package's inventory-verified instructions and code in
context revision hashes. Notes continuation refreshes exact browser instruction
text when those dependencies change; helpers remain on-demand and maintenance
does not resume a customer action. A configured connection and synthetic tests
do not prove live browser capability or a new end-to-end latency target.

## Worker surface isolation and blocker replies — November 13, 2026

When Agent 360 is explicitly configured, Router starts its app-server workers
with process-local native browser/computer feature and bundled-plugin overrides.
Feature flags alone did not remove the plugin-exposed `cua_repl` surface; both
layers are disabled for these workers. Desktop settings, direct connectors,
other plugins, selected models, permissions and owning workflow sources remain
unchanged. Fresh and resumed callers use this same worker configuration.

An invalid note response without an actual operator question remains partial
with attention and posting intent retained, not a fabricated `needs_input`
question. Existing saved responses whose fallback copied the complete blocker
into the question field are repaired for display only. Their original text,
caller identity and receipts are unchanged; opening them performs no action.
Notes, retained tasks, account merge and escalations share this presentation.

## Timing

The shared skill includes a private metadata-only logger, stopwatch and paired
summary. Browser-block and complete-workflow times are distinct. Track retries,
failed/blocked attempts, cache/order and fallback reasons. Logs live outside both
repositories under `~/.codex/browser-benchmarks/`; do not attach customer payloads
or replay merges, case closures, sends, note posts or bookings for comparisons.

Use matched, sequential read-only pairs with alternating starting order; require
at least five successful balanced warm pairs before describing a directional
browser signal. Public-page tests do not establish Admin/OpsHub performance.
Existing Router `run_metrics.py` timings measure a different scope and must not
be presented as matched browser comparisons. No telemetry/UI feature is claimed
here; recording is performed by the browser workflow using the shared logger.

## Local validation and publication

### Background pointer delivery investigation — November 19, 2026

The installed Agent 360 1.31.0 guarded click path intentionally returns an
uncertain outcome when no pointer event reaches its bound target. That branch
does not run a second synthetic click. Preserve this duplicate-action safeguard;
neither a retry loop nor a success-label rewrite repairs delivery.

The opt-in `scripts/probe_background_focus.mjs` launches a fresh headless
Chromium profile and synthetic data pages only. It never connects to working
Chrome or a retained profile. Its direct CDP experiment compares focus emulation
on/off, checks a single synthetic activation and preserves a sentinel input.
Headless Chrome did not reproduce the desktop window-focus condition, so these
results do not verify a background-click fix. A visible-window experiment also
did not establish a non-focus-stealing result; the saved diagnostic deliberately
has no visible-window mode. No focus-emulation workaround is installed.

The current vendor package and extension are read-only investigation sources,
not Router-owned files to patch in place. A maintained extension-level change,
its isolated validation and any subsequent shared-extension reload require an
explicitly approved scope. No customer action is part of this diagnostic, and
the existing foreground workaround is not a claimed permanent solution.

### Staged extension-level candidate — November 19, 2026

After approval to work on the extension-level repair, Router-owned source lives
in `browser-transport/agent360-background-focus.js` and its wrapper. The helper
uses temporary CDP page-focus emulation only for the exact active, visible task
tab in an unfocused window. It invokes no foreground/window/tab activation API,
verifies setup before input, and wraps one call to the unmodified vendor click
guard. Original blocked, unknown, sent and successful outcomes are preserved.
Emulation cleanup runs after success or failure; failed cleanup cannot erase an
already-delivered click and prevents later input on that tab. No click is retried.

`scripts/build_agent360_background.py` stages a new ignored copy only after
checking the vendor repository, version and exact background-source hash.
It refuses existing/out-of-runtime outputs and does not install, reload, update
configuration or change extension permissions. The current reviewed input is
Agent 360 1.31.0, SHA-256
`621182a937c32c073bdf103624ee9bb77165b3c91bd016aa17411b723ee78cd0`.
Vendor/npm caches and the current installed extension remain unchanged.

Controller/build tests cover setup failure before pointer input, overlapping
tab leases, one original invocation, unchanged uncertain/sent flags, cleanup
failure, provenance, no vendor writes and no permission expansion. These checks
do not prove background event delivery in the working browser. The staged
candidate is **not activated or live-validated**. Shared-extension activation
and an explicitly authorized synthetic-only background test remain pending.
Never use a customer merge/post/send as the test, answer an unknown password
prompt, or bypass managed-extension policy. Isolated test launches use a fresh
profile with basic/mock credential storage, not the user's keychain or profile.

Run shared timing tests and skill validation, verify source/mirror inventory
hashes, and run focused source-catalog/project-parity checks. No live customer
actions are part of validation. Save locally on the existing working branches;
publication and main integration remain with the existing 7 p.m. sync.

### Admin Customers navigation and pre-submit status, December 23, 2026

The inventory-selected account-merge package owns initial Customers navigation
in its Admin access helper. This is not activation of the staged extension.
The helper checks the original task tab and visible index anchor, uses one
link activation without pointer input, and observes Search readiness in the
background. Page focus alone does not establish OS window focus. Actual
focus or binding failures still stop input. The isolated browser tests model
focus and intercept navigation; they do not certify the live extension.

Router keeps an explicit pre-submit focus stop and joint pending merge/note
visible as a merge blocker. With no draft, receipts or conflicting correction
evidence, the read-only status check can return not_prepared. Neither path
executes a continuation. The service change requires an approved idle restart
and the display change a safe page refresh. Do not repeat customer work to
activate or validate these changes.

### Background search and saved-call continuation, December 23, 2026

Agent 360 reported a focused document immediately after a successful CSS
fill in two separate task windows. A simulated focus signal that remained
false after fill missed the failure. The merge owner now opens the normal
Admin search results on the already verified form route, without mouse or
keyboard input. The separate warning-only control never submits a merge.
The reviewed final click remains bound to the pair, warning and journal.
No extension changes or foreground fallback are needed.

For saved Call notes with a reported pre-submit background blocker, the
explicit Continue merge and note action uses the existing selected-call
reply transport. It checks the saved version and caller again before sending
the operator's button choice. A missing or uncertain receipt is never a
merge authorization. Draft-only calls, outstanding choices, conflicted or
changed calls and unsent edits cannot be continued by that button. Viewing
history does not resume anything. The owning workflow still reconciles prior
actions before any write. The UI requires an operator-safe page refresh;
these changes do not require a backend restart.

### Duplicate targeting and archived-call recovery, December 23, 2026

The merge skill owns candidate contact selection. A search prerequisite is
not a missing-note receipt. Router recognizes a reported blocked duplicate
lookup with joint pending status and explicit no-change evidence. It uses
the existing guarded continuation only for eligible saved calls.

Older versions could rotate a detached saved call into its own archive. On
explicit Resume, the exact, unique archive can move into a distinct durable
slot if its verified owner occupies the original slot. A foreign slot, shared
thread, ambiguous archive or occupied destination still blocks. New calls
use a separate session instead of recycling a dedicated recovery file.
History inspection never moves a session or replays work. This backend
change requires an approved idle restart, then a safe page refresh.

### Post-merge cleanup, December 23, 2026

Admin success and contact cleanup are different stages. A reported merge
followed by blocked contact verification supersedes an older pre-submit
display, not the need for original pair evidence. For an eligible saved call,
Preview contact cleanup sends only that operator-selected follow-up after
the existing caller/version and unsent-work checks. It never retries Admin,
approves an update or posts a note. The merge owner uses the official OpsHub
connector, retains the original approval boundary and checks persistence.
No draft means no body to check; earlier drafts, receipts and uncertain
outcomes retain their independent verification path.
