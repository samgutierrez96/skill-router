// Isolated synthetic HTTP + fresh headless browser. Never uses live Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const result='Admin shows the matching duplicate, but the required merge helper could not validate its pane. No merge was submitted. Slack and the OpsHub note remain pending.';
const run={id:'synthetic-blocker',route:'xa-quick-slack',workflowId:'synthetic-flow',
  state:'finished',createdAt:10,updatedAt:20,query:'Synthetic retained escalation',
  data:{route:'xa-quick-slack',status:'finished',workflow_id:'synthetic-flow',result,
    workflow:{stage:'uncertain',message:'Project response received.'}}};
const frozen=JSON.stringify(run.data),calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,xa_notes_project_native:true,
    selected_chat_continuity:true,xa_escalation_note_status:true});
  else if(path==='/api/chat-history')Object.assign(data,{runs:[run],preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat={id:'unrelated-session',call_id:'unrelated-call',ready:true};
  else if(path==='/api/note-status')Object.assign(data,{request_id:run.id,expected_updated_at:run.updatedAt,
    read_only:true,state:'not_prepared',message:'No complete note is saved to compare.'});
  else if(path==='/api/run'){res.writeHead(500);res.end('No workflow execution allowed in this fixture');return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('synthetic-blocker'));
  await page.evaluate(()=>showRequest('synthetic-blocker'));
  await page.waitForFunction(()=>requestRuns.noteChecks?.get('synthetic-blocker')?.state==='not_prepared');
  await page.locator('#query').fill('Unsent operator follow-up');
  assert.equal(await page.locator('#workflow-heading').innerText(),'Unfinished escalation');
  assert.equal(await page.getByRole('button',{name:'Continue unfinished work',exact:true}).isVisible(),true);
  assert.match(await page.locator('#output').innerText(),/merge helper could not validate its pane/);
  assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0,
    'A known helper prerequisite failure must not masquerade as an unknown posting outcome');
  assert.equal(await page.locator('#note-status-panel').isVisible(),false,'A no-op status read is not another blocker');
  assert.equal(await page.locator('#workflow-message').isVisible(),true,'The concrete blocker remains visible');
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator follow-up');
  assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('synthetic-blocker').data)),frozen);
  assert.equal(calls.some(call=>call.path==='/api/run'),false,'Opening saved work never resumes a customer action');
  assert.deepEqual(errors,[]);
  console.log('PASS: saved helper failure shows its real blocker, hides empty-note status noise, preserves unsent input and never executes a workflow.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
