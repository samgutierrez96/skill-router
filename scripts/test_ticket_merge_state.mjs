// Pure synthetic receipt reconciliation: no browser, server or customer state.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function client(){
  const window={};runInNewContext(readFileSync(new URL('../ticket-merge.js',import.meta.url),'utf8'),{window});
  return window.TicketMerge;
}
const source='5123457',target='5123456';
const row=(id,state='ready',extra={})=>({approval_id:id.repeat(32),state,
  selection:{ticket_id:target,source_ticket_id:source,target_ticket_id:target},
  expires_at:Date.now()/1000+600+(id.charCodeAt(0)-97),
  follow_up:{state:state==='completed'?'decision':'waiting_merge'},...extra});

{
  const merge=client(),before=row('f','completed',{revision:2,result:{source_ticket_id:source,target_ticket_id:target,
    source_status:'closed',private_reciprocal_notes_verified:true}});
  merge.remember(before);merge.remember({...before,revision:4,follow_up:{state:'done'}});
  merge.remember({...before,revision:3,follow_up:{state:'ready'}});
  assert.equal(merge.currentFor(target).follow_up.state,'done','A late saved-history read cannot downgrade submission confirmation');
  assert.equal(merge.pendingFor(target),null);
}

{
  const merge=client(),old=row('a'),current=row('b');
  merge.remember(old);merge.remember(current);merge.remember({...current,state:'completed',follow_up:{state:'decision'}});
  assert.equal(merge.gateFor(target),null,'Superseded previews must not block a verified destination');
  assert.match(merge.gateFor(source).message,/source was merged/i,'The closed source must remain blocked');
  merge.remember(old);
  assert.equal(merge.gateFor(target),null,'Late preview responses must not resurrect a retired hold');
  merge.remember({...current,state:'pending',follow_up:{state:'waiting_merge'}});
  assert.equal(merge.gateFor(target),null,'A late pending read must not downgrade verified completion');
}
{
  const merge=client(),old=row('a'),next=row('b', 'ready',{
    selection:{ticket_id:source,source_ticket_id:source,target_ticket_id:'5123458'}});
  merge.remember(old);merge.remember(next);
  assert.equal(merge.gateFor(target),null,'A new server preview supersedes unsubmitted previews for its source');
  assert.ok(merge.gateFor('5123458'),'The new preview must retain its hold');
  merge.remember(old);
  assert.equal(merge.gateFor(target),null,'An older response must not supersede a newer preview');
}
for(const state of ['submitting','pending','unconfirmed','reopening','reopen_unconfirmed']){
  const merge=client(),accepted=row('a',state),completed=row('b','completed');
  merge.remember(accepted);merge.remember(completed);
  assert.ok(merge.gateFor(target),'Never discard an independent accepted or uncertain operation');
}
{
  const merge=client(),reopened=row('a','stale',{source_reopen_result:{status:'source_open'}});
  merge.remember(reopened);merge.remember({...reopened,state:'reopen_unconfirmed',source_reopen_result:{status:'unknown'}});
  assert.equal(merge.gateFor(target),null,'A late uncertain reopening read cannot restore a settled source-status hold');
}
{
  const merge=client(),completed=row('b','completed'),unrelated=row('a','ready',{
    selection:{ticket_id:target,source_ticket_id:'5123459',target_ticket_id:target}});
  merge.remember(unrelated);merge.remember(completed);
  assert.ok(merge.gateFor(target),'A completed pair must not clear another source’s review');
}
for(const state of ['preparing','draft_unconfirmed','submission_unconfirmed']){
  const merge=client();merge.remember(row('a','completed',{follow_up:{state}}));
  assert.ok(merge.gateFor(target),'Uncertain drafting/submission must remain held');
}
console.log('PASS: superseded previews, changed destinations, late responses, closed sources and independent uncertain-operation guards.');
