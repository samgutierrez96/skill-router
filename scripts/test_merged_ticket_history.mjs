// Pure display projection. No state, browser or customer tools.
import assert from 'node:assert/strict';
import History from '../history-view.js';
const ids=['5123456','5123457','5123458'];
const chats=ids.map((ticket_id,index)=>({ticket_id,updated:index+1,running:false,turns:[{role:'user',text:'Saved conversation '+ticket_id}]}));
const receipt=(source,target,follow='decision')=>({state:'completed',approval_id:source,selection:{ticket_id:source,source_ticket_id:source,target_ticket_id:target},
  result:{status:'completed',source_ticket_id:Number(source),target_ticket_id:Number(target),source_status:'closed',private_reciprocal_notes_verified:true},follow_up:{state:follow}});
const build=receipts=>History.build([],chats,{},chats,{[ids[1]]:{status:'solved',label:'Solved'}},{},receipts);
const original=JSON.stringify(chats),rows=build([receipt(ids[0],ids[1])]),merged=rows.find(r=>r.ticketId===ids[1]);
assert.equal(rows.length,2);assert.equal(merged.mergedTicketIds.length,2);
assert.match(merged.searchText,/Saved conversation 5123456/);
assert.equal(History.needsAttention(merged),true,'Solved status is not a completed follow-up');
assert.match(merged.status,/Solved.*Reply pending/);
assert.equal(History.needsAttention(build([receipt(ids[0],ids[1],'done')]).find(r=>r.ticketId===ids[1])),false);
for(const invalid of [{...receipt(ids[0],ids[1]),state:'pending'},
  {...receipt(ids[0],ids[1]),result:{source_status:'closed'}},
  {...receipt(ids[0],ids[1]),result:{...receipt(ids[0],ids[1]).result,target_ticket_id:Number(ids[2])}}])assert.equal(build([invalid]).length,3);
assert.equal(build([receipt(ids[0],ids[1]),receipt(ids[0],ids[2])]).length,3,'Conflicting destinations never collapse a source');
assert.equal(build([receipt(ids[0],ids[1]),receipt(ids[1],ids[0])]).length,3,'Cyclic links fail closed');
assert.equal(build([receipt(ids[0],ids[1]),receipt(ids[1],ids[2])]).length,1,'Verified chains stay one conversation');
assert.equal(JSON.stringify(chats),original,'Stored transcripts are never rewritten');
console.log('PASS: verified-only merge grouping, pending follow-up despite Solved, searchable original history, independent tickets, conflicts, cycles and chains.');
