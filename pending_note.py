"""Keep a call-note wording edit separate from an unanswered profile decision."""
import copy
import re

import notes_corrections
import workflow_feedback

BOX = re.compile(r'```.*?(?:```|\Z)', re.S)


def addition(query):
    text = workflow_feedback.operator_text(query).strip()
    return bool(re.match(
        r'^(?:(?:also|actually|and|oh)[,.\s]+)*i\s+(?:also\s+|forgot to mention (?:that )?i\s+)?'
        r'(?:explained|told|advised|informed|mentioned|let .{1,40} know|walked .{1,40} through)\b', text)
        or re.match(r'^(?:please )?(?:add|include|mention) (?:in (?:the )?note )?that i\b', text))


def binding(row):
    call = (row.get('data') or {}).get('notes_chat') or {}
    pair = (call.get('id') or row.get('notesChatId'), call.get('call_id') or row.get('notesCallId'))
    if (row.get('route') == 'xa-notes' and all(pair) and not row.get('notesRecovery')
            and row.get('notesChatId') in (None, pair[0]) and row.get('notesCallId') in (None, pair[1])):
        return pair


def eligible(data):
    return (data.get('status') in {'finished','partial','needs_input'}
            and not any(data.get(k) for k in ('post_receipt','note_receipts','note_updates','merge_receipt',
                'note_correction','source_refresh_required','recovery_required','blockers','response_kind'))
            and data.get('post_status') not in {'posted','already_posted'})


def decision(data):
    question = data.get('input_question') or ''
    if not question or not eligible(data) or not (data.get('notes_chat') or {}).get('call_id'):
        return False
    outside = BOX.sub('', data.get('result') or '')
    return bool(data.get('profile_review') or re.search(
        r'\b(?:merge|merged|merging|profiles?|accounts?|duplicates?|primary (?:phone|email)|same person)\b',
        question + '\n' + outside, re.I) or re.search(
        r'\b(?:which|what|choose|select|keep|retain)\b[^\n?]{0,65}\bname\b', question, re.I))


def restore(rows):
    """Display-only compatibility for a saved edit that returned a status instead of choices."""
    previous = {}
    for row in rows:
        pair = binding(row)
        if not pair:
            continue
        prior = previous.get(pair)
        previous[pair] = row
        data = row.get('data') or {}
        if (not prior or data.get('input_question') or not data.get('notes_chat') or not eligible(data)
                or 'merge' not in (data.get('result') or '').lower() or not notes_corrections.body(data.get('result'))):
            continue
        outside = BOX.sub('', data['result']).strip()
        pending = re.fullmatch(
            r'(?:account )?merge(?: and posting)? (?:(?:is|are|remains?|still) )*'
            r'(?:pending|waiting (?:for|on)|awaiting) (?:the |your )?(?:primary )?'
            r'(name|email|phone|profile|identity) (?:choice|selection|confirmation|decision)[.!]?', outside, re.I)
        if not pending or not (addition(row['query']) or workflow_feedback.is_notes_correction(row['query'])):
            continue
        before = prior.get('data') or {}
        question = before.get('input_question') or ''
        if decision(before) and re.search(r'\b' + pending[1] + r'\b', question, re.I):
            data.update(needs_input=True, input_question=question,
                        notes_chat={**data['notes_chat'], 'needs_input':True})
            original = notes_corrections.body(before.get('result'))
            if original and original != notes_corrections.body(data['result']):
                data['revised_pending_draft'] = True


def current(history, payload):
    """Only the latest idle decision for this exact caller may be edited or answered."""
    call = payload.get('notes_chat_context') or {}
    pair = call.get('id'), call.get('call_id')
    if not all(pair) or call.get('action') != 'follow_up' or payload.get('new_chat'):
        return None
    with history.lock:
        rows = [row for row in history.items.values() if row.get('route') == 'xa-notes'
                and not (row['id'] == payload.get('request_id') and row['state'] == 'running')
                and binding(row) == pair]
        rows = copy.deepcopy(sorted(rows, key=lambda row:row['createdAt']))
    if not rows:
        return None
    restore(rows)
    latest = rows[-1]
    refs = {ref for ref in (payload.get('review_context_id'), (payload.get('chat_binding') or {}).get('request_id')) if ref}
    if (any(decision(row.get('data') or {}) for row in rows if row['id'] in refs or row is latest)
            and (refs != {latest['id']} or any(row['state'] == 'running' for row in rows))):
        raise ValueError('The pending decision changed. Reopen this caller’s latest note before continuing.')
    # Reading the row or starring it does not revise its content.
    if decision(latest.get('data') or {}):
        return {key:latest[key] for key in ('id','updatedAt','query','data')}


def revision(row, draft, query):
    """Build only a local draft. No action receipts or operational claims from the drafter."""
    before = row['data']
    previous = notes_corrections.body(before.get('result'))
    value = notes_corrections.body(draft)
    changed = bool(value and value != previous and (not previous or notes_corrections.same_record(before['result'],draft)))
    result = before['result']
    if changed:
        box = '```\n' + value + '\n```'
        result = BOX.sub(lambda _:box, result, count=1) if previous and BOX.search(result) else (
            box if previous else box + '\n\n' + result)
    response = dict(status='finished' if changed else 'partial', result=result, needs_input=True,
        input_question=before['input_question'], notes_chat={**before['notes_chat'],'needs_input':True},
        pending_note_edit={'source':row['id'], 'changed':changed},
        message='Note updated locally. The profile decision is still pending.' if changed else
                'The correction did not produce a changed, complete note for this caller. The previous draft is unchanged.')
    if 'task_post_requested' in before:
        response['task_post_requested'] = before['task_post_requested']
    if re.search(r"\b(?:draft only|do not post|don't post|never post|cancel)\b", workflow_feedback.operator_text(query)):
        response['task_post_requested'] = False
    review = before.get('profile_review') or {}
    if (review.get('request_id') == row['id'] and review.get('workflow_id') == before['notes_chat']['call_id']
            and review.get('question') == before['input_question'] and review.get('route') == 'xa-notes'):
        response['_profile_records'] = copy.deepcopy(review.get('records'))
    return response
