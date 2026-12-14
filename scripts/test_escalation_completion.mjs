// Synthetic saved workflow only: no live Chrome, API, model or posting action.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const slack='https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
const notes=['first','second'].map(id=>({note_id:`synthetic-${id}-note`,
  customer_url:`https://opshub.apps.opendoor.com/customers/synthetic-${id}`,
  body:'Property Address: N/A\n\nReason for Call: Synthetic review.\n\nCustomer Concerns: N/A\n\nSolution Offered: Escalated.\n\nFollow Up Link: '+slack}));
const completed={stage:'complete',slack_url:slack,posted_note:notes[0],posted_notes:notes,
  message:'Slack delivery and 2 OpsHub notes are confirmed.'};
const at=Date.now();
const make=(id,time,data)=>({id,route:'xa-quick-slack',workflowId:'synthetic-multi',state:'finished',
  query:id==='ack'?"ok we're good":'Synthetic escalation',createdAt:time,updatedAt:time,seenAt:time,
  data:{route:'xa-quick-slack',workflow_id:'synthetic-multi',...data}});
const runs=[make('old-draft',at-2000,{status:'partial',result:'Draft saved; OpsHub note pending.',
  workflow:{stage:'integration_blocked',draft_id:'synthetic-draft',blocker_code:'mcp_externally_shared_channel_restricted'}}),
  make('posted',at-1000,{status:'finished',result:'```\n'+notes[0].body+'\n```\n\nPosted to both customer records.',workflow:completed}),
  make('ack',at,{status:'finished',result:'All set.',response_kind:'acknowledgement',execution_mode:'local',workflow:completed})];
const rechecked={...make('rechecked',at+1,{status:'finished',
  result:'Authentication refreshed. The original CONTACT note is present and matches this request. No actions were repeated.',
  workflow:completed}),workflowId:'synthetic-rechecked'};
rechecked.data.workflow_id='synthetic-rechecked';
runs.push(rechecked);
const manual = {...make('manual-posted',at+10,{status:'finished',
  result:'```\n'+notes[0].body+'\n```\n\nPosted with the verified Slack link.',
  workflow:{...completed,stage:'integration_blocked',slack_url:'',draft_id:'synthetic-manual-draft',
    blocker_code:'mcp_externally_shared_channel_restricted',message:'Earlier send was blocked.'}}),
  workflowId:'synthetic-manual'};
manual.data.workflow_id='synthetic-manual';
runs.push(manual);
let verifiedManual=false, releaseVerification;
const verificationGate=new Promise(resolve=>{releaseVerification=resolve;});
const repairedManual={...manual,updatedAt:at+100,data:{...manual.data,workflow:completed,
  verified_request_id:manual.id}};
