// Synthetic history and isolated browser only. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import History from '../history-view.js';
const reminder = 'Draft in #synthetic-escalations — not sent. The connector blocked sending; the OpsHub note remains unposted. Send the draft, then click Post it.';
const expanded = 'The pending Slack draft is still blocked from connector sending by the previously confirmed channel restriction. Please send the existing draft in #synthetic-escalations, then say `Post it` so I can locate the sent message and complete the OpsHub note.';
const formatted = 'Profile contact cleanup is verified. The connector rejected sending to #synthetic-escalations. A draft is saved in the existing thread, not sent. Send it, then click **Post it**. The OpsHub note remains unposted.';
const manual = 'Draft ready in [#synthetic](https://example.invalid/archives/C123). Slack blocked automatic sending. Send manually, then click **Post it** to complete the OpsHub note.';
const reply = 'Send the draft manually, then reply **Post it** to complete the OpsHub note.';
const handoffs = [reminder, expanded, formatted, manual, reply, reply.replace('reply','reply with'),
  'Send it, then click __Post it__.', 'Send it, then click **`Post it`**.',
  'Send the saved Slack message in `#synthetic-escalations`, then click “Post it”.',
  'Please send your pending draft manually in Slack, then type Post it.'];
const note = '```\nProperty Address: 123 Example St, Example, GA 30000\n\nReason for Call: Agent called about an inspection.\n\nCustomer Concerns: Needs an itemized list.\n\nSolution Offered: Prepared an escalation to Alex Example.\n\nFollow Up Link:\n```';
const call = {id:'synthetic-session', call_id:'synthetic-call', ready:true, attention:true};
const state = {stage:'needs_input', question:reminder, draft_id:'synthetic-draft',
  blocker_code:'mcp_externally_shared_channel_restricted', message:'Choose an answer for each question below. To check your profile edit first, type “check again”.'};
