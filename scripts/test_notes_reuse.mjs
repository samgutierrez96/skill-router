// Full page with synthetic session metadata; never invokes a model or connector.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const calls = [];
let notes = {id:'synthetic-notes', call_id:'synthetic-call', call_count:2, ready:true,
  context:{tokens:500, window:1000, percent:50, limit:800}};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    calls.push({path,payload});
    const data = path === '/api/notes-chat' ? {notes_chat:notes}
      : path === '/api/chat-history' ? {runs:[],preferences:{},ticket_history:[]}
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
const browser = await chromium.launch({headless:true});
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
  assert.equal(calls.filter(call => call.path === '/api/notes-chat' && call.payload.action !== 'status').length,0,'Switching workflows and New chat never prepare/reset a ready session');
  assert.equal(calls.filter(call => call.path === '/api/run').length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: Full-page workflow switching preserves notes, shows source/context changes and performs no model preparation or reset.');
} finally {await browser.close();await new Promise(resolve => server.close(resolve));}
