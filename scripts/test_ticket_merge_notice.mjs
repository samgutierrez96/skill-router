// Isolated synthetic UI only. Never attaches to Chrome or calls live connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const drafts='```\nSynthetic customer reply.\n```\n\n```\nSynthetic private note.\n```';
const recommendation='Possible ticket merge: #5123457 → #5123456. Same verified requester, property and concern.\n\nContinue on #5123456; the newer follow-up remains unanswered.\n\nBlocked: Zendesk MCP does not expose a merge action. Approval of the exact direction is still required. No merge was performed.';
const chat={ticket_id:'5123456',has_session:true,instruction_mode:'project-native-v1',running:false,turns:[
  {role:'user',text:'Review this synthetic ticket.'},
  {role:'assistant',status:'finished',text:drafts+'\n\nOperator appendix:\n'+recommendation},
]};
const actions=[];
let guideFailure=false, endpointMissing=false, corruptBundle=false, bundleReads=0;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    if(['/api/run','/api/apply-correction'].includes(path)
      || /^(?:submit|post_note|change|set_status|stage_attachment|remove_attachment)$/.test(payload.action || ''))actions.push({path,payload});
    const data={status:'finished'};
    if(path==='/api/operator-guide'){
      if(endpointMissing){res.writeHead(404);res.end('{}');return;}
      if(guideFailure){res.writeHead(409);res.end('{}');return;}
      Object.assign(data,{source_verified:true,guide:'Read-only synthetic workflow guide.\n\n1. Inspect the exact source and destination.\n\n2. Review privacy before any separate authorized action.\n\nNo action occurs here. <img src=x onerror="window.mergeInjected=true">'});
    }
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/zendesk-review')data.ticket={ticket_id:payload.ticket_id,status:'open',channel:'api',
      subject:'Synthetic missing-requester ticket',requester_id:null,requester_name:'Alex Example',
      ownership:'yours',draft_allowed:true,latest_customer_message:null,checked_at:123456,
      comments:[{id:20,author_id:43,public:true,body:'Synthetic public reply. '.repeat(40),created_at:'2026-11-19T18:00:00Z'}]};
    if(path==='/api/zendesk-review'&&payload.action==='discover')Object.assign(data,{tickets:[],has_more:false});
    if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
    if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},saved_actions:[],
      context:{subject:'Synthetic missing-requester ticket',ticket_status:'open',email:{allowed:false,reason:'No verified requester message.'},
        schema:{form_name:'Synthetic form',fields:[],conditions:[],statuses:[]}}});
    if(path==='/api/notes-chat')data.notes_chat={id:'synthetic',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],...(payload.ticket_id?{ticket_chat:chat}:{})});
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/operator-guides.json'){
    bundleReads++;
    const payload=JSON.parse(await readFile(new URL('operator-guides.json',root),'utf8'));
    if(corruptBundle)payload.guides['zendesk/ticket-merge'].guide+='Altered without matching hash.';
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(payload));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^(?:index\.html|[a-z][a-z-]*\.(?:js|css))$/.test(file)){res.writeHead(404);res.end();return;}
  try{const body=await readFile(new URL(file,root));res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(body);}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);
  await page.waitForFunction(()=>nativeProjectAvailable);
  const render=async(text,route='zendesk')=>page.evaluate(({text,route})=>{
    activeTicket='5123456';output.className='output visible';renderOutput(text,route);
  },{text,route});
  const notice=page.locator('[data-ticket-merge-notice]');
  for(let reopen=0;reopen<2;reopen++){
    if(reopen){await page.reload();await page.waitForFunction(()=>nativeProjectAvailable);}
    const count=actions.length;
    await page.evaluate(()=>openTicket('5123456'));
    await page.waitForFunction(()=>!ticketsLoading);
    assert.equal(await notice.isVisible(),true);
    await page.locator('[data-message-unavailable]').waitFor();
    assert.equal(await notice.evaluate(node=>document.querySelector('.conversation-body').firstElementChild.contains(node)),true,
      'The merge notice must lead the entire reader, not just the output below missing-message warnings');
    assert.equal(await notice.evaluate(node=>Boolean(node.compareDocumentPosition(document.querySelector('#ticket-incoming'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,
      'The missing-message panel must not bury the merge notice');
    assert.equal(await notice.locator('strong').first().evaluate(node=>{
      const reader=document.querySelector('.conversation-body').getBoundingClientRect(),title=node.getBoundingClientRect();
      return title.top>=reader.top && title.bottom<=reader.bottom;
    }),true,'The merge heading is visible immediately, without scrolling');
    assert.equal(await notice.locator('.merge-ticket').first().locator('b').textContent(),'#5123457');
    assert.equal(await notice.locator('.merge-ticket').last().locator('b').textContent(),'#5123456');
    assert.match(await notice.innerText(),/MCP does not expose a merge action/);
    assert.match(await notice.innerText(),/No merge was performed/);
    assert.equal(await notice.getAttribute('data-ticket-id'),'5123456');
    assert.equal(await page.locator('.copy-card').count(),2);
    assert.equal(await page.locator('.copy-card pre').first().textContent(),'Synthetic customer reply.');
    assert.equal(await notice.locator('[data-merge-open]').count(),1,'Merge entry is available but inert until preview and confirmation');
    assert.equal(await notice.locator('[data-ticket-merge-guide]').getAttribute('open'),null);
    assert.equal(await notice.evaluate(node=>Boolean(node.compareDocumentPosition(document.querySelector('.copy-card'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
    assert.equal(await page.locator('details.operator-context').count(),0,'Draft pairs use the existing unified Details card, not a duplicate Operator context');
    assert.equal(actions.length,count,'Rendering/restoring a recommendation never performs an action: '+JSON.stringify(actions));
  }
  // Legacy recording shape, using synthetic records only.
  const third='\n\n**Email reply for [#5123457](https://opendoor.zendesk.com/agent/tickets/5123457)**\n\n```\nOther ticket only.\n```';
  await render(drafts+third+'\n\n'+recommendation);
  assert.equal(await page.locator('.copy-card').count(),2);
  const reference=page.locator('[data-related-reply]');
  assert.match(await reference.locator('summary').textContent(),/#5123457.*Reference only/);
  assert.equal(await reference.locator('pre').isVisible(),false);
  assert.equal(await reference.locator('pre').textContent(),'Other ticket only.');
  assert.equal(await reference.locator('button,textarea').count(),0);
  assert.doesNotMatch(await page.evaluate(()=>currentOutput()),/Other ticket only/);
  assert.equal(await page.locator('#output').getAttribute('data-draft-pair'),'false');
  await render(drafts+'\n\n```\nActual incident report.\n```');
  assert.equal(await page.locator('.copy-card').count(),3,'Real reports stay available');
  await render(drafts+'\n\nAn unrelated review preamble. Nothing changed.\n\n### Possible ticket merge\n\n[5123457](https://opendoor.zendesk.com/agent/tickets/5123457) → [5123456](https://opendoor.zendesk.com/agent/tickets/5123456): retain the follow-up history. Both asks remain unconfirmed. Exact-direction approval is still required; the connector limitation requires manual handling.\n\n### Other context\nUnrelated chronology.');
  assert.doesNotMatch(await notice.innerText(),/unrelated review preamble|Unrelated chronology|\]\(https/);
  assert.match(await notice.innerText(),/Source · Would close/);
  assert.match(await notice.innerText(),/Destination · Continue here/);
  assert.equal(await page.locator('.draft-pair-nav').evaluate(node=>node.parentElement.nextElementSibling?.classList.contains('conversation-body')),true,'Draft tabs have a separate row above the reader');
  assert.equal(await notice.evaluate(node=>Boolean(node.compareDocumentPosition(document.querySelector('.copy-card'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'Merge context still precedes the draft in the reader');
  assert.equal(await notice.locator('a').count(),2);
  assert.equal(await notice.locator('a').first().getAttribute('href'),'https://opendoor.zendesk.com/agent/tickets/5123457');
  await notice.screenshot({path:'/tmp/skill-router-ticket-merge-compact.png'});
  const beforeGuide=actions.length;
  await notice.locator('summary').click();
  await notice.locator('.merge-guide li').first().waitFor();
  assert.equal(await notice.locator('.merge-guide li').count(),2);
  assert.equal(await notice.locator('img').count(),0);
  assert.equal(actions.length,beforeGuide,'Opening guidance is read-only');
  assert.equal(await page.locator('.copy-card pre').first().textContent(),'Synthetic customer reply.');
  await page.screenshot({path:'/tmp/skill-router-ticket-merge-guide.png',fullPage:true});
  // Future labeled handoffs retain the actual blocker and fit narrow screens.
  await render(drafts+'\n\n### Possible ticket merge\n\nDirection: [#5123457](https://opendoor.zendesk.com/agent/tickets/5123457) → [#5123456](https://opendoor.zendesk.com/agent/tickets/5123456)\nWhy: One continuing conversation.\nStill needed: The latest ask is unanswered.\nNext step: Review the manual guide; no connector merge action is available.');
  assert.equal(await notice.locator('.merge-ticket').count(),2);
  assert.doesNotMatch((await notice.locator('.merge-summary').allTextContents()).join('\n'),/^Direction:/);
  assert.match(await notice.innerText(),/latest ask is unanswered|no connector merge action/);
  await page.setViewportSize({width:390,height:900});
  // Compare the actual workspace, not viewport pixels: classic scrollbars
  // reserve space in both the root and reader without leaving a rail open.
  await page.waitForFunction(()=>!document.querySelector('main.app-shell').dataset.threadRail
    && document.querySelector('.conversation-body').getBoundingClientRect().width
      >= document.querySelector('.workspace').getBoundingClientRect().width-1);
  await notice.scrollIntoViewIfNeeded();
  assert.equal(await notice.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'Narrow handoff has no horizontal overflow: '+JSON.stringify(await notice.evaluate(node=>[node,...node.querySelectorAll('*')].filter(child=>child.scrollWidth>child.clientWidth+1).map(child=>({tag:child.className,width:child.clientWidth,scroll:child.scrollWidth})))));
  await page.setViewportSize({width:1280,height:720});
  await render(drafts+'\n\nMerge #5123457 into #5123456. No merge was performed.');
  assert.equal(await notice.locator('a').count(),0,'Never invent ticket URLs');
  guideFailure=true;
  await notice.locator('summary').click();
  await page.waitForFunction(()=>document.querySelector('.merge-guide')?.textContent.includes('could not load'));
  guideFailure=false;
  await notice.locator('summary').click();await notice.locator('summary').click();
  await notice.locator('.merge-guide li').first().waitFor();
  // Exact reported rollout mismatch: new page + old running backend (404).
  endpointMissing=true;
  await render(drafts+'\n\n'+recommendation);
  const noActions=actions.length;
  await notice.locator('summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('.merge-guide li').length===5);
  assert.match(await notice.locator('.merge-guide').innerText(),/Merge into another ticket/);
  assert.doesNotMatch(await notice.locator('.merge-guide').innerText(),/Ask Router|steps are unavailable/);
  assert.equal(await page.locator('.copy-card pre').first().textContent(),'Synthetic customer reply.');
  assert.equal(actions.length,noActions,'Old-server compatibility loads instructions only');
  await notice.screenshot({path:'/tmp/skill-router-ticket-merge-working-guide.png'});
  corruptBundle=true;
  await render(drafts+'\n\n'+recommendation);await notice.locator('summary').click();
  await page.waitForFunction(()=>document.querySelector('.merge-guide')?.textContent.includes('could not load'));
  assert.equal(await notice.locator('.merge-guide li').count(),0,'Reject mismatched bundle bytes');
  corruptBundle=false;endpointMissing=false;guideFailure=true;
  const readsBeforeBlock=bundleReads;
  await render(drafts+'\n\n'+recommendation);await notice.locator('summary').click();
  await page.waitForFunction(()=>document.querySelector('.merge-guide')?.textContent.includes('could not load'));
  assert.equal(bundleReads,readsBeforeBlock,'Do not bypass a source-integrity rejection with a bundle');
  guideFailure=false;
  for(const text of ['Merge #5123457 into #5123456. Merge #5123458 into #5123459.', 'Merge #5123456 into #5123456.']){
    await render(drafts+'\n\n'+text);
    assert.equal(await notice.locator('.merge-direction').count(),0,'Never choose a conflicting or self direction');
    assert.match(await notice.innerText(),/direction needs review/);
  }
  for(const appendix of ['No possible ticket merge. Keep tickets separate.',
    'I do not recommend merging these tickets.', 'Merge capability is unavailable.',
    '> Possible ticket merge: quoted reference only.', 'Potential merge is not recommended; unrelated issues.',
    'Keep tickets separate: the closed ticket contains historical context. This is a new support episode, not an active split conversation.',
    'This is not an active\nsplit conversation.', 'This is not the same conversation split across tickets.']){
    await render(drafts+'\n\n'+appendix);assert.equal(await notice.count(),0,appendix);
  }
  await render('```\nPossible ticket merge: customer-provided words.\n```\n\n```\nNo recommendation.\n```');
  assert.equal(await notice.count(),0,'Customer/internal copy boxes cannot trigger the notice');
  await render(drafts+'\n\n'+recommendation,'xa-notes');assert.equal(await notice.count(),0);
  for(const appendix of ['Recommend merging #5123457 into #5123456. No merge was performed.',
    'Merge #5123457 into #5123456.', 'Merge recommendation: retain the substantive active conversation.']){
    await render(drafts+'\n\n'+appendix);assert.equal(await notice.isVisible(),true,appendix);
  }
  await render(drafts+'\n\n'+recommendation+'\n<img src=x onerror="window.mergeInjected=true">');
  assert.equal(await notice.locator('img').count(),0);assert.equal(await page.evaluate(()=>window.mergeInjected),undefined);
  await page.locator('#output').evaluate(node=>node.dataset.staleTicketDraft='true');assert.equal(await notice.isVisible(),false);
  await page.locator('#output').evaluate(node=>delete node.dataset.staleTicketDraft);
  await page.screenshot({path:'/tmp/skill-router-ticket-merge-notice.png',fullPage:true});
  const headingOnscreen=()=>notice.locator('strong').first().evaluate(node=>{
    const reader=document.querySelector('.conversation-body').getBoundingClientRect(),title=node.getBoundingClientRect();
    return title.top>=reader.top && title.bottom<=reader.bottom;
  });
  const beforePresentation=actions.length;
  await page.locator('#query').fill('Synthetic unsent operator context.');
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[390,900]]){
    await page.setViewportSize({width,height});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await render(drafts+'\n\n'+recommendation);
    await page.waitForFunction(()=>document.querySelector('.conversation-body').clientWidth>250);
    await page.getByRole('tab',{name:'Internal note',exact:true}).click();
    await page.screenshot({path:`/tmp/skill-router-merge-priority-${width}-${theme}.png`});
    assert.equal(await headingOnscreen(),true,`${theme} ${width}: selecting a draft does not skip the leading merge notice: `+JSON.stringify(await notice.evaluate(node=>({title:node.querySelector('strong').getBoundingClientRect().toJSON(),reader:document.querySelector('.conversation-body').getBoundingClientRect().toJSON(),scroll:document.querySelector('.conversation-body').scrollTop}))));
    assert.equal(await notice.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
    assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent operator context.');
  }
  await page.setViewportSize({width:1280,height:720});
  await render(drafts+'\n\n'+recommendation);
  await page.locator('[data-edit-draft]').last().click();
  await page.locator('.copy-card textarea').last().fill('Synthetic unfinished note edit.');
  await page.evaluate(()=>{draftReader.scrollTop=200;syncDraftPresentation();});
  const position=await page.locator('.conversation-body').evaluate(node=>node.scrollTop);
  await page.evaluate(()=>syncDraftPresentation());
  assert.equal(await page.locator('.conversation-body').evaluate(node=>node.scrollTop),position,'Unchanged presentation never jumps an operator reading the draft');
  assert.equal(await page.locator('.copy-card textarea').last().inputValue(),'Synthetic unfinished note edit.');
  await render(drafts+'\n\n'+recommendation+'\nA newly delivered review.');
  assert.equal(await headingOnscreen(),true,'A newly delivered recommendation starts at the top after a previously scrolled response');
  await page.locator('#output').evaluate(node=>node.classList.remove('visible'));
  assert.equal(await notice.isVisible(),false,'Hiding the result hides its promoted notice');
  await page.locator('#output').evaluate(node=>node.classList.add('visible'));
  assert.equal(await notice.isVisible(),true);
  await page.evaluate(()=>{activeTicket='5123457';syncDraftPresentation();});
  assert.equal(await page.locator('#ticket-priority').isVisible(),false,'A different ticket never inherits the promoted next step');
  await page.evaluate(()=>{activeTicket='5123456';syncDraftPresentation();});
  assert.equal(await page.locator('#ticket-priority').isVisible(),true);
  await render('Possible ticket merge: #5123457 → #5123456. No merge was performed.');
  assert.equal(await headingOnscreen(),true,'A merge-only response without copy boxes is promoted too');
  await page.locator('#output').evaluate(node=>node.replaceChildren());
  assert.equal(await notice.count(),0,'Replacing a response removes its promoted notice');
  assert.equal(await page.locator('#ticket-priority').isVisible(),false);
  assert.equal(actions.length,beforePresentation,'Presentation changes never generate, save, send, post or merge');
  await render(drafts);assert.equal(await notice.count(),0,'Switching to an unrelated review clears the notice');
  assert.deepEqual(errors,[]);
  console.log('Ticket merge handoff: first-screen priority above missing-message panels, tabs, themes, responsive layouts, edit/scroll preservation, owner cleanup, guide, restoration, copy isolation and stale/completed safety checks passed.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
