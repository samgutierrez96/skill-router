// Synthetic UI regressions only; no live workflows, model calls or external writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const now = Date.now();
const runs = Array.from({length:275}, (_, i) => ({
  id:`note-${i}`, route:'xa-notes', state:'finished', query:`Example caller ${i}`,
  createdAt:now-i*1000, updatedAt:now-i*1000, seenAt:now,
  data:{status:'finished', route:'xa-notes', result:`Synthetic note ${i}. Nothing posted.`,
    notes_chat:{id:'fixture-notes', call_id:`call-${i}`, ready:true}},
}));
const requests = [];
const allowed = new Set(['index.html','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','theme.js','theme.css','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    requests.push({path,payload});
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'fixture-notes',call_id:'call-0',ready:true}}
      : path === '/api/run' ? {route:'xa-notes',result:'Synthetic answer received.',notes_chat:{id:'fixture-notes',call_id:'call-0',ready:true}}
      : {tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!allowed.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const selectOutputWord = async () => {
    const point = await page.locator('#output .plain-response-text').evaluate(el => {
      const range = document.createRange();range.selectNodeContents(el);
      const rect = range.getClientRects()[0];return {x:rect.x+12,y:rect.y+rect.height/2};
    });
    await page.mouse.dblclick(point.x,point.y);
    assert.ok(await page.evaluate(()=>getSelection().toString().length),'Response text is selectable');
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelectorAll('.conversation-open').length === 275);
  if (!process.env.UI_BUG_CASE || process.env.UI_BUG_CASE === 'navigation') {
    await page.locator('.conversation-open').first().click();
    const target = page.locator('.conversation-open').filter({hasText:'Example caller 1'}).first();
    const box = await target.boundingBox();
    await page.mouse.move(box.x+20,box.y+20);
    await page.mouse.down();
    // A read/status/stream refresh can arrive between the press and release.
    await page.evaluate(() => {
      requestRuns().get('note-274').seenAt = null;
      renderRequestActivity();
    });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => [...requestRuns().values()].find(isCurrentRun)?.id),'note-1',
      'An unrelated background update must not swallow a conversation click');
    // A newly completed conversation must not move a different row under a held pointer.
    await page.mouse.move(box.x+20,box.y+20);
    await page.mouse.down();
    await page.evaluate(() => {
      requestRuns().get('note-274').updatedAt = Date.now()+1000;
      renderRequestActivity();
    });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => [...requestRuns().values()].find(isCurrentRun)?.id),'note-1',
      'Background sorting waits for the intended click');
    // A poll must not erase the focused row while navigating with the keyboard.
    await target.focus();
    await page.evaluate(() => {requestRuns().get('note-273').seenAt=null;renderRequestActivity();});
    assert.equal(await target.evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press('Enter');
    for (const width of [1012,390]) {
      await page.setViewportSize({width,height:950});
      await page.locator(width > 640 ? '#rail-history' : '#mobile-toggle').click();
      await page.locator('.conversation-open').first().click();
      assert.equal(await page.locator('.workspace').evaluate(el=>el.inert),false);
      assert.equal(await page.locator('#sidebar-backdrop').isVisible(),false);
      await page.locator('#query').fill('Typing works after switching notes');
      assert.equal(await page.locator('#query').inputValue(),'Typing works after switching notes');
      await selectOutputWord();
    }
  }
  if (!process.env.UI_BUG_CASE || process.env.UI_BUG_CASE === 'reply') {
    await page.setViewportSize({width:1012,height:1050});
    const question = 'Not posted yet. The account-merge skill requires a primary email for Alex Example: primary@example.invalid or alternate@example.invalid?';
    await page.evaluate(question => {
      showRequest('note-0');
      workflowContinue.disabled = true; // A previously viewed request was running.
      renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question,task_post_requested:true});
    },question);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
      ['primary@example.invalid','alternate@example.invalid']);
    assert.equal(await page.locator('#workflow-reply').isVisible(),false,'Listed choices keep optional text collapsed');
    await page.locator('#workflow-answer-details summary').click();
    assert.equal(await page.locator('#workflow-reply').isVisible(),true,'Custom answer remains available');
    assert.equal(await page.locator('#workflow-continue').isEnabled(),true,'Settled caller resets stale busy controls');
    if (process.env.REPLY_SCREENSHOT) await page.screenshot({path:process.env.REPLY_SCREENSHOT.replace('.png','-choices.png')});
    await page.getByRole('button',{name:'alternate@example.invalid',exact:true}).click();
    await page.waitForFunction(()=>!runInFlight);
    const submitted = requests.filter(item=>item.path==='/api/run');
    assert.equal(submitted.length,1);
    assert.equal(submitted[0].payload.query,'alternate@example.invalid');
    assert.deepEqual(submitted[0].payload.notes_chat_context,{id:'fixture-notes',call_id:'call-0',action:'follow_up'});
    await page.evaluate(() => {
      chooseWorkspace('xa-quick-slack');
      displayRunResult({status:'partial',route:'xa-quick-slack',result:'Please provide the ongoing discussion link. Nothing sent or posted.',
        workflow_id:'fixture-escalation',workflow:{stage:'prepared',message:'External actions are not confirmed.'}},1);
    });
    assert.equal(await page.locator('#workflow-reply').isVisible(),true,'Prepared escalation must not hide its reply field');
    await page.locator('#workflow-reply').fill('Synthetic unsent clarification');
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Synthetic unsent clarification');
    const original = page.locator('.original-question-response');
    assert.equal(await original.getAttribute('open'),null,'The reply box replaces the expanded duplicate response');
    await original.locator('summary').click();
    assert.equal(await page.getByRole('button',{name:'Copy response',exact:true}).count(),1,'Original responses retain their copy control when expanded');
    await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.syntheticCopied=text;}}}));
    await page.getByRole('button',{name:'Copy response',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.syntheticCopied),'Please provide the ongoing discussion link. Nothing sent or posted.');
    assert.equal(await page.evaluate(()=>currentOutput()),'Please provide the ongoing discussion link. Nothing sent or posted.',
      'Copy controls and feedback never become source-correction evidence');
    await selectOutputWord();
    // Unrelated email facts must not be turned into primary-email choices.
    for (const text of [
      'Please contact primary@example.invalid or alternate@example.invalid about the missing report.',
      'Primary email verified: primary@example.invalid. Does the remaining profile belong to alternate@example.invalid?',
      'Which profile belongs to the caller? primary@example.invalid or alternate@example.invalid?',
    ]) assert.deepEqual(await page.evaluate(text=>replyChoices(text),text),[]);
    if (process.env.REPLY_SCREENSHOT) await page.screenshot({path:process.env.REPLY_SCREENSHOT});
  }
  assert.deepEqual(errors,[]);
  assert.ok(requests.every(item=>item.path!=='/api/run' || item.payload.query==='alternate@example.invalid'));
  console.log('PASS: 275-chat click/keyboard stability during refresh, drawer typing/selection, primary-email buttons, prepared escalation reply and plain-response copy. Fixture-only HTTP.');
} finally {
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
