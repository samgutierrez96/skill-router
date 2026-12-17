// Presentation checks on synthetic DOM/loopback only; no live app or connectors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/ticket-status-summary.css">
      <style>body{margin:20px;background:var(--surface);color:var(--text-strong);font:14px/1.5 Arial}main{max-width:820px;margin:auto}#output{display:block}.copy-card{padding:16px;border:1px solid #736D68;border-radius:8px}pre,textarea{white-space:pre-wrap;max-width:100%;box-sizing:border-box}button{padding:10px;margin-top:12px}#output>section{margin-bottom:12px}[hidden]{display:none!important}</style>
      <main><section id="load"><p>Loading saved conversation for ticket #5123456…</p></section>
      <div id="draft-navigation"><nav class="draft-pair-nav"><div class="draft-tabs" role="tablist">Customer reply · Internal note</div></nav></div>
      <p id="timer">Processing time: 90.0s</p><div id="output" class="visible" data-draft-pair="true">
      <section data-destination-merge-followup data-merge-followup-state="submission_unconfirmed"><h3>After the merge</h3><p>The destination submission needs verification. Do not send/post it again.</p><button>Open destination to verify submission</button></section>
      <p data-ticket-merge-result>Merge verified · #5123457 closed → #5123456. Continue with the normal reply controls below. Nothing additional was sent.</p>
      <section data-ticket-submission-outcome><strong>Reply saved · SMS handoff unconfirmed</strong><p>An earlier submission on this ticket is blocking the new draft. Reply and ticket changes are verified in Zendesk. SMS handoff is not yet confirmed. Verify the saved SMS attempt; do not resend.</p></section>
      <section data-ticket-draft-saved><strong>Customer reply and internal note updated · Saved locally · Not posted</strong><p data-draft-processing-time>Processing time: 34.1s</p></section>
      <section class="copy-card"><pre>Synthetic customer reply. Preserve the exact copy.</pre><textarea>Unsent synthetic draft edit.</textarea></section>
      </div><div id="dock"><button data-ticket-verify>Verify submission outcome</button><button data-submit-prepare hidden>Review submission</button><textarea id="composer">Unsent synthetic request.</textarea></div></main>
      <script src="/ticket-status-summary.js"></script><script>
      window.view={ticket:'5123456',renderedTicket:'5123456',route:'zendesk',version:1,loading:true};window.verifications=0;
      document.querySelector('[data-ticket-verify]').addEventListener('click',()=>verifications++);
      window.instance=TicketStatusSummary.create({output:document.querySelector('#output'),dock:document.querySelector('#dock'),timer:document.querySelector('#timer'),loadState:document.querySelector('#load'),current:()=>view});
      </script>`);return;
  }
  if(!['/theme.css','/ticket-status-summary.js','/ticket-status-summary.css'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/css');res.end(await readFile(new URL(path.slice(1),root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>{requests.push(route.request().url());return route.request().url().startsWith(origin+'/')?route.continue():route.abort();});
  await page.goto(origin);
  const banner=page.locator('[data-ticket-status-summary]'),details=banner.locator('details');
  await banner.waitFor();
  assert.match(await banner.innerText(),/Reply saved · SMS handoff unconfirmed/);
  assert.match(await banner.innerText(),/earlier submission.*not yet confirmed.*do not resend/s);
  assert.doesNotMatch(await banner.innerText(),/Not posted|Merge verified|Processing time|After the merge/);
  for(const selector of ['[data-ticket-submission-outcome]','[data-ticket-merge-result]','[data-ticket-draft-saved]','[data-destination-merge-followup]','#timer','#load'])
    assert.equal(await page.locator(selector).isVisible(),false,selector+' folds into the current outcome');
  assert.equal(await page.getByRole('button',{name:/verify submission|Open destination/i}).count(),1,'Only the existing verification action is visible');
  assert.equal(await page.evaluate(()=>verifications),0,'Opening performs no action');
  await details.locator('summary').click();
  assert.match(await details.innerText(),/Merge verified.*Current draft:.*Not posted/s);
  assert.doesNotMatch(await details.innerText(),/Processing time/);
  assert.equal(await page.locator('#draft-navigation [data-draft-duration]').innerText(),'34.1s','Warnings do not hide the matching draft time');
  await page.keyboard.press('Escape');
  assert.equal(await details.evaluate(node=>node.open),false);
  assert.equal(await details.locator('summary').evaluate(node=>node===document.activeElement),true);
  for(const theme of ['light','dark'])for(const width of [1440,640,390]){
    await page.setViewportSize({width,height:800});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert((await banner.boundingBox()).height<220,'One compact blocker at '+theme+'/'+width);
    assert.equal(await page.locator('.copy-card pre').textContent(),'Synthetic customer reply. Preserve the exact copy.');
    assert.equal(await page.locator('.copy-card textarea').inputValue(),'Unsent synthetic draft edit.');
    assert.equal(await page.locator('#composer').inputValue(),'Unsent synthetic request.');
    if(width!==640){const path=await artifactPath('ticket-status-'+theme+'-'+width+'.png');await page.screenshot({path});console.log('SCREENSHOT '+path);}
  }
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  assert.equal(await page.evaluate(()=>verifications),1,'The original action handler remains in charge');
  await page.evaluate(()=>{
    const status=document.createElement('section');status.dataset.ticketCurrentStatus='5123456';status.innerHTML='<h2>✓ Ticket marked Solved</h2><p>This confirms ticket status, not the saved submission.</p>';document.querySelector('#output').prepend(status);
    const local=document.createElement('section');local.dataset.localDraftSave='error';local.innerHTML='<strong>Draft not saved</strong><p>The local save failed. Your unsaved edit is preserved.</p>';document.querySelector('#output').prepend(local);
  });
  await page.waitForFunction(()=>document.querySelector('[data-ticket-status-summary]').innerText.includes('Draft not saved'));
  assert.match(await banner.innerText(),/Ticket marked Solved.*SMS handoff unconfirmed/s);
  assert.match(await banner.innerText(),/Draft not saved.*local save failed/s,'Independent save errors stay above the draft');
  await page.evaluate(()=>{view.loadError='Synthetic unavailable';document.querySelector('#load p').textContent='Could not load ticket: Synthetic unavailable.';});
  await page.locator('#load').waitFor({state:'visible'});
  await page.evaluate(()=>{view.loadError=null;document.querySelector('[data-ticket-verify]').hidden=true;});
  await page.locator('[data-destination-merge-followup]').waitFor({state:'visible'});
  await details.locator('summary').click();
  await page.evaluate(()=>{view={...view,ticket:'5123458',renderedTicket:'5123458',version:2,loading:false};document.querySelector('#output').innerHTML='<section data-ticket-draft-saved><strong>Internal note updated · Saved locally · Not posted</strong><p data-draft-processing-time>Processing time: 2.0s</p></section><section class="copy-card"><pre>Other synthetic note.</pre></section>';});
  await page.waitForFunction(()=>document.querySelector('#draft-navigation [data-draft-duration]')?.innerText==='2.0s');
  assert.equal(await banner.locator('strong').innerText(),'Saved locally');
  assert.equal(await page.locator('#output [data-ticket-status-summary]').count(),0);
  assert.equal(await details.isVisible(),false,'No extra receipts on the new draft');
  assert.equal(await page.locator('[data-ticket-status-details]').evaluate(node=>node.open),false,'Another ticket starts collapsed');
  assert.doesNotMatch(await banner.textContent(),/5123457|SMS handoff|34.1s/,'No receipt or time leaks across tickets');
  await page.evaluate(()=>{
    const receipt=document.createElement('p');receipt.dataset.ticketMergeResult='true';
    receipt.textContent='Merge verified for this synthetic ticket.';document.querySelector('#output').prepend(receipt);
  });
  await page.locator('#draft-navigation details > summary').click();
  assert.match(await details.innerText(),/Merge verified for this synthetic ticket/);
  assert.equal(await page.locator('#draft-navigation [data-draft-duration]').innerText(),'2.0s');
  await page.evaluate(()=>document.querySelector('[data-ticket-merge-result]').remove());
  assert.equal(await details.isVisible(),false);
  assert.equal(await details.evaluate(node=>node.open),false);
  await page.evaluate(()=>{view.route='xa-notes';document.querySelector('#output').classList.add('notes');});
  await banner.waitFor({state:'detached'});
  assert.equal(await page.locator('[data-draft-duration]').count(),0);
  assert.equal(await page.locator('[data-ticket-draft-saved]').isVisible(),true,'Other workflows retain their display');
  assert.deepEqual(errors,[]);
  assert(requests.every(url=>!url.includes('/api/')),'Rendering/disclosures never retrieve, generate, save or post');
  console.log('PASS: inline draft timing, separate blocker, optional history, original verification only, unresolved/save/status independence, accessible disclosure, responsive themes, exact unsent text, ticket/workflow isolation; zero API calls.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
