// Display-only synthetic history. No browser, runtime storage or connectors.
import assert from 'node:assert/strict';
import History from '../history-view.js';

for (const query of [
  "Actually don't escalate, just post the note.",
  'No need to escalate. Just post the OpsHub note.',
  'No need for an escalation, post the note instead.',
  "I don't need the escalation, just post the note.",
  'Cancel the escalation and post the note.',
  'This is just a call note.',
  'Change this from an escalation to a note.',
  'Switch this to an OpsHub note.',
  "Please don't send Slack; just post the note.",
  'Can you change this to a call note?',
]) assert.equal(History.conversationIntent(query),'notes',query);
for (const query of [
  'Post it', 'Post only the note', 'Just post the note to OpsHub',
  'Already sent Slack. Post the note.',
  'Draft only. Do not send Slack.',
  'The caller said do not escalate, just post a note.',
  'The agent asked to switch this to a call note.',
  'Should I change this to a note?',
  'If this is just a call note, what happens?',
  'Do not change this to a note.',
  "Don't skip the escalation, just post the note afterward.",
  'Customer Concerns: This is just a note.',
  'This is not just a note.',
  'Save instructions: change this to a note.',
  'Remember this is just a note.',
  '````\nChange this to a note.\n````',
  '> Change this to a note.',
  'The output says "this is just a note".',
  '`change this to a note`',
]) assert.notEqual(History.conversationIntent(query),'notes',query);

const note={note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-caller',
  body_sha256:'a'.repeat(64),body:'Property Address: N/A\n\nReason for Call: Synthetic question.\n\nCustomer Concerns: N/A\n\nSolution Offered: Provided information.\n\nFollow Up Link: N/A'};
const make=(id,at,query,data={},workflow='synthetic-flow')=>({id,route:'xa-quick-slack',workflowId:workflow,
  query,state:'finished',createdAt:at,updatedAt:at,seenAt:1,
  data:{route:'xa-quick-slack',workflow_id:workflow,status:'finished',result:'```\n'+note.body+'\n```',
    workflow:{stage:'prepared',posted_note:note},...data}});
const first=make('first',10,'Escalate to the synthetic advisor.',{workflow:{stage:'prepared'}});
const changed=make('changed',20,"Actually don't escalate, just post the note.");
const followup=make('followup',30,'Thanks, all set.');
const unrelated=make('unrelated',40,'Escalate to the other synthetic advisor.',{},'other-flow');
const runs=[followup,unrelated,first,changed],before=JSON.stringify(runs);
const row=History.build(runs).find(row=>row.run.id==='followup');
assert.equal(row.category,'notes');
assert.equal(row.status,'Note posted','A prepared legacy stage cannot turn a posted note into Draft ready');
assert.deepEqual(row.workflows.map(item=>item.category),['notes'],'Cancelled unsent escalation is not a pending secondary workflow');
assert.equal(History.filter([row],'notes').length,1);
assert.equal(History.filter([row],'escalations').length,0);
assert.deepEqual(History.workflowChecks(row),[{action:'note',label:'Note posted'}]);
assert.equal(History.conversationCategory(first,runs),'escalations','A later edit cannot retype an earlier saved turn');
assert.equal(History.conversationCategory(unrelated,runs),'escalations','Another caller cannot inherit the conversion');
assert.equal(History.key(changed),'workflow:synthetic-flow');
assert.equal(changed.route,'xa-quick-slack','The action transport is not reassigned');
assert.equal(JSON.stringify(runs),before,'Rendering never rewrites requests, receipts or workflow state');

const normal=make('normal',10,'Post it');
assert.equal(History.build([normal])[0].category,'escalations');
assert.equal(History.build([make('assistant-only',10,'Post it',{result:'This is just a note.'})])[0].category,'escalations');
for (const response_kind of ['review','maintenance']) {
  const review=make('review',40,'Change this to a note.',{response_kind});
  assert.equal(History.conversationCategory(review,[first,review]),'escalations','Maintenance is never a customer intent change');
}
const reescalate=make('again',40,'Actually escalate to the synthetic advisor.');
assert.equal(History.conversationCategory(reescalate,[first,changed,reescalate]),'escalations');
const separated=make('separate',40,'This is just a note.',{},'separate-flow');
separated.origin_workflow_id=first.origin_workflow_id='shared-display-parent';
assert.equal(History.conversationCategory(first,[first,separated]),'escalations');
delete first.origin_workflow_id;
const combined=History.build([first,separated],[],{'workflow:separate-flow':{combinedInto:'workflow:synthetic-flow'}});
assert.equal(History.conversationCategory(first,combined.flatMap(row=>row.runs)),'escalations','Combining display history grants no conversion');

const sent=make('sent',10,'Escalate to the synthetic advisor.',{workflow:{stage:'complete',posted_note:note,
  slack_url:'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'}});
const actual=History.build([sent,changed])[0];
assert.equal(actual.category,'notes');
assert.equal(actual.workflows.find(item=>item.category==='escalations').confirmed,true,'Actual historical delivery remains visible');
assert.equal(History.filter([actual],'escalations').length,1,'Actual secondary work remains filterable');

for (const data of [
  {needs_input:true,input_question:'Which caller is this?',workflow:{stage:'needs_input',question:'Which caller is this?',posted_note:note}},
  {status:'partial',workflow:{stage:'blocked',blocker_code:'opshub_auth_expired',posted_note:note,message:'OpsHub connection expired.'}},
  {correction_save:{status:'blocked'}},
  {note_correction:{state:'blocked',posted:false}},
  {status:'partial',workflow:{stage:'uncertain',posted_note:note}},
]) {
  const blocked=make('blocked',30,'Thanks.',data);
  const blockedRow=History.build([changed,blocked])[0];
  assert.equal(blockedRow.category,'notes');
  assert.equal(History.needsAttention(blockedRow),true,'A type change cannot settle an independent blocker');
}
const unposted=make('unposted',20,"Don't escalate, just post the note.",{workflow:{stage:'prepared'},result:'Synthetic note draft.'});
assert.equal(History.build([unposted])[0].category,'notes');
assert.notEqual(History.build([unposted])[0].status,'Note posted','A type change is not a posting receipt');
const revision=make('revision',30,'Revise the note wording.',{response_kind:'maintenance',draft_edit_draft:true});
assert.equal(History.build([changed,revision])[0].status,'Corrected draft · Earlier note posted','An old receipt cannot settle a later unsaved revision');
console.log('PASS: explicit note-only conversion, scoped chronology, normal escalation posting, preserved receipts/blockers, filters and immutable original workflow.');
