// Display-only synthetic history. No runtime, customer records or connectors.
import assert from 'node:assert/strict';
import History from '../history-view.js';

const at = Date.UTC(2026,10,19,16);
const make = (id,route,data={},extra={}) => ({id,route,query:`Synthetic ${id}`,state:'finished',
  createdAt:at,updatedAt:at,seenAt:at,data:{route,status:'finished',...data},...extra});
const note = (id,data={},extra={}) => make(id,'xa-notes',{
  notes_chat:{id:`session-${id}`,call_id:id},...data},extra);
const fixtures = [
  ...Array.from({length:9},(_,i)=>note(`embedded-${i}`,{
    result:'Synthetic call note. Merged the duplicate accounts.',post_status:'posted',
    ...(i%2 ? {merge_receipt:{status:'completed',customer_url:`https://opshub.apps.opendoor.com/customers/synthetic-${i}`}} : {})})),
  ...Array.from({length:6},(_,i)=>note(`legacy-${i}`,{result:'Merged an account after reviewing the duplicate profiles.'})),
  make('merge-task','xa-admin-account-merge',{task_workflow_id:'merge-task',needs_input:true,input_question:'Which profile should be kept?'}),
  make('agent-task','agent-verification',{task_workflow_id:'agent-task',workflow_checkpoint:{version:1,state:'complete',summary:'Synthetic verified outcome.'}}),
  note('embedded-agent',{result:'Agent verification completed. OpsHub note posted.'}),
  make('ticket','zendesk',{result:'Synthetic response.'},{ticketId:'5123456'}),
  make('handoff','xa-quick-slack',{workflow_id:'handoff',ticket_escalation:{ticket_id:'5123456',context_version:'synthetic-version'},
    status:'needs_input',needs_input:true,result:'Synthetic escalation blocked. Confirm the destination.',
    workflow:{stage:'needs_input',question:'Which destination?',posted_note:{note_id:'synthetic-note'}}}),
  note('caller',{result:'Synthetic caller note.'}),
  make('caller-handoff','xa-quick-slack',{workflow_id:'caller-handoff',
    workflow_switch:{request_id:'caller',call_id:'caller',chat_id:'session-caller'},
    workflow:{stage:'drafted',draft_id:'synthetic-draft'},result:'Synthetic escalation draft.'}),
  note('unrelated',{result:'Ticket #5123456 is mentioned, but this is another caller. Do not merge accounts.'}),
  note('maintenance',{response_kind:'maintenance',result:'Save guidance about account merges and agent verification.'}),
];
const before = JSON.stringify(fixtures);
const rows = History.build(fixtures);
const merged = History.filter(rows,'merges');
assert.equal(merged.length,16,'Nine embedded receipts, six legacy mentions and one standalone merge all count; no four-item cap');
assert.equal(History.filter(rows,'merges','legacy').length,6,'Search applies within workflow membership');
assert.equal(History.filter(rows,'merges','account merge').length,16,'Workflow aliases find nested and historical merges');
assert.equal(History.filter(rows,'verifications').length,2);
assert.equal(History.filter(rows,'all','verify agent').length,2);
for (const row of merged.filter(row=>row.key.startsWith('notes:embedded-'))) {
  assert.equal(row.category,'notes','Primary caller identity does not change');
  assert.equal(row.workflows.find(item=>item.category==='merges').status,'Completed');
  assert.equal(row.workflows.find(item=>item.category==='notes').status,'Posted');
}
for (const row of merged.filter(row=>row.key.startsWith('notes:legacy-'))) {
  const merge = row.workflows.find(item=>item.category==='merges');
  assert.equal(merge.status,'Mentioned · Not confirmed');
  assert.equal(merge.confirmed,false,'Prose is not a merge receipt');
}
assert.equal(rows.find(row=>row.key==='workflow:agent-task').status,'Verified outcome');
assert.equal(rows.find(row=>row.key==='notes:embedded-agent').workflows.find(item=>item.category==='verifications').confirmed,false,
  'Reported verification and note posting must not create receipts');
