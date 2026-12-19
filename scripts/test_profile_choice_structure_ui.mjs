// Fresh headless browser, synthetic saved/direct responses and fixture API only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const people=['closedwithalex@example.invalid','alex@callteam.example.invalid',
  'alex@riverroad.example.invalid','alex.example@brokerage.example.invalid'].map((email,i)=>({email,
    url:`https://opshub.example.invalid/customers/synthetic-${i+1}`}));
const question='Which primary email should we keep?\n'+people.map(p=>'- '+p.email).join('\n');
const heading='The phone matches four Alex Example profiles, all with 202-555-0101:';
const result=heading+'\n\n'+people.map(p=>`- [${p.email}](${p.url})`).join('\n')
  +'\n\nProperty verified. The Showami ticket and OpsHub note remain pending.\n\n'+question;
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[],complete;
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  if(path==='/api/run'){
    calls.push(payload);complete=()=>res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
      result:'Synthetic response only. No external operation performed.'}));return;
  }
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  for(const mode of ['notes','merge','verification','escalation']){
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}}
        :{route:mode==='merge'?'xa-admin-account-merge':'agent-verification',
          task_route:mode==='merge'?'xa-admin-account-merge':'agent-verification',task_workflow_id:'synthetic-'+mode})};
    const row={id:'four-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0101',data};runs=[row];
    const frozen=JSON.stringify(data),before=calls.length;
    for(const theme of ['dark','light'])for(const width of [1440,900,390]){
      await page.setViewportSize({width,height:1100});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      assert.equal(await page.locator('.profile-snapshot-row').count(),4);
      assert.match(await page.locator('#workflow-heading').innerText(),/profile/i);
      assert.deepEqual(await page.locator('.profile-snapshot-row a').evaluateAll(nodes=>nodes.map(n=>n.href)),people.map(p=>p.url));
      assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),people.map(()=>'Alex Example'));
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="email"] dd').allTextContents(),people.map(p=>p.email));
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),people.map(()=>'202-555-0101'));
      assert.equal(await page.locator('.profile-snapshot button').count(),0,'Records are not action controls');
      const blocker=await page.locator('[data-workflow-blocker] pre').textContent();
      assert.match(blocker,/Property verified.*Showami ticket and OpsHub note remain pending/);
      assert.doesNotMatch(blocker,/https:|\]\(|Which primary email/);
      for(const person of people)assert.equal(blocker.includes(person.email),false);
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),people.map(p=>p.email));
      assert.equal(await page.locator('.plain-response-text').textContent(),result);
      assert.equal(await page.locator('.original-question-response').isVisible(),false);
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
      const fit=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,
        columns:getComputedStyle(document.querySelector('.profile-snapshot-grid')).gridTemplateColumns.split(' ').length}));
      assert.equal(fit.overflow,false);assert.equal(fit.columns,width===390?1:2,'Four profiles use a balanced comparison grid');
      await page.locator('#query').fill('Unsent synthetic follow-up');
      await page.evaluate(data=>renderWorkflow(data),data);
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
      assert.equal(await page.locator('.profile-snapshot-row').count(),4);
      assert.equal(calls.length,before,'Opening/redrawing/reading never executes a workflow');
      if(mode==='escalation'&&theme==='dark'&&width===1440){
        const path=await artifactPath('four-profile-comparison.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
    }
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await page.locator('.profile-snapshot-row').count(),4,'Fresh output and saved output use the same projection');
    // A stale detached answer cannot operate a different conversation.
    const stale=await page.locator('#workflow-buttons button').first().elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await stale.evaluate(node=>node.click());
    assert.equal(calls.length,before);
    // Email choice is not identity confirmation. Both questions remain separate.
    const identity='Do all profiles belong to this caller?\n- Yes, same person\n- No, different people';
    const independent={...data,input_question:question+'\n\n'+identity,
      result:result+'\n\n'+identity,...(data.workflow?{workflow:{...data.workflow,question:question+'\n\n'+identity}}:{})};
    await page.evaluate(data=>displayRunResult(data,1),independent);
    assert.equal(await page.locator('.reply-decision').count(),2);
    assert.equal(await page.locator('.profile-snapshot-row').count(),4);
    await page.getByRole('button',{name:people[2].email,exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Yes, same person',exact:true}).getAttribute('aria-pressed'),'false');
    assert.equal(calls.length,before);
    const lastChoice=await page.getByRole('button',{name:'No, different people',exact:true}).elementHandle();
    await lastChoice.click();
    const submit=await page.locator('#workflow-continue').elementHandle();
    if(await page.locator('#workflow-continue').isVisible())await submit.click();
    await page.waitForFunction(()=>runInFlight);await lastChoice.evaluate(node=>node.click());await submit.evaluate(node=>node.click());
    assert.equal(calls.length,before+1);assert.ok(calls.at(-1).query.includes(people[2].email));
    assert.match(calls.at(-1).query,/No, different people/);
    if(mode==='notes')assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='escalation')assert.equal(calls.at(-1).workflow_id,data.workflow_id);
    else assert.equal(calls.at(-1).task_workflow_id,data.task_workflow_id);
    complete();await page.waitForFunction(()=>!runInFlight);
  }
  // Login loss and the hosted contact preview are separate decisions.
  // Reopening either step is read-only; each answer keeps its original owner.
  for (const mode of ['notes','merge','escalation']) {
    for (const [stage,prompt,answers] of [
      ['login','Should I disable the other login and complete this merge?',
        ['Yes, disable that login and merge','No, leave both accounts unchanged']],
      ['cleanup','Apply this contact cleanup to the surviving profile?',
        ['Yes, apply this exact cleanup','No, leave the contacts unchanged']]
    ]) {
      const question=prompt+'\n\n'+answers.map(answer=>'- '+answer).join('\n');
      const result=(stage==='login'?'Separate login would be disabled.':'Merge verified. Remove alternate@example.invalid only.')
        +' Note pending.\n\n'+question;
      const data={status:'partial',needs_input:true,input_question:question,result,
        ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
          :mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}}
          :{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-merge'})};
      const row={id:stage+'-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
        query:'Synthetic caller +1 202-555-0101',data};
      runs=[row];
      const before=calls.length;
      await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(id=>showRequest(id),row.id);
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),answers);
      assert.equal(calls.length,before);
      const submitted = page.waitForRequest(req=>req.url()===origin+'/api/run');
      await page.locator('#workflow-buttons button').first().click();
      if(await page.locator('#workflow-continue').isVisible() && calls.length===before
          && !await page.evaluate(()=>runInFlight))await page.locator('#workflow-continue').click();
      await page.waitForFunction(()=>runInFlight);
      await submitted;
      assert.equal(calls.length,before+1);
      const reply=calls.at(-1);
      assert.ok(reply.query.includes(answers[0]));
      if(mode==='notes')assert.equal(reply.notes_chat_context.call_id,caller.call_id);
      else if(mode==='escalation')assert.equal(reply.workflow_id,data.workflow_id);
      else assert.equal(reply.task_workflow_id,data.task_workflow_id);
      complete();await page.waitForFunction(()=>!runInFlight);
    }
  }
  // Unknown/partial layouts stay visible but safe links no longer leak syntax.
  const unsupported='Not posted. An incomplete comparison needs review.\n\n'
    +people.slice(0,2).map(p=>`- [${p.email}](${p.url})`).join('\n')
    +'\n\nLiteral <img src=x onerror=alert(1)> and [unsafe](javascript:alert(1)).\n\n'+question;
  await page.evaluate(({result,question})=>displayRunResult({route:'xa-notes',status:'partial',needs_input:true,
    notes_chat:{id:'synthetic-session',call_id:'synthetic-call'},input_question:question,result},1),{result:unsupported,question});
  assert.equal(await page.locator('.profile-snapshot').count(),0,'Never project part of a candidate set');
  assert.equal(await page.locator('[data-workflow-blocker] pre a').count(),2);
  assert.doesNotMatch(await page.locator('[data-workflow-blocker] pre').textContent(),/\]\(https:/);
  assert.match(await page.locator('[data-workflow-blocker] pre').textContent(),/incomplete comparison/);
  assert.equal(await page.locator('[data-workflow-blocker] img').count(),0);
  assert.equal(await page.locator('[data-workflow-blocker] a[href^="javascript:"]').count(),0);
  assert.equal(await page.locator('.plain-response-text').textContent(),unsupported,'The exact original evidence is never rewritten');
  assert.deepEqual(errors,[]);
  console.log(`PASS: four-profile cards and exact contacts, Notes/Merge/Verification/Escalations, both themes/three widths, saved/direct output, safe unsupported-layout links, independent decisions and retained stale/duplicate guards (${Math.round(performance.now()-started)} isolated browser ms).`);
}finally{complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
