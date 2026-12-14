// Synthetic card-to-dialog regression. No working browser or live tickets.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createMergeReviewFixture,current,related,draft} from './merge_review_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const fixture=await createMergeReviewFixture(),browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(fixture.origin+'/')?route.continue():route.abort());
  const dialog=page.locator('#ticket-merge-dialog');
  const source=dialog.locator('[data-merge-source]'),target=dialog.locator('[data-merge-target]');
  const previews=()=>fixture.calls.filter(call=>call.path==='/api/zendesk-merge'&&call.payload.action==='preview');
  for(const destination of [related,current])for(const dates of ['conflicting','missing']){
    const from=destination===current?related:current;
    for(const chat of fixture.chats.slice(0,2)){
      // Creation chronology intentionally favors the wrong continuing ticket.
      chat.inbox_summary.created_at=dates==='missing'?'':chat.ticket_id===destination?'2026-12-01T12:00:00Z':'2026-12-02T12:00:00Z';
    }
    fixture.chats[0].turns[1].text=draft('Synthetic duplicate request.',
      `Possible ticket merge:\nDirection: #${from} → #${destination}\nWhy: #${destination} contains the latest public reply.\nStill needed: Preserve the continuing conversation.\nNext step: Review the exact direction. No merge was performed.`);
    await page.goto(fixture.origin);
    await page.waitForFunction(()=>nativeProjectAvailable);
    await page.evaluate(id=>openTicket(id),current);
    const card=page.locator('[data-ticket-merge-notice]');await card.waitFor();
    assert.equal(await card.getAttribute('data-merge-source'),from);
    assert.equal(await card.getAttribute('data-merge-target'),destination);
    const before=previews().length;
    await card.locator('[data-merge-open]').click();await dialog.waitFor();
    assert.equal(await source.inputValue(),from,'The ticket labelled Would close remains the source');
    assert.equal(await target.inputValue(),destination,'The latest-reply destination survives opening, regardless of ticket age/current tab');
    assert.equal(previews().length,before,'Opening remains inert');
    assert.doesNotMatch(await dialog.innerText(),/Keep the newer ticket|older ticket closes/i);
    await dialog.locator('[data-merge-preview-button]').click();
    await dialog.locator('[data-merge-confirm]').waitFor();
    assert.equal(previews().length,before+1);
    const selected=previews().at(-1).payload;
    assert.equal(selected.source_ticket_id,from);assert.equal(selected.target_ticket_id,destination);
    assert.equal(selected.prefer_newer,false,'The connector must not substitute creation-date ordering');
    assert.equal(await source.inputValue(),from);assert.equal(await target.inputValue(),destination);
    assert.match(await dialog.locator('[data-merge-confirm]').innerText(),new RegExp('close #'+from));
    assert.equal(await dialog.locator('[data-merge-confirm]').isDisabled(),true,'A recommendation is not approval');
    await source.selectOption(destination);
    assert.equal(await target.inputValue(),from,'An explicit operator reversal still updates the pair');
    assert.equal(await dialog.locator('[data-merge-confirm]').isHidden(),true,'Changing direction retires the old approval');
    await dialog.locator('[data-merge-preview-button]').click();await dialog.locator('[data-merge-confirm]').waitFor();
    assert.equal(previews().at(-1).payload.source_ticket_id,destination);
    assert.equal(previews().at(-1).payload.target_ticket_id,from);
    assert.equal(previews().at(-1).payload.prefer_newer,false);
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  assert.deepEqual(fixture.blocked,[],'No merge, reopening, model run, draft save or other mutation was attempted');
  assert.deepEqual(errors,[]);
  console.log('PASS: card direction retained through selection and review, both current-ticket roles, conflicting/missing creation dates, explicit reversals and no live actions.');
}finally{await browser.close();await new Promise(resolve=>fixture.server.close(resolve));}
