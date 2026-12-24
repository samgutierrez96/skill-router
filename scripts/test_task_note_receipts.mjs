// Pure display fixtures. No service, browser, customer records or external writes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import History from '../history-view.js';

const body = 'Property Address: 123 Example Dr, Raleigh, NC 27601\n\nReason for Call: Agent requested a viewing.\n\nCustomer Concerns: Appointment access.\n\nSolution Offered: Verified credentials and documented the appointment for November 27, 2026, at 1:00 PM.\n\nFollow Up Link: https://opshub.apps.opendoor.com/property/synthetic-property';
const hash = value => createHash('sha256').update(value).digest('hex');
const receipt = {note_id:'synthetic-xa-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-caller',body_sha256:hash(body)};
const posted = {...receipt,body};
const result = {status:'finished',route:'agent-verification',task_route:'agent-verification',task_workflow_id:'synthetic-task',
  result:'Verification outcome retained. XA note posted and verified.',note_receipts:[receipt],
  workflow_checkpoint:{version:1,state:'blocked',summary:'No bound closure evidence.'},
  escalation_evidence:{posted_notes:[posted],observed_notes:[{...posted}],note_targets:[{customer_url:receipt.customer_url,body_sha256:receipt.body_sha256}]}};
const run = (id,data=result,extra={}) => ({id,route:data.route,state:'finished',query:'+1 202-555-0146\nSynthetic retained verification',
  createdAt:1000,updatedAt:1000,seenAt:1000,data,...extra});
const original = JSON.stringify(result);
assert.equal(History.taskNotePost(result).receipt.note_id,receipt.note_id);
const row = History.build([run('posted')])[0];
assert.equal(row.category,'verifications','The primary workflow is not relabelled as a different call');
assert.equal(row.workflows.find(item=>item.category==='notes').status,'Posted');
assert.equal(row.status,'Note posted','Prefer the specific verified note outcome over a generic unknown-workflow placeholder');
assert.equal(row.workflows.find(item=>item.category==='verifications').confirmed,false,'A note is not a case-closure receipt');
assert.deepEqual(History.workflowChecks(row),[{action:'note',label:'Note posted'}]);
assert.equal(History.filter([row],'notes').length,1,'The verification call is discoverable through its completed note');
assert.equal(History.filter([row],'verifications').length,1);
assert.equal(JSON.stringify(result),original,'Rendering does not manufacture or save a receipt');

for (const edit of [
  data=>{delete data.task_workflow_id;},
  data=>{data.route=data.task_route='zendesk';},
  data=>{data.note_receipts=[];},
  data=>{data.escalation_evidence.posted_notes=[];},
  data=>{data.escalation_evidence.observed_notes=[];},
  data=>{data.escalation_evidence.note_targets=[];},
  data=>{data.escalation_evidence.observed_notes[0].note_id='another-note';},
  data=>{data.escalation_evidence.observed_notes[0].customer_url='https://opshub.apps.opendoor.com/customers/another-caller';},
  data=>{data.escalation_evidence.observed_notes[0].body_sha256='a'.repeat(64);},
  data=>{data.escalation_evidence.observed_notes[0].body=body.replace('1:00 PM','2:00 PM');},
  data=>{data.escalation_evidence.observed_notes.push({...posted,body:body+'\nEdited',body_sha256:hash(body+'\nEdited')});},
  data=>{data.escalation_evidence.note_targets.push({...data.escalation_evidence.note_targets[0],customer_url:'https://opshub.apps.opendoor.com/customers/other-caller'});},
  data=>{data.source_refresh_required=true;},
  data=>{data.response_kind='maintenance';},
  data=>{data.response_kind='review';},
]) {
  const data=structuredClone(result); edit(data);
  assert.equal(History.taskNotePost(data),null,'Missing, stale, unrelated, partial or maintenance evidence cannot confirm this note');
}
const idvBody='Customer Type: Agent\nFinal HAS: Allow\nIDV Passed: Y\nVerified via: ID / Agent Credentials\nRed Flags: None\nNotes:';
const idv={...receipt,note_id:'synthetic-idv',body_sha256:hash(idvBody),body:idvBody};
const onlyIdv={...result,note_receipts:[idv],escalation_evidence:{posted_notes:[idv],observed_notes:[idv],note_targets:[idv]}};
assert.equal(History.taskNotePost(onlyIdv),null,'The IDV note does not settle the separate XA call note');
const first = run('first',{...onlyIdv,status:'needs_input',needs_input:true,input_question:'What did you advise?',
  result:'IDV note: posted.\nXA note: pending.\nWhat did you advise?'});
