// Actual page, synthetic connector evidence and isolated headless browser only.
// No production customer state, operating browser, model or external request.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const first='5123456',second='5123457',calls=[],errors=[],now=Date.now()/1000;
const reply='Synthetic reply with the requested document.';
const text='```\n'+reply+'\n```\n\n```\nSynthetic private note.\n```';
const ids=[first,second];
const chats=ids.map(ticket_id=>({ticket_id,running:false,has_session:true,instruction_mode:'project-native-v1',updated:now,
  turns:[{role:'user',request_id:'request-'+ticket_id,text:'Synthetic request.'},
    {role:'assistant',request_id:'request-'+ticket_id,status:'finished',text,incoming_id:20,at:now}]}));
const context=id=>({ticket_status:'solved',incoming_id:20,stamp:'fixture-'+id,actor:{id:43,name:'Test Agent'},requester:{id:42},
  email:{allowed:true,to:[],cc:[],followers:[]},sms:{allowed:false,applicable:false},
  schema:{form_id:10,form_name:'Fixture',fields:[],conditions:[],statuses:[]}});
const receipt={ticket_id:first,approval_id:'synthetic-sms',state:'unconfirmed',mode:'sms_reply',body:reply,
  selection:{mode:'sms_reply',body:reply},context:context(first),plan:{status:'solved'},
  ticket_update_verified:true,comment_id:21,audit_id:100,delivery_state:'sms_webhook_unconfirmed',
  blocker:'Reply and ticket changes verified in Zendesk. SMS handoff is not yet confirmed. Do not resend.'};