assert.equal(rows.find(row=>row.key==='workflow:merge-task').category,'merges');
assert.equal(rows.find(row=>row.key==='workflow:agent-task').category,'verifications');
assert.ok(History.filter(rows,'attention').some(row=>row.key==='workflow:merge-task'));

const ticket = rows.find(row=>row.ticketId==='5123456');
assert.equal(ticket.relatedWorkflows.length,1);
assert.equal(ticket.relatedWorkflows[0].key,'workflow:handoff');
assert.equal(ticket.runs.length,1,'Links never absorb another workflow execution or posting intent');
assert.ok(History.filter(rows,'escalations').some(row=>row.key===ticket.key));
const linkedMatch = History.filter([ticket],'all','destination')[0];
assert.equal(linkedMatch.match.relatedKey,'workflow:handoff');
assert.equal(linkedMatch.match.runId,'handoff','Search retains the exact originating request');
assert.equal(History.filter([ticket],'escalations')[0].match.runId,'handoff');
assert.equal(rows.some(row=>row.key==='workflow:handoff'),false,'The related escalation is not a second sidebar conversation');
assert.equal(ticket.subworkflows[0].key,'workflow:handoff','Its execution record is retained inside the ticket');
assert.equal(ticket.threadRuns.length,2,'One visible history includes both workflows without combining their sessions');
assert.equal(History.filter([ticket],'all')[0].match,null,'Normal opening still uses the latest original conversation');
assert.equal(rows.find(row=>row.key==='notes:caller').relatedWorkflows[0].key,'workflow:caller-handoff');
assert.equal(rows.find(row=>row.key==='notes:unrelated').relatedWorkflows.length,0,'Mentioned ticket IDs do not link callers');
assert.equal(rows.find(row=>row.key==='notes:unrelated').workflowCategories.includes('merges'),false,'A prohibition is not merge activity');
assert.equal(rows.find(row=>row.key==='notes:maintenance').workflowCategories.includes('merges'),false,'Source maintenance is not customer activity');
assert.equal(History.filter(rows,'other').length,0,'Merges and verification no longer disappear into Other');
const noMatch=History.build([make('negative-search','xa-quick-slack',{workflow_id:'negative-search',result:'Please confirm the synthetic match.'})]);
assert.equal(History.filter(noMatch,'all','no synthetic match').length,0,'Alias notes must not make an unrelated no search match');
assert.deepEqual(History.mentionedWorkflows('Agent verified info before the call note.'),[],
  'Ordinary caller-info verification is not the Agent verification workflow');
for (const statement of ['No escalation or work-order submission is verified.',
  'There was no escalation; only an OpsHub note was posted.',
  'This was not an escalation.', 'Escalation was not needed.', 'Escalation: none.']) {
  assert.equal(History.mentionedWorkflows(statement).includes('escalations'),false,
    'Negated escalation prose must not create a workflow: '+statement);
}
assert.equal(History.mentionedWorkflows('No escalation was needed earlier, but escalate this new issue.').includes('escalations'),true,
  'A real later request is not erased by a negated earlier reference');
const noteOnly=make('note-only-ticket','zendesk',{result:'No escalation or work-order submission is verified.'},
  {ticketId:'5123497'});
const noteOnlyBefore=JSON.stringify(noteOnly);
const noteOnlyRow=History.build([noteOnly],[],{},[{ticket_id:'5123497',
  opshub_note_status:{version:1,ticket_id:'5123497',context_version:'synthetic',origin_request_id:noteOnly.id,
    state:'confirmed',checked_at:at/1000,receipt:{note_id:'synthetic-note'}}}],
  {'5123497':{status:'solved',label:'Solved'}})[0];
assert.equal(noteOnlyRow.workflows.some(item=>item.category==='escalations'),false);
assert.equal(History.filter([noteOnlyRow],'escalations').length,0);
assert.equal(JSON.stringify(noteOnly),noteOnlyBefore,'The display fix never rewrites old draft text');
const solved=History.build(fixtures,[],{},[],{'5123456':{status:'solved',label:'Solved'}});
assert.ok(History.filter(solved,'attention').some(row=>row.key==='ticket:5123456'),
  'Solving the parent ticket does not clear the linked escalation blocker');

