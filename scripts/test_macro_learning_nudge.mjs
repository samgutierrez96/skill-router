// Real Python collection + isolated headless page; no production app or tools.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_macro_learning_server.py'],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']});
let stderr='';child.stderr.on('data',chunk=>stderr+=chunk);
const lines=createInterface({input:child.stdout}),timeout=setTimeout(()=>child.kill('SIGTERM'),30000);
const first=await Promise.race([once(lines,'line').then(([line])=>JSON.parse(line)),once(child,'exit').then(()=>{throw Error('Synthetic server could not start: '+stderr);})]);
clearTimeout(timeout);lines.close();
const origin=`http://127.0.0.1:${first.port}`,screenshots=await mkdtemp('/tmp/router-macro-nudge-');
const browser=await chromium.launch({headless:true}),errors=[],writes=[];
let page;
const read=async()=>{const response=await fetch(origin+'/api/macro-learning');assert(response.ok);return response.json();};
const submit=async(role,route='xa-notes')=>{
  const response=await fetch(origin+'/_fixture/submit',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({route,query:role+' called to ask about the showing appointment'})});assert(response.ok);
};
try{
  page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&request.url().startsWith(origin+'/api/'))writes.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
  await page.goto(origin);await page.waitForFunction(()=>window.macroLearningReview&&notesChat.ready);
  await page.evaluate(()=>{workflowMode.value='xa-notes';syncXaTools();});
  writes.length=0;
  const input=page.locator('#query'),nudge=page.locator('#macro-learning-nudge'),panel=page.locator('#macro-learning-panel');
  const refresh=()=>page.evaluate(()=>window.macroLearningReview.load());
  const binding=()=>page.evaluate(()=>({text:query.value,start:query.selectionStart,end:query.selectionEnd,
    caller:notesChat.call_id,workflow:activeWorkflow,ticket:activeTicket,route:workflowMode.value,
    draft:composerDraftKey,selection:historySelectionVersion,version:outputVersion,notesAction,newChatPending}));
  await input.fill('Keep this unrelated unsent draft.');await input.focus();
  await input.evaluate(node=>node.setSelectionRange(5,9));
  let original=await binding();
  await submit('seller');await refresh();
  assert.equal((await read()).threshold,2);assert.equal((await read()).pending_count,0);
  assert.equal(await nudge.isVisible(),false,'One call does not trigger a proposal');
  const inputBefore=await input.boundingBox();
  await submit('seller');await refresh();
  assert.equal(await nudge.isVisible(),true);assert.match(await nudge.textContent(),/1 macro candidate is ready for your approval/);
  assert.equal(await page.locator('#macro-learning-open').getAttribute('data-pending'),'true');
  assert.equal(await panel.isVisible(),false,'The reminder never opens a dialog');
  assert.equal(await input.evaluate(node=>node===document.activeElement),true,'The reminder does not steal focus');
  assert.deepEqual(await binding(),original,'New candidates preserve text, selection and exact workflow binding');
  assert.equal((await read()).approved.length,0,'Two calls propose wording but never approve it');
  assert(!((await nudge.textContent()).includes('showing appointment')),'The reminder contains no case or pattern text');
  assert(Math.abs((await input.boundingBox()).y-inputBefore.y)<2,'The input stays stationary when the reminder arrives');
  await page.evaluate(()=>{window.nudgeAnnouncements=0;new MutationObserver(rows=>window.nudgeAnnouncements+=rows.length)
    .observe(document.querySelector('#macro-learning-nudge [role="status"]'),{childList:true,characterData:true,subtree:true});});
  await refresh();await refresh();
  assert.equal(await page.evaluate(()=>window.nudgeAnnouncements),0,'Unchanged metadata does not repeat announcements');
  assert.deepEqual(await binding(),original);
  await nudge.getByRole('button',{name:'Remind me about these macros later',exact:true}).click();
  assert.equal(await input.evaluate(node=>node===document.activeElement),true,'Dismissing a reminder keeps typing focus');
  assert.equal(await nudge.isVisible(),false);await refresh();assert.equal(await nudge.isVisible(),false);
  await submit('seller');await refresh();assert.equal(await nudge.isVisible(),false,'More observations of a dismissed candidate do not nag');
  assert.equal((await read()).pending_count,1,'Later is not a rejection or approval');
  await submit('buyer','xa-quick-slack');await submit('buyer','xa-quick-slack');await refresh();
  assert.equal(await nudge.isVisible(),true,'A different pending candidate earns a new reminder');
  assert.match(await nudge.textContent(),/2 macro candidates are ready/);
  for(const theme of ['light','dark'])for(const [width,height] of [[1280,900],[780,720],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const box=await nudge.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,'Reminder fits the available width');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await nudge.getByRole('button',{name:'Review macros',exact:true}).isVisible(),true);
    if(width===390||width===1280)await page.screenshot({path:`${screenshots}/${theme}-${width}.png`});
  }
  await page.setViewportSize({width:1280,height:900});
  assert.deepEqual(writes,[],'Metadata, dismissal and reminder display never write or run a workflow');
  await input.fill('seller final');await page.locator('#request-macros').waitFor({state:'visible'});
  original=await binding();
  await nudge.getByRole('button',{name:'Review macros',exact:true}).click();await panel.waitFor({state:'visible'});
  assert.equal(await panel.locator('#macro-learning-filter').inputValue(),'pending');
  assert.equal(await panel.locator('.macro-learning-card').count(),2);
  const buyer=(await read()).patterns.find(item=>item.caller==='buyer');
  const card=panel.locator(`[data-id="${buyer.id}"]`);
  await card.getByRole('button',{name:'Review wording',exact:true}).click();
  const approving=page.waitForResponse(response=>response.url()===origin+'/api/macro-learning'&&response.request().method()==='POST');
  await card.getByRole('button',{name:'Approve and enable',exact:true}).click();
  const approvalResponse=await approving;assert(approvalResponse.ok(),await approvalResponse.text());
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Approved.'));
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#macro-learning-panel').open);
  assert.equal((await read()).approved.length,1);
  assert.equal(await nudge.isVisible(),false,'Only the previously dismissed candidate remains');
  assert.deepEqual(await binding(),original,'Explicit review and approval preserve the current draft and binding');
  assert.equal(writes.length,1);assert.equal(writes[0].path,'/api/macro-learning');assert.equal(writes[0].body.action,'approve');
  await page.route('**/api/macro-learning',route=>route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({message:'Synthetic storage unavailable.'})}));
  await refresh();assert.equal(await nudge.isVisible(),false,'An unavailable service cannot display a stale reminder');
  assert.deepEqual(await binding(),original);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',checks:'two-call Notes/Escalations proposals; visible non-modal reminder; stationary input/focus/selection/bindings; quiet repeated reads; Later/new candidate; explicit approval only; unavailable service; six theme/viewport layouts; zero workflow actions',screenshots}));
}catch(error){if(page)await page.screenshot({path:`${screenshots}/failure.png`});throw error;}
finally{await browser.close();child.kill('SIGTERM');await once(child,'exit');}
