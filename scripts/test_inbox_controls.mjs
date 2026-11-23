// Isolated synthetic UI only. Never attach to Chrome or the working app.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile,appendFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const now=Date.now(), calls=[], errors=[], activity={};
const chats=['5123456','5123457'].map(ticket_id=>({ticket_id,updated:(now+1000)/1000,turns:[],
  inbox_summary:{subject:`Synthetic inbox ${ticket_id}`,status:'open'}}));
const runs=Array.from({length:50},(_,i)=>({id:`call-${i}`,route:'xa-notes',state:'finished',
  query:`Example caller ${i}`,createdAt:now-i*60000,updatedAt:now-i*60000,seenAt:now,
  data:{status:'finished',route:'xa-notes',result:'Synthetic unsent note.',notes_chat:{call_id:`call-${i}`}}}));
let fail=false, failReplies=false, hold=false, release;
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
    else if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:chats});
    else if(path==='/api/ticket-chats')data.tickets=chats;
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,status:'open',label:'Open',ownership:'yours'}));
    else if(path==='/api/zendesk-review'){
      if(payload.action==='discover'){
        if(hold)await new Promise(resolve=>{release=resolve;});
        data=fail?{status:'error'}:{...data,saved_tickets:chats,has_more:false,
          tickets:chats.map(chat=>({ticket_id:chat.ticket_id,updated_at:'unchanged'}))};
      }else if(payload.action==='activity')data=failReplies?{status:'error'}:{...data,tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,
        available:true,reply_received:false,checked_at:Date.now(),...activity[ticket_id]}))};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const testStarted=performance.now();let checksPassed=false;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install(); // Include startup cooldowns; wrap the installed clock below.
  await page.addInitScript(()=>{
    const interval=window.setInterval.bind(window);window.discoveryTicks=[];window.inboxAnimations=[];
    window.setInterval=(fn,delay,...args)=>delay===15000&&fn.toString().includes('inboxSync.sync')
      ?(window.discoveryTicks.push(fn),991):interval(fn,delay,...args);
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      if(this.matches('.conversation-open'))inboxAnimations.push(this.closest('.conversation-row').dataset.conversationKey);
      return animate.apply(this,args);
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===52);
  await page.evaluate(()=>window.discoveryTicks[0]());
  await page.waitForFunction(()=>document.querySelector('.conversation-row').dataset.conversationKey.startsWith('ticket:'));
  assert.deepEqual(await page.evaluate(()=>inboxAnimations),[],'Initial history does not animate as new mail');
  assert.equal(await page.locator('.history-group').first().textContent(),'Waiting on you','Verified waiting work uses the aged queue');
  await page.locator('#query').fill('Synthetic unsent operator text.');
  const state=()=>page.evaluate(()=>({ticket:activeTicket,query:document.querySelector('#query').value,
    route:document.querySelector('#workflow-mode').value,body:document.querySelector('.conversation-body').scrollTop}));
  const before=await state();
  const list=page.locator('#request-list'), refresh=page.locator('#history-refresh'), top=page.locator('#history-scroll-top');
  const discoverCount=()=>calls.filter(c=>c.payload.action==='discover').length;
  const refreshAndWait=async()=>{await refresh.click();await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);};
  // Back-to-top is available without a single reply and changes no conversation.
  await list.evaluate(el=>el.scrollTop=1700);
  await top.waitFor();await top.click();
  await page.waitForFunction(()=>document.querySelector('#request-list').scrollTop===0);
  assert.deepEqual(await state(),before);
  assert.equal(await top.isVisible(),false);
  // Refresh shares discovery without a sticky checking/completion overlay.
  hold=true;const count=discoverCount();await refresh.click();
  await page.waitForFunction(()=>document.querySelector('#history-refresh').disabled);
  assert.equal(await page.locator('#history-pull-status').isVisible(),false,'No checking box while refresh is held open');
  assert.equal(await page.locator('#history-new-replies').count(),0,'No floating reply shortcut');
  await page.evaluate(()=>{void window.discoveryTicks[0]();});
  hold=false;release();
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  assert.equal(discoverCount(),count+1);
  assert.equal(await page.locator('#history-pull-status').isVisible(),false,'No completion popup');
  assert.deepEqual(await state(),before);
  fail=true;await refreshAndWait();
  assert.equal(await page.locator('#history-pull-status').isVisible(),false);
  assert.match(await page.locator('#ticket-inbox-sync-status').textContent(),/unavailable/,'Real failures remain inline');
  assert.equal(await page.locator('.conversation-row').count(),52);
  fail=false;failReplies=true;await refreshAndWait();
  assert.equal(await page.locator('#history-pull-status').isVisible(),false);
  assert.match(await page.locator('#ticket-inbox-sync-status').textContent(),/Reply checks unavailable/);
  failReplies=false;await refreshAndWait();
  // A new ticket and a new actual reply animate once, never every poll/render.
  chats.push({ticket_id:'5123458',updated:now/1000,turns:[],inbox_summary:{subject:'Synthetic new arrival',status:'open'}});
  await refreshAndWait();
  assert.equal((await page.evaluate(()=>inboxAnimations)).filter(id=>id==='ticket:5123458').length,1);
  activity['5123456']={reply_received:true,incoming_id:201,incoming_at:'2026-11-18T20:00:00Z'};
  await refreshAndWait();
  const animationCount=await page.evaluate(()=>inboxAnimations.length);
  assert.equal((await page.evaluate(()=>inboxAnimations)).at(-1),'ticket:5123456');
  await refreshAndWait();await page.evaluate(()=>renderRequestActivity(true));
  assert.equal(await page.evaluate(()=>inboxAnimations.length),animationCount,'Unchanged replies and rerenders never replay entrances');
  assert.deepEqual(await state(),before);
  // Wheel hold: a short pull cancels, a deliberate held pull refreshes once.
  await page.clock.fastForward(3000);
  assert.equal(await list.evaluate(el=>el.scrollTop),0,'Inbox remains at the top before the next pull');
  const wheel=dy=>list.dispatchEvent('wheel',{deltaY:dy,deltaX:0});
  const wheelCount=discoverCount();await wheel(-50);
  assert.match(await page.locator('#history-pull-status').textContent(),/Pull a little more/);
  const hintBounds=await page.locator('#history-pull-status').boundingBox(), listBounds=await list.boundingBox();
  assert.ok(hintBounds.y+hintBounds.height<=listBounds.y,'Gesture hint never covers ticket rows');
  await page.clock.fastForward(1000);
  assert.equal(await page.locator('#history-pull-status').isVisible(),false,'Canceled hint clears');
  assert.equal(discoverCount(),wheelCount,'Ordinary short overscroll does not refresh');
  await wheel(-180);assert.match(await page.locator('#history-pull-status').textContent(),/Hold/);
  hold=true;
  await page.clock.fastForward(550);
  await page.waitForFunction(()=>document.querySelector('#history-refresh').disabled);
  assert.equal(await page.locator('#history-pull-status').isVisible(),false,'Hold hint disappears as soon as refresh starts');
  assert.equal(await list.evaluate(el=>el.scrollTop),0,'Pull refresh keeps tickets at the top');
  hold=false;release();
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  assert.equal(await page.locator('#history-pull-status').isVisible(),false);
  assert.equal(await list.evaluate(el=>el.scrollTop),0,'Refresh completion keeps tickets at the top');
  assert.equal(await page.locator('.history-group').first().textContent(),'Waiting on you',
    'Refreshing retains the verified waiting section');
  assert.equal(discoverCount(),wheelCount+1,'Holding at the top refreshes once');
  await wheel(-200);await page.clock.fastForward(550);
  assert.equal(discoverCount(),wheelCount+1,'Remaining momentum cannot duplicate the refresh');
  await page.clock.fastForward(1000);
  await wheel(-180);await wheel(40);await page.clock.fastForward(600);
  assert.equal(discoverCount(),wheelCount+1,'Reversing direction cancels the hold');
  for(let i=0;i<20;i++)await wheel(-8);
  await page.clock.fastForward(550);
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  assert.equal(discoverCount(),wheelCount+2,'Fine-grained trackpad deltas accumulate into a deliberate pull');
  await page.clock.fastForward(1000);
  await wheel(-180);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.clock.fastForward(600);
  assert.equal(discoverCount(),wheelCount+2,'Losing focus cancels a held pull');
  await list.evaluate(el=>el.scrollTop=600);await wheel(-200);await page.clock.fastForward(600);
  assert.equal(discoverCount(),wheelCount+2,'Scrolling up inside history never triggers refresh');
  await list.evaluate(el=>el.scrollTop=0);
  await page.emulateMedia({reducedMotion:'reduce'});
  activity['5123456'].incoming_id=202;await refreshAndWait();
  assert.equal(await page.evaluate(()=>inboxAnimations.length),animationCount,'Reduced motion suppresses message movement');
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:950});
    if(width<1100)await page.locator('#mobile-toggle').click();
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await refresh.isVisible(),true);
      assert.equal(await list.evaluate(el=>el.scrollWidth>el.clientWidth),false);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.INBOX_CONTROLS_SCREENSHOT)await page.screenshot({path:process.env.INBOX_CONTROLS_SCREENSHOT.replace(/\.png$/,'')+`-${width}-${theme}.png`});
    }
  }
  // Touch pull uses the same deliberate hold, and cancellation performs no read.
  await page.clock.fastForward(3000);
  const touch=(type,y)=>list.dispatchEvent(type,{touches:y===null?[]:[{identifier:1,clientX:30,clientY:y}],cancelable:true});
  const touchCount=discoverCount();
  await touch('touchstart',150);await touch('touchmove',300);await touch('touchcancel',null);await page.clock.fastForward(600);
  assert.equal(discoverCount(),touchCount);
  await touch('touchstart',150);await touch('touchmove',300);await page.clock.fastForward(550);
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  await touch('touchend',null);assert.equal(discoverCount(),touchCount+1);
  if(process.env.INBOX_CONTROLS_SCREENSHOT)await page.screenshot({path:process.env.INBOX_CONTROLS_SCREENSHOT});
  assert.deepEqual(await state(),before);
  assert.deepEqual(calls.filter(({path,payload})=>path==='/api/run'||/submit|send|post/.test(path)
    || payload.action&&!['discover','activity','status','options','receipts','note_receipts'].includes(payload.action)),[],
    'Refresh and navigation cannot open, draft, mark read, post or send');
  assert.deepEqual(errors,[]);
  checksPassed=true;
  console.log('PASS: inbox-first order, no refresh/reply popups, toolbar-only hints, back-to-top, shared read-only refresh, inline failures, wheel/touch hold/cancel, once-only arrivals, reduced motion and preserved work.');
}finally{
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  if(process.env.INBOX_CONTROLS_METRICS)await appendFile(process.env.INBOX_CONTROLS_METRICS,JSON.stringify({
    scenario:'inbox-controls',runtime:'isolated-headless',clock:'monotonic',
    browser_ms:Math.round(performance.now()-testStarted),status:checksPassed?'passed':'failed',
    fixture_requests:calls.length,live_requests:0,
  })+'\n');
}
