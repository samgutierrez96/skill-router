import assert from 'node:assert/strict';
import History from '../history-view.js';
const run=(id,workflow,time,data={})=>({id,workflowId:workflow,route:'xa-quick-slack',
  state:'finished',createdAt:time,updatedAt:time,query:'Same synthetic subject',data:{status:'partial',needs_input:true,...data}});
const old=run('old','original',100), done=run('done','replacement',200,{status:'finished',needs_input:false});
const original=JSON.stringify([old,done]);
assert.equal(History.build([old,done]).length,2,'Subject similarity does not establish one call');
const prefs={'workflow:original':{combinedInto:'workflow:replacement'},
  'workflow:replacement':{handled:{requests:{old:100,done:200}}}};
let rows=History.build([old,done],[],prefs);
assert.equal(rows.length,1); assert.equal(rows[0].runs.length,2);
assert.equal(rows[0].status,'Handled by you');
assert.equal(History.activity(rows[0]),''); assert.equal(History.attentionReason(rows[0]),'');
assert.equal(History.key(old),'workflow:original','Grouping never substitutes an execution handle');
assert.equal(JSON.stringify([old,done]),original,'Stored requests/results are immutable');
for(const next of [run('new','replacement',300),{...old,updatedAt:301},
  {...done,state:'running'},{...done,updatedAt:302,data:{status:'error'}}]) {
  const inputs=next.id==='new'?[old,done,next]:[old,done].map(r=>r.id===next.id?next:r);
  const row=History.build(inputs,[],prefs)[0];
  assert.equal(History.handled(row),false,'New/changed work invalidates display resolution');
  assert.ok(History.activity(row),'New pending/working work returns an activity cue');
}
rows=History.build([old,done],[],{'workflow:original':{handled:{requests:{old:100}}}});
assert.equal(rows.length,2); assert.equal(History.handled(rows.find(r=>r.key==='workflow:replacement')),false);
const fix={...run('fix','separate',300),displayParentKey:'workflow:original'};
assert.equal(History.build([old,fix]).length,1,'Explicit correction lineage groups before completion');
assert.equal(History.key(fix),'workflow:separate');
console.log('PASS: explicit display grouping, immutable identities/receipts, handled state and new-work reopening.');
