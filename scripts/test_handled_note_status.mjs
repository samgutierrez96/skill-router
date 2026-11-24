// Pure synthetic display model: handled disposition is not a posting outcome.
import assert from 'node:assert/strict';
import History from '../history-view.js';

for (const route of ['xa-notes','xa-quick-slack']) {
  const original={id:'original',route,state:'finished',query:'Synthetic caller',createdAt:10,updatedAt:20,
    ...(route==='xa-quick-slack'?{workflowId:'original-flow'}:{}),
    data:{status:'partial',route,result:'Which email should remain primary?',needs_input:true,
      ...(route==='xa-notes'?{task_post_requested:true,notes_chat:{id:'session',call_id:'call'}}
        :{workflow_id:'original-flow',workflow:{stage:'integration_blocked'}})}};
  const origin=History.originalWorkflowId(original);
  const done={id:'done',route,state:'finished',createdAt:30,updatedAt:40,origin_workflow_id:origin,
    data:{status:'finished',route,response_kind:'local_completion',result:'Marked done by you.'}};
  const preferences={[origin]:{closed:true,handled:{requests:{original:20,done:40}}}};
  const runs=[original,done];
  assert.equal(History.handledNoteTarget(original,runs,preferences),done,'Opening an older turn still checks the handled conversation');
  assert.equal(History.canCheckNoteStatus(done,runs,preferences),true);
  assert.equal(History.canCheckNoteStatus(done,runs,{}),false,'A marker alone is not current handled authority');
  const before=JSON.stringify([runs,preferences]);
  const observed={...done,data:{...done.data,note_observation:{version:1,request_id:'done',request_version:40,
    origin_workflow_id:origin,checked_at:100,state:'confirmed',read_only:true,related:true,
    source_request_id:'other',source_workflow_id:'notes:another',
    receipt:{note_id:'posted-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'a'.repeat(64)}}}};
  assert.equal(History.noteObservationRefresh(done,observed),true,'Observation has a separate clock, not a new work version');
  const row=History.build([original,observed],[],preferences)[0];
  assert.equal(History.handled(row),true);
  assert.equal(row.status,'Handled by you');
  assert.equal(History.needsAttention(row),false);
  assert.deepEqual(History.workflowChecks(row).map(item=>item.label),['Matching note verified · Another conversation']);
  assert.equal(row.workflows.find(item=>item.category==='notes').confirmed,true);
  assert.equal(History.canCheckNoteStatus(observed,[original,observed],preferences),false);
  assert.equal(JSON.stringify([runs,preferences]),before,'Rendering never rewrites stored work or closure');
  for (const changes of [{id:'foreign'}, {updatedAt:41}, {origin_workflow_id:'notes:other'},
    {state:'running'}, {data:{...observed.data,result:'Overwritten original'}},
    {data:{...observed.data,note_observation:{...observed.data.note_observation,request_version:41}}}]) {
    assert.equal(History.noteObservationRefresh(done,{...observed,...changes}),false,'Changed/stale/foreign metadata cannot replace a result');
  }
  const unconfirmed={...done,data:{...done.data,note_observation:{...observed.data.note_observation,state:'unconfirmed',receipt:undefined}}};
  assert.equal(History.noteObservationRefresh(done,unconfirmed),true);
  const unknown=History.build([original,unconfirmed],[],preferences)[0];
  assert.equal(unknown.workflows.find(item=>item.category==='notes').status,'Posting not verified');
  assert.equal(History.workflowChecks(unknown).length,0);
  assert.equal(History.handled(unknown),true);
  assert.equal(History.build([original,done],[],preferences)[0].workflows.find(item=>item.category==='notes').status,'Posting not verified');
  const legacyPrefs={[origin]:{handled:{requests:{original:20}}}};
  assert.equal(History.handledNoteTarget(original,[original],legacyPrefs),original,'Legacy Mark handled uses the same read-only path');
  assert.equal(History.handledNoteTarget(done,[original,{...done,state:'running'}],preferences),null);
  if (route==='xa-quick-slack') {
    const sent={...original,data:{...original.data,workflow:{stage:'slack_sent',slack_url:'https://example.slack.com/archives/CTEST/p1234567890123456'}}};
    const sentRow=History.build([sent,observed],[],preferences)[0];
    assert.deepEqual(History.workflowChecks(sentRow).map(item=>item.action),['slack','note'],'Its own recorded Slack receipt stays separate');
    assert.equal(original.data.workflow.stage,'integration_blocked','A matching note never mutates the Slack blocker');
  }
}
console.log('PASS: Notes/Escalations handled disposition, separate exact-note observations, legacy history, independent outcomes and immutable version guards.');
