// Display-only saved-draft chronology. Synthetic data; no runtime or browser.
import assert from 'node:assert/strict';
import History from '../history-view.js';
import '../ticket-submit.js';
const number='5123456';
const pair=(reply,note)=>'```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const initial={role:'assistant',status:'finished',request_id:'original',at:1,text:pair('[No reply recommended. Close ticket.]','Old synthetic note.')};
const query='The setting is already correct so ill go and close this. redraft the internal note please';
const failure={role:'assistant',status:'contract_error',request_id:'failed',at:2,text:'```\nUpdated synthetic note.\n```'};
const saved={role:'assistant',status:'finished',manual_edit:true,draft_edit:true,draft_edit_draft:true,request_id:'saved',at:3,
  text:pair('[No reply recommended. Close ticket.]','Updated synthetic note.')};
const chat={ticket_id:number,turns:[initial,{role:'user',request_id:'failed',text:query},failure,saved]};
const run={id:'failed',ticketId:number,route:'zendesk',state:'error',updatedAt:2000,query,
  data:{route:'zendesk',ticket_id:number,status:'contract_error',result:failure.text}};
const unchanged=JSON.stringify({chat,run});
assert.equal(History.status({ticketId:number,state:'error',run:{data:{draft_edit:true,draft_edit_draft:false,
  source_refresh_required:true,status:'error'}}}),'Edit not saved · Instructions changed');
assert.equal(History.ticketDraftOutcome(chat).headline,'Internal note updated · Saved locally · Not posted');
assert.equal(History.ticketDraftSupersedes(chat,run),true);
const row=History.build([run],[],{},[chat],{})[0];
assert.equal(row.state,'finished');assert.equal(History.attentionReason(row),'');
assert.equal(row.preview,'Updated synthetic note.');
assert.equal(row.run,run,'An old request is not rewritten as successful');
assert.equal(JSON.stringify({chat,run}),unchanged,'All inference is display-only');
for(const [reply,note,label] of [
  ['New reply.','Old note.','Customer reply updated'],
  ['Old reply.','New note.','Internal note updated'],
  ['New reply.','New note.','Customer reply and internal note updated'],
  ['[No reply recommended. Close ticket.]','New note.','Internal note updated'],
  ['[Reply held pending specialist review. Keep current status.]','New note.','Internal note updated'],
  ['[Unfamiliar operator-only placeholder.]','New note.','Internal note updated'],
]){
  const turns=[{...initial,text:pair('Old reply.','Old note.')},{...saved,text:pair(reply,note)}];
  assert.equal(History.ticketDraftOutcome({...chat,turns}).headline,label+' · Saved locally · Not posted');
}
assert.equal(History.ticketDraftSupersedes({...chat,ticket_id:'5123457'},run),false);
assert.equal(History.ticketDraftSupersedes({...chat,turns:[initial,saved,failure]},run),false,'A new failure remains current');
assert.equal(History.ticketDraftSupersedes({...chat,turns:[initial,failure]},run),false);
for(const concern of [{recovery_required:true},{workflow:{stage:'uncertain'}},{post_status:'unconfirmed'},
  {recovery_action:'source_save'},{external_action_unconfirmed:true}]){
  assert.equal(History.ticketDraftSupersedes(chat,{...run,data:{...run.data,...concern}}),false);
}
for(const action of ['Post the note.','Close the ticket.','Send it.','Save this rule.']){
  assert.equal(History.ticketDraftSupersedes(chat,{...run,query:query+' '+action}),false);
}
const blocked={id:'guidance',route:'zendesk',ticketId:number,state:'finished',updatedAt:1000,
  data:{status:'finished',correction_save:{status:'blocked',message:'Synthetic owner verification needed.'}}};
const withSource=History.build([blocked,run],[],{},[chat],{})[0];
assert.match(History.attentionReason(withSource),/guidance save is still unresolved/);
const preflight={...run,state:'finished',data:{...blocked.data,status:'needs_input',
  needs_input:true,needs_clean_session:true,source_save_draft:true,turn_submitted:false}};
const stopped={...failure,status:'needs_input',reply_check:true,incoming_id:10};
const recovered={...chat,turns:[initial,stopped,{...saved,incoming_id:10}]};
assert.equal(History.ticketDraftSupersedes(recovered,preflight),true);
assert.match(History.attentionReason(History.build([preflight],[],{},[recovered],{})[0]),/guidance save is still unresolved/);
assert.equal(History.ticketDraftSupersedes({...recovered,turns:[initial,stopped,{...saved,incoming_id:11}]},preflight),false);
for(const concern of [{turn_submitted:true},{post_status:'unconfirmed'},{recovery_required:true}]){
  assert.equal(History.ticketDraftSupersedes(recovered,{...preflight,data:{...preflight.data,...concern}}),false);
}
const working=History.build([run,{id:'busy',ticketId:number,route:'zendesk',state:'running',updatedAt:1500}],[],{},[chat],{})[0];
assert.equal(working.state,'running','A saved edit cannot hide another working request');
console.log('PASS: saved reply/note/both/no-reply distinctions, persisted-order failure supersession, source/action/running guards and immutable history.');
