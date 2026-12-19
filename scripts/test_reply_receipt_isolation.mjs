// Isolated synthetic app data only. Never connect to a working browser or Zendesk.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const first='5123456',second='5123457',third='5123458',calls=[],errors=[];
const reply='Synthetic reply with a document attached in Zendesk.';
const states=new Map();
const context=id=>({ticket_status:states.get(id)||'solved',incoming_id:id===first?20:30,subject:'Synthetic request',
  stamp:'stamp-'+id,actor:{id:43,name:'Test Agent'},requester:{id:42},
  email:{allowed:true,to:[],cc:[],followers:[]},sms:{allowed:true,applicable:true,route:'opendoor_webhook'},
  schema:{form_id:10,form_name:'Fixture',fields:[],conditions:[],statuses:[]}});
const pending={ticket_id:first,approval_id:'synthetic-sms',state:'unconfirmed',mode:'sms_reply',
  body:reply,selection:{mode:'sms_reply',body:reply},context:context(first),plan:{status:'solved'},
  ticket_update_verified:true,audit_id:101,comment_id:21,delivery_state:'sms_webhook_unconfirmed',
  blocker:'Reply and ticket changes are verified in Zendesk. SMS handoff is not yet confirmed. Verify the saved attempt; do not resend.'};
let rows=[],deferOptions=false,releaseOptions;
const draft=`<div class="copy-card" data-deliverable="customer-reply"><pre>${reply}</pre></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic private note.</pre></div>`;
const inbound={id:30,author_id:42,body:'Synthetic inbound.',created_at:'2026-12-10T16:00:00Z'};
const outbound={id:31,author_id:43,body:reply,public:true,truncated:false,created_at:'2026-12-10T16:01:00Z'};
const evidence=(id=second)=>({ticket_id:id,requester_id:42,customer_author_ids:[42],
  checked_at:1796920000,read_only:true,latest_customer_message:inbound,comments:[outbound]});
