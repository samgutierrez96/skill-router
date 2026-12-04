// Isolated synthetic HTTP and a fresh headless browser. No live connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457'],calls=[],errors=[];
const pair=(reply='Synthetic original customer reply.')=>'```\n'+reply+'\n```\n\n```\nSynthetic original internal note.\n```';
const chats=ids.map(ticket_id=>({ticket_id,running:false,updated:1,context_version:'context-'+ticket_id,
  turns:[{role:'assistant',status:'finished',request_id:'draft-'+ticket_id,text:pair(),incoming_id:101}]}));
const binding=chat=>{const turn=chat.turns.at(-1);return {ticket_id:chat.ticket_id,request_id:turn.request_id,
  draft_version:createHash('sha256').update(String(turn.request_id)+'\0'+turn.text).digest('hex')};};
const snapshot=id=>{const chat=chats.find(item=>item.ticket_id===id);return {...structuredClone(chat),draft_binding:binding(chat)};};
const now=Date.now();
const runs=ids.map((ticketId,i)=>({id:'ticket-'+ticketId,route:'zendesk',ticketId,state:'finished',seenAt:1,
  createdAt:now-10000-i,updatedAt:now-10000-i,query:'Synthetic ticket request',
  data:{status:'finished',route:'zendesk',ticket_id:ticketId,result:pair(),ticket_chat:snapshot(ticketId)}}));
