"""Synthetic connection health; no desktop calls or customer operations."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import native_connection


class NativeConnectionTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.pipe = Path(self.folder.name) / 'synthetic-channel'
        self.pipe.touch()
        config = patch.object(native_connection, 'CODEX_CONFIG_PATH', Path(self.folder.name) / 'config.toml')
        config.start()
        self.addCleanup(config.stop)
        self.environment = patch.dict(os.environ, {'BROWSER_USE_ACCESS_PIPE_PATH': str(self.pipe)})
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.failure = patch.object(native_connection, '_failure', None)
        self.failure.start()
        self.addCleanup(self.failure.stop)

    def failure_event(self, text, **changes):
        return {'type': 'item.completed', 'item': {
            'type': 'mcp_tool_call', 'server': 'cua_repl', 'tool': 'js',
            'status': 'failed', 'result': {'content': [{'type': 'text', 'text': text}]}, **changes}}

    def test_live_channel_does_not_claim_browser_ready(self):
        state = native_connection.status()
        self.assertEqual(state['state'], 'unverified')
        self.assertFalse(state['browser_verified'])
        self.assertNotIn(str(self.pipe), json.dumps(state))

    def test_absent_and_expired_channel_have_distinct_blockers(self):
        with patch.dict(os.environ, {'BROWSER_USE_ACCESS_PIPE_PATH': ''}):
            self.assertEqual(native_connection.status()['state'], 'unavailable')
        self.pipe.unlink()
        self.assertEqual(native_connection.status()['state'], 'expired')
        self.assertIn('background process', native_connection.status()['message'])

    def test_reenabled_agent360_clears_old_native_notice_without_claiming_readiness(self):
        native_connection.observe(self.failure_event('native pipe closed before response'))
        native_connection.CODEX_CONFIG_PATH.write_text('[mcp_servers.browser-mcp]\nenabled = true\ncommand = "synthetic"\n')
        state = native_connection.status()
        self.assertEqual(state['state'], 'agent360_configured')
        self.assertTrue(state['agent360_fallback'])
        self.assertFalse(state['browser_verified'])
        self.assertEqual(state['message'], '')
        self.assertNotIn('synthetic', json.dumps(state))

    def test_disabled_or_commented_agent360_does_not_hide_native_blocker(self):
        for text in ('[mcp_servers.browser-mcp]\nenabled = false\n',
                     '[mcp_servers.browser-mcp]\n# enabled = true\n',
                     '[other]\nenabled = true\n'):
            with self.subTest(text=text):
                native_connection.CODEX_CONFIG_PATH.write_text(text)
                self.assertFalse(native_connection.status()['agent360_fallback'])

    def test_work_settings_failure_is_not_a_refresh_instruction(self):
        native_connection.observe(self.failure_event('Local browser use is disabled in Work settings'))
        state = native_connection.status()
        self.assertEqual(state['state'], 'work_settings')
        self.assertIn('not a fix', state['message'])
        self.assertFalse(state['agent360_fallback'])
        self.assertNotIn(str(self.pipe), json.dumps(native_connection._failure))

    def test_assistant_prose_and_successful_app_calls_are_not_evidence(self):
        native_connection.observe({'type': 'item.completed', 'item': {
            'type': 'agent_message', 'text': 'Local browser use is disabled in Work settings'}})
        native_connection.observe(self.failure_event('Local browser use is disabled in Work settings', status='completed'))
        native_connection.observe(self.failure_event('Local browser use is disabled in Work settings', server='other'))
        self.assertEqual(native_connection.status()['state'], 'unverified')

    def test_disconnection_is_scoped_to_actual_inherited_context(self):
        native_connection.observe(self.failure_event('native pipe closed before response'))
        self.assertEqual(native_connection.status()['state'], 'disconnected')
        with patch.dict(os.environ, {'BROWSER_USE_ACCESS_EXECUTOR_ID': 'synthetic-new-context'}):
            self.assertEqual(native_connection.status()['state'], 'unverified')

    def test_unknown_payload_is_never_retained(self):
        native_connection.observe(self.failure_event('Synthetic private payload'))
        native_connection.observe(self.failure_event('Error', result={'content': 'malformed'}))
        self.assertIsNone(native_connection._failure)

    def test_browser_success_clears_old_failure_without_claiming_workflow_ready(self):
        native_connection.observe(self.failure_event('Local browser use is disabled in Work settings'))
        native_connection.observe(self.failure_event('', status='completed', arguments={'code': 'await cua.getApp("Synthetic");'}))
        self.assertEqual(native_connection.status()['state'], 'work_settings')
        native_connection.observe(self.failure_event('', status='completed', arguments={'code': 'await cua.listBrowsers();'}))
        self.assertEqual(native_connection.status()['state'], 'unverified')
        self.assertFalse(native_connection.status()['browser_verified'])

    def test_http_health_exposes_only_fixed_diagnostic_metadata(self):
        import threading
        from http.client import HTTPConnection
        import server
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            connection = HTTPConnection('127.0.0.1', httpd.server_port)
            connection.request('GET', '/api/runtime')
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            body = response.read().decode()
            self.assertEqual(json.loads(body)['native_browser_connection']['state'], 'unverified')
            self.assertNotIn(str(self.pipe), body)
            self.assertNotIn('EXECUTOR_ID', body)
            connection.close()
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == '__main__':
    unittest.main()
