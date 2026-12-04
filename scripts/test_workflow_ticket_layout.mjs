// Fictional records in a fresh headless browser. Never use the running app,
// working Chrome, saved customer data, models, or external connectors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const fields=[['Property Address','123 Example Ln, Example, TX 75000'],
  ['Request Details','The seller called to cancel the synthetic appointment. The appointment was canceled; please notify the assigned agent.']];
const note='```\nProperty Address: 123 Example Ln, Example, TX 75000\n\nReason for Call: Synthetic appointment request.\n\nCustomer Concerns: Unable to attend.\n\nSolution Offered: Prepared fields; nothing submitted.\n\nFollow Up Link:\n```';
const ticket=note+'\n\n--- WORKFLOW TICKET ---\n\nOpen **Example Intake** in **#synthetic-intake**.\n\n'
  +fields.map(([label,value])=>label+'\n```\n'+value+'\n```').join('\n\n')
  +'\n\nTicket prepared, not submitted. OpsHub note remains unposted.';
const data={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-ticket-layout',result:ticket,
  workflow:{stage:'prepared',workflow_ticket:true,
    message:'Workflow ticket prepared. After submitting it, click Post OpsHub note.'}};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){
    res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;
  }
  if(!path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):{};calls.push({path,body});
  assert.notEqual(path,'/api/run','Viewing or copying must not continue a workflow');
  assert.notEqual(path,'/api/escalation-workflows','Viewing or copying must not post or verify');
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[],
    notes_chat:{id:'synthetic-notes',ready:true}}));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.TicketSubmit?.instance);
  for(const theme of ['light','dark'])for(const [width,height]of [[1463,697],[1000,620],[640,500],[390,640],[320,568]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>(document.documentElement.dataset.navigation==='expanded')===matchMedia('(min-width:1101px)').matches);
    await page.evaluate(()=>Promise.all(document.querySelector('main.app-shell').getAnimations()
      .filter(animation=>animation.effect.getTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{}))));
    await page.evaluate(({data,theme})=>{
      document.documentElement.dataset.theme=theme;chooseWorkspace('xa-quick-slack');displayRunResult(data,1);
      document.querySelector('.conversation-body').scrollTop=0;
    },{data,theme});
    const frozen=await page.evaluate(()=>currentOutput());
    const status=await page.locator('#workflow-panel').boundingBox();
    if(width>=1000)assert.ok(status.height<=100,`Ticket status should leave room to read (${status.height}px)`);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/not submitted.*unposted/s);
    const grid=await page.locator('#output .workflow-ticket-fields').boundingBox();
    const details=await page.locator('#output [data-deliverable="workflow-field"]').nth(1).boundingBox();
    assert.ok(Math.abs(details.width-grid.width)<3,'Request paragraphs get the full reading width, not a squeezed half-card');
    await page.getByRole('button',{name:'Ticket fields',exact:true}).click();
    const dialog=page.locator('#workflow-ticket-dialog');
    const box=await dialog.boundingBox();
    if(width>=1000)assert.ok(box.width>=850,`Expanded copy view should use available width (${box.width}px)`);
    assert.ok(box.y>=8&&box.y+box.height<=height-8,'Expanded view stays inside a short window');
    assert.equal(await dialog.getByRole('button',{name:'Copy property address',exact:true}).evaluate(el=>el===document.activeElement),true);
    assert.deepEqual(await dialog.locator('.copy-card > pre').allTextContents(),fields.map(([,value])=>value));
    if(theme==='light'&&width===1463||theme==='dark'&&width===390){
      const path=await artifactPath(`ticket-fields-expanded-${theme}-${width}.png`);await page.screenshot({path});console.log('PREVIEW '+path);
    }
    for(const [label,value]of fields){
      await dialog.getByRole('button',{name:'Copy '+label.toLowerCase(),exact:true}).click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),value,'Copy retains the exact field, with no display numbering');
    }
    await dialog.getByRole('button',{name:'Copy all fields',exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),fields.map(([label,value])=>label+':\n'+value).join('\n\n'));
    assert.equal(await dialog.locator('[data-workflow-action]').count(),0,'Copy view has no send/post control');
    assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    assert.equal(await page.getByRole('button',{name:'Ticket fields',exact:true}).evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.evaluate(()=>currentOutput()),frozen,'Layout and copying preserve the full draft');
    if(theme==='light'&&width===1463){
      await page.locator('.conversation-body').evaluate(el=>el.scrollTop=0);
      const path=await artifactPath('ticket-fields-overview.png');await page.screenshot({path});console.log('PREVIEW '+path);
    }
  }
  // Concrete connection/action blockers are never mistaken for repetitive help.
  const blocked={...data,workflow:{...data.workflow,message:'OpsHub connection expired. Reconnect before posting this note.'}};
  await page.evaluate(data=>displayRunResult(data,1),blocked);
  assert.equal(await page.locator('#workflow-message').isVisible(),true);
  assert.match(await page.locator('#workflow-message').innerText(),/connection expired/);
  // Many fields and a long URL share one scrolling body. The modal's controls
  // stay reachable and neither rendering nor copying can imply submission.
  await page.setViewportSize({width:1000,height:500});
  const longFields=[...fields,['Reference','https://example.invalid/'+'synthetic-reference-'.repeat(50)],
    ['Details','Synthetic multiline detail.\n'.repeat(60)],['Inform (optional)','']];
  const longTicket=note+'\n\n--- WORKFLOW TICKET ---\n\n'
    +longFields.map(([label,value])=>label+'\n```\n'+value+'\n```').join('\n\n');
  await page.evaluate(data=>displayRunResult(data,1),{...data,result:longTicket});
  await page.getByRole('button',{name:'Ticket fields',exact:true}).click();
  const longDialog=page.locator('#workflow-ticket-dialog');
  assert.equal(await longDialog.locator('.ticket-submit-modal-scroll').evaluate(el=>el.scrollHeight>el.clientHeight),true);
  for(const name of ['Close','Copy all fields'])assert.equal(await longDialog.getByRole('button',{name,exact:true}).evaluate(el=>{
    const r=el.getBoundingClientRect();return r.y>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),true,'Modal actions stay visible outside the long scrolling body');
  assert.equal(await longDialog.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  await longDialog.getByRole('button',{name:'Copy all fields',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),longFields.map(([label,value])=>label+':\n'+value).join('\n\n'));
  await page.keyboard.press('Escape');
  await page.evaluate(note=>displayRunResult({status:'finished',route:'xa-notes',notes_chat:{id:'synthetic-notes',ready:true},result:note},1),note);
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-ticket-fields'),'false','Another workflow cannot inherit the compact ticket state');
  assert.deepEqual(errors,[]);
  console.log('PASS: roomy ticket paragraphs, compact status, expanded exact-copy view, keyboard/focus, two themes/five sizes and no workflow actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
