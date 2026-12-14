// Actual UI, synthetic tickets and an isolated headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const History=createRequire(import.meta.url)('../history-view.js');
const number='5123456',old='5123457',other='5123458',customer='00000000-0000-4000-8000-000000000042';
const url=id=>`https://opendoor.zendesk.com/agent/tickets/${id}`;
const pair=note=>'```\nDRAFT SENTINEL: a customer reply.\n```\n\n```\n'+note+'\n```';
const saved=pair('Previously answered in '+url(old))+`\n\nMerge unavailable: Related ticket ${url(old)} is Closed and cannot be a merge source or destination.`;
assert.deepEqual(History.ticketHistoryLinks(saved,number),[old]);
assert.deepEqual(History.ticketHistoryLinks(pair('Historical context at '+url(old)),number),[old]);
assert.deepEqual(History.ticketHistoryLinks('```\nCustomer quoted '+url(other)+'\n```\n\n```\nNo historical reference.\n```',number),[]);
assert.deepEqual(History.ticketHistoryLinks(pair('> Quoted '+url(other)),number),[]);
assert.deepEqual(History.ticketHistoryLinks(pair(url(number)+' '+url(old)+' '+url(old)),number),[old]);
assert.deepEqual(History.ticketHistoryLinks(pair(url(old)+'.evil/path https://example.invalid/agent/tickets/'+other),number),[]);
assert.deepEqual(History.ticketHistoryLinks(pair('No links.')+`\n\nPossible ticket merge: #${number} → #${old}.`,number),[old]);
const comment=(id,author_id,body,created_at,extra={})=>({id,author_id,body,created_at,public:true,...extra});
const latest=comment(11,42,'Current customer question','2026-11-30T16:00:00Z');
let contact='alex@example.invalid';
const ticket=id=>({ticket_id:id,status:'open',requester_id:42,requester_name:'Alex Example',
  requester_email:contact,requester_phone:'+12025550142',customer_author_ids:[42],
  ownership:'yours',draft_allowed:true,checked_at:Date.now()/1000,comments:[latest],incoming_id:11,latest_customer_message:latest});
const historical=id=>({ticket_id:id,status:'closed',requester_id:42,requester_name:'Alex Example',
  read_only:true,customer_author_ids:[42],omitted_comments:1,comments:[
    comment(11,42,'Historical customer question <script>inert</script>','2026-11-28T15:00:00Z'),
    comment(12,43,'Historical public answer','2026-11-28T15:01:00Z',{truncated:true})]});
const historyResponse=payload=>({status:'finished',read_only:true,ticket_id:payload.ticket_id,requester_id:42,
  requester_email:contact,requester_phone:'+12025550142',related_ticket_ids:payload.related_ticket_ids,
  tickets:payload.related_ticket_ids.map(historical),unavailable:[]});
