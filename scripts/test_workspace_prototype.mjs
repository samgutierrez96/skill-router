// Isolated design concept only. No app server, customer data, or live connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const html=await readFile(new URL('../design/workspace-layout.html',import.meta.url));
const requests=[];
const server=createServer((req,res)=>{
  requests.push(req.url);
  if(req.url!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const outbound=[];page.on('request',r=>outbound.push(r.url()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const visible=selector=>page.locator(selector).evaluate(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight
      &&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  const state=value=>page.selectOption('#preview-state',value);
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
      await page.setViewportSize({width,height});await state('ready');
      await page.check('#long-draft');
      for(const position of [0,.5,1]){
        await page.locator('#reading').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,position);
        assert(await visible('#primary'),`${theme} ${width}x${height}: main action at ${position}`);
        assert(await visible('#query'),'Composer stays visible');
      }
      assert(await page.locator('#reading').evaluate(el=>el.clientHeight>80),'Useful reading space');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await state('missing');
      assert(await visible('#primary'),'Missing-input continuation stays visible');
      assert(await visible('#question'),'Short required question is visible');
      assert(await visible('#query'),'Question does not displace composer');
      await page.locator('[data-choice="Private internal note"]').click();
      await page.locator('#primary').click();
      assert.equal(await page.inputValue('#delivery'),'Private internal note');
      await page.locator('#primary').click();
      assert(await visible('#review-next'),'Dialog next stays visible');
      await page.selectOption('#disposition','General appointment question');
      await page.selectOption('#ticket-status','Solved');
      await page.locator('#review-next').click();
      for(const position of [0,1]){
        await page.locator('#dialog-body').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,position);
        assert(await visible('#review-next'),'Exact review confirmation stays pinned');
      }
      await page.keyboard.press('Escape');assert.equal(await page.locator('#review-dialog').isVisible(),false);
      assert(await page.locator('#primary').evaluate(el=>el===document.activeElement),'Dialog returns focus to trigger');
      await state('complete');assert.match(await page.locator('#primary').textContent(),/Next example/);
      await state('unconfirmed');assert.match(await page.locator('#primary').textContent(),/verification/);
      await page.locator('#primary').click();assert.equal(await page.locator('#review-dialog').isVisible(),false,'Unconfirmed cannot resubmit');
      await state('ready');await page.uncheck('#long-draft');
    }
  }
  await page.reload();await state('missing');
  assert(await page.locator('#primary').isDisabled());
  await page.fill('#custom-answer','A fictional clarification, not permission to send');
  await page.locator('#primary').click();
  assert.equal(await page.inputValue('#preview-state'),'missing','Free text is not interpreted as delivery authorization');
  await state('ready');await page.check('#no-reply');
  assert.equal(await page.locator('#reply-tab').isVisible(),false);
  assert.equal(await page.locator('#reply-notice').isVisible(),true);
  assert.equal(await page.locator('#note-tab').getAttribute('aria-selected'),'true');
  await page.uncheck('#no-reply');await page.locator('#reply-tab').click();
  await page.locator('#edit-draft').click();await page.locator('#draft-body').fill('Fictional edited text retained across tabs.');
  await page.locator('#note-tab').click();await page.locator('#reply-tab').click();
  assert.equal(await page.locator('#draft-body').textContent(),'Fictional edited text retained across tabs.');
  await page.locator('#reply-tab').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#note-tab').getAttribute('aria-selected'),'true');
  await page.fill('#query','Keep this unsent draft request');
  await page.locator('#primary').click();await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#query'),'Keep this unsent draft request');
  await page.locator('#primary').click();
  await page.selectOption('#disposition','General appointment question');
  await page.selectOption('#ticket-status','Pending');
  await page.locator('#review-next').click();await page.locator('#review-next').click();
  assert.equal(await page.inputValue('#preview-state'),'complete','Simulated exact approval reaches demo completion');
  assert.match(await page.locator('#action-detail').textContent(),/Pending/,'Demo completion reports the selected status');
  await state('ready');await page.fill('#query','');
  await page.setViewportSize({width:1463,height:697});
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  await page.locator('#note-tab').click();await page.locator('#reading').evaluate(el=>el.scrollTop=0);
  if(process.env.WORKSPACE_PREVIEW_SCREENSHOT){
    await page.screenshot({path:process.env.WORKSPACE_PREVIEW_SCREENSHOT});
    await page.locator('#primary').click();
    await page.screenshot({path:process.env.WORKSPACE_PREVIEW_SCREENSHOT.replace('.png','-review.png')});
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);
  assert(requests.every(path=>path==='/'),'No operational endpoints requested');
  assert(outbound.every(url=>url===`http://127.0.0.1:${server.address().port}/`),'No external network');
  console.log('PASS: prototype states, dark/light, four window sizes, long content, fixed controls, focus, editing and no network actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
