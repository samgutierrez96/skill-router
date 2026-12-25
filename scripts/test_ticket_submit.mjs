// Full-page unified submission using synthetic HTTP, never Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
let emailAllowed=true,smsAllowed=false,smsApplicable=false,unassigned=false,uncertain=false,last=null,count=0,prefilled=false,editableFields=true,prepareGate=null,submitGate=null,failPrepare=false;
let deferredAssignment=false,assignmentGate=null,optionsGate=null;
let setupFailure=false,savedFailure=null;
let splitDelivery=false,deliveryGate=null,deliveryFails=false,extraSaved=null,verifyOverride=null;
let dispositionGate=null,dispositionFields={'101':'agent','102':'resolved'},dispositionAutofill=false,dispositionValues=null;
const staged=new Map();let fileCount=0;
const field=(id,title,options)=>({id,title,type:'tagger',required:true,system:false,editable:true,options:options.map(([value,name])=>({value,name}))});
const schema={form_id:10,form_name:'Synthetic support form',fields:[{id:1,title:'Assignee',type:'assignee',system:true,editable:false,required:true,options:[]},{...field(101,'Disposition contact',[['agent','Agent'],['seller','Seller']]),required:false},field(102,'Agent disposition',[['resolved','Tech Support::Dashboard'],['clarify','Clarify']])],
  conditions:[{parent_field_id:101,value:'agent',child_fields:[{id:102,is_required:true,required_on_statuses:{type:'SOME_STATUSES',statuses:['solved']}}]}],
  statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},{id:700,agent_label:'Solved',status_category:'solved',active:true},{id:800,agent_label:'Pending',status_category:'pending',active:true}]};
