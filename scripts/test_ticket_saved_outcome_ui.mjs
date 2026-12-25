// Real UI + synthetic HTTP only. Never attach to working Chrome or live state.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const pair=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const cases=[
  ['5123456','[No reply recommended. Close ticket.]','Old note.','[No reply recommended. Close ticket.]','Corrected synthetic internal note.','Internal note updated'],
  ['5123457','Old reply.','Old note.','Corrected synthetic customer reply.','Old note.','Customer reply updated'],
  ['5123458','Old reply.','Old note.',
    'Hi Alex, this is Sam with Opendoor.\n\nThanks for reaching out. Your appointment is confirmed. You can find the appointment details and next steps in your dashboard.\n\nIf you need anything else before your visit, reply here and we’ll be happy to help.',
    'Customer asked about an upcoming appointment.\n\nConfirmed the appointment details and directed the customer to their dashboard. No further action requested.',
    'Customer reply and internal note updated'],
];
const runs=[],chats=new Map(),requests=[];
for(const [id,oldReply,oldNote,reply,note] of cases){
  const query='The setting is already correct so ill go and close this. redraft the internal note please';
  const initial={role:'assistant',status:'finished',request_id:'initial-'+id,at:1,text:pair(oldReply,oldNote),incoming_id:10};
  const failure={role:'assistant',status:'contract_error',request_id:'failed-'+id,at:2,text:'```\nA single returned synthetic note.\n```'};
  const stale={ticket_id:id,running:false,updated:2,turns:[initial,{role:'user',text:query,request_id:failure.request_id},failure]};
  runs.push({id:failure.request_id,ticketId:id,route:'zendesk',state:'error',updatedAt:2000,createdAt:1000,query,
    data:{route:'zendesk',ticket_id:id,status:'contract_error',result:failure.text,message:'The requested draft was incomplete.',ticket_chat:structuredClone(stale)}});
  chats.set(id,{...stale,updated:3,turns:[...stale.turns,{role:'assistant',status:'finished',at:3,request_id:'saved-'+id,
    manual_edit:true,draft_edit:true,draft_edit_draft:true,text:pair(reply,note),incoming_id:10}]});
}
const latest=chat=>chat.turns.findLast(turn=>turn.role==='assistant'&&turn.status==='finished'
  &&(!turn.draft_edit||turn.draft_edit_draft)&&(!turn.reply_check||turn.reply_check_draft)
  &&[...turn.text.matchAll(/```\n([\s\S]*?)\n```/g)].length===2);
const binding=chat=>{const turn=latest(chat);return {ticket_id:chat.ticket_id,request_id:turn.request_id,
  draft_version:createHash('sha256').update(String(turn.request_id)+'\0'+turn.text).digest('hex')};};
