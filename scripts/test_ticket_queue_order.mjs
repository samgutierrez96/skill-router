// Synthetic display evidence only; no live tickets, model or browser connection.
import assert from 'node:assert/strict';
import History from '../history-view.js';

const at = Date.parse('2026-11-19T22:00:00Z');
const chat = (ticket_id, created_at, updated, status='open') => ({ticket_id,updated:updated/1000,
  inbox_summary:{subject:'Synthetic queue ticket',status,created_at,updated_at:new Date(updated).toISOString()},turns:[]});
const older=chat('5123456','2026-11-19T20:00:00Z',at+90000);
const newer=chat('5123457','2026-11-19T21:00:00Z',at);
const statuses={'5123456':{status:'open',label:'Open'},'5123457':{status:'open',label:'Open'}};
const layout=History.createSidebarLayout();
const rows=(runs=[],metadata=statuses,history=[older,newer],activity={})=>layout(History.build(runs,history,{},history,metadata,activity));
const ids=items=>items.map(row=>row.ticketId);
assert.deepEqual(ids(rows()),['5123457','5123456'],
  'Both verified open tickets join the waiting queue, longest wait first');
const draft={id:'synthetic-draft',ticketId:'5123456',route:'zendesk',state:'finished',
  createdAt:at-1000,updatedAt:at+120000,data:{status:'finished',result:'Synthetic draft'}};
assert.deepEqual(ids(rows([draft])),['5123457','5123456'],'A local draft never re-orders its own ticket');
assert.equal(History.activityTime(rows([draft]).find(row=>row.ticketId==='5123456')),
  Date.parse(older.inbox_summary.updated_at),
  'Local draft completion cannot manufacture queue recency');
const staleList=[{...older,inbox_summary:{subject:'Synthetic older list'}},newer];
const retainedRows=layout(History.build([draft],staleList,{},[older,newer],statuses));
assert.deepEqual(ids(retainedRows),['5123456','5123457'],
  'A thin list response cannot erase retained creation evidence, which still ages the wait');
assert.equal(History.waitTime(retainedRows[0]),Date.parse('2026-11-19T20:00:00Z'),
  'Without a Zendesk timestamp the wait ages from the retained creation evidence');
for (const status of ['solved','closed']) {
  const solved={...statuses,'5123456':{status,label:status,updatedAt:new Date(at+180000).toISOString()}};
  const result=rows([draft],solved);
  const solvedRow=result.find(row=>row.ticketId==='5123456');
  assert.deepEqual(ids(result),['5123457','5123456'],'A verified solve leaves the waiting queue; the open ticket keeps it');
  assert.equal(History.waitingOnPerson(solvedRow),false,'A verified solve ends the wait');
  assert.equal(History.activityTime(solvedRow),at+180000,'The row reports the solve time Zendesk supplied');
  assert.equal(solvedRow.sidebarGroup,History.dateGroup(at+180000),'Solved work keeps a date heading, not an archive section');
  const stale=rows([draft],{...solved,'5123456':{...solved['5123456'],stale:true}});
  assert.deepEqual(ids(stale),ids(result),'A reloaded solve hint keeps the same placement');
  assert.equal(History.activityTime(stale.find(row=>row.ticketId==='5123456')),at+180000,
    'A reloaded solve hint keeps the solve time instead of the customer message time');
  assert.equal(History.activityTime({...solvedRow,ticketStatus:{status,updatedAt:'not-a-time'}}),
    Date.parse(older.inbox_summary.updated_at),'An unusable timestamp still falls back to the saved inbox summary');
  assert.equal(History.ticketResolved(stale.find(row=>row.ticketId==='5123456')),false,'Sort hints never establish confirmed completion');
}
// A stale 'open' hint cannot recreate waiting priority either: only a live read
// establishes that Zendesk is waiting on an agent.
const staleOpen=rows([draft],{'5123456':{status:'open',stale:true},'5123457':statuses['5123457']});
assert.deepEqual(ids(staleOpen),['5123457','5123456'],'A reloaded open hint cannot re-create waiting priority');
assert.equal(History.awaitingAgent(staleOpen.find(row=>row.ticketId==='5123456')),false,'Only a live read establishes the waiting queue');
const reply={available:true,reply_received:true,incoming_id:101,incoming_at:'2026-11-19T21:30:00Z'};
const replied=rows([draft],statuses,[older,newer],{'5123456':reply});
assert.deepEqual(ids(replied),['5123456','5123457'],'An unanswered customer message ages its ticket from the message itself');
assert.equal(History.waitTime(replied[0]),Date.parse('2026-11-19T21:30:00Z'),'The waiting queue ages from the customer message');
assert.equal(History.waitingOnPerson({...replied[0],ticketStatus:{status:'solved'}}),false,
  'A verified solve ends the wait even when the last public message was the customer\u2019s');
