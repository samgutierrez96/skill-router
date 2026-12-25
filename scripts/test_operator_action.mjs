// Full page, isolated origin and synthetic drafts. No provider or working browser.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const number='5123456', requests=[], errors=[];
const pair=(reply,note)=>['```',reply,'```','','```',note,'```'].join('\n');
const first=pair('The requested tour is not yet confirmed.','Buyer supplied details.')
  +'\n\nOperator action: Verify identity in OpsHub and schedule the tour.';
const revised=pair('Your tour is scheduled.','Operator reports verification and scheduling complete.');
const offer=pair('We are reviewing your request.','Refresh and eligibility not verified.')
  +'\n\n**Follow-up required:** Review the offer refresh and assessment reuse eligibility. Records unavailable.';
const refreshed=pair('Your offer has been refreshed.','Operator reports offer refresh. Eligibility still unknown.')
  +'\n\nFollow-up required: Await the assessment decision.\nFollow-up required: Request available coverage today.';
let responseDraft=revised;
const binding={ticket_id:number,request_id:'original',draft_version:'a'.repeat(64)};
const turn=(text,request_id)=>({role:'assistant',status:'finished',request_id,incoming_id:101,text});
const chat={ticket_id:number,updated:1,running:false,turns:[turn(first,'original')],draft_binding:binding};
const ticket={ticket_id:number,status:'open',ownership:'yours',draft_allowed:true,requester_id:43,
  customer_author_ids:[43,77],incoming_id:101,latest_customer_message:{id:101,author_id:77,body:'Tomorrow at noon.'},
  comments:[{id:101,author_id:77,body:'Tomorrow at noon.',public:true}],checked_at:100};
