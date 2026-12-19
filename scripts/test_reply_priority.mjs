// Display-only models and synthetic read requests; no live data or actions.
import assert from 'node:assert/strict';
import History from '../history-view.js';
import Sync from '../ticket-inbox-sync.js';

const tickets = ['5123456','5123457','5123458'].map((ticket_id,i)=>({ticket_id,updated:100-i}));
const activity = id=>({available:true,reply_received:true,incoming_id:id,incoming_at:`2026-11-16T22:0${id-100}:00Z`});
const activities = {'5123457':activity(101),'5123458':activity(102)};
const prefs = {'ticket:5123456':{pinned:true}};
const layout = History.createSidebarLayout();
const rows = (extra={},history=[])=>layout(History.build([],tickets,{...prefs,...extra},history,{},activities));
assert.equal(rows()[0].sidebarGroup,'Pinned');
assert.deepEqual(rows().map(row=>row.ticketId),['5123456','5123457','5123458'],
  'Within the waiting queue the longest-waiting reply leads');
const draft = {role:'assistant',status:'finished',incoming_id:102,text:'```\nSynthetic draft.\n```\n\n```\nSynthetic note.\n```'};
const ticketRow = history => rows({},history).find(row=>row.ticketId==='5123458');
assert.equal(History.replyDraftReady(ticketRow([{ticket_id:'5123458',turns:[draft]}])),true);
assert.equal(History.needsResponse(ticketRow([{ticket_id:'5123458',turns:[draft]}])),true,'Drafting is not handling');
assert.equal(History.replyDraftReady(ticketRow([{ticket_id:'5123458',turns:[{...draft,incoming_id:99}]}])),false);
for (const incoming_id of [null, 99, 102]) {
  const revision = {...draft,incoming_id,text:draft.text.replace('Synthetic draft','Revised draft')};
  const answer = {role:'assistant',status:'finished',text:'A context answer.'};
  assert.equal(History.replyDraftReady(ticketRow([{ticket_id:'5123458',turns:[draft,revision,answer]}])),
    incoming_id === 102, 'Only the latest pair can make the current message ready');
}
assert.equal(History.needsResponse(rows({'ticket:5123458':{handledReplyId:102}}).find(row=>row.ticketId==='5123458')),false);
activities['5123458'] = activity(103);
assert.equal(History.needsResponse(rows({'ticket:5123458':{handledReplyId:102}}).find(row=>row.ticketId==='5123458')),true,'A new reply supersedes an old handled marker');
for (const replyActivity of [{available:false}, {available:true,reply_received:false},activity('103'),{...activity(103),incoming_id:0}]) {
  assert.equal(History.needsResponse({ticketId:'5123458',replyActivity}),false);
}
assert.equal(History.needsResponse({ticketId:'5123458',replyActivity:activity(103),ticketStatus:{status:'solved'}}),false);
assert.equal(History.replyTime({replyActivity:{incoming_at:'2026-11-16T22:03:00'}}),0,'No assumed timezone');
assert.equal(History.replyTime({replyActivity:{incoming_at:'invalid'}}),0);
activities['5123458'] = {...activity(103),incoming_at:'2026-11-16T22:00:00Z'};
assert.equal(rows()[1].ticketId,'5123458','Unpinned order ages from the reply time, never local processing');

// The waiting queue ages from the customer message, a completed solve keeps a
// dated heading instead of an archive section, and local drafts never reorder.
const newest = {...rows()[1],updated:1};
const olderDraft = {...rows()[2],updated:Date.parse('2026-11-19T23:00:00Z')};
const solved = {key:'ticket:5123490',ticketId:'5123490',category:'zendesk',
  updated:olderDraft.updated+1000,ticketStatus:{status:'solved'},replyActivity:activity(104)};
const escalation = {key:'workflow:complete',category:'escalations',updated:olderDraft.updated+2000,
  state:'finished',run:{data:{workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}}}};
const mixed = [solved,olderDraft,escalation,newest];
const original = JSON.stringify(mixed);
assert.deepEqual(layout(mixed).map(row=>row.key),[newest.key,olderDraft.key,escalation.key,solved.key]);
assert.deepEqual(layout(mixed).map(row=>row.sidebarGroup),['Waiting on you','Waiting on you',
  History.dateGroup(escalation.updated),History.dateGroup(solved.updated)]);
assert.deepEqual(layout([{...solved,pinned:true},newest]).map(row=>row.key),[solved.key,newest.key]);
assert.equal(layout([{...newest,handledReplyId:newest.replyActivity.incoming_id},escalation])[0].key,escalation.key);
assert.equal(layout([{...newest,replyActivity:{...newest.replyActivity,reply_received:false}},escalation])[0].key,escalation.key);
assert.equal(JSON.stringify(mixed),original,'Ordering cannot modify reply metadata or action receipts');

let clock=1000, stamp='first', fail=false, mismatch=false, active=true, received=true;
const calls=[],observed=[],notices=[];
const document={hidden:false};
const sync=Sync.create({document,now:()=>clock,changed:()=>{},activityChanged:(items,data)=>observed.push({items,data}),status:s=>notices.push(s),
  request:async payload=>{
    calls.push(payload);
    if(payload.action==='discover')return {status:'finished',historyVersion:4,saved_tickets:tickets,
      tickets:active?[{ticket_id:'5123458',updated_at:stamp}]:[],has_more:false};
    assert.deepEqual(payload,{action:'activity',ticket_ids:['5123458']});
    if(fail)throw Error('Synthetic offline');
    return {status:'finished',tickets:[{ticket_id:mismatch?'5123457':'5123458',...activity(103),reply_received:received}]};
  }});
await sync.sync();
assert.equal(observed.length,1);
assert.equal(observed[0].data.historyVersion,4,'Activity retains its discovery stale/delete guard');
await sync.sync();
assert.equal(observed.length,1,'Unchanged stamps reuse checked metadata without rereading comments');
stamp='internal-note-update';await sync.sync();
assert.equal(observed.length,2);
assert.equal(observed[1].items[0].incoming_at,'2026-11-16T22:03:00Z','A general update does not change reply time');
clock+=60001;fail=true;await sync.sync();
assert.equal(observed.length,2,'Failures retain the last verified activity');
assert.match(notices.at(-1),/Reply checks unavailable/);
fail=false;mismatch=true;await sync.sync();assert.equal(observed.length,2,'Wrong-ticket metadata is rejected');
mismatch=false;await sync.sync();assert.equal(observed.length,3,'Failed checks retry without a stamp change');
active=false;received=false;await sync.sync();
assert.equal(observed.at(-1).items[0].reply_received,false,'An outgoing response clears priority even after leaving the active inbox');
document.hidden=true;const count=calls.length;await sync.sync();assert.equal(calls.length,count);
assert(calls.every(call=>['discover','activity'].includes(call.action)),'Polling cannot select, generate or submit');
console.log('PASS: verified reply priority, actual-message ordering, draft/handled/reply lifecycle, unchanged-read reuse, retained/offline/mismatched activity and hidden pause.');
