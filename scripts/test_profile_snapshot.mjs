// Synthetic matched-profile snapshot rendering; never attach to a live browser.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const profiles = [
  {name:'Jordan Example', email:'jordan@example.invalid'},
  {name:'Jordan Exampl', email:'jordan.alt@example.invalid'},
];
const identityQuestion = 'Do both profiles belong to this agent?';
const emailQuestion = 'Which email should the caller\u2019s profile keep?';
const question = identityQuestion + '\n- Yes, same person\n- No, different people\n- I\u2019m not sure\n\n'
  + emailQuestion + '\n- ' + profiles[0].name + ': ' + profiles[0].email + '\n- '
  + profiles[1].name + ': ' + profiles[1].email + '\n- Enter a different email';
const result = 'Two profiles match the caller\u2019s number. Note not posted.\n\n' + question;
const call = {id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true,attention:true};
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
let savedRuns = [];
const calls = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(payload);
      res.end(JSON.stringify({status:'finished',route:'xa-notes',notes_chat:call,
        result:'Synthetic completion. No external action performed.'}));
      return;
    }
    const data = path === '/api/chat-history' ? {runs:savedRuns,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:call} : {tickets:[]};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
try {
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  async function open(row) {
    savedRuns = [row];
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(id => requestRuns().has(id),row.id);
    await page.evaluate(id => showRequest(id),row.id);
  }
  async function expectSnapshot(row, decisionCount) {
    const before = calls.length, original = JSON.stringify(row.data);
    await open(row);
    const card = page.locator('.profile-snapshot');
    assert.equal(await card.count(),1,'Matched profiles render once above the questions');
    assert.equal(await page.locator('#workflow-buttons > :first-child').getAttribute('class'),'profile-snapshot',
      'Snapshot is the first thing in the reply panel, before the answer groups');
    const text = await card.textContent();
    for (const profile of profiles) {
      assert.ok(text.includes(profile.name),'Snapshot names the profile: '+profile.name);
      assert.ok(text.includes(profile.email),'Snapshot shows the profile email: '+profile.email);
    }
    assert.equal(await card.locator('button').count(),0,'Snapshot is display-only, never an answer control');
    if (decisionCount) {
      assert.equal(await page.locator('.reply-decision').count(),decisionCount,'Independent questions still render');
    } else {
      assert.ok((await page.locator('#workflow-buttons button').count()) >= 2,'Choice buttons still render');
    }
    assert.equal(calls.length,before,'Opening a saved question performs no action');
    assert.equal(await page.evaluate(id => JSON.stringify(requestRuns().get(id).data),row.id),original,
      'Rendering cannot edit the original response or receipts');
  }
  for (const mode of ['notes','task','escalation']) {
    const data = {status:'partial',needs_input:true,input_question:question,result,
      ...(mode === 'notes' ? {route:'xa-notes',notes_chat:call,task_post_requested:true}
        : mode === 'task' ? {route:'xa-admin-account-merge',task_workflow_id:'synthetic-task',task_route:'xa-admin-account-merge'}
        : {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}})};
    await expectSnapshot({id:'snapshot-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0110',data},2);
    const legends = await page.locator('.reply-decision legend').allTextContents();
    assert.match(legends.join('\n'),new RegExp(identityQuestion.replace(/[?]/g,'\\?')));
    assert.match(legends.join('\n'),/Which email should the caller/);
  }
  // A single-decision phone-match list gets the same snapshot treatment.
  const singleQuestion = 'Which email belongs to the caller? Verification is paused; no case or notes were changed.';
  const singleResult = 'The phone ending 0110 matches two customer records:\n\n'
    + profiles.map(profile => '- ' + profile.name + ' \u2014 ' + profile.email).join('\n') + '\n\n' + singleQuestion;
  await expectSnapshot({id:'snapshot-single',route:'xa-notes',state:'finished',createdAt:10,updatedAt:20,
    query:'Synthetic caller +1 202-555-0110',
    data:{status:'partial',needs_input:true,input_question:singleQuestion,result:singleResult,
      route:'xa-notes',notes_chat:call,task_post_requested:true}},0);
  // The owning skill's Profile comparison lines supply role, phone and the
  // customer link. The snapshot surfaces those contact facts verbatim and
  // never the property link or seller relationship retained elsewhere.
  const richResult = 'Profile comparison\n'
    + 'Caller profile: https://opshub.example.invalid/customers/synthetic-caller \u2014 Jordan Example; jordan@example.invalid; verified caller phone +1 202-555-0110.\n'
    + 'Property seller profile: https://opshub.example.invalid/customers/synthetic-seller \u2014 Jordan Exampl; jordan.alt@example.invalid; phone not returned.\n'
    + 'Why this surfaced: the caller profile and the property\u2019s seller are distinct accounts on https://opshub.example.invalid/property/synthetic-property. Common ownership is not verified.\n\n'
    + 'Two profiles match the caller\u2019s number. Note not posted.\n\n' + question;
  await open({id:'snapshot-rich',route:'xa-notes',state:'finished',createdAt:10,updatedAt:20,
    query:'Synthetic caller +1 202-555-0110',
    data:{status:'partial',needs_input:true,input_question:question,result:richResult,
      route:'xa-notes',notes_chat:call,task_post_requested:true}});
  const richCard = page.locator('.profile-snapshot');
  assert.equal(await richCard.count(),1,'Comparison lines also render the snapshot');
  const roles = await richCard.locator('.profile-snapshot-role').allTextContents();
  assert.deepEqual(roles,['Caller profile','Property seller profile']);
  const richText = await richCard.textContent();
  assert.ok(richText.includes('+1 202-555-0110'),'Snapshot shows the stated caller phone');
  assert.ok(!richText.includes('synthetic-property'),'Property link stays out of the contact snapshot');
  const links = await richCard.locator('a').evaluateAll(nodes => nodes.map(node => node.href));
  assert.deepEqual(links,['https://opshub.example.invalid/customers/synthetic-caller',
    'https://opshub.example.invalid/customers/synthetic-seller']);
  assert.equal(await richCard.locator('button').count(),0,'Snapshot remains display-only');
  assert.equal(await page.locator('.reply-decision').count(),2,'Independent questions still render');
  // No profile-match context and no identity question: email-shaped options
  // alone never trigger a snapshot.
  const plainQuestion = 'Which email should we use?\n- Jordan Example: jordan@example.invalid\n- Jordan Exampl: jordan.alt@example.invalid';
  await open({id:'snapshot-negative',route:'xa-notes',state:'finished',createdAt:10,updatedAt:20,
    query:'Synthetic caller +1 202-555-0110',
    data:{status:'partial',needs_input:true,input_question:plainQuestion,
      result:'Choose the best contact for the follow-up. Note not posted.\n\n' + plainQuestion,
      route:'xa-notes',notes_chat:call,task_post_requested:true}});
  assert.equal(await page.locator('.profile-snapshot').count(),0,
    'No snapshot without a reported profile match or identity question');
  assert.ok((await page.locator('#workflow-buttons button').count()) >= 2,'Choices still render without the snapshot');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close(); server.close();
}
console.log('profile snapshot ok');
