// Synthetic saved state and isolated headless browser. No live actions.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const result='Current read-only check: No matching escalation found. No case-specific delivery link was retained. The saved history shows both actions remained pending, not confirmed posted. No changes made.';
const initial={id:'initial',route:'xa-quick-slack',workflowId:'retained-flow',state:'finished',createdAt:1,updatedAt:2,
  query:'Synthetic caller, escalate to Example Advisor.',data:{route:'xa-quick-slack',status:'finished',
    workflow_id:'retained-flow',workflow:{stage:'blocked'},result:'The merge helper could not validate its pane. No merge was submitted.'}};
const checked={...initial,id:'checked',createdAt:3,updatedAt:4,query:'Verify current escalation',
  data:{route:'xa-quick-slack',status:'finished',workflow_id:'retained-flow',workflow:{stage:'uncertain',
    message:'Live verification is incomplete. Historical send/save receipts do not establish that records still exist.'},result}};
const other={...initial,id:'other',createdAt:2,updatedAt:2,workflowId:'other-flow',
  data:{...initial.data,workflow_id:'other-flow',workflow:{stage:'prepared'},result:'Unrelated synthetic draft.'}};
const verifyFirst={...initial,id:'verify-first',createdAt:5,updatedAt:6,
  data:{...checked.data,post_recovery_required:true}};
