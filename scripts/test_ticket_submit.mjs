// Full-page unified submission using synthetic HTTP, never Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
let emailAllowed=true,uncertain=false,last=null,count=0,prefilled=false,editableFields=true,prepareGate=null,submitGate=null;
const staged=new Map();let fileCount=0;
const field=(id,title,options)=>({id,title,type:'tagger',required:true,system:false,editable:true,options:options.map(([value,name])=>({value,name}))});
const schema={form_id:10,form_name:'Synthetic support form',fields:[{...field(101,'Disposition contact',[['agent','Agent'],['seller','Seller']]),required:false},field(102,'Agent disposition',[['resolved','Tech Support::Dashboard'],['clarify','Clarify']])],
  conditions:[{parent_field_id:101,value:'agent',child_fields:[{id:102,is_required:true,required_on_statuses:{type:'SOME_STATUSES',statuses:['solved']}}]}],
  statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},{id:700,agent_label:'Solved',status_category:'solved',active:true},{id:800,agent_label:'Pending',status_category:'pending',active:true}]};
const context=()=>({subject:'Synthetic support request',ticket_status:'open',actor:{id:42,name:'Alex Agent',email:'agent@example.invalid'},requester:{id:43,name:'Jordan Example',email:'requester@example.invalid'},schema:editableFields?schema:{...schema,fields:[],conditions:[]},
  assignment:{available:true,current:{group_id:10,assignee_id:42},groups:[{id:10,name:'Support'}],users:[{id:42,name:'Alex Agent',email:'agent@example.invalid',group_ids:[10]}]},
  email:{allowed:emailAllowed,reason:'Email delivery thread is not verified.',to:[{id:43,name:'Jordan Example',email:'requester@example.invalid'}],cc:[{id:44,name:'CC Example',email:'cc@example.invalid'}],followers:[]}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});let data={status:'finished'};
    if(path==='/api/zendesk-submit'){
      if(body.action==='options')data={...data,ticket_id:body.ticket_id,context:context(),values:{'101':prefilled?'agent':null,'102':prefilled?'resolved':null},system_values:{status:'open',custom_status_id:600}};
      else if(body.action==='stage_attachment'){
        const attachment={id:(++fileCount).toString(16).padStart(32,'f'),name:body.name,size:Buffer.from(body.data,'base64').length,sha256:'synthetic',content_type:'text/plain'};
        staged.set(attachment.id,attachment);data={...data,ticket_id:body.ticket_id,attachment};
      }else if(body.action==='remove_attachment'){staged.delete(body.attachment_id);data={...data,ticket_id:body.ticket_id};}
      else if(body.action==='prepare'){
        if(prepareGate)await prepareGate;
        if(body.selection.status==='solved'&&!body.selection.fields['102']){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Complete required field: Agent disposition.'}));return;}
        const {schema:ignored,...safeContext}=context();
        last={status:'finished',state:'ready',ticket_id:body.ticket_id,approval_id:(++count).toString(16).padStart(32,'a'),body:body.selection.body,selection:body.selection,mode:body.selection.mode,
          context:safeContext,expires_at:Date.now()/1000+300,status_change_requested:body.selection.status!=='unchanged',plan:{status:body.selection.status,custom_status_id:body.selection.custom_status_id,fields:Object.entries(body.selection.fields).map(([id,value])=>({id:Number(id),value})),review_fields:[{field:'Disposition contact',value:'Agent'},{field:'Agent disposition',value:'Resolved'}],attachments:(body.selection.attachment_ids||[]).map(id=>staged.get(id))}};data=last;
      }else if(body.action==='submit'){if(submitGate)await submitGate;data={...last,state:uncertain?'unconfirmed':'confirmed',comment_id:body.selection.mode==='fields_only'?null:88,audit_id:77,delivery_state:body.selection.mode==='email_reply'?'notification_recorded':'not_applicable'};}
      else if(body.action==='verify')data={...last,state:'confirmed',comment_id:88,audit_id:77,delivery_state:'not_verified'};
      else data={...data,actions:last?[{...last,state:'confirmed',comment_id:88,audit_id:77}]:[]};
    }else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'synthetic',ready:true}};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','ticket-review.js','ticket-review.css','ticket-note-submit.js','ticket-submit.js','ticket-submit.css','sidebar.js','sidebar.css','history-view.js','conversation-view.js','theme.js','theme.css'].includes(file)){res.writeHead(404);res.end();return;}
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
    await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.startsWith('Ticket details loaded')&&!document.querySelector('[data-submit-load]').disabled);
    if(await page.locator('[data-ticket-disposition]').isVisible())await page.locator('[data-ticket-disposition]').click();
  };
  const disposition=async()=>{await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');await page.getByLabel('Agent disposition',{exact:true}).selectOption('resolved');};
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
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged','Solved is never silently selected');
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
  releasePrepare();prepareGate=null;await page.locator('[data-submit-approve]').waitFor();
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
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/requester@example.invalid/);assert.match(await page.locator('#ticket-submit-review').textContent(),/cc@example.invalid/);
  const beforeBack=countAction('submit');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(countAction('submit'),beforeBack,'Back to edit does not submit');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('800');assert.equal(await page.locator('[data-submit-approve]').count(),0,'Status edit invalidates approval');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  submitGate=new Promise(resolve=>releaseSubmit=resolve);
  const emailFeedback=await page.locator('[data-submit-approve]').evaluate(button=>{button.click();button.click();return {text:button.textContent,disabled:button.disabled,busy:document.querySelector('#ticket-submit-review').getAttribute('aria-busy')};});
  assert.deepEqual(emailFeedback,{text:'Sending…',disabled:true,busy:'true'},'Send reply acknowledges the click before the server responds');
  assert.equal(await page.locator('[data-submit-progress]').isVisible(),true,'Progress is inside the modal, not behind it');
  await page.keyboard.press('Escape');assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true,'An in-flight send cannot be dismissed and mistaken for cancellation');
  if(process.env.SKILL_ROUTER_TEST_SEND_SCREENSHOT)await page.locator('#ticket-submit-review').screenshot({path:process.env.SKILL_ROUTER_TEST_SEND_SCREENSHOT});
  releaseSubmit();submitGate=null;
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.match(await page.locator('[data-submit-status]').textContent(),/delivery is not yet verified/);
  assert.equal(requests.filter(r=>r.body.action==='submit')[1].body.selection.body,'Synthetic approved customer reply.');

  await render();await load();await disposition();await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('No message was posted'));
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.body,'');
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.mode,'fields_only');

  emailAllowed=false;await render();await load();
  assert.equal(await page.locator('.ticket-submit-panel').isVisible(),false,'A public SMS/unavailable reply is copy-only, not an internal-note fallback');
  assert.equal(await page.getByRole('button',{name:'Copy customer reply',exact:true}).isVisible(),true);
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Copy internal note',exact:true}).isVisible(),true);
  const beforeHidden=requests.length;
  await page.locator('[data-submit-prepare]').evaluate(button=>button.click());
  assert.equal(requests.length,beforeHidden,'Hidden submission cannot prepare or write');
  for(const text of ['[No reply recommended. Close the ticket.]','No customer reply needed.','No need to reply. Write an internal note.','N/A','']){
    await render(text);await load();
    assert.equal(await page.locator('.ticket-submit-panel').isVisible(),true,'Internal-note-only SMS tickets can still be dispositioned and solved');
    assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  }
  await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Internal note confirmed'));
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.mode,'internal_note');
  assert.equal(requests.filter(r=>r.body.action==='submit').at(-1).body.selection.status,'solved');
  await render('No customer reply needed.');await load();await disposition();
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  const editReply=async text=>page.evaluate(text=>{
    const pre=document.querySelector('#output .copy-card pre');pre.textContent=text;
  },text);
  await editReply('Hi Jordan, this SMS needs a public reply.');
  await page.waitForFunction(()=>document.querySelector('.ticket-submit-panel').hidden);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'A public-reply edit closes any old internal-note approval');
  await editReply('No customer reply needed.');
  await page.getByRole('button',{name:'Review submission',exact:true}).waitFor();
  assert.equal(await page.locator('[data-submit-approve]').count(),0,'Restoring note-only intent requires fresh approval');
  await editReply('Hi Jordan, no need to reply to this confirmation.');
  await page.waitForFunction(()=>document.querySelector('.ticket-submit-panel').hidden);
  await page.evaluate(()=>{
    const editor=document.querySelector('#output .copy-card textarea');
    editor.hidden=false;editor.value='No customer reply needed.';
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.getByRole('button',{name:'Review submission',exact:true}).waitFor();
  await page.getByRole('tab',{name:'Customer reply',exact:true}).click();
  await page.locator('#output .copy-card textarea').first().fill('Hi Jordan, please send the details by text.');
  await page.waitForFunction(()=>document.querySelector('.ticket-submit-panel').hidden);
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
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  // Closing a still-verifying review must not open an approval later.
  prepareGate=new Promise(resolve=>releasePrepare=resolve);
  const lateReview=page.waitForResponse(response=>response.url().endsWith('/api/zendesk-submit')&&response.request().postDataJSON()?.action==='prepare');
  await page.locator('[data-submit-prepare]').click();await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false);
  releasePrepare();prepareGate=null;await lateReview;
  await page.waitForFunction(()=>!document.querySelector('[data-submit-prepare]').disabled);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'A cancelled preparation cannot reopen review');
  assert.equal(await page.locator('[data-submit-approve]').count(),0);
  if(process.env.SKILL_ROUTER_TEST_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:process.env.SKILL_ROUTER_TEST_SCREENSHOT});
  prefilled=false;
  const longReply=Array.from({length:90},(_,i)=>`Synthetic review line ${i+1}: exact approved text remains fully available.`).join('\n');
  await render(longReply);await load();await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  const beforeLongReview=countAction('submit');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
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
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  await page.evaluate(()=>{const editor=document.querySelector('#output .copy-card textarea');editor.hidden=false;editor.value='A changed draft invalidates this review.';editor.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),false,'Changed draft closes the approval dialog');
  assert.equal(countAction('submit'),beforeLongReview);
  prefilled=false;uncertain=true;await render();await load();await disposition();
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').click();
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).waitFor();
  const attempts=countAction('submit');await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.equal(countAction('submit'),attempts,'Verification never resends');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.querySelector('.ticket-submit-panel').scrollWidth>document.querySelector('.ticket-submit-panel').clientWidth),false);
  assert.equal(await page.locator('#submitted-request').evaluate(n=>n.parentElement.className),'conversation-body','Latest request stays in the scrolling reading pane, preserving composer space');
  uncertain=false;
  for(const reply of ["I've attached the requested file.",'The document was already sent in Zendesk.']){
    await render(reply);await load();await disposition();
    const beforeReview=countAction('prepare'),beforeSubmit=countAction('submit');
    assert.equal(await page.locator('.ticket-submit-attachments').evaluate(n=>n.open),false,'Attachment wording never opens the optional picker');
    assert.equal(await page.locator('[data-submit-prepare]').evaluate(n=>n.closest('.ticket-disposition-footer')!==null),true,'Review stays in the fixed footer outside optional attachment controls');
    await page.getByRole('button',{name:'Review submission',exact:true}).click();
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
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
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
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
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
  assert.equal(await page.getByRole('button',{name:'Review submission',exact:true}).isEnabled(),true);
  if(process.env.SKILL_ROUTER_TEST_SIMPLE_SCREENSHOT){
    await page.locator('[data-submit-prepare]').scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.SKILL_ROUTER_TEST_SIMPLE_SCREENSHOT});
  }
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Options/review/submit/verification use no AI');assert.deepEqual(errors,[]);
  console.log('PASS: copy-only public replies hide submission, note-only SMS can be solved, draft edits invalidate approval and toggle controls; compact exact-payload review, email/attachment/recovery behavior preserved; zero AI calls.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
