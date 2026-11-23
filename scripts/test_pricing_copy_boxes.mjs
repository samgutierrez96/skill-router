// Real renderer and submission guards; synthetic HTTP only, no customer actions.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await (const chunk of req)raw+=chunk;
    requests.push({path,action:raw?JSON.parse(raw).action:null});res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[],notes_chat:{id:'fixture',ready:true}}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','sidebar.css','sidebar.js','theme.css','theme.js','automatic-corrections.js','history-view.js','conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const labels=['Flip Token','Full Address','Admin Link','Question Type','Question'];
  const values=['SYNTHETICFLIP','123 Example Ln, Example, SC 29000','https://admin.example.invalid/verified-offer','Additional Info for Review','Review the synthetic home detail.\nSecond line is preserved.'];
  const combined='```\n'+labels.map((label,i)=>label+':\n'+values[i]).join('\n\n')+'\n```';
  const separate=labels.map((label,i)=>label+'\n```\n'+values[i]+'\n```').join('\n\n');
  const pair='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
  const render=async (text,route='zendesk')=>{
    await page.evaluate(({text,route})=>{activeTicket=route==='zendesk'?'5123456':null;workflowMode.value=route;output.className='output visible';renderOutput(text,route);},{text,route});
    await page.waitForFunction(()=>document.querySelectorAll('#output .copy-card').length>0);
  };
  for(const text of [combined,separate]){
    await render(text);
    assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),labels);
    assert.deepEqual(await page.locator('#output .copy-card > pre').allTextContents(),values);
    assert.equal(await page.locator('.ticket-submit-panel,.private-note-panel').count(),0,'Pricing fields cannot be submitted as Zendesk replies/notes');
    await page.getByRole('button',{name:'Copy full address',exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),values[1]);
    assert.equal(await page.evaluate(()=>currentOutput()),separate,'Serialized fields retain their labels');
  }
  await render(pair+'\n\n'+separate);
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),['Customer reply','Internal note',...labels]);
  await page.locator('.ticket-submit-panel').waitFor();
  assert.equal(await page.locator('.composer-area .ticket-submit-panel').count(),1,'Only the verified reply/note pair gets a docked submission surface');
  assert.equal(await page.locator('[data-deliverable="pricing-field"] .ticket-submit-panel').count(),0);
  await render('```\nFlip Token:\nThis is not a complete Pricing form.\n```');
  assert.equal(await page.locator('#output .copy-card').count(),1,'Partial/misleading field labels are not split');
  const note='```\nProperty Address: 123 Example Ln, Example, SC 29000\n\nReason for Call: Synthetic denial question.\n\nCustomer Concerns: Reason unknown.\n\nSolution Offered: Prepared workflow fields only.\n\nFollow Up Link:\n```';
  const formLabels=['Owner','Address','Escalation Type','Context','Inform (optional)'];
  const formValues=['Example Owner','123 Example Ln, Example, SC 29000','Offer Submission','Please review the synthetic denial.\nCause is unverified.',''];
  const form=note+'\n\n--- WORKFLOW TICKET ---\n\n'+formLabels.map((label,i)=>'**'+label+'**\n\n```text\n'+formValues[i]+'\n```').join('\n\n');
  await render(form,'xa-quick-slack');
  const expand=page.getByRole('button',{name:'Expand fields',exact:true});
  await expand.click();
  const expanded=page.locator('#workflow-ticket-dialog');
  assert.equal(await expanded.getByRole('button',{name:'Copy owner',exact:true}).evaluate(el=>el===document.activeElement),true,'Expanded fields start keyboard focus on the first Copy');
  await expanded.getByRole('button',{name:'Copy all fields',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),formLabels.map((label,i)=>label+':\n'+formValues[i]).join('\n\n'),'Copy all retains ordered labels, empty values and line breaks');
  await page.keyboard.press('Escape');
  await expanded.waitFor({state:'detached'});
  assert.equal(await expanded.count(),0,'Escape dismisses and removes the fields dialog');
  assert.equal(await expand.evaluate(el=>el===document.activeElement),true,'Closing returns focus to the originating shortcut');
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),[...formLabels,'OpsHub note']);
  assert.deepEqual((await page.locator('#output .copy-card > pre').allTextContents()).slice(0,5),formValues);
  await page.getByRole('button',{name:'Copy address',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),formValues[1]);
  const serialized=await page.evaluate(()=>currentOutput());
  await render(serialized,'xa-quick-slack');
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),[...formLabels,'OpsHub note']);
  assert.equal(await page.evaluate(()=>currentOutput()),serialized,'Visual field-first order preserves note-first source serialization');
  assert.equal(await page.locator('.workflow-ticket-note').getAttribute('open'),null,'OpsHub note starts collapsed');
  await page.locator('.workflow-ticket-note > summary').click();
  assert.equal(await page.getByRole('button',{name:'Copy opshub note',exact:true}).isVisible(),true,'Note remains copyable on demand');
  const destination='Open **Example App Escalation** in **#example-app-escalations**.';
  const blocker='Not posted. The workflow ticket must be submitted manually. Nothing sent or posted.';
  const ticket=note+'\n\n--- WORKFLOW TICKET ---\n\n'+destination+'\n\n'
    +formLabels.map((label,i)=>'**'+label+'**\n\n```text\n'+formValues[i]+'\n```').join('\n\n')+'\n\n'+blocker;
  for(const theme of ['light','dark']) for(const [width,height] of [[1463,697],[900,720],[390,640],[640,500]]) {
    await page.setViewportSize({width,height});
    // The media-query callback and its finite grid animation must finish
    // before measuring the approved first-Copy reachability requirement.
    await page.waitForFunction(()=>(document.documentElement.dataset.navigation==='expanded')
      === matchMedia('(min-width:1101px)').matches);
    await page.evaluate(()=>Promise.all(document.querySelector('main.app-shell').getAnimations()
      .filter(animation=>animation.effect.getTiming().iterations!==Infinity)
      .map(animation=>animation.finished.catch(()=>{}))));
    await page.evaluate(({ticket,theme})=>{
      document.documentElement.dataset.theme=theme;chooseWorkspace('xa-quick-slack');
      displayRunResult({status:'finished',route:'xa-quick-slack',result:ticket,workflow_id:'synthetic-ticket',
        workflow:{stage:'uncertain',message:'Verify current state before retrying.'}},1);
      document.querySelector('.conversation-body').scrollTop=0;
    },{ticket,theme});
    assert.equal(await page.locator('.workflow-ticket-destination').textContent(),'Open Example App Escalation in #example-app-escalations.');
    assert.match(await page.locator('[data-workflow-blocker]').textContent(),/must be submitted manually.*Nothing sent or posted/s);
    assert.doesNotMatch(await page.locator('[data-workflow-blocker]').textContent(),/WORKFLOW TICKET|Example App Escalation|Full Address|Inform \(optional\)/,'Blocker does not repeat form labels or destination');
    assert.equal(await page.locator('.operator-context').getAttribute('open'),null);
    assert.equal(await page.locator('.workflow-ticket-note').getAttribute('open'),null);
    assert.equal(await page.locator('#output').evaluate(el=>el.classList.contains('multi')),true,'A blocker preserves the structured output layout');
    const inset=await page.locator('#output').evaluate(el=>{
      const outer=el.getBoundingClientRect(),heading=el.querySelector('.workflow-ticket > h2').getBoundingClientRect();
      return heading.left-outer.left;
    });
    assert.ok(inset>=14,'Ticket heading has breathing room inside the reading surface');
    const firstField=await page.locator('.workflow-ticket-fields .copy-card').first().boundingBox();
    if(width>1200) assert.ok(firstField.height<=90,`Compact short field avoids tall toolbar: ${firstField.height}px`);
    if(process.env.TICKET_FIELDS_SCREENSHOT && width===1463) {
      await page.screenshot({path:process.env.TICKET_FIELDS_SCREENSHOT.replace('.png',`-${theme}.png`)});
    }
    if(process.env.TICKET_FIELDS_SCREENSHOT && width===390) await page.screenshot({path:'/tmp/router-ticket-fields-mobile.png'});
    if(width>700) assert.equal(await page.locator('.workflow-ticket-fields .copy-card').first().getByRole('button',{name:'Copy owner',exact:true}).evaluate(el=>{
      const r=el.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
      return r.top>=reader.top&&r.bottom<=reader.bottom&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),true,`${theme} ${width}x${height}: First Copy is reachable without scrolling: ${JSON.stringify(firstField)}`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('.workflow-ticket-fields').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),width<=700?1:2);
    const writesBefore=requests.filter(row=>row.path==='/api/run').length;
    await page.getByRole('button',{name:'Ticket fields',exact:true}).click();
    const dialog=page.locator('#workflow-ticket-dialog');
    assert.equal(await dialog.evaluate(el=>el.open),true,'Fixed ticket shortcut opens without scrolling the result');
    assert.deepEqual(await dialog.locator('.copy-card h2').allTextContents(),formLabels);
    await dialog.getByRole('button',{name:'Copy owner',exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),formValues[0]);
    if(process.env.TICKET_FIELDS_SCREENSHOT && (width===1463 || width===390)) await page.screenshot({path:`/tmp/router-ticket-dialog-${theme}-${width}.png`});
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(requests.filter(row=>row.path==='/api/run').length,writesBefore,'Opening/copying/closing fields is read-only');
  }
  // Screenshot-shaped fields, long unbroken links/labels, and real text bounds.
  // No customer data or operational endpoints are used by this fixture.
  const wrappedFields=[
    ['Full Address','123 Example Ln, Example, MI 49000'],
    ['OpsHub Link','https://opshub.example.invalid/property/'+ 'synthetic-record-'.repeat(18)],
    ['Escalation/Feedback/Question','Please review the synthetic assessment and confirm the next step. '.repeat(6)],
    ['SyntheticUnbrokenFieldLabel'.repeat(4),'A synthetic field with a long label.'],
  ];
  const wrappedTicket=note+'\n\n--- WORKFLOW TICKET ---\n\n'+destination+'\n\n'
    +wrappedFields.map(([label,value])=>'**'+label+'**\n\n```text\n'+value+'\n```').join('\n\n')+'\n\n'+blocker;
  for(const theme of ['light','dark']) for(const width of [1463,1157,900,700,390,320]) {
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({wrappedTicket,theme})=>{
      document.documentElement.dataset.theme=theme;chooseWorkspace('xa-quick-slack');
      displayRunResult({status:'finished',route:'xa-quick-slack',result:wrappedTicket,
        workflow_id:'synthetic-wrapping',workflow:{stage:'uncertain',message:'Verify current state before retrying.'}},1);
    },{wrappedTicket,theme});
    const overflow=await page.locator('.workflow-ticket-fields').evaluate(grid=>{
      const failures=[];
      for(const card of grid.querySelectorAll('.copy-card')) {
        const box=card.getBoundingClientRect();
        if(card.scrollWidth>card.clientWidth+1) failures.push('card overflow');
        for(const el of card.querySelectorAll('h2,pre,.card-buttons')) {
          const range=document.createRange();range.selectNodeContents(el);
          for(const rect of range.getClientRects()) if(rect.width && (rect.left<box.left+12 || rect.right>box.right-12)) failures.push(el.tagName+' outside card inset');
        }
      }
      return failures;
    });
    assert.deepEqual(overflow,[],`${theme} ${width}px: labels, links, copy controls and text stay inside card padding`);
    assert.deepEqual(await page.locator('.workflow-ticket-fields .copy-card > pre').allTextContents(),wrappedFields.map(([,value])=>value),'Wrapping never changes copyable text');
    assert.equal(await page.locator('#output').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Reading surface has no horizontal overflow');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.TICKET_FIELDS_SCREENSHOT && [1157,390].includes(width)) await page.screenshot({path:`/tmp/router-ticket-wrapping-${theme}-${width}.png`});
  }
  await page.setViewportSize({width:1463,height:900});
  await page.evaluate(ticket=>displayRunResult({status:'finished',route:'xa-quick-slack',result:ticket,
    workflow_id:'synthetic-ticket',workflow:{stage:'uncertain',message:'Verify current state before retrying.'}},1),ticket);
  await page.getByRole('button',{name:'Copy owner',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),formValues[0]);
  const beforeEdit=await page.evaluate(()=>currentOutput());
  await page.getByLabel('More actions for owner',{exact:true}).click();
  await page.locator('.workflow-ticket-fields .copy-card').first().getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Edit owner',{exact:true}).fill('Updated Synthetic Owner');
  assert.match(await page.evaluate(()=>currentOutput()),/Owner\n```\nUpdated Synthetic Owner/);
  assert.ok(beforeEdit.startsWith('```\nProperty Address:'),'Source corrections keep the note first');
  await page.getByRole('button',{name:'Ticket fields',exact:true}).click();
  await page.locator('#workflow-ticket-dialog').getByRole('button',{name:'Copy owner',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Updated Synthetic Owner','Ticket view copies current edits, not an old field value');
  await page.locator('#workflow-ticket-dialog').getByRole('button',{name:'Copy all fields',exact:true}).click();
  assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).startsWith('Owner:\nUpdated Synthetic Owner'),'Copy all also uses current edits');
  assert.equal(await page.locator('.ticket-submit-panel,.private-note-panel').count(),0,'Workflow fields cannot expose customer action controls');
  await render(pair);
  assert.equal(await page.locator('#workflow-ticket-dialog').count(),0,'Replacing the output closes stale ticket fields');
  assert.equal(await page.locator('.workflow-ticket').count(),0,'Ordinary Zendesk drafts do not inherit ticket form layout');
  assert.equal(requests.some(({path,action})=>/zendesk-(submit|notes)/.test(path)&&!['options','receipts'].includes(action)),false,'Rendering never sends or posts');
  assert.deepEqual(errors,[]);
  console.log('PASS: Pricing/workflow fields, field-first ticket layout, visible destination/blocker, collapsed context/note, source-ordered serialization, exact copy/edit, light/dark/narrow layouts and submission isolation.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
