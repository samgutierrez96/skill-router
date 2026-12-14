// Synthetic receipts and an isolated headless page. No live state or actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';

const slack = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
const receipt = {note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',
  body_sha256:'a'.repeat(64)};
const message = 'Slack delivery and OpsHub posting are confirmed from their original receipts and saved read-backs. '
  + 'The separate reusable-guidance save remains unverified. No operational action needs repeating.';
const data = {route:'xa-quick-slack',workflow_id:'synthetic-source-save',status:'partial',
  source_refresh_required:true,action_receipts_preserved:true,result:message,message,
  correction_save:{status:'blocked',source_verified:false,paths:['/synthetic/owning/SKILL.md'],
    message:'The requested future-use guidance save could not be verified.'},
  workflow:{stage:'blocked',slack_send_confirmed:true,slack_url:slack,posted_note:receipt,
    customer_url:receipt.customer_url,message}};
const now = Date.now();
const run = {id:'synthetic-source-save',route:data.route,workflowId:data.workflow_id,state:'finished',
  query:'Synthetic escalation and independent future-use guidance save.',createdAt:now,updatedAt:now,seenAt:now,data};
const frozen = JSON.stringify(run);
assert.equal(History.settledEscalationSourceSave(data),true);
assert.equal(History.pendingOutcome(data),null);
assert.equal(History.canCheckNoteStatus(run),false,'Both actions are already confirmed; no automatic case recheck');
const row = History.build([run])[0];
assert.equal(row.status,'Slack sent · Note posted');
assert.equal(History.attentionReason(row),'');
assert.equal(History.needsAttention(row),false);
assert.equal(History.filter([row],'attention').length,0);
assert.deepEqual(History.workflowChecks(row).map(item=>item.action),['slack','note']);
assert.equal(History.sourceSavePresentation(data).verified,false,'No invented guidance-save receipt');
for (const status of ['error','timeout','contract_error','needs_input','finished']) {
  assert.equal(History.status({...row,state:status==='error'?'error':'finished',run:{...run,data:{...data,status}}}),
    'Slack sent · Note posted','A source-only failure does not erase either confirmed action');
}
const guards = [
  ['no source-save outcome',{correction_save:undefined}],
  ['unpreserved historical receipts',{action_receipts_preserved:false}],
  ['no note receipt',{workflow:{...data.workflow,posted_note:undefined}}],
  ['no actual send receipt',{workflow:{...data.workflow,slack_send_confirmed:false}}],
  ['pending question',{needs_input:true,input_question:'Which caller is this?'}],
  ['retained question',{workflow:{...data.workflow,question:'Which email should remain primary?'}}],
  ['implicit question',{result:message+' Please provide the caller email.'}],
  ['connection blocker',{workflow:{...data.workflow,blocker_code:'opshub_auth_expired'}}],
  ['independent blocker',{blockers:['reaction_failed']}],
  ['reported blocker',{result:'Blocked: the requested reaction could not be added.'}],
  ['unfinished reaction',{result:message+' The reaction is unconfirmed.'}],
  ['reaction with source failure',{result:'The reaction is blocked because the source save failed.'}],
  ['cleanup with source failure',{result:'Guidance save and cleanup are blocked.'}],
  ['unfinished cleanup',{result:message+' Cleanup is blocked.'}],
  ['unfinished checkpoint',{workflow_checkpoint:{version:1,state:'partial',summary:'Reaction pending.'}}],
  ['note edit pending',{note_correction:{state:'unconfirmed'}}],
  ['draft revision pending',{draft_edit_draft:true}],
  ['recovery pending',{recovery_required:true}],
  ['post recovery pending',{post_recovery_required:true}],
  ['source-only maintenance',{response_kind:'maintenance'}],
  ['another workflow',{route:'agent-verification'}],
  ['cancelled',{status:'cancelled'}],
  ['read-back has another question',{note_status:{version:1,state:'confirmed',pending_reason:'operator_question'}}],
  ['read-back has unconfirmed delivery',{note_status:{version:1,state:'confirmed',pending_reason:'slack_delivery'}}],
];
for (const [label,change] of guards) assert.equal(History.settledEscalationSourceSave({...data,...change}),false,label);
const checked = {...data,result:'Historical output: NOT POSTED. Earlier connection failed.',
  note_status:{version:1,state:'confirmed',pending_reason:'workflow_blocker'}};
assert.equal(History.settledEscalationSourceSave(checked),true,'A confirmed read-back uses its current outcome, not historical failure prose');
assert.equal(History.settledEscalationSourceSave({...checked,message:'OpsHub note verified. Cleanup is blocked.'}),false);
assert.equal(JSON.stringify(run),frozen,'Classification never changes the saved request or receipts');

