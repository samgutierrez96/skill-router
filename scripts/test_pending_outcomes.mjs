// Synthetic saved-state/browser checks. No models, customer records or live writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import History from '../history-view.js';
const {chromium} = createRequire(import.meta.url)('playwright');
const registry=JSON.parse(await readFile(new URL('../registry.json',import.meta.url),'utf8'));
const mergeOwner=registry.skills.find(row=>row.id==='xa-admin-account-merge');
assert.ok(mergeOwner,'Use the registered account-merge source, not a Router rule copy');
const mergeSource=mergeOwner.source.replace(/^~(?=\/)/,homedir());
const mergeCases=JSON.parse(await readFile(join(dirname(mergeSource),'references/routine-contact-check-cases.json'),'utf8'));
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
assert.equal(History.status({run:{route:'xa-notes',data:{status:'finished',result:'Posting pending. Which email should remain primary?'}}}), 'Profile review · Reply needed');
assert.equal(History.status({run:{route:'xa-notes',data:{status:'finished',result:'Which caller is this?'}}}), 'Reply needed');
assert.match(History.attentionReason({run:runs[0]}),/Customer-detail lookup failed/);
assert.equal(JSON.stringify(original),unchanged,'Presentation cannot rewrite saved receipts or source data');
const unknown = {...original,result:note+'\n\nPosting result unavailable.'};
assert.equal(History.pendingOutcome(unknown).headline,'OpsHub note posting not confirmed');
for (const quote of ['```\nPlease provide the caller email.\n```','> Please provide the caller email.',
  'Confirmed the appointment.','Reference: https://example.invalid/?which=customer']) {
  assert.equal(History.inputQuestion(quote),'');
}
const changedRecord = 'The phone lookup still returns no match, so the note remains unposted. Please send the new account’s OpsHub customer-page link.';
for (const route of ['xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification']) {
  const pending = History.pendingOutcome({route,status:'partial',result:changedRecord});
  assert.equal(pending.reportedNotPosted,true);
  assert.match(pending.question,/Please send/);
  assert.equal(pending.headline,'OpsHub note not posted (reported)');
}
assert.equal(History.pendingOutcome({route:'xa-notes',status:'finished',result:changedRecord,
  post_receipt:{note_id:'synthetic-posted'},post_status:'posted'}),null,
  'A verified receipt always outranks historical not-posted prose');
// A concrete upstream blocker names that step instead of blaming the note.
const upstream = 'Admin merge succeeded. Cleanup is blocked: OpsHub\u2019s Save button remains disabled with no visible validation error.';
const upstreamPending = History.pendingOutcome({route:'xa-notes',status:'partial',result:upstream,task_post_requested:true});
assert.equal(upstreamPending.headline,'Action required \u00b7 Cleanup blocked');
assert.equal(upstreamPending.blockedOn,'Cleanup');
assert.match(History.status({run:{route:'xa-notes',state:'finished',data:{status:'partial',result:upstream,task_post_requested:true}}}),/^Cleanup blocked/);
// A sentence about the note itself keeps the note-state labels.
assert.equal(History.pendingOutcome({route:'xa-notes',status:'partial',task_post_requested:true,
  result:'The OpsHub note is blocked: no exact match was found.'}).headline,'OpsHub note posting not confirmed');
assert.equal(History.pendingOutcome({route:'xa-notes',status:'partial',task_post_requested:true,
  result:'NOT POSTED. Slack delivery is unconfirmed.'}).headline,'OpsHub note not posted (reported)');
// A verified receipt always outranks a reported upstream blocker.
assert.equal(History.pendingOutcome({route:'xa-notes',status:'finished',result:upstream,
  post_status:'posted',post_receipt:{note_id:'synthetic-posted'}}),null);

const heldMerge = {...original, notes_chat:{...call,call_id:'merge-call',id:'merge-session'},
  result:'Admin still couldn’t load the agent verification details for the merge. No profiles were changed. The note remains pending.'};
