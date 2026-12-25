"""Closed adapters for signed-in, model-free OpsHub reads. Internal names are
reader contracts for retained workflows, never server or tool selections."""
import os
from pathlib import Path
import shutil
import threading
import time

import app_server
from opshub_evidence import HOSTED, _payload
from zendesk_review import ReviewSignInRequired, ReviewUnavailable

QUERY = 'opshub_execute_action'
QUERIES = {
    'GetRespondToSmsCustomer': 'get-customer',
    'SearchAcqNotes': 'search-acq-notes',
    'GetPrimaryFlipForAddress': 'get-primary-flip-for-address',
    'GetAcqOfferByFlipToken': 'get-acq-offer-by-flip-token',
    'GetAcqSellDirectOffer': 'get-acq-sell-direct-offer',
    'GetAssessmentHandoffTasks': 'get-assessment-steps',
    'GetAssessmentSteps': 'get-assessment-steps',
    'GetTaskHandoffAndTiming': 'get-task-handoff-and-timing',
    'GetAssessmentSlots': 'get-assessment-slots',
}


def read(call, name, args):
    """Translate validated arguments, never arbitrary action IDs or GraphQL."""
    def query(action, variables):
        return call(QUERY, {'id': action, 'variables': variables})
    if name == 'list_customers':
        if 'email' in args:
            return query('search-customers', {'queryString': args['email']})
        # Phone search omits numbers. Never manufacture an exact match from
        # the input; verify on the returned UUID before passing the candidate.
        result = query('search-customers-by-phone', {'phoneNumber':args['phone']})
        candidates = result['customerService']['search']['customers']
        if not isinstance(candidates,list) or len(candidates)>5:
            raise ReviewUnavailable('Incomplete phone search.')
        ids = {r['uuid'] for r in candidates}
        if len(ids)>1:
            raise ReviewUnavailable('Multiple callers match this number.')
        rows = []
        for uid in ids:
            if not isinstance(uid,str) or not uid:
                raise ReviewUnavailable('Missing customer ID.')
            person = query('get-customer', {'uuid':uid})['customerService']['get']['customer']
            if person['uuid']!=uid:
                raise ReviewUnavailable('Customer identity changed.')
            phones = [person.get('primaryPhoneNumber'), *(person.get('otherPhoneNumbers') or [])]
            rows.append({'uuid':uid,'full_name':person.get('fullName'),
                         'phone_numbers':[p['number']['value'] for p in phones if p]})
        return {'web':{'searchCustomers':rows}}
    if name == 'get_thread':
        return query('get-sms-thread', {'customerId': args['customer_uuid']})
    if name == 'get_property':
        return call('property_get', {'address_id': args['address_token']})
    if name == 'get_customer_profile':
        if args.get('customer_uuid') and not args.get('address_token'):
            return query('get-customer', {'uuid': args['customer_uuid']})
        if not args.get('customer_uuid') and args.get('address_token'):
            return query('list-leads-by-address', {'addressUuid': args['address_token']})
        raise ReviewUnavailable('A combined customer/property match needs independent verification.')
    if name == 'get_assessment_visits':
        address, token = args['address_token'], args['flip_token']
        if not any(r['id']==token and r['hasQualifiedAcquisitionLead'] is True
                   for r in qualified_rows(query, address)):
            raise ReviewUnavailable('Assessment flip mismatch.')
        return query('get-assessment-steps', {'flipToken':token})
    if name == 'list_properties':
        from opshub_links import split_address
        result = call('property_address_lookup', {'query': args['address']})
        if result.get('results_truncated') is not False or not isinstance(result.get('results'), list):
            raise ReviewUnavailable('Incomplete address lookup.')
        rows = []
        for row in result['results']:
            parts = split_address(row.get('full_address'))
            if not parts or not row.get('address_token'):
                raise ReviewUnavailable('Incomplete address candidate.')
            address = dict(zip(('street','city','state','postalCode'), parts))
            rows.append({'result':{'property':{'addressToken':row['address_token'], 'address':address}}})
        return {'indextrious':{'searchIndices':{'results':rows}}}
    if name != 'call_operation':
        raise ReviewUnavailable('Unsupported OpsHub read.')
    op, variables = args['operation_name'], args['variables']
    if op in QUERIES:
        return query(QUERIES[op], variables)
    if op == 'SearchAcqTasks':
        return offer_tasks(query, variables['offerId'])
    if op == 'GetResaleListing':
        rows = call('mls_listing_get', {'flipTokens':[variables['flipToken']]})['results']
        if len(rows) != 1 or rows[0]['identifier'] != variables['flipToken']:
            raise ReviewUnavailable('Listing mismatch.')
        listing = dict(rows[0]['result'])
        listing['listingState'] = listing['listingState'].upper()
        return {'webListing':{'getListing':{'listing':listing}}}
    if op == 'ListFlipsForAddress':
        address = variables['addressId']
        return {'rows':[{**r, 'property':{'addressId':address}} for r in qualified_rows(query, address)]}
    if op == 'ListRankedFlipsByAddress':
        address = variables['addressToken']
        prop = query('get-primary-flip-for-address', {'input':{'addressId':address}})['property']
        if prop['addressId'] != address:
            raise ReviewUnavailable('Property mismatch.')
        primary = prop['primaryFlip']['id']
        rows = qualified_rows(query, address)
        return {'webFlip':{'listRankedFlipsForAddress':{'rankedFlips':[
            {'token':r['id'], 'state':r['state'], 'isQualified':r['hasQualifiedAcquisitionLead'],
             'isHighestRanked':r['id']==primary} for r in rows]}}}
    raise ReviewUnavailable('Unsupported OpsHub query.')


