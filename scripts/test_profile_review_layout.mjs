// Synthetic comparison and isolated headless browser only. No live services.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const people=[
  {name:'Alex Example',email:'alex@example.invalid',contact:'202-555-0101 and 202-555-0110'},
  {name:'Alex Example',email:'alternate@example.invalid',contact:'202-555-0110'},
  {name:'Taylor Example',email:'taylor@example.invalid',contact:'202-555-0110 and two other numbers'},
];
const comparison='Profile comparison:\n\n'+people.map((p,i)=>
  `- [${p.name}](https://opshub.example.invalid/customers/synthetic-${i}):\n  Email: ${p.email}\n  Phone: ${p.contact}.`).join('\n');
const question='Who called?\n- Alex Example\n- Taylor Example\n\n'
  +'If Alex called, which email should remain primary?\n- alex@example.invalid\n- alternate@example.invalid\n- Enter another email\n\n'
  +'How is Taylor\u2019s profile related to the caller?\n- Same person\n- Different person, phone legitimately shared\n- Different person, caller phone incorrectly attached\n- I\u2019m not sure';
const message='The phone matches three profiles. The escalation and note remain pending.';
const result=message+'\n\n'+comparison+'\n\n'+question;
const caller={id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true,attention:true};
let runs=[],release,pendingMacro=false;
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true,private_macro_learning:pendingMacro});
  else if(path==='/api/macro-learning')Object.assign(data,{format:1,enabled:true,settings_version:1,threshold:2,
    template_learning:true,approved:[],pending_count:pendingMacro?1:0,patterns:pendingMacro?[{
      id:'learned-000000000000000000000001',version:1,state:'pending',kind:'template',count:2,label:'Synthetic wording',
      phrase:'Synthetic phrase',body:'Completed synthetic review.',routes:['xa-notes'],
    }]:[]});
  else if(path==='/api/run'){
    calls.push(body);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,{route:body.workflow_route,result:'Synthetic response received. No external action performed.'});
  }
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
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}})};
    const row={id:'comparison-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0110',data};
    runs=[row];const original=JSON.stringify(data),before=calls.length;
    for(const theme of ['light','dark'])for(const [width,height] of [[1440,900],[1100,760],[900,500],[390,844]]){
      await page.setViewportSize({width,height});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      await settle();
      assert.equal(await page.locator('.profile-snapshot-row').count(),3,'All explicit records appear beside the choices');
      assert.equal(await page.locator('.reply-decision').count(),3,'Caller, email and relationship stay independent');
      assert.equal(await page.locator('.profile-snapshot button').count(),0,'Cards never select or merge a record');
      assert.deepEqual(await page.locator('.profile-snapshot-row a').evaluateAll(nodes=>nodes.map(n=>n.href)),
        people.map((_,i)=>`https://opshub.example.invalid/customers/synthetic-${i}`));
      const cards=await page.locator('.profile-snapshot-row').allTextContents();
      for(const [i,p] of people.entries()){assert.ok(cards[i].includes(p.name));assert.ok(cards[i].includes(p.email));}
      assert.match(cards[0],/202-555-0101/);assert.match(cards[2],/two other numbers/);
      const blocker=await page.locator('[data-workflow-blocker]').innerText();
      assert.match(blocker,/escalation and note remain pending/);
      assert.doesNotMatch(blocker,/Profile comparison|https:|alex@|taylor@|Who called/,'The blocker is concise, not a duplicate comparison');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
      assert.equal(await page.locator('.original-question-response').isVisible(),false,'The saved thread already contains the full response');
      assert.equal(await page.locator('#output > [data-workflow-blocker]').count(),0,'No separate warning above the review');
      assert.equal(await page.locator('#workflow-review-outcome [data-workflow-blocker]').isVisible(),true,
        'One quiet posting outcome and the concrete blocker stay inside the review');
      assert.doesNotMatch(cards.join('\n'),/Email:|\nPhone\s*$/,'Do not repeat parsed contact labels as profile notes');
      assert.equal(await page.locator('.profile-snapshot-row dt').allTextContents().then(labels=>labels.join(',')),
        'Email,Phone,Email,Phone,Email,Phone');
      const layout=await page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect(),profile=box('.profile-snapshot'),reader=box('.conversation-body');
        return {profileTop:profile.top,readerTop:reader.top,readerBottom:reader.bottom,
          profileBottom:profile.bottom,firstQuestion:box('.reply-decision').top,
          innerScroll:getComputedStyle(document.querySelector('#workflow-panel-body')).overflowY,
          submitPosition:getComputedStyle(document.querySelector('#workflow-form')).position,
          overflow:document.documentElement.scrollWidth>innerWidth,
          composerBottom:box('#query').bottom};
      });
      assert.ok(layout.profileTop>=layout.readerTop-1&&layout.profileTop<layout.readerBottom-25,'Arrival starts with the comparison, not its answers: '+JSON.stringify(layout));
      assert.ok(layout.profileBottom<=layout.firstQuestion,'Read the profiles before the first question');
      assert.equal(layout.innerScroll,'visible','One reading scroll, not nested scrolling questions');
      assert.equal(layout.submitPosition,'static','Submission follows the answers without covering them');
      assert.equal(layout.overflow,false);assert.ok(layout.composerBottom<=height+1);
      assert.equal(calls.length,before,'Opening, scrolling and resizing never continue the workflow');
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
      if(mode==='escalation'&&theme==='dark'&&width===1440){
        const path=await artifactPath('profile-comparison-polish.png');await page.screenshot({path});console.log('Preview: '+path);
      }
    }
    await page.getByRole('button',{name:'View thread',exact:true}).click();
    assert.ok((await page.locator('#saved-turns').textContent()).includes(result),'View thread retains the exact original response');
    await page.locator('#saved-history').evaluate(node=>{node.open=false;});
    // Preserve the current operator's text and scroll position on a redraw.
    await page.locator('#query').fill('Unsent synthetic follow-up');
    const position=await page.evaluate(()=>{const r=document.querySelector('.conversation-body');r.scrollTop=120;return r.scrollTop;});
    await page.evaluate(data=>renderWorkflow(data),data);await settle();
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
    assert.equal(await page.locator('.conversation-body').evaluate(e=>e.scrollTop),position);
    await page.locator('#query').fill('');
    const old=await page.getByRole('button',{name:'Taylor Example',exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await old.evaluate(e=>e.click());
    assert.equal(calls.length,before,'Detached answers cannot affect another conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    await page.getByRole('button',{name:'Alex Example',exact:true}).click();
    await page.getByRole('button',{name:'alternate@example.invalid',exact:true}).click();
    assert.equal(calls.length,before,'Caller and email do not answer the relationship question');
    assert.equal(await page.getByRole('button',{name:'Same person',exact:true}).getAttribute('aria-pressed'),'false');
    await page.getByRole('button',{name:'Different person, phone legitimately shared',exact:true}).click();
    assert.equal(calls.length,before,'The existing structured-review submit gate remains explicit');
    const submit=await page.locator('#workflow-continue').elementHandle();
    await submit.click();await page.waitForFunction(()=>runInFlight);
    await submit.evaluate(e=>e.click());
    for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(calls.length,before+1,'Submit dispatches exactly once');
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
    assert.match(calls.at(-1).query,/Who called/);assert.match(calls.at(-1).query,/alternate@example.invalid/);
    assert.match(calls.at(-1).query,/phone legitimately shared/);
    if(mode==='notes')assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    release();await page.waitForFunction(()=>!runInFlight);
  }
  // Fail closed on quotes, unrelated lists and partially understood records.
  const parsed=await page.evaluate(comparison=>({
    valid:profileComparisonBlock(comparison),
    excluded:[profileComparisonBlock('```\n'+comparison+'\n```'),
      profileComparisonBlock(comparison.split('\n').map(line=>'> '+line).join('\n')),
      profileComparisonBlock(comparison.replace('Profile comparison:','Earlier unrelated contacts:')),
      profileComparisonBlock(comparison.replace('/customers/synthetic-2','/property/synthetic-2'))],
    preserved:pendingDisplayDetail({question:'Which record?\n- First\n- Second',detail:comparison.replace('/customers/synthetic-2','/property/synthetic-2')})
  }),comparison);
  assert.equal(parsed.valid.entries.length,3);assert.deepEqual(parsed.excluded,[null,null,null,null]);
  assert.match(parsed.preserved,/Profile comparison/,'Unparsed evidence is never silently removed');
  // Role/name/contact paragraphs followed by plain URLs used to leave the
  // entire raw summary above fallback cards with missing names and phones.
  const roleLabels=['Caller profile','Matched profile','Property seller profile'];
  const roleComparison='Profile comparison\n\n'+people.map((p,i)=>
    `${roleLabels[i]}: ${p.name}, ${p.email}, ${p.contact}\nhttps://opshub.example.invalid/customers/role-${i}`).join('\n\n');
  const roleQuestion='Which profiles belong to this seller?\n- All three profiles\n- Only the first two profiles\n- Another combination, specify which\n- I\u2019m not sure\n\n'
    +'Which email should be kept?\n'+people.map(p=>'- '+p.email).join('\n');
  const roleReason='Posting is pending because multiple profiles are linked to this property.';
  const roleWhy='Why this surfaced: Two profiles match the caller\u2019s number, and a third seller profile is linked to the property.';
  for(const mode of ['notes','task','escalation'])for(const theme of ['light','dark']){
    const result=roleReason+'\n\n'+roleComparison+'\n\n'+roleWhy+'\n\n'+roleQuestion;
    const data={status:'partial',needs_input:true,input_question:roleQuestion,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'role-task'}
        :{route:'xa-quick-slack',workflow_id:'role-escalation',workflow:{stage:'needs_input',question:roleQuestion}})};
    const row={id:'role-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0110',data};
    runs=[row];const before=calls.length,frozen=JSON.stringify(data);
    await page.setViewportSize({width:1230,height:1000});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
    await settle();
    assert.deepEqual(await page.locator('.profile-snapshot-role').allTextContents(),roleLabels);
    assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),people.map(p=>p.name));
    const cards=await page.locator('.profile-snapshot-row').allTextContents();
    for(const [i,p] of people.entries()){
      assert.ok(cards[i].includes(p.email));assert.ok(cards[i].includes('202-555-0110'));
    }
    assert.equal(await page.locator('.profile-snapshot-row dd[data-missing="true"]').count(),0);
    assert.equal(await page.locator('.profile-snapshot-row a').count(),3);
    const blocker=await page.locator('[data-workflow-blocker]').innerText();
    assert.doesNotMatch(blocker,/Profile comparison|Caller profile:|Matched profile:|Property seller profile:|https:|@/,
      'The repeated raw profile summary is gone, not merely placed in a smaller scrolling box');
    assert.ok(blocker.includes(roleReason));assert.ok(blocker.replace(/\s+/g,' ').includes(roleWhy),'The concrete posting blocker stays visible');
    assert.equal(await page.locator('.reply-decision').count(),2,'Identity and keeping-email decisions stay independent');
    assert.equal(await page.locator('.original-question-response').isVisible(),false);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
    assert.equal(calls.length,before,'Removing redundant display text does not submit a workflow');
    if(mode==='notes'&&theme==='dark'){
      const path=await artifactPath('role-profile-review.png');await page.screenshot({path});console.log('Preview: '+path);
    }
  }
  // Inline role + Markdown links previously fell back to a raw URL-heavy
  // paragraph. Keep an unnamed record and missing email explicit, not inferred.
  const inlineComparison='Profile comparison\n\n'
    +'Caller profile: [Alex Example (Example Appraisals)](https://opshub.example.invalid/customers/inline-caller), alex@example.invalid, phones 202-555-0101 and 202-555-0110.\n\n'
    +'Matched profile: [No name saved](https://opshub.example.invalid/customers/inline-matched), no primary email, phone 202-555-0110.';
  const inlineWhy='Why this surfaced: The caller profile has an additional number linked to a separate account.';
  const inlineReason='Posting is pending a contact-profile conflict.';
  const inlineQuestion='Does the unnamed profile also belong to this seller?\n- Yes, same person\n- No, different person\n- I am not sure\n\n'
    +'Which email should the caller profile keep?\n- alex@example.invalid\n- Enter a different email';
  for(const mode of ['notes','task','escalation'])for(const theme of ['light','dark'])for(const [width,height] of [[1254,1100],[390,844]]){
    const result=inlineReason+'\n\n'+inlineComparison+'\n\n'+inlineWhy+'\n\n'+inlineQuestion;
    const data={status:'partial',needs_input:true,input_question:inlineQuestion,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'inline-task'}
        :{route:'xa-quick-slack',workflow_id:'inline-escalation',workflow:{stage:'needs_input',question:inlineQuestion}})};
    const row={id:'inline-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic inline profile review +1 202-555-0101',data};
    runs=[row];const before=calls.length,frozen=JSON.stringify(data);
    await page.setViewportSize({width,height});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
    await settle();
    assert.deepEqual(await page.locator('.profile-snapshot-role').allTextContents(),['Caller profile','Matched profile']);
    assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),['Alex Example (Example Appraisals)','No name saved']);
    assert.deepEqual(await page.locator('.profile-snapshot-row dd').allTextContents(),[
      'alex@example.invalid','202-555-0101\n202-555-0110','Not supplied','202-555-0110']);
    assert.deepEqual(await page.locator('.profile-snapshot-note').allTextContents(),['no primary email']);
    assert.equal(await page.locator('.profile-snapshot-row a').count(),2);
    assert.equal(await page.locator('[data-workflow-blocker] pre').textContent(),inlineReason+'\n\n'+inlineWhy,
      'Concrete blocker and reason stay visible and unchanged, without raw record URLs');
    assert.equal(await page.locator('.workflow-detail-label').textContent(),'Why this surfaced:');
    const appearance=await page.evaluate(()=>{
      const reason=document.querySelector('.workflow-detail-reason'),status=document.querySelector('[data-workflow-blocker] > strong');
      return {reasonBorder:getComputedStyle(reason).borderLeftWidth,statusBorder:getComputedStyle(status).borderTopWidth,
        overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.equal(appearance.reasonBorder,'2px');assert.equal(appearance.statusBorder,'1px');assert.equal(appearance.overflow,false);
    assert.equal(await page.locator('.reply-decision').count(),2);
    await page.getByRole('button',{name:'alex@example.invalid',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Yes, same person',exact:true}).getAttribute('aria-pressed'),'false');
    assert.match(await page.locator('#workflow-selection-status').textContent(),/1 of 2 answered/,'Keeping email never confirms identity');
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
    assert.equal(calls.length,before,'Display and a partial answer never submit or change saved work');
    if(mode==='notes'&&theme==='dark'&&width===1254){
      await page.getByRole('button',{name:'alex@example.invalid',exact:true}).click();
      const path=await artifactPath('inline-profile-review-dark.png');await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    }
  }
  // Explicit comparison records can be separate paragraphs, without bullets.
  // These are display formats of the same supplied facts, not new choices.
  const unbulleted='Profile comparison\n\n'+people.slice(0,2).map((p,i)=>
    `[${p.name}](https://opshub.example.invalid/customers/synthetic-${i}): ${p.email}, ${p.contact}.`).join('\n\n');
  const twoQuestions='Which person called?\n- Alex Example\n- Someone else\n\n'
    +'Which email should remain primary?\n- alex@example.invalid\n- alternate@example.invalid';
  for(const mode of ['notes','task','escalation'])for(const theme of ['light','dark']){
    await page.setViewportSize({width:1440,height:900});
    const data={status:'partial',needs_input:true,input_question:twoQuestions,
      result:unbulleted+'\n\nBoth profiles contain the caller number. Nothing sent or posted.\n\n'+twoQuestions,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'compact-task'}
        :{route:'xa-quick-slack',workflow_id:'compact-escalation',workflow:{stage:'needs_input',question:twoQuestions}})};
    const row={id:'compact-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic profile review +1 202-555-0110',data};
    runs=[row];const before=calls.length,original=JSON.stringify(data);
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
    await settle();
    assert.equal(await page.locator('.profile-snapshot-row').count(),2,'Unbulleted paragraphs get the same profile UI');
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/https:|Profile comparison|alex@/);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/Nothing sent or posted/);
    assert.equal(await page.locator('.reply-decision').count(),2);
    const sizes=await page.evaluate(()=>({
      card:document.querySelector('.profile-snapshot-row').getBoundingClientRect().height,
      comparison:document.querySelector('.profile-snapshot').getBoundingClientRect().height,
      buttons:[...document.querySelectorAll('.reply-decision button')].map(e=>e.getBoundingClientRect().height),
      name:parseFloat(getComputedStyle(document.querySelector('.profile-snapshot-row strong')).fontSize),
    }));
    assert.ok(sizes.card<185,'Profile cards are a little shorter: '+JSON.stringify(sizes));
    assert.ok(sizes.name>=14&&sizes.name<16,'Names stay readable at the requested slightly smaller size');
    assert.ok(sizes.buttons.every(height=>height>=32&&height<=38),'Compact controls retain useful click targets');
    assert.equal(calls.length,before);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    if(mode==='escalation'){
      const path=await artifactPath('compact-profile-review-'+theme+'.png');
      await page.screenshot({path});console.log('Preview: '+path);
    }
  }
  // Native prose from the same saved workflow must not fall back to raw links.
  // Compare only the supplied contacts; an unnamed extra profile stays visible
  // as unresolved context rather than being given an invented customer link.
  const emailQuestion='Which primary email should we keep?\n- alex@example.invalid\n- alternate@example.invalid';
  for(const mode of ['notes','task','escalation'])for(const supplied of [false,true])for(const theme of ['light','dark']){
    const native='Alex Example has two named profiles matching the caller number:\n\n'
      +people.slice(0,2).map((p,i)=>`- [${p.name}](https://opshub.example.invalid/customers/native-${i}),\n${p.email}`
        +(supplied?`, phone 202-555-01${i?'20':'01'}`:'')).join('\n')
      +'\n\nThere is also an unnamed phone-only profile. The escalation and OpsHub note remain pending while the duplicate profiles are resolved.';
    const data={status:'partial',needs_input:true,input_question:emailQuestion,result:native+'\n\n'+emailQuestion,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'native-task'}
        :{route:'xa-quick-slack',workflow_id:'native-escalation',workflow:{stage:'needs_input',question:emailQuestion}})};
    const row={id:'native-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic profile review +1 202-555-0110',data};
    runs=[row];const before=calls.length,original=JSON.stringify(data);
    await page.setViewportSize({width:1260,height:950});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
    await settle();
    assert.equal(await page.locator('.profile-snapshot-row').count(),2);
    assert.deepEqual(await page.locator('[data-contact="email"] dd').allTextContents(),people.slice(0,2).map(p=>p.email));
    assert.deepEqual(await page.locator('[data-contact="phone"] dd').allTextContents(),
      supplied?['202-555-0101','202-555-0120']:['Not supplied','Not supplied']);
    assert.equal(await page.locator('[data-contact="phone"] dd[data-missing="true"]').count(),supplied?0:2);
    assert.deepEqual(await page.locator('.profile-snapshot-badge').allTextContents(),['01','02']);
    assert.equal(await page.locator('.profile-snapshot-row').first().evaluate(e=>{
      const style=getComputedStyle(e),grid=getComputedStyle(e.parentElement);
      return parseFloat(style.borderTopWidth)>0&&parseFloat(grid.columnGap)>=10;
    }),true,'Each profile has a separate bordered surface with a visible gutter');
    const blocker=await page.locator('[data-workflow-blocker]').innerText();
    assert.match(blocker,/unnamed phone-only profile/);assert.match(blocker,/note remain pending/);
    assert.doesNotMatch(blocker,/https:|alex@|alternate@|has two named|Which primary/);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['alex@example.invalid','alternate@example.invalid']);
    assert.equal(calls.length,before,'Opening a newly supported comparison never submits a choice');
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    if(mode==='escalation'&&theme==='dark'){
      const path=await artifactPath('native-profile-'+(supplied?'contacts':'missing-phones')+'-dark.png');
      await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    }
    await page.setViewportSize({width:390,height:844});await settle();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('.profile-snapshot-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
    assert.equal(calls.length,before);
  }
  const paragraphCases=await page.evaluate(text=>({
    valid:profileComparisonBlock(text),
    malformed:profileComparisonBlock(text+'\n\n[Other Example](https://example.invalid/property/other): other@example.invalid'),
    quoted:profileComparisonBlock(text.split('\n').map(line=>'> '+line).join('\n')),
  }),unbulleted);
  assert.equal(paragraphCases.valid.entries.length,2);
  assert.equal(paragraphCases.malformed,null);assert.equal(paragraphCases.quoted,null);
  const touchContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await touchContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const touch=await touchContext.newPage(),beforeTouch=calls.length;
  await touch.goto(origin);await touch.waitForFunction(id=>requestRuns().has(id),runs[0].id);
  await touch.evaluate(id=>showRequest(id),runs[0].id);
  assert.equal(await touch.locator('.profile-snapshot-row').count(),2);
  assert.equal(await touch.locator('.profile-snapshot-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
  assert.ok((await touch.locator('.reply-decision button').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().height))).every(height=>height>=40),
    'Touch devices keep larger targets even though desktop controls are compact');
  assert.equal(await touch.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(calls.length,beforeTouch);await touchContext.close();
  // Named plain URLs and wrapped contacts reproduce the reported layout,
  // including the macro reminder and independent three-question form.
  pendingMacro=true;
  const wrapped='Profile comparison:\n\n'+people.slice(0,2).map((p,i)=>
    `- ${p.name}: https://opshub.example.invalid/customers/wrapped-${i}\n  ${p.email}, 202-555-0110`).join('\n');
  for(const mode of ['notes','task','escalation'])for(const [width,height] of [[1460,720],[1100,650],[390,760]]){
    const data={status:'partial',needs_input:true,input_question:question,
      result:wrapped+'\n\nBoth contain the corrected number. Nothing sent or posted.\n\n'+question,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'wrapped-task'}
        :{route:'xa-quick-slack',workflow_id:'wrapped-escalation',workflow:{stage:'needs_input',question}})};
    const row={id:'wrapped-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained review +1 202-555-0110',data};runs=[row];const before=calls.length;
    await page.setViewportSize({width,height});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.locator('#macro-learning-nudge').waitFor({state:'visible',timeout:5000});
    await page.evaluate(id=>showRequest(id),row.id);await settle();
    assert.equal(await page.locator('.profile-snapshot-row').count(),2,'Plain names/URLs plus wrapped contacts produce the comparison');
    assert.equal(await page.locator('.reply-decision').count(),3);
    assert.equal(await page.locator('#workflow-form').evaluate(e=>getComputedStyle(e).position),'static');
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/https:|Profile comparison|alex@/);
    const arrival=await page.evaluate(()=>{
      const p=document.querySelector('.profile-snapshot').getBoundingClientRect(),r=document.querySelector('.conversation-body').getBoundingClientRect();
      return {top:p.top,readerTop:r.top,readerBottom:r.bottom};
    });
    assert.ok(arrival.top>=arrival.readerTop-1&&arrival.top<arrival.readerBottom-20,
      'The macro reminder cannot make arrival skip the comparison: '+JSON.stringify(arrival));
    if(mode==='escalation'&&width===1460){
      const path=await artifactPath('wrapped-profiles-with-reminder.png');await page.screenshot({path});console.log('Preview: '+path);
    }
    for(const group of await page.locator('.reply-decision').all()){
      const button=group.locator('button').first();await button.scrollIntoViewIfNeeded();
      assert.equal(await button.evaluate(e=>{
        const b=e.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
        return hit===e||e.contains(hit);
      }),true,'Answer buttons must be visible and not covered by a sticky footer or the macro banner');
    }
    assert.equal(calls.length,before,'Showing and scrolling this review cannot answer or submit it');
  }
  // Even if a future record format is not understood, questions remain usable.
  await page.evaluate(question=>displayRunResult({status:'partial',route:'xa-quick-slack',needs_input:true,
    input_question:question,workflow_id:'fallback-review',workflow:{stage:'needs_input',question},
    result:'Profile comparison:\n- Unrecognized record details remain visible.\n\nNothing posted.\n\n'+question},1),question);
  assert.equal(await page.locator('.profile-snapshot').count(),0);
  assert.equal(await page.locator('.reply-decision').count(),3);
  assert.equal(await page.locator('#workflow-form').evaluate(e=>getComputedStyle(e).position),'static',
    'An unsupported profile format must not bring back the overlapping footer');
  // Copyable notes do not push this review back into the bottom composer.
  await page.evaluate(({question,result})=>displayRunResult({status:'partial',route:'xa-quick-slack',needs_input:true,
    input_question:question,result:'```\nProperty Address: 123 Example St\nReason for Call: Synthetic review.\n```\n\n'+result,
    workflow_id:'synthetic-fenced',workflow:{stage:'needs_input',question}},1),{question,result});
  assert.equal(await page.locator('.conversation-body > #workflow-panel').count(),1);
  assert.equal(await page.locator('.profile-snapshot-row').count(),3);
  assert.match(await page.locator('.copy-card pre').textContent(),/Property Address: 123 Example St/);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#workflow-panel').evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.deepEqual(errors,[]);
  console.log(`PASS: three-profile cards, concise blocker without repeated role-first summaries, comparison-first arrival, one scroll and unobscured submission in Notes/Merge/Escalations, both themes/four viewports; original data, independent answers and unsent work preserved (${Math.round(performance.now()-started)} browser ms, monotonic, isolated fixture).`);
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
