// Own headless browser and synthetic loopback APIs; never attach to live Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const now=Date.now(),calls=[],errors=[];
const runs=['xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification','auto'].map((route,i)=>({
  id:'case-'+i,route,query:'Synthetic unusual '+route,state:i===4?'running':'finished',
  createdAt:now-i*1000,updatedAt:now-i*1000,seenAt:null,
  data:i===4?null:{route,status:'partial',result:'Synthetic unusual call '+i,needs_input:true}
}));
const tickets=[{ticket_id:'5123456',updated:now/1000,turns:[],inbox_summary:{subject:'Synthetic unusual ticket'}}];
const before=JSON.stringify({runs,tickets});let preferences={},failNext=false,waitNext=null;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    if(path==='/api/chat-history'&&payload.action==='set_starred') {
      if(failNext) {failNext=false;res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic save unavailable.'}));return;}
      if(waitNext) {const wait=waitNext;waitNext=null;await wait;}
      for(const key of payload.keys)preferences[key]={...preferences[key],starred:payload.starred};
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',preferences}));return;
    }
    const data=path==='/api/chat-history'?{runs,preferences,ticket_history:tickets}
      :path==='/api/notes-chat'?{notes_chat:{ready:true,id:'synthetic-ready'}}
      :path==='/api/zendesk-status'?{tickets:[]}: {tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^[a-z-]+\.(?:html|js|css)$/.test(file)){res.writeHead(404);res.end();return;}
  try {const data=await readFile(new URL('../'+file,import.meta.url));res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(data);}
  catch {res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-star').length===6);
  const filter=page.locator('#history-filters');
  await filter.selectOption('starred');
  assert.match(await page.locator('#request-list').innerText(),/No starred conversations yet/);
  await filter.selectOption('all');
  await page.locator('#query').fill('Unsent synthetic customer follow-up');
  const query=await page.locator('#query').inputValue();
  const originalSelection=await page.locator('#workspace-title').innerText();
  const rows=await page.locator('.conversation-row').evaluateAll(nodes=>nodes.map(node=>node.dataset.conversationKey));
  for(const key of rows) {
    const star=page.locator(`.conversation-row[data-conversation-key="${key}"] .conversation-star`);
    assert.equal(await star.isEnabled(),true,'A bookmark is available even on a running workflow');
    await star.click();
    await page.waitForFunction(key=>document.querySelector(`[data-conversation-key="${key}"] .conversation-star`)?.getAttribute('aria-pressed')==='true',key);
  }
  assert.match(await page.locator('option[value="starred"]').innerText(),/Starred · 6/);
  assert.equal(await page.locator('#workspace-title').innerText(),originalSelection,'Starring never opens a different conversation');
  assert.equal(await page.locator('#query').inputValue(),query);
  await filter.selectOption('starred');
  await page.locator('#history-search').fill('agent-verification');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===1);
  assert.equal(await page.locator('.conversation-row').getAttribute('data-category'),'verifications');
  await page.locator('#history-search').fill('no such example');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===0);
  await page.locator('#history-search').fill('');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===6);
  const selected=page.locator('.conversation-row[data-conversation-key="notes:case-0"] .conversation-star');
  failNext=true;await selected.click();
  await page.waitForFunction(()=>document.querySelector('#history-star-status').textContent.includes('Could not confirm'));
  assert.equal(await selected.getAttribute('aria-pressed'),'true','Failure keeps the saved bookmark');
  assert.equal(await page.locator('#history-star-status').isVisible(),true,'Save errors are not hidden in Manage history');
  let release;waitNext=new Promise(resolve=>{release=resolve;});
  await selected.click();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="notes:case-0"] .conversation-star')?.disabled);
  assert.equal(await selected.getAttribute('aria-pressed'),'true','The icon changes only after a save receipt');
  release();
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===5);
  assert.equal(await filter.evaluate(node=>node===document.activeElement),true,'Unstarring a filtered row restores usable keyboard focus');
  await filter.selectOption('all');
  assert.equal(await selected.getAttribute('aria-pressed'),'false');
  await selected.focus();await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="notes:case-0"] .conversation-star')?.getAttribute('aria-pressed')==='true');
  assert.equal(await selected.evaluate(node=>node===document.activeElement),true,
    'Keyboard focus stays on the bookmark when its row remains visible');
  waitNext=new Promise(resolve=>{release=resolve;});
  await selected.click();
  await page.locator('#query').focus();
  await page.locator('#query').fill('Typing while a bookmark saves');
  release();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="notes:case-0"] .conversation-star')?.getAttribute('aria-pressed')==='false');
  assert.equal(await page.locator('#query').evaluate(node=>node===document.activeElement),true,
    'A late bookmark response must not steal focus from typing or navigation');
  assert.equal(await page.locator('#query').inputValue(),'Typing while a bookmark saves');
  await selected.click();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="notes:case-0"] .conversation-star')?.getAttribute('aria-pressed')==='true');
  await page.screenshot({path:await artifactPath('conversation-stars-wide.png')});
  await page.reload();
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-star[aria-pressed="true"]').length===6);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  await page.locator('#mobile-toggle').click();
  assert.equal(await page.locator('.conversation-star').first().isVisible(),true);
  await page.locator('#history-filters').selectOption('starred');
  const geometry=await page.locator('.conversation-row').first().evaluate(node=>{
    const star=node.querySelector('.conversation-star').getBoundingClientRect(),open=node.querySelector('.conversation-open').getBoundingClientRect();
    return {starLeft:star.left,starRight:star.right,openRight:open.right,width:innerWidth};
  });
  await page.screenshot({path:await artifactPath('conversation-stars-narrow-dark.png')});
  assert.ok(geometry.starLeft>=geometry.openRight-1,'Bookmark control does not cover the conversation text: '+JSON.stringify(geometry));
  assert.ok(geometry.starRight<=geometry.width,'Control fits inside the mobile drawer');
  const touch=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await touch.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const touchPage=await touch.newPage();touchPage.on('pageerror',error=>errors.push(error.message));
  await touchPage.goto(`http://127.0.0.1:${server.address().port}/`);
  await touchPage.locator('#mobile-toggle').click();
  await touchPage.waitForFunction(()=>document.querySelectorAll('.conversation-star').length===6);
  const target=touchPage.locator('.conversation-star').first();
  const size=await target.boundingBox();
  assert.ok(size.width>=44&&size.height>=44,'Touch bookmarks have a 44px target');
  await target.tap();
  await touchPage.waitForFunction(()=>document.querySelectorAll('.conversation-star[aria-pressed="true"]').length===5);
  await touch.close();
  assert.equal(JSON.stringify({runs,tickets}),before,'Bookmark actions never rewrite workflow state or receipts');
  assert.equal(calls.filter(call=>['/api/run','/api/notes-post','/api/escalation-continue','/api/ticket-submit'].includes(call.path)).length,0,
    'Starring, filtering and searching never continue or submit workflows');
  assert.deepEqual(errors,[]);
  console.log('PASS: visible cross-workflow stars, save receipts/failure/delay, search/filter/count, reload persistence, preserved selection/composer, keyboard focus and narrow/dark layout.');
  console.log('Screenshots:',await artifactPath('conversation-stars-wide.png'),await artifactPath('conversation-stars-narrow-dark.png'));
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
