// Synthetic saved/direct results, local fixture and fresh headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const caller={id:'synthetic-caller',call_id:'synthetic-call',ready:true,needs_input:true};
const first='https://opshub.example.invalid/customers/synthetic-first';
const second='https://opshub.example.invalid/customers/synthetic-second';
const relationship='How is Taylor’s profile related to Alex?\n'
  +'- Different people, the number is legitimately shared\n'
  +'- Different people, 202-555-0110 belongs to Taylor only\n'
  +'- Both profiles belong to the caller\n- I’m not sure';
const recovery='How would you like to continue?\n'
  +'- Retry the authorized Admin merge and finish the escalation\n'
  +'- I completed the merge manually, verify it before continuing\n- Keep pending';
const manual='Please merge alternate@example.invalid into alex@example.invalid in Admin, keeping 202-555-0101. Tell me when done so I can verify contacts and finish the original escalation.';
const ownership='Does the additional profile also belong to this caller?';
const options=['Yes, same person','No, different person','I’m not sure'];
const offer=ownership+'\n- '+options.join('\n- ');
const variants=[{
  id:'additional',question:offer,roles:['Confirmed','Additional'],names:['Alex Example','Alex Example'],
  result:'The phone-only profile was merged into the confirmed account. Contact cleanup, Slack escalation and the OpsHub note remain pending.\n\n'
    +'Profile comparison:\n\n'
    +'- [Confirmed Alex Example]('+first+'): alex@example.invalid, 202-555-0101, 202-555-0111.\n'
    +'- [Additional Alex Example]('+second+'): alternate@example.invalid, 202-555-0110, 202-555-0120.\n'
    +'- Why this surfaced: Admin listed the additional account as a potential duplicate.\n\n'
    +'Your keeping-email selection is retained.\n\n- Yes, same person\n- No, different person\n\n'+offer,
  status:'OpsHub note pending · OpsHub contact cleanup',
},{
  id:'returned',question:recovery,roles:['Keeping profile','Other profile'],names:['Alex Example','Alex Example'],
  result:'Current reads still return two separate profiles:\n\n'
    +`- [Keeping profile](${first}): Alex Example, alex@example.invalid, 202-555-0101.\n`
    +`- [Other profile](${second}): Alex Example, alternate@example.invalid, 202-555-0110.\n\n`
    +'Your same-person confirmation and keeping-email selection remain resolved. Merge completion remains unverified.\n\n'
    +'No records were changed. Slack and the OpsHub note remain pending.\n\n'+recovery,
  status:'OpsHub note pending · Account merge',
},{
  id:'unheaded',question:relationship,roles:['Caller profile','Matched profile'],names:['Alex Example','Taylor Example'],
  result:'Keeping alex@example.invalid. The extra number also appears on a separate agent profile:\n\n'
    +`Caller profile: [Alex Example](${first}), alex@example.invalid, 202-555-0101 and 202-555-0110.\n\n`
    +`Matched profile: [Taylor Example](${second}), alternate@example.invalid, 202-555-0110 and 202-555-0120.\n\n`
    +'The escalation and OpsHub note remain pending.\n\n'+relationship,
  status:'OpsHub note pending · Profile review',
},{
  id:'manual',question:manual,roles:[],names:[],
  result:'Admin’s merge search could not submit from the background window. No merge, Slack message, or OpsHub note was submitted.\n\n'
    +manual.split('. Tell me')[0]+'.\n\n'+manual,
  status:'OpsHub note not posted (reported)',
}];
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
  assert.notEqual(path,'/api/run','Reviewing display must never continue a workflow');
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
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  for(const mode of ['notes','task','escalation'])for(const variant of variants){
    const data={status:'partial',needs_input:true,input_question:variant.question,result:variant.result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question:variant.question}})};
    const row={id:variant.id+'-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained caller +1 202-555-0101',data};
    runs=[row];const frozen=JSON.stringify(data);
    for(const theme of ['light','dark'])for(const width of [1440,390]){
      await page.setViewportSize({width,height:1000});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      const blocker=page.locator('[data-workflow-blocker]');
      assert.equal(await blocker.count(),1);
      assert.equal(await blocker.locator(':scope > strong').innerText(),variant.status);
      assert.deepEqual(await page.locator('.profile-snapshot-role').allTextContents(),variant.roles);
      assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),variant.names);
      const context=await blocker.locator('pre').textContent();
      assert.doesNotMatch(context,/https:|\]\(|Caller profile:|Matched profile:|Keeping profile|Other profile/);
      if(variant.id==='manual'){
        assert.match(context,/background window/);assert.match(context,/No merge, Slack message, or OpsHub note was submitted/);
        assert.doesNotMatch(context,/Please merge|Tell me when done/,'Manual instructions appear once beside their answer, not again as a blocker');
        assert.equal(await page.locator('#workflow-question').textContent(),manual);
        assert.match(await page.locator('#workflow-heading').textContent(),/Account merge/);
      }else{
        assert.deepEqual(await page.locator('.profile-snapshot-row a').evaluateAll(nodes=>nodes.map(node=>node.href)),[first,second]);
        const cards=await page.locator('.profile-snapshot-row').allTextContents();
        assert.ok(cards[0].includes('alex@example.invalid'));assert.ok(cards[0].includes('202-555-0101'));
        assert.ok(cards[1].includes('alternate@example.invalid'));assert.ok(cards[1].includes('202-555-0110'));
        assert.match(context,/OpsHub note remain pending/);
        assert.doesNotMatch(context,/alternate@example|How (?:is|would)/);
        if(variant.id==='additional'){
          assert.match(context,/phone-only profile was merged/);
          assert.match(context,/keeping-email selection is retained/);
          assert.match(await blocker.locator('.workflow-detail-reason').innerText(),/potential duplicate/);
          assert.doesNotMatch(context,/Profile comparison|Yes, same|No, different|Does the additional|not sure/);
          assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),
            ['202-555-0101\n202-555-0111','202-555-0110\n202-555-0120']);
          assert.equal(await page.locator('#workflow-question').innerText(),ownership);
          const buttons=page.locator('#workflow-buttons > button');
          assert.deepEqual(await buttons.allTextContents(),options);
          assert.equal(await page.locator('#workflow-buttons [aria-pressed="true"]').count(),0);
          const cardsBox=await page.locator('.profile-snapshot').boundingBox(),prompt=await page.locator('#workflow-question').boundingBox();
          const a=await buttons.first().boundingBox(),b=await buttons.last().boundingBox();
          assert.ok(cardsBox.y+cardsBox.height<=prompt.y && prompt.y+prompt.height<=a.y);
          assert.ok(width===1440 ? a.y===b.y : a.y<b.y);
          if(mode==='escalation' && width===1440){
            const path=await artifactPath('additional-profile-'+theme+'.png');
            await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
          }
        }else if(variant.id==='returned')assert.match(context,/same-person confirmation.*remain resolved/);
        else {assert.match(cards[1],/202-555-0120/);assert.match(context,/Keeping alex@example.invalid/,'Retain the operator’s already-resolved email choice');}
        assert.equal(await page.locator('.profile-snapshot button').count(),0);
      }
      assert.equal(await page.locator('.original-question-response').isVisible(),false);
      assert.equal(await page.locator('.plain-response-text').textContent(),variant.result,'Exact original evidence is retained');
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.locator('#query').fill('Unsent synthetic operator text');
      await page.evaluate(data=>renderWorkflow(data),data);
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic operator text');
      assert.equal(await blocker.count(),1,'Redraw never duplicates the blocker');
      if(mode==='escalation'&&variant.id==='unheaded'&&theme==='dark'&&width===1440){
        const path=await artifactPath('pending-review-roles-fixed.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
    }
    // Freshly completed responses and reopened saved responses use one path.
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await page.locator('.profile-snapshot-row').count(),variant.names.length);
    assert.equal(await page.locator('[data-workflow-blocker] > strong').innerText(),variant.status);
    if(variant.id==='additional'){
      const prefix=data.result.split('\n\n- Yes, same person')[0];
      for(const gap of ['\n','\n\n']){
        const result=prefix+'\n\n'+ownership+gap+'- Yes, same person\n- No, different person';
        await page.evaluate(data=>displayRunResult(data,1),{...data,result});
        assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/Does the additional|Yes, same|No, different/);
        assert.deepEqual(await page.locator('#workflow-buttons > button').allTextContents(),options);
      }
      const extra='- Yes, same person\n- No, different person (ownership not verified)';
      await page.evaluate(data=>displayRunResult(data,1),{...data,result:prefix+'\n\n'+extra+'\n\n'+offer});
      assert.ok((await page.locator('[data-workflow-blocker] pre').textContent()).includes(extra),'Keep qualified evidence intact');
    }
  }
  assert.equal(calls.some(call=>call.path==='/api/run'),false);assert.deepEqual(errors,[]);
  console.log(`PASS: returned-profile links, headerless role records and duplicate manual instructions across Notes/Merge/Escalations, both themes and desktop/mobile; pending prerequisites differ from uncertain posting, exact evidence and unsent work preserved, zero workflow runs (${Math.round(performance.now()-started)} isolated browser ms).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
