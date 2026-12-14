// Actual Enter/click handlers, fictional records, private headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Seller called about their Final Offer.\n\nCustomer Concerns: Discuss the offer.\n\nSolution Offered: Prepared an escalation to Example Advisor.\n\nFollow Up Link:\n```';
const row={id:'original',route:'xa-quick-slack',state:'finished',createdAt:10,updatedAt:20,
  query:'+1 202-555-0142 Synthetic escalation',data:{status:'finished',route:'xa-quick-slack',workflow_id:'retained-flow',
    result:note,workflow:{stage:'drafted',draft_id:'consumed-draft'}}};
let release;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity:true});
  else if(path==='/api/notes-chat')data.notes_chat={id:'unrelated',ready:true};
  else if(path==='/api/chat-history')Object.assign(data,{runs:[row],preferences:{},ticket_history:[]});
  else if(path==='/api/run'){
    calls.push(payload);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,{...row.data,result:note.replace('Discuss the offer.','Agent contact information is on the property.'),
      workflow:{stage:'drafted',draft_id:'replacement-draft'},draft_revision:true});
  }
  else if(/correction|save-draft/.test(path))throw Error('Case edits must not enter reusable-source review');
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('original'));
  await page.evaluate(()=>showRequest('original'));
  assert.equal(await page.locator('[data-source-correction-action]').innerText(),'Change future instructions');
  const revise=page.locator('[data-current-draft-action]');
  await revise.click();
  assert.equal(calls.length,0,'Discovering current draft edits never starts a run');
  assert.equal(await page.locator('#query').inputValue(),'Revise this note and Slack draft. ');
  assert.equal(await page.locator('#save-tools').isVisible(),false);
  await page.locator('#query').fill('Preserve unsent wording.');await revise.click();
  assert.equal(await page.locator('#query').inputValue(),'Preserve unsent wording.');
  const correction="ok we need to fix the slack message and note. seller called to discuss their final offer. I added their agent's info to the property. escalate to Example Advisor.";
  await page.locator('#query').fill(correction);await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,1,'Enter submits the case edit, not a new caller');
  assert.equal(calls[0].query,correction);
  assert.equal(calls[0].workflow_id,'retained-flow');
  assert.deepEqual(calls[0].chat_binding,{request_id:'original',original_workflow_id:'workflow:retained-flow'});
  await page.locator('#query').press('Enter');assert.equal(calls.length,1);
  while(!release)await new Promise(resolve=>setTimeout(resolve,5));release();
  await page.waitForFunction(()=>!runInFlight);
  assert.match(await page.locator('#output').textContent(),/Agent contact information is on the property/);
  const count=calls.length;
  await page.locator('#query').fill('New caller, seller called about another property.');
  await page.locator('#query').press('Enter');
  assert.equal(calls.length,count,'A genuine new caller remains blocked in the retained chat');
  assert.equal(await page.locator('#status').isVisible(),true,'The guard explains why Enter was refused');
  assert.match(await page.locator('#status').innerText(),/New chat/);
  assert.deepEqual(errors,[]);
  console.log('PASS: real Enter revises the retained escalation; current/future actions separate, visible refusal, unsent text, caller and duplicate guards.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
