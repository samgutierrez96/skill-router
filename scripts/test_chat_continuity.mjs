// Full-page synthetic chat continuity and zero-model completion checks.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const callA={id:'session-a',call_id:'call-a',ready:true,attention:true};
const callB={id:'session-b',call_id:'call-b',ready:true,attention:true};
const original={id:'original',route:'xa-notes',query:'Synthetic original caller',state:'finished',createdAt:10,updatedAt:20,
  data:{status:'partial',route:'xa-notes',result:'Which synthetic detail?',needs_input:true,input_question:'Which synthetic detail?',notes_chat:callA}};
let runs=[structuredClone(original),{id:'unrelated',route:'xa-notes',query:'Unrelated caller',state:'finished',createdAt:11,updatedAt:21,
  data:{status:'finished',route:'xa-notes',result:'Unrelated saved result',notes_chat:callB}}], preferences={},finish;
const work=[],local=[];
const files=new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run'){
      work.push(payload);
      const row={id:payload.request_id,route:'xa-notes',query:payload.query,createdAt:Date.now(),updatedAt:Date.now(),state:'running',
        origin_workflow_id:payload.chat_binding.original_workflow_id};runs.push(row);
      finish=status=>{row.state=status==='cancelled'?'cancelled':status==='error'?'error':'finished';row.updatedAt=Date.now();
        row.data={status,route:'xa-notes',result:'Synthetic revision with no caller handle in its response.'};
        res.end(JSON.stringify({...row.data,history_updated_at:row.updatedAt}));};return;
    }
    if(path==='/api/chat-history'&&payload.action==='complete_chat'){
      local.push(payload);const at=Date.now();
      runs.push({id:'local-done',route:'xa-notes',query:payload.message||'Done—no further action',state:'finished',createdAt:at,updatedAt:at,
        origin_workflow_id:payload.chat_binding.original_workflow_id,data:{status:'finished',route:'xa-notes',response_kind:'local_completion',result:'Marked done by you. No workflow was run.'}});
      preferences['notes:call-a']={closed:true,handled:{requests:Object.fromEntries(runs.filter(r=>r.id!=='unrelated').map(r=>[r.id,r.updatedAt]))}};
    }
    if(path==='/api/chat-history'&&payload.action==='update_display'&&payload.handled===false)delete preferences[payload.key];
    const data=path==='/api/chat-history'?{runs,preferences,ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:callB}:{tickets:[],selected_chat_continuity:true,local_chat_completion:true,bound_workflow_resume:true};
    res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('original')&&requestRuns.selectedChatAvailable===true);
  await page.evaluate(()=>showRequest('original'));
  for(const status of ['error','cancelled','finished']){
    await page.locator('#query').fill('Actually remove this note. The seller wants to ask about appliances. Draft only.');
    await page.locator('#submit').click();await page.waitForFunction(()=>runInFlight);
    assert.deepEqual(work.at(-1).notes_chat_context,{id:'session-a',call_id:'call-a',action:'follow_up'});
    assert.equal(work.at(-1).chat_binding.original_workflow_id,'notes:call-a');
    assert.equal(await page.locator('.conversation-row').count(),2,'No transient split during processing');
    finish(status);await page.waitForFunction(()=>!runInFlight);
    assert.equal(await page.locator('.conversation-row').count(),2,'Errors, stops and completed drafts keep the same row');
  }
  const beforeNewCaller=work.length;
  const differentCaller='+1 202-555-0199 seller called about another appointment. Draft only.';
  await page.locator('#query').fill(differentCaller);
  await page.locator('#submit').click();
  assert.equal(work.length,beforeNewCaller,'Genuine new callers cannot reuse the selected saved call');
  assert.equal(await page.locator('#query').inputValue(),differentCaller,'Blocked new-caller text stays untouched');
  assert.match(await page.locator('#status').innerText(),/New chat or Next caller/);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('original'));
  const row=page.locator('.conversation-row[data-conversation-key="notes:call-a"]');
  await row.locator('.conversation-open').click();
  assert.equal(await page.locator('#chat-options #chat-done').count(),1,'Last-resort Done lives only in the side menu');
  assert.equal(await page.locator('.conversation-body #chat-disposition').count(),0,'No completion shortcut above the note');
  assert.equal(await page.locator('#chat-done').isVisible(),false,'Last-resort action is not a main-area button');
  assert.equal(await page.locator('.conversation-row').count(),2,'One row survives persisted reload');
  const count=work.length;
  await page.locator('#query').fill("Hey, we're done. This is already posted. No need to proceed.");
  await page.locator('#submit').click();
  await page.waitForFunction(()=>historyPreferences['notes:call-a']?.closed===true);
  assert.equal(work.length,count,'Completion text must not reach /api/run');
  assert.equal(local.length,1);
  assert.equal(local[0].chat_binding.original_workflow_id,'notes:call-a');
  await page.getByLabel('Conversation options',{exact:true}).click();
  await page.getByRole('button',{name:'Reopen chat',exact:true}).waitFor({state:'visible'});
  assert.match(await page.locator('#chat-done-help').textContent(),/Last resort.*clear Needs attention locally/);
  assert.equal(await row.getAttribute('data-activity'),'');
  assert.equal(await page.locator('#workflow-panel').isVisible(),false);
  assert.equal(await page.locator('#request-recovery').isVisible(),false);
  assert.deepEqual(runs[0],original,'Original saved response and receipt fields stay untouched');
  await page.getByLabel('Conversation options',{exact:true}).click();
  await page.locator('#query').fill('Post it');
  await page.locator('#submit').click();
  assert.equal(work.length,count,'A closed chat needs explicit Reopen, not implicit inherited action authority');
  await page.getByLabel('Conversation options',{exact:true}).click();
  await page.getByRole('button',{name:'Reopen chat',exact:true}).click();
  assert.equal(await page.locator('#chat-options').getAttribute('open'),null,'Local action closes the menu');
  await page.getByLabel('Conversation options',{exact:true}).click();
  await page.getByRole('button',{name:'Done—no further action',exact:true}).waitFor({state:'visible'});
  assert.equal(work.length,count,'Reopen itself performs no workflow action');
  await page.getByRole('button',{name:'Done—no further action',exact:true}).click();
  await page.waitForFunction(()=>historyPreferences['notes:call-a']?.closed===true);
  assert.equal(work.length,count,'Done button is also zero-model');
  assert.equal(await page.locator('#chat-done').isVisible(),false);
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.getByLabel('Conversation options',{exact:true}).click();
      await page.locator('#chat-done').scrollIntoViewIfNeeded();
      const bounds=await page.locator('#chat-done').boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width,'Side-menu action stays on screen');
      if(process.env.DONE_MENU_SCREENSHOT)await page.screenshot({path:process.env.DONE_MENU_SCREENSHOT.replace('.png',`-${width}-${theme}.png`)});
      await page.getByLabel('Conversation options',{exact:true}).click();
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: one selected caller/thread through errors, stops, drafts and reload; no active-caller fallback; completion text/Done/Reopen are local, preserve original data and never run a model.');
}finally{finish?.('cancelled');await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
