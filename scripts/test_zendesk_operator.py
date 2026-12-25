"""Pinned operator transport: synthetic users/credentials only, no live requests."""
import base64
import copy
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

import app_server
import opshub_messages
import related_ticket_messages
import zendesk_notes
import zendesk_operator as operator
import zendesk_review
import zendesk_sms_connection
import zendesk_status
import zendesk_transport as transport


class OperatorTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.environment = patch.dict(os.environ, {'SKILL_ROUTER_STATE_DIR':str(self.root),
            'SKILL_ROUTER_ZENDESK_ENV_FILE':str(self.root/'zendesk.env')})
        self.environment.start(); self.addCleanup(self.environment.stop)
        self.binding = {'enabled':True,'operator_id':42,'operator_email':'operator@example.invalid','view_id':12345}
        self.actor = {'id':42,'email':'operator@example.invalid','role':'agent','active':True,'suspended':False}
        self.credential_file = self.root/'zendesk.env'
        self.credential_file.write_text('ZENDESK_SUBDOMAIN=opendoor\nZENDESK_EMAIL=sms-service@example.invalid\nZENDESK_API_TOKEN=synthetic_test_token_12345\n')
        self.credential_file.chmod(0o600)
        self.settings_file = self.root/'zendesk-operator.json'
        self.save()
        self.requests = []
        self.requester = {'id':142, 'name':'Alex Example', 'email':'alex@example.invalid',
            'phone':'+12025550142', 'role':'end-user', 'notes':'PRIVATE PROFILE SENTINEL'}
        self.ticket = {'id':5123456, 'requester_id':142, 'status':'open',
            'subject':'Synthetic customer question', 'updated_at':'2026-12-03T17:00:00Z'}
        self.comments = [{'id':7, 'author_id':142, 'public':True,
            'body':'Synthetic inbound', 'created_at':'2026-12-03T17:00:00Z'}]

    def save(self, value=None):
        self.settings_file.write_text(json.dumps(self.binding if value is None else value))
        self.settings_file.chmod(0o600)

    def response(self, api, request):
        self.requests.append(request)
        self.assertEqual(request.get_method(),'GET')
        if request.full_url.endswith('/users/me.json'):
            return {'user':copy.deepcopy(self.actor)}
        if '/views/' in request.full_url:
            return {'tickets':[], 'next_page':None}
        if request.full_url.endswith('/users/142.json'):
            return {'user':copy.deepcopy(self.requester)}
        if '/comments.json' in request.full_url:
            return {'comments':copy.deepcopy(self.comments), 'next_page':'opaque-more-comments'}
        if request.full_url.endswith('/tickets/5123457.json'):
            return {'ticket':{**copy.deepcopy(self.ticket), 'id':5123457, 'status':'closed'}}
        return {'ticket':copy.deepcopy(self.ticket)}

    def test_pins_operator_without_changing_sms_credential_file_or_legacy_activation(self):
        before = self.credential_file.read_bytes()
        legacy = self.root/'zendesk-api.json'
        legacy.write_text('{"enabled":false}'); legacy.chmod(0o600)
        with patch.object(zendesk_notes, 'open_response', side_effect=self.response):
            api = zendesk_notes.NoteAPI()
        raw = base64.b64decode(api.headers['Authorization'].split()[1]).decode()
        self.assertTrue(raw.startswith('operator@example.invalid/token:'))
        self.assertEqual(api.actor_metadata['id'],42)
        self.assertEqual(self.credential_file.read_bytes(),before)
        self.assertEqual(json.loads(legacy.read_text()),{'enabled':False})
        service,_ = transport.token_credentials(self.credential_file)
        self.assertTrue(base64.b64decode(service['Authorization'].split()[1]).decode().startswith('sms-service@example.invalid/token:'))

    def test_wrong_inactive_suspended_missing_or_anonymous_actor_never_reaches_inbox(self):
        for update in ({'id':99},{'id':True},{'email':'sms-service@example.invalid'},
                       {'role':'end-user'},{'active':False},{'suspended':True},{'email':None}):
            self.actor = {**{'id':42,'email':'operator@example.invalid','role':'agent','active':True},**update}
            self.requests.clear()
            with self.subTest(update=update), patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                    self.assertRaises(zendesk_review.ReviewSignInRequired):
                zendesk_review.client.call('list_view_tickets',{'view':'my_active_tickets','per_page':20,'page':1,'cep_only':False})
            self.assertEqual(len(self.requests),1)

    def test_inbox_uses_pinned_view_and_no_browser_or_stdio(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                patch.object(zendesk_review.client,'_start',side_effect=AssertionError('Browser session fallback')):
            self.assertEqual(zendesk_review.list_tickets(2)['tickets'],[])
        self.assertTrue(self.requests[-1].full_url.endswith('/views/12345/tickets.json?per_page=20&page=2'))

    def test_exact_ticket_and_bounded_comments_keep_pagination_evidence(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            self.assertEqual(operator.read('get_ticket',{'ticket_id':5123456})['ticket']['id'],5123456)
            result = operator.read('get_ticket_comments',{'ticket_id':5123456,'full':True})
        self.assertEqual(result['ticket_id'],'5123456')
        self.assertEqual(result['next_page'],'opaque-more-comments')
        self.assertTrue(self.requests[-1].full_url.endswith('sort_order=asc&per_page=100&page=1'))

    def test_preview_uses_one_actor_then_rechecks_assignment_before_drafting(self):
        self.ticket['assignee_id'] = 42
        with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                patch.object(zendesk_review,'snapshots',zendesk_review.ReviewSnapshots()):
            item = zendesk_review.read_ticket('5123456')['ticket']
            self.assertEqual((item['ownership'], item['incoming_id']), ('yours', 7))
            self.assertEqual(len(self.requests), 4)
            self.assertEqual(sum(r.full_url.endswith('/users/me.json') for r in self.requests), 1)
            self.ticket['assignee_id'] = 43
            self.assertEqual(zendesk_status.draft_access('5123456')['ownership'], 'elsewhere')
            self.assertEqual(len(self.requests), 6)
            self.actor['id'] = 99
            with self.assertRaises(zendesk_review.ReviewSignInRequired):
                zendesk_review.read_ticket('5123456')
            self.assertEqual(len(self.requests), 7)

    def test_sms_preview_recovers_a_retired_author_by_ticket_audit_not_name(self):
        import zendesk_sms
        self.requester.update(active=True,suspended=False)
        self.ticket.update(assignee_id=42,via={'channel':'api'},tags=['sms'],
            custom_fields=[{'id':zendesk_sms.RECIPIENT_FIELD,'value':self.requester['phone']}])
        self.comments[0].update(author_id=143,via={'channel':'api'})
        retired={'id':143,'name':'Unknown Customer','active':False,'role':'end-user','suspended':False}
        audit={'ticket_id':5123456,'via':{'channel':'system','source':{'rel':'user_merge'}},
               'events':[{'type':'Change','field_name':'requester_id','previous_value':'143','value':'142'}]}
        def read(api, request):
            self.assertEqual(request.get_method(),'GET')
            if '/users/show_many.json' in request.full_url:return {'users':[self.requester]}
            if request.full_url.endswith('/users/143.json'):return {'user':retired}
            if '/tickets/5123456/audits.json' in request.full_url:return {'audits':[audit]}
            return self.response(api,request)
        with patch.object(zendesk_notes,'open_response',side_effect=read), \
                patch.object(zendesk_review,'snapshots',zendesk_review.ReviewSnapshots()):
            item=zendesk_review.read_ticket('5123456')['ticket']
            self.assertEqual(item['customer_author_ids'],[142,143])
            self.assertEqual(item['incoming_id'],7)
            self.assertEqual(item['latest_customer_message']['author_id'],143)
            self.assertEqual(item['requester_id'],142)
            audit['via']['source']['rel']='manual'
            self.assertIsNone(zendesk_review.read_ticket('5123456')['ticket']['incoming_id'])

    def test_preview_reader_cannot_submit_or_switch_accounts(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            read, api = operator.preview_session()
            with self.assertRaises(zendesk_review.ReviewUnavailable):
                api._request('PUT','/api/v2/tickets/5123456.json',{})
            with self.assertRaises(zendesk_review.ReviewUnavailable):
                read('update_ticket', {'ticket_id':5123456})
            self.assertEqual(len(self.requests), 1)

    def test_preview_recovers_only_interrupted_comments_and_never_caches_failure(self):
        self.ticket['assignee_id'] = 42
        snapshots = zendesk_review.ReviewSnapshots()
        remaining = 1

        def respond(request, timeout):
            nonlocal remaining
            data = self.response(None, request)
            if '/comments.json' in request.full_url and remaining:
                remaining -= 1
                raise ConnectionResetError('PRIVATE connection details')
            stream = io.BytesIO(json.dumps(data).encode())
            stream.headers, stream.status = {}, 200
            return stream

        with patch.object(zendesk_review, 'snapshots', snapshots), \
                patch('urllib.request.build_opener', return_value=SimpleNamespace(open=respond)), \
                patch.object(transport.Budget, 'reserve', return_value=0), \
                patch.object(transport.Budget, 'observe'):
            item = zendesk_review.read_ticket('5123456')['ticket']
            self.assertEqual((item['ownership'], item['incoming_id']), ('yours', 7))
            self.assertEqual(len(self.requests), 5)
            self.assertEqual(sum('/comments.json' in r.full_url for r in self.requests), 2)
            remaining = 2
            self.requests.clear()
            with self.assertRaisesRegex(zendesk_review.ReviewUnavailable, 'interrupted') as caught:
                zendesk_review.read_ticket('5123456')
            self.assertNotIn('PRIVATE', str(caught.exception))
            self.assertEqual(len(self.requests), 5)
            self.assertEqual(len(snapshots.items), 1, 'No new handle or fallback to the previous preview')

    def test_ticket_read_loads_exact_requester_profile_with_only_contact_fields(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            result = operator.read('get_ticket',{'ticket_id':5123456})
        self.assertEqual(result['ticket']['requester'], {key:self.requester[key]
            for key in ('id','name','email','phone')})
        self.assertEqual(result['ticket']['requester_id'],142)
        self.assertEqual(result['ticket']['subject'],self.ticket['subject'])
        self.assertNotIn('requester',self.ticket,'Hydration does not mutate the original response')
        self.assertNotIn('PRIVATE PROFILE',json.dumps(result))
        self.assertEqual([request.full_url.rsplit('/',1)[-1] for request in self.requests],
            ['me.json','5123456.json','142.json'])

    def test_current_profile_replaces_stale_embedded_contacts(self):
        self.ticket['requester'] = {**self.requester, 'email':'stale@example.invalid', 'phone':'+12025550199'}
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            result = operator.read('get_ticket',{'ticket_id':5123456})
        self.assertEqual(result['ticket']['requester']['email'],self.requester['email'])
        self.assertEqual(result['ticket']['requester']['phone'],self.requester['phone'])

    def test_wrong_ticket_or_invalid_requester_stops_before_profile_lookup(self):
        for fields in ({'id':5123457}, {'requester_id':None}, {'requester_id':True},
                       {'requester_id':0}, {'requester_id':-1}, {'requester_id':'142'}):
            with self.subTest(fields=fields):
                self.requests.clear()
                original = self.ticket
                self.ticket = {**original, **fields}
                try:
                    with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                            self.assertRaises(zendesk_review.ReviewUnavailable):
                        operator.read('get_ticket',{'ticket_id':5123456})
                    self.assertEqual(len(self.requests),2)
                finally:
                    self.ticket = original

    def test_unverified_requester_profile_never_uses_stale_contacts_or_fallback(self):
        self.ticket['requester'] = copy.deepcopy(self.requester)
        for profile in (None, [], {}, {'id':99}, {'id':True}, {'id':'142'}):
            with self.subTest(profile=profile):
                self.requests.clear()
                self.requester = profile
                with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                        self.assertRaises(zendesk_review.ReviewUnavailable):
                    operator.read('get_ticket',{'ticket_id':5123456})
                self.assertEqual(len(self.requests),3)

    def test_requester_read_failure_is_not_hidden_or_retried(self):
        error = transport.RateLimited(23)
        def response(api, request):
            result = self.response(api,request)
            if request.full_url.endswith('/users/142.json'):
                raise error
            return result
        with patch.object(zendesk_notes,'open_response',side_effect=response), \
                self.assertRaises(transport.RateLimited) as caught:
            operator.read('get_ticket',{'ticket_id':5123456})
        self.assertIs(caught.exception,error)
        self.assertEqual(len(self.requests),3)

    def test_requester_without_contacts_stays_unresolved_without_opshub_reads(self):
        self.requester = {'id':142, 'name':'Alex Example'}
        with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                patch.object(opshub_messages.client,'call') as opshub:
            result = opshub_messages.read_thread('5123456',zendesk_reader=operator.read)
        self.assertEqual(result['connection_status'],'missing_contact')
        opshub.assert_not_called()

    def test_operator_contacts_reach_rail_preview_and_verified_opshub_history(self):
        customer = '00000000-0000-4000-8000-000000000142'
        calls = []
        def opshub(name, arguments):
            calls.append((name,arguments))
            if name == 'list_customers':
                self.assertEqual(arguments,{'email':self.requester['email'],'limit':5})
                return {'web':{'searchCustomers':[{'uuid':customer,
                    'email':self.requester['email'],'phone_numbers':self.requester['phone']}]}}
            if name == 'call_operation':
                self.assertEqual(arguments,{'operation_name':'GetRespondToSmsCustomer','variables':{'uuid':customer}})
                return {'customerService':{'get':{'customer':{'uuid':customer,
                    'primaryEmail':{'address':{'value':self.requester['email']}},
                    'primaryPhoneNumber':{'number':{'value':self.requester['phone']}}}}}}
            self.assertEqual((name,arguments),('get_thread',{'customer_uuid':customer,'limit':50}))
            return {'odProtosCommunicationServicesCommunication':{'getSmsMessagesForCustomer':{'smsMessages':[]}}}
        with patch.object(zendesk_notes,'open_response',side_effect=self.response), \
                patch.object(zendesk_status,'draft_access',return_value={'ownership':'yours','draft_allowed':True}), \
                patch.object(zendesk_review,'snapshots',zendesk_review.ReviewSnapshots()):
            preview = zendesk_review.read_ticket('5123456',operator.read)['ticket']
            result = opshub_messages.read_thread('5123456',zendesk_reader=operator.read,opshub_reader=opshub)
        self.assertEqual(preview['requester_name'],'Alex Example')
        for field in ('requester_id','requester_email','requester_phone'):
            self.assertEqual(preview[field],result[field])
        self.assertEqual(result['connection_status'],'connected')
        self.assertEqual(result['customer_id'],customer)
        self.assertEqual([name for name,_ in calls],['list_customers','call_operation','get_thread'])

    def test_operator_profile_also_verifies_closed_linked_ticket_history(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            result = related_ticket_messages.read_threads('5123456',['5123457'],operator.read)
        self.assertEqual(result['requester_id'],142)
        self.assertEqual(result['requester_email'],self.requester['email'])
        self.assertEqual(result['requester_phone'],self.requester['phone'])
        self.assertEqual(result['tickets'][0]['ticket_id'],'5123457')
        self.assertEqual(result['tickets'][0]['status'],'closed')
        self.assertEqual(result['tickets'][0]['comments'][0]['body'],'Synthetic inbound')

    def test_hydrated_linked_ticket_with_another_requester_remains_disconnected(self):
        def response(api, request):
            if request.full_url.endswith('/tickets/5123457.json'):
                self.requests.append(request)
                return {'ticket':{'id':5123457,'requester_id':143,'status':'closed'}}
            if request.full_url.endswith('/users/143.json'):
                self.requests.append(request)
                return {'user':{**self.requester,'id':143,'email':'other@example.invalid','phone':'+12025550143'}}
            return self.response(api,request)
        with patch.object(zendesk_notes,'open_response',side_effect=response):
            result = related_ticket_messages.read_threads('5123456',['5123457'],operator.read)
        self.assertEqual(result['tickets'],[])
        self.assertEqual(result['unavailable'][0]['ticket_id'],'5123457')
        self.assertFalse(any('/comments.json' in request.full_url for request in self.requests))

    def test_wrong_view_extra_arguments_writes_and_urls_are_rejected(self):
        with patch.object(zendesk_notes,'open_response',side_effect=self.response):
            for tool,args in [('update_ticket',{}),('get_ticket',{'ticket_id':'https://example.invalid'}),
                ('get_ticket',{'ticket_id':5123456,'update':True}),('list_view_tickets',{'view':'other','page':1}),
                ('list_view_tickets',{'view':'my_active_tickets','page':True,'per_page':20,'cep_only':False})]:
                with self.subTest(tool=tool,args=args), self.assertRaises(zendesk_review.ReviewUnavailable):
                    operator.read(tool,args)
        self.assertTrue(all(request.get_method()=='GET' and request.full_url.endswith('/users/me.json') for request in self.requests))

    def test_bad_settings_and_missing_credentials_never_fall_back(self):
        for value in ({'enabled':True},{**self.binding,'operator_id':True},{**self.binding,'operator_email':'bad'},
                      {**self.binding,'view_id':0},{**self.binding,'extra':'unexpected'}):
            self.save(value)
            with self.assertRaises(zendesk_review.ReviewSignInRequired):transport.api_credentials()
        self.save();self.settings_file.chmod(0o644)
        with self.assertRaises(zendesk_review.ReviewSignInRequired):transport.api_credentials()
        self.save();self.credential_file.unlink()
        with self.assertRaises(zendesk_review.ReviewSignInRequired):transport.api_credentials()

    def test_disabled_mode_preserves_legacy_api_and_cookie_selection(self):
        self.save({'enabled':False})
        self.assertIsNone(operator.settings())
        self.assertEqual(operator.worker_overrides(),[])
        self.assertFalse(hasattr(transport.api_credentials(),'operator_binding'))

    def test_binding_and_token_rotation_change_runtime_and_approval_fingerprints(self):
        original = transport.api_credentials()[1]
        revision = app_server.config_revision(self.root)
        self.binding['view_id'] = 12346; self.save()
        self.assertNotEqual(transport.api_credentials()[1],original)
        self.assertNotEqual(app_server.config_revision(self.root),revision)
        revision = app_server.config_revision(self.root)
        self.credential_file.write_text(self.credential_file.read_text().replace('synthetic_test_token_12345','synthetic_rotated_token_12345'))
        self.assertNotEqual(app_server.config_revision(self.root),revision)
        self.assertNotIn('synthetic',transport.api_credentials()[1])

    def test_runtime_arguments_have_no_credentials(self):
        arguments = operator.worker_overrides()
        self.assertIn('zendesk_operator.py',str(arguments))
        self.assertNotIn('synthetic_test_token',str(arguments))
        self.assertNotIn('operator@example.invalid',str(arguments))

    def test_stdio_bridge_validates_actor_and_passes_credentials_only_in_process_environment(self):
        config = self.root/'mcp.json'
        value = {'mcpServers':{'zendesk':{'command':'synthetic-connector','args':['--stdio'],
                 'env':{'ZENDESK_EMAIL':'wrong@example.invalid','OTHER':'preserved'}}}}
        config.write_text(json.dumps(value))
        before = config.read_bytes()
        with patch.dict(os.environ,{'SKILL_ROUTER_MCP_CONFIG':str(config)}), \
                patch.object(zendesk_notes,'open_response',side_effect=self.response), patch.object(operator.os,'execvpe') as execute:
            operator.stdio()
        command,args,env = execute.call_args.args
        self.assertEqual(command,'synthetic-connector')
        self.assertEqual(args,['synthetic-connector','--stdio'])
        self.assertEqual(env['ZENDESK_EMAIL'],'operator@example.invalid')
        self.assertEqual(env['ZENDESK_API_TOKEN'],'synthetic_test_token_12345')
        self.assertEqual(env['ZENDESK_CHROME_FALLBACK'],'0')
        self.assertEqual(env['OTHER'],'preserved')
        self.assertEqual(config.read_bytes(),before)
