"""Synthetic, isolated MCP responses and loopback HTTP. Never use a live ticket."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
import ticket_stage as stage
from test_opshub_links import CUSTOMER, PROPERTY, property_result
from test_support import isolate_app_state

NUMBER = '5123456'
ADDRESS = '123 Example St, Testville, CA 90000'
URL = stage.ORIGIN + '/property/' + PROPERTY
FENCE = chr(96)*3
DRAFT = (f'{FENCE}\nSynthetic reply.\n{FENCE}\n\n{FENCE}\nSynthetic note.\n{FENCE}\n\n'
         f'OpsHub customer: [Alex Example]({stage.ORIGIN}/customers/{CUSTOMER})\n'
         f'OpsHub property: [{ADDRESS}]({URL})\nTransaction side: Acquisition\n'
         'Current stage: EXPIRED (requester-matched offer only)\nStage checked: Yesterday')


class StageTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.chats = server._ticket_chats
        self.chats.open(NUMBER)
        self.item = self.chats.items[NUMBER]
        self.item['turns'] = [dict(role='user',text='Synthetic request',request_id='saved'),
                              dict(role='assistant',text=DRAFT,request_id='saved',status='finished')]
        self.request = self.binding()
        self.old = dict(token='old',isQualified=True,isHighestRanked=False,state='ACQ_EXPIRED')
        self.current = dict(token='new',isQualified=True,isHighestRanked=True,state='OFFERED')
        self.rows = [self.old,self.current]
        self.prop = dict(addressId=PROPERTY,primaryFlip={'id':'new'},
                         address=dict(street='123 Example St',city='Testville',state='CA',postalCode='90000'))
        self.flip = dict(id='new',hasQualifiedAcquisitionLead=True,property={'addressId':PROPERTY})
        self.legacy = False
        self.lead = dict(token='new',isQualified=True,customerV2={'uuid':CUSTOMER},
                         latestOffer={'id':'latest','token':'not-the-id'})
        self.offer = dict(id='latest',leadToken='new',address={'uuid':PROPERTY},isLatestOffer=True,
                          state='ACCEPTED',headlinePriceCents=123456789,offerDashboardUrl='private')
        self.listing = dict(listingId='listing',listingState='ACTIVE')
        self.calls = []
        for name, fn in [('_start',lambda:None),('_rpc',self.rpc)]:
            guard=patch.object(stage.StageClient,name,side_effect=fn)
            guard.start()
            self.addCleanup(guard.stop)

    def binding(self):
        return dict(ticket_id=NUMBER,context_version=self.chats._context_version(self.item),
                    draft_binding=server.ticket_chats.draft_binding(NUMBER,self.item['turns'][-1]))

    def rpc(self,method,params):
        self.assertEqual(method,'tools/call')
        args = params['arguments']
        if params['name']=='list_properties':
            self.assertEqual(args,{'address':ADDRESS,'limit':5})
            data=property_result()
        else:
            self.assertEqual(params['name'],'call_operation')
            self.assertIs(args['dry_run'],True)
            op=args['operation_name']
            if self.legacy and op=='GetPrimaryFlipForAddress':
                raise stage.ReviewUnavailable('Missing primary query')
            variables, data = {
                'GetPrimaryFlipForAddress':({'input':{'addressId':PROPERTY}},{'property':self.prop}),
                'ListFlipsForAddress':({'addressId':PROPERTY},{'rows':[{'state':self.current['state'],**self.flip}]}),
                'ListRankedFlipsByAddress':({'addressToken':PROPERTY},{'webFlip':{'listRankedFlipsForAddress':{'rankedFlips':self.rows}}}),
                'GetAcqOfferByFlipToken':({'flipToken':'new'},{'sellDirect':{'getLead':{'lead':self.lead}}}),
                'GetAcqSellDirectOffer':({'offerId':'latest'},{'privateSellDirect':{'getOffer':{'offer':self.offer}}}),
                'GetResaleListing':({'flipToken':'new'},{'webListing':{'getListing':{'listing':self.listing}}})
            }[op]
            self.calls.append(op)
            self.assertEqual(args['variables'],variables)
        return {'structuredContent':{'result':[{'type':'text','text':json.dumps(data)}]}}

    def refresh(self):
        return stage.refresh(self.chats,self.request,server.owning_source_catalog)

    def test_original_shape_and_different_participant(self):
        before=copy.deepcopy(self.item)
        self.lead['customerV2']['uuid']='other'
        data=self.refresh()
        live=data['observation']
        self.assertEqual((live['stage'],live['meaning'],live['url']),('Accepted','Final offer',URL+'/flip/new/acquisition'))
        self.assertIn('Property status only',live['warning'])
        self.assertNotIn('123456789',json.dumps(data))
        self.assertNotIn('private',json.dumps(data))
        self.assertEqual(self.item,before)
        self.assertEqual(self.calls,['GetPrimaryFlipForAddress','ListFlipsForAddress','GetAcqOfferByFlipToken','GetAcqSellDirectOffer'])

    def test_primary_conflict_stops_without_switching_to_another_source(self):
        for row,key,value in [(self.prop,'addressId',CUSTOMER),(self.prop,'primaryFlip',None),
                              (self.flip,'id','old'),(self.flip,'hasQualifiedAcquisitionLead',False),
                              (self.flip,'property',{'addressId':CUSTOMER})]:
            with self.subTest(key=key),patch.dict(row,{key:value}):
                self.assertIn('blocker',self.refresh())
        self.assertNotIn('ListRankedFlipsByAddress',self.calls)
        self.assertNotIn('GetAcqOfferByFlipToken',self.calls)

    def test_older_catalog_and_address_only_drafts(self):
        self.legacy=True
        self.assertIn('blocker', self.refresh())
        self.legacy=False
        self.item['turns'][-1]['text']=DRAFT.replace(f'[{ADDRESS}]({URL})',ADDRESS)
        self.request=self.binding()
        self.assertEqual(self.refresh()['observation']['stage'],'Accepted')
        self.assertEqual(self.calls.count('ListRankedFlipsByAddress'),1)

    def test_progress_and_real_expiration(self):
        for state, uw, expected in [('SENT',None,'Sent · Estimated'),
                ('SENT',dict(state='DRAFT',finalizedHeadlinePriceCents=None),'Sent · Finalizing'),
                ('EXPIRED',dict(state='COMPLETED',finalizedHeadlinePriceCents=500),'Expired · Final')]:
            self.offer.update(state=state,underwriting=uw)
            self.assertEqual(self.refresh()['observation']['stage'],expected)

    def test_ranked_expired_offer_is_property_only_for_an_unmatched_requester(self):
        self.item['turns'][-1]['text']=DRAFT.replace(f'[{ADDRESS}]({URL})',ADDRESS)
        self.request=self.binding()
        self.current['state'] = 'ACQ_EXPIRED'
        self.lead.update(channel='AGENT_REQUEST', customerV2={'uuid':'other'}, customers=[{'uuid':'other'}])
        self.offer.update(state='EXPIRED', underwriting=dict(state='COMPLETED', finalizedHeadlinePriceCents=500))
        before = copy.deepcopy(self.item)
        live = self.refresh()['observation']
        self.assertEqual((live['side'], live['stage'], live['scope']),
                         ('Acquisition', 'Expired · Final', 'acquisition-header'))
        self.assertIn('Property status only', live['warning'])
        self.assertEqual(self.calls, ['ListRankedFlipsByAddress','GetAcqOfferByFlipToken','GetAcqSellDirectOffer'])
        self.assertEqual(self.item, before)

    def test_flat_or_agreeing_offer_ids(self):
        self.lead['latestOfferId'] = 'latest'
        for nested in [True, False]:
            if not nested:
                self.lead.pop('latestOffer')
            self.assertEqual(self.refresh()['observation']['warning'], '')

    def test_invalid_or_conflicting_offer_references_stop_before_detail_read(self):
        for fields in [{'latestOffer':None}, {'latestOffer':{'token':'latest'}},
                       {'latestOffer':{'id':'bad/id'}}, {'latestOffer':{'id':123}},
                       {'latestOfferId':'different'}, {'latestOfferId':['latest']}]:
            with self.subTest(fields=fields), patch.dict(self.lead, fields):
                self.assertIn('blocker', self.refresh())
        self.assertNotIn('GetAcqSellDirectOffer', self.calls)

    def test_resale_replaces_past_acquisition(self):
        for state, expected in [('LISTED','Active'), ('RESALE_IN_CONTRACT','RESALE_IN_CONTRACT'), ('SOLD','SOLD')]:
            self.current['state']=state
            live=self.refresh()['observation']
            self.assertEqual((live['stage'],live['side'],live['url']),(expected,'Resale',URL+'/flip/new/resale'))
            self.assertNotIn('meaning',live)
        self.assertNotIn('GetAcqOfferByFlipToken',self.calls)

    def test_ambiguous_unqualified_missing_and_stale(self):
        self.legacy=True
        for row, key, value in [(self.current,'isQualified',False),(self.old,'isHighestRanked',True),
                (self.current,'state','UNKNOWN'),(self.lead,'token','old'),(self.lead,'isQualified',False),
                (self.offer,'leadToken','old'),(self.offer,'id','other'),(self.offer,'address',{'uuid':'other'}),
                (self.offer,'isLatestOffer',False),(self.offer,'state','SENT'),(self.offer,'truncated',True)]:
            with self.subTest(key=key), patch.dict(row,{key:value}):
                self.assertIn('blocker',self.refresh())

    def test_origin_version_and_address_guards(self):
        with patch.object(stage.StageClient,'_start',side_effect=AssertionError('Unexpected connector')):
            for text in [DRAFT.replace(PROPERTY,CUSTOMER)+'\nOpsHub property: Other',
                         DRAFT.replace('OpsHub property:','Unknown:'),DRAFT.replace(URL,URL+'?token=secret')]:
                with patch.dict(self.item['turns'][-1],text=text):
                    self.request=self.binding()
                    self.assertIn('blocker',self.refresh())
            self.request=self.binding()
            with patch.dict(self.item,running=True),self.assertRaises(ValueError):
                self.refresh()
            with patch.dict(self.item['turns'][0],text='no new lookups'):
                self.assertIn('blocker',self.refresh())
            with patch.dict(self.request,context_version='wrong'),self.assertRaises(ValueError):
                self.refresh()
            with patch.dict(self.request,draft_binding={}),self.assertRaises(ValueError):
                self.refresh()

    def test_late_completion_and_unapproved_operation(self):
        with patch.object(stage,'observe',side_effect=lambda *a:self.item.update(updated=987)),self.assertRaises(ValueError):
            self.refresh()
        with self.assertRaises(ValueError):
            stage.StageClient().observe('OtherOperation','abc')

    def test_http(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        for extra,headers,expected in [({'address':'arbitrary'}, {},400),({}, {'Origin':'https://other.invalid'},403),({}, {},200)]:
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=4)
            self.addCleanup(conn.close)
            conn.request('POST','/api/ticket-property-stage',json.dumps({**self.request,**extra}),
                         {'Content-Type':'application/json',**headers})
            response=conn.getresponse()
            data=json.loads(response.read())
            self.assertEqual(response.status,expected,data)
            if expected==200:
                self.assertEqual(data['observation']['stage'],'Accepted')
                self.assertEqual(data['draft_binding'],self.request['draft_binding'])
                self.assertTrue(data['read_only'])
            else:
                self.assertEqual(self.calls,[])
