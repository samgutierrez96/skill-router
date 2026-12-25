"""Official CONTACT transport for version-bound corrections and reviewed filings."""
import hashlib
import json
import os
import re
import shutil
import time

import app_server
import note_receipts
import notes_corrections
import opshub_evidence as evidence

SERVER = evidence.HOSTED
READ = 'opshub_execute_action'
WRITE = 'opshub_execute_mutation'
EDIT_TOOLS = {(SERVER, READ), (SERVER, WRITE), (SERVER, 'opshub_describe_action'),
              (SERVER, 'opshub_whoami')}
APPEND_TOOLS = {(SERVER, READ), (SERVER, 'flip_note_add')}


def checked(call, tool, args):
    result = call(SERVER, tool, args)
    data = evidence._payload({'tool':tool,'status':'completed','result':result})
    if not data:
        raise ValueError('Unverified OpsHub response.')
    return data


def query(call, action, variables):
    if action not in ('get-current-human','get-customer','search-acq-notes'):
        raise ValueError('Unexpected note check.')
    return checked(call, READ, {'id':action,'variables':variables})


def operator(call):
    human = query(call, 'get-current-human', {})['webHuman']['getCurrentHuman']['human']
    if not re.fullmatch('[A-Za-z0-9_-]{1,200}',human.get('token') or ''):
        raise ValueError('Unverified operator.')
    return human


def edit_operator_binding(call):
    """Bind a preview to the authenticated operator, never a shared redaction marker."""
    human = query(call, 'get-current-human', {})['webHuman']['getCurrentHuman']['human']
    token = human.get('token')
    if token != '[redacted]':
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', token or ''):
            raise ValueError('Unverified operator.')
        return token
    session = checked(call, 'opshub_whoami', {})
    email = human.get('email')
    if (session.get('authenticated') is not True or not isinstance(email, str)
            or not re.fullmatch(r'[A-Za-z0-9._+-]+@opendoor\.com', email, re.I)
            or not isinstance(session.get('email'), str)
            or session['email'].casefold() != email.casefold()):
        raise ValueError('Unverified operator session.')
    return 'session:' + hashlib.sha256(email.casefold().encode()).hexdigest()


def preview(call, action, variables, binding, token):
    spec = checked(call, 'opshub_describe_action', {'id':action})
    if (spec.get('id') != action or spec.get('kind') != 'mutation' or spec.get('execBlocked')
            or spec.get('confirmedRequired') is not True
            or {v['name'] for v in spec['variables']} != set(variables)):
        raise ValueError('Changed OpsHub note schema.')
    args = {'id':action,'variables':variables}
    result = call(SERVER, WRITE, args)
    blocks = result.get('content') or []
    if evidence._failed(result) or len(blocks)!=1 or blocks[0].get('type')!='text':
        raise ValueError('Missing preview.')
    outer = json.loads(blocks[0]['text'])
    if (outer.get('environment')!='production' or outer.get('tool')!=WRITE
            or result.get('structuredContent') not in (None,outer) or evidence._failed(outer)):
        raise ValueError('Invalid preview envelope.')
    data = outer['data']
    summary = data['action']
    if (data.get('status')!='preview_only' or data.get('nothingChanged') is not True
            or any(data.get(k) for k in ('errors','error','isError','truncated'))
            or summary.get('actionId')!=action or summary.get('kind')!='mutation'
            or summary.get('operationName')!=spec['operationName']):
        raise ValueError('Not a mutation preview.')
    expected = dict(variables)
    if 'createdByToken' in expected:
        expected['createdByToken'] = '[redacted]'
    body = variables.get('body', '').encode('utf-16-le')
    if len(body)>160:
        expected['body'] = body[:160].decode('utf-16-le',errors='surrogatepass')+'…'
    if summary['variables'] != expected:
        raise ValueError('Preview changed.')
    return hashlib.sha256(json.dumps([args,binding,token],sort_keys=True).encode()).hexdigest()


def append(call, uid, body, binding):
    """One explicit new-note request. No generated mutation or fallback."""
    if not binding or not body.strip() or not re.fullmatch(r'[A-Za-z0-9-]{1,200}',uid):
        raise ValueError('Unbound append.')
    key = hashlib.sha256(json.dumps([binding,uid,body],sort_keys=True).encode()).hexdigest()
    args = dict(contextType='CONTACT',contextIdentifier=uid,body=body,idempotencyKey=key)
    result = call(SERVER,'flip_note_add',args)
    item = evidence.for_readers({'type':'mcp_tool_call','server':SERVER,'tool':'flip_note_add',
        'status':'completed','arguments':args,'result':result})
    receipt = note_receipts.from_item(item)
    if not receipt:
        raise ValueError('Unverified direct append.')
    return receipt


