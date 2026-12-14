"""Synthetic newer-ticket, privacy and separate reopen lifecycle. No live I/O."""
import copy
from pathlib import Path
import tempfile
import unittest

from zendesk_merge import MergeActions
from zendesk_review import ReviewUnavailable

OLDER, NEWER = '5123456', '5123457'
VERSION = 'a' * 20
NOTE = 'Same verified episode. Preserve the remaining customer question.'


class ReviewedConnector:
    def __init__(self):
        self.calls=[]; self.writes=[]; self.lost_reopen=False
        self.rows={i:{'id':int(i),'status':status,'created_at':date,'requester_id':42,
                      'updated_at':'stamp-'+i,'subject':'Synthetic ticket','assignee_id':99}
            for i,status,date in [(OLDER,'solved','2026-12-01T12:00:00Z'),(NEWER,'open','2026-12-02T12:00:00Z')]}

    def call(self,tool,args,expected_connection=None):
        self.calls.append((tool,copy.deepcopy(args)))
        source,target=str(args.get('source_ticket_id',OLDER)),str(args.get('target_ticket_id',NEWER))
        if args.get('prefer_newer') and self.rows[source]['created_at']>self.rows[target]['created_at']:
            source,target=target,source
        src,dst=self.rows[source],self.rows[target]
        if tool=='reopen_merge_source':
            if args.get('confirmed'):
                self.writes.append((tool,copy.deepcopy(args)));src['status']='open';src['updated_at']='reopened-stamp'
                if self.lost_reopen:raise ReviewUnavailable('Synthetic lost reopen response')
            result={'status':'source_open' if src['status']=='open' else 'source_not_open',
                    'source':copy.deepcopy(src),'target':copy.deepcopy(dst)}
        elif tool=='get_merge_status':
            result={'status':'completed','operation_id':'c'*32,'source_ticket_id':int(OLDER),
                    'target_ticket_id':int(NEWER),'source_status':'closed','target_status':'open',
                    'private_reciprocal_notes_verified':True}
        elif tool=='merge_tickets' and args.get('confirmed'):
            assert args['approved_collaborator_ids']==[7]
            self.writes.append((tool,copy.deepcopy(args)))
            result={'status':'submitted','operation_id':'c'*32,'source_ticket_id':int(source),'target_ticket_id':int(target)}
        elif tool=='merge_tickets':
            result={'status':'preview' if src['status']=='open' else 'blocked',
                'source':copy.deepcopy(src),'target':copy.deepcopy(dst),
                'source_reopen_available':src['status']=='solved' and dst['status']=='open',
                'errors':[] if src['status']=='open' else ['The source must be unsolved'],
                'expected_source_updated_at':src['updated_at'],'expected_target_updated_at':dst['updated_at'],
                'privacy_review':{'additional_collaborator_ids':[7],
                    'additional_collaborators':[{'id':7,'name':'Alex Example','email':'alex@example.invalid','role':'end-user'}]}}
        else:raise AssertionError(tool)
        return {'connection_id':'b'*64,'operator_id':99,'result':result}


class ReviewedMergeTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.path=Path(temp.name)/'reviews.sqlite3';self.connector=ReviewedConnector();self.version=VERSION
        self.actions=MergeActions(self.path,lambda:self.connector,self.validate)

    def validate(self,current,version):
        if current!=NEWER or version!=self.version:raise ReviewUnavailable('Synthetic changed saved chat')

    def prepare(self,source=OLDER,target=NEWER,prefer_newer=True):
        return self.actions.prepare(NEWER,source,target,NOTE,VERSION,followup=True,
            draft={'customer_reply':'Unsent synthetic reply','internal_note':'Unsent private note'},
            review_options=True,prefer_newer=prefer_newer)

    def reopen(self,row,**overrides):
        return self.actions.reopen_source(row['approval_id'],NEWER,
            overrides.get('selection',row['selection']),overrides.get('confirmed',True))

    def test_dates_choose_newer_destination_before_approval_not_at_submit(self):
        row=self.prepare(NEWER,OLDER)
        self.assertEqual(row['selection']['source_ticket_id'],OLDER)
        self.assertEqual(row['selection']['target_ticket_id'],NEWER)
        self.assertEqual(self.connector.writes,[])
        self.assertEqual(self.connector.calls[0][1]['prefer_newer'],True)
        explicit=self.prepare(NEWER,OLDER,prefer_newer=False)
        self.assertEqual(explicit['selection']['source_ticket_id'],NEWER,'Explicit operator direction is not silently reversed')
        self.assertEqual(explicit['selection']['target_ticket_id'],OLDER)
        self.assertEqual(explicit['state'],'ready')
        self.assertEqual(explicit['preview']['target']['status'],'solved','The continuing ticket is not automatically reopened')
        self.assertFalse(explicit['preview']['source_reopen_available'],'Only source eligibility can offer a source reopen')
        self.assertEqual(self.connector.writes,[])

    def test_end_to_end_separate_reopen_privacy_approval_merge_and_verification(self):
        row=self.prepare();self.assertEqual(row['state'],'blocked')
        with self.assertRaises(ReviewUnavailable):self.reopen(row,confirmed=False)
        self.assertEqual(self.connector.writes,[])
        reopened=self.reopen(row);self.assertEqual(reopened['state'],'stale')
        self.assertEqual(reopened['source_reopen_result']['status'],'source_open')
        self.assertEqual([tool for tool,_ in self.connector.writes],['reopen_merge_source'])
        self.assertEqual(self.connector.rows[NEWER]['status'],'open')
        ready=self.prepare();self.assertEqual(ready['state'],'ready')
        for ids in [None,[],[8],[True],[7,7],'7']:
            with self.subTest(ids=ids),self.assertRaises(ReviewUnavailable):
                self.actions.submit(ready['approval_id'],ready['selection'],True,ids)
        sent=self.actions.submit(ready['approval_id'],ready['selection'],True,[7]);self.assertEqual(sent['state'],'pending')
        self.actions.submit(ready['approval_id'],ready['selection'],True,[7])
        result=self.actions.verify(ready['approval_id'],NEWER)
        self.assertEqual(result['state'],'completed');self.assertEqual(result['result']['target_status'],'open')
        self.assertEqual([tool for tool,_ in self.connector.writes],['reopen_merge_source','merge_tickets'])
        self.assertEqual(self.connector.rows[NEWER]['assignee_id'],99)
        self.assertEqual(result['follow_up']['state'],'decision')

    def test_lost_reopen_response_survives_reload_and_only_allows_read_only_recovery(self):
        row=self.prepare();self.connector.lost_reopen=True
        pending=self.reopen(row);self.assertEqual(pending['state'],'reopen_unconfirmed')
        self.assertEqual(self.prepare()['approval_id'],row['approval_id'])
        self.assertIsNotNone(self.actions.gate(NEWER))
        self.actions=MergeActions(self.path,lambda:self.connector,self.validate)
        self.reopen(row)
        self.assertEqual(len(self.connector.writes),1)
        checked=self.actions.verify(row['approval_id'],NEWER)
        self.assertEqual(checked['state'],'stale');self.assertNotIn('confirmed',self.connector.calls[-1][1])
        self.assertEqual(self.prepare()['state'],'ready');self.assertEqual(len(self.connector.writes),1)

    def test_wrong_pair_changed_chat_and_expired_reopen_never_write(self):
        row=self.prepare()
        with self.assertRaises(ReviewUnavailable):self.reopen(row,selection={**row['selection'],'target_ticket_id':'5123458'})
        self.version='d'*20
        with self.assertRaises(ReviewUnavailable):self.reopen(row)
        self.assertEqual(self.connector.writes,[])

    def test_closed_source_never_offers_or_permits_reopen(self):
        self.connector.rows[OLDER]['status']='closed';row=self.prepare()
        self.assertEqual(row['state'],'blocked');self.assertFalse(row['preview']['source_reopen_available'])
        with self.assertRaises(ReviewUnavailable):self.reopen(row)
        self.assertEqual(self.connector.writes,[])

    def requester_prepare(self):
        original=self.connector.call
        self.connector.rows[OLDER]['requester_id']=41
        def call(tool,args,expected_connection=None):
            if tool=='merge_tickets' and args.get('confirmed'):
                self.assertIs(args['review_requesters'],True)
                self.assertEqual(args['approved_requester_ids'],[41,42])
            result=original(tool,args,expected_connection)
            if tool=='merge_tickets' and not args.get('confirmed'):
                result['result']['requester_review']={'requester_ids':[41,42],'ccs_enabled':True,
                    'source':{'id':41,'name':'Taylor Example','phone':'+1 202-555-0147'},
                    'target':{'id':42,'name':'Morgan Example','email':'morgan@example.invalid'}}
            return result
        self.connector.call=call
        return self.actions.prepare(NEWER,OLDER,NEWER,NOTE,VERSION,review_options=True,review_requesters=True)

    def test_requester_and_recipient_approvals_are_independent_before_single_merge(self):
        self.connector.rows[OLDER]['status']='open'
        row=self.requester_prepare();self.assertEqual(row['state'],'ready')
        self.assertIs(self.connector.calls[0][1]['review_requesters'],True)
        for ids in [None,[],[42,41],[41,41],[True,42],'41,42']:
            with self.subTest(ids=ids),self.assertRaises(ReviewUnavailable):
                self.actions.submit(row['approval_id'],row['selection'],True,[7],ids)
        with self.assertRaises(ReviewUnavailable):
            self.actions.submit(row['approval_id'],row['selection'],True,[],[41,42])
        self.assertEqual(self.connector.writes,[])
        sent=self.actions.submit(row['approval_id'],row['selection'],True,[7],[41,42])
        self.assertEqual(sent['state'],'pending')
        self.actions.submit(row['approval_id'],row['selection'],True,[7],[41,42])
        self.assertEqual(len(self.connector.writes),1)
        self.assertEqual(self.actions.verify(row['approval_id'],NEWER)['state'],'completed')

    def test_reopening_different_requester_source_requires_separate_identity_approval(self):
        row=self.requester_prepare();self.assertEqual(row['state'],'blocked')
        with self.assertRaises(ReviewUnavailable):self.reopen(row)
        reopened=self.actions.reopen_source(row['approval_id'],NEWER,row['selection'],True,[41,42])
        self.assertEqual(reopened['state'],'stale')
        self.assertEqual(self.connector.writes[0][1]['approved_requester_ids'],[41,42])
        self.assertEqual([tool for tool,_ in self.connector.writes],['reopen_merge_source'])

    def test_missing_or_malformed_requester_review_cannot_be_submitted(self):
        self.connector.rows[OLDER]['status']='open';row=self.requester_prepare()
        for review in [None,{}, {'requester_ids':[42,41]},
                {**row['preview']['requester_review'],'ccs_enabled':False},
                {**row['preview']['requester_review'],'source':{'id':41,'name':'Unknown'}}]:
            with self.subTest(review=review):
                changed=copy.deepcopy(row);changed['preview']['requester_review']=review
                with self.actions._connect() as db:
                    saved=self.actions._load(db,row['approval_id'],NEWER)
                    saved['preview']=changed['preview'];self.actions._save(db,saved)
                with self.assertRaises(ReviewUnavailable):
                    self.actions.submit(row['approval_id'],row['selection'],True,[7],[41,42])
        self.assertEqual(self.connector.writes,[])

    def test_changed_requester_blocker_replaces_previously_ready_review(self):
        self.connector.rows[OLDER]['status']='open';row=self.requester_prepare()
        original=self.connector.call
        def call(tool,args,expected_connection=None):
            if tool=='merge_tickets' and args.get('confirmed'):
                return {'connection_id':'b'*64,'result':{**row['preview'],'status':'blocked',
                    'errors':['Ticket CCs are disabled. No account setting was changed.']}}
            return original(tool,args,expected_connection)
        self.connector.call=call
        result=self.actions.submit(row['approval_id'],row['selection'],True,[7],[41,42])
        self.assertEqual(result['state'],'blocked')
        self.assertIn('CCs are disabled',result['preview']['errors'][0])
        self.assertEqual(self.connector.writes,[])

    def test_unsupported_connector_is_stale_not_an_uncertain_merge(self):
        from merge_connector import MergeCapabilityUnavailable
        self.connector.rows[OLDER]['status']='open';row=self.requester_prepare()
        original=self.connector.call
        def call(tool,args,expected_connection=None):
            if args.get('confirmed'):raise MergeCapabilityUnavailable('Synthetic connector update required. No action started.')
            return original(tool,args,expected_connection)
        self.connector.call=call
        result=self.actions.submit(row['approval_id'],row['selection'],True,[7],[41,42])
        self.assertEqual(result['state'],'stale')
        self.assertIn('No action started',result['preview']['errors'][0])
        self.assertEqual(self.connector.writes,[])


if __name__=='__main__':unittest.main()
