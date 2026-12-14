// Actual app, synthetic data and isolated HTTP only. No model/customer actions.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=['5123456','5123457'],calls=[],errors=[];
const long=label=>Array.from({length:75},(_,i)=>`${label} fictional paragraph ${i+1}. Preserve exact draft text and reading position.`).join('\n\n');
const pair=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const original=pair(long('Customer reply'),long('Internal note'));
const sources=new Map(ids.map(id=>[id,original]));
let messageId=20;
let expandedChain=false;
let connectionVisible=!!process.env.DRAFT_TABS_PREVIEW;
const ticket=id=>({ticket_id:id,status:'open',requester_id:42,requester_name:'Alex Example',incoming_id:messageId,
  latest_customer_message:{id:messageId,author_id:42,public:true,
    body:'Fictional appointment question <script>not executable</script>. '+
      'Please explain the next steps for this fictional appointment and how the assessment works. '.repeat(6),
    created_at:'2026-11-11T14:00:00Z'},comments:expandedChain?Array.from({length:8},(_,i)=>({
      id:messageId-7+i,author_id:i%2?42:43,public:true,
      body:`Fictional earlier conversation message ${i+1}. Preserve this reading position during unchanged refreshes.`,
      created_at:'2026-11-11T13:00:00Z'})):[]});
const chat=id=>({ticket_id:id,has_session:true,instruction_mode:'project-native-v1',running:false,
  updated:1,turns:[{role:'assistant',status:'finished',text:sources.get(id),incoming_id:messageId}]});
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','history-view.js','conversation-view.js','thread-rail.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:ids.map(chat)};
    else if(path==='/api/ticket-chats')data={...data,tickets:ids.map(id=>({ticket_id:id})),...(payload.ticket_id?{ticket_chat:chat(payload.ticket_id)}:{})};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true,native_browser_connection:{state:'expired',browser_verified:false,
      message:connectionVisible?'The fictional worker lost its browser connection. Verify access before continuing. Refreshing this page is not a confirmed fix; completed customer actions must not be repeated.':''}};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'fictional',ready:true}};
    else if(path==='/api/zendesk-review')data={...data,ticket:ticket(payload.ticket_id)};
    else if(path==='/api/zendesk-status')data={...data,tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,status:'open',label:'Open',available:true}))};
    else if(path==='/api/zendesk-submit'&&payload.action==='options')data={...data,ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},
      context:{subject:'Fictional question',ticket_status:'open',email:{allowed:true},schema:{form_name:'Fictional form',fields:[
        {id:100,title:'Disposition Point of Contact',type:'tagger',editable:true,required:true,options:[{value:'seller',name:'Seller'}]}
      ],conditions:[],statuses:[]}}};
    else if(path==='/api/zendesk-submit'&&payload.action==='receipts')data={...data,ticket_id:payload.ticket_id,actions:[]};
    else if(path==='/api/run'||/correction/.test(path)||path==='/api/zendesk-submit')throw Error('Presentation must not call operational or source-save endpoints.');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  let content=await readFile(new URL('../'+file,import.meta.url));
  // Optional read-only Chrome preview of this exact synthetic regression fixture.
  // The fixture server cannot access real customer records or model workers.
  if(file==='index.html'&&process.env.DRAFT_TABS_PREVIEW)content=content.toString().replace('</body>',
    '<script>window.addEventListener("load",()=>openTicket("5123456"));</script></body>');
  res.end(content);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
