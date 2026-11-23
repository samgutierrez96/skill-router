// Reproduce a service restart behind an already-open page. Synthetic APIs only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const single='Which email should remain primary?\n\n- primary@example.invalid — Example Caller\n- alternate@example.invalid — Example Caller';
const grouped='Does the alternate profile belong to this caller?\n\n- Same person\n- Separate person\n- Unsure\n\nWhich email should be kept?\n\n- primary@example.invalid\n- alternate@example.invalid';
const records=[single,grouped].map((question,index)=>({id:'saved-'+index,state:'finished',route:'xa-notes',
  query:'Synthetic original caller '+index,createdAt:10+index,updatedAt:20+index,
  data:{status:'partial',route:'xa-notes',needs_input:true,input_question:question,result:question,
    task_post_requested:true,notes_chat:{id:'session-'+index,call_id:'call-'+index,ready:true,needs_input:true}}}));
let supported=false,delay=false,held=[],finish;
const calls=[],local=[],errors=[];
const waitCalls=async count=>{
  const deadline=Date.now()+3000;
  while(calls.length<count&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(calls.length,count);
};
const assets=new Set(['index.html','history-view.js','conversation-view.js','thread-rail.js','sidebar.js','sidebar.css','theme.js','theme.css',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','ticket-inbox-sync.js','automatic-corrections.js']);
const runtime=()=>({integration:'codex-project-runtime-v1',selected_chat_continuity:supported,local_chat_completion:supported,zendesk_project_native:true});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};res.setHeader('Content-Type','application/json');
    if(path==='/api/runtime'){
      if(delay){held.push(()=>res.end(JSON.stringify(runtime())));return;}
      res.end(JSON.stringify(runtime()));return;
    }
    if(path==='/api/run'){
      calls.push(payload);finish=()=>res.end(JSON.stringify({status:'finished',route:'xa-notes',
        result:'Synthetic continuation completed. No live records changed.',notes_chat:{id:'session-0',call_id:'call-0',ready:true}}));return;
    }
    if(path==='/api/chat-history'&&payload.action==='complete_chat')local.push(payload);
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:records,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}}:{tickets:[]})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1463,height:697}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{const interval=window.setInterval.bind(window);window.setInterval=(fn,ms,...args)=>interval(fn,ms===15000?600000:ms,...args);});
  const open=async index=>{
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>requestRuns().has('saved-1')&&requestRuns.selectedChatAvailable!==undefined);
    await page.evaluate(index=>showRequest('saved-'+index),index);
  };
  await open(0);const first=page.getByRole('button',{name:'primary@example.invalid — Example Caller',exact:true});
  supported=true;
  await first.click();
  await page.waitForFunction(()=>runInFlight,{},{timeout:3000});
  await waitCalls(1);
  assert.equal(calls.length,1,'A current explicit click rechecks a stale false flag without reloading');
  assert.deepEqual(calls[0].notes_chat_context,{id:'session-0',call_id:'call-0',action:'follow_up'});
  finish();await page.waitForFunction(()=>!runInFlight);
  supported=false;await open(1);
  const email=page.getByRole('button',{name:'primary@example.invalid',exact:true});
  await email.click();assert.equal(await email.getAttribute('aria-pressed'),'true');
  await email.click();assert.equal(await email.getAttribute('aria-pressed'),'false','Click selected choice again to clear it');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'');
  assert.equal(calls.length,1,'Deselect never starts a request');
  await email.click();await page.getByRole('button',{name:'Separate person',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status')?.textContent.includes('not started'));
  assert.doesNotMatch(await page.locator('#workflow-selection-status').textContent(),/Continuing/,'Refusal cannot claim continuing');
  const notice=page.locator('#workflow-reply-status');
  assert.equal(await notice.isVisible(),true);
  const box=await notice.boundingBox(),panel=await page.locator('#workflow-panel').boundingBox();
  assert.ok(box.y>=panel.y&&box.y+box.height<=panel.y+panel.height,'Blocker is outside scrolling question content');
  for(const [width,height] of [[1463,697],[390,844]]){
    await page.setViewportSize({width,height});
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.waitForFunction(theme=>getComputedStyle([...document.querySelectorAll('.reply-decision button')]
        .find(button=>button.textContent==='Unsure')).backgroundColor===(theme==='dark'?'rgb(40, 39, 38)':'rgb(250, 248, 247)'),theme);
      const bounds=await notice.boundingBox();
      assert.ok(bounds.y>=0&&bounds.y+bounds.height<=height,'Action blocker remains visible without scrolling');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.REPLY_RUNTIME_SCREENSHOT&&width===1463)await page.screenshot({path:process.env.REPLY_RUNTIME_SCREENSHOT.replace('.png','-'+theme+'.png')});
    }
  }
  await page.setViewportSize({width:1463,height:697});
  await email.click();assert.equal(await email.getAttribute('aria-pressed'),'false');
  assert.equal(await page.getByRole('button',{name:'Separate person',exact:true}).getAttribute('aria-pressed'),'true','Deselecting email never changes identity');
  await page.waitForFunction(()=>getComputedStyle([...document.querySelectorAll('#workflow-buttons button')]
    .find(button=>button.textContent==='primary@example.invalid')).backgroundColor!=='rgb(0, 64, 230)');
  supported=true;delay=true;
  await email.click();await page.waitForFunction(()=>document.querySelector('#workflow-reply-status')?.textContent.includes('Checking'));
  await email.click();
  delay=false;held.splice(0).forEach(release=>release());
  await page.waitForFunction(()=>requestRuns.selectedChatAvailable===true);
  assert.equal(calls.length,1,'Clearing during read-only recheck revokes that attempt');
  await email.click();await page.waitForFunction(()=>runInFlight);
  await waitCalls(2);
  assert.equal(calls.length,2);
  assert.equal(calls.at(-1).chat_binding.request_id,'saved-1');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'session-1',call_id:'call-1',action:'follow_up'});
  assert.equal(calls.at(-1).query,'Regarding “Does the alternate profile belong to this caller?”: Separate person\nRegarding “Which email should be kept?”: primary@example.invalid');
  finish();await page.waitForFunction(()=>!runInFlight);
  // Passive connection refresh repairs capability metadata but never retries answers.
  supported=false;await open(0);const before=calls.length;
  supported=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>requestRuns.selectedChatAvailable===true);
  assert.equal(calls.length,before,'A capability refresh never replays a merge/post');
  // A delayed probe must not transfer the previous chat's click to a new chat.
  await page.evaluate(()=>{requestRuns.selectedChatAvailable=false;});delay=true;
  await first.click();await page.waitForFunction(()=>document.querySelector('#workflow-reply-status')?.textContent.includes('Checking'));
  await page.evaluate(()=>showRequest('saved-1'));
  delay=false;held.splice(0).forEach(release=>release());
  await page.waitForFunction(()=>requestRuns.selectedChatAvailable===true);
  assert.equal(calls.length,before,'Changing chats during a probe invalidates the originating click');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'');
  // Single choices can also be cleared while blocked, without an action.
  supported=false;await open(0);
  const singleBefore=calls.length;
  await first.click();
  await page.waitForFunction(()=>document.querySelector('#workflow-reply-status').textContent.includes('not started'));
  assert.equal(await first.getAttribute('aria-pressed'),'true');
  await first.click();
  assert.equal(await first.getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'');
  assert.equal(calls.length,singleBefore);
  supported=true;
  // Local Done has the same explicit-click refresh path, without /api/run.
  await page.evaluate(()=>{requestRuns.selectedChatAvailable=false;});
  await page.getByLabel('Conversation options',{exact:true}).click();
  await page.getByRole('button',{name:'Done—no further action',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Marked done locally'));
  assert.equal(local.length,1);assert.equal(local[0].chat_binding.request_id,'saved-0');
  assert.equal(calls.length,before,'Done remains a local completion, not a model/merge');
  assert.deepEqual(errors,[]);
  console.log('PASS: stale service flags recheck on explicit clicks/health refresh without reload or replay; independent choices deselect; blocked states are visible and honest; delayed probes reject cleared/stale chat attempts; Done stays local.');
}finally{delay=false;held.splice(0).forEach(release=>release());finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
