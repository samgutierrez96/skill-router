// Full-page review controls against synthetic HTTP responses, never Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const requests = [], chats = new Map();
let signInRequired = false, mismatch = false, readDelay = 0, listDelay = 0, solved = false, readStatus = 'open';
let holdRuns=false, failChatCheck=false;
const heldRuns=new Map();
const ticket = number => ({ticket_id:String(number), subject:'Synthetic request <img src=x onerror="window.bad=true">',
  requester_name:'Alex Example', requester_email:'alex@example.invalid', channel:'email', status:'open',
  read_only:true, submission_enabled:false});
const draftText = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic private note.\n```';
const server = createServer(async (req,res) => {
  const pathname = new URL(req.url,'http://localhost').pathname;
  if (pathname.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const body=raw ? JSON.parse(raw) : {};
    requests.push({path:pathname, body});
    let data={status:'finished'};
    if (pathname==='/api/zendesk-review') {
      if (body.action==='list') {
        if (listDelay) await new Promise(resolve=>setTimeout(resolve,listDelay));
        if (signInRequired) {
          res.writeHead(400,{'Content-Type':'application/json'});
          res.end(JSON.stringify({status:'error',message:'Zendesk sign-in has expired. Reconnect, then refresh.'})); return;
        }
        data={...data,tickets:[{...ticket(5123456),status:solved?'solved':'open'},{...ticket(5123457),channel:'api'}],scope:'Connected synthetic account',has_more:body.page===1};
      } else {
        if (readDelay) await new Promise(resolve=>setTimeout(resolve,readDelay));
        data={...data,ticket:{...ticket(mismatch ? 5123457 : body.ticket_id),status:readStatus},review_id:'a'.repeat(32)};
      }
    } else if (pathname==='/api/ticket-chats') {
      if (body.ticket_id && failChatCheck) {
        res.writeHead(500,{'Content-Type':'application/json'});
        res.end(JSON.stringify({status:'error',message:'Synthetic saved-draft lookup failed.'})); return;
      }
      if (body.ticket_id && !chats.has(body.ticket_id)) chats.set(body.ticket_id,{ticket_id:body.ticket_id,turns:[],running:false});
      data={...data,tickets:[...chats.values()],ticket_chat:chats.get(body.ticket_id)};
    } else if (pathname==='/api/run') {
      if(holdRuns)await new Promise(resolve=>heldRuns.set(body.ticket_id,resolve));
      const responseText=holdRuns ? `\`\`\`\nDraft for synthetic ticket ${body.ticket_id}.\n\`\`\`\n\n\`\`\`\nInternal note for synthetic ticket ${body.ticket_id}.\n\`\`\`` : draftText;
      const chat=chats.get(body.ticket_id) || {ticket_id:body.ticket_id,turns:[],running:false};
      chat.turns.push({role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,text:responseText});
      chats.set(body.ticket_id,chat);
      data={...data,route:'zendesk',ticket_id:body.ticket_id,result:responseText,ticket_chat:chat,
        reply_check:true,reply_check_draft:true,ticket_review:ticket(body.ticket_id)};
    } else if (pathname==='/api/runtime') data={...data,zendesk_project_native:true,xa_notes_project_native:true,ticket_review_read_only:true};
    else if (pathname==='/api/chat-history') data={...data,runs:[],preferences:{},ticket_history:[...chats.values()]};
    else if (pathname==='/api/notes-chat') data={...data,notes_chat:{id:'synthetic',ready:true}};
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const files={'/':'index.html','/ticket-review.js':'ticket-review.js','/ticket-review.css':'ticket-review.css',
    '/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js','/conversation-view.js':'conversation-view.js'};
  if (!files[pathname]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[pathname],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const openInbox = async () => {
    if (await page.getAttribute('html','data-navigation') === 'rail') {
      await page.locator(await page.evaluate(()=>innerWidth<=640) ? '#mobile-toggle' : '#rail-toggle').click();
    }
    await page.locator('#ticket-inbox-open').click();
  };
  const assertDismissed = async label => {
    const wide = await page.evaluate(()=>matchMedia('(min-width:1101px)').matches);
    assert.equal(await page.getAttribute('html','data-navigation'),wide?'expanded':'rail',`${label} preserves wide history and dismisses compact drawers`);
    assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false);
    assert.equal(await page.locator('.workspace').evaluate(el=>el.inert),false);
    assert.equal(await page.locator('#workspace-sidebar').evaluate(el=>el.inert),!wide);
    assert.equal(await page.locator('#sidebar-backdrop').isVisible(),false);
    assert.equal(await page.locator('#query').evaluate(el=>el===document.activeElement),true,'Focus moves to the selected ticket composer');
    if (wide) {
      await page.waitForFunction(()=>document.querySelector('.conversation-row.selected'));
      assert.match(await page.locator('.conversation-row.selected').textContent(),new RegExp(await page.evaluate(()=>activeTicket)),'The active ticket stays visible in history');
    }
  };
  await page.addInitScript(()=>{
    const start=window.setInterval.bind(window),stop=window.clearInterval.bind(window);
    window.inboxTimers=[];
    window.setInterval=(callback,delay,...args)=>{
      const id=start(callback,delay,...args);
      if(delay===15000)window.inboxTimers.push({id,callback,active:true});
      return id;
    };
    window.clearInterval=id=>{for(const timer of window.inboxTimers)if(timer.id===id)timer.active=false;return stop(id);};
  });
  const errors=[]; page.on('pageerror',error=>{errors.push(error.message);console.error('Page error:',error.message);});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketReview?.instance);
  assert.equal(requests.filter(r=>r.path==='/api/zendesk-review').length,0,'No queue fetch until the operator opens it');
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).waitFor();
  await page.getByRole('button',{name:'Read and draft ticket 5123457'}).waitFor();
  const number=page.locator('.ticket-inbox-number').first();
  assert.equal(await number.textContent(),'#5123456');
  assert.equal(await number.evaluate(node=>getComputedStyle(node).fontWeight),'500');
  assert.equal(await number.evaluate(node=>getComputedStyle(node).fontSize),'14px');
  await page.evaluate(()=>{
    const button=document.querySelector('#ticket-inbox-list button');button.dataset.preserveFocus='yes';button.focus();
  });
  await page.evaluate(()=>window.inboxTimers.at(-1).callback());
  assert.equal(await page.locator('#ticket-inbox-list button').first().getAttribute('data-preserve-focus'),'yes','Unchanged refreshes preserve existing rows');
  assert.equal(await page.locator('#ticket-inbox-list button').first().evaluate(node=>document.activeElement===node),true,'Unchanged refreshes preserve keyboard focus');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Listing does not draft');
  assert.equal(await page.locator('#ticket-inbox-list img').count(),0,'Ticket subjects are plain text, never HTML');
  await page.evaluate(()=>{const b=document.querySelector('#ticket-inbox-list button');b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Synthetic private note.'));
  const runs=requests.filter(r=>r.path==='/api/run');
  assert.equal(runs.length,1,'Double click creates exactly one draft');
  assert.equal(runs[0].body.ticket_id,'5123456');
  assert.equal(runs[0].body.zendesk_review_id,'a'.repeat(32));
  assert.match(runs[0].body.query,/Draft only: do not send, post, update records/);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  await assertDismissed('Read & draft');
  assert.match(await page.locator('#ticket-review-identity').textContent(),/alex@example.invalid/);
  assert.match(await page.locator('#ticket-review-identity').textContent(),/Not verified for sending/);
  assert.equal(await page.locator('#ticket-review-identity a').getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123456');
  const beforeEdit=requests.length;
  await page.locator('#output .card-menu summary').first().click();
  await page.locator('#output .card-menu-action').first().click();
  await page.locator('#output .output-editor').first().fill('Edited locally without AI.');
  assert.equal(requests.length,beforeEdit,'Manual editing makes no AI or connector request');
  await page.evaluate(()=>{outputHasEdits=false;clearForm();activeTicket=null;workflowMode.value='auto';syncXaTools();});
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'A different chat never keeps the previous ticket identity');

  const draftRequests=()=>requests.filter(r=>r.path==='/api/run'||(r.path==='/api/zendesk-review'&&r.body.action==='read')).length;
  const beforeView=draftRequests();
  await openInbox();
  await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Synthetic private note.'));
  assert.equal(draftRequests(),beforeView,'A completed inbox draft only opens the saved response');
  await assertDismissed('View drafted response');
  await page.reload();
  await page.waitForFunction(()=>requestRuns.ticketHistory?.some(chat=>savedTicketDraft(chat)));
  await openInbox();
  await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).waitFor();
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).click();
  assert.equal(draftRequests(),beforeView,'Reload and unchanged Zendesk list refresh preserve the completed-draft action');
  await page.waitForFunction(()=>!ticketsLoading);
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123457'}).waitFor();
  // Simulate a second tab finishing after the list was rendered, before local
  // history polling can update its button. The durable click guard must win.
  chats.set('5123457',{ticket_id:'5123457',running:false,turns:[{role:'assistant',status:'finished',text:draftText}]});
  await page.getByRole('button',{name:'Read and draft ticket 5123457'}).click();
  await page.waitForFunction(()=>activeTicket==='5123457'&&!ticketsLoading);
  assert.equal(draftRequests(),beforeView,'A stale Read & draft button cannot regenerate a durable draft');
  assert.equal(await page.locator('#output .copy-card').count(),2);

  // Reset only synthetic fixture history for the independent read/failure cases.
  chats.clear();
  await page.evaluate(()=>{requestRuns().clear();requestRuns.ticketHistory=[];requestRuns.tickets=[];clearForm();});
  failChatCheck=true;
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('lookup failed'));
  assert.equal(await page.getAttribute('html','data-navigation'),'expanded','Failed verification leaves navigation available');
  assert.equal(draftRequests(),beforeView,'Failed saved-draft verification cannot fall through to drafting');
  failChatCheck=false;
  await page.locator('#ticket-inbox-close').click();

  // A failed/mismatched read never silently falls back to a different ticket.
  mismatch=true;
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('did not match'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,1);
  mismatch=false;readDelay=100;
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).click();
  await page.evaluate(()=>{clearForm();activeTicket='5123457';workflowMode.value='zendesk';});
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('changed conversations'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,1,'Switching ticket during a read must not start a draft');

  readDelay=0;signInRequired=true;
  await page.locator('#ticket-inbox-refresh').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('sign-in has expired'));
  assert.equal(await page.locator('#ticket-inbox-list article').count(),0,'An expired session clears the old choices');
  signInRequired=false;
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).waitFor();
  const reads=()=>requests.filter(r=>r.path==='/api/zendesk-review'&&r.body.action==='list').length;
  const beforeReopen=reads();
  await page.locator('#ticket-inbox-close').click();
  await page.waitForFunction(()=>window.inboxTimers.at(-1).active===false);
  assert.equal(await page.evaluate(()=>window.inboxTimers.at(-1).active),false,'Closing stops the refresh timer');
  const beforeClosedPoll=reads();
  await page.evaluate(()=>TicketReview.instance.refreshIfVisible());
  assert.equal(reads(),beforeClosedPoll,'Closed inboxes do not poll');
  solved=true;
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123457'}).waitFor();
  assert.ok(reads()>beforeReopen,'Reopening always fetches current membership');
  assert.equal(await page.getByRole('button',{name:'Read and draft ticket 5123456'}).count(),0,'Solved tickets disappear on reopen even if returned by a stale view');
  assert.match(await page.locator('#ticket-inbox-status').textContent(),/Checked.*Updates every 15 seconds/);
  solved=false;
  await page.evaluate(()=>window.inboxTimers.at(-1).callback());
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).waitFor();
  assert.equal(requests.filter(r=>r.path==='/api/run').length,1,'Automatic refresh never drafts');
  solved=true;
  await Promise.all([
    page.waitForResponse(response=>response.url().endsWith('/api/zendesk-review')&&response.request().postDataJSON().action==='list'),
    page.evaluate(()=>window.dispatchEvent(new Event('focus'))),
  ]);
  await page.waitForFunction(()=>!document.querySelector('[data-ticket-id="5123456"]'));
  solved=false;
  await page.evaluate(()=>TicketReview.instance.refreshIfVisible());
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).waitFor();
  readStatus='solved';
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('no longer active'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,1,'A ticket solved after listing is not drafted');
  assert.equal(await page.getByRole('button',{name:'Read and draft ticket 5123456'}).count(),0);
  readStatus='open';
  // A late response after close cannot resurrect cached actionable rows.
  listDelay=100;
  await page.locator('#ticket-inbox-refresh').click();
  await page.locator('#ticket-inbox-close').click();
  await page.waitForTimeout(150);
  listDelay=0;
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.querySelector('#ticket-inbox').scrollWidth>document.querySelector('#ticket-inbox').clientWidth),false,'Narrow inbox has no horizontal overflow');
  await page.setViewportSize({width:1280,height:900});
  await page.locator('#ticket-inbox-close').click();
  await page.evaluate(()=>{outputHasEdits=false;clearForm();});
  holdRuns=true;
  const beforeParallel=requests.filter(r=>r.path==='/api/run').length;
  const held=async number=>{
    for(let i=0;i<200;i++){if(heldRuns.has(number))return;await new Promise(resolve=>setTimeout(resolve,5));}
    throw Error('Synthetic draft did not start for '+number);
  };
  await openInbox();
  await page.getByRole('button',{name:'Read and draft ticket 5123456'}).click();
  await held('5123456');
  await openInbox();
  await page.getByRole('button',{name:'View running draft for ticket 5123456'}).waitFor();
  await page.getByRole('button',{name:'Read and draft ticket 5123457'}).click();
  await held('5123457');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Ticket B starts while A is still working');
  await openInbox();
  await page.getByRole('button',{name:'View running draft for ticket 5123456'}).click();
  await assertDismissed('View running draft');
  assert.equal(await page.evaluate(()=>activeTicket),'5123456');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Choosing an already-running ticket only reopens its existing run');
  heldRuns.get('5123457')();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123457'&&run.state!=='running'));
  assert.equal(await page.evaluate(()=>activeTicket),'5123456','Background completion never switches the active ticket');
  assert.doesNotMatch(await page.locator('#output').textContent(),/Draft for synthetic ticket 5123457/);
  await openInbox();
  await page.getByRole('button',{name:'View drafted response for ticket 5123457'}).waitFor();
  await page.getByRole('button',{name:'View running draft for ticket 5123456'}).waitFor();
  heldRuns.get('5123456')();
  await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).waitFor();
  await page.getByRole('button',{name:'View drafted response for ticket 5123457'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Draft for synthetic ticket 5123457'));
  await page.waitForFunction(()=>!ticketsLoading);
  await openInbox();
  await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Draft for synthetic ticket 5123456'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Completed background drafts never start again through the inbox');
  const beforeResponsiveView=draftRequests();
  for (const width of [1100,980,390,1101,1280]) {
    await page.setViewportSize({width,height:900});
    await page.waitForFunction(expected=>document.documentElement.dataset.navigation===expected,width>1100?'expanded':'rail');
    await openInbox();
    await page.getByRole('button',{name:'View drafted response for ticket 5123456'}).click();
    await page.waitForFunction(()=>!ticketsLoading);
    await assertDismissed(`Saved response at ${width}px`);
  }
  assert.equal(draftRequests(),beforeResponsiveView,'Responsive navigation never redrafts');
  await page.reload();
  await page.waitForFunction(()=>window.SidebarNavigation);
  assert.equal(await page.getAttribute('html','data-navigation'),'expanded','Desktop ticket selection never persists an automatic collapse');
  assert.deepEqual(errors,[]);
  assert.ok(requests.filter(r=>r.path==='/api/zendesk-review').every(r=>['list','read'].includes(r.body.action)));
  console.log('PASS: completed drafts reopen without generation after completion, refresh, reload and stale clicks; failed verification stops drafting; parallel runs, isolation, inactive filtering, focus and narrow layout preserved.');
} finally {
  for (const resolve of heldRuns.values()) resolve();
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
