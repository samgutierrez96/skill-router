// Isolated synthetic server and headless browser. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const note='```\nProperty Address: N/A\n\nReason for Call: Seller called.\n\nCustomer Concerns: Offer status.\n\nSolution Offered: Answered the question.\n\nFollow Up Link: N/A\n```';
const warning='The phone lookup still returns no match, so the note remains unposted. Please send the new account’s OpsHub customer-page link.';
const call={id:'saved-session',call_id:'saved-call',ready:true,needs_input:true,attention:true};
const now=Date.now();
const initial=()=>[
  {id:'original',state:'finished',route:'xa-notes',query:'+1 202-555-0142 Seller called. post it',createdAt:now-60000,updatedAt:now-50000,
    data:{route:'xa-notes',status:'finished',result:note,task_post_requested:true,notes_chat:{...call}}},
  {id:'lookup',state:'finished',route:'xa-notes',query:'I created the account, try again',createdAt:now-40000,updatedAt:now-30000,
    data:{route:'xa-notes',status:'finished',result:warning,task_post_requested:true,needs_input:true,input_question:warning,notes_chat:{...call}}},
  {id:'other',state:'finished',route:'xa-notes',query:'Another caller asked about access',createdAt:now-20000,updatedAt:now-10000,
    data:{route:'xa-notes',status:'finished',result:note.replace('Offer status.','Appointment access.'),
      notes_chat:{id:'other-session',call_id:'other-call',ready:true}}},
];
function verified(run,remaining=false){
  return {...run,updatedAt:run.updatedAt+1000,data:{...run.data,status:remaining?'partial':'finished',result:note,
    needs_input:remaining,input_question:remaining?'Which email should remain primary?':'',
    notes_chat:{...run.data.notes_chat,needs_input:remaining,attention:remaining},
    post_status:'posted',post_receipt:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'0'.repeat(64)},
    verified_request_id:run.id,note_status:{version:1,state:'confirmed',expected_updated_at:run.updatedAt,
      source_request_id:'original',original_result:run.data.result}}};
}
const modelRun=initial()[1];
assert.equal(History.canCheckNoteStatus(modelRun),true);
assert.equal(History.confirmedNoteRefresh(modelRun,verified(modelRun)),true);
assert.equal(History.confirmedNoteRefresh(modelRun,verified(modelRun,true)),true,'Other pending work must not hide a confirmed note');
for(const bad of [{id:'other'}, {state:'running'}, {updatedAt:modelRun.updatedAt+2}])
  assert.equal(History.confirmedNoteRefresh({...modelRun,...bad},verified(modelRun)),false);
for(const data of [{task_post_requested:false},{post_receipt:{note_id:'known'}},{source_refresh_required:true},
    {note_correction:{state:'ready'}},{response_kind:'maintenance'}])
  assert.equal(History.canCheckNoteStatus({...modelRun,data:{...modelRun.data,...data}}),false);
const completed=History.build([verified(modelRun)])[0];
assert.deepEqual(History.workflowChecks(completed).map(item=>item.label),['Note posted']);
assert.equal(History.needsAttention(completed),false);
const independent=History.build([verified(modelRun,true)])[0];
assert.equal(History.needsAttention(independent),true);
assert.deepEqual(History.workflowChecks(independent).map(item=>item.label),['Note posted']);

const slackUrl='https://opendoor.slack.com/archives/CTEST/p1234567890123456';
const escalationRun=()=>({id:'escalation',route:'xa-quick-slack',workflowId:'saved-escalation',state:'finished',
  query:'+1 202-555-0143 Synthetic seller called. Escalate to the synthetic team.',createdAt:now-80000,updatedAt:now-70000,
  data:{route:'xa-quick-slack',status:'partial',workflow_id:'saved-escalation',
    result:note+'\n\n--- SLACK ---\n\n```\nSynthetic unsent Slack draft.\n```\n\nNOT POSTED. Slack delivery is unconfirmed.',
    workflow:{stage:'integration_blocked',draft_id:'retained-draft',blocker_code:'mcp_externally_shared_channel_restricted',message:'Slack send is blocked.'}}});
