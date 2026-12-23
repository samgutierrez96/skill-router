// Real Router UI + HTTP dispatch + guarded local source/mirror/hash persistence.
// Only model replies are synthetic. Never attaches to working Chrome or Router.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
import {artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_correction_pipeline_server.py'],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']});
let stderr='';child.stderr.on('data',chunk=>stderr+=chunk);
const lines=createInterface({input:child.stdout});
const timeout=setTimeout(()=>child.kill('SIGTERM'),30000);
const first=await Promise.race([once(lines,'line').then(([line])=>JSON.parse(line)),once(child,'exit').then(()=>{throw Error('Fixture failed: '+stderr);})]);
clearTimeout(timeout);lines.close();
const origin=`http://127.0.0.1:${first.port}`,ticket='5123456';
const browser=await chromium.launch({headless:true});
const errors=[],calls=[];
let page;
const state=async()=>{const response=await fetch(origin+'/_fixture/state');assert(response.ok);return response.json();};
try{
  page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.url()===origin+'/api/run')calls.push(request.postDataJSON());});
  await page.goto(origin);await page.waitForFunction(()=>nativeProjectAvailable&&draftFirstCorrectionsAvailable);
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  async function submit(query){
    await page.locator('#query').fill(query);
    const response=page.waitForResponse(response=>response.url()===origin+'/api/run');
    await page.locator('#submit').click();const result=await response;
    if(result.status()!==200)assert.fail(await result.text());
    await page.waitForFunction(()=>!runInFlight);
  }
  await submit('MAKE SURE TO NEVER INCLUDE A DASH LIKE THIS. THIS IS AI SLOP. save where it needs to be saved.');
  let saved=await state();
  assert.equal(saved.counts.drafts,1,JSON.stringify(saved.history));assert.equal(saved.counts.plans,1);
  assert.equal(calls.length,1,'The interface starts one bound correction, not another recovery prompt');
  assert.equal(saved.ticket.turns.at(-1).correction_save.status,'already_covered');
  assert.equal(saved.ticket.turns.at(-1).correction_save.evidence_verified,true);
  assert.equal(saved.ticket.turns.at(-1).reply_check_draft,true);
  assert.doesNotMatch(await page.locator('#output .copy-card pre').first().textContent(),/—/);
  assert.match(await page.locator('#correction-receipt').innerText(),/already|existing/i);
  assert.doesNotMatch(await page.locator('#correction-receipt').innerText(),/blocked|incomplete/i);
  assert.equal(saved.other.turns.at(-1).text,saved.original);
  assert.equal(saved.ticket.has_session,true);assert.deepEqual(saved.integrity,{});
  assert.equal(saved.owner.split('No em dashes').length-1,1,'Existing guidance is not duplicated');

  // A genuinely new reusable change must save real active/canonical text and
  // inventory hashes, then survive reload with both new draft fields retained.
  await fetch(origin+'/_fixture/scenario',{method:'POST',body:JSON.stringify('new')});
  const query='Use separate sentences instead of semicolon joins in composed replies. Save this where it belongs.';
  const paste='You can submit a request by mail.\n\nno... requests go through the website now. Use separate sentences instead of semicolon joins.';
  await submit(paste);saved=await state();
  assert.equal(calls.at(-1).query,paste);
  assert.equal(saved.ticket.turns.at(-1).incoming_id,101);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
  assert.match(await page.locator('#output .copy-card pre').first().innerText(),/Use the website for requests/);
  assert.equal(saved.counts.drafts,2);assert.equal(saved.counts.plans,2);
  assert.equal(saved.ticket.turns.at(-1).correction_save.status,'saved');
  assert.equal(saved.ticket.turns.at(-1).correction_save.source_verified,true);
  assert.equal(saved.verified_sources,2);
  assert.match(saved.owner,/Use separate sentences instead of semicolon joins/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.doesNotMatch(await page.locator('#output .copy-card pre').first().textContent(),/—|;/);
  assert.match(await page.locator('#output').textContent(),/No external action confirmed/);
  await page.reload();await page.waitForFunction(()=>nativeProjectAvailable);
  await page.evaluate(ticket=>openTicket(ticket),ticket);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.doesNotMatch(await page.locator('#output .copy-card pre').first().textContent(),/—|;/);
  assert.equal((await state()).counts.drafts,2,'Opening saved work does not rerun a correction');

  await submit(query);saved=await state();
  assert.equal(saved.ticket.turns.at(-1).correction_save.status,'already_covered');
  assert.equal(saved.owner.split('Use separate sentences instead of semicolon joins').length-1,1);
  const prior=saved.ticket.turns.at(-1);
  await fetch(origin+'/_fixture/scenario',{method:'POST',body:JSON.stringify('blocked')});
  await submit('Please retain the label.\n\nNo need to say that. Ask them if they want us to schedule a visit.');
  saved=await state();
  const revision=saved.ticket.turns.at(-1);
  assert.equal(calls.length,4,'One request per correction, no second Draft reply');
  assert.equal(saved.counts.drafts,4);
  assert.equal(saved.counts.plans,4,'Implicit correction still gets a future-use review');
  assert.equal(revision.draft_update.base_request_id,prior.request_id);
  assert.equal(revision.incoming_id,101);
  assert.equal(revision.correction_save.status,'blocked');
  assert.equal(await page.locator('#ticket-incoming').getAttribute('data-draft-ready'),'true');
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  const reply=page.locator('#output .copy-card pre').first();
  assert.equal(await reply.isVisible(),true);
  assert.match(await reply.textContent(),/Would you like us to schedule a visit/);
  assert.match(await page.locator('#correction-receipt').innerText(),/Correction save blocked/);
  assert.equal(saved.other.turns.at(-1).text,saved.original);
  assert.equal(saved.counts.forbidden,0);assert.deepEqual(errors,[]);
  const screenshot=await artifactPath('correction-pipeline.png');
  await page.screenshot({path:screenshot});
  async function openScenario(mode){
    const changed=await fetch(origin+'/_fixture/scenario',{method:'POST',body:JSON.stringify(mode)});
    assert.equal(changed.status,200);
    await page.reload();await page.waitForFunction(()=>nativeProjectAvailable);
    await page.evaluate(ticket=>openTicket(ticket),ticket);
  }
  await openScenario('handoff');
  assert.match(await reply.innerText(),/synthetic handoff/);
  await submit('dont let them know we are unsure. provide the support email');
  saved=await state();
  assert.equal(calls.at(-1).ticket_draft_binding.request_id,'handoff');
  assert.equal(saved.ticket.turns.at(-1).draft_update.base_request_id,'handoff');
  assert.equal(saved.ticket.draft_incoming_id,101);
  assert.equal(await reply.isVisible(),true);
  assert.match(await reply.innerText(),/support@example\.invalid/);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  await openScenario('followups');
  for (const addition of ['we would need their preferred contact method','or they can ask their representative']) {
    const base=saved.ticket.draft_binding;
    await submit(addition);
    saved=await state();
    assert.deepEqual(calls.at(-1).ticket_draft_binding,base);
    assert.ok(saved.ticket.turns.at(-1).draft_update,addition);
    assert.equal(saved.ticket.turns.at(-1).draft_update.base_request_id,base.request_id);
    assert.equal(saved.ticket.draft_incoming_id,101);
    assert.equal(await reply.isVisible(),true);
    assert.match(await reply.innerText(),/preferred contact method/);
    assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
    assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  }
  await openScenario('followups');
  assert.match(await reply.innerText(),/preferred contact method\. Or ask your representative\./);
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  await openScenario('receipt');
  const selected=saved.ticket.draft_binding;
  await submit('they just said they received the link');
  saved=await state();
  assert.deepEqual(calls.at(-1).ticket_draft_binding,selected);
  assert.equal(saved.ticket.turns.at(-1).draft_update.base_request_id,selected.request_id);
  assert.equal(saved.ticket.turns.at(-1).draft_edit_draft,true);
  assert.equal(saved.ticket.draft_incoming_id,101);
  assert.equal(saved.counts.plans,6,'A reported case fact does not change reusable instructions');
  for (const reopen of [false,true]) {
    if (reopen) await openScenario('receipt');
    assert.match(await page.locator('#output').innerText(),/Receipt of the synthetic link confirmed/);
    assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false);
    assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  }
  await openScenario('next-message');
  assert.equal(await reply.isVisible(),false);
  assert.equal(await page.locator('#ticket-reply-needed').isVisible(),true);
  assert.equal(calls.length,8,'One request per edit, including consecutive follow-ups and reload');
  assert.equal(saved.counts.drafts,8);
  assert.equal(saved.counts.plans,6,'Both additions receive a separate future-use review');
  assert.equal((await state()).counts.forbidden,0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',checks:'real UI/HTTP/source save, canonical mirrors, inventory hashes, independent maintenance, exact caller, no duplicate rules, reload persistence, unchanged other ticket, no external actions; deterministic model fixture',screenshot}));
}catch(error){
  if(page)await page.screenshot({path:await artifactPath('correction-pipeline-failure.png')});
  if(stderr)console.error(stderr);throw error;
}finally{
  await browser.close();child.kill('SIGTERM');await once(child,'exit');
}
