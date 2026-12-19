// Real page, HTTP, workflow, receipt parsing and reload. Only the provider is synthetic.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const child=spawn('python3',['scripts/fake_thread_post_server.py'],{stdio:['ignore','pipe','inherit']});
const lines=createInterface({input:child.stdout});
let browser;
try {
  const [port]=await Promise.race([once(lines,'line'),once(child,'exit').then(()=>assert.fail('Fixture exited'))]);
  assert.ok(Number(port)>1024 && Number(port)!==4178);
  const origin='http://127.0.0.1:'+Number(port);
  const state=async()=>await (await fetch(origin+'/_fixture')).json();
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1190,height:900}});
  page.setDefaultTimeout(5000);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const req=route.request();
    if(!req.url().startsWith(origin+'/'))return route.abort();
    if(req.url()===origin+'/api/run'||req.url()===origin+'/api/stop')requests.push(req.postDataJSON());
    return route.continue();
  });
  const open=async id=>{
    await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),id);
    await page.evaluate(id=>showRequest(id),id);
  };
  const post=page.getByRole('button',{name:'Post it',exact:true});
  const buttons=page.locator('#workflow-buttons button');
  await open('check');
  const initial=await state();
  assert.equal(initial.calls.length,0);
  for(const attempt of [1,2]){
    assert.deepEqual(await buttons.allTextContents(),['Post it']);
    assert.equal(await page.locator('#workflow-heading a').getAttribute('href'),'https://example.slack.com/archives/CTEST/p1234567890123456');
    assert.match(await page.locator('#workflow-message').innerText(),/could not check existing notes/);
    const box=await post.boundingBox();
    await post.click();
    await page.locator('#stop-request').waitFor({state:'visible'});
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await page.waitForFunction(()=>!runInFlight);
    const result=await state(), last=result.runs.at(-1);
    assert.equal(requests.length,attempt);
    assert.equal(requests.at(-1).workflow_action,'post_note');
    assert.equal(requests.at(-1).workflow_id,initial.handle);
    assert.equal(result.calls.length,attempt,JSON.stringify(last.data).slice(0,800));
    assert.equal(result.notes.length,attempt-1);
    if(attempt===1){
      assert.equal(last.data.status,'partial',JSON.stringify(last.data).slice(0,800));
      assert.ok(!last.data.workflow.posted_note);
      await open(last.id);
    }else{
      assert.equal(result.notes[0].contextIdentifier,'00000000-0000-4000-8000-000000000042');
      assert.equal(result.notes[0].contextType,'CONTACT');
      assert.equal(last.data.workflow.stage,'complete',JSON.stringify(last.data).slice(0,900));
      assert.equal(last.data.workflow.note_id,'synthetic-note');
      assert.equal(last.data.workflow.slack_url,'https://example.slack.com/archives/CTEST/p1234567890654321');
      await open(last.id);
      assert.equal(await post.count(),0);
      assert.match(await page.locator('#workflow-heading').innerText(),/posted/i);
      assert.equal((await state()).notes.length,1);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: stopped post → read-only check → Post it → denied read (zero writes) → explicit Post it → one CONTACT receipt, exact reply, no Slack resend or replay on reload.');
}finally{
  await browser?.close();
  lines.close();
  child.kill('SIGTERM');
}
