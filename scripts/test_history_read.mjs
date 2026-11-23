// Test the actual page handlers with synthetic saved runs; no live actions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import HistoryView from '../history-view.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const handlers = html.slice(html.indexOf('      function markRunRead('), html.indexOf("      if (typeof window !== 'undefined')", html.indexOf('      function markRunRead(')));
const runs = new Map();
const requestRuns = () => runs;
let calls = [], fail = false;
const context = vm.createContext({
  Date, HistoryView, requestRuns, conversationKey:HistoryView.key, isCurrentRun:run => Boolean(run.current),
  activeTicket:null, document:{visibilityState:'visible', hasFocus:() => true},
  renderRequestActivity() {},
  saveRequest:async (endpoint, payload) => {
    assert.equal(endpoint, 'chat-history');
    assert.equal(payload.action, 'mark_read');
    calls.push(payload.request_id);
    if (fail) throw new Error('Synthetic read receipt failure');
  },
});
vm.runInContext(handlers, context);
const add = (id, extra={}) => {
  const run = {id, route:'zendesk', ticketId:'5123456', state:'finished', seenAt:null, updatedAt:1, ...extra};
  runs.set(id, run); return run;
};
const old = add('old');
const latest = add('latest', {current:true});
const working = add('working', {state:'running'});
const other = add('other', {ticketId:'5654321'});
context.markVisibleResultRead();
assert.deepEqual(calls, ['old','latest'], 'Opening reads all completed runs in only this conversation');
assert.equal(HistoryView.build([...runs.values()]).find(row => row.ticketId === '5123456').unread, false);
assert.equal(other.seenAt, null, 'Other tickets stay unread');
assert.equal(working.seenAt, null, 'Opening a working run does not pre-read its future result');
context.markVisibleResultRead();
assert.equal(calls.length, 2, 'Repeated focus does not duplicate pending receipts');
await new Promise(resolve => setImmediate(resolve));
working.state = 'finished';
assert.equal(HistoryView.build([...runs.values()]).find(row => row.ticketId === '5123456').unread, true, 'A new completion lights the badge again');
context.document.visibilityState = 'hidden';
context.markVisibleResultRead();
assert.equal(working.seenAt, null, 'Hidden tabs never consume new results');
context.document.visibilityState = 'visible';
context.document.hasFocus = () => false;
context.markVisibleResultRead();
assert.equal(working.seenAt, null, 'Unfocused tabs never consume new results');
context.document.hasFocus = () => true;
context.markVisibleResultRead();
await new Promise(resolve => setImmediate(resolve));
assert.ok(working.seenAt);
fail = true;
context.markConversationRead('ticket:5654321');
await new Promise(resolve => setImmediate(resolve));
assert.equal(other.seenAt, null, 'A failed persistence request restores the unread indicator');
fail = false;
latest.current = false;
context.activeTicket = '5654321';
context.markVisibleResultRead();
await new Promise(resolve => setImmediate(resolve));
assert.ok(other.seenAt, 'Ticket transcript views without a selected run also clear the badge');

// Exercise the real restore handler to simulate a stale response after a click.
const restore = html.slice(html.indexOf('      async function restoreHistory('), html.indexOf("      document.querySelector('#clear-history')"));
context.saveRequest = async () => ({runs:[{...old, seenAt:null}], preferences:{}, ticket_history:[]});
Object.assign(context, {performance, renderRequestActivity() {}, showRequest() {},
  clearTimeout() {}, setTimeout:() => 1});
context.document.querySelector = () => ({});
old.restored = true;
vm.runInContext(`let historyDeletesPending = 0, historyMutationVersion = 0, historyPreferences = {}, historyRefreshTimer; ${restore}`, context);
await context.restoreHistory();
assert.ok(runs.get('old').seenAt, 'An old polling response cannot bring back New after a successful read');
context.saveRequest = async () => ({runs:[{...old, updatedAt:2, seenAt:null}], preferences:{}, ticket_history:[]});
await context.restoreHistory();
assert.equal(runs.get('old').seenAt, null, 'A genuinely newer saved result remains unread');

// A server-verified receipt repairs only its exact saved result, without
// reopening the conversation, clearing the composer or replacing local edits.
const warning = add('note-warning',{route:'xa-notes',ticketId:null,current:true,restored:false,
  data:{status:'partial',result:'Synthetic note',notes_chat:{id:'session',call_id:'call',attention:true}}});
const confirmed = {...warning,updatedAt:3,data:{...warning.data,status:'finished',post_status:'posted',
  verified_request_id:warning.id,post_receipt:{note_id:'synthetic-note'},
  notes_chat:{...warning.data.notes_chat,attention:false}}};
let renderedConfirmations=0, reopened=0;
Object.assign(context,{runInFlight:false,notesBusy:false,outputHasEdits:false,
  notesChat:{id:'session',call_id:'call'},
  output:{querySelector:()=>null},
  displayRunResult:()=>renderedConfirmations++,renderRequestRecovery() {},renderNotesChat() {},
  showRequest:()=>reopened++});
context.saveRequest=async()=>({runs:[confirmed],preferences:{},ticket_history:[]});
await context.restoreHistory();
assert.equal(renderedConfirmations,1);
assert.equal(warning.data.post_status,'posted');
assert.equal(reopened,0,'Receipt refresh must not navigate or clear the composer');
for(const guard of ['runInFlight','notesBusy','outputHasEdits']) {
  warning.data={...confirmed.data,status:'partial',post_receipt:null};
  context[guard]=true;
  await context.restoreHistory();
  context[guard]=false;
  assert.equal(renderedConfirmations,1,`${guard} protects current unsent work`);
}

assert.match(html, /markConversationRead\(conversationKey\(run\), false\);\s*renderRequestRecovery/, 'Opening a sidebar run batches conversation read rendering');
assert.match(html, /await refreshTickets\(number, true\);\s*if \(activeTicket === number\) markConversationRead/, 'Opening saved ticket transcripts uses the same read receipts');
console.log('PASS: conversation-wide read receipts, persistence failures, focus/visibility, future completions and stale polls.');
