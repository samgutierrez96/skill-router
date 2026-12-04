// Isolated synthetic page: no working browser, live tickets or external actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,appendFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],initial='Synthetic original reply.';
let deferred=false,releaseDelivery=null,receipts=[],reply=initial,useEmail=false;
const context=()=>({stamp:'synthetic',incoming_id:20,ticket_status:'open',subject:'Synthetic request',
  actor:{id:42,name:'Test Agent'},requester:{id:43,name:'Example Requester'},
  email:{allowed:useEmail,to:useEmail?[{id:43,email:'requester@example.invalid'}]:[],cc:[],followers:[],reason:'Not an email conversation.'},
  sms:{applicable:!useEmail,allowed:!useEmail,route:'opendoor_webhook',to:'+12025550109',sender:'+12025550108'},
  schema:{form_id:10,form_name:'Synthetic form',fields:[{id:101,title:'Disposition contact',
    type:'tagger',editable:true,options:[{value:'agent',name:'Agent'},{value:'seller',name:'Seller'}]}],conditions:[],
    statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},
      {id:700,agent_label:'Solved',status_category:'solved',active:true}]}});
const html=()=>`<!doctype html><html><body>
<div id="output"><div class="copy-card" data-deliverable="customer-reply"><pre>${reply}</pre><textarea hidden></textarea></div>
<div class="copy-card" data-deliverable="internal-note"><pre>Synthetic private note.</pre><textarea hidden></textarea></div></div>
<script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'5123456',renderedTicket:'5123456',version:1};
window.instance=TicketSubmit.create({document,current:()=>view,request:async body=>{
 const response=await fetch('/api',{method:'POST',body:JSON.stringify(body)});return response.json();
}});</script></body></html>`;
const server=createServer(async(req,res)=>{
  if(req.url==='/api'){
    let raw='';for await(const part of req)raw+=part;
    const body=JSON.parse(raw);calls.push(body);
    let data={status:'finished',ticket_id:body.ticket_id};
    if(body.action==='options'){
      const details=context();
      if(deferred){details.sms={...details.sms,allowed:false,deferred:true};details.email.deferred=true;details.incoming_id=null;}
      data={...data,context:details,delivery_deferred:deferred,saved_actions:receipts,
        values:{'101':'agent'},system_values:{status:'open'}};
    }else if(body.action==='delivery_options'){
      await new Promise(resolve=>{releaseDelivery=resolve;});
      data={...data,form_id:10,context:context()};
    }else if(body.action==='prepare'){
      data={...data,state:'ready',approval_id:'synthetic',mode:body.selection.mode,
        body:body.selection.body,selection:body.selection,context:context(),
        plan:{status:body.selection.status,review_fields:[]},expires_at:Date.now()/1000+300};
    }else if(body.action==='receipts')data.actions=receipts;
    else if(body.action==='stage_attachment')data={...data,attachment:{id:'a'.repeat(32),name:'synthetic.txt',size:9}};
    else if(body.action==='remove_attachment')data={...data};
    else throw Error('Unexpected action in read-only selection fixture: '+body.action);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html());return;}
  if(req.url==='/ticket-submit.js'){
    res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../ticket-submit.js',import.meta.url)));return;
  }
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,started=performance.now();
const browser=await chromium.launch({headless:true});
let passed=false;
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  const mode=()=>page.getByLabel('What to submit',{exact:true});
  const status=()=>page.getByLabel('Ticket status',{exact:true});
  const open=async()=>{
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]')&&!document.querySelector('[data-submit-load]').disabled);
    await page.locator('[data-ticket-disposition]').click();
  };
  const edit=async text=>{
    await page.evaluate(text=>{
      const editor=document.querySelector('.copy-card textarea');editor.hidden=false;editor.value=text;
      editor.dispatchEvent(new Event('input',{bubbles:true}));
    },text);
  };
  await open();
  assert.equal(await mode().inputValue(),'sms_reply');
  // A status poll must not rewrite native option attributes and close its menu.
  await mode().focus();
  const mutations=await page.evaluate(async()=>{
    const select=document.querySelector('[aria-label="What to submit"]'),records=[];
    const observer=new MutationObserver(batch=>records.push(...batch));
    observer.observe(select,{attributes:true,subtree:true,childList:true,characterData:true});
    for(let n=0;n<5;n++)instance.refreshActions();
    await Promise.resolve();observer.disconnect();
    return records.map(record=>({type:record.type,attribute:record.attributeName}));
  });
  assert.deepEqual(mutations,[],'Unchanged background checks must not mutate the native reply menu');
  // One user choice keeps the focused control, options, status and disposition.
  await page.evaluate(()=>{window.modeNode=document.querySelector('[aria-label="What to submit"]');
    window.modeOptions=[...modeNode.options];window.fieldNode=document.querySelector('[data-field-id="101"]');});
  await mode().selectOption('fields_only');
  assert.equal(await page.evaluate(()=>modeNode.isConnected&&document.activeElement===modeNode),true,
    'Choosing an action must not replace or blur the native select');
  await status().selectOption('600');
  await mode().selectOption('sms_reply');
  assert.equal(await mode().inputValue(),'sms_reply','One SMS selection is enough');
  assert.equal(await status().inputValue(),'600','Explicit status remains unchanged');
  assert.equal(await page.evaluate(()=>modeOptions.every((option,i)=>modeNode.options[i]===option)&&fieldNode.isConnected),true,
    'Action changes retain existing options and disposition controls');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isEnabled(),true);
  assert.equal(await page.locator('#ticket-disposition').evaluate(node=>node.open),true);
  // An automatically retained status-only fallback must follow a newly edited,
  // unsent reply. Confirmed identical text still cannot be selected for resend.
  receipts=[{ticket_id:'5123456',approval_id:'original',state:'confirmed',mode:'sms_reply',
    body:initial,context:context(),plan:{status:'unchanged'}}];
  await open();assert.equal(await mode().inputValue(),'fields_only');
  await edit('Synthetic revised unsent reply.');
  assert.equal(await mode().inputValue(),'sms_reply','Editing a previously sent draft selects the new unsent SMS');
  assert.equal(await status().inputValue(),'700');
  await page.locator('[data-submit-prepare]').click();
  await page.getByRole('heading',{name:'Review SMS reply',exact:true}).waitFor();
  assert.equal(calls.at(-1).selection.mode,'sms_reply');
  assert.equal(calls.at(-1).selection.body,'Synthetic revised unsent reply.');
  await page.getByRole('button',{name:'Close submission review',exact:true}).click();
  await edit(initial);
  assert.equal(await mode().inputValue(),'fields_only','Reverting to confirmed sent text cannot propose a resend');
  receipts=[];reply='No customer reply needed.';await open();
  assert.equal(await mode().inputValue(),'internal_note');
  await edit('Synthetic newly written SMS.');
  assert.equal(await mode().inputValue(),'sms_reply','A new sendable draft cannot inherit the old no-reply fallback');
  await mode().selectOption('fields_only');await edit('Synthetic further revision.');
  assert.equal(await mode().inputValue(),'fields_only','Explicit status-only intent survives edits');
  await mode().selectOption('internal_note');await edit('Synthetic another revision.');
  assert.equal(await mode().inputValue(),'internal_note','Explicit internal-note intent survives edits');
  // The workflow's held/private placeholder controls both delivery channels.
  // A different internal-note label or confirmed escalation is not a send intent.
  const privateDrafts=['[Reply held pending specialist guidance. Keep current status.]',
    'Reply withheld pending team review.','Internal note only. Keep current status.',
    '[Unfamiliar operator-only placeholder. Await internal review.]'];
  for(const email of [false,true]){
    useEmail=email;
    for(const text of privateDrafts){
      reply=text;await open();
      assert.equal(await mode().inputValue(),'internal_note');
      assert.equal(await status().inputValue(),'unchanged');
      for(const kind of ['email_reply','sms_reply'])assert.equal(await mode().locator(`option[value="${kind}"]`).evaluate(node=>node.disabled),true);
      await page.locator('[data-submit-prepare]').click();
      await page.getByRole('heading',{name:'Review internal note',exact:true}).waitFor();
      const prepared=calls.filter(row=>row.action==='prepare').at(-1).selection;
      assert.equal(prepared.mode,'internal_note');assert.equal(prepared.body,'Synthetic private note.');
      assert.equal(prepared.status,'unchanged');assert.equal(prepared.custom_status_id,null);
      assert.doesNotMatch(await page.locator('#ticket-submit-review').innerText(),/Exact reply|Review reply & solve/);
      await page.getByRole('button',{name:'Close submission review',exact:true}).click();
    }
    reply='Hi Alex, I have escalated your request for review.';await open();
    const expected=email?'email_reply':'sms_reply';
    assert.equal(await mode().inputValue(),expected,'A genuine customer acknowledgment remains a public reply');
    await mode().selectOption(expected); // An explicit old public choice is not reusable authority.
    await page.locator('[data-submit-prepare]').click();
    await page.getByRole('heading',{name:email?'Review customer reply':'Review SMS reply',exact:true}).waitFor();
    const prepares=calls.filter(row=>row.action==='prepare').length;
    await edit(privateDrafts[0]);
    assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false);
    assert.equal(await mode().inputValue(),'internal_note','A held revision invalidates even an explicit old public choice');
    assert.equal(await status().inputValue(),'unchanged','An automatically proposed Solved never survives the held revision');
    assert.equal(calls.filter(row=>row.action==='prepare').length,prepares,'Changing intent does not prepare/post anything automatically');
    await edit('Hi Alex, here is the new confirmed update.');
    assert.equal(await mode().inputValue(),expected,'Editing the held placeholder into a genuine reply restores a sendable draft');
    await page.locator('[data-ticket-disposition]').click();
    await mode().selectOption('fields_only');await status().selectOption('600');await edit(privateDrafts[0]);
    assert.equal(await mode().inputValue(),'fields_only','An explicit non-message action survives held intent');
    assert.equal(await status().inputValue(),'600','An explicit operator status remains untouched');
  }
  // Staged customer files are never discarded or silently moved into a note.
  useEmail=true;reply=initial;await open();await mode().selectOption('email_reply');
  await page.getByLabel('Attach files to customer reply',{exact:true}).setInputFiles({name:'synthetic.txt',mimeType:'text/plain',buffer:Buffer.from('synthetic')});
  await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('[aria-label="Remove synthetic.txt"]').disabled);
  await edit(privateDrafts[0]);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  assert.match(await page.locator('[data-submit-review-hint]').innerText(),/Remove customer attachments/);
  const beforeUnsafe=calls.filter(row=>row.action==='prepare').length;
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(calls.filter(row=>row.action==='prepare').length,beforeUnsafe,'The handler rejects an invalid public choice, not only its disabled button');
  assert.equal(await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).count(),1,'Held edits preserve staged files for deliberate removal');
  await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]').value==='internal_note');
  assert.equal(await status().inputValue(),'unchanged');
  useEmail=false;
  // A late delivery check cannot tear down a menu the operator is choosing in.
  deferred=true;reply=initial;await open();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]'));
  await mode().focus();
  await page.evaluate(()=>{window.deferredMode=document.querySelector('[aria-label="What to submit"]');});
  assert.ok(releaseDelivery);releaseDelivery();releaseDelivery=null;
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await mode().inputValue(),'sms_reply');
  assert.equal(await page.evaluate(()=>deferredMode.isConnected&&document.activeElement===deferredMode),true,
    'Late delivery results preserve the focused native select');
  // Explicit choices and uncertain actions never get promoted by a late result.
  await open();await mode().selectOption('fields_only');await status().selectOption('600');
  releaseDelivery();releaseDelivery=null;
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await mode().inputValue(),'fields_only');assert.equal(await status().inputValue(),'600');
  reply=privateDrafts[0];await open();
  releaseDelivery();releaseDelivery=null;
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await mode().inputValue(),'internal_note','Verified delivery cannot promote a held placeholder into a public reply');
  assert.equal(await status().inputValue(),'unchanged');
  reply=initial;
  deferred=false;receipts=[{ticket_id:'5123456',approval_id:'pending',state:'unconfirmed',mode:'sms_reply',
    body:initial,context:context(),plan:{status:'unchanged'},blocker:'Synthetic unresolved send.'}];
  await open();await edit(privateDrafts[0]);
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),false);
  assert.equal(await page.locator('[data-ticket-verify]').isVisible(),true);
  assert.match(await page.locator('[data-ticket-submission-outcome]').innerText(),/unresolved send/);
  assert.equal(calls.filter(row=>['submit','verify','recommend_disposition'].includes(row.action)).length,0,
    'Selections and edits do not send, verify, suggest, or replay anything');
  assert.deepEqual(errors,[]);
  passed=true;
  console.log('PASS: held/private/operator placeholders on email and SMS, exact private-note review, unchanged status, invalidated public approval, preserved files/explicit choices, late delivery, stable selection, duplicate and uncertain-send guards; synthetic only.');
}finally{
  releaseDelivery?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  const metrics={scenario:'ticket-reply-selection',runtime:'isolated-headless',clock:'monotonic',
    browser_ms:Math.round(performance.now()-started),status:passed?'passed':'failed',live_requests:0};
  if(process.env.TICKET_REPLY_SELECTION_METRICS)await appendFile(process.env.TICKET_REPLY_SELECTION_METRICS,JSON.stringify(metrics)+'\n');
  console.log(JSON.stringify(metrics));
}
