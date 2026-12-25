// Real UI, held synthetic save stream. No models, connectors or customer actions.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),ticket='5123456';
const old='```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic note.\n```';
const fresh='```\nCorrected supported reply.\n```\n\n```\nCorrected supported note.\n```';
const pending={status:'pending',source_verified:false,paths:[],message:'Drafts ready; future-use save pending.'};
let release,releaseDraft,saveStatus='saved',disconnect=false,runs=0,previews=0,applies=0,approval,submissions=0;
const schema={form_name:'Synthetic form',fields:[],conditions:[],statuses:[]};
const context={subject:'Synthetic support request',ticket_status:'open',email:{allowed:true,to:[{email:'customer@example.invalid'}],cc:[],followers:[]},schema};
let mergeCase=false,revision=null;
const chat=()=>({ticket_id:ticket,has_session:true,instruction_mode:'project-native-v1',
  turns:[{role:'user',text:'Synthetic initial request.'},{role:'assistant',status:'finished',request_id:'base',incoming_id:101,
    text:mergeCase?old+'\n\nPossible ticket merge: #5123456 → #5123458.':old},...(revision?[revision]:[])]});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,
      inline_correction_draft_updates:true,draft_first_correction_saves:true});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat()]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[{ticket_id:ticket}],...(payload.ticket_id?{ticket_chat:chat()}: {})});
    if(path==='/api/zendesk-submit'){
      if(payload.action==='options')data={...data,ticket_id:ticket,context,values:{},system_values:{status:'open'}};
      else if(payload.action==='prepare')data=approval={...data,ticket_id:ticket,state:'ready',approval_id:'synthetic-approval',selection:payload.selection,body:payload.selection.body,mode:payload.selection.mode,context,expires_at:Date.now()/1000+300,plan:{status:'unchanged',review_fields:[]}};
      else if(payload.action==='submit'){submissions++;data={...approval,state:'confirmed'};}
    }
    if(path==='/api/preview-correction'){
      previews++;data={status:'preview',proposal_id:'prepared-review',classification:'update',
        summary:'Accepted wording correction.',edits:[{path:'/synthetic/owner/AGENTS.md',reason:'Existing owner',diff:'- Old\n+ New'}]};
    }
    if(path==='/api/apply-correction'){applies++;throw Error('Draft-first inline flow must not save before drafting');}
    if(path==='/api/run'){
      runs++;
      if(payload.pending_correction_id)assert.equal(payload.pending_correction_id,'prepared-review');
      const gate=new Promise(resolve=>{release=resolve;});
      const draftGate=new Promise(resolve=>{releaseDraft=resolve;});
      const base={status:'finished',route:'zendesk',ticket_id:ticket,result:fresh,
        source_save_draft:true,reply_check:true,reply_check_draft:true,draft_first:true,response_kind:'maintenance'};
      res.writeHead(200,{'Content-Type':'application/x-ndjson'});
      res.write(JSON.stringify({type:'progress',request_kind:'source_save',label:'Checking source before draft correction',route:'zendesk'})+'\n');
      await draftGate;
      res.write(JSON.stringify({type:'draft_ready',data:{...base,correction_save:pending,draft_ready_ms:50}})+'\n');
      await gate;
      if(disconnect){res.destroy();return;}
      if(mergeCase)revision={role:'assistant',status:'finished',request_id:payload.request_id,incoming_id:101,
        reply_check:true,reply_check_draft:true,correction_save:{status:saveStatus},text:fresh,
        draft_update:{destination:'local-ticket-draft',ticket_id:ticket,request_id:payload.request_id,
          base_request_id:'base',draft_version:'corrected'}};
      res.end(JSON.stringify({type:'result',data:{...base,correction_save:{status:saveStatus,
        source_verified:saveStatus==='saved',paths:saveStatus==='saved'?['/synthetic/owner/AGENTS.md']:[],
        message:saveStatus==='saved'?'Saved locally and verified.':'Canonical inventory hash is stale. Reconcile before saving: /synthetic/owner/AGENTS.md'}}})+'\n');
      return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const files={'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js',
    '/theme.js':'theme.js','/theme.css':'theme.css',
    '/ticket-submit.js':'ticket-submit.js','/ticket-submit.css':'ticket-submit.css'};
  if(!files[path]){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready&&draftFirstCorrectionsAvailable);
  async function select(){
    await page.waitForFunction(()=>!ticketsLoading&&!runInFlight);
    await page.evaluate(ticket=>{requestRuns.ticketHistory=[];return openTicket(ticket);},ticket);
  }
  async function start(){
    await select();await page.locator('#query').fill('Let them knwo they can download the document from the website. Send them the property link and save this when it is a buyer.');
    await page.locator('#submit').click();
    await page.waitForFunction(()=>runInFlight&&[...requestRuns().values()].some(run=>run.sourceEdit));
    await page.locator('[data-submit-prepare]').waitFor();
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'A source-save label alone cannot release an unfinished rewrite');
    assert.equal(await page.getByRole('button',{name:'Edit customer reply draft',exact:true}).isDisabled(),true,'An unfinished rewrite cannot offer a silent or unsafe Edit action');
    releaseDraft();
    await page.waitForFunction(()=>runInFlight&&document.querySelector('#output').textContent.includes('Corrected supported note.'));
    assert.equal(await page.locator('#output .copy-card').count(),2);
    assert.match(await page.locator('#correction-receipt').innerText(),/save pending/i);
    assert.match(await page.locator('#status').innerText(),/Future-use save pending/);
    assert.doesNotMatch(await page.locator('#status').innerText(),/not saved/);
    assert.equal(await page.getByRole('button',{name:'Copy customer reply',exact:true}).isEnabled(),true);
  }
  await start();
  assert.equal(runs,1);assert.equal(previews,0);assert.equal(applies,0);
  await page.waitForFunction(()=>!document.querySelector('[data-submit-prepare]').disabled);
  assert.match(await page.locator('[data-submit-pending]').innerText(),/save continues separately/);
  await page.locator('[data-submit-prepare]').click();
  await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Public reply recorded'));
  assert.equal(submissions,1,'The exact approved reply can submit while the source save is held');
  assert.equal(await page.evaluate(()=>runInFlight),true,'Submitting does not complete or cancel the source save');
  await page.evaluate(()=>{
    const run=[...requestRuns().values()].find(item=>item.state==='running');
    run.data=run.earlyDraft;run.earlyDraft=null;showRequest(run.id);
  });
  assert.match(await page.locator('#output').textContent(),/Corrected supported note/,'A pending checkpoint retains both tabbed drafts');
  await page.locator('#output .card-menu > summary').first().click();
  const edit=page.getByRole('button',{name:'Edit customer reply draft',exact:true});
  assert.equal(await edit.isDisabled(),true,'A pending request makes the existing edit restriction explicit');
  assert.match(await edit.getAttribute('title'),/when this request finishes/);
  assert.equal(await page.locator('[data-draft-edit-wait]').first().isVisible(),true,'The restriction is explained without needing a tooltip');
  await page.getByRole('button',{name:'Edit',exact:true}).first().dispatchEvent('click');
  assert.equal(await page.locator('#output .output-editor').first().isVisible(),false,'Even a stale/programmatic click cannot bypass the busy-request guard');
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Save settlement cannot leave Review disabled');
  assert.equal(await edit.isEnabled(),true,'Edit becomes available when the owning request settles');
  assert.equal(await page.locator('[data-draft-edit-wait]').first().isVisible(),false);
  assert.match(await page.locator('#output').innerText(),/Corrected supported reply/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.equal(runs,1,'Save completion must not regenerate the drafts');

  saveStatus='blocked';await start();
  await page.locator('[data-submit-prepare]').click();
  await page.locator('[data-submit-approve]').waitFor();
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('#ticket-submit-review').evaluate(node=>node.open),true,'A source-save result alone cannot close an exact draft review');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  assert.match(await page.locator('#output').innerText(),/Corrected supported reply/);
  assert.match(await page.locator('#output').textContent(),/Corrected supported note/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
  assert.match(await page.locator('#correction-receipt').textContent(),/Canonical inventory hash is stale/,'Stale source-save bookkeeping stays separate from the corrected drafts');
  assert.equal(await page.locator('#correction-receipt > details > summary').isVisible(),true,'The separate source blocker stays visible');
  assert.equal(await page.locator('#correction-receipt').evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#output'))&Node.DOCUMENT_POSITION_PRECEDING)),true,'The current pair leads, followed by the source blocker');
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false,'A blocked guidance save does not hide the corrected draft');
  assert.equal(await page.locator('.composer-area #submitted-request').count(),0,'Expanded request cannot crowd the fixed composer');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1463,height:697});
  const footerHeight=await page.locator('.composer-area').evaluate(el=>el.getBoundingClientRect().height);
  await page.locator('#ticket-draft-context > summary').click();
  await page.getByRole('tab',{name:'Latest request',exact:true}).click();
  assert.equal(await page.locator('.composer-area').evaluate(el=>el.getBoundingClientRect().height),footerHeight,'Request disclosure only scrolls in the reading pane');
  await page.locator('#ticket-draft-context > summary').click();
  await page.locator('.conversation-body').evaluate(el=>el.scrollTop=0);
  if(process.env.DRAFT_SAVE_SCREENSHOT)await page.screenshot({path:process.env.DRAFT_SAVE_SCREENSHOT});

  disconnect=true;await start();release();await page.waitForFunction(()=>!runInFlight);
  assert.match(await page.locator('#output').textContent(),/Corrected supported note/);
  assert.match(await page.locator('#correction-receipt').innerText(),/verification|unconfirmed|confirmation/i);
  disconnect=false;saveStatus='saved';

  await select();
  await page.locator('[data-source-correction-action]').click();
  await page.locator('#correction-text').fill('Use direct supported wording in both drafts.');
  await page.locator('#preview-correction').click();
  await page.locator('#apply-correction').waitFor({state:'visible'});
  await page.locator('#query').fill('Unsent next request stays here.');
  await page.locator('#apply-correction').click();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.state==='running'&&run.sourceEdit));
  releaseDraft();
  await page.waitForFunction(()=>runInFlight&&document.querySelector('#output').textContent.includes('Corrected supported note.'));
  assert.equal(applies,0);assert.equal(previews,1);
  assert.equal(await page.locator('#query').inputValue(),'Unsent next request stays here.');
  const backgroundId=await page.evaluate(()=>[...requestRuns().values()].find(run=>run.state==='running').id);
  // Background save completion must not replace another chat's visible content.
  await page.evaluate(()=>{clearForm(false);displayRunResult({status:'finished',route:'zendesk',ticket_id:'5123457',
    result:'```\nAnother chat reply.\n```\n\n```\nAnother chat note.\n```'},'1.0');});
  release();await page.waitForFunction(id=>requestRuns().get(id).state!=='running',backgroundId);
  assert.match(await page.locator('#output').innerText(),/Another chat reply/);
  mergeCase=true;
  await start();
  const copyBox=await page.locator('#output .copy-card').first().elementHandle();
  release();await page.waitForFunction(()=>!runInFlight);
  assert.equal(await page.locator('[data-ticket-merge-notice][data-merge-source="5123456"][data-merge-target="5123458"]').count(),1);
  assert.ok(await copyBox.evaluate(node=>node.isConnected),'Settling the review must not replace corrected copy boxes');
  assert.deepEqual(errors,[]);
  console.log('PASS: early drafts stay copyable/reviewable; busy Edit is explained and guarded, then enabled on settlement; save/connection failures preserve drafts; inline review is reused; no extra generation or cross-chat overwrite.');
}finally{if(releaseDraft)releaseDraft();if(release)release();await browser.close();await new Promise(resolve=>server.close(resolve));}
