"""Bridge tests use only temporary configuration and a synthetic stdio server."""
import asyncio
import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import merge_connector


class ConnectorTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory();self.addCleanup(folder.cleanup)
        root=Path(folder.name)
        launcher=root/'synthetic-launcher';launcher.write_text('#!'+sys.executable+'\n')
        self.config=root/'mcp.json';self.config.write_text(json.dumps({'mcpServers':{
            'zendesk':{'command':str(launcher),'args':[]}}}))
        environment=patch.dict(os.environ,{'SKILL_ROUTER_MCP_CONFIG':str(self.config)})
        environment.start();self.addCleanup(environment.stop)

    def test_only_guarded_tools_and_stdin_payload_no_credentials_in_arguments(self):
        args={'source_ticket_id':5123456,'target_ticket_id':5123457,'internal_note':'Synthetic note'}
        response={'connection_id':'a'*64,'result':{'status':'preview'}}
        with patch.object(merge_connector.subprocess,'run',return_value=SimpleNamespace(
                returncode=0,stdout=json.dumps(response))) as run:
            self.assertEqual(merge_connector.MergeConnector().call('merge_tickets',args),response)
            invocation=run.call_args
            self.assertNotIn('Synthetic note',str(invocation.args))
            self.assertEqual(json.loads(invocation.kwargs['input'])['arguments'],args)
            with self.assertRaises(merge_connector.ReviewUnavailable):
                merge_connector.MergeConnector().call('update_ticket',{})
            self.assertEqual(run.call_count,1)

    def test_failed_or_changed_connection_never_returns_a_success_or_raw_stderr(self):
        for result in [SimpleNamespace(returncode=1,stdout='private secret',stderr='private token'),
                SimpleNamespace(returncode=0,stdout='unreadable'),
                SimpleNamespace(returncode=0,stdout=json.dumps({'connection_id':'b'*64,'result':{'status':'completed'}}))]:
            with self.subTest(result=result),patch.object(merge_connector.subprocess,'run',return_value=result), \
                    self.assertRaises(merge_connector.ReviewUnavailable) as raised:
                merge_connector.MergeConnector().call('get_merge_status',{'operation_id':'c'*32},'a'*64)
            self.assertNotIn('private',str(raised.exception));self.assertNotIn('token',str(raised.exception))

    @unittest.skipUnless(importlib.util.find_spec('mcp'),'Run separately with the configured connector SDK interpreter')
    def test_real_sdk_protocol_against_synthetic_mcp_only(self):
        import zendesk_operator
        launch=(sys.executable,[str(ROOT/'scripts/fake_merge_mcp.py')],dict(os.environ),'a'*64,{'operator_id':42})
        request={'tool':'merge_tickets','arguments':{'source_ticket_id':5123456,'target_ticket_id':5123457,
            'internal_note':'Synthetic only','confirmed':False},'expected_connection':'a'*64}
        with patch.object(zendesk_operator,'connector_launch',return_value=launch):
            result=asyncio.run(merge_connector.child(request))
        self.assertEqual(result,{'connection_id':'a'*64,'operator_id':42,
            'result':{'status':'preview','synthetic':True,'confirmed':False}})
        with patch.object(zendesk_operator,'connector_launch',return_value=launch), \
                self.assertRaises(merge_connector.ReviewUnavailable):
            asyncio.run(merge_connector.child({**request,'expected_connection':'b'*64}))
        with patch.object(zendesk_operator,'connector_launch',return_value=launch):
            result=asyncio.run(merge_connector.child({**request,'arguments':{**request['arguments'],'review_requesters':True}}))
            self.assertEqual(result,{'bridge_error':'requester_review_unsupported'})

    def test_old_connector_schema_is_a_proven_pre_action_refusal(self):
        response=SimpleNamespace(returncode=0,stdout=json.dumps({'bridge_error':'requester_review_unsupported'}))
        with patch.object(merge_connector.subprocess,'run',return_value=response), \
                self.assertRaises(merge_connector.MergeCapabilityUnavailable):
            merge_connector.MergeConnector().call('merge_tickets',{'review_requesters':True})


if __name__=='__main__':unittest.main()
