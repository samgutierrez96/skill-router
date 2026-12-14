"""Narrow bridge to the configured, identity-pinned Zendesk MCP. No model calls.

The child uses the existing connector's SDK environment. Credentials stay only
in process memory/environment, never arguments, stdout, files or UI responses.
"""
import json
import os
from pathlib import Path
import subprocess
import sys

from zendesk_review import ReviewUnavailable

ROOT = Path(__file__).resolve().parent
TOOLS = {'merge_tickets', 'get_merge_status', 'reopen_merge_source'}


class MergeConnectionChanged(ReviewUnavailable):
    code = 'merge_connection_changed'


class MergeCapabilityUnavailable(MergeConnectionChanged):
    code = 'merge_requester_review_unavailable'


class MergeConnector:
    def call(self, tool, arguments, expected_connection=None):
        if tool not in TOOLS:
            raise ReviewUnavailable('Only guarded merge, separately approved source reopening and read-only verification are supported.')
        try:
            config = json.loads(Path(os.environ.get('SKILL_ROUTER_MCP_CONFIG',
                Path.home()/'.cursor/mcp.json')).read_text())['mcpServers']['zendesk']
            launcher = Path(config['command'])
            # The registered local console entry point names its installed SDK
            # interpreter. No guessed global Python, uvx cache or browser fallback.
            with launcher.open() as source:
                first = source.readline().strip()
            python = Path(first[2:]) if first.startswith('#!/') else None
            if not python or not python.is_file() or not python.name.lower().startswith(('python', 'pypy')):
                raise ValueError()
            result = subprocess.run([str(python), str(Path(__file__).resolve()), '--child'],
                input=json.dumps({'tool':tool,'arguments':arguments,
                                  'expected_connection':expected_connection}),
                capture_output=True, text=True, timeout=55, cwd=ROOT)
            if result.returncode:
                raise ValueError()
            payload = json.loads(result.stdout)
            if isinstance(payload,dict) and payload.get('bridge_error') == 'requester_review_unsupported':
                raise MergeCapabilityUnavailable('The configured Zendesk connector needs the reviewed-requester update. No ticket action was started.')
            if isinstance(payload,dict) and payload.get('bridge_error') == 'connection_changed':
                raise MergeConnectionChanged('The operator connection changed before the merge tool started. Preview again.')
            if not isinstance(payload, dict) or payload.get('bridge_error'):
                raise ValueError()
            if (not isinstance(payload.get('connection_id'), str)
                    or not isinstance(payload.get('result'), dict)):
                raise ValueError()
            if expected_connection is not None and payload['connection_id'] != expected_connection:
                raise ValueError()
            return payload
        except MergeConnectionChanged:
            raise  # A proven pre-call refusal is not an uncertain write.
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
            raise ReviewUnavailable('The merge connector did not return a verified response. '
                'Use Check result for an accepted attempt; do not resubmit it. '
                'The configured Router operator connection and local connector SDK must be available.') from None


async def child(request):
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    from zendesk_operator import connector_launch
    tool, arguments = request.get('tool'), request.get('arguments')
    if tool not in TOOLS or not isinstance(arguments, dict):
        raise ValueError()
    command, args, env, connection, binding = connector_launch()
    if request.get('expected_connection') not in (None, connection):
        raise MergeConnectionChanged('The operator connection changed. Review again before merging.')
    async with stdio_client(StdioServerParameters(command=command, args=args, env=env)) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            available = {entry.name:entry for entry in (await session.list_tools()).tools}
            names = set(available)
            if not {'merge_tickets', 'get_merge_status', tool} <= names:
                raise ReviewUnavailable('Refresh the Zendesk connector to expose its merge tools.')
            if arguments.get('review_requesters') is True and not {'review_requesters','approved_requester_ids'} <= set(
                    available[tool].inputSchema.get('properties',{})):
                # Exit SDK task groups normally. A proven pre-call refusal must
                # not be flattened into an uncertain mutation/transport failure.
                return {'bridge_error':'requester_review_unsupported'}
            response = await session.call_tool(tool, arguments)
            if response.isError:
                raise ReviewUnavailable('The merge tool did not confirm its result.')
            result = json.loads(next(item.text for item in response.content if item.type == 'text'))
            return {'connection_id':connection, 'operator_id':binding['operator_id'], 'result':result}


if __name__ == '__main__':
    import asyncio
    try:
        if sys.argv[1:] != ['--child']:
            raise ValueError()
        incoming = sys.stdin.read(120000)
        request = json.loads(incoming)
        print(json.dumps(asyncio.run(asyncio.wait_for(child(request), 50))))
    except MergeConnectionChanged:
        print(json.dumps({'bridge_error':'connection_changed'}))
    except Exception:
        # Never echo exception text: it can contain credentials or private tool data.
        print(json.dumps({'bridge_error':True}))
        raise SystemExit(1)
