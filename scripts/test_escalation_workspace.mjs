// Synthetic records + a fresh headless browser; no live app, working Chrome,
// saved customer conversations, models, connectors, sends or posts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticket='5123456',calls=[],errors=[],now=Date.now();
const pair='```\nSynthetic customer status update.\n```\n\n```\nSynthetic internal note.\n```';
const note='```\nProperty Address: 123 Example St, Example, GA 30000\n\nReason for Call: Synthetic request.\n\nCustomer Concerns: '+('A synthetic detail for layout coverage. '.repeat(36))+'\n\nSolution Offered: Escalated for follow-up.\n\nFollow Up Link: https://example.slack.com/archives/CSYNTHETIC/p1234567890123456\n```';
const chat={ticket_id:ticket,running:false,context_version:'synthetic-version',turns:[
  {role:'assistant',status:'finished',request_id:'initial',text:pair,incoming_id:101}]};
const base={id:'initial',route:'zendesk',ticketId:ticket,state:'finished',createdAt:now-20,updatedAt:now-20,
  query:'Synthetic original request',data:{status:'finished',route:'zendesk',ticket_id:ticket,result:pair}};
const escalation={id:'saved-escalation',route:'xa-quick-slack',state:'finished',createdAt:now-10,updatedAt:now-10,
  query:'Synthetic escalation',ticketEscalation:{ticket_id:ticket,context_version:chat.context_version},
  data:{status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',ticket_escalation:{ticket_id:ticket},
    result:note+'\n\nDraft saved in the existing thread. The OpsHub note remains unposted.',
    slack_draft_preview:{request_id:'saved-escalation',workflow_id:'synthetic-flow',draft_id:'synthetic-draft',
      thread_ts:'1234567890.123456',text:'<!subteam^SFAKE|@example-team> The seller emailed again to discuss the offer. <https://opendoor.zendesk.com/agent/tickets/5123456|Ticket>\ncc: <@UFAKE|Example Advisor>'},
    workflow:{stage:'drafted',draft_id:'synthetic-draft',draft_thread_ts:'1234567890.123456',
      draft_handoff:{version:1,action:'manual_send',draft_id:'synthetic-draft',workflow_id:'synthetic-flow',
        request_id:'saved-escalation',draft_url:'https://example.slack.com/archives/CSYNTHETIC',channel:'#example-team',question:''},
      draft_url:'https://example.slack.com/archives/CSYNTHETIC',
      customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',
      message:'Draft saved in Slack. Send it there, then post the OpsHub note here.'}}};
