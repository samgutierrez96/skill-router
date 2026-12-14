// Fresh headless browser and synthetic loopback transport only. No live app,
// working Chrome, saved runtime, customer data, model, connector or real action.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[],ticket='5123456';
let liveStatus='open';
const pair='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const macros=Array.from({length:42},(_,i)=>({id:String(i),channel:'Email',category:'Synthetic',
  name:`Example macro ${i+1}`,text:`Approved synthetic wording ${i+1}. Preserve this exactly.`,flags:[]}));
const context=id=>({subject:'Synthetic question',ticket_status:'open',incoming_id:101,
  email:{allowed:true,to:[{email:'example@example.com'}],cc:[],followers:[]},
  schema:{form_name:'Synthetic form',fields:[],conditions:[],statuses:[]}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):{};calls.push({path,body});
    let data={status:'finished',tickets:[],runs:[],preferences:{},ticket_history:[]};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,xa_notes_project_native:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/macro-library')data={available:true,generated:'2026-11-20',macros};
    else if(path==='/api/zendesk-submit'){
      assert.ok(['options','receipts','note_receipts'].includes(body.action),'Only read-only ticket checks are permitted');
      Object.assign(data,{ticket_id:body.ticket_id,context:context(body.ticket_id),values:{},system_values:{status:'open'},actions:[{ticket_id:body.ticket_id,state:'confirmed',mode:'email_reply',
        selection:{body:'Synthetic customer reply.'},context:{incoming_id:101},plan:{}}]});
    }else if(path==='/api/zendesk-status')data.tickets=body.ticket_ids.map(ticket_id=>({ticket_id,status:liveStatus,label:liveStatus,available:true}));
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{const contents=await readFile(new URL('../'+file,import.meta.url));
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(contents);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const browserContext=await browser.newContext();
  await browserContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await browserContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.syntheticCopied=text;}}}));
  await page.goto(origin);await page.waitForFunction(()=>notesChat.ready);
  await page.evaluate(({ticket,pair})=>{
    clearForm();activeTicket=ticket;workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
    output.className='output visible';renderOutput(pair,'zendesk');
  },{ticket,pair});
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.startsWith('Ticket details loaded'));
  await page.locator('#query').fill('Keep my unsent follow-up.');
  const retained=()=>page.evaluate(()=>({ticket:activeTicket,query:document.querySelector('#query').value,
    drafts:[...document.querySelectorAll('#output .copy-card pre')].map(node=>node.textContent)}));
  const before=await retained();
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[1000,720],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const footer=await page.locator('.composer-area').boundingBox();
    assert.ok(footer.height<=(width<540?230:190),`${theme} ${width}: compact composer (${footer.height}px)`);
    assert.ok((await page.locator('.ticket-submit-dock').boundingBox()).height<100,'Ticket toolbar does not grow into a large panel');
    assert.ok(await page.locator('.conversation-body').evaluate(el=>el.clientHeight>80),'Space remains to read the draft');
    await page.locator('.ticket-dock-details > summary').click();
    assert.equal((await page.locator('.composer-area').boundingBox()).height,footer.height,'Details never resize the composer');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ticket-dock-details').evaluate(node=>node.open),false);
    await page.locator('#macro-library-open').click();await page.locator('.macro-library-card').first().waitFor();
    assert.equal(await page.locator('#macro-library-panel').evaluate(node=>node.open),true);
    assert.equal((await page.locator('.composer-area').boundingBox()).height,footer.height,'A large macro library cannot grow the composer');
    const modal=await page.locator('#macro-library-panel').boundingBox();
    assert.ok(modal.y>=0&&modal.y+modal.height<=height&&modal.x>=0&&modal.x+modal.width<=width,'Macro panel fits the viewport');
    assert.equal(await page.locator('.macro-library-list').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Macro results scroll inside their panel');
    if(process.env.COMPACT_WORKSPACE_SCREENSHOT&&width===1463)await page.screenshot({path:`${process.env.COMPACT_WORKSPACE_SCREENSHOT}-macros-${theme}.png`});
    await page.locator('.macro-library-card button').first().click();
    assert.equal(await page.evaluate(()=>window.syntheticCopied),macros[0].text,'Copies the exact approved wording');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#macro-library-panel').evaluate(node=>node.open),false);
    assert.equal(await page.locator('#macro-library-open').evaluate(node=>node===document.activeElement),true,'Focus returns to Macros');
    assert.deepEqual(await retained(),before,'Opening, copying and dismissing macros preserves ticket, drafts and unsent input');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.COMPACT_WORKSPACE_SCREENSHOT)await page.screenshot({path:`${process.env.COMPACT_WORKSPACE_SCREENSHOT}-${theme}-${width}.png`});
  }
  assert.equal(calls.filter(call=>call.path==='/api/macro-library').length,1,'Library loads once, only on demand');
  await page.evaluate(({ticket,pair})=>requestRuns.ticketHistory=[{ticket_id:ticket,turns:[
    {role:'assistant',status:'finished',incoming_id:101,text:pair}]}],{ticket,pair});
  const message={ticket_id:ticket,requester_id:42,incoming_id:101,
    latest_customer_message:{id:101,author_id:42,body:'Synthetic appointment question.'}};
  liveStatus='solved';
  await page.evaluate(async message=>{
    await ticketStatusTracker.refresh([activeTicket],true);
    TicketReview.instance.showIdentity({...message,status:'solved',draft_allowed:false,
      draft_blocker:'This ticket is no longer active. No draft was started.'});
  },message);
  assert.equal(await page.locator('#ticket-draft-status').isVisible(),false,'Completed tickets do not repeat an inactive/no-draft banner above their saved work');
  assert.equal(await page.locator('[data-next-open]').isVisible(),true);
  assert.ok((await page.locator('.ticket-submit-dock').boundingBox()).height<50,'Done and Next open ticket share one compact row, including mobile');
  if(process.env.COMPACT_WORKSPACE_SCREENSHOT)await page.screenshot({path:`${process.env.COMPACT_WORKSPACE_SCREENSHOT}-complete-mobile.png`});
  liveStatus='open';
  await page.evaluate(async message=>{
    await ticketStatusTracker.refresh([activeTicket],true);
    TicketReview.instance.showIdentity({...message,status:'open',ownership:'elsewhere',draft_allowed:false,
      draft_blocker:'Assigned elsewhere · Viewing only.'});
  },message);
  assert.equal(await page.locator('#ticket-draft-status').isVisible(),true,'Actual assignment blockers remain visible above a saved draft');
  for(const receipt of [
    {status:'saved',source_verified:true},
    {status:'already_covered',evidence_verified:true},
    {status:'blocked'}, {status:'unverified'}, {status:'pending'},
  ]){
    const diagnostic='A proposed replacement does not match one exact passage. Nothing was saved.';
    await page.evaluate(info=>renderCorrectionSave(info),{...receipt,message:diagnostic});
    assert.equal(await page.locator('#correction-receipt').isVisible(),true,'Save state remains discoverable');
    assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false);
    assert.doesNotMatch(await page.locator('#correction-receipt').innerText(),/proposed replacement/,'Technical text is not part of the default view');
    await page.locator('#correction-receipt > details > summary').click();
    assert.ok((await page.locator('#correction-receipt').innerText()).includes(diagnostic),'Diagnostics are available on demand');
  }
  assert.deepEqual(calls.filter(call=>call.path==='/api/run'||/apply-correction|preview-correction/.test(call.path)),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: compact toolbar, bounded on-demand macros, exact copy, Escape/focus, preserved unsent work, collapsed save diagnostics, five sizes/two themes; synthetic only.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
