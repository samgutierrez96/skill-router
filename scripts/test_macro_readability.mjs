// Isolated, synthetic layout fixture. Never attach to live Chrome, read saved
// customer work, or send a workflow request. Exercise the actual shared menu.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const files=new Set(['index.html','call-recognition.js','request-macros.js','request-macros.css','call-wording.css','macro-library.css','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let body={status:'finished'};
    if(path==='/api/runtime')Object.assign(body,{zendesk_project_native:true,xa_notes_project_native:true});
    else if(path==='/api/chat-history')Object.assign(body,{runs:[],preferences:{},ticket_history:[]});
    else if(path==='/api/ticket-chats')body.tickets=[];
    else if(path==='/api/notes-chat')body.notes_chat={id:'synthetic-session',call_id:'synthetic-call',ready:true};
    else {res.writeHead(500);res.end('No workflow, model or action allowed');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
const screenshots=await mkdtemp('/tmp/router-readable-macros-');
try{
  const page=await browser.newPage();
  await page.addInitScript(()=>{
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>interval([15000,30000].includes(delay)?()=>{}:fn,delay,...args);
  });
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);
  await page.evaluate(()=>{workflowMode.value='xa-quick-slack';activeWorkflow='synthetic-retained';workflowForm.hidden=true;syncXaTools();});
  const query=page.locator('#query'),list=page.locator('#request-macro-list');
  const longest=await page.evaluate(()=>[...RequestMacros.catalog].sort((a,b)=>(b.starter.length+b.label.length)-(a.starter.length+a.label.length)).slice(0,14).map(m=>m.id));
  const checkCards=async()=>{
    const report=await page.locator('#request-macro-list').evaluate(el=>({
      width:el.clientWidth,scrollWidth:el.scrollWidth,
      cards:[...el.children].map(button=>{
        const card=button.getBoundingClientRect();
        return {id:button.id,width:card.width,height:card.height,client:button.clientHeight,scroll:button.scrollHeight,
          wording:button.querySelector('.macro-wording').textContent,title:button.title,
          parts:[...button.children].map(part=>{
            const box=part.getBoundingClientRect(),style=getComputedStyle(part),range=document.createRange();range.selectNodeContents(part);
            const text=range.getBoundingClientRect();
            return {whiteSpace:style.whiteSpace,overflowY:style.overflowY,inside:text.left>=card.left-1&&text.right<=card.right+1&&text.top>=card.top-1&&text.bottom<=card.bottom+1,
              noClip:part.scrollHeight<=part.clientHeight+1,height:box.height};
          })};
      })
    }));
    assert(report.scrollWidth<=report.width+1,'Only vertical suggestion scrolling is needed');
    for(const card of report.cards){
      assert(card.width>=report.width-5,'Each suggestion uses the available full width: '+card.id);
      assert(card.scroll<=card.client+1,'The card itself never crushes its text: '+JSON.stringify(card));
      assert.equal(card.wording,card.title,'Full insertion wording stays in the visible text, not just a tooltip');
      for(const part of card.parts){
        assert.notEqual(part.whiteSpace,'nowrap');assert.notEqual(part.overflowY,'hidden');
        assert(part.inside&&part.noClip,'All title/wording/metadata lines fit their card: '+JSON.stringify(card));
      }
    }
    return report;
  };
  for(const theme of ['light','dark'])for(const [width,height] of [[1280,900],[940,900],[780,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await query.fill('');
    await page.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));});
    const before=await query.boundingBox();
    for(const id of longest){
      await query.fill('/'+id);await list.waitFor({state:'visible'});await checkCards();
      const now=await query.boundingBox();
      for(const key of ['x','y','width','height'])assert(Math.abs(before[key]-now[key])<=1,`Long macro changed the input ${key} at ${width}/${height}`);
    }
    await query.fill('/');await checkCards();
    assert.equal(await list.getAttribute('aria-orientation'),'vertical');
    assert(await list.evaluate(el=>el.scrollHeight>el.clientHeight),'Additional cards are scrollable, not flattened');
    await query.press('ArrowUp');
    assert(await list.evaluate(el=>{
      const selected=el.querySelector('[aria-selected="true"]'),box=selected.getBoundingClientRect(),reader=el.getBoundingClientRect();
      return el.scrollTop>0&&box.top>=reader.top-1&&box.top<reader.bottom;
    }),'Keyboard selection scrolls the suggestion reader to the selected card');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const after=await query.boundingBox();assert.equal(after.y,before.y,'Keyboard navigation cannot move the input');
    await query.press('Escape');assert.equal((await query.boundingBox()).y,before.y);
    if(width===940||width===390){
      await query.fill('/appraiser-verified-scheduled');await checkCards();
      await page.screenshot({path:`${screenshots}/${theme}-${width}.png`});
    }
  }
  assert.deepEqual(errors,[]);
  assert.equal(calls.filter(c=>!['/api/runtime','/api/chat-history','/api/ticket-chats','/api/notes-chat'].includes(c.path)).length,0);
  assert.equal(calls.filter(c=>c.path==='/api/notes-chat'&&c.payload.action!=='status').length,0);
  console.log(JSON.stringify({status:'PASS',checks:'longest catalog wording and full labels/metadata; full-width nonshrinking cards; vertical keyboard scrolling; stationary input; five sizes/two themes; no workflow/action/model calls',screenshots}));
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
