// Isolated headless browser + synthetic loopback fixture. Never working Chrome.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const scheduler="Have the appraiser call directly to confirm their information. If unable, contact the buyer's agent.";
const entries=[
  {id:'scheduler',title:'Appraisal scheduler referral',section:'PART 4 — Access',aliases:['appraisal scheduler','appraisal scheduling company'],
    context:`Keep the scheduler distinct from the appraiser. Never claim scheduling or verification.\n\n> ${scheduler}\n\nSource: Synthetic source.`,wording:[scheduler]},
  {id:'appraiser',title:'Access — appraiser',section:'PART 9 — Templates',aliases:[],
    context:'Use only if this happened.\n\n```\nProperty Address:\n\nSolution Offered: Synthetic appraiser wording.\n```',wording:['Synthetic appraiser wording.']},
  {id:'showami',title:'Showami agent, seller did not show (showami, no show)',section:'PART 9 — Templates',aliases:['showami','no show'],
    context:'Seller did not show for the visit.',wording:['Synthetic seller no-show wording.']},
  ...Array.from({length:24},(_,index)=>({id:'example-'+index,title:'Synthetic example '+index,
    section:'PART 9 — Templates',aliases:[],context:'Saved example scope.\n\n> Synthetic wording.\n\nUse only when stated.',wording:['Synthetic wording.']})),
];
const data={format:1,source:{route:'xa-notes',label:'Synthetic Notes source'},entries};
const calls=[],errors=[];
let mode='verified',staticReads=0;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/call-wording.json'){staticReads++;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;}
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload,method:req.method});
    let body={status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[]};
    if(path==='/api/runtime')Object.assign(body,{zendesk_project_native:true,xa_notes_project_native:true});
    else if(path==='/api/notes-chat')body.notes_chat={id:'synthetic-session',call_id:'synthetic-call',ready:true};
    else if(path==='/api/escalation-destinations')body={source_verified:true,source_revision:'fixture',people:[],destinations:[]};
    else if(path==='/api/employee-search')body={people:[]};
    else if(path==='/api/call-wording'){
      if(mode==='conflict'){res.writeHead(409,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Synthetic source conflict.'}));return;}
      if(mode==='old'){res.writeHead(404);res.end();return;}
      if(mode==='bad')body={format:1,source:{route:'xa-notes'},entries:[{}]};
      else body=data;
    }else if(!['/api/chat-history','/api/ticket-chats'].includes(path)){
      res.writeHead(500);res.end('No workflow or external action allowed');return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedWording=text;}}}));
  await page.goto(origin);await page.waitForFunction(()=>window.callWordingReference&&notesChat.ready);
  const query=page.locator('#query'),hint=page.locator('#call-wording-hint'),panel=page.locator('#call-wording-panel');
  assert.equal(calls.filter(call=>call.path==='/api/call-wording').length,0,'No background source read until needed');
  await page.evaluate(()=>{workflowMode.value='xa-notes';syncXaTools();});
  await query.fill('');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const resting=await query.boundingBox();
  await query.fill('appraisal scheduler');await hint.waitFor({state:'visible'});
  assert.deepEqual(await query.boundingBox(),resting,'An asynchronously loaded saved-wording hint cannot move the input');
  await hint.getByRole('button').evaluate(node=>window.previousWordingButton=node);
  await query.pressSequentially(' called');
  assert.equal(await hint.getByRole('button').evaluate(node=>node===window.previousWordingButton),true,'An unchanged topic keeps the same hint button instead of flickering');
  assert.deepEqual(await query.boundingBox(),resting);
  await query.fill('unrelated question');await hint.waitFor({state:'hidden'});
  assert.deepEqual(await query.boundingBox(),resting,'Removing the reference hint cannot move the input');
  const beforeServiceHint=calls.length;
  await query.fill('seller called to share access instructions for the Showami appt. Escalate to Showami');
  await hint.waitFor({state:'hidden'});
  assert.equal(await query.inputValue(),'seller called to share access instructions for the Showami appt. Escalate to Showami');
  for(const {path,method,payload} of calls.slice(beforeServiceHint)){
    if(path==='/api/escalation-destinations'){
      assert.equal(method,'GET');assert.deepEqual(payload,{});
    }else{
      assert.equal(path,'/api/employee-search','Only autocomplete may read a typed name');
      assert.equal(method,'POST');assert.deepEqual(payload,{name:'Showami'});
    }
  }
  await query.fill('Showami agent called because the seller did not show');
  await hint.waitFor({state:'visible'});
  assert.match(await hint.textContent(),/Reference wording: Showami/);
  const original='202-555-0124\n123 Example Lane\nscheduler tried to call and schedule an appraisal appointment for an appraiser. I told them to have the appraiser call us directly.';
  await query.fill(original);await hint.waitFor({state:'visible'});
  assert.match(await hint.textContent(),/Reference wording: Appraisal scheduler referral/);
  const state=()=>page.evaluate(()=>({text:document.querySelector('#query').value,caller:notesChat.call_id,route:workflowMode.value,ticket:activeTicket,workflow:activeWorkflow}));
  const before=await state();
  await hint.getByRole('button').click();await page.locator('.call-wording-card').waitFor();
  assert.equal(await page.locator('.call-wording-card').count(),1);
  assert.match(await panel.textContent(),/If unable, contact the buyer's agent/);
  assert.match(await panel.textContent(),/Never claim scheduling or verification/);
  assert.match(await panel.textContent(),/Typing does not save or learn new phrases/);
  await panel.getByRole('button',{name:'Copy saved wording',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.copiedWording),scheduler);
  assert.deepEqual(await state(),before,'Reference/copy never inserts wording or changes destination');
  await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
  assert.deepEqual(await state(),before,'Escape never clears the unsent notes');
  assert.equal(await hint.getByRole('button').evaluate(node=>node===document.activeElement),true,'Focus returns to the relevant hint');

  for(const theme of ['light','dark'])for(const [width,height] of [[1280,900],[780,700],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.locator('#call-wording-open').click();await page.locator('.call-wording-card').first().waitFor();
    assert.equal(await page.locator('.call-wording-card').count(),20,'Browsing is bounded');
    assert.equal(await page.locator('#call-wording-list').evaluate(node=>node.scrollHeight>node.clientHeight),true,'Results scroll inside the dialog');
    const box=await panel.boundingBox();
    assert(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height,'Reference fits the viewport');
    await page.locator('#call-wording-search').fill('appraisal scheduling company');
    assert.equal(await page.locator('.call-wording-card').count(),1,'Source aliases are searchable');
    await page.locator('#call-wording-search').fill('nonesuch');assert.match(await panel.textContent(),/No saved wording matches/);
    await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
    assert.equal(await page.locator('#call-wording-open').evaluate(node=>node===document.activeElement),true);
    assert.deepEqual(await state(),before);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  // A source correction is visible on the next open, without a page reload.
  data.entries[0]={...entries[0],context:entries[0].context+'\n\nSynthetic updated scope.'};
  await page.locator('#call-wording-open').click();await page.getByText('Synthetic updated scope.',{exact:false}).waitFor();
  await page.keyboard.press('Escape');
  mode='conflict';await page.locator('#call-wording-open').click();
  await page.getByText('Saved wording could not be loaded.',{exact:false}).waitFor();
  assert.equal(await page.locator('.call-wording-card button').count(),0,'Conflicting source data cannot be copied from cache');
  assert.equal(staticReads,0,'No static fallback on provenance conflict');
  await page.keyboard.press('Escape');
  mode='bad';await page.locator('#call-wording-open').click();await page.getByText('Saved wording could not be loaded.',{exact:false}).waitFor();
  assert.equal(staticReads,0,'Invalid data is not a reason to use older data');await page.keyboard.press('Escape');
  mode='old';await page.locator('#call-wording-open').click();await page.locator('.call-wording-card').first().waitFor();
  assert.equal(staticReads,1);assert.match(await page.locator('#call-wording-status').textContent(),/Saved display snapshot/);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{activeTicket='5123456';workflowMode.value='zendesk';syncXaTools();});
  await hint.waitFor({state:'hidden'});
  await query.fill('scheduler called');assert.equal(await hint.isVisible(),false,'Ticket editing never gets a caller suggestion');
  await page.evaluate(()=>{activeTicket=null;workflowMode.value='xa-notes';notesChat.needs_input=true;syncXaTools();});
  await query.fill('appraisal scheduler');assert.equal(await hint.isVisible(),false,'Pending replies keep precedence');
  await page.evaluate(()=>{notesChat.needs_input=false;syncXaTools();});
  await query.fill('ordinary unrelated text');assert.equal(await hint.isVisible(),false);
  await query.fill('appraisal scheduler');await hint.waitFor({state:'visible'});
  await page.evaluate(()=>{
    notesChat.call_id='different-synthetic-caller';document.querySelector('#query').value='ordinary unrelated question';
    document.querySelector('#view-current-thread').hidden=true;
  });
  await hint.waitFor({state:'hidden'});
  const screenshotDirectory=await mkdtemp('/tmp/router-call-wording-');
  mode='verified';await page.setViewportSize({width:1000,height:780});
  await query.fill('appraisal scheduler');await hint.waitFor({state:'visible'});await hint.getByRole('button').click();
  await page.locator('.call-wording-card').waitFor();
  await page.screenshot({path:screenshotDirectory+'/saved-wording.png'});
  assert.equal(calls.filter(call=>call.path==='/api/run'||/correction|submit|merge/.test(call.path)).length,0);
  assert.equal(calls.filter(call=>call.path==='/api/notes-chat'&&call.payload.action!=='status').length,0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',browser_ms:Math.round(performance.now()-started),clock:'monotonic',scenario:'synthetic saved wording',screenshot:screenshotDirectory+'/saved-wording.png',checks:'long scheduler match; source scope/exact copy; preserved notes/caller; keyboard focus; bounded results; three sizes/two themes; fresh local source; fail-closed conflicts; old-runtime snapshot; pending/ticket guards; no workflow/actions'}));
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
