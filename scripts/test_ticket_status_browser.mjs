// Full UI with synthetic HTTP only. Never connects to Zendesk or a model.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url), requests = [];
let label = 'Open', ownership = 'yours', assigneeName = 'Taylor Example', offline = false, unavailable = false;
let holdStatuses=false;
const statusWaiters=[];
const releaseStatuses=()=>{holdStatuses=false;for(const resolve of statusWaiters.splice(0))resolve();};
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
    else if (path === '/api/run') data = {...data,route:'zendesk',ticket_id:body.ticket_id,
      result:'```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```'};
    else if (path === '/api/zendesk-review' && body.action === 'read') {
      // Typed ticket entry now verifies message/ownership evidence before run.
      // Keep the existing navigation assertions against that complete fixture.
      const owner = body.ticket_id === '5123457' ? 'yours' : ownership;
      data = {...data,review_id:'a'.repeat(32),ticket:{ticket_id:body.ticket_id,status:'open',
        ownership:owner,draft_allowed:['yours','unassigned'].includes(owner),checked_at:Date.now()/1000,
        requester_id:42,incoming_id:101,latest_customer_message:{id:101,author_id:42,body:'Synthetic customer question.'}}};
    }
    else if (path === '/api/zendesk-status') {
      if(holdStatuses)await new Promise(resolve=>statusWaiters.push(resolve));
      if (offline) { res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic connection failure'}));return; }
      data = {...data,read_only:true,tickets:body.ticket_ids.map(ticket_id => ({ticket_id,
        status:ticket_id === '5123457' ? 'open' : label === 'Solved' ? 'solved' : label === 'Closed' ? 'closed' : 'open',
        ownership:ticket_id === '5123457' ? 'yours' : ownership,assignee_name:assigneeName,
        label:ticket_id === '5123457' ? 'Open' : label,available:!unavailable}))};
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','history-view.js','conversation-view.js','thread-rail.js','sidebar.js','sidebar.css','theme.js','theme.css',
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
  await row.getByText('Open · Yours',{exact:true}).waitFor();
  const expectedStamp = await page.evaluate(ms=>{
    const day = new Date(ms);
    return day.toLocaleDateString([], {month:'short',day:'numeric'}) + ' · '
      + day.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  },run.createdAt);
  assert.equal(await row.locator('.conversation-time').textContent(),expectedStamp);
  const widths = await row.locator('.conversation-heading').evaluate(el=>
    [el,el.querySelector('.workflow-tag'),el.querySelector('.workflow-tag span:last-child'),el.querySelector('.conversation-time')]
      .map(node=>[node.scrollWidth,node.clientWidth,node.getBoundingClientRect().width]));
  assert(widths.every(([scroll,width])=>scroll<=width+1),
    'The date, time and ticket label fit together: '+JSON.stringify(widths));
  assert.doesNotMatch(await row.textContent(),/Draft ready/);
  const focus = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  holdStatuses=true;label='Solved';
  await row.evaluate(el=>el.dataset.retained='yes');
  await focus();
  await row.getByText('Updating…',{exact:true}).waitFor();
  assert.match(await row.textContent(),/Open · Yours/,'Live refresh keeps its known label while the read is held');
  assert.equal(await row.getAttribute('data-retained'),'yes','Refreshing retains the mounted conversation');
  assert.equal(await row.locator('.conversation-open').isEnabled(),true);
  releaseStatuses();
  await row.getByText('Solved',{exact:true}).waitFor();
  label='Open';await focus();await row.getByText('Open · Yours',{exact:true}).waitFor();
  holdStatuses=true;
  await page.reload();
  await row.getByText('Open · Yours · Last checked',{exact:true}).waitFor();
  await row.getByText('Updating…',{exact:true}).waitFor();
  assert.doesNotMatch(await row.textContent(),/Checking status/,'Reload does not wipe the last known status');
  assert.equal(await page.evaluate(()=>HistoryView.ticketResolved(conversationRows().find(row=>row.ticketId==='5123456'))),false,'Reloaded display hints cannot establish completion');
  if(process.env.ATTENTION_SCREENSHOT)await page.screenshot({path:`${process.env.ATTENTION_SCREENSHOT}-updating.png`,animations:'disabled'});
  releaseStatuses();
  await row.getByText('Open · Yours',{exact:true}).waitFor();
  await row.getByText('Updating…',{exact:true}).waitFor({state:'hidden'});
  await row.evaluate(el=>el.dataset.retained='yes'); // The reload above intentionally created a new document.
  await page.evaluate(() => {
    const run = requestRuns().get('synthetic-zendesk');
    Object.assign(run.data,{status:'needs_input',needs_input:true,needs_clean_session:true});
    renderRequestActivity();
  });
  assert.equal(await row.locator('.conversation-activity').textContent(),'Needs attention');
  assert.match(await row.locator('.conversation-activity').getAttribute('aria-label'),/saved work/);
  label = 'Solved'; await focus(); await row.getByText('Solved',{exact:true}).waitFor();
  assert.equal(await row.locator('.conversation-activity').count(),0,'A live solve clears only the old-chat safeguard');
  assert.equal(await row.locator('.ticket-status-icon').textContent(),'✓');
  await page.evaluate(() => {
    requestRuns().get('synthetic-zendesk').data.correction_save = {status:'blocked'};
    renderRequestActivity();
  });
  assert.equal(await row.locator('.conversation-activity').count(),0,'A blocked guidance save does not reopen finished ticket attention');
  await page.evaluate(() => {
    const run = requestRuns().get('synthetic-zendesk');
    run.state = 'error';
    run.data = {status:'error',route:'zendesk',recovery_action:'source_save',
      message:'Synthetic unsaved instruction edit.',correction_save:{status:'blocked'}};
    showRequest(run.id);
  });
  const details = page.locator('#request-recovery-details');
  assert.equal(await details.evaluate(el => el.open),false,'Finished tickets collapse optional recovery without a retry');
  assert.equal(await page.getByRole('button',{name:'Retry instruction edit',exact:true}).isVisible(),false);
  await page.locator('#request-recovery-summary').click();
  assert.equal(await page.getByRole('button',{name:'Retry instruction edit',exact:true}).isVisible(),true,'History recovery stays available on demand');
  assert.match(await page.locator('#output').textContent(),/Synthetic unsaved instruction edit/);
  label = 'Closed'; await focus(); await row.getByText('Closed',{exact:true}).waitFor();
  assert.equal(await row.locator('.conversation-activity').count(),0);
  assert.equal(await page.evaluate(() => requestRuns().get('synthetic-zendesk').data.correction_save.status),'blocked','Completion never fabricates a save');
  label = 'Requested Action'; await focus(); await row.getByText('Requested Action · Yours',{exact:true}).waitFor();
  assert.equal(await row.locator('.conversation-activity').textContent(),'Needs attention','Reopening restores actionable errors');
  assert.equal(await details.evaluate(el => el.open),true);
  label = 'Solved'; await focus(); await row.getByText('Solved',{exact:true}).waitFor();
  assert.equal(await row.locator('.conversation-activity').count(),0);
  assert.equal(await details.evaluate(el => el.open),false,'A live solve collapses recovery automatically');
  label = 'Requested Action'; await focus(); await row.getByText('Requested Action · Yours',{exact:true}).waitFor();
  offline = true; await focus(); await row.getByText('Requested Action · Yours · Last checked',{exact:true}).waitFor();
  offline = false; unavailable = true; await focus(); await row.getByText('Status unavailable',{exact:true}).waitFor();
  unavailable = false; label = 'Open'; await focus(); await row.getByText('Open · Yours',{exact:true}).waitFor();
  const badge = row.locator('.ticket-status');
  for (const theme of ['light','dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme,theme);
    const colors = [];
    for (const [owner,text,tone] of [['yours','Yours','open'],['elsewhere','Assigned elsewhere','elsewhere'],['unassigned','Unassigned','unassigned'],['unknown','Ownership unknown','unknown']]) {
      ownership = owner; await focus(); await row.getByText(`Open · ${text}`,{exact:true}).waitFor();
      assert.equal(await badge.getAttribute('data-ticket-tone'),tone);
      colors.push(await badge.evaluate(el => getComputedStyle(el).color));
      assert.match(await badge.getAttribute('aria-label'),new RegExp(text));
      if (process.env.ATTENTION_SCREENSHOT && owner === 'elsewhere') await page.screenshot({path:`${process.env.ATTENTION_SCREENSHOT}-handoff-${theme}.png`,animations:'disabled'});
    }
    assert.equal(new Set(colors.slice(0,3)).size,3,`${theme}: yours, handed-off and unassigned have distinct text colors: ${colors}`);
  }
  ownership = 'elsewhere'; await focus(); await row.getByText('Open · Assigned elsewhere',{exact:true}).waitFor();
  assert.match(await badge.getAttribute('title'),/Taylor Example/);
  assigneeName = 'Morgan Example'; await focus();
  await page.waitForFunction(() => document.querySelector('.ticket-status').title.includes('Morgan Example'));
  offline = true; await focus(); await row.getByText('Open · Assigned elsewhere · Last checked',{exact:true}).waitFor();
  assert.equal(await badge.getAttribute('data-ticket-tone'),'unknown');
  assert.doesNotMatch(await badge.getAttribute('title'),/Morgan Example/);
  offline = false; ownership = 'yours'; await focus(); await row.getByText('Open · Yours',{exact:true}).waitFor();
  // Merely showing statuses leaves draft content and execution receipts alone.
  assert.equal(await page.locator('.conversation-row').count(),1);
  assert.equal(requests.filter(request => ['/api/run','/api/zendesk-submit','/api/zendesk-notes'].includes(request.path)).length,0);
  assert(requests.filter(request => request.path === '/api/zendesk-status')
    .every(request => Object.keys(request.body).join() === 'ticket_ids'));
  label = 'Solved'; await focus(); await row.getByText('Solved',{exact:true}).waitFor();
  await page.evaluate(() => {
    const original = requestRuns().get('synthetic-zendesk');
    requestRuns().set('synthetic-open',{...original,id:'synthetic-open',ticketId:'5123457',createdAt:Date.now()-86400000,updatedAt:Date.now()-86400000,
      query:'Ticket #5123457',data:{status:'finished',result:'Synthetic open ticket draft'}});
    renderRequestActivity();
    renderCleanSessionNotice({ticket_id:'5123456',has_session:true,instruction_mode:'legacy',turns:[
      {role:'assistant',status:'finished',text:'```\nSaved fixture reply\n```\n\n```\nSaved fixture note\n```'}]});
  });
  const openRow = page.locator('.conversation-row').filter({hasText:'Ticket #5123457'});
  await openRow.getByText('Open · Yours',{exact:true}).waitFor();
  await page.locator('#query').fill('Synthetic unsent operator text.');
  const viewedState=()=>page.evaluate(()=>({ticket:activeTicket,
    composer:document.querySelector('#query').value,output:document.querySelector('#output').textContent}));
  const beforeReorder=await viewedState();
  const sidebarOrder=()=>page.locator('#request-list .conversation-row').evaluateAll(rows=>rows.map(row=>row.dataset.conversationKey));
  assert.deepEqual(await sidebarOrder(),['ticket:5123457','ticket:5123456'],'Verified older waiting work leads the newer solved work log');
  assert.equal(await page.locator('#request-list .history-group').first().textContent(),'Waiting on you');
  assert.equal(await page.locator('#request-list .history-group').last().textContent(),'Today');
  ownership='elsewhere';label='Open';await focus();await row.getByText('Open · Assigned elsewhere',{exact:true}).waitFor();
  assert.deepEqual(await page.locator('#request-list .history-group').allTextContents(),['Waiting on you','Today']);
  assert.equal(await row.locator('.conversation-time').textContent(),expectedStamp);
  ownership='yours';
  label='Open';await focus();await row.getByText('Open · Yours',{exact:true}).waitFor();
  assert.deepEqual(await sidebarOrder(),['ticket:5123457','ticket:5123456'],'A reopened ticket rejoins behind the older wait');
  assert.equal(await page.locator('#request-list .history-group').count(),1,'All verified open tickets share the waiting queue');
  label='Solved';await focus();await row.getByText('Solved',{exact:true}).waitFor();
  assert.deepEqual(await sidebarOrder(),['ticket:5123457','ticket:5123456'],'A solve leaves the waiting queue without displacing the older pending item');
  assert.deepEqual(await viewedState(),beforeReorder,'Lifecycle reordering preserves the viewed ticket, output and unsent composer');
  assert.equal(await row.getAttribute('data-retained'),'yes','Status sorting preserves the mounted row');
  for (const theme of ['light','dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme,theme);
    const styles = await page.evaluate(() => ['resolved','open'].map(tone => {
      const el = document.querySelector(`[data-ticket-tone="${tone}"]`), style = getComputedStyle(el);
      return {color:style.color,background:style.backgroundColor,icon:el.querySelector('.ticket-status-icon').textContent};
    }));
    assert.notEqual(styles[0].color,styles[1].color,`${theme}: solved and open text differ`);
    assert.notEqual(styles[0].background,styles[1].background,`${theme}: solved and open surfaces differ`);
    assert.notEqual(styles[0].icon,styles[1].icon,'Statuses differ without relying on color');
    if (process.env.ATTENTION_SCREENSHOT) await page.screenshot({path:`${process.env.ATTENTION_SCREENSHOT}-${theme}.png`,animations:'disabled'});
  }
  assert.equal(await page.locator('#saved-work-title').textContent(),'Your saved work is here');
  assert.equal(await page.getByRole('button',{name:'Update draft',exact:true}).count(),1);
  assert.doesNotMatch(await page.locator('#clean-session-message').textContent(),/session|instructions|project revision/);
  await page.setViewportSize({width:390,height:800});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,'Friendly notice fits mobile');
  if (process.env.ATTENTION_SCREENSHOT) await page.screenshot({path:`${process.env.ATTENTION_SCREENSHOT}-mobile.png`,animations:'disabled'});
  await page.evaluate(() => renderCleanSessionNotice({ticket_id:'5123456',has_session:true,instruction_mode:'legacy',turns:[]}));
  assert.equal(await page.getByRole('button',{name:'Create draft',exact:true}).count(),1);
  assert.equal(await page.locator('#clean-session-open').isHidden(),true);
  assert.equal(requests.filter(request => ['/api/run','/api/zendesk-submit','/api/zendesk-notes'].includes(request.path)).length,0);
  // Typing another ticket while viewing a failed edit must not carry its anchor.
  await page.evaluate(async () => {
    showRequest('synthetic-zendesk');
    await runRequest('Ticket #5123457');
  });
  const newRequest = requests.find(request => request.path === '/api/run').body;
  assert.equal(newRequest.ticket_id,'5123457');
  assert.equal(newRequest.review_context_id,undefined,'Different ticket requests never inherit the viewed ticket review anchor');
  // Source recovery also rejects a mismatched legacy anchor on the client.
  await page.evaluate(async () => {
    const failed = requestRuns().get('synthetic-zendesk');
    failed.data.review_anchor_id = 'synthetic-open';
    await retryRequest(failed);
  });
  const retryRequestBody = requests.filter(request => request.path === '/api/run').at(-1).body;
  assert.equal(retryRequestBody.ticket_id,'5123456');
  assert.equal(retryRequestBody.review_context_id,'synthetic-zendesk','Recovery stays with its saved ticket, not the other conversation');
  assert.equal(requests.filter(request => ['/api/zendesk-submit','/api/zendesk-notes'].includes(request.path)
    && !['options','receipts'].includes(request.body.action)).length,0,'Automatic read-only draft options and receipts never submit a ticket');
  assert.deepEqual(errors,[]);
  console.log('PASS: solved/closed tickets clear stale attention and collapse optional retries; original errors/blocked receipts retained; reopen/offline/working handling and themes/mobile; no model calls, sends, posts or UI errors.');
} finally {
  releaseStatuses();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
