// Provider-free display classification only. No saved state or connectors.
import assert from 'node:assert/strict';
import History from '../history-view.js';

const current='5123456',related='5123457';
const link='https://opendoor.zendesk.com/agent/tickets/'+related;
const boxes='```\n[No reply recommended. Close ticket.]\n```\n\n```\nSynthetic internal note only.\n```';
const rejected=[
  'Keep tickets separate: the closed ticket contains historical context. This is a new support episode, not an active split conversation.',
  'The older ticket is historical context. This is not a current split conversation.',
  'This is not an ongoing split conversation.',
  'This is not a verified active split conversation.',
  'There is no active split conversation.',
  'We can finish without an active split conversation.',
  'This is not the same conversation split across tickets.',
  'This is not an active merge candidate.',
  'This is not an active\nsplit conversation.',
  'This is not an active split conversation. The historical ticket is '+link+'.',
  'This is not an active split conversation. The older unanswered request at '+link+' belongs to a different support episode.',
  'No possible ticket merge. Keep tickets separate.',
  'Potential merge is not recommended; unrelated issues.',
  'I do not recommend merging these tickets.',
  '> Possible ticket merge: quoted reference only.',
];
for(const context of rejected){
  assert.equal(History.ticketMergeRecommendation(context),'',context);
  const value=boxes+'\n\n'+context;
  assert.equal(History.ticketMergeReview(value,current),null,context);
  for(const source of ['turn','run']){
    const row={ticketId:current,...(source==='turn'
      ?{ticketTurns:[{role:'assistant',status:'finished',text:value,at:1}]}
      :{runs:[{state:'finished',data:{result:value},updatedAt:1000}]})};
    assert.equal(History.ticketMergeForRow(row),null,source+': '+context);
    assert.equal(History.filter([row],'ticket-merges').length,0,source+': no merge-review filter entry');
    assert.doesNotMatch(History.attentionReason(row),/merge review/,source+': no merge attention reason');
  }
}

const positive=[
  'Possible ticket merge: #'+current+' → #'+related+'. No merge was performed.',
  'Recommend merging #'+current+' into #'+related+'.',
  'Merge #'+current+' into #'+related+'.',
  'There is an active split conversation.',
  'This is the same conversation split across tickets.',
  'The older ticket is not an active split conversation.\n\nRecommend merging #'+current+' into #'+related+'. No merge was performed.',
];
for(const context of positive){
  assert.ok(History.ticketMergeRecommendation(context),context);
  assert.equal(History.ticketMergeReview(boxes+'\n\n'+context,current)?.kind,'suggested',context);
}
const unresolved='```\nSynthetic reply.\n```\n\n```\nThe related request remains unanswered at '+link+'.\n```';
assert.equal(History.ticketMergeReview(unresolved,current)?.kind,'related','Genuine unresolved-link discovery is unchanged');
const answeredNotes=[
  'Support already answered this same question by email: '+link+'. No new question was provided.',
  'Already answered at '+link+'. Nothing remains unresolved.',
  'The same concern was answered in '+link+'. No further reply is needed.',
  'The prior response already covers this request: '+link+'.',
  'This is a duplicate request of '+link+'.',
];
for(const note of answeredNotes){
  const value='```\n[No reply recommended. Close ticket.]\n```\n\n```\n'+note+'\n```';
  assert.deepEqual(History.ticketMergeReview(value,current),{kind:'related',tickets:[{id:related,url:link}]},
    'No-reply does not settle consolidation: '+note);
  for(const source of ['turn','run']){
    const row={ticketId:current,...(source==='turn'
      ?{ticketTurns:[{role:'assistant',status:'finished',text:value,at:1}]}
      :{runs:[{state:'finished',data:{result:value},updatedAt:1000}]})};
    assert.equal(History.filter([row],'ticket-merges').length,1,source+': answered duplicate remains discoverable');
    assert.match(History.attentionReason(row),/merge review/,source+': answered duplicate needs review');
  }
  for(const rejection of [' Keep tickets separate: different support episode.',
    ' No merge needed: Sam chose to solve without consolidation.', ' Already merged.']){
    assert.equal(History.ticketMergeReview(value.replace(note,note+rejection),current),null,
      'Explicit separate/completed decision is preserved');
  }
  for(const appendix of ['Keep tickets separate: different support episode.',
    'No merge needed: Sam chose note-plus-solve.',
    'Keep tickets separate: '+link+' belongs to a different support episode.']){
    assert.equal(History.ticketMergeReview(value+'\n\n'+appendix,current),null,
      'An explicit appendix decision applies to the same linked internal-note candidate');
  }
}
const otherLink='https://opendoor.zendesk.com/agent/tickets/5123458';
const original={role:'assistant',status:'finished',text:unresolved,incoming_id:101,request_id:'base'};
const revision={...original,text:boxes+'\n\nRelated ticket: '+link,request_id:'edit',reply_check:true,reply_check_draft:true,
  correction_save:{status:'saved'},draft_update:{ticket_id:current,request_id:'edit',base_request_id:'base',
    destination:'local-ticket-draft',draft_version:'v2'}};
