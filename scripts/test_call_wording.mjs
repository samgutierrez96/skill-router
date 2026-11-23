// Local model checks. No browser, history, network, customer state or actions.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {search}=createRequire(import.meta.url)('../call-wording.js');
const entries=[
  {id:'scheduler',title:'Appraisal scheduler referral',aliases:['appraisal scheduler','appraisal scheduling company'],context:'Keep the scheduler distinct from the appraiser. If unable, use the saved fallback.',wording:['Synthetic scheduler wording.']},
  {id:'appraiser',title:'Access — appraiser',aliases:[],context:'Use only for a verified appraiser, not a scheduler.',wording:['Synthetic appraiser wording.']},
  {id:'iwt',title:'In-home walkthrough reschedule (iwt)',aliases:['iwt reschedule'],context:'Synthetic walkthrough wording.',wording:['Synthetic walkthrough wording.']},
];
for(const query of ['scheduler','appraisal scheduler','appraisal scheduling company',
  '202-555-0124\n123 Example Lane\nscheduler tried to call and schedule an appraisal appointment for an appraiser. I told them to have the appraiser call us directly.']){
  assert.equal(search(entries,query,{suggest:true})[0]?.id,'scheduler',query);
  assert.equal(search(entries,query)[0].id,'scheduler');
}
assert.equal(search(entries,'appraiser',{suggest:true})[0]?.id,'appraiser','Caller roles remain distinct');
assert.equal(search(entries,'iwt reschedule',{suggest:true})[0]?.id,'iwt');
for(const query of ['','agent needs information','202-555-0124','a caller called about an appointment','something unrelated','i did not do that they said they would call us'])
  assert.deepEqual(search(entries,query,{suggest:true}),[],query);
assert.deepEqual(search(entries,'nonesuch'),[]);
assert.deepEqual(search(entries,'123 Appraisal Scheduler Lane\nagent needs information',{suggest:true}),[],'Identifier lines do not manufacture a call topic');
assert.equal(search(entries,'').length,entries.length);
assert.deepEqual(search([...entries,{...entries[0],id:'other'}],'scheduler',{suggest:true}),[],'Competing source sections abstain');
assert.equal(entries[0].wording[0],'Synthetic scheduler wording.','Search never rewrites source wording');
console.log('PASS: saved wording finds long scheduler descriptions, keeps appraiser separate, supports source aliases, abstains on weak/competing topics, and never mutates wording.');

const showami={id:'showami-seller-no-show',title:'Showami agent, seller did not show (showami, no show)',
  aliases:['showami','no show'],context:'Agent called after the seller did not show.',wording:['Synthetic seller no-show wording.']};
for(const query of [
  'seller called to pass on info for the Showami appointment. The lockbox instructions are in the notes. Escalate to Showami',
  'seller supplied garage and side-door access instructions for the showami appt',
  'Showami escalation',
  'Showami agent did not show for the appointment',
  'seller called because the Showami agent was not there',
  'Showami no show',
])assert.deepEqual(search([showami],query,{suggest:true}),[],query+' must not infer an absent seller');
for(const query of [
  'showami agent called because the seller did not show',
  'showami agent reported that the homeowner was not home',
  'seller was a no show for the Showami appointment',
])assert.equal(search([showami],query,{suggest:true})[0]?.id,showami.id,query);
assert.equal(search([showami],'showami')[0]?.id,showami.id,'Explicit reference browsing remains available');
console.log('PASS: Showami service/access/escalation wording and agent no-shows cannot infer a seller no-show.');
