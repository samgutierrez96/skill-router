// Synthetic saved-question display edits; never attach to a live browser.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const question = 'What first and last name should the merged profile use?';
const options = ['Alex .','Example Customer','Enter a different name (provide first and last name)'];
const call = {id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true,attention:true};
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
let savedRuns = [], complete;
const calls = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(payload);
      complete = () => res.end(JSON.stringify({status:'finished',route:'xa-notes',notes_chat:call,
        result:'Synthetic completion. No external action performed.'}));
      return;
    }
    const data = path === '/api/chat-history' ? {runs:savedRuns,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:call} : {tickets:[]};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
try {
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  for (const mode of ['notes','task','escalation']) {
    const data = {status:'partial',route:'xa-notes',notes_chat:call,task_post_requested:true,
      result:'Same-person confirmation retained. Posting remains pending.\n\n'+question,
      needs_input:true,input_question:question};
    if (mode !== 'notes') {
      delete data.notes_chat;
      Object.assign(data,mode === 'task'
        ? {route:'xa-admin-account-merge',task_workflow_id:'synthetic-task',task_route:'xa-admin-account-merge'}
        : {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}});
    }
    const row = {id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic original request',data,
      replyChoiceDisplay:{request_id:'saved-'+mode,updated_at:20,question,options}};
    const original = JSON.stringify(data), before = calls.length;
    savedRuns = [row];
    const open = async () => {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(id => requestRuns().has(id),row.id);
      await page.evaluate(id => showRequest(id),row.id);
    };
    await open();
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),options);
    assert.equal(calls.length,before,'Reloading and opening display choices never submits a turn');
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Posting remains pending/);
    assert.equal(await page.locator('#workflow-question').textContent(),question);
    assert.equal(await page.evaluate(id => JSON.stringify(requestRuns().get(id).data),row.id),original,
      'Rendering cannot edit the original response, facts, posting request or receipts');
    await page.getByRole('button',{name:options[2],exact:true}).click();
    await page.locator('#workflow-continue').click();
    assert.equal(calls.length,before,'Manual entry label is not a complete answer');
    await page.locator('input[name="reply-0-first"]').fill('Taylor');
    await page.locator('input[name="reply-0-last"]').fill('Example');
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,question+'\nFirst name: Taylor\nLast name: Example');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    complete(); await page.waitForFunction(() => !runInFlight);
    // Both raw displayed labels remain exact answers, not inferred first/last fields.
    for (const label of options.slice(0,2)) {
      await open(); const count = calls.length;
      await page.getByRole('button',{name:label,exact:true}).click();
      assert.equal(calls.length,count,'Structured answers wait for explicit submit');
      await page.locator('#workflow-continue').click();
      await page.waitForFunction(() => runInFlight);
      assert.equal(calls.length,count+1);
      assert.equal(calls.at(-1).query,question+'\n'+label);
      complete(); await page.waitForFunction(() => !runInFlight);
    }
    for (const invalid of [
      {request_id:'another-request'}, {updated_at:19}, {question:'A different question?'},
    ]) {
      savedRuns = [{...row,replyChoiceDisplay:{...row.replyChoiceDisplay,...invalid}}];
      const count = calls.length;
      await open();
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Answer question']);
      assert.equal(calls.length,count,'Stale display metadata never replaces a pending question');
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: display-only choices reopen in Notes, Merge and Escalations; original data and blockers survive; no auto-submit; manual entry and stale-request/version/question guards hold.');
} finally {
  complete?.(); await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
}
