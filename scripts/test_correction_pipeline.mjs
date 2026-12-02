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
  await submit(query);saved=await state();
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
  assert.equal(saved.other.turns.at(-1).text,saved.original);
  assert.equal(saved.counts.forbidden,0);assert.deepEqual(errors,[]);
  const screenshot=await artifactPath('correction-pipeline.png');
  await page.screenshot({path:screenshot});
  console.log(JSON.stringify({status:'PASS',checks:'real UI/HTTP/source save, canonical mirrors, inventory hashes, independent maintenance, exact caller, no duplicate rules, reload persistence, unchanged other ticket, no external actions; deterministic model fixture',screenshot}));
}catch(error){
  if(page)await page.screenshot({path:await artifactPath('correction-pipeline-failure.png')});
  if(stderr)console.error(stderr);throw error;
}finally{
  await browser.close();child.kill('SIGTERM');await once(child,'exit');
}
