import assert from 'node:assert/strict';
import History from '../history-view.js';

let now = 100000, state = 'open', fail = false, missing = false, calls = [], changes = 0;
const tracker = History.createStatusTracker({now:() => now, changed:() => { changes++; }, request:async payload => {
  calls.push(payload);
  if (fail) throw Error('Disconnected');
  return {status:'finished', tickets:payload.ticket_ids.map(ticket_id => ({ticket_id,
    available:!missing, status:state, label:state === 'solved' ? 'Solved' : state === 'pending' ? 'Requested Action' : 'Open'}))};
}});
const run = {id:'synthetic', ticketId:'5123456', route:'zendesk', state:'finished', updatedAt:10,
  data:{result:'Synthetic reply', status:'finished'}};
const row = () => History.build([run], [], {}, [], tracker.snapshot())[0];
assert.equal(row().status, 'Checking status…');
await tracker.refresh(['5123456']);
assert.equal(row().status, 'Open');
assert.equal(changes, 1);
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
assert.equal(row().status, 'Open', 'Focus/submission refresh also detects reopening');
assert.equal(History.ticketTone(row()),'open');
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
release();
await Promise.all([first,second]);
assert.equal(count, 2);
assert.equal(serial.snapshot()['5123456'].label, 'Solved', 'A post-submit refresh waits out an older read');
console.log('PASS: live ticket categories/custom labels, solve/reopen, freshness, offline/missing recovery, batching and read races.');
