// Execute the real controls with local fixtures; no browser, provider or connectors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const listeners = new Map();
const runs = [];
const selector = {value:'agent360',dataset:{},addEventListener:(_, handler) => listeners.set('#ticket-browser', handler)};
const context = vm.createContext({
  status:{},
  cleanTicketChat:{ticket_id:'5123456',running:false}, activeTicket:'5123456',
  runInFlight:false, selectedXaRoute:null, workflowMode:{value:'zendesk'},
  syncXaTools() {},
  document:{querySelector:id => id==='#ticket-browser' ? selector : ({addEventListener:(_, handler) => listeners.set(id, handler)})},
  runRequest:(query, action, payload, _, options) => runs.push({query, action, payload, options}),
  data:{ticket_id:'5123456'},
  refreshDrafts:{addEventListener:(_, handler) => listeners.set('update-drafts', handler)},
});
vm.runInContext(html.slice(html.indexOf('      function ticketReplyCheckQuery('),
  html.indexOf('      function startTicketFromEntry(')), context);
for (const [start, end] of [
  ["      const checkBrowser =", "      document.querySelector('#ticket-leave').addEventListener"],
  ["        document.querySelector('#clean-session-draft').addEventListener", "        document.querySelector('#history-filters').addEventListener"],
  ["            refreshDrafts.addEventListener", '            output.append(refreshDrafts);'],
]) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, 'Find the actual page handler');
  vm.runInContext(html.slice(from, to), context);
}
for (const control of ['#clean-session-draft', 'update-drafts']) {
  listeners.get(control)();
  const run = runs.at(-1);
  assert.match(run.query, /^Revise the customer reply and internal note/);
  assert.match(run.query, /using my saved corrections and the existing draft/);
  assert.match(run.query, /not a request to check for new replies/);
  assert.doesNotMatch(run.query, /^Check for new replies|for the latest activity/i);
  assert.equal(run.payload.ticket_id, '5123456');
  assert.equal(run.payload.workflow_route, 'zendesk');
  assert.equal(run.payload.zendesk_review_id, undefined);
}
assert.equal(runs.length, 2, 'One model request per explicit revision click');
listeners.get('#ticket-check')();
assert.match(runs.at(-1).query, /^Check for new replies/);
assert.match(runs.at(-1).query, /for the latest activity/);
assert.equal(runs.at(-1).options.trialTicket, null);
selector.value='gumloop';
listeners.get('#ticket-browser')();
listeners.get('#ticket-check')();
assert.equal(runs.at(-1).options.trialTicket, '5123456');
assert.equal(selector.value,'agent360');
assert.equal(runs.at(-1).payload.browser_trial, undefined);
selector.value='gumloop';
listeners.get('#ticket-browser')();
context.activeTicket='5123457';
listeners.get('#ticket-check')();
assert.equal(runs.length,4,'A stale selection never switches targets');
context.activeTicket='5123456';
const count = runs.length;
context.runInFlight = true;
for (const handler of listeners.values()) handler();
assert.equal(runs.length, count, 'Busy controls cannot start additional requests');
context.runInFlight = false;
context.cleanTicketChat.running = true;
listeners.get('#clean-session-draft')();
assert.equal(runs.length, count, 'A running ticket cannot start a second revision');
context.cleanTicketChat.running = false;
context.cleanTicketChat.recovery_draft_request = 'Give me an internal note saying I filed the ticket with pricing.';
listeners.get('#clean-session-draft')();
assert.ok(runs.at(-1).query.includes(JSON.stringify(context.cleanTicketChat.recovery_draft_request)),
  'Recovery must preserve the pending note request, not just regenerate an old draft');
assert.match(runs.at(-1).query, /draft wording only/);
assert.match(runs.at(-1).query, /actions and instruction changes are prohibited/);
console.log('PASS: both draft-revision controls preserve edit intent; only explicit reply checks request latest activity; busy guards prevent duplicates.');
