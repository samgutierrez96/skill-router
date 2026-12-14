// Full Router, synthetic loopback only. Never attaches to working Chrome or Zendesk.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),number='5123456',source='5123457';
const smsMode=process.env.SKILL_ROUTER_TEST_MERGE_SMS==='1';
const reply='Synthetic unsent destination reply.',note='Synthetic unsent internal note.';
const text='```\n'+reply+'\n```\n\n```\n'+note+'\n```\n\n### Possible ticket merge\nDirection: #'+source+' → #'+number+'\nWhy: Verified same conversation.\nStill needed: Answer the unresolved question.\nNext step: Preview the exact direction.';
const relatedText='```\n'+reply+'\n```\n\n```\n'+note+' Unanswered related request at https://opendoor.zendesk.com/agent/tickets/'+source+'.\n```';
const chat={ticket_id:number,context_version:'a'.repeat(20),has_session:true,instruction_mode:'project-native-v1',running:false,
  turns:[{role:'user',text:'Review this synthetic conversation.'},{role:'assistant',status:'finished',incoming_id:20,request_id:'d'.repeat(32),text}]};
const selection={ticket_id:number,source_ticket_id:source,target_ticket_id:number,context_version:chat.context_version,internal_note:'Verified same conversation.'};
const preview={source:{id:Number(source),status:'open',requester_id:43,subject:'Synthetic source'},
  target:{id:Number(number),status:'open',requester_id:43,subject:'Synthetic continuing ticket'}};
let merge,requests=[],verifyReads=0,releaseVerify,held=false,submissionApproval,ticketStatus='open';
const reset=()=>{verifyReads=0;requests=[];merge={status:'finished',state:'unconfirmed',approval_id:'b'.repeat(32),selection,preview,
  expires_at:Date.now()/1000+600,follow_up:{state:'waiting_merge',destination_ticket_id:number},message:'The result is not fully verified. Check result; do not submit again.'};};reset();
