// Synthetic transport only: source save plus draft-only refresh, never live actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const ticket='5123456', saveId='a'.repeat(32);
const old='```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic internal note.\n```';
const fresh='```\nCorrected synthetic reply after saving.\n```\n\n```\nCorrected synthetic internal note after saving.\n```';
const correction='Use concise direct wording in both drafts instead of tentative phrasing.';
const receipt={status:'saved',source_verified:true,save_id:saveId,route:'zendesk',paths:['/synthetic/owner/SKILL.md'],changes:[],
  github_status:'pending_scheduled_sync',message:'Saved locally and verified; GitHub publication pending.'};
const coverageReceipt={status:'already_covered',evidence_verified:true,review_id:'fixture-proposal',route:'zendesk',
  paths:['/synthetic/owner/SKILL.md'],evidence:[{path:'/synthetic/owner/SKILL.md',text:'Use concise direct wording in both drafts.'}],
  message:'Existing owning instructions verified. No new rule was saved.'};
const calls=[];
let turns=[], failed=false, disconnect=false, holdDraft=null, verified=true, covered=false;
const count=path=>calls.filter(call=>call.path===path).length;
const chat=()=>({ticket_id:ticket,has_session:true,instruction_mode:'old-actions',updated:turns.length,
  turns:[{role:'user',text:'Draft a synthetic reply.'},{role:'assistant',status:'finished',text:old},...turns]});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,inline_correction_draft_updates:true,inline_existing_rule_draft_updates:true});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat()]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[{ticket_id:ticket}],...(payload.ticket_id?{ticket_chat:chat()}: {})});
    if(path==='/api/preview-correction')data=covered?{status:'preview',proposal_id:'fixture-proposal',classification:'execution_issue',
      summary:'The correction is already covered by the existing instructions.',save_status:'already_covered',evidence_verified:true,edits:[],evidence:coverageReceipt.evidence}:
      {status:'preview',proposal_id:'fixture-proposal',classification:'update',
      summary:'Use concise direct wording in future drafts.',draft_refresh:'not_requested',
      edits:[{path:'/synthetic/owner/SKILL.md',reason:'Existing owner',diff:'- Old wording\n+ Corrected wording'}]};
    if(path==='/api/apply-correction')data={...receipt,source_verified:verified,status:verified?'saved':'unverified'};
    if(path==='/api/run') {
      if(payload.saved_correction_id||payload.reviewed_correction_id) {
        if(payload.reviewed_correction_id)assert.equal(payload.reviewed_correction_id,'fixture-proposal');
        else assert.equal(payload.saved_correction_id,saveId);
        const draftReceipt=payload.reviewed_correction_id?coverageReceipt:receipt;
        assert.equal(payload.ticket_id,ticket);
        assert.equal(payload.workflow_route,'zendesk');
        if(holdDraft) {const gate=holdDraft;holdDraft=null;await gate;}
        if(disconnect){res.destroy();return;}
        data={status:failed?'error':'finished',route:'zendesk',ticket_id:ticket,source_save_draft:true,response_kind:'maintenance',
          reply_check:true,reply_check_draft:!failed,correction_save:draftReceipt,
          ...(failed?{message:'Synthetic draft update failed.'}:{result:fresh})};
        turns.push({role:'user',text:payload.query},{role:'assistant',text:data.result||data.message,status:data.status,
          reply_check:true,reply_check_draft:!failed,correction_save:draftReceipt});
        data.ticket_chat=chat();
      } else {
        assert.match(payload.query,/Check the outcome of my previous request/,'Only read-only recovery may omit the saved receipt');
        data={status:'finished',route:'zendesk',ticket_id:ticket,result:'Read-only outcome verification.'};
      }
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
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready&&nativeProjectAvailable);
  async function selectDraft() {
    await page.waitForFunction(()=>!ticketsLoading);
    // Each scenario resets the synthetic server transcript; discard its prior UI cache.
    await page.evaluate(ticket=>{requestRuns.ticketHistory=(requestRuns.ticketHistory||[]).filter(chat=>chat.ticket_id!==ticket);},ticket);
    await page.evaluate(ticket=>openTicket(ticket),ticket);
  }
  async function preview() {
    await page.locator('[data-source-correction-action]').click();
    await page.locator('#correction-text').fill(correction);
    await page.locator('#preview-correction').click();
    if (covered) await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Already covered.'));
    else await page.locator('#apply-correction').waitFor({state:'visible'});
  }
  async function settle() {
    await page.waitForFunction(()=>!runInFlight&&!document.querySelector('#apply-correction').disabled);
  }
  await selectDraft();
  await page.locator('#query').fill('Unsent next request stays here.');
  await preview();
  assert.equal(await page.locator('#correction-refresh-draft').isChecked(),true);
  assert.equal(await page.locator('#apply-correction').innerText(),'Save & update drafts');
  await mkdir(new URL('.runtime/test-artifacts/',root),{recursive:true});
  await page.setViewportSize({width:390,height:844});
  await page.locator('#apply-correction').scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/inline-save-review-mobile.png',root)),fullPage:true});
  await page.setViewportSize({width:1280,height:1000});
  await page.evaluate(()=>{inlineCorrectionDraftsAvailable=false;});
  await page.locator('#apply-correction').click();
  assert.equal(count('/api/apply-correction'),0,'An older backend must not silently perform only half the requested action');
  assert.match(await page.locator('#save-status').innerText(),/nothing was saved by this click/);
  await page.evaluate(()=>{inlineCorrectionDraftsAvailable=true;});
  let release;
  holdDraft=new Promise(resolve=>{release=resolve;});
  const requested=page.waitForRequest(req=>req.url().endsWith('/api/run'));
  await page.locator('#apply-correction').evaluate(node=>{node.click();node.click();});
  const refresh=await requested;
  assert.equal(refresh.postDataJSON().saved_correction_text,correction);
  assert.ok(refresh.postDataJSON().saved_correction_example.includes('Original synthetic reply.'));
  assert.equal(count('/api/apply-correction'),1);
  assert.equal(count('/api/preview-correction'),1,'Saving does not replan the source correction');
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/,'The verified source save stays visible while drafting');
  assert.match(await page.locator('#output').innerText(),/Updating draft/);
  assert.match(await page.locator('#output').innerText(),/Original synthetic reply/);
  assert.match(await page.locator('#output').textContent(),/Original synthetic internal note/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent next request stays here.');
  release();await settle();
  assert.equal(count('/api/run'),1);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.match(await page.locator('#output').innerText(),/Corrected synthetic reply after saving/);
  assert.match(await page.locator('#output').textContent(),/Corrected synthetic internal note after saving/);
  assert.doesNotMatch(await page.locator('#output').innerText(),/Original synthetic reply/);
  assert.match(await page.locator('#output').innerText(),/Updated drafts, not sent/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent next request stays here.');
  await mkdir(new URL('.runtime/test-artifacts/',root),{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/inline-save-draft.png',root)),fullPage:true});
  await selectDraft();
  assert.match(await page.locator('#output').innerText(),/Corrected synthetic reply after saving/,'The new pair survives reopening');
  assert.equal(await page.locator('[data-source-correction-action]').count(),0,'A restored verified save needs no second source save');

  // An explicit source-only choice never starts draft generation.
  turns=[];await selectDraft();await preview();
  await page.locator('#correction-refresh-draft').uncheck();
  assert.equal(await page.locator('#apply-correction').innerText(),'Save for future use');
  await page.locator('#apply-correction').click();await settle();
  assert.equal(count('/api/run'),1);
  assert.match(await page.locator('#output').innerText(),/Original synthetic reply/);

  // A draft failure preserves the source receipt, both locally edited boxes, and composer.
  await selectDraft();
  await page.locator('#output .card-menu > summary').first().click();
  await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  await page.getByRole('textbox',{name:'Edit customer reply',exact:true}).fill('Locally edited synthetic reply to preserve.');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.locator('[data-source-correction-action]').click();
  await page.locator('#apply-correction').waitFor({state:'visible'});
  await page.locator('#query').fill('Unsent composer during a failed update.');
  failed=true;
  await page.locator('#apply-correction').click();await settle();
  assert.match(await page.locator('#output').innerText(),/Locally edited synthetic reply to preserve/);
  assert.match(await page.locator('#output').textContent(),/Original synthetic internal note/);
  assert.match(await page.locator('#output').innerText(),/draft update did not finish/);
  assert.doesNotMatch(await page.locator('#output').innerText(),/Updated drafts, not sent/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent composer during a failed update.');
  assert.equal(count('/api/apply-correction'),3);
  await page.locator('#retry-request').click();await settle();
  const recovery=calls.filter(call=>call.path==='/api/run').at(-1).payload;
  assert.equal(recovery.saved_correction_id,undefined,'Outcome verification must not regenerate drafts or replay the source save');
  assert.equal(count('/api/apply-correction'),3);

  // A disconnected draft response must not erase the pair or verified source save.
  failed=false;disconnect=true;turns=[];await selectDraft();await preview();
  await page.locator('#apply-correction').click();await settle();
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.match(await page.locator('#output').innerText(),/Original synthetic reply/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);

  // Unverified saves never trigger a draft refresh.
  disconnect=false;verified=false;turns=[];await selectDraft();await preview();
  const runsBefore=count('/api/run');
  await page.locator('#apply-correction').click();await settle();
  assert.equal(count('/api/run'),runsBefore);

  // Finishing a background refresh cannot overwrite a newly selected conversation.
  verified=true;await selectDraft();await preview();
  let releaseBackground;
  holdDraft=new Promise(resolve=>{releaseBackground=resolve;});
  const background=page.waitForRequest(req=>req.url().endsWith('/api/run'));
  await page.locator('#apply-correction').click();await background;
  await page.evaluate(()=>{clearForm();displayRunResult({status:'finished',route:'xa-quick-slack',result:'Different synthetic conversation.'},'1.0');});
  const backgroundResponse=page.waitForResponse(res=>res.url().endsWith('/api/run'));
  releaseBackground();await backgroundResponse;
  await page.waitForFunction(()=>[...requestRuns().values()].every(run=>run.state!=='running'));
  assert.match(await page.locator('#output').innerText(),/Different synthetic conversation/);
  assert.equal(await page.locator('#correction-receipt').isVisible(),false);

  // Covered review is complete without another save; draft updates are optional and opt-in.
  covered=true;turns=[];await selectDraft();await preview();
  const writesBefore=count('/api/apply-correction'), runsBeforeCoverage=count('/api/run');
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(await page.locator('#correction-refresh-draft').isChecked(),false);
  assert.match(await page.locator('#save-status').innerText(),/Already covered.*Nothing new to save/);
  assert.equal(await page.locator('#correction-refresh-option').isVisible(),true);
  await page.locator('#correction-refresh-draft').check();
  assert.equal(await page.locator('#apply-correction').innerText(),'Update drafts using existing rule');
  await page.locator('#query').fill('Unsent composer during an existing-rule update.');
  await page.evaluate(()=>{inlineExistingRuleDraftsAvailable=false;});
  await page.locator('#apply-correction').click();
  assert.equal(count('/api/run'),runsBeforeCoverage,'An older backend cannot reroute a covered review into another source save');
  await page.evaluate(()=>{inlineExistingRuleDraftsAvailable=true;});
  await page.locator('#apply-correction').evaluate(node=>{node.click();node.click();});await settle();
  assert.equal(count('/api/apply-correction'),writesBefore,'Existing-rule updates make no source save');
  assert.equal(count('/api/run'),runsBeforeCoverage+1,'One explicit existing-rule update runs once');
  assert.equal(calls.filter(call=>call.path==='/api/run').at(-1).payload.saved_correction_id,undefined);
  assert.equal(calls.filter(call=>call.path==='/api/run').at(-1).payload.reviewed_correction_id,'fixture-proposal');
  assert.match(await page.locator('#output').innerText(),/Corrected synthetic reply after saving/);
  assert.match(await page.locator('#output').textContent(),/Corrected synthetic internal note after saving/);
  assert.match(await page.locator('#output').innerText(),/Existing instructions applied · Updated drafts, not sent/);
  assert.doesNotMatch(await page.locator('#output').innerText(),/Saved for future replies/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Already covered by existing source — verified/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent composer during an existing-rule update.');
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/existing-rule-draft-updated.png',root)),fullPage:true});

  // A failed existing-rule update does not falsely claim a new save or corrected draft.
  failed=true;turns=[];await selectDraft();await preview();
  await page.locator('#correction-refresh-draft').check();
  await page.locator('#apply-correction').click();await settle();
  assert.equal(count('/api/apply-correction'),writesBefore);
  assert.match(await page.locator('#output').innerText(),/Original synthetic reply/);
  assert.match(await page.locator('#output').innerText(),/draft update did not finish/);
  assert.doesNotMatch(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  await page.locator('#retry-request').click();await settle();
  assert.equal(calls.filter(call=>call.path==='/api/run').at(-1).payload.reviewed_correction_id,undefined);
  assert.equal(calls.filter(call=>call.path==='/api/notes-chat'&&call.payload.action!=='status').length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: Inline save returns both fresh drafts once, persists the pair, preserves composer/local edits and verified receipt on failure, honors source-only choice, blocks unverified saves, and never replays sources/actions or overwrites another conversation.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