const context=()=>({stamp:'synthetic-stamp',subject:'Synthetic support request',ticket_status:'open',actor:{id:42,name:'Alex Agent',email:'agent@example.invalid'},requester:{id:43,name:'Jordan Example',email:'requester@example.invalid'},schema:editableFields?schema:{...schema,fields:[],conditions:[]},
  assignment:{available:true,current:{group_id:10,assignee_id:unassigned?null:42},groups:[{id:10,name:'Support'}],users:[{id:42,name:'Alex Agent',email:'agent@example.invalid',group_ids:[10]}]},
  email:{allowed:emailAllowed,reason:'Email delivery thread is not verified.',to:[{id:43,name:'Jordan Example',email:'requester@example.invalid'}],cc:[{id:44,name:'CC Example',email:'cc@example.invalid'}],followers:[]},
  sms:{allowed:smsAllowed,applicable:smsApplicable,route:'opendoor_webhook',reason:smsAllowed?'':'Administrator-verified Text trigger is missing.',to:'+12025550109',sender:'+12025550108',service_actor_id:99},incoming_id:20});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});let data={status:'finished'};
    if(path==='/api/zendesk-submit'){
      if(body.action==='options'){
        const details=context();
        if(deferredAssignment)details.assignment={available:false,deferred:true,current:details.assignment.current,groups:[],users:[]};
        if(splitDelivery){details.stamp='synthetic-stamp';details.email={...details.email,allowed:false,deferred:true};details.sms={...details.sms,allowed:false,deferred:true};details.incoming_id=null;}
        data={...data,ticket_id:body.ticket_id,delivery_deferred:splitDelivery,disposition_autofill:dispositionAutofill,context:details,saved_actions:extraSaved?[extraSaved]:setupFailure&&savedFailure?[savedFailure]:[],values:dispositionValues||{'101':prefilled?'agent':null,'102':prefilled?'resolved':null},system_values:{status:'open',custom_status_id:600,assignee_id:unassigned?null:42,group_id:10}};
        if(optionsGate)await optionsGate;
      }else if(body.action==='delivery_options'){
        if(deliveryGate)await deliveryGate;
        if(deliveryFails){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic SMS connection unavailable.'}));return;}
        data={...data,ticket_id:body.ticket_id,form_id:10,context:{...context(),stamp:'synthetic-stamp'}};
      }else if(body.action==='recommend_disposition'){
        if(dispositionGate)await dispositionGate;
        data={...data,ticket_id:body.ticket_id,form_id:10,stamp:'synthetic-stamp',fields:dispositionFields,reason:'Synthetic API option match.'};
      }else if(body.action==='assignment_options'){
        if(assignmentGate)await assignmentGate;
        data={...data,ticket_id:body.ticket_id,assignment:context().assignment};
      }
      else if(body.action==='stage_attachment'){
        const attachment={id:(++fileCount).toString(16).padStart(32,'f'),name:body.name,size:Buffer.from(body.data,'base64').length,sha256:'synthetic',content_type:'text/plain'};
        staged.set(attachment.id,attachment);data={...data,ticket_id:body.ticket_id,attachment};
      }else if(body.action==='remove_attachment'){staged.delete(body.attachment_id);data={...data,ticket_id:body.ticket_id};}
      else if(body.action==='upload_text_attachments'){
        data={...data,ticket_id:body.ticket_id,attachments:body.attachment_ids.map(id=>{
          const item={...staged.get(id),content_url:`https://opendoor.zendesk.com/attachments/token/synthetic-${id}/?name=synthetic.txt`};staged.set(id,item);return item;
        })};
      }
      else if(body.action==='prepare'){
        if(prepareGate)await prepareGate;
        if(failPrepare){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Zendesk disconnected. Verify the saved attempt; do not resend.'}));return;}
        if(editableFields&&body.selection.status==='solved'&&!(body.selection.fields['102']||dispositionValues?.['102']||prefilled&&'resolved')){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Complete required field: Agent disposition.'}));return;}
        const {schema:ignored,...safeContext}=context();
        last={status:'finished',state:'ready',ticket_id:body.ticket_id,approval_id:(++count).toString(16).padStart(32,'a'),body:body.selection.body,selection:body.selection,mode:body.selection.mode,
          context:safeContext,expires_at:Date.now()/1000+300,status_change_requested:body.selection.status!=='unchanged',plan:{status:body.selection.status,custom_status_id:body.selection.custom_status_id,fields:Object.entries(body.selection.fields).map(([id,value])=>({id:Number(id),value})),review_fields:[{field:'Disposition contact',value:'Agent'},{field:'Agent disposition',value:'Resolved'}],attachments:(body.selection.attachment_ids||[]).map(id=>staged.get(id))}};
        if(last.mode==='sms_reply'&&last.plan.attachments.length){last.plan.text_file_links=last.plan.attachments.map(item=>item.content_url);last.body+='\n\n'+last.plan.text_file_links.join('\n');}data=last;
      }else if(body.action==='submit'){
        if(submitGate)await submitGate;
        data=setupFailure?savedFailure={...last,state:'unconfirmed',ticket_update_attempted:false,failure_stage:'sms_setup',sms_cleanup_pending:true,
          blocker:'SMS setup could not be confirmed. The ticket update was never attempted. Verify the temporary SMS rule before reviewing another send.'}
          :{...last,state:uncertain?'unconfirmed':'confirmed',comment_id:body.selection.mode==='fields_only'?null:88,audit_id:77,delivery_state:body.selection.mode==='sms_reply'?'sms_notification_recorded':body.selection.mode==='email_reply'?'notification_recorded':'not_applicable'};
      }
      else if(body.action==='verify')data=verifyOverride|| (setupFailure?savedFailure={...savedFailure,state:'stale',sms_cleanup_pending:false,
        blocker:'The SMS ticket update was never attempted, and its temporary rule is disabled. Refresh details and review again; do not reuse this approval.'}:{...last,state:'confirmed',comment_id:88,audit_id:77,delivery_state:'not_verified'});
      else data={...data,actions:last?[{...last,state:'confirmed',comment_id:88,audit_id:77}]:[]};
    }else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'synthetic',ready:true}};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','ticket-review.js','ticket-review.css','ticket-note-submit.js','ticket-submit.js','ticket-submit.css','sidebar.js','sidebar.css','history-view.js','conversation-view.js','thread-rail.js','theme.js','theme.css'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const render=async(reply='Synthetic approved customer reply.')=>{await page.evaluate(reply=>{clearForm();activeTicket='5123456';workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();output.className='output visible';renderOutput('```\n'+reply+'\n```\n\n```\nSynthetic approved private note.\n```','zendesk');},reply);await page.locator('[data-submit-prepare]').waitFor({state:'attached'});};
  const countAction=action=>requests.filter(r=>r.path==='/api/zendesk-submit'&&r.body.action===action).length;
  const load=async()=>{
    await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details'&&!document.querySelector('[data-submit-load]').disabled&&document.querySelector('[aria-label="What to submit"]'));
    if(!await page.locator('#ticket-disposition').evaluate(n=>n.open))await page.locator('[data-ticket-disposition]').click();
  };
  const disposition=async()=>{if(!await page.locator('#ticket-disposition').evaluate(n=>n.open))await page.locator('[data-ticket-disposition]').click();await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');await page.getByLabel('Agent disposition',{exact:true}).selectOption('resolved');};
  await render();assert.equal(countAction('options'),1,'Ticket details load automatically without an extra click');assert.equal(await page.getByRole('button',{name:'Load ticket options',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Check saved submission',exact:true}).isVisible(),false,'Recovery lives under More options');
  await load();assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply','A usable reply with verified email is the default');
  await page.locator('[data-submit-assignment] > summary').click();
  const assignee=page.getByRole('combobox',{name:'Assignee',exact:true});
  await assignee.fill('alex');assert.equal(await page.getByRole('listbox',{name:'Assignee choices',exact:true}).getByRole('option').count(),1);
  if(process.env.TICKET_ASSIGNMENT_FULL_SCREENSHOT){
    for(const [width,height,theme] of [[1280,900,'light'],[390,640,'dark']]){
      await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await assignee.fill('alex');await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.screenshot({path:process.env.TICKET_ASSIGNMENT_FULL_SCREENSHOT.replace('.png',`-${width}-${theme}.png`),animations:'disabled'});
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({width:1280,height:900});await page.evaluate(()=>document.documentElement.dataset.theme='light');
  }else await page.keyboard.press('Escape');
  assert.equal(await page.locator('#ticket-disposition').evaluate(n=>n.open),true);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700','Customer replies propose the verified Solved choice before review');
  assert.equal(await page.locator('[data-submit-prepare]').textContent(),'Review reply & solve');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Missing contact blocks review even when keeping the current status');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).getAttribute('aria-required'),'true');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Complete before review: Disposition contact/);
  const beforeMissing=countAction('prepare');
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(countAction('prepare'),beforeMissing,'The handler also rejects incomplete review without a network call');
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false);
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'The active required child must be completed first');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Agent disposition/);
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(countAction('prepare'),beforeMissing);
  assert.equal(await page.locator('[data-submit-approve]').count(),0);assert.equal(countAction('submit'),0);
  await page.getByLabel('Agent disposition',{exact:true}).selectOption('resolved');
  let releasePrepare;prepareGate=new Promise(resolve=>releasePrepare=resolve);
  const immediateReview=await page.locator('[data-submit-prepare]').evaluate(button=>{
    button.click();button.click();return {open:document.querySelector('#ticket-submit-review').open,busy:document.querySelector('#ticket-submit-review').getAttribute('aria-busy'),disabled:button.disabled,approve:document.querySelectorAll('[data-submit-approve]').length};
  });
  assert.deepEqual(immediateReview,{open:true,busy:'true',disabled:true,approve:0},'Review responds synchronously but cannot send before verification');
  await page.waitForFunction(()=>document.querySelector('#ticket-submit-review').textContent.includes('Verifying the ticket'));
  await page.evaluate(()=>{window.realProgressNow=Date.now;Date.now=()=>window.realProgressNow()+11000;});
  await page.waitForFunction(()=>document.querySelector('#ticket-submit-review').textContent.includes('No submission has been sent'));
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Elapsed: \d+s/);
  assert.equal(countAction('prepare'),beforeMissing+1,'Slow review feedback makes no extra request');
  await page.evaluate(()=>{Date.now=window.realProgressNow;});
  releasePrepare();prepareGate=null;await page.locator('[data-submit-approve]').waitFor();
  assert.doesNotMatch(await page.locator('#ticket-submit-review').textContent(),/Elapsed:/,'Finished review clears its waiting feedback');
  assert.equal(countAction('prepare'),beforeMissing+1,'Repeated review clicks prepare once');
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Private internal note/);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true);
  assert.equal(await page.locator('[data-submit-approve]').evaluate(node=>document.activeElement===node),false,'Review never autofocuses the write action');
  let releaseSubmit;submitGate=new Promise(resolve=>releaseSubmit=resolve);
  const immediateSend=await page.evaluate(()=>{const b=document.querySelector('[data-submit-approve]');b.click();b.click();return {label:b.textContent,disabled:b.disabled,progress:document.querySelector('[data-submit-progress]').textContent,visible:!document.querySelector('[data-submit-progress]').hidden};});
  assert.equal(immediateSend.label,'Posting…');assert.equal(immediateSend.disabled,true);assert.equal(immediateSend.visible,true);assert.match(immediateSend.progress,/waiting for Zendesk confirmation/);
  releaseSubmit();submitGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Internal note confirmed'));
  assert.equal(countAction('submit'),1);const first=requests.find(r=>r.body.action==='submit').body.selection;
  assert.equal(first.body,'Synthetic approved private note.');assert.equal(first.status,'solved');assert.equal(first.mode,'internal_note');

  await render();await load();await disposition();await page.getByLabel('What to submit',{exact:true}).selectOption('email_reply');await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/requester@example.invalid/);assert.match(await page.locator('#ticket-submit-review').textContent(),/cc@example.invalid/);
  const beforeBack=countAction('submit');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(countAction('submit'),beforeBack,'Back to edit does not submit');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('800');assert.equal(await page.locator('[data-submit-approve]').count(),0,'Status edit invalidates approval');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  submitGate=new Promise(resolve=>releaseSubmit=resolve);
  const emailFeedback=await page.locator('[data-submit-approve]').evaluate(button=>{button.click();button.click();return {text:button.textContent,disabled:button.disabled,busy:document.querySelector('#ticket-submit-review').getAttribute('aria-busy')};});
  assert.deepEqual(emailFeedback,{text:'Sending…',disabled:true,busy:'true'},'Send reply acknowledges the click before the server responds');
  assert.equal(await page.locator('[data-submit-progress]').isVisible(),true,'Progress is inside the modal, not behind it');
  const pendingSendCount=countAction('submit');
  await page.evaluate(()=>{window.realProgressNow=Date.now;Date.now=()=>window.realProgressNow()+11000;});
  await page.waitForFunction(()=>document.querySelector('[data-submit-progress]')?.textContent.includes('Do not resend; a delay does not mean the action failed'));
  assert.match(await page.locator('[data-submit-progress]').textContent(),/Elapsed: \d+s/);
  assert.equal(countAction('submit'),pendingSendCount,'Slow confirmation never retries the write');
  await page.evaluate(()=>{Date.now=window.realProgressNow;});
  await page.keyboard.press('Escape');assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true,'An in-flight send cannot be dismissed and mistaken for cancellation');
  if(process.env.SKILL_ROUTER_TEST_SEND_SCREENSHOT)await page.locator('#ticket-submit-review').screenshot({path:process.env.SKILL_ROUTER_TEST_SEND_SCREENSHOT});
  releaseSubmit();submitGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.match(await page.locator('[data-submit-status]').textContent(),/delivery is not yet verified/);
  assert.equal(requests.filter(r=>r.body.action==='submit')[1].body.selection.body,'Synthetic approved customer reply.');

  // The confirmed send persists like production saved_actions, so the later
  // status-only solve is a deliberate finish, not an unsent-reply case.
  extraSaved={...last,state:'confirmed'};
  await render();await load();await disposition();await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('No message was posted'));
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.body,'');
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.mode,'fields_only');
  extraSaved=null;

  emailAllowed=false;await render();await load();
  assert.equal(await page.locator('.ticket-submit-panel').isVisible(),true,'SMS delivery availability never hides disposition/status controls');
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'fields_only','An unsent SMS defaults to disposition/status only, never an internal-note substitution');
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Copy customer reply',exact:true}).isVisible(),true);
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Copy internal note',exact:true}).isVisible(),true);
  const beforeHidden=requests.length;
  await page.locator('[data-submit-prepare]').evaluate(button=>button.click());
  assert.equal(requests.length,beforeHidden,'Incomplete disposition cannot prepare or write');
  await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('800');
  if(process.env.SMS_DISPOSITION_SCREENSHOT)await page.locator('#ticket-disposition').screenshot({path:process.env.SMS_DISPOSITION_SCREENSHOT});
  const beforeSmsDisposition=countAction('submit');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(last.selection.mode,'fields_only');assert.equal(last.selection.body,'');
  assert.equal(countAction('submit'),beforeSmsDisposition,'Reviewing SMS disposition makes no write');
  assert.doesNotMatch(await page.locator('#ticket-submit-review').textContent(),/Synthetic approved customer reply|Synthetic approved private note/);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('No message was posted'));
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.mode,'fields_only');
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.status,'pending');
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.body,'');
  for(const text of ['[No reply recommended. Close the ticket.]','No customer reply needed.','No need to reply. Write an internal note.','N/A','']){
    await render(text);await load();
    assert.equal(await page.locator('.ticket-submit-panel').isVisible(),true,'Internal-note-only SMS tickets can still be dispositioned and solved');
    assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  }
  await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Internal note confirmed'));
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.mode,'internal_note');
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.status,'solved');
  await render('No customer reply needed.');await load();await disposition();
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  const editReply=async text=>page.evaluate(text=>{
    const pre=document.querySelector('#output .copy-card pre');pre.textContent=text;
  },text);
  await editReply('Hi Jordan, this SMS needs a public reply.');
  await page.waitForFunction(()=>!document.querySelector('.ticket-submit-panel').hidden);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'fields_only');
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'A public-reply edit closes any old internal-note approval');
  await editReply('No customer reply needed.');
  await page.locator('[data-submit-prepare]').waitFor();
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'Restoring note-only intent requires fresh approval');
  await editReply('Hi Jordan, no need to reply to this confirmation.');
  await page.waitForFunction(()=>!document.querySelector('.ticket-submit-panel').hidden);
  await page.evaluate(()=>{
    const editor=document.querySelector('#output .copy-card textarea');
    editor.hidden=false;editor.value='No customer reply needed.';
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.locator('[data-submit-prepare]').waitFor();
  await page.getByRole('tab',{name:'Customer reply',exact:true}).click();
  await page.locator('#output .copy-card textarea').first().fill('Hi Jordan, please send the details by text.');
  await page.waitForFunction(()=>!document.querySelector('.ticket-submit-panel').hidden);
  emailAllowed=true;
  for(const text of ['[No reply recommended. Close the ticket.]','No customer reply needed.','No need to reply. Write an internal note.','N/A','']){
    await render(text);await load();
    assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note','No-reply/empty drafts default to internal note');
    assert.equal(await page.getByLabel('What to submit',{exact:true}).locator('option[value="email_reply"]').evaluate(node=>node.disabled),true);
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  }
  prefilled=true;await render('Hi Alex, no need to reply to this confirmation.');await load();
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply','A real reply mentioning no need to reply is not a no-reply placeholder');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved','Existing disposition tags stay unchanged');
  assert.match(await page.getByLabel('Agent disposition',{exact:true}).locator('option[value="resolved"]').textContent(),/Tech Support › Dashboard/);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700');
  // Closing a still-verifying review must not open an approval later.
  prepareGate=new Promise(resolve=>releasePrepare=resolve);
  const lateReview=page.waitForResponse(response=>response.url().endsWith('/api/zendesk-submit')&&response.request().postDataJSON()?.action==='prepare');
  await page.locator('[data-submit-prepare]').click();await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false);
  releasePrepare();prepareGate=null;await lateReview;
  await page.waitForFunction(()=>!document.querySelector('[data-submit-prepare]').disabled);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'A cancelled preparation cannot reopen review');
  assert.equal(await page.locator('[data-submit-approve]').count(),0);
  // A failed read-only review must stay visible, not silently close like a crash.
  // The fixture's earlier confirmed receipt must not stand in for this review.
  failPrepare=true;const sendsBeforeFailure=countAction('submit'),preparesBeforeFailure=countAction('prepare');
  await page.locator('[data-submit-prepare]').click();
  await page.getByRole('heading',{name:'Review could not be prepared',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-submit-prepare]').disabled);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true,'A disconnected review keeps the explanation in the modal');
  assert.match(await page.locator('#ticket-submit-review').textContent(),/This review did not send or post anything/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/connection to Zendesk was interrupted/);
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'A failed review has no send action');
  assert.equal(countAction('submit'),sendsBeforeFailure);assert.equal(countAction('prepare'),preparesBeforeFailure+1,'Failed review never automatically retries');
  assert.doesNotMatch(await page.locator('[data-submit-status]').textContent(),/confirmed|Public reply recorded/,'Older confirmation cannot erase the current error');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(await page.locator('#ticket-disposition').evaluate(node=>node.open),true);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved');
  failPrepare=false;await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(countAction('submit'),sendsBeforeFailure,'Explicitly reopening review still sends nothing');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  if(process.env.SKILL_ROUTER_TEST_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:process.env.SKILL_ROUTER_TEST_SCREENSHOT});
  prefilled=false;
  const longReply=Array.from({length:90},(_,i)=>`Synthetic review line ${i+1}: exact approved text remains fully available.`).join('\n');
  await render(longReply);await load();await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  const beforeLongReview=countAction('submit');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  const pinned=()=>page.locator('[data-submit-approve]').evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;});
  assert.equal(await pinned(),true,'Send is within the viewport as soon as review opens');
  assert.equal(await page.locator('[data-submit-approve]').evaluate(node=>node.parentElement.className),'ticket-submit-modal-footer');
  assert.equal(await page.locator('#ticket-submit-review .ticket-submit-modal-scroll').evaluate(node=>node.scrollHeight>node.clientHeight),true,'Only review details scroll');
  assert.equal(await page.locator('.ticket-submit-modal-message pre').textContent(),longReply,'Exact message is not truncated');
  assert.doesNotMatch(await page.locator('[data-submit-review]').textContent(),/Synthetic review line 90/,'No second long message is appended below the form');
  const initialBottom=await page.locator('[data-submit-approve]').evaluate(node=>node.getBoundingClientRect().bottom);
  await page.locator('#ticket-submit-review .ticket-submit-modal-scroll').evaluate(node=>{node.scrollTop=node.scrollHeight;});
  assert.equal(await pinned(),true,'The action stays visible at the end of a long message');
  assert.ok(Math.abs(await page.locator('[data-submit-approve]').evaluate(node=>node.getBoundingClientRect().bottom)-initialBottom)<1);
  if(process.env.SKILL_ROUTER_TEST_REVIEW_SCREENSHOT)await page.locator('#ticket-submit-review').screenshot({path:process.env.SKILL_ROUTER_TEST_REVIEW_SCREENSHOT});
  await page.setViewportSize({width:390,height:640});
  assert.equal(await pinned(),true,'The action stays on screen on a narrow viewport');
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.scrollWidth>node.clientWidth),false);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#ticket-submit-review').open&&document.querySelectorAll('[data-submit-approve]').length===0);
  assert.equal(countAction('submit'),beforeLongReview,'Escape closes without submitting');
  await page.waitForFunction(()=>document.activeElement?.matches('[data-submit-prepare]'));
  await page.setViewportSize({width:1280,height:900});
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  await page.evaluate(()=>{const editor=document.querySelector('#output .copy-card textarea');editor.hidden=false;editor.value='A changed draft invalidates this review.';editor.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'Changed draft closes the approval dialog');
  assert.equal(countAction('submit'),beforeLongReview);
  prefilled=false;uncertain=true;await render();await load();await disposition();
  await page.evaluate(()=>{
    const summary=document.createElement('section');summary.dataset.ticketGeneratedDraftStatus='';
    const heading=document.createElement('strong');heading.textContent='Drafts ready · Not sent or posted';summary.append(heading);output.prepend(summary);
  });
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').click();
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).waitFor();
  await page.locator('[data-ticket-submission-outcome]').waitFor({state:'visible'});
  assert.match(await page.locator('[data-ticket-submission-outcome]').textContent(),/Customer reply submission unconfirmed/);
  assert.match(await page.locator('[data-ticket-generated-draft-status]').textContent(),/Submission outcome unconfirmed/);
  const uncertainText=await page.locator('[data-ticket-submission-outcome]').textContent();
  for(let i=0;i<4;i++)await page.evaluate(()=>{TicketSubmit.instance.refreshStatus();TicketSubmit.instance.refreshActions();});
  assert.equal(await page.locator('[data-ticket-submission-outcome]').textContent(),uncertainText,'The failure survives status/action refreshes after the review closes');
  const attempts=countAction('submit');await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.equal(countAction('submit'),attempts,'Verification never resends');
  assert.equal(await page.locator('[data-ticket-submission-outcome]').count(),0,'A verified receipt replaces the failure, not another send');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.querySelector('.ticket-submit-panel').scrollWidth>document.querySelector('.ticket-submit-panel').clientWidth),false);
  assert.equal(await page.locator('#submitted-request').evaluate(n=>Boolean(n.closest('.conversation-body'))),true,'Latest request stays in the scrolling reading pane, preserving composer space');
  uncertain=false;
  for(const reply of ["I've attached the requested file.",'The document was already sent in Zendesk.']){
    await render(reply);await load();await disposition();
    const beforeReview=countAction('prepare'),beforeSubmit=countAction('submit');
    assert.equal(await page.locator('.ticket-submit-attachments').evaluate(n=>n.open),false,'Attachment wording never opens the optional picker');
    assert.equal(await page.locator('[data-submit-prepare]').evaluate(n=>n.closest('.ticket-disposition-footer')!==null),true,'Review stays in the fixed footer outside optional attachment controls');
    await page.locator('[data-submit-prepare]').click();
    await page.locator('[data-submit-approve]').waitFor();
    assert.equal(countAction('prepare'),beforeReview+1,'Review opens immediately without an upload or extra confirmation');
    assert.equal(countAction('submit'),beforeSubmit,'Review alone never sends');
    assert.equal(await page.locator('.ticket-submit-modal-message pre').textContent(),reply,'The accepted wording is not rewritten');
    assert.equal(await page.locator('#ticket-submit-review dd').last().textContent(),'None','No new attachment is included');
    await page.locator('[data-submit-approve]').click();
    await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
    assert.equal(countAction('submit'),beforeSubmit+1);
    assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.attachment_ids,undefined);
  }
  await render("I've attached the requested file.");await load();await disposition();
  const beforeFiles=countAction('submit');
  await page.locator('.ticket-submit-attachments > summary').click();
  assert.equal(await page.getByLabel('Attach files to customer reply',{exact:true}).isEnabled(),true,'The optional file picker remains usable');
  await page.getByLabel('Attach files to customer reply',{exact:true}).setInputFiles({name:'synthetic.txt',mimeType:'text/plain',buffer:Buffer.from('Synthetic attachment only.')});
  await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('[aria-label="Remove synthetic.txt"]').disabled);
  assert.equal(countAction('submit'),beforeFiles,'Choosing a file never sends a reply');
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply','No silently omitted files on mode switch');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/synthetic.txt/);
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).click();
  await page.getByRole('button',{name:'Remove synthetic.txt',exact:true}).waitFor({state:'detached'});
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'Removing files invalidates approval');
  // Exercise drag-and-drop separately from the file picker.
  await page.locator('[data-attachment-drop]').evaluate(node=>{
    const transfer=new DataTransfer();transfer.items.add(new File(['Synthetic drop only.'],'dropped.txt',{type:'text/plain'}));
    node.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
  });
  await page.getByRole('button',{name:'Remove dropped.txt',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('[aria-label="Remove dropped.txt"]').disabled);
  if(process.env.SKILL_ROUTER_TEST_ATTACHMENTS_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:process.env.SKILL_ROUTER_TEST_ATTACHMENTS_SCREENSHOT});
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/dropped.txt/);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  const sent=requests.filter(r=>r.body.action==='submit').at(-1).body.selection;
  assert.equal(sent.attachment_ids.length,1);assert.equal(staged.get(sent.attachment_ids[0]).name,'dropped.txt');
  assert.equal(await page.getByRole('button',{name:'Remove dropped.txt',exact:true}).count(),0,'Confirmed files clear from the picker');
  await render();await load();
  assert.equal(await page.locator('.ticket-submit-attachments').evaluate(n=>n.open),false,'Optional attachments remain collapsed on a fresh ticket');
  editableFields=false;await render('The document was already sent.');await load();
  assert.equal(await page.locator('[data-submit-disposition]').isVisible(),false,'Forms with no editable fields skip empty disposition content');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  if(process.env.SKILL_ROUTER_TEST_SIMPLE_SCREENSHOT){
    await page.locator('[data-submit-prepare]').scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.SKILL_ROUTER_TEST_SIMPLE_SCREENSHOT});
  }
  // A verified incoming reply invalidates even a review that was already open.
  last=null;
  await render('Synthetic draft for the earlier message.');await load();
  const incoming=async id=>page.evaluate(id=>{
    if(!requestRuns.ticketHistory.some(chat=>chat.ticket_id==='5123456')){
      requestRuns.ticketHistory.push({ticket_id:'5123456',turns:[{role:'assistant',status:'finished',
        text:currentOutput(),incoming_id:800}]});
    }
    TicketReview.instance.showIdentity({ticket_id:'5123456',status:'open',requester_id:43,
      requester_name:'Jordan Example',incoming_id:id,checked_at:Date.now(),
      latest_customer_message:{id,author_id:43,body:`Synthetic incoming message ${id}.`}});
  },id);
  await incoming(800);
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  const oldApprove=await page.locator('[data-submit-approve]').elementHandle();
  const beforeNewReplySubmit=countAction('submit'),beforeNewReplyPrepare=countAction('prepare');
  await incoming(801);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'An old approval closes when a new reply arrives');
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),false);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  await oldApprove.evaluate(button=>button.click());
  assert.equal(countAction('prepare'),beforeNewReplyPrepare,'The stale review handler cannot prepare the old draft');
  assert.equal(countAction('submit'),beforeNewReplySubmit,'A detached old approval cannot submit the old draft');
  // A delayed read-only preparation may finish, but cannot resurrect its review.
  await page.evaluate(()=>{
    requestRuns.ticketHistory.find(chat=>chat.ticket_id==='5123456').turns.at(-1).incoming_id=801;
    TicketReview.instance.refreshActions();
  });
  let releaseStaleReview;prepareGate=new Promise(resolve=>releaseStaleReview=resolve);
  await page.locator('[data-submit-prepare]').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-submit-review').open);
  await incoming(802);releaseStaleReview();prepareGate=null;
  await page.waitForFunction(()=>!document.querySelector('#ticket-submit-review').open);
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'A late prepare response cannot offer an approval for the old message');
  assert.equal(countAction('submit'),beforeNewReplySubmit);
  // SMS delivery setup never blocks independent disposition/status updates.
  await page.evaluate(()=>{requestRuns.ticketHistory=[];TicketReview.instance.clear();});
  smsApplicable=true;emailAllowed=false;await render('Synthetic SMS reply.');await load();
  assert.equal(await page.locator('[data-ticket-sms-blocker]').count(),0,'Status-only review must not carry a contradictory SMS-send warning');
  assert.match(await page.locator('.ticket-submit-delivery-details').textContent(),/Text trigger is missing/,'The actual route blocker stays available in delivery details');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isVisible(),false,'Do not show an unavailable provider in a status-only submission');
  assert.equal(await page.locator('.ticket-submit-panel').isVisible(),true);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'fields_only');
  smsAllowed=true;editableFields=true;prefilled=true;await render('Synthetic SMS reply.');await load();
  assert.equal(await page.locator('[data-ticket-sms-blocker]').count(),0);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'sms_reply');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).inputValue(),'opendoor_webhook');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isEnabled(),true);
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isDisabled(),true,'An internal note cannot select an SMS provider');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isVisible(),false,'Internal notes have no irrelevant SMS selector');
  await page.getByLabel('What to submit',{exact:true}).selectOption('sms_reply');
  // Text attachments need an explicit upload and an exact final review.
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  assert.equal(await page.locator('[data-ticket-attach]').count(),0,'Attachments use the existing Disposition picker, not a duplicate dock button');
  assert.equal(await page.getByRole('button',{name:'Attach photos or documents',exact:true}).count(),0);
  const beforeTextFiles=countAction('submit'),beforeTextUploads=countAction('upload_text_attachments');
  await page.locator('[data-ticket-disposition]').click();
  assert.equal(await page.locator('.ticket-submit-attachments').evaluate(node=>node.open),false,'Disposition keeps the optional attachment picker collapsed until requested');
  await page.locator('.ticket-submit-attachments > summary').click();
  assert.equal(await page.locator('.ticket-submit-attachments').evaluate(node=>node.open),true);
  assert.equal(await page.getByLabel('Attach files to customer reply',{exact:true}).isVisible(),true);
  await page.getByLabel('Attach files to customer reply',{exact:true}).setInputFiles([
    {name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('Synthetic document only.')},
    {name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from('Synthetic image fixture only.')},
  ]);
  await page.waitForFunction(()=>document.querySelectorAll('.ticket-submit-attachment-list li').length===2&&!document.querySelector('[data-upload-text-attachments]').disabled);
  assert.equal(countAction('submit'),beforeTextFiles);
  assert.equal(countAction('upload_text_attachments'),beforeTextUploads,'Selecting files is local only');
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  await page.locator('[data-ticket-disposition]').click();
  assert.equal(await page.locator('.ticket-submit-attachment-list li').count(),2,'Closing Disposition preserves the selected files');
  assert.equal(await page.getByLabel('Attach files to customer reply',{exact:true}).isVisible(),true);
  assert.equal(countAction('upload_text_attachments'),beforeTextUploads,'Opening Disposition never uploads selected files');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Unprepared text links block review');
  const beforeLinkReview=countAction('prepare');
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(countAction('prepare'),beforeLinkReview,'A forged review click cannot skip file preparation');
  await page.getByRole('button',{name:'Upload files for text review',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.ticket-submit-attachment-list a').length===2&&!document.querySelector('[data-submit-prepare]').disabled);
  assert.equal(countAction('submit'),beforeTextFiles,'Uploading for review never sends');
  if(process.env.SKILL_ROUTER_TEST_TEXT_ATTACHMENTS_SCREENSHOT){
    await page.setViewportSize({width:1280,height:900});
    await page.screenshot({path:process.env.SKILL_ROUTER_TEST_TEXT_ATTACHMENTS_SCREENSHOT,animations:'disabled'});
    await page.getByRole('button',{name:'Close disposition',exact:true}).click();
    await page.screenshot({path:process.env.SKILL_ROUTER_TEST_TEXT_ATTACHMENTS_SCREENSHOT.replace('.png','-dock.png'),animations:'disabled'});
    await page.locator('[data-ticket-disposition]').click();
  }
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  const textWithLinks=await page.locator('.ticket-submit-modal-message pre').textContent();
  assert.match(textWithLinks,/Synthetic SMS reply\.\n\nhttps:\/\/opendoor\.zendesk\.com\/attachments\//);
  assert.equal((textWithLinks.match(/https:\/\//g)||[]).length,2,'Every file link appears in the exact final text');
  assert.match(await page.locator('#ticket-submit-review').textContent(),/synthetic.pdf/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/synthetic.png/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/not MMS/);
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  await page.getByRole('button',{name:'Remove synthetic.png',exact:true}).click();
  await page.getByRole('button',{name:'Remove synthetic.png',exact:true}).waitFor({state:'detached'});
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'Removing a text file invalidates approval');
  assert.equal(countAction('upload_text_attachments'),beforeTextUploads+1);
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal((await page.locator('.ticket-submit-modal-message pre').textContent()).match(/https:\/\//g).length,1);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>!document.querySelector('#ticket-submit-review').open);
  assert.equal(countAction('submit'),beforeTextFiles+1);
  assert.equal(countAction('upload_text_attachments'),beforeTextUploads+1,'Sending reuses the reviewed upload');
  assert.equal(await page.locator('[data-ticket-attach]').count(),0,'No redundant attachment shortcut returns after sending');
  await render('Synthetic SMS reply.');await load();
  assert.equal(await page.locator('[data-ticket-disposition]').textContent(),'Disposition','Disposition is channel-neutral');
  const beforeAssigneePrepare=countAction('prepare');
  unassigned=true;await render('Synthetic SMS reply.');await load();
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'An unassigned solved ticket is blocked before preparing review');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Assignee/);
  assert.equal(await page.locator('[data-submit-assignment]').evaluate(n=>n.open),true,'The required assignee picker is revealed');
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(countAction('prepare'),beforeAssigneePrepare,'Missing system fields make no prepare request');
  const smsAssignee=page.getByRole('combobox',{name:'Assignee',exact:true});
  assert.equal(await smsAssignee.getAttribute('aria-required'),'true');
  await smsAssignee.fill('alex');await page.getByRole('option',{name:/Alex Agent/}).click();
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Explicitly choosing an assignee resolves the requirement');
  await smsAssignee.fill('unassigned');await page.getByRole('option',{name:/Unassigned/}).click();
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Explicitly unassigning must not fall back to the saved assignee');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Sending SMS need not solve or assign a ticket');
  unassigned=false;await render('Synthetic SMS reply.');await load();
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.locator('[data-submit-assignment] > summary').click();
  const assignedSms=page.getByRole('combobox',{name:'Assignee',exact:true});
  await assignedSms.fill('unassigned');await page.getByRole('option',{name:/Unassigned/}).click();
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'A deliberate null assignee cannot fall back to the current system value');
  await render('Synthetic SMS reply.');await load();
  assert.equal(await page.locator('[data-submit-attachments]').isVisible(),true,'Text replies expose the optional attachment controls');
  assert.match(await page.locator('[data-submit-attachments]').textContent(),/Texts include download links, not MMS/);
  const beforeSms=countAction('submit');
  await page.locator('[data-submit-prepare]').click();
  await page.getByRole('heading',{name:'Review SMS reply',exact:true}).waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/\+12025550109/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/\+12025550108/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Opendoor SMS · Zendesk API/);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/This ticket reply is authenticated as you\./);
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Synthetic SMS reply\./);
  assert.equal(countAction('submit'),beforeSms,'SMS review is read-only');
  if(process.env.SKILL_ROUTER_TEST_SMS_SCREENSHOT){
    for(const [width,height,theme] of [[1280,900,'light'],[390,640,'dark']]){
      await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.screenshot({path:process.env.SKILL_ROUTER_TEST_SMS_SCREENSHOT.replace('.png',`-${width}-${theme}.png`),animations:'disabled'});
      const bounds=await page.locator('[data-submit-approve]').boundingBox();
      assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=height,'Explicit SMS approval stays visible on desktop and mobile');
    }
    await page.setViewportSize({width:1280,height:900});await page.evaluate(()=>document.documentElement.dataset.theme='light');
  }
  await page.getByRole('button',{name:'Send SMS & mark solved',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('SMS notification recorded'));
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.mode,'sms_reply');
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.sms_provider,'opendoor_webhook');
  assert.match(await page.locator('[data-submit-status]').textContent(),/handset delivery is not verified/);
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),false,
    'A confirmed solved SMS retires send controls; an unavailable status recheck requires fresh details, never another send');
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'The completed approval cannot be reused');
  assert.equal(countAction('submit'),beforeSms+1);
  setupFailure=true;await render('Synthetic SMS setup failure.');await load();
  const beforeFailure=countAction('submit');
  await page.locator('[data-submit-prepare]').click();await page.getByRole('button',{name:'Send SMS & mark solved',exact:true}).click();
  await page.locator('[data-ticket-submission-outcome]').waitFor({state:'visible'});
  assert.match(await page.locator('[data-ticket-submission-outcome]').textContent(),/SMS not sent · Setup needs attention/);
  assert.match(await page.locator('[data-submit-status]').textContent(),/ticket update was never attempted/);
  await render('Synthetic SMS setup failure.');await load();await page.locator('[data-ticket-submission-outcome]').waitFor({state:'visible'});
  assert.match(await page.locator('[data-ticket-submission-outcome]').textContent(),/Verify the temporary SMS rule/,'Reopening retains the actual blocker above the draft');
  assert.equal(countAction('submit'),beforeFailure+1,'Reopening never retries a failed SMS setup');
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('temporary rule is disabled'));
  assert.equal(await page.locator('[data-submit-prepare]').isHidden(),false,'Only read-only confirmation of cleanup allows a new review');
  assert.equal(countAction('submit'),beforeFailure+1,'Rule recovery never sends the message');
  await render('Synthetic SMS setup failure.');await load();
  await page.locator('[data-ticket-submission-outcome]').waitFor({state:'visible'});
  assert.match(await page.locator('[data-ticket-submission-outcome]').textContent(),/temporary rule is disabled/,'A retained not-sent failure stays distinct from an uncertain ticket write');
  setupFailure=false;savedFailure=null;
  // Slow outbound checks never hide the actual Zendesk disposition form.
  prefilled=false;await render('Synthetic full disposition chain.');await load();
  const beforeSuggestions=countAction('submit');
  await page.getByRole('button',{name:'Suggest full disposition',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved');
  assert.match(await page.locator('[data-disposition-suggestion-status]').textContent(),/Synthetic API option match/);
  if(process.env.TICKET_DISPOSITION_SCREENSHOT){
    for(const [width,height,theme] of [[1280,900,'light'],[390,844,'dark']]){
      await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.getByLabel('Agent disposition',{exact:true}).scrollIntoViewIfNeeded();
      await page.screenshot({path:process.env.TICKET_DISPOSITION_SCREENSHOT.replace('.png',`-${theme}.png`),animations:'disabled'});
    }
    await page.evaluate(()=>document.documentElement.dataset.theme='light');
  }
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller','Every proposed choice remains editable');
  assert.equal(countAction('submit'),beforeSuggestions,'Suggestions never submit');
  let releaseDisposition;dispositionGate=new Promise(resolve=>releaseDisposition=resolve);
  await render('Synthetic changed selections during suggestion.');await load();
  await page.getByRole('button',{name:'Suggest full disposition',exact:true}).click();
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  releaseDisposition();dispositionGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('selections changed'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller','Late model results cannot overwrite operator choices');
  dispositionGate=new Promise(resolve=>releaseDisposition=resolve);
  await render('Synthetic stale draft request.');await load();
  const beforeStale=countAction('recommend_disposition');
  await page.getByRole('button',{name:'Suggest full disposition',exact:true}).evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggest]').disabled);
  assert.equal(countAction('recommend_disposition'),beforeStale+1,'Duplicate suggestion clicks issue one read-only request');
  await render('Synthetic replacement draft.');await load();
  releaseDisposition();dispositionGate=null;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'','A replacement draft cannot receive an earlier suggestion');
  assert.equal(await page.getByRole('button',{name:'Suggest full disposition',exact:true}).isEnabled(),true);
  dispositionFields={'101':'seller','102':'resolved'};
  await render('Synthetic incompatible suggestion.');await load();
  await page.getByRole('button',{name:'Suggest full disposition',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('mixed disposition branches'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'','Invalid chains are rejected atomically');
  dispositionFields={'101':'agent','102':'resolved'};
  // Automatic read-only suggestions start once the mounted draft is ready, so
  // opening Disposition shows a finished chain instead of a spinners-long wait.
  dispositionAutofill=true;
  schema.fields.find(f=>f.id===101).options.push({value:'synthetic_misc',name:'General/Misc/Other'});
  schema.fields.push(field(104,'General disposition',[['synthetic_junk','Spam/Junk']]));
  schema.conditions.push({parent_field_id:101,value:'synthetic_misc',child_fields:[{id:104,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]});
  dispositionFields={'101':'synthetic_misc'};
  const beforePartialSubmit=countAction('submit'),beforePartialPrepare=countAction('prepare');
  await render('Synthetic isolated courtesy acknowledgment, no prior answer established.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'synthetic_misc','A supported fallback contact is filled even when its child remains unknown');
  assert.equal(await page.getByLabel('General disposition',{exact:true}).inputValue(),'','An isolated acknowledgment without a prior answer does not become Spam/Junk');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/General disposition/,'The unresolved child remains visible');
  assert.equal(countAction('submit'),beforePartialSubmit);assert.equal(countAction('prepare'),beforePartialPrepare,'An automatic suggestion never reviews or posts');
  dispositionFields={'101':'synthetic_misc','104':'synthetic_junk'};
  await render('Synthetic verified answer followed by closing thanks only, no remaining ask.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'synthetic_misc');
  assert.equal(await page.getByLabel('General disposition',{exact:true}).inputValue(),'synthetic_junk','The owner-supported post-answer closing-thanks pair fills both fields');
  assert.equal(countAction('submit'),beforePartialSubmit);assert.equal(countAction('prepare'),beforePartialPrepare,'Closing-thanks suggestions still need explicit review and approval');
  schema.fields.find(f=>f.id===101).options.pop();schema.fields.pop();schema.conditions.pop();
  dispositionFields={'101':'agent','102':'resolved'};
  let beforeAuto=countAction('recommend_disposition'),beforeAutoSubmit=countAction('submit');
  await render('Synthetic automatic chain.');
  await page.waitForFunction(()=>document.querySelector('[aria-label="What to submit"]'));
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(await page.locator('#ticket-disposition').evaluate(n=>n.open),false,'Disposition never opens itself; the ready proposal waits for the operator');
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'A ready mounted draft starts one read-only suggestion before Disposition opens');
  assert.equal(countAction('submit'),beforeAutoSubmit,'Automatic proposals cannot submit');
  await load();
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved');
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'Opening Disposition reuses the ready proposal instead of a second turn');
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'Reopening preserves manual choices without another turn');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller');
  dispositionFields={};beforeAuto=countAction('recommend_disposition');
  await render('Synthetic uncertain automatic chain.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('No supported disposition'));
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'Uncertainty does not cause a retry loop');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'');
  await page.locator('.copy-card').first().locator('pre').evaluate(node=>{node.textContent='Synthetic operator edit.';node.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'Typing does not start another automatic model turn');
  dispositionFields={'102':'resolved'};dispositionValues={'101':'agent','102':null};
  await render('Synthetic retained contact with blank dependent category.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved','Retained contact still permits autofill of the next category');
  dispositionValues=null;
  dispositionFields={'101':'agent','102':'resolved'};prefilled=true;beforeAuto=countAction('recommend_disposition');
  await render('Synthetic retained complete chain.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(countAction('recommend_disposition'),beforeAuto+1,'A complete saved chain is reassessed once for the current draft');
  prefilled=false;
  dispositionGate=new Promise(resolve=>releaseDisposition=resolve);
  await render('Synthetic automatic stale-selection guard.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggest]').disabled);
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  releaseDisposition();dispositionGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('selections changed'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller');
  // A draft that keeps settling under a running automatic suggestion must not
  // strand the operator on the Suggest button: it retries itself once.
  let releaseSettling;dispositionGate=new Promise(resolve=>releaseSettling=resolve);
  const beforeSettling=countAction('recommend_disposition');
  await render('Synthetic settling draft.');
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggest]').disabled);
  await page.locator('.copy-card').first().locator('pre').evaluate(node=>{node.textContent='Synthetic settled reply.';node.dispatchEvent(new Event('input',{bubbles:true}));});
  releaseSettling();dispositionGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.equal(countAction('recommend_disposition'),beforeSettling+2,'A draft that moved under a running suggestion earns one bounded automatic retry');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent','The retried chain is filled in without a click');
  const beforeSettledAgain=countAction('recommend_disposition');
  await load();
  assert.equal(countAction('recommend_disposition'),beforeSettledAgain,'The automatic retry budget is bounded, not a loop');
  dispositionAutofill=false;
  splitDelivery=true;prefilled=false;let releaseDelivery;deliveryGate=new Promise(resolve=>releaseDelivery=resolve);
  const beforeSplitSubmit=countAction('submit');
  await render('Synthetic independently loaded reply.');await load();
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).isVisible(),true);
  assert.match(await page.locator('[data-delivery-status]').textContent(),/Disposition is ready/);
  assert.match(await page.locator('.ticket-submit-mode-hint').textContent(),/Checking reply type/);
  await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('800');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Disposition/status can be reviewed while outbound checks are pending');
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  releaseDelivery();deliveryGate=null;
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note','Late route checks preserve an explicit action choice');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'800');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved');
  deliveryFails=true;await render('Synthetic failed delivery checks.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-delivery-status]')?.textContent.includes('Synthetic SMS connection unavailable'));
  await disposition();assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Failed delivery checks do not disable disposition/status');
  deliveryFails=false;await page.getByRole('button',{name:'Retry delivery checks',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'sms_reply','Unchanged automatic mode can choose the verified SMS route');
  assert.equal(await page.getByLabel('SMS provider',{exact:true}).isVisible(),true,'A verified SMS reply shows its actual sending provider');
  assert.doesNotMatch(await page.locator('#ticket-disposition').innerText(),/SMS provider unavailable|SMS sending unavailable/,'Loaded route replaces provisional availability text');
  assert.equal(countAction('submit'),beforeSplitSubmit,'Loading or retrying delivery makes no submission');
  // An older uncertain reply must remain visible above the new draft.
  splitDelivery=false;extraSaved={...last,state:'unconfirmed',approval_id:'e'.repeat(32),ticket_id:'5123456',mode:'sms_reply',body:'Synthetic earlier reply.',context:{...context(),incoming_id:19}};
  await render('Synthetic newer reply.');await load();
  assert.match(await page.locator('[data-ticket-submission-outcome]').textContent(),/earlier submission on this ticket/);
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert.equal(await page.locator('[data-ticket-verify]').isVisible(),true);
  verifyOverride={...extraSaved,state:'confirmed',current_ticket_status:'open',ticket_update_verified:true,
    status_change_requested:true,plan:{...extraSaved.plan,status:'solved'},delivery_state:'sms_webhook_accepted'};
  await page.locator('[data-ticket-verify]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('earlier update only'));
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'Confirming an earlier solve must not complete the reopened ticket');
  assert.equal(await page.locator('[data-ticket-submission-outcome]').count(),0,'Exact historical confirmation clears only the old blocker');
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),true,'The new draft can now be reviewed');
  assert.equal(countAction('submit'),beforeSplitSubmit,'Historical verification never resends');
  verifyOverride=null;
  extraSaved=null;
  // The actual blocked-review path: a solved SMS needs an explicit assignee.
  // A slow optional directory must not hold the disposition form hostage.
  deferredAssignment=true;unassigned=true;prefilled=false;
  let releaseAssignment;assignmentGate=new Promise(resolve=>releaseAssignment=resolve);
  const beforeDirectory=countAction('assignment_options'),beforeRecoverySubmit=countAction('submit');
  await render('Synthetic SMS reply.');await load();await disposition();
  assert.equal(countAction('assignment_options'),beforeDirectory+1,'The default reply-and-solve proposal loads its required assignee directory once');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.waitForFunction(()=>document.querySelector('[data-submit-assignment]').textContent.includes('Loading assignment choices'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).isEnabled(),true,'Required selections remain usable while assignment loads');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Choose an assignee to solve/);
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  assert.equal(await page.locator('[data-submit-complete]').count(),0,'Missing assignment does not restore the removed shortcut');
  await disposition();
  assert.equal(await page.locator('#ticket-disposition').evaluate(n=>n.open),true,'Disposition remains the entry point for required fields');
  assert.equal(countAction('assignment_options'),beforeDirectory+1,'Reopening disposition reuses the in-flight read');
  releaseAssignment();assignmentGate=null;
  const recoveredAssignee=page.getByRole('combobox',{name:'Assignee',exact:true});await recoveredAssignee.waitFor();
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'resolved');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700');
  assert.equal(await recoveredAssignee.isEnabled(),true,'The required assignee remains editable through Disposition');
  if(process.env.DISPOSITION_RECOVERY_SCREENSHOT)await page.screenshot({path:process.env.DISPOSITION_RECOVERY_SCREENSHOT});
  await recoveredAssignee.fill('alex');await page.getByRole('option',{name:/Alex Agent/}).click();
  await page.locator('[data-submit-prepare]').click();await page.getByRole('heading',{name:'Review SMS reply',exact:true}).waitFor();
  assert.equal(last.selection.assignment.assignee_id,42);assert.equal(last.selection.status,'solved');
  assert.equal(countAction('submit'),beforeRecoverySubmit,'Resolving the blocker and reviewing never sends automatically');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();

  // Bound a hanging read, allow explicit retry and ignore its late response.
  let releaseOptions;optionsGate=new Promise(resolve=>releaseOptions=resolve);
  await page.evaluate(()=>{window.originalReadTimer=window.setTimeout;window.setTimeout=(fn,ms,...args)=>window.originalReadTimer(fn,ms===30000?80:ms,...args);});
  await render('Synthetic timeout reply.');
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('took too long'));
  await page.evaluate(()=>{window.setTimeout=window.originalReadTimer;});
  assert.equal(await page.locator('[data-submit-load]').isEnabled(),true,'A hung read cannot disable Retry forever');
  await page.locator('[data-ticket-disposition]').click();
  optionsGate=null;await page.locator('[data-submit-load]').click();await load();
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  const lateOptions=page.waitForResponse(r=>r.url().endsWith('/api/zendesk-submit')&&r.request().postDataJSON()?.action==='options');
  releaseOptions();await lateOptions;
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller','Late timed-out reads cannot overwrite retry selections');
  assert.equal(countAction('submit'),beforeRecoverySubmit);
  // Ambiguous Solved choices cannot quietly degrade the normal reply to Keep current.
  deferredAssignment=false;unassigned=false;prefilled=true;splitDelivery=false;
  schema.statuses.push({id:701,agent_label:'Other Solved',status_category:'solved',active:true});
  await render('Synthetic ambiguous status reply.');await load();
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Choose the appropriate Solved status/);
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  schema.statuses.pop();
  await page.evaluate(()=>{
    clearForm();activeTicket='5123456';workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
    output.className='output visible';
    renderOutput('```\nSynthetic question received.\n```\n\n```\nPrivate context.\n```\n\nFollow-up required: Request available coverage today.','zendesk');
  });
  await load();
  assert.match(await page.locator('[data-follow-up-required]').textContent(),/available coverage/);
  assert.doesNotMatch(await page.evaluate(()=>currentOutput()),/available coverage/);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Follow-up required/);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await page.getByLabel('Ticket status',{exact:true}).selectOption('600');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  for(const marker of ['Status only: Waiting',"Follow-up required: Check for the completed seller's disclosure before sending it."]){
    await page.evaluate(marker=>{
      clearForm();activeTicket='5123456';workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
      output.className='output visible';
      renderOutput('```\nYour request is pending.\n```\n\n```\nAlready requested.\n```\n\n'+marker,'zendesk');
    },marker);
    await load();
    assert.equal(await page.locator('[data-follow-up-required]').count(),0);
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
    assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Waiting/);
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
    await page.getByLabel('Ticket status',{exact:true}).selectOption('600');
    assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  }
  await render('Follow-up required: quoted customer wording.\nStatus only: Waiting');await load();
  assert.equal(await page.locator('[data-ticket-waiting]').count(),0);
  assert.equal(await page.locator('[data-follow-up-required]').count(),0);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700');
  // Even Keep current is an explicit override and survives late SMS checks.
  splitDelivery=true;deliveryGate=new Promise(resolve=>releaseDelivery=resolve);
  await render('Synthetic explicit status override.');await load();
  await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  releaseDelivery();deliveryGate=null;
  await page.waitForFunction(()=>!document.querySelector('[data-delivery-status]'));
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'sms_reply');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged','Late route checks cannot override an explicit Keep current choice');
  assert.equal(countAction('submit'),beforeRecoverySubmit,'Default/ambiguous/explicit status checks never submit');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Options/review/submit/verification use no AI');assert.deepEqual(errors,[]);
  console.log('PASS: SMS disposition/status is available without an outbound send; exact approval, empty message payload, explicit note choice, draft invalidation, email/attachment/recovery and duplicate-send guards preserved.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
