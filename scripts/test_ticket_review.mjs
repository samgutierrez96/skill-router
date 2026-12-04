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
let receivedReply=false, activityFailure=false, chatDelay=0, activityDelay=0, listStamp=1, incomingId=70;
let repliesForBoth=false;
const hasReply = number => receivedReply && (String(number)==='5123456' || repliesForBoth);
const heldRuns=new Map();
const ticket = number => ({ticket_id:String(number), subject:'Synthetic request <img src=x onerror="window.bad=true">',
  requester_id:42, requester_name:'Alex Example', requester_email:'alex@example.invalid', channel:'email', status:'open', incoming_id:hasReply(number)?incomingId:10,
  read_only:true, submission_enabled:false, updated_at:String(listStamp)});
const draftText = '```\nSynthetic customer reply.\n```\n\n```\nSynthetic private note.\n```';
const messageFor = number => ({id:ticket(number).incoming_id,author_id:42,public:true,
  body:'Synthetic inbound message <script>not executable</script>',created_at:'2026-11-09T20:00:00Z'});
const reviewFor = number => ({...ticket(number),latest_customer_message:messageFor(number)});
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
      } else if (body.action==='opshub-thread') {
        data={status:'error',message:'OpsHub history is unavailable in this isolated inbox fixture.'};
      } else if (body.action==='activity') {
        if(activityDelay)await new Promise(resolve=>setTimeout(resolve,activityDelay));
        data={...data,tickets:body.ticket_ids.map(ticket_id=>({ticket_id,available:!activityFailure,
          reply_received:hasReply(ticket_id),incoming_id:hasReply(ticket_id)?incomingId:null}))};
      } else {
        if (readDelay) await new Promise(resolve=>setTimeout(resolve,readDelay));
        const message=messageFor(body.ticket_id);
        data={...data,ticket:{...ticket(mismatch ? 5123457 : body.ticket_id),status:readStatus,
          latest_customer_message:message,
          comments:[{id:1,author_id:43,public:true,body:'Older agent response.'},{id:2,author_id:43,public:false,body:'Older internal note.'},message],coverage:'Partial synthetic preview.'},review_id:'a'.repeat(32)};
      }
    } else if (pathname==='/api/ticket-chats') {
      if(chatDelay)await new Promise(resolve=>setTimeout(resolve,chatDelay));
      if (body.ticket_id && failChatCheck) {
        res.writeHead(500,{'Content-Type':'application/json'});
        res.end(JSON.stringify({status:'error',message:'Synthetic saved-draft lookup failed.'})); return;
      }
      if (body.ticket_id && !chats.has(body.ticket_id)) chats.set(body.ticket_id,{ticket_id:body.ticket_id,turns:[],running:false});
      data={...data,tickets:[...chats.values()],ticket_chat:chats.get(body.ticket_id)};
    } else if (pathname==='/api/run') {
      if(holdRuns)await new Promise(resolve=>heldRuns.set(body.ticket_id,resolve));
      const responseText=receivedReply ? `\`\`\`\nNew draft for incoming ${incomingId}.\n\`\`\`\n\n\`\`\`\nNew internal note for incoming ${incomingId}.\n\`\`\`` : holdRuns ? `\`\`\`\nDraft for synthetic ticket ${body.ticket_id}.\n\`\`\`\n\n\`\`\`\nInternal note for synthetic ticket ${body.ticket_id}.\n\`\`\`` : draftText;
      const chat=chats.get(body.ticket_id) || {ticket_id:body.ticket_id,turns:[],running:false};
      chat.ticket_review=reviewFor(body.ticket_id);
      chat.turns.push({role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,text:responseText,incoming_id:ticket(body.ticket_id).incoming_id});
      chats.set(body.ticket_id,chat);
      data={...data,route:'zendesk',ticket_id:body.ticket_id,result:responseText,ticket_chat:chat,
        reply_check:true,reply_check_draft:true,ticket_review:reviewFor(body.ticket_id)};
    } else if (pathname==='/api/runtime') data={...data,zendesk_project_native:true,xa_notes_project_native:true,ticket_review_read_only:true};
    else if (pathname==='/api/chat-history') data={...data,runs:[],preferences:{},ticket_history:[...chats.values()]};
    else if (pathname==='/api/notes-chat') data={...data,notes_chat:{id:'synthetic',ready:true}};
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const files={'/':'index.html','/ticket-review.js':'ticket-review.js','/ticket-review.css':'ticket-review.css',
    '/theme.js':'theme.js','/theme.css':'theme.css',
    '/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js','/conversation-view.js':'conversation-view.js','/thread-rail.js':'thread-rail.js'};
  if (!files[pathname]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[pathname],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const openInbox = async () => {
    if (await page.locator('#ticket-inbox').evaluate(el=>el.open)) return;
    // Media-query change events settle after viewport changes. Wait for the
    // actual navigation mode before choosing a control that a resize may hide.
    await page.waitForFunction(() => {
      const wide = matchMedia('(min-width:1101px)').matches;
      const collapsed = localStorage.getItem('skill-router-sidebar-collapsed') === 'true';
      const mode = document.documentElement.dataset.navigation;
      return wide ? mode === (collapsed ? 'rail' : 'expanded') : mode !== 'expanded';
    });
    if (await page.getAttribute('html','data-navigation') === 'rail') {
      await page.locator(await page.evaluate(()=>innerWidth<=640) ? '#mobile-toggle' : '#rail-toggle').click();
    }
    await page.locator('#ticket-inbox-open').click();
  };
  const assertDismissed = async label => {
    await page.waitForFunction(()=>!document.querySelector('#ticket-inbox').open && !ticketsLoading);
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
  assert.equal(await page.locator('#ticket-view-message').count(),0,'Duplicate message shortcut is removed');
  const viewMessageFromDetails=async()=>{
    const viewport=page.viewportSize();
    if(viewport.width>=1200)await page.setViewportSize({...viewport,width:1100});
    await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    const details=page.locator('#ticket-draft-context');
    if(await details.isVisible()&&!await details.evaluate(node=>node.open))await details.locator(':scope > summary').click();
    const message=page.locator('#ticket-incoming .ticket-incoming-context');
    if(await message.isVisible()&&!await message.evaluate(node=>node.open))await message.locator(':scope > summary').click();
    await page.getByRole('button',{name:'View full message',exact:true}).click();
    if(viewport.width>=1200)await page.setViewportSize(viewport);
  };
  assert.equal(requests.filter(r=>r.path==='/api/zendesk-review').length,0,'No queue fetch until the operator opens it');
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123456'}).waitFor();
  await page.getByRole('button',{name:'Draft ticket 5123457'}).waitFor();
  const number=page.locator('.ticket-inbox-number').first();
  assert.equal(await number.textContent(),'#5123456');
  assert.equal(await number.evaluate(node=>getComputedStyle(node).fontWeight),'500');
  assert.equal(await number.evaluate(node=>getComputedStyle(node).fontSize),'14px');
  await page.evaluate(()=>{
    const button=document.querySelector('#ticket-inbox-list [data-ticket-action="draft"]');button.dataset.preserveFocus='yes';button.focus();
  });
  await page.evaluate(()=>window.inboxTimers.at(-1).callback());
  assert.equal(await page.locator('#ticket-inbox-list [data-ticket-action="draft"]').first().getAttribute('data-preserve-focus'),'yes','Unchanged refreshes preserve existing rows');
  assert.equal(await page.locator('#ticket-inbox-list [data-ticket-action="draft"]').first().evaluate(node=>document.activeElement===node),true,'Unchanged refreshes preserve keyboard focus');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Listing does not draft');
  assert.equal(await page.locator('#ticket-inbox-list img').count(),0,'Ticket subjects are plain text, never HTML');
  await page.getByRole('button',{name:'View ticket 5123456',exact:true}).click();
  await assertDismissed('View undrafted ticket');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'View never starts drafting');
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'No redundant ticket-details panel below the message');
  assert.equal(await page.locator('#ticket-review-identity details').count(),0);
  assert.match(await page.locator('#ticket-incoming').textContent(),/Synthetic inbound message <script>not executable<\/script>/);
  assert.equal(await page.locator('#ticket-incoming script').count(),0);
  assert.equal(await page.getByText('Older internal note.',{exact:true}).count(),0,'Earlier comments are not duplicated in the workspace');
  assert.equal(await page.getByText('Partial synthetic preview.',{exact:true}).count(),0,'Removed history coverage does not leave an orphan disclaimer');
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123456',exact:true}).waitFor();
  listDelay=700;
  await page.evaluate(()=>{void TicketReview.instance.refreshIfVisible();});
  assert.equal(await page.getByRole('button',{name:'Draft ticket 5123456',exact:true}).isEnabled(),true,'Background list refresh does not disable existing ticket actions');
  chatDelay=400;
  await page.evaluate(()=>{const b=document.querySelector('#ticket-inbox-list [data-ticket-action="draft"]');b.click();b.click();});
  assert.equal(await page.getByRole('button',{name:'Reading ticket 5123456',exact:true}).isDisabled(),true,'Draft clicks reserve only their ticket before the preflight finishes');
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Synthetic private note.'));
  chatDelay=0;listDelay=0;
  const runs=requests.filter(r=>r.path==='/api/run');
  assert.equal(runs.length,1,'Double click creates exactly one draft');
  assert.equal(runs[0].body.ticket_id,'5123456');
  assert.equal(runs[0].body.zendesk_review_id,'a'.repeat(32));
  assert.match(runs[0].body.query,/Draft only: do not send, post, update records/);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Draft leaves the inbox open');
  await page.getByRole('button',{name:'View ticket 5123456',exact:true}).click();
  await assertDismissed('View completed draft');
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false);
  await viewMessageFromDetails();
  await page.getByRole('link',{name:'Open full ticket in Zendesk'}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Open full ticket in Zendesk'}).getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123456');
  await page.evaluate(()=>document.querySelector('#ticket-reply').close());
  const beforeEdit=requests.length;
  await page.locator('#output .card-menu summary').first().click();
  await page.locator('#output .card-menu-action').first().click();
  await page.locator('#output .output-editor').first().fill('Edited locally without AI.');
  assert.equal(requests.length,beforeEdit,'Manual editing makes no AI or connector request');
  await page.evaluate(()=>{outputHasEdits=false;clearForm();activeTicket=null;workflowMode.value='auto';syncXaTools();});
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'A different chat never keeps the previous ticket identity');

  // Opening/reopening a ticket now checks current messages read-only. Only
  // explicit drafting may create a model request.
  const draftRequests=()=>requests.filter(r=>r.path==='/api/run').length;
  const beforeView=draftRequests();
  await openInbox();
  await page.getByRole('button',{name:'View ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Synthetic private note.'));
  assert.equal(draftRequests(),beforeView,'A completed inbox draft opens the saved response and may refresh messages, never regenerate');
  await assertDismissed('View drafted response');
  await page.reload();
  await page.waitForFunction(()=>requestRuns.ticketHistory?.some(chat=>savedTicketDraft(chat)));
  await openInbox();
  await page.getByRole('button',{name:'View ticket 5123456'}).waitFor();
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'View ticket 5123456'}).click();
  assert.equal(draftRequests(),beforeView,'Reload and unchanged Zendesk list refresh preserve the completed-draft action');
  await page.waitForFunction(()=>!ticketsLoading);
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123457'}).waitFor();
  // Simulate a second tab finishing after the list was rendered, before local
  // history polling can update its button. The durable click guard must win.
  chats.set('5123457',{ticket_id:'5123457',running:false,turns:[{role:'assistant',status:'finished',text:draftText}]});
  await page.getByRole('button',{name:'Draft ticket 5123457'}).click();
  await page.locator('#ticket-inbox-list [data-ticket-id="5123457"] [data-ticket-reply-status]').filter({hasText:'Draft ready'}).waitFor();
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Stale Draft clicks do not navigate');
  await page.getByRole('button',{name:'View ticket 5123457',exact:true}).click();
  await page.waitForFunction(()=>activeTicket==='5123457'&&!ticketsLoading);
  assert.equal(draftRequests(),beforeView,'A stale Draft button cannot regenerate a durable draft');
  assert.equal(await page.locator('#output .copy-card').count(),2);

  // Reset only synthetic fixture history for the independent read/failure cases.
  chats.clear();
  await page.evaluate(()=>{requestRuns().clear();requestRuns.ticketHistory=[];requestRuns.tickets=[];clearForm();});
  failChatCheck=true;
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('lookup failed'));
  assert.equal(await page.getAttribute('html','data-navigation'),'expanded','Failed verification leaves navigation available');
  assert.equal(draftRequests(),beforeView,'Failed saved-draft verification cannot fall through to drafting');
  failChatCheck=false;
  await page.locator('#ticket-inbox-close').click();

  // A failed/mismatched read never silently falls back to a different ticket.
  mismatch=true;
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('did not match'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,1);
  mismatch=false;readDelay=100;
  await page.getByRole('button',{name:'Draft ticket 5123456'}).click();
  await page.evaluate(()=>{clearForm();activeTicket='5123457';workflowMode.value='zendesk';});
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123456'&&run.state==='finished'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,2,'An accepted draft continues on its original ticket after navigation');
  assert.equal(await page.evaluate(()=>activeTicket),'5123457','A late preflight cannot steal the selected conversation');
  chats.clear();
  await page.evaluate(()=>{requestRuns().clear();requestRuns.ticketHistory=[];requestRuns.tickets=[];clearForm();});

  readDelay=0;signInRequired=true;
  await page.locator('#ticket-inbox-refresh').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('sign-in has expired'));
  assert.equal(await page.locator('#ticket-inbox-list article').count(),0,'An expired session clears the old choices');
  signInRequired=false;
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'Draft ticket 5123456'}).waitFor();
  const reads=()=>requests.filter(r=>r.path==='/api/zendesk-review'&&r.body.action==='list').length;
  const beforeReopen=reads();
  await page.locator('#ticket-inbox-close').click();
  assert.equal(await page.evaluate(()=>window.inboxTimers.at(-1).active),true,'Closing retains the shared timer for the selected ticket');
  const beforeClosedPoll=reads();
  await page.evaluate(()=>TicketReview.instance.refreshIfVisible());
  assert.equal(reads(),beforeClosedPoll,'Closed inboxes do not poll');
  solved=true;
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123457'}).waitFor();
  assert.ok(reads()>beforeReopen,'Reopening always fetches current membership');
  assert.equal(await page.getByRole('button',{name:'Draft ticket 5123456'}).count(),0,'Solved tickets disappear on reopen even if returned by a stale view');
  assert.match(await page.locator('#ticket-inbox-status').textContent(),/Checked.*Updates every 15 seconds/);
  solved=false;
  await page.evaluate(()=>window.inboxTimers.at(-1).callback());
  await page.getByRole('button',{name:'Draft ticket 5123456'}).waitFor();
  assert.equal(requests.filter(r=>r.path==='/api/run').length,2,'Automatic refresh never drafts');
  solved=true;
  await Promise.all([
    page.waitForResponse(response=>response.url().endsWith('/api/zendesk-review')&&response.request().postDataJSON().action==='list'),
    page.evaluate(()=>window.dispatchEvent(new Event('focus'))),
  ]);
  await page.waitForFunction(()=>!document.querySelector('[data-ticket-id="5123456"]'));
  solved=false;
  await page.evaluate(()=>TicketReview.instance.refreshIfVisible());
  await page.getByRole('button',{name:'Draft ticket 5123456'}).waitFor();
  readStatus='solved';
  await page.getByRole('button',{name:'Draft ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-status').textContent.includes('marked Solved in Zendesk'));
  assert.match(await page.locator('#ticket-inbox-status').innerText(),/does not confirm any saved submission/);
  assert.equal(requests.filter(r=>r.path==='/api/run').length,2,'A ticket solved after listing is not drafted');
  assert.equal(await page.getByRole('button',{name:'Draft ticket 5123456'}).count(),0);
  readStatus='open';
  // A late response after close cannot resurrect cached actionable rows.
  listDelay=100;
  await page.locator('#ticket-inbox-refresh').click();
  await page.locator('#ticket-inbox-close').click();
  await page.waitForTimeout(150);
  listDelay=0;
  await openInbox();
  await page.getByRole('button',{name:'Draft ticket 5123456'}).waitFor();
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
  await page.getByRole('button',{name:'Draft ticket 5123456'}).click();
  await held('5123456');
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Starting A keeps the inbox open');
  assert.equal(await page.getByRole('button',{name:'Drafting ticket 5123456',exact:true}).isDisabled(),true,'A cannot be drafted twice');
  assert.equal(await page.getByRole('button',{name:'View ticket 5123456',exact:true}).isEnabled(),true,'View remains usable while drafting');
  assert.equal(await page.getByRole('button',{name:'Draft ticket 5123457',exact:true}).isEnabled(),true,'Another ticket remains available');
  await page.getByRole('button',{name:'View ticket 5123456'}).waitFor();
  await page.getByRole('button',{name:'Draft ticket 5123457'}).click();
  await held('5123457');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Ticket B starts while A is still working');
  await openInbox();
  await page.getByRole('button',{name:'View ticket 5123456'}).click();
  await assertDismissed('View running draft');
  assert.equal(await page.evaluate(()=>activeTicket),'5123456');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Choosing an already-running ticket only reopens its existing run');
  heldRuns.get('5123457')();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123457'&&run.state!=='running'));
  assert.equal(await page.evaluate(()=>activeTicket),'5123456','Background completion never switches the active ticket');
  assert.doesNotMatch(await page.locator('#output').textContent(),/Draft for synthetic ticket 5123457/);
  await openInbox();
  await page.locator('#ticket-inbox-list [data-ticket-id="5123457"] [data-ticket-reply-status]').filter({hasText:'Draft ready'}).waitFor();
  await page.getByRole('button',{name:'Drafting ticket 5123456',exact:true}).waitFor();
  heldRuns.get('5123456')();
  await page.locator('#ticket-inbox-list [data-ticket-id="5123456"] [data-ticket-reply-status]').filter({hasText:'Draft ready'}).waitFor();
  await page.getByRole('button',{name:'View ticket 5123457'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Draft for synthetic ticket 5123457'));
  await page.waitForFunction(()=>!ticketsLoading);
  await openInbox();
  await page.getByRole('button',{name:'View ticket 5123456'}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Draft for synthetic ticket 5123456'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeParallel+2,'Completed background drafts never start again through the inbox');
  const beforeResponsiveView=draftRequests();
  for (const width of [1100,980,390,1101,1280]) {
    await page.setViewportSize({width,height:900});
    await page.waitForFunction(expected=>document.documentElement.dataset.navigation===expected,width>1100?'expanded':'rail');
    await openInbox();
    await page.getByRole('button',{name:'View ticket 5123456'}).click();
    await page.waitForFunction(()=>!ticketsLoading);
    await assertDismissed(`Saved response at ${width}px`);
  }
  assert.equal(draftRequests(),beforeResponsiveView,'Responsive navigation never redrafts');
  await page.reload();
  await page.waitForFunction(()=>window.SidebarNavigation);
  assert.equal(await page.getAttribute('html','data-navigation'),'expanded','Desktop ticket selection never persists an automatic collapse');
  // A received reply is independent of the saved-draft flag. Opening it must
  // read current Zendesk messages, never just redisplay the old cached draft.
  receivedReply=true;
  await openInbox();
  await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).waitFor();
  const replyRow=page.locator('#ticket-inbox-list [data-ticket-id="5123456"]');
  assert.match(await replyRow.textContent(),/Reply received/);
  assert.doesNotMatch(await replyRow.textContent(),/Draft ready/);
  assert.equal((await replyRow.textContent()).match(/Reply received/g).length,1,'Received reply is labeled once, never as a disabled action');
  assert.equal(await replyRow.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).isEnabled(),true,'An older draft cannot hide Draft reply for a new incoming message');
  assert.equal(await replyRow.evaluate(el=>el.classList.contains('ticket-has-reply')),true);
  assert.equal(await replyRow.locator('[data-ticket-action="view"]').evaluate(el=>el.classList.contains('secondary')),false,'View reply is the clear primary action');
  const draftRow=page.locator('#ticket-inbox-list [data-ticket-id="5123457"]');
  assert.notEqual(await replyRow.evaluate(el=>getComputedStyle(el).backgroundColor),await draftRow.evaluate(el=>getComputedStyle(el).backgroundColor),'Reply and saved-draft cards have distinct surfaces');
  activityDelay=500;listStamp++;
  await page.evaluate(()=>TicketReview.instance.refreshIfVisible());
  assert.equal(await replyRow.evaluate(el=>el.classList.contains('ticket-has-reply')),true,'A rebuilt row retains the reply highlight during its slower activity check');
  assert.equal((await replyRow.textContent()).match(/Reply received/g).length,1);
  assert.equal(await replyRow.locator('[data-ticket-reply-updating]').isVisible(),true,'Reply checking has visible feedback without removing its last status');
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-list [data-ticket-id="5123456"]')?.dataset.replyChecking==='false');
  activityDelay=0;
  if(process.env.ROUTER_TEST_SCREENSHOT)await page.locator('#ticket-inbox').screenshot({path:process.env.ROUTER_TEST_SCREENSHOT});
  for(const theme of ['light','dark']) {
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.notEqual(await replyRow.evaluate(el=>getComputedStyle(el).backgroundColor),await draftRow.evaluate(el=>getComputedStyle(el).backgroundColor),`${theme}: reply highlight differs from a saved draft`);
    if(process.env.ROUTER_TEST_SCREENSHOT)await page.locator('#ticket-inbox').screenshot({path:process.env.ROUTER_TEST_SCREENSHOT.replace('.png',`-${theme}.png`)});
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.scrollWidth>el.clientWidth),false,'Reply cards fit a narrow inbox');
  if(process.env.ROUTER_TEST_SCREENSHOT)await page.locator('#ticket-inbox').screenshot({path:process.env.ROUTER_TEST_SCREENSHOT.replace('.png','-mobile.png')});
  await page.setViewportSize({width:1280,height:900});
  const beforeReplyRuns=requests.filter(r=>r.path==='/api/run').length;
  readDelay=700;chatDelay=700;
  listDelay=700;
  await page.evaluate(()=>{void TicketReview.instance.refreshIfVisible();});
  await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).click();
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),false,'Reply view dismisses immediately, before delayed reads finish');
  assert.equal(await page.locator('#ticket-reply').evaluate(el=>el.open),true,'View reply opens a dedicated incoming-message view');
  assert.match(await page.locator('#ticket-reply-body').textContent(),/Loading the latest customer reply/);
  await page.waitForFunction(()=>document.querySelector('#ticket-reply-body').textContent.includes('Synthetic inbound message'));
  assert.doesNotMatch(await page.locator('#ticket-reply-body').textContent(),/Older agent|Older internal|New draft|Synthetic customer reply/,'Only the incoming customer message appears, not the thread or prior draft');
  assert.equal(await page.locator('#ticket-reply-body script').count(),0);
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns,'View reply never generates or sends');
  if(process.env.ROUTER_TEST_SCREENSHOT)await page.locator('#ticket-reply').screenshot({path:process.env.ROUTER_TEST_SCREENSHOT.replace('.png','-incoming.png')});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#ticket-reply').evaluate(el=>el.scrollWidth>el.clientWidth),false,'Focused incoming-message view fits mobile');
  assert.equal(await page.locator('#ticket-reply-draft').isVisible(),true,'Draft reply remains reachable in a narrow preview');
  if(process.env.ROUTER_TEST_SCREENSHOT)await page.locator('#ticket-reply').screenshot({path:process.env.ROUTER_TEST_SCREENSHOT.replace('.png','-incoming-mobile.png')});
  await page.setViewportSize({width:1280,height:900});
  holdRuns=false;readDelay=0;chatDelay=0;listDelay=0;
  await page.locator('#ticket-reply-draft').click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('New internal note for incoming 70'));
  assert.equal(await page.locator('#ticket-reply').evaluate(el=>el.open),false,'Draft reply moves straight to the new drafts');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+1,'Explicit Draft reply generates once despite an older saved draft');
  assert.equal(await page.locator('#ticket-draft-context').isVisible(),true,'The drafted message is available in its separate context disclosure');
  assert.equal(await page.locator('#ticket-draft-context #ticket-incoming').count(),1,'Customer evidence stays separate from ticket history');
  // The conversation moved to the reply rail; the message being answered is
  // rendered beside the draft so its evidence never depends on the rail.
  assert.match(await page.locator('#thread-rail-scroll .ticket-chat-customer .ticket-chat-text').last().textContent(),/Synthetic inbound message/);
  assert.match(await page.locator('#ticket-incoming .ticket-incoming-message').textContent(),/Synthetic inbound message/,'The answered message stays in the main column');
  assert.equal(await page.locator('#ticket-incoming script').count(),0,'Customer content remains inert text');
  assert.equal(await page.locator('#ticket-incoming [data-incoming-draft]').textContent(),'View draft');
  assert.equal(await page.locator('#ticket-review-identity').isVisible(),false,'Drafting does not restore the removed details panel');
  assert.equal(await page.locator('#output [role="tabpanel"]:visible').count(),1,'One full-width draft is shown on desktop');
  assert.equal(await page.locator('#draft-panel-customer-reply').isVisible(),true);
  assert.equal(await page.locator('#draft-navigation .draft-pair-nav button').count(),2,'Both drafts have direct navigation controls');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#draft-navigation .draft-pair-nav button').first().isVisible(),true,'Narrow layouts keep draft tabs reachable');
  await page.locator('#draft-navigation .draft-pair-nav button').last().click();
  assert.equal(await page.locator('#output').evaluate(el=>el.scrollWidth>el.clientWidth),false,'Drafts fit the narrow workspace');
  await page.setViewportSize({width:1280,height:900});
  if(process.env.ROUTER_TEST_SCREENSHOT)await page.screenshot({path:process.env.ROUTER_TEST_SCREENSHOT.replace('.png','-drafts.png')});
  await openInbox();
  await page.getByRole('button',{name:'View draft for ticket 5123456',exact:true}).waitFor();
  await page.getByRole('button',{name:'View draft for ticket 5123456',exact:true}).click();
  await page.waitForFunction(()=>!ticketsLoading);
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+1,'The same incoming message opens its saved draft, without regeneration');
  assert.equal(await page.locator('#ticket-draft-context #ticket-incoming').count(),1,'Saved ticket navigation restores settled customer context');
  await viewMessageFromDetails();
  await page.waitForFunction(()=>!document.querySelector('#ticket-reply-draft').disabled);
  assert.match(await page.locator('#ticket-reply-body').textContent(),/Synthetic inbound message/);
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+1,'Viewing the message inside a ticket is read-only');
  await page.locator('#ticket-reply-close').click();
  incomingId=71;listStamp++;
  // The inline card can draft a new incoming message without reopening inbox.
  await viewMessageFromDetails();
  await page.waitForFunction(()=>!document.querySelector('#ticket-reply-draft').disabled);
  await page.locator('#ticket-reply-close').click();
  await page.locator('#ticket-incoming [data-incoming-draft]').click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('New internal note for incoming 71'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+2,'Inline Draft reply starts exactly one request for this message');
  await page.reload();
  await page.waitForFunction(()=>requestRuns.ticketHistory?.some(chat=>chat.ticket_id==='5123456'));
  await page.evaluate(()=>openTicket('5123456'));
  assert.equal(await page.locator('#ticket-draft-context #ticket-incoming').count(),1,'A page reload restores saved customer-message evidence below the draft');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+2,'Reloading never redrafts');
  incomingId=72;listStamp++;
  await openInbox();
  await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).waitFor();
  await page.evaluate(()=>{const b=document.querySelector('#ticket-inbox-list [data-ticket-id="5123456"] [data-ticket-action="draft"]');b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('New internal note for incoming 72'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+3,'Inbox Draft reply handles a newer message once, including double clicks');
  assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Inbox Draft reply stays in the inbox after completion');
  incomingId=73;listStamp++;
  await openInbox();
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).waitFor();
  chats.get('5123456').turns.push({role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,incoming_id:73,
    text:'```\nOther-tab draft for message 73.\n```\n\n```\nOther-tab internal note.\n```'});
  await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Other-tab internal note.'));
  assert.equal(requests.filter(r=>r.path==='/api/run').length,beforeReplyRuns+3,'Durable matching-message checks prevent regeneration after another tab completes');
  // Reply drafting must behave like initial drafting: retain the inbox, release
  // other rows and keep late completions attached to their own conversations.
  repliesForBoth=true;holdRuns=true;heldRuns.clear();
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:900});
    incomingId++;listStamp++;
    const before=requests.filter(r=>r.path==='/api/run').length;
    await openInbox();
    await page.locator('#ticket-inbox-refresh').click();
    await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).waitFor();
    await page.getByRole('button',{name:'Draft reply for ticket 5123456',exact:true}).click();
    await held('5123456');
    assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,`${width}px: reply drafting keeps the inbox open`);
    assert.equal(await page.getByRole('button',{name:'Drafting ticket 5123456',exact:true}).isDisabled(),true,'The running reply cannot be drafted again');
    assert.equal(await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).isEnabled(),true,'View reply remains available during drafting');
    await page.getByRole('button',{name:'Draft reply for ticket 5123457',exact:true}).click();
    await held('5123457');
    assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Starting the second reply also retains the inbox');
    assert.equal(requests.filter(r=>r.path==='/api/run').length,before+2,'Both replies draft concurrently without reopening the inbox');
    const runningOutput=await page.locator('#output').textContent();
    heldRuns.get('5123456')();
    await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.ticketId==='5123456'&&run.state!=='running'));
    assert.equal(await page.evaluate(()=>activeTicket),'5123457','A background reply completion does not switch conversations');
    assert.equal(await page.locator('#output').textContent(),runningOutput,'A background reply does not replace the running ticket output');
    heldRuns.get('5123457')();
    await page.getByRole('button',{name:'View draft for ticket 5123457',exact:true}).waitFor();
    assert.equal(await page.locator('#ticket-inbox').evaluate(el=>el.open),true,'Completed replies leave the inbox open');
    await page.getByRole('button',{name:'View draft for ticket 5123456',exact:true}).click();
    await assertDismissed(`${width}px: View draft opens the saved reply`);
    assert.equal(requests.filter(r=>r.path==='/api/run').length,before+2,'View draft never regenerates a completed reply');
    heldRuns.clear();
  }
  repliesForBoth=false;holdRuns=false;
  await page.setViewportSize({width:1280,height:900});
  readDelay=0;chatDelay=0;listDelay=0;activityFailure=true;
  await openInbox();
  await page.waitForFunction(()=>document.querySelector('#ticket-inbox-list [data-ticket-id="5123456"]')?.textContent.includes('Reply check unavailable'));
  assert.equal(await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).count(),0,'A failed reply check cannot retain an authoritative reply label');
  assert.equal(await page.getByRole('button',{name:'View ticket 5123456',exact:true}).isEnabled(),true,'Reply-check failure never blocks viewing');
  activityFailure=false;
  await page.locator('#ticket-inbox-refresh').click();
  await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).waitFor();
  readDelay=300;
  await page.getByRole('button',{name:'View reply for ticket 5123456',exact:true}).click();
  await page.evaluate(()=>openTicket('5123457'));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>activeTicket),'5123457','Late reply reads cannot change the current ticket');
  assert.notEqual(await page.locator('#ticket-review-identity').getAttribute('data-ticket-id'),'5123456','Late reply reads cannot restore another ticket preview');
  assert.equal(await page.locator('#ticket-reply-draft').isDisabled(),true,'A stale reply view cannot enable generation for another ticket');
  assert.deepEqual(errors,[]);
  assert.ok(requests.filter(r=>r.path==='/api/zendesk-review').every(r=>['list','read','activity','opshub-thread'].includes(r.body.action)));
  console.log('PASS: focused incoming-message preview without redundant ticket details, retained full-ticket access, Draft reply in preview/inbox despite older drafts, matching-message View draft and other-tab/double-click guards; desktop draft pair/mobile jumps, delayed/stale reads, parallel runs, inactive filtering and responsive cards.');
} finally {
  for (const resolve of heldRuns.values()) resolve();
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
