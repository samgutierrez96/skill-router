// Isolated saved-workflow fixtures only. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true,attention:true};
const names='Who called—Alex Example or Jordan Example?';
const address='123 Example Ln, Example City, TX 76177';
const addressAsk=`Please confirm the property address: ${address}`;
const blocker='The lookup did not return a verified match, so the escalation and note remain pending.';
const cases=[
  {kind:'caller',question:`${names} Both profiles list this phone number.\n\nThe property lookup did not return a verified match. Please confirm the street address.`,
    labels:['Alex Example','Jordan Example','Someone else — provide the name'],answer:names+'\nJordan Example'},
  {kind:'address',question:`Jordan Example is the caller. ${addressAsk}. ${blocker}`,
    labels:['Confirm address','Enter corrected address'],answer:addressAsk+'\nConfirmed address: '+address},
  {kind:'combined',question:`${names}\n\n${addressAsk}. ${blocker}`,
    labels:['Alex Example','Jordan Example','Someone else — provide the name','Confirm address','Enter corrected address'],
    answer:names+'\nJordan Example\n\n'+addressAsk+'\nConfirmed address: '+address},
];
let savedRuns=[],complete;
const calls=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run') {
      calls.push(payload);
      complete=()=>res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
        result:'Synthetic completion. No external action performed.',needs_input:false,
        ...(payload.workflow_id?{workflow_id:payload.workflow_id,workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'}}}
          :payload.task_workflow_id?{task_workflow_id:payload.task_workflow_id,task_route:'xa-admin-account-merge'}
          :{notes_chat:{...caller,needs_input:false,attention:false}})}));
      return;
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
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation']) for(const item of cases) {
    const data={status:'partial',route:'xa-notes',notes_chat:caller,task_post_requested:true,
      needs_input:true,input_question:item.question,result:item.question+'\n\nNothing has been sent to Slack or posted to OpsHub.'};
    if(mode!=='notes') {
      delete data.notes_chat;
      Object.assign(data,mode==='task'?{route:'xa-admin-account-merge',task_workflow_id:'synthetic-task',task_route:'xa-admin-account-merge'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question:item.question}});
    }
    const row={id:'saved-'+mode+'-'+item.kind,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained caller +1 202-555-0110',data};
    savedRuns=[row];const before=calls.length,original=JSON.stringify(data);
    const open=async()=>{
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(id=>showRequest(id),row.id);
    };
    await open();
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),item.labels);
    assert.equal(calls.length,before,'Opening a saved question cannot submit');
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    const outcome=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(outcome,/did not return a verified match/);
    assert.match(outcome,/Nothing has been sent to Slack or posted to OpsHub/);
    assert.doesNotMatch(outcome,/Who called|Please confirm the property address/,'Choices are not repeated above the controls');
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    const option=page.getByRole('button',{name:item.kind==='address'?'Confirm address':'Jordan Example',exact:true});
    const stale=await option.elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));
    await stale.evaluate(button=>button.click());
    assert.equal(calls.length,before,'A detached button cannot answer another selected conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    await option.click();
    if(item.kind==='combined') {
      assert.equal(await page.getByRole('button',{name:'Confirm address',exact:true}).getAttribute('aria-pressed'),'false');
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'Selecting a caller never confirms the address');
      await page.getByRole('button',{name:'Confirm address',exact:true}).click();
    }
    assert.equal(calls.length,before,'Known-value buttons wait for explicit Submit answer');
    const submit=await page.locator('#workflow-continue').elementHandle();
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(()=>runInFlight);
    await submit.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Double submission is blocked');
    assert.equal(calls.at(-1).query,item.answer);
    assert.doesNotMatch(calls.at(-1).query,/verified match|has been sent|posted to OpsHub/,'An answer never asserts a receipt or match');
    if(mode==='notes')assert.deepEqual(calls.at(-1).notes_chat_context,{id:caller.id,call_id:caller.call_id,action:'follow_up'});
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    complete();await page.waitForFunction(()=>!runInFlight);
    await submit.evaluate(button=>button.click());assert.equal(calls.length,before+1,'Settled replies cannot replay');
    // A supplied address can be corrected, but the entry instruction is not an answer.
    if(item.kind==='address') {
      await open();const count=calls.length;
      await page.getByRole('button',{name:'Enter corrected address',exact:true}).click();
      await page.locator('#workflow-continue').click();assert.equal(calls.length,count);
      await page.locator('#workflow-buttons input').fill('456 Example Rd, Example City, TX 76177');
      await page.locator('#workflow-continue').click();await page.waitForFunction(()=>runInFlight);
      assert.match(calls.at(-1).query,/Enter corrected address: 456 Example Rd/);
      assert.doesNotMatch(calls.at(-1).query,/Confirmed address:/);
      complete();await page.waitForFunction(()=>!runInFlight);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Saved inline caller/address offers render scoped buttons in Notes, retained tasks and Escalations; unknown values, pending blockers, original data and stale/duplicate guards survive.');
} finally {
  complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
