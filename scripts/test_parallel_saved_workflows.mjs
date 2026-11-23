// Concurrent saved Notes/merge UI requests. Synthetic local APIs only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const rows=Array.from({length:4},(_,index)=>({id:'saved-'+index,route:index<2?'xa-notes':'xa-admin-account-merge',
  state:'cancelled',createdAt:10+index,updatedAt:20+index,query:'Synthetic saved workflow '+index,
  data:{status:'cancelled',route:index<2?'xa-notes':'xa-admin-account-merge',result:'Synthetic interrupted workflow.',
    ...(index<2?{notes_chat:{id:'session-'+index,call_id:'call-'+index,ready:true,attention:true},task_post_requested:true}
      :{task_workflow_id:'merge-'+index,task_route:'xa-admin-account-merge'})}}));
const original=JSON.stringify(rows),calls=[],held=new Map(),errors=[];
const assets=new Set(['index.html','history-view.js','conversation-view.js','thread-rail.js','sidebar.js','sidebar.css','theme.js','theme.css',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','ticket-inbox-sync.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run'){
      calls.push(payload);held.set(payload.workflow_resume.request_id,()=>{
        const row=rows.find(row=>row.id===payload.workflow_resume.request_id);
        res.end(JSON.stringify({...row.data,status:'finished',result:'Synthetic completion for '+row.id,
          history_updated_at:Date.now()}));
      });return;
    }
    const data=path==='/api/runtime'?{integration:'codex-project-runtime-v1',selected_chat_continuity:true,
      local_chat_completion:true,bound_workflow_resume:true,parallel_notes_sessions:true,
      parallel_saved_notes_sessions:true,parallel_merge_workflows:true,zendesk_project_native:true}
      :path==='/api/chat-history'?{runs:rows,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'unrelated-current',call_id:'unrelated-call',ready:true}}:{tickets:[]};
    res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().size===4&&workflowResumeAvailable);
  for(const [index,row] of rows.entries()){
    await page.evaluate(id=>showRequest(id),row.id);
    const resume=await page.getByRole('button',{name:'Resume',exact:true}).elementHandle();
    await resume.click();await page.waitForFunction(count=>[...requestRuns().values()].filter(run=>run.state==='running').length===count,index+1);
    await resume.evaluate(button=>button.click());
    for(let count=0;calls.length<index+1&&count<100;count++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(calls.length,index+1,'Each selected saved workflow starts once while the others remain running');
    assert.deepEqual(calls.at(-1).workflow_resume,{request_id:row.id,updated_at:row.updatedAt});
    assert.equal(calls.at(-1).workflow_route,row.route);
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
  }
  await page.locator('#query').fill('Unsent text for the selected fourth workflow.');
  const selected=await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id);
  for(const row of rows.slice(0,3))held.get(row.id)();
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===1);
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].find(isCurrentRun).id),selected);
  assert.equal(await page.locator('#query').inputValue(),'Unsent text for the selected fourth workflow.');
  held.get(rows[3].id)();await page.waitForFunction(()=>!runInFlight);
  assert.equal(calls.length,4);assert.equal(JSON.stringify(rows),original,'Original saved requests and receipts are untouched');
  assert.deepEqual(errors,[]);
  console.log('PASS: two saved Notes resumes and two merge resumes start independently; duplicate clicks stay blocked; background completion preserves the selected workflow and unsent text.');
}finally{for(const finish of held.values())finish();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
