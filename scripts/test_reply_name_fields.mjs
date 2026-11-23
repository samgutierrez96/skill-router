// Synthetic, isolated page only. No working browser, model or live endpoints.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
let finish;
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js','thread-rail.js',
  'call-recognition.js','request-macros.js','request-macros.css','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run'){
      calls.push(payload);
      finish=()=>res.end(JSON.stringify({status:'finished',route:'xa-notes',result:'Synthetic draft only.',
        notes_chat:{id:'fixture-session',call_id:'fixture-call',ready:true}}));return;
    }
    const data=path==='/api/notes-chat'?{notes_chat:{id:'fixture-session',call_id:'fixture-call',ready:true}}
      :path==='/api/chat-history'?{runs:[],preferences:{},ticket_history:[]}
      :{tickets:[],zendesk_project_native:true,xa_notes_project_native:true};
    res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready);
  const identity='Do all three belong to the seller?\n\n- Yes—same person\n- No—not all the same person\n- I’m not sure';
  const email='Which primary email should I keep?\n\n- Example LLC — primary@example.invalid\n- Alex Morgan — alternate@example.invalid';
  const name='If these are the same person, which name should the merged profile use?\n\n- Alex Morgan — first name: Alex; last name: Morgan\n- Enter a different name (provide first and last name)';
  const question=[identity,email,name].join('\n\n');
  const custom=page.getByRole('button',{name:'Enter a different name (provide first and last name)',exact:true});
  const submit=page.locator('#workflow-continue');
  const first=page.getByRole('textbox',{name:'First name',exact:true});
  const last=page.getByRole('textbox',{name:'Last name',exact:true});
  async function render(mode,questionText=question){
    await page.evaluate(({mode,question})=>{
      chooseWorkspace(mode==='notes'?'xa-notes':'xa-quick-slack');
      const notes={id:'fixture-session',call_id:'fixture-call',ready:true,needs_input:true};
      notesChat=notes;
      const extra=mode==='notes'?{route:'xa-notes',notes_chat:notes,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'fixture-task',task_post_requested:true}
        :{route:'xa-quick-slack',workflow_id:'fixture-escalation',workflow:{stage:'needs_input',question}};
      displayRunResult({status:'partial',needs_input:true,input_question:question,result:question,...extra},1);
    },{mode,question:questionText});
  }
  for(const mode of ['notes','task','escalation']){
    const before=calls.length;
    await render(mode);
    assert.equal(await page.locator('#workflow-panel').evaluate(el=>el.parentElement.className),'conversation-body');
    assert.equal(calls.length,before,'Rendering/opening performs no customer action');
    assert.equal(await first.isVisible(),false,'Entry is only shown for an explicitly selected custom name');
    const emailChoice=page.getByRole('button',{name:'Example LLC — primary@example.invalid',exact:true});
    const typeMetrics=locator=>locator.evaluate(el=>{const css=getComputedStyle(el),box=el.getBoundingClientRect();
      return {family:css.fontFamily,weight:css.fontWeight,size:css.fontSize,lineHeight:css.lineHeight,
        spacing:css.letterSpacing,transform:css.transform,synthesis:css.fontSynthesis,height:box.height,width:box.width};});
    const unselectedType=await typeMetrics(emailChoice);
    assert.equal(unselectedType.weight,'400');
    assert.equal(unselectedType.spacing,'normal');
    assert.equal(unselectedType.synthesis,'none');
    await page.getByRole('button',{name:'Yes—same person',exact:true}).click();
    await emailChoice.click();
    assert.deepEqual(await typeMetrics(emailChoice),unselectedType,
      'Selecting an answer changes its state/color, not font, spacing or button geometry');
    await custom.click();
    assert.equal(await first.isVisible(),true);
    assert.equal(await last.isVisible(),true);
    assert.equal(await page.locator('#workflow-reply').isVisible(),false,'No generated Regarding script to edit');
    assert.equal(calls.length,before,'All selections still wait for Submit answer');
    await first.fill('Alex');
    assert.equal(await submit.isVisible(),true,JSON.stringify(await submit.evaluate(el=>{
      const rows=[];for(let node=el;node;node=node.parentElement)rows.push({id:node.id,classes:node.className,hidden:node.hidden,display:getComputedStyle(node).display,box:node.getBoundingClientRect().toJSON()});return rows;
    })));
    await submit.click();
    assert.equal(calls.length,before,'A missing last name cannot submit partial answers');
    await last.fill('Morgan (Example LLC)');
    // Changing the name choice hides, but does not destroy, unsent custom fields.
    await page.getByRole('button',{name:'Alex Morgan — first name: Alex; last name: Morgan',exact:true}).click();
    assert.equal(await first.isVisible(),false);
    await custom.click();
    assert.equal(await last.inputValue(),'Morgan (Example LLC)');
    for(const theme of ['light','dark'])for(const width of [390,1280]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await page.locator('#workflow-panel-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Full-sized form has no nested scrollbox');
      assert.equal(await first.evaluate(el=>getComputedStyle(el).fontSize),'13px');
    }
    if(mode==='notes'&&process.env.NAME_FIELDS_SCREENSHOT)await page.locator('#workflow-panel').screenshot({path:process.env.NAME_FIELDS_SCREENSHOT});
    const oldFirst=await first.elementHandle();
    const oldSubmit=await submit.elementHandle();
    if(mode==='notes'){
      await page.evaluate(()=>{notesChat.call_id='unrelated-call';activeWorkflow='task:unrelated';});
      await submit.click();assert.equal(calls.length,before,'A changed caller cannot receive these answers');
      await page.evaluate(()=>{notesChat.call_id='fixture-call';activeWorkflow='notes';});
    }
    await submit.click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    const payload=calls.at(-1);
    assert.match(payload.query,/Do all three belong to the seller\?\nYes—same person/);
    assert.match(payload.query,/Which primary email should I keep\?\nExample LLC — primary@example\.invalid/);
    assert.match(payload.query,/First name: Alex\nLast name: Morgan \(Example LLC\)/);
    assert.doesNotMatch(payload.query,/Regarding|Enter a different name/);
    if(mode==='notes')assert.deepEqual(payload.notes_chat_context,{id:'fixture-session',call_id:'fixture-call',action:'follow_up'});
    if(mode==='task')assert.equal(payload.task_workflow_id,'fixture-task');
    if(mode==='escalation')assert.equal(payload.workflow_id,'fixture-escalation');
    await oldSubmit.evaluate(button=>button.click());
    assert.equal(calls.length,before+1,'Duplicate submission cannot start another run');
    finish();await page.waitForFunction(()=>!runInFlight);
    await oldFirst.evaluate(input=>{input.value='Stale';input.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(calls.length,before+1,'A detached field cannot resume an old request');
  }
  await render('notes',name);
  await custom.click();await first.fill('Alex');await last.fill('Morgan (Example LLC)');
  const oldButton=await custom.elementHandle();
  await render('notes',name);
  await oldButton.evaluate(button=>button.click());
  assert.equal(await first.isVisible(),false,'Identical question rerenders invalidate detached controls');
  await custom.click();await first.fill('Alex');await last.fill('Morgan (Example LLC)');
  const before=calls.length;
  await custom.click();await submit.click();
  assert.equal(calls.length,before,'Clearing the name choice leaves it unanswered');
  await custom.click();await submit.click();await page.waitForFunction(()=>runInFlight);
  assert.match(calls.at(-1).query,/Last name: Morgan \(Example LLC\)/,'A single name follow-up also uses labeled fields');
  finish();await page.waitForFunction(()=>!runInFlight);
  const longName='Alex Jordan Márquez — first name: Alex Jordan; last name: Márquez';
  const alternateName='Morgan Márquez — first name: Morgan; last name: Márquez';
  const nameOnly=`Which name should the merged profile use?\n\n- ${longName}\n- ${alternateName}\n- Enter a different name (provide first and last name)`;
  for(const mode of ['notes','task','escalation']){
    const before=calls.length;
    await render(mode,nameOnly);
    const candidate=page.getByRole('button',{name:longName,exact:true});
    assert.equal(await candidate.locator('.reply-choice-label').count(),1,'Separate the main name from its field details');
    assert.equal(await candidate.locator('.reply-choice-label').textContent(),'Alex Jordan Márquez');
    assert.equal(await candidate.locator('.reply-choice-detail').textContent(),'first name: Alex Jordan; last name: Márquez');
    for(const width of [390,1024,1280])for(const theme of ['light','dark']){
      await page.setViewportSize({width,height:1000});
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      const layout=await candidate.evaluate(button=>{
        const group=button.closest('fieldset'),buttons=[...group.querySelectorAll('button')];
        const boxes=buttons.map(el=>el.getBoundingClientRect());
        const title=button.querySelector('.reply-choice-label').getBoundingClientRect();
        const detail=button.querySelector('.reply-choice-detail').getBoundingClientRect();
        return {stacked:boxes.every((box,i)=>!i||box.top>=boxes[i-1].bottom+7),
          aligned:boxes.every(box=>Math.abs(box.left-boxes[0].left)<1&&Math.abs(box.width-boxes[0].width)<1),
          detailBelow:detail.top>=title.bottom,
          clipped:buttons.some(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1),
          fontSize:getComputedStyle(button).fontSize};
      });
      assert.equal(layout.stacked,true,`${mode}/${width}/${theme}: one name choice per row with a consistent gap`);
      assert.equal(layout.aligned,true,'Name choices have matching left edges and widths');
      assert.equal(layout.detailBelow,true,'The exact first/last split appears below the main name');
      assert.equal(layout.clipped,false,'Names and field details remain readable without clipping');
      assert.equal(layout.fontSize,'14px');
      if(mode==='task'&&process.env.NAME_CHOICES_SCREENSHOT)await page.locator('#workflow-panel').screenshot({path:process.env.NAME_CHOICES_SCREENSHOT.replace('.png',`-${width}-${theme}.png`)});
    }
    await candidate.click();
    assert.equal(calls.length,before,'Reformatting a name choice never submits it automatically');
    await submit.click();await page.waitForFunction(()=>runInFlight);
    assert.match(calls.at(-1).query,new RegExp(longName),'The original answer is transported unchanged');
    finish();await page.waitForFunction(()=>!runInFlight);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: labeled first/last entry, stacked name choices with separate field details, unchanged answers, exact LLC preservation, independent identity/email, explicit submit, required fields, choice reversal, cross-caller/stale/double-click guards and full-size light/dark responsive layout in Notes, retained Merge and Escalations.');
}finally{finish?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
