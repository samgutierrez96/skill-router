// Original source + empty destination from a verified merge. Synthetic only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const source='5123456',target='5123457',other='5123458',calls=[],errors=[];
const kind=process.env.MERGED_THREAD_KIND==='internal_note'?'internal_note':'customer_reply';
const pair=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const original=pair('[No reply recommended. Merge review pending; keep current status.]','Original source internal note.');
const privateOnly=kind==='internal_note';
const elsewhere=process.env.MERGED_ASSIGNED_ELSEWHERE==='1';
const sourceOnly=privateOnly&&!elsewhere;
const solve=elsewhere&&process.env.MERGED_ACTIVE==='1';
const delayed=process.env.MERGED_DELAYED;
let release;
const drafting=new Promise(resolve=>{release=resolve;});
const destinationStatus=solve||delayed?'open':'solved';
const ownership=elsewhere?'elsewhere':'yours';
const assignee=elsewhere?77:42;
const prepared=pair(privateOnly&&!solve?'[Internal note only. Keep current status.]':'Prepared reply for the continuing ticket.','Prepared continuing-ticket note.');
let revision=1,builds=0,writes=0,approval;
const chats=[{ticket_id:source,updated:1,context_version:'source-version',running:false,
  turns:[{role:'user',text:'Original merge conversation.',at:1,request_id:'original'},
    {role:'assistant',text:original,status:'finished',at:2,request_id:'original'}]},
  {ticket_id:target,updated:2,context_version:'target-version',running:false,turns:[]},
  {ticket_id:other,updated:3,context_version:'unrelated-version',running:false,turns:[]}];
if(delayed){
  chats[1].turns.push({role:'assistant',status:'finished',text:pair('Old reply.','Old note.'),at:2,incoming_id:99,request_id:'old'});
  chats[1].draft_binding={ticket_id:target,request_id:'old',draft_version:'old-version'};
}
let merge={status:'finished',approval_id:'a'.repeat(32),revision,state:'completed',needs_draft_pair:true,
  selection:{ticket_id:source,source_ticket_id:source,target_ticket_id:target,context_version:'source-version',internal_note:'Synthetic same conversation.'},
  follow_up:{state:privateOnly?'blocked':'decision',destination_ticket_id:target,source_no_reply:privateOnly,
    message:privateOnly?'Reopen that ticket with separate approval before preparing a fresh reply or internal note.':''},
  result:{status:'completed',source_ticket_id:Number(source),target_ticket_id:Number(target),source_status:'closed',target_status:privateOnly?destinationStatus:'open',private_reciprocal_notes_verified:true}};
