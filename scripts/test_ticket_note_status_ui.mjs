// Synthetic-only page checks; isolated headless browser, no live connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),ticket='5123456',other='5123457';
const pair='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
const old='No matching synthetic CONTACT note was verified.';
const note={version:1,ticket_id:ticket,context_version:'frozen',origin_request_id:'origin',state:'confirmed',
  checked_at:Date.now()/1000,valid_until:Date.now()/1000+60,message:'Existing note verified. Nothing was posted again.',
  posted_body:'Property Address: Synthetic\n\nReason for Call: Synthetic inquiry.',
  receipt:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'a'.repeat(64)}};
const chat={ticket_id:ticket,context_version:'frozen',has_session:true,running:false,updated:1,
  opshub_note_status:note,turns:[{role:'assistant',text:pair,status:'finished',request_id:'draft'},
    {role:'user',text:'Verify the original note',request_id:'origin'},
    {role:'assistant',text:old,status:'finished',request_id:'origin',context_only:true}]};
const otherChat={ticket_id:other,context_version:'other',has_session:true,running:false,updated:1,turns:[]};
const run={id:'origin',ticketId:ticket,route:'zendesk',state:'finished',createdAt:100,updatedAt:200,
  query:'Verify the original note',data:{status:'finished',context_only:true,result:old}};
let calls=[],failed=false,hold=false,release;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_opshub_note_verification_v1:true});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[run],ticket_history:[chat,otherChat],preferences:{}});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat,otherChat],ticket_chat:payload.ticket_id===other?otherChat:chat});
    if(path==='/api/ticket-note-status'){
      if(hold)await new Promise(resolve=>{release=resolve;});
      Object.assign(data,{read_only:true,ticket_id:ticket,context_version:'frozen',
        opshub_note_status:failed?{...note,state:'unavailable',message:'Connection unavailable. Nothing was retried.'}:note});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z0-9-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL(file,root)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns.ticketNoteStatusAvailable===true);
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  await page.waitForFunction(()=>!ticketNoteChecks.get('5123456')?.pending);
  const panel=page.locator('#ticket-note-status');await panel.waitFor({state:'visible'});
  assert.match(await panel.innerText(),/OpsHub note verified/);
  assert.equal(await page.locator('[data-context-answer]').count(),0,'Old negative result stays in immutable history, not current output');
  assert.equal(await page.locator('#output .copy-card').count(),2,'Both saved draft boxes remain');
  assert.match(await page.locator('#ticket-turns').textContent(),/No matching synthetic CONTACT note/,'Original result stays in collapsed history');
  await page.locator('#query').fill('Unsent operator input');failed=true;
  await page.evaluate(()=>refreshSelectedTicketNoteStatus(true));
  assert.match(await panel.innerText(),/verification not confirmed/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator input');
  assert.equal(await page.locator('#output .copy-card').count(),2);
  hold=true;failed=false;await page.evaluate(()=>{void refreshSelectedTicketNoteStatus(true);});
  await page.waitForFunction(()=>ticketNoteChecks.get('5123456')?.pending);
  while(!release)await new Promise(resolve=>setTimeout(resolve,10));
  await page.evaluate(other=>openTicket(other),other);release();hold=false;
  await page.waitForFunction(()=>!ticketNoteChecks.get('5123456')?.pending);
  assert.equal(await page.evaluate(()=>activeTicket),other,'Background completion never navigates');
  assert.equal(await panel.isVisible(),false,'Another ticket never inherits the confirmation');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Zero generation or post requests');
  assert.ok(calls.filter(call=>call.path==='/api/ticket-note-status').every(call=>call.payload.action==='check'));
  assert.deepEqual(errors,[]);
  console.log('PASS: verified display and automatic checks, old answer retained only in history, drafts/unsent input preserved, failure visible, no cross-ticket update or post.');
}finally{release?.();await browser.close();await new Promise(resolve=>server.close(resolve));}
