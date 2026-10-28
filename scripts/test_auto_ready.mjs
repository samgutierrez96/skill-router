// Real preparation handler, delayed readiness, no model or external mutations.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('      async function prepareNotes('), html.indexOf("      notesReady.addEventListener"));
let finish, requests = 0, clears = 0;
const calls = [];
const context = vm.createContext({
  notesPreparationPromise:null, notesPreparationMessage:'', notesBusy:false,
  notesChat:{id:'old-session'}, newChatPending:true, outputVersion:1,
  workflowMode:{value:'auto'}, selectedXaRoute:null, notesBadge:{}, notesDescription:{},
  input:{value:'A note being typed'}, requestRuns:() => new Map(),
  setTimeout(resolve) {queueMicrotask(resolve);},
  renderNotesChat() {}, syncXaTools() {}, clearForm() {clears++;},
  document:{querySelector:() => ({})},
  acceptNotesResponse(data) {if (data.notes_chat) context.notesChat = data.notes_chat;},
  saveRequest(path, payload) {
    requests++; calls.push({path, payload});
    return new Promise(resolve => {finish = resolve;});
  },
});
vm.runInContext(source, context);
const first = vm.runInContext('prepareNotes(true, {background:true})', context);
const repeated = vm.runInContext('prepareNotes(true, {background:true})', context);
assert.equal(requests,1,'Concurrent preparation must share one ready request');
assert.equal(context.notesBusy,true);
assert.equal(context.workflowMode.value,'auto','Background warm-up must preserve automatic routing');
assert.equal(context.input.value,'A note being typed');
context.workflowMode.value = 'zendesk';
finish({status:'finished', notes_chat:{id:'prepared-session',ready:true}});
await Promise.all([first,repeated]);
assert.equal(context.workflowMode.value,'zendesk','Warm-up completion must not switch the operator back to notes');
assert.equal(context.newChatPending,false,'The next note must use the prepared session, without resetting it');
assert.equal(context.notesBusy,false);
assert.equal(context.notesPreparationPromise,null);
assert.equal(clears,0,'Automatic preparation must preserve in-progress typing');
assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{path:'notes-chat',payload:{action:'reset',chat_id:'old-session'}}]);

const blocked = vm.runInContext('prepareNotes(true, {background:true})', context);
finish({status:'error',message:'Verify the current call before replacing it.'});
await blocked;
assert.match(context.notesPreparationMessage,/Verify the current call/);
assert.equal(context.notesBusy,false);
assert.equal(clears,0);
console.log('PASS: Automatic ready runs once, preserves routing and typing, retains its prepared session and reports blocked preparation.');

context.notesChat = {id:'before-reset'};
context.newChatPending = true;
const joined = vm.runInContext('prepareNotes(true, {background:true})', context);
finish({status:'busy',notes_chat:{id:'other-tab-new-session',running:true}});
await new Promise(setImmediate);
assert.equal(calls.at(-1).payload.action,'status','Busy preparation must follow the server status');
finish({status:'finished',notes_chat:{id:'other-tab-new-session',running:true,ready:false}});
await new Promise(setImmediate);
finish({status:'finished',notes_chat:{id:'other-tab-new-session',running:false,ready:true}});
await joined;
assert.equal(context.notesChat.ready,true);
assert.equal(context.notesChat.id,'other-tab-new-session');
assert.equal(context.notesPreparationMessage,'','Clear the old busy message after preparation succeeds');
assert.equal(context.newChatPending,false);
assert.equal(calls.filter(call => call.payload.action === 'reset').length,3,'Do not reset a session already created by another tab');

context.notesChat = {id:'old-still-warming'};
const resetAfterReady = vm.runInContext('prepareNotes(true, {background:true})', context);
finish({status:'busy',notes_chat:{id:'old-still-warming',running:true}});
await new Promise(setImmediate);
finish({status:'finished',notes_chat:{id:'old-still-warming',running:false,ready:true}});
await new Promise(setImmediate);
assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),{path:'notes-chat',payload:{action:'reset',chat_id:'old-still-warming'}});
finish({status:'finished',notes_chat:{id:'fresh-after-warm',running:false,ready:true}});
await resetAfterReady;
assert.equal(context.notesChat.id,'fresh-after-warm','New Chat still creates a fresh session when only the old one was warmed');

const guard = vm.runInContext('prepareNotes(true, {background:true})', context);
finish({status:'busy',notes_chat:{running:true}});
await new Promise(setImmediate);
const beforeBlocked = requests;
finish({status:'finished',notes_chat:{id:'fresh-after-warm',running:false,attention:true}});
await guard;
assert.equal(requests,beforeBlocked,'An unresolved call must never be reset automatically');
assert.match(context.notesPreparationMessage,/needs attention/);
console.log('PASS: Cross-tab busy preparation follows completion, clears stale busy text, avoids duplicate resets and preserves unresolved calls.');