const next = run('next',result,{createdAt:2000,updatedAt:2000});
const checks = (...runs) => History.workflowChecks(History.build(runs)[0]).map(check=>check.label);
assert.deepEqual(checks(first),['IDV note posted']);
assert.deepEqual(checks(first,next),['IDV note posted','Post-call note posted']);
assert.equal(History.pendingOutcome(first.data).headline,'Post-call note pending');
assert.equal(History.needsAttention(History.build([first])[0]),true);
const together = structuredClone(result);
together.note_receipts.push(idv);
for (const field of ['posted_notes','observed_notes','note_targets']) together.escalation_evidence[field].push(idv);
assert.deepEqual(checks(run('both',together)),checks(first,next),'Call details supplied up front also produce two receipts');
together.escalation_evidence.observed_notes=[idv];
assert.deepEqual(checks(run('partial',together)),['IDV note posted'],'A missing call-note readback cannot inherit IDV success');
for (const change of [
  item=>item.data.task_workflow_id='unrelated',
  item=>item.createdAt=3000,
  item=>item.data.needs_input=false,
  item=>item.data.note_receipts=[],
  item=>item.data.escalation_evidence.observed_notes=[],
  item=>item.data.escalation_evidence.note_targets=[],
  item=>item.data.escalation_evidence.observed_notes=[{...idv,body:'edited'}],
  item=>item.data.source_refresh_required=true,
  item=>item.data.response_kind='maintenance',
  item=>item.data=JSON.parse(JSON.stringify(item.data).replaceAll('synthetic-caller','other-caller'))
]) {
  const prior=structuredClone(first);change(prior);
  assert.deepEqual(History.verificationNotes(next,[prior,next]),{idv:false,xa:true});
}
const edited=structuredClone(next);
edited.data.escalation_evidence.observed_notes.push({...idv,body:'edited',body_sha256:hash('edited')});
assert.deepEqual(checks(first,edited),['Note posted']);
assert.deepEqual(checks(first,run('intervening',{...result,response_kind:'note_action',note_action:'deleted',
  note_deletion:{note_id:idv.note_id}},{createdAt:1500,updatedAt:1500}),next),['Note posted']);
const prose={...result,note_receipts:[],escalation_evidence:{},result:'Case closed. IDV and XA notes posted and verified.'};
assert.deepEqual(History.workflowChecks(History.build([run('prose',prose)])[0]),[],'Prose is not evidence');
const pending={...result,needs_input:true,input_question:'Which email should be kept?',status:'needs_input'};
const blocked=History.build([run('pending',pending)])[0];
assert.equal(History.workflowChecks(blocked)[0].label,'Note posted');
assert.equal(History.needsAttention(blocked),true,'The posted note does not erase an independent question');
assert.match(History.pendingOutcome(pending).question,/Which email/);
const idvPending={...result,result:'IDV note: created, but readback is unconfirmed.\nXA note: posted and verified.'};
assert.ok(History.pendingOutcome(idvPending),'A confirmed XA post does not settle the separate IDV note');
assert.equal(History.build([run('idv-pending',idvPending)])[0].status,'Needs attention');
const other=History.build([run('unrelated',{...result,task_workflow_id:'other-task',note_receipts:[],escalation_evidence:{}}),run('posted')]);
assert.equal(History.workflowChecks(other.find(item=>item.key==='workflow:other-task')).length,0,'No cross-workflow receipt transfer');
const later=History.build([run('posted'),run('followup',{...result,note_receipts:[],escalation_evidence:{},needs_input:true,
  input_question:'What changed?',status:'needs_input'},{updatedAt:2000})])[0];
assert.equal(History.workflowChecks(later)[0].label,'Earlier note posted','A newer question cannot be presented as already posted');
const merge=History.build([run('merge',{...result,route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'merge-task'})])[0];
assert.equal(History.workflowChecks(merge)[0].label,'Note posted','Retained operational notes share the display path');
assert.notEqual(merge.workflows.find(item=>item.category==='merges').confirmed,true,'A note alone never proves a separate merge');
console.log('PASS: receipt/readback-backed XA note under verification and retained tasks; no prose, IDV-only, wrong-caller, stale, partial-target or cross-workflow success; pending questions and original identity preserved.');
