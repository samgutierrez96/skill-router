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


CASE_URL = r'https://opshub\.apps\.opendoor\.com/(?:customers|property)/[a-zA-Z0-9-]+(?:/flip/[a-zA-Z0-9-]+)?'


def case_links_in(text):
    """OpsHub case URLs a workflow itself composed; never prose or a guess.

    The owning skill requires the property link and the caller link in the same
    composed message, so those two canonical URLs are a verified statement of
    which caller and property this request concerns. Only the exact canonical
    forms count; a stray or malformed link is not an identity.
    """
    if not isinstance(text, str) or not text or len(text) > 20000:
        return []
    return sorted(set(re.findall(CASE_URL, text)))


def case_links(item):
    """Bind a composed send/draft message to its verified case identity."""
    arguments = item.get('arguments') if isinstance(item, dict) else None
    if not isinstance(arguments, dict):
        return []
    return case_links_in(arguments.get('message'))


def from_item(item):
    # Retain the exact submitted target/hash even when a completed create call
    # fails. One success out of two attempted targets is not full completion.
    args = item.get('arguments') or {}
    args = args if isinstance(args, dict) else {}
    variables = args.get('variables') or {}
    if (item.get('type') == 'mcp_tool_call' and item.get('server') == 'opshub'
            and item.get('tool') == 'call_operation' and item.get('status') == 'completed'
            and not item.get('error') and args.get('operation_name') == 'GetRespondToSmsCustomer'
            and isinstance(variables, dict) and isinstance(variables.get('uuid'), str)):
        # A current profile is a candidate until the retained operator contact
        # matches it. Never bind a property-linked contact or search hit alone.
        result = item.get('result') or {}
        if isinstance(result, dict) and not result.get('isError'):
            profiles = []
            for block in result.get('content') or []:
                try:
                    data = json.loads(block.get('text', '')) if block.get('type') == 'text' else {}
                    current = data['customerService']['get']['customer']
                    if (not any(data.get(key) for key in ('errors','error','_error','_dry_run'))
                            and isinstance(current, dict) and current.get('uuid') == variables['uuid']):
                        profiles.append(current)
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue
            if len(profiles) == 1:
                return {'customer_profiles':profiles}
    target = None
    if (item.get('type') == 'mcp_tool_call' and item.get('server') == 'opshub'
            and item.get('tool') == 'call_operation' and args.get('operation_name') == 'CreateCustomerNote'
            and args.get('dry_run') is not True
            and isinstance(variables, dict) and variables.get('contextType') == 'CONTACT'
            and isinstance(variables.get('contextIdentifier'), str)
            and re.fullmatch(r'[A-Za-z0-9-]{1,200}', variables['contextIdentifier'])
            and isinstance(variables.get('body'), str) and variables['body'].strip()):
        target = {'customer_url':'https://opshub.apps.opendoor.com/customers/' + variables['contextIdentifier'],
                  'body_sha256':note_receipts.body_hash(variables['body'])}
    note = note_receipts.from_item(item)
    if note:
        return {'posted_note': {**note, 'body': item['arguments']['variables']['body']}, 'note_target':target}
    if target:
        return {'note_target':target}
    # Current CONTACT reads verify surviving notes; empty/partial lists never
    # prove deletion. Prior create receipts and assistant prose are not reads.
    if (item.get('type') == 'mcp_tool_call' and item.get('server') == 'opshub'
            and item.get('tool') == 'call_operation' and item.get('status') == 'completed'
            and not item.get('error') and args.get('operation_name') in {
                'SearchAcqNotes', 'SearchFlipNotes', 'AcqSearchFlipNotes', 'SearchRespondToSmsNotes', 'SearchHqiFlipNotes'}
            and isinstance(variables, dict) and variables.get('contextType') == 'CONTACT'
            and isinstance(variables.get('contextIdentifiers'), list)):
        result = item.get('result') or {}
        observed = []
        if not isinstance(result, dict) or result.get('isError'):
            return {}
        for block in result.get('content') or []:
            if not isinstance(block, dict) or block.get('type') != 'text':
                continue
            try:
                data = json.loads(block.get('text', ''))
                if not isinstance(data, dict) or data.get('errors') or data.get('error'):
                    continue
                rows = data['notes']['searchNotes']['notes']
                for row in rows if isinstance(rows, list) else []:
                    if not isinstance(row, dict):
                        continue
                    customer, body, identity = row.get('contextIdentifier'), row.get('body'), row.get('id')
                    if (isinstance(customer, str) and customer in variables['contextIdentifiers']
                            and re.fullmatch(r'[A-Za-z0-9-]{1,200}', customer)
                            and isinstance(identity, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', identity)
                            and isinstance(body, str) and row.get('contextType', 'CONTACT') == 'CONTACT'):
                        observed.append({'note_id':identity, 'customer_url':'https://opshub.apps.opendoor.com/customers/' + customer,
                                         'body':body, 'body_sha256':note_receipts.body_hash(body),
                                         'created_at':row.get('createdAt')})
            except (ValueError, KeyError, TypeError):
                continue
        return {'observed_notes':observed} if observed else {}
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
    if tool not in {'slack_send_message', 'slack_send_message_draft', 'slack_search_public_and_private',
                    'slack_read_channel', 'slack_read_thread'}:
        return {}
    identity = case_links(item) if tool in {'slack_send_message', 'slack_send_message_draft'} else []
    for block in result.get('content') or []:
        if not isinstance(block, dict) or block.get('type') != 'text':
            continue
        try:
            data = json.loads(block.get('text', ''))
        except (ValueError, TypeError):
            continue
        if (not isinstance(data, dict) or data.get('error') or data.get('errors') or data.get('_error')
                or data.get('ok') is False or data.get('status') in {'failed', 'error', 'rejected'}):
            continue
        if tool == 'slack_send_message_draft':
            draft_id = data.get('draft_id')
            if isinstance(draft_id, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', draft_id):
                draft = {'draft_id':draft_id}
                link = data.get('channel_link', '')
                if isinstance(link, str) and re.fullmatch(r'https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+', link):
                    draft['draft_url'] = link
                evidence = {'draft':draft}
                if identity:
                    evidence['case_links'] = identity
                return evidence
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
        if tool == 'slack_read_thread':
            # A successful exact-message read verifies the requested message and
            # every message that same read actually returned. Requiring the
            # requested message to be the connector's first record keeps this an
            # exact read; the sibling records are messages that demonstrably
            # exist in that thread, which is what a posted note links to. Links
            # and header-like text inside a body are never evidence, and this
            # never becomes an automatic-send receipt.
            messages = data.get('messages')
            channel, stamp = args.get('channel_id'), args.get('message_ts')
            if (isinstance(channel, str) and re.fullmatch(r'[A-Z0-9]+', channel)
                    and isinstance(stamp, str) and re.fullmatch(r'[0-9]+\.[0-9]{6}', stamp)
                    and isinstance(messages, str)):
                header = re.match(r'\A=== [^\r\n]+ ===[ \t]*\r?\n'
                                  r'From: [^\r\n]+\r?\nTime: [^\r\n]+\r?\n'
                                  r'Message TS: ([0-9]+\.[0-9]{6})[ \t]*(?:\r?\n|\Z)', messages)
                if header and header.group(1) == stamp:
                    stamps = {stamp, *re.findall(r'^Message TS: ([0-9]+\.[0-9]{6})[ \t]*$', messages, re.M)}
                    return {'slack_message_keys':[channel + '/p' + value.replace('.', '')
                        for value in sorted(stamps)]}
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
    if not urls:
        return {'case_links':identity} if identity else {}
    evidence = {'slack_urls': sorted(urls)}
    if tool == 'slack_send_message':
        # Finding an existing message or workflow form is not proof of a send.
        evidence['sent_slack_urls'] = sorted(urls)
    if identity:
        evidence['case_links'] = identity
    return evidence
