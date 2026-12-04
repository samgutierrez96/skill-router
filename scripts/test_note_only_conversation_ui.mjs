// Real interface, fictional saved requests, private headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const note='Property Address: N/A\n\nReason for Call: Synthetic question.\n\nCustomer Concerns: N/A\n\nSolution Offered: Provided information.\n\nFollow Up Link: N/A';
const receipt={note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-caller',body_sha256:'a'.repeat(64),body:note};
const runs=[{id:'initial',query:'Escalate to the synthetic advisor.',at:10},
  {id:'converted',query:"Actually don't escalate, just post the note.",at:20},
  {id:'followup',query:'Thanks, all set.',at:30}].map(({id,query,at})=>({id,query,route:'xa-quick-slack',workflowId:'synthetic-flow',
    state:'finished',createdAt:at,updatedAt:at,seenAt:1,data:{status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',
      result:'OpsHub note\n```\n'+note+'\n```\n\nSynthetic saved response.',workflow:{stage:'prepared',
        message:'Project response received; external action completion was not independently confirmed.',
        ...(id==='initial'?{}:{posted_note:receipt,customer_url:receipt.customer_url})}}}));
const errors=[],mutations=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')) {
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  if(path==='/api/run'||body.action&&!['status','read','observe','verify_status','discover'].includes(body.action))mutations.push({path,body});
  const data={status:'finished',tickets:[],actions:[],notes_chat:{id:'synthetic-notes',ready:true}};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  if(path==='/api/runtime')Object.assign(data,{integration:'codex-project-runtime-v1',selected_chat_continuity:true});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext({viewport:{width:1400,height:1000}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('followup'));
  await page.evaluate(()=>showRequest('followup'));
  assert.equal(await page.locator('#workspace-title').textContent(),'Call notes');
  assert.equal(await page.locator('#escalation-controls').isVisible(),false);
  assert.equal(await page.locator('#workflow-heading').textContent(),'OpsHub note posted');
  assert.equal(await page.locator('#workflow-form').isVisible(),false,'Posted note has no redundant escalation continuation form');
  assert.equal(await page.locator('[data-workflow-action]').count(),0,'Opening the converted call cannot offer a duplicate posting action');
  assert.match(await page.locator('#query').getAttribute('placeholder'),/call note/);
  assert.equal(await page.locator('.conversation-row .workflow-tag').first().textContent(),'Call note');
  assert.equal(await page.locator('[data-card-type="opshub-note"] > pre').textContent(),note);
  assert.match(await page.locator('#status').textContent(),/OpsHub note posted/);
  assert.equal(await page.getByText('Call note details',{exact:true}).count(),1);
  await page.locator('#history-filters').selectOption('notes');
  assert.equal(await page.locator('.conversation-row').count(),1);
  await page.locator('#history-filters').selectOption('escalations');
  assert.equal(await page.locator('.conversation-row').count(),0,'Cancelled unsent escalation is not a current escalation');
  await page.locator('#history-filters').selectOption('all');
  await page.locator('#query').fill('Unsent follow-up stays with this caller.');
  await page.evaluate(()=>renderNotesChat());
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up stays with this caller.');
  const stored=await page.evaluate(()=>{const {id,route,workflowId,data}=requestRuns().get('followup');return {id,route,workflowId,data};});
  assert.equal(stored.route,'xa-quick-slack');assert.equal(stored.workflowId,'synthetic-flow');
  assert.deepEqual(stored.data,runs[2].data,'Rendering changes no saved state or receipt');
  // Earlier turns and a fresh escalation still use their original type.
  await page.evaluate(()=>showRequest('initial'));
  assert.equal(await page.locator('#workspace-title').textContent(),'Escalations');
  assert.equal(await page.locator('#escalation-controls').isVisible(),false,
    'A retained escalation keeps its own guarded workflow instead of offering a new action-mode selector');
  // A genuine pending question survives conversion, with its existing controls.
  await page.evaluate(()=>{
    const run=requestRuns().get('followup');
    run.data={...run.data,needs_input:true,input_question:'Which caller is this?',
      workflow:{...run.data.workflow,stage:'needs_input',question:'Which caller is this?'}};
    showRequest(run.id);
  });
  assert.equal(await page.locator('#workspace-title').textContent(),'Call notes');
  assert.equal(await page.locator('#workflow-form').isVisible(),true);
  assert.match(await page.locator('#workflow-question').textContent(),/Which caller/);
  assert.equal(await page.locator('[data-workflow-blocker]').isVisible(),true);
  await page.locator('#query').fill('Keep this unsent note detail.');
  for(const [width,height] of [[1400,1000],[390,800]])for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('#query').inputValue(),'Keep this unsent note detail.');
  }
  await page.reload();await page.waitForFunction(()=>requestRuns().has('followup'));
  await page.evaluate(()=>showRequest('followup'));
  assert.equal(await page.locator('#workspace-title').textContent(),'Call notes','Saved conversion survives reload without migration');
  assert.deepEqual(errors,[]);assert.deepEqual(mutations,[],'No model runs, sends, posts, receipt edits or conversation saves');
  console.log('PASS: saved note-only type, header, filters, receipt-backed outcome, original continuation binding, pending questions, unsent input and reload; zero live actions.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