function verifiedEscalation(run){
  const receipt={note_id:'synthetic-escalation-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'0'.repeat(64)};
  const question=outcome==='remaining'?'Which email should remain primary?':'';
  const complete=outcome==='confirmed';
  return {...run,updatedAt:run.updatedAt+1000,data:{...run.data,status:complete?'finished':'partial',
    ...(run.data.result.startsWith('Both still exist') ? {result:note+'\n\n'+run.data.result} : {}),
    workflow:{...(complete?{stage:'complete',slack_url:slackUrl}:{...run.data.workflow,stage:question?'needs_input':'integration_blocked'}),
      posted_note:{...receipt,body:note.slice(4,-4)},...(question?{question}:{}),message:question?'Answer the remaining question.':'OpsHub note verified. Slack delivery is unconfirmed.'},
    post_status:'posted',post_receipt:receipt,verified_request_id:run.id,needs_input:!!question,input_question:question,
    message:question?'Answer the remaining question.':'OpsHub note verified. Slack delivery is unconfirmed.',
    note_status:{version:1,state:'confirmed',expected_updated_at:run.updatedAt,source_request_id:run.id,
      original_result:run.data.result,pending_reason:complete?'complete':question?'operator_question':'slack_delivery'}}};
}
let runs=initial(),held=[],outcome='confirmed',supported=true,escalationSupported=true,handledSupported=true,preferences={};
function observedHandled(run) {
  return {...run,data:{...run.data,note_observation:{version:1,request_id:run.id,request_version:run.updatedAt,
    origin_workflow_id:History.originalWorkflowId(run),checked_at:Date.now()/1000,state:'confirmed',read_only:true,
    related:true,source_request_id:'other',source_workflow_id:'notes:other-call',
    receipt:{note_id:'matching-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'a'.repeat(64)},
    message:'Matching note verified in OpsHub · another conversation. This chat remains handled; no action was repeated.'}}};
}
assert.equal(History.canCheckNoteStatus(escalationRun()),true,'Escalations share automatic note eligibility');
const readOnlyVerification=escalationRun();
readOnlyVerification.data.result='Both still exist, confirmed through live read-only checks. No changes made.';
readOnlyVerification.data.workflow={stage:'uncertain',message:'Original receipt is unavailable.'};
assert.equal(History.canCheckNoteStatus(readOnlyVerification),true,'A verification response without a note box still checks its frozen original draft automatically');
assert.equal(History.canCheckNoteStatus({...escalationRun(),state:'running'}),false);
assert.equal(History.confirmedNoteRefresh(escalationRun(),verifiedEscalation(escalationRun())),true);
const calls=[],errors=[];
const assets=new Set(['index.html','history-view.js','conversation-view.js','thread-rail.js','sidebar.js','sidebar.css',
  'theme.js','theme.css','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js',
  'ticket-inbox-sync.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    res.setHeader('Content-Type','application/json');
    if(path==='/api/note-status'){
      held.push(()=>{
        const base={status:'finished',read_only:true,request_id:payload.request_id,expected_updated_at:payload.expected_updated_at};
        if(outcome==='not_prepared'){res.end(JSON.stringify({...base,state:outcome,message:'No complete note to compare.'}));return;}
        if(outcome==='unavailable'){res.end(JSON.stringify({...base,state:'unavailable',message:'OpsHub connection unavailable. Nothing was posted or retried.'}));return;}
        if(outcome==='unconfirmed'){res.end(JSON.stringify({...base,state:'unconfirmed',message:'No exact note found. Posting remains unconfirmed; nothing was retried.'}));return;}
        const run=runs.find(row=>row.id===payload.request_id),saved=run.data.response_kind==='local_completion'
          ?observedHandled(run):run.route==='xa-quick-slack'?verifiedEscalation(run):verified(run,outcome==='remaining');
        if(outcome==='foreign')saved.id='another-request';
        else runs=runs.map(row=>row.id===saved.id?saved:row);
        res.end(JSON.stringify({...base,state:'confirmed',run:saved,message:'Matching OpsHub note verified. Nothing was posted again.'}));
      });return;
    }
    const data=path==='/api/runtime'?{integration:'codex-project-runtime-v1',zendesk_project_native:true,xa_saved_note_status:true,xa_automatic_note_status:supported,xa_escalation_note_status:escalationSupported,xa_handled_note_status:handledSupported}
      :path==='/api/chat-history'?{runs,preferences,ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'other-session',call_id:'other-call',ready:true}}
      :{tickets:[]};
    res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:950}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>{errors.push(error.message);console.error('Fixture page error:',error.message);});
  const checkCount=()=>calls.filter(row=>row.path==='/api/note-status').length;
  const reset=async(mode='confirmed')=>{
    runs=initial();outcome=mode;held=[];preferences={};
    if(mode==='not_prepared'){
      runs[0].data.result='Which email should we keep?';
      Object.assign(runs[1].data,{status:'partial',needs_input:false,input_question:'',
        result:'Admin could not read agent details. The merge was not submitted, and the note remains pending.'});
    }
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>requestRuns().has('lookup')&&requestRuns.noteStatusAvailable!==undefined);
  };
  const open=async()=>{
    await page.evaluate(()=>showRequest('lookup'));
    if(supported)await page.waitForFunction(()=>requestRuns.noteChecks?.get('lookup')?.pending===true);
  };
  const release=async()=>{
    await page.waitForTimeout(20);assert.equal(held.length,1);held.shift()();
    await page.waitForFunction(()=>![...requestRuns.noteChecks.values()].some(item=>item.pending));
  };
  await reset();const before=checkCount();await open();
  assert.equal(checkCount(),before+1,'Opening the saved pending call checks status without a model');
  assert.equal(await page.locator('#note-status-panel').isVisible(),true);
  assert.equal(await page.locator('#note-status-panel button').count(),0,'Note status is automatic; no check/retry button');
  await page.evaluate(()=>{void refreshSelectedNoteStatus(true);void refreshSelectedNoteStatus(true);});
  assert.equal(checkCount(),before+1,'Repeated automatic refreshes cannot start another in-flight check');
  await page.evaluate(()=>{input.value='Unsent next message';});
  await release();
  const own=page.locator('.conversation-row[data-conversation-key="notes:saved-call"]');
  assert.match(await own.locator('.workflow-confirmation').textContent(),/✓\s*Note posted/);
  assert.doesNotMatch(await own.textContent(),/Needs attention|Reply needed|Not posted/);
  assert.equal(await page.evaluate(()=>input.value),'Unsent next message');
  assert.equal(await page.locator('#workflow-panel').isVisible(),false);
  assert.equal(await page.locator('#output details.operator-context').last().getAttribute('open'),null);
  assert.match(await page.locator('#output').textContent(),/Property Address/);
  assert.equal(await page.locator('#notes-badge').textContent(),'✓ Note posted');
  assert.equal(await page.evaluate(()=>notesChat.call_id),'other-call','A verification cannot replace the unrelated active caller');
  if(process.env.NOTE_STATUS_SCREENSHOT)
    await page.screenshot({path:process.env.NOTE_STATUS_SCREENSHOT.replace('.png','-confirmed.png')});
  await page.evaluate(()=>showRequest('lookup'));assert.equal(checkCount(),before+1,'A confirmed note is not polled or reposted again');

  await reset();await open();
  await page.evaluate(()=>showRequest('other'));await page.evaluate(()=>{input.value='Other caller’s unsent text';});
  await release();
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'other');
  assert.equal(await page.evaluate(()=>input.value),'Other caller’s unsent text');
  assert.equal(await page.locator('#output').textContent().then(text=>text.includes('Appointment access.')),true);
  assert.match(await own.locator('.workflow-confirmation').textContent(),/✓\s*Note posted/);

  await reset();await open();
  await page.locator('#workflow-reply').fill('Unsent customer link or clarification');
  await release();
  assert.equal(await page.locator('#workflow-reply').inputValue(),'Unsent customer link or clarification');
  assert.equal(await page.locator('#workflow-continue').isDisabled(),true,'Resolved lookup controls cannot continue stale posting work');
  assert.match(await page.locator('#workflow-message').textContent(),/unsaved text is preserved/);
  await page.locator('#workflow-form').evaluate(form=>form.requestSubmit());
  assert.equal(calls.some(row=>row.path==='/api/run'),false);

  supported=false;await reset();await open();
  await page.locator('#workflow-reply').fill('Unsent reply during another tab’s note verification');
  await page.evaluate(call=>{notesChat={...call};},call);
  runs=runs.map(row=>row.id==='lookup'?verified(row):row);
  await page.evaluate(()=>restoreHistory());
  assert.equal(await page.locator('#workflow-reply').inputValue(),'Unsent reply during another tab’s note verification');
  assert.equal(await page.locator('#workflow-continue').isDisabled(),true,'History receipt refresh also retires the stale lookup safely');
  assert.equal(await page.evaluate(()=>notesChat.needs_input),false,'History cannot retain a stale global reply-needed flag');
  assert.equal(await page.evaluate(()=>notesChat.call_id),'saved-call');
  supported=true;

  await reset('remaining');await open();
  await page.locator('#workflow-reply').fill('Unsent original detail stays with this caller.');
  await release();
  assert.equal(await page.locator('#workflow-reply').inputValue(),'Unsent original detail stays with this caller.');
  assert.match(await own.locator('.workflow-confirmation').textContent(),/Note posted/);
  assert.match(await own.textContent(),/Needs attention/);
  assert.match(await page.locator('#workflow-question').textContent(),/Which email/);
  assert.match(await page.locator('#workflow-message').textContent(),/OpsHub note posted/);
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/Posting pending/);

  for(const mode of ['unconfirmed','unavailable','foreign']){
    await reset(mode);await open();await release();
    assert.equal(await own.locator('.workflow-confirmation').count(),0);
    assert.match(await own.textContent(),/Needs attention/);
    assert.equal(await page.locator('#note-status-panel button').count(),0);
    assert.match(await page.locator('#note-status-message').textContent(),mode==='foreign'?/different or changed/:/unconfirmed|unavailable/);
  }
  await reset('not_prepared');await open();await release();
  assert.equal(await page.locator('#note-status-panel').isVisible(),false);
  assert.match(await page.locator('#output').innerText(),/merge was not submitted/);
  assert.match(await own.textContent(),/Needs attention/);
  await reset('unavailable');await open();
  await page.evaluate(()=>restoreHistory());await release();
  assert.match(await page.locator('#note-status-message').textContent(),/unavailable/,
    'A same-version history poll cannot detach an in-flight note check or strand its Checking message');
  await reset('unconfirmed');await open();
  await page.evaluate(()=>{const run=requestRuns().get('lookup');run.updatedAt+=5000;run.data.result='A newer unsaved result';});
  await release();
  assert.equal(await page.evaluate(()=>requestRuns().get('lookup').data.result),'A newer unsaved result','Late verification must not overwrite a newer draft');

  await reset('unconfirmed');await open();await release();
  const afterUnconfirmed=checkCount();outcome='confirmed';
  await page.evaluate(()=>{
    requestRuns.noteChecks.get('lookup').checkedAt-=30001;
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>requestRuns.noteChecks.get('lookup').pending===true);
  assert.equal(checkCount(),afterUnconfirmed+1,'Focus/visibility rechecks automatically without a button or duplicate');
  await release();assert.match(await own.locator('.workflow-confirmation').textContent(),/Note posted/);

  supported=false;await reset();const unsupportedCount=checkCount();await open();
  assert.equal(await page.locator('#note-status-panel').isVisible(),false);
  assert.equal(await page.locator('#note-status-check').count(),0);
  assert.equal(checkCount(),unsupportedCount,'A new page never sends an unknown read to an old service');
  supported=true;await reset('unconfirmed');await open();await release();
  for(const [width,height] of [[1440,950],[390,844]]){
    await page.setViewportSize({width,height});
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.waitForFunction(theme=>{
        const style=getComputedStyle(document.querySelector('#note-status-panel'));
        return style.color === (theme==='dark'?'rgb(192, 187, 182)':'rgb(115, 109, 104)')
          && style.backgroundColor === 'rgba(0, 0, 0, 0)';
      },theme);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.NOTE_STATUS_SCREENSHOT&&width===1440)
        await page.screenshot({path:process.env.NOTE_STATUS_SCREENSHOT.replace('.png','-'+theme+'.png')});
    }
  }
  await page.setViewportSize({width:1440,height:950});
  const openEscalation=async(mode,verificationOnly=false)=>{
    runs=[escalationRun(),initial().at(-1)];held=[];outcome=mode;
    if(verificationOnly==='sent'){
      runs[0].data.workflow={stage:'slack_sent',slack_url:slackUrl,slack_send_confirmed:true};
      runs[0].data.result='Already posted. No duplicate note created.';
      runs[0].data.tool_receipts={calls:[]};
      runs.push({...runs[0],id:'send-turn',createdAt:now-90000,updatedAt:now-85000,
        data:{...runs[0].data,result:note,tool_receipts:{calls:[
          {server:'opendoor-opshub',tool:'flip_note_add',outcome:'completed',result_check:'no-reported-error'}]}}});
    } else if(verificationOnly){
      runs[0].data.result='Both still exist, confirmed through live read-only checks. No changes made.';
      runs[0].data.workflow={stage:'uncertain',message:'Original receipt is unavailable.'};
    }
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>requestRuns().has('escalation')&&requestRuns.escalationNoteStatusAvailable!==undefined);
    await page.evaluate(()=>showRequest('escalation'));
    if(escalationSupported)await page.waitForFunction(()=>requestRuns.noteChecks?.get('escalation')?.pending===true);
  };
  for(const mode of ['confirmed','slack-pending','remaining']){
    await openEscalation(mode);
    assert.equal(await page.locator('#note-status-panel').isVisible(),true);
    assert.equal(await page.locator('#note-status-panel button').count(),0);
    await page.evaluate(()=>{input.value='Unsent escalation follow-up';});
    await release();
    const row=page.locator('.conversation-row[data-conversation-key="workflow:saved-escalation"]');
    assert.match(await row.locator('.workflow-confirmation[data-action="note"]').textContent(),/Note posted/);
    assert.equal(await page.evaluate(()=>input.value),'Unsent escalation follow-up');
    assert.equal(await page.locator('#workflow-buttons').getByRole('button',{name:'Post it',exact:true}).count(),0,'A verified note is never offered for reposting');
    assert.equal(await page.locator('#output .copy-card').count(),2,'Note and Slack draft remain copyable');
    assert.equal(await row.locator('.workflow-confirmation[data-action="slack"]').count(),mode==='confirmed'?1:0);
    if(mode==='confirmed'){
      assert.doesNotMatch(await row.textContent(),/Needs attention|Not posted/);
      assert.equal(await page.locator('[data-workflow-blocker]').count(),0);
    }else{
      assert.match(await row.textContent(),/Needs attention/);
      assert.doesNotMatch(await page.locator('[data-workflow-blocker]').textContent(),/NOT POSTED|remains unposted/);
      if(mode==='remaining')assert.match(await page.locator('#workflow-question').textContent(),/Which email/);
      else assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Slack verification pending/);
    }
  }
  await openEscalation('confirmed');
  await release();
  await openEscalation('confirmed','sent');
  assert.equal(await page.locator('[data-workflow-action="post_note"]').count(),0,'Prior append waits for verification, not reposting');
  await release();
  assert.equal(await page.locator('#workflow-heading').innerText(),'Slack sent · OpsHub note posted');
  assert.equal(await page.locator('[data-workflow-action="post_note"],[data-workflow-blocker]').count(),0);
  assert.equal(await page.locator('.conversation-row[data-conversation-key="workflow:saved-escalation"] .workflow-confirmation').count(),2);
  await openEscalation('confirmed',true);
  const verificationCount=checkCount();
  assert.equal(await page.getByRole('button',{name:'Check note status',exact:true}).count(),0);
  await release();
  const completedVerification=page.locator('.conversation-row[data-conversation-key="workflow:saved-escalation"]');
  assert.equal(await completedVerification.locator('.workflow-confirmation').count(),2);
  assert.doesNotMatch(await completedVerification.textContent(),/Needs attention|Pending|Review blocker/);
  assert.equal(await page.locator('[data-workflow-blocker]').count(),0,'Current verified reads cannot remain a red Action required card');
  assert.equal(await page.locator('#workflow-buttons button').count(),0,'No repeated Verify or Post it is needed');
  assert.equal(await page.locator('#output .copy-card').count(),1,'The actual posted note remains copyable');
  assert.equal(await page.locator('#output details.operator-context').last().getAttribute('open'),null,'Earlier verification prose stays collapsed as audit context');
  assert.equal(checkCount(),verificationCount,'Confirmed completion does not start another check');
  await openEscalation('confirmed');
  await page.evaluate(()=>showRequest('other'));await page.evaluate(()=>{input.value='Other caller’s unsent text';});
  await release();
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'other');
  assert.equal(await page.evaluate(()=>input.value),'Other caller’s unsent text');
  assert.match(await page.locator('.conversation-row[data-conversation-key="workflow:saved-escalation"] .workflow-confirmation[data-action="note"]').textContent(),/Note posted/);
  escalationSupported=false;const prior=checkCount();await openEscalation('confirmed');
  assert.equal(checkCount(),prior,'An old live service is never sent the new escalation check');
  assert.equal(await page.locator('#note-status-panel').isVisible(),false);
  escalationSupported=true;
  for (const route of ['xa-notes','xa-quick-slack']) {
    const original=route==='xa-notes'?initial()[0]:escalationRun();
    const origin=History.originalWorkflowId(original);
    const done={id:'handled-done',route,state:'finished',createdAt:now,updatedAt:now,
      origin_workflow_id:origin,data:{status:'finished',route,response_kind:'local_completion',result:'Marked done by you. No action was taken.'}};
    runs=[original,done,initial().at(-1)];held=[];outcome='confirmed';
    preferences={[origin]:{closed:true,handled:{requests:{[original.id]:original.updatedAt,[done.id]:done.updatedAt}}}};
    const openHandled=async()=>{
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(()=>requestRuns().has('handled-done')&&requestRuns.handledNoteStatusAvailable!==undefined);
      await page.evaluate(id=>showRequest(id),original.id);
    };
    await openHandled();
    await page.waitForFunction(()=>requestRuns.noteChecks?.get('handled-done')?.pending===true);
    assert.match(await page.locator('#output').textContent(),/Done by you/);
    await page.evaluate(()=>{input.value='Keep this unsent follow-up';});
    const workVersion=await page.evaluate(()=>requestRuns().get('handled-done').updatedAt);
    await release();
    const row=page.locator(`.conversation-row[data-conversation-key="${origin}"]`);
    assert.match(await row.locator('.workflow-confirmation').textContent(),/Matching note verified.*Another conversation/);
    assert.match(await row.textContent(),/Handled by you/);
    assert.doesNotMatch(await row.textContent(),/Pending · Not posted/);
    assert.match(await page.locator('[data-handled-note-status]').textContent(),/Matching note verified in OpsHub.*another conversation/);
    assert.equal(await page.locator('#output > details').getAttribute('open'),null,'Original warnings stay collapsed');
    assert.equal(await page.evaluate(()=>input.value),'Keep this unsent follow-up');
    assert.equal(await page.evaluate(()=>requestRuns().get('handled-done').updatedAt),workVersion);
    assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),original.id,'Receipt does not navigate to another conversation');
    assert.equal(await page.locator('#chat-done').textContent(),'Reopen chat');
    const checked=checkCount();await page.evaluate(()=>refreshSelectedNoteStatus(true));
    assert.equal(checkCount(),checked,'A verified handled observation does not repeat reads');
    await page.getByRole('button',{name:'View matching conversation',exact:true}).click();
    assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'other');
    runs=runs.map(row=>row.id===done.id?structuredClone(done):row);handledSupported=false;
    const oldCount=checkCount();await openHandled();
    assert.equal(checkCount(),oldCount,'An old service never receives a handled-note observation');
    handledSupported=true;
    outcome='unavailable';await openHandled();
    await page.waitForFunction(()=>requestRuns.noteChecks?.get('handled-done')?.pending===true);
    await release();
    assert.match(await page.locator('[data-handled-note-status]').textContent(),/Posting not verified.*unavailable/);
    assert.doesNotMatch(await page.locator('[data-handled-note-status]').textContent(),/Checking automatically/);
    assert.match(await page.locator(`.conversation-row[data-conversation-key="${origin}"]`).textContent(),/Handled by you/);
  }
  assert.equal(calls.some(row=>row.path==='/api/run'||row.path==='/api/notes-chat'&&['ready','reset','verify_post'].includes(row.payload.action)),false);
  assert.equal(calls.filter(row=>row.path==='/api/note-status').every(row=>Object.keys(row.payload).sort().join() === 'expected_updated_at,request_id'),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: automatic Notes/Escalations receipts, handled/Done observations, explicit related navigation, independent Slack delivery, preserved drafts/closure, unavailable reads, background/stale guards, old-service gates and responsive themes. No live actions.');
}finally{
  for(const finish of held)finish();
  await browser?.close();await new Promise(resolve=>server.close(resolve));
}
