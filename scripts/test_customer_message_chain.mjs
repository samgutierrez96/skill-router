// Synthetic, isolated message-chain UI checks. No customer systems or working browser.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const files = new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css','history-view.js',
  'conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
  'ticket-note-submit.js','automatic-corrections.js']);
const requests = [];
let opshubResponse=null,holdOpshub=false;
const heldOpshub=[];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : {}; requests.push({path,payload});
    let data = {status:'finished',runs:[],ticket_history:[],tickets:[],actions:[],preferences:{},
      notes_chat:{ready:true,id:'synthetic'}};
    if (payload.action==='opshub-thread') {
      data=structuredClone(opshubResponse);
      if(holdOpshub)await new Promise(resolve=>heldOpshub.push(resolve));
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  // This suite covers the in-place chain, which is the narrow-window surface.
  // Above 1200px the same chain is placed in the reply rail, covered by
  // scripts/test_reply_thread_rail.mjs.
  const page = await browser.newPage({viewport:{width:1100,height:1100}});
  const errors = []; page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketReview?.instance);
  const comment = (id,author_id,body,extra={}) => ({id,author_id,body,public:true,
    created_at:`2026-11-17T20:${String(id).padStart(2,'0')}:00Z`,...extra});
  const messages = [comment(1,42,'Hello, can you help with my appointment?'),
    comment(2,43,'Of course. Which day works for you?'),comment(3,42,'Would Thursday work?'),
    comment(4,43,'I will check Thursday with your advisor.'),
    comment(5,43,'PRIVATE SYNTHETIC NOTE',{public:false}),
    comment(6,42,'Thank you. Please let me know when you hear back. <script>inert</script>')];
  const ticket = {ticket_id:'5123456',requester_id:42,requester_name:'Alex Example',status:'open',
    incoming_id:6,latest_customer_message:messages.at(-1),comments:messages,omitted_comments:4,checked_at:100};
  const show = async (value, expand = true) => {
    await page.evaluate(ticket=>{
      activeTicket=ticket.ticket_id;workflowMode.value='zendesk';
      TicketReview.instance.showIdentity(ticket);
    },value);
    // Conversation-content checks deliberately open the new compact disclosure.
    const details = page.locator('.ticket-incoming-context');
    if (expand && !await details.evaluate(el=>el.open)) await details.locator(':scope > summary').click();
  };
  await show(ticket,false);
  const context=page.locator('.ticket-incoming-context'), chain=page.getByRole('region',{name:'Customer conversation'});
  assert.equal(await context.evaluate(el=>el.open),false,'Full conversation starts collapsed behind its visible excerpt');
  await context.locator(':scope > summary').click();
  assert.equal(await context.evaluate(el=>el.open),true,'The original conversation remains available on demand');
  const recent=chain.locator(':scope > .ticket-chat-list > li');
  assert.deepEqual(await recent.evaluateAll(nodes=>nodes.map(el=>el.dataset.messageId)),['3','4','6']);
  assert.equal(await chain.locator('.ticket-chat-customer').last().isVisible(),true);
  assert.equal(await chain.locator('.ticket-chat-reply').last().isVisible(),true);
  assert.doesNotMatch(await chain.textContent(),/PRIVATE SYNTHETIC NOTE|\bYou\b|Delivered|Read receipt/);
  assert.equal(await chain.locator('script').count(),0);
  assert.match(await chain.textContent(),/Some earlier history is not included/);
  assert.match(await chain.textContent(),/Other channels are not included/);
  assert.equal(await chain.locator('.ticket-chat-earlier').evaluate(el=>el.open),false);
  await chain.getByText('Earlier messages (2)',{exact:true}).click();
  assert.equal(await chain.getByText('Hello, can you help with my appointment?',{exact:true}).isVisible(),true);
  // Identical reads preserve the DOM/focus; changed older messages refresh even
  // when latest_customer_message and incoming_id have not changed.
  await page.locator('[data-incoming-draft]').focus();
  await chain.evaluate(el=>el.dataset.unchanged='yes'); await show({...ticket,checked_at:101});
  assert.equal(await chain.getAttribute('data-unchanged'),'yes');
  assert.equal(await page.locator('[data-incoming-draft]').evaluate(el=>el===document.activeElement),true);
  ticket.comments[1]={...messages[1],body:'Updated earlier public reply.'}; ticket.checked_at=102;
  await show(ticket);
  assert.equal(await chain.locator('.ticket-chat-earlier').evaluate(el=>el.open),true);
  assert.match(await chain.textContent(),/Updated earlier public reply/);
  // Keep the action compact with only the three recent messages for visual QA.
  await chain.getByText('Earlier messages (2)',{exact:true}).click();
  for (const width of [1100,900,780,390]) {
    await page.setViewportSize({width,height:800});
    for (const theme of ['light','dark']) {
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await chain.evaluate(el=>el.scrollWidth>el.clientWidth),false);
      const boxes=await recent.evaluateAll(nodes=>nodes.map(el=>{const b=el.getBoundingClientRect();return {x:b.x,right:b.right};}));
      assert.ok(boxes[1].right>boxes[0].right,'Public replies align right; customer messages align left');
      const buttonHeight=(await page.locator('[data-incoming-draft]').boundingBox()).height;
      assert.ok(buttonHeight>=44 && buttonHeight<=48,'Compact draft action retains a comfortable click target');
      const typography=await recent.locator('.ticket-chat-text').first().evaluate(el=>{
        const css=getComputedStyle(el);return {size:parseFloat(css.fontSize),line:parseFloat(css.lineHeight)};
      });
      assert.ok(typography.size>=13 && typography.size<=14,'Message text stays readable without looking oversized');
      assert.ok(typography.line/typography.size>=1.5 && typography.line/typography.size<=1.55);
      assert.ok((await chain.boundingBox()).height<360,'Three short recent messages stay compact');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No page overflow');
      if(process.env.MESSAGE_CHAIN_SCREENSHOT_DIR)await page.locator('#ticket-incoming').screenshot({path:`${process.env.MESSAGE_CHAIN_SCREENSHOT_DIR}/message-chain-${width}-${theme}.png`});
    }
  }
  const before=requests.length;
  await chain.getByText('Earlier messages (2)',{exact:true}).click();
  assert.equal(requests.length,before,'Expanding history performs no lookup, generation or mutation');
  // Latest customer message can be older than the bounded recent comments.
  const sent=comment(8,43,'A public follow-up sent after the customer message.');
  await show({...ticket,comments:[sent,sent,{...sent,id:9,public:'true',body:'UNVERIFIED PUBLIC'}],checked_at:103});
  assert.deepEqual(await chain.locator('.ticket-chat-message').evaluateAll(nodes=>nodes.map(el=>el.dataset.messageId)),['6','8']);
  assert.doesNotMatch(await chain.textContent(),/UNVERIFIED PUBLIC/);
  // New ticket clears all earlier-ticket context; long/untrusted/empty messages
  // remain readable without pretending truncated history is complete.
  const latest=comment(10,42,'x'.repeat(8000),{truncated:true,created_at:'invalid'});
  await show({...ticket,ticket_id:'5123457',incoming_id:10,latest_customer_message:latest,comments:[latest],checked_at:104},false);
  assert.equal(await context.evaluate(el=>el.open),false,'Another ticket starts with compact context');
  await context.locator(':scope > summary').click();
  assert.doesNotMatch(await chain.textContent(),/appointment|Updated earlier|public follow-up/);
  assert.equal(await chain.locator('time').count(),0);
  assert.equal(await chain.evaluate(el=>el.scrollWidth>el.clientWidth),false);
  assert.match(await chain.textContent(),/Message shortened/);
  await show({...ticket,ticket_id:'5123457',incoming_id:11,latest_customer_message:comment(11,42,''),comments:undefined,checked_at:105},false);
  await context.locator(':scope > summary').click();
  assert.match(await chain.textContent(),/No message text|Earlier messages unavailable/);
  // Assignment authority remains unchanged; viewing history cannot enable drafts.
  await show({...ticket,ticket_id:'5123457',ownership:'elsewhere',checked_at:106});
  assert.equal(await page.locator('[data-incoming-draft]').isVisible(),false);
  assert.match(await page.locator('#ticket-incoming').textContent(),/Viewing only/);
  // OpsHub automatically joins verified identity, with no connection button.
  assert.equal(requests.filter(({payload})=>payload.action==='opshub-thread').length,0);
  ticket.requester_email='alex@example.invalid';ticket.requester_phone='+12025550142';
  opshubResponse={status:'finished',connection_status:'connected',ticket_id:ticket.ticket_id,requester_id:42,
    checked_at:Date.now()/1000,
    requester_email:ticket.requester_email,requester_phone:ticket.requester_phone,
    customer_id:'00000000-0000-4000-8000-000000000042',
    message:'Synthetic OpsHub texts connected. Read-only.',messages:[
      {id:'sms-5',source:'opshub',direction:'inbound',body:'Synthetic earlier OpsHub text.',created_at:'2026-11-17T20:05:00Z',sender_name:'Alex Example',delivery_status:'received'},
      {id:'sms-7',source:'opshub',direction:'outbound',body:'Synthetic sent OpsHub text. <script>inert</script>',created_at:'2026-11-17T20:07:00Z',sender_name:'Taylor Example',delivery_status:'sent'}]};
  await page.locator('#query').fill('Synthetic unsent operator follow-up.');
  await page.evaluate(()=>{window.chainClock=0;const now=Date.now;Date.now=()=>now()+window.chainClock;});
  let stamp=200;
  const pollOpshub=async()=>{
    await page.evaluate(()=>window.chainClock+=61000);await show({...ticket,checked_at:++stamp});
    await page.waitForFunction(()=>!document.querySelector('.ticket-chat-connection').textContent.includes('Reading OpsHub'));
  };
  await show({...ticket,checked_at:stamp});
  await page.waitForFunction(()=>document.querySelector('[data-message-source="opshub"]'));
  assert.equal(await chain.getByRole('button',{name:/Connect OpsHub|Refresh OpsHub/}).count(),0);
  assert.deepEqual(await recent.evaluateAll(nodes=>nodes.map(el=>[el.dataset.messageSource,el.dataset.messageId])),
    [['opshub','sms-5'],['zendesk','6'],['opshub','sms-7']]);
  assert.equal(await chain.getByText('Taylor Example',{exact:true}).isVisible(),true);
  assert.equal(await chain.getByText('Replying to this Zendesk message',{exact:true}).isVisible(),true,'Context never changes which message the draft answers');
  assert.equal(await chain.locator('script').count(),0);
  assert.match(await chain.locator('.ticket-chat-connection').textContent(),/OpsHub checked/);
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent operator follow-up.');
  assert.equal(await page.locator('[data-incoming-draft]').isEnabled(),true);
  assert.deepEqual(requests.filter(({payload})=>payload.action==='opshub-thread').map(({payload})=>payload),
    [{action:'opshub-thread',ticket_id:ticket.ticket_id}],'The browser cannot supply arbitrary customer IDs or contact searches');
  await show({...ticket,checked_at:++stamp});
  assert.equal(requests.filter(({payload})=>payload.action==='opshub-thread').length,1,'Unchanged polls reuse the verified history for a minute');
  for(const width of [1100,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1100});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await chain.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    if(process.env.MESSAGE_CHAIN_SCREENSHOT_DIR)await page.locator('#ticket-incoming').screenshot({path:`${process.env.MESSAGE_CHAIN_SCREENSHOT_DIR}/opshub-chain-${width}-${theme}.png`});
  }
  // Matching mirror copies are grouped only for display; Zendesk remains the
  // reply target and both original, namespaced IDs remain on the one bubble.
  const unchangedTicket=JSON.stringify(ticket);
  opshubResponse.messages=[{...opshubResponse.messages[0],id:'6',body:ticket.latest_customer_message.body,created_at:ticket.latest_customer_message.created_at}];
  await pollOpshub();
  const target=chain.locator('.ticket-chat-message[data-message-id="6"]');
  assert.equal(await target.count(),1,'The same incoming message appears once, not once per system');
  assert.equal(await target.locator('.ticket-chat-source').textContent(),'Zendesk · OpsHub SMS');
  assert.equal(await target.locator('.ticket-chat-latest').textContent(),'Replying to this Zendesk message');
  assert.deepEqual(JSON.parse(await target.getAttribute('data-message-records')).map(({source,id})=>({source,id})),
    [{source:'zendesk',id:6},{source:'opshub',id:'6'}]);
  assert.equal(JSON.stringify(ticket),unchangedTicket,'Display grouping never changes the original ticket or draft evidence');
  assert.doesNotMatch(await chain.textContent(),/Mirrored messages may appear/);
  const countCopies=()=>chain.locator('.ticket-chat-text').evaluateAll((nodes,body)=>nodes.filter(node=>node.textContent===body).length,ticket.latest_customer_message.body);
  assert.equal(await countCopies(),1);
  for(const width of [1100,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:1100});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await chain.evaluate(el=>el.scrollWidth>el.clientWidth),false,'Combined source labels wrap without horizontal overflow');
    assert.equal(await target.locator('.ticket-chat-source').isVisible(),true);
    if(process.env.MESSAGE_CHAIN_SCREENSHOT_DIR)await target.screenshot({path:`${process.env.MESSAGE_CHAIN_SCREENSHOT_DIR}/mirror-bubble-${width}-${theme}.png`});
  }
  opshubResponse.messages=[{...opshubResponse.messages[0],id:'mirror-with-line-endings',body:'\r\n '+ticket.latest_customer_message.body+'\r\n',created_at:'2026-11-17T20:06:35Z'}];
  await pollOpshub();
  assert.equal(await target.count(),1,'Transport line endings and surrounding whitespace do not duplicate a mirror');
  assert.equal(await target.locator('.ticket-chat-source').textContent(),'Zendesk · OpsHub SMS');
  // Complete, same-side outgoing copies are grouped as well.
  opshubResponse.messages=[{...opshubResponse.messages[0],id:'outbound-mirror',direction:'outbound',delivery_status:'sent',body:ticket.comments[3].body,created_at:ticket.comments[3].created_at}];
  await pollOpshub();
  assert.equal(await chain.locator('[data-message-id="4"] .ticket-chat-source').textContent(),'Zendesk · OpsHub SMS');
  // Do not hide actual repeats, incomplete text, direction differences, changed
  // content, missing timestamps or messages outside the short mirror window.
  const mirror={...opshubResponse.messages[0],id:'mirror-6',direction:'inbound',delivery_status:'received',body:ticket.latest_customer_message.body,created_at:ticket.latest_customer_message.created_at};
  for(const messages of [
    [mirror,{...mirror,id:'separate-repeat',created_at:'2026-11-17T20:06:10Z'}],
    [{...mirror,direction:'outbound',delivery_status:'sent'}],
    [{...mirror,created_at:'2026-11-17T20:08:00Z'}],
    [{...mirror,truncated:true}],
    [{...mirror,body:mirror.body.toLowerCase()}],
  ]){
    opshubResponse.messages=messages;await pollOpshub();
    assert.equal(await chain.locator('[data-message-records]').count(),0,'Ambiguous or different records stay separate');
    assert.equal(await chain.locator('[data-message-source="opshub"]').count(),messages.length);
  }
  opshubResponse.messages=[mirror];
  const repeat=comment(7,42,mirror.body,{created_at:'2026-11-17T20:06:20Z'});
  await page.evaluate(()=>window.chainClock+=61000);
  await show({...ticket,comments:[...ticket.comments,repeat],latest_customer_message:repeat,incoming_id:7,checked_at:++stamp});
  await page.waitForFunction(()=>!document.querySelector('.ticket-chat-connection').textContent.includes('Reading OpsHub'));
  assert.equal(await countCopies(),3,'Two genuine Zendesk repeats and one possible mirror cannot be paired unambiguously');
  assert.equal(await chain.locator('[data-message-records]').count(),0);
  await page.evaluate(()=>window.chainClock+=61000);
  await show({...ticket,latest_customer_message:{...ticket.latest_customer_message,created_at:'invalid'},comments:[],checked_at:++stamp});
  await page.waitForFunction(()=>!document.querySelector('.ticket-chat-connection').textContent.includes('Reading OpsHub'));
  assert.equal(await countCopies(),2,'Unknown timing cannot collapse a record');
  assert.equal(await chain.locator('[data-message-records]').count(),0);
  // Invalid returned identity removes prior SMS context, not the Zendesk message.
  opshubResponse.requester_id=99;
  await pollOpshub();
  await page.waitForFunction(()=>document.querySelector('.ticket-chat-connection').textContent.includes('did not match'));
  assert.equal(await chain.locator('[data-message-source="opshub"]').count(),0);
  assert.match(await chain.textContent(),/Thank you/);
  const failedReads=requests.filter(({payload})=>payload.action==='opshub-thread').length;
  await pollOpshub();
  assert.equal(requests.filter(({payload})=>payload.action==='opshub-thread').length,failedReads,'Failed or unresolved identity is not automatically retried');
  opshubResponse.requester_id=42;holdOpshub=true;
  await chain.getByRole('button',{name:'Retry OpsHub history',exact:true}).click();
  assert.equal(await chain.getByRole('button').count(),0,'Loading never offers a second connection action');
  await page.waitForFunction(()=>document.querySelector('.ticket-chat-connection').textContent.includes('Reading OpsHub'));
  for(let i=0;i<50&&!heldOpshub.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(heldOpshub.length,1);
  holdOpshub=false;
  opshubResponse={...opshubResponse,ticket_id:'5123457',connection_status:'ambiguous',message:'Multiple OpsHub customers match this requester.',messages:[]};
  await show({...ticket,ticket_id:'5123457',checked_at:++stamp});
  heldOpshub.shift()();
  await page.waitForTimeout(30);
  assert.equal(await chain.locator('[data-message-source="opshub"]').count(),0,'Late reads never populate another ticket');
  // An ambiguous match is a visible blocker, not a selected customer or an action.
  await page.waitForFunction(()=>document.querySelector('.ticket-chat-connection').textContent.includes('Multiple OpsHub customers'));
  assert.equal(await chain.locator('[data-message-source="opshub"]').count(),0);
  // Changing a requester's contacts cannot inherit previously loaded history.
  await show({...ticket,ticket_id:'5123457',requester_email:'another@example.invalid',checked_at:++stamp});
  assert.doesNotMatch(await chain.textContent(),/Multiple OpsHub customers|Synthetic earlier OpsHub|Synthetic sent OpsHub/);
  assert.ok(requests.every(({path,payload})=>path!=='/api/run' && (!/submit|post|send/.test(path)
    || ['receipts','note_receipts','options'].includes(payload.action))));
  assert.deepEqual(errors,[]);
  console.log('PASS: automatic Zendesk/OpsHub chain; unique same-text/same-side/near-time mirror copies shown once with both original source IDs and exact reply target; genuine repeats, ambiguous/different/truncated/untimed records stay separate; read reuse, failure retry, private/draft exclusion and stale ticket/contact isolation.');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
