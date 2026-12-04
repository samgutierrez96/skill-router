// Full page with synthetic session metadata; never invokes a model or connector.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const calls = [];
let savedRuns = [];
let notes = {id:'synthetic-notes', call_id:'synthetic-call', call_count:2, ready:true,
  context:{tokens:500, window:1000, percent:50, limit:800}};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    calls.push({path,payload});
    if (path === '/api/run') {
      notes = payload.new_chat
        ? {id:'separate-notes',call_id:'separate-call',ready:true,call_count:1}
        : {...notes,id:payload.notes_chat_context.id,call_id:payload.notes_chat_context.call_id};
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({status:'finished',route:'xa-notes',notes_chat:notes,
        result:'Synthetic result. No external action performed.'})); return;
    }
    const data = path === '/api/notes-chat' ? {notes_chat:notes}
      : path === '/api/chat-history' ? {runs:savedRuns,preferences:{},ticket_history:[]}
      : {tickets:[],zendesk_project_native:true,xa_notes_session_reuse:true};
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const files = {'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js'};
  if (!files[path]) {res.writeHead(404); res.end(); return;}
  res.setHeader('Content-Type',path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => notesChat.ready);
  for (const route of ['xa-quick-slack','zendesk','xa-notes']) {
    await page.evaluate(route => chooseWorkspace(route),route);
    await page.locator('#new-request').click();
    assert.equal(await page.evaluate(() => notesChat.id),'synthetic-notes');
    assert.equal(await page.evaluate(() => notesAction),'new_call');
    assert.match(await page.locator('#notes-preparation-status').textContent(),/continuing the existing notes session/);
  }
  await page.evaluate(() => chooseWorkspace('xa-notes'));
  assert.match(await page.locator('#notes-description').textContent(),/Context: 50%/);
  await page.evaluate(() => {newChatPending = false; renderNotesChat();});
  await page.locator('#notes-follow-up').click();
  await page.evaluate(() => refreshNotesStatus());
  assert.equal(await page.evaluate(() => notesAction),'follow_up','Metadata refresh must preserve an explicit Follow-up choice');
  notes = {...notes,instructions_changed:true};
  await page.evaluate(() => refreshNotesStatus());
  assert.match(await page.locator('#notes-description').textContent(),/Saved instruction sources changed/);
  notes = {...notes,instructions_changed:false,rotation_due:true};
  await page.evaluate(() => refreshNotesStatus());
  assert.match(await page.locator('#notes-description').textContent(),/Context limit reached/);
  await page.locator('#new-request').click();
  assert.match(await page.locator('#notes-preparation-status').textContent(),/fresh session automatically at the context limit/);
  notes = {...notes,instructions_changed:true,rotation_due:false};
  await page.evaluate(() => refreshNotesStatus());
  assert.match(await page.locator('#notes-preparation-status').textContent(),/fresh session automatically with your saved corrections/);
  notes = {...notes,needs_input:true};
  await page.evaluate(() => refreshNotesStatus());
  assert.match(await page.locator('#notes-preparation-status').textContent(),/next note starts a separate session/);
  assert.match(await page.locator('#notes-preparation-status').textContent(),/previous call stays saved for verification/);
  assert.ok(await page.locator('#notes-preparation-status').isVisible());
  assert.equal(calls.filter(call => call.path === '/api/notes-chat' && call.payload.action !== 'status').length,0,'Switching workflows and New chat never prepare/reset a ready session');
  assert.equal(calls.filter(call => call.path === '/api/run').length,0);
  await page.evaluate(() => {
    notesChat = {...notesChat,attention:true,needs_input:false};
    const stopped = {id:'stopped-fixture',route:'xa-notes',query:'Synthetic stopped request\nKeep this second line exactly as submitted.',
      payload:{new_chat:true},state:'cancelled',elapsed:'1.0',createdAt:Date.now(),
      data:{status:'cancelled',route:'xa-notes',notes_chat:{...notesChat},message:'Stopped.'}};
    requestRuns().set(stopped.id,stopped); showRequest(stopped.id);
  });
  const originalText = 'Synthetic stopped request\nKeep this second line exactly as submitted.';
  async function checkCopyRequest() {
    assert.equal(await page.locator('#submitted-request').isVisible(),true);
    assert.equal(await page.locator('#submitted-request').getAttribute('open'),null,'Stopped requests also start collapsed');
    assert.equal(await page.locator('#submitted-label').textContent(),'Stopped request');
    assert.equal(await page.locator('#submitted-text').textContent(),originalText);
    await page.locator('#submitted-label').click();
    assert.equal(await page.locator('#submitted-request').getAttribute('open'),'','Clicking opens the original request');
    await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{
      configurable:true,value:{writeText:async text => {window.copiedRequest = text;}}
    }));
    await page.locator('#copy-submitted-request').click();
    assert.equal(await page.evaluate(() => window.copiedRequest),originalText);
  }
  await checkCopyRequest();
  await page.locator('#new-request').click();
  await page.locator('#query').fill('Synthetic next caller. Draft only.');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => !runInFlight && notesChat.id === 'separate-notes');
  let submissions = calls.filter(call => call.path === '/api/run');
  assert.equal(submissions.length,1);
  assert.equal(submissions[0].payload.new_chat,true);
  assert.equal(submissions[0].payload.notes_chat_context.action,'new_call');
  await page.evaluate(() => showRequest('stopped-fixture'));
  // A normal follow-up must capture the saved caller before the new output version.
  await page.locator('#query').fill('Check this saved caller. Draft only.');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => !runInFlight && notesChat.id === 'synthetic-notes');
  submissions = calls.filter(call => call.path === '/api/run');
  assert.deepEqual(submissions[1].payload.notes_chat_context,
    {id:'synthetic-notes',call_id:'synthetic-call',action:'follow_up'});
  await page.evaluate(() => showRequest('stopped-fixture'));
  await page.locator('#retry-request').click();
  await page.waitForFunction(() => !runInFlight);
  submissions = calls.filter(call => call.path === '/api/run');
  assert.equal(submissions.length,3);
  assert.equal(submissions[2].payload.new_chat,false);
  assert.equal(submissions[2].payload.notes_recovery,'verify');
  assert.equal(submissions[2].payload.query,'Verify the previous outcome without making changes.');
  assert.deepEqual(submissions[2].payload.notes_chat_context,
    {id:'synthetic-notes',call_id:'synthetic-call',action:'follow_up'});
  savedRuns = [{id:'restored-stopped',route:'xa-notes',query:originalText,state:'cancelled',
    createdAt:Date.now()-1000,updatedAt:Date.now(),
    data:{status:'cancelled',route:'xa-notes',message:'Stopped.',notes_chat:{...notes}}}];
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('restored-stopped'));
  await page.evaluate(() => showRequest('restored-stopped'));
  await checkCopyRequest();
  assert.equal(calls.filter(call => call.path === '/api/run').length,3,'Reopening and copying stopped text must not resubmit it');
  await page.evaluate(() => {submittedRequest.open = false;});
  assert.equal(await page.locator('#submitted-request').isVisible(),true,'Collapsed original requests remain discoverable');
  // Reproduce a second edit whose save request follows an output excerpt.
  notes = {id:'edited-session',call_id:'edited-call',call_count:1,ready:true,instructions_changed:true};
  await page.evaluate(notes => {
    newChatPending = false; selectedXaRoute = null; workflowMode.value = 'xa-notes';
    notesChat = notes; notesAction = 'new_call';
    const data = {status:'finished',route:'xa-notes',notes_chat:notes,result:'Synthetic edited note'};
    requestRuns().set('edited-fixture',{id:'edited-fixture',route:'xa-notes',query:'Synthetic caller',
      state:'finished',createdAt:Date.now(),data});
    showRequest('edited-fixture');
    acceptNotesResponse(data,'Synthetic first edit');
  },notes);
  const saveQuery = "The timing line is redundant. Don't mention it unless I say it. Let's save where this needs to be saved.";
  await page.locator('#query').fill(saveQuery);
  await page.locator('#query').press('Enter');
  await page.waitForFunction(() => !runInFlight);
  const savedPayload = calls.filter(call => call.path === '/api/run').at(-1).payload;
  assert.deepEqual(savedPayload.notes_chat_context,{id:'edited-session',call_id:'edited-call',action:'follow_up'});
  assert.equal(savedPayload.review_context_id,'edited-fixture');
  assert.equal(savedPayload.new_chat,false);
  assert.equal(await page.evaluate(() => conversationRows().filter(row => row.key === 'notes:edited-call').length),1);
  for (const complaint of ['this is still the incorrect website........','The link is wrong.',"That's still wrong.",
      'why didnt you attach the issue report that was filed',
      'why didnt you attacth the issue report that was filed',
      "Why didn't you include the ticket I filed?", 'look for it',
      'actually, i scheduled a showing',
      'Just want to make a correction here, use the revised appointment wording.',
      'ok thanks. post the corrected note.']) {
    await page.evaluate(() => {notesAction='new_call';});
    await page.locator('#query').fill(complaint);
    await page.locator('#query').press('Enter');
    await page.waitForFunction(() => !runInFlight);
    const payload=calls.filter(call => call.path==='/api/run').at(-1).payload;
    assert.deepEqual(payload.notes_chat_context,{id:'edited-session',call_id:'edited-call',action:'follow_up'});
    assert.ok(payload.review_context_id,'The displayed correction remains the saved anchor');
    assert.equal(await page.evaluate(() => conversationRows().filter(row=>row.key==='notes:edited-call').length),1);
    if (complaint.startsWith('why didnt')) {
      savedRuns=await page.evaluate(() => [...requestRuns().values()].map(({id,route,query,state,createdAt,data,notesChatId,notesCallId}) =>
        ({id,route,query,state,createdAt,data,notesChatId,notesCallId})));
      await page.reload();
      await page.waitForFunction(() => notesChat.ready);
      await page.evaluate(() => showRequest('edited-fixture'));
      assert.equal(await page.evaluate(() => conversationRows().filter(row=>row.key==='notes:edited-call').length),1,
        'The selected caller survives reload before the short lookup follow-up');
    }
  }
  await page.evaluate(() => displayRunResult({status:'finished',route:'xa-notes',result:'Synthetic corrected draft',
    response_kind:'maintenance',note_correction:{state:'ready',posted:false,message:'Corrected draft ready — not posted.'},
    correction_save:{status:'blocked',paths:[],message:'Synthetic ownership conflict.'}},'0.1'));
  assert.match(await page.locator('#note-correction-status').textContent(),/Corrected draft only · Not saved to OpsHub/);
  assert.match(await page.locator('#note-correction-status').textContent(),/No note was submitted/);
  assert.match(await page.locator('#correction-receipt').textContent(),/blocked/);
  assert.deepEqual(errors,[]);
  console.log('PASS: Stopped requests stay visible and copy exactly after reopening/reload, without resubmission; session reuse and recovery remain isolated.');
} finally {await browser.close();await new Promise(resolve => server.close(resolve));}
