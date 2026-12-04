// Real guarded Python store + isolated headless page. Never working Chrome.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_macro_learning_server.py'],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']});
let stderr='';child.stderr.on('data',chunk=>stderr+=chunk);
const lines=createInterface({input:child.stdout});
const timer=setTimeout(()=>child.kill('SIGTERM'),30000);
const first=await Promise.race([once(lines,'line').then(([line])=>JSON.parse(line)),once(child,'exit').then(()=>{throw Error(stderr);})]);
clearTimeout(timer);lines.close();
const origin=`http://127.0.0.1:${first.port}`,shots=await mkdtemp('/tmp/router-call-templates-');
const browser=await chromium.launch({headless:true}),started=performance.now();
const errors=[],writes=[];
let result='failed',testPage=null;
const read=async()=>{const response=await fetch(origin+'/api/macro-learning');assert(response.ok);return response.json();};
const submit=async query=>{for(let i=0;i<3;i++){
  const response=await fetch(origin+'/_fixture/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({route:'xa-notes',query})});assert(response.ok);
}};
const phrase='agent called to ask about the showing appointment, reviewed appointment details';
try{
  await submit(phrase+'. post it.');
  await submit('seller called to ask about assessment next steps');
  await submit('Solution Offered: reviewed assessment information');
  const page=testPage=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'&&r.url().startsWith(origin+'/api/'))writes.push({path:new URL(r.url()).pathname,body:r.postDataJSON()});});
  await page.goto(origin);await page.waitForFunction(()=>window.macroLearningReview&&notesChat.ready);
  writes.length=0; // Exclude the fixture's read/bootstrap session handshake.
  await page.evaluate(()=>{workflowMode.value='xa-notes';syncXaTools();});
  const input=page.locator('#query'),panel=page.locator('#macro-learning-panel'),opener=page.locator('#macro-learning-open');
  const binding=()=>page.evaluate(()=>({caller:notesChat.call_id,ticket:activeTicket,workflow:activeWorkflow,route:workflowMode.value,version:outputVersion,draft:composerDraftKey}));
  await input.fill('Keep this unrelated unsent draft.');const original=await binding();
  const before=await read();assert.equal(before.patterns.filter(p=>p.kind==='template').length,1);
  await opener.click();await panel.waitFor({state:'visible'});
  assert.deepEqual(await read(),before,'Opening does not change or migrate approvals');
  const template=before.patterns.find(p=>p.kind==='template');
  const card=panel.locator(`[data-id="${template.id}"]`);
  await card.getByRole('button',{name:'Review wording',exact:true}).click();
  await card.getByLabel('Optional short trigger',{exact:true}).fill('agent viewing');
  assert.match(await card.getByRole('region',{name:'Macro preview'}).textContent(),/When I type:.*showing appointment/);
  assert.match(await card.getByRole('region',{name:'Macro preview'}).textContent(),/Or use: agent viewing/);
  const approving=page.waitForResponse(r=>r.url()===origin+'/api/macro-learning'&&r.request().method()==='POST');
  await card.getByRole('button',{name:'Approve and enable',exact:true}).click();
  const approvalResponse=await approving;assert(approvalResponse.ok(),await approvalResponse.text());
  await page.waitForFunction(()=>!document.querySelector('#macro-learning-refresh').disabled);
  assert.match(await panel.locator('#macro-learning-status').textContent(),/^Approved\./);
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  assert.equal(await input.inputValue(),'Keep this unrelated unsent draft.');assert.deepEqual(await binding(),original);
  for(const suffix of ['app','appointment, rev']){
    const prefix='Synthetic retained context.\nagent called to ask about the showing '+suffix;
    await input.fill(prefix);await page.locator('#request-macros').getByRole('option').first().waitFor({state:'visible'});
    assert.equal(await page.locator('#request-macros').getByRole('option').count(),1,JSON.stringify({errors,menu:await page.locator('#request-macros').evaluate(el=>el.outerHTML),matches:await page.evaluate(()=>RequestMacros.matches(document.querySelector('#query').value,{route:'xa-notes'}))}));
    assert.match(await page.locator('#request-macros').textContent(),/Complete call/);
  }
  await input.fill('Synthetic retained context.\nagent viewing');
  await input.press('Tab');
  assert.equal(await input.inputValue(),'Synthetic retained context.\n'+phrase);
  assert.equal(await page.locator('#request-macros').isVisible(),false,'Complete wording is not re-offered');
  assert.deepEqual(await binding(),original);
  await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),'Synthetic retained context.\nagent viewing');
  await input.fill('agent viewing');await page.locator('#request-macros').getByRole('option').first().waitFor({state:'visible'});
  await opener.click();await panel.waitFor({state:'visible'});
  assert.equal(await input.inputValue(),'agent viewing','Opening review from visible suggestions keeps the draft and does not swallow the click');
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  for(const suffix of ['post','post i','post it.']){
    await input.fill(phrase+'. '+suffix);
    assert.equal(await page.locator('#request-macros').isVisible(),false,'Authorization is never a topic or template suggestion');
  }
  const retained=await input.inputValue();
  await opener.click();await panel.locator('#macro-learning-filter').selectOption('pending');
  const fragments=(await read()).patterns.filter(p=>p.kind!=='template'&&p.state==='pending');assert.equal(fragments.length,2);
  for(const item of fragments)await panel.locator(`[data-id="${item.id}"]`).getByRole('checkbox').check();
  const stored=await read();
  await panel.getByRole('button',{name:'Combine selected fragments (2)',exact:true}).click();
  const combined=panel.getByRole('region',{name:'Combine fragments preview'});
  await combined.getByLabel('Optional short trigger',{exact:true}).fill('seller assessment');
  assert.deepEqual(await read(),stored,'Preview and edits are local only');
  await combined.getByRole('button',{name:'Cancel combination',exact:true}).click();
  assert.deepEqual(await read(),stored,'Cancelling leaves every original approval/state untouched');
  await panel.getByRole('button',{name:'Combine selected fragments (2)',exact:true}).click();
  await combined.getByLabel('Optional short trigger',{exact:true}).fill('seller assessment');
  // A newer source edit invalidates this exact preview, without a partial save.
  const staleSource=fragments[0];
  const newer=await fetch(origin+'/api/macro-learning',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({action:'reject',id:staleSource.id,expected_version:staleSource.version})});assert(newer.ok);
  await combined.getByRole('button',{name:'Approve combined template',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.includes('selected fragment changed'));
  assert.equal((await read()).approved.length,1,'A stale preview cannot partially combine or disable other sources');
  await combined.getByRole('button',{name:'Cancel combination',exact:true}).click();
  // Restore only this synthetic rejected source through the public approval API.
  const source=(await read()).patterns.find(p=>p.id===staleSource.id);
  const restored=await fetch(origin+'/api/macro-learning',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({action:'approve',id:source.id,expected_version:source.version,label:source.label,phrase:source.phrase,body:source.body,kind:source.kind})});assert(restored.ok);
  await panel.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#macro-learning-refresh').disabled);
  // Unselect/reselect across views to capture the current source versions.
  for(const item of fragments){
    await panel.locator('#macro-learning-filter').selectOption(item.id===source.id?'approved':'pending');
    const check=panel.locator(`[data-id="${item.id}"]`).getByRole('checkbox');await check.uncheck();await check.check();
  }
  await panel.getByRole('button',{name:'Combine selected fragments (2)',exact:true}).click();
  await combined.getByLabel('Optional short trigger',{exact:true}).fill('seller assessment');
  for(const [theme,width,height] of [['light',1280,900],['dark',390,720]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const box=await panel.boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`${shots}/${theme}-${width}.png`});
  }
  await combined.getByRole('button',{name:'Approve combined template',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Approved. One complete'));
  const final=await read(),merged=final.approved.find(p=>p.combined_from);
  assert(merged);assert.equal(merged.shortcut,'seller assessment');
  assert(final.patterns.filter(p=>merged.combined_from.includes(p.id)).every(p=>p.state==='disabled'));
  assert.equal(final.approved.length,2,'Unselected existing template is preserved');
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  assert.equal(await input.inputValue(),retained);assert.deepEqual(await binding(),original);
  await input.fill('seller assessment');await input.press('Tab');assert.equal(await input.inputValue(),merged.body);
  assert(writes.every(w=>w.path==='/api/macro-learning'),'No customer actions, workflow runs or draft saves');
  assert(writes.every(w=>!w.body.query&&!w.body.call_id&&!w.body.ticket_id),'Review never uploads draft/identity');
  assert.deepEqual(errors,[]);
  // Simulate the older service without changing or restarting any real one.
  const legacy=await browser.newPage(),old={...stored,patterns:stored.patterns.filter(p=>p.kind!=='template'),approved:[],pending_count:2};
  delete old.template_learning;const legacyWrites=[];
  await legacy.route('**/*',route=>{
    const request=route.request();
    if(request.url()===origin+'/api/macro-learning'){
      if(request.method()==='POST')legacyWrites.push(request.postDataJSON());
      return route.fulfill({json:old});
    }
    return request.url().startsWith(origin+'/')?route.continue():route.abort();
  });
  await legacy.goto(origin);await legacy.waitForFunction(()=>window.macroLearningReview&&notesChat.ready);
  await legacy.locator('#macro-learning-open').click();
  const legacyPanel=legacy.locator('#macro-learning-panel');
  await legacyPanel.locator('.macro-learning-card').first().waitFor();
  assert.equal(await legacyPanel.locator('#macro-learning-combine').isVisible(),false);
  assert.match(await legacyPanel.locator('.macro-learning-summary').textContent(),/safe service restart/);
  const legacyCard=legacyPanel.locator('.macro-learning-card').first();
  await legacyCard.getByRole('button',{name:'Review wording',exact:true}).click();
  assert.equal(await legacyCard.getByLabel('Optional short trigger',{exact:true}).isVisible(),false);
  await legacyCard.getByRole('button',{name:'Approve and enable',exact:true}).click();
  await legacy.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Approved.'));
  assert.equal(legacyWrites.length,1);assert.equal('shortcut' in legacyWrites[0],false,'Older services receive the unchanged approval schema');
  await legacy.close();result='success';
  console.log(JSON.stringify({status:'PASS',checks:'complete collection/approval, live preview, shortcuts, prefix completion/undo, context retention, authorization isolation, combine preview/cancel/stale/approve, cross-view selections, legacy-service compatibility, light/dark/mobile, zero live actions',fixture_workflow_ms:Math.round(performance.now()-started),screenshots:shots}));
}catch(error){
  if(testPage&&!testPage.isClosed()){
    console.error(JSON.stringify({errors,state:await testPage.evaluate(()=>({text:document.querySelector('#query').value,focus:document.activeElement.id,
      matches:RequestMacros.matches(document.querySelector('#query').value,{route:workflowMode.value}),route:workflowMode.value,
      menu:document.querySelector('#request-macros').outerHTML,ready:notesChat.ready,needs_input:notesChat.needs_input}))}));
    await testPage.screenshot({path:`${shots}/failure.png`});
  }
  throw error;
}finally{
  await writeFile(`${shots}/verification.json`,JSON.stringify({status:result,clock:'monotonic',fixture_workflow_ms:Math.round(performance.now()-started),live_browser_access:false}));
  await browser.close();child.kill('SIGTERM');await once(child,'exit');
}
