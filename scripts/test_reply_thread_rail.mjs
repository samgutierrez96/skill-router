// Actual app, synthetic data and isolated HTTP only. No model, customer,
// browser-extension or operational endpoint is touched. Read-only checks.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticketId='5123456',calls=[],errors=[];
// Sentinels prove that a draft and a private note never reach the rail.
const DRAFT_REPLY='DRAFT-SENTINEL customer reply awaiting approval.';
const DRAFT_NOTE='DRAFT-SENTINEL private note.';
const pair=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const comment=(id,author_id,body,extra={})=>({id,author_id,body,public:true,
  created_at:`2026-11-18T20:${String(id).padStart(2,'0')}:00Z`,...extra});
const comments=[
  comment(1,42,'Hello — can you help with my fictional appointment?'),
  comment(2,43,'Of course. Which day works for you?'),
  comment(3,42,'Would Thursday work?'),
  comment(4,43,'INTERNAL-SENTINEL the Thursday slot is tentative only.',{public:false}),
  comment(5,42,'Thursday does not work after all. Could we do Friday? <script>not executable</script>')];
const ticket=extra=>({ticket_id:ticketId,requester_id:42,requester_name:'Alex Example',status:'open',
  incoming_id:5,latest_customer_message:comments.at(-1),comments,omitted_comments:2,checked_at:100,...extra});
