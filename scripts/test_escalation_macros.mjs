// Synthetic descriptions and destinations only. No live state or action tools.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {catalog,matches,insert}=require('../request-macros.js');
const {recognize,patterns}=require('../call-recognition.js');
const evidence=JSON.parse(readFileSync(new URL('../escalation-macro-evidence.json',import.meta.url),'utf8'));
const examples=[
  ['fo escalate hsa','fo-discuss'],
  ['fo escalate','fo-discuss'],
  ['coe escalate','closing-date'],
  ['delayed fo escalate','fo-pending'],
  ['seller needs late checkout escalated to coordinator','late-checkout'],
  ['agent called about missing contract docs escalate to closing team','closing-docs'],
  ['vendor invoice payment issue escalated to tpm','vendor-payment'],
  ['property line dispute escalate','property-boundary'],
  ['seller asked about digital checkout escalate to support','digital-checkout'],
  ['seller needs a closing date change escalate to coordinator','closing-date'],
  ['seller wire payment issue escalated to title','wire-funds'],
  ['propane closed home escalate to support','propane-postclose'],
  ['opshub broken escalate to support','opshub-problem'],
  ['seller wants to cancel escalate to advisor','walk-cancellation'],
  ['sellers disclosure escalate to support','disclosure'],
];
for(const route of ['auto','xa-notes','xa-quick-slack']){
  for(const [description,id] of examples){
    const draft='Synthetic caller context.\n'+description;
    const hits=matches(draft,{route,retained:true});
    assert.equal(hits[0]?.id,id,description);
    assert.equal(hits[0].matchType,'similar');
    assert(hits.every(hit=>hit.kind==='reason'&&!hit.stage),'A topic match cannot infer a completed escalation stage');
    const next=insert(draft,draft.length,draft.length,hits[0],route);
    assert(next.value.startsWith(draft+'\n'),'Preserve the operator’s exact target, action intent and all earlier context');
    assert.equal(next.cursor,next.value.length);
    assert.doesNotMatch(hits[0].starter,/@|https?:|#|escalat(?:e|ed) to|prepared|sent|posted|approved|verified/i,'Reasons carry no destination or completed-action claim');
  }
}
// Names/roles supplied by the operator are not parsed into a saved destination
// or deleted by expansion. Draft-only and uncertain state remain byte-for-byte.
for(const draft of [
  'fo escalate to Example Recipient draft only',
  'late checkout escalated to Example Coordinator preview only',
  'wire funds escalate to Example Team sending unconfirmed',
]){
  const hit=matches(draft,{route:'xa-quick-slack'})[0];
  assert.equal(hit?.matchType,'similar');
  assert(insert(draft,draft.length,draft.length,hit,'xa-quick-slack').value.startsWith(draft+'\n'));
}
for(const draft of ['fo escalate hsa, do not send','late checkout escalate, paste only']){
  const value=draft+'\n/late-checkout',macro=catalog.find(m=>m.id==='late-checkout');
  const next=insert(value,value.length,value.length,macro,'xa-quick-slack');
  assert(next.value.startsWith(draft+'\n'),'Explicit slash completion preserves earlier no-send restrictions');
}
for(const text of [
  'escalate to hsa','escalate to Example Recipient','urgent escalation',
  'fo refresh broken escalate','late checkout and wire funds escalate',
  'missing contract docs and property line dispute escalate',
  'propane escalate','identity verification failed escalate',
])assert.deepEqual(recognize(text,{route:'xa-quick-slack',caller:'agent'}),[],text+' must not guess a topic or bypass a required gate');
assert(!recognize('extra time to move out',{route:'auto'}).length,'Implicit escalation context does not leak into another route');
assert.equal(recognize('extra time to move out',{route:'xa-quick-slack'})[0]?.macroId,'late-checkout');
assert.equal(matches('existing escalation update',{route:'xa-quick-slack',retained:true})[0]?.id,'escalation-status','Asking for an update does not claim a thread reply was posted');
const stages=[
  ['escalation requested','escalation-requested','requested'],
  ['prepared escalation draft','escalation-drafted','drafted'],
  ['escalation sent','escalation-sent','sent'],
  ['updated thread','thread-updated','follow-up'],
];
for(const [text,id,stage] of stages){
  const hits=matches(text,{route:'xa-quick-slack'});
  assert.equal(hits[0]?.id,id,text);
  assert.equal(hits[0].stage,stage);
  assert(hits.every(hit=>!hit.stage||hit.stage===stage),'Keep requested, drafted, sent and follow-up status separate');
  const value='Preserve synthetic details.\n/'+id;
  const next=insert(value,value.length,value.length,hits[0],'xa-quick-slack');
  assert.equal(next.value,'Preserve synthetic details.\n'+hits[0].starter,'Slash insertion only replaces its own token');
  assert.doesNotMatch(hits[0].starter,/note.*posted|posted.*note|https?:|@|#|escalat(?:e|ed) to/i,'A status snippet is not a CONTACT receipt or resolved destination');
}
for(const text of ['escalation not sent','escalation sent unconfirmed','escalation draft sent','escalation not drafted','escalation not requested','thread not updated'])
  assert(!matches(text,{route:'xa-quick-slack'}).some(hit=>hit.stage),'Contradictory or uncertain text cannot select a completed status');
assert.match(catalog.find(m=>m.id==='escalation-requested').starter,/unconfirmed/,'An unconfirmed send is not a confirmed non-send');
assert.match(catalog.find(m=>m.id==='escalation-drafted').starter,/not been sent/);
for(const id of ['late-checkout','vendor-payment','property-boundary','wire-funds','propane-postclose','opshub-problem']){
  const reason=catalog.find(m=>m.id===id);
  assert(!matches(reason.starter,{route:'xa-quick-slack'}).some(m=>m.stage),'A reason never pairs a new action-status claim automatically');
}
assert(!matches('late checkout',{route:'xa-quick-slack'}).some(m=>m.id==='digital-photos-confirmed'),'Late checkout does not imply receipt of digital checkout photos');
assert(!matches('/thread',{route:'xa-quick-slack',retained:false}).some(m=>m.id==='thread-followup'));
assert.equal(matches('/thread',{route:'xa-quick-slack',retained:true})[0]?.id,'thread-followup');
const covered=new Set(evidence.macros.map(row=>row.id));
for(const pattern of patterns.filter(pattern=>pattern.scope==='escalation'))assert(covered.has(pattern.macroId),'Every escalation pattern has source evidence');
console.log('PASS: escalation topics across entry routes, lossless supplied targets and action limits, role-only/ambiguous abstention, distinct requested/drafted/sent/follow-up status, slash preservation, no invented routes or receipts and evidence coverage.');
