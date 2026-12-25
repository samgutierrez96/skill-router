// Read-only live-message regressions against synthetic HTTP, never Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const requests = [], held = [];
let incomingId = 101, checkedAt = 100, failRead = false, mismatch = false, wrongAuthor = false, holdRead = false;
const message = (id = incomingId) => ({id,author_id:42,body:`Synthetic customer reply ${id}. <script>inert</script>`,created_at:'2026-11-11T19:00:00Z'});
const review = (number, id = incomingId) => ({ticket_id:number,status:'open',requester_id:42,
  requester_name:'Alex Example',latest_customer_message:message(id),incoming_id:id,checked_at:++checkedAt,read_only:true});
const chats = ['5123456','5123457'].map(ticket_id => ({ticket_id,running:false,updated:1,
  ticket_review:{...review(ticket_id,101),checked_at:1},turns:[{role:'assistant',status:'finished',
    text:'```\nExisting synthetic customer draft.\n```\n\n```\nExisting synthetic internal note.\n```',incoming_id:101}]}));
const sourceReview = {role:'assistant',status:'finished',response_kind:'maintenance',
  text:'Synthetic reusable guidance was already covered.',
  correction_save:{status:'already_covered',evidence_verified:true,message:'Synthetic source evidence verified.'}};
chats[0].turns.push(sourceReview);
const allowed = new Set(['index.html','sidebar.js','sidebar.css','history-view.js','conversation-view.js','thread-rail.js',
  'theme.js','theme.css','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
  'ticket-note-submit.js','automatic-corrections.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    requests.push({path,payload});
    let data = {status:'finished'};
    if (path === '/api/chat-history') data = {...data,runs:[],preferences:{},ticket_history:chats};
    else if (path === '/api/ticket-chats') data = {...data,tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)};
    else if (path === '/api/notes-chat') data.notes_chat = {ready:true,id:'synthetic'};
    else if (path === '/api/runtime') data.ticket_review_read_only = true;
    else if (path === '/api/zendesk-review') {
      if (payload.action === 'read') {
        data = failRead ? {status:'error',message:'Synthetic connection unavailable.'}
          : {...data,ticket:review(mismatch?'5123457':payload.ticket_id),review_id:'a'.repeat(32)};
        if (wrongAuthor && data.ticket) data.ticket.latest_customer_message.author_id = 43;
        if (holdRead) await new Promise(resolve=>held.push(resolve));
      } else if (payload.action === 'list') data = {...data,tickets:chats.map(chat=>({ticket_id:chat.ticket_id,status:'open'}))};
      else if (payload.action === 'activity') data.tickets = payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:true,incoming_id:incomingId}));
    } else if (path === '/api/zendesk-status') data.tickets = [];
    else if (path === '/api/zendesk-submit' && ['receipts','note_receipts','options'].includes(payload.action)) data.actions = [];
    else if (path === '/api/run' || /submit|post|send/.test(path)) throw Error('Live-message refresh must never generate or mutate anything.');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!allowed.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const errors = [];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const original = window.setInterval.bind(window);
    window.replyTimers=[];
    // Count the ticket/inbox poll, excluding the separate connection-health poll.
    window.setInterval=(callback,delay,...args)=>delay===15000 && callback.name==='refreshIfVisible'
      ? (window.replyTimers.push(callback),900000+window.replyTimers.length) : original(callback,delay,...args);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns.ticketHistory?.length===2);
  assert.equal(requests.filter(r=>r.path==='/api/zendesk-review').length,0,'No ticket reads on an empty workspace');
  await page.evaluate(()=>openTicket('5123456'));
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').textContent.includes('checked'));
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false);
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 101/);
  assert.equal(await page.locator('#ticket-incoming script').count(),0);
  assert.equal(await page.evaluate(()=>window.replyTimers.length),1,'One shared 15-second message/inbox timer');
  assert.equal(await page.getByText('Existing guidance verified · Your existing drafts are below',{exact:true}).isVisible(),true,
    'The current request notice remains visible before another message arrives');
  const tick = () => page.evaluate(()=>window.replyTimers[0]());
  await page.locator('#output .card-menu summary').first().click();
  await page.locator('#output .card-menu-action').first().click();
  await page.locator('#output .output-editor').first().fill('Unsent operator draft edit.');
  await page.locator('#query').fill('Unsent operator follow-up.');
  incomingId=102;
  await tick();
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'An arriving reply appears without View reply or Draft reply');
  assert.match(await page.locator('[data-incoming-help]').textContent(),/New customer reply.*Earlier drafts are hidden/);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),true);
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'Old customer reply is not presented as a response to the new message');
  assert.equal(await page.locator('#output .copy-card').nth(1).isVisible(),false,'Old internal note is hidden too');
  assert.equal(await page.locator('.draft-pair-nav').isVisible(),false,'Old reply/note tabs are not actionable');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Old drafts cannot be reviewed for submission');
  await page.locator('[data-submit-prepare]').dispatchEvent('click');
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),false,'A new undrafted reply keeps its visible excerpt without expanding the full message');
  assert.equal(await page.locator('#output .output-editor').first().inputValue(),'Unsent operator draft edit.');
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator follow-up.');
  assert.equal(await page.getByText('Existing guidance verified · Your existing drafts are below',{exact:true}).isVisible(),false,
    'Old guidance must not read as the current response after a new customer reply');
  assert.equal(await page.locator('#correction-receipt').isVisible(),false,'Settled old source receipts do not clutter the new reply');
  assert.equal(await page.locator('#request-time').isVisible(),false,'Old processing time is not attributed to the new reply');
  assert.equal(await page.locator('[data-previous-ticket-response]').evaluate(el=>el.open),false);
  await page.locator('[data-previous-ticket-response] > summary').click();
  assert.equal(await page.getByText('Existing guidance verified · Your existing drafts are below',{exact:true}).isVisible(),true,
    'Previous request details remain available on demand');
  await tick();
  assert.equal(await page.locator('[data-previous-ticket-response]').evaluate(el=>el.open),true,'Unchanged polling preserves manual expansion');
  await page.locator('[data-previous-ticket-response] > summary').click();
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:1000});
    for (const theme of ['light','dark']) {
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollWidth>el.clientWidth),false);
      const action=page.locator('#ticket-incoming [data-incoming-draft]');
      const actionBox=await action.boundingBox(),footerBox=await page.locator('.ticket-incoming-footer').boundingBox();
      assert.ok(actionBox.height>=(width===390?44:36),'The compact fallback keeps a reachable target, including 44px on mobile');
      assert.ok(actionBox.width<footerBox.width,'The fallback is not a full-width drafting banner');
      assert.equal(await page.getByRole('button',{name:'Draft reply',exact:true}).count(),1,'One accessible drafting action, not a duplicate button');
      assert.equal(await page.getByRole('heading',{name:'Draft your next reply',exact:true}).isVisible(),false,'No redundant next-step heading');
      await action.focus();
      assert.equal(await action.evaluate(el=>el===document.activeElement),true,'The large action is keyboard reachable');
      if(process.env.DRAFT_ACTION_SCREENSHOT_DIR)await page.locator('#ticket-incoming').screenshot({path:`${process.env.DRAFT_ACTION_SCREENSHOT_DIR}/draft-reply-${width}-${theme}.png`});
      if (process.env.REPLY_REFRESH_SCREENSHOT) await page.screenshot({path:process.env.REPLY_REFRESH_SCREENSHOT.replace('.png',`-${width}-${theme}.png`)});
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.evaluate(()=>{
    requestRuns().set('synthetic-button-busy',{id:'synthetic-button-busy',ticketId:'5123456',state:'running'});
    TicketReview.instance.refreshActions();
  });
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').isDisabled(),true);
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').isVisible(),false,'A running request removes the manual fallback');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),false,'The conversation rail replaces the duplicate progress card');
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').textContent(),'Working…','An unrelated ticket request must not claim to draft');
  await page.evaluate(()=>{requestRuns().get('synthetic-button-busy').query='Why is the draft hidden?';TicketReview.instance.refreshActions();});
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').textContent(),'Working…','Mentioning a draft in a question is not draft generation');
  await page.evaluate(()=>{requestRuns().get('synthetic-button-busy').query=ticketReplyCheckQuery('5123456');TicketReview.instance.refreshActions();});
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').textContent(),'Drafting…');
  await page.evaluate(()=>{requestRuns().delete('synthetic-button-busy');TicketReview.instance.refreshActions();});
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').isEnabled(),true);
  await page.setViewportSize({width:1000,height:1000});
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming').dataset.conversationSurface==='inline');
  await page.locator('#ticket-incoming summary').click();
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),true,'Full context opens on request');
  await tick();
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),true,'Polling preserves manual expansion');
  await page.locator('#ticket-incoming summary').click();
  await page.locator('#ticket-incoming [data-incoming-draft]').focus();
  await page.evaluate(()=>document.querySelector('#ticket-incoming').dataset.unchanged='yes');
  await tick();
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-unchanged'),'yes');
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').evaluate(el=>el===document.activeElement),true,'Unchanged checks preserve focus');
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),false,'An unchanged check preserves manual collapse');
  await page.evaluate(chat=>renderTicketChat(chat),chats[0]);
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'Old saved-draft metadata cannot roll back a verified message');
  // Restoring a historical response after arrival follows the same display path.
  await page.evaluate(({chat,review})=>displayRunResult({...review,route:'zendesk',ticket_id:chat.ticket_id,
    result:review.text,ticket_chat:chat}),{chat:chats[0],review:sourceReview});
  assert.equal(await page.getByText('Existing guidance verified · Your existing drafts are below',{exact:true}).isVisible(),false);
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'Reopening an old source review cannot reveal stale drafts');
  await page.evaluate(chat=>displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'cancelled',ticket_chat:chat}),chats[0]);
  assert.equal(await page.getByText('Request stopped · Last saved drafts preserved · Nothing sent by this request',{exact:true}).isVisible(),false);
  assert.equal(await page.locator('#output .copy-card').count(),2,'Stopped historical work never removes saved drafts');
  await page.evaluate(()=>renderRequestRecovery({id:'synthetic-stop',ticketId:'5123456',state:'cancelled',data:{status:'cancelled'}}));
  assert.equal(await page.locator('#request-recovery-details').evaluate(el=>el.open),false,'Old stopped-request recovery starts collapsed');
  assert.equal(await page.locator('#request-recovery-summary').isVisible(),true);
  await page.locator('#request-recovery-summary').click();
  await tick();
  assert.equal(await page.locator('#request-recovery-details').evaluate(el=>el.open),true,'Polling does not close manually expanded recovery');
  await page.evaluate(()=>renderRequestRecovery({id:'synthetic-error',ticketId:'5123456',state:'error',data:{status:'error'}}));
  assert.equal(await page.locator('#request-recovery-details').evaluate(el=>el.open),true,'Actual errors keep their recovery controls visible');
  await page.evaluate(chat=>displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'finished',response_kind:'maintenance',
    result:'Synthetic unverified source save.',ticket_chat:chat,
    correction_save:{status:'blocked',message:'Synthetic source owner needs verification.'}}),chats[0]);
  assert.equal(await page.locator('#correction-receipt').isVisible(),true,'Unresolved source-save blockers remain visible');
  assert.equal(await page.getByText('Future-use save blocked · Existing drafts preserved',{exact:true}).isVisible(),true);
  await page.evaluate(chat=>displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'error',
    message:'Synthetic draft update failed.',ticket_chat:chat}),chats[0]);
  assert.equal(await page.getByText('Request incomplete · Previous draft preserved',{exact:true}).isVisible(),true,
    'An actual failed request is not hidden just because a newer message exists');
  failRead=true;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.match(await page.locator('#ticket-live-status').textContent(),/refresh unavailable/);
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/);
  failRead=false;mismatch=true;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'Mismatched tickets are rejected');
  mismatch=false;wrongAuthor=true;
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'Unverified authors are rejected');
  wrongAuthor=false;incomingId=103;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming').textContent.includes('customer reply 103'));
  assert.match(await page.locator('#ticket-live-status').textContent(),/checked/,'Focus resumes read-only checks and clears failures');
  // One pending read per view, and explicit newer evidence wins over it.
  incomingId=104;holdRead=true;
  await page.evaluate(()=>{void TicketReview.instance.refreshCurrent(true);});
  for(let i=0;i<50&&!held.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(held.length,1);
  await page.evaluate(()=>{void TicketReview.instance.refreshCurrent(true);});
  assert.equal(held.length,1,'Repeated focus/timer checks share the pending read');
  await page.evaluate(ticket=>TicketReview.instance.showIdentity(ticket),review('5123456',105));
  held.shift()();holdRead=false;
  await page.waitForTimeout(50);
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 105/,'A late poll cannot replace newer explicit evidence');
  // A delayed old-ticket response cannot overwrite the next ticket.
  incomingId=106;holdRead=true;
  await page.evaluate(()=>{void TicketReview.instance.refreshCurrent(true);});
  for(let i=0;i<50&&!held.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(held.length,1);
  holdRead=false;incomingId=201;
  await page.evaluate(()=>{outputHasEdits=false;return openTicket('5123457');});
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming').textContent.includes('customer reply 201'));
  held.shift()();
  await page.waitForTimeout(50);
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-ticket-id'),'5123457');
  assert.equal(await page.locator('[data-previous-ticket-response]').count(),0,'Previous-ticket notices never leak across navigation');
  assert.doesNotMatch(await page.locator('#ticket-incoming').textContent(),/customer reply 106/);
  // The inbox retains list checks, while closing it retains message checks.
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#ticket-inbox-open').click();
  await page.getByRole('button',{name:'View reply for ticket 5123457',exact:true}).waitFor();
  await page.locator('#ticket-inbox-close').click();
  incomingId=202;
  await tick();
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 202/);
  const listReads=requests.filter(r=>r.path==='/api/zendesk-review'&&r.payload.action==='list').length;
  await tick();
  assert.equal(requests.filter(r=>r.path==='/api/zendesk-review'&&r.payload.action==='list').length,listReads,'Closed inbox does not fetch its list');
  incomingId=203;
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming').textContent.includes('customer reply 203'));
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false,'Restoring a saved ticket checks current messages without opening its inbox');
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'Reloaded tickets hide drafts that predate the current reply');
  await page.evaluate(chat=>displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'cancelled',ticket_chat:chat}),chats[1]);
  assert.equal(await page.locator('[data-previous-ticket-response]').count(),1);
  chats[1].turns.push({role:'assistant',status:'finished',incoming_id:203,
    text:'```\nUpdated synthetic reply.\n```\n\n```\nUpdated synthetic note.\n```'});
  await page.evaluate(chat=>{
    requestRuns.ticketHistory=requestRuns.ticketHistory.filter(item=>item.ticket_id!==chat.ticket_id).concat(chat);
    displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'finished',reply_check:true,reply_check_draft:true,
      result:chat.turns.at(-1).text,ticket_chat:chat});
    TicketReview.instance.refreshActions();
  },chats[1]);
  assert.equal(await page.locator('[data-previous-ticket-response]').count(),0,'A draft bound to the current reply exits the previous-request presentation');
  assert.equal(await page.getByText('Drafts ready · Not sent or posted',{exact:true}).isVisible(),true);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
  assert.equal(await page.getByRole('heading',{name:'Draft your next reply',exact:true}).isVisible(),false,'The large next-step prompt disappears once a matching draft is ready');
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),true,'Only the newly bound draft returns to the active reply area');
  assert.match(await page.locator('#output .copy-card').first().textContent(),/Updated synthetic reply/);
  const uncertain=structuredClone(chats[1]);
  uncertain.ticket_review=review(uncertain.ticket_id,203);
  uncertain.draft_binding={ticket_id:uncertain.ticket_id,request_id:'revision',draft_version:'synthetic-version'};
  uncertain.turns.push({role:'assistant',status:'finished',request_id:'revision',message_link_unverified:true,
    draft_update:{...uncertain.draft_binding,destination:'local-ticket-draft'},
    text:'```\nRevised but unlinked.\n```\n\n```\nPrivate revision.\n```\n\nOther context.'});
  await page.evaluate(chat=>{
    requestRuns.ticketHistory=requestRuns.ticketHistory.filter(item=>item.ticket_id!==chat.ticket_id).concat(chat);
    displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'finished',result:chat.turns.at(-1).text,ticket_chat:chat});
    TicketReview.instance.refreshActions();
  },uncertain);
  const saved=page.locator('#ticket-reply-needed');
  assert.match(await saved.innerText(),/Message match unconfirmed/);
  await saved.locator('summary').click();
  assert.match(await saved.innerText(),/Revised but unlinked[\s\S]*Private revision/);
  assert.doesNotMatch(await saved.innerText(),/Other context/);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  incomingId=204;await tick();
  assert.equal(await saved.locator('details').isVisible(),false);
  assert.doesNotMatch(await saved.textContent(),/Private revision/);
  // Hidden/non-ticket workspaces do not fetch messages or leak late results.
  const reads=()=>requests.filter(r=>r.path==='/api/zendesk-review'&&r.payload.action==='read').length;
  const beforeHidden=reads();
  await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}));
  await tick();assert.equal(reads(),beforeHidden);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});clearForm();activeTicket=null;workflowMode.value='xa-notes';});
  await tick();assert.equal(reads(),beforeHidden);
  assert.equal(await page.locator('#ticket-live-status').isVisible(),false);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false,'The new-reply state cannot leak to another workflow');
  assert.ok(requests.every(r=>r.path!=='/api/run' && (!/submit|post|send/.test(r.path)
    || ['receipts','note_receipts','options'].includes(r.payload.action))));
  assert.deepEqual(errors,[]);
  console.log('PASS: read-only 15-second ticket refresh, automatic new-message display, stale/mismatched/author guards, failure recovery, edit/focus/collapse preservation and no generation or external writes.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
