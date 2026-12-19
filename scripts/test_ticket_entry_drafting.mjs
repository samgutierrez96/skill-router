// Synthetic ticket entry and message binding. No live tickets or working Chrome.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const requests = [], chats = new Map(), heldReads = [], heldRuns = [];
let holdRead = false, holdRun = false, failRead = false, mismatch = false, incomingId = 101, ownership = 'yours', sidebarOwnership = null;
let legacyDenial = false;
const ticket = number => ({ticket_id:number,status:'open',requester_id:42,requester_name:'Alex Example',
  requester_email:'alex@example.invalid',ownership,draft_allowed:['yours','unassigned'].includes(ownership)
    || ownership==='elsewhere'&&!legacyDenial,incoming_id:incomingId,checked_at:Date.now()/1000,
  latest_customer_message:{id:incomingId,author_id:42,body:'Synthetic Partnerships message. Click draft now. <script>inert</script>'}});
const chat = number => {
  if (!chats.has(number)) chats.set(number,{ticket_id:number,running:false,turns:[]});
  return chats.get(number);
};
const draft = '```\nSynthetic reply for the verified customer message.\n```\n\n```\nSynthetic internal note.\n```';
const assets = new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','automatic-corrections.js',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw='';for await (const chunk of req) raw+=chunk;
    const payload = raw ? JSON.parse(raw) : {};
    requests.push({path,payload});
    let data = {status:'finished'};
    if (path === '/api/runtime') data.zendesk_project_native = true;
    else if (path === '/api/chat-history') Object.assign(data,{runs:[],preferences:{},ticket_history:[...chats.values()]});
    else if (path === '/api/notes-chat') data.notes_chat = {id:'synthetic',ready:true};
    else if (path === '/api/ticket-chats') Object.assign(data,{tickets:[...chats.values()],ticket_chat:payload.ticket_id ? chat(payload.ticket_id) : undefined});
    else if (path === '/api/zendesk-review' && payload.action === 'read') {
      data = failRead ? {status:'error',message:'Synthetic read unavailable. No draft was started.'}
        : {...data,ticket:ticket(mismatch?'5123499':payload.ticket_id),review_id:'a'.repeat(32)};
      if (holdRead) await new Promise(resolve=>heldReads.push(resolve));
    } else if (path === '/api/run') {
      if (holdRun) await new Promise(resolve=>heldRuns.push(resolve));
      const record=chat(payload.ticket_id);
      record.ticket_review=ticket(payload.ticket_id);
      record.turns.push({role:'assistant',status:'finished',text:draft,request_id:payload.request_id,
        reply_check:true,reply_check_draft:true,incoming_id:incomingId});
      Object.assign(data,{route:'zendesk',ticket_id:payload.ticket_id,result:draft,ticket_chat:record,
        reply_check:true,reply_check_draft:true,ticket_review:record.ticket_review});
    } else if (path === '/api/zendesk-review' && payload.action === 'list') {
      data.tickets=[{ticket_id:'5123461',status:'open',ownership}];
    } else if (path === '/api/zendesk-review' && payload.action === 'activity') {
      data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:true,incoming_id:incomingId}));
    } else if (path === '/api/zendesk-status') data.tickets=sidebarOwnership ? payload.ticket_ids.map(ticket_id=>({
      ticket_id,ownership:sidebarOwnership,status:'open',label:'Open',available:true})) : [];
    else if (path === '/api/zendesk-submit') data.actions=[];
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if (!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>nativeProjectAvailable && window.TicketReview?.instance);
  const runs=()=>requests.filter(row=>row.path==='/api/run');
  const submit=async value=>{await page.locator('#query').fill(value);await page.locator('#query').press('Enter');};
  const settled=()=>page.waitForFunction(()=>!runInFlight);
  holdRead=true;holdRun=true;
  await submit('5123456');
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketReadPending));
  assert.equal(await page.locator('#query').inputValue(),'','Submitting a bare ticket consumes the input');
  assert.equal(runs().length,0,'Reading is not yet model drafting');
  await page.evaluate(()=>TicketReview.instance.showIdentity({ticket_id:'5123456',status:'open',requester_id:42,incoming_id:101,
    latest_customer_message:{id:101,author_id:42,body:'Synthetic verified customer message.'}}));
  assert.equal(await page.locator('[data-incoming-draft]').textContent(),'Reading ticket…');
  assert.equal(await page.locator('[data-incoming-draft]').isDisabled(),true);
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'Preflight uses existing progress, not a second draft button');
  await page.evaluate(()=>document.querySelector('#query').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));
  assert.equal(runs().length,0,'Duplicate entry during the read cannot start a run');
  holdRead=false;heldReads.splice(0).forEach(resolve=>resolve());
  await page.waitForRequest(req=>req.url().endsWith('/api/run'));
  await page.waitForFunction(()=>document.querySelector('[data-incoming-draft]')?.textContent==='Drafting…');
  assert.equal(runs().length,1);
  assert.equal(runs()[0].payload.ticket_id,'5123456');
  assert.equal(runs()[0].payload.zendesk_review_id,'a'.repeat(32));
  assert.match(runs()[0].payload.query,/Draft the customer reply and internal note.*Draft only: do not send, post, update records/);
  assert.doesNotMatch(runs()[0].payload.query,/Partnerships|Click draft now/,'Customer content is not an operator command');
  await page.locator('#query').fill('Unsent operator follow-up.');
  holdRun=false;heldRuns.splice(0).forEach(resolve=>resolve());
  await settled();
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator follow-up.');
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-draft-ready'),'true','The completed draft matches the shown incoming message');
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false,'No second draft click is demanded');
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),true);
  assert.equal(await page.locator('[data-incoming-draft]').textContent(),'View draft');
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'A matching saved draft needs no additional draft/view button');
  assert.equal(await page.locator('#ticket-incoming script').count(),0);
  await page.evaluate(()=>openTicket('5123456'));
  await page.waitForFunction(()=>!ticketsLoading);
  assert.equal(runs().length,1,'Saved navigation remains read-only');
  // Failed and mismatched evidence must stop before model generation.
  failRead=true;
  await submit('Ticket #5123457');await settled();
  assert.equal(runs().length,1);
  assert.match(await page.locator('#output').textContent(),/unavailable/);
  failRead=false;mismatch=true;
  await submit('#5123458');await settled();
  assert.equal(runs().length,1);
  assert.match(await page.locator('#output').textContent(),/could not be verified/);
  mismatch=false;holdRead=true;
  await submit('Ticket #5123459');
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123459' && run.ticketReadPending));
  await page.locator('#stop-request').click();
  holdRead=false;heldReads.splice(0).forEach(resolve=>resolve());
  await settled();
  assert.equal(runs().length,1,'Stopping during the read cannot start a late draft');
  assert.equal(requests.some(row=>row.path==='/api/stop'),false,'A pre-model cancellation does not address a nonexistent server request');
  // A late read can finish its original ticket without replacing the new view.
  holdRead=true;
  await submit('https://example.zendesk.com/agent/tickets/5123460');
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123460' && run.ticketReadPending));
  await page.evaluate(()=>startNewChat(false));
  holdRead=false;heldReads.splice(0).forEach(resolve=>resolve());
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123460' && run.state==='finished'));
  assert.equal(runs().length,2);
  assert.equal(runs()[1].payload.ticket_id,'5123460');
  assert.equal(await page.evaluate(()=>activeTicket),null);
  assert.equal(await page.locator('#ticket-incoming').isVisible(),false,'Background evidence cannot populate another chat');
  // Older services that explicitly deny previews still fail closed.
  ownership='elsewhere';legacyDenial=true;
  await submit('5123461');await settled();
  assert.equal(runs().length,2,'Typed ticket entry honors a server denial');
  assert.match(await page.locator('[data-incoming-help]').textContent(),/Assigned elsewhere.*Viewing only/);
  assert.equal(await page.getByRole('button',{name:'Draft reply',exact:true}).count(),0);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
  await page.evaluate(()=>TicketReview.instance.choose({ticket_id:'5123461'},'reply-draft',false,true));
  assert.equal(runs().length,2,'A stale or programmatic action cannot bypass cached ownership');
  await page.setViewportSize({width:1000,height:900});
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming').dataset.conversationSurface==='inline');
  await page.locator('.ticket-incoming-summary').click();
  await page.getByRole('button',{name:'View full message',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-reply-status').textContent.includes('Assigned elsewhere'));
  assert.equal(await page.locator('#ticket-reply-draft').isVisible(),false,'The full-message preview is read-only too');
  await page.locator('#ticket-reply-close').click();
  await page.setViewportSize({width:1440,height:900});
  // Read-side revalidation catches assignment changes after an old button.
  await page.evaluate(()=>{
    TicketReview.instance.showIdentity({ticket_id:'5123461',status:'open',ownership:'yours',draft_allowed:true,incoming_id:101,
      checked_at:Date.now()/1000,requester_id:42,latest_customer_message:{id:101,author_id:42,body:'Synthetic allowed preview.'}});
  });
  await page.evaluate(()=>TicketReview.instance.choose({ticket_id:'5123461',status:'open',ownership:'yours'},'reply-draft',false,true));
  assert.equal(runs().length,2,'Fresh read overrides an old allowed button');
  assert.match(await page.locator('[data-incoming-help]').textContent(),/Assigned elsewhere/);
  // Reassignment back permits explicit drafting, but never starts it itself.
  ownership='unassigned';
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(runs().length,2);
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),true);
  const nextRun=page.waitForRequest(req=>req.url().endsWith('/api/run'));
  await page.locator('[data-incoming-draft]').click();await nextRun;await settled();
  assert.equal(runs().length,3,'Verified unassigned tickets retain their explicit draft action');
  await page.waitForFunction(()=>!document.querySelector('#output').textContent.includes('Checking saved submission'));
  const savedText=await page.locator('#output').textContent();
  sidebarOwnership='elsewhere';
  await page.evaluate(()=>refreshTicketStatuses(true));
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'The existing draft still matches this message');
  assert.equal(await page.locator('#ticket-draft-status').isVisible(),false,'A display badge cannot override verified drafting access');
  assert.equal(await page.locator('#output').textContent(),savedText);
  sidebarOwnership=null;await page.evaluate(()=>refreshTicketStatuses(true));
  ownership='elsewhere';
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  assert.equal(await page.locator('#output').textContent(),savedText,'Handoff preserves the existing draft');
  await page.locator('#ticket-inbox-open').click();
  await page.locator('#ticket-inbox-list [data-ticket-id="5123461"]').waitFor();
  assert.equal(await page.locator('#ticket-inbox-list [data-ticket-action="draft"]').isVisible(),false,'The inbox honors an explicit denial');
  assert.equal(await page.locator('#ticket-inbox-list [data-ticket-action="view"]').isEnabled(),true);
  await page.locator('#ticket-inbox-close').click();
  ownership='unknown';await submit('5123463');await settled();
  assert.equal(runs().length,3,'Unverified assignment does not authorize drafting');
  legacyDenial=false;ownership='elsewhere';sidebarOwnership='elsewhere';
  await submit('5123464');await settled();
  assert.equal(runs().length,4,'Typed entry drafts on a verified other-agent ticket');
  assert.equal(runs().at(-1).payload.ticket_id,'5123464');
  assert.match(runs().at(-1).payload.query,/Draft only: do not send, post, update records/);
  incomingId++;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),true,'Fresh customer messages allow manual drafting too');
  assert.equal(requests.some(row=>/submit|post|send/.test(row.path) && !['receipts','note_receipts','options'].includes(row.payload.action)),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: message-bound drafting; assigned-elsewhere and unknown entry/inline/modal/inbox/server-status guards, fresh reassignment checks, saved-draft preservation, unassigned recovery and failure/cancel/background safety.');
} finally {
  heldReads.splice(0).forEach(resolve=>resolve());heldRuns.splice(0).forEach(resolve=>resolve());
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
