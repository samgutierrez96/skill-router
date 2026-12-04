// Actual page with synthetic state/transport only. No production app or browser.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457'],calls=[],errors=[];
const pair='```\nSynthetic current reply.\n```\n\n```\nSynthetic current note.\n```';
const runs=ids.map((ticketId,index)=>({id:'saved-'+index,ticketId,route:'zendesk',state:'error',
  createdAt:1000+index,updatedAt:2000+index,query:'Original request for '+ticketId,
  data:{route:'zendesk',ticket_id:ticketId,status:'timeout',message:'Synthetic interrupted request.'}}));
const chats=ids.map(ticket_id=>({ticket_id,running:false,turns:[],instruction_mode:'project-native-v1'}));
const ticket=ticket_id=>({ticket_id,status:'open',ownership:'yours',draft_allowed:true,
  requester_id:42,incoming_id:101,checked_at:Date.now()/1000,
  latest_customer_message:{id:101,author_id:42,body:'Synthetic customer question.'},comments:[]});
let rateLimited=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity:true});
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:chats});
    else if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,
      ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)});
    else if(path==='/api/zendesk-review'&&payload.action==='read'){
      if(rateLimited){res.writeHead(429,{'Content-Type':'application/json'});
        res.end(JSON.stringify({status:'error',error_kind:'rate_limited',retry_after:60,message:'Synthetic Zendesk capacity limit.'}));return;}
      Object.assign(data,{ticket:ticket(payload.ticket_id),review_id:'a'.repeat(32)});
    }else if(path==='/api/run'){
      const anchor=runs.find(run=>run.id===payload.chat_binding?.request_id);
      assert.equal(anchor?.ticketId,payload.ticket_id,'Only the known same-ticket parent may bind a retry');
      Object.assign(data,{route:'zendesk',ticket_id:payload.ticket_id,result:pair,history_updated_at:Date.now()});
    }else data.tickets=[];
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{const clock=Date.now;window.fixtureClock=0;Date.now=()=>clock()+window.fixtureClock;});
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('saved-1')&&TicketReview.instance);
  await page.evaluate(()=>showRequest('saved-1'));await page.waitForFunction(()=>!ticketsLoading);
  await page.locator('#query').fill('Unsent operator wording.');
  const before=await page.locator('#ticket-history-label').textContent();
  await page.evaluate(chat=>renderTicketChat(chat),chats[0]);
  assert.equal(await page.evaluate(()=>activeTicket),ids[1],'A render cannot navigate to another ticket');
  assert.equal(await page.locator('#ticket-history-label').textContent(),before);
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator wording.');
  await page.evaluate(chat=>{
    const rows=conversationRows;conversationRows=()=>[];
    try{renderTicketChat(chat);}finally{conversationRows=rows;}
  },chats[1]);
  assert.doesNotMatch(await page.locator('#ticket-turns').textContent(),/Original request for 5123456/,
    'Fallback history may not label every unrelated run as this ticket');
  await page.evaluate(()=>{
    requestRuns().set('client-only',{id:'client-only',ticketId:'5123457',route:'zendesk',state:'error',
      query:ticketReplyCheckQuery('5123457'),createdAt:3000,updatedAt:4000,
      payload:{chat_binding:{request_id:'saved-1',original_workflow_id:'ticket:5123457'}},
      data:{status:'error',route:'zendesk',ticket_id:'5123457',reply_check:true,turn_submitted:false,message:'Synthetic read failed.'}});
    showRequest('client-only');
  });
  await page.locator('#query').fill('Try drafting again please.');await page.locator('#submit').click();
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output .copy-card'));
  const started=calls.filter(call=>call.path==='/api/run');
  assert.equal(started.length,1);assert.equal(started[0].payload.chat_binding.request_id,'saved-1');
  assert.equal(started[0].payload.ticket_id,ids[1]);
  assert.match(started[0].payload.query,/Draft only: do not send, post, update records, or repeat previous actions/);
  assert.equal(started[0].payload.zendesk_review_id,'a'.repeat(32),
    'An explicit draft retry must get fresh bound evidence before starting a model');
  await page.evaluate(()=>{
    requestRuns().set('invalid-origin',{id:'invalid-origin',ticketId:'5123457',route:'zendesk',state:'error',
      origin_workflow_id:'ticket:5123456',createdAt:5000,updatedAt:6000,data:{status:'error',message:'Synthetic invalid lineage.'}});
    showRequest('invalid-origin');
  });
  await page.locator('#query').fill('Revise this draft.');await page.locator('#submit').click();
  assert.equal(await page.evaluate(()=>runInFlight),false,'A rejected binding must not strand the page in Working');
  assert.equal(await page.locator('#query').inputValue(),'Revise this draft.');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'A real target mismatch still starts nothing');
  await page.evaluate(()=>showRequest('saved-1'));await page.waitForFunction(()=>!ticketsLoading);
  const readCount=()=>calls.filter(call=>call.path==='/api/zendesk-review'&&call.payload.action==='read').length;
  rateLimited=true;await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));const limited=readCount();
  for(let i=0;i<4;i++)await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(readCount(),limited,'Even explicit refreshes must honor the reported read cooldown');
  assert.match(await page.locator('#ticket-live-status').textContent(),/paused for Zendesk limits/);
  rateLimited=false;await page.evaluate(()=>{window.fixtureClock+=61000;});
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));assert.equal(readCount(),limited+1);
  const healthy=readCount();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(30);assert.equal(readCount(),healthy,'A focus event is not a forced duplicate message read');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'Cooldown recovery performs no workflow retry');
  assert.deepEqual(errors,[]);
  console.log('PASS: durable retry parent, rejected cross-ticket lineage, no Working deadlock, history/render isolation and shared read cooldown.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
