// Real browser, HTTP, history and continuation. No live transport or customer data.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
import {artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_pending_note_server.py'],{stdio:['ignore','pipe','inherit']});
const lines=createInterface({input:child.stdout});
let browser,page,origin;
const started=performance.now();
const state=async()=>await (await fetch(origin+'/_fixture')).json();
try{
  const [port]=await Promise.race([once(lines,'line'),once(child,'exit').then(()=>assert.fail('Fixture exited'))]);
  origin='http://127.0.0.1:'+Number(port);
  browser=await chromium.launch({headless:true});
  page=await browser.newPage({viewport:{width:1200,height:1110}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(4500);
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const open=async id=>{
    await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),id);
    await page.evaluate(id=>showRequest(id),id);
  };
  const buttons=page.locator('#workflow-buttons button');
  const names=['Alex Morgan','Alex Example'];
  await open('older-edit');
  assert.deepEqual(await buttons.allTextContents(),names);
  assert.match(await page.locator('[data-workflow-blocker]').innerText(),/Revised draft/);
  assert.deepEqual((await state()).calls,[]);
  await open('original');
  assert.deepEqual(await buttons.allTextContents(),names);
  const stale=await buttons.first().elementHandle();
  await page.locator('#query').fill('i also explained they should email us the listing agreement');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>!runInFlight);
  const after=await state(),edit=after.runs.at(-1);
  assert.deepEqual(after.calls,['draft']);
  assert.equal(edit.data.pending_note_edit?.changed,true,JSON.stringify(edit));
  assert.equal(edit.data.task_post_requested,true);
  assert.equal(edit.data.notes_chat.call_id,'call');
  assert.equal(edit.data.post_receipt,undefined);
  assert.equal(after.chat.needs_input,true);
  await stale.evaluate(el=>el.click());
  for(const reload of [false,true]){
    if(reload)await open(edit.id);
    assert.match(await page.locator('#output .copy-card pre').innerText(),/email the listing agreement/);
    assert.match(await page.locator('[data-workflow-blocker]').innerText(),/Note updated locally/);
    assert.deepEqual(await buttons.allTextContents(),names);
    assert.equal(await buttons.first().isVisible(),true);
    assert.deepEqual((await state()).calls,['draft']);
  }
  const preview=await artifactPath('pending-note.png');
  await page.locator('.conversation-body').screenshot({path:preview});
  console.log('Preview: '+preview);
  await buttons.first().click();
  if(await page.locator('#workflow-continue').isVisible())await page.locator('#workflow-continue').click();
  await page.waitForFunction(()=>!runInFlight);
  const final=await state(),last=final.runs.at(-1).data;
  assert.deepEqual(final.calls,['draft','resume']);
  assert.equal(last.post_status,'posted',JSON.stringify(last));
  assert.equal(last.merge_receipt.status,'completed');
  assert.equal(last.notes_chat.call_id,'call');
  assert.match(await page.locator('#output .copy-card pre').innerText(),/email the listing agreement/);
  assert.equal(await page.locator('#workflow-panel').isVisible(),false);
  const completion=await artifactPath('completed-note.png');
  await page.locator('.workspace').screenshot({path:completion});
  console.log('Completion: '+completion);
  assert.deepEqual(errors,[]);
  console.log('PASS: mid-merge correction, reload, stale controls, same-caller answer and synthetic receipts.');
}catch(error){
  if(page)console.error((await page.locator('body').innerText()).slice(-1800),JSON.stringify((await state()).runs.at(-1)).slice(-1200));
  throw error;
}finally{
  await browser?.close();lines.close();child.kill('SIGTERM');
  console.log('Isolated fixture time (ms):',Math.round(performance.now()-started));
}
