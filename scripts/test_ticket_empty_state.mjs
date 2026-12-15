// Synthetic localhost fixtures only. No live customer reads, model calls or writes.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ids = ['5123456','5123457'];
const chats = ids.map(ticket_id => ({ticket_id,updated:1,running:false,turns:[]}));
const calls = [], errors = [];
let failLoad = false, wrongTicket = false, failRead = false, delay = 0, incomingId = 10;
let holdRead = false;
const heldReads = [];
const text = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    calls.push({path,payload});
    let data = {status:'finished'};
    if (path === '/api/runtime') data.zendesk_project_native = true;
    if (path === '/api/notes-chat') data.notes_chat = {ready:true,id:'fixture'};
    if (path === '/api/chat-history') Object.assign(data,{runs:[],preferences:{},ticket_history:chats});
    if (path === '/api/ticket-chats') {
      if (payload.ticket_id && delay) await new Promise(resolve => setTimeout(resolve,delay));
      Object.assign(data,{tickets:chats,ticket_chat:chats.find(c => c.ticket_id === payload.ticket_id)});
      if (payload.ticket_id && failLoad) data = {status:'error',message:'Synthetic history unavailable.'};
      if (payload.ticket_id && wrongTicket) data.ticket_chat = chats.find(c => c.ticket_id !== payload.ticket_id);
    }
    if (path === '/api/zendesk-review') {
      if (holdRead) await new Promise(resolve => heldReads.push({ticket:payload.ticket_id,resolve}));
      if (failRead) data = {status:'error',message:'Synthetic preview unavailable.'};
      else {
        const ticket = {ticket_id:payload.ticket_id,status:'open',requester_id:42,requester_name:'Alex Example',
          requester_email:'alex@example.invalid',incoming_id:incomingId,updated_at:'fixture',channel:'email',
          latest_customer_message:{id:10,author_id:42,public:true,body:'Synthetic customer message.'},comments:[]};
        data = {...data,ticket,review_id:'a'.repeat(32)};
      }
    }
    if (path === '/api/run') {
      const chat = chats.find(c => c.ticket_id === payload.ticket_id);
      chat.turns.push({role:'assistant',status:'finished',text,request_id:payload.request_id});
      data = {...data,route:'zendesk',ticket_id:chat.ticket_id,result:text,ticket_chat:chat};
    }
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','theme.js','theme.css','sidebar.js','sidebar.css','ticket-review.js','ticket-review.css',
    'history-view.js','conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-submit.js','ticket-submit.css',
    'ticket-note-submit.js'].includes(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  let page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.TicketReview?.instance);
  // Slow first reads must not flash a centered CTA that later moves right.
  holdRead = true;
  await page.evaluate(id => openTicket(id),ids[0]);
  await page.waitForFunction(() => document.querySelector('#ticket-review-identity').dataset.loadingTicket);
  assert.equal(await page.locator('#workspace-empty').isVisible(),false,'No temporary centered Draft reply while the message loads');
  assert.match(await page.locator('#ticket-review-identity').textContent(),/Loading customer message/);
  await page.evaluate(id => openTicket(id),ids[1]);
  await page.waitForFunction(id => document.querySelector('#ticket-review-identity').dataset.loadingTicket === id,ids[1]);
  for (let attempt = 0; heldReads.length < 2 && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve,10));
  assert.equal(heldReads.length,2,'Both synthetic message reads reached the held fixture');
  heldReads.find(read => read.ticket === ids[0]).resolve();
  await page.waitForResponse(response => response.url().endsWith('/api/zendesk-review'));
  assert.equal(await page.locator('#ticket-review-identity').getAttribute('data-loading-ticket'),ids[1],'A stale read cannot remove the new ticket loading state');
  heldReads.find(read => read.ticket === ids[1]).resolve();
  await page.waitForSelector('[data-incoming-draft]');
  assert.equal(await page.locator('#workspace-empty').isVisible(),false);
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-ticket-id'),ids[1]);
  if (process.env.TICKET_READY_SCREENSHOT) await page.screenshot({path:process.env.TICKET_READY_SCREENSHOT});
  await page.setViewportSize({width:390,height:900});
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const action = await page.locator('[data-incoming-draft]').elementHandle();
  holdRead = false;
  await page.evaluate(() => TicketReview.instance.refreshCurrent(true));
  assert.equal(await action.evaluate(node => node === document.querySelector('[data-incoming-draft]')),true,'An unchanged poll preserves the button and focus target');
  assert.equal(calls.some(c => c.path === '/api/run'),false,'Loading and polling never generate a draft');
  await page.close();
  page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.TicketReview?.instance);
  failRead = true;
  await page.evaluate(id => openTicket(id),ids[0]);
  await page.waitForFunction(() => document.querySelector('#ticket-live-status').textContent.includes('unavailable'));
  assert.equal(await page.locator('#ticket-empty-draft').isVisible(),true,'A failed initial message read restores the guarded fallback');
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'Loading feedback does not get stuck after a failure');
  failRead = false;
  // Isolate saved-history empty/error behavior; polling has its own live-message suite.
  await page.evaluate(()=>{TicketReview.instance.refreshCurrent=async()=>{};});
  await page.evaluate(id => openTicket(id),ids[0]);
  await page.waitForFunction(()=>!ticketsLoading);
  assert.equal(await page.locator('#welcome-title').textContent(),`Ticket #${ids[0]} opened.`);
  assert.equal(await page.locator('#ticket-empty-draft').isVisible(),true,'An empty saved ticket has a direct draft action');
  if (process.env.TICKET_EMPTY_SCREENSHOT) await page.screenshot({path:process.env.TICKET_EMPTY_SCREENSHOT});
  assert.equal(calls.some(c => c.path === '/api/run'),false,'Opening a ticket never drafts');
  failLoad = true;
  await page.evaluate(() => refreshTickets(activeTicket,true));
  assert.equal(await page.locator('#ticket-load-state').isVisible(),true);
  assert.match(await page.locator('#ticket-load-message').textContent(),/Synthetic history unavailable/);
  assert.equal(await page.locator('#ticket-empty-draft').isVisible(),false,'An unknown saved state cannot offer a new draft');
  failLoad = false; delay = 150;
  await page.locator('#ticket-load-retry').click();
  assert.match(await page.locator('#ticket-load-message').textContent(),/Loading saved conversation/);
  await page.waitForFunction(() => document.querySelector('#ticket-load-state').hidden);
  delay = 0;
  assert.equal(calls.some(c => c.path === '/api/run'),false,'Retry only reads saved history');
  wrongTicket = true;
  await page.evaluate(() => refreshTickets(activeTicket,true));
  assert.match(await page.locator('#ticket-load-message').textContent(),/did not match/);
  assert.equal(await page.locator('#workspace-title').textContent(),`Ticket #${ids[0]}`);
  wrongTicket = false;
  await page.locator('#ticket-load-retry').click();
  await page.waitForFunction(() => document.querySelector('#ticket-load-state').hidden);
  failRead = true;
  await page.getByRole('button',{name:'Draft reply',exact:true}).click();
  await page.waitForFunction(() => !document.querySelector('#ticket-draft-status').hidden);
  assert.match(await page.locator('#ticket-draft-status').textContent(),/Drafting did not start/);
  assert.doesNotMatch(await page.locator('#ticket-draft-status').textContent(),/review the saved request/i);
  assert.match(await page.locator('#output').textContent(),/Drafting did not start/);
  assert.match(await page.locator('#output').textContent(),/Synthetic preview unavailable/,'The saved failure preserves the actual read blocker');
  assert.equal(calls.some(c => c.path === '/api/run'),false,'A failed evidence read never starts a draft');
  failRead = false;
  await page.getByRole('button',{name:'Retry draft',exact:true}).click();
  await page.waitForFunction(() => document.querySelectorAll('#output .copy-card').length === 2);
  assert.equal(calls.filter(c => c.path === '/api/run').length,1);
  const run = calls.find(c => c.path === '/api/run').payload;
  assert.equal(run.ticket_id,ids[0]);
  assert.equal(run.zendesk_review_id,'a'.repeat(32));
  assert.match(run.query,/Draft only: do not send, post, update records/);
  assert.equal(await page.locator('#workspace-empty').isVisible(),false,'A real draft replaces the empty state');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),true,'Customer message stays outside collapsed history');
  // A later failed refresh must not erase an already usable draft.
  failLoad = true;
  await page.evaluate(() => refreshTickets(activeTicket,true));
  assert.equal(await page.locator('#ticket-load-state').isVisible(),true);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  failLoad = false;
  await page.locator('#ticket-load-retry').click();
  await page.waitForFunction(() => document.querySelector('#ticket-load-state').hidden);
  await page.evaluate(id => openTicket(id),ids[1]);
  assert.equal(await page.locator('#ticket-draft-status').isVisible(),false,'A failure does not leak to another ticket');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),false,'A previous customer message does not leak');
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900});
    assert.equal(await page.locator('#ticket-empty-draft').isVisible(),true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  incomingId = null;
  await page.getByRole('button',{name:'Draft reply',exact:true}).click();
  await page.waitForFunction(() => document.querySelectorAll('#output .copy-card').length === 2);
  assert.equal(calls.filter(c => c.path === '/api/run').length,2);
  assert.match(await page.locator('.ticket-incoming-footer').textContent(),/Drafts are below/);
  assert.equal(await page.locator('#workspace-empty').isVisible(),false);
  assert.deepEqual(calls.filter(c => /submit|zendesk-notes|apply-correction/.test(c.path) && !['options','receipts'].includes(c.payload.action)),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: no centered CTA flash during delayed message reads, stale-read isolation, stable polling, failed-read fallback, truthful empty/loading/error states, guarded Draft reply, preserved drafts and responsive controls; synthetic requests only.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
