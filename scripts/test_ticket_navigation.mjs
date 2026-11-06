// Synthetic saved tickets only: no model calls, customer lookups, sends or posts.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ids = ['5123456','5123457'];
const now = Date.now();
const runs = ids.map((ticketId, i) => {
  const result = '```\nHi Alex,\n\n' + (i ? 'Short synthetic reply.' : 'Synthetic paragraph for a long draft.\n\n'.repeat(55))
    + '\n```\n\n```\nSynthetic internal note. Nothing posted.\n```';
  return {id:`fixture-${i}`,ticketId,route:'zendesk',state:'finished',createdAt:now-i,updatedAt:now-i,seenAt:now,
    query:`Ticket #${ticketId}`,elapsed:3,data:{status:'finished',route:'zendesk',ticket_id:ticketId,result,
      reply_check:true,reply_check_draft:true,ticket_review:{ticket_id:ticketId,subject:'Synthetic subject',
        requester_name:'Alex Example',requester_email:'alex@example.invalid',channel:'email',status:'open'}}};
});
const chats = runs.map(run => ({ticket_id:run.ticketId,instruction_mode:'project-native-v1',
  turns:[{role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,text:run.data.result}]}));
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
      : path === '/api/notes-chat' ? {notes_chat:{ready:true,id:'fixture'}} : {zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','sidebar.css','ticket-review.css','sidebar.js','ticket-review.js',
    'history-view.js','conversation-view.js','ticket-note-submit.js','theme.js','theme.css',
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
  const timings = await page.evaluate(() => Array.from({length:5}, (_, i) => {
    const start = performance.now(); showRequest(`fixture-${i % 2}`); return performance.now() - start;
  }));
  console.log(`Synchronous switch timings (${runs.length} conversations): ${timings.map(ms=>ms.toFixed(1)).join(', ')} ms`);
  assert.ok(Math.max(...timings) < 150, 'Switching cached results must not block the UI for 150ms');
  const row = id => page.locator('.conversation-open').filter({has:page.locator('.conversation-title',{hasText:`Ticket #${id}`})});
  await row(ids[0]).click();
  await page.waitForFunction(() => document.querySelector('#output .copy-card'));
  assert.match(await page.locator('.conversation-switch-status').textContent(),/Viewing Ticket #5123456/);
  assert.equal(await page.locator('#ticket-review-identity details').evaluate(el=>el.open),false,'Identity starts collapsed');
  assert.ok((await page.locator('#ticket-review-identity').boundingBox()).height < 60,'Ticket identity is a compact line');
  assert.ok((await page.locator('#output .copy-card').first().boundingBox()).y < 300,'Draft is above the fold');
  assert.match(await page.locator('.draft-update-status').textContent(),/Not sent or posted/);
  assert.ok((await page.locator('.draft-update-status').boundingBox()).height < 40,'Draft-ready cue stays small');
  // Inspecting identity remains one click away and survives same-ticket refresh.
  await page.locator('.ticket-review-summary').click();
  assert.equal(await page.locator('#ticket-review-identity dd').first().isVisible(),true);
  await page.evaluate(ticket => TicketReview.instance.showIdentity(ticket),runs[0].data.ticket_review);
  assert.equal(await page.locator('#ticket-review-identity details').evaluate(el=>el.open),true);
  await page.locator('.ticket-review-summary').click();
  await page.evaluate(() => document.querySelector('.conversation-body').scrollTop = 650);
  const before = await page.evaluate(() => ({scroll:document.querySelector('.conversation-body').scrollTop,
    composer:document.querySelector('.composer-area').getBoundingClientRect().top,
    header:document.querySelector('.workspace-header').getBoundingClientRect().height}));
  assert.equal(before.scroll,650);
  await row(ids[1]).click();
  const after = await page.evaluate(() => ({scroll:document.querySelector('.conversation-body').scrollTop,
    composer:document.querySelector('.composer-area').getBoundingClientRect().top,
    header:document.querySelector('.workspace-header').getBoundingClientRect().height,window:scrollY}));
  assert.equal(after.scroll,0,'Unvisited ticket opens at its top');
  assert.equal(after.window,0,'Whole page never jumps');
  assert.equal(after.composer,before.composer,'Composer stays anchored across long/short drafts');
  assert.equal(after.header,before.header,'Header stays the same height');
  await row(ids[0]).click();
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollTop),650,'Returning restores this ticket’s reading position');
  // Rapid switches must never leave a stale ticket title or visual cue.
  await page.evaluate(async () => {
    const rows=conversationRows();
    await Promise.all([openHistoryRow(rows.find(r=>r.ticketId==='5123457')),openHistoryRow(rows.find(r=>r.ticketId==='5123456'))]);
  });
  assert.equal(await page.locator('#workspace-title').textContent(),'Ticket #5123456');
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
  }
  await page.locator('#mobile-new').click();
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'','New chat clears the previous ticket cue');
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
