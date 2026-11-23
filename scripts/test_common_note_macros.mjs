// Generalized synthetic wording only. Never open runtime/history/vault data in
// tests or in the browser matcher; no customer examples, counts or identifiers.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {catalog,matches,insert}=createRequire(import.meta.url)('../request-macros.js');
const routes=['auto','xa-notes','xa-quick-slack'];
const reasons=[
  ['agent called to view listing','access'],
  ['buyer called to view listing','access'],
  ['agent called to view lis','access'],
  ['seller called for next steps to complete the assessment','assessment-seller'],
  ['agent called for next steps to complete the assessment','assessment-agent'],
  ['seller called for next steps to complete the assesment','assessment-seller'],
  ['seller called for next steps to complete the assessment and hodw','hodw-assessment'],
  ['agent called to see how Opendoor works and assessment next steps','hodw-assessment'],
  ['seller called to see hodw','hodw'],
  ['hodw and next steps','hodw-next-steps'],
  ['agent called to check in on their offer','offer-check-in'],
  ['seller called to check in on their offer','offer-check-in'],
  ['agent called about missing keys','access-problem'],
  ['agent called about an incorrect access code','access-problem'],
];
for(const route of routes)for(const [text,id] of reasons){
  const draft='Synthetic earlier context.\n'+text,hit=matches(draft,{route})[0];
  assert.equal(hit?.id,id,text);assert.equal(hit.kind,'reason');
  const next=insert(draft,draft.length,draft.length,hit,route);
  assert(next.value.startsWith('Synthetic earlier context.\n'));
  if(hit.matchType==='similar')assert(next.value.startsWith(draft+'\n'));
  assert.doesNotMatch(next.value,/verified|provided|scheduled|posted|sent the escalation/);
}
for(const caller of ['agent','buyer','appraiser','inspector'])for(const suffix of ['verified info','verified information','verfied info','verifed info'])for(const comma of ['',',']){
  const draft=`Synthetic earlier context.\n${caller} called to view listing${comma} ${suffix}`;
  const [hit]=matches(draft,{route:'xa-notes'});
  assert.equal(hit?.id,caller+'-verified-scheduled',draft);
  const next=insert(draft,draft.length,draft.length,hit,'xa-notes');
  assert(next.value.startsWith(`Synthetic earlier context.\n${caller} called to view listing${comma} `),'Only the explicit reported-action clause is replaced');
  assert(!next.value.includes(suffix));
  if(caller!=='agent')assert.doesNotMatch(next.value,/license/);
  if(caller==='buyer')assert.doesNotMatch(next.value,/lockbox|gave access/);
}
for(const [text,id] of [
  ['received listing agreement','agreement-received'],
  ['recieved listing agreement','agreement-received'],
  ['received listing agreement and added agent','agreement-received-agent-added'],
  ['reviewed assessment next steps','assessment-next-steps-reviewed'],
  ['explained hodw and next steps','hodw-next-steps-reviewed'],
  ['explained assessment in the key app','key-app-explained'],
  ['confirmed existing appointment','appointment-confirmed'],
  ['remote unlock didnt work','remote-unlock-failed'],
  ['access code didnt work','access-code-failed'],
  ['filed a home issue report','home-issue-filed'],
]){
  const [hit]=matches(text,{route:'xa-notes'});assert.equal(hit?.id,id,text);assert.equal(hit.kind,'solution');
  assert.equal(new Set(catalog.map(m=>m.id)).size,catalog.length);
}
for(const text of ['hodw','seller called to see hodw'])assert(!matches(text).some(m=>['hodw-next-steps','hodw-assessment','hodw-next-steps-reviewed'].includes(m.id)),'A single topic cannot acquire next steps');
for(const text of ['seller called for next steps to complete the assessment','seller called for next steps to complete the assesment']){
  assert(!matches(text).some(m=>/hodw|canceled|escalated/.test(m.id)),'Next steps do not imply HODW, cancellation or escalation');
}
assert(!matches('received listing agreement').some(m=>m.id==='agreement-received-agent-added'),'Receipt alone is not an add');
assert(!matches('remotely unlocked the door').some(m=>m.id==='remote-unlock-failed'),'Success cannot offer a failure completion');
for(const prefix of ['not ','never ','did not ','didnt ','need to ','will ']){
  const text='agent called to view listing '+prefix+'verified info';
  assert(!matches(text).some(m=>m.id.endsWith('-verified-scheduled')),'Do not split a negative or future action away from its qualifier: '+text);
}
for(const text of ['agent called about commission verified info','agent called about their dashboard verified info',
  'agent called about assessment next steps verified info','agent called to view listing online verified info',
  'agent already has an appointment scheduled verified info'])assert(!matches(text).some(m=>m.id.endsWith('-verified-scheduled')),'A non-access or already-booked call cannot inherit a new scheduling bundle: '+text);
for(const text of ['buyer called to view listing online','agent called to view listing photos','seller called to view listing','scheduler called to view listing for an appraiser'])assert(!matches(text).some(m=>m.id==='access'),'An explicit online/scheduler/unsupported-caller topic cannot become access');
assert.deepEqual(matches('/').map(m=>m.id),['access','hodw-next-steps','assessment-next-steps','offer-check-in','access-problem'],'The slash landing list leads with common neutral reasons');
for(const [_,id] of reasons)assert(matches('/'+id).some(m=>m.id===id),'Explicit slash choices remain discoverable');
assert.equal(matches('seller called to discuss their final offer')[0]?.id,'fo-discuss');
assert.equal(matches('agent called about their submitted offer')[0]?.id,'offer-status');
console.log('PASS: common call reasons and new optional solutions; caller-specific verification with/without commas and bounded spelling variants; neutral offer check-ins; multi-topic gates; negative/future/failure and receipt-vs-add distinctions; source-free browser matching and lossless context.');
