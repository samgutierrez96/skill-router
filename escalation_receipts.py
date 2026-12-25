"""Escalation presentation evidence from completed tool calls, never prose."""
import json
import re
from datetime import datetime
from merge_navigation_evidence import archive_projection
import note_receipts
import opshub_evidence


def recorded_thread_append(project, workflow, records, source, body, *, root=None):
    """Recover an escaped thread-link receipt from its original send turn only.

    The latest response can be a tool-free acknowledgement. No turn is
    resumed. Bind the archived input, response and tool order to the original
    saved request, and require both successful actions on that same caller.
    """
    thread = workflow.get('session_id')
    state = workflow.get('state') or {}
    url = state.get('slack_url')
    targets = workflow.get('note_targets') or {}
    if (state.get('stage') != 'slack_sent' or not state.get('slack_send_confirmed')
            or not url or workflow.get('sent_slack_urls') != [url]
            or not isinstance(targets, dict) or len(targets) != 1
            or workflow.get('post_completion_attempt') or workflow.get('note_revision')
            or state.get('unverified_notes') or state.get('posted_note') or state.get('posted_notes')):
        return None
    customer, digest = next(iter(targets.items()))
    if customer not in workflow.get('case_links', []) or digest != note_receipts.body_hash(body):
        return None
    data = source['data']
    saved = data.get('tool_receipts') or {}
    calls = saved.get('calls') or []
    if (len(calls) < 2 or calls[-1].get('tool') != 'flip_note_add'
            or calls[-1].get('server') != opshub_evidence.HOSTED
            or sum(c.get('tool') == 'flip_note_add' for c in calls) != 1):
        return None
    for record in records[records.index(source):]:
        result = record['data']
        prior = result.get('workflow') or {}
        trace = result.get('tool_receipts') or {}
        if (record.get('state') != 'finished' or result.get('workflow_id') != data['workflow_id']
                or prior.get('stage') != 'slack_sent' or prior.get('slack_url') != url
                or not prior.get('slack_send_confirmed') or result.get('recovery_required')
                or result.get('note_updates') or result.get('note_receipts') or result.get('note_correction')
                or trace.get('truncated') is not False or trace.get('version') != 1
                or record is not source and (trace.get('calls') != []
                    or not re.fullmatch(r'(?:post it|post (?:the )?opshub note)[.!]?', record['query'].strip(), re.I))):
            return None

    def project_turn(events):
        items = []
        turn = None
        complete = False
        for event in events:
            if event.get('type') != 'event_msg':
                continue
            stamp = datetime.fromisoformat(event['timestamp'].replace('Z','+00:00')).timestamp()*1000
            if not source['createdAt'] <= stamp <= source['updatedAt']:
                continue
            event = event['payload']
            if event['type'] == 'task_started':
                if turn or not event.get('turn_id'):
                    return None
                turn = event['turn_id']
            elif event['type'] in ('task_complete','turn_aborted','item_completed'):
                if not turn or complete or event.get('turn_id') != turn or event['type'] == 'turn_aborted':
                    return None
                if event['type'] == 'task_complete':
                    complete = True
                elif event.get('thread_id') == thread:
                    items.append(event['item'])
                else:
                    return None
        users = [item['content'] for item in items if item['type'] == 'UserMessage']
        answers = [item['content'] for item in items if item['type'] == 'AgentMessage']
        tools = [item for item in items if item['type'] in ('McpToolCall','CommandExecution')]
        if (not complete or len(users) != 1 or len(users[0]) != 1 or users[0][0].get('text') != source['query']
                or not answers or answers[-1][0].get('text') != data['result']
                or [item.get('tool', 'command_execution') for item in tools] != [c['tool'] for c in calls]
                or any(item['type'] != 'McpToolCall' for item in tools[-2:])):
            return None
        sent, append = ({**item, 'type':'mcp_tool_call'} for item in tools[-2:])
        delivery = from_item(sent)
        if (delivery.get('sent_slack_urls') != [url] or customer not in delivery.get('case_links', [])
                or append.get('server') != opshub_evidence.HOSTED or append['arguments'].get('body') != body):
            return None
        echo = opshub_evidence._payload(append)
        if (not echo or echo.get('contextType') != 'CONTACT' or echo.get('body') == body
                or echo.get('contextIdentifier') != customer.rsplit('/',1)[-1]):
            return None
        created = datetime.fromisoformat(echo['createdAt'].replace('Z','+00:00'))
        if not created.tzinfo or not source['createdAt']-2000 <= created.timestamp()*1000 <= source['updatedAt']+2000:
            return None
        receipt = note_receipts.from_item(opshub_evidence.for_readers(append))
        if receipt and receipt['customer_url'] == customer and receipt['body_sha256'] == digest:
            return receipt
        return None

    return archive_projection(thread, project, project_turn, root=root)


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


