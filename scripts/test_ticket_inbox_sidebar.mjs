// Isolated synthetic UI. No live Zendesk, agent execution or external writes.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[], chats=new Map(), errors=[], hidden=new Set(), statuses=new Map(), statusStamps=new Map();
let ids=['5123456','5123457'], fail=false, hold=false, release;
let holdDraft=false, releaseDraft;
const externalIds=['5123498','5123499'];
const saved=()=>[...chats.values()].filter(chat=>!hidden.has(chat.ticket_id));
const assets=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-inbox-sync.js','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={ready:true,id:'synthetic'};
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:saved()});
    else if(path==='/api/ticket-chats'){
      if(payload.ticket_id&&!chats.has(payload.ticket_id))chats.set(payload.ticket_id,{
        ticket_id:payload.ticket_id,updated:Date.now()/1000,running:false,turns:[]});
      Object.assign(data,{tickets:saved(),ticket_chat:chats.get(payload.ticket_id)});
    }
    else if(path==='/api/zendesk-review'){
      if(payload.action==='discover'){
        const id=ids[payload.page-1];
        if(id&&!chats.has(id))chats.set(id,{ticket_id:id,updated:Number(id),running:false,turns:[],
          inbox_summary:{subject:`Synthetic subject ${id}`,status:'open',created_at:new Date(Number(id)*1000).toISOString()}});
        data={...data,tickets:id?[{ticket_id:id,status:'open'}]:[],saved_tickets:saved(),has_more:payload.page<ids.length};
        if(hold)await new Promise(resolve=>{release=resolve;});
        if(fail)data={status:'error'};
      }else if(payload.action==='list')data={...data,tickets:externalIds.map(ticket_id=>({
        ticket_id,status:'open',subject:'Synthetic partnerships ticket'})),has_more:false};
      else if(payload.action==='activity')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false}));
      else if(payload.action==='read')data={...data,review_id:'a'.repeat(32),ticket:{ticket_id:payload.ticket_id,
        status:'open',requester_id:42,requester_name:'Alex Example',incoming_id:101,checked_at:Date.now(),
        latest_customer_message:{id:101,author_id:42,body:'Synthetic customer message.'}}};
    }else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,
      available:true,status:statuses.get(ticket_id)||'open',label:statuses.get(ticket_id)||'Open',ownership:'yours',
      updated_at:statusStamps.get(ticket_id)||new Date(Number(ticket_id)*1000).toISOString()}));
    else if(path==='/api/run'){
      if(holdDraft)await new Promise(resolve=>{releaseDraft=resolve;});
      const chat=chats.get(payload.ticket_id),text='```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```';
      chat.turns.push({role:'assistant',text,status:'finished',incoming_id:101});
      data={...data,route:'zendesk',ticket_id:chat.ticket_id,result:text,ticket_chat:chat};
    }else if(/submit|send|post/.test(path)&&!['options','receipts','note_receipts'].includes(payload.action)){
      errors.push(`Unexpected external action ${path}`);
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const original=window.setInterval.bind(window);window.discoveryTicks=[];
    window.setInterval=(fn,delay,...args)=>delay===15000&&fn.toString().includes('inboxSync.sync')
      ?(window.discoveryTicks.push(fn),991):original(fn,delay,...args);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const row=id=>page.locator(`[data-conversation-key="ticket:${id}"] .conversation-open`);
  await row('5123456').waitFor();await row('5123457').waitFor();
  const geometry=()=>page.locator('#request-list .conversation-row').evaluateAll(rows=>rows.map(row=>{
    const box=row.getBoundingClientRect();return {key:row.dataset.conversationKey,y:box.y,height:box.height};
  }));
  const beforeArrival=await geometry();
  assert.match(await row('5123456').textContent(),/Not drafted/);
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false);
  assert.equal(calls.some(c=>c.payload.action==='read'||c.path==='/api/run'),false,'Discovery neither opens messages nor drafts');
  await page.locator('#query').fill('Unsent operator text.');
  ids.push('5123458');
  await page.evaluate(()=>window.discoveryTicks[0]());
  await row('5123458').waitFor();
  assert.equal((await geometry())[0].key,'ticket:5123456','Older verified waiting work stays ahead of a new arrival');
  assert.deepEqual((await geometry()).slice(0,-1).map(({key,height})=>({key,height})),beforeArrival.map(({key,height})=>({key,height})),
    'Existing rows keep their order and height below the new arrival');
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator text.');
  assert.equal(await page.evaluate(()=>activeTicket),null,'Discovery does not steal the workspace');
  await row('5123456').click();
  await page.locator('#ticket-incoming [data-incoming-draft]').waitFor();
  assert.equal(await row('5123456').locator('.conversation-viewing').isVisible(),true);
  assert.equal(await row('5123457').locator('.conversation-viewing').isVisible(),false);
  const beforeUpdates=await geometry();
  await row('5123457').focus();
  await page.evaluate(()=>{
    for(const [i,id] of ['5123456','5123457'].entries()) requestRuns().set(`layout-${id}`,{
      id:`layout-${id}`,ticketId:id,route:'zendesk',state:'running',updatedAt:Date.now()+i*1000,
      query:'Synthetic concurrent draft',data:{status:'running'}});
    renderRequestActivity();
  });
  assert.equal((await geometry())[0].key,'ticket:5123456','Starting a draft preserves oldest-waiting priority');
  assert.deepEqual((await geometry()).map(row=>row.height),beforeUpdates.map(row=>row.height),'Changing activity preserves card heights');
  await page.evaluate(()=>{
    for(const [id,run] of requestRuns())if(id.startsWith('layout-'))Object.assign(run,{state:'finished',updatedAt:Date.now()+9000,data:{status:'finished',result:'Synthetic completed draft'}});
    renderRequestActivity();
  });
  assert.equal((await geometry())[0].key,'ticket:5123456','Draft completion preserves oldest-waiting priority');
  assert.deepEqual((await geometry()).map(row=>row.height),beforeUpdates.map(row=>row.height),'Ready badges preserve card heights');
  assert.equal(await page.evaluate(()=>activeTicket),'5123456','Background completion keeps the viewed ticket');
  assert.equal(await row('5123457').evaluate(el=>el===document.activeElement),true,'Updates preserve keyboard focus on the same ticket button');
  statuses.set('5123456','solved');
  statusStamps.set('5123456',new Date((Number('5123458')+60)*1000).toISOString());
  await page.evaluate(()=>refreshTicketStatuses(true));
  assert.equal((await geometry())[0].key,'ticket:5123457','A solve leaves the waiting queue, while remaining waiting work leads');
  assert.notEqual(await page.locator('#request-list .history-group').last().textContent(),'Solved tickets','Solved work keeps a date heading');
  assert.equal(await page.evaluate(()=>activeTicket),'5123456','A solve changes order without navigating away');
  statuses.set('5123456','open');
  await page.evaluate(()=>refreshTicketStatuses(true));
  assert.equal((await geometry())[0].key,'ticket:5123457','A reopened ticket rejoins according to its current wait timestamp');
  await page.evaluate(()=>{
    for(const id of [...requestRuns().keys()])if(id.startsWith('layout-'))requestRuns().delete(id);
    renderRequestActivity();
  });
  assert.match(await page.locator('#ticket-incoming').textContent(),/Synthetic customer message/);
  assert.equal(calls.some(c=>c.path==='/api/run'),false);
  fail=true;await page.evaluate(()=>window.discoveryTicks[0]());
  await page.locator('#ticket-inbox-sync-status').waitFor();
  await row('5123456').waitFor();fail=false;
  await page.locator('#ticket-inbox-open').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-sync-status').hidden);
  await page.locator('#ticket-inbox-close').click();
  await page.locator('#ticket-incoming [data-incoming-draft]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#output .copy-card').length===2);
  assert.equal(calls.filter(c=>c.path==='/api/run').length,1,'Only an explicit Draft reply generates');
  // A late discovery response cannot undo a completed local delete.
  hold=true;await page.evaluate(()=>{window.discoveryTicks[0]();});
  await page.waitForFunction(()=>true);
  while(!release)await new Promise(resolve=>setTimeout(resolve,5));
  hidden.add('5123458');
  await page.evaluate(()=>{historyMutationVersion++;requestRuns.tickets=requestRuns.tickets.filter(t=>t.ticket_id!=='5123458');renderRequestActivity();});
  hold=false;release();
  await page.waitForTimeout(100);
  assert.equal(await row('5123458').count(),0);
  await page.reload();await row('5123456').waitFor();
  assert.equal(calls.filter(c=>c.path==='/api/run').length,1,'Reloading saved discovery never redrafts');
  for(const width of [220,260,480]){
    await page.evaluate(width=>{document.documentElement.style.setProperty('--sidebar-width',`${width}px`);},width);
    const baseline=await geometry();
    await page.evaluate(()=>{historyQuery='Synthetic';renderRequestActivity(true);historyQuery='';renderRequestActivity(true);});
    assert.deepEqual(await geometry(),baseline,'Search reset does not reshuffle the queue');
    assert.equal(await page.locator('#request-list').evaluate(el=>el.scrollWidth>el.clientWidth),false,'Ticket cards do not scroll sideways');
  }
  // An external-team ticket is not discovered in My active tickets. Opening
  // it must retain and reveal its conversation, even before any draft exists.
  for(let i=0;i<24;i++)chats.set(String(6100000+i),{
    ticket_id:String(6100000+i),updated:1,running:false,turns:[]});
  await page.evaluate(()=>refreshTickets());
  await page.locator('#history-search').fill('nonmatching synthetic search');
  await page.locator('#history-filters').selectOption('notes');
  await page.locator('#ticket-inbox-open').click();
  await page.getByRole('button',{name:'View ticket 5123498',exact:true}).click();
  await row('5123498').waitFor();
  const assertRevealed=async id=>{
    await page.waitForFunction(id=>{
      const node=document.querySelector(`[data-conversation-key="ticket:${id}"] .conversation-open`);
      if(!node)return false;
      const box=node.getBoundingClientRect(),list=document.querySelector('#request-list').getBoundingClientRect();
      return box.top>=list.top-1&&box.bottom<=list.bottom+1;
    },id);
    assert.equal(await row(id).getAttribute('aria-current'),'true');
    assert.equal(await row(id).evaluate(node=>{
      const box=node.getBoundingClientRect(),list=document.querySelector('#request-list').getBoundingClientRect();
      return box.top>=list.top-1&&box.bottom<=list.bottom+1;
    }),true,'Explicitly opened ticket is in the visible sidebar viewport');
  };
  await assertRevealed('5123498');
  await page.locator('#request-list').dispatchEvent('wheel',{deltaY:300});
  assert.equal(await page.evaluate(()=>sidebarTicketToReveal),null,'Deliberate sidebar scrolling cancels the bounded reveal instead of fighting the operator');
  assert.equal(await page.locator('#history-search').inputValue(),'');
  assert.equal(calls.filter(c=>c.path==='/api/run').length,1,'Viewing another team’s ticket does not generate');
  await page.evaluate(()=>openTicket('5123456'));
  assert.equal(await row('5123498').count(),1,'Leaving an undrafted external ticket retains its row');
  // A stale inbox list cannot suppress a newer durable conversation.
  await page.evaluate(()=>{requestRuns.tickets=requestRuns.tickets.filter(t=>t.ticket_id!=='5123498');renderRequestActivity();});
  assert.equal(await row('5123498').count(),1);
  await page.reload();await row('5123498').waitFor();
  await page.locator('#ticket-inbox-open').click();
  holdDraft=true;
  await page.getByRole('button',{name:'Draft ticket 5123499',exact:true}).click();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123499'&&run.state==='running'));
  await assertRevealed('5123499');
  await page.locator('#ticket-inbox-close').click();
  await row('5123456').click();
  await page.evaluate(()=>openTicket('5123499'));
  await assertRevealed('5123499');
  await row('5123456').click();
  const selectedBeforeCompletion=await page.evaluate(()=>activeTicket);
  holdDraft=false;releaseDraft();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123499'&&run.state==='finished'));
  assert.equal(await page.evaluate(()=>activeTicket),selectedBeforeCompletion,'Background drafting never reselects the external ticket');
  assert.equal(await row('5123499').count(),1);
  await row('5123499').click();
  await page.waitForFunction(()=>document.querySelectorAll('#output .copy-card').length===2);
  await page.reload();await row('5123499').waitFor();
  assert.equal(calls.filter(c=>c.path==='/api/run').length,2,'Returning and reloading retain the draft without regenerating');
  statuses.set('5123499','solved');
  await page.evaluate(()=>refreshTicketStatuses(true));
  const newest='6123499';
  chats.set(newest,{ticket_id:newest,updated:Date.now()/1000,running:false,turns:[],
    inbox_summary:{subject:'Synthetic newest arrival',status:'open',created_at:new Date(Date.now()+60000).toISOString()}});
  ids.push(newest);
  await page.locator('#query').fill('Preserve this unsent queue follow-up.');
  const viewed=await page.evaluate(()=>activeTicket);
  await page.evaluate(()=>window.discoveryTicks[0]());
  await row(newest).waitFor();
  assert.equal((await geometry())[0].key,'ticket:5123457','The longest-waiting verified ticket still leads');
  assert.equal((await geometry()).at(-1).key,'ticket:5123499','The recent solve stays in history');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent queue follow-up.');
  assert.equal(await page.evaluate(()=>activeTicket),viewed,'New arrival and solve cannot steal the viewed ticket');
  await page.reload();await row(newest).waitFor();
  await page.evaluate(()=>refreshTicketStatuses(true));
  assert.equal((await geometry())[0].key,'ticket:5123457','Oldest-waiting placement survives reload');
  assert.equal((await geometry()).at(-1).key,'ticket:5123499','Reload cannot promote the solved ticket');
  assert.equal(calls.filter(c=>c.path==='/api/run').length,2,'Queue recovery never generates or replays work');
  if(process.env.SIDEBAR_STABILITY_SCREENSHOT){
    await page.evaluate(()=>document.documentElement.style.setProperty('--sidebar-width','260px'));
    await row('5123456').click();
    await page.screenshot({path:process.env.SIDEBAR_STABILITY_SCREENSHOT});
    await page.evaluate(()=>document.documentElement.dataset.theme='dark');
    await page.screenshot({path:process.env.SIDEBAR_STABILITY_SCREENSHOT.replace('.png','-dark.png')});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: oldest-waiting tickets above solved history across drafts/reopen/reload, automatic discovery, bounded external-team reveal and manual-scroll cancellation, filter reset, unsent-work/focus preservation, completion isolation, offline retry and stale-delete guard; synthetic only.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