def commit(call, action, variables, customer_url):
    if action != 'update-customer-note':
        raise ValueError('Only a verified original can be edited.')
    args = {'id':action,'variables':variables,'confirmed':True}
    result = call(SERVER, WRITE, args)
    data = evidence._payload({'tool':WRITE,'status':'completed','result':result})
    saved = data['notes']['updateNote']['note']
    if (evidence._failed(saved) or saved.get('contextType','CONTACT') != 'CONTACT'
            or saved.get('contextIdentifier',customer_url.rsplit('/',1)[1]) != customer_url.rsplit('/',1)[1]
            or 'body' in saved and not note_receipts.matches_echo(variables['body'],saved['body'])):
        raise ValueError('Conflicting edit result.')
    item = evidence.for_readers({'type':'mcp_tool_call','server':SERVER,'tool':WRITE,
        'status':'completed','arguments':args,'result':result})
    receipt = note_receipts.update_from_item(item)
    if receipt:
        receipt['customer_url'] = customer_url
    if not receipt or receipt['customer_url'] != customer_url:
        raise ValueError('Unverified note result.')
    return receipt


def corrected(body, payload, cancel=None):
    def stop(message, code='connector_unavailable', **extra):
        return dict(status='partial',post_attempted=False,preflight_error=code,message=message,**extra)
    url = payload.get('customer_url','')
    match = re.fullmatch(r'https://opshub\.apps\.opendoor\.com/customers/([A-Za-z0-9-]{1,200})',url)
    prior = payload.get('update_receipt')
    binding = payload.get('binding')
    if (not match or payload.get('corrected_note') is not True or not body or '```' in body
            or notes_corrections.body(body)!=body or note_receipts.body_hash(body)!=payload.get('body_sha256')
            or not binding or not all(binding) or bool(prior)==(payload.get('explicit_repost') is True)
            or prior and (prior.get('customer_url')!=url or not re.fullmatch('[A-Za-z0-9_-]{1,200}',prior.get('note_id',''))
                          or not re.fullmatch('[0-9a-f]{64}',prior.get('body_sha256','')))):
        return stop('The saved note or contact changed. Nothing was posted.', 'customer_mismatch')
    binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
    if not binary or app_server.permission_settings()['approvalPolicy']!='never':
        return stop('Direct corrections require the approval-aware project workflow. Nothing was posted.')
    attempted = False
    step = 'the official OpsHub connection'
    try:
        from pathlib import Path
        with app_server.client_lease(binary, Path(__file__).resolve().parent,
                                     scope='hosted-corrections',cancel_event=cancel) as runtime:
            thread = runtime.start_isolated_tools_thread(os.environ['SKILL_ROUTER_CODEX_MODEL'])
            with runtime.direct_tools(thread, EDIT_TOOLS if prior else APPEND_TOOLS, cancel, wait_for_startup=True) as call:
                uid = match[1]
                variables = {'contextType':'CONTACT','body':body}
                if prior:
                    step = 'your signed-in OpsHub identity'
                    token = edit_operator_binding(call)
                    action = 'update-customer-note'
                    variables['id'] = prior['note_id']
                    step = 'the original OpsHub note'
                    def current_note():
                        rows = query(call,'search-acq-notes',{'contextType':'CONTACT',
                            'contextIdentifiers':[uid], 'paginationRequest':{'first':100},
                            'orderings':[{'column':'CREATED_AT','isAscending':False}]})['notes']['searchNotes']['notes']
                        matching = [n for n in rows if n['id']==prior['note_id']]
                        if (len(matching)==1 and matching[0]['contextIdentifier']==uid
                                and matching[0].get('contextType','CONTACT')=='CONTACT'
                                and note_receipts.body_hash(matching[0]['body'])==prior['body_sha256']):
                            return matching[0]
                    original = current_note()
                    if not original:
                        return stop('The original note changed or could not be verified.', 'customer_mismatch')
                else:
                    if query(call,'get-customer',{'uuid':uid})['customerService']['get']['customer']['uuid']!=uid:
                        return stop('The original caller changed.', 'customer_mismatch')
                    if not payload.get('post_request_id'):
                        return stop('Missing repost request binding.', 'missing_identifier')
                    attempted = True
                    receipt = append(call,uid,body,[binding,payload['post_request_id']])
                    return {'status':'finished','note_receipts':[receipt]}
                step = 'the OpsHub edit preview'
                key = preview(call, action, variables, [binding,url,prior,original.get('updatedAt')], token)
                approval = payload.get('approval') or {}
                if approval.get('key')!=key or not 0 <= time.time()-approval.get('time',0) < 600:
                    return stop('Review the proposed change to note #'+prior['note_id']+' on '+url+
                                '. Nothing was submitted.',
                                'update_preview', hosted_preview={'key':key,'time':time.time()})
                step = 'the approved note version'
                if (current_note() != original or (payload.get('check_selection') and not payload['check_selection']())
                        or not 0 <= time.time()-approval['time'] < 600):
                    return stop('The selected edit changed. Request a new preview.', 'customer_mismatch')
                attempted = True
                receipt = commit(call, action, variables, url)
                return {'status':'finished','note_receipts':[receipt]}
    except Exception:
        if attempted:
            return {'status':'partial','message':'Unconfirmed OpsHub action. Verify before retrying.'}
        return stop('Could not verify '+step+'. Nothing was submitted.')
