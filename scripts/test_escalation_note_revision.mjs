// Isolated fictional workflows in a fresh headless browser, never working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer, artifactPath} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const now=Date.now(),calls=[],errors=[];
const customer='https://opshub.apps.opendoor.com/customers/synthetic-caller';
const slack='https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
const body='Property Address: 123 Example St\n\nReason for Call: Synthetic access question.\n\nCustomer Concerns: Access issue.\n\nSolution Offered: Escalated for review.\n\nFollow Up Link: '+slack;
const receipt={note_id:'original-note',customer_url:customer,body,body_sha256:'a'.repeat(64)};
const generic='Project response received. Review the output; external action completion was not independently confirmed.';
const data={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',result:'```\n'+body+'\n```',
  workflow:{stage:'prepared',posted_note:receipt,customer_url:customer,message:generic}};
const run={id:'original',state:'finished',route:'xa-quick-slack',workflowId:'synthetic-flow',query:'+1 202-555-0142 Synthetic original request.',
  createdAt:now-2000,updatedAt:now-1000,data};
assert.equal(History.build([run])[0].status,'Note posted','A prepared label cannot hide the posting receipt');
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  if(!path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  if(path==='/api/run')calls.push(payload);
  let response={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(response,{runs:[run],preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')response.notes_chat={id:'synthetic-ready',ready:true};
  else if(path==='/api/runtime')Object.assign(response,{zendesk_project_native:true,selected_chat_continuity_v1:true});
  else if(path==='/api/run'){
    const revised=body.replace('Escalated for review.','Escalated for review. Filed a home issue report.');
    response={...data,result:'```\n'+revised+'\n```',workflow:{...data.workflow,stage:'complete',slack_url:slack,
      posted_note:{...receipt,note_id:'revised-note',body:revised},message:'Slack delivery and the OpsHub note are confirmed.'}};
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(response));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1463,height:850}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('original'));
  await page.evaluate(()=>showRequest('original'));
  assert.match(await page.locator('#workflow-heading').textContent(),/OpsHub note posted.*Confirm Slack/);
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/not independently confirmed/);
  assert.match(await page.locator('#workflow-message').textContent(),/Slack delivery is still unconfirmed/);
  assert.equal(await page.locator('[data-workflow-action="post_note"]').count(),0);
  const snapshot=JSON.stringify(data);
  for(const extra of [{}, {slack_url:slack,slack_send_confirmed:true}]){
    await page.evaluate(data=>displayRunResult(data,1),{...data,workflow:{...data.workflow,...extra}});
    assert.match(await page.locator('#workflow-heading').textContent(),/OpsHub note posted/);
    assert.equal(await page.locator('[data-workflow-action="post_note"]').count(),0);
  }
  const question='Which email should be primary?\n- primary@example.invalid\n- other@example.invalid';
  await page.evaluate(data=>displayRunResult(data,1),{...data,needs_input:true,input_question:question,
    workflow:{...data.workflow,stage:'needs_input',question}});
  assert.match(await page.locator('#workflow-question').textContent(),/Which email/);
  const pending={...data,status:'partial',workflow:{stage:'uncertain',note_revision_pending:true,
    message:'The earlier OpsHub note is posted. Posting of the requested revised note is not yet confirmed.'}};
  await page.evaluate(data=>displayRunResult(data,1),pending);
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/✓ OpsHub note posted/);
  assert.equal(JSON.stringify(data),snapshot,'Display never rewrites saved receipts');
  assert.equal(calls.length,0,'Opening and rendering saved work performs no posting');
  await page.evaluate(()=>showRequest('original'));
  const query='Ok please post the note but include the home issue report.';
  await page.locator('#query').fill(query);await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>!runInFlight&&[...requestRuns().values()].some(run=>run.id!=='original'));
  assert.equal(calls.length,1);assert.equal(calls[0].query,query);
  assert.equal(calls[0].workflow_id,'synthetic-flow');assert.equal(calls[0].workflow_action,'reply');
  assert.match(await page.locator('#workflow-heading').textContent(),/Slack sent.*OpsHub note posted/);
  assert.match(await page.locator('#output').innerText(),/Filed a home issue report/);
  const preview=await artifactPath('escalation-note-revision.png');
  await page.screenshot({path:preview,animations:'disabled'});console.log('Preview: '+preview);
  assert.deepEqual(errors,[]);
  console.log('PASS: explicit correction stays workflow-bound; prepared/posted labels agree, Slack remains independent, pending revisions never borrow old receipts, no automatic writes.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
