// Fresh live-message evidence joins the existing draft queue. Synthetic only.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const number='5123456', other='5123457', calls=[], errors=[], releases=[];
let incoming=101, ownership='yours', failRead=false, wrongTicket=false, wrongAuthor=false, failDraft=false;
const text=id=>'```\nSynthetic reply '+id+'.\n```\n\n```\nSynthetic internal note.\n```';
const review=()=>({ticket_id:wrongTicket?other:number,status:'open',ownership,
  draft_allowed:['yours','elsewhere','unassigned'].includes(ownership),requester_id:42,incoming_id:incoming,checked_at:Date.now()/1000,
  latest_customer_message:{id:incoming,author_id:wrongAuthor?43:42,body:'Synthetic customer message '+incoming+'.'}});
const record={ticket_id:number,running:false,updated:1,draft_incoming_id:101,
  draft_binding:{request_id:'saved'},automatic_draft_incoming_ids:[],ticket_review:review(),
  turns:[{role:'assistant',status:'finished',text:text(101),incoming_id:101,request_id:'saved',reply_check:true,reply_check_draft:true}]};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_automatic_message_drafts:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[record]});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:[record],ticket_chat:payload.ticket_id?record:undefined});
    else if(path==='/api/zendesk-review'){
      // Discovery deliberately lags behind the selected conversation's fresh
      // message read. It must not be necessary to click Draft or open the inbox.
      if(payload.action==='discover')Object.assign(data,{tickets:[{ticket_id:number,updated_at:'unchanged'}],saved_tickets:[record],has_more:false});
      else if(payload.action==='activity')data.tickets=[{ticket_id:number,available:true,reply_received:false,draft_incoming_id:101}];
      else if(payload.action==='read')data=failRead?{status:'error',message:'Synthetic read unavailable.'}
        :{...data,ticket:review(),review_id:'a'.repeat(32)};
    }else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({
      ticket_id,status:'open',label:'Open',available:true,ownership}));
    else if(path==='/api/run'){
      const id=payload.automatic_incoming_id;
      assert.equal(payload.ticket_id,number);assert.equal(payload.zendesk_review_id,'a'.repeat(32));
      assert.match(payload.query,/Draft only: do not send, post, update records/);
      record.running=true;record.automatic_draft_incoming_ids.push(id);
      await new Promise(resolve=>{releases.push(resolve);server.emit('fixture-run-received',payload);});record.running=false;
      if(failDraft)data={status:'error',ticket_id:number,message:'Synthetic failed draft.'};
      else{
        record.draft_incoming_id=id;record.draft_binding={request_id:payload.request_id};
        record.turns.push({role:'assistant',status:'finished',text:text(id),incoming_id:id,
          request_id:payload.request_id,reply_check:true,reply_check_draft:true});
        record.ticket_review=review();record.updated++;
        Object.assign(data,{ticket_id:number,ticket_chat:record,ticket_review:record.ticket_review,
          result:text(id),reply_check:true,reply_check_draft:true});
      }
    }else if(/submit|post|send/.test(path)&&!['options','receipts','note_receipts'].includes(payload.action))errors.push('Unexpected mutation: '+path);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'||path==='/index.html'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.setDefaultTimeout(7000);page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const original=window.setInterval.bind(window);window.liveTicks=[];
    window.setInterval=(fn,delay,...args)=>delay===15000
      ?(fn.name==='refreshIfVisible'&&window.liveTicks.push(fn),991):original(fn,delay,...args);
  });
  const url=`http://127.0.0.1:${server.address().port}/`;
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  await page.goto(url);
  await page.waitForFunction(()=>automaticMessageDraftsAvailable&&requestRuns.tickets?.length===1&&window.liveTicks.length===1);
  await page.evaluate(number=>openTicket(number),number);
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').dataset.refreshState==='current');
  const runs=()=>calls.filter(call=>call.path==='/api/run');
  const tick=()=>page.evaluate(()=>window.liveTicks[0]());
  const finished=id=>page.waitForFunction(id=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===id&&run.state!=='running'),id);
  assert.equal(runs().length,0,'Opening the current saved draft is read-only');
  incoming=102;const firstReceived=once(server,'fixture-run-received',{signal:AbortSignal.timeout(7000)});await tick();await firstReceived;
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===102&&!run.ticketReadPending));
  assert.equal(runs().length,1,'A new verified live message automatically drafts despite lagging inbox activity');
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'No second click while drafting');
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false,'Automatic work never asks for a redundant Draft click');
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'The previous message draft is not shown as the new reply');
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false);
  await tick();assert.equal(runs().length,1,'Display refresh and repeated polls cannot duplicate the request');
  await page.locator('#query').fill('Unsent follow-up while drafting.');
  releases.shift()();await finished(102);
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up while drafting.');
  assert.equal(await page.evaluate(()=>activeTicket),number);
  await page.locator('#query').fill('');await tick();assert.equal(runs().length,1,'Matching drafts remain read-only');
  // Fresh reads can queue while edits exist, but cannot consume/replace them.
  incoming=103;await page.locator('#query').fill('Keep this unsent text.');await tick();
  assert.equal(runs().length,1);assert.equal(await page.locator('#query').inputValue(),'Keep this unsent text.');
  await page.locator('#query').fill('');await page.evaluate(()=>outputHasEdits=true);await tick();assert.equal(runs().length,1);
  await page.evaluate(()=>outputHasEdits=false);
  const nextReceived=once(server,'fixture-run-received',{signal:AbortSignal.timeout(7000)});await tick();await nextReceived;
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===103&&!run.ticketReadPending));
  await page.evaluate(()=>startNewChat(false));releases.shift()();await finished(103);
  assert.equal(await page.evaluate(()=>activeTicket),null,'Background completion cannot select its ticket');
  await page.evaluate(number=>openTicket(number),number);
  // Unknown ownership and malformed/failed evidence cannot enqueue another message.
  incoming=104;ownership='unknown';await tick();assert.equal(runs().length,2);
  ownership='yours';failRead=true;await tick();assert.equal(runs().length,2);failRead=false;
  wrongTicket=true;await tick();assert.equal(runs().length,2);wrongTicket=false;
  wrongAuthor=true;await tick();assert.equal(runs().length,2);wrongAuthor=false;
  incoming=105;failDraft=true;
  const failureReceived=once(server,'fixture-run-received',{signal:AbortSignal.timeout(7000)});await tick();await failureReceived;
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===105&&!run.ticketReadPending));
  releases.shift()();await finished(105);await tick();assert.equal(runs().length,3,'Failed drafts never retry automatically');
  failDraft=false;ownership='elsewhere';incoming=106;
  await page.evaluate(()=>refreshTicketStatuses(true));
  const assignedReceived=once(server,'fixture-run-received',{signal:AbortSignal.timeout(7000)});
  await tick();await assignedReceived;
  releases.shift()();await finished(106);await tick();
  assert.equal(runs().length,4,'A verified message assigned to another agent drafts exactly once');
  assert.equal(record.ticket_review.ownership,'elsewhere');
  assert.equal(record.draft_incoming_id,106);
  assert.match(record.turns.at(-1).text,/Synthetic reply 106/);
  assert.deepEqual(errors,[]);
  console.log('PASS: live-message draft handoff, lagging discovery, unchanged/read-only saved work, draft-only binding, edit/ownership/identity guards, navigation isolation and no failed retries.');
}finally{
  releases.splice(0).forEach(release=>release());await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
