// Held synthetic draft streams, isolated headless browser; no live app/connectors.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],pending=new Map(),ids=['5123456','5123457'];
const customer='https://opshub.apps.opendoor.com/customers/synthetic-customer';
const property='https://opshub.apps.opendoor.com/property/synthetic-property/flip/synthetic-flip/acquisition';
const identity=`OpsHub customer: [Alex Example](${customer})\nOpsHub property: [123 Example St, Testville, CA 90000](${property})`;
const context=identity+'\nTransaction side: Seller / Acquisition\nCurrent stage: Finalizing\nStage checked: December 3, 2026, 10:00 AM EST\nStage evidence: Matched qualified acquisition header.\nStage tag scope: acquisition-header';
const draft='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```\n\n'+context;
const chats=ids.map(ticket_id=>({ticket_id,turns:[],running:false}));
const review=ticket_id=>({ticket_id,status:'open',ownership:'yours',draft_allowed:true,requester_id:42,
  requester_name:'Alex Example',incoming_id:101,checked_at:Date.now()/1000,
  latest_customer_message:{id:101,author_id:42,body:'Synthetic customer question.'}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:chats});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,
      ...(payload.ticket_id?{ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)}:{})});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-review'&&payload.action==='read')Object.assign(data,{ticket:review(payload.ticket_id),review_id:'a'.repeat(32)});
    else if(path==='/api/zendesk-review')data.tickets=[];
    else if(path==='/api/zendesk-submit')data.actions=[];
    else if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({...review(ticket_id),available:true}));
    else if(path==='/api/run'){
      const chat=chats.find(chat=>chat.ticket_id===payload.ticket_id);chat.running=true;
      pending.set(payload.ticket_id,{res,payload,chat});
      res.writeHead(200,{'Content-Type':'application/x-ndjson'});
      res.write(JSON.stringify({type:'progress',route:'zendesk',label:'Reading matched records'})+'\n');
      return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
const emit=(fields,extra={})=>{
  const {res,payload}=pending.get(ids[0]);
  res.write(JSON.stringify({type:'record_context',route:'zendesk',ticket_id:ids[0],request_id:payload.request_id,context_text:fields,...extra})+'\n');
};
const finish=()=>{
  const {res,payload,chat}=pending.get(ids[0]);chat.running=false;
  chat.turns.push({role:'assistant',status:'finished',text:draft,request_id:payload.request_id,incoming_id:101});
  res.end(JSON.stringify({type:'result',data:{status:'finished',route:'zendesk',ticket_id:ids[0],result:draft,
    ticket_chat:chat,reply_check:true,reply_check_draft:true}})+'\n');
  pending.delete(ids[0]);
};
try{
  const session=await browser.newContext();
  await session.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await session.newPage({viewport:{width:1280,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>nativeProjectAvailable&&window.TicketReview?.instance);
  await page.locator('#query').fill(ids[0]);await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight&&document.querySelector('#work-stage')?.textContent==='Reading matched records');
  const panel=page.locator('#output .ticket-record-context');
  assert.equal(await panel.count(),0,'No invented banner before evidence arrives');
  emit(context,{ticket_id:ids[1]});emit(context,{request_id:'stale-request'});emit(context,{route:'xa-notes'});
  pending.get(ids[0]).res.write(JSON.stringify({type:'progress',label:'Before matched preview'})+'\n');
  await page.waitForFunction(()=>document.querySelector('#work-stage')?.textContent==='Before matched preview');
  assert.equal(await panel.count(),0,'Wrong ticket/request/workflow cannot populate the banner');
  emit(identity);
  await panel.waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>runInFlight),true,'Banner arrives before final draft');
  assert.equal(await page.locator('#output .copy-card').count(),0,'Context is not a completed/copyable draft');
  assert.equal(await panel.getByRole('link',{name:'Alex Example ↗'}).getAttribute('href'),customer);
  assert.match(await panel.textContent(),/Stage not provided/,'Unknown stage is not guessed');
  assert.equal(await panel.locator('[data-record-kind="customer"] > .ticket-record-label').textContent(),'Role not confirmed','Missing role is an explicit evidence gap');
  assert.match(await panel.textContent(),/Drafting continues/);
  emit(context);
  await page.waitForFunction(()=>document.querySelector('.ticket-record-stage-value')?.textContent==='Finalizing');
  assert.equal(await panel.count(),1,'An updated snapshot replaces the same banner');
  assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-stage-tone'),'finalizing');
  assert.equal(await panel.locator('[data-record-kind="customer"] > span:first-child').textContent(),'Seller');
  emit(context+'\nContact role: Agent');
  await page.waitForFunction(()=>document.querySelector('[data-record-kind="customer"] > span:first-child')?.textContent==='Agent');
  await page.locator('#query').fill('Unsent original-ticket follow-up.');
  await page.evaluate(id=>openTicket(id),ids[1]);
  assert.equal(await panel.count(),0);
  emit(context.replace('Finalizing','Accepted'));
  await page.evaluate(()=>Promise.resolve());
  assert.equal(await panel.count(),0,'Background updates cannot touch another ticket');
  await page.evaluate(id=>openTicket(id),ids[0]);
  await panel.waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('.ticket-record-stage-value')?.textContent==='Accepted');
  assert.equal(await page.locator('#query').inputValue(),'Unsent original-ticket follow-up.');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'Reopening does not start another draft');
  finish();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.equal(await panel.getAttribute('data-record-context-preview'),null,'Final result owns its own context');
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),'Synthetic customer reply.');
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),'Synthetic internal note.');
  // A revision preserves the old copy boxes and unsaved composer while only
  // its banner updates. This same receiver is used by background auto-drafts.
  await page.locator('#query').fill('Rewrite the reply to be shorter.');await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight&&document.querySelector('#work-stage')?.textContent==='Reading matched records');
  const before=await page.locator('#output .copy-card pre').allTextContents();
  emit(context.replace('Finalizing','Accepted'));
  await page.waitForFunction(()=>document.querySelector('[data-record-context-preview="true"] .ticket-record-stage-value')?.textContent==='Accepted');
  assert.deepEqual(await page.locator('#output .copy-card pre').allTextContents(),before);
  await page.locator('#query').fill('Keep this unsent revision follow-up.');
  finish();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent revision follow-up.');
  assert.equal(calls.some(call=>call.path==='/api/opshub-links'),false,'Preview triggers no lookups');
  assert.deepEqual(errors,[]);
  console.log('PASS: early identity/stage snapshots, request binding, background/navigation isolation, draft/edit preservation, no extra reads or mutations.');
}finally{
  for(const {res} of pending.values())res.end();
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
