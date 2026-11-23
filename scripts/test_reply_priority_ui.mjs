// Isolated synthetic UI only: no production port, model, connector or external action.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],activities={},prefs={};
const chats=Array.from({length:25},(_,i)=>({ticket_id:String(5123456+i),updated:100-i,running:false,
  inbox_summary:{subject:`Synthetic ticket ${i}`,status:'open'},turns:[]}));
chats[0].turns=[{role:'assistant',status:'finished',incoming_id:101,
  text:'```\nSynthetic prepared customer reply.\n```\n\n```\nSynthetic internal note.\n```'}];
let stamp=1,fail=false;
const assets=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-inbox-sync.js','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history'){
      if(payload.action==='update_display')prefs[payload.key]={handledReplyId:payload.handled_reply===false?undefined:payload.handled_reply};
      Object.assign(data,{runs:[],preferences:prefs,ticket_history:chats});
    }else if(path==='/api/notes-chat')data.notes_chat={ready:true,id:'fixture'};
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)});
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,
      status:ticket_id==='5123457'?'solved':'open',label:ticket_id==='5123457'?'Solved':'Open',ownership:'yours'}));
    else if(path==='/api/zendesk-review'){
      if(payload.action==='discover')data={...data,saved_tickets:chats,has_more:false,
        tickets:chats.map(chat=>({ticket_id:chat.ticket_id,updated_at:String(stamp)}))};
      else if(payload.action==='activity')data=fail?{status:'error'}:{...data,tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false,...activities[ticket_id]}))};
      else if(payload.action==='read')data={...data,ticket:{ticket_id:payload.ticket_id,status:'open',requester_id:42,
        incoming_id:activities[payload.ticket_id]?.incoming_id||101,checked_at:Date.now(),
        latest_customer_message:{id:activities[payload.ticket_id]?.incoming_id||101,author_id:42,body:'Synthetic customer message.'}}};
    }else if(path==='/api/runtime')data.zendesk_project_native=true;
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
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{const interval=window.setInterval.bind(window);window.discoveryTicks=[];
    window.setInterval=(fn,delay,...args)=>delay===15000&&fn.toString().includes('inboxSync.sync')?(discoveryTicks.push(fn),991):interval(fn,delay,...args);});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const row=id=>page.locator(`[data-conversation-key="ticket:${id}"]`);
  const order=()=>page.locator('#request-list .conversation-row').evaluateAll(items=>items.map(item=>item.dataset.conversationKey));
  const tick=()=>page.evaluate(()=>window.discoveryTicks[0]());
  await row('5123480').waitFor();await tick();await page.waitForFunction(()=>document.querySelector('#ticket-inbox-sync-status').hidden);
  const original=await order();
  await row('5123456').locator('.conversation-open').click();
  await page.locator('#output .card-menu summary').first().click();
  await page.locator('#output .card-menu-action').first().click();
  await page.locator('#output .output-editor').first().fill('Synthetic unsaved reply edit.');
  await page.locator('#query').fill('Unsent synthetic operator text.');
  await page.evaluate(()=>{const body=document.querySelector('.conversation-body');
    const extra=document.createElement('div');extra.id='synthetic-long-draft';extra.textContent='Synthetic unsent draft';extra.style.height='2400px';body.append(extra);body.scrollTop=300;
    document.querySelector('#request-list').scrollTop=1600;});
  const state=()=>page.evaluate(()=>({ticket:activeTicket,text:document.querySelector('#query').value,
    body:document.querySelector('.conversation-body').scrollTop,draft:document.querySelector('#synthetic-long-draft')?.textContent,
    editor:document.querySelector('#output .output-editor')?.value}));
  const before=await state();
  activities['5123480']={reply_received:true,incoming_id:201,incoming_at:'2026-11-16T23:50:00Z'};stamp++;
  await tick();
  assert.equal((await order())[0],'ticket:5123480','A real reply rises from the bottom');
  assert.equal(await row('5123480').getAttribute('data-needs-response'),'true');
  assert.equal(await page.locator('.history-group').first().textContent(),'Waiting on you');
  assert.deepEqual(await state(),before,'Reply priority never changes the viewed ticket, draft, composer or body scroll');
  assert.equal(await page.locator('#history-new-replies').count(),0,'No extra reply banner');
  await page.locator('#history-scroll-top').click();
  await page.waitForFunction(()=>document.querySelector('#request-list').scrollTop===0);
  assert.deepEqual(await state(),before,'Jumping to replies does not open or draft one');
  assert.deepEqual((await order()).slice(1),original.filter(key=>key!=='ticket:5123480'),'Other ticket order is preserved');
  // Regression: newer completed work used to sandwich an unanswered reply.
  await page.evaluate(()=>{
    requestRuns().set('synthetic-finished-escalation',{id:'synthetic-finished-escalation',
      route:'xa-quick-slack',state:'finished',updatedAt:Date.now()+1000,query:'Synthetic finished escalation',
      data:{status:'finished',workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'}}}});
    requestRuns.ticketHistory.find(chat=>chat.ticket_id==='5123457').updated=Date.now()/1000;
    renderRequestActivity(true);
  });
  assert.equal((await order())[0],'ticket:5123480','Completed escalation and later local work cannot bury a pending reply');
  // A draft for the same reply keeps priority, without changing its reply time.
  await page.evaluate(()=>{requestRuns.ticketHistory.push({ticket_id:'5123480',turns:[{role:'assistant',status:'finished',incoming_id:201,
    text:'```\nSynthetic prepared reply.\n```\n\n```\nSynthetic note.\n```'}]});renderRequestActivity();});
  assert.match(await row('5123480').innerText(),/Draft ready · Reply pending/);
  const replyPosition=await order();stamp++;await tick();assert.deepEqual(await order(),replyPosition,'Routine updates cannot reorder the queue');
  // The retained click wins even when a newer reply is received mid-press.
  const target=row('5123456').locator('.conversation-open'),box=await target.boundingBox();
  await page.mouse.move(box.x+15,box.y+15);await page.mouse.down();
  activities['5123479']={reply_received:true,incoming_id:202,incoming_at:'2026-11-16T23:55:00Z'};stamp++;
  await tick();assert.equal((await order())[0],'ticket:5123480','Reordering waits for pointer release');
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelectorAll('#request-list .conversation-row')[1]?.dataset.conversationKey==='ticket:5123479');
  assert.deepEqual((await order()).slice(0,2),['ticket:5123480','ticket:5123479'],
    'A newer reply joins the waiting queue behind the customer who has already waited longer');
  assert.equal(await page.evaluate(()=>activeTicket),'5123456','The intended ticket opens exactly once');
  // An explicit local disposition survives reload but cannot hide a later reply.
  await row('5123479').locator('.history-actions summary').click();
  await row('5123479').getByRole('button',{name:'Mark follow-up handled',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="ticket:5123479"]').dataset.needsResponse==='false');
  assert.equal(prefs['ticket:5123479'].handledReplyId,202);
  await page.reload();await row('5123480').waitFor();await tick();await page.waitForFunction(()=>document.querySelector('#ticket-inbox-sync-status').hidden);
  assert.equal(await row('5123479').getAttribute('data-needs-response'),'false');
  activities['5123479']={reply_received:true,incoming_id:203,incoming_at:'2026-11-16T23:59:00Z'};stamp++;await tick();
  assert.equal((await order())[0],'ticket:5123480');
  fail=true;stamp++;await tick();assert.equal((await order())[0],'ticket:5123480','Offline checks retain verified priority');
  assert.match(await page.locator('#ticket-inbox-sync-status').innerText(),/Reply checks unavailable/);
  fail=false;activities['5123479']={reply_received:false};await tick();
  assert.equal((await order())[0],'ticket:5123480','A verified outgoing reply clears the pending item');
  for(const width of [1440,1012,390]){
    await page.setViewportSize({width,height:950});
    if(width<1100&&!await page.locator('#workspace-sidebar').isVisible())await page.locator(width>640?'#rail-history':'#mobile-toggle').click();
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.locator('#request-list').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    }
    if(width===1440&&process.env.REPLY_PRIORITY_SCREENSHOT)await page.screenshot({path:process.env.REPLY_PRIORITY_SCREENSHOT});
  }
  const readActions=['discover','activity','read','list','status','options','receipts','note_receipts'];
  assert.deepEqual(calls.filter(({path,payload})=>path==='/api/run'
    || /submit|send|post/.test(path)&&!readActions.includes(payload.action)
    || payload.action&&!readActions.includes(payload.action)&&!(path==='/api/chat-history'&&payload.action==='update_display')),[],
  'Only read operations and explicit local display dispositions are permitted');
  assert.deepEqual(errors,[]);
  console.log('PASS: bottom-to-top replies, stable other tickets, preserved unsent work/scroll, back-to-top without reply banners, pointer safety, exact-message draft/handled lifecycle, reload, offline retry and desktop/mobile themes; synthetic only.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
