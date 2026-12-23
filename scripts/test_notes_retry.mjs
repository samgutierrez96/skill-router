// Actual page and fake calls only. No production app, browser or connector.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const now=Date.now(),calls=[],errors=[];
const runs=[{id:'running-a',route:'xa-notes',state:'running',createdAt:now-200000,updatedAt:now-200000,
  query:'Synthetic caller A. Post it.',data:{notes_chat:{id:'active-a',call_id:'call-a',running:true}}},
  {id:'failed-b',route:'xa-notes',state:'error',createdAt:now-30000,updatedAt:now-10000,
    query:'+1 202-555-0123 Synthetic caller B. Post it.',data:{status:'error',route:'xa-notes',
      request_started:false,turn_submitted:false,recovery_action:'new_call',message:'Synthetic connection timeout.'}}];
runs[1].data.response_kind='notes_preflight';
runs[1].data.setup_error='Synthetic local instruction verification is unavailable.';
const original=JSON.stringify(runs);
async function waitForRetry(count) {
  // Rendering the running state can precede the synthetic server's receipt.
  const deadline=performance.now()+3000;
  while(calls.length<count && performance.now()<deadline)
    await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,count,'Exactly one request per authorized fixture retry');
}
let finish,supported=true,runtimeGate=null,releaseRuntime,historyMissing=false,historyGate=null,releaseHistory,rejectNext=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    if(path==='/api/run'){
      calls.push(payload);
      const anchor=runs.find(row=>row.id===payload.notes_startup_retry?.request_id);
      if(rejectNext||!anchor||payload.notes_startup_retry.updated_at!==anchor.updatedAt
          ||payload.chat_binding?.request_id!==anchor.id
          ||payload.chat_binding?.original_workflow_id!==`notes:${anchor.id}`){
        rejectNext=false;res.writeHead(400,{'Content-Type':'application/json'});
        res.end(JSON.stringify({status:'error',message:'The selected chat and original workflow do not match. No workflow was started.'}));return;
      }
      finish=()=>res.end(JSON.stringify({status:'partial',route:'xa-notes',
        history_updated_at:Date.now(),needs_input:true,input_question:'Which synthetic detail?',
        result:'Which synthetic detail?',notes_chat:{id:'isolated-b',call_id:'call-b'}}));
      res.setHeader('Content-Type','application/json');return;
    }
    if(path==='/api/runtime'&&runtimeGate)await new Promise(resolve=>runtimeGate(resolve));
    if(path==='/api/chat-history'&&historyGate)await new Promise(resolve=>historyGate(resolve));
    const data=path==='/api/chat-history'?{runs:historyMissing?[]:runs,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'active-a',call_id:'call-a',running:true,ready:true}}
      :{integration:'codex-project-runtime-v1',selected_chat_continuity:true,bound_notes_startup_retry:supported,
        zendesk_project_native:true,parallel_notes_sessions:true,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.selectedChatAvailable);
  await page.evaluate(()=>showRequest('failed-b'));
  assert.equal(calls.length,0,'Opening saved work never retries');
  assert.equal(await page.locator('#retry-request').textContent(),'Try note again');
  assert.match(await page.locator('#recovery-message').textContent(),/checks the current setup.*original caller and posting intent/);
  assert.equal(await page.locator('[data-notes-setup-error]').count(),1);
  assert.equal(await page.locator('[data-notes-setup-error]').evaluate(node=>node.open),false,'Setup diagnostics stay collapsed behind the operator-facing recovery');
  await page.evaluate(()=>renderRequestRecovery(requestRuns().get('failed-b')));
  assert.equal(await page.locator('[data-notes-setup-error]').count(),1,'Status renders never duplicate setup details');
  const detached=await page.locator('#retry-request').elementHandle();
  await page.evaluate(()=>showRequest('running-a'));
  await detached.evaluate(button=>button.click());
  assert.equal(calls.length,0,'A stale Retry cannot act on another selected call');
  await page.evaluate(()=>showRequest('failed-b'));
  await page.locator('#query').fill('Unsent text for caller B');
  supported=false;await page.evaluate(()=>{requestRuns.notesRetryAvailable=false;});
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>!requestRuns().get('failed-b').recovering);
  assert.equal(calls.length,0,'Old services receive no unbound retry');
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'failed-b');
  supported=true;
  const retry=await page.locator('#retry-request').elementHandle();
  await retry.click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2,{},{timeout:3000});
  await waitForRetry(1);
  assert.equal(calls.length,1,'The failed caller starts its own request instead of opening running caller A');
  assert.deepEqual(calls[0].notes_startup_retry,{request_id:'failed-b',updated_at:runs[1].updatedAt});
  assert.deepEqual(calls[0].chat_binding,{request_id:'failed-b',original_workflow_id:'notes:failed-b'});
  assert.equal(calls[0].query,'retry');
  for(const field of ['notes_chat_context','new_chat','workflow_id','ticket_id','escalation_mode'])
    assert.equal(calls[0][field],undefined,`Retry must not inherit ${field}`);
  assert.equal(await page.locator('#query').inputValue(),'Unsent text for caller B');
  await retry.evaluate(button=>button.click());assert.equal(calls.length,1,'Double clicks cannot duplicate a retry');
  await page.evaluate(()=>showRequest('running-a'));
  await page.locator('#query').fill('Unsent text for caller A');
  finish();await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===1);
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'running-a');
  assert.equal(await page.locator('#query').inputValue(),'Unsent text for caller A');
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.evaluate(()=>showRequest('failed-b'));
  await page.locator('#query').fill('retry');await page.locator('#submit').click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2);
  await waitForRetry(2);
  assert.equal(calls.length,2,'Typed retry uses the same saved-request path');
  assert.equal(calls[1].notes_startup_retry.request_id,'failed-b');
  assert.equal(await page.locator('#query').inputValue(),'','Only the submitted retry command is consumed');
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.evaluate(()=>{showRequest('failed-b');requestRuns.notesRetryAvailable=false;});
  runtimeGate=resolve=>{releaseRuntime=resolve;};
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>requestRuns().get('failed-b').recovering);
  while(!releaseRuntime)await new Promise(resolve=>setTimeout(resolve,5));
  await page.evaluate(()=>showRequest('running-a'));
  await page.locator('#query').fill('Do not replace caller A input');
  runtimeGate=null;releaseRuntime();
  await page.waitForFunction(()=>!requestRuns().get('failed-b').recovering);
  assert.equal(calls.length,2,'Switching chats during a capability check cancels the stale retry');
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),'running-a');
  assert.equal(await page.locator('#query').inputValue(),'Do not replace caller A input');
  await page.evaluate(()=>{
    const failed=requestRuns().get('failed-b');
    failed.data.notes_chat={id:'active-a',call_id:'call-a'};failed.data.task_post_requested=true;
    showRequest('failed-b');
  });
  assert.equal(await page.evaluate(()=>conversationKey(requestRuns().get('failed-b'))),'notes:failed-b');
  assert.equal(await page.evaluate(()=>selectedNotesCall()),null,'A rolled-back previous caller is not selected');
  assert.equal(await page.evaluate(()=>HistoryView.canCheckNoteStatus(requestRuns().get('failed-b'),[...requestRuns().values()])),false);
  // Early startup failures used to omit history_updated_at in the response.
  // The page retains that client-owned run across history polls, so opening
  // the visible Retry must recover its saved version instead of doing nothing.
  await page.evaluate(()=>{
    const failed=requestRuns().get('failed-b');
    delete failed.updatedAt;delete failed.restored;
    // An unrelated failed global warm-up must not swallow a bound retry.
    notesPreparationPromise=Promise.resolve({status:'error',message:'Synthetic unrelated preparation failed.'});
    showRequest('failed-b');
  });
  await page.locator('#query').fill('Keep this unsent note wording');
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2,{},{timeout:2000});
  await waitForRetry(3);
  assert.equal(calls.length,3,'A client-owned failure without a version still retries its exact saved request');
  assert.deepEqual(calls[2].notes_startup_retry,{request_id:'failed-b',updated_at:runs[1].updatedAt});
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent note wording');
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.evaluate(()=>{notesPreparationPromise=null;showRequest('failed-b');delete requestRuns().get('failed-b').updatedAt;});
  historyMissing=true;
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>!requestRuns.notesRetryPending?.size);
  assert.equal(calls.length,3,'An unavailable original record cannot start a substitute call');
  assert.match(await page.locator('#recovery-message').textContent(),/could not be verified.*Nothing was retried/);
  await page.evaluate(()=>renderRequestRecovery(requestRuns().get('failed-b')));
  assert.match(await page.locator('#recovery-message').textContent(),/could not be verified/,'The concrete blocker survives status rendering');
  historyMissing=false;
  historyGate=resolve=>{releaseHistory=resolve;};
  await page.locator('#retry-request').click();
  while(!releaseHistory)await new Promise(resolve=>setTimeout(resolve,5));
  await page.evaluate(()=>{requestRuns().get('failed-b').updatedAt=999;});
  historyGate=null;releaseHistory();
  await page.waitForFunction(()=>!requestRuns.notesRetryPending?.size);
  assert.equal(calls.length,3,'A newer version arriving during the original-record read cancels the stale retry');
  assert.equal(await page.evaluate(()=>requestRuns().get('failed-b').updatedAt),999,'Never overwrite newer saved metadata');
  assert.match(await page.locator('#recovery-message').textContent(),/changed during the check/);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.evaluate(()=>{showRequest('failed-b');requestRuns().get('failed-b').updatedAt=Date.now()+50000;});
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2);
  await waitForRetry(4);
  assert.equal(calls.length,4,'A finite local fallback timestamp is not treated as the saved version');
  assert.deepEqual(calls[3].notes_startup_retry,{request_id:'failed-b',updated_at:runs[1].updatedAt});
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.evaluate(()=>showRequest('failed-b'));
  rejectNext=true;await page.locator('#retry-request').click();
  await page.waitForFunction(()=>{
    const own=[...requestRuns().values()].find(isCurrentRun);
    return !runInFlight&&own?.state==='error'&&own.id!=='failed-b';
  });
  assert.equal(calls.length,5);
  const rejectedId=await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id);
  assert.notEqual(rejectedId,'failed-b');
  assert.equal(await page.locator('#retry-request').textContent(),'Try note again','A rejected retry keeps the original-note recovery, not generic Verify outcome');
  await page.locator('#query').fill('Keep the original note recovery wording');
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2);
  await waitForRetry(6);
  assert.equal(calls[5].notes_startup_retry.request_id,'failed-b');
  assert.equal(calls[5].chat_binding.request_id,'failed-b','Never send a client-only rejected child as the selected server request');
  assert.equal(calls[5].chat_binding.original_workflow_id,'notes:failed-b');
  assert.equal(await page.locator('#query').inputValue(),'Keep the original note recovery wording');
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed-b')&&requestRuns.notesRetryAvailable);
  await page.evaluate(()=>{
    for (const [id,parent] of [['legacy-verify-one','failed-b'],['legacy-verify-two','legacy-verify-one']])
      requestRuns().set(id,{id,route:'xa-notes',state:'error',createdAt:Date.now(),updatedAt:Date.now(),
        query:'Verify the previous outcome without making changes.',origin_workflow_id:'notes:failed-b',
        payload:{query:'Verify the previous outcome without making changes.',workflow_route:'xa-notes',
          notes_recovery:'verify',chat_binding:{request_id:parent,original_workflow_id:'notes:failed-b'}},
        data:{status:'error',message:'The selected chat and original workflow do not match. No workflow was started.'}});
    showRequest('legacy-verify-two');
  });
  assert.equal(await page.locator('#retry-request').textContent(),'Try note again','Legacy Verify rejection chains recover their original unstarted note');
  await page.locator('#retry-request').click();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===2);
  await waitForRetry(7);
  assert.equal(calls.at(-1).notes_startup_retry.request_id,'failed-b');
  assert.equal(calls.at(-1).chat_binding.request_id,'failed-b','A rejected verification never becomes the server anchor');
  finish();await page.waitForFunction(()=>!runInFlight);
  await page.evaluate(()=>{
    requestRuns().set('unsafe-parent',{id:'unsafe-parent',route:'xa-notes',state:'error',query:'Synthetic started call',
      data:{request_started:true,turn_submitted:true,notes_chat:{id:'started-session',call_id:'started-call'}}});
    requestRuns().set('unsafe-child',{id:'unsafe-child',route:'xa-notes',state:'error',origin_workflow_id:'notes:started-call',
      payload:{chat_binding:{request_id:'unsafe-parent',original_workflow_id:'notes:started-call'}},data:{status:'error'}});
  });
  assert.equal(await page.evaluate(()=>notesStartupRetryTarget(requestRuns().get('unsafe-child'))),null,
    'A legacy failure whose original call started still requires verification and cannot replay the note');
  await page.evaluate(()=>{
    requestRuns().set('missing-dispatch-evidence',{id:'missing-dispatch-evidence',route:'xa-notes',state:'error',
      data:{request_started:false,recovery_action:'new_call',message:'Synthetic incomplete crash record'}});
    requestRuns().set('repeated-preflight',{id:'repeated-preflight',route:'xa-notes',state:'error',
      payload:{notes_startup_retry:{request_id:'failed-b',updated_at:1}},
      data:{request_started:false,turn_submitted:false,recovery_action:'new_call',response_kind:'notes_preflight'}});
  });
  assert.equal(await page.evaluate(()=>notesStartupRetryTarget(requestRuns().get('missing-dispatch-evidence'))),null,
    'Incomplete dispatch evidence cannot become a safe retry button');
  assert.equal(await page.evaluate(()=>notesStartupRetryTarget(requestRuns().get('repeated-preflight'))),'repeated-preflight',
    'A second server-confirmed preflight failure retries its latest saved version, not its superseded parent');
  assert.equal(JSON.stringify(runs),original,'Fixture source and original outcomes remain unchanged');
  assert.deepEqual(errors,[]);
  console.log('PASS: strict server-bound Retry, finite fallback timestamps, rejected-child recovery, missing versions, stale/duplicate/navigation and background isolation.');
}finally{finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
