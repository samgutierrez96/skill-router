// Synthetic multi-part drafts only. No app state, models, network or customer data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
const {matches,insert}=createRequire(import.meta.url)('../request-macros.js');
const variants=[
  ['buyer called to view listing, unable to schedule appt since they already saw the home earlier today','viewing-scheduling-blocked','concern'],
  ['agent wants to see the house; cannot book another showing because no times remain','viewing-scheduling-blocked','concern'],
  ['buyer called to view listing. I explained how to place an offer and discussed the additional scheduling restriction with the caller','offer-submission-explained','solution'],
  ['buyer asked about the listing. We explained the process to submit a bid and kept the caller informed about the existing viewing restriction','offer-submission-explained','solution'],
  ['seller found out their hoa was having issues and were afraid the home would be rented when sold','post-sale-use-concern','concern'],
  ['seller is worried about homeowners association problems','hoa-issues-concern','concern'],
  ['seller asked how the home would be used after the sale','resale-use-concern','reason'],
  ['seller had several questions. They were trying to get clarity as to where they stand at the moment in the offer','offer-clarification','reason'],
  ['seller is asking where their offer currently stands','offer-clarification','reason'],
  ['seller was worried about HOA problems. Escalate to Alex Morgan','escalation-requested','solution'],
  ['seller provided access instructions for the Showami appt. Escalate to Showami','showami-appointment','reason'],
];
for(const route of ['auto','xa-notes','xa-quick-slack'])for(const [text,id,kind] of variants){
  const draft='202-555-0142\n123 Example Lane\n'+text;
  const offered=matches(draft,{route});
  assert.equal(offered[0]?.id,id,text);
  assert.equal(offered[0]?.kind,kind);
  assert.equal(offered[0]?.matchType,'similar');
  const selected=insert(draft,draft.length,draft.length,offered[0],route);
  if(id==='resale-use-concern')assert.equal(selected.value,draft,'Already-complete literal wording is not duplicated');
  else assert(selected.value.startsWith(draft+'\n'),'Broader completion must retain every original fact, restriction and target');
  assert.equal(selected.cursor,selected.value.length);
  assert.doesNotMatch(offered[0].starter,/https?:|@|\b(?:posted|approved|sent the escalation|merged)\b/);
  if(id==='offer-submission-explained')assert(offered.every(m=>m.kind==='solution'),'Explanations are not recast as call reasons');
}
for(const text of [
  'buyer called to view listing. I explained an unusual issue not in the catalog',
  'buyer called to view listing. I did not explain how to place an offer',
  'seller was not worried about rental use after the sale',
  'seller is no longer concerned about HOA issues',
]){
  const offered=matches(text);
  assert(!offered.some(m=>m.id==='offer-submission-explained'||m.kind==='concern'),text);
}
assert(!matches('seller asked how the home would be used after the sale').some(m=>m.kind==='concern'),
  'A neutral question must not invent a worry');
assert(!matches('seller cannot schedule an assessment walkthrough').some(m=>m.id==='viewing-scheduling-blocked'),
  'Seller assessments and resale viewings remain distinct');
for(const value of ['showami','seller shared Showami appointment instructions','Showami escalation'])
  assert(!matches(value).some(m=>m.id==='showami-no-show'),'A service name cannot infer a missed visit');
for(const route of ['zendesk','agent-verification','xa-admin-account-merge'])
  assert(!matches(variants[0][0],{route}).some(m=>m.id==='viewing-scheduling-blocked'));
const start=performance.now();
for(let i=0;i<1000;i++)matches(variants[i%variants.length][0]);
console.log(`PASS: compound calls, reason/concern/solution separation, retained details and targets, scoped negation and zero-model matching; 1,000 synthetic suggestions: ${Math.round(performance.now()-start)} ms.`);
