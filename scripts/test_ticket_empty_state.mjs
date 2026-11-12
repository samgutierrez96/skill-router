// Synthetic localhost fixtures only. No live customer reads, model calls or writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ids = ['5123456','5123457'];
const chats = ids.map(ticket_id => ({ticket_id,updated:1,running:false,turns:[]}));
const calls = [], errors = [];
let failLoad = false, wrongTicket = false, failRead = false, delay = 0, incomingId = 10;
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
    'history-view.js','conversation-view.js','automatic-corrections.js','ticket-submit.js','ticket-submit.css',
    'ticket-note-submit.js'].includes(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.TicketReview?.instance);
  // Isolate saved-history empty/error behavior; polling has its own live-message suite.
  await page.evaluate(()=>{TicketReview.instance.refreshCurrent=async()=>{};});
  await page.evaluate(id => openTicket(id),ids[0]);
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
  await page.locator('#ticket-empty-draft').click();
  await page.waitForFunction(() => !document.querySelector('#ticket-draft-status').hidden);
  assert.match(await page.locator('#ticket-draft-status').textContent(),/Nothing was drafted|unavailable/);
  assert.equal(calls.some(c => c.path === '/api/run'),false,'A failed evidence read never starts a draft');
  failRead = false;
  await page.locator('#ticket-empty-draft').click();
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
  await page.locator('#ticket-empty-draft').click();
  await page.waitForFunction(() => document.querySelectorAll('#output .copy-card').length === 2);
  assert.equal(calls.filter(c => c.path === '/api/run').length,2);
  assert.match(await page.locator('.ticket-incoming-footer').textContent(),/Drafts are below/);
  assert.equal(await page.locator('#workspace-empty').isVisible(),false);
  assert.deepEqual(calls.filter(c => /submit|zendesk-notes|apply-correction/.test(c.path) && c.payload.action !== 'options'),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: truthful empty/loading/error states, visible retry, guarded Draft reply, preserved drafts, ticket isolation and responsive controls; synthetic requests only.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
