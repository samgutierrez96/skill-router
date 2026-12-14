// Synthetic saved tickets only: no model calls, customer lookups, sends or posts.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ids = ['5123456','5123457'];
const now = Date.now();
const runs = ids.map((ticketId, i) => {
  const result = '```\nHi Alex,\n\n' + (i ? 'Short synthetic reply.' : 'Synthetic paragraph for a long draft.\n\n'.repeat(55))
    + '\n```\n\n```\nSynthetic internal note. Nothing posted.\n```';
  return {id:`fixture-${i}`,ticketId,route:'zendesk',state:'finished',createdAt:now-i,updatedAt:now-i,seenAt:now,
    query:`Ticket #${ticketId}`,elapsed:3+i,data:{status:'finished',route:'zendesk',ticket_id:ticketId,result,
      reply_check:true,reply_check_draft:true,ticket_review:{ticket_id:ticketId,subject:'Synthetic subject',
        requester_name:'Alex Example',requester_email:'alex@example.invalid',channel:'email',status:'open'}}};
});
const chats = runs.map(run => ({ticket_id:run.ticketId,instruction_mode:'project-native-v1',
  turns:[{role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,text:run.data.result,request_id:run.id}]}));
for (let i = 0; i < Number(process.env.NAVIGATION_EXTRA_CHATS || 0); i++) {
  runs.push({...runs[1], id:`extra-${i}`, ticketId:String(6000000+i), createdAt:now-i-2, updatedAt:now-i-2});
}
const paths = [];
let delayTicket = null;
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    paths.push(path);
    if (path === '/api/ticket-chats' && payload.ticket_id === delayTicket) await new Promise(resolve=>setTimeout(resolve,250));
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:chats}
      : path === '/api/ticket-chats' ? {tickets:chats,ticket_chat:chats.find(chat => chat.ticket_id === payload.ticket_id)}
      : path === '/api/zendesk-review' && payload.action === 'read' ? {ticket:{
        ...runs.find(run=>run.ticketId===payload.ticket_id)?.data.ticket_review,
        requester_id:42,latest_customer_message:null,incoming_id:null,comments:[],checked_at:Date.now()}}
      : path === '/api/notes-chat' ? {notes_chat:{ready:true,id:'fixture'}} : {zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','sidebar.css','ticket-review.css','sidebar.js','ticket-review.js',
    'history-view.js','conversation-view.js','thread-rail.js','ticket-note-submit.js','theme.js','theme.css',
    'ticket-submit.js','ticket-submit.css'].includes(file)) {
    res.writeHead(404); res.end(); return;
  }
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(count => document.querySelectorAll('.conversation-open').length === count, runs.length);
  const ticketLink = page.locator('#ticket-header-link');
  assert.equal(await ticketLink.isVisible(),false,'No ticket link before a ticket is selected');
  const timings = await page.evaluate(() => Array.from({length:5}, (_, i) => {
    const start = performance.now(); showRequest(`fixture-${i % 2}`); return performance.now() - start;
  }));
  console.log(`Synchronous switch timings (${runs.length} conversations): ${timings.map(ms=>ms.toFixed(1)).join(', ')} ms`);
  assert.ok(Math.max(...timings) < 150, 'Switching cached results must not block the UI for 150ms');
  const row = id => page.locator('.conversation-open').filter({has:page.locator('.conversation-title',{hasText:`Ticket #${id}`})});
  await row(ids[0]).click();
  await page.waitForFunction(() => document.querySelector('#output .copy-card'));
  assert.match(await page.locator('.conversation-switch-status').textContent(),/Viewing Ticket #5123456/);
  assert.equal(await ticketLink.isVisible(),true);
  assert.equal(await ticketLink.getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123456');
  assert.equal(await ticketLink.getAttribute('target'),'_blank');
  assert.match(await ticketLink.getAttribute('rel'),/noopener/);
  assert.match(await ticketLink.getAttribute('aria-label'),/5123456.*new tab/);
  const linkTop = (await ticketLink.boundingBox()).y;
  // Intercept external navigation: verify one-click access without touching Zendesk.
  await page.context().route('https://opendoor.zendesk.com/**',route=>route.fulfill({body:'Synthetic ticket destination'}));
  const popupEvent = page.waitForEvent('popup');
  await ticketLink.click();
  const popup = await popupEvent;
  await popup.waitForLoadState();
  assert.equal(popup.url(),'https://opendoor.zendesk.com/agent/tickets/5123456');
  await popup.close();
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'Saved drafts have no redundant ticket-details panel');
  // The current record-context card is read before the draft in short windows.
  await page.locator('#draft-panel-customer-reply > pre').scrollIntoViewIfNeeded();
  assert.ok(await page.locator('#draft-panel-customer-reply > pre').evaluate(el=>{const r=el.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();return Math.min(r.bottom,reader.bottom)-Math.max(r.top,reader.top)>=60;}),'At least 60px of the draft text is readable in the reader after scrolling past record context');
  assert.match(await page.locator('.draft-update-status').textContent(),/Not sent or posted/);
  assert.ok((await page.locator('[data-ticket-status-summary]').boundingBox()).height < 120,'One compact draft-ready cue replaces the old notice');
  // Same-ticket restoration must not bring the removed panel back.
  await page.evaluate(ticket => TicketReview.instance.showIdentity(ticket),runs[0].data.ticket_review);
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false);
  // Legacy preview notices live inside the saved draft's context disclosure.
  // Explicit draft/preflight failures have their separate workspace status.
  await page.locator('#ticket-draft-context').evaluate(el=>el.open=true);
  await page.evaluate(ticket => TicketReview.instance.showIdentity(ticket,'Synthetic message read failed. No draft was started.'),runs[0].data.ticket_review);
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),true);
  assert.match(await page.locator('#ticket-review-identity').textContent(),/Synthetic message read failed/);
  await page.evaluate(ticket => TicketReview.instance.showIdentity(ticket),runs[0].data.ticket_review);
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'Successful restoration clears transient feedback');
  await page.locator('#ticket-draft-context').evaluate(el=>el.open=false);
  await page.evaluate(() => document.querySelector('.conversation-body').scrollTop = 650);
  const before = await page.evaluate(() => ({scroll:document.querySelector('.conversation-body').scrollTop,
    composer:document.querySelector('#search-form').getBoundingClientRect().top,
    header:document.querySelector('.workspace-header').getBoundingClientRect().height}));
  assert.equal(before.scroll,650);
  assert.equal((await ticketLink.boundingBox()).y,linkTop,'Ticket link stays at the top while the draft scrolls');
  await row(ids[1]).click();
  const after = await page.evaluate(() => ({scroll:document.querySelector('.conversation-body').scrollTop,
    composer:document.querySelector('#search-form').getBoundingClientRect().top,
    header:document.querySelector('.workspace-header').getBoundingClientRect().height,window:scrollY}));
  assert.equal(after.scroll,0,'Unvisited ticket opens at its top');
  assert.equal(after.window,0,'Whole page never jumps');
  assert.equal(after.composer,before.composer,'Composer stays anchored across long/short drafts');
  assert.equal(after.header,before.header,'Header stays the same height');
  assert.equal(await ticketLink.getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123457');
  await row(ids[0]).click();
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollTop),650,'Returning restores this ticket’s reading position');
  // Rapid switches must never leave a stale ticket title or visual cue.
  await page.evaluate(async () => {
    const rows=conversationRows();
    await Promise.all([openHistoryRow(rows.find(r=>r.ticketId==='5123457')),openHistoryRow(rows.find(r=>r.ticketId==='5123456'))]);
  });
  assert.equal(await page.locator('#workspace-title').textContent(),'Ticket #5123456');
  assert.equal(await ticketLink.getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123456','Rapid switches cannot retain another ticket’s URL');
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'Viewing Ticket #5123456');
  assert.equal(await page.locator('.conversation-body').getAttribute('aria-busy'),null);
  assert.equal(await page.evaluate(() => {
    showRequest('fixture-1');
    return document.querySelector('.conversation-body').getAnimations().length;
  }),0,'Ticket switches render immediately without an entrance animation');
  delayTicket = ids[0];
  const cachedSwitch = await page.evaluate(async () => {
    const start = performance.now();
    await openTicket('5123456');
    return {elapsed:performance.now()-start, text:document.querySelector('#output').textContent,
      busy:document.querySelector('.conversation-body').getAttribute('aria-busy')};
  });
  assert.ok(cachedSwitch.elapsed < 150, 'Cached ticket navigation must not wait for the delayed history response');
  assert.match(cachedSwitch.text,/Synthetic paragraph/);
  assert.equal(cachedSwitch.busy,null);
  assert.equal(await page.locator('#request-time').textContent(),'Processing time: 3.0s','Cached draft restores its original request timing');
  assert.equal(await page.locator('#request-time').isVisible(),false,'Timing is folded into the ticket outcome');
  await page.evaluate(() => openTicket('5123457'));
  assert.equal(await page.locator('#request-time').textContent(),'Processing time: 4.0s','Switching drafts must not retain another ticket’s timing');
  await page.evaluate(() => {
    const chat = requestRuns.ticketHistory.find(chat => chat.ticket_id === '5123457');
    const draft = savedTicketDraft(chat);
    const original = requestRuns().get(draft.request_id);
    original.data.timing = {total_ms:4250};
    requestRuns().set('later-check', {...original,id:'later-check',elapsed:99,
      data:{...original.data,result:'No new draft generated.',timing:{total_ms:99000}}});
    return openTicket(chat.ticket_id);
  });
  assert.equal(await page.locator('#request-time').textContent(),'Processing time: 4.3s','Prefer saved request telemetry and ignore later non-draft responses');
  await page.evaluate(() => {
    const chat = requestRuns.ticketHistory.find(chat => chat.ticket_id === '5123457');
    const draft = {...savedTicketDraft(chat)};
    delete draft.request_id;
    restoreTicketDraftTime(chat,draft);
  });
  assert.equal(await page.locator('#request-time').textContent(),'Processing time: 4.3s','Legacy drafts can match the same ticket’s exact saved result');
  await page.evaluate(() => restoreTicketDraftTime({ticket_id:'5999999'},
    {request_id:'missing',text:'No recorded timing'}));
  assert.equal(await page.locator('#request-time').textContent(),'Processing time unavailable for this saved draft.','Missing timing must not be guessed or carried over');
  const retainedRows = await page.evaluate(() => {
    const first = document.querySelector('.conversation-row');
    showRequest('fixture-1');
    return first === document.querySelector('.conversation-row');
  });
  assert.equal(retainedRows,true,'A selection change reuses sidebar rows instead of rebuilding the list');
  await page.evaluate(() => { requestRuns.ticketHistory = []; });
  await page.evaluate(async () => {
    const rows=conversationRows();
    await Promise.all([
      openHistoryRow({...rows.find(r=>r.ticketId==='5123456'),run:null}),
      openHistoryRow({...rows.find(r=>r.ticketId==='5123457'),run:null}),
    ]);
  });
  delayTicket = null;
  assert.equal(await page.locator('#workspace-title').textContent(),'Ticket #5123457','A late transcript response cannot overwrite the latest selection');
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'Viewing Ticket #5123457');
  assert.equal(await page.locator('#request-time').textContent(),'Processing time: 4.3s','Uncached transcript restoration also restores draft timing');
  // Reduced motion must skip the content animation entirely.
  await page.emulateMedia({reducedMotion:'reduce'});
  await row(ids[0]).click();
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.getAnimations().length),0);
  for (const width of [780,390]) {
    await page.setViewportSize({width,height:844});
    await page.evaluate(() => showRequest('fixture-0'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.locator('.conversation-body').evaluate(el=>el.scrollHeight > el.clientHeight));
    assert.ok((await page.locator('#submit').boundingBox()).y < 844,'Run remains visible');
    for (const theme of ['light','dark']) {
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      assert.equal(await ticketLink.isVisible(),true);
      const box=await ticketLink.boundingBox();
      assert.ok(box.x>=0 && box.x+box.width<=width && box.y>=0 && box.y+box.height<150,'Ticket link remains inside narrow headers in both themes');
    }
  }
  await page.locator('#mobile-new').click();
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'','New chat clears the previous ticket cue');
  assert.equal(await ticketLink.isVisible(),false,'New chat clears the ticket link');
  assert.equal(await ticketLink.getAttribute('href'),null,'Hidden links retain no stale ticket destination');
  await page.evaluate(()=>{activeTicket='5123456'; workflowMode.value='xa-notes'; syncWorkspace();});
  assert.equal(await ticketLink.isVisible(),false,'Other workflows never expose a retained Zendesk ticket');
  await page.evaluate(()=>{activeTicket='5123456/unsafe'; workflowMode.value='zendesk'; syncWorkspace();});
  assert.equal(await ticketLink.getAttribute('href'),null,'Malformed ticket IDs cannot become links');
  assert.equal(paths.includes('/api/run'),false,'Reviewing tickets never starts drafting or external actions');
  assert.deepEqual(errors,[]);
  if (process.env.NAVIGATION_SCREENSHOT) {
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(() => showRequest('fixture-1'));
    await page.screenshot({path:process.env.NAVIGATION_SCREENSHOT});
  }
  console.log('PASS: immediate cached switches, retained sidebar rows, no entrance animation, stable frame, per-ticket scroll, stale-response protection and draft-first review; no live actions.');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
