import assert from 'node:assert/strict';
import History from '../history-view.js';

const now = new Date(2026, 9, 28, 12).getTime();
const staleStage={stage:'slack_sent',posted_note:{note_id:'synthetic-note'},slack_url:'https://example.slack.com/archives/CTEST/p1234567890123456'};
const beforeStage=JSON.stringify(staleStage);
assert.equal(History.escalationReceipts(staleStage).heading,'Slack sent · OpsHub note posted');
assert.equal(History.pendingOutcome({route:'xa-quick-slack',status:'finished',workflow:staleStage}),null);
assert.equal(History.status({category:'escalations',state:'finished',run:{data:{route:'xa-quick-slack',status:'finished',workflow:staleStage}}}),'Slack sent · Note posted');
assert.equal(History.status({category:'escalations',state:'finished',run:{data:{route:'xa-quick-slack',response_kind:'maintenance',correction_save:{status:'blocked'},workflow:staleStage}}}),'Correction save blocked','Failed source saving remains separate from a confirmed post');
assert.equal(History.escalationReceipts({stage:'complete',posted_note:{note_id:'synthetic'}}).heading,'OpsHub note posted','A note receipt cannot invent a Slack receipt');
for(const state of [{stage:'complete',note_id:'synthetic'},{stage:'slack_sent'},{}])assert.equal(History.escalationReceipts(state).posted,false);
assert.equal(JSON.stringify(staleStage),beforeStage,'Receipt-derived labels never rewrite workflow history');
assert.equal(History.status({state:'finished',run:{data:{response_kind:'maintenance',
  correction_save:{status:'blocked'}}}}),'Correction save blocked');
const run = (id, route, query, result, extra={}) => ({id, route, query, data:{result}, state:'finished', createdAt:now-1000, updatedAt:now, seenAt:1, ...extra});
const records = [
  run('n1','xa-notes','Taylor called about 10 Example Lane','Reason for Call: Assessment access.',{data:{result:'Assessment access for Taylor at 10 Example Lane',notes_chat:{call_id:'call-one'}}}),
  run('n2','xa-notes','Post it','Verified local receipt',{updatedAt:now+2000,data:{result:'Posted for Taylor',notes_chat:{call_id:'call-one'}}}),
  run('n3','xa-notes','Taylor called again','A separate caller case',{data:{notes_chat:{call_id:'call-two'},result:'Second call'}}),
  run('s1','xa-quick-slack','Closing date escalation','Advisor response pending',{workflowId:'esc-one'}),
  run('z1','zendesk','Ticket #5123456','Reply about 20 Example Street',{ticketId:'5123456',seenAt:null}),
  run('u1','auto','Imported old request','Unclassified saved text'),
];
const prefs = {'workflow:esc-one':{title:'Closing follow-up',pinned:true}};
const snapshots = [{ticket_id:'5123456',turns:[{role:'user',text:'Older message with phone +1 (202) 555-0123'}]}];
const rows = History.build(records, [], prefs, snapshots);
const review = run('feedback','xa-notes','How can this be faster?','Reuse existing schemas.',
  {data:{response_kind:'review',review_conversation_key:'notes:call-one',result:'Reuse existing schemas.'}});
