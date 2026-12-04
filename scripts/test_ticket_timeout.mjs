// Isolated real-page regression. No production state, browser or connectors.
import assert from 'node:assert/strict';
import {createServer, artifactPath} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const oldDraft='```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic note.\n```';
const message='This run reached its 240-second time limit and was interrupted. Your conversation is retained; external-action outcomes are unconfirmed. Verify existing records in this same conversation before continuing; do not repeat completed actions.';
const calls=[],runs=[],chats=['5123456','5123457'].map((ticket_id,index)=>({ticket_id,
  running:false,has_session:false,instruction_mode:'project-native-v1',turns:index?[{
    role:'assistant',status:'finished',text:oldDraft,request_id:'old-draft',incoming_id:100,at:1}]:[]}));
const ticket=ticket_id=>({ticket_id,status:'open',ownership:'yours',draft_allowed:true,
  requester_id:42,requester_name:'Alex Example',incoming_id:101,checked_at:Date.now()/1000,
  latest_customer_message:{id:101,author_id:42,body:'Synthetic property question.'}});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    else if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:chats});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,
      ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)});
    else if(path==='/api/zendesk-review'){
      if(payload.action==='read')Object.assign(data,{ticket:ticket(payload.ticket_id),review_id:'a'.repeat(32)});
      else data.tickets=[];
    }else if(path==='/api/zendesk-status')data.tickets=[];
    else if(path==='/api/zendesk-submit')data.actions=[];
    else if(path==='/api/run'){
      const chat=chats.find(chat=>chat.ticket_id===payload.ticket_id);
      chat.has_session=true;chat.turns.push({role:'assistant',status:'timeout',text:message,
        reply_check:true,request_id:payload.request_id,at:Date.now()/1000});
      Object.assign(data,{status:'timeout',route:'zendesk',ticket_id:chat.ticket_id,reply_check:true,
        reply_check_draft:false,recovery_required:true,turn_submitted:true,message,ticket_chat:chat,
        tool_receipts:{version:1,calls:[{kind:'mcp',server:'browser-mcp',tool:'browser_get_page_content',
          outcome:'failed',result_check:'not-visible',failure_kind:'execution-error'}]}});
      runs.push({id:payload.request_id,route:'zendesk',ticketId:chat.ticket_id,query:payload.query,
        state:'error',createdAt:Date.now(),updatedAt:Date.now(),data:{...data,ticket_chat:undefined}});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(index\.html|[a-z-]+\.(js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1463,height:900}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>nativeProjectAvailable&&TicketReview.instance);
  const runCount=()=>calls.filter(call=>call.path==='/api/run').length;
  const checkFailure=async(previous=false)=>{
    assert.equal(await page.locator('#output .copy-card').count(),previous?2:0);
    assert.match(await page.locator('#output > .history-notice > strong').textContent(),previous
      ? /previous saved draft preserved/ : /timed out — no saved draft available/);
    assert.equal((await page.locator('#output').textContent()).split(message).length-1,1);
    assert.doesNotMatch(await page.locator('[data-incoming-help]').textContent(),/240-second|external-action/);
    assert.equal(await page.locator('.ticket-incoming-action-title').textContent(),'Draft not ready');
    assert.equal(await page.locator('#ticket-draft-status').isVisible(),false,'Do not repeat the footer/error in a third banner');
    assert.equal(await page.locator('#ticket-reply-needed').isVisible(),false,'The visible failure already explains why no new draft is ready');
    assert.match(await page.locator('#output').textContent(),/browser_get_page_content.*execution-error/);
    assert.equal(await page.locator('#request-recovery').isVisible(),true,'Recovery remains explicit and bound');
  };
  await page.locator('#query').fill('5123456');await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('#output > .history-notice'));
  await checkFailure();assert.equal(runCount(),1,'No automatic retry after a timeout');
  await page.locator('#query').fill('Unsent operator follow-up.');
  await page.evaluate(()=>TicketReview.instance.refreshActions());
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator follow-up.');
  assert.equal(runCount(),1,'Display refresh never resumes the ticket');
  const saved=JSON.stringify(runs);
  await page.reload();await page.waitForFunction(()=>requestRuns().size>0);
  await page.evaluate(id=>showRequest(id),runs[0].id);
  await page.waitForFunction(()=>!ticketsLoading&&document.querySelector('[data-incoming-help]'));
  await checkFailure();assert.equal(JSON.stringify(runs),saved,'Opening the failure does not repair saved history');
  assert.equal(runCount(),1);
  await page.evaluate(async()=>{
    await openTicket('5123457');
    const query=ticketReplyCheckQuery('5123457');
    await runRequest(query,null,{query,workflow_route:'zendesk',ticket_id:'5123457'});
  });
  await checkFailure(true);
  assert.equal(await page.locator('.copy-card-header h2[data-previous-draft]').count(),2);
  assert.match(await page.locator('#output').textContent(),/Original synthetic reply/);
  assert.equal(runCount(),2);
  for(const [width,height] of [[1463,900],[390,844]]){
    await page.setViewportSize({width,height});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  assert.equal(calls.some(call=>/stop|correction|submit/.test(call.path)&&call.payload.action
    &&!['options','receipts'].includes(call.payload.action)),false,'No external mutation or repair');
  assert.deepEqual(errors,[]);
  if(process.env.TICKET_TIMEOUT_SCREENSHOT){
    await page.setViewportSize({width:1463,height:900});
    const path=await artifactPath('ticket-timeout.png');await page.screenshot({path});console.log(path);
  }
  console.log('PASS: timeout display, no invented draft, preserved old drafts, one error, explicit recovery, reload, unsent input and no replay.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
