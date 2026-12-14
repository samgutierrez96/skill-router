// Isolated synthetic UI only. No working browser, customer state or live API.
import assert from 'node:assert/strict';
import {createServer,artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source='5123456',target='5123457',version='a'.repeat(20);
let calls=[],writes=[],row=null,solvedSource=false,lost=false,malformed=false,alreadyCC=false;
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/zendesk-merge'){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=JSON.parse(raw);calls.push(payload);
    if(payload.action==='preview'){
      const {action,flow_version,draft,prefer_newer,...selection}=payload;
      assert.equal(flow_version,4);assert.equal(prefer_newer,false);
      assert.equal(selection.source_ticket_id,source);assert.equal(selection.target_ticket_id,target);
      row={status:'finished',state:solvedSource?'blocked':'ready',approval_id:'b'.repeat(32),selection,
        preview:{source:{id:source,requester_id:41,status:solvedSource?'solved':'open',subject:'Synthetic SMS inquiry'},
          target:{id:target,requester_id:42,status:'solved',subject:'Synthetic continuing email exchange'},
          errors:solvedSource?['The source must be unsolved']:[],source_reopen_available:solvedSource,
          requester_review:{requester_ids:[41,42],ccs_enabled:true,
            source:{id:41,name:'Taylor Example',phone:'+1 202-555-0147'},
            target:{id:42,name:'Morgan Example',email:'morgan@example.invalid'}},
          ...(!alreadyCC?{privacy_review:{additional_collaborator_ids:[41],additional_collaborators:[
            {id:41,name:'Taylor Example',phone:'+1 202-555-0147',role:'end-user'}]}}:{})}};
      if(malformed)delete row.preview.requester_review;
    }else if(payload.action==='submit'){
      assert.deepEqual(payload.approved_requester_ids,[41,42]);
      assert.deepEqual(payload.approved_collaborator_ids,alreadyCC?[]:[41]);
      assert.equal(payload.selection.source_ticket_id,source);assert.equal(payload.selection.target_ticket_id,target);
      assert.equal(payload.confirmed,true);writes.push(payload);row={...row,state:'pending'};
      if(lost){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic uncertain result. Verify without replay.'}));return;}
    }else if(payload.action==='reopen_source'){
      assert.deepEqual(payload.approved_requester_ids,[41,42]);writes.push(payload);solvedSource=false;
      row={...row,state:'stale',source_reopen_result:{status:'source_open'}};
    }else if(payload.action==='verify'){
      row={...row,state:'completed',result:{source_ticket_id:source,target_ticket_id:target,
        source_status:'closed',target_status:'solved',private_reciprocal_notes_verified:true}};
    }else if(payload.action!=='dismiss')throw Error('Unexpected workflow action: '+payload.action);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(row));return;
  }
  if(path==='/'){
    res.setHeader('Content-Type','text/html');res.end(`<!doctype html><meta charset="utf-8">
      <link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-merge.css">
      <style>body{font:15px sans-serif;background:var(--bg);color:var(--text);margin:20px}</style>
      <input id="unsent" value="Unrelated unsent draft"><section id="card"><div class="merge-header"></div></section>
      <script src="/ticket-merge.js"></script><script>
      window.owner='${source}';window.version='${version}';window.completions=0;window.opened=[];
      TicketMerge.mount(document.querySelector('#card'),{ticketId:'${source}',source:'${source}',target:'${target}',
        getContext:()=>({ticket_id:owner,context_version:window.version}),canUseRequesterReview:()=>true,
        onComplete:()=>completions++,openTicket:id=>opened.push(id),
        getDraft:()=>({customer_reply:'Unsent reply',internal_note:'Unsent note'})});</script>`);return;
  }
  if(!['/theme.css','/ticket-merge.css','/ticket-merge.js'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/css');
  res.end(await readFile(new URL('../'+path.slice(1),import.meta.url)));
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const origin=`http://127.0.0.1:${fixture.address().port}`,page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const dialog=page.locator('#ticket-merge-dialog'),confirm=dialog.locator('[data-merge-confirm]');
  const open=async()=>{await page.goto(origin);await page.locator('[data-merge-open]').click();};
  const preview=async()=>{await dialog.locator('[data-merge-preview-button]').click();await dialog.locator('[data-merge-requester-review]').waitFor();};
  await open();assert.equal(calls.length,0,'Opening is inert');await preview();
  assert.match(await dialog.innerText(),/Taylor Example.*202-555-0147.*Morgan Example.*morgan@example.invalid/s);
  assert.match(await dialog.innerText(),/already Solved.*will not reopen it or send a reply/);
  await dialog.locator('[data-merge-ack]').check();
  await dialog.locator('[data-merge-privacy-ack]').check();
  assert.equal(await confirm.isDisabled(),true,'Recipient consent never substitutes for requester review');
  await dialog.locator('[data-merge-requester-ack]').check();assert.equal(await confirm.isEnabled(),true);
  await dialog.locator('[data-merge-reason]').fill('Verified same support episode. Preserve the continuing exchange.');
  assert.equal(await confirm.isHidden(),true);await preview();
  for(const field of ['ack','privacy-ack','requester-ack'])assert.equal(await dialog.locator('[data-merge-'+field+']').isChecked(),false);
  for(const width of [1280,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const field of ['ack','privacy-ack','requester-ack'])await dialog.locator('[data-merge-'+field+']').check();
    await dialog.evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    assert.equal(await dialog.locator('.ticket-merge-ack').evaluateAll(labels=>labels.filter(el=>!el.hidden)
      .every(el=>el.getBoundingClientRect().bottom<=el.closest('form').querySelector('.ticket-merge-actions').getBoundingClientRect().top+1)),true);
    const snapshot=await artifactPath('requester-review-'+width+'-'+theme+'.png');
    await dialog.screenshot({path:snapshot});console.log('Synthetic preview:',snapshot);
  }
  await confirm.evaluate(el=>{el.click();el.click();});await dialog.waitFor({state:'detached'});
  assert.equal(writes.length,1);assert.equal(await page.evaluate(()=>completions),1);
  assert.deepEqual(await page.evaluate(()=>opened),[]);
  assert.match(await page.locator('.ticket-merge-outcome').innerText(),/Merge verified.*5123456 closed.*5123457/);
  assert.equal(await page.locator('#unsent').inputValue(),'Unrelated unsent draft');

  // Reopening remains separately approved and is not approval for a merge.
  calls=[];writes=[];solvedSource=true;await open();await preview();
  assert.equal(await dialog.locator('[data-merge-reopen]').isDisabled(),true);
  await dialog.locator('[data-merge-requester-ack]').check();await dialog.locator('[data-merge-reopen]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('now Open'));
  assert.deepEqual(writes.map(row=>row.action),['reopen_source']);assert.equal(await confirm.isHidden(),true);
  await preview();for(const field of ['ack','privacy-ack','requester-ack'])await dialog.locator('[data-merge-'+field+']').check();
  lost=true;await confirm.click();await dialog.waitFor({state:'detached'});
  assert.deepEqual(writes.map(row=>row.action),['reopen_source','submit'],'Lost merge response recovers read-only without replay');

  writes=[];lost=false;alreadyCC=true;await open();await preview();
  assert.equal(await dialog.locator('[data-merge-privacy-ack]').isHidden(),true);
  await dialog.locator('[data-merge-ack]').check();assert.equal(await confirm.isDisabled(),true);
  await dialog.locator('[data-merge-requester-ack]').check();await confirm.click();await dialog.waitFor({state:'detached'});
  assert.equal(writes.length,1,'Requester approval is required even when that person is already a CC');

  writes=[];malformed=true;await open();await dialog.locator('[data-merge-preview-button]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('incomplete'));
  assert.equal(await confirm.isHidden(),true);assert.equal(writes.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: different-requester identity and recipient approvals, phone-only source, exact direction, separate source reopening, solved destination, single merge, automatic lost-response verification, no profile edits or navigation, incomplete-review rejection, mobile and themes.');
}finally{await browser.close();await new Promise(resolve=>fixture.close(resolve));}