assert.equal(History.key(review), 'notes:call-one', 'Read-only reviews remain with the selected caller without resuming its action session');
assert.equal(rows.length,5);
assert.equal(rows[0].key,'workflow:esc-one');
assert.equal(rows[0].title,'Closing follow-up');
assert.equal(rows.find(row=>row.key==='notes:call-one').runs.length,2);
assert.equal(rows.find(row=>row.key==='notes:call-one').updated,now+2000);
assert.equal(History.filter(rows,'notes','Taylor').length,2,'Separate calls by the same person remain separate');
assert.equal(History.filter(rows,'zendesk','5123456').length,1);
assert.equal(History.filter(rows,'all','2025550123')[0].match.ticketTurn,0,'Old ticket transcripts are searchable');
assert.equal(History.filter(rows,'all','20 EXAMPLE STREET')[0].match.runId,'z1');
assert.equal(History.filter(rows,'notes','Advisor').length,0);
assert.equal(History.filter(rows,'all','Advisor')[0].category,'escalations');
assert.equal(rows.find(row=>row.key==='request:u1').category,'unclassified');
assert.equal(rows.find(row=>row.ticketId==='5123456').unread,true);
assert.equal(History.dateGroup(now,now),'Today');
assert.equal(History.dateGroup(new Date(2026,9,27,1).getTime(),now),'Yesterday');
assert.equal(History.dateGroup(new Date(2026,8,27).getTime(),now),'Earlier');
const original=JSON.stringify(records);
const reviewChat={ticket_id:'5123456',turns:[{role:'assistant',at:(now-1000)/1000,request_id:'native'}]};
const sourceReview={id:'source-review',ticketId:'5123456',route:'zendesk',state:'finished',updatedAt:now,
  data:{status:'finished',response_kind:'maintenance',result:'Exact source coverage verified.',
    correction_save:{status:'already_covered',evidence_verified:true}}};
assert.equal(History.latestTicketSourceReview(reviewChat,[sourceReview])?.id,'source-review');
assert.equal(History.latestTicketSourceReview(reviewChat,[{...sourceReview,ticketId:'5123457'}]),null);
assert.equal(History.latestTicketSourceReview({...reviewChat,turns:[{role:'assistant',at:(now+1000)/1000}]},[sourceReview]),null,
  'An older source review cannot displace a newer draft');
assert.equal(History.latestTicketSourceReview({ticket_id:'5123456',turns:[]},[sourceReview]),null,
  'Missing timestamps and source versions do not prove that a review is current');
History.filter(rows,'all','<script>alert(1)</script>');
assert.equal(JSON.stringify(records),original,'History views never mutate source requests or model context');
assert.equal(History.filter(rows,'all','Closing follow-up').length,1,'Display titles are searchable');
assert.equal(History.status({state:'finished',run:{data:{status:'partial'}}}),'Needs attention');
assert.equal(History.status({state:'finished',run:{data:{post_status:'posted'}}}),'Posted');
const sourceBlocked={route:'xa-quick-slack',status:'needs_input',source_refresh_required:true,
  result:'Instructions changed. No action was replayed.',workflow:{stage:'complete',posted_note:{note_id:'historical'}}};
assert.equal(History.status({state:'finished',run:{data:sourceBlocked}}),'Request blocked · No new post');
assert.doesNotMatch(History.pendingOutcome(sourceBlocked)?.headline || '',/Earlier note posted/);
assert.equal(History.status({state:'finished',run:{data:{response_kind:'maintenance',draft_edit_draft:true,
  workflow:{stage:'complete',posted_note:{note_id:'earlier'}}}}}),'Corrected draft · Earlier note posted');
assert.equal(History.status({state:'finished',category:'other'}),'Completed');
assert.equal(History.status({state:'finished',run:{data:{needs_clean_session:true}}}),'Action needs review');
assert.equal(History.status({state:'finished',run:{data:{response_kind:'maintenance',source_save_draft:true,reply_check_draft:true}}}),'Saved locally · Draft ready');
assert.equal(History.status({state:'finished',run:{data:{response_kind:'maintenance',source_save_draft:true,reply_check_draft:true,
  correction_save:{status:'already_covered',evidence_verified:true}}}}),'Existing rule applied · Draft ready');
assert.equal(History.build([run('late','zendesk','Earlier creation','Newest completion',{ticketId:'5123456',createdAt:now-100000,updatedAt:now+20000}),records[4]])[0].run.id,'late');
console.log('PASS: workflow grouping, per-call identity, local full-text/phone search, pins, dates and immutable requests.');

// A merge/email reply must not become a temporary conversation while running.
const originalCall = run('original','xa-notes','Original caller note','Which email?',
  {data:{notes_chat:{call_id:'same-call'},needs_input:true}});
const reply = run('reply','xa-notes','primary@example.invalid','',
  {state:'running',data:null,payload:{notes_chat_context:{call_id:'same-call',action:'follow_up'}}});
