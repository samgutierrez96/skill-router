// Synthetic transport and a fresh headless browser only; never attach to Chrome.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const calls = [], errors = [], held = new Map();
const pair = '```\nSynthetic saved reply.\n```\n\n```\nSynthetic saved note.\n```';
let holdRead = false;
const assets = new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-inbox-sync.js','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const part of req) raw += part;
    const payload = raw ? JSON.parse(raw) : {}; calls.push({path,payload});
    let data = {status:'finished'};
    if (path === '/api/chat-history') Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    else if (path === '/api/notes-chat') data.notes_chat = {id:'synthetic',ready:true};
    else if (path === '/api/runtime') data.zendesk_project_native = true;
    else if (path === '/api/ticket-chats') Object.assign(data,{tickets:[],ticket_chat:{ticket_id:payload.ticket_id,turns:[]}});
    else if (path === '/api/zendesk-review' && payload.action === 'read') {
      if (holdRead) await new Promise(resolve => held.set(payload.ticket_id,resolve));
      data.ticket = {ticket_id:payload.ticket_id,status:'open',requester_id:42,requester_name:'Alex Example',
        incoming_id:10,checked_at:Date.now(),latest_customer_message:{id:10,author_id:42,
          body:'Synthetic appointment question. '.repeat(12)}};
    } else if (path === '/api/zendesk-submit' && payload.action === 'options') {
      Object.assign(data,{ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},saved_actions:[],
        context:{subject:'Synthetic question',ticket_status:'open',email:{allowed:true},
          schema:{form_name:'Synthetic form',fields:[],conditions:[],statuses:[]}}});
    } else if (path === '/api/zendesk-status' || path === '/api/zendesk-review') {
      data.tickets = [];
      if (payload.action === 'discover') Object.assign(data,{saved_tickets:[],has_more:false});
    }
    else if (/run|stop|correction/.test(path) || /prepare|submit|post|send|save/.test(payload.action || '')) {
      errors.push('Unexpected operational request');
    }
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!assets.has(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless:true});
try {
  const context = await browser.newContext();
  await context.route('**/*',route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  let sequence = 0;
  for (const theme of ['light','dark']) for (const [width,height] of [[1463,697],[1880,1100],[900,720],[640,500],[390,640]]) {
    const page = await context.newPage();
    await page.setViewportSize({width,height});
    page.on('pageerror',error => errors.push(error.message));
    await page.goto(origin);
    await page.waitForFunction(() => window.TicketReview?.instance && window.requestRuns);
    await page.evaluate(theme => document.documentElement.dataset.theme = theme,theme);
    const saved = String(5123400 + sequence++), fresh = String(5123400 + sequence++);
    await page.evaluate(({saved,pair}) => {
      requestRuns().set('layout-saved',{id:'layout-saved',ticketId:saved,route:'zendesk',state:'finished',
        createdAt:1,updatedAt:1,query:`Ticket #${saved}`,elapsed:1,
        data:{status:'finished',route:'zendesk',ticket_id:saved,result:pair}});
      showRequest('layout-saved');
    },{saved,pair});
    await page.locator('.ticket-submit-dock').waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const geometry = () => page.evaluate(() => {
      const rect = selector => {
        const {x,y,width,height} = document.querySelector(selector).getBoundingClientRect();
        return {x,y,width,height};
      };
      return {input:rect('#search-form'),help:rect('#composer-guide-open'),header:rect('.workspace-header'),
        body:rect('.conversation-body'),scroll:scrollY,overflow:document.documentElement.scrollWidth > innerWidth};
    });
    await page.evaluate(()=>Promise.all(document.querySelector('main.app-shell').getAnimations().map(animation=>animation.finished.catch(()=>{}))));
    const before = await geometry();
    await page.evaluate(() => {
      window.ticketLayoutFrames = [];
      window.sampleTicketLayout = true;
      const sample = () => {
        if (!window.sampleTicketLayout) return;
        const box = selector => {
          const {x,y,width,height} = document.querySelector(selector).getBoundingClientRect();
          return {x,y,width,height};
        };
        window.ticketLayoutFrames.push({input:box('#search-form'),help:box('#composer-guide-open')});
        requestAnimationFrame(sample);
      };
      sample();
    });
    holdRead = true;
    await page.evaluate(id => openTicket(id),fresh);
    await page.locator('#ticket-review-identity[data-loading-ticket]').waitFor();
    await page.waitForFunction(() => !ticketsLoading);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    const loading = await geometry();
    assert.deepEqual(loading.input,before.input,`${theme} ${width}: loading cannot move the input`);
    assert.deepEqual(loading.help,before.help,`${theme} ${width}: Help cannot switch rows during loading`);
    assert.deepEqual(loading.header,before.header,'Ticket header is stationary');
    if(width>=1200) {
      assert.match(await page.locator('#thread-rail-title').textContent(),new RegExp(fresh),'The retained loading frame names the next ticket');
      assert.match(await page.locator('#thread-rail-scroll').textContent(),/Loading this ticket/);
      assert.doesNotMatch(await page.locator('#thread-rail-scroll').textContent(),/Synthetic appointment question/,'No prior customer message is retained as evidence for the new ticket');
      assert.equal(await page.locator('#thread-rail-link').isVisible(),false,'A loading frame cannot retain the previous customer link');
    }
    assert(loading.body.height > 80,'The ticket keeps a useful reading area');
    assert.equal(await page.locator('.ticket-message-placeholder').getAttribute('aria-hidden'),'true');
    for (let i=0; !held.has(fresh) && i<100; i++) await new Promise(resolve => setTimeout(resolve,10));
    assert(held.has(fresh),'The isolated read is held');
    held.get(fresh)(); held.delete(fresh); holdRead = false;
    await page.locator('#ticket-incoming [data-incoming-draft]').waitFor();
    const ready = await geometry();
    const frames = await page.evaluate(() => { window.sampleTicketLayout = false; return window.ticketLayoutFrames; });
    assert(frames.length > 0,'Sampled the intermediate ticket-switch frames');
    for (const frame of frames) {
      assert.deepEqual(frame.input,before.input,'No intermediate frame may bounce the input');
      assert.deepEqual(frame.help,before.help,'No intermediate frame may move help sideways');
    }
    assert.deepEqual(ready.input,before.input,'Loaded customer message cannot move the input');
    assert.deepEqual(ready.help,before.help,'Help stays anchored after loading');
    assert.equal(ready.scroll,0); assert.equal(ready.overflow,false);
    assert.equal(await page.locator('.conversation-body').evaluate(el => el.getAnimations().length),0,'No entrance slide or shimmer');
    assert.equal(await page.locator('#workspace-empty').isVisible(),false,'No centered CTA flash');
    if (process.env.TICKET_SWITCH_SCREENSHOT && width === 1463 && theme === 'light') {
      await page.screenshot({path:process.env.TICKET_SWITCH_SCREENSHOT});
    }
    await page.locator('#query').fill('Unsent fictional follow-up.');
    const typing = await geometry(); // Textarea may resize to fit the typed line.
    // Retrieved messages now live in the reply rail, not the obsolete hidden
    // inline summary. Exercise the actual reader without relaxing geometry or
    // unsent-text assertions (a narrow drawer deliberately overlays the page).
    if(width<1200) {
      await page.locator('#thread-rail-toggle').click();
      await page.locator('#ticket-thread-rail[data-drawer="open"]').waitFor();
      assert.deepEqual((await geometry()).input,typing.input,'Opening the reply drawer leaves typing controls in place');
      await page.locator('#thread-rail-collapse').click();
      await page.waitForFunction(()=>document.querySelector('#ticket-thread-rail').dataset.drawer==='closed');
    } else {
      assert.equal(await page.locator('#ticket-thread-rail').isVisible(),true,'Desktop message context is already open');
      await page.locator('#thread-rail-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);
    }
    assert.deepEqual((await geometry()).input,typing.input,'Reading message context leaves typing controls in place');
    assert.equal(await page.locator('#query').inputValue(),'Unsent fictional follow-up.');
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(call => call.path === '/api/run'),false,'Navigation never generates');
  console.log('PASS: saved draft → delayed inbox read → message, stationary input/help/header, context expansion, both themes/five sizes; no live browser or operational requests.');
} finally {
  for (const resolve of held.values()) resolve();
  await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
}
