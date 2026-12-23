// Isolated browser and invented profiles only. No remote services or customer threads.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createServer} from './browser_fixture.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const assist=require('../typing-assist.js');
for(const t of ['seller Avery','do not escalate to Avery','do not escalate to #channel','escalate to hsa',
  'escalate to closing team','escalate to Avery\n555-555-0123','escalate to a@example.invalid'])
  assert.equal(assist.target(t),null,t);
assert.equal(assist.target('escalate to Showami').channel,'showami');
assert.equal(assist.target('showami',true).channel,'showami');
assert.equal(assist.target('seller called about Showami'),null);
assert.equal(assist.target('do not escalate to showami'),null);
assert.equal(assist.target('escalate @O’Ne').name,'O’Ne');
assert.equal(assist.target('Escalate to Al Martín').name,'Al Martín');
assert.equal(assist.target('Escalate to #').channel,'');
assert.equal(assist.target('Escalate support-fi').channel,'support-fi');
assert.equal(assist.target('escalate to channel supp').channel,'supp');
assert.equal(assist.target('escalate to <@UFAKE111|Avery Example> in #fi').channel,'fi');
assert.equal(assist.target('escalate to Avery Example in #fi').channel,'fi');
assert.equal(assist.target('escalate to Zoë O’Neil #fi').channel,'fi');
for(const t of ['FO','IWT','OpsHub','Showami','COE','HSA','@seler','seler@example.invalid','/seler'])
  assert.equal(assist.correction(t),null);
