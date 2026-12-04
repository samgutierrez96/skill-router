// Isolated synthetic browser + HTTP. No production app, model or connector.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const at=Date.now(), workflow='synthetic-interrupted', calls=[], errors=[];
const note='```\nProperty Address: 123 Example St, Test City, VA 22000\n\nReason for Call: Seller called to discuss their Final Offer.\n\nCustomer Concerns: Wants to discuss the offer.\n\nSolution Offered: Prepared an escalation to Example Advisor.\n\nFollow Up Link:\n```';
const initial={id:'original',route:'xa-quick-slack',state:'finished',createdAt:at,updatedAt:at,
  query:'+1 202-555-0123 seller called; escalate to Example Advisor.',
  data:{route:'xa-quick-slack',status:'finished',workflow_id:workflow,result:note+'\n\nSend the draft, then say `Post it`.',
    workflow:{stage:'integration_blocked',draft_id:'synthetic-draft',message:'Send the draft, then click Post it.'}}};
const cancelled={id:'cancelled',route:'xa-quick-slack',workflowId:workflow,state:'cancelled',createdAt:at+1,updatedAt:at+1,
  query:'Post OpsHub note',data:{route:'xa-quick-slack',workflow_id:workflow,status:'cancelled',turn_submitted:false,
    message:'Stopped before the request started.',tool_receipts:{calls:[]},
    workflow:{stage:'uncertain',draft_id:'synthetic-draft',message:'Stopped before the request started.'}}};
const checked={id:'checked',route:'xa-quick-slack',workflowId:workflow,state:'finished',createdAt:at+2,updatedAt:at+2,
  query:'Verify current escalation',data:{route:'xa-quick-slack',workflow_id:workflow,status:'partial',
    result:'Slack: The matching manually sent message exists.\nOpsHub: No note is present.\n\nNo changes made.',
    workflow:{stage:'uncertain',message:'Live verification is incomplete. Historical send/save receipts do not establish that records still exist.'}}};
let runs=[initial,cancelled,checked],finishRun;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    if(path==='/api/stop')server.emit('fixture-stop');
    let data={status:'finished',tickets:[],actions:[]};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true});
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
    else if(path==='/api/notes-chat')data.notes_chat={id:'unrelated-session',ready:true};
    else if(path==='/api/run'){
      assert.equal(payload.workflow_id,workflow);
      assert.equal(payload.workflow_action,'post_note');
      assert.equal(payload.query,'Post OpsHub note');
      data=await new Promise(resolve=>finishRun=()=>resolve({route:'xa-quick-slack',workflow_id:workflow,
        result:note.replace('Prepared an escalation to','Escalated to'),
        workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'},
          slack_url:'https://example.slack.com/archives/CFAKE/p1234567890123456',message:'Slack delivery and the OpsHub note are confirmed.'}}));
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1306,height:1340}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('checked'));
  await page.evaluate(()=>showRequest('checked'));
  const frozen=JSON.stringify(runs);
  const post=page.getByRole('button',{name:'Check and post missing note',exact:true});
  await post.waitFor({timeout:3000});
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Opening saved recovery takes no action');
  await page.locator('#query').fill('Unsent unrelated wording');
  await post.dblclick({delay:100});
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'One explicit note-only continuation');
  assert.equal(calls.filter(call=>call.path==='/api/stop').length,0,'Double click cannot fall through to Stop');
  assert.equal(await page.locator('#query').inputValue(),'Unsent unrelated wording');
  finishRun();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.getByRole('button',{name:'Check and post missing note',exact:true}).count(),0,'Completion removes posting actions');
  assert.equal(JSON.stringify(runs),frozen,'No saved history/receipt rewrites');
  // Also exercise the original single-button handoff; do not infer that the
  // original cancellation was caused by a double click without reproducing it.
  runs=[initial];
  const fresh=await browser.newContext({viewport:{width:1306,height:1340}});
  await fresh.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const originalPage=await fresh.newPage();originalPage.on('pageerror',error=>errors.push(error.message));
  await originalPage.goto(origin);await originalPage.waitForFunction(()=>requestRuns().has('original'));
  await originalPage.evaluate(()=>showRequest('original'));
  await originalPage.getByRole('button',{name:'Post it',exact:true}).dblclick({delay:100});
  await originalPage.waitForFunction(()=>runInFlight);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,2,'One request for each separate explicit synthetic handoff');
  assert.equal(calls.filter(call=>call.path==='/api/stop').length,0,'Original Post it double click cannot fall through to Stop');
  const stopReceived=once(server,'fixture-stop',{signal:AbortSignal.timeout(3000)});
  await originalPage.getByRole('button',{name:'Stop',exact:true}).click();
  await stopReceived;
  assert.equal(calls.filter(call=>call.path==='/api/stop').length,1,'An independent deliberate Stop click still works');
  finishRun();await originalPage.waitForFunction(()=>!runInFlight);
  assert.deepEqual(errors,[]);
  console.log('PASS: interrupted manual-send recovery, exact workflow-bound note-only click, double-click guard, retained composer, completion and no live actions.');
}finally{finishRun?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
