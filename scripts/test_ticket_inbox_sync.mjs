import assert from 'node:assert/strict';
import Sync from '../ticket-inbox-sync.js';
import History from '../history-view.js';

const document = {hidden:false}, calls = [], changes = [], statuses = [];
let fail = false, hold = null, release;
const sync = Sync.create({document, changed:(rows,data)=>changes.push({rows,data}), status:s=>statuses.push(s),
  request:async payload => {
    calls.push(payload);
    if (hold) await hold;
    if (fail) throw Error('Synthetic failure');
    return {status:'finished',tickets:[{ticket_id:String(5123455+payload.page)}],
      saved_tickets:[{ticket_id:'5123456',updated:1,inbox_summary:{subject:'Synthetic subject'}}],
      has_more:payload.page===1};
  }});
await sync.sync();
assert.deepEqual(calls,[{action:'discover',page:1},{action:'discover',page:2}]);
assert.equal(changes.length,2);
const row = History.build([],changes[1].rows)[0];
assert.equal(row.preview,'Not drafted · Synthetic subject');
assert.equal(row.unread,false);
assert.equal(History.filter([row],'all','Synthetic subject').length,1);
document.hidden=true;
await sync.sync();
assert.equal(calls.length,2);
document.hidden=false; fail=true;
await sync.sync();
assert.match(statuses.at(-1),/refresh unavailable/);
assert.equal(changes.length,2,'Failures keep the saved sidebar');
fail=false;
hold=new Promise(resolve=>{release=resolve;});
const pending=sync.sync({manual:true}), duplicate=sync.sync({manual:true});
assert.equal(calls.length,4,'Concurrent focus/timer checks share a request');
release(); await Promise.all([pending,duplicate]); hold=null;
assert.equal(calls.length,5);
assert.equal(statuses.at(-1),'','Successful retry clears the notice');
assert(calls.every(call=>Object.keys(call).sort().join() === 'action,page'),'Discovery cannot select, draft or submit');
let clock=0, attempts=0, code='sign_in_required';
const blocked=Sync.create({document,now:()=>clock,changed:()=>{},status:s=>statuses.push(s),request:async()=>{
  attempts++;if(code){const error=Error('Synthetic');error.errorKind=code;error.retryAfter=120;throw error;}
  return {status:'finished',tickets:[],saved_tickets:[],has_more:false};
}});
await blocked.sync();clock=999999;await blocked.sync();
assert.equal(attempts,1,'Expired authentication pauses background retries');
assert.match(statuses.at(-1),/sign-in required/);
code='rate_limited';await blocked.sync({manual:true});clock+=60000;await blocked.sync();
assert.equal(attempts,2,'Honor the server rate-limit delay');
const limited=await blocked.sync({manual:true});
assert.equal(attempts,2,'Manual refresh cannot bypass Zendesk rate limits');
assert.equal(limited.ok,false);
clock+=60000;code='';await blocked.sync();
assert.equal(attempts,3);assert.equal(statuses.at(-1),'');
let replyChecks=0, complete=0;
const manual=Sync.create({document,changed:()=>{},activityChanged:()=>{},settled:()=>complete++,request:async payload=>{
  if(payload.action==='discover')return {status:'finished',saved_tickets:[{ticket_id:'5123456'}],tickets:[{ticket_id:'5123456',updated_at:'same'}],has_more:false};
  replyChecks++;
  return {status:'finished',tickets:[{ticket_id:'5123456',available:true,reply_received:false}]};
}});
assert.equal((await manual.sync()).ok,true);await manual.sync();
assert.equal(replyChecks,1,'Background checks retain their unchanged-metadata fast path');
assert.equal((await manual.sync({manual:true})).ok,true);
assert.equal(replyChecks,2,'Explicit refresh checks replies even with an unchanged discovery timestamp');
assert.equal(complete,3);

// A manual pull arriving behind a poll must not inherit that poll's old
// discovery snapshot or unchanged-stamp reply shortcut. Queue one fresh pass.
let releasePoll, reads=0, discoveries=0, checks=0;
const arrived=[], waitingPoll=new Promise(resolve=>{releasePoll=resolve;});
const fresh=Sync.create({document,changed:items=>arrived.push(items.map(item=>item.ticket_id)),
  activityChanged:()=>{},request:async payload=>{
    if(payload.action==='activity'){
      checks++;
      return {status:'finished',tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false}))};
    }
    const round=++discoveries;
    const tickets=(round<3?['5123456']:['5123456','5123457']).map(ticket_id=>({ticket_id,updated_at:'unchanged'}));
    if(round===2)await waitingPoll;
    reads++;
    return {status:'finished',tickets,saved_tickets:tickets,has_more:false};
  }});
await fresh.sync();
const poll=fresh.sync();
const pulls=[fresh.sync({manual:true}),fresh.sync({manual:true}),fresh.sync()];
assert.equal(discoveries,2,'The explicit refresh does not race an in-flight read');
releasePoll();await Promise.all([poll,...pulls]);
assert.equal(discoveries,3,'Concurrent explicit refreshes share one fresh pass after the older poll');
assert.deepEqual(arrived.at(-1),['5123456','5123457'],'The refresh completes with the new arrival');
assert.equal(checks,2,'The queued manual pass forces unchanged-message checks');
assert.equal(reads,3);

let unblockLimit, limitedReads=0, limitedClock=0;
const limitWait=new Promise(resolve=>{unblockLimit=resolve;});
const queuedLimit=Sync.create({document,now:()=>limitedClock,changed:()=>{},request:async()=>{
  limitedReads++;await limitWait;
  const error=Error('Synthetic capacity');error.errorKind='rate_limited';error.retryAfter=120;throw error;
}});
const limitPoll=queuedLimit.sync(), limitPull=queuedLimit.sync({manual:true});
unblockLimit();await limitPoll;
assert.equal((await limitPull).ok,false);
assert.equal(limitedReads,1,'A queued refresh cannot bypass a newly reported rate limit');
let activityClock=0,activityLimited=true,activityReads=0,activityDiscoveries=0;
const many=Array.from({length:42},(_,i)=>({ticket_id:String(5123400+i),updated_at:'same'}));
const replyLimit=Sync.create({document,now:()=>activityClock,changed:()=>{},activityChanged:()=>{},request:async payload=>{
  if(payload.action==='discover'){
    activityDiscoveries++;
    return {status:'finished',tickets:many,saved_tickets:many,has_more:false};
  }
  activityReads++;
  if(activityLimited){const error=Error('Synthetic reply quota');error.errorKind='rate_limited';error.retryAfter=60;throw error;}
  return {status:'finished',tickets:payload.ticket_ids.map(ticket_id=>({ticket_id,available:true,reply_received:false}))};
}});
assert.equal((await replyLimit.sync()).ok,false);
assert.equal(activityReads,1,'A comment-read quota failure stops the remaining queued batches');
await replyLimit.sync({manual:true});assert.equal(activityReads,1);assert.equal(activityDiscoveries,1,
  'A reply quota pause must also pause new discovery requests, including manual refresh');
activityClock=61000;activityLimited=false;
assert.equal((await replyLimit.sync({manual:true})).ok,true);
assert.equal(activityReads,4,'One normal bounded pass resumes after the reported cooldown');
console.log('PASS: paginated inbox discovery, hidden-page pause, failure preservation/retry, request deduplication and undrafted sidebar search.');
