import assert from 'node:assert/strict';
import History from '../history-view.js';

let now = 100000, state = 'open', ownership = 'yours', fail = false, missing = false, calls = [], changes = 0;
const tracker = History.createStatusTracker({now:() => now, changed:() => { changes++; }, request:async payload => {
  calls.push(payload);
  if (fail) throw Error('Disconnected');
  return {status:'finished', tickets:payload.ticket_ids.map(ticket_id => ({ticket_id,
    available:!missing, status:state, ownership, assignee_name:'Taylor Example', label:state === 'solved' ? 'Solved' : state === 'pending' ? 'Requested Action' : 'Open'}))};
}});
const run = {id:'synthetic', ticketId:'5123456', route:'zendesk', state:'finished', updatedAt:10,
  data:{result:'Synthetic reply', status:'finished'}};
const row = () => History.build([run], [], {}, [], tracker.snapshot())[0];
assert.equal(row().status, 'Checking status…');
await tracker.refresh(['5123456']);
assert.equal(row().status, 'Open · Yours');
assert.equal(changes, 2, 'Notify at refresh start and publish the completed batch immediately');
state = 'solved';
await tracker.refresh(['5123456']);
assert.equal(calls.length, 1, 'History polling reuses the status check for 30 seconds');
now += 30000;
await tracker.refresh(['5123456']);
assert.equal(row().status, 'Solved', 'An external solve replaces Draft ready');
assert.equal(row().ticketStatus.status,'solved','Keep the actual category for custom status styling and attention decisions');
assert.equal(History.ticketTone(row()),'resolved');
state = 'open';
await tracker.refresh(['5123456'], true);
assert.equal(row().status, 'Open · Yours', 'Focus/submission refresh also detects reopening');
assert.equal(History.ticketTone(row()),'open');
ownership = 'elsewhere';
await tracker.refresh(['5123456'], true);
assert.equal(row().status,'Open · Assigned elsewhere');
assert.equal(History.ticketTone(row()),'elsewhere');
assert.match(History.ticketTooltip(row()),/Taylor Example/);
assert.equal(History.ticketResolved(row()),false,'A handoff never solves a ticket');
ownership = 'unassigned';
await tracker.refresh(['5123456'], true);
assert.equal(row().status,'Open · Unassigned');
assert.equal(History.ticketTone(row()),'unassigned');
ownership = undefined;
await tracker.refresh(['5123456'], true);
assert.equal(row().status,'Open · Ownership unknown');
assert.equal(History.ticketTone(row()),'unknown');
assert.match(History.ticketTooltip(row()),/could not be verified/);
ownership = 'elsewhere';
await tracker.refresh(['5123456'], true);
now += 60000;
assert.equal(History.ticketTone(row()),'unknown');
assert.match(History.ticketTooltip(row()),/could not be confirmed/);
ownership = 'yours';
state = 'pending';
await tracker.refresh(['5123456'], true);
assert.equal(row().status, 'Requested Action', 'Actual custom status labels are preserved');
fail = true;
await tracker.refresh(['5123456'], true);
assert.equal(row().status, 'Requested Action · Last checked');
await tracker.refresh(['5123457'], true);
assert.equal(tracker.snapshot()['5123457'].unavailable, true);
assert.equal(History.status({category:'zendesk', ticketStatus:tracker.snapshot()['5123457']}), 'Status unavailable');
fail = false; missing = true;
await tracker.refresh(['5123456'], true);
assert.equal(row().status, 'Status unavailable', 'A missing/inaccessible ticket clears a previous status');
missing = false; state = 'solved';
await tracker.refresh(['5123456'], true);
now += 60000;
assert.equal(row().status, 'Solved · Last checked', 'Expired snapshots are never presented as fresh');
assert.equal(History.ticketTone(row()),'unknown','An old status must not look like a confirmed solve');
assert.equal(History.status({category:'zendesk',state:'running',ticketStatus:{label:'Solved'}}), 'Solved · Working');
assert.equal(History.status({category:'notes',state:'finished',run:{data:{post_status:'posted'}}}), 'Posted');

calls = [];
await tracker.refresh(Array.from({length:235}, (_,i) => String(5200000 + i)), true);
assert.deepEqual(calls.map(call => call.ticket_ids.length), [100,100,35]);
assert(calls.every(call => Object.keys(call).join() === 'ticket_ids'), 'Polling cannot authorize any write');

