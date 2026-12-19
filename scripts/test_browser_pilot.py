from contextlib import contextmanager
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

import app_server
from browser_pilot import PilotError, RouterBrowserPilot, TOOLS


class Catalog:
    def __init__(self):
        self.revision='a'*64
        self.owner_revision='b'*64

    def runtime_snapshot(self, package):
        assert package == 'browser-navigation'
        return {'/synthetic/coordinator.mjs':{'record':{
            'destination':'skills/browser-navigation/scripts/gumloop_coordinator.mjs', 'sha256':self.revision}},
            '/synthetic/local-preference.md':{'record':{'owner':'browser-navigation','sha256':'e'*64},'local_only':True}}

    def snapshot(self, route):
        assert route == 'zendesk'
        return {'/synthetic/owner.md':{'record':{
            'destination':'skills/zendesk-record-retrieval/SKILL.md', 'sha256':self.owner_revision}}}


class BrowserPilotTests(unittest.TestCase):
    def setUp(self):
        directory=tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.journal=Path(directory.name)/'private'/'submissions.json'
        self.catalog=Catalog()
        self.client=Mock()
        self.pilot=RouterBrowserPilot(client=self.client,thread_id='isolated-fixture-thread',
            catalog=self.catalog,deployment={'enabled':True},journal_path=self.journal,owner_route='zendesk')
        self.request={'kind':'zendesk_ticket','jobId':'synthetic-job','ownerSkill':'zendesk-record-retrieval',
            'targetBinding':{'ticket_id':42},'startUrl':'https://tickets.example.test/agent/tickets/42'}

    def message(self, job_id='synthetic-job', ticket=42):
        return {'tool':'start_agent','arguments':{'gummie_id':'fixture-agent', 'message':json.dumps({
            'mode':'start','owner_skill':'zendesk-record-retrieval','job_id':job_id,'target_binding':{'ticket_id':ticket}})}}

    def test_disabled_unbound_unknown_owner_and_invalid_timeouts_fail_locally(self):
        base=dict(client=self.client,thread_id='fixture',catalog=self.catalog,
                  deployment={'enabled':True},journal_path=self.journal,owner_route='zendesk')
        for override in ({'deployment':{}},{'thread_id':''},{'owner_route':'unregistered'}):
            with self.assertRaises(PilotError):
                RouterBrowserPilot(**{**base,**override})
        for timeout in (0,True,120000,-1):
            with self.assertRaises(PilotError):
                self.pilot.read(self.request,timeout_ms=timeout)
        self.client.direct_tools.assert_not_called()

    def test_local_validation_has_no_transport_access(self):
        with patch.object(self.pilot,'_ensure_bridge'), patch.object(self.pilot,'_command',return_value={'read_only':True}) as command:
            self.assertTrue(self.pilot.prepare(self.request)['read_only'])
        self.client.direct_tools.assert_not_called()
        self.assertEqual(command.call_args.args,('prepare',))
        with self.assertRaises(PilotError):
            self.pilot.prepare({**self.request,'ownerSkill':'xa-notes'})

    def test_read_uses_existing_retained_app_server_and_exact_tool_allowlist(self):
        invoke=Mock()
        @contextmanager
        def direct(thread_id, allowed, cancel_event=None, tool_timeouts=None):
            self.assertEqual(thread_id,'isolated-fixture-thread')
            self.assertEqual(allowed,TOOLS)
            self.assertEqual(tool_timeouts[('gumloop','start_agent')],45)
            yield invoke
        self.client.direct_tools.side_effect=direct
        with patch.object(self.pilot,'prepare'), patch.object(self.pilot,'_command',side_effect=lambda action,**kwargs:None if action=='lookup' else {'state':'completed'}) as command:
            self.assertEqual(self.pilot.read(self.request),{'state':'completed'})
            self.assertIs(command.call_args.kwargs['invoke'],invoke)
        self.client.run.assert_not_called()
        self.client.call.assert_not_called()

    def test_complete_local_cache_hit_skips_the_app_server_metadata_lease(self):
        cached={'state':'completed','reused':True,'checked_at':'2026-01-01T12:00:00Z'}
        with patch.object(self.pilot,'prepare'), patch.object(self.pilot,'_command',return_value=cached) as command:
            self.assertEqual(self.pilot.read(self.request),cached)
            self.assertEqual(command.call_args.args[0],'lookup')
        self.client.direct_tools.assert_not_called()

    def test_cancelled_read_never_requests_connector_access(self):
        cancelled=threading.Event();cancelled.set()
        with patch.object(self.pilot,'prepare'), self.assertRaises(PilotError):
            self.pilot.read(self.request,cancel_event=cancelled)
        self.client.direct_tools.assert_not_called()

    def test_owner_or_browser_source_change_invalidates_existing_pilot(self):
        for attribute in ('revision','owner_revision'):
            previous=getattr(self.catalog,attribute)
            setattr(self.catalog,attribute,'c'*64)
            with self.assertRaises(PilotError):
                self.pilot._ensure_bridge()
            setattr(self.catalog,attribute,previous)

    def test_freshness_revision_mismatch_stops_before_access(self):
        with patch.object(self.pilot,'prepare'), self.assertRaises(PilotError):
            self.pilot.read(self.request,reuse={'sourceRevision':'wrong'})
        self.client.direct_tools.assert_not_called()

    def test_uncertain_start_is_durable_private_and_never_resubmitted_after_restart(self):
        call=Mock(side_effect=TimeoutError('Synthetic transport failure'))
        with self.assertRaises(TimeoutError):
            self.pilot._invoke(call,self.message())
        self.assertEqual(self.journal.stat().st_mode & 0o777,0o600)
        saved=json.loads(self.journal.read_text())
        self.assertEqual(list(saved.values()),[{'state':'submission_uncertain'}])
        self.assertNotIn('ticket',self.journal.read_text())
        restarted=RouterBrowserPilot(client=self.client,thread_id='another-isolated-thread',catalog=self.catalog,
            deployment={'enabled':True},journal_path=self.journal,owner_route='zendesk')
        with self.assertRaises(PilotError):
            restarted._invoke(call,self.message())
        with self.assertRaises(PilotError):
            restarted._invoke(call,self.message(ticket=43))
        self.assertEqual(call.call_count,1)

    def test_precreated_second_adapter_cannot_race_an_existing_submission(self):
        other=RouterBrowserPilot(client=self.client,thread_id='fixture-two',catalog=self.catalog,
            deployment={'enabled':True},journal_path=self.journal,owner_route='zendesk')
        call=Mock(return_value={'interaction_id':'fixture-session'})
        self.pilot._invoke(call,self.message())
        with self.assertRaises(PilotError):
            other._invoke(call,self.message())
        self.assertEqual(call.call_count,1)

    def test_receipt_is_saved_without_browser_payload_or_customer_data(self):
        invoke=Mock(return_value={'content':[{'type':'text','text':'{"interaction_id":"fixture-session"}'}]})
        self.pilot._invoke(invoke,self.message())
        rows=list(json.loads(self.journal.read_text()).values())
        self.assertEqual(rows,[{'state':'receipt_returned','receipt':'fixture-session'}])
        self.assertNotIn('fixture-agent',self.journal.read_text())

    def test_changed_source_and_nonpilot_tools_never_reach_connector(self):
        invoke=Mock()
        with self.assertRaises(PilotError):
            self.pilot._invoke(invoke,{'tool':'update_agent'})
        self.catalog.revision='d'*64
        with self.assertRaises(PilotError):
            self.pilot._invoke(invoke,self.message())
        invoke.assert_not_called()

    def test_live_schema_drift_is_rejected_before_submission_or_journal_claim(self):
        invoke=Mock()
        invoke.live_schemas={('gumloop','start_agent'):{'inputSchema':{
            'required':['new_required_binding'],'properties':{'new_required_binding':{'type':'string'}}}}}
        with self.assertRaises(PilotError):
            self.pilot._invoke(invoke,self.message())
        self.assertFalse(self.journal.exists())
        invoke.assert_not_called()

    def test_permissive_journal_is_rejected(self):
        self.journal.parent.mkdir()
        self.journal.write_text('{}')
        self.journal.chmod(0o644)
        with self.assertRaises(PilotError):
            self.pilot._load_journal()

    def test_isolated_connection_does_not_change_default_client_configuration(self):
        default=app_server.AppServer('synthetic-codex','/synthetic/project')
        pilot=app_server.AppServer('synthetic-codex','/synthetic/project',
                    isolated_mcp_endpoints={'gumloop':'https://mcp.gumloop.com/gumloop/mcp'})
        self.assertEqual(default._isolated_mcp_endpoints,{})
        self.assertEqual(pilot._isolated_mcp_endpoints,{'gumloop':'https://mcp.gumloop.com/gumloop/mcp'})
        with self.assertRaises(ValueError):
            app_server.AppServer('synthetic-codex','/synthetic/project',isolated_mcp_endpoints={'other':'https://outside.example.test'})

    def test_inner_transport_disables_only_its_own_project_bridge(self):
        import subprocess
        for isolated in (False,True):
            client=app_server.AppServer('synthetic-codex','/synthetic/project',
                isolated_mcp_endpoints={'gumloop':'https://mcp.gumloop.com/gumloop/mcp'} if isolated else None)
            with patch.object(app_server,'config_revision',return_value='fixture'), \
                 patch.object(app_server.native_connection,'agent360_configured',return_value=False), \
                 patch.object(app_server.zendesk_operator,'worker_overrides',return_value=[]), \
                 patch.object(subprocess,'Popen',side_effect=RuntimeError('Fixture stops before process launch')) as launch:
                with self.assertRaises(RuntimeError):client.ensure_started()
                args=launch.call_args.args[0]
                self.assertEqual('mcp_servers.zendesk_gumloop.enabled=false' in args,isolated)

    def test_per_tool_deadlines_are_bounded_and_do_not_change_other_tools(self):
        settings={'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        client=app_server.AppServer('synthetic-codex','/synthetic/project')
        client._loaded.add('fixture')
        client._thread_details['fixture']={'approvalPolicy':'never','sandbox':{'type':'dangerFullAccess'}}
        def response(method, parameters, **kwargs):
            if method == 'mcpServerStatus/list':
                return {'data':[{'name':'gumloop','runtimeStatus':'connected',
                    'tools':{name:{} for server,name in TOOLS}}]}
            return {'content':[]}
        with patch.object(app_server,'permission_settings',return_value=settings), \
             patch.object(client,'ensure_started'), patch.object(client,'call',side_effect=response) as call:
            with client.direct_tools('fixture',TOOLS,tool_timeouts={('gumloop','start_agent'):45,('gumloop','get_session'):10}) as invoke:
                for name in ('start_agent','get_session','get_agent'):
                    invoke('gumloop',name,{})
            self.assertEqual([row.kwargs['timeout'] for row in call.call_args_list
                if row.args[0]=='mcpServer/tool/call'],[45,10,20])
        for invalid in ({('gumloop','start_agent'):61},{('gumloop','start_agent'):True},{('other','tool'):10}):
            with self.assertRaises(ValueError):
                with client.direct_tools('fixture',TOOLS,tool_timeouts=invalid):
                    self.fail('Invalid timeout reached a connector')

    def test_fresh_ephemeral_scope_is_registered_without_resuming_or_starting_a_model_turn(self):
        settings={'approvalPolicy':'never','approvalsReviewer':'user','sandbox':'danger-full-access'}
        client=app_server.AppServer('synthetic-codex','/synthetic/project')
        details={'thread':{'id':'fresh-fixture'},'approvalPolicy':'never','approvalsReviewer':'user',
                 'model':'opendoor/gpt-6.3-astra','sandbox':{'type':'dangerFullAccess'}}
        with patch.object(app_server,'permission_settings',return_value=settings), \
             patch.object(client,'ensure_started'), patch.object(client,'call',return_value=details) as call:
            thread=client.start_isolated_tools_thread('opendoor/gpt-6.3-astra')
            self.assertIn(thread,client._loaded)
            self.assertEqual(client._thread_details[thread]['model'],'opendoor/gpt-6.3-astra')
            self.assertEqual([row.args[0] for row in call.call_args_list],['thread/start'])
            self.assertTrue(call.call_args.args[1]['ephemeral'])
            self.assertFalse(call.call_args.args[1]['allowProviderModelFallback'])
        with patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'on-request'}), \
             patch.object(client,'ensure_started') as start:
            with self.assertRaises(app_server.RpcError):
                client.start_isolated_tools_thread('opendoor/gpt-6.3-astra')
            start.assert_not_called()


if __name__ == '__main__':
    unittest.main()