const frozen=JSON.stringify(checked);
assert.equal(History.pendingEscalationResume(checked,[initial,checked,other]),true);
assert.equal(History.pendingEscalationResume(initial,[initial,checked]),false);
for(const [label,change] of [
  ['running',r=>r.state='running'],['another route',r=>r.route='xa-notes'],
  ['another workflow',r=>r.workflowId='other'],['ticket',r=>r.ticketId='5123456'],
  ['question',r=>r.data.workflow.question='Which caller?'],['unparsed question',r=>r.data.result+='\nWhich caller?'],
  ['needs input',r=>r.data.needs_input=true],['source change',r=>r.data.source_refresh_required=true],
  ['unstarted',r=>r.data.request_started=false],['post recovery',r=>r.data.post_recovery_required=true],
  ['uncertain write',r=>r.data.continuation_blocked='unconfirmed_note_attempt'],
  ['source maintenance',r=>r.data.response_kind='maintenance'],['completed',r=>r.data.workflow.stage='complete'],
  ['connector restriction',r=>r.data.blockers=['slack_channel_restricted']],
  ['unverified source save',r=>r.data.correction_save={status:'unverified'}],
  ['earlier note',r=>r.data.workflow.posted_note={note_id:'known'}],
  ['earlier receipt',r=>r.data.post_receipt={note_id:'known'}],
  ['earlier send',r=>r.data.workflow.slack_url='https://example.invalid/sent'],
  ['retained draft',r=>r.data.workflow.draft_id='existing-draft'],
]){
  const row=structuredClone(checked);change(row);
  assert.equal(History.pendingEscalationResume(row,[row]),false,label);
}
assert.equal(History.pendingEscalationResume(checked,[checked],{'workflow:retained-flow':{closed:true}}),false);
assert.equal(JSON.stringify(checked),frozen,'Display projection never edits saved actions');
let release,supported=true;
const calls=[],errors=[];
const runs=[initial,checked,other];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/runtime')Object.assign(data,{integration:'codex-project-runtime-v1',selected_chat_continuity:true,
    zendesk_project_native:true,bound_workflow_resume:true,bound_pending_escalation_resume:supported?1:0});
  else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat={id:'other-notes',call_id:'other-call',ready:true};
  else if(path==='/api/run'){
    calls.push(payload);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,payload.workflow_action==='verify'
      ? {...checked.data,history_updated_at:Date.now()}
      : {route:'xa-quick-slack',workflow_id:'retained-flow',history_updated_at:Date.now(),
      result:'Synthetic original escalation completed once.',workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'},
        slack_url:'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456',slack_send_confirmed:true}});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  async function open(id='checked'){
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id)&&workflowResumeAvailable,id);
    await page.evaluate(id=>showRequest(id),id);
  }
  await open();
  const button=page.getByRole('button',{name:'Continue unfinished work',exact:true});
  assert.equal(await button.isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
  assert.equal(await page.locator('#workflow-heading').innerText(),'Unfinished escalation');
  assert.equal(calls.length,0,'Opening saved verification never resumes an action');
  assert.match(await page.locator('#output').innerText(),/No case-specific delivery link/,'Uncertain evidence stays visible');
  await page.locator('#query').fill('Unsent text for another caller');
  const stale=await button.elementHandle();await button.click();await page.waitForFunction(()=>runInFlight);
  await stale.evaluate(element=>element.click());
  assert.equal(calls.length,1,'Repeated/detached clicks submit only once');
  assert.deepEqual(calls[0].workflow_resume,{request_id:'checked',updated_at:4});
  assert.equal(calls[0].workflow_route,'xa-quick-slack');
  assert.equal(calls[0].query,'Continue unfinished work.');
  assert.equal(calls[0].workflow_action,undefined,'Server rebuilds operational continuation, not another verify');
  assert.equal(calls[0].escalation_mode,undefined,'No new sending scope from the open page');
  assert.equal(await page.locator('#query').inputValue(),'Unsent text for another caller');
  await page.evaluate(()=>showRequest('other'));
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun)?.id),'other',
    'Background completion never navigates to the originating or another caller');
  const completed=await page.evaluate(()=>[...requestRuns().values()].find(row=>row.payload?.workflow_resume)?.id);
  await page.evaluate(id=>showRequest(id),completed);
  assert.equal(await page.getByRole('button',{name:'Continue unfinished work',exact:true}).count(),0,'Completion removes continuation');
  await stale.evaluate(element=>element.click());assert.equal(calls.length,1);

  supported=false;await open();
  await page.locator('#query').fill('Preserve this unsent text');
  await button.click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('updated local service'));
  assert.equal(calls.length,1,'Old services fail closed without an operational request');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent text');
  supported=true;await open();
  await page.locator('#query').fill('try again');await page.locator('#submit').click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].workflow_resume,{request_id:'checked',updated_at:4},
    'Legacy retry wording uses the same frozen operational continuation, not another verify');
  assert.equal(calls[1].query,'Continue unfinished work.');
  assert.equal(await page.locator('#query').inputValue(),'');
  release();await page.waitForFunction(()=>!runInFlight);
  for (const query of ['try again i joined the channel', 'I reconnected my OpsHub connection. Please try it again.']) {
    await open();
    const before=calls.length;
    await page.locator('#query').fill(query);await page.locator('#submit').click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1,'One explicit continuation, no separate verification round');
    assert.deepEqual(calls.at(-1).workflow_resume,{request_id:'checked',updated_at:4});
    assert.equal(calls.at(-1).resume_correction,query,'Complete operator wording reaches the owning workflow');
    assert.equal(calls.at(-1).workflow_action,undefined);
    assert.equal(calls.at(-1).escalation_mode,undefined,'Dropdown never grants new sending scope');
    assert.equal(await page.locator('#query').inputValue(),'');
    release();await page.waitForFunction(()=>!runInFlight);
  }

  runs.splice(0,runs.length,verifyFirst,other);
  await open('verify-first');
  const beforeCheck=calls.length;
  await page.getByRole('button',{name:'Verify current state',exact:true}).click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,beforeCheck+1);
  assert.equal(calls.at(-1).workflow_action,'verify');
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(calls.length,beforeCheck+1,'Finishing verification never automatically resumes work');
  assert.equal(await button.isVisible(),true,'A fresh completed verification offers continuation without reopening history');
  assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
  const anchor=await page.evaluate(()=>{const r=[...requestRuns().values()].find(isCurrentRun);return {request_id:r.id,updated_at:r.updatedAt};});
  await page.locator('#query').fill('Preserve unrelated unsent text');
  await button.click();await page.waitForFunction(()=>runInFlight);
  assert.deepEqual(calls.at(-1).workflow_resume,anchor,'Fresh continuation binds the completed check version');
  assert.equal(await page.locator('#query').inputValue(),'Preserve unrelated unsent text');
  release();await page.waitForFunction(()=>!runInFlight);
  assert.deepEqual(errors,[]);
  console.log('PASS: verification dead end has a bound operational continuation, no repeated verify loop, no automatic action, retained scope/receipts, stale/duplicate/old-service guards and preserved background selection/drafts.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
