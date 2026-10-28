"""Escalation presentation evidence from completed tool calls, never prose."""
import json
import re
import note_receipts


def canonical_slack_url(value):
    """Thread query parameters identify context, not a different message."""
    if not isinstance(value, str):
        return ''
    match = re.fullmatch(r'(https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+/p[0-9]+)(?:\?[^\s]*)?', value)
    return match.group(1) if match else ''


def from_item(item):
    note = note_receipts.from_item(item)
    if note:
        return {'posted_note': {**note, 'body': item['arguments']['variables']['body']}}
    if (item.get('type') != 'mcp_tool_call'
            or item.get('server') not in {'slack', 'codex_apps'}
            or item.get('status') != 'completed'
            or item.get('error')):
        return {}
    result = item.get('result') or {}
    if not isinstance(result, dict) or result.get('isError'):
        return {}
    urls = set()
    tool = item.get('tool', '')
    if item.get('server') == 'codex_apps':
        if not tool.startswith('slack.'):
            return {}
        tool = tool[len('slack.'):]
    if tool not in {'slack_send_message', 'slack_send_message_draft', 'slack_search_public_and_private', 'slack_read_channel'}:
        return {}
    for block in result.get('content') or []:
        if not isinstance(block, dict) or block.get('type') != 'text':
            continue
        try:
            data = json.loads(block.get('text', ''))
        except (ValueError, TypeError):
            continue
        if (not isinstance(data, dict) or data.get('error') or data.get('errors')
                or data.get('ok') is False or data.get('status') in {'failed', 'error', 'rejected'}):
            continue
        if tool == 'slack_send_message_draft':
            draft_id = data.get('draft_id')
            if isinstance(draft_id, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', draft_id):
                draft = {'draft_id':draft_id}
                link = data.get('channel_link', '')
                if isinstance(link, str) and re.fullmatch(r'https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+', link):
                    draft['draft_url'] = link
                return {'draft':draft}
            continue
        if tool == 'slack_search_public_and_private':
            results = data.get('results', '')
            if isinstance(results, str):
                for record in re.split(r'(?m)^### ', results)[1:]:
                    metadata, separator, _ = record.partition('\nText:')
                    if separator:
                        for url in re.findall(r'^Permalink: \[[^\]\r\n]*\]\((https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+/p[0-9]+(?:\?[^\s)]*)?)\)[ \t]*$', metadata, re.M):
                            urls.add(canonical_slack_url(url))
            continue
        if tool == 'slack_read_channel':
            messages = data.get('messages', '')
            args = item.get('arguments') or {}
            if isinstance(messages, str) and isinstance(args, dict):
                channel = re.match(r'^Channel:[^\r\n]*\(([A-Z0-9]+)\)[ \t]*\r?\n', messages)
                if channel and channel.group(1) == args.get('channel_id'):
                    stamps = re.findall(r'^=== [^\r\n]+ ===[ \t]*\r?\nMessage TS: ([0-9]+\.[0-9]{6})[ \t]*$', messages, re.M)
                    return {'slack_message_keys':[channel.group(1) + '/p' + stamp.replace('.', '') for stamp in stamps]}
            continue
        for key in ('permalink', 'url', 'message_url', 'message_link'):
            url = data.get(key)
            if canonical_slack_url(url):
                urls.add(canonical_slack_url(url))
    return {'slack_urls': sorted(urls)} if urls else {}
