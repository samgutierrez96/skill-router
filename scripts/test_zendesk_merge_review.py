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


if __name__=='__main__':unittest.main()