const legacy={...older,inbox_summary:{subject:'Synthetic legacy ticket',status:'open'}};
const legacyRun={...draft,createdAt:at-3600000};
const legacyRows=rows([legacyRun],statuses,[legacy,newer]);
assert.equal(History.activityTime(legacyRows.find(row=>row.ticketId===older.ticket_id)),legacyRun.createdAt,
  'Existing saved records use their earliest retained start, not the latest completion');
const before=JSON.stringify({older,newer,draft,statuses});
assert.deepEqual(ids(rows([draft],statuses,[newer,older])),['5123457','5123456'],'Input order cannot determine queue order');
assert.equal(JSON.stringify({older,newer,draft,statuses}),before,'Ordering never modifies source records');

// A post-solve handoff should not compete with the current inbox, even when
// a customer replies. The original time survives refreshes and a tab reload.
const saved = new Map();
const storage = {getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
const iso = ms=>new Date(ms).toISOString();
const solvedAt=at+180000, reassignedAt=at+86400000;
let state={status:'solved',label:'Solved',updated_at:iso(solvedAt)};
const makeTracker=()=>History.createStatusTracker({storage,now:()=>reassignedAt+100000,changed:()=>{},
  request:async()=>({status:'finished',tickets:[{ticket_id:older.ticket_id,available:true,...state}]})});
let tracker=makeTracker();
const refresh=()=>tracker.refresh([older.ticket_id],true);
const activity={[older.ticket_id]:{...reply,incoming_at:iso(reassignedAt+30000)}};
const call={id:'later',route:'xa-notes',state:'finished',createdAt:solvedAt+5000,updatedAt:solvedAt+5000};
const timeline=()=>rows([call],{...statuses,...tracker.snapshot()},[older,newer],activity);
await refresh();
assert.equal(History.activityTime(rows([],tracker.snapshot()).find(r=>r.ticketId===older.ticket_id)),solvedAt);
state={status:'open',label:'Open',ownership:'elsewhere',updated_at:iso(reassignedAt)};
await refresh();
const checkHandoff=()=>{
  const list=timeline(), row=list.at(-1);
  assert.deepEqual(list.map(r=>r.key),['ticket:5123457','notes:later','ticket:5123456']);
  assert.equal(History.activityTime(row),solvedAt);
  assert.equal(History.group(row,reassignedAt),'Yesterday');
  assert.equal(History.needsResponse(row),false);
  assert.equal(History.ticketResolved(row),false);
  assert.equal(History.waitRank(row),0);
  assert.equal(History.waitingOnPerson({...row,childQuestion:true}),true,'Independent workflow questions still need attention');
};
checkHandoff();
tracker=makeTracker();
checkHandoff();
await refresh();
checkHandoff();
state={...state,available:false};
await refresh();
checkHandoff();
const handoff=state;
state={status:'solved',label:'Solved',updated_at:iso(reassignedAt+40000)};
await refresh();
assert.equal(History.activityTime(timeline().at(-1)),solvedAt,'A later solve by another agent does not move our history');
state={...handoff,available:true,ownership:'yours'};
await refresh();
assert.equal(timeline()[0].ticketId,older.ticket_id,'Reassignment restores the unanswered reply to the top queue');
assert.equal(History.needsResponse(timeline()[0]),true);
assert.equal(History.activityTime(timeline()[0]),reassignedAt+30000);
saved.clear();
tracker=makeTracker();
state={...state,ownership:'elsewhere',prior_solve_at:iso(solvedAt)};
await refresh();
checkHandoff();
console.log('PASS: verified waiting queue oldest-first, solves dated at their solve time, stable local drafts, stale hints and legacy records.');
