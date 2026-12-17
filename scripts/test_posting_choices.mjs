// Saved synthetic menus and an isolated headless browser; no live app access.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const post='Post the OpsHub note using the verified ticket link';
const menu='Remaining choices:\n\n- '+post+'\n- Keep pending';
const question=menu.replace('\n\n','\n');
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Synthetic call.\n\nCustomer Concerns: Requested a callback.\n\nSolution Offered: Escalated for follow-up.\n\nFollow Up Link:\n```';
const summary='The submitted ticket is verified. OpsHub note remains unposted. No records were changed.\n\n'+menu;
for(const heading of ['Remaining choices:','**Available options:**','Your choices:','Next options:','Options:']) {
  const offered=heading+'\n\n- '+post+'\n- Keep pending';
  assert.equal(History.inputQuestion(offered),offered.replace('\n\n','\n'));
}
for(const text of ['Matched profiles:\n- Alex Example\n- Jordan Example','Options:',
  'Options:\n- Keep pending\n- Keep pending','```\n'+menu+'\n```','> '+menu.replaceAll('\n','\n> ')])
  assert.equal(History.inputQuestion(text),'');
let runs=[],release,checkSupported=true;
const calls=[],errors=[],caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,attention:true};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true,ticket_blocker_recheck:checkSupported,merge_ticket_preparation:true,retained_ticket_steps:true});
  else if(path==='/api/escalation-destinations')Object.assign(data,{source_verified:true,source_revision:'synthetic-source',
    ticket_forms:{'#keyapp-escalations':{title:'Key App Escalation',id:'CKEYAPP'}}});
  else if(path==='/api/run'){
    calls.push(body);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,{route:body.workflow_route,result:'Synthetic request received; no live action performed.',
      ...(body.workflow_id?{workflow_id:body.workflow_id,workflow:{stage:'prepared'}}
        :body.task_workflow_id?{task_workflow_id:body.task_workflow_id,task_route:'xa-admin-account-merge'}
        :{notes_chat:{...caller,needs_input:false}})});
    if(body.merge_ticket || ['preview','continue_merge'].includes(body.ticket_step))Object.assign(data,{status:'partial',history_updated_at:Date.now(),
      workflow:{stage:'prepared',workflow_ticket:true,ticket_destination:'#keyapp-escalations',ticket_channel_id:'CKEYAPP',ticket_fields_ready:true},
      result:'--- WORKFLOW TICKET ---\nOpen **Key App Escalation** in **#keyapp-escalations**.\n\n'+
        ['Agent Email','Full Address','OpsHub Link','Escalation/Feedback/Question'].map((field,n)=>
          field+'\n```\n'+['','123 Example St','https://opshub.apps.opendoor.com/property/example',body.merge_ticket?.details||'Original purpose'][n]+'\n```').join('\n\n')});
    if(body.ticket_step==='preview')Object.assign(data.workflow,{stage:'blocked',ticket_preview:true,ticket_fields_ready:false,blocker_code:'ticket_preparation_pending'});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation'])for(const legacy of [true,false]){
    const data={status:'partial',result:legacy?summary:note+'\n\n'+summary,...(!legacy?{needs_input:true,input_question:question}:{}),
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:legacy?'uncertain':'needs_input',
          workflow_ticket:true,...(!legacy?{question}:{})}})};
    const row={id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0123',data};
    const original=JSON.stringify(data),before=calls.length;runs=[row];
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id)&&requestRuns.selectedChatAvailable!==undefined,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(calls.length,before,'Opening the menu never continues a workflow');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[post,'Keep pending']);
    assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
    const originalResponse=page.locator('details.operator-context,.original-question-response');
    assert.equal(await originalResponse.count(),1);
    assert.equal(await originalResponse.getAttribute('open'),null);
    if(!legacy)assert.match(await page.locator('#output .copy-card pre').textContent(),/Property Address: 123 Example St/);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(blocker,/remains unposted/);
    assert.doesNotMatch(blocker,/Remaining choices|Keep pending|using the verified ticket link/);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    const stale=await page.getByRole('button',{name:post,exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await stale.evaluate(button=>button.click());
    assert.equal(calls.length,before,'A detached choice cannot operate another conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:1000});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }
    const button=await page.getByRole('button',{name:post,exact:true}).elementHandle();
    await button.click();await page.waitForFunction(()=>runInFlight);
    await button.evaluate(button=>button.click());
    for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(typeof release,'function','The fixture must receive the guarded continuation');
    assert.equal(calls.length,before+1,'The selected posting choice continues exactly once');
    assert.equal(calls.at(-1).query,post);
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
    if(mode==='notes')assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    release();await page.waitForFunction(()=>!runInFlight);
    await button.evaluate(button=>button.click());assert.equal(calls.length,before+1);
  }
  const plan='Should I resume the account merge and cleanup using your previous selections, then finish posting the note?';
  const saved={id:'pricing-review',route:'xa-quick-slack',state:'finished',createdAt:1,updatedAt:2,
    query:'Post OpsHub note',origin_workflow_id:'notes:original-call',workflowId:'pricing-flow',
    data:{status:'partial',route:'xa-quick-slack',workflow_id:'pricing-flow',
      result:'Pricing ticket verified. OpsHub note not posted. Could not verify complete note history.\n\n'+plan,
      workflow:{stage:'needs_input',question:plan,workflow_ticket:true,message:'Choose an answer to continue the original request.'}}};
  const open=async row=>{
    runs=[row];await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id)&&requestRuns.selectedChatAvailable!==undefined,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
  };
  const check=page.getByRole('button',{name:'Check again',exact:true}), prior=calls.length;
  await open(saved);
  assert.equal(calls.length,prior);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
    ['Resume merge and cleanup, then post note','Keep pending','Check again']);
  assert.match(await page.locator('#workflow-panel').innerText(),/won’t refile, merge or post/);
  assert.match(await page.locator('[data-workflow-blocker]').innerText(),/note not posted/);
  await page.locator('#query').fill('Unsent unrelated wording');
  const originalButton=await check.elementHandle();
  await page.evaluate(()=>requestRuns().get('pricing-review').updatedAt++);
  await originalButton.click();
  assert.equal(calls.length,prior,'A stale view cannot recheck');
  checkSupported=false;await open(saved);
  await check.click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('updated local service'));
  assert.equal(calls.length,prior,'Old service must not run an unbound check');
  checkSupported=true;await open(saved);
  await page.locator('#query').fill('Unsent unrelated wording');
  await page.evaluate(()=>{workflowReply.value='Unsent answer';});
  await check.click();
  assert.equal(calls.length,prior,'A pending answer is not a read-only command');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'Unsent answer');
  await page.evaluate(()=>{workflowReply.value='';});
  const current=await check.elementHandle();
  await current.evaluate(el=>{el.click();el.click();});
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,prior+1);
  assert.deepEqual(calls.at(-1),{query:'Check the saved ticket and OpsHub records again without making changes.',
    workflow_route:'xa-quick-slack',workflow_id:'pricing-flow',workflow_action:'recheck',
    workflow_recheck_version:2,chat_binding:{request_id:saved.id,original_workflow_id:'notes:original-call'},
    request_id:calls.at(-1).request_id});
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Unsent unrelated wording');
  await current.evaluate(el=>el.click());
  assert.equal(calls.length,prior+1,'Recheck cannot auto-post or replay');
  await open({...saved,data:{...saved.data,workflow:{...saved.data.workflow,stage:'blocked',question:''},
    result:'Blocked: Could not verify complete note history.'}});
  assert.equal(await check.isVisible(),true);
  const gap='**Still blocked.** The interrupted merge is unverified.\n\n- **Duplicate note:** No match found, but 17 of 217 customer notes remain unverified.';
  const incomplete={...saved,data:{...saved.data,workflow:{stage:'uncertain',workflow_ticket:true},result:gap}};
  for (const result of [gap,'**Duplicate check incomplete.** The note history is incomplete.',
    'The connector returned only part of the notes. A duplicate cannot be ruled out.']) {
    const row={...incomplete,data:{...incomplete.data,result}};
    assert.equal(History.pendingEscalationResume(row,[row]),false);
    await open(row);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Check again']);
    assert.match(await page.locator('#workflow-heading').innerText(),/Note history incomplete/);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/duplicate/i);
  }
  for (const result of ['> Duplicate check incomplete.', 'A duplicate was ruled out.',note+'\n\nReview complete.'])
    assert.equal(History.ticketNoteHistoryGap({...incomplete.data,result}),false);
  const choices=['Resume the unfinished reconciliation after verification.',
    'Continue read-only investigation of the incomplete note history.','Keep everything pending.'];
  const decision='### Remaining decision\n\nNo additional identity or email selections are needed.\n\n- '+choices.join('\n- ');
  await open({...saved,data:{...saved.data,result:gap+'\n\n'+decision}});
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),choices);
  assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/Keep everything pending|Remaining decision/i);
  assert.equal(calls.length,prior+1,'Reviewing an old incomplete check never runs it');
  const handoff={...incomplete,workflowSwitch:{request_id:'original',updated_at:1}};
  await open(handoff);
  const merge=page.getByRole('button',{name:'Merge and prepare ticket',exact:true});
  await merge.click();
  const dialog=page.locator('#merge-ticket-review');
  await dialog.getByRole('button',{name:'Cancel'}).click();
  assert.equal(calls.length,prior+1,'Opening and cancelling never runs a merge');
  await page.locator('#query').fill('Unsent composer text');
  await merge.click();
  await dialog.locator('select').selectOption('#keyapp-escalations');
  const purpose='Please reset the assessment after the remodel.';
  await dialog.locator('input').fill(purpose);
  await dialog.getByRole('button',{name:'Merge and prepare fields'}).evaluate(el=>{el.click();el.click();});
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,prior+2,'One explicit merge and preparation, no automatic post');
  assert.deepEqual(calls.at(-1).merge_ticket,{channel:'#keyapp-escalations',details:purpose,updated_at:2,source_revision:'synthetic-source'});
  assert.equal(calls.at(-1).workflow_id,'pricing-flow');
  assert.equal(calls.at(-1).chat_binding.original_workflow_id,'notes:original-call');
  assert.equal(calls.at(-1).workflow_action,undefined);
  assert.equal(calls.at(-1).escalation_mode,undefined);
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Unsent composer text');
  assert.deepEqual(await page.locator('#output .workflow-ticket-fields h2').allTextContents(),
    ['Agent Email','Full Address','OpsHub Link','Escalation/Feedback/Question']);
  assert.equal(await page.locator('#output .workflow-ticket-fields pre').last().textContent(),purpose);
  assert.equal(await page.getByRole('link',{name:'Open #keyapp-escalations'}).getAttribute('href'),
    'https://opendoor.slack.com/archives/CKEYAPP');
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).isEnabled(),true);
  assert.equal(calls.length,prior+2);
  const blocked={...incomplete,data:{...incomplete.data,
    workflow:{stage:'blocked',workflow_ticket:true,ticket_destination:'#keyapp-escalations',ticket_channel_id:'CKEYAPP',
      ticket_fields_ready:false,blocker_code:'ticket_preparation_pending'},
    result:'### Verified outcomes\n\n- Previous ticket confirmed.\n\n### Account and note status\n\n- Merge: Interrupted operation unverified.\n- Notes: Duplicate uncertainty remains.\n\n### Remaining choices\n\nYour previous identity and email selections are retained.\n\n- Investigate the interrupted Admin merge independently.\n- Prepare the Key App ticket fields independently.\n- Keep all remaining work on hold.\n\nNo changes made.'}};
  await open(blocked);
  const actions=page.locator('#workflow-buttons button');
  assert.deepEqual(await actions.allTextContents(),['Check again','Investigate merge only','Preview ticket fields','Keep on hold','Resume merge and prepare fields']);
  const blocker=await page.locator('[data-workflow-blocker]').innerText();
  assert.match(blocker,/Interrupted operation unverified/);
  assert.doesNotMatch(blocker,/###|Remaining choices|Prepare the Key App ticket fields/);
  await page.getByRole('button',{name:'Keep on hold',exact:true}).click();
  assert.equal(calls.length,prior+2);
  for(const [step,label] of [['investigate','Investigate merge only'],['preview','Preview ticket fields'],['continue_merge','Resume merge and prepare fields']]){
    await open(blocked);
    await page.locator('#query').fill('Keep unrelated text');
    const count=calls.length;
    const button=await page.getByRole('button',{name:label,exact:true}).elementHandle();
    await button.evaluate(el=>{el.click();el.click()});
    for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(calls.length,count+1);
    const request=calls.at(-1);
    assert.equal(request.ticket_step,step);
    assert.equal(request.ticket_version,blocked.updatedAt);
    assert.equal(request.chat_binding.request_id,blocked.id);
    assert.equal(request.merge_ticket,undefined);
    assert.equal(request.workflow_action,undefined);
    release();await page.waitForFunction(()=>!runInFlight);
    assert.equal(await page.locator('#query').inputValue(),'Keep unrelated text');
    if(step!=='investigate'){
      assert.equal(await page.locator('#output .workflow-ticket-fields h2').count(),4);
      assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),step==='preview'?0:1);
    }
    await button.evaluate(el=>el.click());
    assert.equal(calls.length,count+1);
  }
  await open({...saved,data:{...saved.data,workflow:{stage:'complete',workflow_ticket:true,note_id:'confirmed',
    posted_note:{note_id:'confirmed'}},result:'Synthetic completion.'}});
  assert.equal(await check.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: shared posting menus and filed-ticket rechecks, separate merge decisions, exact caller and version binding, inactive/old service, stale, duplicate and unsent-answer guards.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
