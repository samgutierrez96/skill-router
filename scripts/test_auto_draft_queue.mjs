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
enabled = true; queue.pump(); await settle();
assert.equal(started.length,2); assert.equal(peak,2);
queue.observe([item('5123456',101),item('5123458',302),item('5123458',303)]);
pending.get('5123456').resolve(); await settle();
assert.equal(started.length,3); assert.equal(started.at(-1).draft_incoming_id,303,'Queued bursts coalesce');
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
console.log('PASS: ticket-bound results, preserved early errors, two-slot queue, latest-message coalescing, duplicate suppression, edits/visibility/service gates and no retry storms.');
