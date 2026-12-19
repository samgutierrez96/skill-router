// Fresh headless browser + fictional loopback records only. No production app,
// connected systems, model calls, external sends or saved customer examples.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const Destination=require('../escalation-destination.js');
const lead='Escalate this ticket to the escalations workflow.';
assert.match(Destination.query({lead,destination:'#synthetic-channel',details:'Keep my words.'}),/Escalate to #synthetic-channel.*Keep my words\.[\s\S]*Draft only/s);
assert.doesNotMatch(Destination.query({lead}),/Escalate to|hsa/i);
assert.throws(()=>Destination.query({lead,destination:'one\ntwo'}),/one channel/);
assert.throws(()=>Destination.query({lead,destination:'<@UFAKE117|Avery Example>'}),/one channel/);
assert.equal(Destination.same({ticket_id:'1'},{ticket_id:'2'}),false);
const ids=['5123456','5123457'],calls=[],errors=[];
let directoryFails=false,revision=1,expectedId=ids[0];
const directory=['#synthetic-closed-homes','#synthetic-hsa'];
const chat=ticket_id=>({ticket_id,context_version:`version-${ticket_id}-${revision}`,running:false,turns:[]});
const runs=ids.map(ticketId=>({id:`saved-${ticketId}`,route:'zendesk',ticketId,state:'finished',createdAt:1,updatedAt:1,
  query:`Ticket #${ticketId}`,data:{status:'finished',route:'zendesk',ticket_id:ticketId,result:'Synthetic saved ticket.'}}));
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const part of req)raw+=part;const body=raw?JSON.parse(raw):{};calls.push({path,body});
    let data={status:'finished',actions:[],tickets:[]};
    if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:ids.map(chat)});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:ids.map(chat),ticket_chat:body.ticket_id?chat(body.ticket_id):undefined});
    else if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',ready:true};
    else if(path==='/api/employee-search')data.people=[{id:'UFAKE117',name:'Avery Example',title:'Fixture Advisor',handle:'avery'}];
    else if(path==='/api/channel-search')data.channels=body.channel?['fixture-public']:['fixture-joined'];
    else if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true,
      ticket_escalation_request_boundary_v2:true,ticket_thread_updates_v1:true});
    else if(path==='/api/escalation-destinations') {
      if(directoryFails){res.writeHead(409,{'Content-Type':'application/json'});res.end('{}');return;}
      Object.assign(data,{source_verified:true,destinations:directory,source_revision:'fixture',
        people:[{id:'UFAKE118',name:'Sydney Sample',title:'Example Advisor'}]});
    } else if(path==='/api/zendesk-status')data.tickets=(body.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
    else if(path==='/api/zendesk-review'&&body.action==='read')data.ticket={ticket_id:body.ticket_id,status:'open',requester_id:42,
      incoming_id:101,checked_at:Date.now()/1000,latest_customer_message:{id:101,author_id:42,body:'Fictional closed-sale record request.'}};
    else if(path==='/api/run') {
      assert.equal(body.workflow_route,'xa-quick-slack');assert.equal(body.ticket_id,undefined);
      assert.deepEqual(body.ticket_escalation,{ticket_id:expectedId,context_version:`version-${expectedId}-${revision}`});
      Object.assign(data,{status:'partial',route:'xa-quick-slack',ticket_escalation:body.ticket_escalation,workflow_id:'fixture-escalation-'+calls.length,
        workflow:{stage:'needs_input',question:'Which fictional owner is intended?'},result:'Which fictional owner is intended?'});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1440,height:900}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().size===2);
  const open=()=>page.evaluate(()=>showRequest('saved-5123456'));
  const count=()=>calls.filter(call=>call.path==='/api/run').length;
  await open();await page.locator('#query').fill('Preserve this unsent detail.');
  await page.locator('#ticket-escalate').click();
  const dialog=page.locator('#escalation-destination'),choice=dialog.locator('select').first();
  await dialog.getByText(/Saved channels are choices/).waitFor();
  assert.equal(count(),0);assert.equal(await dialog.getByLabel('Action',{exact:true}).inputValue(),'draft');
  for(const width of [1440,390])for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height:800});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    assert.equal(await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).isVisible(),true);
    if(process.env.ESCALATION_REVIEW_SCREENSHOTS)await page.screenshot({path:await artifactPath(`destination-${width}-${theme}.png`)});
  }
  const custom=async value=>{
    await choice.selectOption('custom');
    await dialog.getByLabel('Channel, team or person',{exact:true}).fill(value);
  };
  await custom('#fix');
  const field=dialog.locator('#escalation-destination-custom');
  await dialog.getByRole('option',{name:/fixture-joined/}).click({timeout:4000});
  assert.equal(await field.inputValue(),'#fixture-joined');
  assert.equal(count(),0);
  await custom('#synthetic-cancel');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');assert.equal(count(),0);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent detail.');
  await page.locator('#ticket-escalate').click();await choice.selectOption('#synthetic-closed-homes');
  await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight&&[...requestRuns().values()].some(run=>run.route==='xa-quick-slack'));
  assert.equal(count(),1);const sent=calls.find(call=>call.path==='/api/run').body;
  assert.match(sent.query,/Escalate to #synthetic-closed-homes/);assert.match(sent.query,/Preserve this unsent detail/);
  assert.match(sent.query,/Draft only; do not send or post/);assert.equal(sent.escalation_mode,'draft');
  assert.equal(await page.locator('#ticket-email-next').isVisible(),false,'A pending identity/routing question stays primary');
  await open();await page.locator('#ticket-escalate').click();await dialog.waitFor();
  await custom('#synthetic-stale');
  await page.evaluate(()=>{requestRuns.ticketHistory.find(chat=>chat.ticket_id==='5123456').context_version='changed';});
  await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).click();
  assert.equal(count(),1);assert.match(await dialog.textContent(),/changed.*Nothing was started/s);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  // Restoring a fixture snapshot is not a live repair or workflow action.
  await page.evaluate(()=>{requestRuns.ticketHistory.find(chat=>chat.ticket_id==='5123456').context_version='version-5123456-1';});
  directoryFails=true;await page.locator('#ticket-escalate').click();
  await dialog.getByText(/Saved channel choices are unavailable/).waitFor();
  assert.equal(await choice.locator('option').count(),2,'No stale cached directory on verification failure');
  await choice.selectOption('custom');await dialog.getByLabel('Channel, team or person',{exact:true}).fill('Test Team');
  await dialog.getByLabel('Action',{exact:true}).selectOption('send_and_post');
  await dialog.getByRole('button',{name:'Send escalation + post note',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(count(),2);assert.match(calls.filter(call=>call.path==='/api/run').at(-1).body.query,/Escalate to Test Team[\s\S]*Send and post it/);
  directoryFails=false;
  const reopen=async(id=ids[0])=>{
    await page.evaluate(id=>showRequest('saved-'+id),id);
    await page.locator('#ticket-escalate').click();
    await dialog.getByText(/Saved channels are choices/).waitFor();
    assert.equal(await choice.inputValue(),'auto');
  };
  await reopen();
  assert.equal(await choice.locator('option').count(),4,'No canceled, stale or team shortcuts');
  await custom(' #Synthetic-New ');
  await dialog.getByLabel('Action',{exact:true}).selectOption('draft');
  await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(count(),3);
  await page.reload();await page.waitForFunction(()=>requestRuns().size===2);
  await reopen(ids[1]);
  assert.deepEqual(await choice.locator('optgroup[label="Saved in this browser"] option').allTextContents(),['#synthetic-new']);
  await choice.selectOption('#synthetic-new');
  assert.equal(count(),3,'Reopening or choosing a shortcut never starts work');
  expectedId=ids[1];
  await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(count(),4);
  const reused=calls.filter(call=>call.path==='/api/run').at(-1).body;
  assert.equal(reused.ticket_escalation.ticket_id,ids[1]);
  assert.match(reused.query,/Escalate to #synthetic-new\.[\s\S]*Draft only/);
  assert.doesNotMatch(reused.query,/Preserve this unsent detail/);
  directory.push('#synthetic-new');
  expectedId=ids[0];
  await reopen();
  assert.equal(await choice.locator('option[value="#synthetic-new"]').count(),1,'Directory supersedes personal shortcut');
  assert.equal(await choice.locator('optgroup[label="Saved in this browser"]').count(),0);
  assert.equal(count(),4);
  await custom('S');
  assert.equal(await dialog.getByRole('option',{name:/Sydney Sample/}).isVisible(),true);
  await field.press('Tab');assert.equal(await field.inputValue(),'Sydney Sample');
  assert.equal(count(),4);
  await field.fill('Avery Ex');
  await dialog.getByRole('option',{name:/Avery Example/}).waitFor({timeout:4000});
  await field.press('Tab');assert.equal(count(),4);
  assert.equal(await field.inputValue(),'Avery Example');
  await dialog.getByLabel('Action',{exact:true}).selectOption('draft');
  await dialog.getByRole('button',{name:'Prepare escalation',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(count(),5);
  const person=calls.filter(c=>c.path==='/api/run').at(-1).body;
  assert.match(person.query,/Escalate to Avery Example\.[\s\S]*Draft only/);
  assert.doesNotMatch(JSON.stringify(person),/UFAKE117|<@/);
  assert.deepEqual(errors,[]);
  console.log('PASS: destination review, saved custom channels across reload and ticket changes, deduplication, explicit actions, preserved composer, cancellation, narrow/dark layout, stale context and failed directory; fixture-only workflows.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
