"""A private reviewed CONTACT draft for one version of a filed-ticket handoff.

No registration endpoint. The browser can select an existing draft by digest,
never provide its text, customer, links, or permission to change accounts.
"""
import hashlib
import json
import os
import re
import shutil

import app_server
import escalation_receipts
import note_receipts
import note_status
import opshub_messages as contacts
from codex_runner import request_context


class Blocked(ValueError):
    """Safe operator-facing reason, never a raw connector exception."""


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def binding(row, review, session, started):
    """Bind the survivor and primary choices, not just a shared phone."""
    return digest(json.dumps([row['id'],row['updatedAt'],row['origin_workflow_id'],
        row['data']['workflow_id'],row['data']['result'],row['ticketRecovery'],session,started,
        review.keeper,review.expected,review.phone],sort_keys=True,allow_nan=False))


def path_for(root, row):
    return root/'reviewed-notes'/(digest(row['id'])+'.json')


def load(root, row, review, session, started):
    try:
        path = path_for(root,row)
        if (not path.is_file() or path.is_symlink() or path.parent.is_symlink()
                or path.stat().st_uid!=os.getuid() or path.stat().st_mode & 0o077
                or path.stat().st_size>20000 or not started or len(review.expected)!=2
                or not contacts._uuid(review.keeper) or not session):
            return None
        raw = path.read_text()
        doc = json.loads(raw)
        data = row['data']
        state = data['workflow']
        links = doc['threads']
        body = doc['body']
        if (doc['binding']!=binding(row,review,session,started)
                or data.get('ticket_check_only') is not True or not state.get('ticket_preview')
                or not state.get('ticket_post_blocker') or not state.get('login_review')
                or state.get('posted_note') or state.get('note_id') or data.get('post_receipt')
                or not 1<=len(links)<=4 or links[0]['channel_id']!=state['ticket_channel_id']
                or not re.fullmatch(r'https://opshub\.apps\.opendoor\.com/property/[a-zA-Z0-9-]+',doc['property'])
                or doc['property'] not in data['result'] or '```' in body
                or not all(re.fullmatch(r'[A-Z0-9]+',t['channel_id'])
                    and re.fullmatch(r'\d{10}\.\d{6}',t['message_ts'])
                    and re.fullmatch(r'[0-9a-f]{64}',t['sha256']) for t in links)):
            return None
        urls = ['https://opendoor.slack.com/archives/'+t['channel_id']+'/p'+t['message_ts'].replace('.','') for t in links]
        if (body.splitlines()[0].removeprefix('Property Address: ') not in data['result']
                or not body.endswith('Follow Up Link: '+'\n\n'.join([*urls,doc['property']]))):
            return None
        return {**doc,'version':digest(raw),'url':urls[0]}
    except (OSError,ValueError,KeyError,IndexError,TypeError,AttributeError):
        return None


def post(completion, session, review, started, doc, guard, before_write, confirmed):
    """No model fallback or retries. Journal the only permitted write first."""
    cancel = getattr(request_context,'cancel_event',None)
    binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
    allowed = {('codex_apps','slack.slack_read_thread'),('opshub','whoami'),('opshub','call_operation')}
    if not binary or app_server.permission_settings()['approvalPolicy']!='never':
        raise Blocked('The current session cannot post a reviewed note directly.')
    guard()
    with app_server.client_lease(binary,completion.workspace,cancel_event=cancel) as client:
        with client.direct_tools(session,allowed,cancel,wait_for_startup=True) as call:
            return submit(completion.owner,call,review,started,doc,guard,before_write,confirmed)


def submit(owner, call, review, started, doc, guard, before_write, confirmed):
    body, uid = doc['body'],review.keeper
    if owner.note('```\n'+body+'\n```')!=body:
        raise Blocked('The reviewed note format changed.')
    for ticket in doc['threads']:
        args = dict(channel_id=ticket['channel_id'],message_ts=ticket['message_ts'],
                    include_structured_content=True,limit=1)
        response = call('codex_apps','slack.slack_read_thread',args)
        evidence = escalation_receipts.thread_read_evidence(response,args)
        key = args['channel_id']+'/p'+args['message_ts'].replace('.','')
        data = response.get('structuredContent') or owner.data(response) or {}
        if (response.get('isError') or key not in evidence.get('slack_message_keys',[])
                or digest(data['slack_data']['messages'][0]['text'])!=ticket['sha256']):
            raise Blocked('A submitted Slack ticket could not be matched to the reviewed note.')
    human = contacts._at(owner.data(call('opshub','whoami',{})),'session','web','userSession','human')
    if (not human or digest(contacts._email(human.get('email')))!=doc['operator_hash']
            or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}',human.get('token') or '')):
        raise Blocked('The current OpsHub operator could not be verified.')
    def read(name,args):
        return owner.data(call('opshub',name,args))
    profile = read('call_operation',{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':uid}})
    current = contacts._at(profile,'customerService','get','customer')
    if (not current or not contacts._complete(profile) or current.get('uuid')!=uid
            or (current.get('firstName'),current.get('lastName'),contacts._email(
                contacts._at(current,'primaryEmail','address','value')))!=review.expected[uid]
            or contacts._phone(contacts._at(current,'primaryPhoneNumber','number','value'))!=review.phone):
        raise Blocked('The verified caller or primary contacts changed.')
    if not note_status.no_notes_since_call(uid,started,read):
        raise Blocked('Newer notes or incomplete evidence require a duplicate check.')
    args = {'operation_name':'CreateCustomerNote','dry_run':False,'variables':{
        'contextType':'CONTACT','contextIdentifier':uid,'body':body,'createdByToken':human['token']}}
    guard()
    before_write(args,doc['url'])
    result = call('opshub','call_operation',args)
    receipt = note_receipts.from_item({'type':'mcp_tool_call','server':'opshub','tool':'call_operation',
        'status':'completed','arguments':args,'result':result})
    if not receipt:
        raise ValueError('The note outcome is unconfirmed. Verify before retrying.')
    receipt['body']=body
    response = {'status':'finished','execution_mode':'direct-post-completion',
                'result':'```\n'+body+'\n```\n\nOpsHub note posted. Account cleanup remains separate.',
                'note_receipts':[receipt]}
    confirmed(response,receipt,doc['url'])
    return response
