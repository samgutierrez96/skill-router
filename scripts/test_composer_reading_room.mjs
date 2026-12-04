// Actual assets, fictional retained workflows, fresh headless browser only.
// No working Chrome, live app, persisted runtime, model or external connector.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const key='skill-router-composer-height-v2';
const caller={id:'fixture-session',call_id:'fixture-call',ready:true};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const data=path==='/api/runtime'?{zendesk_project_native:true,xa_notes_project_native:true}
      :path==='/api/chat-history'?{runs:[],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'&&payload.action==='status'?{notes_chat:caller}
      :path==='/api/ticket-chats'?{tickets:[]}
      :path==='/api/zendesk-review'&&payload.action==='discover'?{tickets:[],saved_tickets:[],has_more:false}
      :path==='/api/call-wording'&&req.method==='GET'?{entries:[]}:null;
    if(!data){res.writeHead(500);res.end('Only synthetic startup/status reads permitted.');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1463,height:697},reducedMotion:'reduce'});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await context.addInitScript(key=>{
    localStorage.setItem(key,'340');
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>interval([15000,30000].includes(delay)?()=>{}:fn,delay,...args);
  },key);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.goto(origin);await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);
  const settle=()=>page.evaluate(async()=>{
    for(let i=0;i<4;i++){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
  });
  const state=()=>page.evaluate(()=>({caller:notesChat.call_id,workflow:activeWorkflow,ticket:activeTicket,
    version:outputVersion,selection:historySelectionVersion,draft:composerDraftKey,text:input.value}));
  const visible=selector=>page.locator(selector).evaluate(el=>{
    const r=el.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
    return r.width>0&&r.height>0&&r.top>=reader.top&&r.bottom<=reader.bottom+1
      &&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  const question='Do these profiles belong to the same person?\n\n- Yes—same person\n- No—not the same person\n- I’m not sure'
    +'\n\nWhich email should the caller’s profile keep?\n\n- alex@example.invalid\n- Enter a different email';
  const pending=extra=>({status:'partial',needs_input:true,input_question:question,
    result:'Note not posted yet. Duplicate contact review is required.\n\n'+question,...extra});
  // Start with the exact failure class: an old large preference and no draft.
  await page.evaluate(data=>displayRunResult(data,1),pending({route:'xa-notes',notes_chat:caller}));
  await settle();
  assert((await page.locator('.composer-area').boundingBox()).height<170,
    'A blank composer must release an old expanded size when a result arrives');
  for(const extra of [
    {route:'xa-notes',notes_chat:caller},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'fixture-merge'},
    {route:'xa-quick-slack',workflow_id:'fixture-escalation',workflow:{stage:'needs_input',question}},
  ])for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});
    await page.evaluate(({extra,question,theme})=>{
      document.documentElement.dataset.theme=theme;chooseWorkspace(extra.route);
      displayRunResult({status:'partial',needs_input:true,input_question:question,
        result:'Note not posted yet. Duplicate contact review is required.\n\n'+question,...extra},1);
    },{extra,question,theme});
    await settle();
    assert.equal(await page.locator('#workflow-form').getAttribute('data-structured-fields'),'true');
    if(!await visible('#workflow-continue')){
      const path=await artifactPath('reading-room-failure.png');await page.screenshot({path});console.log('Failure preview: '+path);
    }
    assert.equal(await visible('#workflow-continue'),true,`${extra.route} ${theme} ${width}×${height}: Submit answer needs no search or scroll `
      +JSON.stringify(await page.evaluate(()=>Object.fromEntries(['.conversation-body','.composer-area','#workflow-panel','#workflow-form','#workflow-continue'].map(s=>[s,document.querySelector(s).getBoundingClientRect().toJSON()])))));
    const footer=await page.locator('.composer-area').boundingBox();
    assert(footer.height<(width<540?190:170),'Empty follow-up input stays compact');
    assert((await page.locator('.conversation-body').boundingBox()).height>height*.4,'Most workspace remains available to read and answer');
    const before=await state();
    await page.getByRole('button',{name:'Yes—same person',exact:true}).click();
    await page.getByRole('button',{name:'alex@example.invalid',exact:true}).click();
    assert.equal(calls.some(c=>c.path==='/api/run'),false,'Selections in the structured form never continue implicitly');
    assert.equal(await visible('#workflow-continue'),true,'Submit stays reachable after answering both questions');
    await page.locator('.conversation-body').evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.equal(await visible('#workflow-continue'),true,'Submit stays reachable at the end of the review');
    assert.deepEqual(await state(),before,'Review presentation preserves caller/workflow/draft bindings');
    if(theme==='light'&&width===1463&&extra.route==='xa-notes'){
      const path=await artifactPath('compact-merge-review.png');await page.screenshot({path});console.log('Preview: '+path);
    }
  }
  // The newly reported simple profile review must be visible too, not just
  // structured merge forms. No scrolling/clicking an Answer shortcut to find it.
  for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>{
      chooseWorkspace('xa-notes');
      const question='Which email belongs to the caller?\n\n- alex@example.invalid\n- alternate@example.invalid';
      displayRunResult({status:'partial',route:'xa-notes',notes_chat:{id:'fixture-session',call_id:'fixture-call',ready:true},
        needs_input:true,input_question:question,result:'Note not posted. Two profiles match the caller.\n\n'+question},1);
    });
    await settle();
    assert.equal(await visible('#workflow-heading'),true,'A clipped inline next step is revealed on arrival');
    for(const button of await page.locator('#workflow-buttons button').all()){
      assert.equal(await button.evaluate(el=>{const r=el.getBoundingClientRect(),body=document.querySelector('.conversation-body').getBoundingClientRect();
        return r.top>=body.top&&r.bottom<=body.bottom;}),true,'Profile choices are above the compact input without manual scrolling');
    }
    if(width===1463){const path=await artifactPath('compact-profile-next-step.png');await page.screenshot({path});console.log('Preview: '+path);}
  }
  // Ordinary results, unsent follow-ups and deliberate manual resizing.
  await page.setViewportSize({width:1463,height:697});
  await page.evaluate(()=>{chooseWorkspace('xa-notes');displayRunResult({status:'finished',route:'xa-notes',
    result:'```\nProperty Address: 123 Example Lane\n\nReason for Call: Fictional review.\n\nCustomer Concerns: N/A\n\nSolution Offered: Review complete.\n\nFollow Up Link: N/A\n```'},1);});
  await settle();
  assert.equal(await page.locator('.macro-anchor').evaluate(el=>el.getBoundingClientRect().height),0,'No blank macro tray');
  const handle=page.locator('#composer-resizer');await handle.focus();await handle.press('End');await settle();
  const expanded=(await page.locator('.composer-area').boundingBox()).height;
  assert(expanded>200,'Deliberate manual expansion still works');
  assert.equal(await page.locator('.macro-anchor').evaluate(el=>el.getBoundingClientRect().height),0,'Manual resizing never reserves invisible macros');
  await handle.press('Home');await settle();
  assert((await page.locator('#query').boundingBox()).height<=44,'Dragging/keyboard minimum is a usable single row');
  await page.locator('#query').fill('Unsent follow-up\nKeep this draft exactly.');
  const draft=await page.locator('#query').inputValue();
  await page.evaluate(()=>displayRunResult({status:'finished',route:'xa-notes',result:'Fictional read-only update.'},1));
  await settle();assert.equal(await page.locator('#query').inputValue(),draft,'Result arrival never overwrites unsent text');
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(c=>c.path==='/api/run'),false,'Layout, choices and resizing never send, merge or post');
  console.log('PASS: compact empty results, old preference recovery, visible structured submit, Notes/merge/Escalations, themes/four sizes, manual minimum, no hidden tray, preserved drafts/bindings and zero operational requests.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
