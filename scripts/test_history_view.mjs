import assert from 'node:assert/strict';
import History from '../history-view.js';

// The shared repair queue is workflow-neutral and has no same-day cutoff.
const repairAt = Date.now() - 90 * 24 * 60 * 60 * 1000;
const repairRuns = ['xa-notes','xa-quick-slack','zendesk','xa-admin-account-merge','agent-verification'].map((route,index)=>({
  id:'repair-'+index,route,state:'finished',createdAt:repairAt+index,updatedAt:repairAt+index,seenAt:1,
  query:'Synthetic retained repair '+route,
  ...(route==='zendesk'?{ticketId:'5123498'}:route==='xa-notes'?{}:{workflowId:'repair-workflow-'+index}),
  data:{route,status:'partial',result:'Synthetic incomplete operation.',
    ...(route==='xa-notes'?{notes_chat:{id:'repair-session',call_id:'repair-call',attention:true}}:{})}
}));
const repairsBefore=JSON.stringify(repairRuns);
const repairRows=History.build(repairRuns);
assert.equal(History.labels.attention,'Needs attention');
assert.equal(History.filter(repairRows,'attention').length,5,'Old unfinished work from every workflow remains findable');
assert.deepEqual(History.filter(repairRows,'attention','agent-verification').map(row=>row.run.route),['agent-verification']);
const pendingRepair=repairRows.find(row=>row.run.route==='xa-admin-account-merge');
const repairing={...pendingRepair.run,id:'repairing',state:'running',updatedAt:Date.now(),data:null};
assert.equal(History.needsAttention({...pendingRepair,run:repairing,state:'running',runs:[pendingRepair.run,repairing]}),true,
  'A pending repair stays in its queue while continuation is working');
const completeRepair={...pendingRepair.run,id:'complete-repair',updatedAt:Date.now(),data:{status:'finished',result:'Synthetic verified completion.'}};
assert.equal(History.needsAttention({...pendingRepair,run:completeRepair,runs:[pendingRepair.run,completeRepair]}),false,
  'A settled latest result does not inherit an old repaired error');
assert.equal(History.filter(History.build(repairRuns,[],{[pendingRepair.key]:{handled:{requests:{[pendingRepair.run.id]:pendingRepair.run.updatedAt}}}}),'attention').length,4);
assert.equal(JSON.stringify(repairRuns),repairsBefore,'Queue membership never changes records, outcomes or receipts');

const now = new Date(2026, 9, 28, 12).getTime();
const warning = {id:'synthetic-warning',route:'xa-notes',state:'finished',data:{status:'partial',
  result:'Synthetic note',notes_chat:{id:'synthetic-session',call_id:'synthetic-call',attention:true}}};
const confirmed = {...warning,data:{...warning.data,status:'finished',post_status:'posted',
  verified_request_id:warning.id,post_receipt:{note_id:'synthetic-note'},
  notes_chat:{...warning.data.notes_chat,attention:false}}};
