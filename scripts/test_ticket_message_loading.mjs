// Saved-thread loading races against isolated HTTP and a fresh headless browser.
// No production service, working Chrome, model calls or customer systems.
import assert from 'node:assert/strict';
import {createServer, artifactPath} from './browser_fixture.mjs';
import {readFile, appendFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],held=[];
let failRead=false,holdRead=true,stamp=100,readStarted;
const message=(id,author_id,body)=>({id,author_id,body,public:true,created_at:`2026-11-23T12:${id}:00Z`});
const comments=[message(10,42,'Synthetic first question.'),message(11,43,'Synthetic public response.'),
  message(12,42,'Synthetic latest question.'),{...message(13,43,'PRIVATE-NOTE-SENTINEL'),public:false}];
const ticket=(ticket_id,full=false)=>({ticket_id,status:'open',requester_id:42,requester_name:'Alex Example',
  updated_at:'2026-11-23T12:13:00Z',incoming_id:12,latest_customer_message:comments[2],
  customer_author_ids:[42],checked_at:full?++stamp:1,evidence_fingerprint:'synthetic-original',
  ...(full?{comments,omitted_comments:0}:{})});
const chats=['5123456','5123457'].map(ticket_id=>({ticket_id,updated:1,running:false,
  ticket_review:ticket(ticket_id),turns:[{role:'assistant',status:'finished',request_id:`draft-${ticket_id}`,
    text:'```\nSynthetic saved customer draft.\n```\n\n```\nSynthetic saved internal note.\n```',incoming_id:12}]}));
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:chats});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,
      ...(payload.ticket_id?{ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)}:{})});
    else if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-review'&&payload.action==='read'){
      data=failRead?{status:'error',message:'Synthetic read unavailable.'}:{...data,ticket:ticket(payload.ticket_id,true)};
      if(holdRead)await new Promise(resolve=>{held.push({ticket:payload.ticket_id,resolve});readStarted?.();});
    }else if(path==='/api/zendesk-review')Object.assign(data,{tickets:[],saved_tickets:[],has_more:false});
    else if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({
      ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
    else if(path==='/api/zendesk-submit'&&['options','receipts','note_receipts'].includes(payload.action))data.actions=[];
    else errors.push(`Unexpected operational endpoint: ${path}`);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,started=performance.now();
const browser=await chromium.launch({headless:true});let passed=false;
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>delay===15000?991:interval(fn,delay,...args);
  });
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns.ticketHistory?.length===2);
  const initialRead=new Promise(resolve=>{readStarted=resolve;});
  await page.evaluate(()=>openTicket('5123456'));
  await initialRead;
  await page.evaluate(()=>refreshTickets('5123456'));
  assert.equal(held.length,1,'Opening and saved-history hydration share one message read');
  assert.match(await page.locator('#thread-rail-sub').textContent(),/Loading conversation/);
  assert.equal(await page.locator('[data-conversation-loading]').count(),1,
    'A saved single-message preview is clearly marked as loading, not complete');
  if(process.env.MESSAGE_LOADING_SCREENSHOTS){
    const path=await artifactPath('message-loading.png');
    await page.screenshot({path});console.log(`Synthetic loading screenshot: ${path}`);
  }
  await page.locator('#query').fill('Synthetic unsent follow-up.');
  const before=await page.locator('#output').innerHTML();
  // The returned saved preview is a new object, not new customer evidence.
  held.shift().resolve();
  await page.waitForFunction(()=>document.querySelectorAll('#thread-rail-scroll .ticket-chat-message').length===3,
    null,{timeout:2000});
  assert.equal(calls.filter(call=>call.path==='/api/zendesk-review'&&call.payload.action==='read').length,1,
    'The first full read renders without waiting for a second polling tick');
  assert.doesNotMatch(await page.locator('#thread-rail-scroll').textContent(),/PRIVATE-NOTE-SENTINEL|Synthetic saved/);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent follow-up.');
  assert.equal(await page.locator('#output').innerHTML(),before,'Thread loading preserves the unsent draft');
  assert.equal(await page.locator('[data-conversation-loading]').count(),0,'Loading settles on the first result');
  if(process.env.MESSAGE_LOADING_SCREENSHOTS){
    const path=await artifactPath('message-loaded.png');
    await page.screenshot({path});console.log(`Synthetic loaded screenshot: ${path}`);
  }
  // A newer compact snapshot of the exact same source evidence must not strip
  // an already fetched thread. A reload would otherwise flash the one-message
  // preview again, even though the complete in-memory conversation is present.
  await page.evaluate(review=>TicketReview.instance.showIdentity(review),{
    ...ticket('5123456'),checked_at:++stamp});
  assert.equal(await page.locator('#thread-rail-scroll .ticket-chat-message').count(),3);
  await page.evaluate(()=>refreshTickets('5123456'));
  assert.equal(await page.locator('#thread-rail-scroll .ticket-chat-message').count(),3);
  // The failure path has the same hydration race and must not disappear until
  // the next poll. It keeps the saved preview and draft, with an honest outcome.
  failRead=true;
  const failedRead=new Promise(resolve=>{readStarted=resolve;});
  await page.evaluate(()=>openTicket('5123457'));
  await failedRead;
  await page.evaluate(()=>refreshTickets('5123457'));
  assert.equal(await page.locator('[data-conversation-loading]').count(),1);
  held.shift().resolve();
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').dataset.refreshState==='unavailable');
  assert.equal(await page.locator('[data-conversation-loading]').count(),0,'A failed read cannot leave a loading indicator');
  assert.match(await page.locator('#thread-rail-scroll').textContent(),/Synthetic latest question/);
  assert.match(await page.locator('#output').textContent(),/Synthetic saved customer draft/);
  failRead=false;holdRead=false;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('#thread-rail-scroll .ticket-chat-message').count(),3,
    'A successful retry replaces the partial saved preview without generating');
  // A newer fingerprint cannot borrow older comments even when the latest
  // incoming message/update stamp did not change (for example an edited reply).
  await page.evaluate(review=>TicketReview.instance.showIdentity(review),{
    ...ticket('5123457'),checked_at:++stamp,evidence_fingerprint:'synthetic-changed'});
  assert.equal(await page.locator('#thread-rail-scroll .ticket-chat-message').count(),1,
    'Different full-source evidence cannot inherit a supposedly current thread');
  assert.equal(calls.some(({path})=>path==='/api/run'),false);
  assert.deepEqual(errors,[]);passed=true;
  console.log('PASS: first-read thread rendering and error recovery survive saved-preview hydration; cached full threads persist only for matching evidence; no polling delay, duplicate reads, draft changes or operational actions.');
}finally{
  for(const item of held)item.resolve();
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  try{await appendFile(await artifactPath('message-loading-timing.jsonl'),JSON.stringify({
    scenario:'saved-message-loading',runtime:'isolated-headless',clock:'monotonic',
    browser_ms:Math.round(performance.now()-started),status:passed?'passed':'failed',live_requests:0})+'\n');}catch{}
}
