// Isolated rendered fixture. No working browser, model, source write or post.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const note='```\nProperty Address: N/A\n\nReason for Call: Synthetic question.\n\nCustomer Concerns: Timing.\n\nSolution Offered: Corrected synthetic guidance.\n\nFollow Up Link: N/A\n```';
const old=note.replace('Corrected synthetic guidance.','Previous synthetic guidance.');
const call={id:'synthetic-chat',call_id:'synthetic-call',ready:true};
let mutations=0;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const data={status:'finished',tickets:[],runs:[],preferences:{},ticket_history:[]};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat=call;
    if(['/api/run','/api/apply-correction','/api/preview-correction'].includes(path))mutations++;
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','sidebar.js','sidebar.css','history-view.js','theme.js','theme.css'].includes(file)){
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready);
  await page.evaluate(({old,call})=>requestRuns().set('original',{id:'original',route:'xa-notes',
    state:'finished',data:{status:'finished',route:'xa-notes',result:old,notes_chat:call}}),{old,call});
  await page.locator('#query').fill('Keep my unsent follow-up.');
  const base={status:'finished',route:'xa-notes',response_kind:'maintenance',review_anchor_id:'original',
    result:note,draft_edit_draft:true,notes_chat:call,note_correction:{state:'ready',posted:false,
      message:'Corrected note ready — not posted.'}};
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const receipt of [
      {status:'saved',source_verified:true,paths:['/synthetic/owner/AGENTS.md'],message:'Internal source review prose.'},
      {status:'already_covered',evidence_verified:true,paths:['/synthetic/owner/AGENTS.md'],message:'Internal coverage review prose.'},
      {status:'blocked',message:'Synthetic ownership conflict.'},
    ]){
      await page.evaluate(data=>displayRunResult(data),{...base,correction_save:receipt});
      assert.equal(await page.locator('#output .copy-card').count(),1);
      assert.match(await page.locator('#output .copy-card pre').innerText(),/Corrected synthetic guidance/);
      assert.match(await page.locator('#note-correction-status').innerText(),/Not saved to OpsHub/i);
      assert.doesNotMatch(await page.locator('#output').innerText(),/Internal (?:source|coverage) review prose/);
      assert.equal(await page.getByRole('button',{name:'Return to workflow',exact:true}).count(),0);
      assert.equal(await page.locator('#query').inputValue(),'Keep my unsent follow-up.');
      assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false,'All technical save details start collapsed');
      assert.equal(await page.locator('#correction-receipt .save-outcome').isVisible(),false,'Do not repeat the receipt heading');
      await page.locator('#correction-receipt > details > summary').click();
      if(receipt.status==='saved')assert.match(await page.locator('.save-outcome').innerText(),/Saved for future use/);
      if(theme==='dark')assert.equal(await page.locator('.save-outcome').evaluate(node=>getComputedStyle(node).color),'rgb(250, 248, 247)');
      if(receipt.status==='already_covered'){
        assert.match(await page.locator('.save-outcome').innerText(),/No duplicate change needed/);
        assert.doesNotMatch(await page.locator('.save-outcome').innerText(),/Saved for future use/);
      }
    }
    // A saved legacy review retains its explicit original note, not its prose
    // as the copyable artifact. Opening never triggers a redraft or a post.
    await page.evaluate(data=>displayRunResult(data),{...base,draft_edit_draft:undefined,note_correction:undefined,
      result:'Long internal review. Existing instruction verified.',
      correction_save:{status:'already_covered',evidence_verified:true}});
    assert.match(await page.locator('#output .copy-card pre').innerText(),/Previous synthetic guidance/);
    assert.match(await page.locator('#output .draft-update-status').innerText(),/did not revise/);
    assert.equal(await page.locator('[data-source-review-response]').evaluate(node=>node.open),false);
    assert.equal(await page.locator('#output .plain-response-text').count(),0);
    if(theme==='light'){
      await page.evaluate(data=>displayRunResult(data),{...base,
        correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/AGENTS.md'],message:'Verified source details.'}});
      await page.screenshot({path:'/tmp/skill-router-correction-deliverable.png'});
    }
  }
  // A combined post+save with no verified target must not be hidden by a
  // successful guidance receipt or replaced with the generic Ready wording.
  const message='Verify the original customer/post receipt before posting the correction. No target was guessed.';
  await page.evaluate(data=>displayRunResult(data),{...base,status:'partial',
    correction_save:{status:'already_covered',evidence_verified:true},
    note_correction:{state:'ready',posted:false,message}});
  assert.ok((await page.locator('#note-correction-status').innerText()).includes(message));
  assert.match(await page.locator('#output .copy-card pre').innerText(),/Corrected synthetic guidance/,
    'A partial post outcome retains the corrected draft, not the older anchor');
  const missingLink='Corrected note ready — not posted. Supporting link was not verified. Slack access is unavailable.';
  await page.evaluate(data=>displayRunResult(data),{...base,
    correction_save:{status:'case_only'},draft_evidence:{status:'unavailable',read_only:true,reads:0},
    note_correction:{state:'ready',posted:false,message:missingLink}});
  assert.equal(await page.locator('#note-correction-status').isVisible(),true);
  assert.ok((await page.locator('#note-correction-status').innerText()).includes(missingLink),
    'Link lookup failure remains visible above the copyable note, independently of source-save status');
  assert.match(await page.locator('#output .copy-card pre').innerText(),/Corrected synthetic guidance/);
  await page.evaluate(data=>displayRunResult(data),{...base,result:'Review text only.',draft_edit_draft:undefined,
    notes_chat:{...call,call_id:'different-call'},note_correction:undefined,
    correction_save:{status:'already_covered',evidence_verified:true}});
  assert.equal(await page.locator('#output .copy-card').count(),0,'A mismatched review anchor cannot display another caller draft');
  // Escalations receive the same deliverable-first presentation.
  await page.evaluate(data=>displayRunResult(data),{...base,route:'xa-quick-slack',notes_chat:undefined,
    note_correction:undefined,result:note+'\n\n```\nCorrected synthetic Slack draft.\n```',
    correction_save:{status:'blocked',message:'Synthetic save blocker.'}});
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.match(await page.locator('#correction-receipt').textContent(),/Synthetic save blocker/,'Technical source blocker is retained behind the receipt disclosure');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(mutations,0,'Rendering, themes and restored reviews never execute work');
  assert.deepEqual(errors,[]);
  console.log('PASS: deliverable-first corrections, verified vs covered saves, old-review preservation, visible post/link blockers, themes/narrow view and zero actions.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
