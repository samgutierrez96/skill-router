// Provider-free scheduler checks: no browser, connectors or model calls.
import assert from 'node:assert/strict';
import Sync from '../ticket-inbox-sync.js';
const number = '5123456';
const saved = {status:'finished',ticket_id:number,ticket_chat:{ticket_id:number},
  ticket_review:{ticket_id:number},result:'Synthetic draft.'};
assert.equal(Sync.draftResponse(saved,number),saved);
const failureMessage = 'Synthetic verified ticket evidence expired. No draft started.';
const unbound = {status:'error',message:failureMessage,history_updated_at:123,
  result:'Unbound draft must not be accepted.',reply_check_draft:true,
  correction_save:{status:'saved'},post_receipt:{status:'posted'}};
assert.deepEqual(Sync.draftResponse(unbound,number),{status:'error',message:failureMessage,history_updated_at:123},
  'An old service error keeps its real message, not unbound drafts or receipts');
for (const update of [{ticket_id:'5123457'}, {ticket_chat:{ticket_id:'5123457'}},
    {ticket_review:{ticket_id:'5123457'}}, {ticket_chat:{}}, {ticket_review:{}}])
  assert.throws(() => Sync.draftResponse({...saved,...update},number),/did not match/,
    'Conflicting identities always fail closed, including on errors');
assert.throws(() => Sync.draftResponse({...unbound,ticket_id:'5123457'},number),/did not match/);
assert.throws(() => Sync.draftResponse({status:'finished',result:'Missing identity.'},number),/did not identify/);
for (const value of [null,[],true,'error'])
  assert.throws(() => Sync.draftResponse(value,number),/invalid response/);
for (const status of ['error','blocked','cancelled','timeout','contract_error','needs_input'])
  assert.equal(Sync.draftResponse({status,message:failureMessage},number).message,failureMessage);
const document = {hidden:false}, started = [], pending = new Map(), known = new Set(), blocked = new Set();
let enabled = false, concurrent = 0, peak = 0;
const item = (ticket_id, draft_incoming_id) => ({ticket_id,draft_incoming_id,available:true});
const queue = Sync.createAutoDrafts({document,enabled:() => enabled,
  known:item => known.has(item.ticket_id),canStart:item => !blocked.has(item.ticket_id),
  draft:async item => {
    started.push(item); peak = Math.max(peak,++concurrent);
    try { await new Promise((resolve,reject) => pending.set(item.ticket_id,{resolve,reject})); }
    finally { concurrent--; }
  }});
const settle = async () => { for (let i=0;i<12;i++) await Promise.resolve(); };
queue.observe([item('5123456',101),item('5123457',201),item('5123458',301)]);
await settle(); assert.equal(started.length,0,'Unsupported service starts nothing');
assert.equal(queue.isPending('5123458',301),false,'An unsupported service still offers deliberate manual drafting');
enabled = true; queue.pump();
assert.equal(started.length,0,'The request starts asynchronously after its reservation');
assert.equal(queue.isPending('5123456',101),true,'The synchronous reservation must not flash a manual fallback');
await settle();
assert.equal(started.length,2); assert.equal(peak,2);
assert.equal(queue.isPending('5123458',301),true,'The display can distinguish a waiting draft from failure');
assert.equal(queue.isPending('5123458',300),false,'Queue display is bound to the exact incoming message');
assert.equal(queue.isPending('5123456',101),true,'Reserved automatic work stays pending until its request takes over');
queue.observe([item('5123456',101),item('5123458',302),item('5123458',303)]);
assert.equal(queue.isPending('5123458',301),false,'A newer queued message supersedes the old display state');
assert.equal(queue.isPending('5123458',303),true);
pending.get('5123456').resolve(); await settle();
assert.equal(started.length,3); assert.equal(started.at(-1).draft_incoming_id,303,'Queued bursts coalesce');
assert.equal(queue.isPending('5123458',303),true,'A promoted draft retains its reservation while the request starts');
queue.observe([item('5123456',101)]); await settle();
assert.equal(started.length,3,'Repeated polls never redraft a message');
document.hidden = true;
queue.observe([item('5123459',401)]);
pending.get('5123457').resolve(); await settle();
assert.equal(started.length,3,'Hidden pages do not start work');
document.hidden = false; blocked.add('5123459'); queue.pump(); await settle();
assert.equal(started.length,3,'Unsent edits defer work');
blocked.clear(); queue.pump(); await settle(); assert.equal(started.length,4);
pending.get('5123459').reject(Error('Synthetic failure')); await settle();
queue.observe([item('5123459',401)]); await settle(); assert.equal(started.length,4,'No automatic retry loop');
assert.equal(queue.isPending('5123459',401),false,'A failed attempt must expose the manual fallback instead of waiting forever');
known.add('5123460'); queue.observe([item('5123460',501)]); await settle();
assert.equal(started.length,4,'Saved drafts/attempts cost no additional turn');
blocked.add('5123461'); queue.observe([item('5123461',601)]);
queue.observe([{ticket_id:'5123461',available:false}]); blocked.clear(); queue.pump(); await settle();
assert.equal(started.length,4,'Unavailable/outbound activity removes queued work');
queue.observe([item('bad',701),item('5123462',true),item('5123463',0)]);
await settle(); assert.equal(started.length,4,'Malformed IDs never start drafts');
queue.observe([item('5123458',304)]); pending.get('5123458').resolve(); await settle();
assert.equal(started.length,5,'A genuinely new message drafts after the previous one settles');
assert.equal(peak,2); pending.get('5123458').resolve(); await settle();
// A safe, local pre-submission pause is not a failed model attempt. Keep it
// pending, but wait for a later poll rather than spinning through preflight.
let now = 0, ready = true, pausedCalls = 0;
const pausedDocument = {hidden:false}, pausedReleases = [], targets = [], pausedKnown = new Set();
const pausedQueue = Sync.createAutoDrafts({document:pausedDocument,enabled:()=>true,known:target=>pausedKnown.has(target.draft_incoming_id),
  canStart:()=>ready,now:()=>now,draft:async (target,current) => {
    pausedCalls++; targets.push({target,current});
    return new Promise(resolve=>pausedReleases.push(resolve));
  }});
