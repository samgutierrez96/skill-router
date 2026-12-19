// Synthetic saved/direct views, fixture HTTP and a fresh headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const question='Do both profiles belong to the same person?\n- Yes, same person\n- No, different people\n- I’m not sure\n\n'
  +'Which primary email should the caller keep?\n- alex96@example.invalid\n- alex96@alternate.example.invalid\n- Enter another email';
const reason='Posting is pending because two profiles match the caller’s number.';
const comparison='Profile comparison\n\n'
  +'Caller profile: Alex96@Example.Invalid, alex96@example.invalid, 202-555-0101\n'
  +'https://opshub.example.invalid/customers/synthetic-caller\n\n'
  +'Matched profile: Alex Example, alex96@alternate.example.invalid, 202-555-0101\n'
  +'https://opshub.example.invalid/customers/synthetic-matched';
const repeated='Why this surfaced:\nBoth profiles have the same caller number and different emails.';
const important='Why this surfaced:\nCommon ownership is not verified. The property seller on https://opshub.example.invalid/property/synthetic-property may be a different person.';
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[];const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
  assert.notEqual(path,'/api/run','Display or an incomplete independent choice must not execute a workflow');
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
  for(const mode of ['notes','merge','verification','escalation'])for(const why of [repeated,important]){
    const result=reason+'\n\n'+comparison+'\n\n'+why+'\n\n'+question;
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}}
        :{route:mode==='merge'?'xa-admin-account-merge':'agent-verification',
          task_route:mode==='merge'?'xa-admin-account-merge':'agent-verification',task_workflow_id:'synthetic-'+mode})};
    const row={id:'consistent-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained call +1 202-555-0101',data};runs=[row];const frozen=JSON.stringify(data);
    for(const theme of ['dark','light'])for(const width of [1440,900,390]){
      await page.setViewportSize({width,height:1200});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      assert.equal(await page.locator('.profile-snapshot-row').count(),2);
      assert.deepEqual(await page.locator('.profile-snapshot-role').allTextContents(),['Caller profile','Matched profile']);
      assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),['Name not supplied','Alex Example']);
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="email"] dd').allTextContents(),['alex96@example.invalid','alex96@alternate.example.invalid']);
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),['202-555-0101','202-555-0101'],
        'Every phone stated in the source is visible in its own card');
      assert.equal(await page.locator('.profile-snapshot-row [data-contact="phone"] [data-missing="true"]').count(),0);
      assert.equal(await page.locator('.profile-snapshot-intro').count(),0,'No stock check-the-details sentence');
      const blocker=await page.locator('[data-workflow-blocker] pre').textContent();
      assert.equal(blocker,why===repeated?reason:reason+'\n\n'+important);
      assert.doesNotMatch(blocker,/Profile comparison|Caller profile|Matched profile|https:\/\/opshub\.example\.invalid\/customers\/|@|202-555/,
        'Cards are the only visible profile comparison, not a second raw paragraph');
      assert.equal(await page.locator('.workflow-detail-reason').count(),why===important?1:0,
        'Actual ownership uncertainty stays visible; completely represented repeated facts do not');
      assert.equal(await page.locator('[data-workflow-blocker]').count(),1);
      assert.equal(await page.locator('.reply-decision').count(),2);
      assert.equal(await page.locator('.plain-response-text').textContent(),result,'Frozen original remains complete and exact');
      assert.equal(await page.locator('.original-question-response').isVisible(),false);
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.locator('#query').fill('Unsent synthetic operator text');
      await page.evaluate(data=>renderWorkflow(data),data);
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic operator text');
      assert.equal(await page.locator('.profile-snapshot-row').count(),2);
      assert.equal(await page.locator('[data-workflow-blocker]').count(),1);
      if(mode==='notes'&&why===repeated&&theme==='dark'&&width===1440){
        const path=await artifactPath('one-comparison-complete-phones.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
    }
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),['202-555-0101','202-555-0101']);
    await page.getByRole('button',{name:'alex96@alternate.example.invalid',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Yes, same person',exact:true}).getAttribute('aria-pressed'),'false');
    assert.equal(calls.some(call=>call.path==='/api/run'),false);
  }
  // The first question can include an explanation between the prompt and
  // unlinked answers. The follow-up provides links and an explicit shared phone.
  const names=['Alex Example','Alec Example'],emails=['alex@example.invalid','alec@example.invalid'];
  const choices=names.map((name,i)=>name+': '+emails[i]);
  const prompt='Which email should be primary?',shared='Both profiles share the caller’s phone number.';
  const list=choices.map(value=>'- '+value).join('\n');
  const identity='Do both profiles belong to the same person?';
  const answers=['Yes, same person','No, different people',"I'm not sure"];
  const followUp=identity+'\n- '+answers.join('\n- ');
  const linked=names.map((name,i)=>`- [${name}](https://opshub.example.invalid/customers/synthetic-${i}): ${emails[i]}`).join('\n');
  for(const mode of ['notes','merge','verification','escalation'])for(const next of [false,true]){
    const ask=next?followUp:prompt+' '+shared+'\n'+list;
    const result=next?'Primary email confirmed: '+emails[0]+'\n\nBoth profiles share 202-555-0101:\n\n'+linked+'\n\n'+followUp
      :prompt+' '+shared+'\n\n'+list+'\n\nPricing ticket and OpsHub note are pending.';
    const data=mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question:ask}}
      :mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
      :{route:mode==='merge'?'xa-admin-account-merge':'agent-verification',task_workflow_id:'synthetic-'+mode};
    if(data.task_workflow_id)data.task_route=data.route;
    if(!data.workflow)Object.assign(data,{needs_input:true,input_question:ask});
    Object.assign(data,{status:'partial',result});
    const row={id:'pair-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic review',data};
    runs=[row];
    for(const width of [1060,390]){
      await page.setViewportSize({width,height:1150});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(id=>{document.documentElement.dataset.theme='dark';showRequest(id);},row.id);
      const rows=page.locator('.profile-snapshot-row');
      assert.deepEqual(await rows.locator('strong').allTextContents(),names,mode+' '+(next?'ownership':'initial choice'));
      assert.deepEqual(await rows.locator('[data-contact="email"] dd').allTextContents(),emails);
      assert.equal(await rows.locator('a').count(),next?2:0);
      if(next)assert.deepEqual(await rows.locator('[data-contact="phone"] dd').allTextContents(),['202-555-0101','202-555-0101']);
      else assert.equal(await rows.locator('[data-contact="phone"]').count(),0,'No fabricated phone or missing-phone claim');
      const blocker=await page.locator('[data-workflow-blocker] pre').innerText();
      if(next)assert.match(blocker,/Primary email confirmed: alex@example.invalid/);
      else {assert.match(blocker,/Both profiles share/);assert.match(blocker,/Pricing ticket and OpsHub note are pending/);assert.doesNotMatch(blocker,/@/);}
      assert.doesNotMatch(blocker,/Alex Example|Alec Example|Which email|Do both profiles/);
      assert.equal(await page.locator('#workflow-question').innerText(),next?identity:prompt);
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),next?answers:choices);
      assert.equal(await rows.evaluateAll(nodes=>nodes[0].offsetTop===nodes[1].offsetTop),width>390);
      if(!next)assert.equal(await page.locator('#workflow-buttons button').evaluateAll(nodes=>nodes[0].offsetTop===nodes[1].offsetTop),width>390);
      assert.equal(await page.locator('.plain-response-text').textContent(),result);
      if(mode==='escalation'&&width===1060){
        const path=await artifactPath(next?'profile-follow-up.png':'profile-first.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
      await page.evaluate(data=>displayRunResult(data,1),data);
      assert.equal(await rows.count(),2);
    }
  }
  const loginPrompt='Which login should remain active?';
  const loginEmails=['first.login@example.invalid','second_login@other.example.invalid'];
  const loginIntro="Admin revealed a second login that wasn't visible in OpsHub.";
  const warning='The merge would permanently block future logins and registration with the other address.';
  const pending='Merge and note posting are pending.';
  const loginRoles=['Keeping','Other login'];
  const records=loginRoles.map((role,i)=>'- **'+role+':** '+loginEmails[i]).join('\n');
  for(const mode of ['notes','merge','verification','escalation'])for(const reverse of [false,true]){
    const offered=reverse?[...loginEmails].reverse():loginEmails;
    const ask=loginPrompt+'\n- '+offered.join('\n- ');
    const result=[loginIntro,records,warning,loginPrompt,'- '+offered.join('\n- '),pending].join('\n\n');
    const data={status:'partial',needs_input:true,input_question:ask,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question:ask}}
        :{route:mode==='merge'?'xa-admin-account-merge':'agent-verification',
          task_route:mode==='merge'?'xa-admin-account-merge':'agent-verification',task_workflow_id:'synthetic-'+mode})};
    const row={id:'login-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic login review',data};
    const original=JSON.stringify(data);runs=[row];
    for(const width of [1075,390]){
      await page.setViewportSize({width,height:1150});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,reverse})=>{document.documentElement.dataset.theme=reverse?'light':'dark';showRequest(id);},{id:row.id,reverse});
      const cards=page.locator('.profile-snapshot-row'),buttons=page.locator('#workflow-buttons button');
      assert.deepEqual(await cards.locator('.profile-snapshot-role').allTextContents(),offered.map(e=>loginRoles[loginEmails.indexOf(e)]));
      assert.deepEqual(await cards.locator('[data-contact="email"] dd').allTextContents(),offered);
      assert.equal(await cards.locator('a,button,strong,[data-contact="phone"]').count(),0);
      assert.equal(await page.locator('.profile-snapshot-count').innerText(),'2 logins');
      assert.equal(await page.locator('#workflow-question').innerText(),loginPrompt);
      assert.deepEqual(await buttons.allTextContents(),offered);
      assert.equal(await page.locator('#workflow-buttons [aria-pressed="true"]').count(),0);
      const blocker=await page.locator('[data-workflow-blocker] pre').innerText();
      assert.deepEqual(blocker.split(/\n+/).map(s=>s.trim()).filter(Boolean),[loginIntro,warning,pending]);
      for(const items of [cards,buttons])assert.equal(await items.evaluateAll(nodes=>nodes[0].offsetTop===nodes[1].offsetTop),width>390);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await page.locator('.plain-response-text').textContent(),result);
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
      if(mode==='notes'&&!reverse){
        const path=await artifactPath('login-review-'+width+'.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
      await page.evaluate(data=>displayRunResult(data,1),data);
      assert.equal(await cards.count(),2);
    }
  }
  const missing=reason+'\n\n'+comparison.replace('Matched profile: Alex Example, alex96@alternate.example.invalid, 202-555-0101',
    'Matched profile: Alex Example, alex96@alternate.example.invalid, no phone returned')+'\n\n'+repeated+'\n\n'+question;
  await page.evaluate(({result,question})=>displayRunResult({route:'xa-notes',status:'partial',needs_input:true,
    notes_chat:{id:'synthetic-session',call_id:'synthetic-call'},input_question:question,result},1),{result:missing,question});
  assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),['202-555-0101','no phone returned']);
  assert.match(await page.locator('[data-workflow-blocker] pre').textContent(),/Both profiles have the same caller number and different emails/,
    'Do not omit source context when its claimed facts are not all represented in the cards');
  // If full source validation fails, do not quietly recreate the reported
  // incomplete cards through an alternate role parser or offered-email labels.
  const rejected=reason+'\n\n'+comparison.replace('/customers/synthetic-matched','/property/unsupported')+'\n\n'+question;
  await page.evaluate(({result,question})=>displayRunResult({route:'xa-notes',status:'partial',needs_input:true,
    notes_chat:{id:'synthetic-session',call_id:'synthetic-call'},input_question:question,result},1),{result:rejected,question});
  assert.equal(await page.locator('.profile-snapshot').count(),0,'Rejected evidence never becomes falsely incomplete cards');
  assert.match(await page.locator('[data-workflow-blocker] pre').textContent(),/202-555-0101/,'Unsupported evidence is not silently deleted');
  assert.equal(await page.locator('.plain-response-text').textContent(),rejected);
  assert.deepEqual(errors,[]);assert.equal(calls.some(call=>call.path==='/api/run'),false);
  console.log(`PASS: one visible comparison with every supplied phone/name/email, no lossy fallback or duplicate profile prose, guarded reason deduplication, all four workflows, saved/direct views, both themes/three widths, exact originals/unsent text and independent choices (${Math.round(performance.now()-started)} isolated browser ms).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
