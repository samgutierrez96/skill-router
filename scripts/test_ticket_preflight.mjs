// Isolated synthetic HTTP/browser only. Never attach to working Chrome.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457','5123458','5123459'];
const calls=[],errors=[],reads=new Map(),lookups=new Map(),runs=new Map();
const heldReads=new Set(),heldLookups=new Set(),heldRuns=new Set();
let failRead=null,wrongTicket=null,wrongAuthor=null,solved=null,elsewhere=null;
const text=id=>'```\nSynthetic reply '+id+'.\n```\n\n```\nSynthetic note '+id+'.\n```';
const review=id=>({ticket_id:wrongTicket===id?'5999999':id,status:solved===id?'solved':'open',
  ownership:elsewhere===id?'elsewhere':'yours',requester_id:42,incoming_id:202,checked_at:Date.now()/1000,
  latest_customer_message:{id:202,author_id:wrongAuthor===id?43:42,body:'Synthetic incoming message.'}});
const chats=new Map(ids.map(ticket_id=>[ticket_id,{ticket_id,running:false,turns:[{
  role:'assistant',status:'finished',incoming_id:101,text:text('earlier '+ticket_id)}]}]));
const assets=new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-inbox-sync.js',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const hold=async(set,map,id)=>{if(set.has(id))await new Promise(resolve=>map.set(id,resolve));};
const release=(set,map,id)=>{set.delete(id);map.get(id)?.();map.delete(id);};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const body=raw?JSON.parse(raw):{};calls.push({path,body});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[...chats.values()]});
    else if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    else if(path==='/api/ticket-chats'){
      await hold(heldLookups,lookups,body.ticket_id);
      Object.assign(data,{tickets:[...chats.values()],ticket_chat:chats.get(body.ticket_id)});
    }else if(path==='/api/zendesk-review'){
      if(body.action==='read'){
        await hold(heldReads,reads,body.ticket_id);
        data=failRead===body.ticket_id?{status:'error',message:'Synthetic reply connection unavailable. Nothing drafted.'}
          :{...data,ticket:review(body.ticket_id),review_id:'a'.repeat(32)};
      }else if(body.action==='list')data.tickets=ids.map(ticket_id=>({ticket_id,status:'open',ownership:'yours'}));
      else if(body.action==='activity')data.tickets=body.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:true,incoming_id:202}));
    }else if(path==='/api/zendesk-status')data.tickets=[];
    else if(path==='/api/run'){
      await hold(heldRuns,runs,body.ticket_id);
      const chat=chats.get(body.ticket_id);
      chat.ticket_review=review(body.ticket_id);
      chat.turns.push({role:'assistant',status:'finished',incoming_id:202,request_id:body.request_id,
        reply_check:true,reply_check_draft:true,text:text(body.ticket_id)});
      Object.assign(data,{route:'zendesk',ticket_id:body.ticket_id,ticket_chat:chat,ticket_review:chat.ticket_review,
        result:text(body.ticket_id),reply_check:true,reply_check_draft:true});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!assets.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>nativeProjectAvailable&&requestRuns.ticketHistory?.length===4);
  const submitted=()=>calls.filter(row=>row.path==='/api/run');
  const waitHeld=async(map,id)=>{for(let n=0;n<300&&!map.has(id);n++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(map.has(id),'Fixture reached '+id+' '+JSON.stringify(await page.evaluate(()=>[...requestRuns().values()].map(r=>({ticket:r.ticketId,state:r.state,data:r.data})))));};
  const settled=id=>page.waitForFunction(id=>[...requestRuns().values()].filter(r=>r.ticketId===id).at(-1)?.state!=='running',id);
  const choose=id=>page.evaluate(id=>{void TicketReview.instance.choose({ticket_id:id},'reply-draft');},id);
  await page.locator('#ticket-inbox-open').click();
  await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).waitFor();
  heldReads.add(ids[0]);heldReads.add(ids[1]);heldRuns.add(ids[0]);heldRuns.add(ids[1]);
  await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).click();
  await waitHeld(reads,ids[0]);
  assert.equal(await page.getByRole('button',{name:'Reading ticket 5123456',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'Draft reply for ticket 5123457',exact:true}).isEnabled(),true,
    'Another ticket is usable before the first read finishes');
  await page.getByRole('button',{name:'Draft reply for ticket 5123457',exact:true}).click();
  await waitHeld(reads,ids[1]);
  assert.equal(submitted().length,0,'Both preflights overlap before either model starts');
  await choose(ids[1]);
  assert.equal(await page.evaluate(()=>[...requestRuns().values()].filter(r=>r.ticketId==='5123457').length),1,'Duplicate click cannot create a second preflight');
  release(heldReads,reads,ids[0]);await waitHeld(runs,ids[0]);
  release(heldReads,reads,ids[1]);await waitHeld(runs,ids[1]);
  assert.equal(submitted().length,2,'Navigation does not discard either accepted draft');
  release(heldRuns,runs,ids[0]);await settled(ids[0]);
  assert.equal(await page.evaluate(()=>activeTicket),ids[1],'Background completion stays on its original record');
  release(heldRuns,runs,ids[1]);await settled(ids[1]);
  await page.locator('#ticket-inbox-close').click();
  // A fresh reply with an old draft must work from the inline button in one click.
  await page.evaluate(()=>openTicket('5123458'));
  await page.locator('[data-incoming-draft]').waitFor();
  failRead=ids[2];
  await page.locator('[data-incoming-draft]').click();await settled(ids[2]);
  assert.match(await page.locator('#ticket-draft-status').innerText(),/connection unavailable/);
  assert.equal(await page.locator('[data-incoming-help]').isVisible(),true,
    'The concrete blocker stays visible in the single incoming-message action footer');
  await page.evaluate(()=>TicketReview.instance.refreshActions());
  assert.match(await page.locator('[data-incoming-help]').innerText(),/connection unavailable/,'Polling cannot erase the failure');
  failRead=null;
  heldLookups.add(ids[2]);
  await page.locator('[data-incoming-draft]').click();await waitHeld(lookups,ids[2]);
  await page.evaluate(()=>openTicket('5123459'));
  await page.locator('#query').fill('Synthetic unsent work for ticket D.');
  release(heldLookups,lookups,ids[2]);await settled(ids[2]);
  assert.equal(submitted().filter(r=>r.body.ticket_id===ids[2]).length,1,'One retry generates exactly once in the original ticket');
  assert.equal(await page.evaluate(()=>activeTicket),ids[3]);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent work for ticket D.');
  // Another tab can finish while preflight is pending. Open that exact draft.
  heldReads.add(ids[3]);await choose(ids[3]);await waitHeld(reads,ids[3]);
  chats.get(ids[3]).turns.push({role:'assistant',status:'finished',incoming_id:202,text:text('other tab')});
  release(heldReads,reads,ids[3]);await settled(ids[3]);
  assert.equal(submitted().length,3,'Durable same-message draft prevents another model call');
  assert.match(await page.locator('#output').innerText(),/other tab/);
  // Failure/cancellation guards cannot fall through to model generation.
  for(const kind of ['wrongTicket','wrongAuthor','solved','elsewhere','cancel']){
    const chat=chats.get(ids[3]);chat.turns=chat.turns.slice(0,1);
    await page.evaluate(()=>{requestRuns.ticketHistory=requestRuns.ticketHistory.filter(c=>c.ticket_id!=='5123459');});
    wrongTicket=kind==='wrongTicket'?ids[3]:null;wrongAuthor=kind==='wrongAuthor'?ids[3]:null;
    solved=kind==='solved'?ids[3]:null;elsewhere=kind==='elsewhere'?ids[3]:null;
    await page.goto(`http://127.0.0.1:${server.address().port}/?new=1`);
    await page.waitForFunction(()=>nativeProjectAvailable&&requestRuns.ticketHistory?.length===4);
    heldReads.add(ids[3]);await choose(ids[3]);await waitHeld(reads,ids[3]);
    if(kind==='cancel')await page.locator('#stop-request').click();
    release(heldReads,reads,ids[3]);await settled(ids[3]);
    assert.equal(submitted().length,3,kind+' must stop before model execution');
  }
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(r=>r.path==='/api/stop'),false,'Pre-model cancellation never stops another server request');
  assert.equal(calls.some(r=>/submit|post|send/.test(r.path)&&!['options','receipts','note_receipts'].includes(r.body.action)),false);
  console.log('PASS: concurrent held preflights, immediate per-ticket busy state, exact-message reply retry, visible failures, duplicate/other-tab guards, background identity and unsent work, invalid evidence/assignment/status/cancellation; synthetic only.');
}finally{
  for(const [set,map]of[[heldReads,reads],[heldLookups,lookups],[heldRuns,runs]])for(const id of [...set])release(set,map,id);
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