const expected=History.ticketMergeReview(unresolved,current);
const fromEdit=edit=>History.ticketMergeForDraft(edit.text,current,[original,edit]);
assert.deepEqual(fromEdit(revision),expected);
for(const change of [
  {incoming_id:102},{incoming_id:null},{message_link_unverified:true},{correction_save:null},
  {text:boxes+'\n\nRelated ticket: '+otherLink},
  ...['Keep tickets separate.','No merge needed.','Already merged.','Merge unavailable: Closed.',
    'This is not an active split conversation.'].map(reason=>({text:revision.text+'\n\n'+reason})),
  ...[{ticket_id:related},{request_id:'stale'},{base_request_id:'other'},{draft_version:null}]
    .map(fields=>({draft_update:{...revision.draft_update,...fields}}))
])assert.equal(fromEdit({...revision,...change}),null,JSON.stringify(change));
const editAgain={...original,request_id:'manual',text:boxes,draft_edit:true,draft_edit_draft:true,
  draft_update:{...revision.draft_update,base_request_id:'edit',request_id:'manual',draft_version:'v3'}};
assert.deepEqual(History.ticketMergeForDraft(boxes,current,[original,revision,editAgain]),expected);
assert.equal(History.ticketMergeForDraft(boxes,current,[original,{...revision,incoming_id:102},editAgain]),null);
assert.equal(History.ticketMergeForDraft(revision.text,current,[original,revision,editAgain]),null);
const answeredValue='```\n[No reply recommended. Close ticket.]\n```\n\n```\nSupport already answered this same question at '+link+'.\n```';
const savedClosedReason='Same requester, property and concern verified. No merge needed; the related email ticket is already closed. No actions taken.';
for(const explanation of [savedClosedReason,'Merge unavailable: the related ticket is Closed, not Solved. Nothing was merged.']){
  const value=answeredValue+'\n\n'+explanation;
  const blocker=History.ticketMergeBlocker(value,current);
  assert.equal(blocker?.kind,'blocked','An unavailable merge keeps its saved reason visible');
  assert.match(blocker.explanation,/closed/i);
  assert.deepEqual(blocker.tickets,[{id:related,url:link}]);
  assert.equal(History.ticketMergeReview(value,current),null,'An eligibility blocker is not an active merge recommendation');
  const row={ticketId:current,ticketTurns:[{role:'assistant',status:'finished',text:value,at:1}]};
  assert.equal(History.filter([row],'ticket-merges').length,0,'A non-actionable explanation does not inflate the merge queue');
}
for(const explanation of ['No merge needed; the destination is solved, not closed.',
  'Keep tickets separate: historical context from a closed ticket, not an active split conversation.',
  '> Merge unavailable: the related ticket is closed.',
  'No merge was performed.']){
  assert.equal(History.ticketMergeBlocker(answeredValue+'\n\n'+explanation,current),null,explanation);
}
assert.equal(History.ticketMergeBlocker('```\nMerge unavailable: related ticket is closed.\n```\n\n```\nSynthetic internal context.\n```',current),null,
  'Customer reply text does not create a blocker');
const ambiguous=answeredValue.replace(link,link+' and '+otherLink)+'\n\n'+savedClosedReason;
assert.deepEqual(History.ticketMergeBlocker(ambiguous,current)?.tickets,[],
  'A generic saved reason cannot select one of several note-only references');
assert.deepEqual(History.ticketMergeBlocker(ambiguous+'\n\nMerge unavailable: '+link+' is Closed.',current)?.tickets,
  [{id:related,url:link}],'Explicit blocker links bind only their own candidate');
assert.deepEqual(History.ticketMergeReview('```\nSynthetic reply.\n```\n\n```\nSupport already answered this same question at '+link+'.\n\nA related request remains unanswered at '+otherLink+'.\n```\n\nKeep tickets separate: '+link+' concerns another episode.',current),
  {kind:'related',tickets:[{id:'5123458',url:otherLink}]},'A rejected exact candidate does not hide an independent review');
for(const note of ['Historical reference: '+link+'.',
  'Support already answered a different, unrelated issue at '+link+'.',
  'This is not a duplicate request of '+link+'.',
  '> Support already answered this same question at '+link+'.']){
  assert.equal(History.ticketMergeReview('```\nSynthetic reply.\n```\n\n```\n'+note+'\n```',current),null,note);
}
assert.equal(History.ticketMergeReview('```\nSupport already answered this same question at '+link+'.\n```\n\n```\nInternal context only.\n```',current),null,
  'Customer reply text is not discovery evidence');
assert.equal(History.ticketMergeReview('```\nSynthetic reply.\n```\n\n```\nThis is not an active split conversation. The older unanswered request at '+link+' belongs to a different support episode.\n```',current),null,
  'A rejected comparison in the internal note cannot reappear through unresolved-link discovery');
assert.equal(History.ticketMergeReview('```\nSynthetic reply.\n```\n\n```\nThe historical reference is not an active split conversation.\n\nAn independent related request remains unanswered at '+link+'.\n```',current)?.kind,'related',
  'A rejected historical paragraph does not suppress an independent unresolved candidate');
console.log('PASS: answered duplicates retain neutral review and saved-turn/run attention; explicit separation, negated historical comparisons, independent candidates and existing suggestions remain correct.');
