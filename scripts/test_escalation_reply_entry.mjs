// Fictional saved work + a private headless browser. No live app or connectors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const pair='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const question='Which handling is intended?\n- Use the assigned advisor.\n- A different case was intended—provide the corrected identifier.\n- Keep pending.';
const alternative='Should I use the retained case, with the assigned advisor, or did you intend a different case?';
const ticket={ticket_id:'5123456',context_version:'synthetic-ticket-version',running:false,
  turns:[{role:'assistant',status:'finished',request_id:'ticket-draft',text:pair}]};
let release,supported=true;
const notes={id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true};
const make=(mode,q=question)=>({id:'saved-'+mode,route:mode==='notes'?'xa-notes':mode==='task'?'xa-admin-account-merge':'xa-quick-slack',
  state:'finished',createdAt:10,updatedAt:20,seenAt:1,query:'Synthetic retained request',
  data:{status:'partial',needs_input:true,input_question:q,result:'Posting remains blocked.\n\n'+q,
    ...(mode==='notes'?{route:'xa-notes',notes_chat:notes,task_post_requested:true}
      :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
      :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',ticket_escalation:{ticket_id:ticket.ticket_id,context_version:ticket.context_version},
        workflow:{stage:'needs_input',question:q}})}});
let runs=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[ticket]});
  else if(path==='/api/notes-chat')data.notes_chat=notes;
  else if(path==='/api/ticket-chats')Object.assign(data,{tickets:[ticket],ticket_chat:ticket});
  else if(path==='/api/runtime')Object.assign(data,{integration:'codex-project-runtime-v1',zendesk_project_native:true,
    selected_chat_continuity:supported,escalation_call_note:supported,ticket_escalation_request_boundary_v2:true});
  else if(path==='/api/zendesk-status')data.tickets=(body.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',available:true,label:'Open'}));
  else if(path==='/api/run'){
    calls.push(body);await new Promise(resolve=>{release=resolve;});release=null;
    if(body.note_instead)Object.assign(data,{route:'xa-notes',notes_chat:{...notes,needs_input:false},
      result:'Synthetic note.',post_receipt:{note_id:'synthetic-note'},post_status:'posted'});
    else Object.assign(data,{route:body.workflow_route,result:'Synthetic reply received. No external action performed.',
      ...(body.workflow_id?{workflow_id:body.workflow_id,workflow:{stage:'prepared'}}
        :body.task_workflow_id?{task_workflow_id:body.task_workflow_id,task_route:'xa-admin-account-merge'}
        :{notes_chat:{...notes,needs_input:false}})});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1470,height:760}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  async function open(row){
    runs=[row,{id:'ticket-draft',route:'zendesk',ticketId:ticket.ticket_id,state:'finished',createdAt:1,updatedAt:1,seenAt:1,
      query:'Synthetic ticket draft',data:{status:'finished',route:'zendesk',ticket_id:ticket.ticket_id,result:pair}}];
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id)&&requestRuns.selectedChatAvailable!==undefined,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
  }
  async function settle(){while(!release)await new Promise(resolve=>setTimeout(resolve,5));release();await page.waitForFunction(()=>!runInFlight);}
  for(const mode of ['notes','task','escalation']){
    const row=make(mode),before=calls.length;await open(row);
    const summary=page.locator('#workflow-answer-details summary');
    assert.equal(await summary.isVisible(),true,mode+': structured choices retain a free-text fallback');
    await summary.click();
    assert.equal(await page.locator('#workflow-reply').inputValue(),'','The custom field never exposes generated answer scripts');
    await page.locator('#workflow-reply').fill('Clarification for this retained request; keep it pending.');
    await page.getByRole('button',{name:'Use the assigned advisor.',exact:true}).click();
    assert.equal(calls.length,before,'Choice clicks cannot overwrite an existing custom reply');
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Clarification for this retained request; keep it pending.');
    const submit=await page.locator('#workflow-continue').elementHandle();
    await page.locator('#workflow-continue').click();await page.waitForFunction(()=>runInFlight);
    await submit.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Repeated submission cannot send the same reply twice');
    assert.equal(calls.at(-1).query,'Clarification for this retained request; keep it pending.');
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
    assert.equal(calls.at(-1).ticket_id,undefined,'A ticket-related escalation reply is not a Zendesk drafting request');
    if(mode==='escalation')assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).notes_chat_context.call_id,notes.call_id);
    await settle();
  }
  supported=false;await open(make('escalation'));const paused=calls.length;
  await page.getByRole('button',{name:'Use the assigned advisor.',exact:true}).click();
  await page.locator('#workflow-continue').click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('Reply not started.'));
  assert.equal(calls.length,paused,'A missing continuation capability never starts a workflow');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'','A refused structured reply never fills the custom field with a generated script');
  await page.getByRole('button',{name:'Keep pending.',exact:true}).click();
  supported=true;await page.locator('#workflow-continue').click();await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.at(-1).query,'Which handling is intended?\nKeep pending.','A changed selection cannot submit the refused old answer');
  await settle();
  await open(make('escalation'));
  const shortcut=page.locator('#workflow-reply-shortcut');
  assert.equal(await shortcut.isVisible(),true,'A buried question has a pinned shortcut');
  const before=calls.length;await shortcut.click();
  assert.equal(calls.length,before,'Finding a question never continues it');
  assert.equal(await page.locator('#workflow-buttons button').first().evaluate(el=>el===document.activeElement),true);
  await page.locator('#workflow-answer-details summary').click();
  await page.locator('#workflow-reply').fill('Unsent custom answer, separate from the message below.');
  await page.locator('#query').fill('Unsent escalation clarification.');
  await page.locator('#ticket-workflow-tabs').getByRole('button',{name:'Zendesk reply',exact:true}).click();
  assert.equal(await shortcut.isVisible(),false);
  await page.locator('#query').fill('Unsent Zendesk clarification.');
  await page.locator('#ticket-workflow-tabs').getByRole('button',{name:'Escalation',exact:true}).click();
  assert.equal(await page.locator('#query').inputValue(),'Unsent escalation clarification.');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'Unsent custom answer, separate from the message below.');
  assert.equal(await page.locator('#workflow-reply').isVisible(),true,'Unsent answer reopens its own field');
  await page.screenshot({path:await artifactPath('escalation-typed-answer.png')});
  assert.match(await page.locator('#query').getAttribute('placeholder'),/this escalation/);
  await page.locator('#submit').click();await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
  assert.equal(calls.at(-1).ticket_id,undefined);await settle();
  await open({...make('escalation'),updatedAt:21});
  assert.equal(await page.locator('#workflow-reply').inputValue(),'','An answer cannot migrate to a new version of the saved request');
  // Complete receipts must not suppress an independent, still-open question.
  const posted=make('escalation',alternative);
  posted.data.workflow={...posted.data.workflow,stage:'complete',posted_note:{note_id:'synthetic-note'},
    slack_url:'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'};
  await open(posted);
  assert.equal(await page.locator('#workflow-reply').inputValue(),'','An answer cannot migrate to a changed question');
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
    ['I use the retained case, with the assigned advisor','did you intend a different case']);
  assert.equal(await page.locator('#workflow-form').isVisible(),true);
  assert.equal(await page.locator('[data-workflow-action="post_note"]').count(),0,'An existing receipt never creates a repost button');
  // Pinned ordinary-follow-up shortcut focuses the real saved composer, no hidden form.
  const drafted=make('escalation');Object.assign(drafted.data,{needs_input:false,input_question:'',result:'Synthetic draft, not sent.'});
  drafted.data.workflow={stage:'drafted',draft_id:'synthetic-draft'};await open(drafted);
  await page.locator('#query').fill('Keep this unsent detail.');const count=calls.length;
  await shortcut.click();assert.equal(calls.length,count);
  assert.equal(await page.locator('#query').evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent detail.');
  for(const [width,height] of [[1470,760],[1100,620],[390,700]])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await shortcut.isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  const pending=make('escalation','Can you confirm this is the buyer’s agent for this property?');
  delete pending.data.ticket_escalation;
  pending.data.result='An earlier request is on file. Slack and the OpsHub note are pending.\n\n'+pending.data.input_question;
  const post=page.getByRole('button',{name:'Post note only',exact:true});
  await page.setViewportSize({width:1470,height:810});
  for (const mode of ['notes','task','escalation']) {
    const q='Can you confirm Alex Example represents the buyer under contract at 123 Example Dr?';
    const row=make(mode,q);
    delete row.data.ticket_escalation;
    row.data.result='Confirmed all three profiles belong to Alex Example.\n\nOpsHub denied access to additional details.\n\nThe merge, Slack escalation and OpsHub note remain pending.\n\n'+q;
    const before=calls.length;
    await open(row);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Yes','No']);
    assert.equal(await post.count(),0);
    assert.equal(calls.length,before);
    await page.getByRole('button',{name:'Yes',exact:true}).click();
    await settle();
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,'Regarding “'+q+'”: Yes.');
    assert.equal(calls.at(-1).note_instead,undefined);
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
    if(mode==='escalation')assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    const id=make(mode,'Can you confirm which identifier is correct for Alex?');
    delete id.data.ticket_escalation;
    id.data.result='Confirmed Alex represents the buyer.\n\nMerge blocked before submission: Admin shows conflicting TESTMLS identifiers on the two agent profiles, 555001 and XX555002.\n\nNeither the Slack escalation nor the OpsHub note has been posted.\n\n'+id.data.input_question;
    await open(id);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['555001','XX555002']);
    assert.equal(await post.count(),0);
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/which identifier/i);
    assert.equal(calls.length,before+1);
    if (mode==='escalation') {
      assert.deepEqual(await page.locator('.escalation-review-lines > span > :first-child').allTextContents(),['Confirmed','Blocker','Status']);
      const preview=await artifactPath('escalation-identifier-review.png');
      await page.locator('#workflow-panel').screenshot({path:preview});
      console.log('Synthetic preview:',preview);
      await page.getByRole('button',{name:'XX555002',exact:true}).click();
      await settle();
      assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
      assert.equal(calls.at(-1).query,'XX555002');
      assert.equal(calls.at(-1).note_instead,undefined);
    }
  }
  const start=calls.length;
  await open(pending);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Yes','No']);
  await page.locator('#workflow-answer-details summary').click();
  assert.equal(await page.locator('#workflow-reply').isVisible(),true);
  const details="No need to escalate. I'll explain the existing instructions.";
  await page.locator('#workflow-reply').fill(details);
  await page.locator('#workflow-reply').press('Enter');
  assert.equal(calls.length,start,'Cancellation alone does not post or escalate');
  assert.match(await page.locator('#workflow-reply-status').innerText(),/Post note only/);
  await page.locator('#query').fill('Separate unsent draft');
  const old=await post.elementHandle();
  await post.click();await old.evaluate(button=>button.click());
  await settle();
  assert.equal(calls.length,start+1);
  assert.equal(calls.at(-1).query,'Post only the OpsHub note. Do not escalate.\n\n'+details);
  assert.deepEqual(calls.at(-1).note_instead,{workflow_id:'synthetic-escalation',updated_at:20});
  assert.equal(calls.at(-1).chat_binding.request_id,pending.id);
  assert.equal(calls.at(-1).workflow_route,'xa-notes');
  for(const key of ['workflow_id','escalation_mode','workflow_action','notes_chat_context','ticket_id'])
    assert.equal(calls.at(-1)[key],undefined,key);
  assert.equal(await page.locator('#query').inputValue(),'Separate unsent draft');
  assert.equal(await post.count(),0);
  await old.evaluate(button=>button.click());
  const declined=make('escalation');
  Object.assign(declined,{query:details,data:{route:'xa-quick-slack',workflow_id:'synthetic-escalation',
    status:'partial',workflow:{stage:'uncertain'},result:'Understood. No Slack escalation or OpsHub note posted.'}});
  await open(declined);
  assert.equal(await post.isVisible(),true);
  assert.equal(await page.getByText('Continue unfinished work',{exact:true}).count(),0);
  assert.equal(calls.length,start+1);
  await post.click();await settle();
  assert.equal(calls.at(-1).query,'Post only the OpsHub note. Do not escalate.');
  await open(pending);
  await page.locator('#workflow-answer-details summary').click();
  await page.locator('#workflow-reply').fill('Yes, this is the buyer’s agent.');
  await page.locator('#workflow-continue').click();await settle();
  assert.equal(calls.at(-1).workflow_action,'reply');
  assert.equal(calls.at(-1).note_instead,undefined);
  await open(pending);
  await page.locator('#query').fill(details);
  await page.locator('#submit').click();
  assert.equal(await page.locator('#workflow-reply').inputValue(),details);
  assert.equal(calls.length,start+3);
  await page.locator('#workflow-reply').fill('No need to escalate. Just post the note.');
  await page.locator('#workflow-reply').press('Enter');await settle();
  assert.equal(calls.at(-1).workflow_route,'xa-notes');
  assert.equal(calls.at(-1).workflow_action,undefined);
  supported=false;await open(pending);
  await page.locator('#workflow-answer-details summary').click();
  await page.locator('#workflow-reply').fill(details);
  await page.locator('#workflow-reply').press('Enter');
  await post.click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('updated local service'));
  assert.equal(calls.length,start+4);
  assert.equal(await page.locator('#workflow-reply').inputValue(),details);
  supported=true;
  for(const row of [make('notes','What happened?'),make('task','What happened?'),make('escalation'),posted,
      {...pending,data:{...pending.data,post_recovery_required:true}}]){
    await open(row);assert.equal(await post.count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: typed structured replies in all retained workflows, scoped inline alternatives, independent questions after receipts, pinned reply discovery, ticket round-trip and separate unsent composers; isolated fixtures only.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