assert.equal(History.confirmedNoteRefresh(warning,confirmed),true);
for (const changed of [{id:'other-request'}, {state:'running'}, {route:'zendesk'}]) {
  assert.equal(History.confirmedNoteRefresh({...warning,...changed},confirmed),false);
}
for (const changed of [{verified_request_id:'other-request'}, {result:'Edited local note'},
  {notes_chat:{id:'other-session',call_id:'other-call'}}, {needs_input:true}, {post_receipt:null}]) {
  assert.equal(History.confirmedNoteRefresh(warning,{...confirmed,data:{...confirmed.data,...changed}}),false);
}
const staleStage={stage:'slack_sent',posted_note:{note_id:'synthetic-note'},slack_url:'https://example.slack.com/archives/CTEST/p1234567890123456'};
const beforeStage=JSON.stringify(staleStage);
assert.equal(History.escalationReceipts(staleStage).heading,'Slack sent · OpsHub note posted');
assert.equal(History.pendingOutcome({route:'xa-quick-slack',status:'finished',workflow:staleStage}),null);
assert.equal(History.status({category:'escalations',state:'finished',run:{data:{route:'xa-quick-slack',status:'finished',workflow:staleStage}}}),'Slack sent · Note posted');
assert.equal(History.status({category:'escalations',state:'finished',run:{data:{route:'xa-quick-slack',response_kind:'maintenance',correction_save:{status:'blocked'},workflow:staleStage}}}),'Correction save blocked','Failed source saving remains separate from a confirmed post');
assert.equal(History.escalationReceipts({stage:'complete',posted_note:{note_id:'synthetic'}}).heading,'OpsHub note posted','A note receipt cannot invent a Slack receipt');
for(const state of [{stage:'complete',note_id:'synthetic'},{stage:'slack_sent'},{}])assert.equal(History.escalationReceipts(state).posted,false);
assert.equal(JSON.stringify(staleStage),beforeStage,'Receipt-derived labels never rewrite workflow history');
const pendingTicket={result:'--- WORKFLOW TICKET ---\n\nSynthetic fields.',workflow:{stage:'slack_sent',slack_url:staleStage.slack_url}};
assert.equal(History.escalationState(pendingTicket).stage,'prepared');
const formReminder='What do you need help with?: Select the appropriate dropdown option manually.';
const formPack='--- WORKFLOW TICKET ---\n\n'+formReminder;
assert.equal(History.inputQuestion(formPack),'','Manual external selector is not Router input');
for(const actual of [formReminder+'\n\n- Verified option A\n- Verified option B',
  'Which caller is this? '+formReminder]){
  assert.equal(History.inputQuestion('--- WORKFLOW TICKET ---\n\n'+actual),actual.replace('\n\n','\n'),
    'An explicit answer list or independent question always stays pending');
}
assert.equal(History.escalationReceipts(pendingTicket.workflow,pendingTicket).sent,false);
assert.equal(History.escalationReceipts({...pendingTicket.workflow,slack_send_confirmed:true},pendingTicket).sent,true,'An actual send receipt remains visible');
assert.equal(History.escalationReceipts(staleStage,pendingTicket).posted,true,'Confirmed note receipts remain intact');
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
const outsideInbox = {ticket_id:'5123498',updated:1,running:false,turns:[],
  inbox_summary:{subject:'Synthetic partnerships ticket'}};
const retainedOnly = History.build([],[],{},[outsideInbox]);
assert.equal(retainedOnly.length,1,'A durable ticket remains visible without inbox membership or a drafting run');
assert.equal(retainedOnly[0].ticketId,outsideInbox.ticket_id);
assert.equal(History.build([],[outsideInbox],{},[outsideInbox]).length,1,'List and transcript create only one row');
assert.equal(History.filter(retainedOnly,'all','partnerships').length,1);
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
assert.equal(History.filter(rows,'notes','Advisor').length,1,'Escalations include their pending OpsHub note workflow');
assert.equal(History.filter(rows,'all','Advisor')[0].category,'escalations');
assert.equal(rows.find(row=>row.key==='request:u1').category,'unclassified');
assert.equal(rows.find(row=>row.ticketId==='5123456').unread,true);
assert.equal(History.dateGroup(now,now),'Today');
assert.equal(History.dateGroup(new Date(2026,9,27,9).getTime(),now),'Yesterday');
assert.equal(History.dateGroup(new Date(2026,8,27).getTime(),now),'Earlier');
// The display day starts at 4 a.m., so an evening session that runs past
// midnight still reports the day the advocate is working.
const pastMidnight = new Date(2026,9,28,1).getTime();
assert.equal(History.dateGroup(new Date(2026,9,27,21).getTime(),pastMidnight),'Today','an evening session is still Today at 1 a.m.');
assert.equal(History.dateGroup(new Date(2026,9,27,3,59).getTime(),pastMidnight),'Yesterday');
assert.equal(History.dateGroup(new Date(2026,9,27,4).getTime(),pastMidnight),'Today','the work day rolls over at 4 a.m., not at midnight');
// Pins and unanswered replies lead; every other row sorts at its own activity
// time, including solved work, which keeps a real date heading.
const queueRuns = [
  run('solved','zendesk','Synthetic history','',{ticketId:'5123460',createdAt:now+3000,updatedAt:now+3000}),
  run('open','zendesk','Synthetic history','',{ticketId:'5123461',createdAt:now-86400000,updatedAt:now-86400000}),
  run('new','zendesk','Synthetic history','',{ticketId:'5123462',createdAt:now-1000,updatedAt:now-1000}),
  run('closed','zendesk','Synthetic history','',{ticketId:'5123463',createdAt:now+2000,updatedAt:now+2000}),
  run('note','xa-notes','Synthetic note','',{updatedAt:now+4000}),
];
const queueStatuses = {
  '5123460':{status:'solved',label:'Solved'},
  '5123461':{status:'open',label:'Requested action',ownership:'yours'},
  '5123462':{status:'new',label:'New',ownership:'unassigned'},
  '5123463':{status:'closed',label:'Closed'},
};
const queueSnapshot = JSON.stringify({queueRuns,queueStatuses});
const queue = (preferences={},statuses=queueStatuses) => History.build(queueRuns,[],preferences,[],statuses);
const elsewhereQueue=queue({}, {...queueStatuses,'5123461':{...queueStatuses['5123461'],ownership:'elsewhere'}});
assert.deepEqual(elsewhereQueue.map(row=>row.key),['ticket:5123462','notes:note','ticket:5123460','ticket:5123463','ticket:5123461']);
assert.equal(History.group(elsewhereQueue.at(-1),now),'Yesterday','Another agent’s open ticket stays in dated history');
assert.deepEqual(queue().map(row=>row.key),['ticket:5123461','ticket:5123462','notes:note','ticket:5123460','ticket:5123463']);
assert.deepEqual(queue().map(row=>History.group(row,now)),['Waiting on you','Waiting on you','Today','Today','Today'],
  'Verified waiting tickets lead as one aged queue; completed work keeps date headings');
