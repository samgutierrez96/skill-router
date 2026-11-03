// Real-browser, synthetic-only test: opening old work is display-only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ticket = '5123456';
const related = 'https://opendoor.zendesk.com/agent/tickets/5123457';
const draft = '```\nCurrent fixture draft\n```\n\n```\nCurrent fixture note\n```';
const chat = {ticket_id:ticket,has_session:true,instruction_mode:'project-native-v1',updated:1,turn_count:6,
  turns:[
    {role:'user',text:'First request about the fixture appointment',at:1793638800,request_id:'first'},
    {role:'assistant',text:'```\nOlder draft\n```\n\n```\nContinue in '+related+'\n```',status:'finished',at:1793638801,request_id:'first'},
    {role:'user',text:'Please make a second change',at:1793638900,request_id:'second'},
    {role:'assistant',text:draft,status:'finished',at:1793638901,request_id:'second'},
    {role:'user',text:'what was she replying to?',at:1793639000,request_id:'third'},
    {role:'assistant',text:'She was answering the appointment question.',status:'finished',context_only:true,at:1793639001,request_id:'third'},
  ], conversation_snapshot:{ticket_id:ticket,checked_at:'2026-11-02T18:00:00Z',gaps:['Other channels may be missing.'],messages:[
    {id:'1',source:'opshub',url:'https://opshub.apps.opendoor.com/customers/fixture-customer',at:'2026-11-02T17:00:00Z',channel:'sms',direction:'outbound',actor:'Support',body:'Can you keep the appointment today?'},
    {id:'2',source:'zendesk',url:'https://opendoor.zendesk.com/agent/tickets/'+ticket,at:'2026-11-02T17:01:00Z',channel:'sms',direction:'inbound',actor:'Fixture customer',body:'No not today'},
  ]}};
