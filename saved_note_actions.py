"""Exact saved CONTACT operations. No model turn, draft save, browser or replay."""
import copy
import hashlib
import os
from pathlib import Path
import re
import shutil
import time

import app_server
import chat_continuity
import hosted_notes as hosted
import note_receipts
import opshub_evidence


class Hold(ValueError):
    pass


def command(text):
    """Only whole operator commands, never quoted speech or partial instructions."""
    text = text.strip().replace('“','"').replace('”','"')
    reply = re.fullmatch(r'(confirm|cancel) (?:opshub )?note (deletion|edit)[.!]?', text, re.I)
    if reply:
        return (reply[1].lower(), 'delete' if reply[2].lower() == 'deletion' else 'edit', '', '', '')
    match = re.fullmatch(
        r'(?:please +)?(delete|remove|edit|update) +(?:(?:this|that|the|my) +)?'
        r'((?:(?:posted|original|saved|opshub|call) +)*)note'
        r'(?: +#([a-z0-9_-]{1,200}))?(?: +(?:from|in|on) +opshub)?'
        r'(?::? +replace "([^"\r\n]+)" with "([^"\r\n]+)")?(?: +please)?[.!]?', text, re.I)
    if not match:
        return None
    edit = match[1].lower() in ('edit', 'update')
    if edit != bool(match[4]) or edit and not re.search(r'\b(?:posted|opshub)\b', text.split('"')[0], re.I):
        return None
    return ('preview', 'edit' if edit else 'delete', match[3] or '', match[4] or '', match[5] or '')


def selected_command(history, payload, text):
    change = command(text)
    if change:
        return change
    binding = payload.get('chat_binding')
    if not binding or payload.get('new_chat'):
        return None
    with history.lock:
        anchor = chat_continuity.selected(history,binding)
        # A reply to a preview must never enter a normal post, send or resume path.
        if (anchor.get('data') or {}).get('note_preview'):
            return ('hold','','','','')
    return None


def target(rows, wanted):
    """Never use the newest caller, a loose link, a typed ID or a search hit as proof."""
    live, retired = {}, set()
    for row in rows:
        data = row.get('data') or {}
        workflow = data.get('workflow') or {}
        for receipt in [data.get('post_receipt'), *(data.get('note_receipts') or []),
                        workflow.get('posted_note'), *(workflow.get('posted_notes') or [])]:
            if not isinstance(receipt, dict):
                continue
            note, url, digest = (receipt.get(k) for k in ('note_id','customer_url','body_sha256'))
            if not (re.fullmatch(r'[A-Za-z0-9_-]{1,200}', note or '') and
                    re.fullmatch(r'https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]{1,200}', url or '')
                    and re.fullmatch(r'[a-f0-9]{64}', digest or '')):
                continue
            if (note,url) not in retired:
                live[note,url] = (row['id'], digest)
        deleted = data.get('note_deletion') or {}
        if deleted:
            key = (deleted['note_id'],deleted['customer_url'])
            retired.add(key)
            live.pop(key, None)
    matches = [(note,url,*value) for (note,url),value in live.items() if not wanted or wanted == note]
    if len(matches) != 1:
        raise Hold('Select one verified posted note from this conversation. '
                   'If there are several, include its exact #ID. Nothing changed.')
    return matches[0]


def read_note(call, uid, note, *, removed=False, complete=False):
    data = hosted.query(call,'search-acq-notes',{'contextType':'CONTACT',
        'contextIdentifiers':[uid], 'paginationRequest':{'first':100}})
    result = data['notes']['searchNotes']
    rows = result['notes']
    if (opshub_evidence._failed(data['notes']) or opshub_evidence._failed(result)
            or not isinstance(rows,list) or any(not isinstance(n,dict) or not n.get('id')
            or n.get('contextIdentifier') != uid or n.get('contextType','CONTACT') != 'CONTACT' for n in rows)):
        raise ValueError('Invalid note history.')
    found = [n for n in rows if n['id']==note]
    if complete or removed:
        if ((removed and found) or type(result.get('numResults')) is not int or result['numResults'] != len(rows)
                or len({n['id'] for n in rows}) != len(rows) or result.get('hasNextPage')
                or (result.get('pageInfo') or {}).get('hasNextPage')):
            raise Hold('Complete note history is unavailable. Verify the original note before continuing.')
        if removed:
            return
    if len(found)!=1 or not isinstance(found[0].get('body'),str) or not found[0]['body'].strip():
        raise Hold('The original note is not uniquely verified in the current record. Nothing changed.')
    return found[0]


