// Large saved-history reload with delayed read-only checks. Synthetic HTTP only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticket='5123456',now=Date.now(),calls=[],errors=[];
const text='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const chat={ticket_id:ticket,updated:now/1000,running:false,instruction_mode:'project-native-v1',turns:[
  {role:'user',request_id:'selected',text:'Check for new replies. Draft only.'},
  {role:'assistant',request_id:'selected',status:'finished',text,incoming_id:10,at:now/1000}]};
const tickets=[chat,...Array.from({length:256},(_,i)=>({ticket_id:String(5200000+i),updated:1,running:false,turns:[]}))];
const runs=Array.from({length:803},(_,i)=>({id:i?'synthetic-'+i:'selected',route:i%3?'xa-notes':'zendesk',
  ...(i%3?{notesCallId:'call-'+i}:{ticketId:i?tickets[1+i%256].ticket_id:ticket}),
  query:'Synthetic saved appointment inquiry.',state:'finished',createdAt:now-i*1000,updatedAt:now-i*1000,seenAt:now,
  data:{status:'finished',result:i?'Synthetic context and completed guidance. '.repeat(80):text}}));
let optionsRelease,deliveryRelease,backgroundRelease;
const waiting=[];
const held=setter=>new Promise(resolve=>{setter(resolve);waiting.push(resolve);});
const context={ticket_status:'solved',incoming_id:10,stamp:'fixture',actor:{id:2},requester:{id:1},
  email:{allowed:true},sms:{allowed:false},schema:{form_id:1,form_name:'Synthetic form',fields:[],conditions:[],statuses:[]}};
const saved={ticket_id:ticket,state:'confirmed',mode:'email_reply',body:'Synthetic customer reply.',context:{incoming_id:10}};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_review_read_only:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic-session',ready:true};
    else if(path==='/api/chat-history')data=payload.revision==='fixture-v1'
      ?{status:'finished',unchanged:true,revision:'fixture-v1'}:{...data,runs,preferences:{},ticket_history:tickets,revision:'fixture-v1'};
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets,...(payload.ticket_id?{ticket_chat:chat}:{})});
    else if(path==='/api/zendesk-status'){
      if(payload.ticket_ids.length>1)await held(resolve=>{backgroundRelease=resolve;});
      data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,status:'solved',label:'Solved'}));
    }else if(path==='/api/zendesk-review'){
      if(payload.action==='read')data.ticket={ticket_id:ticket,status:'solved',incoming_id:10,checked_at:now/1000,
        latest_customer_message:{id:10,body:'Synthetic customer inquiry.',author_id:1}};
      else Object.assign(data,{tickets:[],saved_tickets:[],has_more:false});
    }else if(path==='/api/zendesk-submit'&&payload.action==='options'){
      await held(resolve=>{optionsRelease=resolve;});
      Object.assign(data,{ticket_id:ticket,context:{...context,incoming_id:null,email:{allowed:false}},
        delivery_deferred:true,saved_actions:[saved],values:{},system_values:{status:'solved'}});
    }else if(path==='/api/zendesk-submit'&&payload.action==='delivery_options'){
      await held(resolve=>{deliveryRelease=resolve;});Object.assign(data,{ticket_id:ticket,form_id:1,context});
    }else if(path==='/api/zendesk-submit'&&payload.action==='receipts')data.actions=[saved];
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const browserContext=await browser.newContext();
  await browserContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await browserContext.addInitScript(ticket=>localStorage.setItem('skill-router-ticket',ticket),ticket);
  const page=await browserContext.newPage();page.on('pageerror',error=>errors.push(error.message));
  const start=performance.now();await page.goto(origin);
  await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(await page.locator('#output').getAttribute('data-ticket-complete'),'true',
    'Fresh Solved status and the matching local receipt restore completion before remote form checks');
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),['customer-reply'],
    'The exact saved incoming ID and local receipt prove the recorded reply, not handset delivery');
  assert.deepEqual(calls.find(row=>row.path==='/api/zendesk-status').payload.ticket_ids,[ticket],
    'Read the selected ticket before the saved backlog');
  const selectedStatusMs=Math.round(performance.now()-start);
  assert(backgroundRelease,'Selected status must be visible while background history checks are held');
  while(!optionsRelease)await new Promise(resolve=>setImmediate(resolve));optionsRelease();
  await page.waitForFunction(()=>!document.querySelector('[data-submit-load]').disabled);
  assert.equal(await page.locator('.ticket-submit-completed').count(),1,'Deferred delivery evidence does not undo ticket completion');
  assert.deepEqual(await page.evaluate(()=>TicketSubmit.instance.draftDeliveryState().confirmed),['customer-reply'],
    'Deferred controls do not erase the exact journaled reply');
  assert.equal(calls.some(row=>row.path==='/api/zendesk-submit'&&row.payload.action==='delivery_options'),false,
    'A settled reply needs no outbound route lookup merely to display its outcome');
  await page.locator('#query').fill('Preserve this unsent synthetic text.');
  const snapshot=await page.evaluate(()=>({rows:document.querySelectorAll('.conversation-row').length,keys:[...requestRuns().keys()]}));
  assert.equal(snapshot.keys.length,803);
  const unchanged=await page.evaluate(async()=>{
    let builds=0;const build=HistoryView.build;HistoryView.build=(...args)=>{builds++;return build(...args);};
    try{await restoreHistory();return builds;}finally{HistoryView.build=build;}
  });
  assert.equal(unchanged,0,'Unchanged history must not reconstruct or repaint all saved workflows');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent synthetic text.');
  assert.equal(await page.locator('.ticket-submit-completed').count(),1);
  assert.equal(calls.some(({path,payload})=>path==='/api/run'||path==='/api/stop'
    ||path==='/api/zendesk-submit'&&!['options','delivery_options','receipts'].includes(payload.action)),false,
    'Startup, polling and status recovery never generate, send, post or verify a write');
  assert.deepEqual(errors,[]);
  console.log(`PASS: 803 synthetic saved requests; selected status before held backlog (${selectedStatusMs}ms in this fixture); independent ticket completion and pending/matching delivery evidence; unchanged polls use zero history builds; unsent text preserved.`);
}finally{
  for(const resolve of waiting)resolve();
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
