// Saved synthetic menus and an isolated headless browser; no live app access.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const post='Post the OpsHub note using the verified ticket link';
const menu='Remaining choices:\n\n- '+post+'\n- Keep pending';
const question=menu.replace('\n\n','\n');
const approval='Apply this contact cleanup?';
const answers=['Yes, apply this exact cleanup','No, leave the contacts unchanged'];
const list=answers.map(label=>'- '+label).join('\n');
const cleanup='Approval required to remove an extra email.\n\nKeep both phone numbers. Note pending.\n\n'+approval+'\n\n'+list;
const survivingPrompt='Apply this contact cleanup to the surviving profile?';
const cleanupPreview=['**Admin merge verified.** The original note is pending contact cleanup.',
  'Caller profile: [Alex Example](https://opshub.example.invalid/customers/synthetic)',
  '- Keep: alex@example.invalid\n- Keep: 202-555-0101\n- Remove secondary email: other@example.invalid',
  'OpsHub requires approval for this cleanup.',survivingPrompt,list].join('\n\n');
const crlfPreview=cleanupPreview.replaceAll('\n','\r\n');
for(const source of [cleanupPreview,crlfPreview,cleanupPreview.replaceAll('\n\n','\n\n\n'),cleanupPreview.replaceAll('\n\n','\n \n \n')]){
  assert.equal(History.inputQuestion(source),survivingPrompt+'\n'+list);
}
for(const heading of [approval,'**Keep the original details?**','Next step?']) {
  for(const gap of ['\n','\n\n']) assert.equal(History.inputQuestion(heading+gap+list),heading+'\n'+list);
}
for(const text of [approval,'The caller asked: '+approval+'\n'+list,'“'+approval+'”\n'+list,'https://example.invalid/path?\n'+list,
  'Apply this cleanup?\n- Yes\n- Yes','```\n'+cleanup+'\n```','> '+cleanup.replaceAll('\n','\n> ')])
  assert.equal(History.inputQuestion(text),'',text);
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Synthetic call.\n\nCustomer Concerns: Requested a callback.\n\nSolution Offered: Escalated for follow-up.\n\nFollow Up Link:\n```';
const summary='The submitted ticket is verified. OpsHub note remains unposted. No records were changed.\n\n'+menu;
const slackURL='https://opendoor.slack.com/archives/CKEYAPP/p1234567890123456';
const propertyURL='https://opshub.apps.opendoor.com/property/00000000-0000-4000-8000-000000000001';
const confirmedBody=note.slice(4,-4)+' '+slackURL+'\n\n'+propertyURL;
for(const heading of ['Remaining choices:','**Available options:**','Your choices:','Next options:','Options:']) {
  const offered=heading+'\n\n- '+post+'\n- Keep pending';
  assert.equal(History.inputQuestion(offered),offered.replace('\n\n','\n'));
}
for(const text of ['Matched profiles:\n- Alex Example\n- Jordan Example','Options:',
  'Options:\n- Keep pending\n- Keep pending','```\n'+menu+'\n```','> '+menu.replaceAll('\n','\n> ')])
  assert.equal(History.inputQuestion(text),'');
let runs=[],release,checkSupported=true,postSupported=true;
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
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true,ticket_blocker_recheck:checkSupported,merge_ticket_preparation:true,retained_ticket_steps:true,account_progress_review:true,filed_ticket_post:postSupported,filed_ticket_recheck:true,filed_ticket_check_and_post:checkSupported,reviewed_filed_note:true});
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
    if(body.ticket_step==='preview'){
      Object.assign(data.workflow,{stage:'blocked',ticket_preview:true,ticket_fields_ready:false,login_review:true,blocker_code:'ticket_preparation_pending'});
      data.result+='\n\n---\n\nPreview only. Nothing submitted or posted.';
    }
    if(body.ticket_step==='post_filed')Object.assign(data,{...runs[0].data,history_updated_at:Date.now(),ticket_check_only:true,
      workflow:{...runs[0].data.workflow,ticket_post_blocker:'Blocked: Ticket verified. Separate login at risk. Only 200 of 315 CONTACT notes were accessible.'}});
    if(body.ticket_step==='retry_filed')Object.assign(data,{...runs[0].data,history_updated_at:Date.now(),ticket_check_only:true,
      workflow:{...runs[0].data.workflow,ticket_post_blocker:'Blocked: Separate login at risk.'}});
    if(body.ticket_step==='post_reviewed'){
      const customer_url='https://opshub.apps.opendoor.com/customers/synthetic';
      Object.assign(data,{status:'finished',has_note:true,result:'```\n'+confirmedBody+'\n```\n\nOpsHub note posted. Account cleanup remains separate.',
        workflow:{stage:'complete',workflow_ticket:true,slack_url:slackURL,customer_url,account_cleanup_pending:true,
          posted_note:{note_id:'example',body:confirmedBody,customer_url}}});
    }
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation'])for(const variant of ['cleanup','preview','crlf','flagOnly','legacy','current']){
    const legacy=variant!=='current', isPreview=['preview','crlf','flagOnly'].includes(variant), isApproval=isPreview||variant==='cleanup';
    const result=({preview:cleanupPreview,crlf:crlfPreview,flagOnly:cleanupPreview,cleanup,legacy:summary,current:note+'\n\n'+summary})[variant];
    const data={status:'partial',result,...(variant==='flagOnly'?{needs_input:true}:!legacy?{needs_input:true,input_question:question}:{}),
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:legacy?'uncertain':'needs_input',
          workflow_ticket:!isApproval,...(!legacy?{question}:{})}})};
    const row={id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0123',data};
    const original=JSON.stringify(data),before=calls.length;runs=[row];
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id)&&requestRuns.selectedChatAvailable!==undefined,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(calls.length,before,'Opening the menu never continues a workflow');
    if(variant==='flagOnly'){
      const buttons=page.locator('#workflow-buttons button:visible');
      assert.deepEqual(await buttons.allTextContents(),answers,'A reply flag alone must not suppress the saved answer list: '+mode);
      await page.locator('#query').fill('Unsent synthetic follow-up');
      await page.evaluate(data=>displayRunResult(data,1),data);
      assert.deepEqual(await buttons.allTextContents(),answers,'Fresh and saved results must show the same buttons');
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
      assert.equal(calls.length,before);
    }
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),isApproval?answers:[post,'Keep pending']);
    if(isApproval)assert.equal(await page.locator('#workflow-question').textContent(),isPreview?survivingPrompt:approval);
    assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
    const originalResponse=page.locator('details.operator-context,.original-question-response');
    assert.equal(await originalResponse.count(),1);
    assert.equal(await originalResponse.getAttribute('open'),null);
    if(!legacy)assert.match(await page.locator('#output .copy-card pre').textContent(),/Property Address: 123 Example St/);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(blocker,isPreview?/note is pending contact cleanup[\s\S]*Keep: alex@example.invalid[\s\S]*Remove secondary email: other@example.invalid[\s\S]*requires approval/:
      isApproval?/Approval required[\s\S]*Keep both phone numbers. Note pending/:/remains unposted/);
    assert.doesNotMatch(blocker,/Remaining choices|Keep pending|using the verified ticket link|Apply this contact|Yes, apply|No, leave/);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    const selected=isApproval?answers[mode==='task'?0:1]:post;
    const stale=await page.getByRole('button',{name:selected,exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await stale.evaluate(button=>button.click());
    assert.equal(calls.length,before,'A detached choice cannot operate another conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:1000});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }
    const button=await page.getByRole('button',{name:selected,exact:true}).elementHandle();
    await button.click();await page.waitForFunction(()=>runInFlight);
    await button.evaluate(button=>button.click());
    for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(typeof release,'function','The fixture must receive the guarded continuation');
    assert.equal(calls.length,before+1,'The selected choice continues exactly once');
    assert.equal(calls.at(-1).query,selected);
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
  const profile = {name:'Alex Morgan',email:'alex@example.invalid',phones:['+12025550101','+12025550102'],
    link:'https://opshub.apps.opendoor.com/customers/11111111-1111-4111-8111-111111111111'};
  const prompt = 'Apply this exact contact cleanup to the selected profile?';
  const grouped = ['**Contact cleanup preview**','Caller profile: ['+profile.name+']('+profile.link+')',
    '**Keep:**','- '+profile.email+'\n- 202-555-0101','**Remove:**','- other@example.invalid\n- 202-555-0102',
    'The merge is complete. No cleanup changes have been saved. The note remains pending.',prompt,list].join('\n\n');
  const groupQuestion = prompt+'\n'+list;
  const compact = {id:'compact-cleanup',route:'xa-notes',query:'Preview contact cleanup',state:'finished',createdAt:2,updatedAt:3,
    data:{route:'xa-notes',notes_chat:caller,needs_input:true,status:'finished',task_post_requested:true,
      result:grouped,input_question:groupQuestion,profile_review:{version:1,request_id:'compact-cleanup',
        route:'xa-notes',workflow_id:caller.call_id,question:groupQuestion,records:[profile]}}};
  const initialCalls = calls.length;
  for (const [theme,width,height] of [['dark',1320,820],['light',390,800]]) {
    await page.setViewportSize({width,height});
    await open(compact);
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
    const panel = page.locator('#workflow-panel');
    assert.equal(await panel.getAttribute('data-cleanup-preview'),'true');
    assert.equal(await panel.locator('.profile-snapshot').count(),0);
    assert.deepEqual(await panel.locator('.cleanup-comparison h3').allTextContents(),['Keep','Remove']);
    assert.deepEqual(await panel.locator('.cleanup-comparison li').allTextContents(),
      [profile.email,'202-555-0101','other@example.invalid','202-555-0102']);
    assert.equal(await panel.locator('.cleanup-target a').getAttribute('href'),profile.link);
    assert.match(await panel.innerText(),/No cleanup changes have been saved\. The note remains pending/);
    assert.deepEqual(await panel.locator('#workflow-buttons button').allTextContents(),answers);
    const layout=await panel.evaluate(panel=>{
      const box=el=>el.getBoundingClientRect(), [a,b]=panel.querySelectorAll('.profile-snapshot-row');
      return {height:box(panel).height, sameRow:box(a).top===box(b).top,overflow:panel.scrollWidth>panel.clientWidth+1};
    });
    assert.ok(layout.height < (width>700 ? 345 : 525),JSON.stringify(layout));
    assert.equal(layout.sameRow,width>700);
    assert.equal(layout.overflow,false);
    assert.equal(await page.evaluate(()=>requestRuns().get('compact-cleanup').data.result),grouped);
  }
  await open({...compact,data:{...compact.data,result:grouped.replace('other@example.invalid','x'.repeat(60)+'@example.invalid')}});
  assert.equal(await page.locator('.cleanup-comparison').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  for (const result of [grouped.replace('**Keep:**','**Verify these:**'),grouped.replace('202-555-0102','202-555-0103'),
    grouped.replace(profile.link,'https://example.invalid/untrusted')]) {
    await open({...compact,data:{...compact.data,result}});
    assert.equal(await page.locator('.cleanup-comparison').count(),0);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/other@example\.invalid/);
  }
  assert.equal(calls.length,initialCalls,'Rendering or restoring a cleanup cannot approve it');
  await open(compact);
  await page.getByRole('button',{name:answers[1],exact:true}).click();
  await page.waitForFunction(()=>runInFlight);
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.at(-1).query,answers[1]);
  assert.equal(calls.at(-1).chat_binding.request_id,compact.id);
  assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('.cleanup-comparison').count(),0);
  await page.setViewportSize({width:1440,height:1000});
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
  let preview;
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
      assert.deepEqual(await actions.allTextContents(),['Post it']);
      if(step==='preview')preview=await page.evaluate(()=>{
        const {id,route,state,createdAt,updatedAt,data,origin_workflow_id,query}=[...requestRuns().values()].find(isCurrentRun);
        return {id,route,state,createdAt,updatedAt,data,origin_workflow_id,query,workflowId:data.workflow_id};
      });
    }
    await button.evaluate(el=>el.click());
    assert.equal(calls.length,count+1);
  }
  const conflict={...blocked,data:{...blocked.data,result:'Account progress: Three merges verified. A separate login would be disabled. Cleanup pending.',
    merge_progress:{version:1,request_id:blocked.id,workflow_id:blocked.data.workflow_id,updated_at:blocked.updatedAt,
      submitted:3,verified:3,login_warning:true,sole_phone_match:true}}};
  const heldBefore=calls.length;
  preview.data.merge_progress={...conflict.data.merge_progress,request_id:preview.id,updated_at:preview.updatedAt};
  postSupported=false;
  await open(preview);
  const fileButton=page.getByRole('button',{name:'Post it',exact:true});
  assert.deepEqual(await actions.allTextContents(),['Post it']);
  assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/merge|hold|review remaining profile/i);
  assert.equal(await page.locator('[data-workflow-blocker]').count(),0);
  assert.equal(await page.getByRole('button',{name:'Expand fields'}).isVisible(),true);
  await fileButton.click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('updated service'));
  assert.equal(calls.length,heldBefore);
  postSupported=true;
  await open({...preview,data:{...preview.data,result:'Contact evidence is incomplete.\n'+preview.data.result}});
  assert.match(await page.locator('[data-workflow-blocker]').innerText(),/Contact evidence is incomplete/);
  await open(preview);
  await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).updatedAt++);
  await fileButton.click();
  assert.equal(calls.length,heldBefore,'Stale fields cannot post');
  await open(preview);
  await page.locator('#query').fill('Preserve this unrelated text');
  const filedButton=await fileButton.elementHandle();
  await filedButton.evaluate(el=>{el.click();el.click()});
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,heldBefore+1);
  const submitted=calls.at(-1);
  assert.equal(submitted.ticket_step,'post_filed');
  assert.equal(submitted.ticket_version,preview.updatedAt);
  assert.equal(submitted.workflow_id,preview.data.workflow_id);
  assert.deepEqual(submitted.chat_binding,{request_id:preview.id,original_workflow_id:preview.origin_workflow_id});
  assert.equal(submitted.escalation_mode,undefined);
  assert.equal(submitted.merge_ticket,undefined);
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unrelated text');
  assert.equal(await page.locator('#workflow-heading').innerText(),'OpsHub note not posted');
  assert.deepEqual(await actions.allTextContents(),['Check and post note']);
  assert.match(await page.locator('#workflow-message').innerText(),/Ticket verified\.\s+Separate login at risk\.\s+Only 200 of 315/);
  assert.equal(await page.locator('#output .workflow-ticket-fields h2').count(),4);
  await filedButton.evaluate(el=>el.click());
  assert.equal(calls.length,heldBefore+1);
  const blockedSaved=await page.evaluate(()=>{
    const {id,route,state,createdAt,updatedAt,data,origin_workflow_id,query}=[...requestRuns().values()].find(isCurrentRun);
    return {id,route,state,createdAt,updatedAt,data,origin_workflow_id,query,workflowId:data.workflow_id};
  });
  checkSupported=false;
  await open(blockedSaved);
  assert.deepEqual(await actions.allTextContents(),['Check and post note']);
  const retryPost=page.getByRole('button',{name:'Check and post note',exact:true});
  await retryPost.click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('updated service'));
  assert.equal(calls.length,heldBefore+1);
  checkSupported=true;
  await open(blockedSaved);
  assert.equal(await page.locator('#workflow-message').isVisible(),true);
  assert.match(await page.locator('#workflow-question').innerText(),/won’t refile or change accounts/);
  assert.equal(await fileButton.count(),0);
  await page.locator('#query').fill('Preserve this unsent text');
  const readButton=await retryPost.elementHandle();
  await readButton.evaluate(el=>{el.click();el.click();});
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,heldBefore+2);
  assert.equal(calls.at(-1).ticket_step,'retry_filed');
  assert.equal(calls.at(-1).ticket_version,blockedSaved.updatedAt);
  assert.equal(calls.at(-1).chat_binding.request_id,blockedSaved.id);
  assert.equal(calls.at(-1).workflow_action,undefined);
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent text');
  assert.deepEqual(await actions.allTextContents(),['Check and post note']);
  assert.match(await page.locator('#workflow-message').innerText(),/Separate login at risk/);
  assert.doesNotMatch(await page.locator('#workflow-message').innerText(),/315/);
  await readButton.evaluate(el=>el.click());
  assert.equal(calls.length,heldBefore+2,'A detached retry cannot replay');
  const version='e'.repeat(64);
  const fields=[['Agent Email (optional)',''],['Full Address','123 Example St, Atlanta, GA 30337'],
    ['OpsHub Link',propertyURL],['Escalation/Feedback/Question','The seller remodeled the home after the previous assessment. Can the team reset the assessment so the seller can submit the updates?']];
  const pack='--- WORKFLOW TICKET ---\n\nOpen **Key App Escalation** in **#keyapp-escalations**.\n\n'
    +fields.map(([label,value])=>'**'+label+'**\n```\n'+value+'\n```').join('\n\n')+'\n\n---\n\nPreview only. Nothing submitted or posted.';
  const reviewed={...blockedSaved,data:{...blockedSaved.data,
    result:pack,reviewed_filed_note:{caller:'Alex',version,body:confirmedBody}}};
  await open(reviewed);
  assert.equal(calls.length,heldBefore+2);
  assert.deepEqual(await actions.allTextContents(),['Post it']);
  assert.match(await page.locator('#workflow-heading').innerText(),/Alex/);
  const grid=page.locator('#output .workflow-ticket-fields');
  assert.deepEqual(await grid.locator('h2').allTextContents(),fields.map(([label])=>label));
  assert.deepEqual(await grid.locator('pre').allTextContents(),fields.map(([,value])=>value));
  assert.equal(await page.locator('#output .workflow-ticket > h2').innerText(),'Key App Escalation');
  assert.equal(await page.locator('#output .channel-chip').innerText(),'#keyapp-escalations');
  assert.doesNotMatch(await page.locator('#output').textContent(),/Follow Up Link:|Reason for Call:|slack\.com|Preview only|Revise this note/);
  assert.equal(await page.locator('#output textarea,#output .workflow-ticket-note,#output [data-workflow-blocker]').count(),0);
  for (const [theme,width,height] of [['dark',1463,800],['light',390,690],['light',1280,780]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.querySelector('.conversation-body').scrollTop=0;},theme);
    await page.waitForFunction(()=>(document.documentElement.dataset.navigation==='expanded')===matchMedia('(min-width:1101px)').matches);
    await page.evaluate(()=>Promise.all(document.querySelector('main.app-shell').getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity)
      .map(a=>a.finished.catch(()=>{}))));
    assert.equal(await grid.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await fileButton.isVisible(),true);
    const path=await artifactPath('reviewed-fields-'+width+'.png');
    await page.screenshot({path});console.log('PREVIEW '+path);
  }
  await grid.getByRole('button',{name:'Copy opshub link'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),propertyURL);
  await page.getByRole('button',{name:'Expand fields'}).click();
  const expanded=page.locator('#workflow-ticket-dialog');
  assert.deepEqual(await expanded.locator('.copy-card > pre').allTextContents(),fields.map(([,value])=>value));
  await expanded.getByRole('button',{name:'Copy all fields'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),fields.map(([label,v])=>label+':\n'+v).join('\n\n'));
  await page.keyboard.press('Escape');
  assert.equal(calls.length,heldBefore+2,'No write before Post it');
  await page.evaluate(()=>{document.querySelector('.workflow-ticket').dataset.reviewedVersion='stale';});
  await fileButton.click();
  assert.equal(calls.length,heldBefore+2,'A stale fields view cannot post');
  await open(reviewed);
  await page.locator('#query').fill('Unsent other message');
  await fileButton.evaluate(el=>{el.click();el.click()});
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,heldBefore+3);
  assert.equal(calls.at(-1).ticket_step,'post_reviewed');
  assert.equal(calls.at(-1).reviewed_version,version);
  assert.equal(calls.at(-1).chat_binding.request_id,blockedSaved.id);
  assert.equal(calls.at(-1).body,undefined);
  assert.doesNotMatch(await page.locator('#output').textContent(),/Follow Up Link:|slack\.com/);
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#query').inputValue(),'Unsent other message');
  assert.equal(await grid.count(),0);
  assert.equal(await page.locator('#output [data-card-type="opshub-note"] > pre').textContent(),confirmedBody);
  assert.match(await page.locator('#workflow-heading').innerText(),/OpsHub note posted/);
  assert.equal(await fileButton.count(),0);
  const reviewBefore=calls.length;
  await open(conflict);
  assert.equal(await page.locator('#workflow-heading').innerText(),'3 merges verified · Login review needed');
  assert.match(await page.locator('#workflow-message').innerText(),/Sole-phone merge review/);
  assert.deepEqual(await actions.allTextContents(),['Check again','Review remaining profile','Preview ticket fields','Keep on hold']);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0);
  const activity=History.build([conflict],[])[0].workflows.find(item=>item.category==='merges');
  assert.equal(activity.status,'3 merges verified · Login review needed');
  assert.equal(activity.confirmed,false);
  for(const change of [{workflow_id:'other'},{request_id:'other'},{updated_at:12345},{verified:4}]){
    const stale={...conflict,data:{...conflict.data,merge_progress:{...conflict.data.merge_progress,...change}}};
    assert.equal(History.accountProgress(stale).heading,'Login review needed','No count from mismatched evidence');
  }
  assert.equal(calls.length,reviewBefore);
  await page.getByRole('button',{name:'Review remaining profile',exact:true}).click();
  for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,reviewBefore+1);
  assert.equal(calls.at(-1).ticket_step,'verify_fields');
  assert.equal(calls.at(-1).chat_binding.request_id,conflict.id);
  assert.match(calls.at(-1).query,/read-only/);
  release();await page.waitForFunction(()=>!runInFlight);
  await open({...saved,data:{...saved.data,workflow:{stage:'complete',workflow_ticket:true,note_id:'confirmed',
    posted_note:{note_id:'confirmed'}},result:'Synthetic completion.'}});
  assert.equal(await check.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: shared posting menus and filed-ticket rechecks, separate merge decisions, exact caller and version binding, inactive/old service, stale, duplicate and unsent-answer guards.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
