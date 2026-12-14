// Synthetic visual navigation only; never attach to working Chrome or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const now = Date.now(), calls = [], errors = [];
const runs = [
  {id:'call-one',route:'xa-notes',query:'+1 202-555-0123 · 123 Example Lane · Walkthrough scheduling',
    data:{notes_chat:{call_id:'call-one'},post_status:'posted',result:'Walkthrough scheduling · Customer callback completed.'}},
  {id:'call-two',route:'xa-notes',query:'+1 202-555-0148 · 456 Sample Avenue · Final offer question',
    data:{notes_chat:{call_id:'call-two'},result:'Final offer appointment · Draft saved for review.'}},
  {id:'escalation',route:'xa-quick-slack',query:'789 Demo Drive · Closing date change',
    data:{workflow_id:'escalation',status:'needs_input',needs_input:true,result:'Please provide the requested closing date.'}},
  ...['5123456','5123457'].map((ticketId,i)=>({id:`ticket-${i}`,ticketId,route:'zendesk',query:`Ticket #${ticketId}`,
    data:{result:'Repeated generic response that should not hide the ticket subject.'}})),
].map((run,i)=>({...run,state:'finished',createdAt:now-i*60000,updatedAt:now-i*60000,seenAt:now,
  data:{status:'finished',route:run.route,...run.data}}));
const tickets = ['5123456','5123457'].map((ticket_id,i)=>({ticket_id,updated:(now-i*60000)/1000,turns:[],
  inbox_summary:{subject:i ? 'Access instructions for an appraisal' : 'Seller asks about the final offer',status:'open'}}));
const assets = new Set(['index.html','sidebar.css','sidebar.js','theme.css','theme.js','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
  'ticket-note-submit.js','automatic-corrections.js','ticket-inbox-sync.js']);