const chat={ticket_id:ticketId,has_session:true,instruction_mode:'project-native-v1',running:false,updated:1,
  turns:[{role:'assistant',status:'finished',text:pair(DRAFT_REPLY,DRAFT_NOTE),incoming_id:5}]};
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js',
  'thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js',
  'automatic-corrections.js','request-macros.js','request-macros.css','call-recognition.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/ticket-chats')data={...data,tickets:[{ticket_id:ticketId}],...(payload.ticket_id?{ticket_chat:chat}:{})};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true,reply_thread_rail:true};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'fictional',ready:true}};
    else if(path==='/api/zendesk-review')data={...data,ticket:ticket()};
    else if(path==='/api/zendesk-status')data={...data,tickets:(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',available:true}))};
    else if(path==='/api/zendesk-submit'&&['options','receipts','note_receipts'].includes(payload.action))data={...data,actions:[]};
    else if(path==='/api/run'||/submit|post|send|correction/.test(path))throw Error(`The reply rail must never call an operational endpoint: ${path} (${payload.action || ''}).`);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketReview?.instance&&window.ThreadRail?.instance);
  const rail=page.locator('#ticket-thread-rail'),scroll=page.locator('#thread-rail-scroll'),chain=page.locator('.ticket-chat');
  const show=async value=>page.evaluate(ticket=>{
    activeTicket=ticket.ticket_id;workflowMode.value='zendesk';TicketReview.instance.showIdentity(ticket);
  },value);
  const ids=()=>scroll.locator('.ticket-chat-message').evaluateAll(nodes=>nodes.map(node=>node.dataset.messageId));

  // The rail owns the desktop conversation; the main column keeps only a
  // compact manual fallback when no draft is available or running.
  await show(ticket());
  assert.equal(await rail.isVisible(),true,'The reply rail is visible for an active ticket');
  assert.equal(await page.locator('#ticket-incoming .ticket-chat').count(),0,'The conversation is not duplicated in the main column');
  assert.equal(await chain.count(),1);
  assert.match(await page.locator('#ticket-incoming .ticket-incoming-message').textContent(),/Thursday does not work after all/);
  assert.equal(await page.locator('.ticket-incoming-context').isVisible(),false,'The message is not repeated beside the rail');
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),true,'Undrafted idle work retains the compact manual fallback');
  assert.match(await page.locator('#thread-rail-sub').textContent(),/Alex Example · 4 retrieved messages/);
  assert.equal(await page.locator('#thread-rail-link').getAttribute('href'),`https://opendoor.zendesk.com/agent/tickets/${ticketId}`);
  assert.equal(await scroll.getAttribute('aria-label'),'Ticket conversation');

  // Every retrieved public message renders once, in order, as inert text.
  assert.deepEqual(await ids(),['1','2','3','5'],'The whole retrieved conversation is in the rail');
  assert.equal(await scroll.locator('script').count(),0,'Retrieved content stays inert');
  assert.equal(await scroll.locator('.ticket-chat-earlier').count(),0,'The rail scrolls instead of folding history');
  assert.equal(await chain.locator(':scope > .ticket-chat-list > li').count(),4,'One list holds the whole conversation');
  assert.match(await scroll.textContent(),/Drafts and internal notes are not shown/);
  assert.match(await scroll.textContent(),/Other channels are not included/);
  assert.equal(await rail.locator('input, textarea, select').count(),0,'The rail offers no input of its own');
  assert.deepEqual(await rail.locator('button').evaluateAll(nodes=>nodes.map(node=>node.id)),['thread-rail-collapse'],'Only the collapse control is interactive');

  // A saved draft and its private note stay entirely out of the rail, even
  // though the draft pair is rendered beside it and the note is in the ticket.
  await page.evaluate(id=>refreshTickets(id,true),ticketId);
  await page.waitForFunction(()=>document.querySelector('#output').dataset.draftPair==='true');
  assert.match(await page.locator('#output').textContent(),/DRAFT-SENTINEL customer reply/,'The draft pair is rendered in its own pane');
  assert.doesNotMatch(await scroll.textContent(),/DRAFT-SENTINEL/,'Neither the draft reply nor its private note is repeated in the rail');
  assert.doesNotMatch(await scroll.textContent(),/INTERNAL-SENTINEL/,'An internal note never appears in the conversation');
  assert.equal(await scroll.locator('.ticket-chat-draft, .ticket-chat-note').count(),0);
  assert.deepEqual(await ids(),['1','2','3','5'],'Adding a draft does not add a bubble to the rail');
  assert.equal(await page.locator('#thread-rail-note').count(),0,'The rail carries no pinned draft note');

  // Editing the draft changes nothing in the rail and performs no lookup.
  const rereads=()=>calls.filter(({path})=>['/api/run','/api/zendesk-review','/api/ticket-chats'].includes(path)).length;
  const rereadBefore=rereads();
  await page.locator('#draft-panel-customer-reply pre').evaluate(el=>{el.textContent='DRAFT-SENTINEL edited reply.';});
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('DRAFT-SENTINEL edited reply'));
  assert.doesNotMatch(await scroll.textContent(),/DRAFT-SENTINEL/);
  assert.equal(rereads(),rereadBefore,'The rail performs no read of its own');

  // Collapsing hands the width back to the draft and keeps the panel offered.
  const workspaceWidth=()=>page.locator('section.workspace').evaluate(el=>Math.round(el.getBoundingClientRect().width));
  const railState=()=>page.locator('main.app-shell').getAttribute('data-thread-rail');
  const wideWidth=await workspaceWidth();
  await page.locator('#thread-rail-collapse').click();
  assert.equal(await rail.isVisible(),false);
  assert.equal(await railState(),'closed','A collapsed track is released rather than left as an empty strip');
  await page.waitForFunction(before=>Math.round(document.querySelector('section.workspace').getBoundingClientRect().width)>before,wideWidth);
  assert.equal(await workspaceWidth()>wideWidth,true,'The draft takes the reclaimed width');
  assert.equal(await page.locator('#thread-rail-toggle').isVisible(),true,'A collapsed rail stays reachable');
  assert.equal((await page.locator('#thread-rail-toggle').textContent()).trim(),'Thread','A closed rail offers a clear reopen label');
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false,'Collapsing the rail cannot create another drafting action');
  await page.locator('#thread-rail-toggle').click();
  assert.equal(await rail.isVisible(),true);
  assert.equal(await railState(),'open');
  assert.deepEqual(await ids(),['1','2','3','5']);
  // The visible chord uses ⌘⌥T, not ⌘⌥B, because Chrome reserves ⌘⌥B for its
  // Bookmark Manager. The tooltip and the accessible shortcut must agree.
  assert.match(await page.locator('#thread-rail-toggle').getAttribute('aria-keyshortcuts'),/Meta\+Alt\+T/,
    'The reopen control advertises a chord Chrome does not take');
  assert.doesNotMatch(await page.locator('#thread-rail-toggle').getAttribute('aria-keyshortcuts'),/KeyB|Meta\+Alt\+B/,
    'The old Chrome-conflicting bookmark chord is gone');

  // The panel toggles like a side panel in the editor, and the choice survives
  // a reload. ⌘⌥T (not ⌘⌥B, which opens Chrome's Bookmark Manager). Matched on
  // the physical key because ⌥ changes the produced character.
  const pressThread=()=>page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',
    {key:'\u2020',code:'KeyT',metaKey:true,altKey:true,bubbles:true,cancelable:true})));
  await pressThread();
  await page.waitForFunction(()=>document.querySelector('main.app-shell').dataset.threadRail==='closed');
  assert.equal(await rail.isVisible(),false,'The shortcut hides the thread');
  assert.equal(await page.locator('#thread-rail-toggle').isVisible(),true);
  await pressThread();
  await page.waitForFunction(()=>document.querySelector('main.app-shell').dataset.threadRail==='open');
  assert.equal(await rail.isVisible(),true,'The shortcut brings it back');
  await pressThread();
  await page.waitForFunction(()=>document.querySelector('main.app-shell').dataset.threadRail==='closed');
  assert.equal(await page.evaluate(()=>localStorage.getItem('skill-router-thread-rail')),'collapsed','The collapsed state is remembered');
  await page.reload();
  await page.waitForFunction(()=>window.TicketReview?.instance&&window.ThreadRail?.instance);
  await page.waitForFunction(()=>!document.querySelector('#thread-rail-toggle').hidden);
  assert.equal(await rail.isVisible(),false,'A reload keeps the thread closed until it is asked for');
  assert.equal(await page.locator('#thread-rail-toggle').isVisible(),true);
  await pressThread();
  await page.waitForFunction(()=>document.querySelector('main.app-shell').dataset.threadRail==='open');
  assert.equal(await rail.isVisible(),true);
  assert.deepEqual(await ids(),['1','2','3','5'],'Reopening still shows the conversation');

  // Keyboard resizing only changes geometry.
  const width=async()=>page.locator('#thread-rail-resizer').getAttribute('aria-valuenow');
  const before=Number(await width());
  await page.locator('#thread-rail-resizer').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(Number(await width())>before,true,'Arrow keys widen the rail');
  await page.locator('#thread-rail-resizer').dblclick();
  assert.equal(Number(await width()),372,'Double-click restores the default width');
  assert.deepEqual(await ids(),['1','2','3','5'],'Resizing never changes what the rail shows');

  // The hit area stays on the divider. Previously a shared direct-child
  // min-width expanded this invisible handle across the entire conversation.
  const longMessage=comment(6,42,'Synthetic scrolling message. '.repeat(300));
  await show(ticket({checked_at:101,comments:[...comments,longMessage],incoming_id:6,latest_customer_message:longMessage}));
  const handleBox=await page.locator('#thread-rail-resizer').boundingBox();
  assert.ok(handleBox.width<=12,'The resize handle must not cover the message reading area');
  const scrollBox=await scroll.boundingBox();
  const point={x:scrollBox.x+scrollBox.width/2,y:scrollBox.y+100};
  assert.equal(await page.evaluate(point=>document.elementFromPoint(point.x,point.y)?.id,point)==='thread-rail-resizer',false,
    'Messages, not the invisible resize handle, receive pointer events');
  const beforeWheel=await scroll.evaluate(el=>el.scrollTop);
  assert.ok(beforeWheel>0,'The synthetic conversation is long enough to scroll');
  await page.mouse.move(point.x,point.y);
  await page.mouse.wheel(0,-400);
  await page.waitForFunction(before=>document.querySelector('#thread-rail-scroll').scrollTop<before,beforeWheel);
  const afterWheel=await scroll.evaluate(el=>el.scrollTop);
  await page.evaluate(()=>TicketReview.instance.refreshActions());
  assert.equal(await scroll.evaluate(el=>el.scrollTop),afterWheel,'An unchanged update preserves the reader position');
  const marker=()=>scroll.locator('[data-message-id="6"]').evaluate(row=>row.getBoundingClientRect().top);
  const beforeRefresh=await marker();
  await page.evaluate(()=>TicketReview.instance.refreshRail());
  assert.equal(await scroll.evaluate(el=>el.scrollTop),afterWheel,'Refreshing the same thread must not jump to the end');
  const older=comment(0,42,'Older history loaded later. '.repeat(30));
  const incoming=comment(7,42,'A new question.');
  await show(ticket({checked_at:101.1,comments:[older,...comments,longMessage,incoming],incoming_id:7,latest_customer_message:incoming}));
  assert.ok(Math.abs(await marker()-beforeRefresh)<=1,'Keep the visible message anchored across earlier history and new arrivals');
  await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await show(ticket({checked_at:101.2,comments:[older,...comments,longMessage,incoming,comment(8,43,'A new response.')],incoming_id:7,latest_customer_message:incoming}));
  assert.ok(await scroll.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2),'Readers at the end follow new messages');
  await page.waitForFunction(()=>Math.abs(document.querySelector('#ticket-thread-rail').getBoundingClientRect().width-372)<.5);
  const dragBox=await page.locator('#thread-rail-resizer').boundingBox();
  await page.mouse.move(dragBox.x+dragBox.width-2,dragBox.y+200);
  await page.mouse.down();await page.mouse.move(dragBox.x-30,dragBox.y+200);await page.mouse.up();
  assert.ok(Number(await width())>372,'The narrow handle still supports real pointer resizing');
  await page.waitForFunction(()=>document.querySelector('#ticket-thread-rail').getBoundingClientRect().width>372);
  assert.ok(await rail.evaluate(el=>el.getBoundingClientRect().width>372),'Dragging resizes the real panel, not only its saved width value');
  await page.locator('#thread-rail-resizer').dblclick();
  await show(ticket({checked_at:102}));

  // Narrow windows keep the surface they always had: the same chain returns in
  // place, folds earlier messages, and the rail waits behind its control.
  await page.setViewportSize({width:1000,height:900});
  await page.waitForFunction(()=>document.querySelector('#ticket-incoming .ticket-chat'));
  assert.equal(await rail.isVisible(),false,'The rail is not forced over a narrow window');
  assert.equal(await page.locator('#thread-rail-toggle').isVisible(),true);
  assert.equal(await page.locator('#ticket-incoming .ticket-chat-earlier').count(),1,'Narrow windows keep the existing fold');
  assert.deepEqual(await page.locator('#ticket-incoming .ticket-chat > .ticket-chat-list > li').evaluateAll(nodes=>nodes.map(node=>node.dataset.messageId)),
    ['2','3','5'],'The latest public messages render in place');
  assert.doesNotMatch(await page.locator('#ticket-incoming .ticket-chat').textContent(),/DRAFT-SENTINEL|INTERNAL-SENTINEL/);
  await page.locator('#thread-rail-toggle').click();
  assert.equal(await rail.isVisible(),true,'The thread opens as a drawer');
  assert.equal(await page.locator('#thread-rail-scrim').isVisible(),true);
  assert.deepEqual(await ids(),['1','2','3','5'],'Opening the drawer builds the conversation for it');
  for(const width of [390,320]){
    await page.setViewportSize({width,height:900});
    await page.waitForFunction(()=>document.querySelector('#ticket-thread-rail').dataset.drawer==='open');
    assert.equal(await scroll.evaluate(el=>el.scrollWidth>el.clientWidth),false,`${width}: the open drawer does not clip a desktop-width child`);
    assert.equal(await page.locator('#thread-rail-resizer').isVisible(),false,'Mobile reading has no resize overlay');
  }
  await page.setViewportSize({width:1000,height:900});
  await page.locator('#thread-rail-scrim').click();
  assert.equal(await rail.isVisible(),false,'Closing the drawer returns the reader');
  await page.setViewportSize({width:1440,height:1000});
  await page.waitForFunction(()=>document.querySelector('#thread-rail-scroll .ticket-chat')
    && !document.querySelector('#ticket-incoming .ticket-chat'));
  assert.equal(await rail.isVisible(),true,'Returning to a wide window restores the rail without a poll');

  // Layout across widths and themes, with a shortened message still marked.
  const truncated=comment(6,42,'x'.repeat(9000),{truncated:true,created_at:'2026-11-18T20:06:00Z'});
  await show(ticket({checked_at:103,comments:[...comments,truncated],incoming_id:6,latest_customer_message:truncated}));
  for(const width of [1440,1200])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width} ${theme}: no page overflow`);
    assert.equal(await scroll.evaluate(el=>el.scrollWidth>el.clientWidth),false,`${width} ${theme}: the rail never scrolls sideways`);
    assert.equal(await rail.evaluate(el=>el.getBoundingClientRect().width>=300),true);
    assert.match(await scroll.textContent(),/Message shortened/);
  }
  assert.ok(calls.every(({path,payload})=>path!=='/api/run'&&(!/submit|post|send/.test(path)
    || path==='/api/zendesk-submit'&&['options','receipts','note_receipts'].includes(payload.action))),'Reading the rail never sends, posts or submits');
  assert.deepEqual(errors,[]);
  console.log('PASS: the reply rail renders the retrieved Zendesk/OpsHub conversation, excludes drafts, private notes and internal notes, stays read-only, collapses, resizes, and returns the unchanged in-place chain on narrow windows.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
