// Isolated, headless synthetic inbox. Never attaches to working Chrome.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const calls = [], errors = [], chats = new Map(), releases = new Map(), history = [];
const heldReads = new Map();
let holdReads = true;
let readFailure = null;
const heldHistory = [];
let holdHistory = false;
let historyReadStarted;
const historyReadPending = new Promise(resolve => { historyReadStarted = resolve; });
const ids = ['5123456','5123457','5123458'];
const messages = new Map(ids.map(id => [id,101]));
let enabled = false, failure = null, elsewhere = null, mismatch = null, active = 0, peak = 0;
const text = (id,incoming) => '```\nSynthetic reply ' + id + ':' + incoming + '.\n```\n\n```\nSynthetic internal note.\n```';
const chat = id => {
  if (!chats.has(id)) chats.set(id,{ticket_id:id,updated:1,running:false,turns:[],
    automatic_draft_incoming_ids:[],inbox_summary:{subject:'Synthetic question',status:'open'}});
  return chats.get(id);
};
const ticket = id => {
  const incoming = messages.get(id) + (mismatch === id ? 1 : 0);
  return {ticket_id:id,status:'open',requester_id:42,checked_at:Date.now()/1000,
    ownership:elsewhere === id ? 'elsewhere' : 'yours',draft_allowed:elsewhere !== id,incoming_id:incoming,
    latest_customer_message:{id:incoming,author_id:42,body:'Synthetic customer message.'}};
};
const assets = new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-inbox-sync.js','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {}; calls.push({path,payload});
    let data = {status:'finished'};
    if (path === '/api/runtime') Object.assign(data,{zendesk_project_native:true,ticket_automatic_message_drafts:enabled});
    else if (path === '/api/notes-chat') data.notes_chat = {ready:true,id:'synthetic'};
    else if (path === '/api/chat-history') Object.assign(data,{runs:history,preferences:{},ticket_history:[...chats.values()]});
    else if (path === '/api/ticket-chats') {
      if (holdHistory && payload.ticket_id) await new Promise(resolve => {
        heldHistory.push(resolve); historyReadStarted();
      });
      Object.assign(data,{tickets:[...chats.values()],ticket_chat:payload.ticket_id ? chat(payload.ticket_id) : undefined});
    }
    else if (path === '/api/zendesk-review') {
      if (payload.action === 'discover') {
        ids.forEach(chat);
        Object.assign(data,{tickets:ids.map(ticket_id => ({ticket_id,status:'open',updated_at:String(messages.get(ticket_id))})),
          saved_tickets:[...chats.values()],has_more:false});
      } else if (payload.action === 'activity') data.tickets = payload.ticket_ids.map(ticket_id => ({
        ticket_id,available:true,reply_received:messages.get(ticket_id)>101,
        incoming_id:messages.get(ticket_id)>101 ? messages.get(ticket_id) : null,
        draft_incoming_id:messages.get(ticket_id),checked_at:Date.now()/1000}));
      else if (payload.action === 'read') {
        if (holdReads) await new Promise(resolve => heldReads.set(payload.ticket_id,resolve));
        if (readFailure === payload.ticket_id) data = {status:'error',message:'Synthetic customer-message connection unavailable.'};
        else Object.assign(data,{ticket:ticket(payload.ticket_id),review_id:'a'.repeat(32)});
      }
    } else if (path === '/api/zendesk-status') data.tickets = [];
    else if (path === '/api/run') {
      const id = payload.ticket_id, incoming = payload.automatic_incoming_id, record = chat(id);
      record.running = true; record.automatic_draft_incoming_ids.push(incoming);
      peak = Math.max(peak,++active);
      await new Promise(resolve => {
        releases.set(id,resolve);
        server.emit('fixture-run-received',payload);
      });
      active--; record.running = false; record.updated++;
      const failed = failure === id, result = failed ? undefined : text(id,incoming);
      record.turns.push({role:'assistant',status:failed?'error':'finished',text:result || 'Synthetic failure.',
        request_id:payload.request_id,incoming_id:incoming,reply_check:true,reply_check_draft:!failed});
      if (!failed) { record.draft_incoming_id = incoming; record.draft_binding = {request_id:payload.request_id}; }
      data = {status:failed?'error':'finished',route:'zendesk',ticket_id:id,ticket_chat:record,
        ticket_review:ticket(id),result,message:failed?'Synthetic failure. Review before retrying.':undefined,
        reply_check:true,reply_check_draft:!failed};
      // Older backends omit ticket_id when a pre-draft validation fails.
      if (failed) data = {status:'error',message:'Synthetic evidence expired. No draft started.'};
    } else if (/submit|send|post/.test(path) && !['options','receipts','note_receipts'].includes(payload.action)) {
      errors.push('Unexpected external mutation: ' + path);
    }
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) { res.writeHead(404);res.end();return; }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('skill-router-composer-v1:workspace:auto','Unsent operator text.');
    const original = window.setInterval.bind(window); window.discoveryTicks = [];
    window.setInterval = (fn,delay,...args) => delay===15000 && fn.toString().includes('inboxSync.sync')
      ? (window.discoveryTicks.push(fn),991) : original(fn,delay,...args);
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(url).origin
    ? route.continue() : route.abort());
  await page.goto(url);
  await page.waitForFunction(() => window.discoveryTicks.length && requestRuns.tickets?.length === 3);
  const runs = () => calls.filter(call => call.path === '/api/run');
  const tick = () => page.evaluate(() => window.discoveryTicks[0]());
  const settled = id => page.waitForFunction(id => [...requestRuns().values()].some(run => run.ticketId===id && run.state!=='running'),id);
  assert.equal(runs().length,0,'Old/unsupported service cannot silently enable background drafting');
  enabled = true;
  await page.evaluate(() => refreshRuntimeCapabilities());
  await page.waitForFunction(() => [...requestRuns().values()].filter(run => run.ticketReadPending).length===2);
  const reading = id => calls.filter(call => call.path==='/api/zendesk-review'
    && call.payload.action==='read' && call.payload.ticket_id===id).length;
  // Opening a background preflight must show a message placeholder immediately,
  // without waiting for saved chat history or starting a duplicate ticket read.
  holdHistory = true;
  await page.evaluate(() => openTicket('5123456'));
  await historyReadPending;
  await page.waitForFunction(() => document.querySelector('#ticket-review-identity').dataset.loadingTicket==='5123456');
  assert.match(await page.locator('#ticket-review-identity').textContent(),/Loading customer message/);
  assert.equal(await page.locator('#workspace-empty').isVisible(),false);
  await page.evaluate(() => { void TicketReview.instance.refreshCurrent(true); });
  assert.equal(reading('5123456'),1,'Message display shares the in-flight preflight read');
  holdHistory = false;
  for (const release of heldHistory.splice(0)) release();
  await page.evaluate(() => openTicket('5123457'));
  await page.waitForFunction(() => document.querySelector('#ticket-review-identity').dataset.loadingTicket==='5123457');
  assert.equal(reading('5123457'),1);
  // The old ticket finishes first. It must not erase the new loading feedback
  // or paint the old customer into the selected conversation.
  heldReads.get('5123456')();
  await page.waitForFunction(() => [...requestRuns().values()].some(run => run.ticketId==='5123456' && !run.ticketReadPending));
  assert.equal(await page.locator('#ticket-review-identity').getAttribute('data-loading-ticket'),'5123457');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),false);
  holdReads = false;
  heldReads.get('5123457')();
  await page.waitForFunction(() => [...requestRuns().values()].filter(run => run.stage==='Drafting…').length===2);
  await page.waitForFunction(() => document.querySelector('#ticket-incoming').dataset.ticketId==='5123457');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),true,'Customer message is readable while draft generation is still held');
  assert.equal(reading('5123457'),1,'No extra read is needed when preflight completes');
  await page.evaluate(() => openTicket('5123456'));
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-ticket-id'),'5123456','Returning to a running draft immediately restores its verified message');
  await page.evaluate(() => startNewChat(false));
  assert.equal(runs().length,2); assert.equal(peak,2);
  assert.match(await page.locator('#request-list [data-conversation-key="ticket:5123456"]').textContent(),/Drafting/);
  assert.equal(await page.evaluate(() => activeTicket),null,'Automatic drafting never selects a ticket');
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator text.');
  assert.equal(await page.locator('#ticket-inbox').evaluate(el => el.open),false);
  await tick(); assert.equal(runs().length,2,'Focus/discovery checks do not duplicate in-flight messages');
  const third = page.waitForRequest(req => req.url().endsWith('/api/run') && req.postDataJSON().ticket_id==='5123458');
  const thirdReceived = once(server,'fixture-run-received',{signal:AbortSignal.timeout(10000)});
  releases.get('5123457')(); await third; await thirdReceived; await settled('5123457');
  assert.match(await page.locator('#request-list [data-conversation-key="ticket:5123457"]').textContent(),/Draft ready/);
  assert.equal(runs().length,3); assert.equal(peak,2);
  await page.evaluate(() => openTicket('5123458'));
  await page.locator('#query').fill('Unsent follow-up for the selected ticket.');
  releases.get('5123456')(); await settled('5123456');
  assert.equal(await page.evaluate(() => activeTicket),'5123458','Other completion stays attached to its original ticket');
  releases.get('5123458')(); await settled('5123458');
  await page.waitForFunction(() => !runInFlight);
  assert.match(await page.locator('#output').textContent(),/Synthetic reply 5123458:101/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up for the selected ticket.');
  assert(runs().every(({payload}) => payload.automatic_incoming_id===101 && payload.zendesk_review_id==='a'.repeat(32)));
  await tick(); assert.equal(runs().length,3,'Completed drafts cost no additional model turn');
  // Unsent edits and composer text hold the current ticket out of the queue.
  messages.set('5123458',102); await tick(); assert.equal(runs().length,3);
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up for the selected ticket.');
  await page.locator('#query').fill('');
  await page.evaluate(() => { outputHasEdits=true;saveComposerDraft(); });
  await tick(); assert.equal(runs().length,3,'Copy-box edits also defer automatic generation');
  const newReply = page.waitForRequest(req => req.url().endsWith('/api/run') && req.postDataJSON().automatic_incoming_id===102);
  const newReplyReceived = once(server,'fixture-run-received',{signal:AbortSignal.timeout(10000)});
  await page.evaluate(() => { outputHasEdits=false;requestRuns.autoDrafts.pump(); });
  await newReply; await newReplyReceived;
  releases.get('5123458')();
  await page.waitForFunction(() => [...requestRuns().values()].filter(run => run.ticketId==='5123458' && run.state==='finished').length===2);
  assert.equal(runs().length,4,'New customer message drafts once');
  // Assignment failure is visible, with no model run or autonomous retries.
  elsewhere = '5123459'; ids.push(elsewhere); messages.set(elsewhere,101); await tick(); await settled(elsewhere);
  assert.equal(runs().length,4);
  const reads = () => calls.filter(call => call.path==='/api/zendesk-review' && call.payload.action==='read' && call.payload.ticket_id===elsewhere).length;
  const readCount = reads(); await tick(); assert.equal(reads(),readCount);
  assert(await page.evaluate(() => [...requestRuns().values()].some(run => run.ticketId==='5123459' && /Assigned elsewhere/.test(run.data.message))));
  failure = '5123460'; ids.push(failure); messages.set(failure,101);
  const waiting = page.waitForRequest(req => req.url().endsWith('/api/run') && req.postDataJSON().ticket_id==='5123460');
  const failedReceived = once(server,'fixture-run-received',{signal:AbortSignal.timeout(10000)});
  await tick(); await waiting; await failedReceived; releases.get(failure)(); await settled(failure);
  assert.equal(runs().length,5); await tick(); assert.equal(runs().length,5,'Failed attempts require manual retry');
  assert(await page.evaluate(() => [...requestRuns().values()].some(run => run.ticketId==='5123460'
    && run.data.message==='Synthetic evidence expired. No draft started.' && !run.data.reply_check_draft)),
    'An unbound early error preserves the real cause instead of inventing a cross-ticket mismatch');
  // A changed preflight message does not draft using the stale queued ID.
  mismatch = '5123461'; ids.push(mismatch); messages.set(mismatch,101); await tick(); await settled(mismatch);
  assert.equal(runs().length,5);
  await page.reload(); await page.waitForFunction(() => window.discoveryTicks.length && requestRuns.tickets?.length===6);
  await tick(); assert.equal(runs().length,5,'Reload preserves completed/failed attempt suppression');
  // A shared preflight failure remains explicit, and the next display-only
  // retry must perform a fresh read without restarting the failed draft.
  readFailure = '5123462'; ids.push(readFailure); messages.set(readFailure,101); holdReads = true;
  await tick();
  await page.waitForFunction(() => [...requestRuns().values()].some(run => run.ticketId==='5123462' && run.ticketReadPending));
  await page.evaluate(() => openTicket('5123462'));
  await page.waitForFunction(() => document.querySelector('#ticket-review-identity').dataset.loadingTicket==='5123462');
  holdReads = false; heldReads.get(readFailure)();
  await settled(readFailure);
  await page.waitForFunction(() => document.querySelector('#ticket-live-status').dataset.refreshState==='unavailable');
  assert.equal(await page.locator('#ticket-live-status').isVisible(),true,'A failed message read is not left blank or loading forever');
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false);
  assert.equal(reading(readFailure),1,'Both consumers receive the same failure');
  readFailure = null;
  await page.evaluate(() => TicketReview.instance.refreshCurrent(true));
  await page.waitForFunction(() => document.querySelector('#ticket-incoming').dataset.ticketId==='5123462');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),true);
  assert.equal(reading('5123462'),2,'Failed reads are removed from the shared in-flight map');
  assert.equal(runs().length,5,'Message recovery cannot restart drafting or send anything');
  // An unresolved reusable-source save is independent of the next message's
  // drafts. Keep its exact receipt while new follow-ups draft automatically.
  const followupTicket = '5123458';
  await page.evaluate(id => openTicket(id),followupTicket);
  const receiptLabels = {blocked:'Correction save blocked',unverified:'Correction save needs verification',
    pending:'Future-use save pending',cancelled:'Future-use save stopped'};
  for (const [index,saveStatus] of ['blocked','unverified','pending','cancelled'].entries()) {
    const incoming = 103 + index, countBefore = runs().length;
    const correction = {id:`synthetic-source-${saveStatus}`,ticketId:followupTicket,route:'zendesk',
      query:'Save the synthetic reusable correction.',state:'running',createdAt:Date.now(),updatedAt:Date.now(),
      data:{status:'finished',correction_save:{status:saveStatus,source_verified:false,
        message:`Synthetic ${saveStatus} source save remains unresolved.`}}};
    history.push(correction);
    await page.evaluate(run => requestRuns().set(run.id,run),correction);
    messages.set(followupTicket,incoming);
    await tick();
    assert.equal(runs().length,countBefore,'Active same-ticket correction work still defers drafting');
    correction.state = 'finished';
    await page.evaluate(run => requestRuns().set(run.id,run),correction);
    const nextDraft = page.waitForRequest(req => req.url().endsWith('/api/run')
      && req.postDataJSON().ticket_id===followupTicket && req.postDataJSON().automatic_incoming_id===incoming);
    // The browser request event precedes consumption of its body by the
    // synthetic server. Count only after that same request reaches the fixture.
    const receivedDraft = once(server,'fixture-run-received',{signal:AbortSignal.timeout(10000)});
    await page.evaluate(() => requestRuns.autoDrafts.pump());
    const nextRequest = (await nextDraft).postDataJSON();
    const [receivedRequest] = await receivedDraft;
    assert.equal(receivedRequest.ticket_id,followupTicket);
    assert.equal(receivedRequest.automatic_incoming_id,incoming);
    assert.equal(runs().length,countBefore+1,`${saveStatus} source save cannot block a new message draft`);
    assert.equal(nextRequest.workflow_route,'zendesk');
    assert.equal(nextRequest.ticket_correction,undefined,'Drafting cannot retry the source save');
    assert.equal(nextRequest.workflow_action,undefined,'Automatic work stays draft-only');
    await page.waitForFunction(() => document.querySelector('[data-incoming-draft]')?.textContent==='Drafting…');
    assert.equal(await page.locator('[data-incoming-draft]').isDisabled(),true);
    assert.equal(await page.locator('#ticket-incoming').isVisible(),true,'The new customer message remains readable while drafting');
    assert.equal(await page.locator('#output .copy-card').first().isVisible(),false,'Previous message drafts remain hidden during generation');
    const completed = page.waitForFunction(({id,incoming}) => [...requestRuns().values()].some(run =>
      run.ticketId===id && run.payload?.automatic_incoming_id===incoming && run.state==='finished'),
    {id:followupTicket,incoming});
    releases.get(followupTicket)(); await completed;
    await page.waitForFunction(incoming => document.querySelector('#output')?.textContent.includes(`5123458:${incoming}`),incoming);
    assert.equal(await page.locator('#correction-receipt').isVisible(),true);
    assert.match(await page.locator('#correction-receipt').innerText(),new RegExp(receiptLabels[saveStatus]));
    assert.match(await page.locator('#correction-receipt').textContent(),new RegExp(correction.data.correction_save.message));
    assert.deepEqual(await page.evaluate(id => requestRuns().get(id).data.correction_save,correction.id),
      correction.data.correction_save,'A completed draft cannot settle or replace the source-save receipt');
    await tick(); assert.equal(runs().length,countBefore+1,'Repeated polls cannot draft this follow-up twice');
  }
  const followupRuns = () => runs().filter(call=>call.payload.ticket_id===followupTicket);
  const countBeforeReopen = followupRuns().length;
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('synthetic-source-cancelled'));
  await page.evaluate(id => openTicket(id),followupTicket);
  assert.match(await page.locator('#output').textContent(),/Synthetic reply 5123458:106/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Future-use save stopped/);
  await tick(); assert.equal(followupRuns().length,countBeforeReopen,'Reopening keeps the source warning without replaying draft/save actions');
  assert.equal(calls.some(call=>['/api/preview-correction','/api/apply-correction'].includes(call.path)),false,
    'New drafts and reopening never retry a reusable-source save');
  assert.deepEqual(errors,[]);
  console.log('PASS: shared preflight, cross-ticket isolation, two-slot drafting, edit/assignment/stale guards, unresolved source-save follow-ups with retained warnings, active-correction exclusion and reload-safe duplicate suppression.');
} finally {
  for (const release of heldHistory) release();
  for (const release of heldReads.values()) release();
  for (const release of releases.values()) release();
  await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
}