let modelCalls = 0;
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    if (path === '/api/run') modelCalls++;
    const data = path === '/api/ticket-chats' ? {tickets:[chat],ticket_chat:payload.ticket_id === ticket ? chat : undefined}
      : path === '/api/chat-history' ? {runs:[],preferences:{},ticket_history:[chat]}
      : path === '/api/notes-chat' ? {notes_chat:{ready:true,id:'fixture'}} : {zendesk_project_native:true};
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const files = {'/':'index.html','/history-view.js':'history-view.js','/conversation-view.js':'conversation-view.js','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+files[path],import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.SKILL_ROUTER_TEST_CHROME ? {executablePath:process.env.SKILL_ROUTER_TEST_CHROME} : {})});
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.evaluate(async number => { await openTicket(number); },ticket);
  assert.equal(await page.locator('#ticket-history').evaluate(node => node.parentElement.className),'conversation-body');
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#output').evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector('#conversation-snapshot')) & Node.DOCUMENT_POSITION_FOLLOWING)),true);
  assert.equal(await page.locator('#output').evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector('#ticket-history')) & Node.DOCUMENT_POSITION_FOLLOWING)),true);
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),true);
  const draftBounds = await page.locator('#output .copy-card').first().boundingBox();
  assert.ok(draftBounds.y < 550,'Draft is above the fold, not behind history');
  await page.locator('#ticket-history > summary').click();
  assert.equal(await page.locator('#ticket-turns .ticket-turn').count(),6);
  assert.match(await page.locator('#ticket-turns').textContent(),/First request/);
  assert.match(await page.locator('#ticket-turns').textContent(),/second change/);
  assert.equal(await page.locator('#ticket-turns .ticket-turn-links a').first().getAttribute('href'),related);
  await page.locator('#ticket-turns .ticket-turn details summary').first().click();
  assert.match(await page.locator('#ticket-turns .ticket-turn details[open]').textContent(),/Older draft/);
  assert.doesNotMatch(await page.locator('#conversation-snapshot').textContent(),/No not today/);
  await page.locator('#conversation-snapshot > details > summary').click();
  assert.equal(await page.locator('.snapshot-message').first().isVisible(),true);
  assert.match(await page.locator('#conversation-snapshot').textContent(),/Can you keep the appointment today/);
  assert.match(await page.locator('#conversation-snapshot').textContent(),/Other channels may be missing/);
  // Refreshes preserve an explicitly opened panel; current-ticket comments and
  // gaps alone never produce a snapshot. Other-ticket context remains linked.
  await page.evaluate(value => ConversationView.renderSnapshot(document.querySelector('#conversation-snapshot'), value.conversation_snapshot, value.ticket_id),chat);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),true);
  for (const snapshot of [null, {...chat.conversation_snapshot,messages:[]},
    {...chat.conversation_snapshot,messages:[chat.conversation_snapshot.messages[1]]},
    {...chat.conversation_snapshot,ticket_id:'5999999'}]) {
    await page.evaluate(({snapshot,ticket}) => ConversationView.renderSnapshot(document.querySelector('#conversation-snapshot'),snapshot,ticket),{snapshot,ticket});
    assert.equal(await page.locator('#conversation-snapshot').isVisible(),false);
    assert.equal(await page.locator('#conversation-snapshot').textContent(),'');
  }
  await page.evaluate(({chat,related}) => ConversationView.renderSnapshot(document.querySelector('#conversation-snapshot'),
    {...chat.conversation_snapshot,messages:[{...chat.conversation_snapshot.messages[1],url:related}]},chat.ticket_id),{chat,related});
  assert.equal(await page.locator('#conversation-snapshot a').getAttribute('href'),related);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  // Long external histories are bounded within their own scrolling panel.
  await page.evaluate(value => ConversationView.renderSnapshot(document.querySelector('#conversation-snapshot'),
    {...value.conversation_snapshot,messages:Array.from({length:10},(_,i)=>({...value.conversation_snapshot.messages[0],id:String(i),body:'Fixture communication. '.repeat(100)}))},value.ticket_id),chat);
  await page.locator('#conversation-snapshot > details > summary').click();
  assert.ok(await page.locator('.snapshot-messages').evaluate(node=>node.scrollHeight > node.clientHeight));
  assert.equal(await page.locator('.snapshot-messages > .snapshot-message').count(),6);
  assert.match(await page.locator('.snapshot-messages > details > summary').textContent(),/Earlier retrieved messages \(4\)/);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  // Context answers and repeated history rendering preserve an unsaved editor.
  await page.locator('#output .copy-card').first().locator('summary').click();
  await page.locator('#output .copy-card').first().getByRole('button',{name:'Edit',exact:true}).click();
  await page.locator('#output .copy-card textarea').first().fill('Unsaved fixture wording');
  await page.evaluate(number => displayRunResult({route:'zendesk',ticket_id:number,status:'finished',context_only:true,
    result:'Historical explanation '+ 'https://opendoor.zendesk.com/agent/tickets/5123457'},0),ticket);
  assert.equal(await page.locator('#output .copy-card textarea').first().inputValue(),'Unsaved fixture wording');
  assert.match(await page.locator('[data-context-answer]').textContent(),/Draft preserved/);
  assert.equal(modelCalls,0,'History, expansion and snapshot rendering never call the model');
  await page.reload(); await page.evaluate(async number => {await openTicket(number);},ticket);
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#ticket-turns .ticket-turn').count(),6);
  assert.equal(await page.locator('#ticket-turns .ticket-turn-links a').first().getAttribute('href'),related);
  if (process.env.SKILL_ROUTER_TEST_SCREENSHOT) await page.screenshot({path:process.env.SKILL_ROUTER_TEST_SCREENSHOT,fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'No horizontal overflow on narrow screens');
  assert.deepEqual(errors,[]);
  console.log('PASS: draft-first layout, collapsed revisions, external-only bounded context, no model calls, and draft preservation.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
