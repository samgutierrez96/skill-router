// Synthetic history projection in a fresh headless browser. No live app or actions.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';

const slack='https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
const customer='https://opshub.apps.opendoor.com/customers/synthetic-caller';
const body='Property Address: N/A\n\nReason for Call: Synthetic follow-up.\n\nCustomer Concerns: N/A'
  +'\n\nSolution Offered: Continued the related Slack thread.\n\nFollow Up Link: '+slack;
const receipt={note_id:'synthetic-note',customer_url:customer,body,body_sha256:'a'.repeat(64)};
const warning={status:'blocked',source_verified:false,paths:['/synthetic/owning/SKILL.md'],
  message:'Source changes cannot be attributed to this completed, authorized correction.'};
const data={route:'xa-quick-slack',status:'finished',workflow_id:'synthetic-post',
  result:'```\n'+body+'\n```\n\nPosted to the verified caller with the verified Slack reply link.',
  message:'Slack delivery and the OpsHub note are confirmed.',post_status:'posted',post_receipt:receipt,
  workflow:{stage:'complete',slack_url:slack,posted_note:receipt,posted_notes:[receipt],customer_url:customer},
  note_status:{version:1,state:'confirmed',source_request_id:'synthetic-post',pending_reason:'complete'},
  source_observation:{status:'reconciled',kind:'independent_update',paths:warning.paths,original_warning:warning,
    message:'Instruction changes were independently reconciled with their registered owners. This request did not save reusable guidance.'}};
const now=Date.now();
const run={id:'synthetic-post',route:data.route,workflowId:data.workflow_id,state:'finished',
  query:'Post OpsHub note',createdAt:now,updatedAt:now,seenAt:now,data};
const call={id:'synthetic-call-post',route:'xa-notes',state:'finished',notesChatId:'synthetic-session',
  notesCallId:'synthetic-call',query:'Seller called about next steps. Post it.',createdAt:now-1,updatedAt:now-1,seenAt:now,
  data:{route:'xa-notes',status:'finished',post_status:'posted',post_link:customer,post_receipt:receipt,
    task_post_requested:true,note_receipts:[receipt],result:'```\n'+body+'\n```\nPosted to OpsHub.',
    notes_chat:{id:'synthetic-session',call_id:'synthetic-call',attention:false},instruction_refresh_pending:true,
    source_observation:data.source_observation}};
const callRow=History.build([call])[0];
assert.equal(History.needsAttention(callRow),false);
assert.equal(History.canCheckNoteStatus(call),false);
assert.equal(History.needsAttention(History.build([{...call,data:{...call.data,
  source_observation:null,correction_save:warning}}])[0]),true,'Unresolved saves retain attention');
const frozen=JSON.stringify(run), calls=[], errors=[];
const row=History.build([run])[0];
assert.equal(row.status,'Slack sent · Note posted');
assert.equal(History.pendingOutcome(data),null);
assert.equal(History.canCheckNoteStatus(run),false);
assert.equal(History.needsAttention(row),false);
assert.equal(History.sourceSavePresentation(data),null,'No claim that Post it saved future instructions');

const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    calls.push({path,payload:raw?JSON.parse(raw):{}});
    const payload=path==='/api/chat-history'?{runs:[run,call],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'synthetic-ready',ready:true}}
      :{automatic_note_status:true,zendesk_project_native:true,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...payload}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^[\w-]+\.(html|css|js)$/.test(file)){res.writeHead(404);res.end();return;}
  try{
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=createRequire(import.meta.url)('playwright');
let browser;
try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  for(let reopen=0;reopen<2;reopen++){
    await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('synthetic-post'));
    await page.evaluate(()=>showRequest('synthetic-post'));
    await page.locator('#query').fill('Unsent synthetic wording');
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.locator('#workflow-heading').textContent(),'Slack sent · OpsHub note posted');
      assert.equal(await page.locator('[data-workflow-blocker]').count(),0);
      assert.equal(await page.locator('#workflow-buttons button').count(),0,'No post or verification prompt');
      assert.equal(await page.locator('#workflow-form').isVisible(),false);
      assert.equal(await page.locator('.copy-card pre').first().textContent(),body);
      assert.equal(await page.locator('#correction-receipt summary').textContent(),'Instruction changes reconciled separately');
      assert.equal(await page.locator('#correction-receipt details').getAttribute('open'),null);
      assert.equal(await page.locator('#correction-receipt').getAttribute('data-verified'),'false');
      await page.locator('#correction-receipt summary').click();
      assert.match(await page.locator('#correction-receipt').innerText(),/This request did not save reusable guidance/);
      assert.match(await page.locator('#correction-receipt').innerText(),/Original source warning \(audit only\)/);
      await page.locator('#correction-receipt summary').click();
      const sidebar=page.locator('.conversation-row[data-conversation-key="workflow:synthetic-post"]');
      assert.doesNotMatch(await sidebar.innerText(),/Needs attention|Correction save blocked/);
      assert.deepEqual(await sidebar.locator('.workflow-confirmation').evaluateAll(nodes=>nodes.map(node=>node.dataset.action)),['slack','note']);
      await page.locator('#history-filters').selectOption('attention');
      assert.equal(await sidebar.count(),0);
      await page.locator('#history-filters').selectOption('all');
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic wording');
    }
    await page.evaluate(()=>showRequest('synthetic-call-post'));
    const noteRow=page.locator('.conversation-row[data-conversation-key="notes:synthetic-call"]');
    assert.match(await noteRow.innerText(),/Note posted/);
    assert.doesNotMatch(await noteRow.innerText(),/Needs attention|Correction save blocked/);
    assert.equal(await page.locator('#note-correction-status').isVisible(),false);
    assert.equal(await page.locator('#correction-receipt summary').textContent(),'Instruction changes reconciled separately');
    assert.equal(await page.locator('#correction-receipt details').getAttribute('open'),null);
    assert.equal(await page.locator('.copy-card pre').first().textContent(),body);
    await page.locator('#history-filters').selectOption('attention');
    assert.equal(await noteRow.count(),0);
    await page.locator('#history-filters').selectOption('all');
  }
  assert.equal(calls.some(({path})=>['/api/run','/api/note-status','/api/escalation-workflows','/api/apply-correction'].includes(path)),false);
  assert.equal(calls.some(({path,payload})=>path==='/api/chat-history'&&payload.action==='update_display'),false);
  assert.equal(JSON.stringify(run),frozen,'No rewritten history, completion repair or source-save claim');
  assert.deepEqual(errors,[]);
  console.log('PASS: Call Notes and Escalations render confirmed posts, separate reconciled source audit, preserved unsent text, no writes or rechecks.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
