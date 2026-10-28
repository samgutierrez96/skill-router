// Exercise the page's deletion handler without contacting external services.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const handler = html.slice(html.indexOf('      async function deleteHistoryRow('), html.indexOf('      async function openHistoryRow('));
const runs = new Map([
  ['first', {id:'first', key:'workflow:a', current:true}],
  ['second', {id:'second', key:'workflow:a'}],
  ['other', {id:'other', key:'workflow:b'}],
]);
let calls = 0, newChats = 0, renders = 0, refreshes = 0, confirm = false;
const status = {};
const requestRuns = () => runs;
requestRuns.tickets = [];
const context = vm.createContext({
  window:{confirm:() => confirm}, requestRuns,
  conversationKey:run => run.key, isCurrentRun:run => Boolean(run.current),
  document:{querySelector:selector => selector === '#new-request' ? {click:() => newChats++} : status},
  saveRequest:async (endpoint, payload) => {
    calls++; assert.equal(endpoint, 'chat-history');
    assert.equal(payload.action, 'delete'); assert.equal(payload.key, 'workflow:a');
    return {preferences:{}, ticket_history:[]};
  },
  refreshTickets:async () => refreshes++, renderRequestActivity:() => renders++,
  restoreHistory() {}, clearTimeout() {}, setTimeout:() => 1,
});
vm.runInContext(`let historyPreferences = {}; let activeTicket = null;
  let historyMutationVersion = 0; let historyDeletesPending = 0; let historyRefreshTimer;
  ${handler}`, context);
const row = {key:'workflow:a', title:'Synthetic case'};
await context.deleteHistoryRow(row);
assert.equal(calls, 0, 'Cancel does not delete anything');
assert.equal(runs.size, 3);
confirm = true;
context.saveRequest = async () => {throw new Error('Unavailable');};
await assert.rejects(context.deleteHistoryRow(row), /Unavailable/);
assert.equal(runs.size, 3, 'A failed deletion keeps the visible conversation');
assert.equal(newChats, 0);
context.saveRequest = async () => ({preferences:{}, ticket_history:[]});
await context.deleteHistoryRow(row);
assert.deepEqual([...runs.keys()], ['other'], 'Delete removes every turn in only the chosen conversation');
assert.equal(newChats, 1, 'Deleting the open conversation starts a new chat');
assert.equal(refreshes, 1);
assert.equal(renders, 1);
assert.equal(status.textContent, 'Conversation deleted.');
assert.equal(vm.runInContext('historyDeletesPending', context), 0);
// Responses from polls begun before deletion must be ignored.
assert.match(html, /if \(version !== historyMutationVersion \|\| historyDeletesPending\) return;/);
console.log('PASS: deletion cancellation, failure, whole-conversation removal, active-view reset and refresh protection.');
