// Real UI, synthetic requests, separate headless browser. No working Chrome,
// customer record, model call, live connector or production state is accessed.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const files=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js',
  'ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const calls=[],errors=[],held=[];
let response,hold=false;
const ticket={ticket_id:'5123456',requester_id:42,requester_name:'Alex Example',status:'open',
  requester_email:'alex@example.invalid',requester_phone:'+12025550142',
  incoming_id:null,latest_customer_message:null,checked_at:1,comments:[
    {id:7,author_id:43,body:'Synthetic outgoing access inquiry.',public:true,created_at:'2026-12-07T15:00:00Z'}]};
const connected=(extra={})=>({status:'finished',connection_status:'connected',ticket_id:ticket.ticket_id,
  requester_id:42,requester_email:ticket.requester_email,requester_phone:ticket.requester_phone,
  checked_at:1,customer_id:'00000000-0000-4000-8000-000000000042',messages:[
    {source:'opshub',id:'sms-1',body:'Synthetic verified history.',direction:'inbound',
      delivery_status:'received',created_at:'2026-12-07T14:00:00Z'}],...extra});
const unavailable={status:'error',error_kind:'unavailable',message:'Synthetic temporary connector failure.'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished',runs:[],ticket_history:[],tickets:[],actions:[],preferences:{},
      notes_chat:{ready:true,id:'synthetic'}};
    if(payload.action==='opshub-thread'){
      data=structuredClone(response);
      if(hold)await new Promise(resolve=>held.push(resolve));
    }
    if(path==='/api/run'||/post|send|correction/.test(path)
        || path==='/api/zendesk-submit'&&!['receipts','note_receipts','options'].includes(payload.action)){
      errors.push(`Unexpected operational request: ${path}`);
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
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
  await page.evaluate(()=>{window.historyClock=Date.now();Date.now=()=>window.historyClock;});
  let revision=1;
  const show=async(value=ticket,advance=0)=>page.evaluate(({value,advance,revision})=>{
    window.historyClock+=advance;activeTicket=value.ticket_id;workflowMode.value='zendesk';
    TicketReview.instance.showIdentity({...value,checked_at:revision});
  },{value,advance,revision:++revision});
  const reads=()=>calls.filter(call=>call.payload.action==='opshub-thread').length;
  const settled=()=>page.waitForFunction(()=>{
    const status=document.querySelector('.ticket-chat-connection');
    return status&&!status.textContent.includes('Reading OpsHub');
  });
  const status=page.locator('.ticket-chat-connection');
  const sms=page.locator('[data-message-source="opshub"]');
  await page.locator('#query').fill('Synthetic unsent operator input.');

  // The initial read needs no button or incoming requester message. Temporary
  // failures retry via existing active-ticket refreshes, not workflow replay.
  response=unavailable;
  await show();await settled();
  assert.equal(reads(),1);
  assert.match(await status.textContent(),/Retrying automatically/);
  await show();await settled();
  await show(ticket,14999);await settled();assert.equal(reads(),1,'No rapid retry');
  response=connected();
  await show(ticket,1);await settled();
  assert.equal(reads(),2);assert.equal(await sms.count(),1);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent operator input.');
  assert.equal(await page.locator('[data-incoming-draft]').isEnabled(),true,'Manual draft fallback is unchanged');
  assert.match(await page.locator('[data-message-unavailable]').textContent(),/none was verified/);
  await show();await settled();assert.equal(reads(),2,'Successful reads keep the minute cache');

  // New failures get two backed-off retries, then remain visible for an
  // explicit retry. No amount of polling makes a permanent read loop.
  response=unavailable;
  await show(ticket,60000);await settled();const first=reads();
  await show(ticket,15000);await settled();assert.equal(reads(),first+1);
  await show(ticket,59999);await settled();assert.equal(reads(),first+1);
  await show(ticket,1);await settled();assert.equal(reads(),first+2);
  assert.doesNotMatch(await status.textContent(),/Retrying automatically/);
  await show(ticket,3600000);await settled();assert.equal(reads(),first+2);
  response=connected();
  await status.getByRole('button',{name:'Retry OpsHub history',exact:true}).click();await settled();
  assert.equal(reads(),first+3);assert.equal(await sms.count(),1);

  // Authentication, ambiguous contacts and mismatched responses never trigger
  // autonomous retries or inherit earlier verified SMS bubbles.
  for(const result of [
    {status:'error',error_kind:'sign_in_required',message:'OpsHub sign-in has expired.'},
    connected({connection_status:'ambiguous',message:'Multiple OpsHub customers match.',messages:[]}),
    connected({requester_id:99}),
  ]){
    const selected={...ticket,ticket_id:String(Number(ticket.ticket_id)+revision)};
    response={...result,...(result.status==='finished'?{ticket_id:selected.ticket_id}:{})};
    await show(selected);await settled();const count=reads();
    assert.equal(await sms.count(),0);
    await show(selected,3600000);await settled();assert.equal(reads(),count);
    assert.doesNotMatch(await status.textContent(),/Retrying automatically/);
  }

  // Honor provider backoff; in-flight refreshes coalesce. A late completion
  // stays with its original request, not another selected ticket/contact.
  const limited={...ticket,ticket_id:'5123490'};
  response={...unavailable,error_kind:'rate_limited',retry_after:120};
  await show(limited);await settled();const limitCount=reads();
  await show(limited,119999);await settled();assert.equal(reads(),limitCount);
  response=connected({ticket_id:limited.ticket_id});hold=true;
  await show(limited,1);
  await page.waitForFunction(()=>document.querySelector('.ticket-chat-connection').textContent.includes('Reading OpsHub'));
  await show(limited,60000);assert.equal(reads(),limitCount+1);
  hold=false;
  const other={...ticket,ticket_id:'5123491',requester_email:'other@example.invalid'};
  response=connected({ticket_id:other.ticket_id,requester_email:other.requester_email,messages:[]});
  await show(other);await settled();
  held.shift()();
  await page.waitForTimeout(30);
  assert.equal(await sms.count(),0,'A late response never populates another ticket');
  const retainedCount=reads();
  await show(other,1000);await settled();assert.equal(reads(),retainedCount);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent operator input.');

  const network={...ticket,ticket_id:'5123492'};
  let networkReads=0;
  await page.route('**/api/zendesk-review',async route=>{
    if(route.request().postDataJSON()?.action==='opshub-thread'){
      networkReads++;
      if(networkReads===1){await route.abort('failed');return;}
    }
    await route.continue();
  });
  response=connected({ticket_id:network.ticket_id});
  await show(network);await settled();
  assert.equal(networkReads,1);assert.match(await status.textContent(),/Retrying automatically/);
  await show(network,15000);await settled();
  assert.equal(networkReads,2);assert.equal(await sms.count(),1,'A temporary browser-network error also recovers');

  const hidden={...ticket,ticket_id:'5123493'};
  response=connected({ticket_id:hidden.ticket_id});
  const visibleReads=reads();
  await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));
  await show(hidden,60000);assert.equal(reads(),visibleReads,'A hidden document starts no history read');
  await page.evaluate(()=>delete document.hidden);
  await show(hidden);await settled();assert.equal(reads(),visibleReads+1);
  assert.deepEqual(errors,[]);
  console.log('PASS: automatic OpsHub load without an inbound reply; bounded 15s/60s recovery, rate limits, auth/identity stops, request coalescing, stale-view isolation and unsent input; no generation or live actions.');
}finally{
  for(const release of held)release();
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