let history=[base,escalation],ticketStatus='open';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;const body=raw?JSON.parse(raw):{};calls.push({path,body});
    assert.notEqual(path,'/api/run','Viewing and resizing must never continue the workflow');
    let data={status:'finished',tickets:[],actions:[]};
    if(path==='/api/chat-history')Object.assign(data,{runs:history,preferences:{},ticket_history:[chat]});
    else if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],ticket_chat:chat});
    else if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    else if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,selected_chat_continuity_v1:true,
      ticket_escalation_request_boundary_v2:true,ticket_thread_updates_v1:true});
    else if(path==='/api/zendesk-status')data.tickets=(body.ticket_ids||[]).map(ticket_id=>({ticket_id,status:ticketStatus,label:ticketStatus.replace(/^./,c=>c.toUpperCase()),available:true,ownership:'yours'}));
    else if(path==='/api/zendesk-review'&&body.action==='read')data.ticket={ticket_id:ticket,status:ticketStatus,
      requester_id:42,incoming_id:101,latest_customer_message:{id:101,author_id:42,body:'Synthetic question.'}};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage({viewport:{width:1463,height:697}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('saved-escalation'));
  await page.evaluate(()=>showRequest('saved-escalation'));
  const frozen=await page.evaluate(()=>JSON.stringify(requestRuns().get('saved-escalation').data));
  const post=page.getByRole('button',{name:'Post it',exact:true});await post.waitFor();
  assert.equal(await page.locator('.composer-area #workflow-panel').count(),0,'Escalation overview must not consume the writing panel');
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-placement'),'overview');
  assert.equal(await page.locator('#workflow-links').isVisible(),true,'Slack and OpsHub links do not require expanding Status & links');
  assert.equal(await page.locator('#workflow-context summary').isVisible(),false,'No redundant status disclosure');
  assert.match(await page.locator('#workflow-links').innerText(),/Open Slack thread/);
  const preview=page.locator('.slack-thread-preview');
  assert.match(await preview.innerText(),/Saved draft · Not sent/);
  assert.equal(await preview.locator('.case-tag').first().textContent(),'@example-team');
  assert.equal(await preview.locator('a').getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/'+ticket);
  assert.equal(await page.locator('#output .copy-card .case-field').count(),5);
  assert.equal(await page.evaluate(()=>currentOutput()),note,'The Slack preview is never part of the note');
  const before=await artifactPath('escalation-draft.png');
  await page.screenshot({path:before,animations:'disabled'});console.log('Preview: '+before);
  assert.equal(await page.locator('#ticket-email-next').isVisible(),false,'Do not advertise a customer-update step before the manual-send/post handoff');
  assert.equal(await page.locator('#escalation-controls').isVisible(),false,'A saved escalation must not display an unrelated Draft only setting');
  const space=await page.locator('.conversation-body').boundingBox();
  assert.ok(space.height>=350,`The note needs a readable area, not a narrow strip (${space.height}px)`);
  assert.ok((await page.locator('.composer-area').boundingBox()).height<185,'Bottom writing panel stays compact');
  await page.locator('.conversation-body').evaluate(node=>node.scrollTop=node.scrollHeight);
  const action=await post.boundingBox();
  assert.ok(action.y>=space.y&&action.y+action.height<=space.y+space.height,'Post it stays reachable while reading a long note');
  assert.equal(await page.evaluate(()=>JSON.stringify(requestRuns().get('saved-escalation').data)),frozen,'Presentation never rewrites saved evidence');
  // Receipt-confirmed completion returns to an overview, not two pinned cards.
  const reply={id:'auto-reply',route:'zendesk',ticketId:ticket,state:'finished',createdAt:now+1,updatedAt:now+1,
    query:'Synthetic automatic draft',data:{status:'finished',route:'zendesk',ticket_id:ticket,result:pair,
      automatic_escalation_reply:{workflow_id:'synthetic-flow',request_id:escalation.id}}};
  escalation.data.workflow={stage:'complete',slack_url:'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456',
    posted_note:true,note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',
    message:'Slack delivery and the OpsHub note are confirmed.'};
  escalation.data.result=note;
  history=[base,escalation,reply];ticketStatus='solved';
  await page.reload();await page.waitForFunction(()=>requestRuns().has('auto-reply'));
  await page.evaluate(()=>showRequest('saved-escalation'));
  await page.waitForFunction(()=>document.querySelector('#ticket-header-status').textContent.includes('Solved'));
  assert.equal(await preview.count(),0,'Earlier unsent draft snapshot cannot replace a completed receipt');
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[1000,720],[640,500],[390,720]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.locator('.conversation-body').evaluate(node=>node.scrollTop=0);
    assert.equal(await page.locator('.composer-area #workflow-panel,.composer-area #ticket-email-next').count(),0);
    assert.equal(await page.locator('#workflow-links').isVisible(),true);
    assert.match(await page.locator('#workflow-heading').textContent(),/Slack sent.*OpsHub note posted/);
    assert.equal(await page.locator('#ticket-email-next button').isVisible(),true);
    assert.equal(await page.locator('#workflow-panel button[data-workflow-action]').count(),0,'Completed escalation has no repost action');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${theme} ${width}: no horizontal overflow`);
    const shot=await artifactPath(`escalation-workspace-${theme}-${width}.png`);
    await page.screenshot({path:shot,animations:'disabled'});if(width===1463)console.log('Preview: '+shot);
    const reader=await page.locator('.conversation-body').boundingBox();
    assert.ok(reader.height>height*(width>900?.35:.30),`${theme} ${width}x${height}: reader stays usable (${reader.height}px); ${shot}`);
  }
  await page.locator('#ticket-email-next button').click();
  await page.waitForFunction(()=>[...requestRuns().values()].find(isCurrentRun)?.id==='auto-reply');
  assert.match(await page.locator('#output').innerText(),/Synthetic customer status update/);
  assert.equal(calls.some(call=>call.path==='/api/run'),false,'Review opens the prepared reply without another model/action');
  assert.deepEqual(errors,[]);
  console.log('PASS: readable saved escalation overview, visible links/sticky manual handoff, compact composer, completion receipts, customer-draft review, responsive light/dark layouts and no live actions.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