runs.push({id:'related-escalation',route:'xa-quick-slack',ticketId:null,state:'finished',seenAt:1,
  createdAt:now-5000,updatedAt:now-4000,query:'Escalate this.',
  data:{status:'finished',route:'xa-quick-slack',workflow_id:'retained-escalation',
    ticket_escalation:{ticket_id:ids[0],context_version:'synthetic-old-version'},
    result:'Synthetic escalation form prepared.\n\n```\nSynthetic OpsHub note.\n```',
    workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'}}}});
let draftCalls=0,exactCalls=0,holdTicketReads=false;
const heldTicketReads=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):{};calls.push({path,body});let data={status:'finished'};
    if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:ids.map(snapshot)});
    else if(path==='/api/ticket-chats') {
      if(holdTicketReads&&body.ticket_id)await new Promise(resolve=>heldTicketReads.push(resolve));
      Object.assign(data,{tickets:ids.map(snapshot),...(body.ticket_id?{ticket_chat:snapshot(body.ticket_id)}:{})});
    }
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true,
      ticket_escalation_request_boundary_v2:true,direct_ticket_draft_saves:true,ticket_thread_updates_v1:true});
    else if(path==='/api/zendesk-status')data.tickets=body.ticket_ids.map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
    else if(path==='/api/zendesk-review'&&body.action==='read')data.ticket={ticket_id:body.ticket_id,status:'open',
      checked_at:Date.now()/1000,requester_id:42,requester_name:'Alex Example',incoming_id:101,
      latest_customer_message:{id:101,author_id:42,body:'Synthetic customer question.'}};
    else if(path==='/api/zendesk-review')data.tickets=[];
    else if(path==='/api/zendesk-submit'&&['options','receipts','note_receipts'].includes(body.action))data.actions=[];
    else if(path==='/api/run'){
      assert.equal(body.workflow_route,'zendesk');assert.equal(body.ticket_id,ids[0]);
      assert.equal(body.workflow_id,undefined,'A draft update never resumes the action worker');
      assert.equal(body.ticket_escalation,undefined,'No repeated handoff');
      const chat=chats[0];let reply;
      if(body.ticket_workflow_context){
        draftCalls++;assert.equal(body.ticket_workflow_context.request_id,'related-escalation');
        assert.equal(body.ticket_workflow_context.updated_at,runs[2].updatedAt);
        assert.equal(body.chat_binding,undefined);reply='Synthetic drafted customer update after escalation.';
      }else{
        exactCalls++;assert.deepEqual(body.ticket_draft_binding,binding(chat));
        assert.equal(body.query,'Set the customer reply to exactly: "Exact operator-provided wording."');
        reply='Exact operator-provided wording.';
      }
      const text=pair(reply);chat.turns.push({role:'assistant',status:'finished',request_id:body.request_id,
        text,draft_edit:true,draft_edit_draft:true,incoming_id:101});
      chat.updated=Date.now()/1000;chat.context_version=body.request_id;
      Object.assign(data,{route:'zendesk',ticket_id:ids[0],result:text,draft_edit:true,draft_edit_draft:true,
        ticket_chat:snapshot(ids[0]),...(body.ticket_workflow_context?{}:{execution_mode:'local-draft-edit',model_calls:0})});
    }else if(/correction|send|post|stop/.test(path))errors.push('Unexpected workflow/source mutation: '+path);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().size===3);
  assert.equal(await page.locator('.conversation-row').count(),2,'Related escalation is inside its ticket, not a second queue entry');
  await page.locator('[data-conversation-key="ticket:5123456"] .conversation-open').click();
  const nav=page.locator('#ticket-workflow-tabs'),next=page.locator('#ticket-email-next');
  await next.getByRole('button',{name:'Draft email update',exact:true}).waitFor();
  assert.equal(await nav.getByRole('button',{name:/Draft/}).count(),0,'Navigation contains tabs, not the next-step action');
  assert.match(await next.textContent(),/Sending is not confirmed.*Review before sending.*Nothing is sent automatically/s,
    'A note receipt alone never claims the escalation was sent');
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #5123456');
  assert.equal(await nav.getByRole('button',{name:'Escalation',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).data.workflow_id),'retained-escalation');
  await page.locator('#query').fill('Unsent escalation detail.');
  await nav.getByRole('button',{name:'Zendesk reply',exact:true}).click();
  await page.locator('#ticket-history > summary').click();
  assert.match(await page.locator('#ticket-turns').textContent(),/Synthetic escalation form prepared/,'The ticket transcript includes related workflow outcomes');
  await page.locator('#query').fill('Unsent Zendesk follow-up.');
  await nav.getByRole('button',{name:'Escalation',exact:true}).click();
  assert.equal(await page.locator('#query').inputValue(),'Unsent escalation detail.');
  assert.equal(calls.some(c=>c.path==='/api/run'),false,'Opening and switching workflows never acts');
  await page.evaluate(()=>{ticketThreadUpdatesAvailable=false;renderRequestActivity();});
  assert.equal(await next.getByRole('button',{name:'Draft email update',exact:true}).isDisabled(),true,'Old services cannot silently ignore the new draft-only envelope');
  await page.evaluate(()=>{ticketThreadUpdatesAvailable=true;renderRequestActivity();});
  await page.evaluate(()=>{
    const selected=[...requestRuns().values()].find(isCurrentRun);
    selected.data.workflow.slack_url='https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
    renderRequestActivity();
  });
  assert.match(await next.textContent(),/Next: update the customer.*ticket #5123456/s);
  for(const width of [1440,390])for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height:800});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await next.evaluate(el=>el.scrollWidth>el.clientWidth),false,'Next step fits the available width');
    assert(await next.getByRole('button',{name:'Draft email update',exact:true}).evaluate(el=>{
      const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;
    }),'Next step stays reachable without scrolling the output');
    if(process.env.EMAIL_HANDOFF_SCREENSHOT)await page.screenshot({path:`${process.env.EMAIL_HANDOFF_SCREENSHOT}-${width}-${theme}.png`});
  }
  holdTicketReads=true;
  const readsBefore=calls.filter(call=>call.path==='/api/ticket-chats'&&call.body.ticket_id).length;
  await next.getByRole('button',{name:'Draft email update',exact:true}).click();
  await page.waitForFunction(()=>draftTicketWorkflowUpdate.pending===true);
  await page.evaluate(()=>draftTicketWorkflowUpdate([...requestRuns().values()].find(isCurrentRun),'5123456'));
  assert.equal(calls.filter(call=>call.path==='/api/ticket-chats'&&call.body.ticket_id).length,readsBefore+1,
    'Duplicate clicks are blocked during the read before the generation lock exists');
  holdTicketReads=false;for(const resolve of heldTicketReads.splice(0))resolve();
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output').textContent.includes('Synthetic drafted customer update'));
  assert.equal(draftCalls,1);assert.equal(exactCalls,0);
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #5123456');
  assert.equal(await page.locator('#query').inputValue(),'Unsent Zendesk follow-up.','The root composer is preserved, not replaced by the escalation composer');
  await nav.getByRole('button',{name:'Escalation',exact:true}).click();
  assert.equal(await page.locator('#query').inputValue(),'Unsent escalation detail.');
  await nav.getByRole('button',{name:'Zendesk reply',exact:true}).click();
  await page.locator('#query').fill('Set the customer reply to exactly: "Exact operator-provided wording."');
  await page.evaluate(()=>ticketThreadUpdatesAvailable=false);
  await page.locator('#submit').click();
  assert.equal(exactCalls,0,'An old service never receives an unsupported exact edit');
  assert.match(await page.locator('#query').inputValue(),/Exact operator-provided wording/);
  await page.evaluate(()=>ticketThreadUpdatesAvailable=true);
  await page.locator('#submit').click();
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output').textContent.includes('Exact operator-provided wording.'));
  assert.equal(exactCalls,1);assert.equal(draftCalls,1);
  const timing=await page.evaluate(()=>{
    showRunDetails({execution_mode:'local-draft-edit',timing:{total_ms:3},runtime_details:{model:'not-used'}});
    return runBreakdown.textContent;
  });
  assert.match(timing,/Exact draft edit saved locally.*No model call/);
  assert.doesNotMatch(timing,/not-used|Codex run/);
  assert.equal(await page.locator('.conversation-row').count(),2);
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await nav.isVisible(),true);
    assert.equal(await nav.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    if(process.env.TICKET_THREAD_SCREENSHOT)await page.screenshot({path:`${process.env.TICKET_THREAD_SCREENSHOT}-${width}-${theme}.png`});
  }
  await page.reload();await page.waitForFunction(()=>requestRuns().size>=3);
  assert.equal(await page.locator('.conversation-row').count(),2,'Grouping is restored from explicit durable handoff evidence');
  assert.equal(calls.filter(c=>c.path==='/api/run').length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS: one ticket thread, independent retained escalation, unified history, draft-only return, exact edit bindings, separate unsent composers, reload and responsive themes; synthetic operations only.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
