// Synthetic records, isolated browser + HTTP only. Never attaches to Chrome,
// reads customer data, starts a model, or invokes an external send/post.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const started=performance.now(),calls=[],errors=[];
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Synthetic escalation.\n\nCustomer Concerns: Request a callback.\n\nSolution Offered: Prepared an escalation.\n\nFollow Up Link:\n```';
const messages={
  legacy:'The saved note could not be completed directly. No note was posted. Use Verify current state to resolve the missing or changed evidence.',
  stale:'This posting view is stale. Reopen the current saved escalation before posting.',
  current:'The sent Slack message could not be verified. No note was posted. Use Verify current state.',
  recoverable:'Connector access could not be established. The saved note could not be completed directly. No note was posted. Use Verify current state to resolve the missing or changed evidence.',
  lookup:'The sent Slack message could not be verified. No note was posted. Use Verify current state.',
  attempted:'The note-posting outcome is unconfirmed. Use Verify current state before retrying.',
  ordinary:'Blocked: Required property evidence is unavailable.'
};
const stamp=Date.now();
const runs=Object.entries(messages).map(([id,message],i)=>({id,route:'xa-quick-slack',workflowId:'synthetic-'+id,
  state:'finished',createdAt:stamp+i,updatedAt:stamp+i,seenAt:stamp+i,query:'Synthetic caller +1 202-555-0123; escalate to Example Advisor.',
  data:{status:'partial',route:'xa-quick-slack',workflow_id:'synthetic-'+id,result:note+'\n\nBlocked: '+message,
    ...(['current','recoverable','lookup','attempted'].includes(id)?{post_recovery_required:true}:{}),
    ...(['recoverable','lookup','attempted'].includes(id)?{execution_mode:'direct-post-completion',
      post_completion_failure:{phase:id==='lookup'?'slack_verification':'connector_access',write_attempted:id==='attempted'}}:{}),
    workflow:{stage:'blocked',message,draft_id:'synthetic-draft-'+id,draft_url:'https://example.invalid/slack',blocker_code:'reported_blocker',
      ...(['recoverable','lookup','attempted'].includes(id)?{post_completion_version:'synthetic-version'}:{})}}}));
for(const id of ['recoverable','attempted']){
  const prior=structuredClone(runs.find(run=>run.id===id));
  prior.id='draft-'+id;prior.createdAt=prior.updatedAt=stamp-1;
  prior.data={status:'finished',route:prior.route,workflow_id:prior.workflowId,result:note,
    workflow:{...prior.data.workflow,stage:'drafted',blocker_code:'',message:'Slack draft ready.'}};
  runs.unshift(prior);
}
const snapshot=JSON.stringify(runs);
let finishPost;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data=path==='/api/runtime'?{zendesk_project_native:true,xa_notes_project_native:true,selected_chat_continuity:true}
      :path==='/api/chat-history'?{runs,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}}
      :path==='/api/ticket-chats'?{tickets:[]}
      :path==='/api/zendesk-review'?{tickets:[],saved_tickets:[],has_more:false}
      :path==='/api/call-wording'?{entries:[]}:null;
    if(path==='/api/run'){
      if(payload.workflow_id==='synthetic-recoverable'){
        assert.equal(payload.workflow_action,'post_note');
        assert.equal(payload.query,'Post OpsHub note');
        assert.equal(payload.post_completion_version,'synthetic-version');
        assert.deepEqual(payload.chat_binding,{request_id:'recoverable',original_workflow_id:'workflow:synthetic-recoverable'});
        data=await new Promise(resolve=>finishPost=()=>resolve({status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-recoverable',
          result:note.replace('Prepared an escalation.','Escalated to Example Advisor.'),
          workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'},
            slack_url:'https://example.slack.com/archives/CFAKE/p1234567890123456',message:'Slack delivery and the OpsHub note are confirmed.'}}));
      }else{
        assert.equal(payload.workflow_id,'synthetic-stale');
        assert.equal(payload.workflow_action,'verify');
        assert.equal(payload.query,'Verify current escalation');
        data={...runs.find(run=>run.id==='stale').data,result:note+'\n\nRead-only verification: evidence is unavailable.',
          workflow:{stage:'blocked',message:'Read-only verification: evidence is unavailable.'}};
      }
    }
    res.setHeader('Content-Type','application/json');
    if(!data){res.writeHead(500);res.end(JSON.stringify({status:'error',message:'Unexpected fixture request'}));return;}
    res.end(JSON.stringify({status:'finished',...data}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1600,height:772}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('stale')&&window.composerPanelSizing);
  const geometry=()=>page.evaluate(()=>Object.fromEntries(['.conversation-body','.composer-area','#query','#workflow-panel'].map(s=>{
    const b=document.querySelector(s).getBoundingClientRect();return [s,{height:b.height,top:b.top,bottom:b.bottom}];
  })));
  for(const theme of ['light','dark'])for(const [width,height] of [[1600,772],[1463,697],[900,720],[760,660],[640,500],[390,640],[730,360]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const id of Object.keys(messages)){
      await page.evaluate(id=>showRequest(id),id);await page.locator('#query').fill('Unsent synthetic follow-up');
      await page.locator('#composer-size-reset').click();await settle();
      assert.equal(await page.locator('#workflow-form').isVisible(),false,'No fake answer form for an error with no question');
      assert.equal(await page.getByRole('button',{name:/^Post (?:it|OpsHub note)$/}).count(),0,'Recovery never offers an unchecked post');
      const recoverable=['recoverable','lookup'].includes(id);
      assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),id==='ordinary'||recoverable?0:1,'Unknown or attempted writes retain read-only verification');
      assert.equal(await page.getByRole('button',{name:'Check and post missing note',exact:true}).count(),recoverable?1:0,'Only a positively unattempted post offers checked note-only continuation');
      if(id==='recoverable'){
        assert.match(await page.locator('#workflow-message').innerText(),/Slack will not be resent/);
        assert.doesNotMatch(await page.locator('[data-workflow-blocker]').innerText(),/Use Verify current state/);
      }
      if(id==='ordinary')assert.equal(await page.locator('#workflow-panel').getAttribute('data-layout'),'status');
      const before=await geometry();
      await page.locator('#view-current-thread').click();await settle();
      const after=await geometry();
      assert(after['.conversation-body'].height>=before['.conversation-body'].height-1,'Opening the thread cannot steal reading room');
      assert(after['#query'].height<=46,'Auto compacts a short field while reading the thread');
      assert.equal(await page.locator('#workflow-panel').getAttribute('data-placement'),'overview',
        'Recovery belongs above the note in the reader, not in a pinned question panel');
      assert.equal(await page.locator('.composer-area #workflow-panel').count(),0,
        'The recovery overview never takes writing space from the composer');
      assert.equal(await page.locator('#workflow-message').isVisible(),true,
        'The concrete recovery blocker stays visible without expanding a disclosure');
      assert(after['.conversation-body'].height>=(height<=400?38:Math.min(150,height*.30)),'Thread retains usable reading height: '+JSON.stringify({theme,width,height,id,after}));
      assert(after['#query'].top>=0&&after['#query'].bottom<=height+1);
      assert(Math.abs(after['.composer-area'].bottom-height)<3,'Composer stays at the bottom: '+JSON.stringify({theme,width,height,id,after}));
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
      assert.equal(await page.locator('#workflow-context').evaluate(el=>el.open),true,
        'The accepted overview keeps its blocker and links visible instead of hiding them in the dock');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(width===1600&&theme==='dark'&&id==='stale')await page.screenshot({path:await artifactPath('escalation-recovery-thread.png')});
      if(width===1600&&theme==='dark'&&id==='recoverable'){
        const preview=await artifactPath('unattempted-note-recovery.png');
        await page.screenshot({path:preview});console.log('Synthetic recovery preview: '+preview);
      }
    }
  }
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Viewing and sizing never continue a workflow');
  await page.setViewportSize({width:1600,height:772});await page.evaluate(()=>showRequest('stale'));
  await page.locator('#query').fill('Preserve this unsent work');
  await page.locator('#view-current-thread').click();
  await page.locator('#composer-resizer').focus();await page.locator('#composer-resizer').press('Shift+ArrowUp');await settle();
  const custom=await geometry();assert(custom['#query'].height>42||await page.locator('.macro-anchor').isVisible(),'Manual size remains available in the thread view');
  await page.getByRole('button',{name:'Verify current state',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight&&[...requestRuns().values()].some(run=>run.query==='Verify current escalation'));
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'One explicit verify, no post/send or automatic replay');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent work');
  await page.evaluate(()=>showRequest('recoverable'));
  const staleRecovery=await page.getByRole('button',{name:'Check and post missing note',exact:true}).elementHandle();
  await page.evaluate(()=>showRequest('ordinary'));
  await staleRecovery.evaluate(button=>button.click());
  assert.equal(calls.filter(call=>call.path==='/api/run').length,1,'Detached recovery control cannot continue a different current case');
  await page.evaluate(()=>showRequest('recoverable'));
  await page.locator('#query').fill('Keep my unsent recovery wording');
  const recovery=page.getByRole('button',{name:'Check and post missing note',exact:true});
  await recovery.dblclick({delay:100});
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,2,'One explicit checked post, not a second verify or duplicate request');
  assert.equal(calls.filter(call=>call.path==='/api/stop').length,0,'Recovery double-click never falls through to Stop');
  assert.equal(await page.locator('#query').inputValue(),'Keep my unsent recovery wording');
  await page.evaluate(()=>showRequest('ordinary'));
  await page.locator('#query').fill('Unrelated unsent input');
  finishPost();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.data?.workflow_id==='synthetic-recoverable'&&run.data?.workflow?.stage==='complete'));
  assert.equal(await page.evaluate(()=>isCurrentRun(requestRuns().get('ordinary'))),true,'Background completion never changes the viewed case');
  assert.equal(await page.locator('#query').inputValue(),'Unrelated unsent input');
  await page.evaluate(()=>showRequest([...requestRuns().values()].find(run=>run.data?.workflow_id==='synthetic-recoverable'&&run.data?.workflow?.stage==='complete').id));
  assert.equal(await page.getByRole('button',{name:'Check and post missing note',exact:true}).count(),0,'Successful note receipt removes posting controls');
  assert.equal(JSON.stringify(runs),snapshot,'Presentation never rewrites saved fixtures');
  assert.deepEqual(errors,[]);
  console.log('PASS: legacy/uncertain writes verify read-only; positive no-write failures offer one version/caller-bound checked note continuation; double-click, background completion and unsent input guards; two themes/seven viewports; no live actions.');
  console.log('Isolated browser/workflow elapsed ms: '+Math.round(performance.now()-started));
}finally{finishPost?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
