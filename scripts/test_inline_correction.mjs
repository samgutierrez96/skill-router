// Real page, synthetic transport only. Never executes a model or customer action.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const calls=[];
const ticket='5123456';
const original='```\nOriginal customer wording.\n```\n\n```\nOriginal internal note.\n```';
const revised='```\nRevised customer wording.\n```\n\n```\nRevised internal note.\n```';
const request='Use direct wording instead of the tentative phrasing in both drafts.';
let edited=false, classification='update', previewFailure=false, invalidTransport=false, holdPreview=null, holdApply=null;
const count=path=>calls.filter(call=>call.path===path).length;
const chat=()=>({ticket_id:ticket,has_session:true,instruction_mode:'project-native-v1',updated:edited?2:1,turns:[
  {role:'user',text:'Draft a synthetic reply.'},
  {role:'assistant',status:'finished',text:original},
  ...(edited?[{role:'user',text:request},{role:'assistant',status:'finished',draft_edit:true,draft_edit_draft:true,text:revised}]:[]),
]});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[{ticket_id:ticket}],...(payload.ticket_id?{ticket_chat:chat()}: {})});
    if(path==='/api/run') {
      edited=true;
      Object.assign(data,{route:'zendesk',ticket_id:ticket,result:revised,draft_edit:true,draft_edit_draft:true});
    }
    if(path==='/api/preview-correction') {
      // Snapshot response before the test advances another request.
      data={status:'preview',proposal_id:'preview-'+count(path),classification,
        summary:classification==='needs_context'?'Should this wording apply to every future reply, or just this case?':'Going forward, use direct wording instead of tentative phrasing.',
        save_status:classification==='execution_issue'?'already_covered':'not_saved',
        evidence_verified:classification==='execution_issue',
        edits:classification==='update'?[{path:'/synthetic/owner/AGENTS.md',reason:'Existing wording owner',diff:'- Tentative wording\n+ Direct wording'}]:[],
        evidence:classification==='execution_issue'?[{path:'/synthetic/owner/AGENTS.md',text:'Use direct wording.'}]:[]};
      const failure=previewFailure;
      if(holdPreview) {const gate=holdPreview;holdPreview=null;await gate;}
      if(invalidTransport){res.writeHead(200,{'Content-Type':'application/json'});res.end('');return;}
      if(failure){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Unknown owning source. Nothing was saved.'}));return;}
    }
    if(path==='/api/apply-correction') {
      if(holdApply) {const gate=holdApply;holdApply=null;await gate;}
      data={status:'saved',source_verified:true,paths:['/synthetic/owner/AGENTS.md'],changes:[],backup:'/synthetic/private/backup',
        github_status:'pending_scheduled_sync',message:'Saved locally; GitHub publication pending.'};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const files={'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js'};
  if(!files[path]){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const action=page.locator('[data-source-correction-action]');
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready);
  await page.evaluate(({ticket,original})=>{
    activeTicket=ticket;workflowMode.value='zendesk';
    const data={status:'finished',route:'zendesk',ticket_id:ticket,result:original};
    requestRuns().set('baseline',{id:'baseline',createdAt:Date.now(),viewVersion:outputVersion,ticketId:ticket,route:'zendesk',state:'finished',query:'Draft a synthetic reply.',data});
    displayRunResult(data,'1.0');
  },{ticket,original});
  assert.equal(await action.innerText(),'Suggest a correction','An untouched draft must not imply an operator correction');
  await page.locator('#output .card-menu > summary').first().click();
  const editAction = page.getByRole('button',{name:'Edit',exact:true}).first();
  const menuStyle = await editAction.evaluate(node => {
    const style = getComputedStyle(node);
    return {background:style.backgroundColor,weight:style.fontWeight,width:node.getBoundingClientRect().width,transform:style.transform};
  });
  assert.deepEqual(menuStyle,{background:'rgb(255, 255, 255)',weight:'400',width:140,transform:'none'},'Edit uses a quiet menu row, not the Copy button styling');
  await editAction.hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.card-menu-action')).backgroundColor === 'rgb(250, 248, 247)');
  await mkdir(new URL('.runtime/test-artifacts/',root),{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/edit-menu.png',root)),fullPage:true});
  await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  await page.getByRole('button',{name:'Done',exact:true}).click();
  assert.equal(await action.innerText(),'Suggest a correction','Opening Edit and clicking Done without changes is not a correction');
  await action.click();
  assert.equal(await page.locator('#correction-text').inputValue(),'','Never promote the original ticket request into a reusable correction');
  assert.equal(count('/api/preview-correction'),0,'An untouched draft opens an empty form, not automatic source lookup');
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  await page.evaluate(({ticket,original})=>displayRunResult({status:'finished',route:'zendesk',ticket_id:ticket,result:original,
    reply_check:true,reply_check_draft:true},'1.0'),{ticket,original});
  assert.equal(await action.innerText(),'Suggest a correction','A reply check is not an operator correction');
  await page.locator('#query').fill(request);
  await page.locator('#submit').click();
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output').textContent.includes('Revised customer wording.'));
  assert.equal(await action.isVisible(),true,'Draft-edit early return must offer future-use saving');
  assert.equal(await action.innerText(),'Use this correction going forward');
  await page.locator('#query').fill('Unsent next request');
  await action.click();
  await page.locator('#apply-correction').waitFor({state:'visible'});
  assert.equal(count('/api/preview-correction'),1,'One click automatically finds the owner');
  assert.equal(count('/api/apply-correction'),0,'Preview never saves automatically');
  assert.equal(await page.locator('#chat-options').evaluate(node=>node.open),false,'Do not navigate to the options menu');
  assert.equal(await page.locator('#save-tools').evaluate(node=>node.parentElement===document.querySelector('#output').parentElement),true);
  assert.equal(await page.locator('#correction-options').evaluate(node=>node.open),false,'No explanation step for a known correction');
  assert.equal(await page.locator('#correction-text').inputValue(),request);
  assert.equal(await page.locator('#correction-refresh-draft').isChecked(),true,'Current ticket drafts update by default');
  await page.locator('#correction-refresh-draft').uncheck(); // This suite isolates source-only saves; paired refresh has its own suite.
  const first=calls.find(call=>call.path==='/api/preview-correction').payload;
  assert.equal(first.text,request);
  assert.ok(first.example.includes('Original customer wording.'));
  assert.ok(first.example.includes('Revised customer wording.'));
  assert.ok(first.example.includes('Revised internal note.'));
  assert.equal(await page.locator('#correction-preview > details').evaluate(node=>node.open),false,'Exact diff is available without crowding the summary');
  assert.equal(await page.locator('#apply-correction').evaluate(node=>node.getBoundingClientRect().bottom<=document.querySelector('.composer-area').getBoundingClientRect().top),true,'Save confirmation stays above the sticky composer');
  await page.locator('#correction-preview > details > summary').click();
  assert.match(await page.locator('#correction-preview').innerText(),/synthetic\/owner\/AGENTS.md/);
  await page.locator('#correction-preview > details > summary').click();
  await mkdir(new URL('.runtime/test-artifacts/',root),{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/inline-correction.png',root)),fullPage:true});
  await page.locator('#apply-correction').evaluate(node=>{node.click();node.click();});
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Saved locally and verified'));
  assert.equal(count('/api/apply-correction'),1,'Double click saves once');
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false);
  assert.equal(await action.isVisible(),false);
  assert.equal(await page.locator('#query').inputValue(),'Unsent next request');
  assert.equal(await page.locator('#output .copy-card').count(),2);

  // Done re-offers saving, even if the preceding correction was already saved.
  await page.locator('#output .card-menu > summary').first().click();
  await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  await page.getByRole('textbox',{name:'Edit customer reply',exact:true}).fill('Locally edited direct wording.');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  assert.equal(await action.innerText(),'Use this correction going forward','A real direct edit earns the correction-specific action');
  await action.click();
  await page.locator('#apply-correction').waitFor({state:'visible'});
  const direct=calls.filter(call=>call.path==='/api/preview-correction').at(-1).payload;
  const evidence=JSON.parse(direct.example);
  assert.equal(evidence[0].direct_draft_edit,true);
  assert.ok(evidence[0].before_draft.includes('Revised customer wording.'));
  assert.ok(evidence[1].selected_ticket_draft.includes('Locally edited direct wording.'));
  assert.ok(evidence[1].selected_ticket_draft.includes('Revised internal note.'));
  assert.equal(count('/api/apply-correction'),1,'Done and preview do not imply save');

  // Editing a reviewed draft invalidates the old proposal before it can save.
  await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  await page.getByRole('textbox',{name:'Edit customer reply',exact:true}).fill('A different local edit.');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  assert.equal(await page.locator('#apply-correction').isVisible(),false);

  // A late preview must not attach to another conversation.
  let releasePreview;
  holdPreview=new Promise(resolve=>{releasePreview=resolve;});
  const pendingPreview=page.waitForRequest(req=>req.url().endsWith('/api/preview-correction'));
  await action.click();
  await page.waitForFunction(()=>document.querySelector('#preview-correction').disabled);
  await pendingPreview;
  await page.evaluate(()=>{clearForm();displayRunResult({status:'finished',route:'xa-quick-slack',result:'Another synthetic conversation.'},'1.0');});
  assert.equal(await action.innerText(),'Suggest a correction','Another unedited workflow must not inherit correction intent');
  const latePreview=page.waitForResponse(response=>response.url().endsWith('/api/preview-correction'));
  releasePreview();await latePreview;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(await page.locator('#save-tools').isVisible(),false);
  assert.match(await page.locator('#output').innerText(),/Another synthetic conversation/);

  // Missing intent asks one inline question; case-only/conflict/covered plans cannot save.
  for(const type of ['needs_context','case_only','conflict','execution_issue']) {
    classification=type;
    await action.click();
    await page.locator('#correction-text').fill('Clarify the reusable wording change.');
    await page.locator('#preview-correction').click();
    await page.waitForFunction(()=>!document.querySelector('#preview-correction').disabled);
    assert.equal(await page.locator('#apply-correction').isVisible(),false,type);
    if(type==='needs_context') {
      assert.match(await page.locator('#correction-preview').innerText(),/every future reply, or just this case\?/);
      assert.equal(await page.locator('#correction-options').evaluate(node=>node.open),true);
    }
  }
  classification='update';previewFailure=true;
  await action.click();
  await page.locator('#correction-text').fill('Use a concise reusable correction.');
  await page.locator('#preview-correction').click();
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Unknown owning source'));
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(await page.locator('#correction-receipt').isVisible(),false);
  previewFailure=false;
  await page.locator('#retry-correction').click();
  await page.locator('#apply-correction').waitFor({state:'visible'});

  // An in-flight save cannot claim success on a different conversation.
  let releaseApply;
  holdApply=new Promise(resolve=>{releaseApply=resolve;});
  await page.locator('#apply-correction').click();
  await page.evaluate(()=>{clearForm();displayRunResult({status:'finished',route:'zendesk',result:'New synthetic draft.'},'1.0');});
  const lateApply=page.waitForResponse(response=>response.url().endsWith('/api/apply-correction'));
  releaseApply();await lateApply;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.match(await page.locator('#output').innerText(),/New synthetic draft/);
  assert.equal(await page.locator('#correction-receipt').isVisible(),false);
  assert.equal(await page.locator('#query').inputValue(),'','Navigation clears its composer normally');

  // Reopened ticket drafts recover their correction from the selected saved turn.
  // Isolate durable metadata from the separate session-only local-edit recovery.
  await page.evaluate(()=>ticketDraftViews.clear());
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  assert.equal(await action.innerText(),'Use this correction going forward','Saved corrected drafts retain their edit metadata when reopened');
  const restoredPreviewCount=count('/api/preview-correction');
  await action.evaluate(node=>{node.click();node.click();});
  await page.locator('#apply-correction').waitFor({state:'visible'});
  assert.equal(count('/api/preview-correction'),restoredPreviewCount+1,'Repeated clicks start only one preview');
  assert.equal(calls.filter(call=>call.path==='/api/preview-correction').at(-1).payload.text,request);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#apply-correction').scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Inline review fits a phone viewport');
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/inline-correction-mobile.png',root)),fullPage:true});

  // Changing A -> B -> A still invalidates the in-flight proposal for A.
  let releaseChanged;
  holdPreview=new Promise(resolve=>{releaseChanged=resolve;});
  const changedResponse=page.waitForResponse(response=>response.url().endsWith('/api/preview-correction'));
  await action.click();
  await page.locator('#correction-options > summary').click();
  await page.locator('#correction-text').fill('A different future correction.');
  await page.locator('#correction-text').fill(request);
  releaseChanged();await changedResponse;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#apply-correction').isVisible(),false,'A changed input never reuses the old proposal, even if the text matches again');
  assert.equal(count('/api/run'),1,'Source previews/saves never rerun the ticket or any operational action');
  assert.equal(count('/api/apply-correction'),2,'Only two explicit confirmations write');
  assert.equal(calls.filter(call=>call.path==='/api/notes-chat'&&call.payload.action!=='status').length,0);

  // A correct draft with prior coverage is evidence for rechecking, not another save.
  classification='execution_issue';
  await page.evaluate(({ticket,revised,request})=>{
    const receipt={status:'already_covered',evidence_verified:true,paths:['/synthetic/owner/AGENTS.md'],
      evidence:[{path:'/synthetic/owner/AGENTS.md',text:'Use direct wording.'}]};
    const data={status:'finished',route:'zendesk',ticket_id:ticket,result:revised,draft_edit:true,draft_edit_draft:true};
    requestRuns().set('coverage-check',{id:'coverage-check',createdAt:Date.now(),viewVersion:outputVersion,ticketId:ticket,route:'zendesk',state:'finished',query:request,data});
    requestRuns.ticketHistory=[{ticket_id:ticket,turns:[
      {role:'assistant',text:'Previous synthetic draft.',correction_save:receipt},
      {role:'user',text:request},{role:'assistant',text:revised,status:'finished'}]}];
    displayRunResult(data,'1.0');
  },{ticket,revised,request});
  const beforeCoveredWrites=count('/api/apply-correction'), beforeCoveredRuns=count('/api/run');
  await action.click();
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Already covered.'));
  assert.match(await page.locator('#correction-preview').innerText(),/Existing instructions verified. Nothing new to save/);
  assert.equal(await page.locator('#apply-correction').isVisible(),false,'Verified coverage does not require a save or another draft update');
  assert.equal(await page.locator('#correction-refresh-draft').isChecked(),false,'Optional regeneration is off by default');
  const coverageEvidence=JSON.parse(calls.filter(call=>call.path==='/api/preview-correction').at(-1).payload.example);
  assert.equal(coverageEvidence[0].correction_save.status,'already_covered','Carry prior verified owner hints from this conversation');
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.equal(count('/api/apply-correction'),beforeCoveredWrites);
  assert.equal(count('/api/run'),beforeCoveredRuns);
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/correction-already-covered-mobile.png',root)),fullPage:true});

  // An empty transport response reproduces the parser failure without exposing it.
  invalidTransport=true;
  await action.click();
  await page.locator('#retry-correction').waitFor({state:'visible'});
  assert.match(await page.locator('#save-status').innerText(),/Couldn't verify existing instructions. Nothing was saved/);
  assert.doesNotMatch(await page.locator('#save-status').innerText(),/Expecting value|line 1 column|Unexpected end/);
  assert.equal(await page.locator('#correction-text').inputValue(),request);
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(await page.locator('#correction-refresh-option').isVisible(),false);
  assert.equal(await page.locator('#correction-options').evaluate(node=>node.open),false,'Failure does not ask for the correction again');
  assert.equal(await page.locator('#retry-correction').evaluate(node=>node.getBoundingClientRect().bottom<=document.querySelector('.composer-area').getBoundingClientRect().top),true,'Retry remains above the sticky composer');
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/correction-verification-failed-mobile.png',root)),fullPage:true});
  invalidTransport=false;
  await page.locator('#retry-correction').evaluate(node=>{node.click();node.click();});
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Already covered.'));
  assert.equal(await page.locator('#retry-correction').isVisible(),false);
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(count('/api/apply-correction'),beforeCoveredWrites);
  assert.equal(count('/api/run'),beforeCoveredRuns);
  assert.deepEqual(errors,[]);
  console.log('PASS: Inline automatic owner lookup, typed/direct-edit evidence, one-confirmation saves, duplicate/stale guards, focused clarification, blocked/case-only/covered plans, draft preservation and no operational replay.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
