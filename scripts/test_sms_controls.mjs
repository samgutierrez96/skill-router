// Isolated synthetic HTTP + fresh headless browser. No real tickets, customer
// data, working Chrome, model requests or operational connector actions.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
let allowed=false,deferred=false,saved=[],release;
const calls=[],errors=[],ticket='5123456',reply='Synthetic SMS reply.';
const reason='Synthetic route needs verification.';
const details=()=>({stamp:'synthetic',subject:'Synthetic SMS question',ticket_status:'open',incoming_id:101,
  actor:{id:42},requester:{id:43},schema:{form_id:10,form_name:'Synthetic support form',fields:[],conditions:[],statuses:[]},
  email:{allowed:false,reason:'Not an email thread.',to:[],cc:[],followers:[]},
  sms:{allowed,applicable:true,reason:allowed?'':reason,route:'opendoor_webhook',to:'+12025550110',sender:'+12025550111'}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;const body=raw?JSON.parse(raw):{};calls.push({path,body});
    assert.notEqual(path,'/api/run');
    let data={status:'finished',tickets:[],runs:[],ticket_history:[],preferences:{},actions:[]};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-submit'){
      assert.ok(['options','delivery_options','receipts','note_receipts','recommend_disposition'].includes(body.action),'This fixture permits no sending or submission preparation');
      if(body.action==='options'){
        const context=details();
        if(deferred){context.sms={...context.sms,allowed:false,deferred:true};context.email.deferred=true;context.incoming_id=null;}
        Object.assign(data,{ticket_id:ticket,context,delivery_deferred:deferred,saved_actions:saved,values:{},system_values:{status:'open'}});
      }else if(body.action==='delivery_options'){
        await new Promise(resolve=>release=resolve);release=null;
        Object.assign(data,{ticket_id:ticket,form_id:10,context:details()});
      }
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1463,height:697}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const render=async()=>{
    await page.evaluate(({ticket,reply})=>{
      clearForm();activeTicket=ticket;workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
      output.className='output visible';renderOutput('```\n'+reply+'\n```\n\n```\nSynthetic private note.\n```','zendesk');
    },{ticket,reply});
    await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details');
    await page.locator('[data-ticket-disposition]').click();
  };
  const mode=page.getByLabel('What to submit',{exact:true}),provider=page.getByLabel('SMS provider',{exact:true});
  await render();
  assert.equal(await mode.inputValue(),'fields_only');
  assert.equal(await provider.isVisible(),false);
  assert.equal(await page.locator('[data-ticket-sms-blocker]').count(),0);
  const why=page.locator('.ticket-submit-delivery-details');await why.locator('summary').click();
  assert.match(await why.innerText(),/Synthetic route needs verification/,'Do not erase a genuine missing-route explanation');
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  assert.equal(await provider.isVisible(),false);
  allowed=true;await render();
  assert.equal(await mode.inputValue(),'sms_reply');assert.equal(await provider.isVisible(),true);
  assert.equal(await provider.inputValue(),'opendoor_webhook');
  assert.doesNotMatch(await page.locator('#ticket-disposition').innerText(),/SMS provider unavailable|SMS sending unavailable/);
  for(const choice of ['fields_only','internal_note']){
    await mode.selectOption(choice);assert.equal(await provider.isVisible(),false);
    assert.equal(await page.locator('[data-sms-provider-details]').isVisible(),false);
  }
  // While route checks are in flight, status-only review does not claim SMS
  // is unavailable. A late result must preserve an explicit non-SMS selection.
  deferred=true;await render();
  assert.equal(await provider.isVisible(),false);
  assert.equal(await page.locator('.ticket-submit-delivery-details').isVisible(),false);
  assert.equal(await page.locator('[data-ticket-sms-blocker]').count(),0);
  await mode.selectOption('internal_note');release();
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await mode.inputValue(),'internal_note');assert.equal(await provider.isVisible(),false);
  await mode.selectOption('sms_reply');assert.equal(await provider.isVisible(),true);
  // A confirmed previous SMS remains its own receipt even if current route
  // verification is unavailable. It must not invite or imply another send.
  deferred=false;allowed=false;saved=[{ticket_id:ticket,state:'confirmed',mode:'sms_reply',body:reply,
    context:{incoming_id:101},approval_id:'a'.repeat(32),comment_id:88,audit_id:77,delivery_state:'sms_webhook_accepted'}];
  await render();assert.equal(await provider.isVisible(),false);
  assert.equal(await page.locator('.ticket-submit-delivery-details').isVisible(),false);
  assert.equal(await page.locator('[data-ticket-sms-blocker]').count(),0);
  assert.match(await page.locator('[data-submit-sent]').innerText(),/SMS reply recorded.*not verified.*do not resend/i);
  // Failed/uncertain SMS writes still lead with the concrete blocker.
  saved=[{...saved[0],state:'unconfirmed',ticket_update_attempted:false,
    blocker:'Synthetic SMS setup was not confirmed. No ticket update was attempted.'}];
  await render();
  assert.match(await page.locator('[data-ticket-submission-outcome]').innerText(),/SMS not sent.*setup was not confirmed/is);
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(call=>call.path==='/api/run'||call.path==='/api/zendesk-submit'&&!['options','delivery_options','receipts','note_receipts','recommend_disposition'].includes(call.body.action)),false);
  console.log('PASS: SMS controls match the chosen action; deferred routes, explicit choices, confirmed receipts and real setup blockers stay distinct. Read-only synthetic checks only.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
