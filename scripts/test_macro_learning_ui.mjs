// Actual Python learning backend + real page in a fresh headless browser.
// The child installs safe_checks before server imports and uses temp state.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_macro_learning_server.py'],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']});
let stderr='';child.stderr.on('data',chunk=>stderr+=chunk);
const lines=createInterface({input:child.stdout});
const timeout=setTimeout(()=>child.kill('SIGTERM'),30000);
const first=await Promise.race([once(lines,'line').then(([line])=>JSON.parse(line)),once(child,'exit').then(()=>{throw Error('Synthetic server could not start: '+stderr);})]);
clearTimeout(timeout);lines.close();
const origin=`http://127.0.0.1:${first.port}`,screenshots=await mkdtemp('/tmp/router-learning-review-');
const browser=await chromium.launch({headless:true});
const phrase='agent called to ask about the showing appointment';
const calls=[],errors=[];
let fixturePage=null;
const serverRead=async()=>{const response=await fetch(origin+'/api/macro-learning');assert(response.ok);return response.json();};
const serverWrite=async payload=>{
  const response=await fetch(origin+'/api/macro-learning',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const body=await response.json();assert(response.ok,JSON.stringify(body));return body;
};
try{
  const page=fixturePage=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.url().startsWith(origin+'/api/'))calls.push({path:new URL(request.url()).pathname,method:request.method(),body:request.postData()?JSON.parse(request.postData()):null});});
  await page.goto(origin);await page.waitForFunction(()=>window.macroLearningReview&&notesChat.ready);
  await page.evaluate(()=>{workflowMode.value='xa-notes';syncXaTools();});
  const input=page.locator('#query'),opener=page.locator('#macro-learning-open'),panel=page.locator('#macro-learning-panel');
  await input.fill('Keep this unsent synthetic draft.');
  const before=()=>page.evaluate(()=>({text:document.querySelector('#query').value,caller:notesChat.call_id,workflow:activeWorkflow,ticket:activeTicket,route:workflowMode.value,draft:composerDraftKey,selection:historySelectionVersion,version:outputVersion,notesAction,newChatPending}));
  const original=await before();
  await opener.click();await panel.waitFor({state:'visible'});
  assert.equal((await serverRead()).patterns.length,0,'Opening does not scan saved work');
  await panel.getByRole('button',{name:'Review saved work',exact:true}).click();
  await panel.locator('.macro-learning-card').waitFor();
  assert.equal((await serverRead()).pending_count,1);
  assert.equal((await serverRead()).approved.length,0,'Repetition does not activate a macro');
  assert(!((await panel.textContent()).includes('202-555')));assert(!((await panel.textContent()).includes('Example Lane')));
  await panel.getByRole('button',{name:'Review wording',exact:true}).click();
  await panel.getByLabel('Macro name',{exact:true}).fill('Showing Appointment Question');
  await panel.getByLabel('Reusable wording to insert',{exact:true}).fill('Agent asked about the showing appointment.');
  await panel.getByRole('button',{name:'Approve and enable',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Approved.'));
  assert.equal((await serverRead()).approved.length,1);
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  assert.deepEqual(await before(),original,'Review/approve do not replace caller/workflow/draft');
  await input.fill(phrase);await page.locator('#request-macros').waitFor({state:'visible'});
  const option=page.locator('#request-macros').getByRole('option').first();
  assert.match(await option.textContent(),/approved by you/);
  const state=await before();await input.press('Tab');
  assert.equal(await input.inputValue(),'Agent asked about the showing appointment.','An approved trigger is replaced with its selected wording, without a duplicate line');
  assert.match(await page.locator('#request-macro-status').textContent(),/completed in place/);
  assert.equal((await before()).caller,state.caller);assert.equal((await before()).workflow,state.workflow);
  assert.deepEqual({...await before(),text:state.text},state,'Insertion does not change the exact draft/view binding');
  await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),phrase);
  await page.waitForFunction(async()=>{
    const response=await fetch('/api/macro-learning');
    return (await response.json()).approved[0]?.accepted===1;
  });
  // Force a current read after asynchronous insertion feedback, without a
  // workflow request or a sleep. The server remains our own isolated child.
  await page.evaluate(()=>window.macroLearningReview.load());
  assert.equal((await serverRead()).approved[0].accepted,1);
  // If the original caller/view changes, stale macro undo must not fall through
  // to the native textarea history and restore text from another draft.
  await input.fill(phrase);await input.press('Tab');
  const retained=await input.inputValue();
  await page.evaluate(()=>{notesChat.call_id='different-synthetic-caller';});
  await input.press('ControlOrMeta+z');
  assert.equal(await input.inputValue(),retained,'Stale undo cannot pull earlier text into a different caller');
  await page.evaluate(()=>{notesChat.call_id='synthetic-visible-caller';});
  await page.evaluate(()=>{notesChat.needs_input=true;syncXaTools();});await input.fill(phrase);
  assert.equal(await page.locator('#request-macros').isVisible(),false,'Pending reply controls take precedence');
  await page.evaluate(()=>{notesChat.needs_input=false;syncXaTools();});

  // A new submitted call is learned by the real finish hook, not by typing.
  for(let i=0;i<3;i++){
    const response=await fetch(origin+'/_fixture/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({route:'xa-quick-slack',query:'seller called about the existing showing appointment'})});assert(response.ok);
  }
  await opener.click();await panel.locator('.macro-learning-card').waitFor();
  assert((await serverRead()).patterns.some(p=>p.caller==='seller'&&p.state==='pending'));
  await panel.locator('#macro-learning-filter').selectOption('approved');
  for(const theme of ['light','dark'])for(const [width,height] of [[1280,900],[780,720],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const box=await panel.boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,'Review stays within the window');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(width===390||width===1280)await page.screenshot({path:`${screenshots}/${theme}-${width}.png`});
  }
  const item=(await serverRead()).approved[0];
  await panel.getByRole('button',{name:'Disable',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Disabled.'));
  assert.equal((await serverRead()).approved.length,0);
  await panel.getByRole('button',{name:'Close macro review',exact:true}).click();
  await input.fill(phrase);assert(!((await page.locator('#request-macros').textContent()).includes('approved by you')));
  // An old approval cannot write after disable; the server binds its version.
  const stale=await fetch(origin+'/api/macro-learning',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'reject',id:item.id,expected_version:item.version})});assert.equal(stale.status,409);
  await opener.click();await panel.locator('#macro-learning-enabled').uncheck();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Collection paused.'));
  assert.equal((await serverRead()).enabled,false);
  await panel.locator('.macro-learning-privacy > summary').click();
  await panel.getByLabel('Confirm deletion of learning data').fill('DELETE LEARNING DATA');
  await panel.getByRole('button',{name:'Delete learning data and pause',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#macro-learning-status').textContent.startsWith('Learning data deleted'));
  assert.deepEqual((await serverRead()).patterns,[]);
  const prior=await input.inputValue();await page.keyboard.press('Escape');assert.equal(await input.inputValue(),prior,'Escape closes review, not the draft');
  assert.equal(await opener.evaluate(node=>node===document.activeElement),true);
  assert.deepEqual(errors,[]);
  assert.equal(calls.filter(call=>call.path==='/api/run'||/zendesk-submit|apply-correction|escalation-workflows/.test(call.path)).length,0,'No customer/workflow actions are reachable');
  const writes=calls.filter(call=>call.method==='POST'&&call.path==='/api/macro-learning');
  assert(writes.every(call=>['review_saved','approve','feedback','disable','settings','reset'].includes(call.body.action)));
  assert.equal(writes.some(call=>call.body.query||call.body.text||call.body.call_id||call.body.ticket_id),false,'Typing never uploads a draft or identity');
  console.log(JSON.stringify({status:'PASS',checks:'real guarded Python store + page; explicit saved review; privacy; repeat threshold; approval/insertion/undo; unchanged context; new submitted-call hook; pending guards; stale version; disable/pause/reset; mobile/dark/full labels; no workflow actions',screenshots}));
}catch(error){
  console.error(JSON.stringify({errors,state:await fixturePage?.evaluate(()=>({focus:document.activeElement.id,
    open:document.querySelector('#macro-learning-panel').open,dialog:document.querySelector('#macro-learning-panel').getBoundingClientRect().toJSON(),
    enabled:document.querySelector('#macro-learning-enabled').getBoundingClientRect().toJSON(),status:document.querySelector('#macro-learning-status').textContent}))}));
  if(fixturePage)await fixturePage.screenshot({path:`${screenshots}/failure.png`});
  throw error;
}finally{await browser.close();child.kill('SIGTERM');await once(child,'exit');}