def offer_tasks(query, offer_id):
    """The correction reader cannot supply arbitrary filters, cursors or other source types."""
    filters = {'sources':[{'id':offer_id,'type':'OFFER'}],
               'sorting':{'primarySortingRule':{'field':'RESOLUTION_SLA','direction':'ASCENDING'}}}
    page, tasks, seen = {'first':25}, [], set()
    for _ in range(4):
        result = query('search-acq-tasks', {'searchFilters':[filters], 'pagination':page})['tasksV1']['search']
        for row in result['tasks']:
            sources = {s['id'] for s in row['sources'] if s['type'].upper() == 'OFFER'}
            if sources != {offer_id} or not row['id'] or row['id'] in seen:
                raise ReviewUnavailable('Unverified offer task.')
            seen.add(row['id'])
            tasks.append({key:row[key] for key in ('id','taskType','name','status','activatedAt',
                         'completedAt','closeCode','handoff','assessmentHandoff') if key in row})
        info = result['paginationResponse']
        if info['hasNextPage'] in (False,'NO'):
            return {'tasksV1':{'search':{'tasks':tasks,'offerId':offer_id}}}
        if info['hasNextPage'] not in (True,'YES') or not info.get('cursors'):
            break
        cursor = info['cursors'][-1]
        if not cursor or cursor == page.get('after'):
            break
        page = {'first':25,'after':cursor}
    raise ReviewUnavailable('Incomplete offer task list.')


def qualified_rows(query, address):
    page, rows = {'first':25}, []
    for _ in range(4):
        prop = query('list-flips-for-address', {'input':{'addressId':address}, 'flipsInput':page})['property']
        if prop['id'] != address:
            break
        flips = prop['flips']
        rows.extend(flips['nodes'])
        info = flips['pageInfo']
        if info['hasNextPage'] is False and len({r['id'] for r in rows}) == len(rows):
            return rows
        if info['hasNextPage'] is not True or not info.get('endCursor') or info['endCursor']==page.get('after'):
            break
        page = {'first':25,'after':info['endCursor']}
    raise ReviewUnavailable('The complete qualified flip list is unavailable.')


class ReadClient:
    """Reuse only an isolated ephemeral thread. Never resume a user conversation."""
    def __init__(self, config_path=None, timeout=25):
        self.lock = threading.RLock()
        self.timeout = timeout
        self.runtime = None
        self.settings = None
        self.last = 0

    def close(self):
        with self.lock:
            if self.runtime:
                self.runtime.close()
            self.runtime = self.settings = None

    def _start(self):
        try:
            settings = app_server.permission_settings()
            if (self.runtime and settings == self.settings and time.monotonic()-self.last < 300
                    and self.runtime.ensure_started()):
                return
            self.close()
            binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
            if not binary:
                raise ReviewUnavailable('Codex connection unavailable.')
            self.runtime = app_server.AppServer(binary, Path(__file__).resolve().parent)
            self.runtime.ensure_started()
            self.settings = settings
            self.thread = self.runtime.call('thread/start', {'cwd':self.runtime.workspace,
                **settings, 'sandbox':'read-only', 'ephemeral':True,
                'allowProviderModelFallback':False})['thread']['id']
            state, self.tools = self.runtime._mcp_readiness(
                self.thread, HOSTED, timeout=25, cancel_event=None, direct=True)
            if state == 'authentication_required':
                raise ReviewSignInRequired('Sign in to official OpsHub.')
            if state != 'ready':
                raise ReviewUnavailable('Official OpsHub is unavailable.')
        except ReviewUnavailable:
            self.close()
            raise
        except Exception:
            self.close()
            raise ReviewUnavailable('Could not initialize official OpsHub.') from None

    def _request(self, tool, arguments):
        if tool not in self.tools or self.settings != app_server.permission_settings():
            raise ReviewUnavailable('OpsHub capability or permissions changed.')
        result = self.runtime.call('mcpServer/tool/call', {'threadId':self.thread,
            'server':HOSTED, 'tool':tool, 'arguments':arguments}, timeout=self.timeout, attend_requests=True)
        data = _payload({'tool':tool,'status':'completed','result':result})
        if data is None or data.get('status') in ('unauthorized','unavailable','forbidden') or data.get('incomplete'):
            raise ReviewUnavailable('Incomplete or rejected official OpsHub response.')
        self.last = time.monotonic()
        return data

    def _rpc(self, method, params):
        if method != 'tools/call':
            raise ReviewUnavailable('Only bounded OpsHub reads are supported.')
        try:
            data = read(self._request, params['name'], params['arguments'])
            return {'structuredContent':data}
        except Exception:
            self.close()
            raise ReviewUnavailable('OpsHub could not verify this read.') from None