assert.deepEqual(History.filter(queue(),'zendesk','Synthetic').map(row=>row.ticketId),['5123461','5123462','5123460','5123463'],
  'Workflow filters and search preserve the queue order');
const pinnedQueue=queue({'ticket:5123463':{pinned:true},'ticket:5123461':{pinned:true}});
assert.deepEqual(pinnedQueue.slice(0,3).map(row=>row.ticketId),['5123461','5123463','5123462'],
  'Explicit pins lead, then the longest-waiting verified ticket');
assert.equal(History.group(pinnedQueue[0],now),'Pinned');
const resolvedQueue=queue({}, {...queueStatuses,'5123462':{status:'solved',label:'Solved'}});
assert.equal(resolvedQueue[0].key,'ticket:5123461','A verified solve leaves the waiting queue; the open ticket keeps it');
assert.equal(History.group(resolvedQueue.find(row=>row.ticketId==='5123462'),now),History.dateGroup(now-1000,now),
  'A solved ticket returns to its own date heading');
const reopenedQueue=queue({}, {...queueStatuses,'5123460':{status:'open',label:'Open'}});
assert.equal(History.group(reopenedQueue.find(row=>row.ticketId==='5123460'),now),'Waiting on you',
  'A verified reopen joins the waiting queue');
assert.equal(reopenedQueue.map(row=>row.key).lastIndexOf('ticket:5123460'),2,
  'A reopened ticket waits behind the tickets that have already waited longer');
for(const ticketStatus of [undefined,{label:'Open'},{status:'pending',label:'Open'},
  {status:'hold',label:'On hold'},{status:'open',stale:true},{status:'new',unavailable:true}]) {
  assert.equal(History.ticketOpen({category:'zendesk',ticketStatus}),false,'Only a confirmed New/Open status establishes priority');
}
assert.equal(History.ticketOpen({category:'notes',ticketStatus:{status:'open'}}),false);
assert.equal(JSON.stringify({queueRuns,queueStatuses}),queueSnapshot,'Sorting never rewrites requests or live statuses');
const layout = History.createSidebarLayout();
const initialLayout = layout(queue());
const ticketKeys = rows => rows.filter(row=>row.ticketId).map(row=>row.key);
assert.deepEqual(ticketKeys(layout(resolvedQueue)),['ticket:5123461','ticket:5123460','ticket:5123463','ticket:5123462'],
  'The verified waiting ticket leads and solved work sorts at its own activity time');
assert.deepEqual(ticketKeys(layout([...queue()].reverse())),ticketKeys(initialLayout),'Ordering is independent of input/mount order');
const arrival = {key:'ticket:5123499',ticketId:'5123499',category:'zendesk',updated:now+9000};
assert.deepEqual(ticketKeys(layout([arrival,...queue()])),['ticket:5123461','ticket:5123462',arrival.key,'ticket:5123460','ticket:5123463'],
  'An unverified arrival sorts above older work but never above the waiting queue');
