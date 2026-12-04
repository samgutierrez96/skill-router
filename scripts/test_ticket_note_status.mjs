import assert from 'node:assert/strict';
import Status from '../ticket-note-status.js';
import History from '../history-view.js';
const now=Date.now();
const note={version:1,state:'confirmed',ticket_id:'5123456',context_version:'frozen',origin_request_id:'origin',
  checked_at:now/1000,valid_until:now/1000+60,posted_body:'Synthetic note',
  receipt:{note_id:'fixture-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic',body_sha256:'a'.repeat(64)}};
const chat={ticket_id:'5123456',context_version:'frozen',updated:1,turns:[],opshub_note_status:note};
assert.equal(Status.observation(chat,now).state,'confirmed');
assert.equal(Status.observation(chat,now+61000).state,'stale');
assert.equal(Status.observation({...chat,context_version:'changed'}),null);
assert.equal(Status.accept(chat,{status:'finished',read_only:true,ticket_id:'5123456',context_version:'frozen',opshub_note_status:note}),true);
assert.equal(Status.accept(chat,{status:'finished',read_only:true,ticket_id:'5123457',context_version:'frozen',opshub_note_status:note}),false);
const run={id:'origin',ticketId:'5123456',route:'zendesk',state:'finished',createdAt:1,updatedAt:2,
  data:{status:'finished',context_only:true,result:'No matching note was verified.'}};
const rows=History.build([run],[chat],{},[chat]);
assert.equal(rows[0].workflows.find(item=>item.category==='notes').confirmed,true);
assert.equal(rows[0].workflows.find(item=>item.category==='notes').status,'Verified in OpsHub');
const failed={...chat,opshub_note_status:{...note,state:'unavailable'}};
assert.equal(History.build([run],[failed],{},[failed])[0].workflows.find(item=>item.category==='notes').confirmed,false);
assert.equal(run.data.result,'No matching note was verified.','Historical answer is immutable');
console.log('PASS: exact ticket/version binding, expiry, unavailable status, independent receipt badge and preserved original answer.');
