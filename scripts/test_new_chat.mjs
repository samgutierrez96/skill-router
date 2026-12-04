// Actual page controls, no model, connector, or customer data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const elements = new Map();
function element() {return {hidden:false, value:'', textContent:'', addEventListener(type, fn) {this[type]=fn;}, focus() {}};}
const select = selector => {if (!elements.has(selector)) elements.set(selector, element()); return elements.get(selector);};
let modelCalls = 0, clears = 0;
const preparations = [];
const context = vm.createContext({
 document:{querySelector:select}, workflowMode:{value:'xa-notes'},
 input:{value:'Old caller', focus() {}}, localStorage:{removeItem() {}},
 setTimeout:() => 1, clearTimeout() {}, notesNewCall:element(), notesFollowUp:element(),
 notesChat:{id:'loaded-session',call_id:'old-call',ready:true}, notesAction:'follow_up',
 notesBusy:false, runInFlight:false, activeTicket:'5123456', selectedXaRoute:'agent-verification',
 historySelectionVersion:0,
 requestRuns:() => new Map(), isCurrentRun:() => false,
 clearForm() {clears++;context.input.value='';}, renderNotesChat() {},
 switchComposerDraft() {},
 fetch() {modelCalls++;throw Error('Unexpected network request');},
 prepareNotes(reset, options) {preparations.push({reset, options});},
});
vm.runInContext('let newChatPending = false;', context);
vm.runInContext(html.slice(html.indexOf('      function unstartedNotesCall('),
  html.indexOf('      function notesStartupRetryTarget(')), context);
const newHandler = html.slice(html.indexOf('      function startNewChat('),html.indexOf("      form.addEventListener('submit'"));
const callHandlers = html.slice(html.indexOf("      notesNewCall.addEventListener"),html.indexOf('      async function refreshNotesStatus'));
const payloadFunction = html.slice(html.indexOf('      function selectedNotesCall('),html.indexOf('      function acceptNotesResponse'));
vm.runInContext(newHandler + callHandlers + payloadFunction, context);
select('#new-request').click();
assert.equal(modelCalls,0,'New Chat must not submit a caller note');
assert.deepEqual(preparations,[],'New Chat must preserve an already warm notes session, even when switching workflows');
assert.equal(context.workflowMode.value,'auto');
assert.equal(context.activeTicket,null);
assert.equal(context.input.value,'');
assert.equal(context.notesChat.id,'loaded-session','Clicking New Chat must not discard the old session before routing');
assert.equal(vm.runInContext('notesPayload().new_chat',context),true,'Next routed notes request starts a distinct caller in the existing session');
assert.equal(context.notesAction,'new_call');
vm.runInContext('newChatPending=false;',context);
context.notesNewCall.click();
assert.equal(context.notesChat.id,'loaded-session');
assert.equal(vm.runInContext('notesPayload().new_chat',context),false,'Next Caller retains the warm session');
assert.equal(context.notesAction,'new_call');
context.notesFollowUp.click();
assert.equal(context.notesAction,'follow_up');
assert.equal(context.notesChat.call_id,'old-call');
context.notesChat.attention = true;
select('#new-request').click();
assert.equal(vm.runInContext('notesPayload().new_chat',context),true,'New chat stays explicit even after an interruption');
assert.equal(context.notesAction,'new_call');
assert.equal(preparations.length,0,'New chat must not run or replay the interrupted caller');
vm.runInContext('newChatPending=false;',context);
context.requestRuns = () => new Map([['saved', {route:'xa-notes',data:{notes_chat:{id:'archived-session',call_id:'archived-call'}}}]]);
context.isCurrentRun = () => true;
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('notesPayload().notes_chat_context',context))),
  {id:'archived-session',call_id:'archived-call',action:'follow_up'},'A saved caller must never send its follow-up into the new caller');
context.requestRuns = () => new Map();
assert.equal(clears,3);
assert.equal(preparations.length,0,'Next Caller and Follow-up must not warm up again');
context.notesChat = {ready:false};
select('#new-request').click();
assert.deepEqual(JSON.parse(JSON.stringify(preparations)),[{reset:false,options:{background:true}}]);
vm.runInContext('startNewChat(false)',context);
assert.equal(preparations.length,1,'Home must never prepare a cold notes session');
console.log('PASS: New Chat preserves the warm notes session; cold startup prepares without reset; Next Caller and Follow-up retain the loaded notes thread.');