if(elsewhere)Object.assign(merge.follow_up,{automatic_pair:true,message:'Assigned elsewhere · Viewing only. Reply drafting is unavailable while another agent owns this ticket.'});
const context=()=>({subject:'Synthetic continuing conversation',stamp:'synthetic-stamp',ticket_status:destinationStatus,incoming_id:99,
  actor:{id:42,name:'Test Agent'},requester:{id:43,name:'Example Customer'},
  schema:{form_id:10,form_name:'Synthetic',fields:[],conditions:[],statuses:[
    {id:600,status_category:'open',agent_label:'Open',active:true},{id:700,status_category:'solved',agent_label:'Solved',active:true}]},
  assignment:{available:true,current:{group_id:10,assignee_id:assignee},groups:[],users:[]},
  email:{allowed:true,to:[{id:43,name:'Example Customer',email:'customer@example.invalid'}],cc:[],followers:[]},
  sms:delayed==='dialog'?{allowed:true,route:'opendoor_webhook',to:'+12025550109',sender:'+12025550108',service_actor_id:99}:{allowed:false}});
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};calls.push({path,body});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,zendesk_merge_followup:true,zendesk_merge_review:3,zendesk_merge_private_note:true,zendesk_merge_draft_pair:true});
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:sourceOnly&&!builds?[chats[0],chats[2]]:chats,ticket_merges:[merge]});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:sourceOnly&&!builds?[chats[0],chats[2]]:chats,...(body.ticket_id?{ticket_chat:chats.find(c=>c.ticket_id===body.ticket_id)}:{})});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-status')data.tickets=body.ticket_ids.map(ticket_id=>({ticket_id,status:ticket_id===source?'closed':writes?'solved':destinationStatus,label:ticket_id===source?'Closed':solve&&!writes?'Open':'Solved',ownership,available:true}));
    else if(path==='/api/zendesk-review'){
      if(body.action==='read')data.ticket={ticket_id:body.ticket_id,status:destinationStatus,channel:'email',requester_id:43,ownership,draft_allowed:!elsewhere||solve,
        checked_at:Date.now()/1000,incoming_id:99,latest_customer_message:{id:99,author_id:43,body:'Synthetic customer question.'}};
      else data.tickets=[];
    }else if(path==='/api/zendesk-merge'){
      assert.equal(body.ticket_id,source);assert.equal(body.approval_id,merge.approval_id);
      if(delayed==='disconnect'&&body.action==='followup_status'){
        res.setHeader('Content-Type','application/json');res.end(JSON.stringify(merge));return;
      }
      assert.equal(body.action,'draft_pair','A recovered verified merge is never repeated or rechecked');
      assert.equal(body.source_ticket_id,source);assert.equal(body.target_ticket_id,target);
      assert.equal(body.revision,revision);assert.equal(builds++,0);
      if(delayed){
        merge={...merge,needs_draft_pair:false,revision:++revision,follow_up:{state:'preparing',automatic_pair:true,request_id:'b'.repeat(32)}};
        await drafting;
      }
      chats[1].turns.push({role:'assistant',status:'finished',text:prepared,at:3,incoming_id:99,reply_check:true,reply_check_draft:true,request_id:'b'.repeat(32)});
      const draft_version=createHash('sha256').update('b'.repeat(32)+'\0'+prepared).digest('hex');
      chats[1].draft_binding={ticket_id:target,request_id:'b'.repeat(32),draft_version};
      chats[1].updated=3;merge={...merge,needs_draft_pair:false,revision:++revision,follow_up:{...merge.follow_up,state:'ready',automatic_pair:true,kind,request_id:'b'.repeat(32)}};
      merge.follow_up.draft_version=draft_version;merge.follow_up.private_only=privateOnly;
      merge.follow_up.assigned_note=elsewhere;
      if(elsewhere)merge.follow_up.message=solve?'Reply drafted for reference. Only the private note can be submitted.'
        :'Internal note ready for review. Assignment stays unchanged.';
      data={...merge,followup_ticket_chat:chats[1]};
      if(delayed==='disconnect'){
        // Headers arrived, but the response body was lost after the server saved it.
        res.writeHead(200,{'Content-Type':'application/json','Content-Length':100});
        res.write('{"status":',()=>res.destroy());return;
      }
    }else if(path==='/api/zendesk-submit'){
      if(body.action==='options')Object.assign(data,{ticket_id:body.ticket_id,context:context(),saved_actions:[],values:{},
        system_values:{status:destinationStatus,custom_status_id:solve?600:700,assignee_id:assignee,group_id:10},merge_state:merge,merge_followup:merge});
      else if(['receipts','note_receipts'].includes(body.action))data.actions=[];
      else if(body.action==='prepare'){
        if(privateOnly){
          assert.equal(body.selection.mode,'internal_note');assert.equal(body.selection.status,solve?'solved':'unchanged');
          assert.equal(body.selection.body,'Prepared continuing-ticket note.');assert.equal(body.selection.assignment,undefined);
        }
        assert.equal(body.ticket_id,target);approval={...data,ticket_id:target,state:'ready',approval_id:'c'.repeat(32),
          expires_at:Date.now()/1000+300,context:context(),selection:body.selection,mode:body.selection.mode,body:body.selection.body,
          plan:{status:body.selection.status,review_fields:[]}};data=approval;
      }else if(body.action==='submit'){
        assert.equal(body.ticket_id,target);assert.deepEqual(body.selection,approval.selection);writes++;
        merge={...merge,revision:++revision,follow_up:{...merge.follow_up,state:'done',
          submitted_mode:approval.mode,submission_id:approval.approval_id}};
        data={...approval,state:'confirmed',current_ticket_status:'solved',delivery_state:'notification_recorded',merge_state:merge};
      }else throw Error('Unexpected submission action: '+body.action);
    }else if(path==='/api/run')throw Error('No unrelated conversation turn is permitted');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z-]+\.(?:js|css|json))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${fixture.address().port}`,browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}});page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.setDefaultTimeout(8000);
  await page.goto(origin);await page.waitForFunction(()=>nativeProjectAvailable&&requestRuns.ticketHistory?.length>=2);
  assert.equal(await page.locator('.conversation-row').count(),2,'Source and continuing ticket are one retained conversation');
  assert.equal(builds,0);assert.equal(writes,0,'Listing the saved merge is inert');
  if(delayed==='paused')await page.evaluate(id=>writeComposerDraft('ticket:'+id,'%'),target);
  await page.locator(`[data-conversation-key="ticket:${sourceOnly?source:target}"] .conversation-open`).click();
  if(delayed){
    const notice=page.locator('[data-ticket-merge-result]');
    const review=page.locator('[data-submit-prepare]');
    if(delayed==='paused'){
      const start=notice.getByRole('button',{name:'Update drafts',exact:true});
      const composer=page.locator('#query');
      await start.waitFor();
      await page.waitForFunction(()=>!ticketsLoading&&document.querySelector('[data-submit-prepare]')?.disabled);
      assert.match(await notice.innerText(),/one unsent character in the message box/);
      assert.match(await page.locator('[data-ticket-status-summary]').innerText(),/Draft update not started/);
      assert.match(await page.locator('[data-conversation-key="ticket:5123457"] .ticket-status').textContent(),/Drafts not started/);
      assert.equal(await composer.inputValue(),'%');
      assert.equal(await start.isDisabled(),true);
      assert.equal(await notice.locator('progress').count(),0);
      await composer.fill('Synthetic unsent request');
      assert.match(await notice.innerText(),/unsent text/);
      assert.doesNotMatch(await notice.innerText(),/Synthetic unsent request/);
      await composer.fill('');
      assert.equal(await start.isEnabled(),true);
      assert.equal(await review.isDisabled(),true,'The old draft is not the post-merge reply');
      await page.locator('[data-ticket-disposition]:visible').click();
      await start.evaluate(button=>button.click());
      assert.match(await notice.textContent(),/Close Disposition/);
      await page.locator('[data-disposition-close]').click();
      await page.waitForFunction(()=>document.querySelector('[data-merge-start]:enabled'));
      assert.equal(builds,0,'Typing, clearing and closing the dialog cannot start work');
      await start.evaluate(button=>{button.click();button.click();});
    }
    await notice.locator('progress').waitFor();
    assert.match(await page.locator('[data-ticket-status-summary]').innerText(),/Updating merged drafts/);
    assert.equal(await review.isDisabled(),true);
    assert.match(await page.locator('#draft-panel-customer-reply').innerText(),/Old reply/);
    if(delayed==='dialog'){
      await page.locator('[data-ticket-disposition]:visible').click();
      const dialog=page.locator('#ticket-disposition');
      await dialog.locator('progress').waitFor();
      await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
      await page.waitForFunction(()=>/0:0[1-9]/.test(document.querySelector('#ticket-disposition [data-merge-clock]')?.textContent));
      assert.match(await dialog.innerText(),/Review paused until/);
      assert.equal(await review.isDisabled(),true);
      release();
      await page.waitForFunction(()=>document.querySelector('#ticket-disposition[open] [data-submit-pending]')?.textContent.includes('Updated drafts loaded'));
      await page.locator('#ticket-disposition [data-submit-prepare]:enabled').waitFor();
      assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
      assert.equal(await page.locator('[data-merge-clock]').count(),0);
      assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'sms_reply');
      await page.locator('[data-disposition-close]').click();
    }else if(delayed==='paused'){
      assert.equal(builds,1);
      assert.match(await page.locator('[data-conversation-key="ticket:5123457"] .ticket-status').textContent(),/Updating drafts/);
      assert.equal(await notice.locator('[data-merge-start]').count(),0);
      release();
    }else if(delayed==='disconnect'){
      release();
      const check=notice.getByRole('button',{name:'Check draft result'});
      await check.waitFor();
      assert.equal(await review.isDisabled(),true);
      assert.equal(await notice.locator('progress').count(),0);
      await check.click();
    }else{
      await page.evaluate(()=>{input.value='Keep this unsent request';input.dispatchEvent(new Event('input'));});
      release();
      const open=notice.getByRole('button',{name:'Open updated drafts'});
      await open.waitFor();
      assert.equal(await review.isDisabled(),true);
      assert.match(await page.locator('#draft-panel-customer-reply').innerText(),/Old reply/);
      assert.equal(await page.evaluate(()=>input.value),'Keep this unsent request');
      await page.evaluate(()=>{input.value='';input.dispatchEvent(new Event('input'));});
      await open.click();
    }
    await page.locator('[data-submit-prepare]:enabled').waitFor();
    assert.match(await page.locator('#draft-panel-customer-reply').innerText(),/Prepared reply/);
    assert.equal(calls.some(call=>['prepare','submit'].includes(call.body.action)),false);
    assert.equal(builds,1);
    await review.click();
    await page.locator('[data-submit-approve]').waitFor();
    assert.equal(approval.body,'Prepared reply for the continuing ticket.');
    assert.equal(writes,0);
    await page.getByRole('button',{name:'Close submission review'}).click();
  }
  await page.waitForFunction(()=>activeTicket==='5123457'&&document.querySelector('#output').textContent.includes('Prepared continuing-ticket note.'));
  assert.equal(await page.locator('[data-merge-followup-choice],dialog[open]').count(),0);
  if(privateOnly){
    await page.locator('[data-submit-prepare]:enabled').waitFor();
    if(solve){
      assert.match(await page.locator('#draft-panel-customer-reply').innerText(),/Prepared reply/);
      assert.match(await page.locator('[data-ticket-merge-result]').innerText(),/Reply drafted for reference/);
      await page.locator('#draft-tab-internal-note').click();
    }
    await page.locator('#draft-panel-internal-note').waitFor({state:'visible'});
    const proof=await artifactPath('automatic-internal-note.png');
    await page.screenshot({path:proof,animations:'disabled'});console.log('Synthetic private note:',proof);
  }
  assert.equal(await page.locator(privateOnly?'#draft-tab-internal-note':'#draft-tab-customer-reply').getAttribute('aria-selected'),'true');
  await page.locator('[data-ticket-disposition]:visible').click();
  await page.locator('#ticket-disposition').waitFor({state:'visible'});
  if(privateOnly){
    assert.match(await page.locator('#ticket-disposition').innerText(),/Ticket #5123457/);
    assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
    assert.equal(await page.getByLabel('What to submit',{exact:true}).isDisabled(),true);
    if(elsewhere){
      assert.equal(await page.locator('[data-submit-assignment]').isVisible(),false);
      assert.equal(await page.getByLabel('Ticket status',{exact:true}).isDisabled(),!solve);
      assert.deepEqual(await page.getByLabel('Ticket status',{exact:true}).locator('option').evaluateAll(rows=>rows.map(r=>r.value)),solve?['unchanged','700']:['unchanged']);
    }
  }
  assert.equal(builds,1);assert.equal(writes,0,'Preparing/opening exact review does not submit');
  assert.equal(await page.locator('.conversation-row').count(),2);
  assert.equal(await page.locator('[data-ticket-merge-result]').count(),1,'Merge receipt remains beside the prepared draft');
  assert.equal(await page.locator('[data-ticket-completion]').count(),0,'Solved destination still has an unsent reply task');
  await page.evaluate(()=>document.querySelector('#ticket-disposition').close());
  await page.locator('#ticket-history > summary').click();
  assert.match(await page.locator('#ticket-turns').textContent(),/Original merge conversation/);
  assert.match(await page.locator('#ticket-turns').textContent(),/Merged ticket #5123456/);
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.locator('[data-ticket-merge-result]').evaluate(el=>el.scrollWidth>el.clientWidth),false);
  }
  await page.setViewportSize({width:1440,height:1100});
  await page.screenshot({path:await artifactPath('merged-ticket-reply-ready.png'),fullPage:true});
  await page.reload();await page.waitForFunction(()=>requestRuns.ticketHistory?.length===3);
  await page.locator('[data-conversation-key="ticket:5123457"] .conversation-open').click();
  await page.locator('[data-submit-prepare]:enabled').waitFor();
  assert.equal(await page.locator(`[data-merge-followup-choice="${kind}"]`).count(),0,'No duplicate action card on current draft');
  assert.equal(builds,1,'Reload restores the existing prepared draft without another model turn');
  assert.equal(await page.locator('.conversation-row').count(),2);
  assert.match(await page.locator('[data-ticket-merge-result]').innerText(),/Merge verified/);
  if(solve){
    await page.locator('[data-ticket-disposition]:visible').click();
    await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
  }
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  if(elsewhere){
    assert.match(await page.locator('#ticket-submit-review').innerText(),/Keep current agent and team/);
    assert.equal(await page.locator('[data-submit-approve]').innerText(),solve?'Post internal note & mark solved':'Post internal note');
    const proof=await artifactPath('private-note-review.png');
    await page.screenshot({path:proof,animations:'disabled'});console.log('Synthetic review:',proof);
  }
  assert.equal(writes,0);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-ticket-completion]'));
  assert.equal(writes,1);assert.equal(builds,1,'Opening an existing draft does not generate another');
  assert.equal(chats[0].turns[1].text,original,'Original source history remains intact');
  assert.equal(calls.some(c=>c.path==='/api/run'),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: verified merge + prepared destination reply in one conversation, original history, solved-but-unsent attention, final approval, reload, themes and narrow layout.');
}finally{await browser.close();fixture.closeAllConnections();await new Promise(resolve=>fixture.close(resolve));}
