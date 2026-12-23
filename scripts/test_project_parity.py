"""Check authoritative context and prevent local-parser drift in app requests."""
import json
import re
import sys
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from test_support import isolate_app_state


class ProjectParityTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_shared_lookup_owner_reaches_every_native_workflow_without_a_router_overlay(self):
        for route in server.source_catalog.ROUTES:
            source = server.resolve_source(next(row['source'] for row in server.load_registry() if row['id'] == route))
            with self.subTest(route=route), patch.dict('os.environ', {'SKILL_ROUTER_CODEX_TRANSPORT':'app-server'}), \
                    patch.object(server, 'run_project', return_value={'status':'finished','result':'Synthetic result'}) as run:
                server.run_owned_project('Exact operator continuation', server.workflow_workspace(route), source,
                    owner_route=route, project_native=True, retain_session=True, resume_thread='original-'+route)
                self.assertEqual(run.call_args.args[0], 'Exact operator continuation')
                self.assertEqual(run.call_args.kwargs['resume_thread'], 'original-'+route)
                self.assertEqual(run.call_args.kwargs['native_shared_sources'], tuple(server.lookup_runtime_sources()))
                self.assertNotIn('adapter_context', run.call_args.kwargs)

    def test_retained_merge_and_verification_adapters_share_the_same_lookup_owner(self):
        for route in server.taskflows.ROUTES:
            with self.subTest(route=route), patch.object(server, 'run_project', return_value={
                    'status':'finished','result':'Which synthetic record should be used?',
                    'thread_id':'original-'+route}) as run:
                response = server.execute_with_codex('unused wrapper', route,
                    query='Exact operator request',request_id='shared-'+route)
                self.assertIn('shared_sources',run.call_args.kwargs)
                self.assertEqual(run.call_args.kwargs['shared_sources'],tuple(server.lookup_runtime_sources()))
                self.assertNotIn('native_shared_sources',run.call_args.kwargs)
                workflow = response['task_workflow_id']
                server.execute_with_codex('unused wrapper', route,query='I created the account, try again',
                    request_id='shared-followup-'+route,task_workflow_id=workflow)
                self.assertEqual(run.call_args.args[0],'I created the account, try again')
                self.assertEqual(run.call_args.kwargs['resume_thread'],'original-'+route)

    def test_html_is_fresh_even_with_old_browser_validators(self):
        httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            conn = HTTPConnection("127.0.0.1", httpd.server_port)
            conn.request("GET", "/?v=20261026-ui2", headers={"If-Modified-Since": "Wed, 31 Dec 2098 23:59:59 GMT"})
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertIn("no-store", response.getheader("Cache-Control"))
            self.assertIn(b'id="submitted-request"', response.read())
            conn.close()
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_negated_post_is_not_authorization(self):
        for query in ("seller called. do not post", "don't post it", "Draft only; post wording included in call", "never post this"):
            self.assertFalse(server.is_explicit_xa_post(query))
        self.assertTrue(server.is_explicit_xa_post("seller called. post it"))

    def test_unretained_native_notes_wait_only_for_explicit_posts(self):
        for query, required in [('Synthetic seller call. Post it.',True),
                                ('Synthetic seller call. Draft only. Do not post.',False)]:
            with self.subTest(query=query), patch.object(server,'run_owned_project',
                    return_value={'status':'finished','result':'Synthetic draft'}) as native:
                server.execute_with_codex(query,'xa-notes',query=query)
                self.assertEqual(native.call_args.kwargs.get('ready_mcp'), 'opendoor-opshub' if required else None)
                self.assertEqual(native.call_args.kwargs.get('reasoning_effort'), 'low')

    def test_unrecognized_dictation_defaults_to_xa_note(self):
        self.assertEqual(server.search("They asked where things stand. I refreshed it for them.")[0]["id"], "xa-notes")

    def test_native_handoff_has_no_secondary_instruction_bundle(self):
        for skill_id in ('xa-notes', 'xa-quick-slack'):
            skill = server.read_skill(next(x for x in server.load_registry() if x['id'] == skill_id))
            self.assertEqual(server.build_handoff(skill, '  caller explanation\n', []), '  caller explanation\n')

    def test_filed_showami_lookup_metadata_reaches_the_registered_runtime(self):
        # The maintainer source used to carry the channel ID while the actual
        # attached runtime omitted it. Compare inventoried sources, not a new
        # Router-owned directory or live Slack lookup.
        sources = server.owning_source_catalog().snapshot('xa-quick-slack')
        source = server.resolve_source(next(row['source'] for row in server.load_registry()
                                            if row['id'] == 'xa-quick-slack'))
        runtime = sources[str(source)]['text']
        maintainer = next(item['text'] for item in sources.values()
                          if item.get('local_only') and '/skills/xa-quick-slack/SKILL.md' in item['relative'])
        channel_id = re.search(r"including Showami's\s+`([A-Z0-9]+)`", maintainer)[1]
        channel = re.search(r'^- `#ext-showami-opendoor-support`([^\n]*)', runtime, re.M)
        self.assertIsNotNone(channel)
        self.assertIn(channel_id, channel[1])
        directory = server.owning_source_catalog().escalation_destinations()
        choices = directory['destinations']
        self.assertEqual(choices.count('#ext-showami-opendoor-support'), 1)
        self.assertEqual(directory['channel_labels'][channel_id], '#ext-showami-opendoor-support')
        self.assertEqual(directory['ticket_forms']['#ext-showami-opendoor-support']['fields'],
                         ['Property Address', 'Request Details'])
        skill = server.read_skill(next(row for row in server.load_registry() if row['id'] == 'xa-quick-slack'))
        self.assertEqual(skill['hash'], server.hashlib.sha256(runtime.encode()).hexdigest()[:12])

    def test_saved_slack_draft_does_not_require_paste_block(self):
        note = "```\nProperty Address: N/A\n\nReason for Call: Agent called.\n\nCustomer Concerns: Needs help.\n\nSolution Offered: Escalated.\n\nFollow Up Link: N/A\n```"
        self.assertTrue(server.output_contract_ok("xa-quick-slack", note + "\n---\nDraft saved: draft_id=verified-id"))
        self.assertFalse(server.output_contract_ok("xa-notes", note.replace("Solution Offered:", "Resolution:")))

    def test_http_stream_sends_progress_before_model_finishes(self):
        httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        release = threading.Event()
        def model(*args, on_progress=None, **kwargs):
            on_progress({"label": "Codex started", "elapsed_ms": 12})
            release.wait(3)
            return {"status": "error", "message": "Test failure"}
        try:
            with patch.object(server, "execute_with_codex", side_effect=model):
                conn = HTTPConnection("127.0.0.1", httpd.server_port, timeout=2)
                conn.request("POST", "/api/run", json.dumps({"query": "seller called"}), {"Accept": "application/x-ndjson"})
                response = conn.getresponse()
                self.assertEqual(json.loads(response.readline())["type"], "progress")
                routed = json.loads(response.readline())
                self.assertEqual(routed["route"], "xa-notes")
                self.assertEqual(routed["workflow_label"], "XA post-call note")
                self.assertEqual(json.loads(response.readline())["label"], "Codex started")
                release.set()
                final = json.loads(response.readline())
                self.assertEqual(final["data"]["message"], "Test failure")
                conn.close()
        finally:
            release.set()
            httpd.shutdown()
            httpd.server_close()

    def test_http_record_context_is_bound_to_the_original_ticket_and_request(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        release = threading.Event()
        def draft(*args, **kwargs):
            progress = args[3]
            entry = {'type':'record_context','ticket_id':'5123457',
                'context_text':'OpsHub customer: [Alex Example](https://opshub.apps.opendoor.com/customers/synthetic-customer)'}
            progress(entry)  # A different ticket is never forwarded.
            progress({**entry,'ticket_id':'5123456','request_id':'untrusted-override'})
            release.wait(3)
            return {'status':'error','message':'Synthetic draft stopped'}
        try:
            with patch.object(server, 'execute_ticket_chat', side_effect=draft):
                conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=2)
                conn.request('POST', '/api/run', json.dumps({'query':'Draft for ticket 5123456',
                    'ticket_id':'5123456','workflow_route':'zendesk','request_id':'synthetic-preview-request'}),
                    {'Accept':'application/x-ndjson','Content-Type':'application/json'})
                response = conn.getresponse()
                entry = json.loads(response.readline())
                while entry['type'] == 'progress':
                    entry = json.loads(response.readline())
                self.assertEqual(entry['type'], 'record_context')
                self.assertEqual(entry['ticket_id'], '5123456')
                self.assertEqual(entry['request_id'], 'synthetic-preview-request')
                self.assertEqual(entry['route'], 'zendesk')
                self.assertFalse(release.is_set(), 'Context is forwarded before the draft finishes')
                release.set()
                self.assertEqual(json.loads(response.readline())['type'], 'result')
                conn.close()
        finally:
            release.set(); httpd.shutdown(); httpd.server_close()

    def test_http_uses_model_and_preserves_solution(self):
        note = "```\nProperty Address: N/A\n\nReason for Call: Seller called about their offer.\n\nCustomer Concerns: Offer expired.\n\nSolution Offered: Refreshed the offer.\n\nFollow Up Link: N/A\n```"
        httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            with patch.object(server, "local_xa_note", side_effect=AssertionError("Local parser bypassed skill")), patch.object(server, "execute_with_codex", return_value={"status": "finished", "result": note}) as model:
                conn = HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("POST", "/api/run", json.dumps({"query": "Seller called about their offer. It expired. I refreshed it."}), {"Content-Type": "application/json"})
                response = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(response["result"], note)
                self.assertEqual(model.call_count, 1)
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    unittest.main()
