"""Synthetic transport only: no external requests, real credentials or sleeps."""
import base64
from email.utils import formatdate
import http.client
import io
import json
import os
import ssl
from pathlib import Path
from types import SimpleNamespace
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.error
import urllib.parse
import urllib.request

import zendesk_transport as transport
from zendesk_notes import NoteAPI
from zendesk_submit import SubmitAPI


class Response(io.BytesIO):
    def __init__(self, payload=b'{"ok":true}', headers=None):
        super().__init__(payload)
        self.headers=headers or {}
        self.status=200


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.path=Path(self.directory.name)/'budget.sqlite3';self.now=1000.0
        self.budget=transport.Budget(self.path,lambda:self.now)
        self.opened=[];self.outcomes=[]
        self.api=SimpleNamespace(budget=self.budget,opener=SimpleNamespace(open=self.open))
        self.sleeps=[]
        sleep=patch.object(transport.time,'sleep',side_effect=self.sleep);sleep.start();self.addCleanup(sleep.stop)

    def sleep(self,value):self.sleeps.append(value);self.now+=value

    def open(self,request,timeout):
        self.opened.append(request)
        value=self.outcomes.pop(0)
        if isinstance(value,Exception):raise value
        return value

    def call(self,method='GET',number='5123456'):
        req=urllib.request.Request(transport.HOST+f'/api/v2/tickets/{number}.json',method=method)
        return transport.open_response(self.api,req)

    def error(self,code=429,headers=None):
        return urllib.error.HTTPError(transport.HOST,code,'synthetic',headers or {},io.BytesIO(b'private server error'))

    def test_success_and_reported_ceiling_pacing(self):
        self.outcomes=[Response(headers={'X-Rate-Limit':'700','X-Rate-Limit-Remaining':'690'}),Response()]
        self.call();self.call()
        self.assertEqual(len(self.opened),2)
        self.assertGreaterEqual(sum(self.sleeps),transport.ACCOUNT_MIN_INTERVAL)
        self.assertLess(sum(self.sleeps),0.5,'Account pacing follows the reported ceiling, not a fixed 2 calls/second')
        self.assertEqual(self.budget.snapshot()['calls'],2)
        self.assertEqual(self.budget.snapshot()['account_limit'],700)

    def test_thin_reported_headroom_slows_the_next_account_call(self):
        self.assertEqual(transport.account_interval(700,690),transport.account_interval(700,None))
        self.assertEqual(round(transport.account_interval(700,100),3),0.343)
        self.assertEqual(round(transport.account_interval(None,None),3),round(60/(transport.ACCOUNT_FALLBACK_LIMIT*transport.ACCOUNT_HEADROOM),3))
        # A missing or unusable ceiling must never remove the pacing floor.
        for limit in (None,'bad',0,-5,float('nan')):
            self.assertGreaterEqual(transport.account_interval(limit,limit),transport.ACCOUNT_MIN_INTERVAL)
        self.assertLessEqual(transport.account_interval(700,700),transport.ACCOUNT_MAX_INTERVAL)

    def test_parallel_read_hint_changes_only_positive_jitter_not_the_account_gate(self):
        self.api.parallel_read=True
        self.outcomes=[Response(headers={'X-Rate-Limit':'700','X-Rate-Limit-Remaining':'690'}),Response()]
        with patch.object(transport.random,'uniform',return_value=0.01) as jitter:
            self.call();self.call()
        jitter.assert_called_with(0.005,0.025)
        self.assertGreaterEqual(sum(self.sleeps),transport.account_interval(700,690))
        self.assertEqual(self.budget.snapshot()['calls'],2)

    def test_parallel_hint_does_not_change_write_pacing_or_skip_a_cooldown(self):
        self.api.parallel_read=True
        self.outcomes=[Response(),Response()]
        with patch.object(transport.random,'uniform',return_value=0.1) as jitter:
            self.call('PUT');self.call('PUT','5123457')
        jitter.assert_called_with(0.05,0.25)
        self.assertGreaterEqual(sum(self.sleeps),3)
        self.now+=61;self.opened=[]
        self.outcomes=[Response(headers={'X-Rate-Limit-Remaining':'10','ratelimit-reset':'60'})]
        self.call()
        with self.assertRaises(transport.RateLimited):self.call()
        self.assertEqual(len(self.opened),1,'Batching cannot bypass reported account exhaustion')

    def test_update_and_same_ticket_budget_survive_new_instances(self):
        self.assertEqual(self.budget.reserve('PUT','/api/v2/tickets/5123456.json'),0)
        new=transport.Budget(self.path,lambda:self.now)
        self.assertEqual(new.reserve('PUT','/api/v2/tickets/5123457.json'),3)
        self.assertEqual(new.reserve('PUT','/api/v2/tickets/5123456.json'),21)
        self.assertNotIn('5123456',self.path.read_bytes().decode(errors='ignore'))

    def test_concurrent_reservations_have_one_winner(self):
        results=[]
        threads=[threading.Thread(target=lambda:results.append(self.budget.reserve('GET','/api/v2/users/me.json'))) for _ in range(6)]
        for thread in threads:thread.start()
        for thread in threads:thread.join()
        self.assertEqual(results.count(0),1)

    def test_account_headroom_blocks_before_next_network_call(self):
        self.outcomes=[Response(headers={'X-Rate-Limit-Remaining':'10','ratelimit-reset':'60'})]
        self.call()
        with self.assertRaises(transport.RateLimited):self.call()
        self.assertEqual(len(self.opened),1)

    def test_update_headroom_leaves_audit_reads_available(self):
        self.outcomes=[Response(headers={'Zendesk-RateLimit-tickets-update':'total=100; remaining=4; resets=60'}),Response()]
        self.call('PUT');self.call('GET')
        with self.assertRaises(transport.RateLimited):self.call('PUT','5123457')
        self.assertEqual(len(self.opened),2)

    def test_429_honors_retry_after_and_only_retries_rejection(self):
        self.outcomes=[self.error(headers={'Retry-After':'2'}),Response()]
        self.call('PUT')
        self.assertEqual(len(self.opened),2);self.assertGreaterEqual(sum(self.sleeps),21)
        self.assertEqual(self.budget.snapshot()['rejections'],1)

    def test_default_retry_after_is_30_seconds_and_exhaustion_is_bounded(self):
        self.outcomes=[self.error(),self.error(),Response()]
        with self.assertRaises(transport.RateLimited):self.call()
        self.assertEqual(len(self.opened),2)
        self.assertGreaterEqual(sum(self.sleeps),30);self.assertLess(sum(self.sleeps),35)

    def test_maximum_three_retries(self):
        self.outcomes=[self.error(headers={'Retry-After':'1'}) for _ in range(8)]
        with self.assertRaises(transport.RateLimited):self.call()
        self.assertEqual(len(self.opened),4)

    def test_long_retry_after_is_not_shortened_or_slept(self):
        self.outcomes=[self.error(headers={'Retry-After':'600'})]
        with self.assertRaises(transport.RateLimited) as caught:self.call('PUT')
        self.assertEqual(caught.exception.retry_after,600);self.assertFalse(self.sleeps)
        self.assertGreater(self.budget.reserve('GET','/api/v2/users/me.json'),590)

    def test_date_and_invalid_retry_after(self):
        self.assertEqual(transport.retry_delay(formatdate(1060,usegmt=True),1000),60)
        for value in (None,'bad','NaN','inf'):
            self.assertEqual(transport.retry_delay(value,1000),30)

    def test_non429_and_ambiguous_responses_never_replay(self):
        for outcome in (self.error(500),self.error(401),self.error(403),self.error(409),self.error(422),TimeoutError(),Response(b'broken')):
            self.now+=61;self.opened=[];self.outcomes=[outcome,Response()]
            with self.subTest(outcome=type(outcome).__name__),self.assertRaises((OSError,ValueError)):
                self.call('PUT')
            self.assertEqual(len(self.opened),1)

    def test_draft_read_recovers_only_the_failed_get_once_with_pacing(self):
        self.api.draft_read = True
        for outcome in (ConnectionResetError(), urllib.error.URLError(TimeoutError()),
                        http.client.IncompleteRead(b'private'), Response(b'{"partial":'), Response(b'')):
            with self.subTest(outcome=type(outcome).__name__):
                self.now += 61
                self.opened.clear()
                self.sleeps.clear()
                self.outcomes = [outcome, Response()]
                self.assertEqual(self.call(), {'ok':True})
                self.assertEqual(len(self.opened), 2)
                self.assertIs(self.opened[0], self.opened[1])
                self.assertTrue(self.sleeps)

    def test_draft_read_exhaustion_is_bounded_and_redacted(self):
        self.api.draft_read = True
        for failure, label in ((lambda: ConnectionResetError('PRIVATE'), 'interrupted'),
                               (lambda: Response(b'PRIVATE'), 'unreadable')):
            self.now += 61
            self.opened.clear()
            self.outcomes = [failure(), failure(), Response()]
            with self.assertRaisesRegex(transport.ReviewUnavailable, label) as caught:
                self.call()
            self.assertNotIn('PRIVATE', str(caught.exception))
            self.assertEqual(len(self.opened), 2)

    def test_recovery_never_overrides_a_cooldown_or_retries_a_slow_read(self):
        self.api.draft_read = True
        self.outcomes = [Response(b'', {'X-Rate-Limit-Remaining':'10','ratelimit-reset':'60'}), Response()]
        with self.assertRaises(transport.RateLimited):
            self.call()
        self.assertEqual(len(self.opened), 1)
        self.now += 61
        self.outcomes = [TimeoutError(), Response()]
        with patch.object(transport.time, 'monotonic', side_effect=[1, 21]), \
                self.assertRaises(transport.ReviewUnavailable):
            self.call()
        self.assertEqual(len(self.opened), 2)

    def test_read_recovery_excludes_rejected_invalid_and_non_preview_requests(self):
        for method, enabled, outcome in (
                ('GET', True, self.error(403)), ('GET', True, self.error(500)),
                ('GET', True, urllib.error.URLError(ssl.SSLCertVerificationError())),
                ('GET', True, Response(b'[]')), ('GET', True, Response(b'x'*5_000_001)),
                ('GET', False, ConnectionResetError()), ('PUT', True, ConnectionResetError()),
                ('POST', True, Response(b'broken'))):
            self.now += 61
            self.opened.clear()
            self.api.draft_read = enabled
            self.outcomes = [outcome, Response()]
            with self.subTest(method=method, enabled=enabled), self.assertRaises((OSError,ValueError)):
                self.call(method)
            self.assertEqual(len(self.opened), 1)

    def test_fixed_host_blocks_external_destination(self):
        with self.assertRaises(transport.ReviewUnavailable):
            transport.open_response(self.api,urllib.request.Request('https://attacker.invalid/api/v2/tickets/5123456.json'))
        self.assertFalse(self.opened)

    def test_expired_approval_cannot_write_or_retry_after_429(self):
        self.api.write_not_after=self.now+10
        self.outcomes=[self.error(headers={'Retry-After':'1'}),Response()]
        with patch.object(transport.time,'time',side_effect=lambda:self.now),self.assertRaises(transport.WriteApprovalExpired):
            self.call('PUT')
        self.assertEqual(len(self.opened),1,'Pacing cannot extend an expired approval')

    def test_boundary_preserves_rate_limit_exception_for_both_clients(self):
        for cls in (NoteAPI,SubmitAPI):
            api=object.__new__(cls);api.headers={}
            with patch('zendesk_notes.open_response',side_effect=transport.RateLimited(50)),patch('zendesk_submit.open_response',side_effect=transport.RateLimited(50)):
                with self.assertRaises(transport.RateLimited):api._request('GET','/api/v2/users/me.json')


class CredentialTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.addCleanup(self.folder.cleanup)
        self.path=Path(self.folder.name)/'zendesk.env'
        env=patch.dict(os.environ,{'SKILL_ROUTER_ZENDESK_ENV_FILE':str(self.path)})
        env.start();self.addCleanup(env.stop)

    def fixture(self,token='synthetic_token_123456',email='agent@example.invalid',subdomain='opendoor'):
        self.path.write_text(f'ZENDESK_API_TOKEN={token}\nZENDESK_EMAIL={email}\nZENDESK_SUBDOMAIN={subdomain}\n')
        self.path.chmod(0o600)

    def test_token_auth_and_rotation_do_not_contain_plaintext_in_fingerprint(self):
        self.fixture();headers,key=transport.api_credentials()
        raw=base64.b64decode(headers['Authorization'].split()[1]).decode()
        self.assertEqual(raw,'agent@example.invalid/token:synthetic_token_123456')
        self.assertNotIn('synthetic',key)
        self.fixture(token='rotated_synthetic_token');self.assertNotEqual(transport.api_credentials()[1],key)

    def test_missing_fields_permissions_and_wrong_account_fail_closed(self):
        for values in ({'token':''},{'email':''},{'email':'bad'},{'subdomain':'other'},{'token':'$(bad)'}):
            self.fixture(**values)
            with self.subTest(values=values),self.assertRaises(transport.ReviewSignInRequired):transport.api_credentials()
        self.fixture();self.path.chmod(0o644)
        with self.assertRaises(transport.ReviewSignInRequired):transport.api_credentials()

    def test_api_auth_snapshot_does_not_read_browser_session(self):
        self.fixture()
        with patch.dict(os.environ,{'SKILL_ROUTER_MCP_CONFIG':str(self.path.parent/'missing.json')}):
            api=NoteAPI()
        self.assertIn('Authorization',api.headers);self.assertNotIn('Cookie',api.headers)

    def test_staged_activation_preserves_current_session_without_reading_token(self):
        settings=self.path.parent/'zendesk-api.json'
        settings.write_text('{"enabled":false}');settings.chmod(0o600)
        with patch.dict(os.environ):
            os.environ.pop('SKILL_ROUTER_ZENDESK_ENV_FILE',None)
            os.environ['SKILL_ROUTER_STATE_DIR']=str(self.path.parent)
            self.assertIsNone(transport.api_credentials())
            settings.write_text('{"enabled":true}')
            with self.assertRaises(transport.ReviewSignInRequired):transport.api_credentials()

    def test_disabling_token_restores_session_ownership_without_changing_draft_access(self):
        from zendesk_status import draft_access, read_statuses

        self.fixture()
        folder=self.path.parent
        settings=folder/'zendesk-api.json'
        settings.write_text('{"enabled":true}');settings.chmod(0o600)
        auth=folder/'session.json'
        auth.write_text(json.dumps({'cookies':{'session':'synthetic_session'},
                                    'csrf_token':'synthetic_csrf'}))
        config=folder/'mcp.json'
        config.write_text(json.dumps({'mcpServers':{'zendesk':{
            'env':{'ZENDESK_AUTH_FILE':str(auth)}}}}))
        originals={path:path.read_bytes() for path in (self.path,auth,config)}
        requests=[]

        def read(api,request):
            requests.append(request)
            self.assertEqual(request.method,'GET')
            path=urllib.parse.urlsplit(request.full_url).path
            if path=='/api/v2/users/me.json':
                actor=43 if 'Authorization' in api.headers else 42
                return {'user':{'id':actor,'role':'agent','active':True}}
            ticket={'id':5123456,'status':'open','assignee_id':42}
            if path=='/api/v2/tickets/show_many.json':return {'tickets':[ticket]}
            if path=='/api/v2/tickets/5123456.json':return {'ticket':ticket}
            if path=='/api/v2/users/show_many.json':
                return {'users':[{'id':42,'name':'Example Operator'}]}
            self.fail('Unexpected request in ownership-only test')

        with patch.dict(os.environ),patch('zendesk_notes.open_response',side_effect=read):
            os.environ.pop('SKILL_ROUTER_ZENDESK_ENV_FILE',None)
            os.environ['SKILL_ROUTER_STATE_DIR']=str(folder)
            os.environ['SKILL_ROUTER_MCP_CONFIG']=str(config)
            before=read_statuses(['5123456'])['tickets'][0]
            self.assertEqual(before['ownership'],'elsewhere')
            self.assertTrue(draft_access('5123456')['draft_allowed'])

            # The same imported code must reread the switch for the next request.
            settings.write_text('{"enabled":false}')
            api=NoteAPI()
            self.assertNotIn('Authorization',api.headers)
            self.assertIn('Cookie',api.headers)
            after=read_statuses(['5123456'])['tickets'][0]
            self.assertEqual(after['ownership'],'yours')
            self.assertTrue(draft_access('5123456')['draft_allowed'])
            for path,content in originals.items():self.assertEqual(path.read_bytes(),content)
            self.assertTrue(requests)


if __name__=='__main__':unittest.main()
