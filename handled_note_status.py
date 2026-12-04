"""Receipt-only observations for handled chats; never resume their workflows."""
import copy
import re
import time

import chat_continuity
import note_status

CUSTOMER = re.compile(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}(?![A-Za-z0-9-])')
ROUTES = {'xa-notes', 'xa-quick-slack'}


def snapshot(history, request_id, version):
    """Return only the unchanged original conversation, never a display neighbour."""
    row = history.items.get(request_id)
    if not row or row.get('updatedAt') != version or row.get('ticketId') or row.get('route') not in ROUTES:
        raise ValueError('Reopen the original saved conversation before checking its note.')
    origin = chat_continuity.original_workflow(history, row)
    members = sorted((item for item in history.items.values()
        if chat_continuity.original_workflow(history, item) == origin),
        key=lambda item:(item.get('updatedAt', 0), item.get('createdAt', 0), item['id']))
    preference = history.preferences.get(history.display_key(row), {})
    versions = (preference.get('handled') or {}).get('requests') or {}
    if (members[-1]['id'] != request_id or len(versions) != len(members)
            or any(item.get('state') == 'running' or versions.get(item['id']) != item.get('updatedAt') for item in members)):
        raise ValueError('This conversation is no longer unchanged and handled. No status was changed.')
    frozen = copy.deepcopy(members)
    for item in frozen:
        item.pop('seenAt', None)
    return frozen, copy.deepcopy(preference), origin


def receipts(data):
    state = data.get('workflow') or {}
    return [receipt for receipt in [data.get('post_receipt'), state.get('posted_note'),
        *(data.get('note_receipts') or []), *(state.get('posted_notes') or [])] if isinstance(receipt, dict)]


def blocked(data):
    return (data.get('source_refresh_required') or data.get('note_correction')
        or data.get('draft_edit_draft') or data.get('response_kind') in {'maintenance', 'review'}
        or data.get('recovery_action') == 'source_save')


def observe(records, all_records, origin, *, owner=None, reader=None):
    """Match a complete saved note and current caller; a nearby address is never proof.

    Another conversation supplies only a candidate receipt, not an outcome.
    It must retain the same full note and caller, start within fifteen minutes,
    and survive a fresh exact CONTACT read-back. No workflow state is changed.
    """
    def outcome(state, message, **extra):
        return dict(state=state, message=message, read_only=True, **extra)

    turns = sorted((row for row in records if (row.get('data') or {}).get('response_kind') != 'local_completion'),
        key=lambda row:(row.get('createdAt', 0), row['id']))
    source = next((row for row in reversed(turns) if note_status.saved_note((row.get('data') or {}).get('result'))), None)
    if not source:
        return outcome('unconfirmed', 'Posting not verified: no complete note is saved to compare. This chat remains handled.')
    if any(blocked(row.get('data') or {}) for row in turns[turns.index(source):]):
        return outcome('unconfirmed', 'Posting not verified: a separate note correction or source blocker remains. This chat remains handled.')
    body = note_status.saved_note(source['data']['result'])
    first = turns[0]
    contact = note_status.caller_contact(first.get('query', ''))
    links = {url for row in turns for url in CUSTOMER.findall(row.get('query', ''))}
    own_receipts = [receipt for row in turns for receipt in receipts(row.get('data') or {})]
    targets = links | {r.get('customer_url') for r in own_receipts if r.get('customer_url')}
    if owner:
        targets |= set(owner.get('note_targets') or {})
        targets |= {url for url in owner.get('case_links', []) if isinstance(url, str) and CUSTOMER.fullmatch(url)}
        if owner.get('running') or owner.get('post_completion_attempt', {}).get('state') == 'submitting':
            return outcome('unconfirmed', 'Posting not verified: the original workflow is busy. This chat remains handled.')
        if owner.get('reviewed_draft') or owner.get('recovery_pending') or owner.get('prior_outcome'):
            return outcome('unconfirmed', 'Posting not verified: a separate saved correction or recovery remains. This chat remains handled.')
    if len(targets) > 1 or not any(contact.values()) and not links and not targets:
        return outcome('unconfirmed', 'Posting not verified: the original caller is missing or ambiguous. This chat remains handled.')
    target = next(iter(targets), '')
    started = first['createdAt'] / 1000
    candidates = {}
    for row in all_records:
        data = row.get('data') or {}
        if row.get('route') not in ROUTES or row.get('state') == 'running' or blocked(data):
            continue
        other_body = note_status.saved_note(data.get('result'))
        if not other_body or not note_status.same_note(body, other_body):
            continue
        other_origin = row.get('_note_origin')
        related = other_origin != origin
        group = [item for item in all_records if item.get('_note_origin') == other_origin]
        other_first = min(group, key=lambda item:item.get('createdAt', 0)) if group else row
        if related:
            other_contact = note_status.caller_contact(other_first.get('query', ''))
            if (not any(contact.values()) or contact != other_contact
                    or abs(other_first['createdAt']/1000 - started) > 15*60
                    or any(item.get('state') == 'running' or blocked(item.get('data') or {}) for item in group)):
                continue
        for receipt in receipts(data):
            if (not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', str(receipt.get('note_id', '')))
                    or not CUSTOMER.fullmatch(str(receipt.get('customer_url', '')))
                    or not re.fullmatch(r'[a-f0-9]{64}', str(receipt.get('body_sha256', '')))
                    or target and receipt['customer_url'] != target):
                continue
            key = (receipt['customer_url'], receipt['note_id'], receipt['body_sha256'])
            candidate = dict(receipt={key:receipt[key] for key in ('customer_url', 'note_id', 'body_sha256')},
                source_request_id=row['id'], source_workflow_id=other_origin,
                related=related, started_at=min(started, other_first['createdAt']/1000))
            if key not in candidates or not related:
                candidates[key] = candidate
    if len(candidates) > 1:
        return outcome('unconfirmed', 'Posting not verified: multiple saved notes match. This chat remains handled.')
    candidate = next(iter(candidates.values()), None)
    checked = note_status.check('```\n' + body + '\n```', first.get('query', ''),
        candidate['started_at'] if candidate else started, customer_url=target,
        receipt=candidate['receipt'] if candidate else None, reader=reader, strict_body=True,
        require_caller_lookup=bool(candidate and not target))
    if checked['state'] != 'confirmed':
        return {**checked, 'message':'Posting not verified. ' + checked['message'] + ' This chat remains handled.'}
    related = bool(candidate and candidate['related'])
    return {**checked, 'source_request_id':candidate['source_request_id'] if candidate else source['id'],
        'source_workflow_id':candidate['source_workflow_id'] if candidate else origin,
        'related':related, 'message':('Matching note verified in OpsHub · another conversation.' if related
            else 'Matching note verified in OpsHub.') + ' This chat remains handled; no action was repeated.'}