assert.equal(layout(resolvedQueue).find(row=>row.ticketId==='5123462').sidebarGroup,History.dateGroup(now-1000),'Solved rows use a date heading');
assert.equal(layout(pinnedQueue)[0].sidebarGroup,'Pinned','An explicit pin can still move a ticket');
assert.equal(layout(queue()).find(row=>row.ticketId==='5123463').sidebarGroup,History.dateGroup(now+2000),'A solved row that is unpinned keeps its date heading');
const reopened = queue({}, {...queueStatuses,'5123460':{status:'open',label:'Open'}});
assert.deepEqual(ticketKeys(layout(reopened)),['ticket:5123461','ticket:5123462','ticket:5123460','ticket:5123463'],
  'A confirmed reopen joins the waiting queue in wait order');
const lifecycleLayout=History.createSidebarLayout();
const lifecycleRow=(ticketId,status,at=now,extra={})=>({key:`ticket:${ticketId}`,ticketId,updated:at,category:'zendesk',ticketStatus:{status,...extra}});
const completed=lifecycleRow('5123470','solved',now+1000);
const closed=lifecycleRow('5123471','closed',now+2000);
const fresh=lifecycleRow('5123472','new',now+3000);
const open=lifecycleRow('5123473','open',now+4000);
lifecycleLayout([completed,closed]);
const lifecycleRows=lifecycleLayout([completed,closed,fresh,open]);
assert.deepEqual(ticketKeys(lifecycleRows),[fresh.key,open.key,closed.key,completed.key],'Verified waiting tickets lead, longest wait first; completed work keeps its own time');
assert.deepEqual(ticketKeys(History.filter(lifecycleRows,'zendesk','')),[fresh.key,open.key,closed.key,completed.key],'Workflow filtering preserves the queue order');
for(const status of ['pending','hold','new','open']){
  const extra=['new','open'].includes(status)?{stale:true}:{};
  const row=lifecycleRow('5123474',status,now,extra);
  assert.equal(lifecycleLayout([row])[0].sidebarGroup,History.dateGroup(now),'Waiting or unverified status cannot change date headings');
}
const replyRow={...completed,ticketStatus:{status:'open'},replyActivity:{available:true,reply_received:true,incoming_id:200,incoming_at:'2026-11-17T12:00:00Z'}};
assert.equal(lifecycleLayout([fresh,{...closed,pinned:true},replyRow])[0].sidebarGroup,'Pinned','Pending replies retain their badge without overriding pins');
const todayCall={key:'notes:today',category:'notes',updated:Date.now(),state:'finished'};
const workingCall={...todayCall,key:'notes:working',state:'running'};
const inboxFirst=lifecycleLayout([todayCall,workingCall,closed,fresh,open]);
assert.deepEqual(inboxFirst.slice(0,2).map(row=>row.key),[fresh.key,open.key],
  'Waiting work leads across workflows, whatever its category');
assert.equal(inboxFirst.at(-1).key,closed.key,'The last row is simply the oldest work at its own activity time');
assert.equal(JSON.stringify({queueRuns,queueStatuses}),queueSnapshot,'Display layout does not alter action evidence');
console.log('PASS: aged waiting queue above a chronological work log, 4 a.m. work day, pins, search/filter, reopen, stale status and immutable history.');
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

const correctionRuns = [
  {ticketId:'5123456',updatedAt:1,data:{correction_save:{status:'blocked',message:'Synthetic privacy guard.'}}},
  {ticketId:'5123456',updatedAt:2,data:{draft_edit:true,draft_edit_draft:true}},
  {ticketId:'5123457',updatedAt:3,data:{correction_save:{status:'saved',source_verified:true}}},
];
assert.equal(History.pendingTicketCorrection('5123456',correctionRuns).status,'blocked',
  'A later draft edit must not erase an unresolved reusable-save receipt');
assert.equal(History.pendingTicketCorrection('5123457',correctionRuns),null,'Never borrow another ticket’s blocker');
correctionRuns.push({ticketId:'5123456',updatedAt:4,data:{correction_save:{status:'already_covered',evidence_verified:true}}});
assert.equal(History.pendingTicketCorrection('5123456',correctionRuns),null,'A newer verified review settles the blocker');
