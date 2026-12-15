import assert from 'node:assert/strict';
import HistoryView from '../history-view.js';

const receipt={note_id:'new-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-customer',body_sha256:'a'.repeat(64)};
const run={id:'repost',route:'xa-notes',state:'finished',createdAt:1000,updatedAt:1001,query:'Post it again.',
  data:{status:'partial',response_kind:'maintenance',result:'Synthetic retained note',
    notes_chat:{id:'chat',call_id:'call'},task_post_requested:true,
    note_correction:{state:'unconfirmed',action:'repost',post_request_id:'repost',body_sha256:receipt.body_sha256,posted:false}}};
assert.equal(HistoryView.canCheckNoteStatus(run,[run]),true);
for(const changes of [{action:'update'},{state:'submitting'},{post_request_id:'other'},{body_sha256:''}]) {
  const changed=structuredClone(run);Object.assign(changed.data.note_correction,changes);
  assert.equal(HistoryView.canCheckNoteStatus(changed,[changed]),false);
}
const blocked=structuredClone(run);blocked.data.correction_save={status:'blocked'};
assert.equal(HistoryView.canCheckNoteStatus(blocked,[blocked]),false);
const saved=structuredClone(run);saved.updatedAt=2000;
Object.assign(saved.data,{status:'finished',post_status:'posted',post_receipt:receipt,verified_request_id:'repost',
  note_status:{version:1,state:'confirmed',expected_updated_at:1001,source_request_id:'repost',original_result:run.data.result},
  notes_chat:{id:'chat',call_id:'call',attention:false},note_correction:{...run.data.note_correction,state:'posted',posted:true,receipt}});
assert.equal(HistoryView.confirmedNoteRefresh(run,saved),true);
assert.equal(HistoryView.noteCorrectionPresentation(saved.data).headline,'Corrected note posted');
assert.equal(HistoryView.canCheckNoteStatus(saved,[saved]),false);
assert.equal(HistoryView.workflowChecks({category:'notes',run:saved,runs:[saved]})[0].label,'Corrected note posted');
console.log('PASS: corrected reposts use read-only status recovery and accurate posted labels.');
