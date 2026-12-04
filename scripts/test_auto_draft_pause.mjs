// Real page, isolated synthetic APIs and headless browser. Never working Chrome.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const number='5123456',other='5123457',calls=[],errors=[],heldHistory=[],heldRuns=[];
let incoming=101,requester=42,ownership='yours',status='open',holdHistory=false,failDraft=false;
let phase='startup';
const text=id=>'```\nSynthetic reply '+id+'.\n```\n\n```\nSynthetic internal note.\n```';
const review=()=>({ticket_id:number,status,requester_id:requester,ownership,
  draft_allowed:ownership==='yours',incoming_id:incoming,checked_at:Date.now()/1000,
  latest_customer_message:{id:incoming,author_id:requester,body:'Synthetic customer message '+incoming+'.'}});
const record={ticket_id:number,running:false,updated:1,draft_incoming_id:101,
  draft_binding:{request_id:'saved'},automatic_draft_incoming_ids:[],ticket_review:review(),
  turns:[{role:'assistant',status:'finished',text:text(101),request_id:'saved',incoming_id:101,reply_check:true,reply_check_draft:true}]};
const otherRecord={ticket_id:other,running:false,updated:1,turns:[]};
const records=()=>[record,otherRecord];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_automatic_message_drafts:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:records()});
    else if(path==='/api/ticket-chats'){
      if(holdHistory&&payload.ticket_id===number)await new Promise(resolve=>{
        heldHistory.push(resolve);server.emit('fixture-preflight-held');
      });
      Object.assign(data,{tickets:records(),ticket_chat:payload.ticket_id===number?record:payload.ticket_id===other?otherRecord:undefined});
    }else if(path==='/api/zendesk-review'){
      if(payload.action==='discover')Object.assign(data,{tickets:[{ticket_id:number,updated_at:'unchanged'}],saved_tickets:records(),has_more:false});
      else if(payload.action==='activity')data.tickets=[{ticket_id:number,available:true,reply_received:false,draft_incoming_id:101}];
      else if(payload.action==='read')Object.assign(data,{ticket:payload.ticket_id===number?review():{
        ...review(),ticket_id:other,draft_allowed:false,ownership:'elsewhere'},review_id:'a'.repeat(32)});
    }else if(path==='/api/zendesk-status')data.tickets=[];
    else if(path==='/api/run'){
      assert.equal(payload.ticket_id,number);assert.equal(payload.zendesk_review_id,'a'.repeat(32));
      assert.equal(payload.automatic_incoming_id,incoming);
      assert.match(payload.query,/Draft only: do not send, post, update records/);
      const id=payload.automatic_incoming_id;
      record.running=true;record.automatic_draft_incoming_ids.push(id);
      await new Promise(resolve=>{heldRuns.push(resolve);server.emit('fixture-run-held',payload);});record.running=false;
      if(failDraft)data={status:'error',ticket_id:number,turn_submitted:false,automatic_draft_deferred:true,
        message:'Synthetic server failure claiming no turn. Never automatically retry.'};
      else{
        record.draft_incoming_id=id;record.draft_binding={request_id:payload.request_id};record.updated++;
        record.ticket_review=review();record.turns.push({role:'assistant',status:'finished',text:text(id),
          request_id:payload.request_id,incoming_id:id,reply_check:true,reply_check_draft:true});
        Object.assign(data,{ticket_id:number,ticket_chat:record,ticket_review:record.ticket_review,
          result:text(id),reply_check:true,reply_check_draft:true});
      }
    }else if(/submit|post|send|stop/.test(path)&&!['options','receipts','note_receipts'].includes(payload.action)){
      errors.push('Unexpected mutation: '+path);
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'||path==='/index.html'){
    res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;
  }
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
let page;
try{
  page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const realNow=Date.now;window.pauseClock=0;Date.now=()=>realNow()+window.pauseClock;
    const original=window.setInterval.bind(window);window.liveTicks=[];
    window.setInterval=(fn,ms,...args)=>ms===15000
      ?(fn.name==='refreshIfVisible'&&window.liveTicks.push(fn),991):original(fn,ms,...args);
  });
  const url=`http://127.0.0.1:${server.address().port}/`;
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  await page.goto(url);
  await page.waitForFunction(()=>automaticMessageDraftsAvailable&&requestRuns.tickets?.length===2&&window.liveTicks.length===1);
  await page.evaluate(number=>openTicket(number),number);
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').dataset.refreshState==='current');
  const runs=()=>calls.filter(call=>call.path==='/api/run');
  const reads=()=>calls.filter(call=>call.path==='/api/zendesk-review'&&call.payload.action==='read').length;
  const tick=()=>page.evaluate(()=>window.liveTicks[0]());
  const advance=()=>page.evaluate(()=>{window.pauseClock+=16000;});
  const settled=id=>page.waitForFunction(id=>[...requestRuns().values()].some(run=>
    run.payload?.automatic_incoming_id===id&&run.state!=='running'),id);
  const preflight=async id=>{
    phase='preflight '+id;
    // Finish a completion-triggered display read before changing the fixture's
    // incoming message. That read legitimately shares the next polling tick.
    await tick();
    incoming=id;holdHistory=true;
    const held=once(server,'fixture-preflight-held',{signal:AbortSignal.timeout(7000)});
    await tick();await held;
    await page.waitForFunction(id=>[...requestRuns().values()].some(run=>
      run.payload?.automatic_incoming_id===id&&run.ticketReadPending),id);
  };
  const releaseHistory=()=>{holdHistory=false;heldHistory.splice(0).forEach(release=>release());};
  const deferred=async id=>{
    releaseHistory();await settled(id);
    await page.waitForFunction(({number,id})=>requestRuns.autoDrafts.isPending(number,id),{number,id});
    assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'A paused automatic draft needs no manual retry');
    assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
    assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'Earlier message drafts stay hidden');
  };
  const finish=async id=>{
    heldRuns.shift()();await page.waitForFunction(id=>[...requestRuns().values()].some(run=>
      run.payload?.automatic_incoming_id===id&&run.state==='finished'&&run.data?.reply_check_draft===true),id);
  };
  assert.equal(runs().length,0,'Opening an already-drafted message remains read-only');
  await preflight(102);
  await page.locator('#query').fill('Keep this unsent operator text.');await deferred(102);
  assert.equal(runs().length,0,'Typing during preflight cannot submit generation');
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent operator text.');
  const pausedReads=reads();
  await page.locator('#query').fill('');
  for(let i=0;i<3;i++)await tick();
  assert.equal(runs().length,0,'Polling cannot immediately spin into another preflight');
  assert.equal(reads(),pausedReads+3,'Before the cooldown, only ordinary live-message reads run');
  await advance();
  phase='resume 102';
  const received=once(server,'fixture-run-held',{signal:AbortSignal.timeout(7000)});await tick();await received;
  assert.equal(runs().length,1,'The same message automatically resumes without clicking Draft reply');
  await tick();assert.equal(runs().length,1,'A resumed draft is reserved exactly once');
  await finish(102);
  // A dialog opened after admission is another temporary pause. Reopening the
  // selected preflight also exercises the current-run display/finally branch.
  await preflight(103);await page.evaluate(()=>{
    const run=[...requestRuns().values()].find(run=>run.ticketReadPending);showRequest(run.id);
    const dialog=document.createElement('dialog');dialog.id='synthetic-pause';document.body.append(dialog);dialog.showModal();
  });
  await deferred(103);assert.equal(runs().length,1);
  assert.match(await page.locator('#output').textContent(),/Automatic drafting paused — will recheck/);
  assert.doesNotMatch(await page.locator('#output').textContent(),/Draft update did not finish/);
  await page.evaluate(()=>document.querySelector('#synthetic-pause').remove());
  // Changing the requester while paused cannot rebind the original work.
  requester=43;await advance();await tick();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.payload?.automatic_incoming_id===103&&run.state!=='running').length===2);
  assert.equal(runs().length,1,'A changed customer cannot receive the deferred draft');
  await advance();await tick();assert.equal(runs().length,1,'Changed-identity work stays stopped');
  requester=42;
  // Ownership is freshly checked on resumption, never inherited from admission.
  await preflight(104);await page.locator('#query').fill('Unsent ownership-race text.');await deferred(104);
  await page.locator('#query').fill('');ownership='elsewhere';await advance();
  await page.evaluate(()=>requestRuns.autoDrafts.pump());await settled(104);
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===104&&run.state==='error'));
  assert.equal(runs().length,1);ownership='yours';
  // Stop during a preflight is an explicit cancellation, not a safe deferral.
  await preflight(105);await page.evaluate(()=>{
    const run=[...requestRuns().values()].find(run=>run.ticketReadPending);showRequest(run.id);
  });
  await page.locator('#stop-request').click();releaseHistory();await settled(105);await advance();await tick();
  assert.equal(runs().length,1,'Explicit cancellation never automatically resumes');
  // A submitted error cannot spoof the client-only safe-deferral outcome.
  failDraft=true;incoming=106;
  phase='submitted failure 106';
  const failed=once(server,'fixture-run-held',{signal:AbortSignal.timeout(7000)});await tick();await failed;
  heldRuns.shift()();await settled(106);await advance();await tick();
  assert.equal(runs().length,2,'Even a no-turn server error must not automatically retry');
  assert.equal(await page.getByRole('button',{name:'Retry draft',exact:true}).isVisible(),true);
  assert.doesNotMatch(await page.locator('#output').textContent(),/Automatic drafting paused — will recheck/,
    'A provider cannot claim that a failed submitted draft is waiting to resume');
  failDraft=false;
  // Resuming from a different selected conversation still updates only the
  // original ticket. It must neither navigate nor overwrite unrelated input.
  await preflight(107);await page.locator('#query').fill('Retain until deliberately cleared.');await deferred(107);
  await page.locator('#query').fill('');await page.evaluate(other=>openTicket(other),other);
  await page.locator('#query').fill('Unsent text on the other ticket.');await advance();
  phase='background resume 107';
  const background=once(server,'fixture-run-held',{signal:AbortSignal.timeout(7000)});
  await page.evaluate(()=>requestRuns.autoDrafts.pump());await background;await finish(107);
  assert.equal(await page.evaluate(()=>activeTicket),other);
  assert.equal(await page.locator('#query').inputValue(),'Unsent text on the other ticket.');
  assert.equal(record.draft_incoming_id,107);assert.equal(otherRecord.turns.length,0);
  await page.evaluate(number=>openTicket(number),number);await page.locator('#query').fill('');
  // A changed message is not substituted into a retained preflight. A later
  // verified observation can enqueue it as its own new, draft-only request.
  await preflight(108);await page.locator('#query').fill('Hold the original message.');await deferred(108);
  await page.locator('#query').fill('');incoming=109;await advance();
  await page.evaluate(()=>requestRuns.autoDrafts.pump());
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.payload?.automatic_incoming_id===108&&run.state!=='running').length===2);
  assert.equal(runs().length,3,'The original message cannot silently retarget to a newer incoming message');
  const newer=once(server,'fixture-run-held',{signal:AbortSignal.timeout(7000)});await tick();await newer;await finish(109);
  assert.equal(runs().at(-1).payload.automatic_incoming_id,109);
  // Closed work is checked read-only, never reopened by deferred drafting.
  await preflight(110);await page.locator('#query').fill('Hold before the status change.');await deferred(110);
  await page.locator('#query').fill('');status='solved';await advance();
  await page.evaluate(()=>requestRuns.autoDrafts.pump());
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.payload?.automatic_incoming_id===110&&run.state==='error'));
  assert.equal(runs().length,4,'A solved ticket cannot be reopened or drafted on automatic resumption');
  assert.deepEqual(errors,[]);
  console.log('PASS: automatic preflight pause/resume, fresh same-message/caller checks, bounded polls, truthful queued display, edits/dialog/ownership guards, explicit stop, no failed-server retry and background conversation isolation.');
}catch(error){
  console.error('Synthetic page state',await page?.evaluate(()=>({activeTicket,runInFlight,outputHasEdits,
    composer:input.value,route:workflowMode.value,runs:[...requestRuns().values()].map(run=>({
      incoming:run.payload?.automatic_incoming_id,state:run.state,message:run.data?.message,
      deferred:run.data?.automatic_draft_deferred,reading:run.ticketReadPending})),
    tickets:requestRuns.tickets?.map(chat=>({id:chat.ticket_id,running:chat.running,draft:chat.draft_incoming_id}))})));
  console.error('Synthetic pause fixture failed at '+phase, calls.slice(-8).map(call=>({path:call.path,
    action:call.payload.action,ticket_id:call.payload.ticket_id,automatic_incoming_id:call.payload.automatic_incoming_id})));
  throw error;
}finally{
  heldHistory.splice(0).forEach(release=>release());heldRuns.splice(0).forEach(release=>release());
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