const latestNote=note('later',{notes_chat:{id:'session-embedded-0',call_id:'embedded-0'},result:'Synthetic next step.'},
  {updatedAt:at+1000});
const updated=History.build([...fixtures,latestNote]).find(row=>row.key==='notes:embedded-0');
assert.ok(updated.workflowCategories.includes('merges'),'A later Notes turn does not erase the earlier merge');
assert.equal(History.filter([updated],'merges')[0].match.runId,'embedded-0');
const plain=History.build([make('no-receipt','xa-admin-account-merge',{result:'The accounts were merged.'})])[0];
assert.equal(plain.status,'Outcome not confirmed','Finishing a worker is not verified merge completion');
assert.equal(JSON.stringify(fixtures),before,'Indexing and filtering never rewrite records or receipts');
const ambiguous = History.build([
  make('parent-a','zendesk',{}, {ticketId:'5123456'}),
  make('parent-b','zendesk',{}, {ticketId:'5123457'}),
  make('mixed-a','xa-quick-slack',{workflow_id:'mixed',ticket_escalation:{ticket_id:'5123456',context_version:'a'}}),
  make('mixed-b','xa-quick-slack',{workflow_id:'mixed',ticket_escalation:{ticket_id:'5123457',context_version:'b'}}),
]);
assert.ok(ambiguous.some(row=>row.key==='workflow:mixed'),'Ambiguous parentage stays separate; do not guess a ticket');
const orphan = History.build([make('orphan','xa-quick-slack',{workflow_id:'orphan',
  ticket_escalation:{ticket_id:'5123456',context_version:'old'}})]);
assert.equal(orphan.length,1,'A missing parent cannot make retained work disappear');
console.log('PASS: all embedded/legacy/standalone merges, independent evidence states, explicit related workflows, original-request search, dynamic filters and immutable history.');

// The original authorized note is gated on completed merge/cleanup by its
// owning skill. Do not demand a separate optional merge marker in history.
const merge = records => History.build(records)[0].workflows.find(item=>item.category==='merges');
for (const evidence of [{post_status:'posted'},{post_status:'already_posted'},
  {post_receipt:{note_id:'synthetic-post'}},{workflow:{stage:'complete',posted_note:{note_id:'synthetic-post'}}}]) {
  const records=[note('posted-merge',{result:'Merged the duplicate profiles.',...evidence})];
  const original=JSON.stringify(records);
  assert.equal(merge(records).status,'Completed');
  assert.equal(merge(records).confirmed,true);
  assert.equal(JSON.stringify(records),original,'A display completion does not synthesize a merge receipt or alter the note');
}
const first=note('sequence',{result:'Merge the duplicate profiles before posting the original note.'});
const post=note('sequence-post',{notes_chat:{id:'session-sequence',call_id:'sequence'},
  result:'Original note finished.',post_status:'posted',post_receipt:{note_id:'synthetic-original'}},{updatedAt:at+1000});
assert.equal(merge([first,post]).status,'Completed','The retained merge can finish in a later post turn');
const later=note('sequence-later',{notes_chat:{id:'session-sequence',call_id:'sequence'},
  result:'Merge another duplicate profile.',status:'needs_input',needs_input:true},{updatedAt:at+2000});
assert.equal(merge([first,post,later]).confirmed,false,'An earlier post does not confirm a new merge');
assert.equal(merge([first,post,{...later,data:{...later.data,post_receipt:{note_id:'synthetic-original'}}}]).confirmed,false,
  'A carried-forward old note receipt cannot confirm a newer merge');
assert.notEqual(merge([note('blocked-merge',{result:'Account merge blocked. Cleanup pending.',post_status:'posted',status:'partial'})]).status,'Completed',
  'A concrete contradictory merge blocker remains visible');
assert.notEqual(merge([note('draft-merge',{result:'Merged duplicate profiles. OpsHub note posted.'})]).status,'Completed',
  'A note described as posted in prose is not a recorded post');
console.log('PASS: original posted note completes its retained merge without an extra marker; older/unrelated posts, draft prose and concrete blockers cannot complete newer work.');