const calls = [], errors = [], runs = [run];
const server = createServer(async(req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const response = path==='/api/chat-history'?{runs,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{ready:true,id:'synthetic-ready'}}
      :{tickets:[],automatic_note_status:true,zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...response}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if (!/^[\w-]+\.(html|css|js)$/.test(file)) {res.writeHead(404);res.end();return;}
  try {
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));
  } catch {res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=createRequire(import.meta.url)('playwright');
let browser;
try {
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns().has('synthetic-source-save'));
  await page.evaluate(()=>showRequest('synthetic-source-save'));
  await page.locator('#query').fill('Unsent synthetic wording to preserve');
  for (const theme of ['light','dark']) {
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
    for (const status of ['partial','error','timeout','contract_error','needs_input']) {
      await page.evaluate(data=>displayRunResult(data,1),{...data,status});
      assert.equal(await page.locator('#workflow-heading').textContent(),'Slack sent · OpsHub note posted');
      assert.equal(await page.locator('[data-workflow-blocker]').count(),0,'No misleading action-required banner');
      assert.equal(await page.locator('#workflow-buttons button').count(),0,'No recheck, verify or posting prompt');
      assert.equal(await page.locator('#workflow-form').isVisible(),false);
      assert.equal(await page.locator('#workflow-question').textContent(),'');
      assert.equal(await page.locator('#workflow-message').isVisible(),false,'Do not duplicate the guidance warning');
      assert.equal(await page.locator('#correction-receipt summary').textContent(),'Future-use guidance save not verified');
      assert.equal(await page.locator('#correction-receipt details').first().getAttribute('open'),null);
      assert.equal(await page.locator('#correction-receipt').getAttribute('data-verified'),'false');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null,'Preserve original response, quietly collapsed');
      assert.match(await page.locator('#status').textContent(),/Slack sent.*OpsHub note posted/);
      assert.equal(await page.locator('#workflow-links a').count(),2,'Original Slack and customer links remain accessible');
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic wording to preserve');
    }
    await page.locator('#correction-receipt summary').click();
    assert.match(await page.locator('#correction-receipt').innerText(),/No case recheck is needed/);
    assert.match(await page.locator('#correction-receipt').innerText(),/synthetic\/owning\/SKILL.md/);
    await page.locator('#correction-receipt summary').click();
    if (process.env.SETTLED_SOURCE_SCREENSHOTS) await page.screenshot({path:`${process.env.SETTLED_SOURCE_SCREENSHOTS}/${theme}.png`});
  }
  const sidebar=page.locator('.conversation-row[data-conversation-key="workflow:synthetic-source-save"]');
  assert.equal(await sidebar.getAttribute('data-activity'),'');
  assert.doesNotMatch(await sidebar.innerText(),/Needs attention|Guidance needs attention/);
  assert.deepEqual(await sidebar.locator('.workflow-confirmation').evaluateAll(nodes=>nodes.map(node=>node.dataset.action)),['slack','note']);
  await page.locator('#history-filters').selectOption('attention');
  assert.equal(await sidebar.count(),0,'Finished case does not remain in the operational attention queue');
  await page.locator('#history-filters').selectOption('all');
  assert.equal(await sidebar.count(),1);
  for (const [label,change] of guards.filter(([label])=>['no note receipt','no actual send receipt','retained question','independent blocker'].includes(label))) {
    await page.evaluate(data=>displayRunResult(data,1),{...data,...change});
    assert.equal(await page.locator('[data-workflow-blocker]').count(),1,label+': preserve the real blocker');
    assert.match(await page.locator('#workflow-heading').textContent(),/Guidance needs attention/);
  }
  const body='Property Address: N/A\n\nReason for Call: Synthetic follow-up.\n\nCustomer Concerns: N/A\n\nSolution Offered: Escalated.\n\nFollow Up Link: '+slack;
  await page.evaluate(data=>displayRunResult(data,1),{...data,result:'```\n'+body+'\n```\n\n'+message});
  assert.equal(await page.locator('.copy-card pre').textContent(),body,'Keep original copyable notes');
  assert.equal(await page.locator('[data-workflow-blocker]').count(),0);
  assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic wording to preserve');
  assert.equal(calls.some(({path})=>['/api/run','/api/note-status'].includes(path)),false,'Opening and rendering require no model, action or repeated note check');
  assert.equal(JSON.stringify(run),frozen,'Do not repair or mark handled in saved customer history');
  assert.deepEqual(errors,[]);
  console.log('PASS: source-save-only failure separated from verified Slack/OpsHub outcomes, quiet details, immutable history, preserved drafts, no recheck, real blockers retained.');
} finally {await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
