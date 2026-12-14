// Real UI with synthetic save endpoints only; no provider/customer actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const calls=[];
let route='zendesk', classification='update';
const owningPath=()=>`/synthetic/codex/${route}/SKILL.md`;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let body='';for await(const chunk of req)body+=chunk;
    const payload=body?JSON.parse(body):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    if(path==='/api/ticket-chats')data.tickets=[];
    if(path==='/api/preview-correction') {
      route=payload.route;
      data={status:'preview',proposal_id:'synthetic-preview',classification,
        summary:classification==='conflict'?'Resolve conflicting source guidance.':'The existing skill owns this correction.',
        save_status:classification==='execution_issue'?'already_covered':'not_saved',
        evidence_verified:classification==='execution_issue',
        edits:classification==='update'?[{path:owningPath(),reason:'Existing owner',diff:'- Old passage\n+ Reusable correction'}]:[],
        evidence:classification==='execution_issue'?[{path:owningPath(),text:'The existing source already contains this rule.'}]:[]};
    }
    if(path==='/api/apply-correction')data={status:'saved',source_verified:true,paths:[owningPath()],canonical_paths:['/synthetic/distribution/SKILL.md'],
      backup:'/synthetic/private/backup',changes:[],fresh_context_required:true,github_status:'pending_scheduled_sync',
      message:'Saved and read back from the owning Codex source. GitHub publication pending.'};
    if(path==='/api/run') {res.writeHead(500);res.end('Operational execution was not expected');return;}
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
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready);
  await page.locator('#query').fill('Unsent composer draft');
  for(const selected of ['zendesk','xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification']) {
    const saveButton=page.locator('[data-source-correction-action]');
    // Saved history and typed saves arrive with the verified receipt already attached.
    await page.evaluate(route=>{
      renderCleanSessionNotice({ticket_id:'5123456',has_session:true,instruction_mode:'old'}, 'Stale operational conversation');
      displayRunResult({status:'finished',route,response_kind:'maintenance',result:'Saved correction.',
        correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/SKILL.md']}},'2.0');
    },selected);
    assert.equal(await page.locator('#clean-session-notice').isVisible(),false,'A completed source save must not retain the stale operational warning');
    assert.equal(await saveButton.count(),0,'Verified results must not offer to save again');
    assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
    for(const receipt of [{status:'saved',source_verified:false},{status:'unverified'}, {status:'blocked'}, {status:'case_only'}]) {
      await page.evaluate(({route,receipt})=>displayRunResult({status:'finished',route,result:'Correction pending.',correction_save:receipt},'2.0'),{route:selected,receipt});
      assert.equal(await saveButton.isVisible(),true,'Unverified or unsaved results retain the save action');
      assert.equal(await saveButton.innerText(),selected==='xa-quick-slack'?'Change future instructions':'Suggest a correction','An unsaved result alone is not an operator correction');
    }
    await page.evaluate(route=>displayRunResult({status:'finished',route,response_kind:'review',result:'Proposed reusable improvement.'},'2.0'),selected);
    await saveButton.click();
    assert.equal(await page.locator('#correction-project').inputValue(),selected);
    assert.equal(await page.locator('#correction-text').evaluate(node=>node===document.activeElement),true);
    await page.locator('#correction-text').fill('Reuse verified identifiers when no new evidence is needed.');
    await page.locator('#preview-correction').click();
    await page.waitForFunction(()=>!document.querySelector('#apply-correction').hidden);
    assert.match(await page.locator('#save-status').innerText(),/Nothing has been saved yet/);
    await page.locator('#correction-preview > details > summary').click();
    assert.ok((await page.locator('#correction-preview').innerText()).includes(`/synthetic/codex/${selected}/SKILL.md`));
    await page.locator('#apply-correction').click();
    await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Saved locally and verified'));
    assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
    assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false);
    await page.locator('#correction-receipt > details > summary').click();
    assert.ok((await page.locator('#correction-receipt').innerText()).includes(`/synthetic/codex/${selected}/SKILL.md`));
    assert.equal(await saveButton.isVisible(),false,'A successful preview/apply save hides the existing action immediately');
    assert.equal(await page.locator('#query').inputValue(),'Unsent composer draft');
  }
  await page.evaluate(()=>displayRunResult({status:'finished',route:'agent-verification',result:'Another correction to review.'},'1.0'));
  await page.getByRole('button',{name:'Suggest a correction',exact:true}).click();
  classification='execution_issue';
  await page.locator('#correction-text').fill('This rule is already present.');
  await page.locator('#preview-correction').click();
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Already covered'));
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  await page.locator('#correction-preview > details > summary').click();
  assert.match(await page.locator('#correction-preview').innerText(),/existing source already contains this rule/);
  classification='conflict';
  await page.locator('#correction-options > summary').click();
  await page.locator('#correction-text').fill('Resolve the uncertain competing guidance.');
  await page.locator('#preview-correction').click();
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Conflicting guidance'));
  assert.equal(await page.locator('#apply-correction').isVisible(),false);
  assert.equal(calls.filter(call=>call.path==='/api/apply-correction').length,5);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0);
  assert.equal(calls.filter(call=>call.path==='/api/notes-chat'&&call.payload.action!=='status').length,0);
  await page.evaluate(()=>displayRunResult({status:'finished',route:'zendesk',response_kind:'maintenance',result:'Already covered.',
    correction_save:{status:'already_covered',evidence_verified:true,paths:['/synthetic/owner/SKILL.md'],
      evidence:[{path:'/synthetic/owner/SKILL.md',text:'Exact existing source passage covering the requirement.'}],
      message:'Already covered; no duplicate rule added.'}},'1.0'));
  assert.match(await page.locator('#correction-receipt').innerText(),/Already covered by existing source — verified/);
  assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false);
  await page.locator('#correction-receipt > details > summary').click();
  assert.match(await page.locator('#correction-receipt').innerText(),/Exact existing source passage covering the requirement/);
  assert.doesNotMatch(await page.locator('#correction-receipt').innerText(),/rule applied|Saved locally and verified/);
  await page.evaluate(()=>displayRunResult({status:'finished',route:'zendesk',response_kind:'maintenance',
    source_save_draft:true,reply_check:true,reply_check_draft:true,
    result:'```\nNew customer reply after correction.\n```\n\n```\nNew internal note after correction.\n```',
    correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/SKILL.md'],message:'Saved and verified.'}},'3.0'));
  assert.equal(await page.locator('#output .copy-card').count(),2,'An output correction must show fresh drafts and the verified save together');
  assert.match(await page.locator('#output').innerText(),/New customer reply after correction/);
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  assert.match(await page.locator('#output').innerText(),/New internal note after correction/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  await page.evaluate(()=>displayRunResult({status:'finished',route:'zendesk',response_kind:'maintenance',result:'Efficiency correction saved.',
    correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/SKILL.md']}},'1.0'));
  assert.equal(await page.locator('#output .copy-card').count(),0,'Source-only updates must not display old or unnecessary draft boxes');
  await page.evaluate(()=>renderCorrectionSave({status:'saved',source_verified:true,company_scope:true,
    message:'Shared knowledge and affected workflows verified locally.',paths:['/synthetic/local/company/SKILL.md'],
    knowledge_review:{workflows:[{route:'zendesk',status:'changed',reason:'Replaced superseded guidance.'},
      {route:'xa-notes',status:'aligned',reason:'Existing scoped guidance retained.'}]}}));
  await page.locator('#correction-receipt summary').click();
  assert.match(await page.locator('#correction-receipt').innerText(),/zendesk: changed/);
  assert.match(await page.locator('#correction-receipt').innerText(),/xa-notes: aligned/);
  assert.deepEqual(errors,[]);
  console.log('PASS: Five direct-source save flows hide redundant save actions only after verification; receipts remain visible; already-covered/conflict plans cannot save; no operational action or composer loss.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