pausedQueue.observe([item(number,801)]); await settle();
targets[0].target.requester_id = 42;
pausedReleases.shift()({deferred:true}); await settle();
assert.equal(pausedCalls,1,'Deferral must not immediately loop into another read');
assert.equal(pausedQueue.isPending(number,801),true,'A paused preflight remains queued, not failed');
pausedKnown.add(800);pausedQueue.observe([item(number,800)]);
assert.equal(pausedQueue.isPending(number,801),true,'Lagging inbox results cannot displace a paused fresh message');
for(let i=0;i<10;i++){pausedQueue.observe([item(number,801)]);pausedQueue.pump();}
await settle();assert.equal(pausedCalls,1,'Repeated polls cannot bypass the bounded delay');
now=15000;ready=false;pausedQueue.pump();await settle();assert.equal(pausedCalls,1,'Unsent work still gates resumption');
ready=true;pausedDocument.hidden=true;pausedQueue.pump();await settle();assert.equal(pausedCalls,1);
pausedDocument.hidden=false;pausedQueue.pump();await settle();assert.equal(pausedCalls,2);
assert.equal(targets[1].target,targets[0].target,'Fresh observations retain the original target');
assert.equal(targets[1].target.requester_id,42,'The verified caller survives a pause and later polls');
pausedReleases.shift()();await settle();
pausedQueue.observe([item(number,801)]);await settle();assert.equal(pausedCalls,2,'Submitted work is still attempted only once');
// Explicit cancellation, read/model failures and server-shaped skipped replies
// never become permission to resume, even if they claim no turn was submitted.
for(const [index,outcome] of [{status:'cancelled',turn_submitted:false},
    {status:'error',automatic_draft_deferred:true,turn_submitted:false},
    {status:'skipped',automatic_draft_skipped:true,turn_submitted:false}].entries()){
  const incoming=810+index;pausedQueue.observe([item(number,incoming)]);await settle();
  pausedReleases.shift()(outcome);await settle();const count=pausedCalls;
  now+=15000;pausedQueue.observe([item(number,incoming)]);await settle();
  assert.equal(pausedCalls,count,'Only the local deferred outcome can release an attempt');
  assert.equal(pausedQueue.isPending(number,incoming),false);
}
pausedQueue.observe([item(number,820)]);await settle();
const invalidated=targets.at(-1);pausedQueue.observe([{ticket_id:number,available:false}]);
assert.equal(invalidated.current(),false,'Lost evidence invalidates the in-flight target');
pausedReleases.shift()({deferred:true});await settle();now+=15000;pausedQueue.pump();await settle();
assert.equal(pausedQueue.isPending(number,820),false,'A deferral cannot resurrect unavailable evidence');
const beforeNew=pausedCalls;
pausedQueue.observe([item(number,830)]);await settle();const superseded=targets.at(-1);
pausedQueue.observe([item(number,831)]);assert.equal(superseded.current(),false);
pausedReleases.shift()({deferred:true});await settle();
assert.equal(pausedCalls,beforeNew+2,'A newer observed message is separate work, not an old-target retry');
assert.equal(targets.at(-1).target.draft_incoming_id,831,'Deferring old work cannot overwrite the newer target');
pausedReleases.shift()();await settle();
console.log('PASS: message-bound results, bounded pre-submission pause/resume, retained caller, invalidation/supersession, two-slot queue, edits/visibility/service guards, duplicate suppression and no failed/cancelled/provider retry loops.');
