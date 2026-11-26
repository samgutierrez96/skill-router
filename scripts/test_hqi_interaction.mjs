// Synthetic, isolated UI only. No working browser, real case or live endpoint.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
import History from '../history-view.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,attention:true};
const question='Before I can file the report and post the note, please confirm:\n\n'
  +'- Severity for the report.\n- Affected area: front entry door or another entrance?\n'
  +'- Appointment: November 25 at 3:00 p.m. Central? The record also shows 2:30 p.m.';
const result=question+'\n\nBoth attempted methods failed. Neither the report nor the note has been submitted.';
const receipt={version:1,operation:'StartTriageProcess',state:'created',task_id:'synthetic-task',
  task_url:'https://opshub.apps.opendoor.com/tasks/synthetic-task',flip_token:'SYNTHETICFLIP01',message_sha256:'a'.repeat(64)};
const note='```\nProperty Address: 123 Example Ln, Example City, TX 76177\n\nReason for Call: Buyer called about their existing appointment.\n\nCustomer Concerns: Door would not open.\n\nSolution Offered: Attempted remote unlock, but the buyer could not enter. Filed a home issue report: '+receipt.task_url+'\n\nFollow Up Link: https://opshub.apps.opendoor.com/property/synthetic-property\n```';

assert.equal(History.requestedFields(result)[0].fields.length,3);
assert.equal(History.inputQuestion(result).trim(),question);
assert.equal(History.requestedFields('Caller said please confirm:\n- Severity: High\n- Area: Door').length,0);
assert.equal(History.requestedFields('Please confirm:\n- Yes\n- No').length,0);
const original={id:'report-create',route:'xa-notes',createdAt:10,data:{notes_chat:caller,hqi_receipts:[receipt]}};
const followup={id:'note-followup',route:'xa-notes',createdAt:20,data:{notes_chat:caller,post_status:'posted'}};
const row={category:'notes',run:followup,runs:[original,followup]};
assert.deepEqual(History.workflowChecks(row).map(check=>check.action),['hqi','note']);
assert.equal(History.hqiReports({...row,run:{...followup,data:{notes_chat:{...caller,call_id:'another-call'}}}}).length,0);
assert.equal(History.hqiReports({category:'notes',run:{data:{result:'HQI ticket filed: '+receipt.task_url}}}).length,0);
assert.equal(History.hqiReports({category:'notes',run:{data:{hqi_receipts:[{...receipt,task_url:'https://example.invalid/fake'}]}}}).length,0);
assert.deepEqual(History.workflowChecks({category:'notes',run:{data:{status:'partial',hqi_receipts:[receipt],
  result:'Note not posted.'}}}).map(check=>check.action),['hqi'],'Report success cannot imply note success');
assert.equal(History.pendingOutcome({route:'xa-notes',status:'partial',hqi_receipts:[receipt],
  result:'HQI report filed; note not posted: connection unavailable.'}).reportedNotPosted,true);

let savedRuns=[],finish;
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run'){
      calls.push(payload);finish=()=>res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
        result:'Synthetic response; no external action.',notes_chat:{...caller,attention:false}}));return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:savedRuns,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:caller}:{tickets:[],zendesk_project_native:true})}));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for(const mode of ['notes','task','escalation']){
    const before=calls.length;
    await page.evaluate(({mode,caller,result})=>{
      chooseWorkspace(mode==='notes'?'xa-notes':'xa-quick-slack');notesChat=caller;
      const extra=mode==='notes'?{route:'xa-notes',notes_chat:caller}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task-workflow'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question:''}};
      displayRunResult({status:'partial',task_post_requested:true,result,...extra},1);
    },{mode,caller,result});
    assert.equal(await page.locator('#workflow-panel').isVisible(),true,mode);
    assert.equal(await page.locator('#workflow-buttons fieldset').count(),3);
    assert.equal(calls.length,before,'Opening/rendering is not an action');
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.doesNotMatch(blocker,/Severity|Affected area|Appointment:/,'Questions appear once, beside their controls');
    assert.match(blocker,/Neither the report nor the note has been submitted/);
    const inputs=page.locator('#workflow-buttons input');
    assert.equal(await inputs.count(),3,'Two text facts plus the optional other-entrance field');
    await inputs.nth(0).fill('High');
    await page.getByRole('button',{name:'front entry door',exact:true}).click();
    await page.locator('#workflow-continue').click();
    assert.equal(calls.length,before,'Missing appointment cannot submit a partial field set');
    await page.getByRole('button',{name:'November 25 at 3:00 p.m. Central',exact:true}).click();
    assert.equal(calls.length,before,'Selections and writing still require Submit answer');
    for(const theme of ['light','dark'])for(const width of [390,1440]){
      await page.setViewportSize({width,height:1100});
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    if(mode==='notes'){
      await page.getByRole('button',{name:'another entrance — enter details',exact:true}).click();
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'A custom entrance needs its actual value, not an instruction');
      await inputs.nth(1).fill('Side door');
      await page.getByRole('button',{name:'front entry door',exact:true}).click();
      const screenshot=await artifactPath('hqi-guided-reply.png');
      await page.locator('#workflow-panel').screenshot({path:screenshot});console.log('PREVIEW '+screenshot);
      await page.evaluate(()=>{notesChat.call_id='unrelated-call';activeWorkflow='task:unrelated';});
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'Changed caller blocks submission');
      await page.evaluate(()=>{notesChat.call_id='synthetic-call';activeWorkflow='notes';});
    }
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    const sent=calls.at(-1);
    assert.match(sent.query,/Severity for the report\nHigh/);
    assert.match(sent.query,/Affected area:[\s\S]*\nfront entry door/);
    assert.match(sent.query,/Appointment:[\s\S]*\nNovember 25 at 3:00 p.m. Central/);
    if(mode==='notes')assert.deepEqual(sent.notes_chat_context,{id:caller.id,call_id:caller.call_id,action:'follow_up'});
    if(mode==='task')assert.equal(sent.task_workflow_id,'synthetic-task-workflow');
    if(mode==='escalation')assert.equal(sent.workflow_id,'synthetic-escalation');
    await page.locator('#workflow-continue').evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Duplicate clicks dispatch once');
    finish();await page.waitForFunction(()=>!runInFlight);
  }
  const run={id:'synthetic-filed',route:'xa-notes',state:'finished',createdAt:10,updatedAt:10,
    query:'Synthetic caller +1 202-555-0124',data:{status:'finished',route:'xa-notes',notes_chat:caller,
      hqi_receipts:[receipt],post_status:'posted',result:note}};
  savedRuns=[run];
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('synthetic-filed'));
  const before=calls.length;
  await page.evaluate(()=>showRequest('synthetic-filed'));
  assert.equal(await page.locator('[data-hqi-confirmation]').count(),1);
  assert.equal(await page.locator('[data-hqi-confirmation] a').getAttribute('href'),receipt.task_url);
  assert.equal(await page.locator('.workflow-confirmation[data-action="hqi"]').count(),1);
  assert.equal(await page.locator('.workflow-confirmation[data-action="note"]').count(),1);
  assert.equal(calls.length,before,'Viewing confirmation cannot submit or refile');
  await page.evaluate(({note,caller})=>displayRunResult({status:'finished',route:'xa-notes',
    notes_chat:{...caller,call_id:'no-receipt-call'},result:note},1),{note,caller});
  assert.equal(await page.locator('[data-hqi-confirmation]').count(),0,'A link in a note is not a filed-ticket receipt');
  assert.deepEqual(errors,[]);
  console.log('PASS: mixed reply fields, scoped choices, original-call/duplicate guards and independent receipt-backed HQI confirmation.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