assert.equal(History.confirmedEscalationRefresh(manual,repairedManual),true);
for(const other of [
  {...repairedManual,id:'other'},
  {...repairedManual,updatedAt:manual.updatedAt-1},
  {...repairedManual,data:{...repairedManual.data,workflow_id:'other'}},
  {...repairedManual,data:{...repairedManual.data,result:'Changed draft'}},
  {...repairedManual,data:{...repairedManual.data,workflow:{...completed,posted_notes:[notes[0]]}}},
  {...repairedManual,data:{...repairedManual.data,needs_input:true}}
]) assert.equal(History.confirmedEscalationRefresh(manual,other),false);
assert.equal(History.confirmedEscalationRefresh({...manual,data:{...manual.data,needs_input:true}},repairedManual),false);
const snapshot=JSON.stringify(runs);
const row=History.build(runs).find(row=>row.key==='workflow:synthetic-multi');
assert.equal(History.pendingOutcome(runs.find(run=>run.id==='ack').data),null);
assert.equal(History.activity(row),'');
assert.equal(History.attentionReason(row),'');
assert.deepEqual(History.workflowChecks(row).map(check=>check.action),['slack','note']);
const calls=[];
const files=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','conversation-view.js','thread-rail.js','history-view.js',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    res.setHeader('Content-Type','application/json');
    if(path==='/api/escalation-workflows' && payload.action==='verify_saved_post') {
      assert.deepEqual(payload,{action:'verify_saved_post',request_id:manual.id,expected_updated_at:manual.updatedAt});
      await verificationGate;verifiedManual=true;
      res.end(JSON.stringify({status:'finished',latest_response:repairedManual.data,history_updated_at:repairedManual.updatedAt}));return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:runs.map(run=>verifiedManual&&run.id===manual.id?repairedManual:run),preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'synthetic-ready',ready:true}}:{tickets:[],zendesk_project_native:true})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns().has('ack'));
  for(const theme of ['light','dark']) {
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme-toggle').click();
    for(const id of ['posted','ack','rechecked']) {
      await page.evaluate(id=>showRequest(id),id);
      assert.equal(await page.locator('[data-workflow-blocker]').count(),0,`${id}: no current action-required card`);
      assert.equal(await page.locator('#workflow-buttons button').count(),0,`${id}: no obsolete posting button`);
      assert.equal(await page.locator('#workflow-form').isVisible(),false);
      assert.match(await page.locator('#workflow-heading').textContent(),/Slack sent.*OpsHub note posted/);
      assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/Left in Slack drafts|After sending Slack manually|Post it/);
      const sidebar=page.locator(`.conversation-row[data-conversation-key="workflow:${id==='rechecked'?'synthetic-rechecked':'synthetic-multi'}"]`);
      assert.equal(await sidebar.getAttribute('data-activity'),'');
      assert.doesNotMatch(await sidebar.innerText(),/Needs attention/);
      assert.equal(await sidebar.locator('.workflow-confirmation').count(),2);
      await page.locator('#query').fill('Unsent synthetic follow-up');
      await page.setViewportSize({width:390,height:850});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
      await page.setViewportSize({width:1440,height:1000});
    }
  }
  await page.evaluate(()=>showRequest('manual-posted'));
  assert.match(await page.locator('#workflow-heading').innerText(),/OpsHub note posted.*Confirm Slack delivery/);
  assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/Left in Slack drafts|Create a Slack draft/);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0);
  const manualRow=page.locator('.conversation-row[data-conversation-key="workflow:synthetic-manual"]');
  assert.match(await manualRow.innerText(),/Needs attention/);
  await page.locator('#query').fill('Preserve unsent work while verifying');
  await page.getByRole('button',{name:'Verify saved receipts',exact:true}).click();
  // A delayed check updates its own record, never the newly selected chat.
  await page.evaluate(()=>showRequest('posted'));
  await page.locator('#query').fill('Unrelated unsent follow-up');
  releaseVerification();
  await page.waitForFunction(()=>requestRuns().get('manual-posted').data.workflow.stage==='complete');
  assert.equal(await page.evaluate(()=>isCurrentRun(requestRuns().get('posted'))),true);
  assert.equal(await page.locator('#query').inputValue(),'Unrelated unsent follow-up');
  await page.evaluate(()=>showRequest('manual-posted'));
  assert.match(await page.locator('#workflow-heading').innerText(),/Slack sent.*OpsHub note posted/);
  assert.equal(await page.locator('#workflow-form').isVisible(),false);
  assert.doesNotMatch(await manualRow.innerText(),/Needs attention/);
  assert.equal(await page.locator('#workflow-buttons button').count(),0);
  // Do not fix a stale acknowledgement by guessing success from its wording.
  const unresolved={...runs.at(-1).data,workflow:{stage:'integration_blocked',draft_id:'synthetic-draft'}};
  assert.ok(History.pendingOutcome(unresolved));
  assert.equal(JSON.stringify(runs),snapshot,'Presentation must not rewrite history or receipts');
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(({path})=>path==='/api/run'||/send|submit|slack-upload/.test(path)),false);
  assert.equal(calls.some(({payload})=>payload.action&&!['status','mark_read','options','discover','verify_saved_post'].includes(payload.action)),false);
  console.log('PASS: saved multi-customer completion and local acknowledgement clear current blockers, attention badges and posting controls in both themes; historical records, unsent text and action guards remain intact.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