const calls=[],errors=[],runs=[];
let localReads=0;
const server=createServer(async(req,res)=>{
  if(req.url==='/'){
    res.setHeader('Content-Type','text/html');
    res.end(await readFile(new URL('../index.html',import.meta.url)));return;
  }
  if(!req.url.startsWith('/api/')){res.writeHead(404);res.end();return;}
  const path=req.url.split('?')[0];
  let raw='';for await(const c of req)raw+=c;
  let data={status:'finished'};
  if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,xa_notes_project_native:true});
  else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
  else if(path==='/api/ticket-chats')data.tickets=[];
  else if(path==='/api/notes-chat')data.notes_chat={id:'fixture',call_id:'synthetic',ready:true};
  else if(path==='/api/escalation-destinations'){
    localReads++;
    assert.equal(req.method,'GET');assert.equal(req.url,path);
    Object.assign(data,{source_verified:true,source_revision:'fixture',
      destinations:['#ext-showami-fixture','#demo_showami','#demo-triage-team'],people:[
      {id:'UFAKE333',name:'Sydney Sample',title:'Example Advisor'},
      {id:'UFAKE444',name:'Sylvie Other',title:'Example Advisor'}]});
  }else if(path==='/api/channel-search'){
    const body=JSON.parse(raw);calls.push(body);
    if(body.channel==='showami')await new Promise(resolve=>setTimeout(resolve,300));
    data.channels=body.channel ? ['example-public','example-joined','other','showami-public','demo_showami']
      : ['example-joined','other','ext-showami-fixture','shared-showami-test'];
  }else if(path==='/api/employee-search'){
    const body=JSON.parse(raw);calls.push(body);
    if(body.name==='offline'){res.writeHead(503);res.end();return;}
    if(body.name==='slow')await new Promise(resolve=>setTimeout(resolve,600));
    data.people=body.name==='unknown'?[]:[
      {id:'UFAKE111',name:'Avery Example',title:'Fictional Advisor',handle:'first'},
      {id:'WFAKE222',name:'Avery Example',title:'Fictional Manager',handle:'second'}];
  }else if(path==='/api/run'){
    runs.push(JSON.parse(raw));
    Object.assign(data,{route:'xa-quick-slack',workflow_id:'fixture-escalation',
      workflow:{stage:'needs_input',question:'Which example profile?'},result:'Which example profile?'});
  }else if(req.method==='POST'&&path!=='/api/zendesk-review')errors.push(path);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin);
  await page.waitForFunction(()=>window.requestMacroComposer && notesChat.ready);
  const input=page.locator('#query'),options=page.locator('#request-macro-list [role=option]');
  const prefix='202-555-0123\n123 Example Lane\nseller called. ';
  for(const [word,fixed] of [['esca;la','escalate'],['seler ','seller '],['recieved','received']]){
    await input.fill(prefix+word);await input.press('Tab');
    assert.equal(await input.inputValue(),prefix+fixed);
    await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),prefix+word);
  }
  assert.equal(calls.length,0);
  await input.fill(prefix+'escalate to ');
  await page.evaluate(()=>window.TypingAssist.warmPeople());
  const timings=await input.evaluate((el,prefix)=>{
    const times=[];
    for(const fragment of ['s','sy','syd','sydney','sydney ','sydney s','syd','sa']){
      el.value=prefix+'escalate to '+fragment;
      const start=performance.now();
      el.dispatchEvent(new Event('input',{bubbles:true}));
      const list=document.querySelector('#request-macro-list');
      const labels=[...list.querySelectorAll('[role=option] span')].map(node=>node.textContent);
      if(!labels.includes('Sydney Sample') || !list.getBoundingClientRect().height ||
        getComputedStyle(list.closest('.macro-anchor')).opacity!=='1')throw Error('Missing same-frame match for '+fragment);
      if(fragment==='syd'&&labels.length!==1)throw Error('Prefix did not narrow immediately');
      times.push(performance.now()-start);
    }
    return times;
  },prefix);
  console.log('Local name matches visible in input handler (ms):',timings.map(t=>t.toFixed(1)).join(', '));
  assert.equal(localReads,1);assert.deepEqual(calls,[]);
  await input.press('Tab');assert.equal(await input.inputValue(),prefix+'escalate to Sydney Sample');
  await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),prefix+'escalate to sa');
  await input.fill(prefix+'escalate to Av');
  await input.pressSequentially('ery Ex');
  await options.filter({hasText:'Fictional Manager'}).waitFor();
  assert.deepEqual(calls,[{name:'Avery Ex'}]);
  assert.equal(await input.inputValue(),prefix+'escalate to Avery Ex');
  await input.press('ArrowDown');await input.press('ArrowDown');await input.press('Enter');
  assert.equal(await input.inputValue(),prefix+'escalate to Avery Example');
  await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),prefix+'escalate to Avery Ex');
  await page.setViewportSize({width:390,height:800});
  await input.fill('escalate av');await options.filter({hasText:'Fictional Advisor'}).waitFor();
  assert.match(await options.first().textContent(),/Manager/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await options.last().click();
  assert.equal(await input.inputValue(),'escalate to Avery Example');
  assert.match(await page.locator('#request-macro-status').textContent(),/Name inserted/);
  await input.pressSequentially(' in #exam');
  await options.filter({hasText:'#example-joined'}).click();
  assert.equal(await input.inputValue(),'escalate to Avery Example in #example-joined');
  assert.deepEqual(calls.slice(-2),[{channel:''},{channel:'exam'}]);
  await input.fill('escalate to av');await options.filter({hasText:'Fictional Advisor'}).waitFor();
  await input.press('Tab');assert.equal(await input.inputValue(),'escalate to Avery Example');
  // An old search cannot hold up local results or queue every intermediate
  // spelling behind a slow provider. Only the current text can reach Run.
  const beforeSlow=calls.length;
  await input.fill('escalate to slow');
  await page.waitForRequest(r=>r.url().endsWith('/api/employee-search')&&r.postDataJSON().name==='slow');
  await input.fill('escalate to Syd');
  assert.equal(await options.first().isVisible(),true);
  await input.press('ArrowDown');
  await page.waitForTimeout(210);
  assert.deepEqual(calls.slice(beforeSlow),[{name:'slow'}]);
  await input.fill('escalate to Sydney S');
  await input.press('ArrowDown');
  await page.waitForResponse(r=>r.url().endsWith('/api/employee-search')&&r.request().postDataJSON().name==='Sydney S');
  assert.deepEqual(calls.slice(beforeSlow),[{name:'slow'},{name:'Sydney S'}]);
  await input.press('Enter');assert.equal(await input.inputValue(),'escalate to Sydney Sample');
  await input.fill('escalate to slow');
  await page.getByText('Searching Opendoor employees…').waitFor();
  await input.press('Escape');assert.equal(await input.inputValue(),'escalate to slow');
  await input.fill('escalate to unknown');await page.getByText(/No employee match/).waitFor();
  await input.fill('escalate to offline');await page.getByText(/Employee search unavailable/).waitFor();
  await input.fill('escalate to slow');await page.getByText('Searching Opendoor employees…').waitFor();
  await page.evaluate(()=>{notesChat.call_id='another-fixture';});
  await page.waitForTimeout(750);
  assert.equal(await options.filter({hasText:'Fictional Advisor'}).isVisible(),false);
  assert.equal(await input.inputValue(),'escalate to slow');
  await input.fill(prefix+'escalate to #');
  await options.filter({hasText:'#shared-showami-test'}).waitFor();
  assert.equal(await options.count(),6);
  const lookup=page.waitForResponse(r=>r.url().endsWith('/api/channel-search')&&r.request().postDataJSON().channel==='exam');
  await input.pressSequentially('exam');
  await options.filter({hasText:'#example-public'}).waitFor();
  assert.equal(await options.count(),2);
  await lookup; // Cached results can appear before the fresh request.
  assert.deepEqual(calls.at(-1),{channel:'exam'});
  assert.equal(calls.filter(c=>c.channel==='').length,1);
  assert.match(await options.first().textContent(),/#example-joinedJoined/);
  await input.press('ArrowDown');await input.press('ArrowDown');await input.press('Enter');
  assert.equal(await input.inputValue(),prefix+'escalate to #example-public');
  await input.press('ControlOrMeta+z');
  assert.equal(await input.inputValue(),prefix+'escalate to #exam');
  await input.fill('escalate #exam');await options.filter({hasText:'#example-joined'}).waitFor();
  await input.press('Tab');assert.equal(await input.inputValue(),'escalate to #example-joined');
  const labels=()=>options.locator('span').allTextContents();
  await input.fill(prefix+'escalate to #extshowami');
  assert.deepEqual(await labels(),['#ext-showami-fixture']);
  await input.fill(prefix+'escalate to #SHOWAMI');
  assert.deepEqual(await labels(),['#demo_showami','#ext-showami-fixture','#shared-showami-test']);
  await input.fill(prefix+'escalate to Showami');
  await input.press('ArrowDown');await input.press('ArrowDown');
  await options.filter({hasText:'#showami-public'}).waitFor();
  assert.deepEqual(await labels(),['#demo_showami','#ext-showami-fixture','#shared-showami-test','#showami-public']);
  assert.equal(await page.locator('#request-macro-list [aria-selected=true] span').innerText(),'#ext-showami-fixture');
  assert.deepEqual(calls.at(-1),{channel:'showami'});
  await input.press('Enter');assert.equal(await input.inputValue(),prefix+'escalate to #ext-showami-fixture');
  await input.press('ControlOrMeta+z');assert.equal(await input.inputValue(),prefix+'escalate to Showami');
  await input.fill(prefix+'escalate to triage');
  assert.deepEqual(await labels(),['#demo-triage-team']);
  await input.press('Tab');assert.equal(await input.inputValue(),prefix+'escalate to #demo-triage-team');
  const call='202-555-0123\n123 Example Lane\nAgent called to discuss their final offer. escalate to ';
  await input.fill(call+'Av');await options.filter({hasText:'Fictional Advisor'}).click();
  await input.pressSequentially('.');
  assert.equal(await input.inputValue(),call+'Avery Example.');
  assert.equal(runs.length,0,'Picking a destination must not start a request');
  await input.press('Enter');await page.waitForFunction(()=>!runInFlight);
  assert.equal(runs.length,1);
  assert.equal(runs[0].query,call+'Avery Example.');
  assert.equal(runs[0].workflow_route,'xa-quick-slack');
  assert.equal(runs[0].escalation_mode,'send_and_post');
  assert.doesNotMatch(JSON.stringify(runs[0]),/UFAKE111|WFAKE222|<@/);
  assert.deepEqual(errors,[]);
  console.log('PASS: plain-name escalation payload, deliberate Run only, private fragments, duplicate names, keyboard, click, channel suffix, undo, errors and stale calls.');
}finally{await browser.close();server.closeAllConnections();server.close();}
