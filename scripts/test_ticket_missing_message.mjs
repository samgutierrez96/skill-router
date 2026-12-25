// Actual page, synthetic records, isolated HTTP and headless browser only.
// A missing requester message never permits an automatic draft/send/post.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457'],calls=[],errors=[];
const comment=(id,author_id,body,publicMessage=true)=>({id,author_id,body,public:publicMessage,created_at:'2026-11-19T18:00:00Z'});
const publicReply=comment(1,43,'Synthetic public conversation remains readable.');
const privateNote=comment(2,43,'PRIVATE-SENTINEL must never appear in the public thread.',false);
let missing=true,comments=[publicReply,privateNote],requester=42,failRead=false,blocked=false,stamp=100;
const customer=comment(3,42,'Synthetic customer message has now arrived.');
const ticket=number=>({ticket_id:number,subject:'Synthetic inbox ticket',status:'open',channel:'api',
  requester_id:requester,requester_name:'Alex Example',ownership:blocked?'elsewhere':'yours',draft_allowed:!blocked,
  comments:missing?comments:[publicReply,customer],latest_customer_message:missing?null:customer,
  incoming_id:missing?null:3,checked_at:++stamp});
const chats=ids.map(ticket_id=>({ticket_id,running:false,updated:1,turns:[]}));
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js',
  'thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js',
  'ticket-inbox-sync.js','automatic-corrections.js','request-macros.js','request-macros.css','call-recognition.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:chats};
    else if(path==='/api/ticket-chats')data={...data,tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'synthetic',ready:true}};
    else if(path==='/api/zendesk-review'){
      if(payload.action==='discover')data={...data,tickets:ids.map(ticket),saved_tickets:chats,has_more:false};
      else if(payload.action==='activity')data={...data,tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false}))};
      else data=failRead?{status:'error',message:'Synthetic read unavailable.'}
        :{...data,ticket:ticket(payload.ticket_id),review_id:'a'.repeat(32)};
    }
    else if(path==='/api/zendesk-status')data={...data,tickets:(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}))};
    else if(path==='/api/zendesk-submit'&&['options','receipts','note_receipts'].includes(payload.action))data={...data,actions:[]};
    else if(path==='/api/run'){
      const chat=chats.find(chat=>chat.ticket_id===payload.ticket_id);
      const text='```\nSynthetic manually requested draft.\n```\n\n```\nSynthetic internal note.\n```';
      chat.turns.push({role:'assistant',status:'finished',text,request_id:payload.request_id});
      data={...data,ticket_id:chat.ticket_id,route:'zendesk',result:text,ticket_chat:chat};
    } else if(/submit|post|send|correction/.test(path))throw Error('No operational endpoint is permitted.');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketReview?.instance);
  await page.evaluate(id=>openTicket(id),ids[0]);
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').dataset.refreshState);
  const incoming=page.locator('#ticket-incoming'),notice=page.locator('[data-message-unavailable]');
  const rail=page.locator('#thread-rail-scroll');
  assert.equal(await incoming.isVisible(),true,'An inbox ticket without a requester message must not become a blank workspace');
  assert.equal(await page.locator('#workspace-empty').isVisible(),false);
  assert.match(await notice.textContent(),/public messages.*no.*verified|none.*verified/i);
  assert.match(await notice.textContent(),/automatic drafting.*paused/i);
  assert.match(await incoming.textContent(),/Synthetic inbox ticket/);
  assert.match(await rail.textContent(),/Synthetic public conversation remains readable/);
  assert.doesNotMatch(await rail.textContent(),/PRIVATE-SENTINEL/);
  assert.equal(await page.locator('#ticket-live-status').getAttribute('data-refresh-state'),'no-customer-message');
  assert.doesNotMatch(await page.locator('#ticket-live-status').textContent(),/^Customer messages checked/);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Opening/rechecking a missing preview never starts a model turn');

  await page.locator('#query').fill('Unsent operator context.');
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator context.');
  assert.equal(await notice.isVisible(),true);
  await page.locator('#query').fill('');
  for(const variant of ['private','empty','unknown-requester']){
    comments=variant==='empty'?[]:[privateNote];requester=variant==='unknown-requester'?null:42;
    await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    assert.equal(await notice.isVisible(),true,variant+': the reason stays visible');
    assert.match(await notice.textContent(),variant==='private'?/private\/internal/:variant==='empty'?/No comments were returned/:/requester.*not.*verified/i);
    assert.doesNotMatch(await incoming.textContent()+await rail.textContent(),/PRIVATE-SENTINEL/);
    assert.match(await rail.textContent(),/No public messages/);
  }
  requester=42;comments=[publicReply];
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  blocked=true;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.match(await incoming.textContent(),/Assigned elsewhere/,'Missing-preview tickets retain assignment restrictions');
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  await page.locator('[data-incoming-draft]').dispatchEvent('click');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'A missing message never bypasses assignment guards');
  blocked=false;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  failRead=true;
  await page.locator('.ticket-incoming-summary').click();
  await page.getByRole('button',{name:'Check again',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').dataset.refreshState==='unavailable');
  assert.match(await rail.textContent(),/Synthetic public conversation remains readable/,'A failed retry retains known conversation evidence');
  failRead=false;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await notice.waitFor({state:'visible',timeout:3000});
    await page.waitForFunction(wide=>wide?Boolean(document.querySelector('#thread-rail-scroll .ticket-chat'))
      :Boolean(document.querySelector('#ticket-incoming .ticket-chat')),width>=1200);
    assert.equal(await notice.isVisible(),true,'The reason is visible in every layout');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.MISSING_MESSAGE_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.MISSING_MESSAGE_SCREENSHOT_DIR}/missing-${width}-${theme}.png`});
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.evaluate(id=>openTicket(id),ids[1]);
  await page.waitForFunction(id=>document.querySelector('#ticket-incoming').dataset.ticketId===id,ids[1]);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0);
  // The existing deliberate first-draft path remains available and bound to
  // the selected ticket. This synthetic response is not a live model claim.
  await page.locator('[data-incoming-draft]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#output .copy-card').length===2);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1);
  assert.equal(calls.find(call=>call.path==='/api/run').payload.ticket_id,ids[1]);
  assert.match(await page.locator('#output').textContent(),/Synthetic manually requested draft/);
  assert.equal(await notice.isVisible(),true,'A draft never invents the missing customer-message evidence');
  assert.equal(await incoming.locator('details.ticket-incoming-context').evaluate(el=>el.open),false,
    'A draft must not force open the separate missing-message panel above the copy boxes');
  assert.equal(await page.locator('#ticket-live-status').isVisible(),false,'Keep the redundant check time in Details');
  missing=false;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await notice.count(),0,'A later verified customer message replaces the missing-preview explanation');
  assert.match(await incoming.textContent(),/Synthetic customer message has now arrived/);
  assert.equal(await page.locator('#ticket-live-status').getAttribute('data-refresh-state'),'current');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'Read-only message arrival does not replay the manual draft');
  assert.deepEqual(errors,[]);
  console.log('PASS: missing-message tickets stay visible with accurate reasons, public conversation, safe retry, responsive layouts and deliberate ticket-bound drafting; new verified messages recover normally.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
