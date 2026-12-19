"""One read-only OpsHub note check; no model, mutation, identity lookup or retry.

The expected note/customer must come from this caller's retained receipt.
Only IDs, body hashes and measured timing leave this module, never note text.
"""
import atexit
import re
import time

import note_receipts
from notes_corrections import body as note_body
from zendesk_review import ReadClient, ReviewUnavailable, decode_result


def newest_contact_notes(customer):
    return {'contextType':'CONTACT','contextIdentifiers':[customer], 'paginationRequest':{'first':20},
            'orderings':[{'column':'CREATED_AT','isAscending':False}]}


class NoteReadClient(ReadClient):
    def __init__(self, config_path=None, timeout=5):
        super().__init__(config_path, timeout, server_name='opshub')

    def _rpc(self, method, params):
        # The configured launcher can need longer for a cold connection than
        # the actual note read. Keep warm reads short without aborting startup.
        read_timeout = self.timeout
        if method == 'initialize':
            self.timeout = max(25, read_timeout)
        try:
            return super()._rpc(method, params)
        finally:
            self.timeout = read_timeout

    def call(self, name, arguments):
        # A closed operation AND variable shape, checked before any connection.
        variables = arguments.get('variables') if isinstance(arguments, dict) else None
        customers = variables.get('contextIdentifiers') if isinstance(variables, dict) else None
        if (name != 'call_operation' or not isinstance(arguments, dict)
                or set(arguments) != {'operation_name', 'variables'}
                or arguments['operation_name'] != 'SearchAcqNotes'
                or not isinstance(variables, dict)
                or variables.get('contextType') != 'CONTACT'
                or not isinstance(customers, list) or len(customers) != 1
                or not isinstance(customers[0], str)
                or not re.fullmatch(r'[A-Za-z0-9-]{1,200}', customers[0])
                or (set(variables) != {'contextType', 'contextIdentifiers'}
                    and variables != newest_contact_notes(customers[0]))):
            raise ReviewUnavailable('OpsHub note confirmation permits one CONTACT note read only.')
        with self.lock:
            try:
                self._start()
                data = decode_result(self._rpc('tools/call', {'name':name, 'arguments':arguments}))
                if data.get('errors') or data.get('_dry_run'):
                    raise ReviewUnavailable('OpsHub did not return a verified note read.')
                return data
            except ReviewUnavailable:
                self.close()
                raise ReviewUnavailable('OpsHub note read-back is unavailable. No action was repeated.') from None


client = NoteReadClient()
atexit.register(client.close)


def updated_target(text, updates, retained):
    """A successful edit identifies its exact prior note in this native session.

    Router may have split the continuation into a new call ID. This is only a
    read-back target, never a posting receipt or permission to reuse a caller.
    The caller must still perform confirm() before reporting completion.
    """
    return note_receipts.matching(text, note_receipts.bind_updates(updates, retained))


def confirm(text, originals, reader=None):
    """Confirm exactly one retained note's current body, never a nearby note."""
    targets = set()
    for row in originals:
        if not isinstance(row, dict):
            continue
        identity, url = row.get('note_id'), row.get('customer_url')
        if (isinstance(identity, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', identity)
                and isinstance(url, str) and re.fullmatch(
                    r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}', url)
                and isinstance(row.get('body_sha256'), str)
                and re.fullmatch(r'[a-f0-9]{64}', row['body_sha256'])):
            targets.add((identity, url))
    if len(targets) != 1:
        return {'status':'unconfirmed', 'reason':'original_note_unresolved'}
    identity, url = targets.pop()
    body = note_body(text)
    if not body:
        return {'status':'unconfirmed', 'reason':'note_body_unresolved'}
    expected = {'note_id':identity, 'customer_url':url, 'body_sha256':note_receipts.body_hash(body)}
    if not note_receipts.matching(text, [expected]):
        return {'status':'unconfirmed', 'reason':'note_body_unresolved'}
    customer = url.rsplit('/', 1)[1]
    started = time.perf_counter()
    try:
        data = (reader or client.call)('call_operation', {'operation_name':'SearchAcqNotes',
            'variables':{'contextType':'CONTACT', 'contextIdentifiers':[customer]}})
        if (not isinstance(data, dict) or any(data.get(key) for key in
                ('errors', 'error', '_error', '_dry_run', 'isError'))):
            raise ValueError()
        rows = data['notes']['searchNotes']['notes']
        if not isinstance(rows, list):
            raise ValueError()
        matches = [row for row in rows if isinstance(row, dict) and row.get('id') == identity]
        exact_target = (len(matches) == 1 and matches[0].get('contextIdentifier') == customer
            and matches[0].get('contextType', 'CONTACT') == 'CONTACT'
            and isinstance(matches[0].get('body'), str))
        observed_hash = note_receipts.body_hash(matches[0]['body']) if exact_target else None
        verified = exact_target and observed_hash == expected['body_sha256']
        original_unchanged = exact_target and not verified and any(
            row.get('note_id') == identity and row.get('customer_url') == url
            and row.get('body_sha256') == observed_hash for row in originals if isinstance(row, dict))
        result = ({'status':'confirmed', 'receipt':expected} if verified else
                  {'status':'unconfirmed', 'reason':'original_note_unchanged' if original_unchanged else 'note_read_mismatch'})
        if exact_target:
            result['observed_receipt'] = {**expected, 'body_sha256':observed_hash}
    except (ReviewUnavailable, OSError, ValueError, KeyError, TypeError):
        result = {'status':'unconfirmed', 'reason':'note_read_unavailable'}
    return {**result, 'duration_ms':round((time.perf_counter()-started)*1000, 1)}
