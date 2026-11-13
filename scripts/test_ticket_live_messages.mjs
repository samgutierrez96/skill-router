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
const allowed = new Set(['index.html','sidebar.js','sidebar.css','history-view.js','conversation-view.js',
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
  const tick = () => page.evaluate(()=>window.replyTimers[0]());
  await page.locator('#output .card-menu summary').first().click();
  await page.locator('#output .card-menu-action').first().click();
  await page.locator('#output .output-editor').first().fill('Unsent operator draft edit.');
  await page.locator('#query').fill('Unsent operator follow-up.');
  incomingId=102;
  await tick();
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'An arriving reply appears without View reply or Draft reply');
  assert.match(await page.locator('[data-incoming-help]').textContent(),/New customer reply.*drafts have not been updated/);
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),true,'A new undrafted reply is visible');
  assert.equal(await page.locator('#output .output-editor').first().inputValue(),'Unsent operator draft edit.');
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator follow-up.');
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:1000});
    for (const theme of ['light','dark']) {
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollWidth>el.clientWidth),false);
      if (process.env.REPLY_REFRESH_SCREENSHOT) await page.screenshot({path:process.env.REPLY_REFRESH_SCREENSHOT.replace('.png',`-${width}-${theme}.png`)});
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#ticket-incoming summary').click();
  await page.locator('#ticket-incoming [data-incoming-draft]').focus();
  await page.evaluate(()=>document.querySelector('#ticket-incoming').dataset.unchanged='yes');
  await tick();
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-unchanged'),'yes');
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').evaluate(el=>el===document.activeElement),true,'Unchanged checks preserve focus');
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),false,'An unchanged check preserves manual collapse');
  await page.evaluate(chat=>renderTicketChat(chat),chats[0]);
  assert.match(await page.locator('#ticket-incoming').textContent(),/customer reply 102/,'Old saved-draft metadata cannot roll back a verified message');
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
  assert.doesNotMatch(await page.locator('#ticket-incoming').textContent(),/customer reply 106/);
  // The inbox retains list checks, while closing it retains message checks.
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
  // Hidden/non-ticket workspaces do not fetch messages or leak late results.
  const reads=()=>requests.filter(r=>r.path==='/api/zendesk-review'&&r.payload.action==='read').length;
  const beforeHidden=reads();
  await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}));
  await tick();assert.equal(reads(),beforeHidden);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});clearForm();activeTicket=null;workflowMode.value='xa-notes';});
  await tick();assert.equal(reads(),beforeHidden);
  assert.equal(await page.locator('#ticket-live-status').isVisible(),false);
  assert.ok(requests.every(r=>r.path!=='/api/run' && (!/submit|post|send/.test(r.path)
    || ['receipts','note_receipts','options'].includes(r.payload.action))));
  assert.deepEqual(errors,[]);
  console.log('PASS: read-only 15-second ticket refresh, automatic new-message display, stale/mismatched/author guards, failure recovery, edit/focus/collapse preservation and no generation or external writes.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
