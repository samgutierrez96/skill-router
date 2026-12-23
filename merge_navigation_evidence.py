"""Read the final navigation observation from one bound interrupted Notes turn.

Never execute archived code, retain tool arguments, or infer account state
from the absence of a receipt. This is context for the owner, not permission.
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re


def navigation_tail(events, thread, row):
    calls = row['data'].get('tool_receipts') or {}
    if row.get('state') != 'cancelled' or calls.get('truncated') is not False:
        return None
    turn = None
    matched = interrupted = False
    tools, observed = [], []
    for event in events:
        if event.get('type') != 'event_msg':
            continue
        stamp = datetime.fromisoformat(event['timestamp'].replace('Z','+00:00')).timestamp()*1000
        if not row['createdAt'] <= stamp <= row['updatedAt']:
            continue
        data = event['payload']
        kind = data.get('type')
        if kind == 'task_started':
            if turn or not data.get('turn_id'):
                return None
            turn = data['turn_id']
        elif kind in {'item_completed','turn_aborted','task_complete'}:
            if not turn or data.get('turn_id') != turn or interrupted or kind == 'task_complete':
                return None
            if kind == 'turn_aborted':
                interrupted = data.get('reason') == 'interrupted'
                continue
            if data.get('thread_id') != thread:
                return None
            item = data['item']
            if item['type'] == 'UserMessage':
                if matched or len(item['content']) != 1 or item['content'][0].get('text') != row['query']:
                    return None
                matched = True
            elif item['type'] == 'CommandExecution':
                if tools or item.get('exit_code') != 0:
                    return None
                observed.append('command_execution')
            elif item['type'] == 'McpToolCall':
                if not matched or item['status'] != 'completed' or item['server'] != 'browser-mcp':
                    return None
                observed.append(item['tool'])
                tools.append(item)
            elif item['type'] != 'AgentMessage':
                return None
    if (not matched or not interrupted or len(tools)<2
            or observed != [call['tool'] for call in calls['calls']]
            or any(call['outcome']!='completed' for call in calls['calls'][-2:])):
        return None
    previous,click = tools[-2:]
    if previous['tool'] != 'browser_execute_script' or click['tool'] != 'browser_click':
        return None
    def result(item):
        content = item['result']['content']
        return json.loads(content[0]['text']) if len(content)==1 else {}
    before = result(previous).get('result') or {}
    after = result(click)
    if (before.get('state') not in ('open-menu','navigate') or before.get('section') not in ('data','links')
            or before.get('target') not in ('links','merge') or not before.get('selector')
            or click.get('arguments') != {'selector':before['selector']}
            or after.get('ok') is not True or after.get('landed') is not True
            or after.get('fallbackFired') is not False):
        return None
    return {key:before[key] for key in ('state','section','target')}


def archive_projection(thread, project, project_events, *, root=None):
    if not isinstance(thread,str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}',thread):
        return None
    if root is None:
        if os.environ.get('SKILL_ROUTER_TEST_MODE'):
            return None
        root = Path(os.environ.get('CODEX_HOME',Path.home()/'.codex'))/'sessions'
    try:
        day = datetime.fromtimestamp(int(thread.replace('-','')[:12],16)/1000,timezone.utc)
        directory = root.resolve()/day.strftime('%Y/%m/%d')
        files = list(directory.glob('rollout-*-'+thread+'.jsonl'))
        if len(files)!=1 or files[0].resolve()!=files[0] or files[0].stat().st_size>64000000:
            return None
        with files[0].open(encoding='utf-8') as source:
            meta=json.loads(next(source))
            if (meta['type']!='session_meta' or meta['payload']['id']!=thread
                    or Path(meta['payload']['cwd']).resolve()!=project.resolve()):
                return None
            return project_events((json.loads(line) for line in source if line.strip()))
    except (ValueError,KeyError,OSError,StopIteration,TypeError,AttributeError,IndexError,OverflowError):
        return None


def read(thread, row, project, *, root=None):
    return archive_projection(thread, project, lambda events:navigation_tail(events, thread, row), root=root)