def transact(call, binding, change, prior, approval, check, attempted):
    phase, action, _, old, new = change
    note, url, source, digest = prior
    uid = url.rsplit('/',1)[1]
    token = hosted.edit_operator_binding(call)
    original = read_note(call, uid, note, complete=action=='delete')
    body = original['body']
    if note_receipts.body_hash(body) != digest:
        raise Hold('The original note changed. Review its current version before continuing.')
    variables = {'id':note,'contextType':'CONTACT'}
    operation = 'delete-customer-note'
    label = 'deletion'
    display = f'OpsHub note #{note} on {url}\n\nCurrent note:\n{body}'
    if action == 'edit':
        if (body.count(old)!=1 or old==new or '://' in new or '://' in old
                or any(old in line for line in body.splitlines() if '://' in line or
                       line.startswith(('Property Address:', 'Follow Up Link:')))
                or any(old in line.split(':',1)[0] for line in body.splitlines() if ':' in line)):
            raise Hold('Use one unique wording change without changing the record, links or field labels.')
        variables['body'] = body.replace(old,new,1)
        operation, label = 'update-customer-note', 'edit'
        display += '\n\nProposed note:\n' + variables['body']
    key = hosted.preview(call, operation, variables, [binding, prior, original.get('updatedAt'),
        hashlib.sha256(body.encode()).hexdigest()], token)
    check()
    if phase == 'preview':
        question = f'Confirm this {label} within 10 minutes?\n- Confirm note {label}\n- Cancel note {label}'
        return dict(status='finished', needs_input=True, input_question=question,
            result=f'Preview only: {label}. Nothing changed.\n{display}\n\n{question}',
            note_preview={'key':key, 'time':time.time()})
    if (approval.get('key') != key or not 0 <= time.time()-approval.get('time',0) < 600):
        raise Hold('The preview expired or the note, operator or workflow changed. Request a new preview.')
    # The preview is not a write. Recheck the exact saved version at dispatch.
    if read_note(call,uid,note,complete=action=='delete') != original:
        raise Hold('The selected note changed. Request a new preview.')
    check()
    attempted()
    if action == 'edit':
        receipt = hosted.commit(call,operation,variables,url)
        if read_note(call,uid,note)['body'] != variables['body']:
            raise ValueError('Edit readback mismatch.')
        return dict(status='finished',note_action='updated',note_receipts=[receipt],
                    result=f'Updated OpsHub note #{note} in place.\n{url}\n\n'+variables['body'])
    result = hosted.checked(call,hosted.WRITE,{'id':operation,'variables':variables,'confirmed':True})
    notes = result['notes']
    outcome = notes['deleteNote']
    if (opshub_evidence._failed(notes) or opshub_evidence._failed(outcome)
            or outcome.get('success') is not True or outcome.get('id',note)!=note
            or outcome.get('contextType','CONTACT')!='CONTACT' or outcome.get('contextIdentifier',uid)!=uid):
        raise ValueError('Unverified deletion.')
    read_note(call, uid, note, removed=True)
    return dict(status='finished', note_action='deleted', note_deletion={
        'note_id':note,'customer_url':url,'body_sha256':digest,'source_request':source},
        result=f'Deleted OpsHub note #{note} and verified its removal.\n{url}')