def _slack_failure(data):
    return (not isinstance(data, dict) or any(data.get(key) for key in
        ('isError', 'error', 'errors', '_error', '_dry_run')) or data.get('ok') is False
        or data.get('status') in ('failed', 'error', 'rejected'))


def _thread_stamps(data, channel, parent):
    """Read provider metadata only, never links or assertions in message text."""
    if _slack_failure(data):
        return set()
    if 'slack_data' in data:
        records = data['slack_data']
        if (_slack_failure(records) or type(records.get('schema_version')) is not int
                or records['schema_version'] != 1 or records.get('ok') is not True
                or records.get('channel_id') != channel or records.get('message_ts') != parent):
            return set()
        messages = records.get('messages')
        if not isinstance(messages, list) or not messages:
            return set()
        stamps = set()
        for row in messages:
            if not isinstance(row, dict):
                return set()
            stamp = row.get('ts')
            if (not isinstance(stamp, str) or not re.fullmatch(r'[0-9]+\.[0-9]{6}', stamp)
                    or row.get('thread_ts') != parent
                    or row.get('message_reference') != f'slack:{channel}:{parent}:{stamp}'):
                return set()
            stamps.add(stamp)
        return stamps if messages[0]['ts'] == parent else set()
    messages = data.get('messages')
    if not isinstance(messages, str):
        return set()
    metadata = (r'From: [^\r\n]+\r?\nTime: [^\r\n]+\r?\n'
                r'Message TS: ([0-9]+\.[0-9]{6})[ \t]*(?:\r?\n|\Z)')
    if messages.startswith('Channel:'):
        header = re.match(r'\AChannel:[^\r\n]*\(([A-Z0-9]+)\)[ \t]*\r?\n'
                          r'(?:[ \t]*\r?\n)*=== THREAD PARENT MESSAGE ===[ \t]*\r?\n'
                          + metadata, messages)
        if not header or header[1] != channel or header[2] != parent:
            return set()
        # The connector quotes bodies with ">". Only real reply metadata at
        # column zero counts; quoted timestamps/header lookalikes do not.
        return {parent, *re.findall(r'^--- Reply [1-9][0-9]* of [1-9][0-9]* ---[ \t]*\r?\n'
                                   + metadata, messages, re.M)}
    header = re.match(r'\A=== [^\r\n]+ ===[ \t]*\r?\n' + metadata, messages)
    if not header or header[1] != parent:
        return set()
    return {parent, *re.findall(r'^Message TS: ([0-9]+\.[0-9]{6})[ \t]*$', messages, re.M)}


def thread_read_evidence(result, args):
    """Normalize old/new Slack read formats without manufacturing send receipts."""
    channel, parent = args.get('channel_id'), args.get('message_ts')
    if (not isinstance(channel, str) or not re.fullmatch(r'[A-Z0-9]+', channel)
            or not isinstance(parent, str) or not re.fullmatch(r'[0-9]+\.[0-9]{6}', parent)):
        return {}
    payloads = [result['structuredContent']] if result.get('structuredContent') is not None else []
    for block in result.get('content') or []:
        if not isinstance(block, dict) or block.get('type') != 'text':
            continue
        try:
            payloads.append(json.loads(block.get('text', '')))
        except (ValueError, TypeError):
            continue
    observed = [_thread_stamps(data, channel, parent) for data in payloads]
    # Duplicated text/structured representations must agree. Never pick the
    # more convenient copy when the connector returned conflicting evidence.
    if not observed or not observed[0] or any(stamps != observed[0] for stamps in observed):
        return {}
    return {'slack_message_keys':[channel + '/p' + stamp.replace('.', '')
        for stamp in sorted(observed[0])]}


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
    if _slack_failure(result):
        return {}
    if tool == 'slack_read_thread':
        return thread_read_evidence(result, args)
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
                    # A draft reply points to the parent, never a sent message.
                    # An explicit empty value prevents legacy text inference.
                    parent = args.get('thread_ts')
                    draft['draft_thread_ts'] = (parent if args.get('channel_id') == link.rsplit('/', 1)[1]
                        and isinstance(parent, str) and re.fullmatch(r'[0-9]{10}\.[0-9]{6}', parent) else '')
                    # The composed text is a preview, not a read-back or send.
                    # Only include a bounded, exact thread draft with a matching
                    # destination. Never pull text from search or prior posts.
                    message = args.get('message')
                    if (draft['draft_thread_ts'] and isinstance(message, str)
                            and 0 < len(message) <= 4000 and message.strip()):
                        draft['_thread_preview'] = message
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
