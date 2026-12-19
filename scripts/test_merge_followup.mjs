// Button-only continuation against synthetic loopback services. No live browser or Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
let row=null,requests=[],mergeWrites=0,draftBuilds=0,submissions=0,kind='',noReply=false,holdDraft=null;
const boxes=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const context=()=>({stamp:'synthetic',subject:'Continuing synthetic conversation',ticket_status:'open',
  actor:{id:42,name:'Alex Agent',email:'alex@example.invalid'},requester:{id:43,name:'Jordan Example',email:'jordan@example.invalid'},
  schema:{form_id:10,form_name:'Synthetic',fields:[],conditions:[],statuses:[
    {id:600,status_category:'open',agent_label:'Open',active:true},{id:700,status_category:'solved',agent_label:'Solved',active:true}]},
  assignment:{available:true,current:{group_id:10,assignee_id:42},groups:[],users:[]},
  email:{allowed:true,to:[{id:43,name:'Jordan Example',email:'jordan@example.invalid'}],cc:[],followers:[]},sms:{allowed:false},incoming_id:99});
let approval=null,solved=false;
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});let result={status:'finished'};
    if(path==='/api/zendesk-merge'){
      if(body.action==='preview'){
        if(!row){
          const {action,flow_version,draft,prefer_newer,...selection}=body;
          assert.equal(flow_version,3);assert.equal(draft.customer_reply,'Original unsent reply.');
          row={status:'finished',state:'ready',approval_id:'a'.repeat(32),selection,expires_at:Date.now()/1000+600,
            follow_up:{state:'waiting_merge',destination_ticket_id:'5123457'},
            preview:{errors:[],source:{id:5123456,status:'open',requester_id:43,subject:'Source'},
              target:{id:5123457,status:solved?'solved':'open',requester_id:43,subject:'Destination'}}};
        }
      }else if(body.action==='submit'){mergeWrites++;row={...row,state:'pending'};}
      else if(body.action==='verify')row={...row,state:'completed',revision:3,needs_draft_pair:true,follow_up:{...row.follow_up,state:'decision'},result:{
        source_ticket_id:5123456,target_ticket_id:5123457,source_status:'closed',target_status:solved?'solved':'open',private_reciprocal_notes_verified:true}};
      else if(body.action==='followup'||body.action==='draft_pair'){
        if(body.action==='draft_pair'){
          assert.equal(body.source_ticket_id,'5123456');assert.equal(body.target_ticket_id,'5123457');assert.equal(body.revision,3);
        }
        if(body.kind==='no_response')row={...row,follow_up:{...row.follow_up,state:'done_no_response',kind:body.kind,
          message:'Nothing additional sent or posted. Assignment and status were not changed.'}};
        else{
          kind=body.kind||(solved?'internal_note':'customer_reply');draftBuilds++;row={...row,needs_draft_pair:false,revision:4,follow_up:{...row.follow_up,state:'preparing',kind,request_id:'b'.repeat(32)}};
          if(holdDraft)await new Promise(resolve=>{holdDraft.resolve=resolve;});
          row={...row,follow_up:{...row.follow_up,state:'ready',no_reply_recommended:noReply},
            followup_ticket_chat:{ticket_id:'5123457',turns:[{role:'assistant',status:'finished',request_id:'b'.repeat(32),
              text:boxes(noReply?'[No reply recommended. Keep current status.]':'Fresh destination reply.','Fresh destination internal note.')} ]}};
        }
      }else if(body.action==='dismiss')row={...row,state:'dismissed'};
      result=row;
    }else if(path==='/api/zendesk-submit'){
      if(body.action==='options')result={...result,ticket_id:body.ticket_id,context:context(),saved_actions:[],
        values:{},system_values:{status:'open',custom_status_id:600,assignee_id:42,group_id:10}};
      else if(body.action==='prepare'){
        assert.equal(body.ticket_id,'5123457','Follow-up can only target the continuing ticket');
        approval={...result,ticket_id:body.ticket_id,state:'ready',approval_id:'d'.repeat(32),expires_at:Date.now()/1000+300,
          mode:body.selection.mode,selection:body.selection,body:body.selection.body,context:context(),
          plan:{status:body.selection.status,review_fields:[]}};result=approval;
      }else if(body.action==='submit'){
        submissions++;assert.equal(body.ticket_id,'5123457');
        result={...approval,state:'confirmed',current_ticket_status:approval.selection.status==='unchanged'?'open':approval.selection.status,
          delivery_state:'notification_recorded'};
      }else result={...result,actions:[]};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;
  }
  if(path==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset="utf-8">
      <link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-submit.css"><link rel="stylesheet" href="/ticket-merge.css">
      <style>body{font:15px sans-serif;margin:30px}#output pre{white-space:pre-wrap}.copy-card{padding:12px;border:1px solid #DEDAD7;margin:10px}</style>
      <section id="merge-card"><h2>Suggested merge</h2><details data-ticket-merge-guide><summary>Manual guide</summary></details></section>
      <section id="output"></section><section id="legacy-followup"></section><div class="composer-area"></div>
      <script src="/ticket-merge.js"></script><script src="/ticket-submit.js"></script><script>
      window.ticket='5123456';window.version=1;window.changes=[];
      function render(reply,note){document.querySelector('#output').replaceChildren();
        for(const [name,text]of [['customer-reply',reply],['internal-note',note]]){const card=document.createElement('section');card.className='copy-card';card.dataset.deliverable=name;
          const pre=document.createElement('pre');pre.textContent=text;card.append(pre);document.querySelector('#output').append(card);}}
      render('Original unsent reply.','Original unsent note.');
      TicketSubmit.instance=TicketSubmit.create({document,request:async payload=>{
        const response=await fetch('/api/zendesk-submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});return response.json();},
        current:()=>({ticket,renderedTicket:ticket,version,route:'zendesk',busy:false,mergeHold:TicketMerge.gateFor(ticket)})});
      TicketMerge.mount(document.querySelector('#merge-card'),{ticketId:'5123456',source:'5123456',target:'5123457',
        candidateTickets:[{ticket_id:'5123456',created_at:'2026-12-01T12:00:00Z'},{ticket_id:'5123457',created_at:'2026-12-02T12:00:00Z'}],
        getContext:()=>({ticket_id:ticket,context_version:'${'a'.repeat(20)}'}),getCurrentTicket:()=>ticket,
        getDraft:()=>({customer_reply:'Original unsent reply.',internal_note:'Original unsent note.'}),
        canDraftAfterMerge:()=>window.autoDraft===true,getViewVersion:()=>version,
        get onDraftPair(){return window.autoDraft?data=>TicketMerge.draftPair(data,{
          getCurrentTicket:()=>ticket,getViewVersion:()=>version,canContinue:()=>true,
          onChange:()=>{},onState:()=>{},onError:error=>{throw Error(error);},
          onDraftReady:next=>openLegacyDraft(next,null)
        }):null;},
        onComplete:data=>TicketMerge.followup(document.querySelector('#legacy-followup'),data,{getCurrentTicket:()=>ticket,onDraftReady:openLegacyDraft}),
        onState:()=>TicketSubmit.instance.refreshActions(),onDraftReady:openLegacyDraft});
        async function openLegacyDraft(data,kind){
          ticket='5123457';version++;const text=data.followup_ticket_chat.turns[0].text;
          const segments=text.split(String.fromCharCode(96).repeat(3));
          const unwrap=value=>value.slice(value.indexOf(String.fromCharCode(10))+1).trim();
          render(unwrap(segments[1]),unwrap(segments[3]));TicketSubmit.instance.attach();TicketSubmit.instance.reviewHandoff(kind);changes.push(ticket);}
      </script>`);return;
  }
  if(!['/ticket-merge.js','/ticket-merge.css','/ticket-submit.js','/ticket-submit.css','/theme.css'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/css');res.end(await readFile(new URL(path.slice(1),root)));
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const origin=`http://127.0.0.1:${fixture.address().port}`;
  const page=await browser.newPage({viewport:{width:1280,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const reset=async()=>{row=null;requests=[];mergeWrites=0;draftBuilds=0;submissions=0;kind='';noReply=false;approval=null;holdDraft=null;await page.goto(origin);await page.waitForFunction(()=>window.TicketSubmit?.instance);};
  const merge=async()=>{
    await page.locator('[data-merge-open]').click();await page.locator('[data-merge-preview-button]').click();
    await page.locator('[data-merge-ack]').check();
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Original draft held before merge');
    await page.locator('[data-merge-confirm]').click();await page.locator('#ticket-merge-dialog').waitFor({state:'detached'});
    await page.getByRole('button',{name:'No further response needed',exact:true}).waitFor();
    assert.equal(submissions,0);assert.equal(draftBuilds,0);
  };
  await reset();await merge();
  await page.locator('#legacy-followup').screenshot({path:'/tmp/skill-router-post-merge-choices.png'});
  await page.getByRole('button',{name:'No further response needed',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-merge-followup]')?.textContent.includes('Nothing additional'));
  assert.equal(mergeWrites,1);assert.equal(draftBuilds,0);assert.equal(submissions,0);assert.equal(await page.evaluate(()=>ticket),'5123456');
  await page.screenshot({path:'/tmp/skill-router-post-merge-no-response.png',fullPage:true});

  await reset();await merge();holdDraft={};
  await page.locator('[data-merge-followup-choice="customer_reply"]').evaluate(button=>{button.click();button.click();});
  while(!holdDraft.resolve)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(draftBuilds,1);assert.equal(submissions,0);holdDraft.resolve();holdDraft=null;
  await page.waitForFunction(()=>window.ticket==='5123457'&&document.querySelector('#ticket-disposition')?.open);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'email_reply');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('#ticket-submit-review').innerText(),/5123457|Continuing synthetic conversation/);
  assert.match(await page.locator('#ticket-submit-review').innerText(),/Fresh destination reply/);
  assert.equal(submissions,0,'Opening exact review never sends');
  await page.locator('[data-submit-approve]').evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('Public reply recorded'));
  assert.equal(mergeWrites,1);assert.equal(draftBuilds,1);assert.equal(submissions,1);
  const sent=requests.find(r=>r.path==='/api/zendesk-submit'&&r.body.action==='submit').body;
  assert.equal(sent.ticket_id,'5123457');assert.equal(sent.selection.status,'solved');assert.equal(sent.selection.body,'Fresh destination reply.');

  await reset();await merge();await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.waitForFunction(()=>window.ticket==='5123457'&&document.querySelector('#ticket-disposition')?.open);
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'unchanged');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.match(await page.locator('[data-submit-approve]').innerText(),/Post internal note/);assert.equal(submissions,0);
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('Internal note confirmed'));
  assert.equal(submissions,1);assert.equal(requests.find(r=>r.path==='/api/zendesk-submit'&&r.body.action==='submit').body.selection.status,'unchanged');
  for(const solvedDestination of [true,false]){
    await reset();solved=solvedDestination;noReply=solved;await page.evaluate(()=>window.autoDraft=true);
    await page.locator('[data-merge-open]').click();await page.locator('[data-merge-preview-button]').click();
    await page.locator('[data-merge-ack]').check();
    assert.equal(draftBuilds,0);
    await page.locator('[data-merge-confirm]').click();
    await page.waitForFunction(()=>ticket==='5123457'&&document.querySelector('[data-submit-prepare]:enabled'));
    assert.equal(await page.locator('dialog[open]').count(),0);
    await page.locator('[data-ticket-disposition]:visible').click();
    assert.equal(requests.filter(req=>req.body.action==='draft_pair').length,1);
    assert.equal(kind,solved?'internal_note':'customer_reply');
    assert.equal(mergeWrites,1);assert.equal(draftBuilds,1);assert.equal(submissions,0);
    assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),solved?'internal_note':'email_reply');
  }
  await reset();holdDraft={};await page.evaluate(()=>window.autoDraft=true);
  await page.locator('[data-merge-open]').click();await page.locator('[data-merge-preview-button]').click();
  await page.locator('[data-merge-ack]').check();await page.locator('[data-merge-confirm]').click();
  await page.waitForFunction(()=>!document.querySelector('#ticket-merge-dialog'));
  assert.equal(draftBuilds,1);
  await page.evaluate(()=>{ticket='5123458';version++;});
  const settled=page.waitForResponse(response=>response.url().endsWith('/api/zendesk-merge'));
  holdDraft.resolve();await settled;
  await page.waitForFunction(()=>TicketMerge.currentFor('5123456')?.follow_up?.state==='ready');
  assert.equal(await page.evaluate(()=>ticket),'5123458');assert.equal(submissions,0);
  assert.deepEqual(await page.evaluate(()=>changes),[]);
  assert.deepEqual(errors,[]);
  console.log('Post-merge buttons: no-response/no-action, retained drafts, hold until verified, one fresh draft, destination-only reply-and-solve, note-only unchanged status and exact final confirmation passed.');
}finally{await browser.close();await new Promise(resolve=>fixture.close(resolve));}