let grouped = History.build([originalCall,reply]);
assert.equal(grouped.length,1);
assert.equal(grouped[0].runs.length,2);
assert.equal(grouped[0].title,'Original caller note');
for (const state of ['error','cancelled','finished']) {
  grouped = History.build([originalCall,{...reply,state,data:{status:state},payload:undefined,notesCallId:'same-call'}]);
  assert.equal(grouped.length,1,`${state} retains persisted continuation identity`);
}
for (const payload of [
  {notes_chat_context:{call_id:'same-call',action:'new_call'}},
  {new_chat:true,notes_chat_context:{call_id:'same-call',action:'follow_up'}},
]) assert.equal(History.build([originalCall,{...reply,payload}]).length,2,'Explicit new callers remain separate');
assert.equal(History.key({...reply,data:{notes_chat:{call_id:'actual-call'}}}),'notes:actual-call','The authoritative result identifies the actual call');
console.log('PASS: working/error/stopped replies keep the original caller row and title; new callers stay separate.');
const overlapping = History.build([
  run('still-working','zendesk','Working','',{ticketId:'5123456',state:'running'}),
  run('newer-finished','zendesk','Finished','Done',{ticketId:'5123456',updatedAt:now+1}),
]);
assert.equal(History.activity(overlapping[0]),'working');
assert.equal(History.activity(History.build([records[4]])[0]),'ready');
assert.equal(History.activity({state:'finished',unread:true,run:{data:{status:'needs_input'}}}),'attention');
assert.equal(History.activity({state:'cancelled',unread:true}),'');
assert.equal(History.activity({state:'finished',unread:false}),'');
assert.equal(History.activity(History.build([run('done','zendesk','','',{ticketId:'5123456'})],
  [{ticket_id:'5123456',running:true}])[0]),'working');

const oldChat = {category:'zendesk',ticketId:'5123456',state:'finished',unread:true,
  ticketStatus:{status:'solved',label:'Solved'},
  run:{data:{status:'needs_input',needs_input:true,needs_clean_session:true}}};
assert.equal(History.activity(oldChat),'','A solved ticket with only an old-chat safeguard is not unfinished work or a ready result');
assert.equal(History.attentionReason(oldChat),'');
assert.equal(History.activity({...oldChat,ticketStatus:{status:'closed',label:'Closed'}}),'');
assert.equal(History.activity({...oldChat,ticketStatus:{status:'solved',label:'Completed by team'}}),'','Custom labels use the real status category');
for (const ticketStatus of [undefined,{label:'Open'},{label:'Solved',status:'open'},
  {label:'Solved',stale:true},{label:'Solved',unavailable:true}]) {
  assert.equal(History.activity({...oldChat,ticketStatus}),'attention','Open or unverified status cannot silently clear the safeguard');
}
for (const data of [{status:'error'}, {status:'contract_error'}, {status:'partial'},
  {status:'needs_input',needs_input:true}, {correction_save:{status:'blocked'}},
  {workflow:{stage:'approval_blocked'}}, {workflow:{stage:'integration_blocked'}}]) {
  const row = {...oldChat,run:{data}};
  const before = JSON.stringify(row);
  assert.equal(History.activity(row),'','Confirmed completion clears ticket attention without changing request outcomes');
  assert.equal(History.attentionReason(row),'');
  assert.equal(JSON.stringify(row),before,'Error and save receipts stay intact');
  assert.equal(History.activity({...row,ticketStatus:{status:'open',label:'Open'}}),'attention','Reopening restores unresolved request attention');
}
assert.equal(History.activity({...oldChat,state:'error'}),'');
assert.equal(History.activity({...oldChat,state:'running'}),'working');
assert.equal(History.activity({...oldChat,state:'finished',run:{data:{status:'finished'}}}),'','Resolved tickets do not show Ready either');
assert.equal(History.activity({...oldChat,state:'error',ticketStatus:{status:'closed',label:'Closed'}}),'');
console.log('PASS: confirmed resolved tickets clear attention and Ready without changing receipts; reopen, stale status and working requests stay visible.');
