// Isolated synthetic HTTP + fresh headless browser; no working app/connectors.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457'],calls=[],errors=[],history=[];
const pair=reply=>'```\n'+reply+'\n```\n\n```\nSynthetic internal note. Answer pending; keep open for follow-up.\n```';
const chats=ids.map(ticket_id=>({ticket_id,running:false,context_version:'original-'+ticket_id,
  turns:[{role:'assistant',status:'finished',request_id:'initial-'+ticket_id,text:pair('Original reply '+ticket_id),incoming_id:101}]}));
ids.forEach((ticketId,index)=>history.push({id:'initial-'+ticketId,route:'zendesk',ticketId,state:'finished',
  createdAt:Date.now()-10000+index,updatedAt:Date.now()-10000+index,seenAt:1,query:'Synthetic original question',
  data:{status:'finished',route:'zendesk',ticket_id:ticketId,result:chats[index].turns[0].text}}));
let release,sequence=0,blocked=false,question=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')) {
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):{};calls.push({path,body});let data={status:'finished',actions:[],tickets:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs:history,preferences:{},ticket_history:chats});
  else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===body.ticket_id)});
  else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic-notes',ready:true};
  else if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true,
    ticket_escalation_request_boundary_v2:true,ticket_thread_updates_v1:true,ticket_escalation_reply_drafts_v1:true});
  else if(path==='/api/escalation-destinations')Object.assign(data,{source_verified:true,destinations:['#synthetic-team']});
  else if(path==='/api/zendesk-status')data.tickets=body.ticket_ids.map(ticket_id=>({ticket_id,status:'open',label:'Open',available:true,ownership:'yours'}));
  else if(path==='/api/zendesk-review'&&body.action==='read')data.ticket={ticket_id:body.ticket_id,status:'open',
    requester_id:42,incoming_id:101,checked_at:Date.now()/1000,latest_customer_message:{id:101,author_id:42,body:'Synthetic unanswered customer question.'}};
  else if(path==='/api/run') {
    assert.equal(body.workflow_route,'xa-quick-slack','Customer drafting is part of the confirmed completion, not a second browser prompt');
    assert.equal(body.escalation_mode,'send_and_post');
    assert.equal(body.ticket_escalation.ticket_id,ids[0]);
    const current=++sequence,workflow_id='flow-'+current,identity='auto-reply-'+current;
    const pendingQuestion=question,fail=blocked;
    await new Promise(resolve=>{release=resolve;});release=null;
    const now=Date.now(),chat=chats[0],text=pair('Thank you for your question. Your request has been escalated. Draft '+current+'.');
    const reply={status:fail?'blocked':'finished',route:'zendesk',ticket_id:ids[0],request_id:identity,
      automatic_escalation_reply:{workflow_id,request_id:body.request_id},history_updated_at:now+1,timing:{total_ms:10},
      ...(fail?{message:'The original ticket context changed. Automatic customer drafting is paused; nothing was sent.'}
        :{result:text,draft_edit:true,draft_edit_draft:true})};
    if(!fail){chat.turns.push({role:'assistant',status:'finished',request_id:identity,text,draft_edit:true,draft_edit_draft:true,incoming_id:101});
      chat.context_version=identity;reply.ticket_chat=structuredClone(chat);}
    Object.assign(data,{route:'xa-quick-slack',workflow_id,ticket_escalation:body.ticket_escalation,
      result:'```\nSynthetic OpsHub note.\n```',history_updated_at:now,
      workflow:{stage:'complete',slack_url:'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456',
        ...(pendingQuestion?{question:'Please provide the missing synthetic note detail.'}:{})},
      ...(pendingQuestion?{needs_input:true,input_question:'Please provide the missing synthetic note detail.'}:{}),
      customer_reply_draft:reply});
    const saved={...data};delete saved.customer_reply_draft;
    history.push({id:body.request_id,route:'xa-quick-slack',ticketEscalation:body.ticket_escalation,state:'finished',
      createdAt:now,updatedAt:now,query:body.query,data:saved});
    const savedReply={...reply};delete savedReply.ticket_chat;
    history.push({id:identity,route:'zendesk',ticketId:ids[0],state:fail?'error':'finished',
      createdAt:now+1,updatedAt:now+1,query:'Synthetic draft-only handoff',data:savedReply});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().size===2);
  async function start() {
    await page.evaluate(()=>showRequest('initial-5123456'));
    await page.locator('#ticket-escalate').click();
    const dialog=page.locator('#escalation-destination');
    await dialog.getByLabel('Action',{exact:true}).selectOption('send_and_post');
    await dialog.getByRole('button',{name:'Send escalation + post note',exact:true}).click();
    await page.waitForFunction(()=>runInFlight);
    while(!release)await new Promise(resolve=>setTimeout(resolve,10));
  }
  await start();release();
  await page.waitForFunction(()=>!runInFlight&&[...requestRuns().values()].find(isCurrentRun)?.id==='auto-reply-1');
  assert.match(await page.locator('#output').textContent(),/Thank you for your question.*Draft 1/s);
  assert.match(await page.locator('#output').textContent(),/Customer reply updated after escalation/);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'No manual Draft email update click or extra browser request');
  await page.evaluate(()=>showRequest([...requestRuns().values()].find(run=>run.data?.workflow_id==='flow-1').id));
  await page.locator('#ticket-email-next').getByRole('button',{name:'Review customer reply',exact:true}).click();
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'Review opens the prepared draft, never redrafts');
  const initialSize=await page.evaluate(()=>requestRuns().size);
  await page.evaluate(()=>{
    const parent=[...requestRuns().values()].find(run=>run.data?.workflow_id==='flow-1');
    acceptEscalationReplyDraft(parent,{workflow_id:'flow-1',customer_reply_draft:{route:'zendesk',ticket_id:'5123457',request_id:'wrong-target',
      automatic_escalation_reply:{workflow_id:'flow-1',request_id:parent.id}}});
  });
  assert.equal(await page.evaluate(()=>requestRuns().size),initialSize,'A mismatched target is rejected');
  await start();
  await page.evaluate(()=>showRequest('initial-5123457'));
  await page.locator('#query').fill('Unsent text for the unrelated ticket.');
  release();await page.waitForFunction(()=>requestRuns().has('auto-reply-2'));
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #5123457');
  assert.equal(await page.locator('#query').inputValue(),'Unsent text for the unrelated ticket.');
  assert.match(await page.locator('#output').textContent(),/Original reply 5123457/);
  assert.doesNotMatch(await page.locator('#output').textContent(),/Draft 2/);
  // A pending escalation question remains selected; its customer draft still exists.
  question=true;await start();release();
  await page.waitForFunction(()=>!runInFlight&&requestRuns().has('auto-reply-3'));
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).data.workflow_id),'flow-3');
  assert.match(await page.locator('#workflow-panel').textContent(),/missing synthetic note detail/);
  question=false;blocked=true;await start();release();
  await page.waitForFunction(()=>!runInFlight&&requestRuns().has('auto-reply-4'));
  assert.match(await page.locator('#output').textContent(),/original ticket context changed|Automatic customer drafting is paused/i);
  const count=calls.filter(call=>call.path==='/api/run').length;
  await page.reload();await page.waitForFunction(()=>requestRuns().has('auto-reply-4'));
  assert.equal(calls.filter(call=>call.path==='/api/run').length,count,'Reload/history never replays drafting or the escalation');
  blocked=false;await start();
  await page.evaluate(()=>showRequest('initial-5123456'));
  const replyCard=page.locator('.copy-card[data-deliverable="customer-reply"]');
  await replyCard.locator('[data-edit-draft]').click();
  const editor=replyCard.locator('textarea');
  await editor.fill('Preserve this unsaved customer-reply edit.');
  release();await page.waitForFunction(()=>requestRuns().has('auto-reply-5'));
  assert.equal(await editor.isVisible(),true);
  assert.equal(await editor.inputValue(),'Preserve this unsaved customer-reply edit.');
  assert.notEqual(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun)?.id),'auto-reply-5');
  assert.equal(calls.some(call=>/send|post|stop|correction/.test(call.path)),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: automatic completion draft, original-ticket binding, review without redrafting, no extra prompt/send, background and unsaved-editor isolation, independent questions, visible blockers and reload without replay.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