let release, count = 0, received;
const serial = History.createStatusTracker({changed:() => {}, request:async () => {
  count++;
  if (count === 1) await new Promise(resolve => { release = resolve; });
  received = count === 1 ? 'Open' : 'Solved';
  return {status:'finished', tickets:[{ticket_id:'5123456',available:true,label:received}]};
}});
const first = serial.refresh(['5123456']);
const second = serial.refresh(['5123456'], true);
await Promise.resolve();
release();
await Promise.all([first,second]);
assert.equal(count, 2);
assert.equal(serial.snapshot()['5123456'].label, 'Solved', 'A post-submit refresh waits out an older read');

// Reload keeps a clearly stale display hint, never fresh completion evidence.
const memory = new Map();
const storage = {getItem:key=>memory.get(key),setItem:(key,value)=>memory.set(key,value)};
let finishRead;
const persisted = History.createStatusTracker({storage,now:()=>now,changed:()=>{},request:async()=>({status:'finished',tickets:[{
  ticket_id:'5123456',available:true,status:'solved',label:'Solved',ownership:'yours',assignee_name:'Do not cache names'}]})});
await persisted.refresh(['5123456']);
assert.doesNotMatch([...memory.values()].join(''),/Do not cache names|body|result/);
const restored = History.createStatusTracker({storage,now:()=>now,changed:()=>{},request:()=>new Promise(resolve=>{finishRead=resolve;})});
const restoredRow = () => History.build([run],[],{},[],restored.snapshot())[0];
assert.equal(restoredRow().status,'Solved · Last checked');
assert.equal(History.ticketResolved(restoredRow()),false,'Reloaded hints cannot establish a live solve');
const pending = restored.refresh(['5123456']);
assert.equal(restored.snapshot()['5123456'].checking,true);
assert.equal(restoredRow().status,'Solved · Last checked','Starting a read never erases the previous label');
await Promise.resolve();
finishRead({status:'finished',tickets:[{ticket_id:'5123456',available:true,status:'open',label:'Open',ownership:'yours'}]});
await pending;
assert.equal(restoredRow().status,'Open · Yours');
assert.equal(restored.snapshot()['5123456'].checking,false);
assert.equal(History.ticketTone(restoredRow()),'open');

let releaseLast, firstReported;
const reported = new Promise(resolve=>{firstReported=resolve;});
const progressive = History.createStatusTracker({changed:()=>{
  if(progressive.snapshot()['5200000']?.label) firstReported();
},request:async payload=>{
  if(payload.ticket_ids.includes('5200100'))await new Promise(resolve=>{releaseLast=resolve;});
  return {status:'finished',tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,status:'open',label:'Open'}))};
}});
const bulk = progressive.refresh(Array.from({length:101},(_,i)=>String(5200000+i)));
await reported;
assert.equal(progressive.snapshot()['5200000'].label,'Open','Completed batches display before the last batch returns');
assert.equal(progressive.snapshot()['5200000'].checking,false);
assert.equal(progressive.snapshot()['5200100'].checking,true);
releaseLast();await bulk;
assert.equal(progressive.snapshot()['5200100'].checking,false);

const brokenStorage = {getItem:()=>{throw Error('Disabled');},setItem:()=>{throw Error('Disabled');}};
const priorityCalls=[];
let finishBackground;
const priority=History.createStatusTracker({changed:()=>{},request:async payload=>{
  priorityCalls.push(payload.ticket_ids);
  if(payload.ticket_ids.length>1)await new Promise(resolve=>{finishBackground=resolve;});
  return {status:'finished',tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,status:'solved',label:'Solved'}))};
}});
const priorityDone=priority.refresh(['5200000','5200001','5200002'],false,'5200002');
while(!finishBackground)await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(priorityCalls,[['5200002'],['5200000','5200001']]);
assert.equal(priority.snapshot()['5200002'].status,'solved','The selected ticket settles before older background checks');
assert.equal(priority.snapshot()['5200002'].checking,false);
finishBackground();await priorityDone;
const noStorage = History.createStatusTracker({storage:brokenStorage,changed:()=>{},request:async()=>({status:'finished',tickets:[]})});
await noStorage.refresh(['5123456']);
assert.equal(noStorage.snapshot()['5123456'].unavailable,true);
console.log('PASS: live ticket categories/custom labels, solve/reopen, freshness, offline/missing recovery, batching and read races.');
