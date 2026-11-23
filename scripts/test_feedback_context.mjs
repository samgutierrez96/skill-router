// Isolated presentation and clipboard checks. Synthetic records; no live services.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','ticket-inbox-sync.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const data={status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[],
      notes_chat:{id:'synthetic',ready:true},zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.copied=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.copied.push(text)}});
  });
  await page.goto(origin);
  await page.waitForFunction(()=>typeof feedbackContextText==='function');
  assert.equal(await page.locator('.composer-area .composer-heading > #feedback-context-bar').count(),1,'Request and copy controls share the composer toolbar, not a separate reader row');
  assert.equal(await page.locator('.workspace-header > .notes-context-details').count(),1,'Session details stay near the workflow title');
  assert.equal(await page.locator('#ticket-view-message').count(),0,'No redundant top-level customer-message shortcut');
  page.setDefaultTimeout(5000);
  await page.addStyleTag({content:'*,*::before,*::after { transition:none !important; animation:none !important; }'});
  const request='202-555-0112\n123 Example Lane\nBuyer needed information. Gave the listing agent’s number. <script>inert</script>';
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[390,640]])for(const route of ['xa-notes','xa-quick-slack']){
    await page.setViewportSize({width,height});
    await page.evaluate(({theme,route,request})=>{
      document.documentElement.dataset.theme=theme;
      chooseWorkspace(route);
      notesChat={id:'synthetic-session',call_id:'synthetic-call',ready:true};renderNotesChat();
      renderOutput('```\nProperty Address: 123 Example Lane\n\nReason for Call: Buyer asked about the property.\n\nCustomer Concerns: More information needed.\n\nSolution Offered: Gave the buyer the listing agent’s number.\n\nFollow Up Link: N/A\n```',route);
      output.classList.add('visible');
      status.textContent='Not posted to OpsHub: synthetic identity blocker.';
      status.classList.add('outcome');
      submittedText.textContent=request;submittedRequest.hidden=false;
      workState.hidden=true;showElapsedTime(18.8);
      draftReader.scrollTop=0;
    },{theme,route,request});
    await page.locator('#query').fill('PRIVATE NEXT REQUEST — do not copy.');
    await page.waitForFunction(()=>document.querySelector('#request-bubble-text').textContent.includes('<script>'));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator('#request-bubble').isVisible(),true);
    const themeIcon=await page.locator('#theme-toggle').boundingBox();
    const menu=await page.locator('#chat-options > summary').boundingBox();
    assert.ok(themeIcon.width<=34&&themeIcon.height<=30,'Theme toggle is icon-sized');
    assert.ok(themeIcon.y+themeIcon.height<=menu.y+1,'Theme icon sits above the three-dot menu');
    assert.equal(await page.locator('#theme-toggle [data-theme-label]').isVisible(),false,'Theme keeps its accessible name without the visible label');
    assert.equal(await page.locator('.workspace-header > .notes-context-details').isVisible(),route==='xa-notes','Session controls follow the active workflow');
    if(route==='xa-notes') {
      await page.locator('.notes-context-details > summary').click();
      const session=await page.locator('#notes-description').boundingBox();
      assert.ok(session.x>=0&&session.x+session.width<=width,'Opened session details stay on screen');
      await page.locator('.notes-context-details > summary').click();
    }
    const copySize=await page.locator('#copy-feedback-context').boundingBox();
    assert.ok(copySize.width<=100&&copySize.height<=26,'Copy context is a tiny secondary control, smaller than draft tabs');
    assert.equal(await page.locator('#copy-feedback-context').innerText(),'Copy context');
    assert.equal(await page.getByRole('button',{name:'Copy feedback context',exact:true}).count(),1,'Shortened label retains accessible purpose');
    const bubbleSize=await page.locator('#request-bubble').boundingBox();
    assert.ok(bubbleSize.width<=150,'Closed control never grows into a request preview');
    assert.ok(bubbleSize.height<=34,'Closed control is a single small row');
    assert.equal(await page.locator('#request-bubble').evaluate(node=>node.open),false,'New requests never auto-open');
    assert.equal(await page.locator('#request-bubble > summary').innerText(),'Latest request','Closed control has no duplicate request preview');
    assert.equal(await page.locator('#request-bubble-text').isVisible(),false,'Request text stays hidden until clicked');
    assert.equal(await page.locator('#request-bubble-text script').count(),0,'Request text is inert');
    assert.equal(await page.locator('.conversation-body > #submitted-request').isVisible(),false,'No duplicate Notes disclosure');
    const inputBefore=await page.locator('#query').boundingBox();
    await page.locator('#request-bubble > summary').click();
    assert.equal(await page.locator('#request-bubble-text').isVisible(),true,'Only explicit opening reveals the request');
    const popup=await page.locator('.request-bubble-popover').boundingBox();
    assert.ok(popup.width<=420&&popup.height<=240,'Opened bubble stays compact and bounded');
    assert.ok(popup.x>=0&&popup.x+popup.width<=width,'Opened bubble stays on screen');
    assert.ok(popup.y>=0&&popup.y+popup.height<=bubbleSize.y+1,'Request opens upward above the composer');
    assert.ok(await page.locator('#request-bubble-text').evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=13),'Opened text stays readable');
    assert.equal(await page.locator('#request-bubble-text').textContent(),request);
    assert.deepEqual(await page.locator('#query').boundingBox(),inputBefore,'Opening request overlays rather than moving composer');
    assert.equal(await page.locator('#request-bubble button').count(),0,'No redundant request-only copy button');
    await page.locator('#request-bubble > summary').press('Escape');
    assert.equal(await page.locator('#request-bubble').evaluate(node=>node.open),false);
    await page.locator('#copy-feedback-context').click();
    await page.waitForFunction(()=>document.querySelector('#feedback-copy-status').textContent==='Feedback context copied');
    const copied=await page.evaluate(()=>window.copied.at(-1));
    assert.ok(copied.includes(request),'Copy exact full request while the bubble is closed');
    assert.ok(copied.includes('Solution Offered: Gave the buyer'));
    assert.ok(copied.includes('Not posted to OpsHub: synthetic identity blocker.'));
    assert.ok(copied.includes('Processing time: 18.8s'));
    assert.ok(!copied.includes('PRIVATE NEXT REQUEST'),'Never copy unsent composer');
    assert.ok(!copied.includes('Copy request\n'),'Do not copy UI chrome');
    assert.equal(await page.locator('#query').inputValue(),'PRIVATE NEXT REQUEST — do not copy.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
    const bubbleTop=await page.locator('#request-bubble').evaluate(node=>node.getBoundingClientRect().top);
    await page.locator('.conversation-body').evaluate(node=>node.scrollTop=node.scrollHeight);
    assert.equal(await page.locator('#request-bubble').evaluate(node=>node.getBoundingClientRect().top),bubbleTop,'Bubble stays with the composer while results scroll');
    if(process.env.FEEDBACK_SCREENSHOT&&theme==='light'&&route==='xa-notes'&&width===1463){
      await page.locator('.conversation-body').evaluate(node=>node.scrollTop=0);
      await page.screenshot({path:process.env.FEEDBACK_SCREENSHOT});
    }
  }
  // Even very long requests stay closed until asked, and scroll inside the bubble.
  await page.evaluate(()=>{submittedText.textContent='Long synthetic request. '.repeat(1000);submittedRequest.hidden=false;});
  await page.waitForFunction(()=>document.querySelector('#request-bubble-text').textContent.startsWith('Long synthetic'));
  assert.equal(await page.locator('#request-bubble').evaluate(node=>node.open),false);
  await page.locator('#request-bubble > summary').click();
  assert.equal(await page.locator('.request-bubble-popover').evaluate(node=>node.scrollHeight>node.clientHeight),true,'Long requests scroll within the small opened bubble');
  await page.evaluate(()=>{outputVersion+=1;submittedText.textContent='Different synthetic request';});
  await page.waitForFunction(()=>document.querySelector('#request-bubble-text').textContent==='Different synthetic request');
  assert.equal(await page.locator('#request-bubble-text').isVisible(),false,'Changing requests closes rather than auto-popping a new bubble');
  // An inactive deliverable tab and current local editor must both be copied.
  await page.evaluate(()=>{
    chooseWorkspace('zendesk');
    renderOutput('```\nFictional customer reply.\n```\n\n```\nFictional internal note.\n```','zendesk');
    output.classList.add('visible');
    submittedText.textContent='Synthetic ticket revision';submittedRequest.hidden=false;
    const editor=output.querySelector('.copy-card textarea');editor.hidden=false;editor.value='Exact UNSAVED revised reply.';
    document.querySelector('#ticket-incoming').textContent='PRIVATE ORIGINAL CUSTOMER HISTORY';
    document.querySelector('#ticket-incoming').hidden=false;
  });
  await page.locator('#copy-feedback-context').click();
  let copied=await page.evaluate(()=>window.copied.at(-1));
  assert.ok(copied.includes('Exact UNSAVED revised reply.'));
  assert.ok(copied.includes('Fictional internal note.'));
  assert.ok(copied.includes('may be unsaved'));
  assert.ok(!copied.includes('PRIVATE ORIGINAL CUSTOMER HISTORY'));
  // Hidden requests never leak into the next result; plain responses are retained.
  await page.evaluate(()=>{
    renderOutput('Fictional plain answer.','xa-notes');output.classList.add('visible');
    submittedRequest.hidden=true;document.querySelector('#ticket-incoming').hidden=true;
  });
  await page.waitForFunction(()=>document.querySelector('#request-bubble').hidden);
  await page.locator('#copy-feedback-context').click();
  copied=await page.evaluate(()=>window.copied.at(-1));
  assert.ok(copied.includes('Fictional plain answer.'));
  assert.ok(!copied.includes('Synthetic ticket revision'));
  // Clipboard denial provides selectable text, never a false copied receipt.
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('denied');}}}));
  await page.locator('#copy-feedback-context').click();
  assert.equal(await page.locator('#feedback-copy-fallback').isVisible(),true);
  assert.ok((await page.locator('#feedback-copy-text').inputValue()).includes('Fictional plain answer.'));
  assert.equal(await page.locator('#feedback-copy-text').evaluate(node=>node.selectionEnd-node.selectionStart===node.value.length),true);
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#feedback-copy-text').value==='');
  assert.equal(await page.locator('#feedback-copy-text').inputValue(),'','Closed fallback does not retain customer text');
  // A delayed failed clipboard promise must not reopen context for another caller.
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>new Promise((resolve,reject)=>window.rejectCopy=reject)}}));
  await page.locator('#copy-feedback-context').click();
  await page.evaluate(()=>{submittedText.textContent='Different synthetic caller';submittedRequest.hidden=false;});
  await page.waitForFunction(()=>document.querySelector('#request-bubble-text').textContent==='Different synthetic caller');
  await page.evaluate(()=>window.rejectCopy(Error('delayed denial')));
  assert.equal(await page.locator('#feedback-copy-fallback').isVisible(),false,'No stale caller fallback');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied.push(text)}});
    output.className='output visible error';output.textContent='Synthetic connector error: result unavailable.';
    workState.hidden=true;
  });
  await page.locator('#copy-feedback-context').click();
  assert.ok((await page.evaluate(()=>window.copied.at(-1))).includes('Synthetic connector error: result unavailable.'),'Errors remain available for feedback');
  await page.evaluate(()=>{output.className='output';workState.hidden=false;workStage.textContent='Synthetic drafting';});
  await page.locator('#copy-feedback-context').click();
  copied=await page.evaluate(()=>window.copied.at(-1));
  assert.ok(copied.includes('Request in progress — result not final.'));
  assert.ok(copied.includes('Current result: not ready yet.'));
  await page.evaluate(()=>{workState.hidden=true;output.className='output';submittedRequest.hidden=true;});
  await page.waitForFunction(()=>document.querySelector('#feedback-context-bar').hidden);
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(({path,payload})=>path==='/api/run'||/correction|zendesk-notes/.test(path)||/save|send|post|submit|prepare|stop/.test(payload.action||'')),false,'Copying/viewing never generates or mutates records');
  console.log(`Isolated composer-layout checks: ${((performance.now()-started)/1000).toFixed(1)}s; no working-browser connection.`);
  console.log('PASS: small closed control, no preview/auto-open; compact on-demand bubble and long-text scrolling; exact clipboard request/result/status; two workflows, themes and three sizes; local edits/inactive tabs; no unsent input/history leakage; clipboard fallback and stale-caller guard; no model or live actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
