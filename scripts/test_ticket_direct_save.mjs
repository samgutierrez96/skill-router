// Isolated headless browser + synthetic HTTP only. Never attaches to user Chrome.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),ids=['5123456','5123457'];
const pair=id=>'```\nReply for '+id+'.\n```\n\n```\nUnchanged internal note for '+id+'.\n```';
const chats=new Map(ids.map(id=>[id,{ticket_id:id,running:false,updated:1,
  turns:[{role:'assistant',status:'finished',request_id:'original-'+id,text:pair(id)}]}]));
const binding=chat=>{const turn=chat.turns.at(-1);return {ticket_id:chat.ticket_id,request_id:turn.request_id,
  draft_version:createHash('sha256').update(String(turn.request_id)+'\0'+turn.text).digest('hex')};};
const snapshot=id=>structuredClone({...chats.get(id),draft_binding:binding(chats.get(id))});
let saves=0,reviews=0,release=null,hold=false,wrongReceipt=false,wrongRun=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;const payload=raw?JSON.parse(raw):{};
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,direct_ticket_draft_saves:true,automatic_draft_correction_saves:true});
    if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:ids.map(snapshot)});
    if(path==='/api/ticket-chats'){
      if(payload.action==='save_draft'){
        saves++;if(hold)await new Promise(resolve=>release=resolve);
        const chat=chats.get(payload.ticket_id);
        if(JSON.stringify(payload.binding)!==JSON.stringify(binding(chat))){
          res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic stale draft; nothing overwritten.'}));return;
        }
        const parts=[...chat.turns.at(-1).text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)];
        const field=parts[payload.deliverable==='customer-reply'?0:1],start=field.index+field[0].indexOf('\n')+1;
        const old=chat.turns.at(-1).text;
        const text=old.slice(0,start)+payload.text.trim()+'\n'+old.slice(start+field[1].length);
        const turn={role:'assistant',status:'finished',request_id:payload.edit_id,text,draft_edit:true,draft_edit_draft:true,manual_edit:true};
        chat.turns.push(turn);chat.updated=Date.now()/1000;
        data={status:'finished',draft_saved:true,ticket_id:wrongReceipt?ids[1]:chat.ticket_id,edit_id:payload.edit_id,
          draft_binding:binding(chat),turns:[turn],updated:chat.updated,context_version:payload.edit_id};
      }else Object.assign(data,{tickets:ids.map(snapshot),...(payload.ticket_id?{ticket_chat:snapshot(payload.ticket_id)}:{})});
    }
    if(/correction/.test(path)){reviews++;data={status:'preview',classification:'case_only',summary:'Synthetic current case only.',edits:[]};}
    if(['/api/run','/api/stop','/api/zendesk-submit'].includes(path)){
      if(path==='/api/run'&&wrongRun){
        res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',route:'zendesk',
          ticket_id:ids[1],draft_edit:true,draft_edit_draft:true,result:pair(ids[1])}));return;
      }
      res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'No workflow actions permitted in this fixture.'}));return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z-]+\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL(file,root)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>directDraftSavesAvailable);
  const open=id=>page.evaluate(id=>openTicket(id),id);
  const reply=()=>page.locator('#draft-panel-customer-reply');
  async function edit(value){
    if(!await reply().locator('.card-menu').evaluate(node=>node.open))await reply().locator('summary').click();
    await reply().getByRole('button',{name:'Edit',exact:true}).click();
    await reply().getByRole('textbox',{name:'Edit customer reply',exact:true}).fill(value);
    await reply().getByRole('checkbox',{name:'This edit is for this case only',exact:true}).check();
  }
  const done=()=>reply().getByRole('button',{name:'Done',exact:true}).click();
  await open(ids[0]);await edit('Only the requested correction.');await done();
  await page.waitForFunction(()=>document.querySelector('[data-draft-persistence]')?.textContent.includes('Draft saved locally'));
  assert.equal(saves,1);assert.equal(reviews,0);
  assert.match(chats.get(ids[0]).turns.at(-1).text,/Unchanged internal note/);
  assert.equal(chats.get(ids[1]).turns.at(-1).text,pair(ids[1]));
  await page.evaluate(chat=>displayRunResult({status:'cancelled',route:'zendesk',ticket_id:chat.ticket_id,
    ticket_chat:chat,message:'Synthetic stopped request.'}),snapshot(ids[0]));
  assert.equal(await reply().locator('pre').innerText(),'Only the requested correction.','A stopped request must preserve the saved draft view');
  await page.reload();await page.waitForFunction(()=>directDraftSavesAvailable);await open(ids[0]);
  assert.equal(await reply().locator('pre').innerText(),'Only the requested correction.');
  await page.evaluate(({id,original})=>displayRunResult({status:'finished',route:'zendesk',ticket_id:id,result:original}),{id:ids[0],original:pair(ids[0])});
  assert.equal(await reply().locator('pre').innerText(),'Only the requested correction.','Opening older output cannot replace a persisted direct edit');
  // A queued save belongs to A even if the operator selects B before it finishes.
  hold=true;await edit('Background edit stays with its own ticket.');const before=saves;
  await done();await page.waitForFunction(()=>document.querySelector('[data-draft-persistence]')?.textContent.includes('Saving'));
  await open(ids[1]);release();hold=false;
  await page.waitForFunction(()=>!document.querySelector('[data-draft-persistence]')?.textContent.includes('Saving'));
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #'+ids[1]);
  assert.equal(await reply().locator('pre').innerText(),'Reply for '+ids[1]+'.');
  assert.equal(saves,before+1);assert.equal(reviews,0);
  await open(ids[0]);assert.equal(await reply().locator('pre').innerText(),'Background edit stays with its own ticket.');
  // A concurrent newer version must not be overwritten by this stale editor.
  await edit('Stale local edit retained for review.');
  chats.get(ids[0]).turns.at(-1).text=pair(ids[0]).replace('Reply for '+ids[0]+'.','Newer authoritative draft.');
  await done();await page.waitForFunction(()=>document.querySelector('[data-draft-persistence]')?.textContent.includes('not confirmed'));
  assert.match(chats.get(ids[0]).turns.at(-1).text,/Newer authoritative draft/);
  assert.equal(await reply().locator('pre').innerText(),'Stale local edit retained for review.');
  assert.equal(reviews,0);assert.deepEqual(errors,[]);
  // Wrong-ticket receipts are never accepted as a successful save.
  await page.reload();await page.waitForFunction(()=>directDraftSavesAvailable);await open(ids[0]);
  wrongReceipt=true;await edit('Receipt must match this ticket.');await done();
  await page.waitForFunction(()=>document.querySelector('[data-draft-persistence]')?.textContent.includes('not confirmed'));
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #'+ids[0]);
  assert.match(await reply().locator('[data-draft-persistence]').innerText(),/receipt did not match/);
  wrongRun=true;
  await page.locator('#query').fill('Revise the draft. This case only.');await page.locator('#submit').click();
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#workspace-title').innerText(),'Ticket #'+ids[0]);
  assert.doesNotMatch(await page.locator('#output').innerText(),new RegExp('Reply for '+ids[1]));
  assert.equal(await page.evaluate(id=>[...requestRuns().values()].at(-1).ticketId,ids[0]),ids[0],
    'A foreign model response cannot move the original request into another conversation');
  assert.deepEqual(errors,[]);
  const reuseDetails=await page.evaluate(()=>{
    showRunDetails({execution_mode:'local-draft-reuse',timing:{total_ms:12},
      runtime_details:{model:'old-model'},runtime_timing:{completed_ms:87000}});
    return runBreakdown.textContent;
  });
  assert.match(reuseDetails,/Saved drafts reused.*No model call/);
  assert.match(reuseDetails,/Other record facts were not refreshed/);
  assert.doesNotMatch(reuseDetails,/old-model|87\.00|Codex run/,'Reuse must not display an old model run as new work');
  console.log('PASS: local edits persist across reload, preserve the other note/ticket, make zero model calls, reject stale versions and wrong-ticket receipts, and never replace a different visible ticket. Reuse details report zero model calls without stale timing.');
}finally{release?.();await browser.close();await new Promise(resolve=>server.close(resolve));}
