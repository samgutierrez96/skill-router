// Synthetic saved-state recovery only. No live browser, connector or model.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const prompt='No caller or property records can be verified. How would you like to continue?';
const labels=['Refresh OpsHub authentication, then recheck read-only.','Keep the escalation pending.'];
const question=prompt+'\n'+labels.map(label=>'- '+label).join('\n');
const blocker='The read-only check returned OpsHub’s expired-session error. No records were changed.';
const result=blocker+'\n\n'+question;
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,attention:true};
const authOnly={status:'finished',route:'xa-notes',result:blocker,blockers:['opshub_auth_expired']};
assert.equal(History.pendingOutcome(authOnly).question,'','An auth error is not an invented question');
assert.match(History.pendingOutcome(authOnly).headline,/Blocked.*OpsHub connection expired/);
const posted={...authOnly,post_receipt:{note_id:'synthetic-earlier'},workflow:{stage:'uncertain'}};
assert.match(History.pendingOutcome(posted).headline,/OpsHub connection expired/,'Earlier posting evidence cannot hide a current auth blocker');
assert.equal(posted.post_receipt.note_id,'synthetic-earlier');
let savedRuns=[],finish;
const calls=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('Content-Type','application/json');
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    if(path==='/api/run') {
      calls.push(payload);
      finish=()=>res.end(JSON.stringify({status:'partial',route:payload.workflow_route,
        result:blocker,blockers:['opshub_auth_expired'],
        ...(payload.workflow_id?{workflow_id:payload.workflow_id,workflow:{stage:'blocked',blocker_code:'opshub_auth_expired'}}
          :payload.task_workflow_id?{task_workflow_id:payload.task_workflow_id,task_route:'xa-admin-account-merge'}
          :{notes_chat:caller})}));return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:savedRuns,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:caller}:{tickets:[],zendesk_project_native:true})}));return;
  }
  if(path==='/') {res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1248,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation']) for(const retained of [false,true]) {
    const data={status:'partial',route:'xa-notes',notes_chat:caller,task_post_requested:true,
      result,blockers:['opshub_auth_expired'],
      ...(retained?{needs_input:true,input_question:question}:{})};
    if(mode!=='notes') {
      delete data.notes_chat;
      Object.assign(data,mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'auth-task'}
        :{route:'xa-quick-slack',workflow_id:'auth-escalation',workflow:{stage:'blocked',blocker_code:'opshub_auth_expired',
          message:blocker,...(retained?{question}:{})}});
    }
    const original=JSON.stringify(data),before=calls.length;
    assert.equal(History.pendingOutcome(data).question,question,'A transport blocker must not erase an explicit operator choice');
    assert.match(History.pendingOutcome(data).headline,/Blocked.*OpsHub connection expired/);
    const row={id:`auth-${mode}-${retained}`,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained caller +1 202-555-0110',data};
    savedRuns=[row];
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(await page.locator('#workflow-form').isVisible(),true);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    const notice=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(notice,/OpsHub connection expired/);assert.match(notice,/No records were changed/);
    assert.doesNotMatch(notice,/How would you like|Keep the escalation|Refresh OpsHub authentication/);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    assert.equal(calls.length,before,'Restoring saved choices cannot refresh auth or continue customer work');
    const stale=await page.getByRole('button',{name:labels[1],exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));
    await stale.evaluate(button=>button.click());
    assert.equal(calls.length,before,'Detached choices cannot act on a newly selected conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    const selected=await page.getByRole('button',{name:labels[1],exact:true}).elementHandle();
    await selected.click();
    await page.waitForFunction(()=>runInFlight);
    await selected.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'One choice submits at most one guarded continuation');
    assert.equal(calls.at(-1).query,labels[1]);
    if(mode==='notes')assert.deepEqual(calls.at(-1).notes_chat_context,{id:caller.id,call_id:caller.call_id,action:'follow_up'});
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'auth-task');
    else assert.equal(calls.at(-1).workflow_id,'auth-escalation');
    finish();await page.waitForFunction(()=>!runInFlight);
    assert.equal(await page.locator('#workflow-form').isVisible(),false,'A connection error alone does not invent a question');
    assert.match(await page.locator('[data-workflow-blocker]').textContent(),/OpsHub connection expired/);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Expired OpsHub sessions retain explicit choices across Notes, saved tasks and Escalations without clearing blockers, changing saved data or replaying actions.');
} finally {
  finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
