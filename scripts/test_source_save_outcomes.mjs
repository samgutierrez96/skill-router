// Synthetic saved/native responses only. No source writes, models or customer actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url), ticket='5123456';
const drafts='```\nExisting synthetic reply.\n```\n\n```\nExisting synthetic note.\n```';
const claim='Saved locally in the synthetic owning source. Validation passed.';
const blocked={status:'blocked',source_verified:false,paths:['/synthetic/owner/SKILL.md'],
  message:'Source changes were observed, but their reusable save could not be verified.'};
const chat={ticket_id:ticket,has_session:true,running:false,updated:1,turns:[
  {role:'assistant',status:'finished',text:drafts},
  {role:'user',text:'Make sure htsi is saved where it belongs.'},
  {role:'assistant',status:'finished',text:claim,correction_save:blocked,at:Date.now()/1000-10},
]};
let actions=0;const reviews=[], requests=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    const data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:reviews,preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],...(payload.ticket_id?{ticket_chat:chat}:{})});
    if(['/api/run','/api/apply-correction','/api/zendesk-submit'].includes(path))actions++;
    if(path==='/api/run') {
      requests.push(payload);
      Object.assign(data,{route:'zendesk',ticket_id:ticket,draft_edit:true,draft_edit_draft:true,
        result:'```\nRecovered synthetic reply.\n```\n\n```\nRecovered synthetic note.\n```'});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css'].includes(file)){
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>nativeProjectAvailable);
  for(let reopen=0;reopen<2;reopen++){
    if(reopen){await page.reload();await page.waitForFunction(()=>nativeProjectAvailable);}
    await page.evaluate(ticket=>openTicket(ticket),ticket);
    await page.locator('[data-source-review-response]').waitFor();
    assert.equal(await page.locator('#output .copy-card').count(),2);
    assert.match(await page.locator('#output .history-notice').innerText(),/Future-use save blocked/);
    assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
    assert.equal((await page.locator('#output').innerText()).includes(blocked.message),false,'Technical save diagnostics stay in correction details, not a second banner');
    assert.equal(await page.locator('[data-source-review-response]').evaluate(node=>node.open),false);
    assert.equal(await page.locator('#output').getByText(claim,{exact:true}).isVisible(),false);
    assert.equal(await page.locator('[data-incomplete-answer]').count(),0);
    assert.doesNotMatch(await page.locator('#output').innerText(),/Request incomplete|draft update incomplete|Saved locally in/);
  }
  await page.screenshot({path:'/tmp/skill-router-source-save-ui.png'});
  reviews.push({id:'new-review',ticketId:ticket,route:'zendesk',query:'Save the synthetic correction.',
    state:'finished',createdAt:Date.now(),updatedAt:Date.now(),data:{status:'finished',route:'zendesk',ticket_id:ticket,
      response_kind:'maintenance',result:'Exact coverage verified.',ticket_chat:chat,
      correction_save:{status:'already_covered',evidence_verified:true}}});
  await page.reload();await page.waitForFunction(()=>requestRuns().has('new-review'));
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  assert.match(await page.locator('#output .history-notice').innerText(),/Existing guidance verified/,
    'A newer source review must supersede an older native blocker on direct reopen');
  assert.equal(await page.locator('#output .copy-card').count(),2);
  const base={status:'finished',route:'zendesk',ticket_id:ticket,result:claim,ticket_chat:chat};
  await page.evaluate(data=>displayRunResult(data),{...base,correction_save:{status:'saved',source_verified:false}});
  assert.match(await page.locator('#output .history-notice').innerText(),/save unconfirmed/);
  await page.evaluate(data=>displayRunResult(data),{...base,correction_save:{status:'already_covered',evidence_verified:true}});
  assert.match(await page.locator('#output .history-notice').innerText(),/Existing guidance verified/);
  assert.doesNotMatch(await page.locator('#output .history-notice').innerText(),/Saved locally/);
  assert.match(await page.locator('#output .history-notice').innerText(),/drafts below have not been revised/,
    'A verified source-only save must explicitly distinguish unchanged drafts');
  await page.screenshot({path:'/tmp/skill-router-source-only-outcome.png'});
  const corrected='```\nCorrected synthetic reply.\n```\n\n```\nCorrected synthetic note.\n```';
  await page.evaluate(data=>displayRunResult(data),{...base,result:corrected,
    response_kind:'maintenance',correction_save:blocked});
  assert.match(await page.locator('#output .copy-card pre').first().innerText(),/Corrected synthetic reply/,
    'A native draft pair cannot be discarded because its independent source save was blocked');
  assert.match(await page.locator('.draft-update-status').innerText(),/Updated drafts, not sent/);
  assert.doesNotMatch(await page.locator('#output').innerText(),/drafts below have not been revised/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
  await page.evaluate(data=>displayRunResult(data),{...base,result:corrected,source_save_draft:true,
    reply_check_draft:true,correction_save:{status:'pending',message:'Synthetic save review pending.'}});
  assert.match(await page.locator('.draft-update-status').innerText(),/Future-use save pending/);
  assert.doesNotMatch(await page.locator('.draft-update-status').innerText(),/not saved/);
  await page.evaluate(data=>displayRunResult(data),{...base,result:corrected,source_save_draft:true,
    reply_check_draft:true,correction_save:blocked});
  assert.match(await page.locator('#output .copy-card pre').first().innerText(),/Corrected synthetic reply/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
  assert.equal(await page.locator('[data-source-review-response]').count(),0,'Never hide corrected drafts behind a source-only disclosure');
  await page.evaluate(data=>displayRunResult(data),{...base,status:'error',source_save_draft:true,
    correction_save:{status:'unverified',source_verified:false,message:'Synthetic save unconfirmed.'}});
  assert.doesNotMatch(await page.locator('#output .history-notice').innerText(),/Correction verified|Source verified/);
  assert.match(await page.locator('#output .history-notice').innerText(),/save not verified/);
  await page.evaluate(data=>displayRunResult(data),{...base,status:'contract_error',reply_check:true,
    message:'Synthetic draft generation did not finish.'});
  assert.match(await page.locator('#output').innerText(),/Reply check could not finish/);
  assert.equal(await page.getByRole('button',{name:'Revise reply & internal note',exact:true}).count(),1);
  assert.equal(actions,0,'Opening/reopening outcomes never submits, saves or sends');
  // A legacy save-only result offers an explicit draft-only recovery, retaining
  // the request bound to this result instead of later composer/display text.
  const correction='What you would say here is: "Use the dashboard." Save where it belongs.';
  await page.evaluate(({data,correction})=>{
    submittedText.textContent=correction;
    displayRunResult({...data,response_kind:'maintenance',correction_save:{status:'already_covered',evidence_verified:true}});
  },{data:base,correction});
  const revise=page.getByRole('button',{name:'Revise reply & internal note',exact:true});
  assert.equal(await revise.count(),1);
  assert.equal(actions,0,'Showing the recovery option cannot start work');
  await page.evaluate(()=>{submittedText.textContent='Unrelated later displayed request.';});
  await revise.evaluate(node=>{node.click();node.click();});
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output').textContent.includes('Recovered synthetic reply.'));
  assert.equal(requests.length,1,'Double clicks cannot duplicate recovery');
  assert.equal(requests[0].ticket_id,ticket);
  assert.ok(requests[0].query.includes(JSON.stringify(correction)));
  assert.match(requests[0].query,/Do not save or change instructions/);
  assert.match(requests[0].query,/do not send, post, update records/);
  assert.equal(actions,1,'Recovery updates drafts, never applies or resubmits the source save');
  reviews.splice(0,reviews.length,
    {id:'blocked-save',ticketId:ticket,route:'zendesk',state:'finished',createdAt:10,updatedAt:10,
      data:{status:'finished',correction_save:blocked}},
    {id:'later-edit',ticketId:ticket,route:'zendesk',state:'finished',createdAt:20,updatedAt:20,
      data:{status:'finished',draft_edit:true,draft_edit_draft:true,result:corrected}});
  chat.turns=[{role:'assistant',status:'finished',text:corrected,draft_edit:true,draft_edit_draft:true,at:1}];
  await page.reload();await page.waitForFunction(()=>requestRuns().has('later-edit'));
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/,
    'Reopening a later draft edit must retain the earlier unresolved save');
  assert.match(await page.locator('#output .copy-card pre').first().innerText(),/Corrected synthetic reply/);
  await page.evaluate(data=>displayRunResult(data),{...base,result:corrected,draft_edit:true,draft_edit_draft:true});
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/,
    'A live draft-only revision also retains its separate source-save blocker');
  assert.equal(actions,1,'Restoring the unresolved save cannot retry it or send anything');
  reviews.push({id:'stale-session',ticketId:ticket,route:'zendesk',state:'finished',createdAt:30,updatedAt:30,
    query:'Save the reusable lesson only.',data:{status:'needs_input',route:'zendesk',ticket_id:ticket,
      needs_clean_session:true,message:'Synthetic older action session.'}});
  await page.reload();await page.waitForFunction(()=>requestRuns().has('stale-session'));
  await page.locator('.conversation-open').filter({hasText:`Ticket #${ticket}`}).click();
  assert.match(await page.locator('#output .copy-card pre').first().innerText(),/Corrected synthetic reply/,
    'The normal sidebar path restores the latest draft instead of replaying the newest stale-session response');
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(actions,1,'Sidebar recovery is read-only');
  assert.deepEqual(await page.evaluate(()=>{
    const snapshot={messages:[{source:'zendesk',id:'123',body:'Synthetic guest access restriction.'}]};
    const prior={role:'assistant',status:'finished',text:'```\nOriginal reply\n```\n```\nOriginal note\n```',incoming_id:123,conversation_snapshot:snapshot};
    const revised={...prior,incoming_id:null,conversation_snapshot:JSON.parse(JSON.stringify(snapshot))};
    const chat={turns:[prior,revised]};
    const recovered=savedTicketDraftIncomingId(chat);
    revised.message_link_unverified=true;
    const refused=savedTicketDraftIncomingId(chat);
    delete revised.message_link_unverified;
    revised.conversation_snapshot.messages[0].body='A different message.';
    return [recovered,refused,savedTicketDraftIncomingId(chat),savedTicketDraftIncomingId(null)];
  }),[123,null,null,null],'Legacy matching cannot override a failed thread check');
  assert.deepEqual(errors,[]);
  console.log('PASS: receipt-backed save outcomes override unsupported native prose; originals collapse; saved history is read-only; corrected drafts and genuine draft failures remain distinct.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
