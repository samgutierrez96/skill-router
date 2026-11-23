// Synthetic historical queue failures; no model, live tickets, sends or posts.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const now = Date.now();
const freshDraft = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const chats = ['5123456','5123457','5123458'].map((ticket_id, i) => ({
  ticket_id, has_session:i === 1, instruction_mode:'project-native-v1', running:false,
  updated:now / 1000, turn_count:2, turns:[{role:'user',text:`Ticket #${ticket_id}`},
    {role:'assistant',status:i === 1 ? 'contract_error' : 'needs_input',
      text:i === 1 ? 'Ready. Please send a ticket ID.' : 'Project instructions changed while waiting.'}],
}));
// History intentionally omits ticket_chat, as the real durable history does.
const runs = chats.map((chat, i) => ({id:`blocked-${i}`, ticketId:chat.ticket_id,
  route:'zendesk', query:`Ticket #${chat.ticket_id}`, createdAt:now+i, updatedAt:now+i,
  state:i === 1 ? 'error' : 'finished', seenAt:now,
  data:{route:'zendesk',ticket_id:chat.ticket_id,status:i === 1 ? 'contract_error' : 'needs_input',
    ...(i === 1 ? {} : {needs_clean_session:true,turn_submitted:false}),
    message:i === 1 ? 'Missing customer reply and internal note.' : 'Instructions changed while waiting.'}}));
// A stale-session ticket with an existing draft must retain that pair.
chats[2].has_session = true;
chats[2].turns.unshift({role:'assistant',status:'finished',text:freshDraft});
const requests = [];
let finish;
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body=''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    requests.push({path,payload});
    if (path === '/api/run') {
      const chat = chats.find(chat => chat.ticket_id === payload.ticket_id);
      await new Promise(resolve => {finish=resolve;});
      chat.turns.push({role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,text:freshDraft});
      chat.turn_count = chat.turns.length;
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({status:'finished',route:'zendesk',ticket_id:chat.ticket_id,
        ticket_chat:chat,reply_check:true,reply_check_draft:true,result:freshDraft}));
      return;
    }
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:chats}
      : path === '/api/ticket-chats' ? {tickets:chats,ticket_chat:chats.find(chat => chat.ticket_id === payload.ticket_id)}
      : path === '/api/notes-chat' ? {notes_chat:{id:'synthetic',ready:true}}
      : {zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));
    return;
  }
  const files={'/':'index.html','/history-view.js':'history-view.js','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1100,height:900}});
  const errors=[];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row').length === 3);
  for (let i=0;i<3;i++) {
    await page.evaluate(id => showRequest(id),`blocked-${i}`);
    // Let the asynchronous ticket refresh complete; it used to erase the notice.
    await page.waitForFunction(id => document.querySelector('#ticket-history-label').textContent.includes(id),chats[i].ticket_id);
    assert.equal(await page.locator('#clean-session-notice').isVisible(),true);
    assert.equal(await page.locator('#clean-session-draft').isVisible(),true);
    assert.equal(await page.locator('#clean-session-open').isVisible(),i === 2);
    assert.match(await page.locator('#clean-session-message').textContent(),i === 2 ? /View your saved draft/ : /draft isn’t ready yet/);
    if (i === 2) assert.equal(await page.locator('#output .copy-card').count(),2);
  }
  assert.equal(requests.filter(request => request.path === '/api/run').length,0,'Opening failures never replays work');
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row').length === 3);
  await page.evaluate(() => showRequest('blocked-0'));
  await page.waitForFunction(() => document.querySelector('#ticket-history-label').textContent.includes('5123456'));
  assert.equal(await page.locator('#clean-session-notice').isVisible(),true,'Recovery survives a reload without a saved ticket_chat');
  // No cached chat at all must still produce an identity-specific visible notice.
  await page.evaluate(() => {requestRuns.ticketHistory=[];cleanTicketChat={ticket_id:'5999999'};
    displayRunResult({route:'zendesk',ticket_id:'5123456',status:'needs_input',needs_clean_session:true,message:'Changed.'},1);});
  assert.equal(await page.locator('#clean-session-ticket').getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123456');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,'Recovery controls fit a narrow viewport');
  await page.setViewportSize({width:1100,height:900});
  await page.screenshot({path:await artifactPath('ticket-queue-recovery.png'),fullPage:true});
  await page.locator('#clean-session-draft').click();
  await page.waitForFunction(() => document.querySelector('#submit').disabled);
  await page.evaluate(() => document.querySelector('#clean-session-draft').click());
  for (let i=0;i<100 && !finish;i++) await new Promise(resolve => setTimeout(resolve,10));
  assert.ok(finish,'Explicit recovery must start a request');
  const submitted=requests.filter(request => request.path === '/api/run');
  assert.equal(submitted.length,1,'Double click does not submit twice');
  assert.equal(submitted[0].payload.ticket_id,'5123456');
  assert.match(submitted[0].payload.query,/Draft only: do not send, post, update records, or repeat previous actions/);
  assert.equal(submitted[0].payload.ticket_correction,undefined);
  finish();
  await page.waitForFunction(() => !document.querySelector('#submit').disabled);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.equal(await page.locator('#clean-session-notice').isVisible(),false,'Successful new drafts clear the old warning');
  // A selected ticket error must use its own retained conversation, not the
  // non-ticket Resume guard that used to reject a bare proceed command.
  await page.evaluate(()=>showRequest('blocked-1'));
  await page.waitForFunction(()=>document.querySelector('#ticket-history-label').textContent.includes('5123457'));
  finish=null;
  await page.locator('#query').fill('proceed');
  await page.locator('#submit').click();
  for(let i=0;i<100&&!finish;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(finish,'One-word continuation of a selected errored ticket must reach its retained workflow');
  const continuation=requests.filter(request=>request.path==='/api/run');
  assert.equal(continuation.length,2);
  assert.equal(continuation[1].payload.ticket_id,'5123457');
  assert.equal(continuation[1].payload.query,'proceed');
  assert.equal(continuation[1].payload.workflow_resume,undefined,'Zendesk never borrows a non-ticket workflow identity');
  assert.equal(continuation[1].payload.chat_binding.original_workflow_id,'ticket:5123457');
  finish();await page.waitForFunction(()=>!runInFlight);
  assert.deepEqual(errors,[]);
  console.log('PASS: queue/format failures retain recovery after refresh/reload; correct ticket without cache; drafts preserved; one explicit draft-only recovery; no automatic replay.');
} finally {
  finish?.();await browser.close();await new Promise(resolve => server.close(resolve));
}