const inbound={id:20,author_id:42,body:'Synthetic question.',public:true,created_at:'2026-12-10T16:00:00Z'};
let manualSent=false,wrongTicket=false,history=[],later=[];
const ticket=id=>({ticket_id:wrongTicket&&id===second?first:id,status:'solved',requester_id:42,
  ownership:'yours',draft_allowed:true,read_only:true,checked_at:Date.now()/1000,
  customer_author_ids:[42],incoming_id:manualSent||later.some(row=>row.public)?null:20,latest_customer_message:inbound,
  comments:[...history,inbound,...later,...(manualSent?[{id:21,author_id:43,public:true,body:reply,truncated:false,
    created_at:'2026-12-10T16:01:00Z'}]:[])]});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    assert.notEqual(path,'/api/run','A message/status refresh cannot start a model or workflow');
    let data={status:'finished',tickets:[],saved_tickets:[],actions:[]};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:chats});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,ticket_chat:chats.find(row=>row.ticket_id===payload.ticket_id)});
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,status:'solved',label:'Solved',available:true,ownership:'yours'}));
    else if(path==='/api/zendesk-review'&&payload.action==='read')data.ticket=ticket(payload.ticket_id);
    else if(path==='/api/zendesk-submit'){
      assert(['options','delivery_options','receipts'].includes(payload.action),'Read-back may never submit or replay a write');
      Object.assign(data,{ticket_id:payload.ticket_id});
      if(payload.action==='options')Object.assign(data,{context:{...context(payload.ticket_id),incoming_id:null},
        delivery_deferred:true,values:{},system_values:{status:'solved',assignee_id:44},saved_actions:payload.ticket_id===first?[receipt]:[]});
      else if(payload.action==='delivery_options')Object.assign(data,{form_id:10,context:context(payload.ticket_id)});
      else data.actions=payload.ticket_id===first?[receipt]:[];
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({locale:'en-US',timezoneId:'America/New_York'});page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);await page.waitForFunction(()=>TicketReview.instance&&requestRuns.ticketHistory?.length===2);
  await page.evaluate(id=>openTicket(id),first);
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0);
  assert.match(await page.locator('[data-ticket-status-summary]').innerText(),/SMS handoff unconfirmed/);
  await page.evaluate(id=>openTicket(id),second);
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  // Saved previews must not become proof, even with matching public text.
  manualSent=true;
  await page.evaluate(value=>TicketReview.instance.showIdentity(value),ticket(second));
  assert.equal(await page.locator('[data-ticket-completion]').count(),0);
  await page.locator('#query').fill('Preserve this unsent operator input.');
  wrongTicket=true;await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'Wrong-ticket evidence cannot clear the warning');
  assert.equal(await page.locator('[data-ticket-reply-history]').count(),0);
  wrongTicket=false;manualSent=false;
  history=[{...inbound,id:17,created_at:'2026-12-10T14:00:00Z'},
    {...inbound,id:18,author_id:43,body:'Earlier public response.',created_at:'2026-12-10T15:01:00Z'}];
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  const notice=page.locator('[data-ticket-reply-history]');
  await notice.waitFor();
  assert.match(await notice.innerText(),/Solved in Zendesk · You already replied/);
  assert.match(await notice.innerText(),/Dec 10.*10:01.*customer followed up/i);
  assert.match(await notice.innerText(),/this draft/i);
  assert.equal(await notice.getAttribute('role'),'status');
  assert.doesNotMatch(await page.locator('#output').innerText(),/customer reply not verified|not sent or posted|reply not sent/i);
  assert.equal(await page.locator('[data-ticket-completion]').count(),0);
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),[]);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent operator input.');
  // A solved ticket can be finished by the assigned agent without sending
  // the saved draft. A private note or an unknown participant cannot do so.
  const answer={...inbound,id:22,author_id:44,body:'The assigned agent answered.',created_at:'2026-12-10T16:03:00Z'};
  for(const change of [{public:false},{author_id:99},{truncated:true},{created_at:'2026-12-10T15:03:00Z'}]){
    later=[{...answer,...change}];await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    assert.equal(await page.locator('[data-ticket-completion]').count(),0);
  }
  for(const author_id of [44,43]){
    later=[{...answer,author_id}];await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    const complete=page.locator('[data-ticket-completion]');
    assert.equal(await complete.isVisible(),true,'Solved and answered should show normal completion');
    assert.match(await complete.innerText(),/✓ Ticket complete.*No further submission is needed/s);
    assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-reply-history]').count(),0);
    assert.equal(await page.locator('.ticket-submit-completed h3').innerText(),'✓ Done');
    assert.equal(await page.locator('[data-next-open]').isVisible(),true);
    assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
    assert.equal(await page.locator('#output .copy-card:visible').count(),0);
    await complete.getByRole('button',{name:'View previous drafts & context'}).click();
    assert.equal(await page.locator('.copy-card pre').first().innerText(),reply);
    assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),[]);
    await complete.getByRole('button',{name:'Hide previous drafts'}).click();
    assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent operator input.');
  }
  // Loading saved work directly into an already answered conversation must
  // settle the same way as receiving a later reply while the ticket is open.
  later=[answer];
  await page.locator('#query').fill('');
  await page.reload();await page.waitForFunction(()=>TicketReview.instance&&requestRuns.ticketHistory?.length===2);
  await page.evaluate(id=>openTicket(id),second);
  await page.locator('[data-ticket-completion]').waitFor();
  assert.equal(await page.locator('[data-next-open]').isVisible(),true);
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),[]);
  await page.locator('#query').fill('Preserve this unsent operator input.');
  later=[];await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'Unanswered follow-up restores the draft');
  manualSent=true;await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-submission-outcome]').count(),0);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent operator input.');
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),['customer-reply']);
  assert.equal(await page.locator('[data-ticket-verify]').isVisible(),false);
  // The independent first ticket must still retain its unresolved SMS outcome.
  await page.evaluate(id=>openTicket(id),first);
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0);
  assert.equal(await page.locator('.ticket-submit-completed').count(),0);
  assert.match(await page.locator('[data-ticket-status-summary]').innerText(),/SMS handoff unconfirmed/);
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(row=>row.path==='/api/run'||['submit','prepare','verify'].includes(row.payload.action)),false);
  console.log('PASS: standard completion after an operator or assignee response on refresh and reopen, exact draft isolation, unanswered follow-up and SMS guards, composer preservation; zero actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