let transform=value=>value,hold=null;
const calls=[],blocked=[],errors=[];
const chat=id=>({ticket_id:id,has_session:true,running:false,instruction_mode:'project-native-v1',
  updated:Date.now()/1000,context_version:'a'.repeat(20),ticket_review:ticket(id),
  turns:[{role:'assistant',status:'finished',text:id===number?saved:pair('No older ticket referenced.'),incoming_id:11}]});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,reply_thread_rail:true});
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat(number),chat(other)]});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat(number),chat(other)],ticket_chat:chat(payload.ticket_id||number)});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',available:true,ownership:'yours'}));
    else if(path==='/api/zendesk-review'&&payload.action==='read')data.ticket=ticket(payload.ticket_id);
    else if(path==='/api/zendesk-review'&&payload.action==='discover')Object.assign(data,{tickets:[],saved_tickets:[],has_more:false});
    else if(path==='/api/zendesk-review'&&payload.action==='activity')data.tickets=[];
    else if(path==='/api/zendesk-review'&&payload.action==='related-threads'){
      const response=transform(historyResponse(payload));
      if(hold)await hold;
      data=response;
    }else if(path==='/api/zendesk-review'&&payload.action==='opshub-thread')Object.assign(data,{
      ticket_id:payload.ticket_id,requester_id:42,requester_email:contact,requester_phone:'+12025550142',
      connection_status:'connected',customer_id:customer,checked_at:Date.now()/1000,messages:[{
        id:'sms-history',source:'opshub',direction:'outbound',body:'Verified earlier OpsHub text',
        created_at:'2026-11-29T15:00:00Z',delivery_status:'delivered',sender_name:'Taylor Example'}]});
    else if(path==='/api/zendesk-submit'&&payload.action==='receipts')Object.assign(data,{ticket_id:payload.ticket_id,actions:[]});
    else if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,values:{},
      system_values:{status:'open'},saved_actions:[],context:{ticket_status:'open',email:{allowed:false,reason:'Synthetic fixture'},schema:{fields:[],conditions:[],statuses:[]}}});
    else if(path==='/api/zendesk-merge'&&payload.action==='gate')data.gate=null;
    else {blocked.push({path,payload});res.writeHead(409,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Fixture blocked an operational request.'}));return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z][a-z-]*\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const started=performance.now(),browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),origin=`http://127.0.0.1:${server.address().port}`;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);
  await page.waitForFunction(()=>TicketReview?.instance);
  await page.evaluate(id=>openTicket(id),number);
  const rail=page.locator('#thread-rail-scroll');
  await rail.getByText('Historical public answer',{exact:true}).waitFor();
  await rail.getByText('Verified earlier OpsHub text',{exact:true}).waitFor();
  assert.deepEqual(await rail.locator('.ticket-chat-message').evaluateAll(nodes=>nodes.map(row=>row.dataset.messageId)),['11','12','sms-history','11']);
  assert.equal(await rail.locator('.ticket-chat-message[data-ticket-id="'+old+'"]').count(),2,'Closed history renders once, even if comment IDs overlap');
  assert.equal(await rail.locator('.ticket-chat-latest').count(),1,'Only the original ticket retains the reply-target marker');
  assert.match(await rail.locator('.ticket-chat-latest').locator('..').innerText(),/Current customer question/);
  assert.equal(await rail.locator('a.ticket-chat-source').first().getAttribute('href'),url(old));
  assert.match(await rail.locator('a.ticket-chat-source').first().innerText(),/closed/i);
  assert.equal(await rail.locator('.ticket-chat-full a').getAttribute('href'),url(old),'Truncated historical messages link to their own ticket');
  assert.match(await rail.innerText(),/Some earlier history is not included/);
  assert.doesNotMatch(await rail.innerText(),/DRAFT SENTINEL/);
  assert.equal(await rail.locator('script').count(),0);
  assert.match(await page.locator('[data-ticket-merge-blocker]').innerText(),/Merge unavailable/);
  assert.equal(await page.locator('[data-ticket-merge-blocker] [data-merge-open]').count(),0,'History never re-enables a blocked merge');
  const reads=()=>calls.filter(row=>row.payload.action==='related-threads').length,before=reads();
  await page.evaluate(()=>TicketReview.instance.refreshActions());
  assert.equal(reads(),before,'An unchanged display does not refetch history');
  await page.locator('#query').fill('Synthetic unsent text');
  for(const width of [1500,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1000});await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
    if(width<1200)await page.waitForFunction(()=>document.querySelector('#ticket-incoming .ticket-chat'));
    const surface=width<1200?page.locator('#ticket-incoming .ticket-chat'):rail;
    assert.match(await surface.textContent(),/Historical public answer/);
    assert.match(await surface.textContent(),/Verified earlier OpsHub text/);
    assert.equal(await surface.evaluate(node=>node.scrollWidth>node.clientWidth),false);
    assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent text');
  }
  await page.setViewportSize({width:1500,height:1000});
  await page.waitForFunction(()=>document.querySelector('#thread-rail-scroll .ticket-chat-message[data-ticket-id="5123457"]'));
  const screenshot=await artifactPath('closed-ticket-conversation-history.png');
  await page.screenshot({path:screenshot,animations:'disabled'});console.log('Synthetic screenshot: '+screenshot);

  // Reject incorrect root identity and source IDs. Retry remains a read only.
  let revision=Date.now()+10000,caseNumber=0;
  for(const alter of [data=>({...data,requester_id:99}),data=>({...data,ticket_id:other}),
    data=>({...data,tickets:[{...data.tickets[0],ticket_id:other}]})]){
    transform=alter;contact=`changed-${++caseNumber}@example.invalid`;
    // Force a fresh read after the already-connected cache, using a new contact key.
    await page.evaluate(value=>TicketReview.instance.showIdentity(value),{...ticket(number),checked_at:++revision});
    await rail.getByRole('button',{name:'Retry linked history',exact:true}).waitFor();
    assert.equal(await rail.locator('[data-ticket-id="'+old+'"]').count(),0);
    assert.match(await rail.innerText(),/did not match/);
    // The explicit retry must never become a workflow/merge/send action.
    const count=reads();await rail.getByRole('button',{name:'Retry linked history',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-related-history] button'));
    assert.equal(reads(),count+1);
  }

  // Verified OpsHub contact is sufficient even if this ticket has no inbound
  // public message (including a closed record); no reply is inferred from SMS.
  contact='no-inbound@example.invalid';transform=value=>value;
  await page.evaluate(value=>TicketReview.instance.showIdentity(value),{...ticket(number),status:'closed',
    latest_customer_message:null,incoming_id:null,comments:[],checked_at:++revision});
  await rail.getByText('Verified earlier OpsHub text',{exact:true}).waitFor();
  assert.equal(await rail.locator('.ticket-chat-latest').count(),0);
  assert.equal(await page.locator('[data-incoming-draft]:visible').count(),0);

  // A delayed read cannot populate another ticket or overwrite its composer.
  transform=value=>value;let release;hold=new Promise(resolve=>{release=resolve;});
  await page.evaluate(({number,other})=>TicketReview.instance.setRelatedTickets(number,[other]),{number,other});
  await page.waitForFunction(()=>document.querySelector('[data-related-history]')?.innerText.includes('Loading'));
  const pendingReads=reads();await page.evaluate(id=>openTicket(id),other);
  await page.waitForFunction(id=>!ticketsLoading&&activeTicket===id,other);
  await page.locator('#query').fill('Other ticket unsent work');release();hold=null;
  await page.waitForFunction(id=>document.querySelector('#thread-rail-title')?.innerText.includes(id),other);
  assert.doesNotMatch(await rail.innerText(),/Historical public answer/);
  assert.equal(await page.locator('#query').inputValue(),'Other ticket unsent work');
  assert.ok(reads()>=pendingReads);
  assert.deepEqual(blocked,[],'No generation, merge, send, saved-chat write or operational endpoint is called');
  assert.deepEqual(errors,[]);
  console.log(`PASS: closed linked history + OpsHub, namespaced IDs, original reply target, identity guards, source links, stale reads, mobile/themes and no writes (${Math.round(performance.now()-started)} ms, isolated browser).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
