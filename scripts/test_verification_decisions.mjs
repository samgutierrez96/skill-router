// Synthetic retained-workflow UI checks; no live browser session or customer writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const files = new Set(['index.html','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','theme.js','theme.css','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const calls = [];
let finish;
const question = 'Which outcome should be applied?\n\n- Allow + Verified\n- Deny\n- Leave unchanged';
const pending = {status:'needs_input',route:'agent-verification',task_route:'agent-verification',
  task_workflow_id:'synthetic-verification',workflow_label:'Agent verification',needs_input:true,
  input_question:question,result:'Review required: identifiers need operator review. No changes saved.\n\n'+question};
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(JSON.parse(raw));
      finish = () => res.end(JSON.stringify({...pending,status:'finished',needs_input:false,
        input_question:'',result:'Synthetic decision received; no live work performed.'}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path === '/api/notes-chat'
      ? {notes_chat:{id:'synthetic-notes',ready:true}}
      : path === '/api/chat-history' ? {runs:[],preferences:{},ticket_history:[]} : {tickets:[]})}));
    return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => notesChat.ready);
  for (const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.evaluate(data => displayRunResult(data,1),pending);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Allow + Verified','Deny','Leave unchanged']);
    assert.equal(await page.locator('#workflow-reply').isVisible(),false);
    assert.equal(await page.locator('#workflow-continue').isVisible(),false);
    const panel = await page.locator('#workflow-panel').boundingBox();
    assert.ok(panel.height < 230,`Decision panel stays compact: ${panel.height}`);
    if (viewport.width === 1440) await page.screenshot({path:'/tmp/skill-router-verification-decisions.png'});
    await page.locator('#workflow-answer-details summary').click();
    assert.equal(await page.locator('#workflow-reply').isVisible(),true);
  }
  for (const answer of ['Allow + Verified','Deny','Leave unchanged']) {
    await page.evaluate(data => displayRunResult(data,1),pending);
    const count = calls.length;
    const choice = page.getByRole('button',{name:answer,exact:true});
    const handle = await choice.elementHandle();
    await choice.click();
    await page.waitForFunction(() => runInFlight);
    await handle.evaluate(button => button.click());
    assert.equal(calls.length,count+1);
    assert.equal(calls.at(-1).query,answer);
    assert.equal(calls.at(-1).task_workflow_id,'synthetic-verification');
    finish(); await page.waitForFunction(() => !runInFlight);
  }
  await page.evaluate(data => {
    renderWorkflow(data);
    window.staleVerificationChoice = workflowButtons.firstElementChild;
    renderWorkflow({...data,task_workflow_id:'another-synthetic-workflow'});
    window.staleVerificationChoice.click();
  },pending);
  assert.equal(calls.length,3,'A stale choice cannot resume a previous customer');
  await page.evaluate(data => displayRunResult({...data,status:'finished',needs_input:false,
    input_question:'',result:'Blocked: selector input was not confirmed. No changes saved.'},1),pending);
  assert.equal(await page.locator('#workflow-reply').isVisible(),false);
  assert.equal(await page.locator('#workflow-buttons button').count(),0,'A blocker is not an invented outcome choice');
  await page.locator('#workflow-answer-details summary').click();
  assert.equal(await page.locator('#workflow-reply').isVisible(),true);
  assert.equal(calls.length,3,'Opening follow-up controls performs no action');
  assert.deepEqual(errors,[]);
  console.log('PASS: Compact Allow/Deny/Leave unchanged choices retain workflow identity, reject duplicate/stale actions, and keep optional text collapsed. Blockers remain non-operational.');
} finally {await browser.close();await new Promise(resolve => server.close(resolve));}
