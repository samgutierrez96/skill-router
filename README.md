# Skill Router

Standalone, agent-agnostic routing for the current Codex skills.

## Run locally

Double-click `start.command`, or run:

```bash
cd "/Users/sam.gutierrez@opendoor.com/Documents/Skill Router"
python3 server.py
```

Open <http://127.0.0.1:4174>.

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
- Uses a small in-memory cache keyed by file modification metadata.
- Does not modify any source skill or the existing XA Command Center.

## Next slice

Configure `CURSOR_API_KEY` and test the Codex adapter. Then add output-contract validators and additional provider adapters behind the same interface.

## Connector configuration

The router reads `~/.cursor/mcp.json` without exposing credentials. Zendesk receives the configured `opshub` and `browser-mcp` servers. If present, Glean is loaded from its local OAuth files. Slack is opt-in through the two `SKILL_ROUTER_SLACK_MCP_*` environment variables; the router does not invent a Slack endpoint or channel.
