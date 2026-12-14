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
let savedRuns = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    if (path === '/api/run') modelCalls++;
    const data = path === '/api/ticket-chats' ? {tickets:[chat],ticket_chat:payload.ticket_id === ticket ? chat : undefined}
      : path === '/api/chat-history' ? {runs:savedRuns,preferences:{},ticket_history:[chat]}
      : path === '/api/notes-chat' ? {notes_chat:{ready:true,id:'fixture'}} : {zendesk_project_native:true};
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const files = {'/theme.css':'theme.css','/theme.js':'theme.js','/':'index.html','/history-view.js':'history-view.js','/conversation-view.js':'conversation-view.js','/thread-rail.js':'thread-rail.js','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/ticket-review.css':'ticket-review.css'};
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
  assert.equal(await page.locator('[data-context-answer]').evaluate(node=>node.tagName),'SECTION');
  assert.equal(await page.locator('[data-context-answer] pre').isVisible(),true,'Current answer remains visible beside the draft');
  await page.evaluate(() => {document.querySelector('#ticket-history').open=false;});
  assert.equal(await page.locator('[data-context-answer] pre').isVisible(),true,'Collapsing history never hides the current answer');
  await page.evaluate(number => displayRunResult({route:'zendesk',ticket_id:number,status:'contract_error',
    message:'Both draft boxes were missing.',result:'The earlier draft missed an unresolved inquiry.'},0),ticket);
  assert.equal(await page.locator('[data-incomplete-answer] pre').isVisible(),true);
  assert.match(await page.locator('[data-incomplete-answer]').textContent(),/missed an unresolved inquiry/);
  assert.equal(await page.locator('#output .copy-card textarea').first().inputValue(),'Unsaved fixture wording');
  await page.evaluate(number => displayRunResult({route:'zendesk',ticket_id:number,status:'contract_error',draft_edit:true,
    draft_edit_draft:false,message:'Both draft boxes were missing.',result:'Review did not produce new drafts.'},0),ticket);
  assert.match(await page.locator('[data-incomplete-answer]').last().textContent(),/Review did not produce new drafts/);
  assert.equal(await page.locator('#output .copy-card textarea').first().inputValue(),'Unsaved fixture wording');
  assert.equal(await page.locator('[data-draft-pending]').count(),0,'A completed response cannot retain a processing label');
  assert.equal(modelCalls,0,'History, expansion and snapshot rendering never call the model');
  await page.reload(); await page.evaluate(async number => {await openTicket(number);},ticket);
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#ticket-turns .ticket-turn').count(),6);
  assert.equal(await page.locator('[data-context-answer] pre').isVisible(),true,'Saved latest answers restore outside collapsed history');
  assert.equal(await page.locator('#ticket-turns .ticket-turn-links a').first().getAttribute('href'),related);
  if (process.env.SKILL_ROUTER_TEST_SCREENSHOT) await page.screenshot({path:process.env.SKILL_ROUTER_TEST_SCREENSHOT,fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#conversation-snapshot > details').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#output .copy-card').first().isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'No horizontal overflow on narrow screens');
  // Notes and escalations expose the same requests/revisions UI, scoped to the
  // selected caller/case, including blocked corrections, and survive reload.
  for (const route of ['xa-notes','xa-quick-slack']) {
    const prefix = route === 'xa-notes' ? 'notes' : 'workflow';
    savedRuns = [0,1].map(i => ({id:`${route}-${i}`,route,state:'finished',
      query:i ? 'Broaden the synthetic process wording.' : 'Synthetic original caller request.',
      createdAt:1793639000000 + i*1000,updatedAt:1793639000500+i*1000,
      data:{status:'finished',route,notes_chat:route === 'xa-notes' ? {id:'fixture',call_id:'caller-a'} : undefined,
        workflow_id:route === 'xa-quick-slack' ? 'case-a' : undefined,
        response_kind:i ? 'maintenance' : undefined,review_conversation_key:i ? `${prefix}:${route === 'xa-notes' ? 'caller-a' : 'case-a'}` : undefined,
        result:i ? 'Correction blocked. Nothing saved.' : 'Synthetic original result.'}}));
    savedRuns.push({id:'unrelated',route,state:'finished',query:'Unrelated caller must stay separate.',
      createdAt:1793638000000,data:{status:'finished',route,result:'Unrelated result.',
        notes_chat:{id:'fixture',call_id:'caller-b'},workflow_id:'case-b'}});
    await page.reload();
    await page.waitForFunction(id => requestRuns().has(id),`${route}-1`);
    await page.evaluate(id=>showRequest(id),`${route}-1`);
    assert.equal(await page.locator('#saved-history').isVisible(),true);
    assert.equal(await page.locator('#saved-history').evaluate(node=>node.open),false);
    assert.equal(await page.locator('#submitted-request').evaluate(node=>node.parentElement.className),'conversation-body');
    assert.equal(await page.locator('#submitted-label').textContent(),'Latest request');
    await page.locator('#view-current-thread').click();
    assert.equal(await page.locator('#saved-history').evaluate(node=>node.open),true);
    assert.equal(await page.locator('#saved-turns .ticket-turn').count(),4);
    assert.match(await page.locator('#saved-turns').textContent(),/Synthetic original caller request/);
    assert.match(await page.locator('#saved-turns').textContent(),/Broaden the synthetic process wording/);
    assert.doesNotMatch(await page.locator('#saved-turns').textContent(),/Unrelated caller/);
    // Many long requests stay inside the thread instead of stretching the page.
    await page.evaluate(() => {
      const runs = Array.from({length:30}, (_,i) => ({id:'long-'+i,query:'Synthetic request '.repeat(35),
        createdAt:Date.now()+i*1000,data:{result:'Synthetic answer '.repeat(30)}}));
      ConversationView.renderHistory(document.querySelector('#saved-turns'), {turns:ConversationView.runTurns(runs)}, [], copyText);
    });
    const threadSize = await page.locator('#saved-turns').evaluate(node=>({height:node.clientHeight, scroll:node.scrollHeight, limit:innerHeight*.48}));
    assert.ok(threadSize.scroll > threadSize.height, 'Long threads scroll internally');
    assert.ok(threadSize.height <= threadSize.limit+1, 'Thread height is bounded at normal zoom');
    await page.locator('#view-current-thread').click();
    assert.ok(await page.locator('#saved-turns').evaluate(node=>node.scrollHeight-node.clientHeight-node.scrollTop < 2),'View thread shows the latest turns');
    await page.evaluate(id=>renderSavedTurns(requestRuns().get(id)),`${route}-1`);
    await page.locator('#saved-turns .ticket-turn details summary').last().click();
    assert.match(await page.locator('#saved-turns details[open]').textContent(),/Correction blocked/);
    await page.evaluate(id=>renderSavedTurns(requestRuns().get(id)),`${route}-1`);
    assert.equal(await page.locator('#saved-turns details[open]').count(),1,'Refresh preserves expanded revision');
    await page.evaluate(()=>showRequest('unrelated'));
    assert.equal(await page.locator('#saved-history').evaluate(node=>node.open),false);
    assert.doesNotMatch(await page.locator('#saved-turns').textContent(),/Broaden the synthetic/);
  }
  assert.equal(modelCalls,0,'Reading Notes/Escalations revisions must never submit a run');
  if (process.env.SKILL_ROUTER_TEST_XA_SCREENSHOT) {
    await page.setViewportSize({width:1280,height:1000});
    await page.evaluate(()=>showRequest('xa-quick-slack-1'));
    await page.locator('#saved-history > summary').click();
    await page.screenshot({path:process.env.SKILL_ROUTER_TEST_XA_SCREENSHOT,fullPage:true});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: draft-first layout, collapsed revisions, external-only bounded context, no model calls, and draft preservation.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
