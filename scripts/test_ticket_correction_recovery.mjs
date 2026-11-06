// Reproduce a completed blocked correction followed by Update draft. No real cases/actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticket='5123456',root=new URL('../',import.meta.url);
const correction='thats incorrect I assigned the ticket to Taylor Example after you let me know to assign it to them';
const old='```\nOriginal synthetic customer reply.\n```\n\n```\nThe underlying work is finished.\n```';
const fresh='```\nOriginal synthetic customer reply.\n```\n\n```\nAssigned to Taylor Example, closing coordinator, for signing and document-return follow-up. Completion remains unconfirmed.\n```';
const chat={ticket_id:ticket,has_session:true,instruction_mode:'project-native-v1',running:false,updated:1,
  turns:[{role:'assistant',status:'finished',text:old}]};
let calls=[],release,failRefresh=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats'){
      if(failRefresh){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic refresh unavailable'}));return;}
      Object.assign(data,{tickets:[chat],...(payload.ticket_id?{ticket_chat:chat}:{})});
    }
    if(path==='/api/run'){
      calls.push(payload);
      await new Promise(resolve=>{release=resolve;});
      if(calls.length===1){
        // The server returns a settled authoritative chat even if a cache poll fails.
        Object.assign(data,{status:'needs_input',needs_clean_session:true,route:'zendesk',ticket_id:ticket,
          message:'Earlier instructions; draft and actions preserved.',ticket_chat:{...chat,running:false,updated:2}});
      }else{
        chat.updated=3;chat.turns.push({role:'assistant',status:'finished',draft_edit:true,draft_edit_draft:true,text:fresh});
        Object.assign(data,{route:'zendesk',ticket_id:ticket,result:fresh,draft_edit:true,draft_edit_draft:true,ticket_chat:chat});
      }
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','history-view.js','sidebar.js','sidebar.css'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>nativeProjectAvailable);
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  await page.locator('#query').fill(correction);await page.locator('#submit').click();
  await page.waitForFunction(()=>runInFlight);await page.waitForFunction(()=>document.querySelector('#submit').disabled);
  // Match the live failure: the warning was rendered before runInFlight settled.
  await page.evaluate(ticket=>{requestRuns.ticketHistory=[{...requestRuns.ticketHistory[0],ticket_id:ticket,running:true,updated:1}];},ticket);
  failRefresh=true;release();await page.waitForFunction(()=>!runInFlight);
  await page.locator('#clean-session-notice').waitFor({state:'visible'});
  assert.equal(await page.locator('#clean-session-draft').isEnabled(),true,'A settled correction must re-enable Update draft, even after a failed poll');
  assert.equal(await page.locator('#clean-session-draft').textContent(),'Update draft');
  assert.equal(await page.locator('#output .copy-card').count(),2);
  failRefresh=false;await page.locator('#clean-session-draft').click();
  await page.waitForFunction(()=>runInFlight);
  assert.equal(calls.length,2);assert.ok(calls[1].query.includes(JSON.stringify(correction)),'Recovery preserves the latest rejected correction');
  assert.match(calls[1].query,/draft wording only/);
  await page.evaluate(()=>document.querySelector('#clean-session-draft').click());
  assert.equal(calls.length,2,'Double clicks cannot duplicate a revision');
  release();await page.waitForFunction(()=>!runInFlight);
  assert.match(await page.locator('#output .copy-card pre').nth(1).textContent(),/Assigned to Taylor Example/);
  assert.doesNotMatch(await page.locator('#output .copy-card pre').nth(1).textContent(),/work is finished/);
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),'Original synthetic customer reply.');
  assert.deepEqual(errors,[]);
  console.log('PASS: completed blocked corrections re-enable Update draft; authoritative state survives failed refresh; latest correction is retained; draft-only recovery cannot double-submit.');
}finally{release?.();await browser.close();await new Promise(resolve=>server.close(resolve));}
