// Synthetic saved-state/browser checks. No models, customer records or live writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';
const {chromium} = createRequire(import.meta.url)('playwright');
const note = '```\nProperty Address: N/A\n\nReason for Call: Synthetic access question.\n\nCustomer Concerns: Appointment access.\n\nSolution Offered: Explained appointment access timing.\n\nFollow Up Link: N/A\n```';
const blocker = 'Not posted. Customer-detail lookup failed, so the caller record could not be verified. Please provide the caller email or OpsHub customer-page link.';
const call = {id:'saved-session',call_id:'saved-call',ready:true,attention:true};
const original = {status:'partial',route:'xa-notes',result:note+'\n\n'+blocker,
  notes_chat:call,task_post_requested:true};
const runs = [{id:'blocked',route:'xa-notes',state:'finished',query:'Synthetic caller +1 202-555-0112; post it.',
  createdAt:Date.now(),updatedAt:Date.now(),data:original}];
const unchanged = JSON.stringify(original);
assert.equal(History.pendingOutcome(original).headline,'OpsHub note not posted (reported)');
assert.equal(History.status({run:runs[0]}),'Not posted (reported) · Reply needed');
assert.equal(History.status({run:{route:'xa-notes',data:{status:'finished',result:'Posting pending. Which email should remain primary?'}}}), 'Posting unconfirmed · Reply needed');
assert.equal(History.status({run:{route:'xa-notes',data:{status:'finished',result:'Which caller is this?'}}}), 'Reply needed');
assert.match(History.attentionReason({run:runs[0]}),/Customer-detail lookup failed/);
assert.equal(JSON.stringify(original),unchanged,'Presentation cannot rewrite saved receipts or source data');
const unknown = {...original,result:note+'\n\nPosting result unavailable.'};
assert.equal(History.pendingOutcome(unknown).headline,'OpsHub note posting not confirmed');
for (const quote of ['```\nPlease provide the caller email.\n```','> Please provide the caller email.',
  'Confirmed the appointment.','Reference: https://example.invalid/?which=customer']) {
  assert.equal(History.inputQuestion(quote),'');
}
const calls = [];
let complete;
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if (path==='/api/run') {
      calls.push(payload);
      complete=()=>res.end(JSON.stringify({status:'finished',route:'xa-notes',notes_chat:call,result:note,
        post_status:'posted',post_receipt:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'}}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'other-session',call_id:'other-call',ready:true}}
      :{tickets:[],zendesk_project_native:true})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('blocked'));
  await page.evaluate(()=>showRequest('blocked'));
  const alert=page.locator('[data-workflow-blocker]');
  assert.equal(await alert.isVisible(),true);
  assert.match(await alert.textContent(),/OpsHub note not posted \(reported\).*Customer-detail lookup failed/s);
  assert.equal(await page.locator('#output').evaluate(el=>el.firstElementChild.hasAttribute('data-workflow-blocker')),true);
  assert.equal(await page.locator('details.operator-context').getAttribute('open'),null,'Full response stays collapsed when the reply box is available');
  assert.equal(await page.locator('#workflow-panel').isVisible(),true);
  assert.equal(await page.locator('#notes-badge').textContent(),'Reply needed');
  assert.equal(await page.locator('#notes-preparation-status').isVisible(),false,'An unrelated ready session cannot hide a saved-call blocker');
  assert.equal(await page.locator('#workflow-buttons button').first().textContent(),'Answer question');
  assert.equal(calls.length,0,'Opening legacy history performs no action');
  await page.locator('#workflow-buttons button').first().click();
  assert.equal(calls.length,0,'Opening text entry performs no action');
  await page.locator('#workflow-reply').fill('caller@example.invalid');
  await page.locator('#workflow-continue').click();
  await page.waitForFunction(()=>runInFlight);
  assert.deepEqual(calls[0].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
  assert.equal(calls[0].query,'caller@example.invalid');
  await page.locator('#workflow-continue').evaluate(button=>button.click());
  assert.equal(calls.length,1,'Duplicate clicks cannot submit a second action');
  complete();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('[data-workflow-blocker]').count(),0,'Verified receipt clears the old blocker');
  const merge='Not posted. Merge needs identity confirmation. Which email should remain primary?\n\n- primary@example.invalid\n- alternate@example.invalid';
  const connectionFailure='Primary email selected: primary@example.invalid.\n\nThe required merge is blocked because the browser connection is disconnected (native pipe closed). No merge or note post occurred. Reconnect the browser.';
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'legacy-notes',task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'legacy-merge'},
    {route:'xa-quick-slack',workflow_id:'legacy-escalation',workflow:{stage:'needs_input',question:connectionFailure}},
  ]) {
    const before=calls.length;
    const data={status:'finished',needs_input:true,input_question:connectionFailure,result:connectionFailure,...extra};
    const saved=JSON.stringify(data);
    assert.equal(History.pendingOutcome(data).question,'');
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await alert.isVisible(),true,'The actual blocker stays visible');
    assert.match(await alert.textContent(),/native pipe closed/);
    assert.equal(await page.locator('#workflow-buttons button').filter({hasText:'Answer question'}).count(),0);
    assert.equal(await page.locator('#workflow-form').isVisible(),false,'A connection failure has no answer form');
    assert.equal(calls.length,before,'Opening a saved failure cannot resume or replay a customer action');
    assert.equal(JSON.stringify(data),saved,'Saved state and receipts remain unchanged');
  }
  const authText='Blocked: the OpsHub connector session has expired, so I could not verify the synthetic caller or property URL. Nothing was sent or posted.\n\nPlease refresh the OpsHub connector authentication.';
  for (const extra of [
    {route:'xa-notes',notes_chat:call},
    {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'blocked-task'},
    {route:'xa-quick-slack',workflow_id:'blocked-escalation',workflow:{stage:'prepared'}},
  ]) {
    const before=calls.length;
    const data={status:'finished',result:authText,...extra};
    assert.match(History.pendingOutcome(data).headline,/Blocked.*OpsHub connection expired/);
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await alert.isVisible(),true);
    assert.match(await alert.textContent(),/session has expired/);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    assert.equal(await page.locator('.plain-response-text').isVisible(),false,'Do not expand a duplicate blocker');
    if(extra.workflow_id) {
      assert.match(await page.locator('#workflow-heading').textContent(),/needs attention/i);
      assert.doesNotMatch(await page.locator('#workflow-panel').textContent(),/Escalation prepared|Post it/);
    }
    assert.equal(calls.length,before,'Restoring a blocked result never retries actions');
  }
  await page.evaluate(()=>displayRunResult({status:'finished',route:'xa-quick-slack',
    workflow_id:'blocked-choice',workflow:{stage:'prepared'},
    result:'Blocked: caller identity is missing.\n\nWhich profile belongs to the caller?\n\n- Alex Example\n- Separate customer'},1));
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex Example','Separate customer']);
  assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'retained-notes',task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'retained-merge'},
    {route:'xa-quick-slack',workflow_id:'saved-escalation',workflow:{stage:'uncertain'}},
  ]) {
    await page.evaluate(({note,merge,extra})=>displayRunResult({status:'partial',result:note+'\n\n'+merge,...extra},1),{note,merge,extra});
    assert.equal(await alert.isVisible(),true);
    assert.match(await alert.textContent(),/Merge needs identity confirmation/);
    assert.equal(await page.locator('#workflow-panel').isVisible(),true);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['primary@example.invalid','alternate@example.invalid']);
    assert.equal(calls.length,1,'Rendering choices never grants merge/post authorization');
  }
  // Single-decision follow-ups need the same deduplication as grouped prompts,
  // both with a note and as plain responses, across every continuation transport.
  const followUp = 'Primary account selected. Posting remains pending.\n\nFor the remaining profiles, which applies to each?\n- Same person\n- Different person\n- Shared number\n- I’m not sure';
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'single-decision'},
    {route:'xa-quick-slack',workflow_id:'single-escalation',workflow:{stage:'needs_input',question:followUp}},
  ]) {
    for (const withNote of [false,true]) {
      const data = {status:'partial',needs_input:true,input_question:followUp,
        result:(withNote ? note+'\n\n' : '')+followUp,...extra};
      await page.evaluate(data=>displayRunResult(data,1),data);
      const original = page.locator(withNote ? 'details.operator-context' : '.original-question-response');
      assert.equal(await original.getAttribute('open'),null,'Do not expand a duplicate prompt above the reply box');
      assert.equal(await original.locator('pre').isVisible(),false);
      assert.match(await alert.textContent(),/Primary account selected\. Posting remains pending/,'Keep the outcome and context visible');
      assert.doesNotMatch(await alert.textContent(),/which applies to each|Same person|Shared number/,'Only the reply box presents the decision');
      assert.equal(await page.locator('#workflow-panel').isVisible(),true);
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Same person','Different person','Shared number','I’m not sure']);
      if (withNote) assert.equal(await page.locator('.copy-card pre').textContent(),note.split('```')[1].trim(),'Copyable note stays unchanged');
      await original.locator('summary').click();
      assert.match(await original.locator('pre').textContent(),/which applies to each/,'Full original remains available on demand');
      assert.equal(calls.length,1,'Expanding context never continues the workflow');
    }
  }
  const imperative='Not posted. Please choose the primary email.\n\n- primary@example.invalid\n- alternate@example.invalid\n\nPlease confirm profile identity.\n\n- Same person\n- Separate customer';
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'retained-notes',task_post_requested:true},
    {route:'xa-quick-slack',workflow_id:'saved-escalation',workflow:{stage:'uncertain'}},
  ]) {
    await page.evaluate(({note,imperative,extra})=>displayRunResult({status:'partial',result:note+'\n\n'+imperative,...extra},1),{note,imperative,extra});
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[
      'primary@example.invalid','alternate@example.invalid','Same person','Separate customer']);
    await page.locator('#workflow-buttons button').first().click();
    assert.equal(calls.length,1,'Selecting a scoped answer must not submit or confirm identity');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/Same person|merge/);
  }
  // Conditional email lists must appear alongside identity on the first pass,
  // without turning an email choice into consent or starting external actions.
  const conditional = 'Two profiles appeared: Alex Example and A. Example. Are they the same person?\n\n- Yes—same person\n- No—not the same person\n- I’m not sure\n\nIf they are the same person, which primary email should be kept?\n\n- primary@example.invalid\n- alternate@example.invalid\n\nNothing sent or posted yet; the request remains pending.';
  for (const mode of ['notes','task','escalation']) {
    const extra = mode === 'notes' ? {route:'xa-notes',notes_chat:call,task_post_requested:true}
      : mode === 'task' ? {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'conditional-task'}
      : {route:'xa-quick-slack',workflow_id:'conditional-escalation',workflow:{stage:'needs_input',question:conditional}};
    const data = {status:'partial',needs_input:true,input_question:conditional,result:conditional,...extra};
    const before = calls.length;
    const render = () => page.evaluate(data=>{
      chooseWorkspace(data.route === 'xa-notes' ? 'xa-notes' : 'xa-quick-slack');
      displayRunResult(data,1);
    },data);
    await render();
    assert.equal(calls.length,before,'Rendering both groups is read-only');
    assert.equal(await page.locator('#workflow-buttons fieldset').count(),2,mode);
    assert.equal(await page.locator('#workflow-question').isVisible(),false,'Do not repeat the entire question above its groups');
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null,'Original response is available but starts collapsed');
    assert.equal(await alert.isVisible(),true,'Pending outcomes must stay visible');
    assert.match(await alert.textContent(),/Nothing sent or posted yet/,'Do not collapse the actual pending outcome');
    assert.match(await alert.textContent(),/Two profiles appeared/,'Keep the context for the decision visible');
    assert.doesNotMatch(await alert.textContent(),/which primary email should be kept|Yes—same person/,'Do not repeat the questions and choices in the blocker');
    const email = page.getByRole('button',{name:'primary@example.invalid',exact:true});
    await email.click();
    assert.equal(calls.length,before,'Choosing the email alone never submits');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/Yes—same person/);
    assert.equal(await page.getByRole('button',{name:'Yes—same person',exact:true}).getAttribute('aria-pressed'),'false');
    await page.getByRole('button',{name:'Yes—same person',exact:true}).click();
    const identity = page.getByRole('button',{name:'Yes—same person',exact:true});
    await identity.hover();
    await page.waitForFunction(()=>getComputedStyle([...document.querySelectorAll('.reply-decision button')]
      .find(button=>button.textContent === 'Yes—same person')).backgroundColor === 'rgb(0, 64, 230)');
    assert.match(await page.locator('.reply-decision-help').textContent(),/2 of 2 answered/);
    assert.equal(calls.length,before,'Two selections still require an explicit submit');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator('#workflow-panel').evaluate(panel=>panel.scrollWidth <= panel.clientWidth),true,'Choice groups fit narrow screens');
    await page.evaluate(()=>document.documentElement.dataset.theme = 'dark');
    await page.waitForFunction(()=>getComputedStyle([...document.querySelectorAll('.reply-decision button')]
      .find(button=>button.textContent === 'Yes—same person')).backgroundColor === 'rgb(0, 64, 230)');
    await page.evaluate(()=>document.documentElement.dataset.theme = 'light');
    if (mode === 'escalation' && process.env.CHOICE_PREVIEW_PATH) {
      await page.setViewportSize({width:950,height:1100});
      await page.screenshot({path:process.env.CHOICE_PREVIEW_PATH,fullPage:true});
    }
    const detached = await email.elementHandle();
    await page.getByRole('button',{name:'Submit answer',exact:true}).click();
    await page.waitForFunction(()=>runInFlight);
    await detached.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Duplicate clicks cannot submit again');
    assert.match(calls.at(-1).query,/Regarding “Are they the same person\?”: Yes—same person/);
    assert.match(calls.at(-1).query,/Regarding “If they are the same person, which primary email should be kept\?”: primary@example.invalid/);
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'conditional-task');
    else assert.equal(calls.at(-1).workflow_id,'conditional-escalation');
    complete();
    await page.waitForFunction(()=>!runInFlight);
    await render();
    const stale = await page.getByRole('button',{name:'primary@example.invalid',exact:true}).elementHandle();
    await render();
    await stale.evaluate(button=>button.click());
    assert.equal(await page.locator('#workflow-reply').inputValue(),'','Detached choices cannot answer a rerendered question');
    assert.equal(calls.length,before+1);
  await page.locator('#workflow-answer-details > summary').click();
  await page.locator('#workflow-reply').fill('Keep my typed clarification.');
    await page.getByRole('button',{name:'primary@example.invalid',exact:true}).click();
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Keep my typed clarification.');
  }
  const confirmation = 'Confirm I should merge, then verify contacts and post the note?';
  const warning = 'Admin warns this irreversible merge will keep primary@example.invalid and soft-delete the alternate login, blocking future sign-ins with it.';
  for (const mode of ['notes','task','escalation']) {
    const extra = mode === 'notes' ? {route:'xa-notes',notes_chat:call,task_post_requested:true}
      : mode === 'task' ? {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'confirmation-task'}
      : {route:'xa-quick-slack',workflow_id:'confirmation-escalation',workflow:{stage:'needs_input',question:confirmation}};
    const data = {status:'partial',needs_input:true,input_question:confirmation,
      result:warning+'\n\n'+confirmation,...extra};
    const render = () => page.evaluate(data=>{
      chooseWorkspace(data.route === 'xa-notes' ? 'xa-notes' : 'xa-quick-slack');
      displayRunResult(data,1);
    },data);
    for (const answer of ['Confirm','Do not proceed']) {
      const before = calls.length;
      await render();
      assert.equal(calls.length,before,'Restoring a warning or question cannot authorize actions');
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Confirm','Do not proceed']);
      assert.match(await alert.textContent(),/irreversible merge.*soft-delete.*blocking future sign-ins/s,'Keep the actual warning visible');
      assert.doesNotMatch(await alert.textContent(),/Confirm I should/,'Do not repeat the question above its controls');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
      const choice = await page.getByRole('button',{name:answer,exact:true}).elementHandle();
      await render();
      await choice.evaluate(button=>button.click());
      assert.equal(calls.length,before,'A detached confirmation cannot continue an old render');
      const activeChoice = await page.getByRole('button',{name:answer,exact:true}).elementHandle();
      await activeChoice.click();
      await page.waitForFunction(()=>runInFlight);
      await activeChoice.evaluate(button=>button.click());
      assert.equal(calls.length,before+1,'Confirmation submits exactly once');
      assert.equal(calls.at(-1).query,`Regarding “${confirmation}”: ${answer}.`,'Retain the exact proposal instead of inventing consent');
      if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
      else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'confirmation-task');
      else assert.equal(calls.at(-1).workflow_id,'confirmation-escalation');
      complete();await page.waitForFunction(()=>!runInFlight);
    }
  }
  await page.evaluate(data=>displayRunResult(data,1),unknown);
  assert.match(await alert.textContent(),/posting not confirmed/);
  assert.doesNotMatch(await alert.textContent(),/not posted \(reported\)/);
  await page.evaluate(()=>displayRunResult({status:'finished',route:'xa-notes',result:'Verified completion.',post_status:'posted',post_receipt:{note_id:'synthetic'}},1));
  assert.equal(await alert.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: visible unposted/unknown outcomes, imperative requests, legacy caller continuity, Notes/tasks/Merge/Escalations choices, receipt clearing and duplicate guards; no live actions.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