def execute(history, payload, change, cancel, revision):
    request = payload['request_id']
    phase, action, wanted, old, new = change
    route = payload.get('workflow_route')
    result = dict(route=route, response_kind='note_action', task_post_requested=False)
    for name in ('workflow_id','task_workflow_id','ticket_id'):
        if payload.get(name):
            result[name] = payload[name]
    context = payload.get('notes_chat_context') or {}
    if route=='xa-notes' and context.get('call_id'):
        result['notes_chat'] = {'id':context.get('id'),'call_id':context['call_id']}
    attempted = False

    def mark_attempt():
        nonlocal attempted
        history.checkpoint(request,{**result, 'note_action':'unconfirmed', 'status':'partial',
            'message':'Verify the existing note before any further action.'})
        attempted = True

    try:
        if (payload.get('new_chat') or route not in {'xa-notes','xa-quick-slack','zendesk',
                'agent-verification','xa-admin-account-merge'} or payload.get('workflow_action') not in (None,'reply')
                or any(payload.get(k) for k in ('workflow_resume','workflow_switch','notes_recovery','merge_ticket',
                    'note_instead','ticket_escalation','notes_startup_retry','notes_correction_retry','source_preflight_retry',
                    'ticket_correction','correction_example','automatic_incoming_id','zendesk_review_id'))):
            raise Hold('Open the original saved conversation and request only the note action.')
        if route == 'zendesk' and phase == 'preview' and 'opshub' not in payload.get('query','').lower():
            raise Hold('Specify the posted OpsHub note. The Zendesk internal note is separate.')
        with history.lock:
            anchor = chat_continuity.selected(history,payload.get('chat_binding'))
            origin = chat_continuity.original_workflow(history,anchor)
            if (anchor['route'] != route or history.conversation_key(anchor)!=history.conversation_key(history.items[request])
                    or payload.get('review_context_id') not in (None,anchor['id'])):
                raise Hold('Reopen the original saved conversation. No other caller was selected.')

        def snapshot():
            with history.lock:
                rows = [row for row in history.items.values() if row['id'] != request
                        and chat_continuity.original_workflow(history,row)==origin]
                if (not rows or rows[-1]['id']!=anchor['id'] or history.preferences.get(origin,{}).get('closed')
                        or any(row['state']=='running' for row in rows) or cancel.is_set()
                        or history.items.get(request,{}).get('state')!='running'):
                    raise Hold('The conversation changed or is busy. Nothing was submitted.')
                return copy.deepcopy([row for row in rows if row['route']==route])
        rows = snapshot()
        latest = rows[-1]
        approval = (latest.get('data') or {}).get('note_preview') or {}
        preview_request = request
        if phase == 'hold':
            raise Hold('Preview dismissed. No change was submitted. Request a fresh preview to continue.')
        if phase != 'preview':
            original = command(latest['query'])
            if not approval or not original or original[:2] != ('preview',action):
                raise Hold('No matching current preview. Nothing changed.')
            if phase == 'cancel':
                return {**result,'status':'finished','result':'Cancelled. No OpsHub note was changed.'}
            change = (phase,*original[1:])
            wanted, preview_request = change[2],latest['id']
        prior = target(rows,wanted)
        if any((row.get('data') or {}).get('note_action') == 'unconfirmed'
               and (row.get('data') or {}).get('note_attempt_id') in (None,prior[0]) for row in rows):
            raise Hold('A previous note change is unconfirmed. Verify the original record first.')
        result['note_attempt_id'] = prior[0]
        version = revision(route)
        binding = [origin,route,preview_request,version]
        def check():
            if revision(route)!=version or rows!=snapshot():
                raise Hold('The selected workflow changed. Request a new preview.')
        binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
        if not binary or app_server.permission_settings()['approvalPolicy']!='never':
            raise Hold('The approved direct OpsHub connection is unavailable. Nothing changed.')
        with app_server.client_lease(binary,Path(__file__).resolve().parent,
                scope='hosted-corrections',cancel_event=cancel) as runtime:
            thread = runtime.start_isolated_tools_thread(os.environ['SKILL_ROUTER_CODEX_MODEL'])
            with runtime.direct_tools(thread,hosted.EDIT_TOOLS,cancel,wait_for_startup=True) as call:
                outcome = transact(call,binding,change,prior,approval,check,mark_attempt)
        return {**result,**outcome}
    except Exception as exc:
        message = ('OpsHub note change unconfirmed. Verify the original record before continuing. No retry ran.'
            if attempted else str(exc) if isinstance(exc,Hold) else
            'Could not verify the selected conversation, note or official OpsHub connection. No change submitted.')
        return {**result, 'status':'partial', 'message':message, 'result':message,
                'note_action':'unconfirmed' if attempted else 'not_submitted'}