const html=`<!doctype html><meta charset="utf-8"><div id="output">${draft}</div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'${first}',renderedTicket:'${first}',version:1,
  draftIncomingId:20,ticketStatus:{status:'solved'}};
window.instance=TicketSubmit.create({document,current:()=>view,request:async payload=>{
  const response=await fetch('/api',{method:'POST',body:JSON.stringify(payload)});return response.json();
}});</script>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body);
    assert(['options','delivery_options','receipts','prepare'].includes(body.action),'Reconciliation must never send or verify a write');
    const id=body.ticket_id;let data={status:'finished',ticket_id:id};
    if(body.action==='options'){
      if(deferOptions)await new Promise(resolve=>{releaseOptions=resolve;});
      data={...data,context:context(id),values:{},system_values:{status:context(id).ticket_status},saved_actions:rows};
    }else if(body.action==='receipts')data.actions=rows;
    else if(body.action==='prepare')data={...data,state:'ready',approval_id:'synthetic-review',context:context(id),
      mode:body.selection.mode,body:body.selection.body,selection:body.selection,plan:{status:body.selection.status},expires_at:Date.now()/1000+300};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  if(req.url==='/ticket-submit.js'){
    res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../ticket-submit.js',import.meta.url)));return;
  }
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details');
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/Current draft not verified/,
    'Missing local evidence must not claim that a manual reply was never sent');
  assert.doesNotMatch(await page.locator('[data-ticket-reply-unsent]').innerText(),/never sent|Send it from/);

  // A late-loaded Router SMS receipt replaces, rather than coexists with, the
  // initial missing-receipt banner. Handoff uncertainty still blocks resend.
  rows=[pending];await page.locator('[data-ticket-disposition]').click();await page.locator('[data-submit-load]').click();
  await page.locator('[data-ticket-verify]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0,'Unconfirmed SMS is not an unsent draft');
  assert.match(await page.locator('[data-ticket-submission-outcome]').innerText(),/Reply saved.*SMS handoff unconfirmed/s);
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'A recorded reply does not settle SMS handoff');
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false,'Pending attempt blocks any resend');
  // Identical reply wording does not make an older SMS the new draft's outcome.
  for(const [anchor,earlier] of [[30,true],[20,false],[null,false],[10,false]]){
    await page.evaluate(anchor=>{
      view={...view,version:view.version+1,draftIncomingId:anchor};
      instance.attach();
    },anchor);
    await page.locator('[data-ticket-verify]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-ticket-submission-outcome][data-earlier-sms]').count(),Number(earlier));
    assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().unconfirmed),earlier?[]:['customer-reply']);
    assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  }

  // Switch tickets while reusing the same draft nodes. Ticket ownership, not
  // DOM identity or matching wording, must reset every old banner and receipt.
  rows=[];
  await page.evaluate(({second,evidence})=>{
    view={...view,ticket:second,renderedTicket:second,version:2,draftIncomingId:30,conversationEvidence:evidence};
    instance.attach();
  },{second,evidence:evidence()});
  await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(await page.locator('[data-ticket-reply-unsent],[data-ticket-submission-outcome],[data-ticket-current-status]').count(),0);
  assert.match(await page.locator('[data-ticket-completion]').innerText(),new RegExp(second));
  assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),['customer-reply'],
    'The same-ticket public comment independently verifies the manual reply');
  assert.equal(await page.locator('[data-ticket-verify]').isVisible(),false,'Another ticket cannot inherit the SMS verification button');

  // Same body on an unrelated ticket, an old inbound, private/truncated text,
  // a customer author or an unknown actor must never suppress the warning.
  for(const invalid of [evidence(first),{...evidence(),read_only:false},{...evidence(),checked_at:0},
    {...evidence(),comments:[{...outbound,public:false}]},
    {...evidence(),comments:[{...outbound,truncated:true}]},
    {...evidence(),comments:[{...outbound,author_id:42}]},
    {...evidence(),comments:[{...outbound,author_id:99}]},
    {...evidence(),comments:[{...outbound,created_at:'2026-12-10T15:00:00Z'}]},
    {...evidence(),requester_id:99},null]){
    await page.evaluate(value=>{view.conversationEvidence=value;instance.refreshStatus();},invalid);
    await page.locator('[data-ticket-reply-unsent]').waitFor();
    assert.equal(await page.locator('[data-ticket-reply-history]').count(),0);
    assert.equal(await page.locator('[data-ticket-completion]').count(),0);
    assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),[]);
  }
  // A public response is real history, not a receipt for a different draft.
  for(const [value,expected] of [
    [{...evidence(),latest_customer_message:{...inbound,id:29}},/can’t confirm this draft/],
    [{...evidence(),comments:[{...outbound,body:reply+' Different.'}]},/different wording/],
    [{...evidence(),comments:[{...outbound,id:28,created_at:'2026-12-10T15:01:00Z'}]},/customer followed up/]
  ]){
    await page.evaluate(value=>{view.conversationEvidence=value;instance.refreshStatus();},value);
    const notice=page.locator('[data-ticket-reply-history]');
    assert.match(await notice.innerText(),expected);
    if(value.comments[0].id>30)assert.doesNotMatch(await notice.innerText(),/customer followed up/);
    assert.equal(await page.locator('[data-ticket-completion]').count(),0);
    assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),[]);
  }
  // An earlier verified Router comment outside the short preview still counts
  // as history, but only for the same operator, ticket and requester.
  const prior={...pending,ticket_id:second,state:'confirmed',public:true,mode:'email_reply',
    context:{...context(second),incoming_id:20},selection:{mode:'email_reply',body:'Earlier response.'},
    body:'Earlier response.',delivery_state:'notification_recorded',blocker:''};
  for(const row of [prior,{...prior,ticket_id:first},{...prior,public:false},{...prior,ticket_update_verified:false},
    {...prior,context:{...prior.context,requester:{id:77}}},{...prior,context:{...prior.context,actor:{id:77}}}]){
    rows=[row];
    await page.evaluate(()=>{view={...view,version:view.version+1,conversationEvidence:null};instance.attach();});
    await page.locator('[data-ticket-reply-unsent]').waitFor();
    assert.equal(await page.locator('[data-ticket-reply-history]').count(),Number(row===prior));
    assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),[]);
  }
  rows=[];
  await page.evaluate(value=>{view.conversationEvidence=value;instance.refreshStatus();},evidence());
  await page.locator('.ticket-submit-completed').waitFor();

  // A manual public reply discovered after review must cancel approval, not
  // allow either email or SMS to resend the already-recorded wording.
  states.set(third,'open');
  await page.evaluate(({third,draft})=>{
    view={...view,ticket:third,renderedTicket:third,version:3,ticketStatus:{status:'open'},conversationEvidence:null};
    output.innerHTML=draft;instance.attach();
  },{third,draft});
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]')?.value==='sms_reply');
  await page.locator('[data-ticket-disposition]').click();
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  await page.evaluate(value=>{view.conversationEvidence=value;instance.refreshStatus();},evidence(third));
  assert.equal(await page.locator('[aria-label="What to submit"] option[value="email_reply"]').evaluate(node=>node.disabled),true);
  assert.equal(await page.locator('[aria-label="What to submit"] option[value="sms_reply"]').evaluate(node=>node.disabled),true);
  await page.locator('[data-submit-approve]').click();
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'Late public read-back invalidates the send approval');
  assert.equal(calls.filter(row=>row.action==='submit').length,0);

  // An older in-flight options response cannot restore a warning onto the
  // ticket opened afterward, even when its request/version happen to match.
  states.delete(third);rows=[];deferOptions=true;
  await page.evaluate(({third,draft})=>{
    view={...view,ticket:third,renderedTicket:third,version:4,ticketStatus:{status:'solved'},conversationEvidence:null};
    output.innerHTML=draft;instance.attach();
  },{third,draft});
  await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.disabled);
  while(!releaseOptions)await new Promise(resolve=>setTimeout(resolve,10));
  deferOptions=false;
  await page.evaluate(({second,evidence})=>{
    view={...view,ticket:second,renderedTicket:second,version:5,conversationEvidence:evidence};instance.attach();
  },{second,evidence:evidence()});
  await page.locator('.ticket-submit-completed').waitFor();releaseOptions();
  await page.waitForTimeout(60);
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0);
  assert.deepEqual(errors,[]);
  assert(calls.every(row=>['options','delivery_options','receipts','prepare'].includes(row.action)));
  console.log('PASS: independent Router SMS/manual Zendesk outcomes, no unsupported never-sent claim, exact-ticket/inbound/author/body read-back, reused-node and late-response isolation; no writes.');
}finally{releaseOptions?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
