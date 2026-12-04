// Fresh connector reads reconcile display status only. Synthetic loopback data;
// no working browser, customer record, model call or external mutation.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const first='5123456',other='5123457',calls=[],errors=[];
const states=new Map([[first,'solved'],[other,'solved']]);
let wrongTicket=false,available=true;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){
    res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;
  }
  if(!path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let raw='';for await(const part of req)raw+=part;
  const body=raw?JSON.parse(raw):{};calls.push({path,body});
  assert.notEqual(path,'/api/run','Read-only status recovery must never start a model or workflow');
  if(body.action)assert(['read','discover','activity','list','status'].includes(body.action),'No action is authorized by a status read');
  const data={status:'finished',runs:[],tickets:[],saved_tickets:[],ticket_history:[],actions:[],preferences:{},
    notes_chat:{id:'synthetic',ready:true}};
  if(path==='/api/runtime')data.zendesk_project_native=true;
  else if(path==='/api/zendesk-status')data.tickets=body.ticket_ids.map(ticket_id=>({
    ticket_id,status:states.get(ticket_id),label:states.get(ticket_id),available,ownership:'yours'}));
  else if(path==='/api/zendesk-review'&&body.action==='read')data.ticket={
    ticket_id:wrongTicket?other:body.ticket_id,status:states.get(body.ticket_id),requester_id:42,
    latest_customer_message:{id:101,author_id:42,body:'Synthetic customer message.'}};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.TicketReview?.instance);
  await page.evaluate(ids=>ticketStatusTracker.refresh(ids,true),[first,other]);
  assert.equal(await page.evaluate(id=>ticketStatusTracker.snapshot()[id].status,first),'solved');
  const statusCalls=()=>calls.filter(row=>row.path==='/api/zendesk-status');
  const messageCalls=()=>calls.filter(row=>row.path==='/api/zendesk-review'&&row.body.action==='read');
  let before=statusCalls().length,reads=messageCalls().length;
  states.set(first,'open');
  await page.evaluate(id=>Promise.all([TicketReview.instance.readTicket(id),TicketReview.instance.readTicket(id)]),first);
  await page.waitForFunction(id=>ticketStatusTracker.snapshot()[id]?.status==='open'
    &&!ticketStatusTracker.snapshot()[id].checking,first);
  assert.equal(messageCalls().length,reads+1,'Concurrent consumers share one exact-ticket message read');
  assert.deepEqual(statusCalls().slice(before).map(row=>row.body.ticket_ids),[[first]],
    'A contradictory fresh read checks that ticket once, never the unrelated record');
  assert.equal(await page.evaluate(id=>ticketStatusTracker.snapshot()[id].status,other),'solved');
  before=statusCalls().length;
  await page.evaluate(()=>{for(let i=0;i<5;i++)TicketReview.instance.refreshActions();});
  assert.equal(statusCalls().length,before,'Re-rendering cached previews cannot start status polling');

  states.set(first,'solved');wrongTicket=true;
  const rejected=await page.evaluate(async id=>{
    try{await TicketReview.instance.prepareDraft(id,false);return false;}
    catch(error){return /did not match/.test(error.message);}
  },first);
  assert.equal(rejected,true);
  assert.equal(statusCalls().length,before,'A wrong-ticket response never invalidates either status');
  assert.equal(await page.evaluate(id=>ticketStatusTracker.snapshot()[id].status,first),'open');

  wrongTicket=false;available=false;
  await page.evaluate(id=>TicketReview.instance.readTicket(id),first);
  await page.waitForFunction(id=>ticketStatusTracker.snapshot()[id]?.unavailable===true
    &&!ticketStatusTracker.snapshot()[id].checking,first);
  assert.deepEqual(statusCalls().slice(before).map(row=>row.body.ticket_ids),[[first]]);
  assert.equal(await page.evaluate(id=>ticketStatusTracker.snapshot()[id].status,first),null,
    'An unavailable reconciliation cannot certify a solve from the message hint');
  before=statusCalls().length;
  await page.evaluate(()=>{for(let i=0;i<5;i++)TicketReview.instance.refreshActions();});
  assert.equal(statusCalls().length,before,'An unavailable result cannot create a render/read loop');
  assert.equal(calls.some(row=>row.path==='/api/run'),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: fresh exact-ticket status reconciliation; concurrent-read coalescing, wrong-ticket rejection, unrelated-record isolation, cached-render/no-loop guards and unavailable-status safety; no actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
