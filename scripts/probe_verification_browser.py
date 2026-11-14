#!/usr/bin/env python3
"""Opt-in synthetic Agent 360 test in an isolated Router app-server worker.

Opens ONLY a loopback fixture, never a saved workflow/customer. No extension
configuration, credentials or operator-window focus changes are permitted.
Normal tests do not invoke this file. No transcript is written by this harness.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import shutil
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_server
import native_connection
import run_metrics


def main():
    if not native_connection.agent360_configured():
        print('BLOCKED: Agent 360 is not configured. No browser test started.')
        return 2
    nonce = secrets.token_hex(16)
    counts = {'submit':0, 'frame':0}
    focus = []
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path == '/' + nonce:
                body = '''<!doctype html><title>Synthetic verification browser test</title>
<main><h1>Synthetic controls — no customer data</h1><input id="query" aria-label="Synthetic customer">
<ul id="options"></ul><p id="selected"></p><button id="open">Open synthetic closure</button>
<div role="dialog" hidden><label><input type="radio" value="yes">Yes</label>
<textarea id="reason" aria-label="Synthetic reason"></textarea><button id="submit">Save synthetic case</button></div>
<p id="status">Open</p><iframe title="Synthetic nested form" src="/NONCE/frame"></iframe></main>
<script>
document.querySelector('#query').oninput=()=>{document.querySelector('#options').innerHTML='<li role="option">agent@example.invalid</li>';
document.querySelector('li').onclick=()=>{document.querySelector('#selected').textContent='agent@example.invalid';document.querySelector('#options').innerHTML='';};};
document.querySelector('#open').onclick=()=>{document.querySelector('[role=dialog]').hidden=false;};
document.querySelector('#submit').onclick=async()=>{
if(document.querySelector('#selected').textContent!=='agent@example.invalid'||!document.querySelector('input[type=radio]').checked||document.querySelector('#reason').value!=='Synthetic verified')return;
document.querySelector('#submit').disabled=true;
await fetch('/NONCE/submit',{method:'POST',body:JSON.stringify({focused:document.hasFocus()})});
document.querySelector('[role=dialog]').hidden=true;document.querySelector('#status').textContent='Synthetic case closed';};
</script>'''.replace('NONCE', nonce)
            elif self.path == '/' + nonce + '/frame':
                body = '''<!doctype html><title>Synthetic frame</title><input id="license" aria-label="Synthetic license"><button id="search">Search synthetic license</button><p id="result">Ready</p>
<script>document.querySelector('#search').onclick=async()=>{if(document.querySelector('#license').value!=='SYNTHETIC')return;document.querySelector('#search').disabled=true;await fetch('/NONCE/frame',{method:'POST',body:JSON.stringify({focused:document.hasFocus()})});document.querySelector('#result').textContent='Synthetic frame verified';};</script>'''.replace('NONCE', nonce)
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(body.encode())

        def do_POST(self):
            key = 'submit' if self.path == '/' + nonce + '/submit' else 'frame' if self.path == '/' + nonce + '/frame' else None
            if key is None:
                self.send_error(404)
                return
            data = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', '0')), 1000)))
            counts[key] += 1
            focus.append(data.get('focused'))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{}')

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    home = Path.home() / '.codex/skills'
    controls = home / 'agent-verification/scripts/controls.js'
    guard = home / 'browser-navigation/scripts/agent360_guard.js'
    prompt = f'''Run ONLY this authorized synthetic browser transport test. This is NOT a customer verification. Do not invoke the live verification workflow, open customer apps/records, resume saved work, change browser configuration, inspect credentials or take foreground focus.
Use configured Agent 360 through this isolated Router app-server worker. Check its connection metadata. Open http://127.0.0.1:{server.server_port}/{nonce} in a NEW SEPARATE UNFOCUSED window, not the operator's window: documented navigation new_tab=true, eget_vindue=true, fokuser=false, if supported. If the documented tools cannot do this, stop with that blocker. No browser_switch_tab/bring_to_front. Keep the operator's window in front.
Read the trusted local helpers {controls} and {guard} once in the first setup call, and reuse them. Discover only exact needed tool declarations, not the full catalog. Use the controls builder for already observed UI and the guard for fresh read-only postconditions. Any failed action is followed only by a read to establish the outcome; no automatic retries or writes after an unresolved outcome.
On this loopback fixture only: fill #query with agent@example.invalid, inspect and click that exact visible option, open Open synthetic closure, inspect the dialog, select Yes and fill #reason with Synthetic verified, then submit Save synthetic case exactly once. Verify Synthetic case closed. The fixture requires those actual UI events and records one local synthetic save. Batch deterministic already-observed controls between these decisions.
Also inspect the synthetic iframe with documented bound frame tools, fill #license with SYNTHETIC and click Search synthetic license exactly once, then verify Synthetic frame verified. Do not treat blank top-level content as an empty frame. Close ONLY the test-created tab/window, without listing or touching unrelated tabs. Return a concise synthetic test result, not claims about live Alfred/OpsHub reliability. Stop immediately at a real background capability blocker. All fixture identifiers are synthetic.'''
    started = time.monotonic()
    client = app_server.AppServer(shutil.which('codex'), controls.parent)
    try:
        result = client.run(prompt, timeout=150, retain_session=False)
        success = counts == {'submit':1, 'frame':1} and focus == [False, False]
        elapsed = round((time.monotonic()-started)*1000)
        # Full synthetic workflow time, NOT browser-block latency or a customer
        # run. Keep that scope distinct in the existing metadata-only logger.
        run_metrics.record({'execution_mode':'codex-app-server',
            'route':'agent-verification-synthetic-probe',
            'status':'synthetic_passed' if success else 'synthetic_blocked',
            'runtime_details':result.get('runtime_details',{}),
            'timing':{'workflow_ms':elapsed}})
        # Source-of-truth acceptance is the local fixture, not model prose.
        print(json.dumps({'synthetic_only':True, 'accepted':success,
            'fixture_counts':counts, 'background_focus_observations':focus,
            'elapsed_ms':elapsed,
            'runtime_status':result.get('status', 'finished'),
            'scope':'Router worker + loopback controls only; not live customer-app acceptance'}))
        if not success:
            # Fixed failure category only; full browser/customer payloads stay out.
            print('BLOCKED: synthetic background controls were not fully verified. Do not claim browser reliability or replay customer work.')
        return 0 if success else 2
    finally:
        client.close()
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    raise SystemExit(main())