const context={subject:'Synthetic continuing ticket',stamp:'fixture-before-merge',ticket_status:'open',incoming_id:20,
  actor:{id:42,name:'Test Agent'},requester:{id:43},email:{allowed:!smsMode,to:[],cc:[],followers:[]},
  sms:smsMode?{allowed:true,route:'opendoor_webhook',to:'+12025550109',sender:'+12025550108',service_actor_id:99}:{allowed:false},
  schema:{form_id:10,form_name:'Fixture form',fields:[{id:101,title:'Disposition contact',type:'tagger',editable:true,system:false,required:true,
    options:[{value:'agent',name:'Agent'}]}],conditions:[],statuses:[
    {id:600,status_category:'open',agent_label:'Open',active:true},{id:700,status_category:'solved',agent_label:'Solved',active:true}]}};
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,zendesk_merge_followup:true,zendesk_merge_review:3});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],...(body.ticket_id?{ticket_chat:chat}:{})});
    if(path==='/api/zendesk-status')data.tickets=(body.ticket_ids||[]).map(ticket_id=>({ticket_id,status:ticketStatus,label:ticketStatus==='open'?'Open':'Solved',ownership:'yours',available:true}));
    if(path==='/api/zendesk-review'){
      if(body.action==='discover')Object.assign(data,{tickets:[],saved_tickets:[],has_more:false});
      else data.ticket={ticket_id:body.ticket_id,status:'open',subject:context.subject,channel:'email',requester_id:43,ownership:'yours',draft_allowed:true,
        checked_at:Date.now()/1000,incoming_id:20,comments:[{id:20,author_id:43,public:true,body:'Synthetic unresolved question.',created_at:'2026-11-23T14:00:00Z'}],
        latest_customer_message:{id:20,author_id:43,public:true,body:'Synthetic unresolved question.',created_at:'2026-11-23T14:00:00Z'}};
    }
    if(path==='/api/zendesk-submit'){
      if(body.action==='options')Object.assign(data,{ticket_id:body.ticket_id,context,values:{},system_values:{status:'open'},saved_actions:[],disposition_autofill:true,
        merge_state:merge,merge_hold:merge.state==='completed'?null:{message:'Verify the retained merge first.'},merge_followup:merge.state==='completed'?merge:null});
      else if(body.action==='recommend_disposition'){
        assert.equal(body.stamp,'fixture-after-merge','No proposal may use stale pre-merge options');
        Object.assign(data,{ticket_id:body.ticket_id,form_id:10,stamp:context.stamp,fields:{'101':'agent'},reason:'Synthetic requester role.'});
      }
      else if(body.action==='prepare')data=submissionApproval={...data,ticket_id:number,state:'ready',approval_id:'e'.repeat(32),context,
        selection:body.selection,mode:body.selection.mode,body:body.selection.body,plan:{status:body.selection.status,review_fields:[]},expires_at:Date.now()/1000+300};
      else if(body.action==='submit'){
        assert.equal(body.ticket_id,number,'Normal post-merge send must target only the continuing ticket');
        assert.deepEqual(body.selection,submissionApproval.selection,'Only the exact reviewed selection can be sent');
        ticketStatus='solved';
        data={...submissionApproval,state:'confirmed',current_ticket_status:'solved',delivery_state:smsMode?'sms_notification_recorded':'notification_recorded'};
      }
      else Object.assign(data,{ticket_id:body.ticket_id,actions:[]});
    }
    if(path==='/api/zendesk-merge'){
      assert.equal(body.action,'verify','Recovery must never preview, merge, regenerate, or send');verifyReads++;
      assert.equal(body.ticket_id,selection.ticket_id);assert.equal(body.approval_id,merge.approval_id);
      if(held)await new Promise(resolve=>{releaseVerify=resolve;});
      context.stamp='fixture-after-merge';
      merge={...merge,state:'completed',follow_up:{...merge.follow_up,state:'decision'},result:{status:'completed',
        source_ticket_id:Number(source),target_ticket_id:Number(number),source_status:'closed',target_status:'open',private_reciprocal_notes_verified:true}};
      data=merge;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z][a-z-]*\.(?:js|css|json))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'text/html');res.end(await readFile(new URL(file,root)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${fixture.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);await page.waitForFunction(()=>nativeProjectAvailable);
  // An earlier modal disappeared without receiving its server-side dismissal.
  // The next authoritative receipt must reconcile that stale in-memory hold.
  await page.evaluate(({selection,expires_at})=>TicketMerge.remember({approval_id:'a'.repeat(32),
    state:'ready',selection,expires_at,follow_up:{state:'waiting_merge'}}),{selection,expires_at:Date.now()/1000+590});
  await page.evaluate(()=>openTicket('5123456'));
  await page.locator('[data-ticket-merge-notice]').waitFor();
  await page.waitForFunction(()=>window.TicketMerge?.gateFor('5123456'));
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await page.evaluate(value=>{output.className='output visible';renderOutput(value,'zendesk');},relatedText);
  assert.equal(await page.locator('[data-ticket-merge-notice]').isVisible(),true,'An uncertain receipt does not retire a related review');
  assert.equal(await page.locator('[data-ticket-merge-result]').count(),0);
  await page.evaluate(value=>{output.className='output visible';renderOutput(value,'zendesk');},text);
  held=true;await page.locator('[data-merge-open]').click();
  const dialog=page.locator('#ticket-merge-dialog');
  assert.equal(await dialog.locator('[data-merge-preview-button]').isVisible(),false,'Accepted attempt has no inert Preview button');
  assert.equal(await dialog.locator('[data-merge-confirm]').isVisible(),false);
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('Checking the saved'));
  while(!releaseVerify)await new Promise(resolve=>setTimeout(resolve,10));
  const optionReadsBeforeVerification=requests.filter(row=>row.body.action==='options').length;
  releaseVerify();held=false;
  await dialog.waitFor({state:'detached'});
  await page.waitForFunction(()=>!document.querySelector('[data-submit-prepare]')?.disabled);
  assert.equal(requests.filter(row=>row.body.action==='options').length-optionReadsBeforeVerification,1,'Verified completion refreshes the form once automatically');
  assert.equal(requests.filter(row=>row.body.action==='recommend_disposition').length,1,'Only the fresh post-merge form starts a suggestion');
  assert.equal(await page.locator('[data-ticket-disposition]').evaluate(node=>node===document.activeElement),true,'Keyboard focus returns to the current ticket’s next control');
  assert.equal(await page.locator('[data-ticket-merge-notice]').count(),0,'Verified recommendation retires immediately');
  assert.match(await page.locator('[data-ticket-merge-result]').innerText(),/Merge verified[\s\S]*Prepare a reply or internal note here/);
  assert.equal(await page.locator('.copy-card[data-deliverable="customer-reply"] pre').textContent(),reply);
  assert.equal(await page.locator('.copy-card[data-deliverable="internal-note"] pre').textContent(),note);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),false,'Destination normal review released without a follow-up choice/model');
  assert.equal(await page.locator('[data-submit-pending]').isVisible(),false,'The stale merge blocker clears with the verified receipt');
  assert.equal(await dialog.count(),0,'A verified recovery closes without another operator action');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(requests.filter(row=>row.path==='/api/zendesk-submit'&&row.body.action==='prepare').length,1);
  assert.equal(requests.some(row=>row.body.action==='submit'||row.path==='/api/run'),false,'Testing review never sends or generates');
  await page.locator('[data-submit-approve]').evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.includes('Public reply recorded'));
  const submitted=requests.filter(row=>row.path==='/api/zendesk-submit'&&row.body.action==='submit');
  assert.equal(submitted.length,1,'The normal destination send still requires explicit approval and submits once');
  assert.equal(submitted[0].body.selection.body,reply);
  assert.equal(submitted[0].body.selection.mode,smsMode?'sms_reply':'email_reply');
  assert.equal(submitted[0].body.selection.status,'solved');
  assert.equal(verifyReads,1);
  ticketStatus='open'; // Start independent saved-open-ticket recovery scenarios below.
  // Reopening saved work must not resurrect historical recommendations.
  // The neutral, directionless card must use the same receipt as the explicit recommendation.
  for(const savedText of [text,relatedText]){
    chat.turns[1].text=savedText;
    await page.reload();await page.waitForFunction(()=>nativeProjectAvailable);await page.evaluate(()=>openTicket('5123456'));
  await page.locator('[data-ticket-merge-result]').waitFor({state:'attached'});
    assert.equal(await page.locator('[data-ticket-merge-notice]').count(),0);
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),false);
    assert.equal(await page.locator('[data-merge-open]').count(),0,'A verified review cannot offer another merge');
  }
  // The reverse event order (receipt cached before a fresh output render) is equally inert.
  await page.locator('#query').fill('Synthetic unsent operator context.');
  await page.evaluate(value=>{output.className='output visible';renderOutput(value,'zendesk');},relatedText);
  assert.equal(await page.locator('[data-ticket-merge-notice]').count(),0,'Cached completed pair retires a newly rendered related card');
  assert.match(await page.locator('[data-ticket-merge-result]').innerText(),/Merge verified/);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent operator context.');
  await page.screenshot({path:await artifactPath('merge-recovered.png'),fullPage:true});
  // A receipt for one pair must not hide a different proposed consolidation.
  await page.evaluate(text=>{output.className='output visible';renderOutput(text,'zendesk');},text.replaceAll(source,'5123458'));
  assert.equal(await page.locator('[data-ticket-merge-notice]').isVisible(),true);
  assert.equal(await page.locator('[data-ticket-merge-notice]').getAttribute('data-merge-source'),'5123458');
  await page.evaluate(value=>{output.className='output visible';renderOutput(value,'zendesk');},relatedText.replaceAll(source,'5123458'));
  assert.equal(await page.locator('[data-ticket-merge-notice]').isVisible(),true,'A receipt cannot hide another related pair');
  await page.evaluate(value=>{output.className='output visible';renderOutput(value,'zendesk');},relatedText.replace(source,source+' and https://opendoor.zendesk.com/agent/tickets/5123458'));
  assert.equal(await page.locator('[data-ticket-merge-notice]').isVisible(),true,'A partially completed related set still needs review');
  assert.equal(requests.some(row=>row.path==='/api/run'||row.path==='/api/zendesk-merge'&&row.body.action!=='verify'),false,'Status reconciliation never generates or merges');
  assert.equal(requests.filter(row=>row.body.action==='submit').length,1,'Reopening/reconciling never replays the explicitly approved send');
  assert.equal(verifyReads,1);
  assert.deepEqual(errors,[]);
  console.log('PASS ('+(smsMode?'SMS':'email')+'): superseded previews, uncertain merge recovery, normal destination review and one explicit simulated send/solve, reload/rerender isolation, unchanged drafts/composer and no generation/action replay.');
}finally{await browser.close();await new Promise(resolve=>fixture.close(resolve));}
