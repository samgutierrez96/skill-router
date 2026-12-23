// Pure synthetic projection only. No operational reads, writes or connectors.
import assert from 'node:assert/strict';
import History from '../history-view.js';
const workflow='synthetic-unattempted';
const note='```\nProperty Address: 123 Example St\n\nReason for Call: Agent called.\n\nCustomer Concerns: Final Offer.\n\nSolution Offered: Prepared an escalation.\n\nFollow Up Link:\n```';
const row={id:'failed',route:'xa-quick-slack',workflowId:workflow,state:'finished',createdAt:2,
  data:{status:'partial',route:'xa-quick-slack',workflow_id:workflow,result:note,
    post_recovery_required:true,post_completion_failure:{phase:'slack_verification',write_attempted:false},
    workflow:{stage:'blocked',draft_id:'synthetic-draft',post_completion_version:'synthetic-version',blocker_code:'reported_blocker'}}};
const frozen=JSON.stringify(row);
assert.equal(History.unattemptedEscalationPost(row,[row]),true);
const snapshot=structuredClone(row);snapshot.data.post_completion_failure.phase='saved_note_check';
assert.equal(History.unattemptedEscalationPost(snapshot,[snapshot]),true);
const access=structuredClone(row);
access.data.execution_mode='direct-post-completion';
access.data.post_completion_failure.phase='connector_access';
access.data.result+='\n\nBlocked: Connector access could not be established. The saved note could not be completed directly. No note was posted. Use Verify current state to resolve the missing or changed evidence.';
const draft={...structuredClone(row),id:'draft',createdAt:1,data:{workflow_id:workflow,
  workflow:{stage:'drafted',draft_id:'synthetic-draft',post_completion_version:'synthetic-version'}}};
assert.equal(History.unattemptedEscalationPost(access,[access,draft]),true);
assert.doesNotMatch(History.pendingOutcome(access.data).detail,/Use Verify current state/);
assert.match(History.pendingOutcome(access.data).detail,/Connector access.*No note was posted/);
for (const edit of [
  (a,d)=>d.data.workflow.draft_id='other',
  (a,d)=>d.data.workflow.post_completion_version='older',
  (a,d)=>d.data.post_receipt={note_id:'prior'},
  a=>a.data.post_completion_failure.write_attempted=true,
  a=>delete a.data.execution_mode,
  a=>a.data.continuation_blocked='unconfirmed_note_attempt',
  a=>a.data.blockers=['opshub_auth_expired'],
  a=>a.data.workflow.question='Which caller?',
]) {
  const a=structuredClone(access),d=structuredClone(draft);edit(a,d);
  assert.equal(History.unattemptedEscalationPost(a,[d,a]),false);
}
for(const [label,edit] of [
  ['prose only',r=>{delete r.data.post_completion_failure;r.data.result+='\nNo note was posted.';}],
  ['unknown write',r=>delete r.data.post_completion_failure.write_attempted],
  ['write attempted',r=>r.data.post_completion_failure.write_attempted=true],
  ['connector access without bound draft',r=>r.data.post_completion_failure.phase='connector_access'],
  ['write phase',r=>r.data.post_completion_failure.phase='note_submission'],
  ['unknown phase',r=>r.data.post_completion_failure.phase='unknown'],
  ['cancelled',r=>r.data.status='cancelled'],
  ['running',r=>r.state='running'],
  ['source changed',r=>r.data.source_refresh_required=true],
  ['other recovery',r=>r.data.recovery_required=true],
  ['access blocker',r=>r.data.blockers=['opshub_auth_expired']],
  ['question flag',r=>r.data.needs_input=true],
  ['identity question',r=>r.data.workflow.question='Which caller?'],
  ['unparsed question',r=>r.data.result+='\nWhich caller?\n- Alex\n- Taylor'],
  ['maintenance',r=>r.data.response_kind='maintenance'],
  ['review',r=>r.data.response_kind='review'],
  ['other route',r=>r.route='xa-notes'],
  ['different workflow',r=>r.workflowId='unrelated'],
  ['missing retained version',r=>delete r.data.workflow.post_completion_version],
  ['missing confirmed draft',r=>delete r.data.workflow.draft_id],
  ['missing note',r=>r.data.result='No note was posted.'],
  ['incomplete note',r=>r.data.result=note.replace('Customer Concerns:','Other:')],
  ['posted note',r=>r.data.workflow.posted_note={note_id:'synthetic-note'}],
  ['posted notes',r=>r.data.workflow.posted_notes=[{note_id:'synthetic-note'}]],
  ['note receipt',r=>r.data.note_receipts=[{note_id:'synthetic-note'}]],
  ['confirmed status',r=>r.data.note_status={version:1,state:'confirmed'}],
]){
  const changed=structuredClone(row);edit(changed);
  assert.equal(History.unattemptedEscalationPost(changed,[changed]),false,label);
}
const later={...structuredClone(row),id:'later',createdAt:3};
assert.equal(History.unattemptedEscalationPost(row,[row,later]),false,'Historical controls do not post');
const earlier={...structuredClone(row),id:'earlier',createdAt:1};
earlier.data.post_completion_failure.write_attempted=true;
assert.equal(History.unattemptedEscalationPost(row,[earlier,row]),false,'Prior uncertain write needs verification');
const unrelated={...structuredClone(earlier),workflowId:'other',data:{...earlier.data,workflow_id:'other'}};
assert.equal(History.unattemptedEscalationPost(row,[unrelated,row]),true,'Unrelated workflow cannot supply evidence');
assert.equal(JSON.stringify(row),frozen,'Projection never rewrites saved history');
console.log('PASS: self-service note recovery requires positive no-write metadata, latest original workflow, retained note/draft/version and no independent blockers or receipts.');
