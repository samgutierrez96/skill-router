// Synthetic interrupted workflows only; no real browser, model or connector.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const call = {id:'synthetic-session',call_id:'synthetic-call',ready:true,attention:true};
const files = new Set(['index.html','history-view.js','sidebar.js','sidebar.css','theme.js','theme.css','conversation-view.js','thread-rail.js']);
let savedRuns = [], complete;
const calls = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run') {
      calls.push(payload);
      complete = () => res.end(JSON.stringify({status:'cancelled',route:'xa-notes',
        notes_chat:call,result:'Stopped. Existing actions are not undone.',history_updated_at:Date.now()}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:savedRuns,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:call}:{tickets:[],bound_workflow_resume:true})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
try {
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const rowFor=route=>({id:'original-'+route,route,state:'cancelled',createdAt:10,updatedAt:20,
    query:'Synthetic original request',data:{status:'cancelled',route,result:'Stopped. Existing actions are not undone.',
      ...(route==='xa-notes'?{notes_chat:call,task_post_requested:true}
        :route==='xa-quick-slack'?{workflow_id:'original-escalation',workflow:{stage:'uncertain'}}
        :{task_workflow_id:'original-task',task_route:route})}});
  const open=async row=>{
    savedRuns=[row];
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(id=>requestRuns().has(id)&&workflowResumeAvailable,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
  };
  for(const route of ['xa-notes','xa-admin-account-merge','agent-verification','xa-quick-slack']) {
    const row=rowFor(route),before=calls.length;
    await open(row);
    const resume=page.getByRole('button',{name:'Resume',exact:true});
    assert.equal(await resume.isVisible(),true,route);
    assert.equal(calls.length,before,'Opening a stopped workflow never resumes it');
    await page.locator('#query').fill('Unsent separate draft');
    await page.locator('#resume-correction').fill('Use the corrected spelling before continuing.');
    const button=await resume.elementHandle();
    await resume.click();
    await page.waitForFunction(()=>runInFlight);
    await button.evaluate(el=>el.click());
    assert.equal(calls.length,before+1,'Double click resumes once');
    assert.deepEqual(calls.at(-1).workflow_resume,{request_id:row.id,updated_at:20});
    assert.equal(calls.at(-1).workflow_route,route);
    assert.equal(calls.at(-1).resume_correction,'Use the corrected spelling before continuing.');
    assert.equal(calls.at(-1).new_chat,undefined);
    assert.equal(calls.at(-1).ticket_id,undefined);
    assert.equal(await page.locator('#query').inputValue(),'Unsent separate draft');
    const group=await page.evaluate(()=>{
      const runs=[...requestRuns().values()],latest=runs.find(run=>run.state==='running');
      return {current:HistoryView.displayKey(latest,historyPreferences),original:HistoryView.displayKey(runs.find(run=>run.id.startsWith('original-')),historyPreferences)};
    });
    assert.equal(group.current,group.original,'Resumed work stays in its original sidebar conversation even while running');
    complete();await page.waitForFunction(()=>!runInFlight);
    assert.equal(await page.getByRole('button',{name:'Resume',exact:true}).isVisible(),true,
      'A newly stopped request has a current server version immediately, without refresh');
  }
  for(const command of ['proceed','resume','please continue','im sorry i stopped by mistake, proceed',"I'm sorry I stopped by mistake, proceed."]) {
    const row=rowFor('xa-notes'),before=calls.length;
    await open(row);
    await page.locator('#query').fill(command);
    await page.locator('#submit').click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    assert.deepEqual(calls.at(-1).workflow_resume,{request_id:row.id,updated_at:20});
    assert.equal(calls.at(-1).notes_chat_context,undefined,'The server reconstructs the original caller from its bound request');
    assert.equal(await page.locator('#query').inputValue(),'');
    complete();await page.waitForFunction(()=>!runInFlight);
  }
  const original=rowFor('xa-notes');
  await open(original);
  const stale=await page.getByRole('button',{name:'Resume',exact:true}).elementHandle();
  await page.locator('#new-request').click();
  const count=calls.length;
  await stale.evaluate(el=>el.click());
  assert.equal(calls.length,count,'Detached buttons cannot resume a different selected caller');
  for(const changes of [{state:'finished'},{data:{status:'error',route:'xa-notes',request_started:false}},
    {data:{status:'error',route:'xa-notes',notes_chat:call,response_kind:'maintenance'}},
    {data:{status:'error',route:'xa-notes',notes_chat:call,workflow_checkpoint:{state:'complete'}}}]) {
    await open({...original,...changes});
    assert.equal(await page.locator('#resume-controls').isVisible(),false);
  }
  await open(original);
  await page.evaluate(()=>{workflowResumeAvailable=false;});
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  assert.equal(calls.length,count,'An old running server cannot accidentally interpret Resume as a new action');
  assert.match(await page.locator('#status').textContent(),/updated local service/);
  assert.deepEqual(errors,[]);
  console.log('PASS: Resume and optional corrections retain Notes/Merge/Verification/Escalations; same conversation during work; natural accidental-stop replies, immediate stop versions, duplicate/stale/completion/maintenance/service guards; no live actions.');
} finally {complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
