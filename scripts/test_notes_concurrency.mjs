// Recording regression on an isolated fixture server and headless test browser.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const held=new Map(), payloads=[], errors=[];
const now=Date.now();
const runs=Array.from({length:70},(_,i)=>({id:`saved-${i}`,route:'xa-notes',state:'finished',
  createdAt:now-i*1000,updatedAt:now-i*1000,seenAt:now,query:`Synthetic saved caller ${i}`,
  data:{status:'finished',route:'xa-notes',result:'Synthetic saved note.'}}));
const tickets=Array.from({length:100},(_,i)=>({ticket_id:String(5123400+i),updated:now/1000,turns:[]}));
const note='```\nProperty Address: N/A\n\nReason for Call: Synthetic call.\n\nCustomer Concerns: N/A\n\nSolution Offered: Information provided.\n\nFollow Up Link: N/A\n```';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    let data={status:'finished',tickets};
    if(path==='/api/runtime')data.parallel_notes_sessions=true;
    if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
    if(path==='/api/notes-chat')data.notes_chat={id:'original-session',ready:true};
    if(path==='/api/zendesk-review')Object.assign(data,{saved_tickets:tickets,has_more:false});
    if(path==='/api/run'){
      payloads.push(payload);
      data=await new Promise(resolve=>held.set(payload.request_id,resolve));
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^[\w-]+\.(html|css|js)$/.test(file)){res.writeHead(404);res.end();return;}
  try{
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===170);
  assert.match(await page.locator('.conversation-row').first().textContent(),/Synthetic saved caller/,
    'The inbox backlog cannot bury recent call notes');
  await page.locator('#request-list').evaluate(el=>el.scrollTop=1500);
  await page.locator('#history-filters').selectOption('notes');
  assert.equal(await page.locator('#request-list').evaluate(el=>el.scrollTop),0);
  await page.locator('#new-request').click();
  await page.evaluate(()=>{workflowMode.value='xa-notes';renderNotesChat();});
  await page.locator('#query').fill('Synthetic first seller called about assessment. Draft only.');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>requestRuns().size===71);
  await page.locator('#new-request').click();
  await page.evaluate(()=>{workflowMode.value='xa-notes';renderNotesChat();});
  await page.locator('#query').fill('Synthetic second seller called about walkthrough. Draft only.');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>requestRuns().size===72);
  assert.equal(payloads.length,2,'Run starts the new caller instead of reopening the merge');
  assert(payloads.every(payload=>payload.workflow_route==='xa-notes'));
  assert(payloads.every(payload=>payload.new_chat===true));
  const [first,second]=payloads;
  const finish=(payload,id)=>held.get(payload.request_id)({status:'finished',route:'xa-notes',result:note,
    notes_chat:{id,call_id:id+'-call',ready:true,call_count:1}});
  finish(second,'session-b');
  await page.waitForFunction(()=>notesChat.id==='session-b');
  await page.locator('#query').fill('Unsent follow-up for caller B');
  finish(first,'session-a');
  await page.waitForFunction(()=>[...requestRuns().values()].filter(run=>run.state==='running').length===0);
  assert.equal(await page.evaluate(()=>notesChat.id),'session-b','Late merge completion cannot replace caller B');
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up for caller B');
  assert.equal(await page.locator('#notes-follow-up').isEnabled(),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: concurrent notes stay separate, background completion preserves selected caller/draft, recent calls are visible and filters reset scrolling.');
}finally{
  for(const resolve of held.values())resolve({status:'cancelled'});
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
