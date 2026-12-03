// Actual page/assets in a separate headless fixture. Never attach to working
// Chrome, read live conversations, or submit an operational/model request.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];let preview;
const key='skill-router-composer-height-v2';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const data=path==='/api/runtime'?{zendesk_project_native:true,xa_notes_project_native:true}
      :path==='/api/chat-history'?{runs:[],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'&&payload.action==='status'?{notes_chat:{id:'synthetic-session',call_id:'synthetic-call',ready:true}}
      :path==='/api/ticket-chats'?{tickets:[]}
      :path==='/api/zendesk-review'&&payload.action==='discover'?{tickets:[],saved_tickets:[],has_more:false}
      :path==='/api/call-wording'&&req.method==='GET'?{entries:[]}:null;
    if(!data){res.writeHead(500);res.end('Only fixture startup/status reads are permitted.');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1463,height:820}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await context.addInitScript(()=>{
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>interval([15000,30000].includes(delay)?()=>{}:fn,delay,...args);
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const settle=()=>page.evaluate(async()=>{
    // Auto suggestions now interpolate. Coordinate-based resize gestures must
    // start after the actual transition, not at its moving intermediate handle.
    for(let pass=0;pass<3;pass++){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{})));
    }
  });
  const open=async()=>{await page.goto(origin);await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);await settle();};
  const query=page.locator('#query'),menu=page.locator('#request-macros'),handle=page.locator('#composer-resizer');
  const state=()=>page.evaluate(()=>({route:workflowMode.value,caller:notesChat.call_id,workflow:activeWorkflow,
    draft:composerDraftKey,ticket:activeTicket,version:outputVersion,selection:historySelectionVersion}));
  const bounds=()=>page.evaluate(()=>{
    const box=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom};};
    return {reader:box('.conversation-body'),footer:box('.composer-area'),input:box('#query'),tray:box('.macro-anchor'),form:box('#search-form'),
      min:Number(document.querySelector('#composer-resizer').getAttribute('aria-valuemin')),
      max:Number(document.querySelector('#composer-resizer').getAttribute('aria-valuemax')),width:innerWidth,height:innerHeight};
  });
  const drag=async(delta,finish=true)=>{
    const box=await handle.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2-delta,{steps:5});
    if(finish)await page.mouse.up();await settle();
  };
  await open();
  const original=await state();
  assert.equal(await page.locator('#composer-layout-toggle').count(),0,'No Lower/Expand mode remains');
  assert.equal(await handle.getAttribute('aria-orientation'),'horizontal');
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'auto');
  assert.equal((await bounds()).tray.height,0,'Auto does not reserve an empty macro strip');
  const idle=await query.boundingBox();
  await query.fill('/iwt-reschedule');await menu.waitFor({state:'visible'});await settle();
  const matched=await bounds();
  assert(matched.tray.y+matched.tray.height<=matched.form.y+1,'Macros are above the input, in layout rather than overlaying the conversation');
  assert.equal((await query.boundingBox()).y,idle.y,'Opening suggestions cannot move the field');
  const draft=await query.inputValue();
  await drag(75);
  const larger=await bounds();
  assert(larger.footer.height>matched.footer.height+30,'Dragging up enlarges the panel');
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'manual');
  assert.equal(await menu.isVisible(),true,'Dragging keeps macros visible and input focused');
  assert.equal(await query.evaluate(el=>el===document.activeElement),true);
  assert.equal(await query.inputValue(),draft);
  assert.deepEqual(await state(),original,'Sizing never changes workflow/caller/draft bindings');
  await drag(-65);
  assert((await bounds()).footer.height<larger.footer.height-25,'Dragging down gives space back to the reader');
  assert.equal(await menu.isVisible(),true);
  await drag(-1500);
  const smallest=await bounds();
  assert(Math.abs(smallest.footer.height-smallest.min)<=2,'Lower bound leaves a usable field and scrollable suggestion');
  assert.equal(await menu.isVisible(),true,'Smallest size does not disable macros');
  assert(await page.locator('#request-macro-list').evaluate(el=>el.clientHeight>=64));
  await query.press('Tab');
  assert.notEqual(await query.inputValue(),draft,'A visible macro remains insertable at minimum size');
  await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),draft);
  await query.fill('/');await menu.waitFor({state:'visible'});await drag(1500);
  const biggest=await bounds();
  assert(biggest.footer.height<=biggest.max+2);
  assert(biggest.reader.height>=100,'Maximum size preserves conversation space');
  const remembered=await page.evaluate(key=>localStorage.getItem(key),key);
  await drag(-55,false);
  await handle.dispatchEvent('pointercancel',{pointerId:1,isPrimary:true});await page.mouse.up();await settle();
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),remembered,'Cancelled drag never saves a partial preference');
  assert(Math.abs((await bounds()).footer.height-biggest.footer.height)<=2,'Cancelled drag restores the chosen height');
  await handle.focus();await handle.press('Home');await settle();
  const keyboardMin=await bounds();
  assert(Math.abs(keyboardMin.footer.height-keyboardMin.min)<=2,JSON.stringify(keyboardMin));
  await handle.press('Shift+ArrowUp');await settle();
  assert((await bounds()).footer.height>=keyboardMin.footer.height+35,'Keyboard resizing supports larger steps');
  await handle.press('ArrowDown');await settle();
  assert((await bounds()).footer.height<keyboardMin.footer.height+35);
  const saved=await page.evaluate(key=>localStorage.getItem(key),key);
  await page.reload();await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'manual');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),saved,'Preference survives reload');
  assert.equal(await query.inputValue(),'/','Unsent text survives reload');
  const sameNode=await query.elementHandle();
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,820],[760,660],[900,720],[640,500],[390,640],[730,360]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await settle();
    await query.click();await menu.waitFor({state:'visible'});await settle();
    const fit=await bounds();
    assert(fit.input.y>=0&&fit.input.bottom<=height+1,theme+' '+width+'x'+height+': field is reachable');
    assert(Math.abs(fit.footer.bottom-height)<3,theme+' '+width+'x'+height+': panel stays at the bottom '+JSON.stringify(fit));
    assert(fit.reader.height>=40,theme+' '+width+'x'+height+': conversation retains room');
    assert(fit.tray.height>80&&fit.tray.y>=0,'Small and short windows retain usable suggestions');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),saved,'Viewport clamping does not overwrite the preferred height');
    assert.equal(await query.evaluate((el,original)=>el===original,sameNode),true,'Resizing never replaces the field');
    if(width===760&&theme==='dark'){preview=await artifactPath('resizable-composer-dark.png');await page.screenshot({path:preview});}
  }
  await page.setViewportSize({width:1463,height:820});
  await page.getByRole('button',{name:'Reset input size',exact:true}).click();await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'auto');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
  await query.fill('Unrelated synthetic draft');await settle();
  assert.equal((await bounds()).tray.height,0,'Reset removes unused suggestion space');
  await handle.focus();await handle.press('ArrowUp');await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'manual');
  await handle.dblclick();await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'auto','Double-click restores Auto');
  await page.evaluate(()=>{workflowMode.value='agent-verification';syncXaTools();});
  await query.fill('Synthetic unsent verification');await settle();
  const writing=await bounds();
  await drag(85,false);
  assert((await bounds()).input.height>writing.input.height+50,'Without a macro tray, dragging enlarges the writing field');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'auto');
  assert.equal((await bounds()).input.height,writing.input.height,'Cancelled writing resize cannot inflate the Auto text height');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null,'Blur cancels rather than saving a partial drag');
  await page.evaluate(()=>{workflowMode.value='xa-quick-slack';activeWorkflow='synthetic-retained';workflowForm.hidden=true;syncXaTools();});
  await query.fill('/');await menu.waitFor({state:'visible'});await drag(-1500);
  assert.equal(await menu.isVisible(),true,'Same behavior covers retained Escalations');
  await page.evaluate(()=>{notesChat.needs_input=true;workflowMode.value='xa-notes';activeWorkflow=null;newChatPending=false;renderNotesChat();});
  await query.fill('/');await settle();
  assert.equal(await menu.isVisible(),false,'A pending caller reply still takes precedence over new-call macros');
  await page.evaluate(key=>{localStorage.setItem('skill-router-composer-layout-v1','compact');localStorage.setItem(key,'not-a-height');},key);
  await page.reload();await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);await settle();
  assert.equal(await page.locator('.workspace').getAttribute('data-composer-sizing'),'auto');
  assert.equal(await page.evaluate(()=>localStorage.getItem('skill-router-composer-layout-v1')),null,'Legacy compact preference is retired');
  await query.fill('/');await menu.waitFor({state:'visible'});
  assert.deepEqual(errors,[]);
  assert(calls.every(call=>['/api/runtime','/api/chat-history','/api/ticket-chats','/api/notes-chat','/api/zendesk-review','/api/call-wording'].includes(call.path)));
  assert(calls.filter(call=>call.path==='/api/notes-chat').every(call=>call.payload.action==='status'));
  assert(calls.filter(call=>call.path==='/api/zendesk-review').every(call=>call.payload.action==='discover'));
  console.log('PASS: draggable bottom divider; macros above input at minimum/maximum sizes; Tab/undo; no empty Auto strip; stationary field; pointer cancellation; keyboard/reset; reload/migration; viewport clamping; two themes/six sizes; retained workflows and pending-reply guards; zero operational/model calls.');
  console.log('Synthetic preview: '+preview);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
