// Isolated synthetic page only. Never attach to working Chrome or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const started = performance.now(), now = Date.now(), calls = [], errors = [];
const runs = [
  {id:'ticket',route:'zendesk',ticketId:'5123456',query:'',data:{result:' '}},
  {id:'handoff',route:'xa-quick-slack',query:'Synthetic escalation',data:{workflow_id:'handoff',
    ticket_escalation:{ticket_id:'5123456',context_version:'synthetic'},status:'needs_input',needs_input:true,
    result:'Please provide the requested closing date.',workflow:{stage:'needs_input'}}},
  {id:'call',route:'xa-notes',query:'+1 202-555-0123 · Synthetic callback',
    data:{notes_chat:{call_id:'call'},result:'Synthetic callback note.',post_status:'posted'}},
].map((run,i)=>({...run,state:'finished',createdAt:now-i*1000,updatedAt:now-i*1000,seenAt:now,
  data:{status:'finished',route:run.route,...run.data}}));
const tickets = [{ticket_id:'5123456',updated:now/1000,turns:[]}];
const assets = new Set(['index.html','sidebar.css','sidebar.js','theme.css','theme.js','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js',
  'ticket-submit.css','ticket-note-submit.js','automatic-corrections.js','ticket-inbox-sync.js']);
const server = createServer(async(req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw = ''; for await(const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {}; calls.push({path,body});
    let data = {status:'finished'};
    if(path==='/api/chat-history') Object.assign(data,{runs,preferences:{},ticket_history:tickets});
    else if(path==='/api/ticket-chats') Object.assign(data,{tickets});
    else if(path==='/api/notes-chat') data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-review') Object.assign(data,{tickets:[],saved_tickets:tickets,has_more:false});
    else if(path==='/api/zendesk-status') data.tickets=[{ticket_id:'5123456',available:true,status:'closed',label:'Closed'}];
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file = path==='/' ? 'index.html' : path.slice(1);
  if(!assets.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const base = `http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');
  const ticket = page.locator('[data-conversation-key="ticket:5123456"]');
  await ticket.getByText('Closed',{exact:true}).waitFor();
  await page.locator('#query').fill('Preserve this unsent synthetic follow-up.');
  const geometry = () => ticket.evaluate(row=>{
    const box = el=>el.getBoundingClientRect();
    return {height:box(row).height,preview:box(row.querySelector('.conversation-preview')).height,
      workflows:[...row.querySelectorAll('.conversation-workflow')].map(el=>({
        labelTop:box(el.firstElementChild).top,statusTop:box(el.lastElementChild).top,
        labelBottom:box(el.firstElementChild).bottom,statusBottom:box(el.lastElementChild).bottom,
        visible:el.scrollWidth<=el.clientWidth})),
      overflow:row.scrollWidth>row.clientWidth};
  });
  for(const theme of ['light','dark']) {
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const width of [220,260,360,480]) {
      await page.evaluate(width=>document.documentElement.style.setProperty('--sidebar-width',`${width}px`),width);
      await page.waitForFunction(width=>Math.abs(document.querySelector('#workspace-sidebar').getBoundingClientRect().width-width)<0.5,width);
      const measured = await geometry();
      assert.equal(measured.preview,0,'An absent excerpt must not reserve an empty subject line');
      assert.equal(measured.overflow,false,`${theme}/${width}: no sideways card overflow`);
      assert.ok(measured.workflows.every(item=>item.visible),`${theme}/${width}: complete statuses fit`);
      if(width>=360) {
        assert.ok(measured.height<=190,`${theme}/${width}: compact linked ticket is ${measured.height}px tall`);
        assert.ok(measured.workflows.every(item=>item.labelTop===item.statusTop),
          `${theme}/${width}: each workflow label and outcome share one line`);
      }
      assert.equal(await ticket.locator('[data-workflow="escalations"]').isVisible(),true);
      assert.match(await ticket.locator('[data-workflow="escalations"]').textContent(),/Needs attention/);
      assert.match(await ticket.locator('[data-workflow="notes"]').textContent(),/Pending · Review blocker/);
      assert.equal(await ticket.locator('.conversation-related').evaluate(el=>el.open),false);
    }
    if(process.env.COMPACT_SIDEBAR_SCREENSHOT) await page.locator('#workspace-sidebar').screenshot({
      path:process.env.COMPACT_SIDEBAR_SCREENSHOT.replace('.png',`-${theme}.png`)});
  }
  const related = ticket.locator('.conversation-related');
  await related.locator('summary').click();
  assert.equal(await related.locator('[data-related-key="workflow:handoff"]').isVisible(),true);
  await page.evaluate(()=>renderRequestActivity(true));
  assert.equal(await related.evaluate(el=>el.open),true,'A repaint preserves expanded related work');
  await related.locator('summary').click();
  // Real excerpts remain readable and search can still use two lines.
  await page.evaluate(()=>{
    requestRuns().get('ticket').data.result='Synthetic subject '.repeat(12);renderRequestActivity(true);
  });
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="ticket:5123456"] .conversation-preview').textContent.includes('Synthetic subject'));
  assert.equal((await geometry()).preview,17,'Nonempty ticket excerpts keep stable normal geometry');
  await page.locator('#history-search').fill('Synthetic subject');
  assert.equal((await geometry()).preview,34,'Search keeps its larger matching excerpt');
  await page.locator('#history-search').fill('');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#mobile-toggle').click();
  assert.equal(await ticket.locator('[data-workflow="notes"]').isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent synthetic follow-up.');
  assert.equal(calls.some(({path})=>/^\/api\/(?:run|workflow|task-workflow|zendesk-submit|zendesk-notes)$/.test(path)),false,
    'Layout, search and disclosure changes never run, post or send');
  assert.deepEqual(errors,[]);
  console.log(`PASS: compact linked-ticket cards, no empty excerpt, inline full workflow outcomes, visible blockers, disclosure retention, search, light/dark/narrow/mobile layouts and preserved unsent work (${Math.round(performance.now()-started)}ms; isolated headless fixture).`);
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
