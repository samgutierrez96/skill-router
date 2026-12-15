#!/usr/bin/env python3
"""Explicit isolated pilot, not the production request handler.

Reads JSONL commands from stdin and writes protocol results to stdout. Default
mode is preparation only, with no app-server or remote tool calls. --execute
opts into a fresh ephemeral transport thread using the operator's existing
permissions, never an active ticket conversation. No model turn is started.
"""
import argparse
import json
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from browser_pilot import PilotError, RouterBrowserPilot
from source_catalog import SourceCatalog


def private_json(path):
    path = Path(path).resolve(strict=True)
    if path.stat().st_mode & 0o077:
        raise PilotError('Keep the pilot deployment file private (mode 600).')
    return json.loads(path.read_text())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', required=True, help='Canonical agent-skills clone')
    parser.add_argument('--deployment', required=True, help='Private isolated worker configuration')
    parser.add_argument('--journal', required=True, help='Private local submission journal, outside either repository')
    parser.add_argument('--owner', default='zendesk')
    parser.add_argument('--router-model', default='opendoor/gpt-6.3-astra')
    parser.add_argument('--execute', action='store_true', help='Permit explicitly requested paid read-only jobs')
    args = parser.parse_args()
    repository = Path(args.repository).resolve()
    journal = Path(args.journal).resolve()
    if any(journal == root or root in journal.parents for root in (ROOT, repository)):
        raise PilotError('The private submission journal cannot be stored in a public repository.')
    deployment = private_json(args.deployment)
    registry = json.loads((ROOT / 'registry.json').read_text())['skills']
    selected = next((row for row in registry if row['id'] == args.owner), None)
    if selected is None:
        raise PilotError('Choose an existing registered workflow.')
    catalog = SourceCatalog(repository, Path.home(), registry)
    client, pilot, thread_id = None, None, None
    try:
        if args.execute:
            # Import only in explicit execution mode. Do not load server.py,
            # initialize persisted customer state or borrow an operational chat.
            import app_server
            settings = app_server.permission_settings()
            if settings['approvalPolicy'] != 'never':
                raise PilotError('Direct pilot execution requires the operator\'s existing full-access setting; no setting was changed.')
            source = Path(selected['source']).expanduser().resolve()
            workspace = next((folder for folder in source.parents if (folder / 'AGENTS.md').is_file()), None)
            if workspace is None:
                raise PilotError('The registered workflow project is unavailable.')
            client = app_server.AppServer(shutil.which('codex') or 'codex', workspace,
                        isolated_mcp_endpoints={'gumloop':'https://mcp.gumloop.com/gumloop/mcp'})
            thread_id = client.start_isolated_tools_thread(args.router_model)
            ready = client.wait_for_mcp(thread_id, 'gumloop', timeout=20)
            if ready != 'ready':
                raise PilotError('The isolated Gumloop MCP connection did not become ready.')
        pilot = RouterBrowserPilot(client=client, thread_id=thread_id or 'preparation-only',
                    catalog=catalog, deployment=deployment, journal_path=journal, owner_route=args.owner)
        for line in sys.stdin:
            if not line.strip():
                continue
            try:
                command = json.loads(line)
                if command.get('action') == 'prepare':
                    result = pilot.prepare(command['input'])
                elif command.get('action') == 'read' and args.execute:
                    result = pilot.read(command['input'], reuse=command.get('reuse'),
                                        timeout_ms=command.get('timeout_ms', 30000))
                elif command.get('action') == 'wait' and args.execute:
                    result = pilot.wait(command['session_id'], timeout_ms=command.get('timeout_ms', 30000))
                else:
                    raise PilotError('Preparation-only mode, or unsupported action. Nothing was submitted.')
                print(json.dumps({'status':'ok', 'result':result}), flush=True)
            except PilotError as error:
                print(json.dumps({'status':'blocked', 'message':str(error)}), flush=True)
            except (KeyError, ValueError):
                # Runtime output can be piped to a private operator. Do not
                # dump arbitrary connector exceptions, prompts or credentials.
                print(json.dumps({'status':'blocked', 'message':'Pilot command failed validation or execution. No automatic retry; retain its submission journal.'}), flush=True)
    finally:
        if pilot:
            pilot.close()
        if client:
            client.close()


if __name__ == '__main__':
    try:
        main()
    except (PilotError, ValueError, OSError) as error:
        raise SystemExit(str(error))
