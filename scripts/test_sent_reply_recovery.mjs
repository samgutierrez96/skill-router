// Synthetic local HTTP only. No Zendesk reads, sends or status writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],actions=[];
let state='open',incoming=20,uncertain=false,held=false,release;
const context=()=>({ticket_status:state,incoming_id:incoming,subject:'Synthetic support request',actor:{name:'Test Agent'},
  email:{allowed:true,to:[],cc:[],followers:[]},schema:{form_name:'Fixture form',fields:[],conditions:[],
    statuses:[{id:700,agent_label:'Solved',status_category:'solved',active:true}]}});
const html=`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/ticket-submit.css"></head><body>
<div id="output"><div class="copy-card" data-deliverable="customer-reply"><pre>Synthetic reply.</pre></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic note.</pre></div></div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'5123456',renderedTicket:'5123456',version:1,...(window.initialSolved?{ticketStatus:{status:'solved'}}:{})};
window.instance=TicketSubmit.create({document,current:()=>view,request:async payload=>{
 const r=await fetch('/api',{method:'POST',body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw Error(d.message);return d;
}});</script></body></html>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body);
    let data={status:'finished',ticket_id:body.ticket_id};
    if(body.action==='options')data={...data,context:context(),values:{},system_values:{status:state},saved_actions:actions};
    else if(body.action==='prepare'){
      const chosen=body.selection;
      data={...data,state:'ready',approval_id:String(calls.length),context:context(),body:chosen.body,mode:chosen.mode,
        selection:chosen,plan:{status:chosen.status,review_fields:[]},expires_at:Date.now()/1000+300,status_change_requested:chosen.status!=='unchanged'};
      if(state==='solved')data={status:'finished',state:'resolved',ticket_id:body.ticket_id,ticket_status:state};
      if(held)await new Promise(resolve=>{release=()=>resolve();});
    }else if(body.action==='submit'){
      const chosen=body.selection;
      data={...data,state:uncertain?'unconfirmed':'confirmed',approval_id:body.approval_id,context:context(),body:chosen.body,
        mode:chosen.mode,selection:chosen,plan:{status:chosen.status,review_fields:[]},delivery_state:'notification_recorded',status_change_requested:chosen.status!=='unchanged'};
      if(chosen.status!=='unchanged')state=chosen.status;
      actions.unshift(data);
    }else if(body.action==='verify'){
      data={...actions.find(row=>row.approval_id===body.approval_id),state:'confirmed'};
      actions.splice(actions.findIndex(row=>row.approval_id===body.approval_id),1,data);
    }else data={...data,actions};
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
  const open=async()=>{await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>document.querySelector('[data-submit-prepare]')&&!document.querySelector('[data-submit-load]').disabled);if(await page.locator('[data-ticket-disposition]').isVisible())await page.locator('[data-ticket-disposition]').click();};
  const count=action=>calls.filter(row=>row.action===action).length;
  const review=async()=>{await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();};
  await open();await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  await review();await page.locator('[data-submit-approve]').click();
  await page.getByText('Submission details',{exact:true}).waitFor({state:'attached'});
  assert.equal(state,'open');assert.equal(count('submit'),1);
  assert.match(await page.locator('[data-submit-status]').textContent(),/status was left unchanged/);
  assert.equal(await page.locator('.ticket-submit-completed').count(),0);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'fields_only');
  assert.equal(await page.getByLabel('What to submit',{exact:true}).locator('option[value="email_reply"]').evaluate(node=>node.disabled),true);
  assert.match(await page.locator('[data-submit-sent]').textContent(),/Reply already sent/);
  await open();
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'fields_only','Reload restores the confirmed reply, not a new send');
  assert.equal(count('submit'),1);
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');await review();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Disposition\/status only/);
  assert.equal(await page.locator('.ticket-submit-modal-message').count(),0,'The finish payload contains no reply');
  assert.equal(state,'open','Review does not solve automatically');
  await page.locator('[data-submit-approve]').click();await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(state,'solved');assert.equal(calls.filter(row=>row.action==='submit'&&row.selection.mode==='email_reply').length,1);
  assert.equal(calls.filter(row=>row.action==='submit').at(-1).selection.body,'');
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await open();await page.locator('.ticket-submit-completed').waitFor();
  assert.match(await page.locator('h3').textContent(),/✓ Done/);
  // New inbound messages must not inherit an older reply's sent state.
  state='open';incoming=21;await open();
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply');
  assert.equal(await page.locator('[data-submit-sent]').isVisible(),false);
  await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  uncertain=true;await review();await page.locator('[data-submit-approve]').click();
  await page.getByRole('button',{name:'Verify submission outcome'}).waitFor();
  await open();await page.getByRole('button',{name:'Verify submission outcome'}).waitFor();
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Changing a selection cannot unlock an uncertain send');
  await page.getByRole('button',{name:'Verify submission outcome'}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.equal(count('submit'),3,'Restoring/verifying never resends');
  state='solved';await page.locator('[data-submit-prepare]').click();await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'Fresh solved preflight cannot open another approval');
  assert.equal(count('submit'),3);
  // A solved status arriving during a read-only review must close that review.
  state='open';incoming=22;await open();held=true;
  await page.locator('[data-submit-prepare]').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-submit-review').open);
  await page.evaluate(()=>{view.ticketStatus={status:'solved'};instance.refreshStatus();});
  while(!release)await new Promise(resolve=>setTimeout(resolve,10));release();held=false;
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'A solved status closes the read-only review even while the unsent reply blocks completion');
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'Solved with the current reply unsent is not completion');
  assert.notEqual(await page.locator('#output').getAttribute('data-ticket-complete'),'true');
  assert.equal(await page.locator('[data-next-open]').isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),[],
    'The blocker never marks the current reply sent');
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/customer reply not verified/);
  assert.equal(await page.locator('.copy-card pre').first().isVisible(),true,'The unsent reply stays visible and copyable');
  assert.equal(count('submit'),3);
  // A confirmed status-only solve cannot borrow an earlier inbound's reply.
  state='solved';
  actions.unshift({status:'finished',ticket_id:'5123456',approval_id:'status-only',state:'confirmed',
    mode:'fields_only',body:'',context:context(),plan:{status:'solved'},
    ticket_update_verified:true,current_ticket_status:'solved',delivery_state:'not_applicable'});
  await open();
  await page.locator('[data-ticket-reply-unsent]').waitFor();
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'A status-only solve with the current reply unsent shows the blocker, not completion');
  assert.match(await page.locator('[data-ticket-reply-unsent]').innerText(),/customer reply not verified/);
  assert.deepEqual(await page.evaluate(()=>instance.draftDeliveryState().confirmed),[],
    'A status-only solve cannot borrow the earlier incoming message’s reply receipt');
  assert.equal(count('submit'),3,'Status-only recovery never sends the missing reply');
  // The status-only review also makes the omitted reply explicit before approval.
  state='open';await open();
  await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');await review();
  assert.equal(await page.locator('[data-status-only-unsent-reply]').isVisible(),true);
  assert.match(await page.locator('[data-status-only-unsent-reply]').innerText(),/reply will not be sent/);
  await page.getByRole('button',{name:'Close submission review',exact:true}).click();
  assert.equal(count('submit'),3);
  // Even a fresh solved sidebar status cannot hide a journaled uncertain send.
  actions.unshift({...actions.find(row=>row.mode==='email_reply'),context:context(),
    approval_id:'uncertain-solved',state:'unconfirmed'});
  state='solved';await page.addInitScript(()=>{window.initialSolved=true;});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByRole('button',{name:'Verify submission outcome'}).waitFor();
  assert.equal(await page.locator('.ticket-submit-completed').count(),0);
  assert.equal(count('submit'),3);
  await page.getByRole('button',{name:'Verify submission outcome'}).click();
  await page.locator('.ticket-submit-completed').waitFor();
  assert.equal(count('submit'),3);
  if(process.env.SENT_REPLY_SCREENSHOT){
    await page.addInitScript(()=>{window.initialSolved=false;});
    state='open';incoming=21;await open();await page.setViewportSize({width:390,height:844});
    await page.locator('.ticket-submit-panel').screenshot({path:process.env.SENT_REPLY_SCREENSHOT});
    assert.equal(await page.locator('.ticket-submit-panel').evaluate(node=>node.scrollWidth>node.clientWidth),false);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: sent reply restoration, status-only finish, no duplicate send, verified Done/reload, new inbound isolation, uncertain recovery and solve-during-review guard.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