const snapshot=id=>structuredClone({...chats.get(id),draft_binding:binding(chats.get(id))});
let rejectSave=false;
let confirmedBody=null;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};requests.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,direct_ticket_draft_saves:true,ticket_review_read_only:true});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[...chats.keys()].map(snapshot)});
    else if(path==='/api/ticket-chats'){
      if(payload.action==='save_draft'){
        const chat=chats.get(payload.ticket_id);
        if(rejectSave||JSON.stringify(payload.binding)!==JSON.stringify(binding(chat))){
          res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic save unavailable.'}));return;
        }
        const before=latest(chat),boxes=[...before.text.matchAll(/```\n([\s\S]*?)\n```/g)].map(box=>box[1]);
        boxes[payload.deliverable==='internal-note'?1:0]=payload.text;
        const turn={role:'assistant',status:'finished',request_id:payload.edit_id,at:4,text:pair(...boxes),
          manual_edit:true,draft_edit:true,draft_edit_draft:true,incoming_id:10};
        chat.turns.push(turn);chat.updated=4;
        data={...data,draft_saved:true,ticket_id:chat.ticket_id,edit_id:payload.edit_id,draft_binding:binding(chat),turns:[turn],updated:4};
      }else Object.assign(data,{tickets:[...chats.keys()].map(snapshot),...(payload.ticket_id?{ticket_chat:snapshot(payload.ticket_id)}:{})});
    }else if(path==='/api/zendesk-review'){
      if(payload.action==='read')data.ticket={ticket_id:payload.ticket_id,status:'open',requester_id:42,requester_name:'Alex Example',
        incoming_id:10,checked_at:Date.now()/1000,latest_customer_message:{id:10,author_id:42,body:'Synthetic customer preference request.',created_at:'2026-11-16T20:00:00Z'}};
      else data.tickets=[...chats.keys()].map(ticket_id=>({ticket_id,status:'open',available:true,reply_received:false,incoming_id:10}));
      if(payload.action==='discover')Object.assign(data,{saved_tickets:[...chats.keys()].map(snapshot),has_more:false});
    }else if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},
      saved_actions:confirmedBody?[{ticket_id:payload.ticket_id,state:'confirmed',mode:'internal_note',body:confirmedBody}]:[],
      context:{subject:'Synthetic request',ticket_status:'open',email:{allowed:true},schema:{form_name:'Synthetic form',fields:[],conditions:[],statuses:[]}}});
    else if(path==='/api/zendesk-status')data.tickets=payload.ticket_ids.map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
    else if(path==='/api/run'||/correction/.test(path)||path==='/api/stop')data={status:'error',message:'Unexpected model/action request in display fixture.'};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1463,height:697}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns.ticketHistory?.length===3);
  for(const [id,,,reply,note,label] of cases){
    await page.locator('[data-conversation-key="ticket:'+id+'"] .conversation-open').click();
    await page.locator('[data-ticket-status-summary]').waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.querySelector('[data-ticket-status-summary]')?.textContent.includes('Checking saved submission'));
    const inline=page.locator('#draft-navigation [data-ticket-status-summary]');
    assert.equal(await inline.locator('strong').innerText(),'Saved locally');
    assert.equal(await inline.locator('strong').getAttribute('title'),label+' · Saved locally · Not posted');
    assert.equal(await inline.locator('[data-draft-duration]').innerText(),'Time unavailable');
    assert.equal(await page.locator('#output [data-ticket-status-summary]').count(),0);
    assert.equal(await page.locator('[data-draft-processing-time]').textContent(),'Processing time unavailable for this saved draft.','Never borrow timing from a previous failed request');
    assert.doesNotMatch(await page.locator('[data-ticket-draft-saved]').innerText(),/Saved \d|This Mac\./,'Saved clock time no longer occupies the prominent line');
    await page.evaluate(id=>{
      const chat=ticketChatFor({ticket_id:id}),draft=savedTicketDraft(chat);
      requestRuns().set(draft.request_id,{id:draft.request_id,ticketId:id,elapsed:42,
        data:{ticket_id:id,result:draft.text,timing:{total_ms:4250}}});
      requestRuns().set('later-'+id,{id:'later-'+id,ticketId:id,elapsed:99,
        data:{ticket_id:id,result:'No new draft.',timing:{total_ms:99000}}});
      renderSavedTicketDraftStatus(chat);
    },id);
    assert.equal(await page.locator('[data-draft-processing-time]').textContent(),'Processing time: 4.3s','Use this draft’s measured total, not a later check or elapsed fallback');
    assert.equal(await inline.locator('[data-draft-duration]').innerText(),'4.3s');
    assert.equal(await inline.locator('details').isVisible(),false,'Timing alone never requires a disclosure');
    assert.equal(await page.locator('#ticket-draft-context').evaluate(node=>node.open),false);
    await page.locator('#ticket-draft-context > summary').click();
    assert.match(await page.locator('#ticket-saved-time').innerText(),/^Saved .*This Mac\./);
    assert.equal(await page.locator('#request-time').isVisible(),false,'Processing time is not duplicated inside Details');
    await page.locator('#ticket-draft-context > summary').click();
    assert.equal(await page.locator('#request-recovery').isVisible(),false);
    assert.equal(await page.locator('[data-incomplete-answer]').count(),0);
    assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    const row=page.locator('[data-conversation-key="ticket:'+id+'"]');
    assert.doesNotMatch(await row.innerText(),/Needs attention/);
    assert.equal(await page.locator('#query').inputValue(),'');
    if(id==='5123458'){
      await page.evaluate(id=>{
        const blocked={status:'blocked',source_verified:false,message:'Synthetic source was unavailable.'};
        requestRuns().set('old-save',{id:'old-save',ticketId:id,route:'zendesk',updatedAt:1000,
          state:'finished',data:{status:'needs_input',source_save_draft:true,correction_save:blocked}});
        displayRunResult({status:'finished',route:'zendesk',ticket_id:id,response_kind:'review',
          result:'Synthetic performance review. '.repeat(120)});
      },id);
      assert.equal(await page.locator('#output [data-context-answer] pre').isVisible(),false);
      assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
      await page.waitForFunction(()=>document.querySelector('#correction-receipt').dataset.compactDraftReceipt==='true');
      for(const theme of ['light','dark'])for(const width of [1463,390]){
        await page.setViewportSize({width,height:width===390?844:900});
        await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;draftReader.scrollTop=0;},theme);
        assert.equal(await page.locator('#ticket-draft-context').evaluate(node=>node.open),false);
        const tabs=await page.locator('.draft-tabs').boundingBox(),time=await inline.locator('[data-draft-duration]').boundingBox();
        assert(time&&time.x+time.width<=width+1,`${theme}/${width}: duration is visible`);
        if(width===1463)assert(time.x>tabs.x+tabs.width&&time.y>=tabs.y&&time.y+time.height<=tabs.y+tabs.height,'Timing shares the tab row');
        assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open),false);
        // OpsHub leads; neither the long review nor its save receipt splits
        // the record banner from the selected draft.
        const firstScreen=await page.locator('#draft-panel-customer-reply > pre').evaluate(node=>{
          const text=node.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
          const banner=document.querySelector('.ticket-record-context').getBoundingClientRect();
          const first=banner.height>0 && banner.top>=reader.top-1 && banner.bottom<=node.closest('.copy-card').getBoundingClientRect().top;
          const below=['[data-context-answer]','#correction-receipt']
            .every(selector=>document.querySelector(selector).getBoundingClientRect().top>=text.bottom);
          return {first,below,text:text.top,reader:reader.top,visible:Math.min(text.bottom,reader.bottom)-Math.max(text.top,reader.top)};
        });
        if(process.env.DRAFT_FOCUS_SCREENSHOT)await page.screenshot({path:process.env.DRAFT_FOCUS_SCREENSHOT.replace('.png',`-${theme}-${width}.png`)});
        assert(firstScreen.first && firstScreen.below && firstScreen.visible>=60,`${theme}/${width}: OpsHub first, then the reply, then review and save details: ${JSON.stringify(firstScreen)}`);
        await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,{},{timeout:3000});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      }
      await page.setViewportSize({width:1463,height:697});
      await page.locator('[data-context-answer] summary').click();
      assert.match(await page.locator('[data-context-answer] pre').innerText(),/Synthetic performance review/);
      await page.getByRole('tab',{name:'Internal note',exact:true}).click();
      assert.equal(await page.locator('#draft-panel-internal-note > pre').innerText(),note);
      assert(await page.locator('#draft-panel-internal-note').evaluate(node=>
        document.querySelector('.ticket-record-context').getBoundingClientRect().bottom<=node.getBoundingClientRect().top &&
        node.getBoundingClientRect().bottom<=document.querySelector('[data-context-answer]').getBoundingClientRect().top));
      await page.evaluate(()=>requestRuns().delete('old-save'));
    }
  }
  // The original failing model response must not replace the newer saved note.
  await page.evaluate(run=>showRequest(run.id),runs[0]);
  assert.equal(await page.locator('[data-ticket-status-summary]').isVisible(),true);
  assert.match(await page.locator('#draft-navigation [data-ticket-status-summary] strong').getAttribute('title'),/Internal note updated/);
  assert.equal(await page.locator('#request-recovery').isVisible(),false);
  assert.equal(await page.locator('[data-incomplete-answer]').count(),0);
  await page.locator('#query').fill('Keep this unsent request.');
  for(const theme of ['light','dark'])for(const width of [1463,390]){
    await page.setViewportSize({width,height:width===390?740:697});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const placement=await page.locator('#draft-panel-internal-note > pre').evaluate(node=>{
      const rect=node.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
      return {visible:rect.width>0&&rect.height>0&&rect.top>=reader.top&&rect.bottom<=reader.bottom,
        note:{top:rect.top,bottom:rect.bottom},reader:{top:reader.top,bottom:reader.bottom}};
    });
    if(!placement.visible&&process.env.SAVED_OUTCOME_SCREENSHOT)await page.screenshot({path:process.env.SAVED_OUTCOME_SCREENSHOT.replace('.png','-narrow-check.png')});
    assert(placement.visible,`${theme}/${width}: corrected note must be visible without scrolling: ${JSON.stringify(placement)}`);
    assert.equal(await page.locator('#draft-tab-internal-note').getAttribute('aria-selected'),'true');
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,{},{timeout:3000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.SAVED_OUTCOME_SCREENSHOT&&width===1463)await page.screenshot({path:process.env.SAVED_OUTCOME_SCREENSHOT.replace('.png','-'+theme+'.png')});
  }
  // Saving via the actual editor gets the same prominent persisted outcome.
  await page.setViewportSize({width:1463,height:697});
  chats.get('5123456').turns.pop();
  await page.evaluate(async()=>{await refreshTickets('5123456',true);await openTicket('5123456');});
  assert.equal(await page.locator('[data-incomplete-answer]').isVisible(),true,'Start from an actual unresolved saved draft failure');
  await page.getByRole('button',{name:'Edit internal note draft',exact:true}).click();
  await page.getByLabel('Edit internal note',{exact:true}).fill('A second corrected synthetic note.');
  assert.equal(await page.locator('[data-ticket-draft-saved]').count(),0,'Unfinished edits cannot retain a saved-success banner');
  await page.getByRole('button',{name:'Save internal note draft',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#draft-panel-internal-note [data-draft-persistence]')?.textContent.includes('Draft saved locally'));
  assert.equal(await page.locator('[data-ticket-draft-saved]').count(),1,JSON.stringify(await page.evaluate(()=>({
    cached:HistoryView.ticketDraftOutcome(ticketChatFor({ticket_id:activeTicket})),
    current:currentOutput(true),output:output.innerText,
  }))));
  assert.match(await page.locator('#draft-navigation [data-ticket-status-summary] strong').getAttribute('title'),/Internal note updated/);
  assert.equal(await page.locator('[data-incomplete-answer]').count(),0,'Direct editing resolves the old draft failure even without a selected request-run handle');
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent request.');
  await page.reload();await page.waitForFunction(()=>requestRuns.ticketHistory?.length===3);
  await page.locator('[data-conversation-key="ticket:5123456"] .conversation-open').click();
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),'A second corrected synthetic note.');
  assert.match(await page.locator('#draft-navigation [data-ticket-status-summary] strong').getAttribute('title'),/Internal note updated/);
  assert.equal(await page.locator('#request-recovery').isVisible(),false);
  confirmedBody='A second corrected synthetic note.';
  await page.reload();await page.waitForFunction(()=>requestRuns.ticketHistory?.length===3);
  await page.locator('[data-conversation-key="ticket:5123456"] .conversation-open').click();
  await page.waitForFunction(()=>document.querySelector('[data-ticket-draft-saved] strong')?.textContent.endsWith('· Posted'));
  assert.doesNotMatch(await page.locator('[data-ticket-status-summary]').innerText(),/Not posted/,
    'A matching confirmed Zendesk receipt replaces the local Not posted label');
  rejectSave=true;
  await page.getByRole('button',{name:'Edit internal note draft',exact:true}).click();
  await page.getByLabel('Edit internal note',{exact:true}).fill('An unsaved synthetic correction.');
  await page.getByRole('button',{name:'Save internal note draft',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#draft-panel-internal-note [data-draft-persistence]')?.textContent.includes('not confirmed'));
  assert.equal(await page.locator('[data-ticket-draft-saved]').count(),0,'A failed save cannot keep the previous success message');
  assert.match(await page.locator('#output [data-ticket-status-summary]').innerText(),/Draft not saved/,'The failure is prominent, not only below the note');
  await page.evaluate(()=>openTicket('5123457'));await page.evaluate(()=>openTicket('5123456'));
  assert.equal(await page.locator('[data-ticket-draft-saved]').count(),0,'Reopening an unsaved visible edit cannot manufacture a successful-save banner');
  assert.match(await page.locator('[data-ticket-status-summary]').innerText(),/Draft not saved/);
  assert.match(await page.locator('#draft-panel-internal-note [data-draft-persistence]').innerText(),/not confirmed/);
  assert.equal([...chats.get('5123456').turns.at(-1).text.matchAll(/```\n([\s\S]*?)\n```/g)][1][1],'A second corrected synthetic note.');
  // Another window saved the correction while this ticket was open. History
  // refresh may follow its exact draft lineage but must never overwrite typing.
  const target=chats.get('5123457');
  await page.evaluate(()=>openTicket('5123457'));
  await page.waitForFunction(()=>!ticketsLoading);
  function otherWindowSave(id,reply){
    const parent=latest(target);
    const edit={...parent,request_id:id,at:++target.updated,text:pair(reply,'Old note.')};
    target.turns.push(edit);
    edit.draft_update={...binding(target),destination:'local-ticket-draft',base_request_id:parent.request_id};
  }
  otherWindowSave('new-local-edit','Latest synthetic reply.');
  await page.evaluate(()=>restoreHistory());
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),'Latest synthetic reply.');
  await page.getByRole('button',{name:'Edit customer reply draft',exact:true}).click();
  await page.getByLabel('Edit customer reply',{exact:true}).fill('Unfinished local work.');
  otherWindowSave('newer-local-edit','Newer synthetic reply.');
  await page.evaluate(()=>restoreHistory());
  assert.equal(await page.getByLabel('Edit customer reply',{exact:true}).inputValue(),'Unfinished local work.');
  const held=chats.get('5123458'),prior=latest(held);
  const attempted=pair('Generated but not saved.','Unaccepted note.');
  const failed={role:'assistant',request_id:'refresh-error',status:'error',draft_edit:true,draft_edit_draft:false,
    text:attempted,at:++held.updated};
  held.turns.push(failed);
  const data={route:'zendesk',ticket_id:held.ticket_id,status:'error',source_refresh_required:true,recovery_required:true,
    draft_edit:true,draft_edit_draft:false,result:attempted,message:'Shared instructions changed during this request.',
    correction_save:{status:'blocked',message:'Source changed.'},ticket_chat:snapshot(held.ticket_id)};
  await page.evaluate(async data=>{await openTicket(data.ticket_id);displayRunResult(data);},data);
  assert.equal(await page.locator('[data-ticket-status-summary] strong').innerText(),'Previous draft · Revision not saved');
  assert.equal(await page.locator('details[data-incomplete-answer]').evaluate(node=>node.open),false);
  assert.equal(await page.locator('[data-incomplete-answer] pre').textContent(),attempted);
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),prior.text.split('\n```')[0].slice(4));
  await page.evaluate(()=>refreshTickets('5123458',true));
  assert.equal(await page.locator('[data-ticket-status-summary] strong').innerText(),'Previous draft · Revision not saved');
  await page.evaluate(()=>displayRunResult({status:'finished',route:'zendesk',ticket_id:'5123458',
    response_kind:'review',result:'The revision was not saved.'}));
  assert.equal(await page.locator('[data-ticket-status-summary] strong').innerText(),'Previous draft · Revision not saved');
  assert.equal(requests.filter(request=>request.path==='/api/run'||/correction/.test(request.path)||request.path==='/api/stop').length,0);
  assert.equal(requests.filter(request=>request.path==='/api/ticket-chats'&&request.payload.action==='save_draft').length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS: reply/note/both/no-reply outcomes, latest saved draft first, direct failure recovery, truthful save/delivery status, failed-save warnings, collapsed immutable history, reload persistence, preserved composer, both themes/two widths and zero generation/post/source actions.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
