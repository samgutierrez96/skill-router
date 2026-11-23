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
console.log('PASS: cleanup, actual merge and unknown profile review labels remain separate without changing action state.');
