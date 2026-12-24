"""Adapt verified hosted MCP envelopes for existing evidence readers. No tool calls."""
import json
import note_receipts

HOSTED = 'opendoor-opshub'
MUTATIONS = {'create-customer-note': 'CreateCustomerNote',
             'update-customer-note': 'UpdateCustomerNote',
             'start-triage-process': 'StartTriageProcess'}
PROFILES = ('get-customer', 'get-respond-to-sms-customer')


def _failed(value):
    return (not isinstance(value, dict) or value.get('ok') is False
            or value.get('nothingChanged')
            or value.get('status') in ('preview', 'preview_only', 'failed', 'error', 'rejected', 'needs_input')
            or any(value.get(k) for k in ('error', 'errors', 'isError', 'preview', 'truncated',
                                          '_error', '_dry_run', 'dry_run', 'gate', 'sessionExpired')))


def _payload(item):
    result = item.get('result')
    if item.get('status') != 'completed' or item.get('error') or _failed(result):
        return None
    blocks = result.get('content')
    if not isinstance(blocks, list) or len(blocks) != 1:
        return None
    block = blocks[0]
    if not isinstance(block, dict) or block.get('type') != 'text':
        return None
    try:
        envelope = json.loads(block.get('text', ''))
    except (TypeError, ValueError, RecursionError):
        return None
    if (_failed(envelope) or envelope.get('tool') != item['tool']
            or envelope.get('environment') != 'production'
            or result.get('structuredContent') not in (None, envelope)):
        return None
    data = envelope.get('data')
    return None if _failed(data) else data


def _matches_created_note(note, variables):
    return (all(key not in note or note[key] == variables[key] for key in ('contextType', 'contextIdentifier'))
            and ('body' not in note or note_receipts.matches_echo(variables['body'], note['body'])))


def for_readers(item):
    """Project only exact known operations. Preserve real transport names in traces."""
    if item.get('server') != HOSTED:
        return item
    args, tool = item.get('arguments'), item.get('tool')
    if not isinstance(args, dict) or args.get('dry_run'):
        return item
    data = _payload(item)
    variables = args.get('variables')
    if tool == 'flip_note_add':
        # Keep the target even on failure so partial multi-contact posts stay pending.
        variables = {key: args.get(key) for key in ('contextType', 'contextIdentifier', 'body')}
        operation = 'CreateCustomerNote'
        if data and _matches_created_note(data, variables):
            data = {'notes': {'createNote': {'note': {'id': data.get('id')}}}}
        else:
            data = None
    elif tool == 'flip_note_search' and data and isinstance(data.get('notes'), list):
        operation, variables = 'SearchFlipNotes', args
        data = {'notes': {'searchNotes': {'notes': data['notes']}}}
    elif (tool == 'opshub_execute_action' and args.get('id') in ('search-acq-notes','search-customer-notes')
          and isinstance(variables, dict) and variables.get('contextType') == 'CONTACT'
          and isinstance(variables.get('contextIdentifiers'), list) and data):
        operation = 'SearchAcqNotes'
    elif (tool == 'opshub_execute_action' and args.get('id') == 'search-customers'
          and isinstance(variables, dict) and isinstance(variables.get('queryString'), str) and data):
        return {**item, 'server':'opshub', 'tool':'list_customers',
                'result':{'content':[{'type':'text','text':json.dumps(data)}]}}
    elif (tool == 'opshub_execute_action' and args.get('id') in PROFILES
          and isinstance(variables, dict) and isinstance(variables.get('uuid'), str)):
        operation = 'GetRespondToSmsCustomer'
    elif (tool == 'opshub_execute_mutation' and args.get('confirmed') is True
          and isinstance(args.get('id'), str) and args['id'] in MUTATIONS
          and isinstance(variables, dict)):
        operation = MUTATIONS[args['id']]
        if operation == 'CreateCustomerNote':
            # As with the direct append, retain an attempted CONTACT target on
            # failure. Only a matching returned note can prove the write.
            variables = {k: variables.get(k) for k in ('contextType', 'contextIdentifier', 'body')}
            notes = data.get('notes') if data else None
            create = notes.get('createNote') if not _failed(notes) else None
            note = create.get('note') if not _failed(create) else None
            if _failed(note) or not _matches_created_note(note, variables):
                data = None
    else:
        return item
    result = ({'content': [{'type': 'text', 'text': json.dumps(data)}]}
              if data else {'isError': True})
    return {**item, 'server': 'opshub', 'tool': 'call_operation',
            'arguments': {'operation_name': operation, 'variables': variables},
            'result': result}
