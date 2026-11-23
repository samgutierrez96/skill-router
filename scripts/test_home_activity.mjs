// Synthetic navigation/activity only. No live model, customer data, sends or posts.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const now = Date.now();
const runs = ['5123456','5123457'].map((ticketId, i) => ({
  id:`working-${i}`, ticketId, route:'zendesk', state:'running', createdAt:now-i,
  updatedAt:now-i, query:`Ticket #${ticketId}`, data:null,
}));
runs.push({id:'ready',ticketId:'5123458',route:'zendesk',state:'finished',createdAt:now-2,
  updatedAt:now-2,query:'Ticket #5123458',data:{status:'finished',route:'zendesk',result:'Synthetic ready result'}});
runs.push({id:'solved',ticketId:'5123459',route:'zendesk',state:'finished',createdAt:now-3,
  updatedAt:now-3,seenAt:now,query:'Ticket #5123459',data:{status:'finished',route:'zendesk',result:'Synthetic solved result'}});
const requests = [];
const files = new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {};
    requests.push({path,payload});
    const data = path === '/api/chat-history' ? {runs,preferences:{},ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'warm',ready:true}}
      : path === '/api/zendesk-status' ? {tickets:['5123456','5123457','5123458','5123459'].map(ticket_id => ({ticket_id,available:true,status:ticket_id === '5123459' ? 'solved' : 'open',label:ticket_id === '5123459' ? 'Solved' : 'Open'}))}
      : {tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = []; page.on('pageerror',error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row').length === 4);
  await page.locator('[data-ticket-tone="resolved"]').waitFor();
  assert.equal(await page.locator('.conversation-row.selected').count(),0,'Working does not imply viewing');
  assert.equal(await page.locator('[data-activity="working"] .conversation-activity').count(),2);
  assert.equal(await page.locator('[data-activity="ready"] .conversation-activity').textContent(),'Ready');
  await page.locator('[data-conversation-key="ticket:5123456"] .conversation-open').click();
  // History painting waits until the pointer click finishes before reordering rows.
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row.selected').length === 1);
  assert.equal(await page.locator('.conversation-row.selected').count(),1);
  assert.equal(await page.locator('[data-activity="working"]').count(),2,'Selection does not change job state');
  const before = requests.length;
  await page.evaluate(() => { notesChat = {ready:false}; });
  await page.locator('.sidebar .brand').click();
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row.selected').length === 0);
  assert.equal(await page.locator('.conversation-row.selected').count(),0,'Home clears ticket selection');
  assert.equal(await page.evaluate(() => workflowMode.value),'auto');
  assert.equal(await page.locator('#workspace-empty').isVisible(),true);
  assert.equal(await page.locator('.conversation-switch-status').textContent(),'');
  assert.equal(await page.locator('[data-activity="working"]').count(),2,'Home preserves background jobs');
  assert.equal(requests.slice(before).filter(({path}) => path === '/api/notes-chat').length,0,'Home never warms a cold session');
  assert.equal(await page.evaluate(() => localStorage.getItem('skill-router-ticket')),null);
  await page.evaluate(() => {
    const run = requestRuns().get('working-0'); run.state = 'finished';
    run.data = {status:'finished',route:'zendesk',result:'Synthetic completion'};
    renderRequestActivity();
  });
  assert.equal(await page.locator('.conversation-row.selected').count(),0,'Background completion does not pull focus');
  assert.equal(await page.locator('[data-activity="ready"]').count(),2);
  await page.locator('[data-conversation-key="ticket:5123456"] .conversation-open').click();
  // History painting waits until the pointer click finishes before reordering rows.
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row.selected').length === 1);
  assert.equal(await page.locator('[data-activity="ready"]').count(),1,'Viewing consumes the ready cue');
  for (const theme of ['light','dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme,theme);
    const fills = await page.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector)).backgroundColor;
      return [style('.conversation-row.selected'),style('[data-activity="working"] .conversation-activity'),style('[data-activity="ready"] .conversation-activity')];
    });
    assert.equal(new Set(fills).size,3,`${theme}: viewing, working and ready have distinct surfaces`);
    const badges = await page.evaluate(() => {
      const style = selector => {
        const el = document.querySelector(selector), s = getComputedStyle(el), icon = getComputedStyle(el,'::before');
        const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(v => {
          v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        }).reduce((sum,v,i) => sum + v * [.2126,.7152,.0722][i],0);
        const l = [luminance(s.color),luminance(s.backgroundColor)].sort((a,b) => b-a);
        return {background:s.backgroundColor,color:s.color,radius:s.borderRadius,
          iconBorder:icon.borderTopStyle,contrast:(l[0]+.05)/(l[1]+.05)};
      };
      return {ready:style('[data-activity="ready"] .conversation-activity'),
        solved:style('[data-ticket-tone="resolved"]')};
    });
    assert.notEqual(badges.ready.background,badges.solved.background,`${theme}: Ready is not a green solved cue`);
    assert.notEqual(badges.ready.color,badges.solved.color);
    assert.notEqual(badges.ready.radius,badges.solved.radius,'Ready tile and lifecycle pill differ without color');
    assert.equal(badges.ready.iconBorder,'solid','Ready uses a document outline, not a completion check');
    for (const [name,badge] of Object.entries(badges)) assert.ok(badge.contrast >= 4.5,`${theme}: ${name} text contrast`);
    if (process.env.ACTIVITY_SCREENSHOT) await page.locator('#workspace-sidebar').screenshot({path:process.env.ACTIVITY_SCREENSHOT.replace('.png',`-${theme}.png`)});
  }
  if (process.env.ACTIVITY_SCREENSHOT) await page.screenshot({path:process.env.ACTIVITY_SCREENSHOT});
  const selectedBefore=await page.evaluate(()=>activeTicket);
  await page.locator('#query').fill('Preserve this unsent follow-up.');
  await page.evaluate(()=>{
    const recent=Date.now()+10000;
    requestRuns().set('recent-call',{id:'recent-call',route:'xa-notes',state:'finished',updatedAt:recent,
      query:'Synthetic recent caller',data:{status:'finished',result:'Synthetic recent note'}});
    renderRequestActivity();
  });
  const firstKey=()=>page.locator('#request-list .conversation-row').first().getAttribute('data-conversation-key');
  assert.equal(await firstKey(),'ticket:5123458','Verified waiting ticket work stays ahead of a newer completed call');
  await page.evaluate(()=>{
    const run=requestRuns().get('solved');
    run.updatedAt=Date.now()+20000;
    renderRequestActivity();
  });
  assert.equal(await firstKey(),'ticket:5123458','A local run completion cannot reorder a ticket; its own Zendesk activity time does');
  await page.evaluate(()=>{
    requestRuns().get('recent-call').updatedAt=Date.now()+30000;
    renderRequestActivity();
  });
  assert.equal(await firstKey(),'ticket:5123458','A newer completed call does not displace the longest-waiting ticket');
  assert.equal(await page.evaluate(()=>activeTicket),selectedBefore,'Reordering cannot select a different conversation');
  assert.equal(await page.locator('#query').inputValue(),'Preserve this unsent follow-up.');
  await page.setViewportSize({width:390,height:700});
  await page.locator('#mobile-toggle').click();
  await page.locator('.sidebar .brand').click();
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row.selected').length === 0);
  assert.equal(await page.getAttribute('html','data-navigation'),'rail','Home dismisses the mobile drawer');
  assert.equal(await page.locator('#query').evaluate(el => el === document.activeElement),true);
  assert.equal(await page.locator('.conversation-row.selected').count(),0);
  assert.equal(requests.filter(({path}) => ['/api/run','/api/stop','/api/zendesk-submit','/api/zendesk-note'].includes(path)).length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: home returns to Auto-detect without reload/preparation; independent working/ready/viewing cues, completion stays in background, mobile focus, no model/actions.');
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
