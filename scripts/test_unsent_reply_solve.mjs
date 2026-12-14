// Synthetic local HTTP only. No Zendesk reads, sends or status writes.
// Covers: a ticket solved while its current customer reply was never sent
// (fields-only submission during unresolved delivery checks) must not show
// the completion state; the unsent reply stays a visible blocker with the
// send path available, and a later solve-without-reply needs an explicit
// review acknowledgment.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],actions=[];
const states={'5123456':'solved','5123457':'open'};
const incoming={'5123456':20,'5123457':30};
const context=id=>({ticket_status:states[id],incoming_id:incoming[id],subject:'Synthetic support request',
  actor:{name:'Test Agent'},requester:{id:7,name:'Customer'},stamp:'stamp-'+id,
  email:{allowed:false,reason:'Customer delivery checks are loading separately.',to:[],cc:[],followers:[],deferred:true},
  sms:{allowed:false,applicable:true,deferred:true,reason:'SMS delivery checks are loading separately.'},
  schema:{form_id:'fixture-form',form_name:'Fixture form',fields:[],conditions:[],
    statuses:[{id:700,agent_label:'Solved',status_category:'solved',active:true}]}});
const delivery=id=>({status:'finished',ticket_id:id,form_id:'fixture-form',context:{...context(id),
  email:{allowed:true,to:[],cc:[],followers:[]},
  sms:{allowed:false,applicable:false,reason:'Synthetic: no SMS route'}}});
// Mirror of a real fields-only solve that landed while the reply was unsent.
actions.push({status:'finished',ticket_id:'5123456',approval_id:'fields-only-solve',state:'confirmed',
  mode:'fields_only',body:'',selection:{mode:'fields_only',body:'',status:'solved',fields:{}},
  context:{...context('5123456'),ticket_status:'open'},plan:{status:'solved',review_fields:[]},
  ticket_update_verified:true,current_ticket_status:'solved',delivery_state:'not_applicable'});
const drafts=`<div class="copy-card" data-deliverable="customer-reply"><pre>Synthetic reply.</pre></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic note.</pre></div>`;
const html=`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/ticket-submit.css"></head><body>
<div id="output">${drafts}</div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:window.testTicket||'5123456',renderedTicket:window.testTicket||'5123456',version:1,...(window.initialSolved?{ticketStatus:{status:'solved'}}:{})};
window.instance=TicketSubmit.create({document,current:()=>view,request:async payload=>{
 const r=await fetch('/api',{method:'POST',body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw Error(d.message);return d;
}});</script></body></html>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body);
    const id=body.ticket_id;let data={status:'finished',ticket_id:id};
    if(body.action==='options')data={...data,delivery_deferred:true,context:context(id),values:{},system_values:{status:states[id]},
      saved_actions:actions.filter(row=>row.ticket_id===id)};
    else if(body.action==='delivery_options')data=delivery(id);
    else if(body.action==='prepare'){
      const chosen=body.selection;
      data={...data,state:'ready',approval_id:String(calls.length),context:context(id),body:chosen.body,mode:chosen.mode,
        selection:chosen,plan:{status:chosen.status,review_fields:[]},expires_at:Date.now()/1000+300,status_change_requested:chosen.status!=='unchanged'};
    }else if(body.action==='submit'){
      const chosen=body.selection;
      data={...data,state:'confirmed',approval_id:body.approval_id,context:context(id),body:chosen.body,
        mode:chosen.mode,selection:chosen,plan:{status:chosen.status,review_fields:[]},delivery_state:'notification_recorded',status_change_requested:chosen.status!=='unchanged'};
      if(chosen.status!=='unchanged')states[id]=chosen.status;
      actions.unshift(data);
    }else data={...data,actions:actions.filter(row=>row.ticket_id===id)};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  const file=req.url.slice(1);
  if(!['ticket-submit.js','ticket-submit.css'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/css');res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1050,height:850}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  const count=action=>calls.filter(row=>row.action===action).length;
  // Scenario A: reopen a ticket that was solved with its reply never sent.
  await page.addInitScript(()=>{window.initialSolved=true;});
  await page.goto(origin+'/');
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/Solved in Zendesk · customer reply not verified/);
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/missing receipt does not prove the reply was not sent/);
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'Unsent reply blocks the completion state');
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'No Ticket-complete banner while the reply is unsent');
  assert.notEqual(await page.locator('#output').getAttribute('data-ticket-complete'),'true');
  // The send path stays available: options load, delivery resolves, reply mode.
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]')?.value==='email_reply');
  assert.ok(count('delivery_options')>=1,'Delivery checks rerun for the unsent reply');
  await page.locator('[data-ticket-disposition]').click();
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),false,'Review is available for the unsent reply');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').innerText(),/Review customer reply/);
  assert.equal(await page.locator('[data-submit-unsent-ack]').count(),0,'A reply review needs no solve-without-reply acknowledgment');
  await page.locator('[data-submit-approve]').click();
  await page.locator('.ticket-submit-completed').waitFor();
  assert.match(await page.locator('[data-ticket-completion]').innerText(),/Ticket complete/);
  assert.equal(await page.locator('[data-ticket-reply-unsent]').count(),0,'Verified send clears the unsent blocker');
  assert.equal(count('submit'),1);
  // Scenario B: solving without sending the current reply needs an explicit
  // acknowledgment, and the result is the blocker, not a completion.
  await page.evaluate(draftsHtml=>{
    view.ticket='5123457';view.renderedTicket='5123457';view.version=2;view.ticketStatus={status:'open'};
    output.innerHTML=draftsHtml;instance.attach();
  },drafts);
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]')?.value==='email_reply');
  await page.locator('[data-ticket-disposition]').click();
  await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(await page.locator('[data-status-only-unsent-reply]').isVisible(),true);
  assert.match(await page.locator('[data-status-only-unsent-reply]').innerText(),/reply will not be sent/);
  assert.equal(await page.locator('[data-submit-unsent-ack]').count(),1,'Solve-without-reply requires the acknowledgment');
  assert.equal(await page.locator('[data-submit-approve]').isDisabled(),true,'Approve stays disabled until acknowledged');
  await page.locator('[data-submit-unsent-ack]').check();
  assert.equal(await page.locator('[data-submit-approve]').isDisabled(),false);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('No message was posted'));
  assert.equal(states['5123457'],'solved');
  assert.equal(calls.filter(row=>row.action==='submit').at(-1).selection.body,'','Status-only finish carries no reply');
  // The app's own status sync delivers the solved status; the blocker must
  // survive every refresh, not just the submit callback.
  await page.evaluate(()=>{view.ticketStatus={status:'solved'};instance.refreshStatus();});
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/customer reply not verified/);
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'Solving without the reply is not completion');
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),true,'The reply can still be sent afterwards');
  assert.equal(count('submit'),2);
  assert.deepEqual(errors,[]);
  console.log('PASS: solved-with-unsent-reply blocker, recovery send path, solve-without-reply acknowledgment, and post-solve blocker.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
