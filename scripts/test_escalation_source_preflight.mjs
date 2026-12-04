// Isolated source-block display and real page submission handlers; no live app.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const legacy = {id:'legacy-source-error',route:'xa-quick-slack',query:'Synthetic escalation',state:'error',createdAt:10,updatedAt:20,
  data:{status:'error',message:'Conflicting active and canonical copies. Reconcile before saving: /synthetic/active/SKILL.md and /synthetic/canonical/SKILL.md'}};
const fresh = {id:'new-source-error',route:'xa-quick-slack',query:'Another synthetic escalation',state:'error',createdAt:30,updatedAt:40,
  data:{status:'error',route:'xa-quick-slack',response_kind:'source_preflight',request_started:false,turn_submitted:false,
    recovery_action:'source_check',message:'This attempt did not run. Earlier workflow outcomes are unchanged.',source_error:'Synthetic source conflict'}};
const retained = {id:'retained-source-error',route:'xa-quick-slack',workflowId:'retained-flow',query:'Continue original synthetic escalation',state:'error',createdAt:50,updatedAt:60,
  data:{...fresh.data,workflow_id:'retained-flow',source_error:'Canonical inventory hash is stale. Reconcile before saving: /synthetic/owner/SKILL.md'}};
const runs = [legacy,fresh,retained], savedHistory = JSON.stringify(runs), calls = [];
let hold = false, complete, retrySupported = true, recheckSupported = true;
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(payload);
      const finish = (blocked=false) => res.end(JSON.stringify(blocked
        ? {...fresh.data,...(payload.workflow_id ? {workflow_id:payload.workflow_id} : {}),history_updated_at:Date.now()}
        : {status:'partial',route:'xa-quick-slack',workflow_id:payload.workflow_id || 'synthetic-flow',history_updated_at:Date.now(),
          needs_input:true,input_question:'Which synthetic contact?',workflow:{stage:'needs_input',question:'Which synthetic contact?'},
          result:'Which synthetic contact?'}));
      if (hold) complete=finish; else finish(); return;
    }
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}}
      : {integration:'codex-project-runtime-v1',selected_chat_continuity:true,local_chat_completion:true,bound_workflow_resume:true,
        bound_source_preflight_retry:retrySupported,escalation_read_only_recheck:recheckSupported,tickets:[]};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => requestRuns().has('new-source-error') && requestRuns.selectedChatAvailable === true);
  assert.equal(await page.evaluate(() => sourcePreflightBlock({status:'error',response_kind:'maintenance',
    recovery_action:'source_save',message:'Conflicting active and canonical copies. Reconcile before saving: synthetic'},'xa-quick-slack')),
    false,'A reusable-source correction keeps its existing instruction-edit recovery');
  assert.equal(await page.evaluate(() => sourcePreflightBlock({status:'error',
    message:'Conflicting active and canonical copies. Reconcile before saving: synthetic'},'zendesk')),
    false,'Legacy exception wording cannot reclassify another workflow');
  for (const id of ['legacy-source-error','new-source-error']) {
    await page.evaluate(id => showRequest(id),id);
    assert.equal(await page.locator('[data-source-preflight]').count(),1);
    assert.equal(await page.locator('[data-source-preflight] details').getAttribute('open'),null,'Raw paths stay collapsed');
    assert.equal(await page.locator('#request-recovery').isVisible(),false,'No fake Verify outcome control');
    assert.equal(await page.locator('[data-source-retry]').isVisible(),true,'Saved errors have a usable checked retry');
    await page.locator('#query').fill('A different caller needs a different action.');
    await page.locator('#query').press('Enter');
    assert.equal(calls.length,0,'Opening or unrelated text never replays the request');
    assert.equal(await page.locator('#query').inputValue(),'A different caller needs a different action.','Blocked text is preserved');
  }
  await page.evaluate(() => showRequest('legacy-source-error'));
  retrySupported=false;
  await page.evaluate(() => {requestRuns.sourceRetryAvailable=false;});
  await page.locator('#query').fill('try again');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('service restart'));
  assert.equal(calls.length,0,'An old service cannot mistake the retry marker for a new caller');
  assert.equal(await page.locator('#query').inputValue(),'try again');
  retrySupported=true;hold=true;
  const staleButton=await page.locator('[data-source-retry]').elementHandle();
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,1,'Actual Enter starts exactly one checked retry');
  assert.deepEqual(calls[0].source_preflight_retry,{request_id:'legacy-source-error',updated_at:20});
  assert.deepEqual(calls[0].chat_binding,{request_id:'legacy-source-error',original_workflow_id:'request:legacy-source-error'});
  for (const key of ['workflow_id','notes_chat_context','new_chat','escalation_mode'])
    assert.equal(calls[0][key],undefined,`Retry cannot inherit ${key}`);
  assert.equal(await page.locator('#query').inputValue(),'','Only the submitted command is consumed');
  await staleButton.evaluate(button=>button.click());
  await page.locator('#query').press('Enter');
  assert.equal(calls.length,1,'Stale button/Enter cannot double-submit');
  complete(true);await page.waitForFunction(() => !runInFlight);
  const failedId=calls[0].request_id;
  assert.equal(await page.locator('[data-source-retry]').isVisible(),true,'An unresolved source check stays recoverable');
  await page.locator('#query').fill('try again');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,2);
  assert.equal(calls[1].source_preflight_retry.request_id,failedId,'Retry binds the newest failed version');
  complete();await page.waitForFunction(() => !runInFlight);
  await page.evaluate(() => showRequest('new-source-error'));
  await page.locator('#query').fill('Unrelated unsent wording to preserve');
  await page.locator('[data-source-retry]').click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,3,'The visible retry button uses the same checked path');
  assert.equal(calls[2].source_preflight_retry.request_id,'new-source-error');
  assert.equal(await page.locator('#query').inputValue(),'Unrelated unsent wording to preserve');
  complete();await page.waitForFunction(() => !runInFlight);
  await page.evaluate(() => showRequest('retained-source-error'));
  assert.equal(calls.length,3,'Opening a retained source error also does nothing');
  assert.equal(await page.locator('[data-source-recheck]').isVisible(),true,'A retained source error has a recovery action');
  assert.match(await page.locator('[data-source-preflight]').innerText(),/verification record was out of date/);
  assert.match(await page.locator('[data-source-preflight]').innerText(),/will not send Slack or post a note/);
  const staleRecheck=await page.locator('[data-source-recheck]').elementHandle();
  await page.evaluate(() => showRequest('new-source-error'));
  await staleRecheck.evaluate(button=>button.click());
  assert.equal(calls.length,3,'A detached recovery button cannot act in another selected chat');
  await page.evaluate(() => {
    showRequest('retained-source-error');
    activeWorkflow='unrelated-flow';
    escalationMode.value='send_and_post';
  });
  await page.locator('#query').fill('Unrelated unsent wording to preserve');
  recheckSupported=false;
  await page.evaluate(() => {requestRuns.sourceRecheckAvailable=false;});
  await page.locator('[data-source-recheck]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('updated local service'));
  assert.equal(calls.length,3,'A server without read-only recheck support receives no recovery request');
  assert.equal(await page.locator('#query').inputValue(),'Unrelated unsent wording to preserve');
  recheckSupported=true;
  const retainedButton=await page.locator('[data-source-recheck]').elementHandle();
  await page.locator('[data-source-recheck]').click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,4);
  await retainedButton.evaluate(button=>button.click());
  assert.equal(calls.length,4,'A repeated retained-recovery click never dispatches twice');
  assert.equal(calls[3].workflow_action,'recheck','The recovery is read-only, not a replay or generic reply');
  assert.equal(calls[3].query,'Recheck saved request without sending or posting.');
  assert.equal(await page.locator('#query').inputValue(),'Unrelated unsent wording to preserve');
  for (const field of ['source_preflight_retry','escalation_mode','notes_chat_context','new_chat'])
    assert.equal(calls[3][field],undefined,`Retained recovery cannot inherit ${field}`);
  complete(true);await page.waitForFunction(() => !runInFlight);
  assert.equal(await page.locator('[data-source-recheck]').isVisible(),true,'A still-blocked retained recheck stays recoverable');
  await page.locator('#query').fill('proceed');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,5,'Enter uses the same retained read-only recovery');
  assert.equal(calls[4].workflow_action,'recheck');
  assert.equal(calls[4].workflow_id,'retained-flow');
  assert.equal(calls[4].source_preflight_retry,undefined,'An existing session is never retried as an unstarted request');
  complete();
  await page.waitForFunction(() => !runInFlight && activeWorkflow === 'retained-flow');
  assert.equal(calls[3].workflow_id,'retained-flow','Explicit continuation never starts the old case again');
  assert.equal(calls[3].chat_binding.original_workflow_id,'workflow:retained-flow');
  assert.equal(calls[3].new_chat,undefined);
  assert.equal(calls[3].notes_chat_context,undefined);
  await page.evaluate(() => showRequest('retained-source-error'));
  await page.locator('#query').fill('continue');
  await page.locator('#submit').click();
  assert.equal(calls.length,5,'An older source failure cannot recheck over newer saved work');
  assert.match(await page.locator('#status').innerText(),/latest saved escalation/);
  hold=false;
  await page.locator('#new-request').click();
  await page.evaluate(() => {
    workflowMode.value = 'xa-quick-slack'; syncXaTools();
    notesChat = {id:'unrelated-session',call_id:'unrelated-call',ready:true}; notesAction='new_call';
  });
  await page.locator('#query').fill('+1 202-555-0142, 123 Example St. Seller called; escalate to Example Advisor.');
  await page.locator('#submit').click();
  await page.waitForFunction(() => !runInFlight && activeWorkflow === 'synthetic-flow');
  assert.equal(calls.length,6);
  assert.equal(calls[5].new_chat,true,'Explicit New chat stays an explicit boundary');
  for (const field of ['notes_chat_enabled','notes_chat_context','chat_binding','workflow_id'])
    assert.equal(calls[5][field],undefined,`New escalation must not inherit ${field}`);
  await page.locator('#query').fill('Use the verified contact.');
  await page.locator('#submit').click();
  await page.waitForFunction(() => !runInFlight && requestRuns().size === 10);
  assert.equal(calls.length,7);
  assert.equal(calls[6].workflow_id,'synthetic-flow','First reply stays in the just-created escalation');
  assert.equal(calls[6].chat_binding.original_workflow_id,'workflow:synthetic-flow');
  for (const field of ['notes_chat_enabled','notes_chat_context','new_chat'])
    assert.equal(calls[6][field],undefined,`Escalation reply must not inherit ${field}`);
  assert.deepEqual(errors,[]);
  assert.equal(JSON.stringify(runs),savedHistory,'Fixture history is not repaired or rewritten');
  console.log('PASS: actual Enter/button retry and retained read-only source recovery, original-version binding, service freshness, unresolved-source recovery, stale/double-click guards, preserved drafts and isolated Notes state.');
} finally {
  await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));
}
