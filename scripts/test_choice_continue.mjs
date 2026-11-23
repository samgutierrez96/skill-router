// Isolated one-click continuations: synthetic records and local APIs only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const call = {id:'choice-session',call_id:'choice-call',ready:true,needs_input:true};
const question = 'Which email should remain primary?\n\n- primary@example.invalid — Example Caller\n- alternate@example.invalid — Example Caller';
let mode = 'notes', supported = true, finish;
const calls = [], errors = [];
const pending = () => ({status:'partial',needs_input:true,input_question:question,result:question,
  ...(mode === 'notes' ? {route:'xa-notes',notes_chat:call}
    : mode === 'task' ? {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'choice-task'}
    : {route:'xa-quick-slack',workflow_id:'choice-escalation',workflow:{stage:'needs_input',question}})});
const files = new Set(['index.html','history-view.js','conversation-view.js','thread-rail.js','sidebar.js','sidebar.css',
  'theme.js','theme.css','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
  'ticket-note-submit.js','ticket-inbox-sync.js','automatic-corrections.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(payload);
      finish = () => res.end(JSON.stringify({...pending(),status:'finished',needs_input:false,
        input_question:'',workflow:undefined,result:'Synthetic completion. No live action performed.'}));
      return;
    }
    const data = path === '/api/runtime' ? {integration:'codex-project-runtime-v1',selected_chat_continuity:supported,zendesk_project_native:true}
      : path === '/api/chat-history' ? {preferences:{},ticket_history:[],runs:[{id:'saved-choice',state:'finished',
        route:pending().route,query:'Synthetic retained request',createdAt:10,updatedAt:20,data:pending()}]}
      : path === '/api/notes-chat' ? {notes_chat:call} : {tickets:[]};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const context = await browser.newContext();
  await context.route('**/*',route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const page = await context.newPage(); page.on('pageerror',error => errors.push(error.message));
  const open = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => requestRuns().has('saved-choice') && requestRuns.selectedChatAvailable !== undefined);
    await page.evaluate(() => showRequest('saved-choice'));
  };
  for (mode of ['notes','task','escalation']) {
    await open(); const before = calls.length;
    assert.equal(calls.length,before,'Opening a saved question performs no action');
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:1000});
      for (const theme of ['light','dark']) {
        await page.evaluate(theme => document.documentElement.dataset.theme = theme,theme);
        assert.equal(await page.locator('#workflow-continue').isVisible(),false,'Listed choices have no extra Submit step');
        assert.equal(await page.locator('#workflow-reply').isVisible(),false,'Text entry is optional');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
        if (process.env.CHOICE_SCREENSHOT && mode === 'notes' && width === 1440 && theme === 'light') {
          await page.locator('#workflow-panel').screenshot({path:process.env.CHOICE_SCREENSHOT});
        }
      }
    }
    await page.locator('#workflow-answer-details summary').click();
    await page.locator('#workflow-reply').fill('Custom retained clarification');
    await page.getByRole('button',{name:'primary@example.invalid — Example Caller',exact:true}).click();
    assert.equal(calls.length,before,'Existing typed text is never overwritten');
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Custom retained clarification');
    await page.locator('#workflow-reply').fill('');
    const choice = await page.getByRole('button',{name:'primary@example.invalid — Example Caller',exact:true}).elementHandle();
    await choice.click(); await page.waitForFunction(() => runInFlight);
    await choice.evaluate(button => button.click());
    assert.equal(calls.length,before+1,'One click starts exactly one request');
    assert.equal(calls.at(-1).query,'primary@example.invalid — Example Caller');
    assert.equal(calls.at(-1).chat_binding.request_id,'saved-choice');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'choice-task');
    else assert.equal(calls.at(-1).workflow_id,'choice-escalation');
    finish(); await page.waitForFunction(() => !runInFlight);
    await choice.evaluate(button => button.click());
    assert.equal(calls.length,before+1,'Completed choices cannot replay');
    await open();
    await page.evaluate(() => {
      const selected = [...requestRuns().values()].find(isCurrentRun);
      const q = 'Which email?\n- primary@example.invalid\n- alternate@example.invalid\n\nAre these the same person?\n- Yes\n- No';
      renderWorkflow({...selected.data,input_question:q,...(selected.data.workflow ? {workflow:{...selected.data.workflow,question:q}} : {})});
    });
    await page.getByRole('button',{name:'primary@example.invalid',exact:true}).click();
    assert.equal(calls.length,before+1,'Email alone never confirms identity');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/same person|Yes/);
    const last = await page.getByRole('button',{name:'No',exact:true}).elementHandle();
    await last.click(); await page.waitForFunction(() => runInFlight);
    await last.evaluate(button => button.click());
    assert.equal(calls.length,before+2,'Final independent answer continues without Submit');
    assert.equal(calls.at(-1).query,'Regarding “Which email?”: primary@example.invalid\nRegarding “Are these the same person?”: No');
    finish(); await page.waitForFunction(() => !runInFlight);
    supported = false; await open();
    await page.getByRole('button',{name:'primary@example.invalid — Example Caller',exact:true}).click();
    await page.waitForFunction(() => document.querySelector('#workflow-reply-status').textContent.includes('Reply not started.'));
    assert.match(await page.locator('#workflow-reply-status').textContent(),/service update is still unavailable/);
    assert.equal(calls.length,before+2,'Unsupported service never bypasses safe continuation guards');
    assert.equal(await page.locator('#workflow-reply').inputValue(),'primary@example.invalid — Example Caller');
    supported = true;
    await page.getByRole('button',{name:'alternate@example.invalid — Example Caller',exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    for (let attempt=0;calls.length<before+3 && attempt<100;attempt++) await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(calls.length,before+3,'The same open page rechecks a stale capability on a new explicit answer');
    assert.equal(calls.at(-1).query,'alternate@example.invalid — Example Caller');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'choice-task');
    else assert.equal(calls.at(-1).workflow_id,'choice-escalation');
    finish(); await page.waitForFunction(() => !runInFlight);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: one-click saved email choices and final independent decisions continue once in Notes, tasks and Escalations; custom text and caller binding survive; old-service blockers remain visible without a request.');
} finally {finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));}
