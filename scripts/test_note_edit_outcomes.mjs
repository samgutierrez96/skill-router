// Actual page, isolated synthetic records/transport. No working browser or posts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const call={id:'saved-session',call_id:'saved-call',ready:true};
const note='```\nProperty Address: N/A\n\nReason for Call: Buyer requested access.\n\nCustomer Concerns: Appointment access.\n\nSolution Offered: Scheduled the appointment.\n\nFollow Up Link: N/A\n```';
const receipt={note_id:'synthetic-original',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'a'.repeat(64)};
const at=Date.now()-10000;
const original={id:'original',route:'xa-notes',state:'finished',query:'+1 202-555-0112 Synthetic caller. Post it.',createdAt:at,updatedAt:at,
  data:{route:'xa-notes',status:'finished',result:note.replace('Buyer','Agent'),notes_chat:call,post_status:'posted',post_receipt:receipt}};
const data={route:'xa-notes',status:'partial',response_kind:'maintenance',result:note,notes_chat:call,
  review_conversation_key:'notes:saved-call',correction_save:{status:'case_only'},
  note_correction:{state:'unconfirmed',posted:false,message:'Corrected-note posting is unconfirmed. No automatic retry will run.'},
  note_verification:{status:'unconfirmed',reason:'note_read_mismatch'}};
const current={id:'edit',route:'xa-notes',state:'finished',query:'Edit the note to say buyer.',createdAt:at+1000,updatedAt:at+1000,data};
const variants=[
  [data,'Edit not verified in OpsHub',true],
  [{...data,note_verification:{reason:'original_note_unchanged'}},'Edit not saved in OpsHub',true],
  [{...data,note_correction:{state:'not_submitted',message:'OpsHub returned a preview only; the edit was not submitted.'}},'Edit not submitted to OpsHub',true],
  [{...data,note_correction:{state:'not_submitted',failure_code:'operation_review_required',message:'The OpsHub connector requires human review of its note-edit operation. The edit was not submitted.'}},'Edit blocked · Connector review required',true],
  [{...data,status:'finished',note_correction:{state:'ready',posted:false,message:'Corrected draft ready — not posted.'}},'Corrected draft only · Not saved to OpsHub',false],
  [{...data,note_correction:{state:'unresolved',posted:false,message:'Verify the original customer receipt.'}},'Edit blocked · Not saved to OpsHub',true],
  [{...data,status:'finished',note_correction:{state:'posted',posted:true},post_status:'posted',post_receipt:{...receipt,body_sha256:'b'.repeat(64)},note_action:'updated'},'Edit saved in OpsHub',false],
];
for(const [value,headline,attention] of variants){
  const before=JSON.stringify(value),row=History.build([original,{...current,data:value}])[0];
  assert.equal(History.noteCorrectionPresentation(value).headline,headline);
  assert.equal(History.status(row),headline);
  assert.equal(History.needsAttention(row),attention);
  assert.deepEqual(History.workflowChecks(row).map(item=>item.label),headline==='Edit saved in OpsHub'?['Edit saved in OpsHub']:[]);
  assert.equal(JSON.stringify(value),before,'Presentation never rewrites receipts or outcomes');
}
assert.equal(History.noteCorrectionPresentation({...data,note_correction:{state:'posted',posted:true}}).confirmed,false,
  'A completion flag without the current edit receipt is not proof');
assert.equal(History.noteCorrectionPresentation({...data,post_receipt:receipt,
  note_correction:{state:'posted',posted:true,body_sha256:'b'.repeat(64)}}).confirmed,false,
  'An earlier body receipt cannot confirm the corrected body');
