"""Read overlap and unchanged fail-closed approvals, without external systems."""
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import zendesk_submit as submit
from zendesk_transport import RateLimited
from submission_read_fixture import ReadFixture


class SubmissionReadSpeedTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.fixture=ReadFixture(self.directory.name)

    def test_three_catalog_roots_overlap_before_any_result_is_required(self):
        barrier=threading.Barrier(3,timeout=2)
        self.fixture.before_read=lambda path:barrier.wait()
        with self.fixture.activate():
            schema=self.fixture.client().schema(10,force=True)
        self.assertEqual(schema['form_id'],10)
        self.assertEqual(len(self.fixture.calls),3)
        self.assertEqual(self.fixture.peak,3)
        self.assertEqual(self.fixture.active,0)

    def test_delivery_preparation_starts_before_catalog_finishes(self):
        catalog_started=threading.Event();delivery_started=threading.Event()
        def gate(path):
            if path=='/api/v2/ticket_forms/10.json':
                catalog_started.set()
                self.assertTrue(delivery_started.wait(2),'Delivery waited for the catalog')
            if '/comments.json?' in path:
                self.assertTrue(catalog_started.wait(2),'Catalog was not started early')
                delivery_started.set()
        self.fixture.before_read=gate
        with self.fixture.activate():result=self.fixture.client().context('5123456',force_schema=True)
        self.assertTrue(result['email']['allowed'])
        self.assertTrue(delivery_started.is_set())
        self.assertEqual(self.fixture.active,0)

    def test_parallel_and_serial_contexts_are_identical_for_email_sms_and_nondelivery(self):
        for channel in ('email','sms'):
            for delivery in (False,True):
                with self.subTest(channel=channel,delivery=delivery):
                    fixture=ReadFixture(self.directory.name,channel=channel)
                    with fixture.activate(serial=True):
                        serial=fixture.client().context('5123456',force_schema=True,include_delivery=delivery)
                    reads=sorted(fixture.calls);fixture.calls.clear()
                    with fixture.activate():
                        parallel=fixture.client().context('5123456',force_schema=True,include_delivery=delivery)
                    self.assertEqual(parallel,serial,'Same evidence, fingerprint and delivery decision')
                    self.assertEqual(sorted(fixture.calls),reads,'No skipped or additional successful-path reads')
                    if channel=='sms' and delivery:self.assertTrue(parallel['sms']['allowed'])
                    if not delivery:self.assertFalse(any('/comments.' in path or '/webhooks/' in path for path in reads))

    def test_catalog_clients_have_private_openers_and_headers_but_share_budget(self):
        api=self.fixture.client();clients=[]
        api.raw_ticket={'id':5123456};api.actor_metadata={'id':42}
        api.requester_metadata={'id':43};api._sms_connection={'synthetic':'private'}
        original=submit.open_response
        def capture(reader,request,**kwargs):
            clients.append(reader)
            return original(reader,request,**kwargs)
        with self.fixture.activate(),patch.object(submit,'open_response',side_effect=capture):
            api.schema(10,force=True)
        self.assertEqual(len(clients),3)
        self.assertEqual(len({id(reader.opener) for reader in clients}),3)
        for reader in clients:
            self.assertIsNot(reader,api);self.assertIsNot(reader.opener,api.opener)
            self.assertIsNot(reader.headers,api.headers);self.assertEqual(reader.headers,api.headers)
            self.assertIs(reader.budget,api.budget)
            self.assertTrue(reader.parallel_read)
            for name in ('raw_ticket','actor_metadata','requester_metadata','_sms_connection'):
                self.assertFalse(hasattr(reader,name))
        self.assertFalse(getattr(api,'parallel_read',False),'A read hint must not alter the action client')
        self.assertEqual(api._sms_connection,{'synthetic':'private'})
        for path in ('/api/v2/tickets/5123456.json','https://attacker.invalid',
                     '/api/v2/ticket_fields.json?per_page=100&page=6'):
            with self.assertRaises(submit.ReviewUnavailable):api._catalog_read(path)

    def test_missing_or_changed_catalog_never_becomes_a_cached_success(self):
        for kind in ('inactive','missing-field','bad-status','rate-limit'):
            with self.subTest(kind=kind):
                fixture=ReadFixture(self.directory.name);api=fixture.client()
                if kind=='inactive':fixture.form['active']=False
                elif kind=='missing-field':fixture.form['ticket_field_ids'].append(999)
                elif kind=='bad-status':fixture.statuses=None
                else:fixture.failures['/api/v2/custom_statuses.json']=RateLimited(60)
                with fixture.activate(),self.assertRaises(submit.ReviewUnavailable):api.schema(10,force=True)
                self.assertEqual(fixture.active,0,'Failed operations join every read worker')
                self.assertNotIn((api.session_hash,10),submit._schemas)

    def test_pagination_is_sequential_bounded_and_complete(self):
        fixture=self.fixture
        fixture.pages={1:{'ticket_fields':fixture.fields[:1],'next_page':'untrusted-not-followed'},
                       2:{'ticket_fields':fixture.fields[1:]}}
        with fixture.activate():result=fixture.client().schema(10,force=True)
        self.assertEqual([field['id'] for field in result['fields']],[101,102])
        pages=[path for path in fixture.calls if '/ticket_fields.' in path]
        self.assertEqual(pages,[f'/api/v2/ticket_fields.json?per_page=100&page={page}' for page in (1,2)])
        fixture.pages={page:{'ticket_fields':[],'next_page':'untrusted'} for page in range(1,6)}
        with fixture.activate(),self.assertRaises(submit.ReviewUnavailable):fixture.client().schema(10,force=True)
        self.assertFalse(any('page=6' in path for path in fixture.calls))

    def test_final_submit_still_refreshes_and_blocks_changed_evidence_before_any_write(self):
        for change in ('schema','status-options','ticket','requester','session','new-inbound'):
            with self.subTest(change=change):
                fixture=ReadFixture(self.directory.name);api=fixture.client()
                actions=submit.TicketActions(Path(self.directory.name)/(change+'.sqlite3'),lambda:api)
                selection={'mode':'email_reply','body':'Synthetic approved reply.','status':'solved',
                    'custom_status_id':700,'fields':{'101':'general','102':'resolved'}}
                with fixture.activate():
                    ready=actions.prepare('5123456',selection)
                    self.assertEqual(ready['state'],'ready')
                    fixture.calls.clear()
                    if change=='schema':fixture.fields[0]['custom_field_options'][0]['name']='Changed label'
                    elif change=='status-options':fixture.statuses[1]['agent_label']='Changed status'
                    elif change=='ticket':fixture.ticket['updated_at']='2026-12-11T15:01:00Z'
                    elif change=='requester':fixture.requester['email']='other@example.invalid'
                    elif change=='session':api.session_hash='rotated-synthetic-session'
                    else:fixture.comments[0]['id']=21
                    result=actions.submit(ready['approval_id'],'5123456',selection)
                self.assertEqual(result['state'],'stale')
                self.assertIn('/api/v2/custom_statuses.json',fixture.calls,'Final send cannot use review-time schema cache')
                self.assertEqual(fixture.active,0)

    def test_unchanged_approved_reply_submits_once_after_fresh_parallel_checks(self):
        fixture=self.fixture;api=fixture.client();writes=[]
        actions=submit.TicketActions(Path(self.directory.name)/'confirmed.sqlite3',lambda:api)
        selection={'mode':'email_reply','body':'Synthetic approved reply.','status':'solved',
            'custom_status_id':700,'fields':{'101':'general','102':'resolved'}}
        def synthetic_put(row):
            writes.append(row['id'])
            fixture.ticket.update(status='solved',custom_status_id=700)
            return {'audit':{'id':77,'ticket_id':5123456,'author_id':42,
                'metadata':{'custom':{'skill_router_submission_action':row['id']}},'events':[
                    {'type':'Comment','id':88,'body':row['body'],'public':True},
                    {'type':'Change','field_name':'status','value':'solved'},
                    {'type':'Change','field_name':'custom_status_id','value':'700'},
                    {'type':'Notification','via':{'channel':'email'},'recipients':[43]}]}}
        api.put_submission=synthetic_put
        with fixture.activate():
            ready=actions.prepare('5123456',selection)
            self.assertFalse(writes,'Read-only preparation cannot send')
            fixture.calls.clear()
            result=actions.submit(ready['approval_id'],'5123456',selection)
            self.assertEqual(result['state'],'confirmed')
            self.assertEqual(result['delivery_state'],'notification_recorded')
            self.assertIn('/api/v2/custom_statuses.json',fixture.calls)
            self.assertEqual(actions.submit(ready['approval_id'],'5123456',selection)['state'],'confirmed')
        self.assertEqual(writes,[ready['approval_id']],'A duplicate click must not submit again')


if __name__=='__main__':unittest.main()
