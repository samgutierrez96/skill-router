// Synthetic prose-only reviews in an isolated browser, never live Chrome/state.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const question='Which caller details should this workflow use?';
const options=['Keep Alex Example and the corrected 202-555-0110',
  'Use retained 202-555-0101, leaving the identity conflict unresolved'];
const context='Read-only reconciliation confirms both profiles still exist. The saved history records no submitted merge, Slack send, or OpsHub post. The current note checks found no matching escalation note.\n\n'
  +'One conflict blocks continuation: the retained caller phone is 202-555-0101, but the saved correction selected Alex Example with 202-555-0110. Both records currently show 202-555-0110.\n\nNo changes made.';
const result=context+'\n\n'+question+'\n'+options.map(label=>'- '+label).join('\n');
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[];
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true});
  else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/run')Object.assign(data,{route:payload.workflow_route,
    result:'Synthetic answer received. No external action performed.'});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(const mode of ['notes','task','escalation']){
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'agent-verification',task_route:'agent-verification',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}})};
    const row={id:'prose-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic original caller +1 202-555-0101',data};
    runs=[row];const frozen=JSON.stringify(data);
    for(const theme of ['light','dark'])for(const [width,height] of [[1440,900],[900,500],[390,844]]){
      await page.setViewportSize({width,height});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      await settle();
      assert.equal(await page.locator('#workflow-panel').getAttribute('data-compact-review'),'true',
        'A pending prose review must not depend on a recognized profile-comparison block');
      assert.equal(await page.locator('.profile-snapshot').count(),0,'Do not invent profiles from a binding conflict');
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),options);
      assert.equal(await page.locator('[data-workflow-blocker] pre').textContent(),context,
        'Keep every concrete blocker and the distinction between missing evidence and non-posting');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
      assert.equal(await page.locator('.plain-response-text').textContent(),result);
      const layout=await page.evaluate(()=>{
        const panel=document.querySelector('#workflow-panel'),blocker=document.querySelector('[data-workflow-blocker]');
        const buttons=[...document.querySelectorAll('#workflow-buttons > button')];
        return {panel:getComputedStyle(panel).backgroundColor,blocker:getComputedStyle(blocker).backgroundColor,
          buttonSizes:buttons.map(e=>({height:e.getBoundingClientRect().height,font:parseFloat(getComputedStyle(e).fontSize)})),
          lineHeight:parseFloat(getComputedStyle(blocker.querySelector('pre')).lineHeight),
          scroll:getComputedStyle(document.querySelector('#workflow-panel-body')).overflowY,
          overflow:document.documentElement.scrollWidth>innerWidth,
          footer:getComputedStyle(document.querySelector('#workflow-form')).position};
      });
      assert.equal(layout.blocker,'rgba(0, 0, 0, 0)','Inline status uses the review card, not a second warning surface');
      assert.equal(await page.locator('#workflow-review-outcome [data-workflow-blocker]').count(),1);
      assert.equal(await page.locator('#output > [data-workflow-blocker]').count(),0);
      assert.equal(await page.locator('.original-question-response').isVisible(),false,'Original text stays in View thread, without an extra row');
      assert.ok(layout.buttonSizes.every(b=>b.font<=12&&b.height>=34),'Reuse compact, readable answer controls');
      assert.ok(layout.lineHeight<=21,'Prose context has the same compact rhythm');
      assert.equal(layout.scroll,'visible');assert.equal(layout.footer,'static');assert.equal(layout.overflow,false);
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
      if(mode==='escalation'&&theme==='dark'&&width===1440){
        const path=await artifactPath('compact-pending-review.png');await page.screenshot({path});console.log('Preview: '+path);
      }
    }
    await page.locator('#query').fill('Unsent synthetic clarification');
    await page.evaluate(data=>renderWorkflow(data),data);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic clarification');
    assert.equal(await page.locator('#workflow-review-outcome [data-workflow-blocker]').count(),1,'Redrawing moves the same status instead of duplicating it');
    assert.equal(await page.locator('.original-question-response').isVisible(),false);
    const old=await page.locator('#workflow-buttons button').first().elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await old.evaluate(button=>button.click());
    assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Detached controls cannot continue another chat');
  }
  const multiple='Which email should remain primary?\n- primary@example.invalid\n- alternate@example.invalid\n\n'
    +'Do the profiles belong to the same person?\n- Yes\n- No';
  for(const input_question of [multiple,'Please provide the caller email.']){
    await page.evaluate(data=>displayRunResult(data,1),{route:'agent-verification',task_route:'agent-verification',
      task_workflow_id:'synthetic-independent-review',status:'partial',needs_input:true,input_question,
      result:'Not posted. Caller identity is unresolved.\n\n'+input_question});
    assert.equal(await page.locator('#workflow-panel').getAttribute('data-compact-review'),'true',
      'Independent decisions and unknown facts share the compact review without supplying answers');
    if(input_question===multiple){
      assert.equal(await page.locator('.reply-decision').count(),2);
      await page.getByRole('button',{name:'alternate@example.invalid',exact:true}).click();
      assert.equal(await page.getByRole('button',{name:'Yes',exact:true}).getAttribute('aria-pressed'),'false');
    }else {
      assert.equal(await page.getByRole('button',{name:'Answer question',exact:true}).count(),0);
      assert.equal(await page.locator('#workflow-reply').isVisible(),true);
      assert.match(await page.locator('#workflow-reply').getAttribute('placeholder'),/^Start typing/);
    }
  }
  // A long copyable deliverable keeps its existing dock and warning surface.
  const note='Property Address: Synthetic property\nCall Type: Synthetic review\n'
    +'Caller Name: Alex Example\nReason for Call: Synthetic fixture\nAction Taken: Pending identity review';
  await page.evaluate(data=>displayRunResult(data,1),{route:'xa-quick-slack',workflow_id:'synthetic-deliverable',
    status:'partial',needs_input:true,input_question:question,
    workflow:{stage:'needs_input',question},result:'```\n'+note+'\n```\n\n'+result});
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-compact-review'),'false');
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-placement'),'dock');
  assert.equal(await page.locator('.copy-card pre').textContent(),note);
  const touch=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await touch.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await touch.goto(origin);await touch.waitForFunction(()=>requestRuns().has('prose-escalation'));
  await touch.evaluate(()=>showRequest('prose-escalation'));
  assert.ok((await touch.locator('#workflow-buttons > button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height)))
    .every(height=>height>=40),'Touch controls keep larger targets');
  await touch.close();
  // Real failures without a pending question retain their warning treatment.
  await page.evaluate(()=>displayRunResult({route:'xa-notes',status:'partial',
    result:'Not posted. The connector session has expired.'},1));
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-compact-review'),'false');
  assert.equal(await page.locator('#workflow-panel').isVisible(),false);
  assert.equal(await page.locator('[data-workflow-blocker]').isVisible(),true);
  assert.equal(await page.locator('#workflow-review-outcome').textContent(),'','No stale review outcome leaks into a later failure');
  assert.equal(await page.locator('[data-workflow-blocker]').count(),1);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Opening and restyling saved work is inert');
  assert.deepEqual(errors,[]);
  console.log(`PASS: prose-only reviews use the shared compact layout across Notes, retained tasks and Escalations, both themes/three viewports; exact blockers, choices, saved evidence and unsent input survive; no workflow submitted (${Math.round(performance.now()-started)} browser ms, monotonic, isolated fixture).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
