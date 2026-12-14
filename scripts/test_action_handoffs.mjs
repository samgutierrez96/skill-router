// Synthetic history and isolated browser only. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';
const reminder = 'Draft in #synthetic-escalations — not sent. The connector blocked sending; the OpsHub note remains unposted. Send the draft, then click Post it.';
const expanded = 'The pending Slack draft is still blocked from connector sending by the previously confirmed channel restriction. Please send the existing draft in #synthetic-escalations, then say `Post it` so I can locate the sent message and complete the OpsHub note.';
const formatted = 'Profile contact cleanup is verified. The connector rejected sending to #synthetic-escalations. A draft is saved in the existing thread, not sent. Send it, then click **Post it**. The OpsHub note remains unposted.';
const handoffs = [reminder, expanded, formatted,
  'Send it, then click __Post it__.', 'Send it, then click **`Post it`**.',
  'Send the saved Slack message in `#synthetic-escalations`, then click “Post it”.',
  'Please send your pending draft manually in Slack, then type Post it.'];
const note = '```\nProperty Address: 123 Example St, Example, GA 30000\n\nReason for Call: Agent called about an inspection.\n\nCustomer Concerns: Needs an itemized list.\n\nSolution Offered: Prepared an escalation to Alex Example.\n\nFollow Up Link:\n```';
const call = {id:'synthetic-session', call_id:'synthetic-call', ready:true, attention:true};
const state = {stage:'needs_input', question:reminder, draft_id:'synthetic-draft',
  blocker_code:'mcp_externally_shared_channel_restricted', message:'Choose an answer for each question below. To check your profile edit first, type “check again”.'};
