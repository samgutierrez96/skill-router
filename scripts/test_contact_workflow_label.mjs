// Display-only, synthetic classification; never executes a customer action.
import assert from 'node:assert/strict';
import History from '../history-view.js';
const question='Which primary email should I keep?';
for(const route of ['xa-notes','xa-admin-account-merge','xa-quick-slack']) {
  for(const [result,label] of [
    ['The same phone number is listed twice on this profile.','OpsHub contact cleanup'],
    ['OpsHub contact cleanup started — no account merge needed.','OpsHub contact cleanup'],
    ['No Admin merge is required. Contact cleanup is blocked by missing phone type.','OpsHub contact cleanup'],
    ['Two customer accounts need identity confirmation.','Account merge'],
    ['Admin merge verified; contact cleanup pending.','Account merge'],
    ['Admin’s merge search could not submit from the background window.','Account merge'],
    ['Which primary email should I keep?','Customer profile review'],
    ['```\nReason for Call: Account merge\n```\nWhich primary email should I keep?','Customer profile review'],
  ]) {
    const data={route,result,input_question:question,needs_input:true};
    const before=JSON.stringify(data);
    assert.equal(History.contactWorkflowLabel(data),label);
    assert.equal(JSON.stringify(data),before,'A label changes no retained workflow, authority or receipt');
  }
}
assert.equal(History.contactWorkflowLabel({result:'Please provide the property address.'}),null);
for(const route of ['xa-notes','xa-admin-account-merge','agent-verification','xa-quick-slack']){
  const question='How is the matched profile related to the caller?\n- Same person\n- Different people';
  const data={route,status:'partial',needs_input:true,input_question:question,task_post_requested:true,
    result:'The escalation and OpsHub note remain pending.\n\n'+question};
  const frozen=JSON.stringify(data),pending=History.pendingOutcome(data);
  assert.equal(pending.headline,'OpsHub note pending · Profile review');
  assert.equal(pending.pendingPost,true,'A prerequisite label does not settle posting');
  assert.equal(History.status({run:{route,data}}),'Profile review · Reply needed');
  assert.equal(JSON.stringify(data),frozen);
  for(const uncertainty of ['OpsHub note posting is unconfirmed.','OpsHub note result unavailable.']){
    assert.equal(History.pendingOutcome({...data,result:uncertainty+'\n\n'+question}).headline,'OpsHub note posting not confirmed');
  }
  for(const stage of ['uncertain','integration_blocked','approval_blocked','slack_sent','complete']){
    assert.equal(History.pendingOutcome({...data,workflow:{stage,question}}).waitingOn,'',
      'An explicit uncertain/terminal or action-outcome stage cannot be relabelled as ordinary profile input');
  }
  const expired=History.pendingOutcome({...data,workflow:{stage:'needs_input',question,blocker_code:'opshub_auth_expired'}});
  assert.equal(expired.waitingOn,'');assert.match(expired.headline,/connection expired/);
  const manual={...data,result:'Admin’s merge search could not submit from the background window. No merge, Slack message, or OpsHub note was submitted.\n\nPlease merge the profiles in Admin. Tell me when done.'};
  assert.equal(History.pendingOutcome(manual).reportedNotPosted,true);
  assert.equal(History.pendingOutcome(manual).headline,'OpsHub note not posted (reported)');
  assert.equal(History.pendingOutcome({...manual,post_receipt:{note_id:'synthetic-posted'}}).reportedNotPosted,false,
    'Verified posting evidence still outranks reported non-posting');
}
console.log('PASS: cleanup, actual merge and unknown profile review labels remain separate without changing action state.');
