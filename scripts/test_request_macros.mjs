// Synthetic vocabulary checks only; no state, model or connector imports.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {catalog,matches,insert}=createRequire(import.meta.url)('../request-macros.js');
assert(catalog.filter(m=>m.kind==='reason').length>=35,'Cover the broader historical call types, not a fixed initial shortlist');
assert(catalog.filter(m=>m.kind==='solution').length>=40,'Cover concrete resolutions as well as reasons');
assert.equal(new Set(catalog.map(m=>m.id)).size,catalog.length);
for(const m of catalog){
  assert(Object.isFrozen(m));
  assert.doesNotMatch(m.starter,/https?:|@|\b\d{3}\b/,'Macros contain no customer contacts or case-specific details');
  if(m.kind==='reason')assert.doesNotMatch(m.topic,/\b(?:verified|scheduled|provided|escalated|sent|posted)\b/i,'Reasons cannot imply a solution');
}
assert.deepEqual(matches('seller final').filter(m=>m.kind==='reason').map(m=>m.id),['fo-discuss','fo-pending']);
assert(matches('seller final').some(m=>m.id==='fo-scheduled'),'Reasons and solutions are both discoverable');
assert.equal(matches('Seller called to discuss their final offer')[0].id,'fo-discuss');
assert.equal(matches('agent inspection')[0].id,'inspection-results');
assert.equal(matches('signing email')[0].id,'closing-docs');
assert.equal(matches('/iwt-res')[0].id,'iwt-reschedule');
assert.equal(matches('/').length,5);
assert.equal(matches('an unknown topic').length,0);
for(const prefix of ['appra','appraiser called','inspector called']){
  assert(matches(prefix).some(m=>m.id==='access'),'A caller role can surface an access reason');
  assert(matches(prefix).every(m=>m.kind==='reason'),'A caller role alone must not lead with completed-action bundles');
}
for(const [text,id] of [
  ['caller reported a key','access-problem'],
  ['caller asked how to place an','offer-submit'],
  ['caller requested property','access'],
  ['seller called about an already','walkthrough-existing'],
])assert(matches(text).some(m=>m.id===id),'Actual wording prefixes remain discoverable: '+text);
for(const caller of ['appraiser','inspector']){
  const text='202-555-0142\n123 Example Lane\n'+caller+' called to view listing';
  const [macro]=matches(text);
  assert.equal(macro?.id,'access');assert.equal(macro.matchType,'similar');
  const next=insert(text,text.length,text.length,macro,'xa-notes');
  assert.equal(next.value,text+'\n'+caller+' requested property access');
  assert.doesNotMatch(next.value,/verified|provided|scheduled|posted/);
}
const agentOfferQuestions=[
  ['An agent called to place an offer.','offer-submit'],
  ['agent called to see how to place an offer','offer-submit'],
  ['An agent called to see how to get an offer.','offer-request'],
  ['An agent called to see where to see an offer.','offer-view'],
  ['An agent called to see if there are any offers on the property.','offer-availability'],
  ['An agent called for the listing agent information.','listing-agent-info'],
];
for(const route of ['auto','xa-notes','xa-quick-slack'])for(const [question,id] of agentOfferQuestions){
  const draft='Synthetic caller context.\n'+question;
  const options=matches(draft,{route});
  assert.equal(options[0]?.id,id,question+' must lead with the specific reason, not generic property information');
  const next=insert(draft,draft.length,draft.length,options[0],route);
  assert.equal(next.value,'Synthetic caller context.\n'+options[0].starter.replace(/^caller/,'agent'));
  assert.doesNotMatch(next.value,/^seller/m,'An agent is not silently changed to a seller');
  assert.equal(next.cursor,next.value.length);
}
for(const text of ['agent placing an offer','agent submitting an offer'])assert.equal(matches(text)[0]?.id,'offer-submit');
assert.equal(matches('seller called to discuss their final offer')[0]?.id,'fo-discuss','Resale questions must not displace Final Offer');
for(const [question] of agentOfferQuestions){
  const draft=question+' but do not replace these extra facts';
  for(const macro of matches(draft)){
    assert.equal(macro.matchType,'similar','Only a labeled similarity hint may match beyond the exact vocabulary');
    assert(insert(draft,draft.length,draft.length,macro,'xa-notes').value.startsWith(draft+'\n'), 'Similarity never discards unknown facts');
  }
}
for(const [reasonId,solutionId] of [['offer-submit','offer-submission-explained'],['offer-request','offer-request-explained'],['offer-view','offer-view-explained'],['offer-availability','offer-availability-reviewed'],['listing-agent-info','listing-agent-info-provided']]){
  const reason=catalog.find(m=>m.id===reasonId),solution=catalog.find(m=>m.id===solutionId);
  assert(matches(reason.starter).some(m=>m.id===solutionId),'A specific reason offers its separate, optional solution');
  const next=insert(reason.starter,reason.starter.length,reason.starter.length,solution,'xa-notes');
  assert.equal(next.value,reason.starter+', '+solution.starter,'Choosing the solution must preserve the reason');
}
assert(!matches('/thread').some(m=>m.id==='thread-followup'));
assert.equal(matches('/thread',{route:'xa-quick-slack',retained:true})[0].id,'thread-followup');
for(const route of ['auto','xa-notes','xa-quick-slack']){
  const m=catalog[0],old='Unsent fictional details.\nSeller final';
  const a=insert(old,old.length,old.length,m,route);
  assert.equal(a.value,'Unsent fictional details.\nSeller called to discuss their final offer');
  assert.doesNotMatch(a.value,/Call note topic:|Caller and what actually happened:|Draft only|Do not send/);
  assert.equal(a.cursor,a.value.length);
  const slash='Preserve fictional context.\n/fo-discuss';
  const b=insert(slash,slash.length,slash.length,m,route);
  assert(b.value.startsWith('Preserve fictional context.\n'));
  assert(!b.value.includes('/fo-discuss'));
  const selected=insert(old,0,old.length,m,route);assert(selected.value.startsWith(old),'Selection is not erased');
}
const fo=catalog[0];
for(const prefix of ['seller called','seller called to discuss','seller called to discuss their']) {
  const value='Synthetic context.\n'+prefix;
  assert.equal(insert(value,value.length,value.length,fo,'xa-notes').value,'Synthetic context.\nseller called to discuss their final offer');
}
const typed='Synthetic context.\nAgent called to discuss the';
assert.equal(insert(typed,typed.length,typed.length,fo,'xa-notes').value,'Synthetic context.\nAgent called to discuss the final offer');
const actual='seller called to discuss their final offer, appointment already arranged';
assert(insert(actual,actual.length,actual.length,fo,'xa-notes').value.startsWith(actual+'\n'),'Never discard operator-reported outcomes');
assert.equal(insert('/fo-discuss',11,11,fo,'xa-notes').value,'caller called to discuss their final offer','Do not invent a seller when no caller type was supplied');
const knownCaller='Agent called.\n/fo-discuss';
assert.equal(insert(knownCaller,knownCaller.length,knownCaller.length,fo,'xa-notes').value,'Agent called.\nAgent called to discuss their final offer','A slash expansion retains the caller stated on an earlier line');
const scheduled=catalog.find(m=>m.id==='fo-scheduled');
assert.equal(matches('scheduled final')[0].id,scheduled.id);
assert.equal(matches('Fictional context.\nseller called to discuss their final offer, sched')[0].id,scheduled.id);
assert.equal(matches('discussed final offer. seller called about walkthrough, sched')[0].id,'iwt-scheduled','Use the nearest topic, not an unrelated earlier call topic');
assert.equal(matches('seller called to discuss their final offer and I scheduled final')[0].id,scheduled.id);
assert(matches('seller called to discuss').some(m=>m.id===scheduled.id),'Offer related solutions alongside a uniquely matched reason');
for(const fragment of ['sched','scheduled final','I scheduled the final offer call']){
  const value='Fictional context.\nseller called to discuss their final offer, '+fragment;
  const next=insert(value,value.length,value.length,scheduled,'xa-notes');
  assert.equal(next.value,'Fictional context.\nseller called to discuss their final offer, scheduled a final offer call with their HSA');
}
const reason='seller called to discuss their final offer';
assert.equal(insert(reason,reason.length,reason.length,scheduled,'xa-notes').value,reason+', '+scheduled.starter,'Selecting a paired solution preserves the typed reason');
for(const [typed,id] of [['rescheduled walkthrough','iwt-rescheduled'],['provided lockbox','access-code-provided'],['sent agent dashboard','dashboard-link-sent'],['filed support ticket','ticket-submitted'],['updated thread','thread-updated']]){
  assert.equal(matches(typed)[0].id,id,typed+' must suggest a solution, not only a reason');
}
assert(matches('verified info').some(m=>m.kind==='solution'));
const chained='seller called to discuss their final offer and I scheduled final';
assert.equal(insert(chained,chained.length,chained.length,scheduled,'xa-notes').value,'seller called to discuss their final offer and scheduled a final offer call with their HSA');
for(const [caller,id] of [['agent','agent-verified-scheduled'],['buyer','buyer-verified-scheduled'],['appraiser','appraiser-verified-scheduled'],['inspector','inspector-verified-scheduled']]){
  const offered=matches(caller+' called for access, verified info');
  assert.equal(offered[0].id,id,'Verified-info choices retain the stated caller type');
  assert(offered.every(m=>!m.caller||m.caller===caller));
  if(caller!=='agent')assert(offered.every(m=>!m.starter.includes('license')));
  if(['appraiser','inspector'].includes(caller))assert.match(offered[0].starter,/confirmed participants, provided the lockbox code, and scheduled the appointment/);
  if(caller==='buyer')assert.doesNotMatch(offered[0].starter,/lockbox|gave access/);
}
assert.deepEqual(matches('appraiser called for access, verified license'),[],'Never suggest agent licensing wording to an appraiser');
assert.equal(matches('provided code')[0].id,'access-code-generic','A generic code is not automatically a lockbox code');
assert(!catalog.some(m=>m.id==='dashboard-refreshed'||m.id==='access-verified-code'||m.id==='access-escalated'||m.id==='assessment-explained'),'Retire inaccurate and vague first-pass combinations');
for(const [typed,id] of [['unlocked remotely','door-remotely-unlocked'],['provided gate code','gate-code-provided'],['provided access code','access-code-generic'],['added agent','agent-added'],['received digital checkout photos','digital-photos-confirmed'],['requested disclosure','disclosure-requested'],['sent disclosure','disclosure-sent'],['filed incident','incident-filed'],['closing date change requested','closing-change-requested'],['confirmed closing date','closing-date-confirmed']]){
  assert.equal(matches(typed)[0]?.id,id,typed);
}
for(const id of ['agent-added','agreement-shared-thread','digital-photos-confirmed','results-review-explained','incident-filed','home-issue-filed','disclosure-requested','disclosure-sent','scam-transfer-completed','scam-transfer-incomplete'])assert(catalog.some(m=>m.id===id));
assert.doesNotMatch(catalog.find(m=>m.id==='agreement-shared-thread').starter,/added|continued/,'Sharing an agreement is not adding the agent or continuing the thread');
assert.doesNotMatch(catalog.find(m=>m.id==='scam-transfer-completed').starter,/filed|submitted/,'A transfer is not a completed scam-report receipt');
assert.doesNotMatch(catalog.find(m=>m.id==='closing-change-requested').starter,/confirmed|changed/,'A requested date change is not confirmation');
assert.doesNotMatch(catalog.find(m=>m.id==='walkthrough-existing').starter,/^scheduled/,'An existing appointment was not necessarily scheduled on this call');
console.log('PASS: broader historically grounded call/action coverage, caller-specific verification, requested/completed distinctions, no invented policy/targets, contextual insertion and preserved prior facts.');