const server = createServer(async (req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw='';for await (const chunk of req) raw+=chunk;
    const body=raw ? JSON.parse(raw) : {};calls.push({path,body});
    let data={status:'finished'};
    if (path==='/api/chat-history') Object.assign(data,{runs,preferences:{},ticket_history:tickets});
    else if (path==='/api/ticket-chats') data.tickets=tickets;
    else if (path==='/api/notes-chat') data.notes_chat={id:'synthetic',ready:true};
    else if (path==='/api/runtime') data.zendesk_project_native=true;
    else if (path==='/api/zendesk-status') data.tickets=tickets.map(t=>({ticket_id:t.ticket_id,
      available:true,status:'open',label:'Open',ownership:'yours'}));
    else if (path==='/api/zendesk-review') Object.assign(data,{tickets:[],saved_tickets:tickets,has_more:false});
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',e=>errors.push(e.message));
  const base=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
  await page.goto(base+'/');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===5);
  const row=key=>page.locator(`[data-conversation-key="${key}"]`);
  const ticket=row('ticket:5123456'), note=row('notes:call-one'), escalation=row('workflow:escalation');
  for (const [item,label] of [[ticket,'Ticket'],[note,'Call note'],[escalation,'Escalation']]) {
    assert.equal(await item.locator('.workflow-tag').textContent(),label);
    assert.equal(await item.locator('.workflow-icon').getAttribute('aria-hidden'),'true');
    assert.equal(await item.locator('.conversation-title').getAttribute('title'),await item.locator('.conversation-title').textContent());
  }
  assert.equal(new Set(await Promise.all([ticket,note,escalation].map(item=>item.locator('.workflow-icon path').getAttribute('d')))).size,3);
  assert.equal(await note.locator('.conversation-title').evaluate(el=>getComputedStyle(el).webkitLineClamp),'2','Caller identity has two readable lines');
  assert.match(await ticket.locator('.conversation-preview').textContent(),/Seller asks about the final offer/);
  assert.match(await row('ticket:5123457').locator('.conversation-preview').textContent(),/Access instructions/);
  assert.equal(await note.locator('.workflow-confirmation').textContent(),'✓Note posted');
  assert.equal(await row('notes:call-two').locator('.workflow-confirmation').count(),0,'Workflow tint never implies posting');
  const contrast=()=>page.locator('#request-list .workflow-tag').evaluateAll(badges=>badges.map(badge=>{
    const s=getComputedStyle(badge);
    const lum=color=>color.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>n/255)
      .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const a=lum(s.color),b=lum(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }));
  await page.locator('#query').fill('Unsent synthetic work');
  const compactControls=['#new-request','#ticket-inbox-open','#history-search'];
  for (const theme of ['light','dark']) {
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for (const ratio of await contrast()) assert.ok(ratio>=4.5,`${theme} badge contrast: ${ratio}`);
    const colors=await page.locator('.conversation-row').evaluateAll(rows=>rows.map(el=>getComputedStyle(el).borderLeftColor));
    assert.equal(new Set(colors).size,3,`${theme}: types have distinct color cues`);
    for (const width of [220,260,480]) {
      await page.evaluate(width=>document.documentElement.style.setProperty('--sidebar-width',`${width}px`),width);
      assert.equal(await page.locator('#request-list').evaluate(el=>el.scrollWidth>el.clientWidth),false,`${theme}/${width}: no horizontal overflow`);
      for (const selector of compactControls) {
        const control=await page.locator(selector).evaluate(el=>{
          const box=el.getBoundingClientRect(),style=getComputedStyle(el);
          return {height:box.height,font:parseFloat(style.fontSize),overflow:el.scrollWidth>el.clientWidth};
        });
        assert.equal(control.height,32,`${theme}/${width}: compact ${selector}`);
        assert.ok(control.font>=12,`${theme}/${width}: labels stay readable`);
        assert.equal(control.overflow,false,`${theme}/${width}: control contents fit`);
      }
      assert.ok(await page.locator('#request-list').evaluate(el=>el.getBoundingClientRect().top)<=260,
        `${theme}/${width}: navigation leaves space for conversations`);
    }
    await page.evaluate(()=>{
      document.documentElement.style.setProperty('--sidebar-width','300px');
      activeTicket='5123456';workflowMode.value='zendesk';renderRequestActivity(true);
    });
    assert.equal(await ticket.locator('.conversation-open').getAttribute('aria-current'),'true');
    assert.equal(await ticket.locator('.conversation-viewing').isVisible(),true);
    assert.notEqual(await ticket.evaluate(el=>getComputedStyle(el).backgroundColor),await note.evaluate(el=>getComputedStyle(el).backgroundColor));
    if (process.env.SIDEBAR_IDENTITY_SCREENSHOT) await page.locator('#workspace-sidebar').screenshot({
      path:process.env.SIDEBAR_IDENTITY_SCREENSHOT.replace('.png',`-${theme}.png`)});
  }
  // Reuse already-known metadata; a subject refresh repaints the retained row.
  await page.evaluate(()=>{
    requestRuns.tickets.find(t=>t.ticket_id==='5123456').inbox_summary.subject='Updated synthetic subject';
    renderRequestActivity();
  });
  assert.match(await ticket.locator('.conversation-preview').textContent(),/Updated synthetic subject/);
  await page.locator('#history-search').fill('generic response');
  await page.waitForFunction(()=>document.querySelector('#request-list').dataset.searching==='true');
  assert.match(await ticket.locator('.conversation-preview').textContent(),/generic response/,'Search retains matching excerpts');
  await page.locator('#history-search').fill('');
  assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic work');
  await page.setViewportSize({width:1440,height:600});
  assert.ok(await page.locator('#request-list').evaluate(el=>el.clientHeight)>=280,
    'Short desktop windows keep a useful scrolling conversation area');
  assert.equal(await page.locator('.sidebar-footer').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),true);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#mobile-toggle').click();
  assert.equal(await note.isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const touch=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  touch.on('pageerror',e=>errors.push(e.message));
  await touch.route('**/*',route=>route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
  await touch.goto(base+'/');
  await touch.locator('#mobile-toggle').click();
  for (const selector of [...compactControls,'#history-filters','#history-refresh','#sidebar-toggle']) {
    assert.ok(await touch.locator(selector).evaluate(el=>el.getBoundingClientRect().height)>=44,
      `Touch target stays generous: ${selector}`);
  }
  await touch.close();
  assert.equal(calls.some(c=>c.path==='/api/run'||/submit|send|post/.test(c.path)),false,'No generated or external actions');
  assert.deepEqual(errors,[]);
  console.log('PASS: compact 32px navigation, readable labels, short-window list space, 44px touch targets, distinct workflow icons/colors, ticket subjects, caller titles, verified-only receipts, light/dark contrast, selection, search, narrow/mobile layout and unsent draft preservation; synthetic only.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
