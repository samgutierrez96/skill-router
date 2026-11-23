// Real layout with fictional transport only. No live records/model/sends/posts.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js','thread-rail.js',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const slack='https://example.slack.com/archives/CTEST/p1234567890123456';
const receipt={note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'};
const short={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',response_kind:'maintenance',
  result:'The fictional source correction could not be saved. The earlier actions are unchanged.',
  correction_save:{status:'blocked',message:'Fictional exact-source match unavailable. Nothing was saved.'},
  workflow:{stage:'slack_sent',posted_note:receipt,slack_url:slack,customer_url:receipt.customer_url,
    message:'Slack delivery and the OpsHub note are confirmed.'}};
const note=lines=>'```\nProperty Address: 123 Example Lane\n\nReason for Call: Fictional appointment question.\n\nCustomer Concerns: Access details.\n\nSolution Offered: '
  +Array.from({length:lines},(_,i)=>`Fictional note detail ${i+1}. Keep controls reachable.`).join('\n')+'\n\nFollow Up Link: N/A\n```';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'synthetic',call_id:'synthetic-call',ready:true}};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/run'||/apply-correction|zendesk-submit|zendesk-notes/.test(path))throw Error('Layout/status checks must never submit or save.');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const render=async data=>{
    await page.evaluate(data=>{chooseWorkspace(data.route);displayRunResult(data,'1.0');},data);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const visible=selector=>page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight
    &&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
  for(const theme of ['light','dark'])for(const [width,height] of [[1880,1100],[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await render(short);
    const fit=await page.evaluate(()=>{
      const body=document.querySelector('.conversation-body'),box=body.getBoundingClientRect(),footer=document.querySelector('.composer-area').getBoundingClientRect();
      const nodes=[...body.children].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.height;});
      return {bottom:footer.bottom,top:footer.top,gap:footer.top-Math.max(...nodes.map(el=>el.getBoundingClientRect().bottom)),scrolls:body.scrollHeight>body.clientHeight+2,bodyBottom:box.bottom};
    });
    assert.equal(await page.locator('#workflow-heading').textContent(),'Slack sent · OpsHub note posted');
    assert.match(await page.locator('#workflow-message').textContent(),/✓ Slack message sent.*✓ OpsHub note posted/s);
    assert.equal(await page.locator('#workflow-buttons button').count(),0,'A receipt-backed note cannot offer a duplicate post');
    assert.equal(await page.locator('#workflow-form').isVisible(),false,'Stale stage cannot ask to finish an already posted note');
    assert.equal(await page.locator('#correction-receipt').isVisible(),true,'The distinct source-save blocker stays visible');
    assert(await visible('#query'),`${theme} ${width}×${height}: composer visible`);
    if(height===1100){assert.equal(fit.scrolls,false);assert(fit.gap>=0&&fit.gap<60,`Short result has no empty middle: ${JSON.stringify(fit)}`);assert(fit.bottom<height-150,'Short composer follows content instead of stretching to the bottom');}
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.ADAPTIVE_SCREENSHOT&&height===1100)await page.screenshot({path:process.env.ADAPTIVE_SCREENSHOT.replace('.png',`-short-${theme}.png`)});
    const long={status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-long',result:note(100),
      workflow:{stage:'drafted',draft_id:'synthetic-draft',draft_url:'https://example.slack.com/archives/CTEST',message:'Fictional draft only. Send manually before posting the note.'}};
    await render(long);
    assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Long content genuinely scrolls');
    for(const p of [0,.5,1]){
      await page.locator('.conversation-body').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,p);
      assert(await visible('#query'));assert(await visible('#workflow-buttons button'),'Long results keep guarded actions reachable');
    }
    assert.equal(await page.locator('.composer-area').evaluate(el=>Math.abs(el.getBoundingClientRect().bottom-innerHeight)<3),true,'Long composer reaches the viewport bottom');
    // Expansion, collapsing, typing and resizing adapt through CSS, never a new action.
    await render({status:'finished',route:'xa-notes',result:note(1)});
    await page.locator('#query').fill('Unsent fictional follow-up\nSecond line stays with this view.');
    await page.locator('#query').evaluate(el=>{el.style.height='110px';});
    assert(await visible('#query'),'Growing composer remains usable');
    assert.match(await page.locator('#query').inputValue(),/Second line/);
  }
  await page.setViewportSize({width:1463,height:697});
  const extra=Array.from({length:100},(_,i)=>`Fictional optional context ${i+1}.`).join('\n');
  await render({status:'finished',route:'xa-notes',result:note(1)+'\n\n'+extra});
  const compactBottom=await page.locator('.composer-area').evaluate(el=>el.getBoundingClientRect().bottom);
  await page.locator('.operator-context > summary').click();
  assert.equal(await page.locator('.conversation-body').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Opening long context switches naturally to scrolling');
  assert(await visible('#query'));
  await page.locator('.operator-context > summary').click();
  assert.equal(await page.locator('.composer-area').evaluate(el=>Math.abs(el.getBoundingClientRect().bottom)),compactBottom,'Collapsing context restores compact placement');
  await page.setViewportSize({width:1880,height:1100});
  assert(await visible('#query'),'Resizing keeps the existing composer node visible');
  await page.setViewportSize({width:1463,height:697});
  // The same conflicting saved stage is rendered read-only, without rewriting evidence.
  for(const stage of ['complete','slack_sent']){
    const data={...short,response_kind:undefined,correction_save:undefined,workflow:{...short.workflow,stage}};
    const before=JSON.stringify(data);await render(data);
    assert.equal(await page.locator('#workflow-heading').textContent(),'Slack sent · OpsHub note posted');
    assert.equal(JSON.stringify(data),before);
    assert.equal(await page.locator('#workflow-buttons button').count(),0);
  }
  await render({...short,response_kind:undefined,correction_save:undefined,workflow:{stage:'slack_sent',slack_url:slack}});
  assert.equal(await page.locator('#workflow-heading').textContent(),'Slack sent · OpsHub note pending');
  assert.equal(await page.getByRole('button',{name:'Post OpsHub note',exact:true}).count(),1);
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/✓ OpsHub note posted/);
  await render({...short,response_kind:undefined,correction_save:undefined,workflow:{stage:'complete',note_id:'not-a-receipt'}});
  assert.equal(await page.locator('#workflow-heading').textContent(),'Verify before retrying');
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/✓ OpsHub note posted/);
  await render({...short,response_kind:undefined,correction_save:undefined,needs_input:true,
    workflow:{...short.workflow,question:'Please provide the fictional follow-up detail.'}});
  assert.equal(await page.locator('#workflow-form').isVisible(),true,'An earlier post does not erase an independent input request');
  await render({...short,source_refresh_required:true,status:'needs_input'});
  assert.equal(await page.locator('#workflow-heading').textContent(),'Request blocked · No new post');
  assert.doesNotMatch(await page.locator('#workflow-message').textContent(),/✓ OpsHub note posted/);
  assert.deepEqual(errors,[]);assert.equal(calls.some(c=>c.path==='/api/run'||/apply-correction|zendesk-submit|zendesk-notes/.test(c.path)),false);
  console.log('PASS: short results follow content, long controls stay pinned, both themes/five sizes, growing input, receipt-consistent labels, no duplicate post, preserved source blockers, legacy/source-refresh guards and no operational requests.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