const heldRun = {...runs[0],id:'held-merge',data:heldMerge};
const beforeMerge = JSON.stringify(heldRun);
const focusStop = 'The Admin window took focus again. I stopped before submitting any changes.\n\nThe merge and note are still pending.';
const focusRetry = {...heldMerge,result:focusStop};
for (const route of ['xa-notes','xa-quick-slack','xa-admin-account-merge']) {
  assert.equal(History.pendingOutcome({...focusRetry,route}).headline,'Account merge blocked before submission · OpsHub note pending');
}
assert.equal(History.status({run:{...heldRun,data:focusRetry}}),'Account merge blocked · Note pending');
for (const override of [{result:'The Admin window took focus. The merge and note are still pending.'},
    {result:focusStop+' Merge submitted; result unverified.'},{result:'```\n'+focusStop},
    {merge_receipt:{status:'completed'}},{post_status:'unconfirmed'},{external_action_unconfirmed:true}]) {
  assert.ok(!History.pendingOutcome({...focusRetry,...override})?.mergeStopped);
}
for (const route of ['xa-notes','xa-quick-slack','xa-admin-account-merge']) {
  const hint = History.pendingOutcome({...heldMerge,route});
  assert.equal(hint.headline,'Account merge blocked before submission · OpsHub note pending');
  assert.equal(hint.question,'');
  assert.equal(hint.reportedNotPosted,false);
}
const heldRow = History.build([heldRun])[0];
assert.equal(heldRow.status,'Account merge blocked · Note pending');
assert.equal(History.filter([heldRow],'attention').length,1);
assert.equal(History.filter([heldRow],'merges').length,1);
assert.equal(heldRow.workflows.find(w=>w.category==='merges').confirmed,false);
assert.equal(heldRow.workflows.some(w=>w.category==='verifications'),false);
assert.equal(JSON.stringify(heldRun),beforeMerge);
assert.equal(History.pendingOutcome({...heldMerge,result:'Admin could not verify the agent status on the selected profile. No accounts were merged.'}).mergeStopped,true);
assert.equal(History.pendingOutcome({...heldMerge,result:'Account merge blocked before submission. Status unreadable.'}).mergeStopped,true);
const statusOnly = 'Account merge blocked before submission. The Agent Verification Status for the keeping profile remains unreadable.';
assert.deepEqual(History.mentionedWorkflows(statusOnly),['merges']);
assert.ok(History.mentionedWorkflows(statusOnly+' Separate agent verification requested.').includes('verifications'));
for (const override of [{result:'> '+heldMerge.result}, {post_receipt:{note_id:'synthetic'}},
    {result:heldMerge.result+' Merge submitted; result unverified.'}, {workflow:{stage:'uncertain'}},
    {result:heldMerge.result+' Posting outcome unknown.'}, {merge_receipt:{status:'completed'}},
    {recovery_required:true}, {post_status:'uncertain'}, {response_kind:'maintenance'}]) {
  assert.ok(!History.pendingOutcome({...heldMerge,...override})?.mergeStopped);
}
const calls = [];
let complete;
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if (path==='/api/run') {
      calls.push(payload);
      complete=(reply=null)=>res.end(JSON.stringify(reply || {status:'finished',route:'xa-notes',notes_chat:call,result:note,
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
  await page.evaluate(run=>{requestRuns().set(run.id,run);showRequest(run.id);},heldRun);
  assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Account merge blocked before submission · OpsHub note pending/);
  assert.equal(await page.locator('#notes-badge').textContent(),'Review account merge');
  assert.equal(calls.length,0,'Displaying a merge blocker never resumes the call');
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
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'changed-merge'},
    {route:'agent-verification',task_route:'agent-verification',task_workflow_id:'changed-verification'},
    {route:'xa-quick-slack',workflow_id:'changed-escalation',workflow:{stage:'uncertain'}},
  ]) {
    const before=calls.length;
    const data={status:'partial',result:changedRecord,needs_input:false,input_question:'',...extra};
    const saved=JSON.stringify(data);
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await page.locator('#workflow-panel').isVisible(),true,'A request to send a record link opens shared reply controls');
    assert.match(await page.locator('#workflow-question').textContent(),/Please send/);
    if (extra.route === 'agent-verification') {
      assert.equal(await page.locator('#workflow-buttons button').count(),0);
      assert.equal(await page.locator('#workflow-reply').isVisible(),true);
    } else assert.equal(await page.locator('#workflow-buttons button').first().textContent(),'Answer question');
    assert.match(await alert.textContent(),/not posted \(reported\)/);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    assert.equal(JSON.stringify(data),saved,'Restoring a stale blocker cannot rewrite its facts or receipts');
    assert.equal(calls.length,before,'Displaying recovery never retries a lookup or customer action');
  }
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
  const emailStatus='Alex Example’s profile and an unnamed phone-only profile match the caller’s number. Which email should be kept as primary? Posting is pending.\n- Alex Example — primary@example.invalid';
  // Free-text requests must not repeat in the blocker, even when the retained
  // question also contains the outcome in the same paragraph. Synthetic only.
  const linkPrompt='Please paste the submitted Showami ticket’s Slack permalink.';
  for (const text of [
    linkPrompt+' Contact cleanup and the OpsHub note remain pending.',
    'Not posted. Customer-detail lookup failed. '+linkPrompt,
    'Posting remains unconfirmed; nothing was retried.\n\n'+linkPrompt,
  ]) {
    for (const extra of [
      {route:'xa-notes',notes_chat:call,task_post_requested:true},
      {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'text-entry-notes',task_post_requested:true},
      {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'text-entry-task'},
      {route:'xa-quick-slack',workflow_id:'text-entry-escalation',workflow:{stage:'needs_input',question:text}},
    ]) {
      for (const withNote of [false,true]) {
        const data={status:'partial',needs_input:true,input_question:text,
          result:(withNote ? note+'\n\n' : '')+text,...extra};
        const saved=JSON.stringify(data), before=calls.length;
        await page.evaluate(data=>displayRunResult(data,1),data);
        assert.equal(await alert.isVisible(),true,'Keep the posting outcome visible');
        assert.doesNotMatch(await alert.textContent(),/Please paste/,'Text entry belongs only in the reply card');
        assert.match(await alert.textContent(),/remain pending|Not posted.*Customer-detail lookup failed|Posting remains unconfirmed/s,
          'Retain concrete blockers and distinguish non-posting from uncertainty');
        assert.match(await page.locator('#workflow-question').textContent(),/Please paste/);
        assert.equal(await page.locator(withNote ? 'details.operator-context' : '.original-question-response').getAttribute('open'),null);
        if (withNote) assert.equal(await page.locator('.copy-card pre').textContent(),note.split('```')[1].trim());
        assert.equal(JSON.stringify(data),saved,'Presentation cannot rewrite the saved question or receipts');
        assert.equal(calls.length,before,'Rendering a missing link cannot continue a customer workflow');
      }
    }
  }
  const cleanupQuestion='Which phone type is correct?\n\n- Mobile\n- Home';
  for(const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'cleanup-task'},
    {route:'xa-quick-slack',workflow_id:'cleanup-escalation',workflow:{stage:'needs_input',question:cleanupQuestion}},
  ]){
    const data={status:'partial',needs_input:true,input_question:cleanupQuestion,
      result:'OpsHub contact cleanup pending — no account merge needed.\n\n'+cleanupQuestion,...extra};
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.match(await page.locator('#workflow-heading').textContent(),/OpsHub contact cleanup/);
    assert.doesNotMatch(await page.locator('#workflow-heading').textContent(),/Account merge/);
    assert.equal(calls.length,1,'Opening cleanup questions must not execute cleanup or posting');
  }
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'email-status-task'},
    {route:'xa-quick-slack',workflow_id:'email-status-escalation',workflow:{stage:'needs_input',question:emailStatus}},
  ]) {
    for (const withNote of [false,true]) {
      await page.evaluate(data=>displayRunResult(data,1),{status:'partial',needs_input:true,input_question:emailStatus,
        result:(withNote ? note+'\n\n' : '')+emailStatus,...extra});
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex Example — primary@example.invalid']);
      assert.match(await alert.textContent(),/Posting is pending\./,'Keep actual status visible');
      assert.doesNotMatch(await alert.textContent(),/Which email|primary@example.invalid/,'Do not repeat the decision above its controls');
      assert.equal(await page.locator(withNote ? 'details.operator-context' : '.original-question-response').getAttribute('open'),null);
      if (withNote) assert.equal(await page.locator('.copy-card pre').textContent(),note.split('```')[1].trim());
      assert.equal(calls.length,1,'Presenting the email does not operate the live workflow');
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
    await email.hover();
    await page.waitForFunction(()=>getComputedStyle([...document.querySelectorAll('.reply-decision button')]
      .find(button=>button.textContent === 'primary@example.invalid')).backgroundColor === 'rgb(0, 64, 230)');
    assert.match(await page.locator('.reply-decision-help').textContent(),/1 of 2 answered/);
    assert.equal(calls.length,before,'Email selection must still wait for the independent identity answer');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator('#workflow-panel').evaluate(panel=>panel.scrollWidth <= panel.clientWidth),true,'Choice groups fit narrow screens');
    await page.evaluate(()=>document.documentElement.dataset.theme = 'dark');
    await page.waitForFunction(()=>getComputedStyle([...document.querySelectorAll('.reply-decision button')]
      .find(button=>button.textContent === 'primary@example.invalid')).backgroundColor === 'rgb(0, 64, 230)');
    await page.evaluate(()=>document.documentElement.dataset.theme = 'light');
    if (mode === 'escalation' && process.env.CHOICE_PREVIEW_PATH) {
      await page.setViewportSize({width:950,height:1100});
      await page.screenshot({path:process.env.CHOICE_PREVIEW_PATH,fullPage:true});
    }
    const detached = await email.elementHandle();
    await page.getByRole('button',{name:'Yes—same person',exact:true}).click();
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
  await page.setViewportSize({width:1440,height:1000});
  const bulleted = '- Was Alex the caller, using primary@example.invalid?\n- Is this number legitimately shared with Taylor, or incorrectly attached to their account?';
  const originalConflict = 'The current profile has a conflicting phone association. Before I continue:\n\n'
    + bulleted + '\n\nNothing new has been sent or posted.';
  for (const extra of [
    {route:'xa-notes',notes_chat:call,task_post_requested:true},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'bullet-task'},
    {route:'xa-quick-slack',workflow_id:'bullet-escalation',workflow:{stage:'uncertain'}},
  ]) {
    const before=calls.length;
    const data={status:'finished',result:originalConflict,...extra};
    const untouched=JSON.stringify(data);
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await page.locator('.reply-decision').count(),2,'Recover each bullet as a separate decision');
    assert.deepEqual(await page.locator('.reply-decision').first().locator('button').allTextContents(),['Yes','No']);
    assert.deepEqual(await page.locator('.reply-decision').last().locator('button').allTextContents(),
      ['this number legitimately shared with Taylor','incorrectly attached to their account']);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    assert.doesNotMatch(await alert.textContent(),/Was Alex|Is this number/,'Questions appear only in their reply controls');
    assert.equal(calls.length,before,'Viewing/recovering legacy questions is inert');
    assert.equal(JSON.stringify(data),untouched);
    await page.locator('.reply-decision').first().getByRole('button',{name:'Yes',exact:true}).click();
    assert.equal(calls.length,before,'Caller confirmation alone cannot confirm the phone relationship');
    const answer=await page.locator('#workflow-reply').inputValue();
    assert.match(answer,/Was Alex the caller/);
    assert.doesNotMatch(answer,/Taylor|incorrectly|merge/);
  }
  // Source-owned comparison facts remain visible in the blocker or review
  // cards. Customer URLs belong in labelled links, not a raw UUID text dump.
  // The original full response stays collapsed. These are presentation tests, not a model run or
  // evidence that a live merge/lookup completed.
  for (const scenario of mergeCases.presentation_cases) {
    for (const mode of ['notes','task','escalation']) {
      for (const withNote of [false,true]) {
        const extra=mode==='notes' ? {route:'xa-notes',notes_chat:call,task_post_requested:true}
          :mode==='task' ? {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'comparison-task'}
          :{route:'xa-quick-slack',workflow_id:'comparison-escalation',workflow:{stage:'needs_input',question:scenario.response}};
        const data={status:'partial',needs_input:true,input_question:scenario.response,
          result:(withNote?note+'\n\n':'')+scenario.response,...extra};
        const frozen=JSON.stringify(data),before=calls.length;
        if(scenario.id==='phone-assignment-separate-from-ownership' && !withNote) {
          // Continuation checks need a genuinely selected retained fixture, not
          // display-only injection over the previous scenario's request row.
          await page.evaluate(({data,mode})=>{
            const id='phone-ownership-'+mode;
            requestRuns().set(id,{id,route:data.route,state:'finished',query:'Synthetic retained profile review',
              createdAt:Date.now(),updatedAt:Date.now(),data,
              workflowId:data.task_workflow_id ? 'task:'+data.task_workflow_id : data.workflow_id || null,
              notesChatId:data.notes_chat?.id,notesCallId:data.notes_chat?.call_id});
            showRequest(id);
          },{data,mode});
        } else await page.evaluate(data=>displayRunResult(data,1),data);
        assert.equal(await alert.isVisible(),true,scenario.id+' '+mode);
        const visible=await alert.textContent();
        const presented=visible+'\n'+(await page.locator('.profile-snapshot').allTextContents()).join('\n')
          +'\n'+(await page.locator('.profile-snapshot a').evaluateAll(nodes=>nodes.map(node=>node.href))).join('\n');
        for (const fact of scenario.visible) assert.ok(presented.includes(fact.replace(/:$/,'')),'Visible comparison: '+fact);
        assert.match(visible,/Not posted/,'Keep the actual outcome visible');
        assert.doesNotMatch(visible,/Does this account belong|Which primary email|Which, if any/,'Do not repeat reply questions');
        assert.equal(await page.locator(withNote?'details.operator-context':'.original-question-response').getAttribute('open'),null);
        assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),scenario.options,
          'Profile facts/links are not answer choices');
        if(withNote) assert.equal(await page.locator('.copy-card pre').textContent(),note.split('```')[1].trim());
        if(scenario.decision_count===2) {
          assert.equal(await page.locator('#workflow-buttons fieldset').count(),2,'Identity and email remain independent decisions');
          await page.getByRole('button',{name:'relay@example.invalid',exact:true}).click();
          assert.equal(await page.getByRole('button',{name:'Yes—same person',exact:true}).getAttribute('aria-pressed'),'false');
          assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/Yes—same person/);
        }
        assert.equal(calls.length,before,'Rendering or selecting email cannot submit a merge/post');
        assert.equal(JSON.stringify(data),frozen,'Presentation preserves original targets, note and receipts');
        if(scenario.id==='phone-assignment-separate-from-ownership' && !withNote) {
          await page.getByRole('button',{name:scenario.options[0],exact:true}).click();
          await page.waitForFunction(()=>runInFlight);
          assert.equal(calls.length,before+1,'One complete explicit answer continues the retained workflow once');
          assert.ok(calls.at(-1).query.includes(scenario.options[0]),
            'Keep duplicate ownership and selected-caller merge intent together');
          if(mode==='notes') assert.deepEqual(calls.at(-1).notes_chat_context,
            {id:call.id,call_id:call.call_id,action:'follow_up'});
          else if(mode==='task') assert.equal(calls.at(-1).task_workflow_id,'comparison-task');
          else assert.equal(calls.at(-1).workflow_id,'comparison-escalation',JSON.stringify(calls.at(-1)));
          await page.locator('#workflow-continue').evaluate(button=>button.click());
          assert.equal(calls.length,before+1,'Duplicate clicks cannot replay the correction');
          complete();await page.waitForFunction(()=>!runInFlight);
        }
      }
    }
  }
  const beforeCheck=calls.length;
  const stale={status:'needs_input',route:'xa-quick-slack',workflow_id:'stale-profile',source_refresh_required:true,
    workflow:{stage:'blocked',message:'Guidance changed. Recheck the saved request here. This check will not send or post.'},
    result:'Guidance changed. Recheck the saved request here. This check will not send or post.'};
  await page.evaluate(data=>displayRunResult(data,1),stale);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Recheck saved request']);
  assert.doesNotMatch(await page.locator('#workflow-panel').textContent(),/After submitting|Post it|start a fresh/i);
  if (process.env.PROFILE_RECHECK_SCREENSHOTS) await page.screenshot({path:process.env.PROFILE_RECHECK_SCREENSHOTS+'/recheck.png'});
  await page.getByRole('button',{name:'Recheck saved request',exact:true}).click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,beforeCheck+1);
  assert.equal(calls.at(-1).workflow_id,'stale-profile');
  assert.equal(calls.at(-1).workflow_action,'recheck');
  assert.match(calls.at(-1).query,/without sending or posting/);
  const reread={status:'finished',route:'xa-quick-slack',workflow_id:'stale-profile',
    workflow:{stage:'needs_input',question:bulleted},result:originalConflict};
  complete(reread);await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('.reply-decision').count(),2,'A recheck finishes on actionable decisions');
  assert.equal(calls.length,beforeCheck+1,'Finishing a recheck cannot automatically continue the workflow');
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0);
  if (process.env.PROFILE_RECHECK_SCREENSHOTS) await page.screenshot({path:process.env.PROFILE_RECHECK_SCREENSHOTS+'/choices.png'});
  await page.locator('.reply-decision').first().getByRole('button',{name:'Yes',exact:true}).click();
  assert.equal(calls.length,beforeCheck+1);
  await page.locator('.reply-decision').last().getByRole('button',{name:'incorrectly attached to their account',exact:true}).click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,beforeCheck+2);
  assert.equal(calls.at(-1).workflow_id,'stale-profile');
  assert.equal(calls.at(-1).workflow_action,'reply');
  assert.match(calls.at(-1).query,/Regarding “Was Alex the caller/);
  assert.match(calls.at(-1).query,/Regarding “Is this number/);
  complete(reread);await page.waitForFunction(()=>!runInFlight);
  await page.evaluate(data=>displayRunResult(data,1),unknown);
  assert.match(await alert.textContent(),/posting not confirmed/);
  assert.doesNotMatch(await alert.textContent(),/not posted \(reported\)/);
  await page.evaluate(()=>displayRunResult({status:'finished',route:'xa-notes',result:'Verified completion.',post_status:'posted',post_receipt:{note_id:'synthetic'}},1));
  assert.equal(await alert.count(),0);
  const focusRun = {...heldRun,id:'background-stop',createdAt:Date.now(),updatedAt:Date.now(),
    data:{...focusRetry,result:'Account merge blocked before submission. Admin reported focus again before the search. No accounts were changed, and the OpsHub note remains pending.',
      tool_receipts:{truncated:false,calls:['browser_navigate','browser_execute_script','browser_fill','browser_close_tab'].map(tool=>({tool}))}}};
  runs.push(focusRun);
  const showFocus = row=>page.evaluate(row=>{
    requestRuns().delete('held-merge');
    requestRuns().set(row.id,row);showRequest(row.id);
  },row);
  const retry = page.locator('[data-continue-merge-note]');
  const previous = calls.length;
  for (const change of [{merge_receipt:{state:'verified'}},{task_post_requested:false},
      {tool_receipts:{truncated:false,calls:[{tool:'browser_navigate'},{tool:'browser_click'}]}},
      {needs_input:true},{external_action_unconfirmed:true},{source_refresh_required:true}]) {
    await showFocus({...focusRun,data:{...focusRun.data,...change}});
    assert.equal(await retry.count(),0);
  }
  await showFocus(focusRun);
  assert.equal(await retry.isVisible(),true);
  const duplicateStop = {...focusRun.data, result:'Admin opened the keeping profile, but the duplicate search did not return the confirmed second account.\n\n**Merge and note remain pending.** No customer records were changed.'};
  await showFocus({...focusRun,data:duplicateStop});
  assert.equal(await retry.isVisible(),true);
  assert.match(await alert.textContent(),/Account merge blocked before submission/);
  for (const other of [{post_status:'unconfirmed'},{external_action_unconfirmed:true},
    {result:duplicateStop.result+' Merge submitted; result unverified.'},
    {result:duplicateStop.result.replace('No customer records were changed.','')}]) {
    await showFocus({...focusRun,data:{...duplicateStop,...other}});
    assert.equal(await retry.count(),0);
  }
  focusRun.data = duplicateStop;
  await showFocus(focusRun);
  assert.equal(calls.length,previous);
  await page.evaluate(()=>{input.value='unsent';});
  await retry.click();
  assert.equal(await page.evaluate(()=>input.value),'unsent');
  await page.evaluate(()=>{input.value='';});
  focusRun.updatedAt++;
  await retry.click();
  await page.waitForFunction(()=>document.querySelector('[data-workflow-blocker]').textContent.includes('Nothing was started'));
  assert.equal(calls.length,previous);
  await showFocus(focusRun);
  await retry.evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,previous+1);
  assert.equal(calls.at(-1).query,'Continue merge and note');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'merge-session',call_id:'merge-call',action:'follow_up'});
  assert.deepEqual(calls.at(-1).chat_binding,{request_id:'background-stop',original_workflow_id:'notes:merge-call'});
  complete({...focusRun.data,notes_chat:focusRun.data.notes_chat,status:'finished',result:note,post_status:'posted',
    post_receipt:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'}});
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(await retry.count(),0);
  // A completed Admin phase can lead only to a contact preview, never a merge retry.
  const afterMerge = {...heldRun,id:'cleanup-hold',createdAt:Date.now(),updatedAt:Date.now(),
    data:{...heldMerge,notes_chat:{...call,id:'cleanup-session',call_id:'cleanup-call'},
      result:'**Merge succeeded.** The correct primary contacts remain.\n\nContact cleanup is blocked because OpsHub did not return all required verification details. The secondary contacts remain, and the note has not been posted.',
      tool_receipts:{truncated:false,calls:['browser_click','browser_execute_script','browser_close_tab',
        'opshub_execute_action','opshub_execute_action','opshub_execute_action','opshub_describe_action'].map(tool=>({
        tool,server:tool.startsWith('opshub_')?'opendoor-opshub':'browser-mcp',outcome:'completed',result_check:'no-reported-error'}))}}};
  const earlier = {...afterMerge,id:'cleanup-before',createdAt:1,updatedAt:2,data:{...focusRetry,notes_chat:afterMerge.data.notes_chat}};
  const activity = History.build([earlier,afterMerge])[0].workflows.find(w=>w.category==='merges');
  assert.equal(activity.status,'Succeeded (reported) · Cleanup pending');
  assert.equal(activity.confirmed,false);
  assert.equal(History.canCheckNoteStatus(afterMerge,[earlier,afterMerge]),false);
  assert.equal(History.canCheckNoteStatus(afterMerge,[{...earlier,data:{...earlier.data,result:note}},afterMerge]),true);
  runs.push(earlier,afterMerge);
  const beforeCleanup = calls.length;
  for (const override of [{external_action_unconfirmed:true},{post_status:'uncertain'},
    {tool_receipts:{...afterMerge.data.tool_receipts,truncated:true}},
    {tool_receipts:{truncated:false,calls:[...afterMerge.data.tool_receipts.calls,{tool:'opshub_execute_mutation'}]}},
    {task_post_requested:false},{needs_input:true},{post_receipt:{note_id:'prior'}}]) {
    await showFocus({...afterMerge,data:{...afterMerge.data,...override}});
    assert.equal(await retry.count(),0);
  }
  await showFocus(afterMerge);
  assert.equal(await retry.textContent(),'Preview contact cleanup');
  assert.equal(await page.locator('#notes-badge').textContent(),'Review contact cleanup');
  assert.equal(calls.length,beforeCleanup);
  await retry.evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,beforeCleanup+1);
  assert.equal(calls.at(-1).query,'Preview contact cleanup');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'cleanup-session',call_id:'cleanup-call',action:'follow_up'});
  assert.deepEqual(calls.at(-1).chat_binding,{request_id:'cleanup-hold',original_workflow_id:'notes:cleanup-call'});
  const prompt = 'Apply this exact contact cleanup to the selected profile?\n\n- Yes, apply this exact cleanup\n- No, leave the contacts unchanged';
  complete({route:'xa-notes',status:'finished',task_post_requested:true,notes_chat:afterMerge.data.notes_chat,
    result:'Admin merge verified. The note is pending contact cleanup.\n\nKeep alex@example.invalid. Remove other@example.invalid.\n\n'+prompt,
    needs_input:true,input_question:prompt});
  await page.waitForFunction(()=>!runInFlight);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Yes, apply this exact cleanup','No, leave the contacts unchanged']);
  assert.equal(calls.length,beforeCleanup+1,'A preview is never approval');
  assert.deepEqual(errors,[]);
  console.log(`PASS: visible unposted/unknown outcomes, imperative requests, legacy caller continuity, Notes/tasks/Merge/Escalations choices, ${mergeCases.presentation_cases.length*6} source-owned profile-comparison presentations, bound duplicate-ownership continuations, receipt clearing and duplicate guards; no live actions.`);
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
