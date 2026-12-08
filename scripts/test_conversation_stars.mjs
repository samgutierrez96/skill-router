// Synthetic model and handler checks: no browser, model, connectors or real data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import History from '../history-view.js';

const at=Date.now()-90*86400000;
const runs=['xa-notes','xa-quick-slack','zendesk','xa-admin-account-merge','agent-verification','auto'].map((route,index)=>({
  id:'star-'+index,route,query:'Synthetic unusual '+route,state:'finished',createdAt:at+index,updatedAt:at+index,
  seenAt:null,...(route==='zendesk'?{ticketId:'5123456'}:{}),data:{status:'partial',result:'Synthetic retained example.'}
}));
const before=JSON.stringify(runs), plain=History.build(runs);
const preferences=Object.fromEntries(plain.map(row=>[row.key,{starred:true}]));
const rows=History.build(runs,[],preferences);
assert.equal(History.labels.starred,'Starred');
assert.equal(History.filter(rows,'starred').length,6,'Old calls in every workflow remain bookmarked');
assert.deepEqual(rows.map(row=>row.key),plain.map(row=>row.key),'Stars do not reorder attention or waiting queues');
assert.deepEqual(rows.map(row=>row.status),plain.map(row=>row.status),'Stars cannot imply completion');
assert.deepEqual(History.filter(rows,'attention').map(row=>row.key),History.filter(plain,'attention').map(row=>row.key));
assert.equal(History.filter(rows,'starred','unusual agent-verification').length,1);
assert.equal(History.filter(rows,'starred','not present').length,0);
assert.equal(History.filter(History.build(runs),'starred').length,0);
assert.equal(JSON.stringify(runs),before,'Display-only stars do not mutate runs, read flags or receipts');
assert.equal(History.build([runs[0]],[],{[History.key(runs[0])]:{starred:'true'}})[0].starred,false);
assert.equal(History.build([],[],{'ticket:5123498':{starred:true}},[{ticket_id:'5123498',updated:1,turns:[]}])[0].starred,true,
  'Retained tickets do not need an agent run to be bookmarked');

const ticket={...runs[2]}, child={...runs[1],id:'child',data:{status:'partial',workflow_id:'child',
  result:'Synthetic child escalation.',ticket_escalation:{ticket_id:ticket.ticketId,context_version:'synthetic'}}};
const childKey=History.key(child),ticketKey=History.key(ticket);
for(const prefs of [{[childKey]:{starred:true}},{[ticketKey]:{starred:true}},
  {[childKey]:{starred:true},[ticketKey]:{starred:true}}]) {
  const folded=History.build([ticket,child],[],prefs);
  assert.equal(folded.length,1);
  assert.equal(folded[0].starred,true,'A folded escalation keeps its bookmark visible on the ticket');
  assert.equal(History.filter(folded,'starred','child escalation').length,1);
  assert.deepEqual(new Set(folded[0].starredKeys),new Set(Object.keys(prefs)));
}
assert.equal(History.build([child],[],{[childKey]:{starred:true}})[0].starred,true,
  'An escalation bookmark survives the ticket leaving the local list');

// Exercise the actual click handler with delayed/out-of-order persistence.
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const handler=html.slice(html.indexOf('      async function toggleHistoryStar('),html.indexOf('      function chatBinding('));
const notices={},calls=[],pending=[];let renders=0;
const context=vm.createContext({
  document:{activeElement:null,querySelector:()=>notices},
  renderRequestActivity:()=>renders++,
  saveRequest:async(endpoint,payload)=>{
    assert.equal(endpoint,'chat-history');calls.push(payload);
    return await new Promise((resolve,reject)=>pending.push({resolve,reject}));
  },
});
vm.runInContext(`let historyPreferences={unrelated:{title:'Keep unsent work'}};
  const historyStarsPending=new Set();let historyMutationVersion=0;${handler}`,context);
const first=context.toggleHistoryStar(rows[0]);
await context.toggleHistoryStar(rows[0]);
assert.equal(calls.length,1,'Repeated clicks while saving cannot toggle twice');
assert.equal(calls[0].action,'set_starred');
assert.equal(calls[0].starred,false);
pending.shift().resolve({preferences:{[rows[0].key]:{starred:false},unrelated:{title:'Old stale title'}}});
await first;
assert.equal(vm.runInContext('historyPreferences.unrelated.title',context),'Keep unsent work');
assert.equal(vm.runInContext('historyMutationVersion',context),2,'Pending polls are invalidated before and after saving');
const failed=context.toggleHistoryStar(rows[1]);pending.shift().reject(Error('Synthetic disk failure'));await failed;
assert.match(notices.textContent,/Could not confirm.*disk failure/);
assert.equal(vm.runInContext('historyStarsPending.size',context),0);
assert.equal(vm.runInContext(`historyPreferences[${JSON.stringify(rows[1].key)}]`,context),undefined,
  'A failed save cannot paint a successful bookmark');
const oldServer=context.toggleHistoryStar(rows[2]);pending.shift().resolve({preferences:{}});await oldServer;
assert.match(notices.textContent,/not confirmed saved/,'Missing persistence receipts are not success');
assert.ok(renders>=6);
console.log('PASS: cross-workflow stars, old/working/ticket groups, folded escalation bookmarks, search, no outcome/reorder/read changes, duplicate/failure/unconfirmed save guards.');
