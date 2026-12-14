// Recording-shaped loading order using synthetic records only. No live app,
// customer fixtures, existing browser, external connector or operational action.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457','5123458','5123459'],calls=[],errors=[],held=new Map();
const reply='Synthetic reply already recorded on this ticket.';
const context=id=>({ticket_status:'solved',stamp:'fixture-'+id,incoming_id:20,
  subject:'Synthetic request',actor:{id:43,name:'Fixture Agent'},requester:{id:42},
  email:{allowed:true,to:[],cc:[],followers:[]},sms:{allowed:false,applicable:false},
  schema:{form_id:10,form_name:'Fixture',fields:[],conditions:[],statuses:[]}});
const confirmed={ticket_id:ids[0],approval_id:'synthetic-confirmed',state:'confirmed',mode:'email_reply',
  body:reply,selection:{mode:'email_reply',body:reply},context:context(ids[0]),plan:{status:'solved'},
  ticket_update_verified:true,comment_id:21,audit_id:100,delivery_state:'not_verified'};
const pending={...confirmed,ticket_id:ids[1],approval_id:'synthetic-pending',context:context(ids[1]),
  state:'unconfirmed',mode:'sms_reply',selection:{mode:'sms_reply',body:reply},delivery_state:'sms_webhook_unconfirmed',
  blocker:'Reply recorded in Zendesk. SMS handoff is not yet confirmed. Do not resend.'};
const actions=id=>id===ids[0]?[confirmed]:id===ids[1]?[pending]:[];
const draft=`<div class="copy-card" data-deliverable="customer-reply"><pre>${reply}</pre></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic private note.</pre></div>`;
const inbound={id:20,author_id:42,body:'Synthetic question.',created_at:'2026-12-10T16:00:00Z'};
const evidence=id=>({ticket_id:id,requester_id:42,customer_author_ids:[42],read_only:true,checked_at:Date.now()/1000,
  latest_customer_message:inbound,comments:[{id:21,author_id:43,body:reply,public:true,truncated:false,created_at:'2026-12-10T16:01:00Z'}]});
const html=`<!doctype html><meta charset="utf-8"><div id="output">${draft}</div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'${ids[0]}',renderedTicket:'${ids[0]}',version:1,draftIncomingId:20,ticketStatus:{status:'solved'}};
window.instance=TicketSubmit.create({document,current:()=>view,request:async payload=>{
const response=await fetch('/api',{method:'POST',body:JSON.stringify(payload)});return response.json();}});
</script>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=JSON.parse(raw);calls.push(payload);
    assert(['options','receipts','delivery_options'].includes(payload.action),'Loading saved work must never prepare, submit or verify a write');
    const id=payload.ticket_id;let data={status:'finished',ticket_id:id};
    if(payload.action==='options'){
      await new Promise(resolve=>held.set(id,resolve));
      data={...data,context:context(id),values:{},system_values:{status:'solved'},saved_actions:actions(id)};
    }else if(payload.action==='receipts')data.actions=actions(id);
    else data={...data,form_id:10,context:context(id)};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  if(req.url==='/ticket-submit.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../ticket-submit.js',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.setDefaultTimeout(6000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const select=async(index,conversationEvidence=null)=>page.evaluate(({ticket,version,conversationEvidence})=>{
    view={...view,ticket,renderedTicket:ticket,version,conversationEvidence};instance.attach();
  },{ticket:ids[index],version:index+1,conversationEvidence});
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.locator('.ticket-submit-completed').waitFor();
  assert(held.has(ids[0]),'The form must still be held while the confirmed local receipt settles the display');
  assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-reply-checking]').count(),0);
  assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),['customer-reply']);

  await select(1);await page.locator('[data-ticket-verify]').waitFor({state:'visible'});
  assert(held.has(ids[1]));
  assert.match(await page.locator('[data-ticket-submission-outcome]').innerText(),/Reply saved.*SMS handoff unconfirmed/s);
  assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-reply-checking],[data-ticket-completion]').count(),0);
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);

  await select(2,evidence(ids[2]));await page.locator('[data-ticket-reply-checking]').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-submission-outcome]').count(),0);
  assert.match(await page.locator('[data-ticket-reply-checking]').innerText(),/Checking saved reply status/);
  assert.equal(await page.evaluate(()=>instance.draftDeliveryState().loading),true,
    'No Router receipt plus an unresolved manual read-back is checking, not Not sent');
  await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.disabled);
  while(!held.has(ids[2]))await new Promise(resolve=>setTimeout(resolve,5));
  held.get(ids[2])();held.delete(ids[2]);
  await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-checking],[data-ticket-reply-unsent]').count(),0);

  await select(3);await page.locator('[data-ticket-reply-checking]').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0,'A new ticket is not warned before its evidence loads');
  while(!held.has(ids[3]))await new Promise(resolve=>setTimeout(resolve,5));
  held.get(ids[3])();held.delete(ids[3]);
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-checking]').count(),0,'A genuinely unmatched draft becomes unverified only after loading finishes');
  // Previously selected responses finish afterward without changing this ticket.
  for(const release of held.values())release();held.clear();
  await page.waitForTimeout(50);
  assert.equal(await page.locator('[data-ticket-submission-outcome],[data-ticket-completion]').count(),0);
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),new RegExp(ids[3]));
  assert.deepEqual(errors,[]);
  console.log('PASS: confirmed Router send, pending Router SMS, manual Zendesk read-back and genuinely unmatched draft remain distinct before/after slow forms; no actions.');
}finally{for(const release of held.values())release();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