if(process.env.DRAFT_TABS_PREVIEW){
  console.log(`Synthetic layout preview: http://127.0.0.1:${server.address().port}/`);
  await new Promise(()=>{});
}
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const open=async id=>{await page.evaluate(id=>openTicket(id),id);await page.waitForFunction(id=>renderedTicket===id&&!ticketsLoading,id);};
  const select=name=>page.getByRole('tab',{name,exact:true}).click();
  const scroll=()=>page.locator('.conversation-body').evaluate(el=>el.scrollTop);
  const setScroll=value=>page.locator('.conversation-body').evaluate((el,value)=>el.scrollTop=value,value);
  const settleViewport=async()=>{
    // Resizing deliberately re-places the conversation after a bounded timer.
    // Open its disclosure only once that move is done, not on the old node.
    await page.waitForFunction(()=>Boolean(document.querySelector('#ticket-incoming .ticket-chat'))
      === !matchMedia('(min-width:1200px)').matches);
    await page.evaluate(()=>Promise.all(document.querySelector('main.app-shell').getAnimations()
      .filter(animation=>animation.effect.getTiming().iterations!==Infinity)
      .map(animation=>animation.finished.catch(()=>{}))));
  };
  const visible=selector=>page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=-1&&r.bottom<=innerHeight+1&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
  await open(ids[0]);
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  await page.waitForFunction(()=>document.querySelector('.ticket-incoming-context'));
  assert.equal(await page.locator('.ticket-incoming-context').evaluate(el=>el.open),true,'The message panel needs no nested expansion');
  assert.equal(await page.locator('#ticket-incoming script').count(),0,'Customer text stays inert');
  assert.equal(await page.locator('#ticket-draft-context').evaluate(el=>el.open),false,'Settled message and activity do not displace the draft');
  await page.locator('#ticket-draft-context > summary').click();
  assert.equal(await page.locator('.ticket-chat').isVisible(),true);
  await page.locator('#ticket-draft-context > summary').click();
  await page.evaluate(()=>renderCorrectionSave({status:'saved',source_verified:true,
    message:'Synthetic guidance saved locally and verified.',paths:['/synthetic/owner/SKILL.md']}));
  await page.waitForFunction(()=>document.querySelector('#correction-receipt').dataset.compactDraftReceipt==='true');
  assert.equal(await page.locator('#correction-receipt > details').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#correction-receipt .save-outcome').isVisible(),false,'Do not repeat a successful receipt headline');
  assert.equal(await page.locator('#correction-receipt').evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#output'))&Node.DOCUMENT_POSITION_PRECEDING)),true,'Verified future-use receipt follows the draft in reading order');
  await page.locator('#correction-receipt > details > summary').click();
  assert.match(await page.locator('#correction-receipt').innerText(),/GitHub sync is separate/,'Expanded receipt keeps local-versus-GitHub scope explicit');
  await page.locator('#correction-receipt > details > summary').click();
  await page.evaluate(()=>{
    const status=document.querySelector('#ticket-live-status');
    status.textContent='Synthetic customer-message refresh unavailable.';status.hidden=false;status.dataset.refreshState='unavailable';
  });
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').parentNode===draftReader);
  assert.equal(await page.locator('#ticket-live-status').isVisible(),true,'Refresh failures cannot disappear inside settled activity');
  await page.evaluate(()=>document.querySelector('#ticket-live-status').dataset.refreshState='current');
  await page.waitForFunction(()=>document.querySelector('#ticket-live-status').parentNode.id==='ticket-draft-context-body');
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await settleViewport();await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await select('Customer reply');
    assert.equal(await page.locator('#output [role="tabpanel"]:visible').count(),1);
    const card=await page.locator('#draft-panel-customer-reply').boundingBox(),out=await page.locator('#output').boundingBox();
    assert(Math.abs(card.width-out.width)<2,'Active draft uses the full output width');
    await setScroll(500);const replyPosition=await scroll();
    assert(await visible('#draft-tab-internal-note'),'Tabs remain reachable in a long draft');
    const pinned = await page.locator('.draft-pair-nav').evaluate(nav => {
      const reader = document.querySelector('.conversation-body'), edge = reader.getBoundingClientRect();
      const bounds = nav.getBoundingClientRect();
      return {overlap:bounds.bottom-edge.top,insideReader:reader.contains(nav),
        stationary:getComputedStyle(nav).position!=='sticky'};
    });
    assert(!pinned.insideReader && pinned.stationary && pinned.overlap<=1,
      `${theme} ${width}: draft navigation has its own row above, never over, the scrolling reader: ${JSON.stringify(pinned)}`);
    if(process.env.DRAFT_TABS_SCREENSHOT && width===1463){
      await page.screenshot({path:process.env.DRAFT_TABS_SCREENSHOT.replace('.png',`-scrolled-${theme}.png`)});
    }
    await select('Internal note');await setScroll(900);const notePosition=await scroll();
    await select('Customer reply');assert(Math.abs(await scroll()-replyPosition)<3,'Reply reading position restored');
    await select('Internal note');assert(Math.abs(await scroll()-notePosition)<3,'Note has independent reading position');
    const contrast=await page.locator('.draft-tabs [role="tab"][aria-selected="true"]').evaluate(el=>{
      const s=getComputedStyle(el),lum=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
      const values=[lum(s.color),lum(s.backgroundColor)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);
    });
    assert(contrast>=4.5,`${theme}: active tab text contrast ${contrast}`);
    assert(await visible('[data-submit-prepare]'),'Pass-one review remains reachable');assert(await visible('#query'));
    await page.locator('#composer-guide-open').scrollIntoViewIfNeeded();
    assert(await visible('#composer-guide-open'),`${width}×${height}: composer help remains reachable without clipping`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await setScroll(0);
    const draftTop=await page.evaluate(()=>({
      reader:document.querySelector('.conversation-body').getBoundingClientRect().top,
      draft:document.querySelector('.draft-pair-nav').getBoundingClientRect().top,
      context:document.querySelector('#ticket-draft-context').getBoundingClientRect().top,
      receipt:document.querySelector('#correction-receipt').getBoundingClientRect().top,
      card:document.querySelector('#draft-panel-internal-note').getBoundingClientRect().top,
    }));
    assert(draftTop.draft<draftTop.reader,'Draft navigation precedes, rather than overlays, the reading area');
    assert(draftTop.card<draftTop.receipt&&draftTop.receipt<draftTop.context,'Secondary receipt and customer context follow the actual draft');
    if(process.env.DRAFT_TABS_SCREENSHOT&&(width===1463||width===390)){
      await setScroll(0);await page.screenshot({path:process.env.DRAFT_TABS_SCREENSHOT.replace('.png',`-${theme}-${width}.png`)});
    }
  }
  // Recording-shaped case: short drafts followed by an expanded, long Details
  // card, on two different tickets. Exercise actual wheel events as well as
  // the full scroll range, including the output's former sticky boundary.
  for(const id of ids){
    expandedChain=id===ids[1];
    sources.set(id,pair('Fictional short reply for '+id+'.','Fictional short note for '+id+'.'));
    await open(id);await page.evaluate(id=>refreshTickets(id,true),id);
    await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
    for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[740,830],[640,500],[390,640]]){
      await page.setViewportSize({width,height});await settleViewport();await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await select('Customer reply');
      if(!await page.locator('#ticket-draft-context').evaluate(el=>el.open))await page.locator('#ticket-draft-context > summary').click();
      // The reply rail shows the whole conversation; only the narrower in-place
      // chain folds earlier messages behind a summary.
      if(expandedChain&&await page.locator('.ticket-chat-earlier').count()&&!await page.locator('.ticket-chat-earlier').evaluate(el=>el.open))await page.locator('.ticket-chat-earlier > summary').click();
      await page.locator('#query').fill('Unsent fictional follow-up for '+id);
      const box=()=>page.locator('.draft-pair-nav').evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
      const fixed=await box();
      if(await page.locator('.ticket-chat-earlier').count())assert(await page.locator('.conversation-body').evaluate(el=>el.scrollHeight>el.clientHeight),'Expanded short-draft context really scrolls');
      for(const fraction of [0,.4,1,.4,0]){
        await page.locator('.conversation-body').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,fraction);
        assert.deepEqual(await box(),fixed,`${id} ${theme} ${width}: neither Details nor the end of a short draft moves the tabs`);
        assert(await visible('#draft-tab-customer-reply'));assert(await visible('#draft-tab-internal-note'));
        assert.equal(await page.locator('.draft-pair-nav').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.conversation-body').getBoundingClientRect().top),true,'No tab/reader overlap at any scroll position');
        assert.equal(await page.locator('#query').inputValue(),'Unsent fictional follow-up for '+id);
        const refresh=await page.evaluate(async()=>{
          const reader=document.querySelector('.conversation-body'),message=document.querySelector('.ticket-incoming-context');
          const before=reader.scrollTop;
          TicketReview.instance.refreshActions();
          const stayedOpen=message.open;
          // The sidebar's ordinary geometry read must not commit a transient
          // message collapse and clamp the main reader's available scroll range.
          renderRequestActivity(true);
          await new Promise(resolve=>requestAnimationFrame(resolve));
          return {before,after:reader.scrollTop,stayedOpen};
        });
        assert(refresh.stayedOpen,`${id} ${theme} ${width}: refreshing actions must never close grouped customer content`);
        assert.equal(refresh.after,refresh.before,`An unchanged refresh must not jump at ${fraction} of the reader`);
        await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
        assert.equal(await scroll(),refresh.before,'An unchanged network poll preserves the same reader position');
        if(expandedChain&&await page.locator('.ticket-chat-earlier').count())assert.equal(await page.locator('.ticket-chat-earlier').evaluate(el=>el.open),true,'Earlier public messages stay expanded while reading');
        if(process.env.DRAFT_TABS_SCREENSHOT && id===ids[1] && width===740 && fraction===1){
          await page.screenshot({path:process.env.DRAFT_TABS_SCREENSHOT.replace('.png',`-details-scrolled-${theme}.png`)});
        }
      }
      const reader=await page.locator('.conversation-body').boundingBox();
      await page.mouse.move(reader.x+reader.width-10,reader.y+reader.height/2);
      await page.mouse.wheel(0,240);await page.waitForFunction(()=>document.querySelector('.conversation-body').scrollTop>0);
      const down=await scroll();assert.deepEqual(await box(),fixed,'Wheel down cannot float tabs over correction/details');
      await page.mouse.wheel(0,-240);await page.waitForFunction(down=>document.querySelector('.conversation-body').scrollTop<down,down);
      assert.deepEqual(await box(),fixed,'Wheel up cannot float tabs over draft text');
      if(process.env.DRAFT_TABS_SCREENSHOT && id===ids[1] && width===740){
        await page.screenshot({path:process.env.DRAFT_TABS_SCREENSHOT.replace('.png',`-details-${theme}.png`)});
      }
    }
    sources.set(id,original);
  }
  expandedChain=false;
  await open(ids[0]);await page.evaluate(id=>refreshTickets(id,true),ids[0]);
  connectionVisible=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.locator('#native-connection-notice').waitFor({state:'visible'});
  assert.equal(await page.locator('#native-connection-notice details').evaluate(el=>el.open),false);
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await settleViewport();await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await select('Customer reply');await setScroll(0);
    await page.locator('.workspace').evaluate(el=>el.scrollTop=0);
    const readingSpace=await page.evaluate(()=>{
      const body=document.querySelector('.conversation-body'),notice=document.querySelector('#native-connection-notice');
      const box=body.getBoundingClientRect(),text=document.querySelector('#draft-panel-customer-reply > pre').getBoundingClientRect();
      return {height:body.clientHeight,notice:notice.getBoundingClientRect().height,
        visibleText:Math.max(0,Math.min(text.bottom,box.bottom,innerHeight)-Math.max(text.top,box.top))};
    });
    assert(readingSpace.height>=318,`${width}×${height}: a real reading area survives the warning: ${JSON.stringify(readingSpace)}`);
    assert(readingSpace.notice<90,`${width}×${height}: connection warning is compact`);
    // The current OpsHub context card precedes the draft. On a short screen,
    // use the existing reading scroll without hiding the warning or context.
    await page.locator('#draft-panel-customer-reply > pre').scrollIntoViewIfNeeded();
    const readableText=await page.locator('#draft-panel-customer-reply > pre').evaluate(el=>{
      const r=el.getBoundingClientRect(),body=document.querySelector('.conversation-body').getBoundingClientRect();
      return Math.max(0,Math.min(r.bottom,body.bottom,innerHeight)-Math.max(r.top,body.top));
    });
    assert(readableText>=60,`${width}×${height}: reply text, not only its heading, is visible: ${JSON.stringify(readingSpace)}`);
    await page.locator('.composer-area').scrollIntoViewIfNeeded();
    assert(await visible('#query'),'In a short window the frame scrolls to the composer instead of clipping it');
    assert(await visible('[data-submit-prepare]'),'Review stays together with the composer');
    assert(await visible('#composer-guide-open'),'Composer help stays reachable with a warning');
    assert(await visible('[data-submit-review-hint]'),'The actual missing-field blocker remains visible');
    assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Disposition Point of Contact/);
    assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Layout changes never bypass required fields');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.DRAFT_TABS_SCREENSHOT&&(width===1463||width===390)){
      await page.locator('.workspace').evaluate(el=>el.scrollTop=0);
      await page.screenshot({path:process.env.DRAFT_TABS_SCREENSHOT.replace('.png',`-warning-${theme}-${width}.png`)});
    }
  }
  await page.setViewportSize({width:1463,height:697});await setScroll(0);
  await page.locator('#native-connection-notice summary').click();
  assert.equal(await page.locator('#native-connection-message').isVisible(),true,'Full original failure details remain accessible');
  await page.locator('#query').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{const el=document.querySelector('#query'),r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=-1&&r.bottom<=innerHeight+1&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));},{},{timeout:3000});
  assert(await visible('#query'),'Opening warning details keeps the composer reachable');
  await page.locator('#native-connection-notice summary').click();
  connectionVisible=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.locator('#native-connection-notice').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'Internal note',exact:true}).focus();await page.keyboard.press('Home');
  assert.equal(await page.locator('#draft-tab-customer-reply').getAttribute('aria-selected'),'true');
  await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#draft-tab-internal-note').getAttribute('aria-selected'),'true');
  await page.getByLabel('More actions for internal note',{exact:true}).click();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Edit internal note',{exact:true}).fill('Unfinished fictional note edit.');
  await select('Customer reply');await select('Internal note');
  assert.equal(await page.getByLabel('Edit internal note',{exact:true}).inputValue(),'Unfinished fictional note edit.');
  await page.getByRole('button',{name:'Copy internal note',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Unfinished fictional note edit.');
  assert.match(await page.evaluate(()=>currentOutput()),/Unfinished fictional note edit/);
  assert.doesNotMatch(await page.evaluate(()=>currentOutput(true)),/Unfinished fictional note edit/,'Unfinished edits never become completed source-save evidence');
  await page.locator('#query').fill('Unsent request for ticket A');await open(ids[1]);
  assert.equal(await page.locator('#draft-tab-customer-reply').getAttribute('aria-selected'),'true','A different ticket with identical source text has independent state');
  assert.doesNotMatch(await page.evaluate(()=>currentOutput()),/Unfinished fictional/);
  await page.locator('#query').fill('Unsent request for ticket B');await open(ids[0]);
  assert.equal(await page.locator('#draft-tab-internal-note').getAttribute('aria-selected'),'true');
  assert.equal(await page.getByLabel('Edit internal note',{exact:true}).inputValue(),'Unfinished fictional note edit.');
  assert.equal(await page.locator('#query').inputValue(),'Unsent request for ticket A');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#draft-panel-internal-note [data-draft-persistence]')?.textContent.includes('Draft save not confirmed'));
  assert.match(await page.evaluate(()=>currentOutput()),/Unfinished fictional note edit/,'An unavailable save preserves the visible edit');
  assert.doesNotMatch(await page.evaluate(()=>currentOutput(true)),/Unfinished fictional note edit/,'Done without a verified receipt is not a completed saved draft');
  await open(ids[1]);await open(ids[0]);
  assert.match(await page.locator('#draft-panel-internal-note > pre').textContent(),/Unfinished fictional note edit/,'Unconfirmed local edits survive same-source navigation');
  assert.doesNotMatch(await page.evaluate(()=>currentOutput(true)),/Unfinished fictional note edit/,'Navigation never promotes a failed save into verified draft evidence');
  assert.equal(await page.locator('#draft-panel-internal-note [data-draft-persistence]').isVisible(),true,'The unconfirmed-save warning survives navigation');
  sources.set(ids[0],pair('New fictional source reply.','New fictional source note.'));
  await page.evaluate(id=>refreshTickets(id,true),ids[0]);
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),'New fictional source reply.','A changed source is not overwritten by stale cached edits');
  assert.equal(await page.locator('#draft-tab-customer-reply').getAttribute('aria-selected'),'true');
  sources.set(ids[0],pair('[No reply recommended. Close the ticket.]','Fictional internal note only.'));
  await page.evaluate(id=>refreshTickets(id,true),ids[0]);
  assert.equal(await page.locator('#draft-tab-internal-note').getAttribute('aria-selected'),'true','No-reply placeholders default to the note');
  assert.equal(await page.locator('.draft-no-reply-notice').isVisible(),true);
  for(const placeholder of ['[Reply held pending specialist guidance. Keep current status.]',
    '[Unfamiliar operator-only guidance. Await internal review.]']){
    sources.set(ids[0],pair(placeholder,'Fictional private note with the handoff details.'));
    await page.evaluate(id=>refreshTickets(id,true),ids[0]);
    assert.equal(await page.locator('#draft-tab-internal-note').getAttribute('aria-selected'),'true','Held/operator-only drafts open on the internal note');
    assert.equal(await page.locator('.draft-no-reply-notice').isVisible(),true);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),'Fictional private note with the handoff details.');
  }
  await select('Customer reply');assert.equal(await page.getByRole('button',{name:'Copy customer reply',exact:true}).isVisible(),true);
  // Grouped message content is directly readable; new inbound work stays prominent.
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  if(!await page.locator('#ticket-draft-context').evaluate(el=>el.open))await page.locator('#ticket-draft-context > summary').click();
  await open(ids[1]);await open(ids[0]);
  assert.equal(await page.locator('.ticket-incoming-context').evaluate(el=>el.open),true,'Grouped messages remain directly readable after navigation');
  messageId=21;await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  assert.equal(await page.locator('.ticket-incoming-context').evaluate(el=>el.open),false,'New incoming message retains the compact preview with explicit expansion');
  assert.match(await page.locator('[data-incoming-help]').textContent(),/No draft for this message|New customer reply/);
  assert.equal(await page.locator('#ticket-draft-context').isVisible(),false,'New unmatched messages leave the settled-context disclosure');
  assert.equal(await page.locator('#ticket-incoming').isVisible(),true,'New customer messages remain front and center');
  await page.evaluate(()=>renderCorrectionSave({status:'blocked',message:'Synthetic source verification blocker.'}));
  assert.equal(await page.locator('#correction-receipt').evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#output'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'A source-save failure returns above the draft');
  assert.match(await page.locator('#correction-receipt').textContent(),/Synthetic source verification blocker/,'Technical blocker remains available on expansion');
  assert(calls.filter(c=>c.path==='/api/zendesk-submit').every(c=>['options','receipts'].includes(c.payload.action)));
  assert.equal(calls.some(c=>c.path==='/api/run'||/correction/.test(c.path)),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: separate non-overlapping draft-navigation row; long drafts and short-draft/expanded-Details scroll boundaries, real wheel up/down across two tickets, both themes/four sizes; keyboard/copy/edit/serialization, per-tab position, ticket isolation, unfinished/unconfirmed edits, no-reply defaults, stale/new-message context, readable warning and reachable guarded controls; no customer/source-save actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
