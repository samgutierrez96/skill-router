// Provider-free synthetic discovery and real-page interaction regression.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import History from '../history-view.js';
import {createMergeReviewFixture,current,related,draft,missedDraft} from './merge_review_fixture.mjs';
import {artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');

assert.deepEqual(History.ticketMergeReview(missedDraft,current),{kind:'related',tickets:[{id:related,url:'https://opendoor.zendesk.com/agent/tickets/'+related}]});
const link='https://opendoor.zendesk.com/agent/tickets/'+related;
for(const value of [draft('Review pending.','### Related ticket review needed\n\n'+link+'\n\nMissing evidence: requester match and direction.'),
  '### Related ticket review needed\n\n'+link+'\n\nMissing evidence: requester match and direction.'])assert.equal(History.ticketMergeReview(value,current)?.kind,'related');
for(const value of [draft('A historical reference: '+link),draft('The unanswered issue at '+link+' is unrelated; keep tickets separate.'),
  draft('Already answered at '+link+'. Keep tickets separate: independent support episode.'),draft('Unanswered issue at https://example.com/agent/tickets/'+related),
  draft('Unanswered current concern at https://opendoor.zendesk.com/agent/tickets/'+current),
  '```\nCustomer says: unresolved at '+link+'\n```\n\n```\nInternal context only.\n```',
  draft('> Unanswered quote '+link),draft('Unanswered malformed URL '+link+'0.evil/path')])assert.equal(History.ticketMergeReview(value,current),null,value);
const fixture=await createMergeReviewFixture(),browser=await chromium.launch({headless:true});
try{
  const rows=History.build([],[],{},fixture.chats),frozen=JSON.stringify(fixture.chats);
  assert.deepEqual(History.filter(rows,'ticket-merges').map(row=>row.ticketId).sort(),[current,'5123458']);
  assert.equal(History.filter(rows,'attention').filter(row=>[current,'5123458'].includes(row.ticketId)).length,2);
  assert.equal(JSON.stringify(fixture.chats),frozen,'Discovery never rewrites saved conversations');
  const resolved=rows.map(row=>({...row,ticketStatus:{status:'solved',label:'Solved'}}));
  assert.equal(History.filter(resolved,'ticket-merges').length,0,'Solved tickets do not retain a live merge-review badge');
  const changed=structuredClone(fixture.chats);
  const historical=draft('Synthetic internal note only.',
    'Keep tickets separate: the closed ticket at '+link+' contains historical context. This is a new support episode, not an active split conversation.');
  changed[0].turns.push({role:'assistant',status:'finished',text:historical,at:Date.now()/1000+10});
  assert.equal(History.filter(History.build([],[],{},changed),'ticket-merges').some(row=>row.ticketId===current),false,'Latest draft supersedes old review signals');
  const old=structuredClone(fixture.chats);old.forEach(chat=>chat.turns.forEach(turn=>turn.at=100));
  assert.equal(History.filter(History.build([],[],{},old),'ticket-merges').length,2,'Saved candidates remain discoverable across days and outside the inbox');
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(fixture.origin+'/')?route.continue():route.abort());
  await page.goto(fixture.origin);
  await page.locator('#history-filters option[value="ticket-merges"]').waitFor({state:'attached'});
  await page.locator('#history-filters').selectOption('ticket-merges');
  assert.equal(await page.locator('#request-list .conversation-row').count(),2);
  await page.locator(`[data-conversation-key="ticket:${current}"] .conversation-open`).click();
  const notice=page.locator('[data-ticket-merge-notice]');await notice.waitFor();
  assert.equal(await page.locator('#history-filters').inputValue(),'ticket-merges','Opening a matching candidate preserves the discovery filter');
  assert.equal(await page.locator(`[data-conversation-key="ticket:${current}"] .conversation-activity`).count(),1,'One readable activity cue; merge and generic attention badges must not overlap');
  assert.equal(await notice.getAttribute('data-ticket-merge-kind'),'related');
  assert.match(await notice.innerText(),/Related ticket needs merge review/);
  assert.match(await notice.innerText(),new RegExp('#'+related));
  assert.equal(await notice.getAttribute('data-merge-source'),null,'Discovery never invents a direction');
  assert.equal(await notice.evaluate(node=>node.getBoundingClientRect().top>=document.querySelector('.conversation-body').getBoundingClientRect().top),true);
  assert.equal(await page.locator('.copy-card pre').last().textContent(),History.ticketDraftBoxes(fixture.chats[0].turns[1])[1]);
  const calls=fixture.calls.length;
  await notice.locator('[data-merge-open]').click();
  const dialog=page.locator('#ticket-merge-dialog');await dialog.waitFor();
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false,'Known-ID selection does not show an unusable checkbox');
  for(const name of ['source','target']){
    assert.equal(await dialog.locator('[data-merge-'+name+']').evaluate(node=>node.tagName),'SELECT');
    assert.equal(await dialog.locator('[data-merge-'+name+']').inputValue(),name==='source'?related:current);
  }
  assert.equal(fixture.calls.length,calls,'Opening the review starts no workflow or connector action');
  await dialog.locator('[data-merge-source]').selectOption(current);
  await dialog.locator('[data-merge-target]').selectOption(related);
  await dialog.locator('[data-merge-preview-button]').click();await dialog.locator('[data-merge-confirm]').waitFor();
  assert.equal(fixture.calls.filter(call=>call.path==='/api/zendesk-merge'&&call.payload.action==='preview').length,1);
  assert.equal(await dialog.locator('[data-merge-confirm]').isDisabled(),true);
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),true);
  assert.equal(await dialog.locator('[data-merge-ack]').isEnabled(),true);
  await dialog.locator('[data-merge-target]').selectOption(current);
  assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true,'Changing a known-ID selection invalidates the prior preview');
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('#query').fill('Synthetic unsent work stays here.');
  for(const theme of ['light','dark'])for(const width of [1500,900,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await notice.scrollIntoViewIfNeeded();
    assert.equal(await notice.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
    await page.getByRole('tab',{name:'Internal note',exact:true}).click();
    assert.equal(await notice.isVisible(),true);
    assert.equal(await notice.locator('[data-merge-open]').evaluate(node=>{
      const box=node.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
      return box.top>=reader.top && box.bottom<=reader.bottom;
    }),true,'The review action is visible on the first screen, including narrow layouts');
    assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent work stays here.');
  }
  await page.setViewportSize({width:1500,height:1000});
  await page.locator('#history-filters').selectOption('ticket-merges');
  await page.waitForFunction(()=>document.documentElement.dataset.navigation==='expanded'
    && document.querySelector('#workspace-sidebar').getBoundingClientRect().width
      >= parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'))-1);
  const screenshot=await artifactPath('merge-review-discovery.png');await page.screenshot({path:screenshot,animations:'disabled'});
  await page.evaluate(({current,related})=>{
    syncTicketMergeState({approval_id:'fixture-completed',state:'completed',follow_up:{state:'done_no_response'},
      selection:{ticket_id:current,source_ticket_id:current,target_ticket_id:related}});
    renderRequestActivity();
  },{current,related});
  assert.equal(await page.locator('#request-list .conversation-row').count(),1,'A known verified merge retires only its exact review pair');
  assert.equal(await page.locator('[data-ticket-merge-notice]').count(),0,'The source-side neutral card agrees with the sidebar');
  assert.match(await page.locator('[data-ticket-merge-result]').innerText(),/Merge verified/);
  await page.reload();await page.locator(`[data-conversation-key="ticket:${current}"] [data-ticket-merge-review]`).waitFor();
  const original=fixture.chats[0].turns[1];
  original.incoming_id=101;
  const corrected=draft('Related ticket: '+link).replace('Hi Alex,','Hello Alex,');
  assert.equal(History.ticketMergeReview(corrected,current),null,'A plain link alone is not a merge suggestion');
  fixture.chats[0].turns.push({role:'user',text:'Correct the greeting.',request_id:'revision'},
    {role:'assistant',status:'finished',reply_check:true,reply_check_draft:true,incoming_id:101,
      request_id:'revision',text:corrected,at:Date.now()/1000+5,correction_save:{status:'saved'},
      draft_update:{destination:'local-ticket-draft',ticket_id:current,request_id:'revision',
        base_request_id:original.request_id,draft_version:'revision-version'}});
  await page.reload();
  await page.locator('#history-filters option[value="ticket-merges"]').waitFor({state:'attached'});
  await page.locator('#history-filters').selectOption('ticket-merges');
  await page.locator(`[data-conversation-key="ticket:${current}"] .conversation-open`).click();
  await notice.locator('[data-merge-open]').waitFor();
  assert.equal(await notice.getAttribute('data-ticket-merge-kind'),'related');
  assert.deepEqual(await page.locator('.copy-card pre').allTextContents(),History.ticketDraftBoxes(fixture.chats[0].turns.at(-1)));
  const beforeReview=fixture.calls.filter(call=>call.path==='/api/zendesk-merge').length;
  await notice.locator('[data-merge-open]').click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-merge-source]').inputValue(),related);
  assert.equal(await dialog.locator('[data-merge-target]').inputValue(),current);
  assert.equal(fixture.calls.filter(call=>call.path==='/api/zendesk-merge').length,beforeReview);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  // A new display of a saved rejection clears both the card and shared queue,
  // without rewriting saved production chats or performing a ticket action.
  fixture.chats[0].turns.push({role:'assistant',status:'finished',text:historical,at:Date.now()/1000+10});
  await page.reload();
  await page.locator('#history-filters option[value="ticket-merges"]').waitFor({state:'attached'});
  await page.locator('#history-filters').selectOption('ticket-merges');
  await page.waitForFunction(()=>document.querySelectorAll('#request-list .conversation-row').length===1);
  assert.equal(await page.locator(`[data-conversation-key="ticket:${current}"]`).count(),0,'A rejected historical match leaves the merge-review queue');
  await page.evaluate(number=>openTicket(number),current);
  await page.waitForFunction(()=>!ticketsLoading);
  assert.equal(await notice.count(),0,'The same rejected historical match has no merge banner');
  assert.equal(await page.locator(`[data-conversation-key="ticket:${current}"] [data-ticket-merge-review]`).count(),0,'No false sidebar badge');
  assert.equal(await page.locator('.copy-card pre').last().textContent(),'Synthetic internal note only.','The original internal note is preserved');
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  await page.screenshot({path:await artifactPath('merge-review-rejected-comparison.png'),animations:'disabled'});
  const answeredNote='Support already answered this same question by email: '+link+'. No new question was provided.';
  const answered='```\n[No reply recommended. Close ticket.]\n```\n\n```\n'+answeredNote+'\n```';
  fixture.chats[0].turns.push({role:'assistant',status:'finished',text:answered,at:Date.now()/1000+20});
  await page.reload();
  await page.locator('#history-filters option[value="ticket-merges"]').waitFor({state:'attached'});
  await page.locator('#history-filters').selectOption('ticket-merges');
  await page.locator(`[data-conversation-key="ticket:${current}"] .conversation-open`).click();
  await notice.waitFor();
  assert.equal(await notice.getAttribute('data-ticket-merge-kind'),'related','Answered duplicates receive neutral review, not an invented merge direction');
  assert.equal(await notice.getAttribute('data-merge-source'),null);
  assert.equal(await notice.getAttribute('data-merge-target'),null);
  assert.match(await notice.innerText(),new RegExp('#'+related));
  assert.doesNotMatch(await notice.innerText(),/Unresolved related ticket/,'An answered reference must not be mislabeled unanswered');
  assert.equal(await page.locator('.copy-card pre').last().textContent(),answeredNote,'Discovery preserves the saved internal note');
  assert.equal(await page.locator('.copy-card pre').first().textContent(),'[No reply recommended. Close ticket.]','Display discovery does not silently rewrite a saved disposition');
  assert.equal(await page.locator('#history-filters').inputValue(),'ticket-merges');
  const beforeOpen=fixture.calls.length;
  await notice.locator('[data-merge-open]').click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-merge-ack]').isVisible(),false);
  assert.equal(await dialog.locator('[data-merge-source]').inputValue(),related);
  assert.equal(await dialog.locator('[data-merge-target]').inputValue(),current);
  assert.equal(fixture.calls.length,beforeOpen,'Answered-duplicate discovery/opening performs no action');
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  const previews=fixture.calls.filter(call=>call.path==='/api/zendesk-merge'&&call.payload.action==='preview').length;
  for(const explanation of [
    'Same requester, property and concern verified. No merge needed; the related email ticket is already closed. No actions taken.',
    'Merge unavailable: '+link+' is Closed, not Solved. It cannot be used as the merge destination. No merge was performed.',
  ]){
    fixture.chats[0].turns.push({role:'assistant',status:'finished',text:answered+'\n\n'+explanation,at:Date.now()/1000+30});
    await page.reload();
    await page.locator('#history-filters option[value="all"]').waitFor({state:'attached'});
    await page.locator('#history-filters').selectOption('all');
    await page.locator(`[data-conversation-key="ticket:${current}"] .conversation-open`).click();
    const blocker=page.locator('[data-ticket-merge-blocker]');await blocker.waitFor();
    assert.equal(await blocker.isVisible(),true,'A saved eligibility reason is visible without a new workflow turn');
    assert.equal(await blocker.getAttribute('data-ticket-id'),current);
    assert.match(await blocker.innerText(),/Merge unavailable/);
    assert.match(await blocker.innerText(),/closed/i);
    assert.match(await blocker.innerText(),/Saved review/,'Saved prose is not presented as a fresh live status check');
    assert.equal(await blocker.locator('a').getAttribute('href'),link);
    assert.equal(await blocker.locator('[data-merge-open], [data-merge-confirm], [data-ticket-merge-guide]').count(),0,'An ineligible pair offers no merge/retry/guide action');
    assert.equal(await page.locator('.copy-card pre').first().textContent(),'[No reply recommended. Close ticket.]');
    assert.equal(await page.locator('.copy-card pre').last().textContent(),answeredNote);
    assert.equal(await page.locator(`[data-conversation-key="ticket:${current}"] [data-ticket-merge-review]`).count(),0,'The unavailable explanation is not counted as an actionable merge');
    for(const width of [1500,390]){
      await page.setViewportSize({width,height:1000});
      for(const tab of ['Customer reply','Internal note']){
        await page.getByRole('tab',{name:tab,exact:true}).click();
        assert.equal(await blocker.isVisible(),true,'The reason survives draft tab changes');
        assert.equal(await blocker.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
        assert.equal(await blocker.locator('strong').evaluate(node=>{
          const box=node.getBoundingClientRect(),reader=document.querySelector('.conversation-body').getBoundingClientRect();
          return box.top>=reader.top&&box.bottom<=reader.bottom;
        }),true,'The blocker is visible above the copy boxes without scrolling');
      }
    }
    await page.setViewportSize({width:1500,height:1000});
    await page.screenshot({path:await artifactPath('merge-unavailable-explanation.png'),animations:'disabled'});
    assert.equal(fixture.calls.filter(call=>call.path==='/api/zendesk-merge'&&call.payload.action==='preview').length,previews,'Showing a blocker does not automatically preview or replay a merge');
    await page.evaluate(()=>openTicket('5123460'));
    await page.waitForFunction(()=>!ticketsLoading);
    assert.equal(await page.locator('[data-ticket-merge-blocker]').count(),0,'The reason never follows the operator to another ticket');
  }
  assert.equal(fixture.blocked.length,0,'No generation, saved-chat mutation, submission or external action was attempted: '+JSON.stringify(fixture.blocked));
  assert.deepEqual(errors,[]);
console.log('PASS: unanswered/answered note-only discovery, shared filter/count/attention, latest-draft and resolved exclusions, visible neutral review, known-ID choices, invalidation, responsive themes and no live writes.');
  console.log('Synthetic screenshot: '+screenshot);
}finally{await browser.close();await new Promise(resolve=>fixture.server.close(resolve));}
