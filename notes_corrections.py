"""Durable correction/post gate. Contains hashes and handles, never workflow rules."""
import json
import re
import threading
from pathlib import Path

import corrections
import note_receipts

LOCK = threading.RLock()
PREFLIGHT_ERRORS = {'invalid_note_body','note_body_mismatch','connector_unavailable','missing_identifier',
                    'customer_unresolved','customer_mismatch','property_unresolved','operator_unavailable'}


def body(text):
    if not isinstance(text, str):
        return None
    boxes = re.findall(r'```(?:text)?[ \t]*\r?\n(.*?)\r?\n```', text, re.S)
    candidate = boxes[0] if len(boxes) == 1 else text if not boxes else ''
    labels = ('Property Address:', 'Reason for Call:', 'Customer Concerns:', 'Solution Offered:', 'Follow Up Link:')
    if not candidate.startswith(labels[0]) or any(candidate.count(label) != 1 for label in labels):
        return None
    if not all(candidate.index(left) < candidate.index(right) for left, right in zip(labels, labels[1:])):
        return None
    return candidate.strip()


def same_record(before, after):
    """Content editing cannot silently retarget a retained verified note."""
    old, new = body(before), body(after)
    if not old or not new:
        return False
    address = lambda value: value.split('\n', 1)[0].strip()
    links = lambda value: set(re.findall(r'https://opshub\.apps\.opendoor\.com/(?:property|customers)/[A-Za-z0-9-]+', value))
    return address(old) == address(new) and links(old) == links(new)


def disputed_reference_unchanged(query, before, after):
    """An explicitly rejected contact must not slip through a shape-only check."""
    if not re.search(r'\b(?:wrong|incorrect|not (?:right|correct))\b', query, re.I):
        return False
    if not re.search(r'\b(?:website|link|url|email|contact)\b', query, re.I):
        return False
    def refs(text):
        # Record-selection links are not the customer-guidance contact in dispute.
        return {re.sub(r'^(?:https?://)?(?:www\.)?', '', value.lower()).rstrip('/.,);') for value in re.findall(
            r'(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:/[^\s<>`]*|\b)', text or '', re.I)
            if 'opshub.apps.' not in value.lower()}
    old, new = refs(before), refs(after)
    return bool(old and old.issubset(new))


class Gate:
    def __init__(self, path):
        self.path = Path(path)

    def _read(self):
        try:
            if self.path.is_symlink():raise ValueError()
            state=json.loads(self.path.read_text()) if self.path.exists() else {}
            if not isinstance(state,dict) or any(not isinstance(row,dict) for row in state.values()):raise ValueError()
            return state
        except (ValueError, OSError):
            raise ValueError('The correction journal cannot be read. Posting is blocked until it is recovered.') from None

    def _write(self, state):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        corrections.atomic_write(self.path, json.dumps(state))

    def get(self, call_id):
        with LOCK:
            return dict(self._read().get(call_id, {}))

    def begin(self, call_id, request_id, *, if_absent=False):
        with LOCK:
            state = self._read()
            if if_absent and call_id in state:
                return
            if state.get(call_id, {}).get('state') in {'submitting', 'unconfirmed'}:
                raise ValueError('A corrected-note post needs verification before another correction or post.')
            state[call_id] = {'state':'unresolved', 'request_id':request_id}
            self._write(state)

    def settle(self, call_id, request_id, text, ready):
        with LOCK:
            state = self._read()
            row = state.get(call_id, {})
            if row.get('request_id') != request_id or row.get('state') != 'unresolved':
                raise ValueError('A newer correction superseded this result. It cannot authorize posting.')
            value = body(text)
            row.update(state='ready' if ready and value else 'unresolved',
                       body_sha256=note_receipts.body_hash(value) if value else None)
            self._write(state)
            return dict(row)

    def start_post(self, call_id, request_id, text, *, repost=False):
        with LOCK:
            state = self._read()
            row = state.get(call_id, {})
            value = body(text)
            if not repost and row.get('state') == 'posted' and value and row.get('body_sha256') == note_receipts.body_hash(value):
                return dict(row)
            if (row.get('state') not in {'ready','not_submitted'} and not (repost and row.get('state') == 'posted' and row.get('receipt'))) or not value or row.get('body_sha256') != note_receipts.body_hash(value):
                raise ValueError('The current correction is unresolved, superseded, or its post is unconfirmed. No note was posted.')
            row.update(state='submitting', post_request_id=request_id)
            self._write(state)  # Persist before a connector can mutate anything.
            return dict(row)

    def finish_post(self, call_id, request_id, receipt=None, *, preflight_error=None):
        with LOCK:
            state = self._read()
            row = state.get(call_id, {})
            if row.get('post_request_id') != request_id or row.get('state') != 'submitting':
                raise ValueError('The post attempt changed. Verify its existing outcome; do not replay it.')
            row.update(state='posted' if receipt else 'not_submitted' if preflight_error in PREFLIGHT_ERRORS else 'unconfirmed')
            if preflight_error in PREFLIGHT_ERRORS and not receipt:
                row['preflight_error'] = preflight_error
            if receipt:
                row['receipt'] = receipt
            self._write(state)
            return dict(row)

    def recover_preflight(self, call_id, request_id, digest):
        """Used only after the server verifies a known legacy pre-submit rejection."""
        with LOCK:
            state=self._read();row=state.get(call_id,{})
            if (row.get('state')!='unconfirmed' or row.get('post_request_id')!=request_id
                    or row.get('body_sha256')!=digest):
                raise ValueError('The failed post changed or has no matching verified preflight outcome.')
            row.update(state='not_submitted',preflight_error='note_body_mismatch',
                       recovered_preflight_request_id=request_id)
            self._write(state)
            return dict(row)
