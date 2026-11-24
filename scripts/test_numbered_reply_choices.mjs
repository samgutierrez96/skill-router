// Synthetic saved workflows and an isolated browser only; no live connections.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer, artifactPath} from './browser_fixture.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const question = '1. **Who called?**\n   - Alex Example\n   - Jordan Example\n   - Someone else — provide the name\n\n'
  + '2. Who uses the `verified phone`?\n   - Alex only\n   - Jordan only\n   - Shared by Alex and Jordan\n   - Other or unknown — explain';
const responseText = 'The current name differs from the retained identity. Posting remains blocked.\n\n'
  + 'Please answer each separately:\n\n' + question + '\n\nNothing was changed; pending actions remain paused.';
const call = {id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true,attention:true};
let savedRuns = [], complete;
const calls = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const payload = raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path === '/api/run') {
      calls.push(payload);
      complete = () => res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
        needs_input:false, result:'Synthetic response. No external action performed.',
        ...(payload.workflow_id ? {workflow_id:payload.workflow_id,workflow:{stage:'complete',
          posted_note:{note_id:'synthetic-note'},slack_url:'https://example.slack.com/archives/CTEST/p1234567890123456'}}
          : payload.task_workflow_id ? {task_workflow_id:payload.task_workflow_id,task_route:'xa-admin-account-merge'}
          : {notes_chat:{...call,needs_input:false,attention:false}})}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path === '/api/chat-history'
      ? {runs:savedRuns,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:call}
      : {tickets:[],zendesk_project_native:true})}));
    return;
  }
  if (path === '/') {
    res.setHeader('Content-Type','text/html');
    res.end(await readFile(new URL('../index.html',import.meta.url)));
    return;
  }
  res.writeHead(404);res.end();
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  for (const mode of ['notes','task','escalation']) {
    for (const mobile of [false,true]) {
      await page.setViewportSize(mobile ? {width:390,height:844} : {width:1440,height:1000});
      await page.emulateMedia({colorScheme:mobile?'light':'dark'});
      const data = {status:'partial',route:'xa-notes',needs_input:true,input_question:question,
        result:responseText,notes_chat:call,task_post_requested:true};
      if (mode !== 'notes') {
        delete data.notes_chat;
        Object.assign(data,mode === 'task'
          ? {route:'xa-admin-account-merge',task_workflow_id:'synthetic-task',task_route:'xa-admin-account-merge'}
          : {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}});
      }
      const row = {id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
        query:'Synthetic retained caller',data};
      savedRuns=[row];const before=calls.length;
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(id=>showRequest(id),row.id);
      const groups = page.locator('#workflow-buttons fieldset');
      assert.equal(await groups.count(),2,mode);
      assert.deepEqual(await groups.nth(0).getByRole('button').allTextContents(),
        ['Alex Example','Jordan Example','Someone else — provide the name']);
      assert.deepEqual(await groups.nth(1).getByRole('button').allTextContents(),
        ['Alex only','Jordan only','Shared by Alex and Jordan','Other or unknown — explain']);
      assert.equal(calls.length,before,'Opening finite choices never submits a workflow');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
      const blocker = await page.locator('[data-workflow-blocker]').textContent();
      assert.match(blocker,/Posting remains blocked/);
      assert.doesNotMatch(blocker,/Who called|Who uses|Shared by|Someone else/,'Choices do not repeat in the blocker');
      assert.equal(await page.evaluate(id=>requestRuns().get(id).data.result,row.id),responseText);

      const stale = await groups.nth(0).getByRole('button',{name:'Alex Example',exact:true}).elementHandle();
      await page.evaluate(()=>chooseWorkspace('auto'));
      await stale.evaluate(button=>button.click());
      assert.equal(calls.length,before,'A detached choice cannot answer another selected conversation');
      await page.evaluate(id=>showRequest(id),row.id);

      await groups.nth(0).getByRole('button',{name:'Alex Example',exact:true}).click();
      assert.equal(await groups.nth(1).locator('[aria-pressed="true"]').count(),0,
        'Choosing the caller does not answer phone ownership');
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'A second independent decision stays unresolved');
      await groups.nth(1).getByRole('button',{name:'Other or unknown — explain',exact:true}).click();
      assert.equal(await groups.nth(1).locator('input').isVisible(),true);
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'An unknown-value label is not a complete answer');
      await groups.nth(1).getByRole('button',{name:'Alex only',exact:true}).click();
      assert.equal(calls.length,before,'Structured choices wait for Submit answer');
      if (mode === 'escalation') {
        const screenshot=await artifactPath('numbered-choices-'+(mobile?'mobile-light':'desktop-dark')+'.png');
        await page.screenshot({path:screenshot,fullPage:true});
        console.log('Synthetic screenshot: '+screenshot);
      }
      const submit=await page.locator('#workflow-continue').elementHandle();
      await page.locator('#workflow-continue').click();
      await page.waitForFunction(()=>runInFlight);
      await submit.evaluate(button=>button.click());
      assert.equal(calls.length,before+1,'Double submission cannot duplicate the continuation');
      assert.equal(calls.at(-1).query,'Who called?\nAlex Example\n\nWho uses the verified phone?\nAlex only');
      if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
      else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
      else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
      complete();await page.waitForFunction(()=>!runInFlight);
      await submit.evaluate(button=>button.click());
      assert.equal(calls.length,before+1,'A settled continuation cannot be replayed');
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Numbered questions render independent buttons in Notes, retained tasks and Escalations; unknown values, original blockers, collapsed responses, stale selection and duplicate guards hold on desktop/mobile.');
} finally {
  complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