const variants = [
  {route:'xa-notes', notes_chat:call, task_post_requested:true},
  {route:'xa-admin-account-merge', task_route:'xa-admin-account-merge', task_workflow_id:'synthetic-task'},
  {route:'xa-quick-slack', workflow_id:'synthetic-escalation', workflow:state},
];
assert.equal(History.inputQuestion(reminder), '');
assert.equal(History.inputQuestion('Send it in Slack, then click Post it.'), '');
assert.equal(History.inputQuestion('Send the draft, then say `Post it`.'), '');
assert.equal(History.inputQuestion('Send this message in Slack and type Post it.'), '');
assert.match(History.inputQuestion('Please send the caller customer-page link.'), /Please send/);
for (const reminder of handoffs) for (const variant of variants) {
  const extra = {...variant, ...(variant.workflow ? {workflow:{...state, question:reminder}} : {})};
  assert.equal(History.inputQuestion(reminder), '');
  const data = {status:'finished', result:note+'\n\nThe OpsHub note remains unposted.\n\n'+reminder, needs_input:true, input_question:reminder, ...extra};
  const original = JSON.stringify(data);
  assert.equal(History.pendingOutcome(data).question, '');
  assert.equal(History.pendingOutcome(data).reportedNotPosted, true);
  assert.equal(JSON.stringify(data), original, 'Display repair never rewrites saved data');
  for (const question of ['Please provide the caller phone number.', 'Which caller is this?\n\n- Alex Example\n- Separate customer']) {
    const combined = reminder+' '+question;
    const pending = History.pendingOutcome({...data, result:note+'\n\n'+combined,
      input_question:combined, ...(data.workflow ? {workflow:{...state, question:combined}} : {})});
    assert.ok(pending.question.includes(question.replace(/\n\n/g, '\n')));
    assert.doesNotMatch(pending.question, /then click Post it/);
  }
}
for (const text of ['Please send the caller customer-page link.',
  'Please send the existing draft after confirming which caller is correct.',
  'Send the draft, then say Post it?\n- Yes\n- No',
  'Send the draft, then click **Post it**?\n- Yes\n- No']) {
  assert.ok(History.inputQuestion(text), 'Real requests and explicit choices remain questions');
}
for (const text of ['```\n'+expanded+'\n```', '> '+expanded,
  'Do not send the existing draft in #synthetic-escalations, then say Post it.',
  'The caller said "Send the existing draft in #synthetic-escalations, then say Post it."']) {
  assert.equal(History.hasManualPostHandoff(text),false,'Quoted/copyable text is not a next-step offer');
}
const {chromium} = createRequire(import.meta.url)('playwright');
let runs = [], complete;
const actions = [];
const assets = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const part of req) raw+=part;
    const payload=raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path==='/api/run') {
      actions.push(payload);
      complete=()=>res.end(JSON.stringify({status:'partial', route:'xa-quick-slack', workflow_id:'synthetic-escalation',
        workflow:{stage:'blocked',blocker_code:'reported_blocker'},result:'Blocked: synthetic connector unavailable. No note was posted.'}));
      return;
    }
    res.end(JSON.stringify({status:'finished', ...(path==='/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path==='/api/notes-chat' ? {notes_chat:call} : {tickets:[],zendesk_project_native:true})}));
    return;
  }
  const file=path==='/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage(); const errors=[];
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  for (const reminder of handoffs) for (const variant of [...variants,
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{...state,draft_id:undefined}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',blocker_code:'reported_blocker'}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'uncertain'}},
  ]) {
    const extra = {...variant, ...(variant.workflow ? {workflow:{...variant.workflow,
      question:variant.workflow.stage === 'needs_input' ? reminder : ''}} : {})};
    const data={status:'finished',result:note+'\n\nThe OpsHub note remains unposted.\n\n'+reminder,needs_input:true,input_question:reminder,...extra};
    const original=JSON.stringify(data), before=actions.length;
    runs=[{id:'saved-handoff',route:extra.route,state:'finished',query:'Synthetic retained request',createdAt:10,updatedAt:20,data}];
    await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('saved-handoff'));
    await page.evaluate(()=>showRequest('saved-handoff'));
    assert.equal(actions.length,before,'Opening stale history never posts or sends');
    assert.equal(await page.getByRole('button',{name:'Answer question',exact:true}).count(),0);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/note not posted|posting not confirmed/i);
    assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('saved-handoff').data)),original);
    if (extra.route==='xa-quick-slack') {
      assert.doesNotMatch(await page.locator('#workflow-heading').textContent(),/contact cleanup|reply needed/i);
      const post=page.getByRole('button',{name:'Post it',exact:true});
      assert.equal(await post.isVisible(),true);
      assert.equal(await page.getByRole('button',{name:'Create Slack draft',exact:true}).count(),0,
        'An explicit send-existing-draft handoff does not offer to create a duplicate draft');
      assert.match(await page.locator('#workflow-question').textContent(),/sent.*Slack|sending.*Slack/i);
      assert.equal(History.escalationReceipts(History.escalationState(data)).sent,false,
        'Offering Post it never asserts Slack delivery');
      if (reminder===expanded && !extra.workflow.draft_id && extra.workflow.stage==='needs_input') {
        const path=await artifactPath('manual-send-post-handoff.png');
        await page.screenshot({path});console.log('Preview: '+path);
      }
      const staleButton=await post.elementHandle();
      await page.evaluate(()=>chooseWorkspace('auto'));
      await staleButton.evaluate(button=>button.click());
      assert.equal(actions.length,before,'Detached actions cannot continue a different conversation');
      await page.evaluate(()=>showRequest('saved-handoff'));
      const currentButton=await post.elementHandle();
      await post.click();
      await page.waitForFunction(()=>runInFlight);
      assert.equal(actions.length,before+1);
      assert.equal(actions.at(-1).workflow_id,'synthetic-escalation');
      assert.equal(actions.at(-1).workflow_action,'post_note');
      assert.equal(actions.at(-1).chat_binding.request_id,'saved-handoff');
      await currentButton.evaluate(button=>button.click());
      assert.equal(actions.length,before+1,'Duplicate click does not replay a request');
      complete(); await page.waitForFunction(()=>!runInFlight);
      assert.match(await page.locator('[data-workflow-blocker]').innerText(),/connector unavailable/);
    } else {
      assert.equal(await page.locator('#workflow-form').isVisible(),false,'No fake answer form for Notes or retained tasks');
    }
  }
  // The operator's typed command also keeps the original saved workflow.
  runs=[{id:'typed-handoff',route:'xa-quick-slack',state:'finished',createdAt:10,updatedAt:20,
    query:'Synthetic retained request',data:{status:'finished',route:'xa-quick-slack',
      workflow_id:'synthetic-escalation',needs_input:true,input_question:formatted,
      result:note+'\n\n'+formatted,workflow:{stage:'needs_input',question:formatted}}}];
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('typed-handoff'));
  await page.evaluate(()=>showRequest('typed-handoff'));
  const beforeTyped=actions.length;
  await page.locator('#query').fill('post it');await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight);
  assert.equal(actions.length,beforeTyped+1);
  assert.equal(actions.at(-1).query,'post it');
  assert.equal(actions.at(-1).workflow_id,'synthetic-escalation');
  assert.equal(actions.at(-1).chat_binding.request_id,'typed-handoff');
  complete();await page.waitForFunction(()=>!runInFlight);
  for (const extra of [
    {needs_input:true,input_question:'Which caller is this?\n- Alex Example\n- Separate customer',
      workflow:{...state,question:'Which caller is this?\n- Alex Example\n- Separate customer'}},
    {source_refresh_required:true}, {recovery_required:true}, {post_recovery_required:true},
    {blockers:['opshub_auth_expired']},
    {workflow:{stage:'blocked',blocker_code:'opshub_auth_expired'}},
    {workflow:{stage:'blocked',blocker_code:'reported_blocker'},result:'Blocked: OpsHub access is unavailable. '+formatted},
    {workflow:{stage:'complete',posted_note:{note_id:'synthetic-existing'}}},
    {result:'```\n'+expanded+'\n```',workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
    {result:'> '+expanded,workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
  ]) {
    const data={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-escalation',
      needs_input:false,input_question:'',result:expanded,
      workflow:{stage:'integration_blocked',blocker_code:state.blocker_code},...extra};
    const before=actions.length,original=JSON.stringify(data);
    runs=[{id:'guarded-handoff',route:data.route,state:'finished',query:'Synthetic guarded request',createdAt:10,updatedAt:20,data}];
    await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('guarded-handoff'));
    await page.evaluate(()=>showRequest('guarded-handoff'));
    assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0,
      'Facts, recovery, source checks, existing receipts and quoted handoffs cannot be bypassed');
    assert.equal(actions.length,before);
    assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('guarded-handoff').data)),original);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: action handoffs never become identity questions; original blockers, real choices, note-only scope and duplicate guards survive.');
} finally {
  complete?.(); await browser.close(); server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
}