def refresh(history, request_id, version, *, owner_snapshot=None):
    with history.lock:
        records, preference, origin = snapshot(history, request_id, version)
        all_records = copy.deepcopy(list(history.items.values()))
        for row in all_records:
            row['_note_origin'] = chat_continuity.original_workflow(history, row)
    owner = owner_snapshot() if owner_snapshot else None
    checked = observe(records, all_records, origin, owner=owner)
    with history.lock:
        if snapshot(history, request_id, version) != (records, preference, origin):
            raise ValueError('This conversation changed during the note check. No status was changed.')
        if owner_snapshot and owner_snapshot() != owner:
            raise ValueError('The original workflow changed during the note check. No status was changed.')
        if checked.get('related'):
            def evidence(rows):
                result = []
                for item in rows:
                    if item.get('_note_origin') == checked['source_workflow_id']:
                        frozen = copy.deepcopy(item)
                        frozen.pop('_note_origin', None)
                        frozen.pop('seenAt', None)
                        result.append(frozen)
                return sorted(result, key=lambda item:item['id'])
            current_sources = [{**item, '_note_origin':chat_continuity.original_workflow(history, item)}
                for item in history.items.values()]
            if evidence(current_sources) != evidence(all_records):
                raise ValueError('The matching conversation changed during verification. No status was changed.')
        # Status metadata has its own clock: never bump work versions, reorder
        # history, create an unread turn or invalidate the operator's closure.
        row = history.items[request_id]
        previous = copy.deepcopy(row.get('data'))
        row['data'] = {**(row.get('data') or {}), 'note_observation':{
            'version':1, 'request_id':request_id, 'request_version':version,
            'origin_workflow_id':origin, 'checked_at':time.time(), **checked}}
        try:
            history._save()
        except OSError:
            row['data'] = previous
            raise
        saved = next(item for item in history.list() if item['id'] == request_id)
    return dict(status='finished', request_id=request_id, expected_updated_at=version, run=saved, **checked)
