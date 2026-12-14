// Pure saved-result projections. No customer state, browser, model or writes.
import assert from 'node:assert/strict';
import History from '../history-view.js';

for (const result of [
  'Admin shows the matching duplicate, but the required merge helper could not validate its pane. No merge was submitted. Slack and the OpsHub note remain pending.',
  'The merge helper needs repair before I can safely finish the authorized flow.',
]) {
  const data = {route:'xa-quick-slack', status:'finished', result,
    workflow_id:'synthetic-flow', workflow:{stage:'uncertain', message:'Generic response received.'}};
  const before = JSON.stringify(data);
  const state = History.escalationState(data);
  assert.equal(state.stage, 'blocked');
  assert.equal(state.message, result);
  assert.equal(History.reportedBlocker(data).message, result);
  assert.equal(JSON.stringify(data), before, 'Opening saved work cannot rewrite its outcome');
  assert.equal(state.posted_note, undefined, 'A blocker is not a posting receipt');
}
for (const result of [
  '```\nThe merge helper needs repair.\n```',
  '> The merge helper needs repair.',
  'The merge helper was repaired. The authorized workflow is complete.',
  'The draft is ready. Nothing was posted.',
]) {
  const data = {result, workflow:{stage:'uncertain'}};
  assert.equal(History.reportedBlocker(data), null);
  assert.equal(History.escalationState(data).stage, 'uncertain');
}
console.log('PASS: concrete helper blockers replace generic verification labels without changing saved evidence or authorizing retries.');
