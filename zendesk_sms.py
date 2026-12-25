"""Reviewed existing-conversation SMS providers; never a new-recipient composer.

Opendoor SMS uses the existing verified webhook through the Zendesk API. Native
Text remains separately opt-in. Neither options nor review creates a send rule.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import time
import urllib.request
from datetime import datetime, timezone
from urllib.parse import urlencode

from zendesk_transport import ROOT, HOST, private_text, open_response
from zendesk_review import ReviewUnavailable
import zendesk_sms_connection as sms_connection

# Provider verified against the account's existing Support Initial Greeting SMS rule.
# No webhook, credentials, phone number or shared account rule is edited here.
WEBHOOK_ID='01GFXPXR408CJ866SWRZEBACZS'
WEBHOOK_ENDPOINT='https://pillar-api-public-http.apps.opendoor.com/zendesk/automated_sms'
SENDER_FIELD=1900007278684
RECIPIENT_FIELD=5382302069915
CHANNEL_FIELD=4414900554139
SUPPORT_FORM=1260812287710
ACCESS_REQUESTS_FORM=10306681638939
WEBHOOK_FORMS=frozenset({SUPPORT_FORM,ACCESS_REQUESTS_FORM})
PROVIDERS={'opendoor_webhook':'Opendoor SMS · Zendesk API',
           'zendesk_text':'Zendesk Text'}


def is_sms_ticket(ticket):
    return ticket.get('via',{}).get('channel')=='sms' or isinstance(ticket.get('tags'),list) and 'sms' in ticket['tags']


def webhook_form(ticket):
    """Allow known forms only; bind a send rule to the exact reviewed form."""
    form=ticket.get('ticket_form_id')
    if type(form) is not int or form not in WEBHOOK_FORMS:
        raise ReviewUnavailable('SMS sending is not enabled for this ticket form. Only verified Support or Access Requests SMS tickets are supported. Nothing was sent.')
    return form


def fingerprint(trigger):
    value={key:trigger.get(key) for key in ('id','active','actions','conditions')}
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def phone(value):
    return value if isinstance(value,str) and re.fullmatch(r'\+[1-9][0-9]{7,14}',value) else None


def source_phone(value):
    if not isinstance(value,dict):return None
    return phone(value.get('phone')) or phone(value.get('address'))


def merged_sms_author(api, ticket, message, roster):
    """Recognize a historical inbound SMS only through a direct Zendesk user merge.

    The former profile never supplies a destination. A name, matching text,
    ticket merge or manual requester edit is not evidence of a user merge.
    """
    prior, current = message.get('author_id'), ticket.get('requester_id')
    number = ticket.get('id')
    if (not api or any(type(v) is not int or v <= 0 for v in (number, prior, current, message.get('id')))
            or prior == current or prior == ticket.get('assignee_id')
            or message.get('public') is not True or (message.get('via') or {}).get('channel') != 'api'
            or (ticket.get('via') or {}).get('channel') != 'api' or 'sms' not in (ticket.get('tags') or [])):
        return None
    former, survivor = roster.get(prior) or {}, roster.get(current) or {}
    recipients = [field.get('value') for field in ticket.get('custom_fields') or []
                  if isinstance(field, dict) and field.get('id') == RECIPIENT_FIELD]
    if (former.get('id') != prior or survivor.get('id') != current
            or former.get('active') is not False or survivor.get('active') is not True
            or any(u.get('role') != 'end-user' or u.get('suspended') is not False for u in (former, survivor))
            or len(recipients) != 1 or not phone(recipients[0]) or survivor.get('phone') != recipients[0]):
        return None
    try:
        page = api._request('GET', f'/api/v2/tickets/{number}/audits.json?sort_order=desc&per_page=100&page=1')
        if page.get('next_page') or not isinstance(page.get('audits'), list):
            return None
        changes = [(audit, event) for audit in page['audits'] for event in audit['events']
                   if event.get('type') == 'Change' and event.get('field_name') == 'requester_id']
        if len(changes) != 1:
            return None
        audit, event = changes[0]
        if (audit.get('ticket_id') == number and audit['via']['channel'] == 'system'
                and audit['via']['source']['rel'] == 'user_merge'
                and str(event['previous_value']) == str(prior) and str(event['value']) == str(current)):
            return prior
    except (ReviewUnavailable, KeyError, ValueError, TypeError, AttributeError, OSError):
        pass
    return None


def configuration():
    state=Path(os.environ.get('SKILL_ROUTER_STATE_DIR',ROOT/'.runtime'))
    path=Path(os.environ.get('SKILL_ROUTER_ZENDESK_SMS_CONFIG',state/'zendesk-sms.json'))
    if not path.exists():return None
    value=json.loads(private_text(path))
    if not isinstance(value,dict) or value.get('enabled') is not True:return None
    if value.get('mode')=='opendoor_webhook':
        if 'api_connection' in value:sms_connection.validate(value['api_connection'])
        if value.get('scope')=='verified_existing_sms' and 'allowed_ticket_ids' not in value:
            return value
        ids=value.get('allowed_ticket_ids')
        if ('scope' in value or not isinstance(ids,list) or not 1<=len(ids)<=10
            or any(not isinstance(v,str) for v in ids) or len(set(ids))!=len(ids)
            or any(not re.fullmatch('[1-9][0-9]{4,14}',v) for v in ids)):
            raise ValueError()
        return value
    if (value.get('admin_verified') is not True or type(value.get('trigger_id')) is not int
        or value['trigger_id']<=0 or not phone(value.get('sender'))
        or not re.fullmatch('[a-f0-9]{64}',value.get('trigger_sha256',''))):
        raise ValueError()
    return value


def supported_trigger(trigger):
    # Deliberately narrow. No speculative evaluation of business-hour, changed-
    # field, tag or account-specific conditions. Broader recipes need review.
    conditions=trigger.get('conditions')
    actions=trigger.get('actions')
    if not isinstance(actions,list) or len(actions)!=1 or not isinstance(actions[0],dict) or not actions[0].get('field') or 'value' not in actions[0]:return False
    required=[{'field':'via_id','operator':'is','value':'57'},
              {'field':'update_type','value':'Change'},
              {'field':'comment_is_public','value':True}]
    if not isinstance(conditions,dict) or conditions.get('any')!=[]:return False
    return (conditions.get('all')==required or
            isinstance(conditions.get('all'),list) and len(conditions['all'])==3
            and all(item in conditions['all'] for item in required))


def context(api,ticket,requester,comments):
    result={'allowed':False,'applicable':is_sms_ticket(ticket),
            'reason':'An SMS provider is not enabled locally. Configure Opendoor SMS for API-created conversations, or a verified Zendesk Text route for native Text.'}
    if not is_sms_ticket(ticket):
        result['reason']='SMS from Router is limited to verified existing SMS tickets.'
        return result
    try:
        config=configuration()
        if not config:return result
        if not api.headers.get('Authorization','').startswith('Basic ') and not (config.get('mode')=='opendoor_webhook' and config.get('api_connection')):
            raise ReviewUnavailable('Configure Zendesk API credentials before reviewing an SMS reply.')
        if config.get('mode')=='opendoor_webhook':
            return webhook_context(api,ticket,requester,comments,config)
        if ticket.get('via',{}).get('channel')!='sms':
            raise ReviewUnavailable('This API-created SMS ticket needs the Opendoor webhook route, not native Zendesk Text.')
        incoming=next((item for item in comments if item.get('public') is True
                       and item.get('author_id')==ticket.get('requester_id')),None)
        if (not incoming or incoming.get('via',{}).get('channel')!='sms'
            or type(incoming.get('id')) is not int or incoming['id']<=0):
            raise ReviewUnavailable('A current requester SMS could not be verified in the recent thread. Use Zendesk.')
        if incoming.get('body','').strip().upper() in {'STOP','STOPALL','UNSUBSCRIBE','CANCEL','END','QUIT','REVOKE','OPTOUT'}:
            raise ReviewUnavailable('This requester asked to stop texts. No SMS reply is available.')
        source=incoming['via'].get('source',{})
        recipient=source_phone(source.get('from'))
        if (not recipient or recipient!=phone(requester.get('phone')) or source_phone(source.get('to'))!=config['sender']
            or requester.get('active') is not True or requester.get('suspended') is True
            or requester.get('role')!='end-user'):
            raise ReviewUnavailable('The SMS requester, phone number and configured sending number could not all be matched. Use Zendesk.')
        data=api._request('GET',f"/api/v2/users/{ticket['requester_id']}/identities.json")
        identities=data.get('identities')
        if not isinstance(identities,list) or data.get('next_page'):
            raise ReviewUnavailable('The complete requester phone identities could not be verified. Use Zendesk.')
        phones=[item for item in identities if item.get('type')=='phone_number']
        if len(phones)!=1 or phones[0].get('value')!=recipient or phones[0].get('user_id')!=ticket['requester_id']:
            raise ReviewUnavailable('The requester must have exactly one matching phone identity. Use Zendesk without changing the profile.')
        trigger=api._request('GET',f"/api/v2/triggers/{config['trigger_id']}.json").get('trigger',{})
        if (trigger.get('id')!=config['trigger_id'] or trigger.get('active') is not True
            or fingerprint(trigger)!=config['trigger_sha256'] or not supported_trigger(trigger)):
            raise ReviewUnavailable('The approved Text trigger changed, is inactive or uses unsupported conditions. Ask the Zendesk administrator to verify it again.')
        result.update(allowed=True,reason='',route='zendesk_text',provider_label=PROVIDERS['zendesk_text'],to=recipient,sender=config['sender'],
                      requester_id=ticket['requester_id'],incoming_id=incoming['id'],
                      trigger_id=config['trigger_id'],trigger_sha256=config['trigger_sha256'])
    except ReviewUnavailable as exc:
        result['reason']=str(exc)
    except (OSError,ValueError,TypeError,KeyError,AttributeError):
        result['reason']='The local SMS route is incomplete or could not be verified. Use Zendesk until the administrator completes setup.'
    return result


def webhook_context(api,ticket,requester,comments,config):
    number=str(ticket.get('id'))
    if (config.get('scope')!='verified_existing_sms'
        and number not in config.get('allowed_ticket_ids',[])):
        raise ReviewUnavailable('SMS API pilot is not enabled for this ticket. No message will be sent.')
    webhook_form(ticket)
    if ((not config.get('api_connection') and getattr(api,'actor_metadata',{}).get('role')!='admin')
        or 'sms' not in ticket.get('tags',[])
        or ticket.get('via',{}).get('channel')!='api'
        or requester.get('id')!=ticket.get('requester_id') or requester.get('active') is not True
        or requester.get('suspended') is True or requester.get('role')!='end-user'):
        raise ReviewUnavailable('The administrator, existing SMS ticket and requester could not all be verified.')
    fields={v['id']:v.get('value') for v in ticket.get('custom_fields',[]) if isinstance(v,dict) and 'id' in v}
    sender,recipient=phone(fields.get(SENDER_FIELD)),phone(fields.get(RECIPIENT_FIELD))
    customer=requester.get('external_id')
    if (fields.get(CHANNEL_FIELD)!='sms' or not sender or not recipient
        or not isinstance(customer,str) or not re.fullmatch(r'[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}',customer)):
        raise ReviewUnavailable('The ticket’s SMS channel, Opendoor number, customer number or linked customer is missing. Nothing was sent.')
    public=[v for v in comments if isinstance(v,dict) and v.get('public') is True]
    incoming=next((v for v in public if v.get('author_id')==ticket['requester_id']),None)
    merged_author=None
    if incoming is None and public and phone(requester.get('phone'))==recipient:
        prior=public[0].get('author_id')
        if type(prior) is int and prior>0 and prior!=ticket.get('assignee_id'):
            former=api._request('GET',f'/api/v2/users/{prior}.json').get('user')
            merged_author=merged_sms_author(api,ticket,public[0],{prior:former,requester['id']:requester})
            if merged_author:
                incoming=public[0]
    if (not incoming or type(incoming.get('id')) is not int or incoming['id']<=0
        or incoming.get('via',{}).get('channel')!='api'):
        raise ReviewUnavailable('A current requester message or matching Zendesk user merge could not be verified. Check the requester and SMS number in Zendesk. Nothing was sent.')
    if str(incoming.get('body','')).strip().upper() in {'STOP','STOPALL','UNSUBSCRIBE','CANCEL','END','QUIT','REVOKE','OPTOUT'}:
        raise ReviewUnavailable('The requester asked to stop texts. SMS sending is blocked.')
    connection={}
    provider=api
    if config.get('api_connection'):
        connection={'connection_fingerprint':sms_connection.connect(api,config['api_connection']),
                    'service_actor_id':config['api_connection']['service_actor_id']}
        provider=api._sms_connection['service']
        webhook=sms_connection.read(provider,f'/api/v2/webhooks/{WEBHOOK_ID}').get('webhook',{})
    else:
        webhook=api._request('GET',f'/api/v2/webhooks/{WEBHOOK_ID}').get('webhook',{})
    if (webhook.get('id')!=WEBHOOK_ID or webhook.get('status')!='active'
        or webhook.get('http_method')!='POST' or webhook.get('request_format')!='json'
        or webhook.get('endpoint')!=WEBHOOK_ENDPOINT
        or 'conditional_ticket_events' not in webhook.get('subscriptions',[])):
        raise ReviewUnavailable('The existing Zendesk-to-Opendoor SMS webhook is unavailable or changed. Nothing was sent.')
    return {'allowed':True,'applicable':True,'reason':'','route':'opendoor_webhook',
            'provider_label':PROVIDERS['opendoor_webhook'],
            'to':recipient,'sender':sender,'customer_uuid':customer,'requester_id':ticket['requester_id'],
            'incoming_id':incoming['id'],'webhook_id':WEBHOOK_ID,
            **({'merged_author_id':merged_author} if merged_author else {}),
            'ticket_tags_digest':hashlib.sha256(json.dumps(sorted(ticket['tags'])).encode()).hexdigest(),**connection}


def action_tag(row):
    if not re.fullmatch('[a-f0-9]{32}',str(row.get('id',''))):
        raise ReviewUnavailable('Invalid SMS action identity.')
    return 'skill_router_sms_'+row['id']


def webhook_payload(row):
    route=row['context']['sms']
    return {'ticket_id':row['ticket_id'],'message':row['body'],
            'opendoor_number':route['sender'],'customer_number':route['to'],
            'customer_uuid':route['customer_uuid']}


def one_time_rule(row):
    route=row['context']['sms'];tag=action_tag(row)
    form=webhook_form(row['context'].get('ticket',{}))
    if (row.get('state')!='submitting' or row['selection']['mode']!='sms_reply'
        or route.get('route')!='opendoor_webhook' or not route.get('allowed')
        or not phone(route.get('sender')) or not phone(route.get('to'))
        or '{{' in row['body'] or '{%' in row['body']):
        raise ReviewUnavailable('Review a plain-text SMS with a verified route. Template instructions cannot be sent.')
    # Literal JSON is intentional: no escaping guesses or Liquid expansion of
    # user text, phone numbers or customer UUIDs. The nonce can match only this
    # reviewed update; normal replies, notes and later status changes cannot fire.
    return {'title':'Skill Router one-time SMS '+row['id'],'active':True,
        'conditions':{'all':[
            # "includes" means ANY listed tag, not ALL. Keep the nonce in its
            # own all-condition so an ordinary SMS ticket can never match.
            {'field':'current_tags','operator':'includes','value':tag},
            {'field':'current_tags','operator':'includes','value':'sms'},
            {'field':'requester_id','operator':'is','value':str(route['requester_id'])},
            {'field':'ticket_form_id','operator':'is','value':str(form)},
            {'field':f'custom_fields_{CHANNEL_FIELD}','operator':'is','value':'sms'},
            {'field':'via_id','operator':'is','value':'5'},
            {'field':'current_via_id','operator':'is','value':'5'},
            {'field':'update_type','operator':'is','value':'Change'},
            {'field':'comment_is_public','operator':'is','value':True}], 'any':[]},
        'actions':[{'field':'notification_webhook','value':[WEBHOOK_ID,json.dumps(webhook_payload(row),ensure_ascii=False)]},
                   {'field':'remove_tags','value':tag}]}


def rule_matches(saved,expected):
    """Only known default operators/order may differ, never rule semantics."""
    def conditions(value):
        if not isinstance(value,dict) or set(value)!={'all','any'}:return None
        result={}
        for kind,items in value.items():
            if not isinstance(items,list):return None
            normalized=[]
            for item in items:
                if not isinstance(item,dict):return None
                item=dict(item)
                if item.get('field') in {'update_type','comment_is_public'}:item.setdefault('operator','is')
                normalized.append(json.dumps(item,sort_keys=True,separators=(',',':')))
            result[kind]=sorted(normalized)
        return result
    actual=conditions(saved.get('conditions'))
    return (saved.get('title')==expected['title'] and saved.get('active') is expected['active']
            and saved.get('actions')==expected['actions'] and actual is not None
            and actual==conditions(expected['conditions']))


def create_rule(api,row,on_created=None):
    api=sms_connection.service_transport(api,row,configuration)
    if not api.headers.get('Authorization','').startswith('Basic '):
        raise ReviewUnavailable('SMS requires the verified Zendesk API credentials.')
    rule=one_time_rule(row)
    request=urllib.request.Request(HOST+'/api/v2/triggers.json',headers=api.headers,
                                  method='POST',data=json.dumps({'trigger':rule}).encode())
    saved=open_response(api,request).get('trigger',{})
    identifiable=type(saved.get('id')) is int and saved['id']>0 and saved.get('title')==rule['title']
    # Persist the returned identity BEFORE semantic validation can fail, so the
    # caller's finally block can disable this exact rule even after rejection.
    if identifiable and on_created:on_created(saved['id'])
    if not identifiable or not rule_matches(saved,rule):
        raise ReviewUnavailable('The one-time SMS rule was not confirmed. No ticket update was attempted.')
    return saved['id']


def recover_rule(api,row):
    """Read-only discovery for an interrupted create; never recreate/disable."""
    api=sms_connection.service_transport(api,row,configuration)
    ident=row.get('sms_trigger_id')
    if type(ident) is int and ident>0:
        saved=api._request('GET',f'/api/v2/triggers/{ident}.json').get('trigger',{})
    else:
        action_tag(row)  # Validate the exact nonce before constructing a query.
        data=api._request('GET',f"/api/v2/triggers/search.json?query={row['id']}&per_page=10")
        if not isinstance(data.get('triggers'),list) or data.get('next_page'):return None
        matches=[v for v in data['triggers'] if isinstance(v,dict) and v.get('title')=='Skill Router one-time SMS '+row['id']]
        if len(matches)!=1:return None
        saved=matches[0]
    if type(saved.get('id')) is not int or saved['id']<=0 or type(saved.get('active')) is not bool:return None
    expected=one_time_rule({**row,'state':'submitting'});expected['active']=saved['active']
    return {'id':saved['id'],'active':saved['active']} if rule_matches(saved,expected) else None


def disable_rule(api,row):
    api=sms_connection.service_transport(api,row,configuration)
    ident=row.get('sms_trigger_id')
    if type(ident) is not int or ident<=0:return False
    path=f'/api/v2/triggers/{ident}.json'
    rule=api._request('GET',path).get('trigger',{})
    if rule.get('id')!=ident or rule.get('title')!='Skill Router one-time SMS '+row['id']:
        return False
    request=urllib.request.Request(HOST+path,headers=api.headers,method='PUT',data=b'{"trigger":{"active":false}}')
    saved=open_response(api,request).get('trigger',{})
    return saved.get('id')==ident and saved.get('active') is False


# The SMS trigger fires from the ticket update, so Zendesk can still be
# recording the invocation when the send has already succeeded. One immediate
# read then reports an unconfirmed handoff for a text that did go out, which is
# what leaves an operator facing a "verify before anything else" blocker on a
# finished send. Re-read a bounded number of times until this exact request has
# a successful receipt; unrelated account traffic is not this action's receipt.
# These are GETs only, never another send or a later ticket-status update.
RECEIPT_POLLS = 3
RECEIPT_POLL_DELAY = 1.5


def dispatch_receipt(api,row,polls=RECEIPT_POLLS,delay=RECEIPT_POLL_DELAY):
    """Read-only: exact request payload and a 2xx webhook response, not delivery."""
    api=sms_connection.service_transport(api,row,configuration)
    at=row.get('sms_put_at',row['created'])
    start=datetime.fromtimestamp(at-1,timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    # Zendesk rejects a lone from_ts with HTTP 400. Bound both ends to this
    # attempt so later account traffic cannot crowd its receipt off page one.
    # Fixed, constructed diagnostic paths; response links are never followed.
    known=row.get('sms_invocation_id')
    result={'delivery_state':'sms_webhook_unconfirmed'}
    for poll in range(max(1,polls)):
        if poll and delay:
            time.sleep(delay)
        if isinstance(known,str) and re.fullmatch('[A-Z0-9]{26}',known):
            invocations=[{'id':known}]  # Previously payload-matched; still recheck it.
        else:
            # Advance the upper bound during polling: the invocation may finish
            # after the first look's cutoff. Keep the original attempt's cap.
            end=datetime.fromtimestamp(min(time.time()+1,at+300),timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
            query=urlencode({'filter[from_ts]':start,'filter[to_ts]':end,'page[size]':'10','sort':'latest_completed_at'})
            path=f'/api/v2/webhooks/{WEBHOOK_ID}/invocations?'+query
            request=urllib.request.Request(HOST+path,headers=api.headers,method='GET')
            invocations=open_response(api,request).get('invocations',[])[:10]
        if poll and not invocations:
            continue  # Nothing recorded for this attempt yet; keep polling.
        if invocations:
            result=_receipt_invocations(api,row,invocations,result)
        if result['delivery_state']=='sms_webhook_accepted':
            break
        # A payload-matched invocation can have a later successful provider
        # attempt. Narrow subsequent reads to it without replaying its request.
        known=result.get('sms_invocation_id',known)
    return result


def _receipt_invocations(api,row,invocations,result):
    for invocation in invocations:
        ident=invocation.get('id')
        if not isinstance(ident,str) or not re.fullmatch('[A-Z0-9]{26}',ident):continue
        request=urllib.request.Request(HOST+f'/api/v2/webhooks/{WEBHOOK_ID}/invocations/{ident}/attempts',headers=api.headers,method='GET')
        attempts=open_response(api,request).get('attempts',[])
        for attempt in attempts:
            payload=attempt.get('request',{}).get('payload')
            if isinstance(payload,str):
                try:payload=json.loads(payload)
                except ValueError:continue
            if payload==webhook_payload(row):
                code=attempt.get('status_code')
                if type(code) is int and 200<=code<300 and attempt.get('status')=='success':
                    return {'delivery_state':'sms_webhook_accepted','sms_invocation_id':ident}
                # A failed earlier attempt must not hide a later successful
                # provider retry. Reads only; Router never retries this send.
                result={'delivery_state':'sms_webhook_unconfirmed','sms_invocation_id':ident}
    return result


def delivery(audit,row):
    # Public-comment receipt is separate from notification and handset delivery.
    # Agent Workspace may omit SMS events; absence never authorizes a resend.
    target=row['context']['sms']['requester_id']
    for event in audit.get('events',[]):
        if event.get('type')!='SmsNotification' or event.get('body')!=row['body']:continue
        recipients=event.get('recipients',[])
        if not isinstance(recipients,list):continue
        ids=[item.get('id') if isinstance(item,dict) else item for item in recipients]
        if ids==[target]:return 'sms_notification_recorded'
    return 'not_verified'
