// Synthetic browser-only layout and action checks. No real records or connectors.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const files = new Set(['index.html','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','theme.js','theme.css','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const call = {id:'synthetic-session',call_id:'synthetic-call',ready:true};
const longNote = '```\nProperty Address: 123 Example Lane\n\nReason for Call: Synthetic appointment question.\n\nCustomer Concerns: Review access.\n\nSolution Offered: '
  + Array.from({length:45},(_,i)=>`Synthetic review detail ${i+1}.`).join('\n') + '\n\nFollow Up Link: N/A\n```';
const escalation = {status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',result:longNote,
  workflow:{stage:'drafted',draft_id:'synthetic-draft',message:'Slack draft ready. Send it manually before posting the note.',
    draft_url:'https://example.invalid/slack',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'}};
const saved = {id:'synthetic-saved',route:'xa-quick-slack',query:'Synthetic escalation',state:'finished',
  createdAt:Date.now(),updatedAt:Date.now(),data:escalation};
const calls=[];
let finish;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run') {
      calls.push(payload);
      finish=()=>res.end(JSON.stringify({...escalation,workflow:{stage:'complete',posted_note:true,
        note_id:'synthetic-note',slack_url:'https://example.invalid/slack'}}));
      return;
    }
    res.end(JSON.stringify({status:'finished',...(path==='/api/chat-history'?{runs:[saved],preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:call}:{tickets:[],zendesk_project_native:true})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('synthetic-saved'));
  const visible = async selector => page.locator(selector).evaluateAll(elements=>elements.length>0 && elements.every(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0 && r.height>0 && r.top>=0 && r.bottom<=innerHeight
      && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  for(const theme of ['light','dark']) {
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const [width,height] of [[1440,900],[900,720],[390,700],[640,500]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>showRequest('synthetic-saved'));
      assert.equal(await page.locator('#workflow-panel').evaluate(el=>el.parentElement.classList.contains('conversation-body')),true,
        'Saved escalation actions live in the reader, leaving the writing panel compact');
      assert.equal(await page.locator('#workflow-panel').getAttribute('data-placement'),'overview');
      assert.equal(await page.locator('#workflow-context').evaluate(el=>el.open),true,'Slack draft status and links are visible without a disclosure');
      assert.equal(await page.locator('#workflow-form').isVisible(),false,'One message box for ordinary follow-ups');
      assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Fixture really requires scrolling');
      for(const position of [0,.5,1]) {
        await page.locator('.conversation-body').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,position);
        assert.equal(await visible('#workflow-buttons button'),true,`${theme} ${width}×${height}: Post stays reachable at ${position}`);
        assert.equal(await visible('#query'),true,'Message box remains reachable');
      }
      assert.equal(await page.locator('.conversation-body').evaluate(el=>el.clientHeight>80),true,`${theme} ${width}×${height}: Dock leaves room to read: ` + JSON.stringify(await page.evaluate(()=>Object.fromEntries(['.workspace-header','.conversation-context','.conversation-body','.composer-area','#workflow-panel'].map(s=>[s,document.querySelector(s).getBoundingClientRect().height])))));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
      if(process.env.DOCK_SCREENSHOT && width===900) {
        await page.locator('.conversation-body').evaluate(el=>el.scrollTop=0);
        await page.screenshot({path:process.env.DOCK_SCREENSHOT.replace('.png',`-${theme}.png`)});
      }
    }
  }
  assert.equal(calls.length,0,'Viewing, resizing, scrolling and changing theme never post');
  // All question-bearing workflows share the dock and retain separate decisions.
  const question='Which caller should be retained?\n\n- Alex Example\n- Separate customer';
  for(const context of [
    {route:'xa-notes',notes_chat:call},
    {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'synthetic-task'},
    {route:'xa-quick-slack',workflow_id:'synthetic-question',workflow:{stage:'needs_input',question}},
  ]) {
    await page.setViewportSize({width:900,height:720});
    await page.evaluate(({context,question,longNote})=>{
      chooseWorkspace(context.route);
      displayRunResult({status:'finished',result:longNote,needs_input:true,input_question:question,...context},1);
    },{context,question,longNote});
    assert.equal(await page.locator('#workflow-panel').getAttribute('data-layout'),'reply');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex Example','Separate customer']);
    assert.equal(await visible('#workflow-buttons button'),true,'Reply choices stay beside the composer above long notes');
    assert.equal(await page.locator('#workflow-reply').isVisible(),false,'Choices do not require text entry');
    await page.locator('#workflow-answer-details summary').click();
    assert.equal(await page.locator('#workflow-reply').isVisible(),true,'Unknown/custom answers remain available');
    assert.equal(calls.length,0,'Opening any pending question remains read-only');
    const questionnaire='Which profile belongs to the caller?\n\n- Alex Example: alex.example@example.com\n- Another Example: another.example@example.com\n\nIs the caller’s number incorrectly attached to the profile?\n\n- Yes, incorrectly attached\n- No, legitimately shared\n- I’m not sure';
    for(const theme of ['light','dark']) {
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      for(const [width,height] of [[1463,697],[900,720],[390,640],[640,500]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(({context,questionnaire,longNote})=>displayRunResult({status:'finished',result:longNote,
          needs_input:true,input_question:questionnaire,...context,
          ...(context.workflow?{workflow:{...context.workflow,question:questionnaire}}:{})},1),{context,questionnaire,longNote});
        assert.equal(await page.locator('#workflow-buttons fieldset').count(),2);
        assert.equal(await visible('#workflow-heading'),true,'Reply title stays visible across workflows and window sizes');
        assert.equal(await visible('#query'),true,'Main composer stays visible');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        assert.equal(await page.locator('#workflow-continue').isVisible(),false,'Multi-choice answers continue on the final selection');
        await page.locator('#workflow-answer-details summary').click();
        assert.equal(await visible('#workflow-continue'),true,'Optional typed answer keeps its fixed continue control');
        await page.locator('#workflow-panel-body').evaluate(el=>el.scrollTop=el.scrollHeight);
        assert.equal(await visible('#workflow-continue'),true,'Submit stays fixed while the questions scroll');
        assert.equal(await visible('#workflow-heading'),true,'Reply title stays put after scrolling');
        await page.locator('#workflow-panel-body').evaluate(el=>el.scrollTop=0);
        if(process.env.REPLY_SCREENSHOT && context.notes_chat && width===1463) {
          await page.screenshot({path:process.env.REPLY_SCREENSHOT.replace('.png',`-${theme}.png`)});
        }
      }
    }
  }
  // A single question used to keep its answer and Submit inside the scroller.
  // Cover the recorded-size window and long single prompts across transports.
  for (const extra of [
    {route:'xa-notes',notes_chat:call},
    {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-single'},
    {route:'xa-quick-slack',workflow_id:'synthetic-single',workflow:{stage:'needs_input'}},
  ]) {
    for (const theme of ['light','dark']) {
      for (const [width,height] of [[1463,697],[900,720],[390,640],[640,500]]) {
        await page.setViewportSize({width,height});
        const question='Which email should remain primary?\n\n- alex@example.invalid\n- alternate@example.invalid';
        await page.evaluate(({extra,theme,question,longNote})=>{
          document.documentElement.dataset.theme=theme;
          chooseWorkspace(extra.route);
          displayRunResult({status:'partial',result:longNote,needs_input:true,input_question:question,...extra,
            ...(extra.workflow?{workflow:{...extra.workflow,question}}:{})},1);
        },{extra,theme,question,longNote});
        assert.equal(await page.locator('#workflow-form').evaluate(el=>el.parentElement.id),'workflow-panel');
        assert.equal(await page.locator('#workflow-continue').isVisible(),false,'Single choices need no extra submit');
        assert.equal(await page.locator('#workflow-reply').isVisible(),false,'Custom answers start collapsed');
        await page.locator('#workflow-answer-details summary').click();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await visible('#workflow-continue'),true,`${theme} ${width}×${height} ${extra.route}: typed-answer submit needs no scroll`);
        assert.equal(await visible('#workflow-reply'),true,'Custom answers stay available');
        if(width>=900) {
          assert.equal(await visible('#workflow-buttons button'),true,`${theme} ${width}×${height} ${extra.route}: short choices need no scroll`);
          assert.equal(await page.locator('#workflow-scroll-hint').isVisible(),false,'No misleading more-below hint for short choices');
        }
        if(process.env.NEXT_STEP_SCREENSHOT && extra.notes_chat && width===1463) {
          await page.screenshot({path:process.env.NEXT_STEP_SCREENSHOT.replace('.png',`-${theme}.png`)});
        }
        await page.locator('#workflow-reply').fill('Synthetic unsent answer');
        await page.evaluate(()=>{
          const extra=document.createElement('p');extra.textContent='Synthetic additional context. '.repeat(150);
          document.querySelector('#workflow-panel-body').append(extra);
        });
        const placement=await page.locator('#workflow-panel').getAttribute('data-placement');
        if(placement==='inline'){
          // Compact reviews have one reader, not a nested scrollbox. The
          // form follows the question instead of floating over the choices.
          assert.equal(await page.locator('.conversation-body > #workflow-panel').count(),1);
          assert.equal(await page.locator('#workflow-panel-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);
          await page.locator('#workflow-continue').scrollIntoViewIfNeeded();
        }else{
          assert.equal(placement,'dock');
          await page.locator('#workflow-panel-body').evaluate(el=>el.scrollTop=el.scrollHeight);
        }
        assert.equal(await visible('#workflow-continue'),true,'Submit is reachable and unobscured after long question content');
        assert.equal(await visible('#workflow-reply'),true);
        assert.equal(await page.locator('#workflow-reply').inputValue(),'Synthetic unsent answer');
        assert.equal(await page.locator('#workflow-panel').evaluate(el=>el.scrollHeight<=el.clientHeight),true,'No outer-card clipping');
        await page.evaluate(()=>document.querySelector('#workflow-panel-body > p:last-child')?.remove());
        assert.equal(calls.length,0,'Layout and scrolling never continue a retained workflow');
      }
    }
  }
  await page.setViewportSize({width:390,height:640});
  await page.evaluate(({call,longNote})=>{
    const question=Array.from({length:4},(_,i)=>`Is synthetic decision ${i+1} confirmed?\n\n- Yes\n- No`).join('\n\n');
    chooseWorkspace('xa-notes');
    displayRunResult({status:'finished',route:'xa-notes',result:longNote,notes_chat:call,
      needs_input:true,input_question:question},1);
  },{call,longNote});
  assert.equal(await page.locator('#workflow-buttons fieldset').count(),4,'Long questionnaires keep independent decisions');
  assert.equal(await page.locator('#workflow-panel-body').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Only the inset question area scrolls');
  assert.equal(await page.locator('#workflow-panel').evaluate(el=>el.scrollHeight<=el.clientHeight),true,'Outer card does not clip its heading or scroll hint');
  await page.waitForFunction(()=>!document.querySelector('#workflow-scroll-hint').hidden);
  assert.equal(await visible('#workflow-heading'),true,'Heading stays outside the scroll area');
  assert.equal(await visible('#workflow-scroll-hint'),true,'More-below hint stays visible');
  assert.equal(await page.locator('.reply-decision').evaluateAll(groups=>groups.every(group=>{
    const card=group.getBoundingClientRect(),label=group.querySelector('legend').getBoundingClientRect();
    return label.top>=card.top+8 && label.left>=card.left+8 && label.right<=card.right-8;
  })),true,'Question labels sit inside cards, never across their borders');
  assert.equal(await visible('#query'),true,'Long decisions cannot displace the main composer');
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.clientHeight>80),true,'Long choices still leave reading room: '+JSON.stringify(await page.evaluate(()=>Object.fromEntries(['.workspace-header','.conversation-context','.conversation-body','.composer-area','#workflow-panel'].map(s=>[s,document.querySelector(s).getBoundingClientRect().height])))));
  assert.equal(await page.locator('#workflow-continue').isVisible(),false,'Choice answers do not expose an extra Submit step');
  await page.locator('#workflow-answer-details > summary').click();
  await page.locator('#workflow-reply').fill('Synthetic typed clarification only.');
  await page.locator('#workflow-continue').scrollIntoViewIfNeeded();
  assert.equal(await visible('#workflow-continue'),true,'The typed-answer submit control can be reached within the dock');
  assert.equal(await visible('#workflow-heading'),true,'Scrolling to the answer preserves the panel title');
  assert.equal(await visible('#workflow-scroll-hint'),true,'Scrolling to the answer preserves the panel boundary');
  assert.equal(calls.length,0,'Typing or scrolling long questions never submits');
  // The original guarded Post it handler remains the only action, even after reload.
  await page.reload();await page.waitForFunction(()=>requestRuns().has('synthetic-saved'));
  await page.evaluate(()=>showRequest('synthetic-saved'));
  const stale=await page.locator('#workflow-buttons button').elementHandle();
  await page.evaluate(()=>chooseWorkspace('xa-notes'));
  await stale.evaluate(button=>button.click());
  assert.equal(calls.length,0,'A detached previous workflow action cannot post');
  await page.evaluate(()=>showRequest('synthetic-saved'));
  await page.locator('#workflow-buttons button').click();
  await page.waitForFunction(()=>runInFlight);
  await page.locator('#workflow-buttons button').evaluate(button=>button.click());
  assert.equal(calls.length,1,'Repeated clicks remain blocked');
  assert.equal(calls[0].workflow_id,'synthetic-flow');assert.equal(calls[0].workflow_action,'post_note');
  finish();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#workflow-buttons button').count(),0,'Verified completion removes the post action');
  assert.deepEqual(errors,[]);
  console.log('PASS: sticky escalation overview and docked pending replies across long notes, saved chats, Notes/tasks/Escalations, light/dark, narrow/short windows, stale/duplicate guards and receipt completion; fixture-only requests.');
} finally {finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
