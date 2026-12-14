// Synthetic loopback + isolated headless browser only. No live app or writes.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
let stamp='before-merge',requester=43,alwaysStale=false,failSuggestion=false,heldOptions=null;
const field=(id,title,choices)=>({id,title,type:'tagger',editable:true,system:false,required:true,
  options:choices.map(([value,name])=>({value,name}))});
const schema={form_id:10,form_name:'Synthetic form',fields:[
  field(101,'Disposition contact',[['agent','Agent'],['seller','Seller']]),
  field(102,'Agent disposition',[['resolved','Resolved'],['clarify','Clarify']]),
  field(103,'Seller disposition',[['resolved_seller','Resolved seller']])],
  conditions:[{parent_field_id:101,value:'agent',child_fields:[{id:102,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]},
    {parent_field_id:101,value:'seller',child_fields:[{id:103,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]}],
  statuses:[{id:600,status_category:'open',agent_label:'Open',active:true},
    {id:700,status_category:'solved',agent_label:'Solved',active:true},
    {id:800,status_category:'pending',agent_label:'Pending',active:true}]};
const server=createServer(async(req,res)=>{
  if(req.method==='GET'){
    if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-submit.css"><div id="output"></div><input id="unsent" value="Unrelated unsent work"><div class="composer-area"></div><script src="/ticket-submit.js"></script>');return;}
    const file=req.url.slice(1);
    if(!['ticket-submit.js','ticket-submit.css','theme.css'].includes(file)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/css');res.end(await readFile(new URL('../'+file,import.meta.url)));return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body);
  const reply=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(body.action==='options'){
    if(heldOptions)await heldOptions;
    reply({status:'finished',ticket_id:body.ticket_id,disposition_autofill:false,disposition_source_revision:'synthetic-v1',
      context:{stamp,ticket_status:'open',actor:{id:42},requester:{id:requester},schema,
        assignment:{available:false,current:{},groups:[],users:[]},
        email:{allowed:true,to:[],cc:[],followers:[]},sms:{allowed:false}},
      values:{'101':null,'102':null,'103':null},system_values:{status:'open',custom_status_id:600},saved_actions:[]});return;
  }
  if(body.action==='receipts'){reply({status:'finished',ticket_id:body.ticket_id,actions:[]});return;}
  if(body.action==='recommend_disposition'){
    if(failSuggestion){reply({status:'error',error_kind:'sign_in_required',message:'Synthetic sign-in required.'},400);return;}
    if(alwaysStale||body.stamp!==stamp){reply({status:'error',error_kind:'disposition_context_changed',message:'The ticket changed.'},400);return;}
    reply({status:'finished',ticket_id:body.ticket_id,form_id:10,stamp,fields:{'101':'agent','102':body.current_fields['102']||'resolved'},reason:'Synthetic supported branch.'});return;
  }
  reply({status:'error',message:'No mutations are permitted in this fixture.'},409);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  const count=action=>calls.filter(row=>row.action===action).length;
  const reset=async()=>{
    stamp='before-merge';requester=43;alwaysStale=false;failSuggestion=false;calls.length=0;
    await page.goto(origin);
    await page.evaluate(()=>{
      window.view={ticket:'5123456',renderedTicket:'5123456',route:'zendesk',version:1};
      window.controller=TicketSubmit.create({document,current:()=>window.view,request:async payload=>{
        const response=await fetch('/fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        const data=await response.json();if(!response.ok){const error=Error(data.message);error.errorKind=data.error_kind;throw error;}return data;
      }});
      for(const [index,text]of ['Synthetic unsent reply.','Synthetic unsent internal note.'].entries()){
        const card=document.createElement('section');card.className='copy-card';card.dataset.deliverable=index?'internal-note':'customer-reply';
        const pre=document.createElement('pre');pre.textContent=text;card.append(pre);document.querySelector('#output').append(card);
      }
    });
    await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details'&&!document.querySelector('[data-submit-load]').disabled);
    await page.locator('[data-ticket-disposition]').click();
  };
  const choose=async()=>{
    await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');
    await page.getByLabel('Agent disposition',{exact:true}).selectOption('clarify');
    await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
    await page.getByLabel('Ticket status',{exact:true}).selectOption('800');
  };
  const kept=async()=>{
    assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
    assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'clarify');
    assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'800');
    assert.deepEqual(await page.locator('.copy-card pre').allTextContents(),['Synthetic unsent reply.','Synthetic unsent internal note.']);
    assert.equal(await page.locator('#unsent').inputValue(),'Unrelated unsent work');
  };
  await reset();await choose();stamp='after-merge';
  await page.locator('[data-disposition-suggest]').click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]')?.textContent.includes('filled in below'));
  assert.equal(count('options'),2);assert.equal(count('recommend_disposition'),2);
  assert.equal(calls.filter(row=>row.action==='recommend_disposition').at(-1).stamp,'after-merge');
  assert.deepEqual(calls.filter(row=>row.action==='recommend_disposition').at(-1).current_fields,{'101':'agent','102':'clarify'});
  await kept();
  await page.screenshot({path:await artifactPath('disposition-stale-recovered.png'),fullPage:true});

  // A verified merge refreshes once without another Suggest click or model turn.
  await reset();await choose();stamp='after-merge';
  const receipt={state:'completed',approval_id:'b'.repeat(32),selection:{source_ticket_id:'5123457',target_ticket_id:'5123456'}};
  await page.evaluate(data=>{controller.mergeCompleted(data);controller.mergeCompleted(data);},receipt);
  await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details'&&!document.querySelector('[data-submit-load]').disabled);
  assert.equal(count('options'),2);assert.equal(count('recommend_disposition'),0);
  await kept();
  await page.evaluate(data=>controller.mergeCompleted(data),receipt);
  assert.equal(count('options'),2,'Duplicate receipts do not repeatedly reload controls');
  await page.evaluate(data=>controller.mergeCompleted({...data,approval_id:'c'.repeat(32),selection:{...data.selection,target_ticket_id:'5123458'}}),receipt);
  assert.equal(count('options'),2,'A different destination cannot refresh this ticket');

  await reset();alwaysStale=true;
  await page.locator('[data-disposition-suggest]').click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]')?.textContent.includes('could not be suggested'));
  assert.equal(count('options'),2);assert.equal(count('recommend_disposition'),2,'A second stale result stops instead of looping');

  await reset();await choose();stamp='changed';requester=99;
  await page.locator('[data-disposition-suggest]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('requester, form or signed-in operator changed'));
  assert.equal(count('recommend_disposition'),1,'Requester changes cannot inherit retry intent');await kept();

  await reset();failSuggestion=true;
  await page.locator('[data-disposition-suggest]').click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]')?.textContent.includes('sign-in required'));
  assert.equal(count('options'),1);assert.equal(count('recommend_disposition'),1,'Authentication is not a stale-context retry');

  await reset();stamp='changed';let release;heldOptions=new Promise(resolve=>release=resolve);
  await page.locator('[data-disposition-suggest]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.disabled);
  await page.evaluate(()=>{view.ticket='5123458';view.renderedTicket='5123458';view.version++;});
  const lateRefresh=page.waitForResponse(response=>response.url()===origin+'/fixture'&&response.request().postDataJSON().action==='options');
  heldOptions=null;release();await lateRefresh;
  assert.equal(count('recommend_disposition'),1,'A late refresh cannot suggest for a newly selected ticket');
  assert.equal(calls.some(row=>!['options','recommend_disposition','receipts'].includes(row.action)),false,'All checks are read-only');
  assert.deepEqual(errors,[]);
  console.log('PASS: stale suggestions refresh once; verified merges refresh once; manual selections, mode/status, drafts, caller identity and navigation guards survive; no writes or generation replay.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
