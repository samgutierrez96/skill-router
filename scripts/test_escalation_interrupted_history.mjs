// Pure display projections. No history writes, models, browsers or connectors.
import assert from 'node:assert/strict';
import History from '../history-view.js';
const workflow='synthetic-interrupted';
const row=(id,createdAt,data,query,state='finished')=>({id,createdAt,route:'xa-quick-slack',workflowId:workflow,
  state,query,data:{route:'xa-quick-slack',workflow_id:workflow,status:'finished',...data}});
const original=row('draft',1,{result:'```text\nProperty Address: 123 Example St\n\nReason for Call: Seller called.\n\nCustomer Concerns: Final Offer.\n\nSolution Offered: Prepared an escalation.\n\nFollow Up Link:\n```',
  workflow:{stage:'integration_blocked',draft_id:'synthetic-draft'}},'Synthetic caller +1 202-555-0123; escalate to Example Advisor.');
const cancelled=row('cancelled',2,{status:'cancelled',turn_submitted:false,tool_receipts:{calls:[]},
  workflow:{stage:'uncertain'}},'Post OpsHub note','cancelled');
const checked=row('checked',3,{status:'partial',result:'No changes made.',workflow:{stage:'uncertain'}},'Verify current escalation');
const records=[original,cancelled,checked],before=JSON.stringify(records);
assert.equal(History.interruptedEscalationPost(checked,records),true);
assert.equal(History.interruptedEscalationPost(cancelled,[original,cancelled]),true);
assert.equal(History.interruptedEscalationPost(cancelled,records),false,'Historical controls cannot post');
for(const [label,edit] of [
  ['submitted write',rows=>rows[1].data.turn_submitted=true],
  ['unknown start',rows=>delete rows[1].data.turn_submitted],
  ['tool ran',rows=>rows[1].data.tool_receipts.calls=[{tool:'call_operation'}]],
  ['unrelated workflow',rows=>{rows[0].workflowId='unrelated';rows[0].data.workflow_id='unrelated';}],
  ['unrelated original chat',rows=>rows[0].origin_workflow_id='request:unrelated'],
  ['no prepared note',rows=>rows[0].data.result='Draft saved.'],
  ['no confirmed draft',rows=>delete rows[0].data.workflow.draft_id],
  ['posted receipt',rows=>rows[0].data.note_receipts=[{note_id:'synthetic-note'}]],
  ['known posted note',rows=>rows[2].data.workflow.posted_note={note_id:'synthetic-note'}],
  ['identity question',rows=>rows[2].data.workflow.question='Which caller is this?'],
  ['source changed',rows=>rows[2].data.source_refresh_required=true],
  ['uncertain action',rows=>rows[2].data.recovery_required=true],
  ['uncertain direct post',rows=>rows[2].data.post_recovery_required=true],
  ['running',rows=>rows[2].state='running'],
  ['other follow-up',rows=>rows[2].query='Change the recipient'],
  ['failed verification',rows=>rows[2].data.status='error'],
  ['later post attempt',rows=>rows.push(row('retry',4,{status:'error'},'Post OpsHub note'))],
]){
  const rows=structuredClone(records);edit(rows);
  assert.equal(History.interruptedEscalationPost(rows[2],rows),false,label);
}
assert.equal(JSON.stringify(records),before,'Projection never rewrites evidence');
console.log('PASS: interrupted note continuation only for its latest original workflow, no write attempt, complete retained note and confirmed draft; uncertain/posting/identity/stale guards retained.');