const calls=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    calls.push({path,payload:raw?JSON.parse(raw):{}});
    const result=path==='/api/chat-history'?{runs:[original,current],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}}
      :{tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...result}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1280,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('edit'));
  await page.evaluate(()=>showRequest('edit'));
  await page.locator('#query').fill('Keep this unrelated unsent text.');
  const row=page.locator('.conversation-row[data-conversation-key="notes:saved-call"]');
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const [value,headline,attention] of variants){
      await page.evaluate(value=>{const run=requestRuns().get('edit');run.data=value;renderNotesChat();renderRequestActivity();displayRunResult(value);},value);
      const confirmed=headline==='Edit saved in OpsHub';
      assert.equal(await page.locator('#notes-badge').textContent(),(confirmed?'✓ ':'')+headline);
      if(!confirmed)assert.equal(await page.locator('#notes-preparation-status').isVisible(),false,'Ready boilerplate must not contradict an unfinished edit');
      assert.equal(await page.locator('#note-correction-status').isVisible(),true);
      assert.ok((await page.locator('#note-correction-status').innerText()).startsWith(headline));
      assert.match(await page.locator('#output .draft-update-status').innerText(),confirmed?/Current note · Edit saved/:/Corrected draft only/);
      assert.match(await page.locator('#output .copy-card pre').innerText(),/Buyer requested access/);
      assert.ok((await row.innerText()).includes(headline));
      assert.equal(await row.locator('.workflow-confirmation').count(),confirmed?1:0);
      assert.equal((await row.innerText()).includes('Needs attention'),attention);
      assert.equal(await page.locator('#query').inputValue(),'Keep this unrelated unsent text.');
      assert.equal(await page.evaluate(()=>notesChat.call_id),'unrelated-call','A display refresh cannot restore another action session');
    }
  }
  const question='The appointment lookup is unavailable. What date and time was confirmed for the in-home walkthrough?';
  const pending={...data,status:'partial',draft_edit_draft:false,needs_input:true,input_question:question,
    result:question,correction_response:question,previous_draft_text:original.data.result,
    notes_chat:{...call,needs_input:true,attention:true},
    correction_save:{status:'blocked',message:'Required details are still needed; no edit was submitted.'},
    note_correction:{state:'unresolved',posted:false,message:'Required details are still needed. The previous note is unchanged; no edit was submitted.'}};
  await page.evaluate(value=>{requestRuns().get('edit').data=value;renderNotesChat();displayRunResult(value);},pending);
  assert.equal(await page.locator('#workflow-panel').isVisible(),true,'A correction question is answerable, not a discarded format failure');
  assert.equal(await page.locator('#workflow-question').textContent(),question);
  assert.match(await page.locator('#output .copy-card pre').innerText(),/Agent requested access/,'Keep the old note unchanged until required details resolve');
  assert.match(await page.locator('#output .draft-update-status').innerText(),/Previous draft preserved/);
  assert.equal(await page.locator('[data-source-review-response]').evaluate(node=>node.open),false,'The raw response stays collapsed');
  assert.equal(await page.locator('#query').inputValue(),'Keep this unrelated unsent text.');
  assert.equal(await page.evaluate(()=>notesChat.call_id),'unrelated-call');
  const slots='Which displayed appointment belongs to this call?\n- December 9 at 10:30 AM MST\n- December 10 at 2 PM MST';
  await page.evaluate(value=>displayRunResult(value),{...pending,result:slots,input_question:slots});
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['December 9 at 10:30 AM MST','December 10 at 2 PM MST']);
  const review={...data,preflight_error:'update_preview',needs_input:true,
    edit_review:{current:original.data.result.slice(4,-4),note_id:receipt.note_id,customer_url:receipt.customer_url},
    input_question:'Apply this edit to the original note within 10 minutes?\n- Confirm this edit\n- Cancel this edit',
    note_correction:{state:'not_submitted',posted:false,message:'Review the proposed change.'}};
  await page.evaluate(value=>{requestRuns().get('edit').data=value;displayRunResult(value);},review);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Confirm this edit','Cancel this edit']);
  assert.match(await page.locator('#output .draft-update-status pre').innerText(),/Agent requested access/);
  assert.match(await page.locator('#output .copy-card pre').innerText(),/Buyer requested access/);
  assert.match(await page.locator('#note-correction-status').innerText(),/Review edit/);
  await page.evaluate(value=>{requestRuns().get('edit').data=value;renderNotesChat();renderRequestActivity();displayRunResult(value);},data);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const screenshot=await artifactPath('note-edit-unconfirmed.png');await page.screenshot({path:screenshot});
  assert.equal(calls.some(call=>['/api/run','/api/notes-chat/prepare','/api/apply-correction'].includes(call.path)),false);
  await page.evaluate(value=>{requestRuns().get('edit').data=value;showRequest('edit');},review);
  const sent=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/run',{timeout:4000});
  await page.getByRole('button',{name:'Confirm this edit',exact:true}).click({timeout:4000});
  const payload=(await sent).postDataJSON();
  assert.equal(payload.query,'Confirm this edit');
  assert.equal(payload.chat_binding.request_id,'edit');
  assert.equal(payload.notes_chat_context.call_id,call.call_id);
  assert.equal(payload.notes_chat_context.action,'follow_up');
  assert.deepEqual(errors,[]);
  console.log('PASS: edit draft/blocked/unconfirmed/unchanged/saved states, no historical green check, independent caller/unsent text, themes/narrow view and zero writes.');
  console.log('Synthetic preview: '+screenshot);
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
