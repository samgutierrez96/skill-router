// Synthetic delivery-readiness races only. Never attach to a working browser.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const script=process.env.ROUTER_DELIVERY_TEST_SOURCE||await readFile(new URL('../ticket-submit.js',import.meta.url));
const number='5123456',other='5123457',calls=[],errors=[],held=[];
let failure=false,mismatch=false,allowed=true,prepareRelease=null,holdPrepare=false,email=false;
const context=()=>({stamp:'synthetic',incoming_id:101,ticket_status:'open',actor:{id:42},requester:{id:43},
  email:{allowed:email,to:[],cc:[],followers:[]},
  sms:{allowed:!email&&allowed,applicable:!email,route:'opendoor_webhook',reason:allowed?'':'Synthetic route unavailable.',to:'+12025550110',sender:'+12025550111'},
  schema:{form_id:10,form_name:'Synthetic form',conditions:[],statuses:[],fields:[
    {id:201,title:'Disposition contact',type:'tagger',editable:true,options:[{name:'Agent',value:'agent'},{name:'Seller',value:'seller'}]}]}});
const html=`<!doctype html><div id="output"><div class="copy-card" data-deliverable="customer-reply"><pre>Synthetic SMS reply.</pre><textarea hidden></textarea></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic private note.</pre></div></div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'${number}',renderedTicket:'${number}',version:1,draftIncomingId:101};
window.instance=TicketSubmit.create({document,current:()=>view,request:async payload=>{
 const response=await fetch('/api',{method:'POST',body:JSON.stringify(payload)});
 const data=await response.json();if(data.status==='error')throw Error(data.message);return data;
}});</script>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const part of req)raw+=part;
    const payload=JSON.parse(raw);calls.push(payload);
    assert.ok(['options','delivery_options','receipts','prepare'].includes(payload.action),'No sends, posts or outcome verification in readiness checks');
    let data={status:'finished',ticket_id:payload.ticket_id};
    if(payload.action==='options'){
      const details=context();details.incoming_id=null;details.email={...details.email,allowed:false,deferred:true};details.sms={...details.sms,allowed:false,deferred:true};
      data={...data,context:details,delivery_deferred:true,saved_actions:[],values:{'201':'agent'},system_values:{status:'open'}};
    }else if(payload.action==='delivery_options'){
      const details=context(),fail=failure,wrong=mismatch;
      await new Promise(resolve=>held.push(resolve));
      data=fail?{status:'error',message:'Synthetic delivery read unavailable.'}
        :{...data,ticket_id:wrong?other:payload.ticket_id,form_id:10,context:details};
    }else if(payload.action==='prepare'){
      if(holdPrepare)await new Promise(resolve=>prepareRelease=resolve);
      data={...data,state:'ready',approval_id:'synthetic',mode:payload.selection.mode,selection:payload.selection,
        body:payload.selection.body,context:context(),plan:{status:payload.selection.status},expires_at:Date.now()/1000+300};
    }else data.actions=[];
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  if(req.url==='/ticket-submit.js'){res.setHeader('Content-Type','text/javascript');res.end(script);return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const deliveryCalls=()=>calls.filter(call=>call.action==='delivery_options').length;
  const open=async()=>{
    await page.goto(origin);await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]')?.disabled);
    await page.locator('[data-ticket-disposition]').click();
  };
  const mode=()=>page.getByLabel('What to submit',{exact:true});
  const settled=()=>page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  const releaseDelivery=async()=>{
    const deadline=Date.now()+3000;
    while(!held.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
    assert.ok(held.length,'The bound delivery request must reach the synthetic server');held.shift()();
  };
  // A result arriving during preparation must wait, not disappear or change an approval.
  holdPrepare=true;await open();const before=deliveryCalls();
  assert.equal(await page.locator('[data-submit-prepare]').textContent(),'Review status only');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Checking customer delivery/);
  await mode().selectOption('internal_note');await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  await page.locator('[data-submit-prepare]').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-submit-review')?.getAttribute('aria-busy')==='true');
  await releaseDelivery();await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]').textContent==='Retry delivery checks');
  prepareRelease();prepareRelease=null;
  await page.getByRole('heading',{name:'Review internal note',exact:true}).waitFor();
  assert.equal(await mode().inputValue(),'internal_note');
  await page.getByRole('button',{name:'Close submission review',exact:true}).click();
  await settled();
  assert.equal(deliveryCalls(),before,'A valid result is retained across preparation without another read');
  await page.locator('[data-ticket-disposition]').click();
  assert.equal(await mode().inputValue(),'internal_note','Explicit non-message intent remains selected');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller');
  assert.equal(await mode().locator('option[value="sms_reply"]').isEnabled(),true);
  // The later ready-approval window has the same guard, including on email.
  holdPrepare=false;email=true;await open();const ready=deliveryCalls();
  await mode().selectOption('internal_note');await page.locator('[data-submit-prepare]').click();
  await page.getByRole('heading',{name:'Review internal note',exact:true}).waitFor();
  await releaseDelivery();await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]').textContent==='Retry delivery checks');
  assert.equal(await page.getByRole('heading',{name:'Review internal note',exact:true}).isVisible(),true);
  assert.equal(deliveryCalls(),ready,'An open approval must not poll or replace itself');
  await page.getByRole('button',{name:'Close submission review',exact:true}).click();await settled();
  assert.equal(await mode().inputValue(),'internal_note');
  assert.equal(await mode().locator('option[value="email_reply"]').evaluate(node=>node.disabled),false);
  email=false;
  // One transient read failure recovers without Refresh, Retry, reopen or a model turn.
  holdPrepare=false;failure=true;await open();const transient=deliveryCalls();await releaseDelivery();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('Synthetic delivery read unavailable'));
  failure=false;
  await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]')?.disabled);
  await releaseDelivery();await settled();
  assert.equal(deliveryCalls(),transient+1);assert.equal(await mode().inputValue(),'sms_reply');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  // Identity failures and verified unavailable routes stay concrete, not retry loops.
  mismatch=true;await open();const wrong=deliveryCalls();await releaseDelivery();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('ticket changed'));
  await page.waitForTimeout(1800);assert.equal(deliveryCalls(),wrong);mismatch=false;
  allowed=false;await open();await releaseDelivery();await settled();const blocked=deliveryCalls();
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Synthetic route unavailable/);
  await page.waitForTimeout(1800);assert.equal(deliveryCalls(),blocked);assert.equal(await mode().inputValue(),'fields_only');
  assert.equal(await mode().locator('option[value="sms_reply"]').evaluate(node=>node.disabled),true);allowed=true;
  // Persistent read failures exhaust the budget even if a handoff is waiting.
  failure=true;await open();const persistent=deliveryCalls();
  await page.evaluate(()=>instance.reviewHandoff('customer_reply'));await releaseDelivery();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('Synthetic delivery read unavailable'));
  await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]')?.disabled);await releaseDelivery();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('Synthetic delivery read unavailable'));
  for(let n=0;n<3;n++)await page.evaluate(()=>{instance.refreshActions();window.dispatchEvent(new Event('focus'));});
  await page.waitForTimeout(1800);assert.equal(deliveryCalls(),persistent+1,'Neither handoff nor focus may create a failed-read loop');
  failure=false;
  // Hiding pauses the retry; returning resumes the same ticket automatically.
  failure=true;await open();const hidden=deliveryCalls();
  await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));await releaseDelivery();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('Synthetic delivery read unavailable'));
  await page.waitForTimeout(1800);assert.equal(deliveryCalls(),hidden);failure=false;
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]')?.disabled);await releaseDelivery();await settled();
  assert.equal(await mode().inputValue(),'sms_reply');assert.equal(deliveryCalls(),hidden+1);
  // Navigating invalidates old results; it must not unlock an unrelated ticket.
  await open();await page.evaluate(other=>{view={...view,ticket:other,renderedTicket:other,version:2};instance.attach();},other);
  await page.waitForFunction(()=>document.querySelector('[data-delivery-retry]')?.disabled);
  await releaseDelivery();await page.waitForTimeout(50);
  assert.equal(await mode().inputValue(),'fields_only');await releaseDelivery();await settled();
  assert.equal(await mode().inputValue(),'sms_reply');
  assert.equal(await page.evaluate(()=>view.ticket),other);
  assert.deepEqual(errors,[]);
  console.log('PASS: delivery readiness survives review races, retries one failed read automatically, preserves selections and rejects identity/navigation drift without sending.');
}finally{
  prepareRelease?.();held.splice(0).forEach(release=>release());await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