const variants = [
  {route:'xa-notes', notes_chat:call, task_post_requested:true},
  {route:'xa-admin-account-merge', task_route:'xa-admin-account-merge', task_workflow_id:'synthetic-task'},
  {route:'xa-quick-slack', workflow_id:'synthetic-escalation', workflow:state},
];
const assignment = 'The incorrect phone assignment remains unresolved.';
const assignmentChoice = 'Why is the caller’s number on the other profile?\n- Incorrectly attached\n- Legitimately shared\n- I’m not sure';
const assignmentResult = note+'\n\nNOT POSTED: The caller is verified. The other profile has only the caller’s number.\n\n'+assignment;
for (const variant of variants) {
  const saved = {...variant, status:'finished', needs_input:true, input_question:assignment,
    ...(variant.workflow ? {workflow:{stage:'needs_input',question:assignment}} : {}), result:assignmentResult};
  const original = JSON.stringify(saved);
  assert.equal(History.inputQuestion(assignmentResult), '');
  assert.equal(History.pendingOutcome(saved).question, '');
  assert.equal(History.pendingOutcome(saved).reportedNotPosted, true);
  assert.ok(History.pendingOutcome(saved).detail.includes(assignment));
  for (const prompt of [assignmentChoice, 'Please provide the caller phone.', 'The caller email remains unresolved.']) {
    assert.equal(History.pendingOutcome({...saved,result:assignmentResult+'\n\n'+prompt}).question, prompt);
  }
  assert.equal(JSON.stringify(saved),original);
}
assert.equal(History.inputQuestion(reminder), '');
assert.equal(History.inputQuestion('Send it in Slack, then click Post it.'), '');
assert.equal(History.inputQuestion('Send the draft, then say `Post it`.'), '');
assert.equal(History.inputQuestion('Send this message in Slack and type Post it.'), '');
assert.match(History.inputQuestion('Please send the caller customer-page link.'), /Please send/);
for (const reminder of handoffs) for (const variant of variants) {
  const extra = {...variant, ...(variant.workflow ? {workflow:{...state, question:reminder}} : {})};
  assert.equal(History.inputQuestion(reminder), '');
  const data = {status:'finished', result:note+'\n\nThe OpsHub note remains unposted.\n\n'+reminder, needs_input:true, input_question:reminder, ...extra};
  const original = JSON.stringify(data);
  assert.equal(History.pendingOutcome(data).question, '');
  assert.equal(History.pendingOutcome(data).reportedNotPosted, true);
  assert.equal(JSON.stringify(data), original, 'Display repair never rewrites saved data');
  for (const question of ['Please provide the caller phone number.', 'Which caller is this?\n\n- Alex Example\n- Separate customer']) {
    const combined = reminder+' '+question;
    const pending = History.pendingOutcome({...data, result:note+'\n\n'+combined,
      input_question:combined, ...(data.workflow ? {workflow:{...state, question:combined}} : {})});
    assert.ok(pending.question.includes(question.replace(/\n\n/g, '\n')));
    assert.doesNotMatch(pending.question, /then click Post it/);
  }
}
for (const text of ['Please send the caller customer-page link.',
  'Please send manually, then confirm the caller.',
  'Send manually, then click **Post it**?\n- Yes\n- No',
  'Please send the existing draft after confirming which caller is correct.',
  'Send the draft, then say Post it?\n- Yes\n- No',
  'Send the draft, then click **Post it**?\n- Yes\n- No']) {
  assert.ok(History.inputQuestion(text), 'Real requests and explicit choices remain questions');
}
for (const text of ['```\n'+expanded+'\n```', '> '+expanded,
  'Do not send the existing draft in #synthetic-escalations, then say Post it.',
  'The caller said "Send the existing draft in #synthetic-escalations, then say Post it."']) {
  assert.equal(History.hasManualPostHandoff(text),false,'Quoted/copyable text is not a next-step offer');
}
const {chromium} = createRequire(import.meta.url)('playwright');
let runs = [], complete;
let linkRetry = true;
let callerGuard = false;
const actions = [];
// The client enters its busy state before the loopback server receives the
// body. Wait for that receipt, then still assert the exact request count.
async function waitForAction() {
  const deadline=performance.now()+3000;
  while(!actions.length && performance.now()<deadline)
    await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(actions.length,1);
}
const assets = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const part of req) raw+=part;
    const payload=raw ? JSON.parse(raw) : {};
    res.setHeader('Content-Type','application/json');
    if (path==='/api/escalation-destinations') {
      res.end(JSON.stringify({source_verified:true,channel_labels:{CTEST:'#synthetic-escalations'}}));
      return;
    }
    if (path==='/api/run') {
      actions.push(payload);
      complete=()=>res.end(JSON.stringify({status:'partial', route:'xa-quick-slack', workflow_id:'synthetic-escalation',
        workflow:{stage:'blocked',blocker_code:'reported_blocker'},result:'Blocked: synthetic connector unavailable. No note was posted.'}));
      return;
    }
    res.end(JSON.stringify({status:'finished', ...(path==='/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path==='/api/notes-chat' ? {notes_chat:call} : {tickets:[],zendesk_project_native:true,
          selected_chat_continuity:true,escalation_draft_link_retry:true,escalation_draft_channel_lookup:linkRetry,
          integration:'codex-project-runtime-v1',escalation_shared_phone_guard:callerGuard})}));
    return;
  }
  const file=path==='/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage(); const errors=[];
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  {
    const viewport = page.viewportSize();
    await page.setViewportSize({width:1350,height:650});
    for (const variant of variants) for (const question of ['',assignmentChoice]) {
      const data = {...variant, status:'finished', needs_input:true, input_question:assignment,
        ...(variant.workflow ? {workflow:{stage:'needs_input',question:assignment}} : {}),
        result:assignmentResult+(question?'\n\n'+question:'')};
      const frozen=JSON.stringify(data);
      runs=[{id:'assignment',route:data.route,state:'finished',query:'Synthetic caller',createdAt:10,updatedAt:20,data}];
      await page.goto(origin);
      await page.waitForFunction(()=>requestRuns().has('assignment'));
      await page.evaluate(()=>showRequest('assignment'));
      assert.equal(await page.getByRole('button',{name:'Add missing details'}).count(),0);
      assert.equal(await page.locator('#workflow-form').isVisible(),Boolean(question));
      if (question) {
        assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
          ['Incorrectly attached','Legitimately shared','I’m not sure']);
      } else if (variant.notes_chat) {
        assert.equal(await page.locator('#workflow-panel').isVisible(),false);
        const notice=page.locator('[data-workflow-blocker]');
        assert.match(await notice.innerText(),/In Follow-up, ask to recheck/);
        assert.equal((await notice.innerText()).split(assignment).length,2);
        assert.equal(await notice.evaluate(el=>{
          const bounds=el.getBoundingClientRect(), reader=el.closest('#output').getBoundingClientRect();
          return bounds.top>=reader.top && bounds.bottom<=reader.bottom;
        }),true,'The full blocker and next step fit in the short reader without scrolling');
        const path=await artifactPath('assignment.png');
        await page.screenshot({path});console.log('Preview: '+path);
      }
      assert.equal(actions.length,0);
      assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('assignment').data)),frozen);
    }
    const prompt = 'Alex’s profile remains unchanged. The note is still pending. Would you like me to post it directly to Alex’s verified profile and leave Riley’s account untouched?';
    const refusal = 'I can’t safely merge Riley’s account into Alex’s because you confirmed they are different people. The merge could combine their unrelated customer histories.';
    const event = (tool,server)=>({tool,server,outcome:'completed',result_check:'no-reported-error'});
    const saved = (id,t,result,question,calls)=>({id,route:'xa-notes',state:'finished',createdAt:t,updatedAt:t+1,
      query:'Synthetic request '+id, data:{...variants[0],result,notes_chat:{...call,needs_input:true},
        status:'finished',needs_input:true,input_question:question,tool_receipts:{truncated:false,calls}}});
    const first = saved('lookup',10,assignmentChoice,assignmentChoice,[event('opshub_execute_action','opendoor-opshub')]);
    const blocked = saved('wrong-number',20,assignmentResult,assignment,[]);
    blocked.query='Different people, number incorrectly attached';
    const offer = saved('alternative',30,refusal+'\n\n'+prompt,prompt,[event('command_execution')]);
    const button = page.getByRole('button',{name:'Merge and post note',exact:true});
    const noteOnly = page.getByRole('button',{name:'Post note only',exact:true});
    const openCall = async rows=>{
      runs=rows;
      await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),runs.at(-1).id);
      await page.evaluate(id=>showRequest(id),runs.at(-1).id);
    };
    await openCall([first,blocked]);
    assert.equal(await button.isVisible(),true);
    assert.equal(await noteOnly.isVisible(),true);
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/In Follow-up/);
    const oldButton=await button.elementHandle();
    await page.evaluate(()=>showRequest('lookup'));
    await oldButton.evaluate(b=>b.click());
    assert.equal(actions.length,0);
    for (const query of ['Not sure', 'Different people, legitimately shared']) {
      await openCall([first,{...blocked,query},offer]);
      assert.equal(await noteOnly.count(),0);
      assert.equal(await button.count(),0);
    }
    for (const delta of [{merge_receipt:{status:'completed'}},{note_receipts:[{}]},
        {external_action_unconfirmed:true},{task_post_requested:false},{post_recovery_required:true},
        {tool_receipts:{truncated:true,calls:[]}},{tool_receipts:{truncated:false,calls:[event('browser_click')]}},
        {result:offer.data.result+'\n\nWhich profile should survive?'}, {display_reply_choices:{question:prompt,options:['First','Second']}}]) {
      await openCall([first,blocked,{...offer,data:{...offer.data,...delta}}]);
      assert.equal(await button.count(),0,JSON.stringify(delta));
      assert.equal(await noteOnly.count(),0,JSON.stringify(delta));
    }
    await openCall([first,blocked,offer]);
    assert.equal(await button.isVisible(),true);
    assert.equal(await noteOnly.isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'Answer question',exact:true}).count(),0);
    assert.equal(await page.locator('#workflow-reply').isVisible(),false);
    assert.equal(await page.locator('#workflow-question').isVisible(),false);
    await page.waitForFunction(()=>{
      const b=document.querySelector('[data-post-note-only]').getBoundingClientRect();
      const reader=document.querySelector('.conversation-body').getBoundingClientRect();
      return b.top>=reader.top && b.bottom<=reader.bottom;
    },null,{timeout:3000});
    const path=await artifactPath('continue-merge.png');
    await page.screenshot({path});console.log('Preview: '+path);
    await page.evaluate(()=>{input.value='Unsent draft';});
    await noteOnly.click();
    assert.equal(await page.evaluate(()=>input.value),'Unsent draft');
    await page.evaluate(()=>{input.value='';});
    runs=[first,blocked,{...offer,updatedAt:99}];
    await button.click();
    await page.waitForFunction(()=>document.querySelector('#workflow-message').textContent.includes('Nothing was started'),null,{timeout:3000});
    assert.equal(actions.length,0);
    for (const pick of [button,noteOnly]) {
      await openCall([first,blocked,offer]);
      await pick.evaluate(b=>{
        b.click(); b.click();
        document.querySelectorAll('#workflow-buttons button').forEach(other=>other.click());
      });
      await waitForAction();
      if (pick===button) assert.match(actions[0].query,/^Merge and post note.*Recheck the saved phone assignment/);
      else assert.match(actions[0].query,/^Post note only\..*Leave both profiles unchanged/);
      assert.deepEqual(actions[0].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
      assert.deepEqual(actions[0].chat_binding,{request_id:offer.id,original_workflow_id:'notes:'+call.call_id});
      complete();await page.waitForFunction(()=>!runInFlight);
      assert.equal(actions.length,1);
      actions.length=0;
    }
    const stoppedText = 'Verified that Alex’s number is Taylor’s only saved phone. Admin warns that merging would permanently delete Taylor’s qualification data.\n\n'
      +'**No merge was submitted, Alex’s profile remains unchanged, and the note is pending.** The qualification data loss requires review before proceeding.';
    const trace = [event('opshub_execute_action','opendoor-opshub'),event('command_execution'),
      ...['browser_navigate','browser_list_tabs','browser_execute_script','browser_close_tab'].map(tool=>event(tool,'browser-mcp')),
      {tool:'command_execution',outcome:'failed',failure_kind:'execution-error',result_check:'reported-error'}];
    const pause = saved('pause',40,stoppedText,'',trace);
    pause.query='Merge and post note. Recheck the saved phone assignment under Verified-caller sole-phone recovery.';
    Object.assign(pause.data,{status:'partial',needs_input:false,notes_chat:call});
    assert.equal(History.pendingOutcome(pause.data).qualificationPause,true);
    for (const suffix of [' Merge submitted.', ' Login loss requires approval.', ' Merge failed.',
      ' Submission outcome unknown.', ' Which profile?', ' Access denied.', ' Credentials changed.']) {
      assert.ok(!History.pendingOutcome({...pause.data,result:stoppedText+suffix})?.qualificationPause,suffix);
    }
    const prior=[first,blocked,offer];
    const resume=page.getByRole('button',{name:'Resume merge and post',exact:true});
    for (const row of [{...pause,query:'Post note only'}, {...pause,notesCallId:'other'},
      ...[{post_receipt:{note_id:'older'}},{merge_receipt:{state:'done'}},{external_action_unconfirmed:true},
        {tool_receipts:{truncated:true,calls:trace}},{task_post_requested:false},
        ...['browser_click','opshub_execute_mutation','unknown'].map(tool=>({
          tool_receipts:{truncated:false,calls:[event(tool,'browser-mcp'),...trace]}})),
        {tool_receipts:{truncated:false,calls:[trace.at(-1),...trace.slice(0,-1)]}}
      ].map(delta=>({...pause,data:{...pause.data,...delta}}))]) {
      await openCall([...prior,row]);
      assert.equal(await resume.count()+await button.count()+await noteOnly.count(),0);
    }
    await openCall([pause]);
    assert.equal(await resume.count()+await button.count()+await noteOnly.count(),0,'Prose alone never establishes the original selection');
    {
      await openCall([...prior,pause]);
      assert.equal(actions.length,0);
      const notice=page.locator('[data-workflow-blocker]');
      assert.match(await notice.innerText(),/Merge paused before submission.*OpsHub note pending/);
      assert.match(await notice.innerText(),/permanently delete Taylor’s qualification data/);
      assert.doesNotMatch(await notice.innerText(),/posting not confirmed|requires review before proceeding/);
      assert.equal(await button.count()+await noteOnly.count(),0,'Do not repeat a completed choice');
      assert.equal(await resume.isVisible(),true);
      const preview=await artifactPath('qualification-pause.png');
      await page.screenshot({path:preview});console.log('Preview: '+preview);
      runs=[...prior,{...pause,updatedAt:50}];
      await resume.click();
      await notice.getByText(/Nothing was started/).waitFor({timeout:3000});
      assert.equal(actions.length,0);
      await openCall([...prior,pause]);
      await resume.evaluate(b=>{b.click();b.click();});
      await waitForAction();
      assert.match(actions[0].query,/^Resume merge and post\..*Final Admin warning review/);
      assert.deepEqual(actions[0].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
      assert.deepEqual(actions[0].chat_binding,{request_id:pause.id,original_workflow_id:'notes:'+call.call_id});
      complete();await page.waitForFunction(()=>!runInFlight);
      assert.equal(actions.length,1);
      actions.length=0;
    }
    await page.setViewportSize(viewport);
  }
  {
    const workflow='synthetic-escalation',route='xa-quick-slack';
    const draft={draft_id:'synthetic-draft',draft_url:'https://example.slack.com/archives/CTEST'};
    const named='Slack blocked automatic sending. [Draft ready in #support-hsa-escalations]('+draft.draft_url+'), not sent.\n\nSend the draft, then click **Post it** to complete the OpsHub note.';
    const question="I couldn’t verify the submitted Slack message. Please paste its permalink so I can post the missing note. Nothing was sent or posted.";
    const result="No matching CONTACT note exists on [Alex Example’s OpsHub profile](https://opshub.example.invalid/customers/fixture).\n\n"+question;
    const member=(id,createdAt,data)=>({id,createdAt,updatedAt:createdAt+1,workflowId:workflow,route,
      state:'finished',query:id==='draft'?'Synthetic escalation':'Post OpsHub note',data:{route,workflow_id:workflow,...data}});
    const first=member('draft',10,{status:'finished',result:note+'\n\n'+named,workflow:{stage:'drafted',...draft,
      message:'Left the Slack message in drafts. Send it in Slack, then click Post it to post the OpsHub note.'}});
    const miss=member('miss',20,{status:'partial',result,workflow:{...draft,stage:'needs_input',question}});
    const retry=member('retry',30,{...miss.data,status:'needs_input',execution_mode:'local'});
    retry.query='post it';
    const scoped='Please paste the Slack message permalink for 123 Example St so I can complete the OpsHub note. No duplicate note or Slack message was created.';
    const repeated=member('repeated',40,{...miss.data,result:scoped,workflow:{...draft,stage:'needs_input',question:scoped}});
    runs=[first,miss,retry,repeated];
    assert.ok(History.canRetryDraftLink(repeated,runs));
    assert.equal(History.canRetryDraftLink(repeated,[miss,retry,repeated]),false);
    const mismatch=structuredClone(first);
    mismatch.data.result=mismatch.data.result.replace('123 Example St','789 Different St');
    assert.equal(History.canRetryDraftLink(repeated,[mismatch,miss,retry,repeated]),false);
    assert.equal(History.slackDraftChannel(retry.data,retry,runs),'#support-hsa-escalations');
    for (const edit of [r=>r.data.workflow.draft_id='other',r=>r.data.workflow_id='other',r=>r.origin_workflow_id='other',
      r=>r.data.workflow.draft_url+='2',r=>r.data.result=r.data.result.replace('/CTEST','/COTHER'),
      r=>r.data.result='> '+named,r=>r.data.result='\u0060\u0060\u0060\n'+named+'\n\u0060\u0060\u0060',
      r=>r.data.result+='\nDraft in #different-channel.']){
      const other=structuredClone(first);edit(other);
      assert.equal(History.slackDraftChannel(retry.data,retry,[other,miss,retry]),'');
    }
    const frozen=JSON.stringify(runs);
    const open=async()=>{await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('repeated'));
      await page.evaluate(()=>{document.documentElement.dataset.theme='dark';showRequest('repeated')});};
    const post=page.getByRole('button',{name:'Post it',exact:true});
    const threadUrl=draft.draft_url+'/p1234567890123456';
    const prepared=member('preview',5,{status:'partial',has_note:false,workflow:{stage:'prepared'},
      result:'[**Open the existing Example thread here**]('+threadUrl+')\n\nReply with:\n\n```text\nThe seller reported a scheduling issue.\n```'});
    for(const edit of [d=>d.workflow.draft_id='other',d=>d.workflow.workflow_ticket=true,d=>d.needs_input=true,
        d=>d.workflow.stage='uncertain',d=>d.recovery_required=true,d=>d.workflow.slack_send_confirmed=true,
        d=>d.result+='\nBlocked: unverified caller',d=>d.result=d.result.replace('example.slack.com','example.invalid'),
        d=>d.result+='\n'+d.result]) {
      const unsafe=structuredClone(prepared);edit(unsafe.data);
      assert.equal(History.preparedThreadReply(unsafe.data),null);
    }
    assert.equal(History.currentThreadReply(prepared,[prepared,first]),false);
    const prior=member('previous',2,{tool_receipts:{calls:[{tool:'slack.slack_send_message_draft'}]}});
    assert.equal(History.currentThreadReply(prepared,[prior,prepared]),false);
    const inventoryHold = structuredClone(prepared);
    Object.assign(inventoryHold.data,{draft_revision:true,tool_receipts:{truncated:false,
      calls:[{tool:'slack.slack_read_thread',outcome:'completed'}]},
      result:'[Existing Example thread]('+threadUrl+') verified. No matching update.\n\n```text\nOriginal wording.\n```\n\n'
        +"I couldn't independently check existing unsent drafts, so I held off on creating one to avoid duplication. Nothing was sent or posted."});
    assert.equal(History.preparedThreadReply(inventoryHold.data).held,true);
    const attempted = structuredClone(inventoryHold);
    attempted.data.tool_receipts.calls.push({tool:'slack.slack_send_message_draft',outcome:'failed'});
    assert.equal(History.preparedThreadReply(attempted.data),null);
    const create=page.getByRole('button',{name:'Create Slack draft',exact:true});
    const openPreview=async(row=prepared)=>{
      runs=[row];await page.goto(origin);
      await page.waitForFunction(()=>requestRuns().has('preview'),null,{timeout:3000});
      await page.evaluate(()=>showRequest('preview'));
      await page.locator('#workflow-heading').getByText('#synthetic-escalations').waitFor({timeout:3000});
    };
    await openPreview();
    assert.equal(await page.locator('#workflow-heading a').getAttribute('href'),threadUrl);
    assert.equal(await create.isVisible(),true);
    assert.equal(await post.isVisible(),true);
    assert.equal(await page.locator('[data-workflow-blocker]').count(),0);
    assert.equal(await page.locator('[data-card-type="slack-message"] pre').innerText(),'The seller reported a scheduling issue.');
    assert.equal(actions.length,0);
    const previewPath=await artifactPath('prepared-thread.png');
    await page.locator('.conversation-body').screenshot({path:previewPath});console.log('Preview: '+previewPath);
    runs=[prepared,first];
    await create.click();
    await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('latest escalation'),null,{timeout:3000});
    assert.equal(actions.length,0);
    // Simulate an older service, then an idle upgrade with the same tab open.
    // Capability changes must never replay a blocked click.
    const comparison=member('comparison',1,{profile_review:{records:[{},{}]}});
    runs=[comparison,inventoryHold];
    await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('preview'),null,{timeout:3000});
    await page.evaluate(()=>showRequest('preview'));
    assert.equal(await post.isDisabled(),true);
    assert.equal(await create.isDisabled(),true);
    assert.match(await page.locator('#workflow-reply-status').innerText(),/multiple profiles/);
    callerGuard=true;
    await page.evaluate(()=>refreshRuntimeCapabilities());
    assert.equal(await post.isEnabled(),true);
    assert.equal(await page.locator('#workflow-reply-status').isVisible(),false);
    assert.equal(actions.length,0);
    callerGuard=false;
    await post.click();
    await page.waitForFunction(()=>document.querySelector('[data-workflow-action="post_note"]').disabled,null,{timeout:3000});
    assert.equal(actions.length,0);
    callerGuard=true;
    await page.evaluate(()=>refreshRuntimeCapabilities());
    await post.click();
    await page.waitForFunction(()=>runInFlight,null,{timeout:3000});
    await waitForAction();
    assert.equal(actions[0].workflow_action,'post_note');
    assert.equal(actions[0].chat_binding.request_id,'preview');
    complete();await page.waitForFunction(()=>!runInFlight);
    actions.length=0;
    for (const [button,action] of [[create,'reply'],[post,'post_note']]) {
      await openPreview(action==='reply'?inventoryHold:prepared);
      if (action==='reply') {
        await page.getByRole('button',{name:'Edit Slack message draft'}).click();
        await page.getByRole('textbox',{name:'Edit Slack message'}).fill('Please assign a different agent instead of Taylor Example.');
      }
      await button.evaluate(node=>{node.click();node.click()});
      await page.waitForFunction(()=>runInFlight,null,{timeout:3000});
      await waitForAction();
      assert.equal(actions[0].workflow_id,workflow);
      assert.equal(actions[0].workflow_action,action);
      assert.equal(actions[0].chat_binding.request_id,'preview');
      if (action==='reply') {
        assert.match(actions[0].query,/unsent thread reply/);
        assert.match(actions[0].query,/different agent instead of Taylor Example/);
        assert.doesNotMatch(actions[0].query,/check for a prior draft|Original wording/i);
      }
      complete();await page.waitForFunction(()=>!runInFlight);
      actions.length=0;
    }
    runs=[first];await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('draft'));
    await page.evaluate(()=>showRequest('draft'));
    assert.equal(await post.isVisible(),true);
    const checkNotice=async (phase)=>{
      const panel=page.locator('#workflow-panel'),heading=page.locator('#workflow-heading');
      assert.equal(await panel.getAttribute('data-placement'),'overview');
      assert.equal(await heading.locator('.channel-chip').innerText(),'#support-hsa-escalations');
      assert.equal(await heading.locator('a').getAttribute('href'),draft.draft_url);
      assert.match(await heading.textContent(),phase==='ready'?/Slack draft ready in/:/Slack draft saved in/);
      for(const width of [1440,1075,390]){
        await page.setViewportSize({width,height:820});
        await page.evaluate(width=>document.documentElement.dataset.theme=width===1440?'light':'dark',width);
        const h=await heading.boundingBox(),p=await post.boundingBox();
        assert.ok(p.width<125 && p.x>=h.x+h.width && p.y<h.y+h.height && p.y+p.height>h.y,
          'Compact Post it must be right of the notice: '+JSON.stringify({width,h,p}));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        if(width===1075) {
          const path=await artifactPath('notice-'+phase+'.png');
          await panel.screenshot({path});console.log('Preview: '+path);
        }
      }
      await page.setViewportSize({width:1075,height:820});
    };
    await checkNotice('ready');
    assert.match(await page.locator('#workflow-panel').innerText(),/Drafts & sent/);
    assert.equal(actions.length,0);
    // The service projects a recovered receipt without changing the original
    // public result. Completed cleanup must not supplant the draft overview.
    const recovered=structuredClone(first);
    recovered.data.result=note+'\n\nBoth accounts merged and contact cleanup verified.\n\nDraft saved in [#synthetic]('
      +draft.draft_url+'). The Slack connector blocked automatic sending.\n\n'+reply;
    Object.assign(recovered.data.workflow,{stage:'integration_blocked',question:'',message:'',
      blocker_code:state.blocker_code,draft_handoff:{version:1,workflow_id:workflow,request_id:'draft',
        action:'manual_send',channel:'#synthetic',question:'',...draft}});
    runs=[recovered];await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('draft'));
    await page.evaluate(()=>showRequest('draft'));
    assert.equal(await page.locator('#workflow-heading .channel-chip').innerText(),'#synthetic');
    assert.equal(await page.locator('#workflow-heading a').getAttribute('href'),draft.draft_url);
    assert.equal(await page.locator('#workflow-panel').getAttribute('data-placement'),'overview');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Post it']);
    assert.equal(await post.isEnabled(),true);
    assert.equal(actions.length,0);
    await post.click();
    await page.waitForFunction(()=>runInFlight);
    await waitForAction();
    assert.equal(actions[0].workflow_action,'post_note');
    assert.equal(actions[0].workflow_id,workflow);
    assert.equal(actions[0].chat_binding.request_id,'draft');
    complete();await page.waitForFunction(()=>!runInFlight);
    actions.length=0;
    const parent = draft.draft_url+'/p1234567890123456';
    const threaded = structuredClone(first);
    const notice = 'Slack restricted automatic sending. Draft saved in the [existing thread]('+parent+'), not sent.';
    threaded.data.result = note.replace('Follow Up Link:', 'Follow Up Link: '+draft.draft_url+'/p1111111111111111')+'\n\n'+notice;
    const target = result => History.slackDraftDestination({...threaded.data,result}).thread;
    assert.equal(target(notice),parent);
    for (const unrelated of ['> '+notice,'```\n'+notice+'\n```',notice.replace('CTEST','COTHER'),
        notice.replace('example.slack','other.slack'), 'See [existing thread]('+parent+')',
        notice+'\n'+notice.replace('1234567890123456','1111111111111111')]) assert.equal(target(unrelated),'');
    assert.equal(History.slackDraftDestination(retry.data,retry,[threaded,retry]).thread,parent);
    const fresh=structuredClone(threaded);
    fresh.data.workflow.draft_thread_ts='1234567890.123456';
    fresh.data.result='Draft saved.';
    assert.equal(History.slackDraftDestination({...threaded.data,workflow:{...draft,draft_thread_ts:''}}).thread,'');
    const revised=structuredClone(fresh);
    revised.data.draft_revision=true;
    revised.data.workflow.draft_handoff={version:1,workflow_id:workflow,request_id:revised.id,
      action:'manual_send',channel:'#synthetic-escalations',question:'',...draft};
    assert.equal(History.draftAction(revised.data,revised.id),'manual_send');
    assert.equal(History.draftAction(revised.data,'other'),'blocked');
    for (const run of [threaded,fresh,revised]) {
      runs=[run];await page.goto(origin);
      await page.waitForFunction(()=>requestRuns().has('draft'));
      await page.evaluate(()=>showRequest('draft'));
      await page.locator('#workflow-heading').getByText('#synthetic-escalations').waitFor({timeout:3000});
      assert.match(await page.locator('#workflow-heading').textContent(),/Thread reply/);
      assert.equal(await page.locator('#workflow-heading a').getAttribute('href'),parent);
      assert.equal(await page.getByRole('link',{name:'Open Slack thread',exact:true}).getAttribute('href'),parent);
      assert.equal(await post.count(),1);
      assert.equal(actions.length,0);
      assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('draft').data)),JSON.stringify(run.data));
    }
    // An independent CONTACT blocker must not hide a verified thread draft
    // or turn it into delivery or an instruction to post.
    const held = structuredClone(fresh);
    Object.assign(held.data.workflow,{stage:'blocked',blocker_code:'reported_blocker',
      message:'Contact cleanup is blocked. The note remains unposted.'});
    held.data.result=note+'\n\nDraft saved, not sent. Contact cleanup is blocked.';
    runs=[held];await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('draft'));
    await page.evaluate(()=>showRequest('draft'));
    assert.equal(await page.locator('#workflow-links a').first().getAttribute('href',{timeout:3000}),parent);
    assert.match(await page.locator('#workflow-heading').textContent(),/attention/i);
    assert.equal(await post.count(),0);
    assert.equal(actions.length,0);
    // Once the server has classified the pending fact, wording is display
    // only. Do not consult legacy wording again or borrow a different draft.
    for(const q of ['Please paste the link to the sent Slack message.','Could you share the Slack permalink?',
                    'Slack message link']){
      const saved=structuredClone(repeated);
      saved.data.result='Updated delivery check. No confirmation available.';
      saved.data.workflow.question=q;
      saved.data.workflow.draft_handoff={version:1,workflow_id:workflow,request_id:saved.id,
        action:'verify_delivery',channel:'#support-hsa-escalations',question:q,...draft};
      runs=[saved];
      await open();
      await checkNotice('retry');
      assert.equal(await post.count(),1);
      assert.equal(await page.locator('[data-workflow-action="send_and_post"]').count(),0);
      for(const change of [{action:'input_required'},{request_id:'previous'},{workflow_id:'wrong'},
                            {version:2},{draft_id:'changed'},{question:'Which caller?'}]){
        const invalid=structuredClone(saved);
        Object.assign(invalid.data.workflow.draft_handoff,change);
        assert.equal(History.canRetryDraftLink(invalid,[invalid]),false);
      }
      const fact=structuredClone(saved);
      fact.data.workflow.question='Which caller?\n- Alex\n- Taylor';
      fact.data.workflow.draft_handoff.action='input_required';
      fact.data.workflow.draft_handoff.question=fact.data.workflow.question;
      fact.data.result='Please paste the Slack message permalink.';
      runs=[fact];await open();
      assert.equal(await post.count(),0);
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex','Taylor']);
      assert.equal(actions.length,0);
    }
    runs=[first,miss,retry,repeated];
    assert.ok(History.canRetryDraftLink(miss,[first,miss]));
    assert.equal(History.canRetryDraftLink(miss,runs),false);
    for(const edit of [d=>d.workflow.question+=' Which caller?',d=>d.result+='\n\nWhich account?',
        d=>d.workflow.question+='\n- Hold\n- Send again',d=>d.workflow.draft_id='',d=>d.workflow.workflow_ticket=true,
        d=>d.post_recovery_required=true,d=>d.recovery_required=true,d=>d.source_refresh_required=true,
        d=>d.workflow.posted_note={note_id:'existing'},d=>d.workflow.slack_send_confirmed=true,
        d=>d.blockers=['opshub_auth_expired'],d=>d.result+=' Posting is uncertain.']){
      const other=structuredClone(retry);edit(other.data);assert.equal(History.canRetryDraftLink(other,[first,miss,other]),false);
    }
    linkRetry=false;await open();await post.click({timeout:2500});
    await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('updated local service'),null,{timeout:2500});
    assert.equal(actions.length,0);
    linkRetry=true;await open();
    await checkNotice('retry');
    assert.equal(await post.count(),1);
    assert.equal(await page.locator('[data-workflow-action="draft"],[data-workflow-action="send_and_post"]').count(),0);
    assert.match(await page.locator('#workflow-panel').innerText(),/Slack draft saved/);
    assert.match(await page.locator('#workflow-panel').innerText(),/will not be resent/);
    assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/Nothing was sent or posted/);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/last check/);
    await page.locator('#workflow-answer-details summary').click();
    assert.ok(await page.locator('#workflow-reply').isVisible());
    await page.locator('#workflow-answer-details summary').click();
    assert.equal(await page.evaluate(()=>JSON.stringify([...requestRuns().values()].sort((a,b)=>a.createdAt-b.createdAt).map(v=>v.data))),
      JSON.stringify(JSON.parse(frozen).map(v=>v.data)));
    const path=await artifactPath('manual-post-retry.png');
    await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    await page.locator('#query').fill('Unsent work');
    const old=await post.elementHandle();
    await post.click();await page.waitForFunction(()=>runInFlight,null,{timeout:2500});
    await old.evaluate(n=>n.click());
    assert.equal(actions.length,1);
    assert.equal(actions[0].workflow_action,'post_note');assert.equal(actions[0].workflow_id,workflow);
    assert.equal(actions[0].chat_binding.request_id,'repeated');
    assert.equal(await page.locator('#query').inputValue(),'Unsent work');
    complete();await page.waitForFunction(()=>!runInFlight);
    actions.length=0;
  }
  for (const reminder of handoffs) for (const variant of [...variants,
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{...state,draft_id:undefined}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',blocker_code:'reported_blocker'}},
    {route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'uncertain'}},
  ]) {
    const extra = {...variant, ...(variant.workflow ? {workflow:{...variant.workflow,
      question:variant.workflow.stage === 'needs_input' ? reminder : ''}} : {})};
    const data={status:'finished',result:note+'\n\nThe OpsHub note remains unposted.\n\n'+reminder,needs_input:true,input_question:reminder,...extra};
    const original=JSON.stringify(data), before=actions.length;
    runs=[{id:'saved-handoff',route:extra.route,state:'finished',query:'Synthetic retained request',createdAt:10,updatedAt:20,data}];
    await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('saved-handoff'));
    await page.evaluate(()=>showRequest('saved-handoff'));
    assert.equal(actions.length,before,'Opening stale history never posts or sends');
    assert.equal(await page.getByRole('button',{name:'Answer question',exact:true}).count(),0);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/note not posted|posting not confirmed/i);
    assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('saved-handoff').data)),original);
    if (extra.route==='xa-quick-slack') {
      assert.doesNotMatch(await page.locator('#workflow-heading').textContent(),/contact cleanup|reply needed/i);
      const post=page.getByRole('button',{name:'Post it',exact:true});
      assert.equal(await post.isVisible(),true);
      assert.equal(await page.getByRole('button',{name:'Create Slack draft',exact:true}).count(),0,
        'An explicit send-existing-draft handoff does not offer to create a duplicate draft');
      assert.match(await page.locator('#workflow-question').textContent(),/sent.*Slack|sending.*Slack/i);
      assert.equal(History.escalationReceipts(History.escalationState(data)).sent,false,
        'Offering Post it never asserts Slack delivery');
      if (reminder===expanded && !extra.workflow.draft_id && extra.workflow.stage==='needs_input') {
        const path=await artifactPath('manual-send-post-handoff.png');
        await page.screenshot({path});console.log('Preview: '+path);
      }
      const staleButton=await post.elementHandle();
      await page.evaluate(()=>chooseWorkspace('auto'));
      await staleButton.evaluate(button=>button.click());
      assert.equal(actions.length,before,'Detached actions cannot continue a different conversation');
      await page.evaluate(()=>showRequest('saved-handoff'));
      const currentButton=await post.elementHandle();
      await post.click();
      await page.waitForFunction(()=>runInFlight);
      assert.equal(actions.length,before+1);
      assert.equal(actions.at(-1).workflow_id,'synthetic-escalation');
      assert.equal(actions.at(-1).workflow_action,'post_note');
      assert.equal(actions.at(-1).chat_binding.request_id,'saved-handoff');
      await currentButton.evaluate(button=>button.click());
      assert.equal(actions.length,before+1,'Duplicate click does not replay a request');
      complete(); await page.waitForFunction(()=>!runInFlight);
      assert.match(await page.locator('[data-workflow-blocker]').innerText(),/connector unavailable/);
    } else {
      assert.equal(await page.locator('#workflow-form').isVisible(),false,'No fake answer form for Notes or retained tasks');
    }
  }
  // The operator's typed command also keeps the original saved workflow.
  runs=[{id:'typed-handoff',route:'xa-quick-slack',state:'finished',createdAt:10,updatedAt:20,
    query:'Synthetic retained request',data:{status:'finished',route:'xa-quick-slack',
      workflow_id:'synthetic-escalation',status:'needs_input',
      result:note+'\n\n'+manual,workflow:{stage:'needs_input',question:manual,
        message:'Answer the remaining question below to continue this same escalation.'}}}];
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('typed-handoff'));
  await page.evaluate(()=>showRequest('typed-handoff'));
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Answer question',exact:true}).count(),0);
  const beforeTyped=actions.length;
  await page.locator('#query').fill('post it');await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight);
  assert.equal(actions.length,beforeTyped+1);
  assert.equal(actions.at(-1).query,'post it');
  assert.equal(actions.at(-1).workflow_id,'synthetic-escalation');
  assert.equal(actions.at(-1).chat_binding.request_id,'typed-handoff');
  complete();await page.waitForFunction(()=>!runInFlight);
  for (const extra of [
    {needs_input:true,input_question:'Which caller is this?\n- Alex Example\n- Separate customer',
      workflow:{...state,question:'Which caller is this?\n- Alex Example\n- Separate customer'}},
    {source_refresh_required:true}, {recovery_required:true}, {post_recovery_required:true},
    {blockers:['opshub_auth_expired']},
    {workflow:{stage:'blocked',blocker_code:'opshub_auth_expired'}},
    {workflow:{stage:'blocked',blocker_code:'reported_blocker'},result:'Blocked: OpsHub access is unavailable. '+formatted},
    {workflow:{stage:'complete',posted_note:{note_id:'synthetic-existing'}}},
    {result:'```\n'+expanded+'\n```',workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
    {result:'> '+expanded,workflow:{stage:'integration_blocked',blocker_code:state.blocker_code}},
  ]) {
    const data={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-escalation',
      needs_input:false,input_question:'',result:expanded,
      workflow:{stage:'integration_blocked',blocker_code:state.blocker_code},...extra};
    const before=actions.length,original=JSON.stringify(data);
    runs=[{id:'guarded-handoff',route:data.route,state:'finished',query:'Synthetic guarded request',createdAt:10,updatedAt:20,data}];
    await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('guarded-handoff'));
    await page.evaluate(()=>showRequest('guarded-handoff'));
    assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0,
      'Facts, recovery, source checks, existing receipts and quoted handoffs cannot be bypassed');
    assert.equal(actions.length,before);
    assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('guarded-handoff').data)),original);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: action handoffs never become identity questions; original blockers, real choices, note-only scope and duplicate guards survive.');
} finally {
  complete?.(); await browser.close(); server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
}
