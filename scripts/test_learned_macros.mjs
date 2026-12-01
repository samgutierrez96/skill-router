// In-memory, synthetic approvals only. No history, store, model or network.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const api=createRequire(import.meta.url)('../request-macros.js');
const phrase='agent called to ask about the showing appointment';
const row={id:'learned-'+'a'.repeat(24),state:'approved',version:2,count:2,
  kind:'reason',caller:'agent',label:'showing appointment question',phrase,
  body:'agent asked about the showing appointment',approved_routes:['xa-notes']};
api.setApproved([row]);
for(const text of [phrase,'agent called to ask about the showing app']){
  const found=api.matches(text,{route:'xa-notes'});
  assert.equal(found[0]?.id,row.id);assert.equal(found[0].origin,'approved-learning');
  const draft='Synthetic earlier context.\n'+text;
  assert.equal(api.insert(draft,draft.length,draft.length,found[0],'xa-notes').value,draft+'\n'+row.body,'Approved suggestions add literal wording and retain every original fact');
}
for(const text of ['buyer called to ask about the showing appointment','agent called','agent called to ask',phrase+' post it',phrase+' but not this request']){
  assert(!api.matches(text,{route:'xa-notes'}).some(m=>m.origin==='approved-learning'),'Weak/changed/other-caller text cannot activate a personal macro: '+text);
}
for(const route of ['zendesk','agent-verification','xa-admin-account-merge','xa-quick-slack'])assert(!api.matches(phrase,{route}).some(m=>m.origin==='approved-learning'),'An approval is scoped, not global');
assert.equal(api.matches(phrase,{route:'auto'})[0]?.id,row.id);
const explicit='Agent called.\n/'+row.id;
const macro=api.matches(explicit,{route:'xa-notes'})[0];
assert.equal(macro.id,row.id);
assert.equal(api.insert(explicit,explicit.length,explicit.length,macro,'xa-notes').value,'Agent called.\n'+row.body);
for(const bad of [{...row,state:'pending'},{...row,count:1},{...row,body:'post it now'},
  {...row,body:'call 202-555-0142'},{...row,body:'<script>unsafe</script>'},{...row,approved_routes:['zendesk']},
  {...row,id:'constructor'},{...row,version:'2'},null]){
  assert.throws(()=>api.setApproved([bad]));
  assert(!api.matches(phrase,{route:'xa-notes'}).some(m=>m.origin==='approved-learning'),'Invalid collections fail closed');
}
api.setApproved([{...row,caller:null,body:'Caller asked about the showing appointment.'}]);
const literal=api.matches(phrase,{route:'xa-notes'})[0];
assert.equal(api.insert(phrase,phrase.length,phrase.length,literal,'xa-notes').value,phrase+'\nCaller asked about the showing appointment.','Approved wording keeps its exact case and punctuation, without actor substitutions');
api.setApproved([]);
assert.equal(api.matches('seller final')[0]?.id,'fo-discuss','An unavailable private store cannot break built-ins');
console.log('PASS: explicit approved-only matching, caller/workflow scope, strong phrase prefix, lossless literal insertion, slash replacement, invalid-data clearing and built-in fallback.');
