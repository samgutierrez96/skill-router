// Full-page unified submission using synthetic HTTP, never Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
let emailAllowed=true,uncertain=false,last=null,count=0,prefilled=false;
const field=(id,title,options)=>({id,title,type:'tagger',required:true,system:false,editable:true,options:options.map(([value,name])=>({value,name}))});
const schema={form_id:10,form_name:'Synthetic support form',fields:[field(101,'Disposition contact',[['agent','Agent'],['seller','Seller']]),field(102,'Agent disposition',[['resolved','Tech Support::Dashboard'],['clarify','Clarify']])],
  conditions:[{parent_field_id:101,value:'agent',child_fields:[{id:102,is_required:true,required_on_statuses:{type:'SOME_STATUSES',statuses:['solved']}}]}],
  statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},{id:700,agent_label:'Solved',status_category:'solved',active:true},{id:800,agent_label:'Pending',status_category:'pending',active:true}]};
const context=()=>({subject:'Synthetic support request',ticket_status:'open',actor:{id:42,name:'Alex Agent',email:'agent@example.invalid'},requester:{id:43,name:'Jordan Example',email:'requester@example.invalid'},schema,
  email:{allowed:emailAllowed,reason:'Email delivery thread is not verified.',to:[{id:43,name:'Jordan Example',email:'requester@example.invalid'}],cc:[{id:44,name:'CC Example',email:'cc@example.invalid'}],followers:[]}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});let data={status:'finished'};
    if(path==='/api/zendesk-submit'){
      if(body.action==='options')data={...data,ticket_id:body.ticket_id,context:context(),values:{'101':prefilled?'agent':null,'102':prefilled?'resolved':null},system_values:{status:'open',custom_status_id:600}};
      else if(body.action==='prepare'){
        if(body.selection.status==='solved'&&!body.selection.fields['102']){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Complete required field: Agent disposition.'}));return;}
        const {schema:ignored,...safeContext}=context();
        last={status:'finished',state:'ready',ticket_id:body.ticket_id,approval_id:(++count).toString(16).padStart(32,'a'),body:body.selection.body,selection:body.selection,mode:body.selection.mode,
          context:safeContext,expires_at:Date.now()/1000+300,status_change_requested:body.selection.status!=='unchanged',plan:{status:body.selection.status,custom_status_id:body.selection.custom_status_id,fields:Object.entries(body.selection.fields).map(([id,value])=>({id:Number(id),value})),review_fields:[{field:'Disposition contact',value:'Agent'},{field:'Agent disposition',value:'Resolved'}]}};data=last;
      }else if(body.action==='submit')data={...last,state:uncertain?'unconfirmed':'confirmed',comment_id:body.selection.mode==='fields_only'?null:88,audit_id:77,delivery_state:body.selection.mode==='email_reply'?'notification_recorded':'not_applicable'};
      else if(body.action==='verify')data={...last,state:'confirmed',comment_id:88,audit_id:77,delivery_state:'not_verified'};
      else data={...data,actions:last?[{...last,state:'confirmed',comment_id:88,audit_id:77}]:[]};
    }else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'synthetic',ready:true}};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','ticket-review.js','ticket-review.css','ticket-note-submit.js','ticket-submit.js','ticket-submit.css','sidebar.js','sidebar.css','history-view.js','conversation-view.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const render=async(reply='Synthetic approved customer reply.')=>{await page.evaluate(reply=>{clearForm();activeTicket='5123456';workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();output.className='output visible';renderOutput('```\n'+reply+'\n```\n\n```\nSynthetic approved private note.\n```','zendesk');},reply);await page.getByRole('button',{name:'Load ticket options',exact:true}).waitFor();};
  const countAction=action=>requests.filter(r=>r.path==='/api/zendesk-submit'&&r.body.action===action).length;
  const load=async()=>{
    await Promise.all([page.waitForResponse(response=>response.url().endsWith('/api/zendesk-submit')&&response.request().postDataJSON().action==='options'),page.getByRole('button',{name:'Load ticket options',exact:true}).click()]);
    await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.startsWith('Ticket details loaded'));
  };
  const disposition=async()=>{await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');await page.getByLabel('Agent disposition',{exact:true}).selectOption('resolved');};
  await render();assert.equal(countAction('options'),0);assert.equal(await page.getByRole('button',{name:'Check saved submission',exact:true}).isVisible(),false,'Recovery lives under More options');
  await load();assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply','A usable reply with verified email is the default');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged','Solved is never silently selected');
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Complete required field'));
  assert.equal(await page.locator('[data-submit-approve]').count(),0);assert.equal(countAction('submit'),0);
  await page.getByLabel('Agent disposition',{exact:true}).selectOption('resolved');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Private internal note/);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true);
  assert.equal(await page.locator('[data-submit-approve]').evaluate(node=>document.activeElement===node),false,'Review never autofocuses the write action');
  await page.evaluate(()=>{const b=document.querySelector('[data-submit-approve]');b.click();b.click();});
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
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.match(await page.locator('[data-submit-status]').textContent(),/delivery is not yet verified/);
  assert.equal(requests.filter(r=>r.body.action==='submit')[1].body.selection.body,'Synthetic approved customer reply.');

  await render();await load();await disposition();await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('No message was posted'));
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.body,'');
  assert.equal(requests.filter(r=>r.body.action==='submit')[2].body.selection.mode,'fields_only');

  await render();emailAllowed=false;await load();
  assert.equal(await page.getByLabel('What to submit',{exact:true}).locator('option[value="email_reply"]').evaluate(node=>node.disabled),true,'Unverified delivery cannot be chosen');
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
  assert.match(await page.locator('.ticket-submit-mode-hint').textContent(),/could not be verified/);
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
  if(process.env.SKILL_ROUTER_TEST_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:process.env.SKILL_ROUTER_TEST_SCREENSHOT});
  prefilled=false;
  const longReply=Array.from({length:90},(_,i)=>`Synthetic review line ${i+1}: exact approved text remains fully available.`).join('\n');
  await render(longReply);await load();await disposition();await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  const beforeLongReview=countAction('submit');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  const pinned=()=>page.locator('[data-submit-approve]').evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;});
  assert.equal(await pinned(),true,'Send is within the viewport as soon as review opens');
  assert.equal(await page.locator('[data-submit-approve]').evaluate(node=>node.parentElement.className),'ticket-submit-modal-footer');
  assert.equal(await page.locator('.ticket-submit-modal-scroll').evaluate(node=>node.scrollHeight>node.clientHeight),true,'Only review details scroll');
  assert.equal(await page.locator('.ticket-submit-modal-message pre').textContent(),longReply,'Exact message is not truncated');
  assert.doesNotMatch(await page.locator('[data-submit-review]').textContent(),/Synthetic review line 90/,'No second long message is appended below the form');
  const initialBottom=await page.locator('[data-submit-approve]').evaluate(node=>node.getBoundingClientRect().bottom);
  await page.locator('.ticket-submit-modal-scroll').evaluate(node=>{node.scrollTop=node.scrollHeight;});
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
  assert.equal(await page.locator('#submitted-request').evaluate(n=>n.parentElement.className),'composer-area','Latest request stays with the composer');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Options/review/submit/verification use no AI');assert.deepEqual(errors,[]);
  console.log('PASS: compact approval dialog, fixed visible action footer on long/mobile reviews, exact message, safe focus, Back/Escape/edit invalidation, reply-first defaults and unchanged send/recovery behavior; zero AI calls.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
