// Synthetic layout only: independent server/browser, no customer state,
// production app, connector, model, send or post.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const body=path==='/api/runtime'?{zendesk_project_native:true,xa_notes_project_native:true}
      :path==='/api/chat-history'?{runs:[],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'&&payload.action==='status'?{notes_chat:{id:'synthetic-motion',call_id:'synthetic-caller',ready:true}}
      :path==='/api/ticket-chats'?{tickets:[]}
      :path==='/api/zendesk-review'&&payload.action==='discover'?{tickets:[],saved_tickets:[],has_more:false}
      :path==='/api/call-wording'&&req.method==='GET'?{entries:[]}:null;
    if(!body){res.writeHead(500);res.end('Only fixture status reads are allowed.');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...body}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true}),started=performance.now();
try{
  const origin=`http://127.0.0.1:${server.address().port}`;
  const context=await browser.newContext({viewport:{width:940,height:820}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await context.addInitScript(()=>{
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>interval([15000,30000].includes(delay)?()=>{}:fn,delay,...args);
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);
  const query=page.locator('#query'),menu=page.locator('#request-macros'),anchor=page.locator('.macro-anchor');
  const settle=()=>page.evaluate(async()=>{
    for(let pass=0;pass<3;pass++){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{})));
    }
  });
  const binding=()=>page.evaluate(()=>({caller:notesChat.call_id,ticket:activeTicket,workflow:activeWorkflow,
    route:workflowMode.value,version:outputVersion,draft:composerDraftKey}));
  const sample=async(action)=>page.evaluate(action=>new Promise(resolve=>{
    const input=document.querySelector('#query'),tray=document.querySelector('.macro-anchor');
    const samples=[],start=performance.now();
    if(action==='open'){input.value='appraiser called to view lis';input.dispatchEvent(new Event('input',{bubbles:true}));}
    else input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    function frame(){
      samples.push({time:performance.now()-start,tray:tray.getBoundingClientRect().height,input:input.getBoundingClientRect().y});
      if(performance.now()-start<240)requestAnimationFrame(frame);else resolve(samples);
    }
    requestAnimationFrame(frame);
  }),action);
  await query.fill('');await settle();
  assert.equal((await anchor.boundingBox()).height,0,'Idle Auto reserves no blank suggestion strip');
  const baseline=await query.boundingBox(),original=await binding(),inputNode=await query.elementHandle();
  const opening=await sample('open');await settle();
  const openHeight=(await anchor.boundingBox()).height;
  assert(opening.some(frame=>frame.tray>1&&frame.tray<openHeight-1),'Opening has intermediate layout frames, not an instant jump');
  for(const frame of opening)assert(Math.abs(frame.input-baseline.y)<=1,'Opening stays above the stationary field');
  const content=await page.locator('#request-macro-list').evaluate(list=>({
    height:list.clientHeight,card:list.firstElementChild.getBoundingClientRect().height,count:list.children.length
  }));
  assert.equal(content.count,1);
  assert(content.height<=content.card+6,'A single suggestion has no tall empty list below it');
  const closing=await sample('close');await settle();
  assert(closing.some(frame=>frame.tray>1&&frame.tray<openHeight-1),'Closing also interpolates');
  assert.equal((await anchor.boundingBox()).height,0);
  for(const frame of closing)assert(Math.abs(frame.input-baseline.y)<=1,'Closing never shifts the field');
  await query.fill('appraiser called to view lis');await settle();
  const callsBefore=calls.length;
  await menu.getByRole('option').click();await settle();
  assert.equal(await query.inputValue(),'appraiser called to view lis\nappraiser requested property access');
  assert.equal(await menu.isVisible(),false);
  assert.equal(await query.evaluate(node=>node===document.activeElement),true);
  assert.equal((await anchor.boundingBox()).height,24,'Insertion leaves only its compact feedback row');
  assert(Math.abs((await query.boundingBox()).y+(await query.boundingBox()).height-baseline.y-baseline.height)<=1,
    'A compact field grows upward only for the inserted second line; its bottom stays anchored');
  await query.press('ControlOrMeta+z');await settle();
  assert.equal(await query.inputValue(),'appraiser called to view lis');
  assert.deepEqual(await binding(),original,'Presentation never changes the retained caller or request');
  assert.equal(calls.length,callsBefore,'Suggestions, click acceptance and undo make no API requests');
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,820],[940,820],[760,660],[640,500],[390,640],[730,360]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await query.fill('');await settle();const before=await query.boundingBox();
    await query.fill('/');await settle();
    assert.equal(await menu.getByRole('option').count(),5);
    assert(await page.locator('#request-macro-list').evaluate(list=>list.scrollHeight>list.clientHeight),'Many options remain scrollable');
    await query.press('ArrowUp');
    assert(await page.locator('#request-macro-list').evaluate(list=>list.scrollTop>0),'Keyboard navigation still scrolls the reader');
    assert(Math.abs((await query.boundingBox()).y-before.y)<=1);
    assert.equal(await query.evaluate((node,original)=>node===original,inputNode),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert((await query.boundingBox()).y>=0,'The input remains reachable in short windows');
    if(theme==='dark'&&width===940){
      await query.fill('appraiser called to view lis');await settle();
      const preview=await artifactPath('compact-suggestion-dark.png');await page.screenshot({path:preview});console.log('Synthetic preview: '+preview);
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await query.fill('');await settle();
  assert.equal(await anchor.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','Reduced motion disables transitions');
  await query.fill('appraiser called to view lis');await settle();await query.press('Tab');await settle();
  assert.match(await query.inputValue(),/\nappraiser requested property access$/);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setViewportSize({width:940,height:820});
  // A stale choice is still rejected during presentation changes.
  await query.fill('appraiser called to view lis');await settle();
  await page.evaluate(()=>{notesChat.call_id='different-synthetic-caller';});
  await query.press('Tab');assert.equal(await query.inputValue(),'appraiser called to view lis');
  assert.deepEqual(errors,[]);
  assert(calls.every(call=>['/api/runtime','/api/chat-history','/api/ticket-chats','/api/notes-chat','/api/zendesk-review','/api/call-wording'].includes(call.path)));
  assert(calls.filter(call=>call.path==='/api/notes-chat').every(call=>call.payload.action==='status'));
  console.log(`PASS: content-fit suggestions, intermediate opening/closing frames, stationary input, click/Tab/undo, no empty strip, bounded scrolling, keyboard navigation, stale-caller guard, reduced motion and twelve theme/viewport combinations; synthetic only (${Math.round(performance.now()-started)} ms).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
