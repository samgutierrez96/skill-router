// Synthetic browser-only fixtures. No model calls, customer data or external writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const runs = ['a','b'].map((id, i) => ({id, route:'xa-notes', state:'finished',
  query:`Synthetic caller ${id}`, createdAt:Date.now()-i*1000, updatedAt:Date.now()-i*1000,
  data:{status:'finished', route:'xa-notes', result:'Synthetic saved note. Nothing posted.',
    notes_chat:{id:'fixture-session', call_id:`call-${id}`, ready:true}}}));
let finish;
const submissions = [];
const files = new Set(['index.html','sidebar.js','sidebar.css','history-view.js','conversation-view.js','thread-rail.js',
  'theme.js','theme.css','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
  'ticket-note-submit.js','automatic-corrections.js']);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      submissions.push(payload);
      finish = () => res.end(JSON.stringify({status:'finished',route:'xa-notes',
        result:'Synthetic completion. Nothing posted.',
        notes_chat:{id:'fixture-session',call_id:'new-call',ready:true}}));
      return;
    }
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'fixture-session',ready:true}}
      : {tickets:[],zendesk_project_native:true};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const composer = page.locator('#query');
  await page.goto(origin);
  await page.waitForFunction(() => requestRuns().has('b') && notesChat.ready);
  const homeDraft = 'Unsent new chat\nwith a second line';
  await composer.fill(homeDraft);
  await page.evaluate(() => showRequest('a'));
  assert.equal(await composer.inputValue(),'');
  await composer.fill('Unsent caller A');
  await page.evaluate(() => showRequest('b'));
  assert.equal(await composer.inputValue(),'');
  await composer.fill('Unsent caller B');
  await page.evaluate(() => showRequest('a'));
  assert.equal(await composer.inputValue(),'Unsent caller A');
  await page.locator('#new-request').click();
  assert.equal(await composer.inputValue(),homeDraft,'New chat restores its own unsent message');
  await page.evaluate(() => chooseWorkspace('xa-quick-slack'));
  assert.equal(await composer.inputValue(),'');
  await composer.fill('Unsent escalation');
  await page.locator('.sidebar .brand').click();
  assert.equal(await composer.inputValue(),homeDraft,'Home is navigation, not discard');
  await page.goto(origin+'/sidebar.css');
  await page.goBack();
  await page.waitForFunction(() => requestRuns().has('a') && notesChat.ready);
  assert.equal(await composer.inputValue(),homeDraft,'Draft survives leaving the application');
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('a') && notesChat.ready);
  assert.equal(await composer.inputValue(),homeDraft,'Draft survives refresh');
  await page.evaluate(() => showRequest('a'));
  assert.equal(await composer.inputValue(),'Unsent caller A');
  await page.evaluate(() => openTicket('1234567'));
  assert.equal(await composer.inputValue(),'');
  await composer.fill('Unsent ticket one');
  await page.evaluate(() => openTicket('7654321'));
  assert.equal(await composer.inputValue(),'');
  await composer.fill('Unsent ticket two');
  await page.evaluate(() => openTicket('1234567'));
  assert.equal(await composer.inputValue(),'Unsent ticket one');
  await page.locator('#new-request').click();
  assert.equal(await composer.inputValue(),homeDraft);
  assert.equal(submissions.length,0,'Restoring drafts must never submit a workflow');

  await page.locator('#submit').click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(await composer.inputValue(),'','Only the submitted draft is consumed');
  await composer.fill('Next message typed during processing');
  const id = await page.evaluate(() => [...requestRuns().values()].find(isCurrentRun).id);
  await page.locator('#new-request').click();
  assert.equal(await composer.inputValue(),'','Sent text must not return as a New chat draft');
  finish();
  await page.waitForFunction(id => requestRuns().get(id).state !== 'running', id);
  await page.evaluate(id => showRequest(id), id);
  assert.equal(await composer.inputValue(),'Next message typed during processing',
    'A background completion carries the draft to its resolved caller identity');
  await composer.press('Escape'); // Clear is intentionally hidden in the compact composer.
  assert.equal(await composer.inputValue(),'');
  await page.locator('#new-request').click();
  await page.evaluate(id => showRequest(id),id);
  assert.equal(await composer.inputValue(),'','Explicit Clear deletes only this composer draft');
  await page.evaluate(() => showRequest('b'));
  assert.equal(await composer.inputValue(),'Unsent caller B','Other chat drafts are untouched');
  // Storage can be disabled; navigation must still retain drafts in memory.
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {throw Error('Synthetic storage denied');};
    Storage.prototype.getItem = () => {throw Error('Synthetic storage denied');};
    Storage.prototype.removeItem = () => {throw Error('Synthetic storage denied');};
  });
  await composer.fill('In-memory draft');
  await page.locator('#new-request').click();
  await page.evaluate(() => showRequest('b'));
  assert.equal(await composer.inputValue(),'In-memory draft');
  assert.equal(submissions.length,1);
  assert.equal(submissions[0].query,homeDraft);
  assert.deepEqual(errors,[]);
  console.log('PASS: isolated New chat/caller/ticket/workspace drafts, navigation away, refresh, submit consumption, background caller resolution, explicit Clear and storage failure.');
} finally {
  if (finish) finish();
  await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
}
