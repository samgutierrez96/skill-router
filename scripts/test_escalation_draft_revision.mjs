// Actual Enter/click handlers, fictional records, private headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Seller called about their Final Offer.\n\nCustomer Concerns: Discuss the offer.\n\nSolution Offered: Prepared an escalation to Example Advisor.\n\nFollow Up Link:\n```';
const row={id:'original',route:'xa-quick-slack',state:'finished',createdAt:10,updatedAt:20,
  query:'+1 202-555-0142 Synthetic escalation',data:{status:'finished',route:'xa-quick-slack',workflow_id:'retained-flow',
    result:note,workflow:{stage:'drafted',draft_id:'consumed-draft'}}};
let release;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity:true});
  else if(path==='/api/notes-chat')data.notes_chat={id:'unrelated',ready:true};
  else if(path==='/api/chat-history')Object.assign(data,{runs:[row],preferences:{},ticket_history:[]});
  else if(path==='/api/escalation-destinations')Object.assign(data,{source_verified:true,source_revision:'fixture',
    channel_labels:{COLD:'#old-team',CNEW:'#new-team',CFORM:'#form-only'},
    destinations:['#old-team','#new-team','#form-only'],ticket_forms:{'#form-only':{}}});
  else if(path==='/api/run'){
    calls.push(payload);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,{...row.data,result:note.replace('Discuss the offer.','Agent contact information is on the property.'),
      workflow:{stage:'drafted',draft_id:'replacement-draft'},draft_revision:true});
  }
  else if(/correction|save-draft/.test(path))throw Error('Case edits must not enter reusable-source review');
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('original'));
  await page.evaluate(()=>showRequest('original'));
  assert.equal(await page.locator('[data-source-correction-action]').innerText(),'Change future instructions');
  const revise=page.locator('[data-current-draft-action]');
  await revise.click();
  assert.equal(calls.length,0,'Discovering current draft edits never starts a run');
  assert.equal(await page.locator('#query').inputValue(),'Revise this note and Slack draft. ');
  assert.equal(await page.locator('#save-tools').isVisible(),false);
  await page.locator('#query').fill('Preserve unsent wording.');await revise.click();
  assert.equal(await page.locator('#query').inputValue(),'Preserve unsent wording.');
  const correction="ok we need to fix the slack message and note. seller called to discuss their final offer. I added their agent's info to the property. escalate to Example Advisor.";
  await page.locator('#query').fill(correction);await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,1,'Enter submits the case edit, not a new caller');
  assert.equal(calls[0].query,correction);
  assert.equal(calls[0].workflow_id,'retained-flow');
  assert.deepEqual(calls[0].chat_binding,{request_id:'original',original_workflow_id:'workflow:retained-flow'});
  await page.locator('#query').press('Enter');assert.equal(calls.length,1);
  while(!release)await new Promise(resolve=>setTimeout(resolve,5));release();
  await page.waitForFunction(()=>!runInFlight);
  assert.match(await page.locator('#output').textContent(),/Agent contact information is on the property/);
  const count=calls.length;
  await page.locator('#query').fill('New caller, seller called about another property.');
  await page.locator('#query').press('Enter');
  assert.equal(calls.length,count,'A genuine new caller remains blocked in the retained chat');
  assert.equal(await page.locator('#status').isVisible(),true,'The guard explains why Enter was refused');
  assert.match(await page.locator('#status').innerText(),/New chat/);
  const draft={draft_id:'old-draft',draft_url:'https://example.slack.com/archives/COLD'};
  row.data.workflow={...draft,stage:'integration_blocked',blocker_code:'mcp_externally_shared_channel_restricted',
    draft_thread_ts:'1234567890.123456',draft_handoff:{...draft,version:1,action:'manual_send',question:'',
      channel:'#old-team',request_id:row.id,workflow_id:row.data.workflow_id}};
  const fresh=await browser.newContext();
  const corrected=structuredClone(row);
  corrected.data.draft_revision=true;
  for(const obj of [corrected.data.workflow,corrected.data.workflow.draft_handoff]) {
    Object.assign(obj,{draft_id:'new-draft',draft_url:'https://example.slack.com/archives/CNEW',draft_thread_ts:''});
  }
  corrected.data.workflow.draft_handoff.channel='#new-team';
  assert.equal(History.draftAction(corrected.data,row.id),'manual_send');
  assert.equal(History.slackDraftDestination(corrected.data).thread,'');
  delete corrected.data.workflow.draft_thread_ts;
  assert.equal(History.draftAction(corrected.data,row.id),'blocked');
  assert.equal(History.currentChannelDraft(row,[row,{...row,id:'newer',createdAt:30}]),false);
  assert.equal(History.currentChannelDraft(row,[row],{'workflow:retained-flow':{closed:true}}),false);
  await fresh.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const edit=await fresh.newPage();edit.on('pageerror',error=>errors.push(error.message));
  edit.setDefaultTimeout(4000);
  const hold='The previous draft was not sent. Please clear it from Slack, and I will create the corrected draft.';
  row.data.result=note+'\n\n'+hold;
  await edit.goto(origin);await edit.waitForFunction(()=>requestRuns().has('original'));
  await edit.evaluate(()=>showRequest('original'));
  assert.equal(await edit.getByRole('button',{name:'Post it',exact:true}).count(),0);
  assert.doesNotMatch(await edit.locator('#workflow-panel').innerText(),/Slack draft ready|Send it in Slack/);
  const question='Have you cleared the old unsent Slack draft?\n- Revise this Slack draft. I cleared it. Create the corrected draft only.\n- Keep on hold.';
  const original=structuredClone(row.data);
  row.data.workflow={stage:'needs_input',question};
  row.data.result=note+'\n\n'+question;
  await edit.reload();await edit.waitForFunction(()=>requestRuns().has('original'));
  await edit.evaluate(()=>showRequest('original'));
  assert.deepEqual(await edit.locator('#workflow-buttons button').allTextContents(),[
    'Revise this Slack draft. I cleared it. Create the corrected draft only.', 'Keep on hold.']);
  row.data=original;row.data.result=note+'\n\n```\n'+hold+'\n```';
  await edit.reload();await edit.waitForFunction(()=>requestRuns().has('original'));
  await edit.evaluate(()=>showRequest('original'));
  const dialog=edit.locator('#change-draft-channel'), submit=dialog.locator('button[type=submit]');
  async function choose(){
    await edit.getByRole('button',{name:'Change channel'}).click();
    await dialog.locator('select').selectOption('#new-team');
    assert.deepEqual(await dialog.locator('option').allTextContents(),['Choose a channel…','#new-team']);
    assert.equal(await submit.isDisabled(),true);
    await dialog.getByRole('checkbox').check();
  }
  await choose();
  const preview=await artifactPath('draft-channel.png');
  await dialog.screenshot({path:preview});console.log('Preview: '+preview);
  const cancel=dialog.getByRole('button',{name:'Cancel'});
  await cancel.click();
  await choose();row.updatedAt++;
  await submit.click();await dialog.getByText(/Could not confirm/).waitFor();
  assert.equal(calls.length,count);row.updatedAt--;
  await cancel.click();
  await edit.locator('#query').fill('Unsent detail');
  await choose();await submit.click();await dialog.getByText(/Could not confirm/).waitFor();
  assert.equal(await edit.locator('#query').inputValue(),'Unsent detail');
  assert.equal(calls.length,count);
  await cancel.click();await edit.locator('#query').fill('');
  await choose();await submit.dblclick();
  await edit.waitForFunction(()=>runInFlight);
  while(!release)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(calls.length,count+1);
  const request=calls.at(-1);
  assert.equal(request.workflow_id,'retained-flow');assert.equal(request.workflow_action,'reply');
  assert.equal(request.escalation_mode,'draft');
  assert.deepEqual(request.chat_binding,{request_id:'original',original_workflow_id:'workflow:retained-flow'});
  assert.match(request.query,/^Revise this Slack draft.*unsent replacement in #new-team.*Do not send or post/);
  assert.doesNotMatch(request.query,/COLD|#old-team|1234567890/);
  release();await edit.waitForFunction(()=>!runInFlight);
  assert.equal(await edit.getByRole('button',{name:'Change channel'}).count(),0);
  const parent='https://example.slack.com/archives/CORIGINAL/p1234567890123456';
  const prompt='Should I continue the matching thread in #original-team for this listing partner?';
  const options=['Continue the existing thread in #original-team','Use #usual-team'];
  const menu=[prompt,...options.map(label=>'- '+label)].join('\n');
  for(const option of options){
    const prior=calls.length;
    row.data={status:'finished',route:'xa-quick-slack',workflow_id:'retained-flow',
      result:'[Open matching thread]('+parent+')\n\n'+menu,
      workflow:{stage:'needs_input',question:menu}};
    await edit.reload();await edit.waitForFunction(()=>requestRuns().has('original'));
    await edit.evaluate(()=>showRequest('original'));
    assert.equal(await edit.locator('#workflow-question').innerText(),prompt);
    assert.deepEqual(await edit.locator('#workflow-buttons button').allTextContents(),options);
    const link=edit.getByRole('link',{name:'Open matching thread',exact:true});
    assert.equal(await link.isVisible(),true);
    assert.equal(await link.getAttribute('href'),parent);
    assert.equal(calls.length,prior,'Viewing the mismatch must not continue the escalation');
    await edit.locator('#workflow-buttons').getByRole('button',{name:option,exact:true}).click();
    await edit.waitForFunction(()=>runInFlight);
    for(let i=0;!release && i<200;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(calls.length,prior+1);
    assert.equal(calls.at(-1).query,option);
    assert.equal(calls.at(-1).workflow_action,'reply');
    assert.equal(calls.at(-1).workflow_id,'retained-flow');
    assert.equal(calls.at(-1).chat_binding.request_id,'original');
    release();await edit.waitForFunction(()=>!runInFlight);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: same-case draft revisions and channel changes, clear/hold choices, stale and duplicate guards, preserved unsent text.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
