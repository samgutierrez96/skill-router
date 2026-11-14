# Agent verification reliability — November 13, 2026

Status: local implementation on the existing working branches. No customer
workflow is replayed by validation or connection checks. Publication remains
with the scheduled 7 p.m. America/New_York synchronization.

## Ownership

Skill Router owns checkpoint transport, durable private request storage, runtime
deadlines and presentation. The inventory-selected agent-verification package
owns UI probes, identity/status interpretation and control helpers. The shared
browser-navigation package still owns transport selection and safety rules.
There is no Router business-rule overlay or new browser endpoint.

## Completion independent of wrap-up

The generic bridge loads only an explicitly registered checkpoint module from a
reconciled source inventory, compiling the validated snapshot rather than a
possibly stale file/bytecode. The owner observes native runtime MCP events, not
assistant prose, command output or caller messages. It accepts exact trusted
read-only probe code only from completed browser-mcp script calls.

The OpsHub list_customers result must resolve one exact input account. Initial
customer identity, the bound Alfred case, actual Case Closed readback and final
same-account OpsHub statuses establish completion. Case binding requires the
actual customer link or exact email plus license. Missing/ambiguous fields fail
closed; changed customer/case identity invalidates that run's checkpoint.
No click acknowledgement establishes completion. Confidence or government ID
validation is never inferred from saved account statuses.

Each checkpoint is synchronously flushed to the private retained request file
and its containing directory. It retains minimal case/customer links and status
facts, not emails, licenses, page contents or credentials. The native thread ID
is bound before completion. Checkpoints are scoped to the request, not borrowed
from a prior request or customer. Existing restart/interruption safety gates stay
in place; reopening a response is read-only and never resumes the worker.

After a complete checkpoint, the worker has at most eight seconds to close its
own tabs and deliver. A timeout/disconnect preserves the verified result, with a
separate wrap-up warning; partial evidence remains partial with its actual
remaining verification. Timing logs do not copy checkpoints or customer links.

## Fewer round trips and bounded failure

Owner-side helpers build observed-control Agent 360 expressions with ordinary
CSS and exact text, rejecting missing/duplicate/disabled controls before writes.
Text setters dispatch UI events, and custom-combobox opening is explicit. Known
fields and a known Search control can share one guarded batch. New menus,
identity decisions and closure warnings remain separate review boundaries.
These are UI operations, not hidden service calls or a native-browser scripting
workaround. Failed/uncertain stages lock dependent work and cannot auto-retry.

No foreground activation, model/permission change, extension reconfiguration,
customer benchmark, automatic case replay or raised global timeout is included.

## Validation and rollout

- `scripts/test_workflow_checkpoints.py`: exact-source evidence, identity and
  status mismatches, duplicate events, persistence failure, restart, request
  isolation and no replay.
- `scripts/test_app_server.py`: checkpoint survival after synthetic transport
  failure/timeout and stopping safely when the durable save fails.
- Owner `scripts/test_controls.mjs`: intercepted synthetic browser UI, search
  events, radios/dialogs, delayed saves, one-submit guards and readback probes.
- `scripts/probe_verification_browser.py`: opt-in isolated actual Router-worker
  Agent 360 test using only loopback synthetic controls and a frame. Its local
  fixture counters, not model prose, determine one-save/one-search acceptance.
  It must not be invoked by the ordinary regression suite.

The actual Router-worker loopback test passed on November 13: exactly one save,
one frame search, both reporting no keyboard focus; total elapsed 74.428 seconds.
Local DOM tests and loopback acceptance do not establish Alfred/React event
compatibility, identity-link availability or end-to-end customer latency.
Observe the next normally authorized verification; do not create an extra case
to test. Keep the under-two-minute target provisional. Reload the idle local
Router service to activate backend changes; preserve unsent input and retained
data. Final full Python suite: 608 tests passed, including thread-binding and
bounded wrap-up coverage. Submission, routing/fast-path, verification decision UI
and owner control/readback tests also passed. The idle local port-4178 service
was reloaded and its checkpoint capability verified; all five retained
conversation/workflow state-file hashes were unchanged across activation.
