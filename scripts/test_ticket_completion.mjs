// Synthetic HTTP and local Chrome only: no customer reads, model calls or writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457','5123458','5123459'];
const states=new Map(ids.map(id=>[id,'open']));
states.set(ids[1],'pending');
states.set(ids[3],'solved');
const requests=[],errors=[];
let last,uncertain=false,delaySubmit=false,offline=false;
const runs=ids.map((ticketId,index)=>({id:`fixture-${index}`,ticketId,route:'zendesk',state:'finished',seenAt:1,
  createdAt:Date.now()-index,updatedAt:Date.now()-index,query:`Ticket #${ticketId}`,
  data:{status:'finished',route:'zendesk',ticket_id:ticketId,
    result:'```\nNo customer reply needed.\n```\n\n```\nSynthetic note only.\n```'}}));
const context=id=>({subject:'Synthetic ticket',ticket_status:states.get(id),actor:{name:'Test Agent'},
  email:{allowed:false,reason:'Synthetic channel'},schema:{form_name:'Fixture form',fields:[],conditions:[],
    statuses:[{id:700,agent_label:'Solved',status_category:'solved',active:true},{id:800,agent_label:'Pending',status_category:'pending',active:true}]}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):{};requests.push({path,body});let data={status:'finished'};
    if(path==='/api/chat-history')data={...data,runs,preferences:{},ticket_history:[]};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'fixture',ready:true}};
    else if(path==='/api/zendesk-status')data={...data,tickets:body.ticket_ids.map(ticket_id=>({ticket_id,
      status:states.get(ticket_id),label:states.get(ticket_id).replace(/^./,s=>s.toUpperCase()),available:!offline}))};
    else if(path==='/api/zendesk-submit'){
      if(body.action==='options')data={...data,ticket_id:body.ticket_id,context:context(body.ticket_id),values:{},system_values:{status:states.get(body.ticket_id)}};
      else if(body.action==='prepare')data=last={...data,state:'ready',ticket_id:body.ticket_id,approval_id:'synthetic-approval',
        context:context(body.ticket_id),selection:body.selection,mode:body.selection.mode,body:body.selection.body,
        plan:{status:body.selection.status,review_fields:[]},expires_at:Date.now()/1000+300,status_change_requested:true};
      else if(['submit','verify'].includes(body.action)){
        const approved=last;
        if(delaySubmit&&body.action==='submit')await new Promise(resolve=>setTimeout(resolve,350));
        states.set(body.ticket_id,approved.plan.status);
        data={...approved,state:uncertain&&body.action==='submit'?'unconfirmed':'confirmed'};
      }else data={...data,actions:last?[{...last,state:'confirmed'}]:[]};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js','conversation-view.js',
    'ticket-submit.js','ticket-submit.css','ticket-review.js','ticket-review.css','ticket-note-submit.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.handoffTransitions=0;
    if(document.startViewTransition){
      const start=document.startViewTransition.bind(document);
      document.startViewTransition=callback=>{++window.handoffTransitions;return start(callback);};
    }
  });
  const row=id=>page.locator('.conversation-open').filter({has:page.locator('.conversation-title',{hasText:`Ticket #${id}`})});
  const open=async id=>{await row(id).click();await page.waitForFunction(id=>activeTicket===id&&renderedTicket===id,id);await page.locator('.ticket-submit-panel').waitFor();};
  const refresh=()=>page.evaluate(()=>refreshTicketStatuses(true));
  const count=action=>requests.filter(r=>r.path==='/api/zendesk-submit'&&r.body.action===action).length;
  const prepare=async(status='700')=>{
    if(!await page.locator('#ticket-disposition').evaluate(el=>el.open))await page.locator('[data-ticket-disposition]').click();
    await page.getByRole('button',{name:/^(Load ticket options|Refresh details)$/}).click();
    await page.getByLabel('Ticket status',{exact:true}).selectOption(status);
    await page.getByLabel('What to submit',{exact:true}).selectOption('fields_only');
    await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await row(ids[3]).getByText('Solved',{exact:true}).waitFor();
  await page.evaluate(()=>{
    const handoff=ConversationNavigation.handoff.bind(ConversationNavigation);
    window.handoffs=[];
    ConversationNavigation.handoff=async options=>{
      const event={from:options.from,finished:false};window.handoffs.push(event);
      try{return await handoff(options);}finally{event.finished=true;}
    };
  });
  const settled=()=>page.waitForFunction(()=>window.handoffs.at(-1)?.finished);
  await open(ids[3]);await page.locator('.ticket-submit-completed').waitFor();
  assert.match(await page.locator('.ticket-submit-panel h3').textContent(),/Done/);
  assert.equal(await page.locator('[data-submit-load]').isVisible(),false);
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert.equal(count('submit'),0,'Opening a solved conversation never submits or auto-navigates');
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    if(process.env.COMPLETION_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:`${process.env.COMPLETION_SCREENSHOT}-${theme}.png`});
  }
  await page.getByRole('button',{name:'Next open ticket',exact:true}).click();
  await page.waitForFunction(()=>activeTicket==='5123456');
  await settled();
  // A confirmed solve skips the pending conversation and opens the next open one.
  await prepare();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('.conversation-switch-status').textContent.includes('Ticket #5123456 complete · Opening Ticket #5123458'));
  assert.equal(await page.evaluate(()=>activeTicket),ids[0],'Completion is acknowledged before the next ticket replaces it');
  if(process.env.COMPLETION_SCREENSHOT)await page.screenshot({path:`${process.env.COMPLETION_SCREENSHOT}-handoff.png`});
  await page.waitForFunction(()=>activeTicket==='5123458');
  await settled();
  assert.ok(await page.evaluate(()=>window.handoffTransitions)>=2,'Explicit and automatic next-ticket navigation use the short crossfade');
  assert.equal(await page.getAttribute('html','data-navigation'),'expanded','The wide sidebar stays visible throughout the handoff');
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'Viewing Ticket #5123458');
  assert.equal(count('submit'),1);await row(ids[0]).getByText('Solved',{exact:true}).waitFor();
  await open(ids[0]);await page.locator('.ticket-submit-completed').waitFor();
  // Reopen is based on live state, not an old solve receipt.
  states.set(ids[0],'open');await refresh();
  assert.equal(await page.locator('.ticket-submit-completed').count(),0);
  await page.locator('[data-ticket-disposition]').click();
  assert.equal(await page.locator('[data-submit-load]').isVisible(),true);
  await page.locator('.ticket-submit-more summary').click();await page.getByRole('button',{name:'Check saved submission',exact:true}).click();
  await page.getByText('Submission details',{exact:true}).waitFor();
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'An old solve receipt cannot complete a reopened ticket');
  await prepare('800');await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('No message was posted'));
  assert.equal(await page.evaluate(()=>activeTicket),ids[0],'Pending does not auto-advance');
  // A possibly successful write is not done until verification confirms it.
  states.set(ids[0],'open');await refresh();uncertain=true;
  await prepare();await page.locator('[data-submit-approve]').click();
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).waitFor();await refresh();
  assert.equal(await page.evaluate(()=>activeTicket),ids[0]);
  assert.equal(await page.locator('.ticket-submit-completed').count(),0,'A solved status cannot hide an uncertain submission');
  const attempts=count('submit');await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  await page.waitForFunction(()=>activeTicket==='5123458');assert.equal(count('submit'),attempts,'Verification never resends');
  uncertain=false;states.set(ids[0],'open');await refresh();await open(ids[0]);
  await prepare();delaySubmit=true;
  const delayedResponse=page.waitForResponse(r=>r.url().endsWith('/api/zendesk-submit')&&r.request().postDataJSON().action==='submit');
  await page.locator('[data-submit-approve]').click();
  await page.evaluate(()=>showRequest('fixture-1'));
  await delayedResponse;
  await refresh();assert.equal(await page.evaluate(()=>activeTicket),ids[1],'A late solve cannot steal a newer selection');
  delaySubmit=false;
  states.set(ids[0],'open');await refresh();await open(ids[0]);await prepare();
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('.conversation-switch-status').textContent.includes('complete · Opening'));
  await page.locator('#query').fill('Preserve this unsent follow-up');
  await settled();await refresh();
  assert.equal(await page.evaluate(()=>activeTicket),ids[0],'Typing during the handoff prevents automatic navigation');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent follow-up');
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'Viewing Ticket #5123456','Cancelled handoffs clear the pending cue');
  await page.locator('#query').fill('');
  // Manual selection during the acknowledgement cannot be overwritten later.
  await page.locator('[data-next-open]').click();
  await page.waitForFunction(()=>document.querySelector('.conversation-switch-status').textContent.includes('complete · Opening'));
  await open(ids[1]);await settled();
  assert.equal(await page.evaluate(()=>activeTicket),ids[1],'Manual navigation cancels the pending automatic destination');
  // Reduced motion and older browsers keep the acknowledgement without animation.
  await open(ids[0]);await page.emulateMedia({reducedMotion:'reduce'});
  const beforeReduced=await page.evaluate(()=>window.handoffTransitions);
  await page.locator('[data-next-open]').click();await page.waitForFunction(()=>activeTicket==='5123458');await settled();
  assert.equal(await page.evaluate(()=>window.handoffTransitions),beforeReduced,'Reduced motion skips the crossfade');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await open(ids[0]);await page.evaluate(()=>document.startViewTransition=undefined);
  await page.locator('[data-next-open]').click();await page.waitForFunction(()=>activeTicket==='5123458');await settled();
  assert.equal(await page.evaluate(()=>window.handoffTransitions),beforeReduced,'Fallback navigation works without View Transitions');
  // No other open ticket: keep the clear done state, with no duplicate write.
  states.set(ids[0],'pending');states.set(ids[2],'open');await refresh();await open(ids[2]);
  await prepare();await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('No other open tickets'));
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert.equal(await page.evaluate(()=>activeTicket),ids[2]);
  await page.reload();await row(ids[2]).getByText('Solved',{exact:true}).waitFor();await open(ids[2]);
  await page.locator('.ticket-submit-completed').waitFor();
  await page.setViewportSize({width:390,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.COMPLETION_SCREENSHOT)await page.locator('.ticket-submit-panel').screenshot({path:`${process.env.COMPLETION_SCREENSHOT}-mobile.png`});
  offline=true;await refresh();assert.equal(await page.locator('.ticket-submit-completed').count(),0,'Unavailable status must not claim done');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0);assert.deepEqual(errors,[]);
  console.log('PASS: confirmed-only next-open navigation, completion cue and crossfade, typing/manual-selection cancellation, reduced-motion and browser fallback, persisted done state, pending/uncertain/reopen/offline guards and mobile layout; synthetic actions only.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
