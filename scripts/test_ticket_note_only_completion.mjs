// Actual page, fictional records, fresh isolated browser and loopback transport.
// No production app, customer data, model calls, sends, posts or history repairs.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticket='5123456',other='5123457',calls=[],errors=[];
let ticketStatus='solved',unavailable=false;
const reply='Synthetic saved reply that was never submitted.';
const privateNote='Synthetic internal draft. No escalation or work-order submission is verified.';
const pair='```\n'+reply+'\n```\n\n```\n'+privateNote+'\n```';
const postedBody='Property Address: 123 Example St\n\nReason for Call: Synthetic inquiry.';
const note={version:1,ticket_id:ticket,context_version:'synthetic-version',origin_request_id:'synthetic-note-check',
  state:'confirmed',checked_at:Date.now()/1000,valid_until:Date.now()/1000+3600,
  message:'Existing OpsHub note verified. Nothing was posted again.',posted_body:postedBody,
  receipt:{note_id:'synthetic-posted-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-caller',body_sha256:'a'.repeat(64)}};
const chats=[{ticket_id:ticket,context_version:'synthetic-version',instruction_mode:'project-native-v1',has_session:true,running:false,updated:1,
  opshub_note_status:note,turns:[{role:'assistant',text:pair,status:'finished',request_id:'synthetic-draft'},
    {role:'assistant',text:'Original note verified.',context_only:true,status:'finished',request_id:note.origin_request_id}]},
  {ticket_id:other,context_version:'synthetic-other',has_session:true,running:false,updated:1,turns:[]}];
const runs=[{id:'synthetic-draft',route:'zendesk',ticketId:ticket,state:'finished',createdAt:1,updatedAt:1,
  query:'Synthetic note-only ticket',data:{route:'zendesk',ticket_id:ticket,status:'finished',result:pair}}];
const context=()=>({ticket_status:ticketStatus,incoming_id:20,subject:'Synthetic inquiry',email:{allowed:true},
  schema:{fields:[],conditions:[],statuses:[]}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_opshub_note_verification_v1:true,
      ticket_escalation_request_boundary_v2:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs,ticket_history:chats,preferences:{}});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)});
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,
      status:ticket_id===ticket?ticketStatus:'open',label:ticket_id===ticket?ticketStatus.replace(/^./,s=>s.toUpperCase()):'Open',
      available:!unavailable,ownership:'yours'}));
    else if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,
      context:context(),values:{},system_values:{status:ticketStatus},saved_actions:[]});
    else if(path==='/api/zendesk-submit'&&payload.action==='receipts')data.actions=[];
    else if(path==='/api/ticket-note-status')Object.assign(data,{read_only:true,ticket_id:ticket,
      context_version:'synthetic-version',opshub_note_status:note});
    else if(path==='/api/zendesk-review'){
      if(payload.action==='read')data.ticket={ticket_id:payload.ticket_id,status:ticketStatus};
      else Object.assign(data,{tickets:[],saved_tickets:chats,has_more:false});
    }
    else if(path==='/api/run'||path==='/api/zendesk-submit'||/correction|stop|resume/.test(path)){
      res.writeHead(409,{'Content-Type':'application/json'});
      res.end(JSON.stringify({status:'error',message:'Unexpected action in a read-only display fixture.'}));return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(file!=='index.html'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const session=await browser.newContext();
  await session.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await session.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns.ticketHistory?.length===2);
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  const completion=page.locator('[data-ticket-completion]'),notePanel=page.locator('#ticket-note-status');
  const row=page.locator(`[data-conversation-key="ticket:${ticket}"]`);
  const unsent=page.locator('[data-ticket-reply-unsent]');
  await unsent.waitFor();
  await page.waitForFunction(()=>document.querySelector('#ticket-note-status')?.dataset.state==='confirmed');
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'A solved ticket with the saved reply unsent is not complete');
  assert.match(await unsent.innerText(),/Solved in Zendesk · customer reply not verified/);
  assert.match(await notePanel.innerText(),/✓ OpsHub note verified/);
  assert.match(await row.innerText(),/OpsHub note.*Verified in OpsHub/s);
  assert.equal(await row.locator('[data-workflow="escalations"]').count(),0);
  assert.equal(await page.locator('#escalation-controls').isVisible(),false);
  assert.equal(await page.locator('#ticket-escalate').isVisible(),false);
  assert.equal(await page.locator('[data-next-open]').isVisible(),false,'The unsent reply stays the open action, not another ticket');
  assert.ok(await page.locator('#output .copy-card:visible').count()>=1,'The unsent draft stays visible');
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),[],
    'A posted OpsHub note and Solved status never invent a customer-send or internal-note receipt');
  await page.locator('#query').fill('Preserve my unsent follow-up.');
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),reply);
  assert.match(await unsent.innerText(),/missing receipt does not prove the reply was not sent/);
  assert.equal(await page.locator('#query').inputValue(),'Preserve my unsent follow-up.');
  const refresh=()=>page.evaluate(()=>refreshTicketStatuses(true));
  ticketStatus='closed';await refresh();
  assert.match(await unsent.innerText(),/Closed in Zendesk · customer reply not verified/);
  assert.equal(await page.locator('#escalation-controls').isVisible(),false);
  await page.evaluate(()=>{selectedXaRoute='xa-quick-slack';syncWorkspace();});
  assert.equal(await page.locator('#escalation-controls').isVisible(),true,
    'A separately selected Escalations workflow retains its own controls');
  await page.evaluate(()=>{selectedXaRoute=null;syncWorkspace();});
  assert.equal(await page.locator('#escalation-controls').isVisible(),false);
  for(const theme of ['light','dark'])for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.locator('.conversation-body').evaluate(node=>{node.scrollTop=0;});
    assert.equal(await unsent.isVisible(),true);assert.equal(await notePanel.isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.NOTE_ONLY_COMPLETION_SCREENSHOTS)await page.screenshot({path:await artifactPath(`note-only-${theme}-${width}.png`),animations:'disabled'});
  }
  // A status-only display refresh never navigates, rewrites drafts or submits.
  assert.equal(await page.evaluate(()=>activeTicket),ticket);
  assert.equal(await page.locator('#query').inputValue(),'Preserve my unsent follow-up.');
  ticketStatus='open';await refresh();
  await page.waitForFunction(()=>!document.querySelector('[data-ticket-completion]')&&!document.querySelector('[data-ticket-reply-unsent]'));
  assert.equal(await page.locator('#escalation-controls').isVisible(),true,'Real action controls return for an open ticket');
  assert.equal(await page.locator('#ticket-escalate').isVisible(),true);
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),reply);
  assert.equal(await notePanel.getAttribute('data-state'),'confirmed','Reopening cannot erase the independent verified note');
  ticketStatus='solved';await refresh();await unsent.waitFor();
  unavailable=true;await refresh();
  assert.equal(await completion.count(),0,'Unavailable live status does not establish ticket completion');
  assert.equal(await unsent.count(),0,'Unavailable live status cannot keep the unsent blocker either');
  assert.equal(calls.filter(call=>call.path==='/api/run'||/correction|stop|resume/.test(call.path)).length,0);
  assert.ok(calls.filter(call=>call.path==='/api/zendesk-submit').every(call=>['options','receipts'].includes(call.payload.action)));
  assert.deepEqual(errors,[]);
  console.log('PASS: note-only Solved/Closed unsent-reply blocker, no false escalation, independent note/send evidence, preserved drafts/composer, reopen/unavailable status, two themes/widths and zero actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
