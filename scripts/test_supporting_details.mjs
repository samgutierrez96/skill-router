// Presentation-only fixture: fresh headless browser, synthetic records, no live services.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const ids=['5123456','5123457'];
const source='```\nFictional customer reply.\n```\n\n```\nFictional internal note.\n```\n\nOptional generated operator background.';
const chat=id=>({ticket_id:id,has_session:true,instruction_mode:'project-native-v1',running:false,updated:1,
  turns:[{role:'assistant',status:'finished',text:source,incoming_id:10}]});
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js',
  'conversation-view.js','thread-rail.js','automatic-corrections.js','ticket-review.js','ticket-review.css',
  'ticket-submit.js','ticket-submit.css','ticket-note-submit.js','ticket-inbox-sync.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:ids.map(chat)});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:ids.map(ticket_id=>({ticket_id})),...(payload.ticket_id?{ticket_chat:chat(payload.ticket_id)}:{})});
    else if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',available:true}));
    else if(path==='/api/zendesk-review'&&payload.action==='discover')Object.assign(data,{tickets:[],saved_tickets:ids.map(ticket_id=>({ticket_id,status:'open',available:true})),has_more:false});
    else if(path==='/api/zendesk-review'&&payload.action==='activity')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,available:true,reply_received:false}));
    else if(path==='/api/zendesk-review'&&payload.action==='read')data.ticket={ticket_id:payload.ticket_id,status:'open',requester_id:42,requester_name:'Alex Example',incoming_id:10,
      latest_customer_message:{id:10,author_id:42,public:true,body:`Fictional customer message for ${payload.ticket_id}. <script>inert</script>`,created_at:'2026-11-17T15:00:00Z'},comments:[]};
    else if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},
      context:{subject:'Fictional question',ticket_status:'open',email:{allowed:true},schema:{form_name:'Synthetic',fields:[],conditions:[],statuses:[]}}});
    else if(path==='/api/run'||/correction|zendesk-notes/.test(path)||/save|send|post|submit|prepare|stop/.test(payload.action||''))errors.push(`Unexpected mutation: ${path}`);
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  const open=async id=>{
    await page.evaluate(id=>openTicket(id),id);
    await page.waitForFunction(id=>renderedTicket===id&&!ticketsLoading,id);
    await page.locator('#ticket-draft-context').waitFor({state:'visible'});
  };
  await open(ids[0]);
  await page.evaluate(()=>TicketReview.instance.refreshCurrent(true));
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});
    await page.evaluate(theme=>{
      document.documentElement.dataset.theme=theme;
      submittedText.textContent='Fictional latest request.\nPreserve this second line exactly.';
      submittedRequest.hidden=false;
      document.querySelector('#ticket-draft-context').open=false;
    },theme);
    await page.locator('#query').fill('Unsent fictional follow-up.');
    await page.waitForFunction(()=>submittedRequest.parentNode.id==='ticket-request-context-body');
    assert.equal(await page.locator('#output .operator-context').count(),0);
    assert.equal(await page.locator('#output').textContent().then(text=>text.includes('Optional generated operator background')),false);
    assert.equal(await page.locator('#submitted-request > summary').isVisible(),false,'No scattered Latest request dropdown');
    await page.locator('#ticket-draft-context > summary').click();
    await page.getByRole('tab',{name:'Customer message',exact:true}).click();
    assert.equal(await page.locator('#ticket-draft-context .ticket-incoming-message, #ticket-draft-context .ticket-chat').isVisible(),true,'One panel selection reveals the actual message');
    assert.equal(await page.locator('.ticket-incoming-summary').isVisible(),false,'No nested message disclosure');
    assert.equal(await page.locator('#ticket-incoming script').count(),0,'Customer text remains inert');
    const composerBefore=await page.locator('#query').boundingBox();
    await page.getByRole('tab',{name:'Latest request',exact:true}).click();
    assert.equal(await page.locator('#submitted-text').isVisible(),true,'No nested request disclosure');
    assert.equal(await page.locator('#submitted-text').textContent(),'Fictional latest request.\nPreserve this second line exactly.');
    assert.equal(await page.locator('#ticket-draft-context-body').isVisible(),false);
    assert.deepEqual(await page.locator('#query').boundingBox(),composerBefore,'Details cannot move the fixed composer');
    await page.getByRole('tab',{name:'Latest request',exact:true}).press('ArrowLeft');
    assert.equal(await page.locator('#details-tab-message').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#details-tab-message').evaluate(node=>node===document.activeElement),true);
    await page.getByRole('tab',{name:'Customer message',exact:true}).press('End');
    assert.equal(await page.locator('#details-tab-request').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#query').inputValue(),'Unsent fictional follow-up.');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),'Fictional customer reply.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.getByRole('tab',{name:'Customer message',exact:true}).click();
    if(process.env.SUPPORTING_DETAILS_SCREENSHOT&&(width===1463||width===390)){
      await page.locator('.conversation-body').evaluate(node=>node.scrollTop=0);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
      await page.screenshot({path:process.env.SUPPORTING_DETAILS_SCREENSHOT.replace('.png',`-${theme}-${width}.png`)});
    }
  }
  if(process.env.SUPPORTING_DETAILS_SCREENSHOT){
    await page.setViewportSize({width:1463,height:1000});
    await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.querySelector('.conversation-body').scrollTop=0;});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
    await page.screenshot({path:process.env.SUPPORTING_DETAILS_SCREENSHOT.replace('.png','-preview.png')});
  }
  await page.getByRole('tab',{name:'Latest request',exact:true}).click();
  await page.evaluate(()=>submittedRequest.hidden=true);
  await page.waitForFunction(()=>document.querySelector('#details-tab-request').hidden);
  assert.equal(await page.locator('#details-tab-message').getAttribute('aria-selected'),'true','Unavailable requests fall back to the message');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#ticket-draft-context > summary').evaluate(node=>getComputedStyle(node,'::after').transitionDuration),'0s');
  assert.equal(await page.locator('#ticket-draft-context-body').evaluate(node=>getComputedStyle(node).animationName),'none');
  await open(ids[1]);
  assert.equal(await page.locator('#ticket-draft-context').evaluate(node=>node.open),false,'Another ticket starts compact');
  assert.equal(await page.locator('#details-tab-message').getAttribute('aria-selected'),'true','No cross-ticket request selection');
  // Regular first drafts have no saved-revision banner. Their shared timer
  // must still be visible, including the no-reply placeholder screenshot case.
  for(const theme of ['light','dark'])for(const width of [1463,390])for(const noReply of [false,true]){
    await page.setViewportSize({width,height:900});
    await page.locator('#query').fill('Unsent fictional follow-up.');
    await page.evaluate(({theme,noReply,id})=>{
      document.documentElement.dataset.theme=theme;
      const result='```\n'+(noReply?'[No reply recommended. Close ticket.]':'Fictional first customer reply.')+'\n```\n\n```\nFictional first internal note.\n```';
      displayRunResult({status:'finished',route:'zendesk',ticket_id:id,request_id:'first-draft',
        reply_check:true,reply_check_draft:true,result,timing:{total_ms:65432},
        ticket_chat:{ticket_id:id,turns:[{role:'assistant',status:'finished',request_id:'first-draft',text:result}]}},undefined);
      document.querySelector('#ticket-draft-context').open=false;
      draftReader.scrollTop=0;
    },{theme,noReply,id:ids[1]});
    await page.waitForFunction(()=>!document.querySelector('#request-time').closest('details'));
    assert.equal(await page.locator('[data-ticket-draft-saved]').count(),0,'Exercise the ordinary first-draft path');
    assert.equal(await page.locator('#request-time').innerText(),'Processing time: 65.4s');
    assert.equal(await page.locator('#request-time').isVisible(),true,`${theme}/${width}/${noReply}: timing stays outside collapsed Details`);
    const timingLayout=await page.evaluate(()=>({timer:document.querySelector('#request-time').getBoundingClientRect().toJSON(),draft:document.querySelector('.copy-card:not([hidden])').getBoundingClientRect().toJSON(),scroll:draftReader.scrollTop}));
    assert.equal(await page.locator('#request-time').evaluate(node=>{
      const timer=node.getBoundingClientRect(),draft=document.querySelector('.copy-card:not([hidden])').getBoundingClientRect();
      return timer.bottom<=draft.top;
    }),true,'Processing time stays above the completed draft: '+JSON.stringify(timingLayout));
    assert.equal(await page.locator('#query').inputValue(),'Unsent fictional follow-up.');
  }
  await open(ids[0]);
  assert.equal(await page.locator('#request-time').innerText(),'Processing time unavailable for this saved draft.','Switching cannot retain the preceding ticket’s time');
  assert.equal(await page.locator('#request-time').isVisible(),true);
  await page.evaluate(()=>{chooseWorkspace('xa-notes');renderOutput('```\nFictional note.\n```','xa-notes');});
  await page.waitForFunction(()=>submittedRequest.parentNode.className==='conversation-body');
  assert.equal(await page.locator('#ticket-draft-context').isVisible(),false,'Other workflows restore their own request controls');
  assert.equal(await page.locator('#submitted-request').evaluate(node=>node.open),false);
  for(const theme of ['light','dark'])for(const width of [1463,390])for(const route of ['xa-notes','xa-quick-slack']){
    await page.setViewportSize({width,height:900});
    await page.evaluate(({theme,route})=>{
      document.documentElement.dataset.theme=theme;
      chooseWorkspace(route);
      document.querySelector('#query').value='Unsent fictional follow-up.';
      workState.hidden=false;
      showElapsedTime(2,true);
      workState.hidden=true;
      displayRunResult({status:'finished',route,result:'```\nFictional completed note.\n```'},21.9);
      draftReader.scrollTop=0;
    },{theme,route});
    assert.equal(await page.locator('#request-time').innerText(),'Processing time: 21.9s');
    assert.equal(await page.locator('#request-time').isVisible(),true);
    assert.equal(await page.locator('#request-time').evaluate(node=>{
      const timer=node.getBoundingClientRect(),result=document.querySelector('#output').getBoundingClientRect();
      return !node.closest('details')&&timer.bottom<=result.top;
    }),true,`${theme}/${width}/${route}: completion keeps timing at the top`);
    assert.equal(await page.locator('#query').inputValue(),'Unsent fictional follow-up.');
  }
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(call=>call.path==='/api/run'),false,'Presentation never generates');
  console.log('PASS: unified Details, direct message/request panels, no ticket Operator context, exact text, inert content, keyboard/focus, stationary composer/unsent work, ticket isolation, workflow restoration, both themes/four sizes; no operations.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
