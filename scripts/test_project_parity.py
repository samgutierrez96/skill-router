"""Check authoritative context and prevent local-parser drift in app requests."""
import json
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

    def test_unrecognized_dictation_defaults_to_xa_note(self):
        self.assertEqual(server.search("They asked where things stand. I refreshed it for them.")[0]["id"], "xa-notes")

    def test_complete_current_project_context(self):
        for skill_id in ("xa-notes", "xa-quick-slack"):
            item = next(x for x in server.load_registry() if x["id"] == skill_id)
            skill = server.read_skill(item)
            prompt = server.build_handoff(skill, "caller explanation", [])
            self.assertIn(Path(skill["source"]).read_text(), prompt)
            self.assertIn((server.workflow_workspace(skill_id) / "AGENTS.md").read_text(), prompt)
            self.assertNotIn("Strict fact-fidelity rules for XA notes:", prompt)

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
