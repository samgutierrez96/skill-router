// Real page + synthetic loopback server; never attaches to working Chrome.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],ticket='5123456';
const pair=text=>'```\n'+text+'\n```\n\n```\nSynthetic report status.\n```';
const chat={ticket_id:ticket,running:false,context_version:'version-0',has_session:true,
  turns:[{role:'assistant',status:'finished',request_id:'initial',text:pair('Original reply.')} ]};
const history=[{id:'initial',route:'zendesk',ticketId:ticket,state:'finished',createdAt:1,updatedAt:1,
  query:'Synthetic original question',data:{status:'finished',route:'zendesk',ticket_id:ticket,result:chat.turns[0].text}}];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')) {
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):{};calls.push({path,body});
  let data={status:'finished',actions:[],tickets:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs:history,preferences:{},ticket_history:[chat]});
  else if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],ticket_chat:structuredClone(chat)});
  else if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true,
    ticket_thread_updates_v1:true,ticket_incident_actions_v1:true});
  else if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',ready:true};
  else if(path==='/api/zendesk-status')data.tickets=(body.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',available:true,ownership:'yours'}));
  else if(path==='/api/run') {
    assert.equal(body.ticket_id,ticket);
    assert.equal(body.workflow_route,'zendesk');
    assert.equal(body.ticket_action_context_version,chat.context_version);
    assert.equal(body.notes_chat_context,undefined);
    assert.equal(body.task_workflow_id,undefined);
    assert.equal(body.ticket_escalation,undefined);
    assert.ok(body.chat_binding,'Original saved conversation remains bound');
    const index=calls.filter(row=>row.path==='/api/run').length;
    const text=pair(index===1?'Thank you. The report was filed.':'Thank you. The existing report is retained.');
    const now=Date.now();chat.context_version='version-'+index;
    chat.turns.push({role:'user',text:body.query,request_id:body.request_id},
      {role:'assistant',status:'finished',text,request_id:body.request_id});
    Object.assign(data,{route:'zendesk',ticket_id:ticket,result:text,ticket_chat:structuredClone(chat),
      ticket_action:{kind:index===1?'incident_report':'opshub_note',state:'review',
        message:index===1?'Report creation receipt recorded. No OpsHub note requested. Reply is a draft.'
          :'Existing report retained. OpsHub note receipt recorded. Reply is a draft.'}});
    history.push({id:body.request_id,route:'zendesk',ticketId:ticket,state:'finished',createdAt:now,updatedAt:now,
      query:body.query,data:{...data,ticket_chat:undefined}});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().size===1);
  await page.evaluate(()=>showRequest('initial'));
  for(const [index,query] of ['file a home incident report on this','I filed an incident report. post it'].entries()) {
    await page.locator('#query').fill(query);
    await page.locator('#query').press('Enter');
    await page.waitForFunction(index=>!runInFlight&&[...requestRuns().values()].filter(row=>row.data?.ticket_action).length===index+1,index);
    assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #'+ticket);
    assert.equal(await page.locator('#output .copy-card').count(),2);
    assert.match(await page.locator('[data-ticket-action-outcome]').innerText(),/receipt recorded/);
    assert.doesNotMatch(await page.locator('#output').innerText(),/cannot start another caller/);
  }
  assert.equal(calls.filter(row=>row.path==='/api/run').length,2,'One request per operator action; drafting needs no extra prompt');
  assert.deepEqual(errors,[]);
  console.log('PASS: real UI keeps incident filing, already-filed note posting and both drafts in the original saved ticket; two explicit actions, no extra run or caller switch.');
} finally {
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
