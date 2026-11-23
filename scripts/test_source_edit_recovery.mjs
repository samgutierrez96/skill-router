// Synthetic browser requests only. No model, source edits or customer actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../',import.meta.url);
const query = 'For future notice I took "Can we confirm the next step?" part off, let the people in the thread decide that.';
const calls = [];
const now = Date.now();
const runs = [
  {id:'original',route:'xa-quick-slack',workflowId:'completed-flow',query:'Synthetic escalation',state:'finished',createdAt:now-3000,updatedAt:now-2000,
    data:{status:'finished',route:'xa-quick-slack',workflow_id:'completed-flow',workflow:{stage:'complete'},result:'Synthetic original output'}},
  {id:'old-edit',route:'xa-quick-slack',workflowId:'completed-flow',query,state:'error',createdAt:now-1000,updatedAt:now,
    data:{status:'error',route:'xa-quick-slack',response_kind:'maintenance',recovery_action:'source_save',
      message:'This workflow already has a confirmed OpsHub note. No duplicate was posted.'}},
];
let complete;
let disconnect = false;
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    if (path === '/api/run') {
      calls.push(payload);
      if (disconnect) {
        res.setHeader('Content-Type','application/x-ndjson');
        res.end(JSON.stringify({type:'progress',route:'xa-quick-slack',request_kind:'source_save',label:'Checking source'})+'\n');
        return;
      }
      complete = () => {if (res.writableEnded) return; res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',route:'xa-quick-slack',
        response_kind:'maintenance',review_anchor_id:'original',review_conversation_key:'workflow:completed-flow',
        result:'Synthetic owning source checked.',correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/SKILL.md']}}));};
      return;
    }
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'synthetic-notes',ready:true}}
      : path === '/api/runtime' ? {zendesk_project_native:true,source_edit_recovery:true}
      : {tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const files = {'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.SKILL_ROUTER_TEST_CHROME ? {executablePath:process.env.SKILL_ROUTER_TEST_CHROME} : {})});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => requestRuns().has('original'));
  await page.evaluate(() => showRequest('original'));
  await page.locator('#query').fill(query);
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,1);
  assert.equal(calls[0].query,query);
  assert.equal(calls[0].workflow_id,'completed-flow');
  assert.equal(calls[0].workflow_action,'reply');
  complete();
  await page.waitForFunction(() => !runInFlight);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.equal(await page.getByRole('button',{name:'Verify outcome',exact:true}).isVisible(),false);
  // Reload the real saved-history path. Opening a failed edit submits nothing.
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('old-edit'));
  await page.evaluate(() => showRequest('old-edit'));
  assert.equal(calls.length,1);
  const retry = page.getByRole('button',{name:'Retry instruction edit',exact:true});
  assert.equal(await retry.isVisible(),true);
  assert.match(await page.locator('#recovery-message').innerText(),/will not send Slack/);
  const handle = await retry.elementHandle();
  await page.locator('#query').fill('proceed');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => runInFlight);
  await handle.evaluate(button => button.click());
  assert.equal(calls.length,2,'An explicit edit retry submits only once');
  assert.equal(calls[1].query,query);
  assert.equal(calls[1].review_context_id,'old-edit');
  assert.equal(await page.locator('#query').inputValue(),'','The one-word repair command is consumed once');
  for (const field of ['workflow_id','workflow_action','task_workflow_id','escalation_mode','notes_chat_context']) {
    assert.equal(calls[1][field],undefined,`${field} must not enter source recovery`);
  }
  complete();
  await page.waitForFunction(() => !runInFlight);
  assert.equal(await page.locator('#request-recovery').isVisible(),false);
  // A lost source-save stream also retains source recovery, not action recovery.
  disconnect = true;
  await page.evaluate(() => showRequest('original'));
  await page.locator('#query').fill(query);
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => !runInFlight && document.querySelector('#retry-request').textContent === 'Retry instruction edit');
  assert.equal(calls.length,3);
  assert.equal(await retry.isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: composer instruction edits, saved-history recovery, exact edit/context, one explicit retry, isolated action fields and disconnected source streams.');
} finally {
  complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));
}
