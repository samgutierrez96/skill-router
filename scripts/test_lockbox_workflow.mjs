// Synthetic form handoff only: separate headless browser, no live case/actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
let finishPost;
const assets=new Set(['index.html','sidebar.css','sidebar.js','theme.css','theme.js',
  'automatic-corrections.js','history-view.js','conversation-view.js','thread-rail.js',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    requests.push({path,body:raw});
    res.setHeader('Content-Type','application/json');
    if(path==='/api/run'){finishPost=reply=>res.end(JSON.stringify(reply));return;}
    res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[],notes_chat:{id:'fixture',ready:true}}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/');
  await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const note='```\nProperty Address: 123 Example Ln, Example, SC 29000\n\nReason for Call: Agent called about lockbox access.\n\nCustomer Concerns: Needs help after closing.\n\nSolution Offered: Prepared workflow fields only.\n\nFollow Up Link:\n```';
  const lockboxFields=[['Flip Token or Address','123 Example Ln, Example, SC 29000'],
    ['Context','Agent called requesting help with the lockbox code following closing.\nPlease help confirm the next step.']];
  const cases=[
    {name:'Lockbox Helper',channel:'lockbox-help',fields:lockboxFields,
      manual:'The What do you need help with? dropdown requires manual selection in Slack; its options are not verified.'},
    {name:'Example Intake',channel:'synthetic-unlisted-workflow',
      fields:[['Case Reference','SYNTHETIC-001'],['Details','Please review the synthetic request.\nOnly supplied facts are included.']],
      manual:'The Category dropdown requires manual selection in Slack; its options are not verified.'},
  ];
  for(const {name,channel,fields,manual}of cases){
  const destination='Open '+name+' in #'+channel+'.';
  const ticket=note+'\n\n--- WORKFLOW TICKET ---\n\nOpen **'+name+'** in **#'+channel+'**.\n\n'
    +fields.map(([label,value])=>'**'+label+'**\n\n```text\n'+value+'\n```').join('\n\n')
    +'\n\nTicket prepared, not submitted; OpsHub note not posted. '+manual;
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({ticket,theme})=>{
      activeTicket=null;workflowMode.value='xa-quick-slack';output.className='output visible';
      document.documentElement.dataset.theme=theme;renderOutput(ticket,'xa-quick-slack');
    },{ticket,theme});
    assert.equal(await page.locator('.workflow-ticket-destination').innerText(),destination);
    assert.deepEqual(await page.locator('.workflow-ticket-fields .copy-card h2').allTextContents(),fields.map(([label])=>label));
    assert.doesNotMatch(await page.locator('.workflow-ticket-fields').innerText(),/Suggested request text/);
    for(const [label,value]of fields){
      await page.getByRole('button',{name:'Copy '+label.toLowerCase(),exact:true}).click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),value);
    }
    assert.equal(await page.evaluate(()=>currentOutput()),note+'\n\n--- WORKFLOW TICKET ---\n\n'
      +fields.map(([label,value])=>label+'\n```\n'+value+'\n```').join('\n\n'));
    assert.match(await page.locator('.operator-context > pre').textContent(),/dropdown requires manual selection.*options are not verified/);
    await page.getByRole('button',{name:'Expand fields',exact:true}).click();
    assert.equal(await page.locator('#workflow-ticket-dialog .workflow-ticket-destination').innerText(),destination);
    assert.deepEqual(await page.locator('#workflow-ticket-dialog .copy-card h2').allTextContents(),fields.map(([label])=>label));
    await page.keyboard.press('Escape');
    await page.locator('#workflow-ticket-dialog').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  }
  const reminder='What do you need help with?: Select the appropriate dropdown option manually.';
  const pack=note+'\n\n--- WORKFLOW TICKET ---\n\nOpen **Lockbox Helper** in **#lockbox-help**.\n\n'
    +lockboxFields.map(([label,value])=>label+'\n```\n'+value+'\n```').join('\n\n')
    +'\n\n'+reminder+'\n\nTicket prepared, not submitted. OpsHub note not posted.';
  const legacy={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-original',
    needs_input:true,input_question:reminder,result:pack,
    workflow:{stage:'needs_input',question:reminder,message:'Choose an answer to continue the original request.'}};
  const original=JSON.stringify(legacy);
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({data,theme})=>{
      document.documentElement.dataset.theme=theme;displayRunResult(data,1);
    },{data:legacy,theme});
    const post=page.getByRole('button',{name:'Post it',exact:true});
    assert.equal(await post.count(),1,'Legacy manual selector gets exactly one Post it button');
    assert.equal(await post.isVisible(),true);
    assert.equal(await post.isEnabled(),true);
    assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/Select the appropriate dropdown|Your input is needed|Answer question/);
    assert.match(await page.locator('#workflow-panel').innerText(),/After submitting the ticket/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  for(const status of ['partial','needs_input']){
    await page.evaluate(data=>displayRunResult(data,1),{...legacy,status});
    assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).isEnabled(),true,
      'Legacy manual-selector-only partial results also expose posting');
  }
  assert.equal(requests.some(({path})=>path==='/api/run'),false,'Restoring the original view does not act');
  assert.equal(JSON.stringify(legacy),original,'Rendering never rewrites saved state');
  // A later response can omit the field pack but must not hide posting or
  // pretend that missing caller identity has been resolved.
  const identity={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-original',
    result:'Submitted ticket found. What is the calling agent phone number, email, or OpsHub customer link?\n\nNothing posted or sent.',
    workflow:{stage:'needs_input',workflow_ticket:true,
      question:'What is the calling agent phone number, email, or OpsHub customer link?'}};
  await page.evaluate(data=>displayRunResult(data,1),identity);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),1);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).isDisabled(),true,'Real identity gap cannot be bypassed');
  assert.match(await page.locator('#workflow-panel').innerText(),/Answer the required question/);
  assert.match(await page.locator('#workflow-question').innerText(),/calling agent/);
  assert.equal(requests.some(({path})=>path==='/api/run'),false);
  // Hydrate an older follow-up with no form flag from this workflow's own
  // prior handoff, never a different currently selected escalation.
  await page.evaluate(({legacy,identity})=>{
    requestRuns().set('synthetic-prior',{id:'synthetic-prior',route:'xa-quick-slack',state:'finished',data:legacy});
    const old={...identity,workflow:{...identity.workflow}};delete old.workflow.workflow_ticket;
    displayRunResult(old,1);
  },{legacy,identity});
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).isDisabled(),true);
  await page.evaluate(data=>displayRunResult({...data,workflow_id:'unrelated-workflow',
    workflow:{stage:'needs_input',question:'Which caller is this?'}},1),identity);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0,
    'An unrelated saved form never supplies this workflow metadata');
  await page.evaluate(()=>requestRuns().delete('synthetic-prior'));
  await page.evaluate(data=>displayRunResult(data,1),legacy);
  await page.locator('#query').fill('Keep this unsent text');
  await page.getByRole('button',{name:'Post it',exact:true}).evaluate(button=>{window.oldPostButton=button;button.click();button.click();});
  await page.waitForFunction(()=>runInFlight);
  await page.waitForTimeout(20);
  const posts=requests.filter(({path})=>path==='/api/run');
  assert.equal(posts.length,1,'Duplicate click starts only one request');
  const payload=JSON.parse(posts[0].body);
  assert.equal(payload.workflow_id,'synthetic-original');
  assert.equal(payload.workflow_action,'post_note');
  assert.equal(payload.workflow_route,'xa-quick-slack');
  assert.equal(payload.query,'Post OpsHub note','Button uses the retained action, not unsent composer text');
  const slack='https://example.slack.com/archives/CSYNTHETIC/p1234567890123456';
  const receipt={note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body:note};
  finishPost({status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-original',result:note,
    workflow:{stage:'complete',slack_url:slack,posted_note:receipt,posted_notes:[receipt]}});
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.getByRole('button',{name:'Post it',exact:true}).count(),0,'Confirmed completion removes posting action');
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent text');
  await page.evaluate(()=>window.oldPostButton.click());
  assert.equal(requests.filter(({path})=>path==='/api/run').length,1,'Detached posting button is stale');
  await page.evaluate(()=>{
    renderOutput('```\nSynthetic ordinary Slack message.\n```','xa-quick-slack',false);
  });
  assert.equal(await page.locator('.workflow-ticket').count(),0,'Ordinary message output does not inherit a prior workflow form');
  assert.equal(requests.some(({path})=>/zendesk-(submit|notes)/.test(path)),false,'Escalation controls never submit a Zendesk ticket');
  assert.deepEqual(errors,[]);
  console.log('PASS: Form handoffs, legacy manual-selector Post it recovery, visible identity-blocked posting, original-workflow binding, duplicate/stale controls, completion and unsent text in light/dark desktop/mobile.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
