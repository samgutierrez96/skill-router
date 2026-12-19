// Fictional, isolated saved requests only. Never connect to working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer, artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const caller={id:'fixture-session',call_id:'fixture-call',ready:true,needs_input:true};
const question='Which email belongs to the caller? Verification is paused; no case or notes were changed.';
const labels=['Alex Example — alex@example.invalid','Alex Exampl — alternate@example.invalid'];
const result='The phone ending 0110 matches two customer records:\n\n'
  +labels.map(label=>'- '+label).join('\n')+'\n\n'+question;
let savedRuns=[],finish;
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run') {
      calls.push(payload);
      finish=()=>res.end(JSON.stringify({status:'finished',route:payload.workflow_route,
        result:'Synthetic answer received; no external action performed.',needs_input:false}));return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'
      ?{runs:savedRuns,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:caller}:{tickets:[],zendesk_project_native:true})}));return;
  }
  if(path==='/') {res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const ownership='Which email belongs to the caller?';
  const emails=['alex@example.invalid','alex2@example.invalid'];
  const comparison='**Profile comparison**\n\n'
    +'- [Alex Example](https://opshub.example.invalid/customers/first): '+emails[0]+', 202-555-0110\n'
    +'- [Jordan Example](https://opshub.example.invalid/customers/second) (property seller): '+emails[1]+', 202-555-0111, 202-555-0110\n\n'
    +"Both profiles share the caller's number. Posting is pending.\n\n";
  for(const mode of ['notes','task','escalation']) {
    const result=comparison+(mode==='task'?ownership:'**'+ownership+'**');
    const data={status:'partial',task_post_requested:true,result,needs_input:false,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:{...caller,needs_input:false,attention:true}}
        :mode==='task'?{route:'agent-verification',task_route:'agent-verification',task_workflow_id:'saved-task'}
        :{route:'xa-quick-slack',workflow_id:'saved-escalation',workflow:{stage:'blocked'}})};
    const row={id:'comparison-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0110',data};
    savedRuns=[row];
    const before=calls.length;
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(await page.locator('#workflow-question').isVisible(),true,mode+' restores the email prompt');
    assert.equal(await page.locator('#workflow-question').textContent(),ownership);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),emails);
    assert.equal(await page.locator('.profile-snapshot-row').count(),2);
    assert.match(await page.locator('.profile-snapshot-row').last().textContent(),/property seller.*202-555-0111[\s\S]*202-555-0110/);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(blocker,/Both profiles share the caller's number\. Posting is pending/);
    assert.doesNotMatch(blocker,/Which email|example\.invalid|Profile comparison/i);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    assert.deepEqual(await page.evaluate(id=>requestRuns().get(id).data,row.id),data);
    assert.equal(calls.length,before);
    if(mode==='notes') {
      await page.setViewportSize({width:1440,height:824});
      const preview=await artifactPath('saved-email-choice.png');
      await page.screenshot({path:preview,animations:'disabled'});
      console.log('Saved review: '+preview);
    }
    await page.getByRole('button',{name:emails[1],exact:true}).click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,emails[1]);
    if(mode==='notes') assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task') assert.equal(calls.at(-1).task_workflow_id,'saved-task');
    else assert.equal(calls.at(-1).workflow_id,'saved-escalation');
    finish();await page.waitForFunction(()=>!runInFlight);
  }
  const unsafe=await page.evaluate(({comparison,ownership,emails})=>[
    comparison.replace('Profile comparison','Previous contacts'),
    comparison.replace(emails[0],emails[1]),
    comparison.replace(emails[0],'No email'),
    comparison.replace(emails[0],emails.join(', ')),
    comparison.replace('/customers/first','/properties/first'),
    comparison+'Which property is correct?\n\n',
    comparison+'Do not use those addresses.\n\n',
    '```\n'+comparison+'```\n',
    comparison.split('\n').map(line=>'> '+line).join('\n')+'\n',
  ].map(text=>profileEmailDecision(ownership,text+ownership)),{comparison,ownership,emails});
  assert.ok(unsafe.every(value=>value===null),'Never select from incomplete, unrelated or ambiguous profile evidence');
  const explicit='**'+ownership+'**\n\n- Use a different address\n- Not sure';
  await page.evaluate(({comparison,explicit})=>displayRunResult({status:'partial',route:'xa-notes',
    notes_chat:{id:'test',call_id:'test'},result:comparison+explicit},1),{comparison,explicit});
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
    ['Use a different address','Not sure'],'Explicit answers take priority over profile fields');
  for(const mode of ['notes','task','escalation']) {
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller}
        :mode==='task'?{route:'agent-verification',task_route:'agent-verification',task_workflow_id:'fixture-verification'}
        :{route:'xa-quick-slack',workflow_id:'fixture-escalation',workflow:{stage:'needs_input',question}})};
    const row={id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0110',data};
    savedRuns=[row];
    const before=calls.length,original=JSON.stringify(data);
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels,
      'Known candidate profiles before the question must be clickable, not email-entry fallbacks');
    assert.equal(await page.locator('#workflow-reply').isVisible(),false);
    assert.equal(await page.locator('#workflow-continue').isVisible(),false);
    assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(blocker,/Verification is paused; no case or notes were changed/);
    assert.doesNotMatch(blocker,/Which email|alex@|alternate@/,'Question and choices are not repeated in the outcome');
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    for(const theme of ['light','dark']) for(const [width,height] of [[1098,1260],[1440,900],[390,844],[640,500]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('#workflow-buttons button')).backgroundColor
        === getComputedStyle(document.querySelector('#request-bubble')).backgroundColor);
      assert.equal(await page.locator('#workflow-buttons button:disabled').count(),0);
      const fit=await page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect();
        const panel=box('#workflow-panel'),output=box('#output'),composer=box('#query');
        return {gap:panel.top-output.bottom,panelBottom:panel.bottom,composerBottom:composer.bottom,
          overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.ok(fit.gap>=0&&fit.gap<=20,`Short review follows the outcome without a viewport-sized gap: ${JSON.stringify(fit)}`);
      assert.equal(fit.overflow,false);
      assert.ok(fit.composerBottom<=height,'Main composer remains reachable');
      assert.equal(await page.locator('#submit').isVisible(),true,'Main Run control remains available');
      if(width===1098) assert.ok(fit.panelBottom<height-200,'Short reviews stay with the outcome, not pinned at the bottom');
    }
    await page.setViewportSize({width:1098,height:1260});
    if(mode==='task') {
      const screenshot=await artifactPath('profile-review-dark.png');
      await page.screenshot({path:screenshot,animations:'disabled'});console.log('Preview: '+screenshot);
    }
    assert.equal(calls.length,before,'Opening, resizing and changing theme never continue a customer task');
    await page.locator('#workflow-answer-details summary').click();
    await page.locator('#workflow-reply').fill('Synthetic unsent custom answer');
    await page.getByRole('button',{name:labels[1],exact:true}).click();
    assert.equal(calls.length,before,'A candidate cannot replace unsent custom text');
    await page.locator('#workflow-reply').fill('');
    const candidate=await page.getByRole('button',{name:labels[1],exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await candidate.evaluate(button=>button.click());
    assert.equal(calls.length,before,'A stale profile choice cannot resume another workflow');
    await page.evaluate(id=>showRequest(id),row.id);
    await page.getByRole('button',{name:labels[1],exact:true}).click();
    await page.waitForFunction(()=>runInFlight);await candidate.evaluate(button=>button.click());
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,labels[1],'Email selection never asserts same-person identity or merge permission');
    if(mode==='notes') assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task') assert.equal(calls.at(-1).task_workflow_id,'fixture-verification');
    else assert.equal(calls.at(-1).workflow_id,'fixture-escalation');
    finish();await page.waitForFunction(()=>!runInFlight);
  }
  // Unrelated contacts, quoted text, copy boxes and other questions are not offers.
  const parsed=await page.evaluate(({question,result})=>[
    profileEmailDecision(question,result),
    ...[
      result.replace('The phone ending 0110 matches two customer records:','Earlier unrelated contacts:'),
      '```\n'+result+'\n```',
      result.split('\n').map(line=>'> '+line).join('\n'),
      result.replace('\n\nWhich email','\n\nWhich property is correct?\n\nWhich email'),
    ].map(response=>profileEmailDecision(question,response)),
    profileEmailDecision('Do both profiles belong to the same person?',result),
  ],{question,result});
  assert.ok(parsed[0]);assert.deepEqual(parsed.slice(1),[null,null,null,null,null]);
  await page.evaluate(({question,result})=>displayRunResult({status:'partial',route:'xa-quick-slack',
    needs_input:true,input_question:question,result,workflow_id:'fixture-status',
    workflow:{stage:'needs_input',question,message:'Synthetic access restriction: reconnect before continuing.',
      customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'}},1),{question,result});
  assert.equal(await page.locator('#workflow-message').isVisible(),true,'Compact reviews retain case-specific blockers');
  assert.match(await page.locator('#workflow-message').textContent(),/Synthetic access restriction/);
  assert.equal(await page.locator('#workflow-links a').count()>0,true,'Record links remain accessible');
  // The corrected owning workflow can ask identity and email independently.
  const independent='Do these profiles belong to the same person?\n\n- Yes—same person\n- No—not the same person\n- I’m not sure'
    +'\n\nWhich primary email should I keep?\n\n'+labels.map(label=>'- '+label).join('\n');
  await page.evaluate(question=>{
    chooseWorkspace('auto');
    displayRunResult({status:'partial',route:'agent-verification',task_route:'agent-verification',
      task_workflow_id:'fixture-independent',needs_input:true,input_question:question,
      result:'Possible duplicate profiles. Verification remains paused.\n\n'+question},1);
  },independent);
  assert.equal(await page.locator('#workflow-buttons fieldset').count(),2);
  const count=calls.length;
  await page.getByRole('button',{name:labels[1],exact:true}).click();
  assert.equal(calls.length,count,'An email choice cannot answer the independent identity question');
  assert.equal(await page.getByRole('button',{name:'Yes—same person',exact:true}).getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'Yes—same person',exact:true}).click();
  await page.waitForFunction(()=>runInFlight);assert.equal(calls.length,count+1);
  assert.equal(calls.at(-1).task_workflow_id,'fixture-independent');
  assert.match(calls.at(-1).query,/Yes—same person/);assert.match(calls.at(-1).query,/alternate@example.invalid/);
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#workflow-panel').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await page.locator('#workflow-buttons button').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  assert.deepEqual(errors,[]);
  console.log('PASS: preceding profile candidates, compact light/dark review, optional entry, unchanged saved evidence, same-workflow and stale/double-submit guards.');
} finally {
  finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
