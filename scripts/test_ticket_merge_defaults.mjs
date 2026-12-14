// End-to-end synthetic UI: never connects to the running Router or Zendesk.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const current='5123457',older='5123456',extra='5123458';
let row=null,calls=[],writes=[],reopened=false,merged=false,lostReopen=false,serial=0;
const fixture=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/zendesk-merge'){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=JSON.parse(raw);calls.push(payload);
    if(payload.action==='preview'){
      const {action,flow_version,draft,prefer_newer,...selection}=payload;
      assert.equal(flow_version,3);assert.deepEqual(draft,{customer_reply:'Unsent reply','internal_note':'Unsent note'});
      assert.equal(prefer_newer,false,'A review must not reorder the selected pair by ticket creation date');
      row={status:'finished',state:reopened?'ready':'blocked',approval_id:(++serial).toString(16).padStart(32,'0'),selection,
        expires_at:Date.now()/1000+600,follow_up:{state:'waiting_merge',destination_ticket_id:selection.target_ticket_id},
        preview:{source:{id:selection.source_ticket_id,status:reopened?'open':'solved',requester_id:42,subject:'Synthetic older ticket'},
          target:{id:selection.target_ticket_id,status:'open',requester_id:42,subject:'Synthetic current ticket'},
          errors:reopened?[]:['The source must be unsolved'],source_reopen_available:!reopened,
          privacy_review:{additional_collaborator_ids:[9],additional_collaborators:[
            {id:9,name:'Jordan Example',email:'jordan@example.invalid',role:'end-user'}]}}};
    }else if(payload.action==='reopen_source'){
      writes.push(payload);reopened=true;
      row={...row,state:'stale',source_reopen_result:{status:'source_open'}};
      if(lostReopen){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic uncertain source reopening. Check result.'}));return;}
    }else if(payload.action==='submit'){
      assert.deepEqual(payload.approved_collaborator_ids,[9]);writes.push(payload);merged=true;
      row={...row,state:'pending'};
    }else if(payload.action==='verify'&&merged){
      row={...row,state:'completed',follow_up:{...row.follow_up,state:'decision'},result:{
        source_ticket_id:older,target_ticket_id:current,source_status:'closed',target_status:'open',private_reciprocal_notes_verified:true}};
    }else if(payload.action==='followup'){
      assert.equal(payload.kind,'no_response');row={...row,follow_up:{state:'done_no_response',message:'Nothing additional sent or posted.'}};
    }else if(payload.action==='dismiss')row={...row,state:'dismissed',follow_up:{state:'cancelled'}};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(row));return;
  }
  if(path==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset="utf-8">
      <link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-merge.css">
      <style>body{font:15px sans-serif;margin:24px;background:#FAF8F7}</style>
      <input id="unsent" value="Unrelated unsaved work"><section id="card"><div class="merge-header"></div></section>
      <script src="/ticket-merge.js"></script><script>
      window.owner='${current}';window.version='${'a'.repeat(20)}';window.opened=[];
      TicketMerge.mount(document.querySelector('#card'),{ticketId:'${current}',reviewCandidates:['${current}','${older}'],
        candidateTickets:[{ticket_id:'${older}',created_at:'2026-12-02T12:00:00Z'},{ticket_id:'${current}',created_at:'2026-12-01T12:00:00Z'}],
        getContext:()=>({ticket_id:window.owner,context_version:window.version}),canUseReview:()=>window.reviewSupported!==false,
        getDraft:()=>({customer_reply:'Unsent reply',internal_note:'Unsent note'}),openTicket:id=>opened.push(id)});
      </script>`);return;
  }
  if(!['/ticket-merge.js','/ticket-merge.css','/theme.css'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/css');
  res.end(await readFile(new URL('../'+path.slice(1),import.meta.url)));
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const origin=`http://127.0.0.1:${fixture.address().port}`,page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const dialog=page.locator('#ticket-merge-dialog'),source=dialog.locator('[data-merge-source]'),target=dialog.locator('[data-merge-target]');
  const open=async()=>{await page.locator('[data-merge-open]').click();await dialog.waitFor();};
  const review=async()=>{await dialog.locator('[data-merge-preview-button]').click();};
  await page.goto(origin);await open();
  assert.equal(calls.length,0,'Opening stays inert');
  assert.equal(await source.inputValue(),older);assert.equal(await target.inputValue(),current,'Neutral provisional selection is not inferred from creation dates');
  await source.selectOption(current);assert.equal(await target.inputValue(),older,'Choosing one ticket swaps the other without a duplicate pair');
  await target.selectOption(current);assert.equal(await source.inputValue(),older);
  await source.selectOption('manual');await dialog.locator('[data-merge-source-custom]').fill(extra);
  assert.equal(await target.inputValue(),current,'A related-ticket list does not prevent selecting another exact ticket');
  await source.selectOption(older);await review();await dialog.locator('[data-merge-reopen]').waitFor();
  assert.equal(writes.length,0,'Checks and source eligibility do not authorize reopening or merging');
  assert.match(await dialog.innerText(),/People added.*Jordan Example.*jordan@example.invalid/s);
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true);
  await dialog.locator('[data-merge-reopen]').evaluate(el=>{el.click();el.click();});
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('now Open'));
  assert.deepEqual(writes.map(call=>call.action),['reopen_source']);
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true,'Reopening is not merge consent');
  await review();await dialog.locator('[data-merge-ack]').waitFor();
  await dialog.locator('[data-merge-ack]').check();
  assert.equal(await dialog.locator('[data-merge-confirm]').isDisabled(),true,'Permanent closure approval does not approve added recipients');
  await dialog.locator('[data-merge-privacy-ack]').check();
  assert.equal(await dialog.locator('[data-merge-confirm]').isEnabled(),true);
  await dialog.locator('[data-merge-reason]').fill('Updated synthetic private reason.');
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true);
  await review();await dialog.locator('[data-merge-ack]').check();
  assert.equal(await dialog.locator('[data-merge-privacy-ack]').isChecked(),false,'Every fresh review needs its own privacy approval');
  await dialog.locator('[data-merge-privacy-ack]').check();
  for(const width of [1280,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await dialog.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await dialog.locator('[data-merge-ack]').uncheck();await dialog.locator('[data-merge-ack]').check();
    await dialog.locator('[data-merge-privacy-ack]').uncheck();await dialog.locator('[data-merge-privacy-ack]').check();
    await dialog.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    assert.equal(await dialog.locator('.ticket-merge-ack').evaluateAll(labels=>labels.filter(el=>!el.hidden)
      .every(el=>el.getBoundingClientRect().bottom<=el.closest('form').querySelector('.ticket-merge-actions').getBoundingClientRect().top+1)),true,
      'Both consent statements can be read above the sticky actions at the end of review');
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await dialog.screenshot({path:`/tmp/router-merge-newer-${width}-${theme}.png`});
  }
  await dialog.locator('[data-merge-confirm]').evaluate(el=>{el.click();el.click();});
  await dialog.waitFor({state:'detached'});
  assert.deepEqual(writes.map(call=>call.action),['reopen_source','submit']);
  assert.equal(writes[1].selection.source_ticket_id,older);assert.equal(writes[1].selection.target_ticket_id,current);
  assert.equal(calls.some(row=>row.action==='followup'),false,'Verified completion needs no extra decision or generation');
  assert.equal(await page.locator('#unsent').inputValue(),'Unrelated unsaved work');
  assert.deepEqual(await page.evaluate(()=>opened),[],'Merge completion does not hijack navigation');
  assert.equal(writes.length,2,'No-response does not send, solve, reassign or write another note');

  // Lost source-reopen response: only read-only status recovery, never a second reopen.
  row=null;calls=[];writes=[];reopened=false;merged=false;lostReopen=true;
  await page.goto(origin);await open();await review();await dialog.locator('[data-merge-reopen]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('closes automatically'));
  assert.equal(await source.isDisabled(),true);
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message').textContent.includes('now Open'));
  assert.equal(writes.length,1);assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true);
  assert.equal(await dialog.locator('[data-merge-preview-button]').isEnabled(),true);
  await page.goto(origin);await page.evaluate(()=>window.reviewSupported=false);const before=calls.length;
  await open();assert.match(await dialog.locator('.ticket-merge-message').innerText(),/idle Skill Router restart/);
  assert.equal(await dialog.locator('[data-merge-preview-button]').isDisabled(),true);
  assert.equal(calls.length,before,'An older running service gets activation guidance, not a failed operational request');
  assert.deepEqual(errors,[]);
  console.log('PASS: neutral current-ticket fallback without age reordering, paired selection, manual alternate, separate source reopening, exact collaborator approval, one merge, read-only lost-response recovery and responsive themes.');
}finally{await browser.close();await new Promise(resolve=>fixture.close(resolve));}
