// Synthetic display data only. No live browser, model, tickets or mutations.
import assert from 'node:assert/strict';
import History from '../history-view.js';
import Sync from '../ticket-inbox-sync.js';

const now = Date.parse('2026-11-18T22:00:00Z');
const layout = History.createSidebarLayout();
const note = {key:'notes:recent',category:'notes',updated:now,state:'finished'};
const ticket = {key:'ticket:5123456',ticketId:'5123456',category:'zendesk',updated:now-60000,
  state:'finished',ticketStatus:{status:'open'}};
const keys = rows => layout(rows).map(row=>row.key);
assert.deepEqual(keys([ticket,note]),[ticket.key,note.key],'A verified waiting ticket leads the aged queue');
const completed = {...ticket,updated:now+1000,ticketStatus:{status:'solved'}};
assert.deepEqual(keys([note,completed]),[ticket.key,note.key],'A ticket solved now sits at its solve time');
const incoming = {...ticket,key:'ticket:5123457',ticketId:'5123457',updated:now+2000};
assert.deepEqual(keys([completed,note,incoming]),[incoming.key,ticket.key,note.key],'Waiting work leads; a completed solve stays at its own time');
assert.deepEqual(keys([completed,incoming,{...note,updated:now+3000}]),[incoming.key,note.key,ticket.key],'Waiting work leads even later completions');
assert.deepEqual(keys([{...ticket,pinned:true},note]),[ticket.key,note.key],'Explicit pins still work');
const answered = {...ticket,key:'ticket:5123458',ticketId:'5123458',updated:now+9000,ticketStatus:{status:'solved'}};
assert.deepEqual(keys([incoming,answered]),[incoming.key,answered.key],'A solved ticket leaves the waiting queue at its solve time');
const replied = {...incoming,replyActivity:{available:true,reply_received:true,incoming_id:101,
  incoming_at:'2026-11-18T22:00:04Z'}};
assert.equal(keys([completed,replied])[0],incoming.key);
assert.equal(History.activityTime(replied),now+4000);
assert.equal(History.needsResponse(replied),true,'Chronological display does not clear pending replies');
// The queue mirrors the Zendesk inbox, so a live ticket activity time leads.
// Unusable, stale and unavailable reads never manufacture that recency.
assert.equal(History.activityTime({...ticket,ticketStatus:{status:'open',updatedAt:'2026-11-18T22:03:00Z',checkedAt:now}}),
  Date.parse('2026-11-18T22:03:00Z'),'A live ticket activity time leads the queue');
for (const updatedAt of ['invalid',null]) {
  assert.equal(History.activityTime({...ticket,ticketStatus:{status:'solved',updatedAt,checkedAt:now+90000}}),ticket.updated,
    'An unusable status timestamp cannot manufacture recency');
}
for (const flag of ['stale','unavailable']) {
  assert.equal(History.activityTime({...ticket,ticketStatus:{status:'solved',updatedAt:'2026-11-18T22:05:00Z',checkedAt:now,[flag]:true}}),
    Date.parse('2026-11-18T22:05:00Z'),'A '+flag+' hint keeps the solve time Zendesk already reported');
}
// Retention only ever replays a value Zendesk supplied for this ticket, so it
// cannot invent a newer time than the read itself returned.
assert.equal(History.activityTime({...ticket,updated:now+600000,
  ticketStatus:{status:'solved',updatedAt:'2026-11-18T22:05:00Z',checkedAt:now,stale:true}}),
  Date.parse('2026-11-18T22:05:00Z'),'A retained hint never adopts the local record time');
let clock=now+5000;
const tracker=History.createStatusTracker({now:()=>clock,changed:()=>{},request:async()=>({status:'finished',tickets:[{
  ticket_id:ticket.ticketId,available:true,label:'Solved',status:'solved',updated_at:'2026-11-18T22:00:05Z'}]})});
await tracker.refresh([ticket.ticketId]);
const run={id:'draft',ticketId:ticket.ticketId,route:'zendesk',state:'finished',updatedAt:now-60000};
const rows=()=>History.build([run],[],{},[],tracker.snapshot());
assert.equal(History.activityTime(rows()[0]),Date.parse('2026-11-18T22:00:05Z'),
  'The ticket’s own Zendesk activity time, not a local draft, drives queue recency');
clock+=60000;await tracker.refresh([ticket.ticketId],true);
assert.equal(History.activityTime(rows()[0]),Date.parse('2026-11-18T22:00:05Z'),'Repeated polling never manufactures activity');
const retained=History.build([], [{ticket_id:ticket.ticketId,updated:1}],{},[{ticket_id:ticket.ticketId,updated:now/1000,turns:[]}]);
assert.equal(retained[0].updated,now,'An older list cannot hide newer retained work');

// A slow comments endpoint must not block discovery of the next inbox page.
let release, began;
const blocked=new Promise(resolve=>{release=resolve;});
const started=new Promise(resolve=>{began=resolve;});
const painted=[],calls=[];
const sync=Sync.create({document:{hidden:false},changed:(_,data)=>painted.push(data.page),activityChanged:()=>{},
  request:async payload=>{
    calls.push(payload);
    if(payload.action==='activity') {
      began();await blocked;
      return {status:'finished',tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false}))};
    }
    const ticket_id=String(5123455+payload.page);
    return {status:'finished',page:payload.page,saved_tickets:[{ticket_id:'5123456'},{ticket_id:'5123457'}],
      tickets:[{ticket_id}],has_more:payload.page===1};
  }});
const refreshing=sync.sync();
await started;
for(let n=0;n<10;n++)await Promise.resolve();
assert.deepEqual(painted,[1,2],'All inbox pages paint while earlier comment reads are still blocked');
assert.equal(calls.filter(call=>call.action==='activity').length,1,'Reply reads stay bounded and serial');
release();assert.equal((await refreshing).ok,true);
assert.equal(calls.filter(call=>call.action==='activity').length,2);
console.log('PASS: waiting work ages to the top of its own section, a solve keeps its solve time and its own date heading, unusable timestamps and polling cannot manufacture recency, retained history and discovery independent of slow replies.');
