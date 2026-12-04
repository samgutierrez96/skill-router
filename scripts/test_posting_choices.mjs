// Saved synthetic menus and an isolated headless browser; no live app access.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const post='Post the OpsHub note using the verified ticket link';
const menu='Remaining choices:\n\n- '+post+'\n- Keep pending';
const question=menu.replace('\n\n','\n');
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Synthetic call.\n\nCustomer Concerns: Requested a callback.\n\nSolution Offered: Escalated for follow-up.\n\nFollow Up Link:\n```';
const summary='The submitted ticket is verified. OpsHub note remains unposted. No records were changed.\n\n'+menu;
for(const heading of ['Remaining choices:','**Available options:**','Your choices:','Next options:','Options:']) {
  const offered=heading+'\n\n- '+post+'\n- Keep pending';
  assert.equal(History.inputQuestion(offered),offered.replace('\n\n','\n'));
}
for(const text of ['Matched profiles:\n- Alex Example\n- Jordan Example','Options:',
  'Options:\n- Keep pending\n- Keep pending','```\n'+menu+'\n```','> '+menu.replaceAll('\n','\n> ')])
  assert.equal(History.inputQuestion(text),'');
let runs=[],release;
const calls=[],errors=[],caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,attention:true};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else {res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true});
  else if(path==='/api/run'){
    calls.push(body);await new Promise(resolve=>{release=resolve;});release=null;
    Object.assign(data,{route:body.workflow_route,result:'Synthetic request received; no live action performed.',
      ...(body.workflow_id?{workflow_id:body.workflow_id,workflow:{stage:'prepared'}}
        :body.task_workflow_id?{task_workflow_id:body.task_workflow_id,task_route:'xa-admin-account-merge'}
        :{notes_chat:{...caller,needs_input:false}})});
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  for(const mode of ['notes','task','escalation'])for(const legacy of [true,false]){
    const data={status:'partial',result:legacy?summary:note+'\n\n'+summary,...(!legacy?{needs_input:true,input_question:question}:{}),
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:legacy?'uncertain':'needs_input',
          workflow_ticket:true,...(!legacy?{question}:{})}})};
    const row={id:'saved-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0123',data};
    const original=JSON.stringify(data),before=calls.length;runs=[row];
    await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id)&&requestRuns.selectedChatAvailable!==undefined,row.id);
    await page.evaluate(id=>showRequest(id),row.id);
    assert.equal(calls.length,before,'Opening the menu never continues a workflow');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[post,'Keep pending']);
    assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
    const originalResponse=page.locator('details.operator-context,.original-question-response');
    assert.equal(await originalResponse.count(),1);
    assert.equal(await originalResponse.getAttribute('open'),null);
    if(!legacy)assert.match(await page.locator('#output .copy-card pre').textContent(),/Property Address: 123 Example St/);
    const blocker=await page.locator('[data-workflow-blocker]').textContent();
    assert.match(blocker,/remains unposted/);
    assert.doesNotMatch(blocker,/Remaining choices|Keep pending|using the verified ticket link/);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),original);
    const stale=await page.getByRole('button',{name:post,exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await stale.evaluate(button=>button.click());
    assert.equal(calls.length,before,'A detached choice cannot operate another conversation');
    await page.evaluate(id=>showRequest(id),row.id);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:1000});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }
    const button=await page.getByRole('button',{name:post,exact:true}).elementHandle();
    await button.click();await page.waitForFunction(()=>runInFlight);
    await button.evaluate(button=>button.click());
    for(let attempt=0;!release&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(typeof release,'function','The fixture must receive the guarded continuation');
    assert.equal(calls.length,before+1,'The selected posting choice continues exactly once');
    assert.equal(calls.at(-1).query,post);
    assert.equal(calls.at(-1).chat_binding.request_id,row.id);
    if(mode==='notes')assert.equal(calls.at(-1).notes_chat_context.call_id,caller.call_id);
    else if(mode==='task')assert.equal(calls.at(-1).task_workflow_id,'synthetic-task');
    else assert.equal(calls.at(-1).workflow_id,'synthetic-escalation');
    release();await page.waitForFunction(()=>!runInFlight);
    await button.evaluate(button=>button.click());assert.equal(calls.length,before+1);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: declarative posting menus in Notes, retained tasks and Escalations, including legacy snapshots; one-click original-case continuation, visible non-posting status, collapsed duplicate prose and stale/duplicate guards.');
}finally{release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
