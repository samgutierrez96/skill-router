// Synthetic inbox snapshots in a separate headless browser. No working Chrome,
// real customer data, production service, model requests or external actions.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile,appendFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const now=Date.now(), calls=[], errors=[];
const chat=(ticket_id,offset)=>({ticket_id,updated:(now+offset)/1000,turns:[],
  inbox_summary:{subject:'Synthetic arrival',status:'open',created_at:new Date(now+offset).toISOString()}});
const old=chat('5123456',-86400000), first=chat('5123457',1000), second=chat('5123458',2000);
const chats=[old], runs=[{id:'synthetic-call',route:'xa-notes',state:'finished',
  createdAt:now,updatedAt:now,seenAt:now,query:'Example caller',
  data:{status:'finished',route:'xa-notes',result:'Synthetic unsent note.',notes_chat:{call_id:'synthetic-call'}}}];
let hold=false, release, readStarted, discovered=0;
const assets=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-inbox-sync.js','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={ready:true,id:'synthetic'};
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:chats.slice()});
    else if(path==='/api/ticket-chats')data.tickets=chats.slice();
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({
      ticket_id,available:true,status:'open',label:'Open',ownership:'yours'}));
    else if(path==='/api/zendesk-review'){
      if(payload.action==='discover'){
        discovered++;
        const snapshot=chats.slice();
        data={...data,saved_tickets:snapshot,has_more:false,
          tickets:snapshot.map(item=>({ticket_id:item.ticket_id,updated_at:'same'}))};
        if(hold){hold=false;await new Promise(resolve=>{release=resolve;readStarted?.();});}
      }else if(payload.action==='activity')data.tickets=payload.ticket_ids.map(ticket_id=>({
        ticket_id,available:true,reply_received:false,checked_at:Date.now()}));
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`, started=performance.now();
const browser=await chromium.launch({headless:true});let passed=false;
try{
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.discoveryTicks=[];
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,delay,...args)=>delay===15000&&fn.toString().includes('inboxSync.sync')
      ?(window.discoveryTicks.push(fn),991):interval(fn,delay,...args);
  });
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===2);
  await page.evaluate(()=>window.discoveryTicks[0]());
  const filters=page.locator('#history-filters'), refresh=page.locator('#history-refresh');
  await page.locator('#query').fill('Synthetic unsent operator text.');
  const original=()=>page.evaluate(()=>({ticket:activeTicket,route:workflowMode.value,
    query:input.value,output:output.innerHTML,version:outputVersion}));
  const before=await original();
  // The real native dropdown retains its exact options while focused, even
  // when background work changes counts. A change event reads the user's value.
  await filters.focus();
  await page.evaluate(()=>{
    window.filterOptions=[...document.querySelector('#history-filters').options];
    window.filterMutations=[];
    window.filterObserver=new MutationObserver(records=>filterMutations.push(...records));
    filterObserver.observe(document.querySelector('#history-filters'),{subtree:true,childList:true,characterData:true,attributes:true});
    requestRuns().set('synthetic-background',{id:'synthetic-background',route:'xa-notes',state:'running',
      createdAt:Date.now(),updatedAt:Date.now(),query:'Example background call',data:{status:'running'}});
    renderRequestActivity(true);
  });
  assert.equal(await page.evaluate(()=>filterMutations.length),0,'Background updates must not rebuild an open workflow dropdown');
  assert.equal(await page.evaluate(()=>filterOptions.every((option,i)=>document.querySelector('#history-filters').options[i]===option)),true);
  const prior=discovered;
  chats.push(first,second);
  await filters.selectOption('zendesk');
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="ticket:5123458"]')!==null);
  assert.ok(discovered>prior,'Selecting Zendesk triggers a fresh inbox check without another click');
  assert.equal(await filters.inputValue(),'zendesk');
  assert.equal(await page.evaluate(()=>historyScope),'zendesk');
  assert.deepEqual(await page.locator('.conversation-row').evaluateAll(rows=>rows.map(row=>row.dataset.conversationKey)),
    ['ticket:5123456','ticket:5123457','ticket:5123458'],'Both new tickets appear newest first above saved history');
  await page.locator('#query').focus();
  assert.match(await filters.locator('option[value="notes"]').textContent(),/2/,'Deferred counts settle after closing the dropdown');
  assert.equal(await page.evaluate(()=>filterOptions.every((option,i)=>document.querySelector('#history-filters').options[i]===option)),true,
    'Routine count changes preserve option identities even outside the dropdown');
  await page.evaluate(()=>filterObserver.disconnect());
  assert.deepEqual(await original(),before,'Filtering/discovery preserve the selected record, output and composer');
  // Manual refresh behind an older poll must read again, not return the stale
  // snapshot. Include two brand-new arrivals, just as in the reported case.
  const third=chat('5123459',3000),fourth=chat('5123460',4000);
  hold=true;release=null;
  const pendingRead=new Promise(resolve=>{readStarted=resolve;});
  await page.evaluate(()=>{void window.discoveryTicks[0]();});
  await pendingRead;
  // The held discovery snapshot is captured before these tickets arrive.
  assert.ok(release);const backgroundCount=discovered;
  chats.push(third,fourth);
  await refresh.click();
  assert.equal(await refresh.isDisabled(),true);
  release();
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  assert.equal(discovered,backgroundCount+1,'One fresh pass follows the shared old poll');
  assert.deepEqual(await page.locator('.conversation-row').evaluateAll(rows=>rows.map(row=>row.dataset.conversationKey)),
    ['ticket:5123456','ticket:5123457','ticket:5123458','ticket:5123459','ticket:5123460']);
  assert.deepEqual(await original(),before);
  // Pull-to-refresh uses the same force-fresh path.
  const fifth=chat('5123461',5000);chats.push(fifth);
  await page.clock.install();await page.clock.fastForward(2000);
  const list=page.locator('#request-list');
  await list.dispatchEvent('wheel',{deltaY:-180,deltaX:0});
  await page.clock.fastForward(550);
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="ticket:5123461"]')!==null);
  await page.waitForFunction(()=>!document.querySelector('#history-refresh').disabled);
  assert.equal(await page.locator('.conversation-row').first().getAttribute('data-conversation-key'),'ticket:5123456');
  assert.equal(await filters.inputValue(),'zendesk');
  assert.deepEqual(await original(),before);
  assert.deepEqual(calls.filter(({path,payload})=>path==='/api/run'||/stop|correction/.test(path)
    || /submit|send|post/.test(path)&&!['options','receipts','note_receipts'].includes(payload.action)),[],
    'Refresh, first-click filtering and pull gestures perform no model or external mutations');
  assert.deepEqual(errors,[]);passed=true;
  console.log('PASS: stable first-choice dropdown, immediate Zendesk discovery, two fresh arrivals behind a poll, pull refresh, ordering and preserved work.');
}finally{
  release?.();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  if(process.env.INBOX_FRESHNESS_METRICS)await appendFile(process.env.INBOX_FRESHNESS_METRICS,JSON.stringify({
    scenario:'inbox-freshness',runtime:'isolated-headless',clock:'monotonic',
    browser_ms:Math.round(performance.now()-started),status:passed?'passed':'failed',live_requests:0})+'\n');
}
