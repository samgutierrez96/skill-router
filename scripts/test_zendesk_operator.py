"""Pinned operator transport: synthetic users/credentials only, no live requests."""
import base64
import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

import app_server
import zendesk_notes
import zendesk_operator as operator
import zendesk_review
import zendesk_sms_connection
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
        if '/comments.json' in request.full_url:
            return {'comments':[], 'next_page':'opaque-more-comments'}
        return {'ticket':{'id':5123456}}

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
