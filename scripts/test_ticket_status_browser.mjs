// Full UI with synthetic HTTP only. Never connects to Zendesk or a model.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url), requests = [];
let label = 'Open', offline = false, unavailable = false;
const run = {id:'synthetic-zendesk',route:'zendesk',ticketId:'5123456',state:'finished',
  query:'Ticket #5123456',createdAt:Date.now(),updatedAt:Date.now(),seenAt:1,
  data:{status:'finished',route:'zendesk',result:'```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```'}};
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    requests.push({path,body});
    let data = {status:'finished'};
    if (path === '/api/chat-history') data = {...data,runs:[run],preferences:{},ticket_history:[]};
    else if (path === '/api/ticket-chats') data = {...data,tickets:[]};
    else if (path === '/api/runtime') data = {...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if (path === '/api/notes-chat') data = {...data,notes_chat:{id:'synthetic',ready:true}};
    else if (path === '/api/zendesk-status') {
      if (offline) { res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic connection failure'}));return; }
      data = {...data,read_only:true,tickets:body.ticket_ids.map(ticket_id => ({ticket_id,label,available:!unavailable}))};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','history-view.js','conversation-view.js','sidebar.js','sidebar.css',
    'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js'].includes(file)) {
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1280,height:900}}), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const row = page.locator('.conversation-row').filter({hasText:'Ticket #5123456'});
  await row.getByText('Open',{exact:true}).waitFor();
  assert.doesNotMatch(await row.textContent(),/Draft ready/);
  const focus = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  label = 'Solved'; await focus(); await row.getByText('Solved',{exact:true}).waitFor();
  label = 'Requested Action'; await focus(); await row.getByText('Requested Action',{exact:true}).waitFor();
  offline = true; await focus(); await row.getByText('Requested Action · Last checked',{exact:true}).waitFor();
  offline = false; unavailable = true; await focus(); await row.getByText('Status unavailable',{exact:true}).waitFor();
  unavailable = false; label = 'Open'; await focus(); await row.getByText('Open',{exact:true}).waitFor();
  // Merely showing statuses leaves draft content and execution receipts alone.
  assert.equal(await page.locator('.conversation-row').count(),1);
  assert.equal(requests.filter(request => ['/api/run','/api/zendesk-submit','/api/zendesk-notes'].includes(request.path)).length,0);
  assert(requests.filter(request => request.path === '/api/zendesk-status')
    .every(request => Object.keys(request.body).join() === 'ticket_ids'));
  assert.deepEqual(errors,[]);
  console.log('PASS: sidebar displays externally solved/custom/reopened status, handles offline/missing states, with no draft/action replay or UI errors.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
