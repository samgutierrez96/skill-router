// Synthetic retained-workflow UI checks; no live browser session or customer writes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const files = new Set(['index.html','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','theme.js','theme.css','ticket-review.js','ticket-review.css',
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
    // Classic scrollbars reserve horizontal space; wrapped choices need one
    // extra 36px target plus their existing 8px row gap, not a taller app fix.
    const choiceRows = await page.locator('#workflow-buttons button').evaluateAll(buttons =>
      new Set(buttons.map(button => Math.round(button.getBoundingClientRect().top))).size);
    // The shared review now includes its outcome in the same card. Keep that
    // complete card below half the viewport, with every choice fully reachable.
    const compactBudget = viewport.height / 2;
    assert.ok(panel.height < compactBudget,`Decision panel stays compact for ${choiceRows} choice rows: ${panel.height}`);
    assert.equal(await page.locator('#workflow-buttons button').evaluateAll(buttons => {
      const panel=document.querySelector('#workflow-panel').getBoundingClientRect();
      return buttons.every(button => {const box=button.getBoundingClientRect();
        return box.height>=34 && box.top>=panel.top && box.bottom<=panel.bottom;});
    }),true,'Every wrapped choice retains its full target inside the compact panel');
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
  assert.equal(await page.locator('#workflow-panel').isVisible(),false,'A blocker without a question uses the main retained composer, not a fake answer form');
  assert.match(await page.locator('[data-workflow-blocker]').textContent(),/selector input was not confirmed/);
  assert.equal(calls.length,3,'Displaying a blocker performs no action');
  const inline = 'Choose: Allow + Verified, Deny (provide reason), or Leave unchanged.';
  const note = '```\nProperty Address: N/A\n\nReason for Call: Synthetic review.\n\nCustomer Concerns: N/A\n\nSolution Offered: Review pending.\n\nFollow Up Link: N/A\n```';
  for (const mode of ['notes','task','escalation']) {
    const extra = mode === 'notes'
      ? {route:'xa-notes',notes_chat:{id:'inline-session',call_id:'inline-call',ready:true}}
      : mode === 'task'
        ? {route:'agent-verification',task_route:'agent-verification',task_workflow_id:'inline-task'}
        : {route:'xa-quick-slack',workflow_id:'inline-escalation',workflow:{stage:'needs_input',question:inline}};
    const data = {status:'needs_input',needs_input:true,input_question:inline,
      result:'Review pending. No changes saved.\n\n'+inline,...extra};
    await page.evaluate(data=>{
      chooseWorkspace(data.notes_chat?'xa-notes':'xa-quick-slack');
      if (data.notes_chat) notesChat = data.notes_chat;
    },data);
    const before = calls.length;
    for (const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      for (const withNote of [false,true]) {
        const rendered = {...data,result:(withNote?note+'\n\n':'')+data.result};
        await page.evaluate(data=>displayRunResult(data,1),rendered);
        assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
          ['Allow + Verified','Deny (provide reason)','Leave unchanged'],mode);
        assert.doesNotMatch(await page.locator('[data-workflow-blocker]').textContent(),/Choose:|Allow \+ Verified|provide reason/,
          'Show choices only in reply controls, retaining the actual blocker');
        assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Review pending\. No changes saved/);
        assert.equal(await page.locator(withNote?'details.operator-context':'.original-question-response').getAttribute('open'),null);
        if (withNote) assert.equal(await page.locator('.copy-card pre').textContent(),note.split('```')[1].trim());
        assert.equal(calls.length,before,'Displaying a pending decision performs no action');
      }
    }
    // Legacy saved prose reopens through the same parser, without resuming it.
    await page.evaluate(data=>displayRunResult({...data,status:'finished',needs_input:false,input_question:'',
      result:data.result.replaceAll('\n\n',' ')},1),data);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
      ['Allow + Verified','Deny (provide reason)','Leave unchanged']);
    assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Review pending\. No changes saved/);
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').textContent(),/Choose:|Allow \+ Verified/);
    assert.equal(calls.length,before);
    await page.getByRole('button',{name:'Deny (provide reason)',exact:true}).click();
    assert.equal(await page.locator('#workflow-reply').isVisible(),true);
    assert.equal(calls.length,before,'Deny requires a reason rather than submitting the label');
    await page.getByRole('button',{name:'Submit answer',exact:true}).click();
    assert.equal(calls.length,before,'An unfilled reason is not submitted');
    await page.locator('#workflow-reply').fill('Deny: Synthetic identifiers do not match.');
    await page.getByRole('button',{name:'Submit answer',exact:true}).click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,'Deny: Synthetic identifiers do not match.');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'inline-session',call_id:'inline-call',action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'inline-task');
    else assert.equal(calls.at(-1).workflow_id,'inline-escalation');
    finish();await page.waitForFunction(()=>!runInFlight);
  }
  const complete={...pending,status:'finished',needs_input:false,input_question:'',recovery_required:false,
    task_workflow_id:'synthetic-complete-checkpoint',
    runtime_status:'timeout',workflow_checkpoint:{version:1,state:'complete',summary:'Synthetic verified completion.'},
    result:'Case: closed | Outcome: Allow | Agent: Verified\n\nThe verified workflow completed; the worker stopped afterward. Do not repeat completed actions.'};
  const countBeforeCheckpoint=calls.length;
  await page.evaluate(data=>displayRunResult(data,240),complete);
  assert.match(await page.locator('#output').textContent(),/Outcome: Allow.*Agent: Verified/s);
  assert.match(await page.locator('#output').textContent(),/worker stopped afterward/);
  assert.doesNotMatch((await page.locator('#workflow-buttons').textContent()),/Verify outcome/);
  assert.equal(calls.length,countBeforeCheckpoint,'Displaying a verified checkpoint after timeout cannot replay the case');
  // A cancelled auto-routed task can leave the warm Notes composer in new-call
  // mode. A follow-up must use only the selected task, never that caller.
  await page.evaluate(data=>{
    const run={id:'stopped-agent',route:'agent-verification',query:'Synthetic agent verification',
      state:'cancelled',createdAt:Date.now(),updatedAt:Date.now(),workflowId:'task:'+data.task_workflow_id,
      data:{...data,status:'cancelled',message:'Stopped',needs_input:false,input_question:'',result:''}};
    requestRuns().set(run.id,run);
    showRequest(run.id);
    selectedXaRoute=null;workflowMode.value='auto';notesAction='new_call';
    requestRuns.selectedChatAvailable=true;
  },pending);
  await page.locator('#query').fill('Check the status on this same surviving profile.');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,countBeforeCheckpoint+1);
  assert.equal(calls.at(-1).workflow_route,'agent-verification');
  assert.equal(calls.at(-1).task_workflow_id,'synthetic-verification');
  assert.equal(calls.at(-1).notes_chat_context,undefined);
  assert.deepEqual(calls.at(-1).chat_binding,{request_id:'stopped-agent',original_workflow_id:'workflow:synthetic-verification'});
  finish();await page.waitForFunction(()=>!runInFlight);
  const status=await page.evaluate(()=>{
    const saved={id:'merged',route:'agent-verification',createdAt:10,updatedAt:20,state:'finished',
      data:{status:'finished',result:'Fixed: already fully verified after merge.',task_workflow_id:'merged-task'}};
    const project=()=>{
      const row=HistoryView.build([saved])[0];
      return [row.status,HistoryView.needsAttention(row),HistoryView.workflowChecks(row)];
    };
    const prose=project();
    saved.data.workflow_checkpoint={version:1,state:'complete',outcome:'already_verified_after_merge',
      summary:saved.data.result,evidence:{home_access:'Allow',agent_status:'Verified'}};
    return [prose,project()];
  });
  assert.equal(status[0][0],'Outcome not confirmed');
  assert.deepEqual(status[1],['Fixed · Already verified after merge',false,[]]);
  const syntheticNote = (note_id,body) => {
    const note = {note_id,body,body_sha256:createHash('sha256').update(body).digest('hex'),
      customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-agent'};
    return {note_receipts:[note],escalation_evidence:{posted_notes:[note],observed_notes:[note],note_targets:[note]}};
  };
  const caption = '**Case: Closed | Home access: Deny | Agent: Denied | Confidence: 48/100**';
  const ask = 'What did you advise the agent during the call?';
  const start = {...pending,task_workflow_id:'two-notes',input_question:ask,
    ...syntheticNote('identity','Customer Type: Agent\nFinal HAS: Deny\nIDV Passed: N\nVerified via:\nRed Flags: Contact mismatch.\nNotes:'),
    result:caption+'\n\nReason: Contact mismatch.\n\n- IDV note: Posted and verified.\n- XA note: Pending.\n\n'+ask};
  const end = {...pending,task_workflow_id:'two-notes',needs_input:false,status:'finished',input_question:'',
    ...syntheticNote('call',note.split('\n').slice(1,-1).join('\n')),
    result:caption+'\n\n- IDV note: Posted and verified.\n- XA note: Posted and verified, including the access guidance.\n\nThe final browser checkpoint was unavailable. Both notes were independently confirmed in OpsHub.'};
  const display = (data,id,at)=>page.evaluate(({data,id,at})=>{
    requestRuns().set(id,{id,route:data.route,query:'Synthetic verification',state:'finished',
      createdAt:at,updatedAt:at,workflowId:'task:'+data.task_workflow_id,data});
    showRequest(id);
  },{data,id,at});
  const beforeNotes = calls.length;
  for (const width of [390,1440]) {
    await page.setViewportSize({width,height:900});
    await display(start,'review-note',1000);
    const panel = page.locator('#workflow-panel');
    assert.equal(await panel.locator('[data-free-answer]').count(),0);
    assert.equal(await panel.locator('#workflow-reply').isVisible(),true);
    assert.match(await panel.locator('#workflow-reply').getAttribute('placeholder'),/Start typing the call details/);
    assert.match(await panel.innerText(),/Post-call note pending/);
    assert.doesNotMatch(await panel.innerText(),/posting not confirmed|Answer question|\*\*/);
    assert.deepEqual(await panel.locator('.verification-receipt').allTextContents(),['✓ IDV note posted']);
    await display(end,'call-note',2000);
    const outcome=page.locator('[data-verification-summary]');
    assert.deepEqual(await outcome.locator('.verification-receipt').allTextContents(),
      ['✓ IDV note posted','✓ OpsHub post-call note posted']);
    assert.match(await outcome.innerText(),/Home access: Deny · Agent: Denied/);
    assert.match(await outcome.innerText(),/access guidance/);
    assert.doesNotMatch(await page.locator('#output').innerText(),/\*\*|checkpoint|XA note:/);
    assert.equal(await page.locator('#output .plain-response-text').textContent(),end.result);
  }
  assert.equal(calls.length,beforeNotes,'Opening a saved question or completion is read-only');
  await display(start,'review-note',1000);
  await page.locator('#workflow-reply').fill('Synthetic call details');
  await page.locator('#workflow-continue').click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,beforeNotes+1);
  assert.equal(calls.at(-1).task_workflow_id,'two-notes');
  assert.equal(calls.at(-1).query,'Synthetic call details');
  finish();await page.waitForFunction(()=>!runInFlight);
  assert.deepEqual(errors,[]);
  console.log('PASS: Compact Allow/Deny/Leave unchanged choices retain workflow identity, reject duplicate/stale actions, and keep optional text collapsed. Blockers remain non-operational.');
} finally {await browser.close();await new Promise(resolve => server.close(resolve));}
