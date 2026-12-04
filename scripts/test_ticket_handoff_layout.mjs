// Fresh headless browser + synthetic loopback server only; no working Chrome,
// customer data, model calls or operational connectors.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ids = ['5123456','5123457'];
const states = new Map([[ids[0],'open'],[ids[1],'solved']]);
const calls = [], errors = [];
let offline = false;
const chat = ticket_id => ({ticket_id,context_version:`version-${ticket_id}`,running:false,turns:[]});
const runs = ids.map(ticketId => ({id:`saved-${ticketId}`,route:'zendesk',ticketId,
  state:'finished',createdAt:1,updatedAt:1,seenAt:1,query:`Ticket #${ticketId}`,
  data:{status:'finished',route:'zendesk',ticket_id:ticketId,result:'Synthetic saved ticket context.'}}));
const assets = new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css',
  'history-view.js','conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {}; calls.push({path,body});
    let data = {status:'finished'};
    if (path === '/api/chat-history') Object.assign(data,{runs,preferences:{},ticket_history:ids.map(chat)});
    else if (path === '/api/ticket-chats') Object.assign(data,{tickets:ids.map(chat),ticket_chat:body.ticket_id ? chat(body.ticket_id) : undefined});
    else if (path === '/api/notes-chat') data.notes_chat = {id:'synthetic',ready:true};
    else if (path === '/api/runtime') Object.assign(data,{zendesk_project_native:true,
      selected_chat_continuity_v1:true,ticket_escalation_request_boundary_v2:true,ticket_review_read_only:true});
    else if (path === '/api/zendesk-status') data.tickets = body.ticket_ids.map(ticket_id => ({ticket_id,
      status:states.get(ticket_id),label:states.get(ticket_id).replace(/^./,c=>c.toUpperCase()),
      ownership:'yours',available:!offline}));
    else if (path === '/api/zendesk-review' && body.action === 'read') {
      data.ticket = {ticket_id:body.ticket_id,status:states.get(body.ticket_id),requester_id:42,
        requester_name:'Alex Example',incoming_id:101,checked_at:Date.now()/1000,
        latest_customer_message:{id:101,author_id:42,body:'Synthetic appointment question. '.repeat(40)}};
    } else if (path === '/api/zendesk-review') data.tickets = [];
    else if (path === '/api/run') {
      assert.equal(body.workflow_route,'xa-quick-slack');
      assert.equal(body.escalation_mode,'draft');
      assert.deepEqual(body.ticket_escalation,{ticket_id:ids[0],context_version:`version-${ids[0]}`});
      assert.equal(body.chat_binding,undefined);
      assert.equal(body.ticket_id,undefined);
      assert.equal(body.workflow_id,undefined);
      Object.assign(data,{status:'partial',route:'xa-quick-slack',workflow_id:'synthetic-escalation',
        workflow:{stage:'needs_input'},result:'Who should receive this escalation?'});
    } else if (path === '/api/zendesk-submit' && ['options','receipts','note_receipts'].includes(body.action)) {
      data.actions = [];
    } else if (!['/api/macros','/api/native-connection'].includes(path)) errors.push(`Unexpected API ${path}`);
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless:true});
try {
  const context = await browser.newContext();
  await context.route('**/*',route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  const page = await context.newPage({viewport:{width:1440,height:800}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns().size===2);
  const open = id => page.evaluate(id=>showRequest(`saved-${id}`),id);
  const header = page.locator('#ticket-header-status');
  await open(ids[1]);
  await page.waitForFunction(()=>document.querySelector('#ticket-header-status').textContent.includes('Solved'));
  await page.locator('#ticket-thread-rail').waitFor();
  assert.match(await page.locator('#ticket-thread-rail').innerText(),/Synthetic appointment question/,
    'Wide screens show the solved conversation in the single shared thread rail');
  await page.setViewportSize({width:1100,height:800});
  await page.locator('#ticket-incoming summary').waitFor();
  assert.equal(await header.isVisible(),true);
  assert.equal(await header.getAttribute('data-ticket-tone'),'resolved');
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollTop),0);
  assert.ok((await header.boundingBox()).y<150,'Completion is visible above the scrolling body');
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').isVisible(),false);
  assert.ok((await page.locator('#ticket-incoming').boundingBox()).height<130,'Solved message is a compact preview');
  if(process.env.TICKET_HANDOFF_SCREENSHOT)await page.screenshot({path:`${process.env.TICKET_HANDOFF_SCREENSHOT}-solved.png`});
  await page.locator('#ticket-incoming summary').click();
  await page.evaluate(()=>TicketReview.instance.refreshActions());
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),true,'Manual expansion is retained');
  await open(ids[0]);
  await page.locator('#ticket-incoming [data-incoming-draft]').waitFor();
  assert.match(await header.textContent(),/Open/);
  assert.equal(await page.locator('#ticket-incoming details').evaluate(el=>el.open),false);
  assert.ok((await page.locator('#ticket-incoming').boundingBox()).height<240,'Undrafted reply is compact too');
  // A solve discovered by the status poll must hide stale-preview drafting.
  states.set(ids[0],'closed');
  await page.evaluate(()=>refreshTicketStatuses(true));
  assert.match(await header.textContent(),/Closed/);
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').isVisible(),false);
  offline = true; await page.evaluate(()=>refreshTicketStatuses(true));
  assert.equal(await header.getAttribute('data-ticket-tone'),'unknown','An unavailable read cannot certify completion');
  offline = false; states.set(ids[0],'open'); await page.evaluate(()=>refreshTicketStatuses(true));
  for (const width of [1440,390]) for (const theme of ['light','dark']) {
    await page.setViewportSize({width,height:800});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.waitForFunction(()=>document.querySelector('#ticket-incoming details').open===false);
    assert.equal(await header.isVisible(),true);
    if(process.env.TICKET_HANDOFF_SCREENSHOT)await page.screenshot({path:`${process.env.TICKET_HANDOFF_SCREENSHOT}-${width}-${theme}.png`});
    assert.equal(await page.locator('.workspace-header').evaluate(el=>el.scrollWidth>el.clientWidth),false,`${width} ${theme}: header fits`);
  }
  assert.equal(calls.some(call=>call.path==='/api/run'),false,'Opening, expanding and checking never start work');
  await page.locator('#query').fill('Escalate this.');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.route==='xa-quick-slack'&&run.state!=='running'));
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1);
  const escalation = await page.evaluate(()=>{
    const run = [...requestRuns().values()].find(run=>run.route==='xa-quick-slack');
    return {origin:run.origin_workflow_id,ticket:run.ticketId,workflow:run.data?.workflow_id};
  });
  assert.equal(escalation.origin,undefined,'New escalation cannot inherit the old ticket conversation');
  assert.equal(escalation.ticket,null);
  assert.equal(escalation.workflow,'synthetic-escalation');
  assert.deepEqual(errors,[]);
  console.log('PASS: selected-ticket Escalate this uses a separate draft handoff; compact messages, top-level completion, manual expansion, status refresh/offline and narrow/dark layouts; isolated fixtures only.');
} finally {
  await browser.close(); server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
}
