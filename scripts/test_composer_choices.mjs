// Browser regression using synthetic choices and a delayed local response only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const question = 'Which email should remain primary for Example Caller?';
const result = `${question}\n\n- primary@example.invalid\n- alternate@example.invalid\n- third@example.invalid\n\nNothing sent yet.`;
const calls = [];
let complete;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    res.setHeader('Content-Type', 'application/json');
    if (path === '/api/run') {
      calls.push(payload);
      complete = () => res.end(JSON.stringify({status:'finished', route:'xa-quick-slack', result:'Synthetic completion', workflow_id:'synthetic-flow', workflow:{stage:'complete'}}));
      return;
    }
    const data = path === '/api/notes-chat' ? {notes_chat:{id:'synthetic-notes',ready:true}}
      : path === '/api/chat-history' ? {runs:[],preferences:{},ticket_history:[]}
      : {tickets:[],zendesk_project_native:true};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const files = {'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => notesChat.ready);
  await page.evaluate(({question,result}) => {
    chooseWorkspace('xa-quick-slack');
    displayRunResult({status:'partial',route:'xa-quick-slack',result,workflow_id:'synthetic-flow',workflow:{stage:'needs_input',question}},1);
  }, {question,result});
  assert.equal(await page.locator('#workflow-buttons button').count(),3);
  await page.getByRole('button',{name:'alternate@example.invalid',exact:true}).click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null,'Submission starts collapsed');
  await page.locator('#submitted-label').click();
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),'','Operator can click to expand during processing');
  const composer = page.locator('#query');
  assert.equal(await composer.isEnabled(),true);
  assert.equal(await page.locator('#submit').isDisabled(),true);
  await composer.click();
  await composer.fill('Draft answer prepared while waiting');
  await composer.press('Enter');
  assert.equal(calls.length,1);
  assert.equal(calls[0].query,'alternate@example.invalid');
  assert.equal(calls[0].workflow_id,'synthetic-flow');
  assert.equal(calls[0].workflow_action,'reply');
  complete();
  await page.waitForFunction(() => !runInFlight);
  assert.equal(await composer.inputValue(),'Draft answer prepared while waiting');
  assert.equal(await page.locator('#submit').isEnabled(),true);
  await page.evaluate(() => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true};
    const question = 'Not posted yet. This number matches Alex Example and Jordan Example, with duplicate Alex profiles. Which person called, and what primary email should I keep?';
    displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
      input_question:question,task_post_requested:true,result:question},1);
  });
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex Example','Jordan Example']);
  await page.getByRole('button',{name:'Jordan Example',exact:true}).click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,2);
  assert.equal(calls[1].query,'Jordan Example');
  assert.deepEqual(calls[1].notes_chat_context,{id:'synthetic-notes',call_id:'synthetic-call',action:'follow_up'});
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null);
  await page.evaluate(() => showRequest([...requestRuns().values()].find(run => run.state === 'running').id));
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null,'Reopening progress stays collapsed');
  complete();
  await page.waitForFunction(() => !runInFlight);
  const mergeQuestion = 'Primary email selected: alex@example.invalid.\n\nIs the Jordan Example profile (jordan@example.invalid) also Alex’s account? The names conflict, so nothing has been merged or posted.';
  await page.evaluate(question => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'synthetic-merge-call',ready:true,needs_input:true};
    displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
      input_question:question,task_post_requested:true,result:question},1);
  }, mergeQuestion);
  const mergeChoice = page.getByRole('button',{name:'Yes—merge using the primary email’s name',exact:true});
  assert.equal(await mergeChoice.count(),1);
  assert.equal(calls.length,2,'Rendering a confirmation must not submit a merge');
  assert.equal(await composer.isEnabled(),true,'Typed corrections remain available');
  // A detached choice from another caller must not resume the old merge.
  await page.evaluate(() => { notesChat = {...notesChat, call_id:'different-call'}; });
  await mergeChoice.click();
  assert.equal(calls.length,2);
  await page.evaluate(() => { notesChat = {...notesChat, call_id:'synthetic-merge-call'}; });
  const mergeChoiceHandle = await mergeChoice.elementHandle();
  await mergeChoice.click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,3);
  assert.match(calls[2].query,/these profiles belong to the same person/);
  assert.match(calls[2].query,/keeping alex@example\.invalid as the primary email/);
  assert.match(calls[2].query,/existing full name on that primary-email profile/);
  assert.doesNotMatch(calls[2].query,/Jordan/,'Do not use the conflicting profile name');
  assert.deepEqual(calls[2].notes_chat_context,{id:'synthetic-notes',call_id:'synthetic-merge-call',action:'follow_up'});
  await mergeChoiceHandle.evaluate(button => button.click());
  assert.equal(calls.length,3,'No double submission while running');
  complete();
  await page.waitForFunction(() => !runInFlight);
  for (const question of [
    mergeQuestion.replace('Primary email selected: alex@example.invalid.',''),
    mergeQuestion.replace('The names conflict','The contact details differ'),
    mergeQuestion.replace('Is the Jordan Example profile (jordan@example.invalid) also Alex’s account?', 'Which person called?'),
    `Primary email selected: alternate@example.invalid.\n${mergeQuestion}`,
  ]) {
    await page.evaluate(question => {
      renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question});
    },question);
    assert.equal(await page.getByRole('button',{name:'Yes—merge using the primary email’s name',exact:true}).count(),0,'Ambiguous or unrelated questions must not offer merge confirmation');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Email/name/primary-name merge choices retain caller identity and require a click; stale and duplicate confirmations are blocked; ambiguous prompts stay typed; composer drafts survive processing.');
} finally {complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));}
