// In-memory synthetic writing only. No saved approvals, browser or actions.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const api=createRequire(import.meta.url)('../request-macros.js');
const phrase='agent called to ask about the showing appointment, reviewed appointment details';
const template={id:'learned-'+'b'.repeat(24),state:'approved',version:2,count:3,kind:'template',caller:'agent',
  label:'appointment details',phrase,body:phrase,shortcut:'agent viewing',approved_routes:['xa-notes']};
const reason={...template,id:'learned-'+'a'.repeat(24),kind:'reason',phrase:phrase.split(',')[0],body:phrase.split(',')[0],shortcut:''};
api.setApproved([reason,template]);
for(const text of ['agent called to ask about the showing app','agent called to ask about the showing appointment, rev',
  'Agent called to ask about the showing appointment. Reviewed appointment det','agent viewing','agent view']){
  const found=api.matches(text,{route:'xa-notes'});
  assert.equal(found.length,1,text);assert.equal(found[0].id,template.id,text);
  const draft='Synthetic retained context.\n'+text;
  const next=api.insert(draft,draft.length,draft.length,found[0],'xa-notes');
  assert.equal(next.value,'Synthetic retained context.\n'+phrase,'Only a proven literal wording/trigger prefix is completed');
}
const sameLine='Synthetic retained context. agent viewing';
assert.equal(api.insert(sameLine,sameLine.length,sameLine.length,api.matches(sameLine,{route:'xa-notes'})[0],'xa-notes').value,
  'Synthetic retained context. '+phrase,'Earlier sentence punctuation is preserved');
for(const text of [phrase,phrase+'.',phrase+', additional unknown details',phrase+'\n'+phrase]){
  assert.deepEqual(api.matches(text,{route:'xa-notes'}),[],'Already present template is not offered again, nor are its smaller pieces');
}
for(const suffix of ['post','post i','post it','post it.','post the n','post the note','send i','send it']){
  for(const text of [suffix,phrase+'. '+suffix,reason.phrase+', verified info. '+suffix])
    assert.deepEqual(api.matches(text,{route:'xa-notes'}),[],'Authorization cannot match propane/post-sale or insert any macro: '+text);
}
for(const text of ['buyer viewing','buyer called to ask about the showing appointment, rev',
  'agent called to ask about the showing appointment, did not review details',
  'agent called to ask about the showing appointment, will review details']){
  assert(!api.matches(text,{route:'xa-notes'}).some(m=>m.id===template.id),'Different caller or qualified facts cannot activate a template');
}
assert(!api.matches('agent viewing',{route:'xa-quick-slack'}).some(m=>m.id===template.id),'Approval scope is frozen');
const extra='Synthetic earlier context.\nagent called with extra concerns, agent viewing';
const preserved=api.insert(extra,extra.length,extra.length,{...api.matches('agent viewing',{route:'xa-notes'})[0]},'xa-notes');
assert(preserved.value.startsWith(extra+'\n'),'A nonliteral match must retain every extra fact');
api.setApproved([template,{...template,id:'learned-'+'c'.repeat(24),body:phrase+', scheduled the appointment',shortcut:''}]);
assert.deepEqual(api.matches('agent called to ask about the showing app',{route:'xa-notes'}),[],'Ambiguous complete templates do not fall back to fragments');
for(const field of ['body','phrase','shortcut']){
  assert.throws(()=>api.setApproved([{...template,[field]:'post the note'}]));
}
api.setApproved([]);
console.log('PASS: whole-call priority across punctuation/clauses; optional shortcut; exact completion; no re-offering; preserved facts; caller/scope/ambiguity gates; authorization isolated from suggestions.');
