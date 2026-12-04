// Isolated synthetic workflows only. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';
import {createServer} from './browser_fixture.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');
const requirement = 'Only the required case reference remains unresolved.';
const found = 'Confirmed assessment: December 9, 2026, at 10:30 AM MST. Provider handoff confirmed; waiting for an agent.';
const choices = 'How would you like to continue?\n- Paste the existing Slack thread permalink\n- Keep pending';
const permalink = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
assert.equal(History.inputQuestion(found+'\n\n'+requirement), requirement);
assert.equal(History.inputQuestion(found+'\n\n'+requirement+'\n\n'+choices), choices);
for (const text of ['Only the Slack delivery remains unresolved.', 'The note posting outcome is still unresolved.',
  'The booking remains unresolved.', 'The send receipt remains unresolved.', 'Only the issue remains unresolved.',
  'The appointment status is still unresolved.', 'The thread delivery remains unresolved.',
  '> '+requirement, '```\n'+requirement+'\n```']) {
  assert.equal(History.inputQuestion(text), '', 'An uncertain write or quoted record is not missing input');
}
assert.equal(History.pendingOutcome({route:'xa-quick-slack',status:'finished',result:found+'\n\n'+requirement,
  workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'}}}),null,
  'A completed receipt-backed case is not reopened by historical input prose');
const caller = {id:'synthetic-session',call_id:'synthetic-call',ready:true};
let rows=[], complete;
const calls=[];
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run') {
      calls.push(payload);
      complete=()=>res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
        result:'Synthetic acknowledgement. No external actions performed.'}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:rows,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:caller}:{tickets:[],zendesk_project_native:true})}));return;
  }
  if(path==='/') {res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation']) for(const listed of [false,true]) {
    const data={status:'finished',route:'xa-notes',result:found+'\n\n'+(listed?choices:requirement),notes_chat:caller};
    if(mode!=='notes') {
      delete data.notes_chat;
      Object.assign(data,mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'uncertain',message:'No action receipt.'}});
    }
    const row={id:'synthetic-'+mode+'-'+listed,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0149',data};
    rows=[row];const before=calls.length, original=JSON.stringify(data);
    await page.goto(`http://127.0.0.1:${fixture.address().port}/`);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(calls.length,before,'Opening saved work performs no action');
    assert.equal(await page.locator('#workflow-form').isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0,
      'Missing input is not presented as an uncertain action outcome');
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    if(listed) {
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
        ['Paste the existing Slack thread permalink','Keep pending']);
      await page.getByRole('button',{name:'Paste the existing Slack thread permalink',exact:true}).click();
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'A paste instruction alone is not its value');
      await page.locator('#workflow-buttons input').fill(permalink);
    } else {
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Add missing details']);
      await page.getByRole('button',{name:'Add missing details',exact:true}).click();
      await page.locator('#workflow-reply').fill(permalink);
    }
    const submit=await page.locator('#workflow-continue').elementHandle();
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(()=>runInFlight);
    await submit.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Only one explicit answer starts a request');
    assert.match(calls.at(-1).query,/example\.slack\.com/);
    assert.doesNotMatch(calls.at(-1).query,/assessment|10:30|handoff|posted|sent/,
      'The reply does not re-request appointments or invent action receipts');
    if(mode==='notes')assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    complete();complete=null;await page.waitForFunction(()=>!runInFlight);
    await submit.evaluate(button=>button.click());assert.equal(calls.length,before+1);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Appointment retrieval handoffs retain scoped input/finite buttons across Notes, tasks and Escalations, without implicit actions or receipt claims.');
} finally {
  complete?.();await browser.close();fixture.closeAllConnections();await new Promise(resolve=>fixture.close(resolve));
}