const details={stamp:'fixture',ticket_status:'open',actor:{id:42},requester:{id:43},email:{allowed:false},
  schema:{form_id:10,fields:[],statuses:[],conditions:[]},sms:{applicable:true,allowed:false,deferred:true}};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const body=raw?JSON.parse(raw):{};requests.push({path,body});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],ticket_chat:chat});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/zendesk-status'||path==='/api/zendesk-review')Object.assign(data,{ticket,tickets:[ticket]});
    if(path==='/api/zendesk-submit'){
      assert.ok(['options','delivery_options','receipts','note_receipts','prepare'].includes(body.action));
      Object.assign(data,{ticket_id:number,actions:[]});
      if(body.action==='options')Object.assign(data,{context:details,delivery_deferred:true,values:{},system_values:{},saved_actions:[]});
      const context={...details,incoming_id:101,sms:{applicable:true,allowed:true,route:'opendoor_webhook',
        to:'+12025550109',sender:'+12025550108',merged_author_id:77,requester_id:43,incoming_id:101}};
      if(body.action==='delivery_options')Object.assign(data,{context,form_id:10});
      if(body.action==='prepare')Object.assign(data,{context,state:'ready',mode:body.selection.mode,body:body.selection.body,
        selection:body.selection,plan:{status:'solved'},approval_id:'fixture',expires_at:Date.now()/1000+300});
    }
    if(path==='/api/run'){
      assert.equal(body.ticket_id,number);assert.deepEqual(body.ticket_draft_binding,chat.draft_binding);
      assert.match(body.query,/Draft only: do not send, post/);
      chat.turns.push({...turn(responseDraft,body.request_id),draft_edit:true,draft_edit_draft:true});
      chat.updated++;chat.draft_binding={ticket_id:number,request_id:body.request_id,draft_version:String(chat.updated).repeat(64)};
      Object.assign(data,{ticket_id:number,route:'zendesk',ticket_chat:chat,result:responseDraft,draft_edit:true,draft_edit_draft:true});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1370,height:690}});page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin);await page.waitForFunction(()=>requestRuns.ticketHistory?.length===1);
  await page.evaluate(id=>openTicket(id),number);
  const banner=page.locator('[data-operator-action]'), button=banner.locator('button');
  await button.waitFor();assert.match(await banner.innerText(),/Verify identity in OpsHub/);
  assert.ok((await banner.boundingBox()).height<=64,'A short task should fit in a compact row');
  assert.match(await button.getAttribute('aria-description'),/Nothing is sent/);
  assert.doesNotMatch(await banner.innerText(),/Nothing is sent/);
  assert.doesNotMatch((await page.locator('.copy-card pre').allTextContents()).join(' '),/Operator action/);
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]')?.value==='sms_reply');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  const runs=()=>requests.filter(r=>r.path==='/api/run');
  await page.evaluate(()=>{ticketChatFor({ticket_id:activeTicket}).draft_binding.draft_version='stale';});
  await button.click();assert.equal(runs().length,0);
  assert.match(await banner.innerText(),/Nothing changed/);
  await page.evaluate(()=>{ticketChatFor({ticket_id:activeTicket}).draft_binding.draft_version='a'.repeat(64);
    input.value='Keep my unsent text';});
  await button.evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('[data-deliverable="customer-reply"] pre')?.textContent.includes('tour is scheduled'));
  assert.equal(runs().length,1);assert.equal(await banner.count(),0);
  assert.match(runs()[0].body.query,/I completed the Operator action/);
  assert.equal(await page.evaluate(()=>input.value),'Keep my unsent text');
  await page.locator('[data-submit-prepare]').click();
  await page.getByRole('heading',{name:'Review SMS reply'}).waitFor();
  const prepared=requests.find(r=>r.body.action==='prepare').body.selection;
  assert.deepEqual(prepared.merged_sms,{incoming_id:101,merged_author_id:77,requester_id:43});
  assert.equal(prepared.body,'Your tour is scheduled.');
  await page.keyboard.press('Escape');
  for(const text of [pair('Operator action: quoted text','Note'),pair('Corrected privacy link.','No outside action.'),
      first+'\nOperator action: Another task.',pair('Reply','Note')+'\n\n> Operator action: quoted text']){
    await page.evaluate(text=>renderOutput(text,'zendesk'),text);assert.equal(await banner.count(),0);
  }
  const direct=pair('The disclosure was requested. You can call the agent at 202-555-0101.',
    'Disclosure request open. Listing agent contact confirmed.');
  const legacyWait="Follow-up required: Check for the completed seller's disclosure before sending it.";
  for(const tail of ['Status only: Waiting',legacyWait]){
    await page.evaluate(text=>renderOutput(text,'zendesk'),direct+'\n\n'+tail);
    assert.equal(await page.locator('[data-ticket-waiting]').count(),1);
    assert.equal(await page.locator('[data-follow-up-required]').count(),0);
    assert.doesNotMatch(await page.evaluate(()=>currentOutput()),/Status only|Follow-up required/);
  }
  const callback='Ask the listing agent to call the buyer.';
  await page.evaluate(text=>renderOutput(text,'zendesk'),
    direct+'\n\nOperator action: '+callback+'\nStatus only: Waiting');
  assert.equal(await page.locator('[data-ticket-waiting]').count(),1);
  assert.equal(await page.locator('[data-follow-up-required]').count(),1);
  assert.ok((await banner.innerText()).includes(callback));
  for(const step of ['Attach the verified disclosure to the email.', 'File a seller disclosure request in OpsHub.']){
    await page.evaluate(text=>renderOutput(text,'zendesk'),pair('Reply','Note')+'\n\nOperator action: '+step);
    assert.equal(await page.locator('[data-ticket-waiting]').count(),0);
    assert.ok((await banner.innerText()).includes(step));
  }
  // Reopen an older saved follow-up without running a new draft or using a live ticket.
  chat.turns=[turn(offer+'\n'+legacyWait,'offer')];chat.updated++;
  chat.draft_binding={...binding,request_id:'offer',draft_version:'c'.repeat(64)};
  responseDraft=refreshed;
  await page.reload();await page.waitForFunction(()=>requestRuns.ticketHistory?.length===1);
  await page.evaluate(id=>openTicket(id),number);
  const refresh=page.getByRole('button',{name:'I refreshed the offer · Update drafts'});
  await refresh.waitFor();
  assert.equal(await page.locator('[data-follow-up-required]').count(),1);
  assert.equal(await page.locator('[data-ticket-waiting]').count(),1);
  await page.setViewportSize({width:390,height:720});
  assert.ok(await banner.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'No overflow on narrow screens');
  await page.setViewportSize({width:1370,height:690});
  assert.equal(runs().length,1);
  assert.match(await banner.innerText(),/assessment reuse eligibility/);
  assert.doesNotMatch((await page.locator('.copy-card pre').allTextContents()).join(' '),/Follow-up required/);
  await page.evaluate(()=>{input.value='Keep this too';ticketChatFor({ticket_id:activeTicket}).draft_binding.draft_version='changed';});
  await refresh.click();assert.equal(runs().length,1);
  await page.evaluate(()=>{ticketChatFor({ticket_id:activeTicket}).draft_binding.draft_version='c'.repeat(64);});
  await refresh.evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('[data-deliverable="internal-note"] pre')?.textContent.includes('Eligibility still unknown'));
  assert.equal(runs().length,2);assert.equal(await refresh.count(),0);
  assert.match(runs()[1].body.query,/I refreshed the offer.*only the refresh/);
  assert.doesNotMatch(runs()[1].body.query,/Records unavailable|assessment reuse eligibility/);
  assert.equal(await page.evaluate(()=>input.value),'Keep this too');
  const reminders=page.locator('[data-follow-up-required]');
  assert.equal(await reminders.count(),2);
  assert.equal(await reminders.first().locator('button').count(),0);
  assert.match(await banner.innerText(),/Request available coverage/);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  responseDraft=pair('Your request is in review.','Coverage requested.')+'\n\nFollow-up required: Waiting for the team.';
  await button.click();
  await page.waitForFunction(()=>document.querySelector('[data-follow-up-required]')?.textContent.includes('Waiting for the team'));
  assert.equal(runs().length,3);assert.match(runs()[2].body.query,/Follow-up required line 2/);
  assert.doesNotMatch(runs()[2].body.query,/Request available coverage/);
  assert.equal(await reminders.locator('button').count(),0);
  const unbound=pair('Other reply','Other note')+'\n\nFollow-up required: Refresh the offer.';
  await page.evaluate(text=>renderOutput(text,'zendesk'),unbound);
  assert.equal(await reminders.count(),1);assert.equal(await reminders.locator('button').count(),0);
  await page.evaluate(text=>renderOutput(text,'zendesk'),first+'\nFollow-up required: Request is pending.');
  assert.equal(await reminders.count(),2);assert.equal(await banner.count(),1);
  assert.match(await banner.innerText(),/Verify identity/);
  for(const text of [pair('Follow-up required: Refresh the offer.','Note'),pair('Reply','Note')+'\n\n> Follow-up required: Review the request.']){
    await page.evaluate(text=>renderOutput(text,'zendesk'),text);assert.equal(await reminders.count(),0);
  }
  assert.deepEqual(errors,[]);assert.equal(runs().length,3);
  console.log('PASS: operator and follow-up confirmations revise only the bound drafts, retain independent checks and composer text, and never send.');
}finally{await browser.close();server.close();}
