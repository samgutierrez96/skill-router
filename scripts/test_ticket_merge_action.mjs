// Synthetic loopback UI only. Never connects to Chrome or real Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
let calls=[],submits=0,failSubmit=false,missing=false,malformed=false,holdPreview=null,pendingVerifications=0;
const selection={ticket_id:'5123456',source_ticket_id:'5123456',target_ticket_id:'5123457',
  internal_note:'Same verified concern; retain the unanswered question.',context_version:'a'.repeat(20)};
const ready=selected=>({status:'finished',state:'ready',approval_id:'b'.repeat(32),selection:selected,
  message:'Review both tickets before confirming.',preview:{errors:[],
    source:{id:5123456,status:'open',requester_id:42,subject:'Synthetic source <img src=x onerror="window.injected=1">'},
    target:{id:5123457,status:'open',requester_id:42,subject:'Synthetic destination'},
    conversation:{source:{coverage:'Up to three newest comments.',comments:[{public:true,body:'Synthetic customer question.'}]},
      target:{coverage:'Up to three newest comments.',comments:[{public:true,body:'Synthetic advisor follow-up.'}]}}}});
let last=ready(selection);
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/zendesk-merge'){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=JSON.parse(raw);calls.push(payload);
    if(missing){res.writeHead(404);res.end('{}');return;}
    if(payload.action==='preview'){
      if(holdPreview)await new Promise(resolve=>{holdPreview.resolve=resolve;});
      const {action,flow_version,draft,prefer_newer,...selected}=payload;last=ready(selected);
      if(malformed)last.preview={};
    } else if(payload.action==='submit'){
      submits++;last={...last,state:'pending',message:'Zendesk is processing the merge.'};
      if(failSubmit){res.destroy();return;}
    } else if(payload.action==='verify'&&pendingVerifications>0)pendingVerifications--;
    else if(payload.action==='verify')last={...last,state:'completed',result:{
      source_ticket_id:5123456,target_ticket_id:5123457,source_status:'closed',target_status:'open',
      private_reciprocal_notes_verified:true}};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(last));return;
  }
  if(path==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-merge.css">
      <style>body{background:#FAF8F7;font:15px sans-serif;padding:20px}.card{background:white;padding:20px;border:1px solid #DEDAD7;border-radius:8px}</style>
      <input id="unsent" value="Synthetic unsent draft, do not change"><section class="card" id="card"><h2>Suggested ticket merge</h2><details data-ticket-merge-guide><summary>Manual guide</summary></details></section>
      <script src="/ticket-merge.js"></script><script>
      window.current={ticket_id:'5123456',context_version:'${'a'.repeat(20)}'};window.opened=[];window.completions=0;
      TicketMerge.mount(document.querySelector('#card'),{ticketId:'5123456',source:'5123456',target:'',
        getContext:()=>window.current,openTicket:id=>opened.push(id),onComplete:()=>completions++});
      </script>`);return;
  }
  if(!['/ticket-merge.js','/ticket-merge.css','/theme.css'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/css');
  res.end(await readFile(new URL(path.slice(1),root)));
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:850}});const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${fixture.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const dialog=page.locator('#ticket-merge-dialog');
  const open=async()=>{await page.locator('[data-merge-open]').click();await dialog.waitFor();};
  const fill=async()=>{await dialog.locator('[data-merge-target]').fill('5123457');await dialog.locator('[data-merge-reason]').fill(selection.internal_note);};
  const preview=async()=>{await dialog.locator('[data-merge-preview-button]').click();await dialog.locator('[data-merge-confirm]').waitFor();};
  await page.goto(origin);assert.equal(calls.length,0);
  await open();assert.equal(calls.length,0,'Opening the card/dialog is inert');
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'Do not show consent before a usable ticket preview');
  await dialog.screenshot({path:'/tmp/skill-router-merge-action-selection.png'});
  assert.equal(await dialog.locator('[data-merge-source]').inputValue(),'','A missing older ticket still accepts exact manual entry');
  assert.equal(await dialog.locator('[data-merge-target]').inputValue(),selection.ticket_id,'Keep the current ticket by default when dates are not known');
  await dialog.locator('[data-merge-preview-button]').click();assert.equal(calls.length,0,'Missing ID/note cannot preview or merge');
  await fill();
  await page.setViewportSize({width:390,height:660});
  await dialog.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await preview();
  const previewHeading=dialog.getByRole('heading',{name:'Review source and destination'});
  assert.equal(await previewHeading.isVisible(),true,'A successful preview must show its review content');
  assert.equal(await previewHeading.evaluate(el=>{
    const box=el.getBoundingClientRect(),dialog=el.closest('dialog').getBoundingClientRect();
    return box.top>=dialog.top&&box.bottom<=dialog.bottom;
  }),true,'Bring the preview into the modal viewport instead of leaving it above the footer');
  assert.equal(await dialog.locator('[data-merge-preview]').evaluate(el=>el===document.activeElement),true);
  assert.equal(await dialog.locator('.ticket-merge-comment[open]').count(),2,'Show conversation evidence without requiring a hidden-details click');
  assert.equal(await dialog.locator('[data-merge-ack]').isChecked(),false,'Showing evidence never supplies consent');
  await page.setViewportSize({width:1280,height:850});
  assert.equal(calls.length,1);assert.equal(submits,0);
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),true,'Consent belongs to the reviewed preview');
  assert.equal(await dialog.locator('[data-merge-ack]').isEnabled(),true);
  assert.equal(await dialog.locator('[data-merge-confirm]').isDisabled(),true);
  assert.equal(await dialog.locator('img').count(),0);assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.match(await dialog.locator('[data-merge-preview]').innerText(),/5123456|5123457/);
  await dialog.locator('[data-merge-target]').fill('5123458');
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'Changing direction hides stale consent');
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true,'Edited direction invalidates the preview');
  await dialog.locator('[data-merge-target]').fill('5123457');await preview();
  await dialog.locator('[data-merge-ack]').check();
  pendingVerifications=3;
  await dialog.locator('[data-merge-confirm]').evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('closes automatically'));
  assert.equal(submits,1,'Double click submits once');
  assert.equal(await dialog.locator('[data-merge-verify]').isHidden(),true,'Automatic verification does not ask the operator to click');
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'Accepted merges never ask for consent again');
  assert.equal(await dialog.locator('[data-merge-target]').isDisabled(),true);
  assert.deepEqual(await page.evaluate(()=>opened),[],'No automatic ticket switch');
  await dialog.waitFor({state:'detached'});
  assert.equal(calls.filter(row=>row.action==='verify').length,4,'Processing beyond the old three-check cutoff completes automatically');
  assert.match(await page.locator('.ticket-merge-outcome').innerText(),/Merge verified.*5123456 closed.*5123457/);
  assert.equal(await page.locator('#unsent').inputValue(),'Synthetic unsent draft, do not change');
  assert.equal(await page.evaluate(()=>completions),1);
  await page.screenshot({path:'/tmp/skill-router-merge-action-completed.png'});
  await page.locator('[data-merge-destination]').click();assert.deepEqual(await page.evaluate(()=>opened),['5123457']);

  // Changed saved chat must invalidate approval, even when remote IDs are unchanged.
  await open();await fill();await preview();await dialog.locator('[data-merge-ack]').check();
  await page.evaluate(()=>window.current.context_version='d'.repeat(20));
  const before=submits;await dialog.locator('[data-merge-confirm]').click();
  assert.equal(submits,before);assert.match(await dialog.locator('.ticket-merge-message').innerText(),/changed/);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.evaluate(()=>window.current.context_version='a'.repeat(20));

  // Lost POST response: never enable another submit; verification is read-only.
  failSubmit=true;await open();await fill();await preview();await dialog.locator('[data-merge-ack]').check();
  await dialog.locator('[data-merge-confirm]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('closes automatically'));
  assert.equal(await dialog.locator('[data-merge-confirm]').isDisabled(),true);
  const accepted=submits;await dialog.waitFor({state:'detached'});
  assert.equal(submits,accepted);failSubmit=false;

  // Late preview cannot enable confirmation on a different selected ticket.
  await open();await fill();holdPreview={};await dialog.locator('[data-merge-preview-button]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('Checking'));
  while(!holdPreview.resolve)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'No disabled consent while the preview is loading');
  await page.evaluate(()=>window.current.ticket_id='5123458');holdPreview.resolve();holdPreview=null;
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('changed'));
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.evaluate(()=>window.current.ticket_id='5123456');

  // A new static page with an old server must explain activation, not pretend a merge.
  missing=true;await open();await fill();await dialog.locator('[data-merge-preview-button]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('running server'));
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'Failed previews cannot expose consent');
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true);missing=false;
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();

  // No successful transport response can authorize a blank/mismatched preview.
  malformed=true;await open();await fill();await dialog.locator('[data-merge-preview-button]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('preview is incomplete'));
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false);
  assert.equal(await dialog.locator('[data-merge-confirm]').isVisible(),false);
  malformed=false;await dialog.getByRole('button',{name:'Cancel',exact:true}).click();

  // Readable responsive preview; no customer writes in these fixtures.
  await open();await fill();await preview();
  for(const [width,height] of [[1280,850],[390,844]])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height});
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'No horizontal overflow');
    await dialog.screenshot({path:`/tmp/skill-router-merge-preview-${width}-${theme}.png`});
  }
  assert.deepEqual(errors,[]);
  console.log('Merge action UI: visible/focused preview evidence, fail-closed incomplete preview, exact-ID selection, explicit consent, double-click/stale/switch guards, uncertainty recovery, old-server activation and responsive layouts passed.');
}finally{await browser.close();await new Promise(resolve=>fixture.close(resolve));}
