// Isolated synthetic page: never attach to working Chrome or call live services.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';

const now = Date.now();
const cases = [
  ['both','xa-quick-slack',{workflow:{stage:'complete',slack_url:'https://example.slack.com/archives/CTEST/p123',posted_note:{note_id:'synthetic'}}},['slack','note']],
  ['slack-only','xa-quick-slack',{workflow:{stage:'slack_sent',slack_url:'https://example.slack.com/archives/CTEST/p123'}},['slack']],
  ['note-only','xa-quick-slack',{workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}},['note']],
  ['posted','xa-notes',{post_status:'posted'},['note']],
  ['already-posted','xa-notes',{post_status:'already_posted'},['note']],
  ['receipt','xa-notes',{post_receipt:{note_id:'synthetic'}},['note']],
  ['draft','xa-notes',{result:'OpsHub note posted. Slack sent.'},[]],
  ['unconfirmed','xa-quick-slack',{workflow:{stage:'complete',note_id:'synthetic'}},[]],
  ['slack-draft','xa-quick-slack',{workflow:{stage:'drafted',draft_id:'synthetic',slack_url:'https://example.slack.com/archives/CTEST/p123'}},[]],
  ['pending-ticket','xa-quick-slack',{workflow_id:'pending-ticket',result:'--- WORKFLOW TICKET ---\n\nSynthetic fields.\n\nTicket prepared, not submitted; OpsHub note not posted.',
    workflow:{stage:'slack_sent',slack_url:'https://example.slack.com/archives/CTEST/p123'}},[]],
  ['blocked','xa-notes',{status:'needs_input',task_post_requested:true,result:'NOT POSTED. Please confirm identity.'},[]],
  ['source-changed','xa-quick-slack',{source_refresh_required:true,workflow:{stage:'complete',posted_note:{note_id:'old'}}},[]],
  ['correction','xa-notes',{note_correction:{state:'ready'},post_receipt:{note_id:'earlier'}},['note']],
];
const runs = cases.map(([id,route,data]) => ({id,route,state:'finished',query:`Synthetic ${id}`,
  workflowId:route === 'xa-quick-slack' ? id : undefined,
  data:{route,status:'finished',...data},createdAt:now,updatedAt:now,seenAt:now}));
for (const [index,fixture] of cases.entries()) {
  const row = {category:fixture[1] === 'xa-notes' ? 'notes' : 'escalations',run:runs[index]};
  const before = JSON.stringify(row);
  assert.deepEqual(History.workflowChecks(row).map(check => check.action),fixture[3],fixture[0]);
  assert.equal(JSON.stringify(row),before,'Rendering never changes action state');
}
assert.deepEqual(History.workflowChecks({category:'zendesk',run:{data:{post_status:'posted'}}}),[]);

const calls = [], errors = [];
const server = createServer(async(req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {}; calls.push({path,payload});
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{ready:true,id:'synthetic'}}
      : {tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!/^[\w-]+\.(html|css|js)$/.test(file)) {res.writeHead(404);res.end();return;}
  try {
    res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));
  } catch {res.writeHead(404);res.end();}
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  const {chromium} = createRequire(import.meta.url)('playwright');
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(count => document.querySelectorAll('.conversation-row').length === count,cases.length);
  for (const [id,route,,expected] of cases) {
    const key = route === 'xa-notes' ? `notes:${id}` : `workflow:${id}`;
    const row = page.locator(`[data-conversation-key="${key}"]`);
    assert.deepEqual(await row.locator('.workflow-confirmation').evaluateAll(nodes => nodes.map(node => node.dataset.action)),expected,id);
    for (const badge of await row.locator('.workflow-confirmation').all()) {
      assert.match(await badge.textContent(),/^✓/);
      assert.match(await badge.evaluate(node => getComputedStyle(node).display),/^(inline-)?flex$/);
      assert.equal(await badge.evaluate(node => getComputedStyle(node).borderRadius),'999px');
    }
  }
  const slackRow = page.locator('[data-conversation-key="workflow:slack-only"]');
  const pendingRun = runs.find(run => run.id === 'pending-ticket');
  const pendingSnapshot = JSON.stringify(pendingRun);
  await page.evaluate(data => {chooseWorkspace('xa-quick-slack');displayRunResult(data,1);},pendingRun.data);
  assert.match(await page.locator('#workflow-heading').textContent(),/Escalation ready.*OpsHub note pending/);
  assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/Slack sent|Slack message sent/);
  assert.doesNotMatch(await page.locator('#status').textContent(),/Slack sent/);
  assert.equal(await page.locator('#workflow-buttons').getByRole('button',{name:'Post it',exact:true}).isVisible(),true);
  assert.equal(await page.locator('#workflow-links').getByText('Open Slack message').count(),0);
  assert.equal(JSON.stringify(pendingRun),pendingSnapshot,'Legacy presentation never mutates saved ticket state');
  assert.match(await slackRow.textContent(),/Posting unconfirmed/,'Slack success must not hide the pending note');
  assert.match(await page.locator('[data-conversation-key="notes:blocked"]').textContent(),/Not posted \(reported\)/);
  assert.match(await page.locator('[data-conversation-key="notes:correction"] .workflow-confirmation').textContent(),/Earlier note posted/);
  assert.match(await page.locator('[data-conversation-key="notes:correction"]').textContent(),/Corrected draft · Not posted/);
  // Receipt changes must invalidate the row even if status/request ID stay unchanged.
  await page.evaluate(() => {
    const run = [...requestRuns().values()].find(run => run.id === 'blocked');
    run.data.workflow = {stage:'slack_sent',slack_url:'https://example.slack.com/archives/CTEST/p123'};
    renderRequestActivity();
  });
  assert.equal(await page.locator('[data-conversation-key="notes:blocked"] .workflow-confirmation[data-action="slack"]').count(),1);
  await page.locator('#sidebar-resizer').focus(); await page.keyboard.press('Home');
  assert.equal(await slackRow.locator('.workflow-confirmations').evaluate(node => node.scrollWidth <= node.clientWidth),true,'Checks fit the minimum sidebar width');
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(({path}) => /run|send|submit/.test(path) && path !== '/api/runtime'),false);
  assert.equal(calls.some(({payload}) => payload.action && !['status','mark_read','discover','options','receipts','note_receipts'].includes(payload.action)),false);
  console.log('PASS: independent sidebar Slack/note checkmarks, note-only receipts, pending blockers, stale/prose safeguards, receipt refresh and narrow layout.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
