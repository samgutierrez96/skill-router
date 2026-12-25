// Exercise the actual page handlers with delayed responses, without connectors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import HistoryView from '../history-view.js';
import './test_ticket_merge_state.mjs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const submitHandler = html.slice(html.indexOf('      function renderWorkflow'), html.lastIndexOf('    </script>'));
const commandRouting = html.slice(html.indexOf('      function operatorRoutingText('), html.indexOf('      function ticketPayload('));
const notesSelection = html.slice(html.indexOf('      function selectedNotesCall('), html.indexOf('      function notesPayload('));
const clearHandler = html.slice(html.indexOf('      function clearForm('), html.indexOf('      function resizeInput('));
const draftHelpers = html.slice(html.indexOf('      const composerDrafts ='), html.indexOf('      input.value = readComposerDraft(composerDraftKey);'));
let submitRequest;
let continueRequest;
const payloads = [];
function element() {
  return {hidden:false, value:'', children:[], dataset:{}, scrollTop:0,
    getBoundingClientRect() {return {top:0,bottom:0};},
    attributes:{}, focus() {}, setAttribute(name,value) {this.attributes[name]=String(value);},
    getAttribute(name) {return this.attributes[name] ?? null;}, removeAttribute(name) {delete this.attributes[name];},
    classList:{toggle() {}}, querySelector(selector) {return selector === '.conversation-open' ? element() : null;},
    get firstChild() {return this.children[0] || null;},
    get nextSibling() {return this.parent?.children[this.parent.children.indexOf(this)+1] || null;},
    remove() {if (this.parent) {this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}},
    insertBefore(child, before) {child.remove();const at=before ? this.children.indexOf(before) : this.children.length;this.children.splice(at,0,child);child.parent=this;},
    replaceChildren(...children) {for (const child of [...this.children]) child.remove?.();this.children=[];this.append(...children);},
    append(...children) {for (const child of children) {child.remove?.();if (typeof child === 'object') child.parent=this;this.children.push(child);}},
    prepend(...children) {this.children.unshift(...children);},
    querySelectorAll(selector) {return selector === '.conversation-row'
      ? this.children.filter(child => child.className?.split(' ').includes('conversation-row')) : this.children;},
    addEventListener(type, handler) {this[type] = handler;}};
}
let finish;
let fail;
let requests = 0;
const rendered = [];
const requestTime = element();
const context = vm.createContext({
  HistoryView,
  localStorage:{getItem() {return null;},setItem() {},removeItem() {}},
  // Layout callbacks are covered by the real-browser fixtures, not this DOM stub.
  requestAnimationFrame() {return 0;},
  form: { addEventListener: (_, handler) => { submitRequest = handler; } },
  input: { value: 'Ticket #5124277', focus() {} },
  submittedRequest: {}, submittedText: {}, workState: element(), workStage: {}, workDetail: {}, workTime: {},
  runDetails: {}, runBreakdown: {}, runActivity: {replaceChildren() {}, append() {}},
  escalationMode: {value:'send_and_post'}, workflowMode:{value:'auto'}, routeStatus:{},
  workflowPanel:element(), workflowPanelBody:element(), updateWorkflowScrollHint() {}, workflowHeading:element(), workflowMessage:element(),
  workflowLinks:element(), workflowButtons:element(), workflowQuestion:element(),
  workflowContinue:element(), workflowReply:element(), workflowHelp:element(),
  workflowForm:{...element(),addEventListener: (type,handler) => {continueRequest = handler;}},
  document:{createElement:element, createTextNode:text => ({textContent:text}), querySelector:selector => selector === '#request-time' ? requestTime : element()}, crypto:webcrypto,
  submit: {}, status: element(), saveTools: {}, setInterval, clearInterval, TextDecoder,
  output: {...element(), classList: { add() {}, remove() {} }},
  resizeInput() {}, rememberDraftView() {}, API_BASE: '', performance,
  saveRequest:async () => ({status:'finished'}),
  renderOutput: (text) => rendered.push(text),
  syncTicketDraftEditors() {},
  ticketPayload() { return {}; }, activeTicket:null, refreshTickets:async () => {},
  notesBusy:false, notesChat:{}, notesAction:'new_call', notesPreparationPromise:null,
  renderNotesChat() {}, notesPayload() { return {}; }, acceptNotesResponse() {}, prepareNotes() {},
  fetch: (url, options) => {
    payloads.push(JSON.parse(options.body));
    requests++;
    return new Promise((resolve, reject) => {
      finish = (result, extra = {}) => resolve({ json: async () => ({ status: 'finished', result, route: 'zendesk', ...extra }) });
      fail = reject;
    });
  },
});
vm.runInContext(commandRouting, context);
// A filed physical incident is call evidence, not a technical-escalation ask.
// The split-word command must choose Notes without changing the submitted text.
for (const command of ['post it', 'post i t', 'POST I  T.', 'post\ti\tt']) {
  const query = `+1 202-555-0176\n123 Example St, Example City, NY 10001\nPolice officer called about unauthorized occupancy. Filed an incident report. ${command}`;
  assert.equal(vm.runInContext(`explicitWorkflowRoute(${JSON.stringify(query)})`, context), 'xa-notes');
}
for (const query of ['Caller said "post i t".', '`post i t`', '> post i t', '```\npost i t\n```']) {
  assert.equal(vm.runInContext(`explicitWorkflowRoute(${JSON.stringify(query)})`, context), null);
}
vm.runInContext(html.slice(html.indexOf('      function ticketReplyCheckQuery('), html.indexOf('      function startTicketFromEntry(')), context);
vm.runInContext(notesSelection, context);
// index.html declares these above the sliced range so boot code cannot read them
// before initialization; the slice needs them here for the same reason.
vm.runInContext(`let cleanTicketChat = null; let nativeProjectAvailable = typeof window === 'undefined';
let automaticMessageDraftsAvailable = false; let ticketEscalationAvailable = typeof window === 'undefined';
let draftFirstCorrectionsAvailable = false; let directDraftSavesAvailable = false;
let automaticCorrectionSavesAvailable = false; let inlineCorrectionDraftsAvailable = typeof window === 'undefined';
let inlineExistingRuleDraftsAvailable = typeof window === 'undefined';
let newChatPending = false; let runInFlight = false; let outputVersion = 0; let activeWorkflow = null; let selectedXaRoute = null; let correctionModeTicket = null; let renderedTicket = null; let outputHasEdits = false;\n${draftHelpers}\n${clearHandler}\n${submitHandler}`, context);
const event = { preventDefault() {} };
const first = submitRequest(event);
await submitRequest(event);
await submitRequest(event);
assert.equal(context.input.value, '', 'Submission clears the composer immediately');
assert.equal(context.submittedText.textContent, 'Ticket #5124277', 'Submitted text stays reviewable');
assert.equal(context.submittedRequest.open, false, 'Submitted request starts collapsed while running');
assert.doesNotMatch(html.match(/<details[^>]+id="submitted-request"[^>]*>/)[0], /\sopen(?:\s|>)/, 'Initial markup must not expand the submitted request');
assert.equal(context.workState.hidden, false, 'Progress card is visible during the request');
assert.equal(requestTime.hidden, false);
assert.match(requestTime.textContent, /^Elapsed time: [0-9.]+s$/);
assert.equal(context.output.className, 'output', 'No blank output card while waiting');
assert.equal(requests, 1, 'Repeated Enter must start only one run');
assert.equal(context.input.disabled, false, 'Composer stays editable during a run');
assert.equal(context.submit.disabled, true, 'Submission stays blocked during a run');
context.input.value = 'Drafting my next answer';
await submitRequest(event);
assert.equal(requests, 1, 'Typing and Enter cannot submit while running');
finish('final result');
await first;
assert.deepEqual(rendered, ['final result']);
assert.equal(context.input.value, 'Drafting my next answer', 'Completion preserves the draft');
assert.equal(requestTime.hidden, false, 'Processing time remains visible after progress disappears');
assert.match(requestTime.textContent, /^Processing time: [0-9.]+s$/);
assert.equal(context.submit.disabled, false);

context.input.value = 'Second ticket';
const second = submitRequest(event);
vm.runInContext('clearForm()', context);
finish('stale result');
await second;
assert.deepEqual(rendered, ['final result'], 'Clear must suppress the pending result');
assert.equal(context.status.textContent, '');
assert.equal(context.submittedRequest.hidden, true);
assert.equal(context.workState.hidden, true);
assert.equal(requestTime.hidden, true, 'Clearing the view hides its processing time');

context.input.value = 'Another ticket';
const third = submitRequest(event);
vm.runInContext('clearForm()', context);
fail(new Error('stale failure'));
await third;
assert.equal(context.status.textContent, '', 'Clear must suppress pending errors too');
assert.equal(context.submit.disabled, false);
console.log('PASS: duplicate submissions blocked; cleared results and errors stay cleared.');

// Progress must render before completion, including split UTF-8 / JSON chunks.
let push;
let completeStream;
const streamedResponse = {
  headers: {get: () => 'application/x-ndjson'},
  body: new ReadableStream({start(controller) {
    push = text => controller.enqueue(new TextEncoder().encode(text));
    completeStream = () => controller.close();
  }}),
};
context.streamedResponse = streamedResponse;
context.progress = [];
const streamed = vm.runInContext('readRunResponse(streamedResponse, event => progress.push(event))', context);
push('{"type":"progress","label":"Codex ');
push('started"}\n');
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(context.progress[0].label, 'Codex started', 'Progress arrives before result');
push('{"type":"result","data":{"status":"finished","result":"done"}}');
completeStream();
assert.equal((await streamed).result, 'done');
const brokenResponse = {headers:streamedResponse.headers, body:new ReadableStream({start(c) {c.close();}})};
context.brokenResponse = brokenResponse;
await assert.rejects(vm.runInContext('readRunResponse(brokenResponse, () => {})', context), /check OpsHub/);
console.log('PASS: input clears immediately; submitted text preserved; live stream and disconnect handling.');

context.input.value = 'buyer info escalated to verified owner, draft it';
const draft = submitRequest(event);
finish('Draft note', {route:'xa-quick-slack', has_note:true, workflow_id:'workflow-one', workflow:{stage:'drafted',draft_id:'draft-one',post_completion_version:'synthetic-version-one',message:'Saved, not sent.'}});
await draft;
assert.equal(context.workflowPanel.hidden, false);
assert.equal(context.workflowButtons.children[0].textContent, 'Post it');
context.workflowReply.value = 'post it';
const post = continueRequest(event);
assert.equal(context.workflowPanel.hidden, true, 'Prior workflow warnings and actions stay hidden while the continuation runs');
assert.equal(payloads.at(-1).workflow_id, 'workflow-one', 'Follow-up stays in original escalation');
assert.equal(payloads.at(-1).workflow_action, 'reply');
assert.equal(payloads.at(-1).query, 'post it');
assert.equal(payloads.at(-1).post_completion_version, 'synthetic-version-one', 'Typed Post it retains the displayed workflow snapshot version');
assert.notEqual(payloads.at(-1).request_id, payloads.at(-2).request_id);
finish('Posted note', {route:'xa-quick-slack', workflow_id:'workflow-one', workflow:{stage:'complete',posted_note:{note_id:'synthetic'},slack_url:'https://opendoor.slack.com/archives/CTEST/p1234567890',message:'Sent and posted.'}});
await post;
assert.equal(context.workflowForm.hidden, true, 'Completed escalation has no resend controls');
assert.equal(context.workflowButtons.children.length, 0, 'Confirmed completion clears verification');
assert.deepEqual(Array.from(context.workflowMessage.children, child => child.textContent),
  ['✓ Slack message sent', '✓ OpsHub note posted']);

context.input.value = 'Escalation with duplicate accounts';
const pending = submitRequest(event);
finish('Which email should remain primary?', {route:'xa-quick-slack', status:'partial', has_note:false, workflow_id:'workflow-two', workflow:{stage:'needs_input',question:'Which email should remain primary?'}});
await pending;
assert.equal(context.workflowQuestion.textContent, 'Which email should remain primary?');
assert.equal(context.workflowForm.hidden, false);
context.workflowReply.value = 'keep primary@example.test';
const reply = continueRequest(event);
assert.equal(payloads.at(-1).workflow_id, 'workflow-two');
finish('Still pending', {route:'xa-quick-slack', workflow_id:'workflow-two', workflow:{stage:'blocked'}});
await reply;
console.log('PASS: draft-to-post and merge replies keep their escalation context; partial results remain visible.');

context.input.value = 'seller final offer escalate to verified owner';
const restricted = submitRequest(event);
const denial = {route:'xa-quick-slack', workflow_id:'restricted-flow', status:'partial', has_note:false,
  blockers:['slack_channel_restricted'], workflow:{stage:'integration_blocked',
    blocker_code:'mcp_externally_shared_channel_restricted', message:'Connector blocks sending.'},
  tool_receipts:{truncated:false,calls:[{server:'codex_apps',tool:'slack.slack_send_message',outcome:'failed'}]},
  result:'Slack returned an `INVALID_ARGUMENT` error, so delivery is unconfirmed. The OpsHub note remains unposted.'};
const visible = HistoryView.pendingOutcome(denial);
assert.match(visible.detail,/blocked this send.*externally shared.*note remains unposted/);
assert.doesNotMatch(visible.detail,/unconfirmed/);
assert.match(HistoryView.pendingOutcome({...denial,blockers:[]}).detail,/unconfirmed/);
assert.match(HistoryView.pendingOutcome({...denial,tool_receipts:{...denial.tool_receipts,truncated:true}}).detail,/unconfirmed/);
assert.match(denial.result,/unconfirmed/, 'The original response must not be rewritten');
finish(denial.result, denial);
await restricted;
assert.equal(context.workflowHeading.textContent, 'Slack sending blocked by connector');
assert.equal(context.workflowButtons.children.length, 1);
assert.equal(context.workflowButtons.children[0].textContent, 'Create Slack draft');
assert.equal(context.workflowQuestion.textContent, 'Create a Slack draft below, then send it manually in Slack.');
const safeDraft = context.workflowButtons.children[0].click();
assert.equal(payloads.at(-1).workflow_action, 'draft');
assert.equal(payloads.at(-1).workflow_id, 'restricted-flow');
finish('Draft note', {route:'xa-quick-slack',workflow_id:'restricted-flow',workflow:{stage:'drafted',draft_id:'confirmed-draft'}});
await safeDraft;
assert.equal(context.workflowButtons.children[0].textContent, 'Post it');
context.input.value = 'Escalation with existing saved draft';
const existingDraft = submitRequest(event);
finish('Left in drafts', {route:'xa-quick-slack',workflow_id:'manual-send-flow',workflow:{stage:'integration_blocked',draft_id:'existing-draft',post_completion_version:'synthetic-version-manual',message:'Left the Slack message in drafts.'}});
await existingDraft;
assert.equal(context.workflowHeading.textContent, 'Slack draft saved · Destination unavailable');
assert.equal(context.workflowButtons.children.length, 1);
assert.equal(context.workflowButtons.children[0].textContent, 'Post it');
const manualPost = context.workflowButtons.children[0].click();
assert.equal(payloads.at(-1).workflow_action, 'post_note', 'Post it only posts the note after the manual Slack send');
assert.equal(payloads.at(-1).workflow_id, 'manual-send-flow');
assert.equal(payloads.at(-1).post_completion_version, 'synthetic-version-manual', 'Post button submits only the displayed draft version');
finish('Posted note', {route:'xa-quick-slack',workflow_id:'manual-send-flow',workflow:{stage:'complete',posted_note:{note_id:'synthetic'},slack_url:'https://opendoor.enterprise.slack.com/archives/CTEST/p1234567890123456',message:'Slack delivery and the OpsHub note are confirmed.'}});
await manualPost;
assert.equal(context.workflowButtons.children.length, 0, 'Manual-send completion has no verify or draft buttons');
assert.equal(context.workflowForm.hidden, true);
console.log('PASS: connector restrictions offer a draft rather than a repeated send confirmation.');

// Workflow-ticket forms have no Slack draft receipt. Opening a saved response
// offers an explicit note-only continuation, never a send or automatic post.
const workflowTicket = {
  status:'finished', route:'xa-quick-slack', workflow_id:'workflow-ticket-flow',
  result:'--- WORKFLOW TICKET ---\nFull Address:\n```\n100 Example St\n```\n\nWorkflow response:\n```\nSynthetic assessment follow-up.\n```',
  workflow:{stage:'uncertain', message:'Completion was not independently confirmed.'},
  tool_receipts:{version:1, truncated:false, calls:[
    {kind:'command', tool:'command_execution', outcome:'completed', result_check:'no-reported-error'},
    {kind:'mcp', server:'opshub', tool:'global_search', outcome:'completed', result_check:'no-reported-error'},
    {kind:'mcp', server:'codex_apps', tool:'slack.slack_search_public_and_private', outcome:'completed', result_check:'no-reported-error'},
  ]},
};
context.savedWorkflowTicket = workflowTicket;
const beforeTicketOpen = requests;
vm.runInContext('renderWorkflow(savedWorkflowTicket)', context);
assert.equal(requests, beforeTicketOpen, 'Opening the saved form performs no action');
assert.equal(workflowTicket.workflow.stage, 'uncertain', 'Presentation does not rewrite action evidence');
assert.equal(context.workflowHeading.textContent, 'Verify before retrying', 'A Post it button does not turn uncertainty into a receipt');
assert.deepEqual(Array.from(context.workflowButtons.children, button => button.textContent), ['Ticket fields','Post it','Verify current state']);
assert.match(context.workflowQuestion.textContent, /After submitting the ticket/);
const ticketPost = context.workflowButtons.children.find(button => button.textContent === 'Post it').click();
assert.equal(payloads.at(-1).workflow_action, 'post_note');
assert.equal(payloads.at(-1).workflow_id, 'workflow-ticket-flow');
assert.equal(payloads.at(-1).query, 'Post OpsHub note', 'The note-only command must not invent a Slack delivery claim');
await context.workflowButtons.children.find(button => button.textContent === 'Post it')?.click();
assert.equal(requests, beforeTicketOpen + 1, 'Repeated clicks do not start a second post');
finish('Confirmed posted note', {route:'xa-quick-slack', workflow_id:'workflow-ticket-flow', workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}});
await ticketPost;
assert.equal(context.workflowButtons.children.length, 0);
for (const change of [
  {status:'timeout'}, {status:'partial'}, {recovery_required:true},
  {workflow:{stage:'uncertain', posted_note:{note_id:'already-posted'}}},
  {workflow:{stage:'uncertain', note_id:'already-posted'}},
  {workflow:{stage:'needs_input', question:'Which email?'}},
  {workflow:{stage:'uncertain', blocker_code:'approval_rejected'}},
  {needs_input:true}, {blockers:['approval_rejected']},
  {workflow:{stage:'complete'}}, {workflow:{stage:'blocked'}},
]) {
  context.savedWorkflowTicket = {...workflowTicket, ...change};
  assert.equal(vm.runInContext('workflowTicketPostAvailable(savedWorkflowTicket)', context), false, JSON.stringify(change));
  vm.runInContext('renderWorkflow(savedWorkflowTicket)', context);
  const blockedPost = context.workflowButtons.children.find(button => button.textContent === 'Post it');
  if (change.workflow?.stage === 'needs_input') {
    assert.ok(blockedPost, 'The form posting control stays discoverable beside a real required answer');
    assert.equal(blockedPost.disabled, true, 'A required answer cannot be bypassed');
  } else assert.equal(Boolean(blockedPost), false);
}
context.savedWorkflowTicket = {...workflowTicket,status:'needs_input',source_refresh_required:true,
  workflow:{stage:'complete',posted_note:{note_id:'historical'},slack_url:'https://opendoor.slack.com/archives/CTEST/p1234567890123456'}};
vm.runInContext('renderWorkflow(savedWorkflowTicket)',context);
assert.equal(context.workflowHeading.textContent,'Request blocked · No new post');
assert.equal(context.workflowMessage.children.length,0,'A stale historical receipt must never produce current green checks');
assert.deepEqual(Array.from(context.workflowButtons.children,b=>b.textContent),['Ticket fields','Recheck saved request']);
assert.doesNotMatch(context.workflowQuestion.textContent,/After submitting|Post it|start.*fresh/i);
assert.match(context.workflowQuestion.textContent,/Nothing will be sent or posted/);
for (const change of [
  {result:'Urgent Escalation\n\nSynthetic assessment follow-up.', tool_receipts:null},
  {result:'A differently named workflow form.', tool_receipts:{...workflowTicket.tool_receipts, truncated:true}},
  {result:'Synthetic escalation draft.', tool_receipts:{calls:[{kind:'dynamic', tool:'exec'}]}},
  {workflow:{stage:'prepared'}}, {workflow:{stage:'uncertain', draft_id:'synthetic-draft'}},
]) {
  context.savedWorkflowTicket = {...workflowTicket, ...change};
  const before = requests;
  vm.runInContext('renderWorkflow(savedWorkflowTicket)', context);
  assert.equal(requests, before, 'Rendering alternate wording or saved state never posts');
  assert.equal(context.workflowButtons.children.filter(button => button.textContent === 'Post it').length,1);
  assert.doesNotMatch(context.workflowReply.placeholder, /type.*post it/i);
  if (context.savedWorkflowTicket.workflow.stage === 'uncertain') {
    assert.equal(context.workflowButtons.children.some(button => button.textContent === 'Verify current state'),true);
  }
}
const stalePost = context.workflowButtons.children.find(button => button.textContent === 'Post it');
context.savedWorkflowTicket = {...workflowTicket,workflow_id:'different-escalation'};
vm.runInContext('renderWorkflow(savedWorkflowTicket)', context);
const beforeStalePost = requests;
await stalePost.click();
assert.equal(requests,beforeStalePost,'A detached Post it button cannot continue a different escalation');
const replacedPost = context.workflowButtons.children.find(button => button.textContent === 'Post it');
vm.runInContext('renderWorkflow(savedWorkflowTicket)', context);
await replacedPost.click();
assert.equal(requests,beforeStalePost,'A replaced Post it button cannot replay even for the same escalation');
console.log('PASS: completed escalations offer retained Post it regardless of headings or tool transport; verification, pending-input, recovery, duplicate and stale-action guards remain.');

// Operational XA replies stay on their retained session even when Auto is selected.
context.input.value = 'synthetic verification';
vm.runInContext("selectedXaRoute = 'agent-verification'", context);
const taskStart = submitRequest(event);
assert.equal(payloads.at(-1).workflow_route, 'agent-verification');
finish('Case: closed | Outcome: allow | Agent: verified | Confidence: High 100', {
  route:'agent-verification', task_workflow_id:'opaque-task', workflow_label:'XA agent verification'
});
await taskStart;
assert.equal(context.workflowForm.hidden, true, 'Finished task with no question has no empty reply form');
assert.equal(context.workflowPanel.hidden, true);
context.workflowMode.value = 'auto';
vm.runInContext('selectedXaRoute = null', context);
context.input.value = 'answer for the same case';
const taskReply = submitRequest(event);
assert.equal(payloads.at(-1).task_workflow_id, 'opaque-task');
assert.equal(payloads.at(-1).workflow_id, undefined);
finish('Continued original case', {route:'agent-verification', task_workflow_id:'opaque-task'});
await taskReply;
console.log('PASS: XA operational replies retain their original workflow without starting a new case.');

const chooserButtons = ['xa-admin-account-merge', 'agent-verification'].map(route => ({
  dataset:{xaRoute:route}, attributes:{},
  addEventListener(type, handler) {this[type]=handler;},
  setAttribute(name, value) {this.attributes[name]=value;}
}));
const help = {};
const chooserMode = {value:'auto',addEventListener(type,handler) {this[type]=handler;}};
const chooserContext = vm.createContext({
  renderNotesChat() {}, clearForm() {}, switchComposerDraft() {},
  workflowMode:chooserMode,input:{focus() {}},
  document:{querySelectorAll:selector=>selector === "[data-xa-route]" ? chooserButtons : [],querySelector:()=>help}
});
const chooserScript = html.slice(html.indexOf("      document.querySelectorAll('[data-xa-route]')"), html.indexOf('      const workflowPanelBody ='));
vm.runInContext(`let runInFlight = false; let selectedXaRoute = null;\n${chooserScript}`,chooserContext);
chooserButtons[1].click();
assert.equal(chooserMode.value,'auto');
assert.equal(vm.runInContext('selectedXaRoute',chooserContext),'agent-verification');
assert.equal(chooserButtons[1].attributes['aria-pressed'],'true');
assert.match(help.textContent,/phone or email/);
chooserButtons[0].click();
assert.equal(chooserMode.value,'auto');
assert.equal(vm.runInContext('selectedXaRoute',chooserContext),'xa-admin-account-merge');
assert.match(help.textContent,/primary email/);
vm.runInContext('runInFlight = true',chooserContext);
chooserButtons[1].click();
assert.equal(vm.runInContext('selectedXaRoute',chooserContext),'agent-verification','Workflow navigation stays available during a run');
console.log('PASS: XA workflow section selects each real route and shows its required inputs.');

context.workflowMode.value = 'xa-notes';
context.input.value = 'caller post it';
const noteQuestion = submitRequest(event);
finish('Which primary email should remain?', {route:'xa-notes', task_route:'xa-notes',
  task_workflow_id:'pending-note', needs_input:true, input_question:'Which primary email should remain?'});
await noteQuestion;
assert.equal(context.workflowForm.hidden,false);
assert.equal(context.workflowQuestion.textContent,'Which primary email should remain?');
assert.match(context.status.textContent,/Waiting for your reply/);
context.workflowReply.value = 'primary@example.test';
const primaryReply = continueRequest(event);
assert.equal(payloads.at(-1).task_workflow_id,'pending-note');
finish('Completed note', {route:'xa-notes',task_route:'xa-notes',task_workflow_id:'pending-note'});
await primaryReply;
assert.equal(context.workflowPanel.hidden,true,'Completed notes do not show an unnecessary merge question');
console.log('PASS: XA note primary-email questions remain visible and resume the original posting session.');

// Switching workspace must detach the composer from an invisible saved ticket.
const ticketRouting = vm.createContext({workflowMode:{value:'zendesk'}});
const ticketFunction = html.slice(html.indexOf('      function ticketPayload('), html.indexOf('      function renderTicketChat('));
vm.runInContext(commandRouting, ticketRouting);
vm.runInContext(`let selectedXaRoute = null; let activeTicket = '5123456';\n${ticketFunction}`, ticketRouting);
const routeTicket = query => JSON.parse(vm.runInContext(`JSON.stringify(ticketPayload(${JSON.stringify(query)}))`, ticketRouting));
assert.equal(routeTicket('Draft a follow-up').ticket_id, '5123456');
ticketRouting.workflowMode.value = 'auto';
assert.deepEqual(routeTicket('iwt reschedule seller'), {});
assert.equal(routeTicket('Ticket #5789012').ticket_id, '5789012');
ticketRouting.workflowMode.value = 'xa-notes';
assert.deepEqual(routeTicket('post it'), {});
console.log('PASS: Auto detect and call notes never inherit a saved Zendesk ticket from another workspace.');

// Explicit operator commands override stale workspace and saved ticket context.
const commandCases = [
  ['Seller final offer escalated to Test Advisor.', 'xa-quick-slack'],
  ['You were supposed to escalate to Test Advisor lol', 'xa-quick-slack'],
  ['Switch this to escalations', 'xa-quick-slack'],
  ['Switch this to escalaations', 'xa-quick-slack'],
  ['You were supposed to escalte to Test Advisor lol', 'xa-quick-slack'],
  ['Seller final offer escaltaed to Test Advisor', 'xa-quick-slack'],
  ['Please escelate this to Test Advisor; draft only', 'xa-quick-slack'],
  ['Property offer address. Post it.', 'xa-notes'],
  ['+1 202-555-0176 123 Example St, Example City, NY 10001. Police officer called about unauthorized occupancy. Filed an incident report. post i t', 'xa-notes'],
  ['Mentioned ticket #5123456 during the call. Post it!', 'xa-notes'],
  ['Property access. Escalate to Eric Mangin.', 'xa-quick-slack'],
  ['Find the existing thread. Escalate to #support-hsa-escalations.', 'xa-quick-slack'],
  ['Do not escalate to Eric. Post it.', 'xa-notes'],
  ['Do not escalte to Test Advisor. Post it.', 'xa-notes'],
];
vm.runInContext(ticketFunction, context);
for (const [query, route] of commandCases) {
  vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; requestRuns.ticketHistory = [{ticket_id:'5123456',context_version:'command-fixture'}];", context);
  context.workflowMode.value = 'zendesk';
  context.input.value = query;
  const pendingCommand = submitRequest(event);
  assert.equal(payloads.at(-1).workflow_route, route);
  assert.equal(payloads.at(-1).ticket_id, undefined, 'Action commands detach from the previous ticket');
  assert.equal(payloads.at(-1).query, query, 'Person, channel and thread context reach the workflow unchanged');
  finish('Command fixture complete', {route});
  await pendingCommand;
}
assert.deepEqual(routeTicket('Property access. Escalate to Eric.'), {});
vm.runInContext('requestRuns.ticketHistory=[];',context);
console.log('PASS: explicit Post it and Escalate to commands select their workflows over stale Zendesk context.');

// Future-use saves belong to the selected owner, not the command they discuss.
for (const query of [
  'tell me to escalate to Test Listing Partner next time. They need to be notified on our end. save where it needs to be saved',
  'Remember this rule: escalate to Test Listing Partner',
  'Save this for future use: escalated to Test Listing Partner',
]) {
  vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; newChatPending = false;", context);
  context.workflowMode.value = 'zendesk';
  context.input.value = query;
  const saveGuidance = submitRequest(event);
  await new Promise(setImmediate);
  assert.equal(payloads.at(-1).workflow_route, 'zendesk');
  assert.equal(payloads.at(-1).ticket_id, '5123456');
  assert.equal(payloads.at(-1).ticket_escalation, undefined);
  assert.equal(payloads.at(-1).workflow_switch, undefined);
  finish('Synthetic source review', {route:'zendesk',ticket_id:'5123456',response_kind:'maintenance'});
  await saveGuidance;
}
console.log('PASS: future-use escalation guidance stays with the selected workflow without a handoff.');

// Reporting a completed escalation as draft content must not claim it again.
for (const query of [
  'Give me a reply saying I already escalated to Test Listing Partner.',
  'I already escalated it to Test Listing Partner. I just need a customer reply letting them know.',
  'Update the draft to mention this was escalated to Test Listing Partner. Do not send or post.',
  'The reply should say I escalated this to Test Listing Partner.',
  'Just let them know I escalated it to Test Listing Partner.',
  'Make sure they know I escalated to our team!!',
  'Let them know we already escalated to the team.',
  'Please make sure the seller knows I escalated it to our team.',
]) {
  vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; newChatPending = false; requestRuns.ticketHistory = [{ticket_id:'5123456',context_version:'already-claimed'}];", context);
  context.workflowMode.value = 'zendesk';
  context.input.value = query;
  assert.equal(vm.runInContext(`isEscalationReplyEdit(${JSON.stringify(query)})`, context), true, query);
  const replyEdit = submitRequest(event);
  assert.equal(payloads.at(-1).workflow_route, 'zendesk', query);
  assert.equal(payloads.at(-1).ticket_id, '5123456');
  assert.equal(payloads.at(-1).query, query, 'Retain the operator correction verbatim');
  for (const key of ['ticket_escalation','workflow_switch','workflow_id','workflow_action']) {
    assert.equal(payloads.at(-1)[key], undefined, key);
  }
  finish('```\nUpdated reply\n```\n\n```\nInternal note\n```', {route:'zendesk',ticket_id:'5123456'});
  await replyEdit;
}
for (const query of [
  'escalated to Test Listing Partner',
  'Give me a reply saying I escalated to Test Listing Partner. Send it.',
  'Update the reply: escalated to Test Listing Partner. Post the note.',
  'Revise the reply: escalated to Test Listing Partner. Escalate to Test Advisor too.',
  'Customer said give me a reply saying escalated to Test Listing Partner.',
  '"Give me a reply saying I escalated to Test Listing Partner."',
  'Give me a reply saying I escalated to Test Listing Partner. Do not send it; post the note.',
  'Give me a reply saying I escalated to Test Listing Partner. Save this rule.',
]) {
  assert.equal(vm.runInContext(`isEscalationReplyEdit(${JSON.stringify(query)})`, context), false, query);
}
console.log('PASS: already-escalated wording revisions retain the ticket without another handoff; positive actions and bare escalation shorthand remain outside that exception.');

// A direct switch from the selected saved ticket carries only its opaque binding.
vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; newChatPending = false; requestRuns.ticketHistory = [{ticket_id:'5123456', context_version:'ticket-v1'}];", context);
context.workflowMode.value = 'zendesk';
context.input.value = 'Please escalate this to Test Listing Partner; draft only';
const ticketEscalation = submitRequest(event);
assert.equal(payloads.at(-1).workflow_route, 'xa-quick-slack');
assert.deepEqual(payloads.at(-1).ticket_escalation, {ticket_id:'5123456', context_version:'ticket-v1'});
assert.equal(payloads.at(-1).ticket_id, undefined, 'An escalation cannot enter the Zendesk writer');
assert.equal(payloads.at(-1).workflow_id, undefined, 'A new ticket switch cannot reuse another escalation');
assert.equal(payloads.at(-1).notes_chat_context, undefined);
finish('Ticket escalation question', {route:'xa-quick-slack',workflow_id:'ticket-escalation-flow',workflow:{stage:'needs_input'}});
await ticketEscalation;
context.input.value = 'is this not in the ticket information?';
const ticketEscalationReply = submitRequest(event);
assert.equal(payloads.at(-1).workflow_id, 'ticket-escalation-flow', 'Follow-up retains the ticket escalation session');
assert.equal(payloads.at(-1).ticket_escalation, undefined, 'Follow-up does not start a second handoff');
finish('Retained ticket escalation', {route:'xa-quick-slack',workflow_id:'ticket-escalation-flow',workflow:{stage:'needs_input'}});
await ticketEscalationReply;
vm.runInContext('requestRuns.ticketHistory = [];', context);
console.log('PASS: selected ticket switches carry a server-bound context reference and replies retain the escalation.');

// Conversational escalation wording and the ticket's Escalate control both hand off the saved ticket.
for (const query of ['Escalate this.', 'ok lets escalate over there', 'Escalate this ticket to the escalations workflow.']) {
  vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; newChatPending = false; requestRuns.ticketHistory = [{ticket_id:'5123456', context_version:'ticket-v4'}];", context);
  context.workflowMode.value = 'zendesk';
  vm.runInContext(`requestRuns().set('selected-saved-ticket',{id:'selected-saved-ticket',
    route:'zendesk',ticketId:'5123456',viewVersion:outputVersion,state:'finished',
    data:{status:'finished',route:'zendesk',ticket_id:'5123456'}});`,context);
  context.input.value = query;
  const conversational = submitRequest(event);
  assert.equal(payloads.at(-1).workflow_route, 'xa-quick-slack', query);
  assert.deepEqual(payloads.at(-1).ticket_escalation, {ticket_id:'5123456', context_version:'ticket-v4'}, query);
  assert.equal(payloads.at(-1).ticket_id, undefined, query);
  assert.equal(payloads.at(-1).chat_binding, undefined, 'A ticket handoff uses its exact version binding, not an ordinary chat reply');
  finish('Ticket escalation question', {route:'xa-quick-slack',workflow_id:'ticket-escalation-flow',workflow:{stage:'needs_input'}});
  await conversational;
}
vm.runInContext('requestRuns.ticketHistory = [];', context);
assert.equal(vm.runInContext("explicitWorkflowRoute('should I escalate this?')", context), null,
  'A question about escalating is not a workflow switch');
console.log('PASS: conversational escalation wording and the ticket Escalate control carry the saved ticket context.');

// A missing saved version is a blocker, not permission to drop the ticket.
vm.runInContext("clearForm(); selectedXaRoute=null; activeTicket='5123456'; newChatPending=false; requestRuns.ticketHistory=[];",context);
context.workflowMode.value='zendesk'; context.input.value='Escalate this.';
const beforeMissingHandoff=payloads.length;
await submitRequest(event);
assert.equal(payloads.length,beforeMissingHandoff,'A ticket handoff without saved context cannot start a context-free escalation');
assert.match(context.status.textContent,/Reopen the ticket/);
assert.equal(context.input.value,'Escalate this.','The blocked operator request is preserved');

// Do not submit the new handoff to a still-running older backend.
vm.runInContext("clearForm(); selectedXaRoute = null; activeTicket = '5123456'; newChatPending = false; ticketEscalationAvailable = false; requestRuns.ticketHistory = [{ticket_id:'5123456',context_version:'ticket-v2'}];", context);
context.workflowMode.value = 'zendesk';
context.input.value = 'escalated to Test Listing Partner';
const beforeOldBackend = payloads.length;
await submitRequest(event);
assert.equal(payloads.length, beforeOldBackend);
assert.match(context.status.textContent, /needs a local service restart/);
assert.equal(context.input.value, 'escalated to Test Listing Partner', 'Activation blocker preserves unsent text');
vm.runInContext('ticketEscalationAvailable = true; requestRuns.ticketHistory = [];', context);
assert.equal(vm.runInContext('isEscalationSwitchQuery("you were supposed to escalate to Test Advisor; do not send")', context), true,
  'No-send limits the action; it must not lose the selected caller during a workflow switch');
for (const query of ['Do not escalte to Test Advisor', 'do not switch this to escalaations',
  'no escalaations', '"escalte to Test Advisor"', '`escalte to Test Advisor`',
  '> escalte to Test Advisor', '```\nescalte to Test Advisor\n```']) {
  assert.equal(vm.runInContext(`isEscalationSwitchQuery(${JSON.stringify(query)})`, context), false, query);
  assert.equal(vm.runInContext(`explicitWorkflowRoute(${JSON.stringify(query)})`, context), null, query);
}
for (const word of ['estate', 'escalator', 'calculate', 'escalationish', 'deescalate']) {
  assert.equal(vm.runInContext(`operatorRoutingText(${JSON.stringify(word)})`, context), word);
}

// A workflow correction carries opaque caller identity, not editable customer facts.
for (const query of ['You were supposed to escalte to Test Advisor lol',
  'Actually remove this note. The seller wants to ask about appliances. Escalate to Test Advisor; draft only.']) {
  vm.runInContext('clearForm(); selectedXaRoute = null; activeTicket = null; newChatPending = false;', context);
  context.workflowMode.value = 'xa-notes';
  context.input.value = 'Synthetic caller. Draft only.';
  const selectedNote = submitRequest(event);
  finish('Synthetic original note', {route:'xa-notes', notes_chat:{id:'switch-chat',call_id:'switch-call'}});
  await selectedNote;
  const selectedRun = vm.runInContext('[...requestRuns().values()].find(isCurrentRun)', context);
  context.input.value = query;
  const switchedNote = submitRequest(event);
  assert.equal(payloads.at(-1).workflow_route, 'xa-quick-slack');
  assert.deepEqual(payloads.at(-1).workflow_switch, {request_id:selectedRun.id, chat_id:'switch-chat',call_id:'switch-call'});
  assert.equal(payloads.at(-1).notes_chat_context, undefined, 'The new workflow must not resume the Notes project');
  assert.equal(payloads.at(-1).review_context_id, undefined, 'Workflow reviews cannot substitute for an operational switch');
  assert.equal(payloads.at(-1).escalation_mode, 'send_and_post', 'Transport preserves the selected mode');
  assert.equal(payloads.at(-1).query, query, 'Routing never rewrites the operator request or drops draft-only limits');
  finish('Synthetic escalation', {route:'xa-quick-slack',workflow_id:'switched-escalation',workflow:{stage:'needs_input'}});
  await switchedNote;
  assert.equal(context.workflowMode.value, 'xa-quick-slack');
}
console.log('PASS: correction switches the selected Notes caller to Escalations with bound identity.');

// Main-composer revisions must behave like replies to the selected escalation.
const retainedId = 'switched-escalation';
for (const query of ["lol dont say XA is asking. I'm posting the ticket, so use first person instead.",
  'Correct the draft: keep the complete workflow field pack.', 'Save this correction moving forward.',
  'Actually, please replace this note. The seller wants to ask about appliances. Draft only.',
  'tell me to escalate to Test Listing Partner next time. save where it needs to be saved',
  'Also, just for clarification, I would be the Owner for this workflow.']) {
  context.input.value = query;
  const revision = submitRequest(event);
  assert.equal(payloads.at(-1).workflow_id,retainedId);
  assert.equal(payloads.at(-1).workflow_action,'reply','A wording correction does not authorize posting');
  assert.equal(payloads.at(-1).workflow_route,'xa-quick-slack');
  assert.ok(payloads.at(-1).review_context_id,'Retain the selected draft as correction evidence');
  finish('Corrected complete field pack.',{route:'xa-quick-slack',response_kind:'maintenance',
    review_conversation_key:`workflow:${retainedId}`,workflow_id:retainedId,workflow:{stage:'prepared'}});
  await revision;
  assert.equal(vm.runInContext('conversationKey([...requestRuns().values()].find(isCurrentRun))',context),`workflow:${retainedId}`);
  assert.deepEqual(Array.from(context.workflowButtons.children,b=>b.textContent),['Post it']);
}
const correctionPost = context.workflowButtons.children[0].click();
assert.equal(payloads.at(-1).workflow_id,retainedId);
assert.equal(payloads.at(-1).workflow_action,'post_note');
finish('Note confirmed.',{route:'xa-quick-slack',workflow_id:retainedId,workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}});
await correctionPost;
assert.equal(context.workflowButtons.children.length,0,'Confirmed posting never offers a duplicate');
context.input.value = '+1 202-555-0199 100 Example St, Example, SC 29000 buyer called about a new issue';
const beforeDifferentCaller = payloads.length;
await submitRequest(event);
assert.equal(payloads.length,beforeDifferentCaller,'A different caller requires explicit New chat; never silently split or reuse the selected workflow');
assert.match(context.status.textContent,/New chat or Next caller/);
vm.runInContext('newChatPending = true; clearForm();',context);
context.input.value = '+1 202-555-0199 100 Example St, Example, SC 29000 buyer called about a new issue';
const differentCaller = submitRequest(event);
assert.equal(payloads.at(-1).workflow_id,undefined,'A clearly different caller must not inherit this escalation');
assert.equal(payloads.at(-1).review_context_id,undefined,'Different callers never inherit correction evidence');
finish('Different caller draft.',{route:'xa-quick-slack',workflow_id:'different-caller',workflow:{stage:'prepared'}});
await differentCaller;
console.log('PASS: conversational escalation corrections, future-use saves and Post it retain the same chat and action identity.');

// Resolve independent requests out of order using the real request/view handlers.
const overlapping = [];
context.fetch = (url, options) => new Promise(resolve => {
  overlapping.push({payload:JSON.parse(options.body), finish:data => resolve({json:async () => ({status:'finished', ...data})})});
});
context.ticketPayload = query => ({ticket_id:query.includes('5789012') ? '5789012' : '5123456'});
context.saveRequest = async (path, payload) => path === 'zendesk-review'
  ? {status:'finished',ticket:{ticket_id:payload.ticket_id},review_id:'a'.repeat(32)} : {status:'finished'};
vm.runInContext('clearForm(); selectedXaRoute = null;', context);
context.workflowMode.value = 'zendesk';
context.input.value = 'Ticket #5123456';
const pendingA = submitRequest(event);
await new Promise(setImmediate);
const idA = overlapping[0].payload.request_id;
vm.runInContext('clearForm()', context);
assert.equal(context.submit.disabled, false, 'New request unlocks the composer while an earlier stream is pending');
context.input.value = 'Ticket #5789012';
const pendingB = submitRequest(event);
await new Promise(setImmediate);
const idB = overlapping[1].payload.request_id;
assert.equal(overlapping.length, 2, 'Independent tickets can both be submitted before either completes');
overlapping[0].finish({result:'A completed in the background', route:'zendesk', ticket_id:'5123456'});
await pendingA;
assert.equal(context.workState.hidden, false, 'An older completion must not hide the current request progress');
assert.equal(context.submit.disabled, true, 'An older completion must not change the current request controls');
assert.notEqual(rendered.at(-1), 'A completed in the background');
vm.runInContext(`showRequest(${JSON.stringify(idA)})`, context);
assert.equal(rendered.at(-1), 'A completed in the background', 'Completed background work can be reopened');
overlapping[1].finish({result:'B completed in the background', route:'zendesk', ticket_id:'5789012'});
await pendingB;
assert.equal(rendered.at(-1), 'A completed in the background', 'Another completion cannot replace the selected result');
vm.runInContext(`showRequest(${JSON.stringify(idB)})`, context);
assert.equal(context.submittedRequest.open,false,'Reopening a running request must keep its submitted text collapsed');
assert.equal(rendered.at(-1), 'B completed in the background');
vm.runInContext('clearForm()', context);
context.input.value = 'Ticket #5123456';
const guarded = submitRequest(event);
await new Promise(setImmediate);
vm.runInContext('clearForm()', context);
context.input.value = 'Ticket #5123456';
await submitRequest(event);
assert.equal(overlapping.length, 3, 'A conversation already running cannot be submitted twice');
overlapping[2].finish({result:'Guarded result', route:'zendesk', ticket_id:'5123456'});
await guarded;
console.log('PASS: overlapping ticket requests keep separate progress/results; background completion never changes the active request; duplicate ticket work is blocked.');

// A fresh ticket must override a helper left selected by an earlier workflow.
ticketRouting.workflowMode.value = 'auto';
vm.runInContext("selectedXaRoute = 'agent-verification'", ticketRouting);
assert.equal(routeTicket('5138842').ticket_id, '5138842');
assert.equal(routeTicket('5138842?').ticket_id, '5138842');
assert.equal(routeTicket('ticket: 5138842').ticket_id, '5138842');
console.log('PASS: bare ticket IDs and ticket: IDs override stale XA helper selection.');

// Correct & remember carries the current pair of boxes into the same ticket turn.
context.currentOutput = () => '```\nEdited customer reply.\n```\n\n```\nEdited internal note.\n```';
vm.runInContext("clearForm(); correctionModeTicket = '5123456';", context);
context.input.value = 'Include the other customer question too.';
const correction = submitRequest(event);
assert.equal(overlapping.at(-1).payload.ticket_correction, true);
assert.match(overlapping.at(-1).payload.correction_example, /Edited internal note/);
assert.equal(overlapping.at(-1).payload.ticket_id, '5123456');
overlapping.at(-1).finish({result:context.currentOutput(), route:'zendesk', ticket_id:'5123456',
  correction_save:{status:'saved', paths:['/temporary/project/AGENTS.md'], changes:[], message:'Verified local save'}});
await correction;
assert.equal(vm.runInContext('correctionModeTicket',context), null, 'Correction mode does not transfer to another request');
console.log('PASS: correction requests include both edited boxes, retain their ticket, and consume correction mode after submission.');

// The sidebar start action submits immediately; opening saved history remains separate.
const entryControls = new Map();
const originalSelector = context.document.querySelector;
context.document.querySelector = selector => {
  if (!entryControls.has(selector)) entryControls.set(selector, element());
  return entryControls.get(selector);
};
context.syncXaTools = () => {};
const entryScript = html.slice(html.indexOf('      function ticketEntryNumber('), html.indexOf("      document.querySelector('#ticket-check').addEventListener"));
vm.runInContext(entryScript, context);
for (const value of ['5123456', '#5123456', 'Ticket #5123456', 'ticket: 5123456', 'https://example.zendesk.com/agent/tickets/5123456']) {
  assert.equal(vm.runInContext(`ticketEntryNumber(${JSON.stringify(value)})`,context),'5123456');
}
entryControls.get('#ticket-number').value = 'Ticket #5123456';
const startCount = overlapping.length;
const fromSidebar = entryControls.get('#ticket-open').click();
await new Promise(setImmediate);
assert.equal(overlapping.length, startCount + 1, 'Start ticket must submit immediately, without a second main-composer action');
assert.equal(overlapping.at(-1).payload.query, vm.runInContext("ticketReplyCheckQuery('5123456')",context));
assert.equal(overlapping.at(-1).payload.zendesk_review_id, 'a'.repeat(32));
assert.equal(overlapping.at(-1).payload.workflow_route, 'zendesk');
assert.equal(vm.runInContext("[...requestRuns().values()].filter(run => run.ticketId === '5123456' && run.state === 'running').length",context),1);
entryControls.get('#ticket-open').click();
assert.equal(overlapping.length, startCount + 1, 'Repeated Start ticket reopens progress without submitting twice');
overlapping.at(-1).finish({result:'Sidebar ticket completed',route:'zendesk',ticket_id:'5123456'});
await fromSidebar;
entryControls.get('#ticket-number').value = 'invalid';
entryControls.get('#ticket-open').click();
assert.equal(overlapping.length,startCount + 1);
assert.match(entryControls.get('#ticket-help').textContent,/Enter a ticket number/);
context.document.querySelector = originalSelector;
console.log('PASS: sidebar Start ticket accepts Ticket # IDs and starts visible work immediately; duplicate clicks do not duplicate requests.');

// Follow-up corrections remain one conversation even with many request records.
context.ticketPayload = () => ({ticket_id:'5123456'});
vm.runInContext('clearForm()', context);
context.fetch = async () => ({json:async () => ({status:'finished', result:'Corrected draft', ticket_id:'5123456', route:'zendesk'})});
context.input.value = 'Please correct the draft';
await submitRequest(event);
const rows = vm.runInContext('conversationRows()', context);
assert.equal(rows.filter(row => row.ticketId === '5123456').length, 1);
assert.ok(!html.includes('id="correct-ticket"'));
assert.ok(!html.includes('id="save-draft"'));
console.log('PASS: corrections keep one conversation row; redundant correction/export buttons are removed.');

// Public workflow commentary remains visible across later generic tool events.
let stageStream;
const stageBody = new ReadableStream({start(controller) { stageStream = controller; }});
context.fetch = async () => ({headers:{get:()=>'application/x-ndjson'},body:stageBody});
context.ticketPayload = () => ({ticket_id:'5678901'});
vm.runInContext('clearForm()', context);
context.input.value = 'Ticket #5678901';
const stageRun = submitRequest(event);
await new Promise(resolve => setTimeout(resolve, 0));
const sendStage = value => stageStream.enqueue(new TextEncoder().encode(JSON.stringify(value)+'\n'));
sendStage({type:'progress',label:'Workflow update',detail:'Contact cleanup verified. Preparing the escalation.'});
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(context.workDetail.textContent,'Contact cleanup verified. Preparing the escalation.');
sendStage({type:'progress',label:'Running a workflow tool'});
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(context.workDetail.textContent,'Contact cleanup verified. Preparing the escalation.');
sendStage({type:'result',data:{status:'finished',route:'zendesk',ticket_id:'5678901',result:'Fixture completed'}});
stageStream.close();
await stageRun;
console.log('PASS: actual workflow-stage details remain visible while tools run.');

// Outcome messages must never erase the independent processing time.
vm.runInContext("displayRunResult({status:'finished', result:'Posted note', route:'xa-notes', post_status:'posted'}, '12.34')", context);
assert.equal(requestTime.textContent, 'Processing time: 12.3s');
vm.runInContext("displayRunResult({status:'partial', result:'Question', needs_input:true}, '25.67')", context);
assert.equal(requestTime.textContent, 'Processing time: 25.7s');
vm.runInContext("displayRunResult({status:'finished', result:'Saved', timing:{total_ms:4567}}, undefined)", context);
assert.equal(requestTime.textContent, 'Processing time: 4.6s', 'Saved responses use their recorded timing');
vm.runInContext('clearForm()', context);
context.input.value = 'Failure fixture';
context.fetch = async () => { throw new Error('Fixture connection failure'); };
await submitRequest(event);
assert.equal(requestTime.hidden, false);
assert.match(requestTime.textContent, /^Processing time: [0-9.]+s$/, 'Failed requests keep elapsed time');
console.log('PASS: live and completed timing survives posting, questions, saved responses and failures; clearing hides it.');

// Retrying keeps the failed request's identity even after switching workspaces.
const recoveryElements = new Map(['#request-recovery','#retry-request','#recovery-message'].map(id => [id, element()]));
const previousSelector = context.document.querySelector;
context.document.querySelector = selector => recoveryElements.get(selector) || previousSelector(selector);
vm.runInContext('clearForm()', context);
context.failedRetry = {id:'retry-fixture', query:'Correct the SMS for this caller', route:'zendesk', ticketId:'5140909', state:'error', elapsed:'18.2',
  data:{status:'error',message:'Incomplete response'}, payload:{workflow_route:'zendesk', ticket_id:'5140909', ticket_correction:true, correction_example:'Edited SMS'}};
vm.runInContext("requestRuns().set(failedRetry.id, failedRetry); renderRequestRecovery(failedRetry)", context);
assert.equal(recoveryElements.get('#request-recovery').hidden, false);
assert.equal(recoveryElements.get('#retry-request').textContent, 'Check previous request');
const retryPayloads = [];
let finishRetry;
context.fetch = (url, options) => {
  retryPayloads.push(JSON.parse(options.body));
  return new Promise(resolve => { finishRetry = () => resolve({json:async () => ({status:'finished',route:'zendesk',ticket_id:'5140909',result:'Recovered draft'})}); });
};
context.workflowMode.value = 'xa-notes';
vm.runInContext("selectedXaRoute = 'agent-verification'; activeTicket = '9999999';", context);
const retryPromise = vm.runInContext('retryRequest(failedRetry)', context);
await vm.runInContext('retryRequest(failedRetry)', context);
assert.equal(retryPayloads.length, 1, 'Double-clicking Retry starts only one request');
assert.equal(retryPayloads[0].ticket_id, '5140909');
assert.equal(retryPayloads[0].workflow_route, 'zendesk');
assert.equal(retryPayloads[0].ticket_correction, undefined);
assert.equal(retryPayloads[0].correction_example, undefined);
assert.match(retryPayloads[0].query, /^Check the outcome of my previous request\./);
assert.match(retryPayloads[0].query, /do not send, post, merge, close, create Slack drafts/);
assert.notEqual(retryPayloads[0].request_id, 'retry-fixture');
assert.equal(recoveryElements.get('#request-recovery').hidden, true, 'Retry controls hide while work is running');
finishRetry();
await retryPromise;
assert.equal(recoveryElements.get('#request-recovery').hidden, true, 'Successful retry has no Retry control');
assert.equal(context.failedRetry.elapsed, '18.2', 'Failed attempt keeps its own processing time');

// An interrupted ticket handoff verifies only its retained escalation handle.
context.failedEscalationRetry = {id:'failed-handoff',query:'escalated to Test Listing Partner',
  route:'xa-quick-slack',state:'error',data:{workflow_id:'retained-escalation',status:'error'},
  payload:{ticket_escalation:{ticket_id:'5123456',context_version:'old'},
    workflow_switch:{call_id:'unrelated-call'},escalation_mode:'send_and_post',
    workflow_action:'send_and_post',new_chat:true,review_context_id:'unrelated-request'}};
const recoveryCount = retryPayloads.length;
const verifyEscalation = vm.runInContext('retryRequest(failedEscalationRetry)', context);
await vm.runInContext('retryRequest(failedEscalationRetry)', context);
assert.equal(retryPayloads.length, recoveryCount + 1);
assert.equal(retryPayloads.at(-1).workflow_id, 'retained-escalation');
assert.equal(retryPayloads.at(-1).workflow_action, 'verify');
assert.equal(retryPayloads.at(-1).escalation_mode, 'draft');
for (const key of ['ticket_escalation','workflow_switch','ticket_id','new_chat','review_context_id']) {
  assert.equal(retryPayloads.at(-1)[key], undefined, `${key} cannot replay during verification`);
}
assert.equal(retryPayloads.at(-1).query, 'Verify the previous outcome without making changes.');
finishRetry(); await verifyEscalation;
context.failedEscalationRetry = {...context.failedEscalationRetry,data:{status:'error'}};
const beforeNoHandle = retryPayloads.length;
await vm.runInContext('retryRequest(failedEscalationRetry)', context);
assert.equal(retryPayloads.length, beforeNoHandle, 'Missing handle must never create a new escalation');
assert.match(recoveryElements.get('#recovery-message').textContent, /no saved escalation session/);

// A valid saved explanation rejected by the old format gate needs no new run.
const previousSaveRequest = context.saveRequest;
const previousFailedRetry = context.failedRetry;
const savedRecoveryCalls = [];
context.saveRequest = async (endpoint, payload) => {
  savedRecoveryCalls.push({endpoint,payload});
  return payload.action === 'recover_answer'
    ? {status:'finished',saved_response:{status:'finished',route:'zendesk',ticket_id:'5140909',
        response_kind:'review',recovered_from_format_error:true,result:'The outcome was correct; use focused lookups.'}}
    : {status:'finished'};
};
context.failedRetry = {id:'saved-explanation',query:'Why was this slow?',route:'zendesk',ticketId:'5140909',
  state:'error',elapsed:'6.5',data:{status:'contract_error',result:'The outcome was correct; use focused lookups.'}};
vm.runInContext('requestRuns().set(failedRetry.id, failedRetry)',context);
const beforeSavedRecovery = retryPayloads.length;
await vm.runInContext('retryRequest(failedRetry)',context);
assert.equal(savedRecoveryCalls[0].payload.action,'recover_answer');
assert.equal(savedRecoveryCalls[0].payload.request_id,'saved-explanation');
assert.equal(retryPayloads.length,beforeSavedRecovery,'Saved-answer recovery never calls /api/run');
assert.equal(context.failedRetry.state,'finished');
assert.equal(context.failedRetry.elapsed,'6.5','Original elapsed time is retained');
assert.equal(recoveryElements.get('#request-recovery').hidden,true);
context.saveRequest = previousSaveRequest;
context.failedRetry = previousFailedRetry;

// Saved errors without a browser payload can still recover their original ticket.
context.failedRetry = {...context.failedRetry, id:'restored-failure', query:'Ticket #5140909', payload:undefined};
const restoredRetry = vm.runInContext('retryRequest(failedRetry)', context);
assert.equal(retryPayloads.at(-1).ticket_id, '5140909');
finishRetry(); await restoredRetry;
vm.runInContext("renderRequestRecovery({state:'error',data:{workflow_id:'existing-escalation'}})", context);
assert.equal(recoveryElements.get('#request-recovery').hidden, true, 'Escalations use their existing Verify control');
context.failedRetry = {id:'missing-call',query:'Post my call note',route:'xa-notes',state:'error',data:{}};
const beforeMissingCall = retryPayloads.length;
await vm.runInContext('retryRequest(failedRetry)', context);
assert.equal(retryPayloads.length, beforeMissingCall, 'Missing call identity must not start a new caller session');
assert.match(recoveryElements.get('#recovery-message').textContent, /saved call identity is unavailable/);
context.failedRetry = {id:'known-call',query:'yes',route:'xa-notes',state:'error',payload:{new_chat:true},data:{notes_chat:{id:'notes-one',call_id:'call-one'}}};
const verifyNotes = vm.runInContext('retryRequest(failedRetry)', context);
assert.equal(retryPayloads.at(-1).notes_recovery, 'verify');
assert.equal(retryPayloads.at(-1).new_chat, false, 'Recovery must never carry the original New chat flag into verification');
assert.equal(retryPayloads.at(-1).notes_chat_context.action, 'follow_up');
assert.equal(retryPayloads.at(-1).notes_chat_context.call_id, 'call-one');
finishRetry(); await verifyNotes;
// An explicit preflight rejection can retry the original new call, never a verification prompt.
context.failedRetry = {id:'unstarted-call', query:'Seller called to reschedule. Post it.', route:'xa-notes', state:'error',updatedAt:123,
  data:{request_started:false,turn_submitted:false,recovery_action:'new_call'}};
context.saveRequest = async () => ({runs:[context.failedRetry],notes_chat:{id:'current-notes',call_id:'settled-call'}});
vm.runInContext('requestRuns().set(failedRetry.id,failedRetry); failedRetry.viewVersion=outputVersion; requestRuns.notesRetryAvailable=true;',context);
vm.runInContext('renderRequestRecovery(failedRetry)', context);
assert.equal(recoveryElements.get('#retry-request').textContent, 'Try note again');
const beforeUnstarted = retryPayloads.length;
const retryUnstarted = vm.runInContext('retryRequest(failedRetry)', context);
await vm.runInContext('retryRequest(failedRetry)', context);
assert.equal(retryPayloads.length, beforeUnstarted + 1);
assert.equal(retryPayloads.at(-1).query, 'retry');
assert.equal(retryPayloads.at(-1).notes_startup_retry.request_id, 'unstarted-call');
assert.equal(retryPayloads.at(-1).notes_startup_retry.updated_at, 123);
assert.equal(retryPayloads.at(-1).notes_chat_context, undefined);
assert.equal(retryPayloads.at(-1).notes_recovery, undefined);
finishRetry(); await retryUnstarted;
assert.equal(vm.runInContext("unstartedNotesCall({route:'xa-notes',data:{request_started:false,recovery_action:'follow_up'}})", context), false);
vm.runInContext('clearForm()', context);
assert.equal(recoveryElements.get('#request-recovery').hidden, true);
console.log('PASS: Retry preserves ticket/instructions/corrections, blocks duplicate clicks, retains failed timing and avoids replaying escalation actions or losing call identity.');

// A background completion stays new until its completed result is opened.
vm.runInContext('clearForm()', context);
context.document.hasFocus = () => false;
const unreadRequests = [];
const readReceipts = [];
context.saveRequest = async (endpoint, payload) => {
  if (endpoint === 'chat-history' && payload.action === 'mark_read') readReceipts.push(payload);
  if (endpoint === 'zendesk-review') return {status:'finished',ticket:{ticket_id:payload.ticket_id},review_id:'a'.repeat(32)};
  return {status:'finished'};
};
context.fetch = (url, options) => new Promise(resolve => {
  const payload = JSON.parse(options.body);
  unreadRequests.push({payload, finish:() => resolve({json:async () => ({status:'finished',route:'zendesk',ticket_id:payload.ticket_id,result:'Completed draft'})})});
});
context.ticketPayload = () => ({ticket_id:'5143306'});
context.input.value = 'Ticket #5143306';
const unreadFirst = submitRequest(event);
await new Promise(setImmediate);
vm.runInContext('clearForm()', context);
context.ticketPayload = () => ({ticket_id:'5143085'});
context.input.value = 'Ticket #5143085';
const unreadSecond = submitRequest(event);
await new Promise(setImmediate);
unreadRequests[0].finish(); await unreadFirst;
assert.equal(vm.runInContext("conversationRows().find(row => row.ticketId === '5143306').unread", context), true);
assert.equal(readReceipts.length, 0, 'Background completion is not marked read');
vm.runInContext("showRequest(conversationRows().find(row => row.ticketId === '5143306').run.id)", context);
assert.equal(vm.runInContext("conversationRows().find(row => row.ticketId === '5143306').unread", context), false);
assert.equal(readReceipts.length, 1, 'Opening a completed result saves a read receipt');
unreadRequests[1].finish(); await unreadSecond;
assert.equal(vm.runInContext("conversationRows().find(row => row.ticketId === '5143085').unread", context), true);
vm.runInContext("showRequest(conversationRows().find(row => row.ticketId === '5143085').run.id)", context);
assert.equal(vm.runInContext("conversationRows().find(row => row.ticketId === '5143085').unread", context), false);
assert.equal(readReceipts.length, 2);
context.document.hasFocus = () => true;
console.log('PASS: background completions remain New until opened; read state is saved independently for each ticket.');

vm.runInContext(`showRunDetails({timing:{routing_ms:1,preparation_ms:2,execution_ms:65000,total_ms:96000},runtime_timing:{instruction_queue_ms:31000,pool_queue_ms:0,queue_ms:0,completed_ms:65000}})`, context);
assert.match(context.runBreakdown.textContent, /Shared instruction wait: 31\.00s/);
assert.match(context.runBreakdown.textContent, /Ticket slot wait: 0\.00s/);
assert.match(context.runBreakdown.textContent, /Turn completed 65\.00s/);
console.log('PASS: shared instruction and ticket queue waits are shown separately from Codex completion.');

vm.runInContext('clearForm(); activeWorkflow=null; selectedXaRoute=null;', context);
context.workflowMode.value = 'auto';
context.ticketPayload = () => ({});
context.input.value = 'Seller called about their appointment. Draft only.';
let readyFinished;
context.notesPreparationPromise = new Promise(resolve => {readyFinished = resolve;});
let noteSubmissions = 0;
context.fetch = async () => {
  noteSubmissions++;
  return {json:async () => ({status:'finished',route:'xa-notes',result:'Synthetic draft'})};
};
const waitingNote = submitRequest(event);
await Promise.resolve();
assert.equal(noteSubmissions,0,'A note must wait for the already-running ready turn');
assert.equal(context.input.value,'Seller called about their appointment. Draft only.');
context.notesPreparationPromise = null;
readyFinished({status:'finished'});
await waitingNote;
assert.equal(noteSubmissions,1,'Submit exactly once after preparation, without another ready turn');
console.log('PASS: A note entered during automatic preparation waits, preserves the text and submits exactly once afterward.');

const mergeQuestion = 'Which email should be primary: primary@example.invalid or alternate@example.invalid? Posting is pending account consolidation.';
context.legacyPendingNote = {status:'partial',route:'xa-notes',task_post_requested:true,
  notes_chat:{id:'loaded-notes',call_id:'pending-call',call_count:1,attention:true},
  result:'```\nProperty Address: N/A\n\nFollow Up Link: N/A\n```\n\n' + mergeQuestion};
vm.runInContext("displayRunResult(legacyPendingNote, '23.4')", context);
assert.equal(context.workflowPanel.hidden,false,'A saved merge question must open the continuation panel');
assert.equal(context.workflowForm.hidden,false,'The operator must have an editable reply field');
assert.equal(context.workflowQuestion.textContent,mergeQuestion.split('?')[0]+'?','Reply controls do not repeat the surrounding blocker/status prose');
assert.match(context.workflowHeading.textContent,/Customer profile review/,'An email question alone does not prove separate accounts');
assert.match(context.status.textContent,/Posting pending/);
assert.equal(vm.runInContext('activeWorkflow',context),'notes','The email answer must remain attached to the original notes workflow');
console.log('PASS: Legacy merge questions open the reply workflow instead of remaining hidden in Operator context.');

const emailChoices = context.workflowButtons.children;
assert.deepEqual(emailChoices.map(button => button.textContent), ['primary@example.invalid','alternate@example.invalid']);
let choicePayloads = [], finishChoice;
context.notesChat = {id:'loaded-notes',call_id:'pending-call'};
context.notesPayload = () => ({notes_chat_enabled:true, notes_chat_context:{
  id:context.notesChat.id,call_id:context.notesChat.call_id,action:context.notesAction}});
context.fetch = (url, options) => {
  choicePayloads.push(JSON.parse(options.body));
  return new Promise(resolve => {finishChoice = () => resolve({json:async () => ({status:'finished',route:'xa-notes',result:'Synthetic completed note'})});});
};
vm.runInContext(`requestRuns().set('pending-original', {id:'pending-original', route:'xa-notes',
  viewVersion:++outputVersion,
  query:'Synthetic original caller note', state:'finished', createdAt:Date.now()-1000,
  data:{status:'partial',needs_input:true,notes_chat:{id:'loaded-notes',call_id:'pending-call'},result:'Which email?'}});`,context);
const chooseEmail = emailChoices[1].click();
emailChoices[1].click();
assert.equal(choicePayloads.length,1,'Repeated email clicks must not submit a second continuation');
const pendingConversation = vm.runInContext("conversationRows().filter(row => row.key === 'notes:pending-call')",context);
assert.equal(pendingConversation.length,1,'The working reply stays inside the original caller conversation');
assert.equal(pendingConversation[0].runs.length,2,'Original note and in-flight email answer share one row');
assert.equal(pendingConversation[0].title,'Synthetic original caller note','The email does not replace the original chat title');
assert.equal(pendingConversation[0].state,'running');

assert.equal(choicePayloads[0].query,'alternate@example.invalid');
assert.equal(choicePayloads[0].workflow_route,'xa-notes');
assert.equal(choicePayloads[0].notes_chat_context.id,'loaded-notes');
assert.equal(choicePayloads[0].notes_chat_context.call_id,'pending-call');
assert.equal(choicePayloads[0].notes_chat_context.action,'follow_up');
assert.equal(choicePayloads[0].new_chat,undefined,'Choosing email must not start a fresh chat');
assert.ok(emailChoices.every(button => button.disabled),'Disable both choices while the request runs');
finishChoice(); await chooseEmail;
assert.equal(vm.runInContext("conversationRows().find(row => row.key === 'notes:pending-call').runs.length",context),2,'A response without call metadata keeps the captured continuation identity');

vm.runInContext("displayRunResult(legacyPendingNote, '23.4')", context);
context.notesChat = {id:'other-session',call_id:'other-call'};
context.workflowButtons.children[0].click();
assert.equal(choicePayloads.length,1,'A historical email choice cannot act on another caller');
assert.match(context.status.textContent,/Open the current call/);
console.log('PASS: Email buttons submit the chosen email once in the same call, disable while running and reject stale caller choices.');

for (const [question, expected] of [
  ['The current handoff shows December 10, 2026, at 19:00 UTC, but provider confirmation is not established. Is that the appointment you scheduled?\nAnswers:\n- Yes, that slot\n- A different slot\n- Not booked', ['Yes, that slot','A different slot','Not booked']],
  ['The current records show different slots. Which did you schedule on this call?\nAnswers:\n- December 10, 2026, at 12 p.m. CT\n- December 11, 2026, at 9 a.m. CT\n- A different slot', ['December 10, 2026, at 12 p.m. CT','December 11, 2026, at 9 a.m. CT','A different slot']],
  ['Which name is correct: Alex Example or Jordan Example?', ['Alex Example','Jordan Example']],
  ['Is this Alex Example or Jordan Example?', ['Alex Example','Jordan Example']],
  ['Which name is correct—Alex Example or Jordan Example?', ['Alex Example','Jordan Example']],
  ['Which time works: 9:00 or 9:30?', ['9:00','9:30']],
  ['Was the appraisal appointment December 8, 2026, at 9:00 or 9:30 a.m., and in which time zone?', []],
  ['Which profile belongs to the caller?\n1. Alex Example\n2. Jordan Example', ['Alex Example','Jordan Example']],
  ['Which name is correct?\n- **Alex Example**\n- **Jordan Example**', ['Alex Example','Jordan Example']],
  ['Not posted yet. This number matches Alex Example and Jordan Example, with duplicate Alex profiles. Which person called, and what primary email should I keep?', ['Alex Example','Jordan Example']],
  ['This phone number matches Alex Example, Jordan Example, and Casey Example. Which person called?', ['Alex Example','Jordan Example','Casey Example']],
  ['This number matches Alex Example and Alex Example. Which person called?', []],
  ['This number matches two profiles and needs review. Which person called?', []],
  ['This number matches Alex Example and Jordan Example. What primary email should I keep?', []],
  ['What is the caller’s name?', []],
  ['Please clarify:\n- Which email should be primary?\n- What is the name?', []],
]) {
  context.choiceQuestion = question;
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(replyChoices(choiceQuestion))',context)),expected);
}
context.notesChat = {id:'loaded-notes',call_id:'pending-call'};
context.namePendingNote = {...context.legacyPendingNote,result:'```\nProperty Address: N/A\n\nFollow Up Link: N/A\n```\n\nNot posted yet. This number matches Alex Example and Jordan Example, with duplicate Alex profiles. Which person called, and what primary email should I keep?'};
vm.runInContext("displayRunResult(namePendingNote, '23.4')",context);
assert.deepEqual(context.workflowButtons.children.map(button => button.textContent),['Alex Example','Jordan Example']);
context.fetch = async (url, options) => {
  choicePayloads.push(JSON.parse(options.body));
  return {json:async () => ({status:'finished',route:'xa-notes',result:'Synthetic completed note'})};
};
await context.workflowButtons.children[0].click();
assert.equal(choicePayloads.at(-1).query,'Alex Example');
assert.equal(choicePayloads.at(-1).notes_chat_context.call_id,'pending-call');
assert.equal(choicePayloads.at(-1).notes_chat_context.action,'follow_up');
console.log('PASS: Offered names and numbered/bulleted choices become exact-answer buttons; missing names are never invented.');

// Escalations expose email choices in the retained continuation panel.
context.notesChat = {};
context.fetch = (url, options) => {
  payloads.push(JSON.parse(options.body));
  return new Promise(resolve => {
    finish = (result, extra = {}) => resolve({json:async () => ({status:'finished',result,...extra})});
  });
};
vm.runInContext("activeWorkflow = null; selectedXaRoute = null; notesAction = 'new_call';", context);
context.input.value = 'Escalate synthetic caller';
const emailChoiceRun = submitRequest(event);
const emailQuestion = 'Which email should remain primary: **primary@example.invalid** or **alternate@example.invalid**?';
finish(emailQuestion, {route:'xa-quick-slack',workflow_id:'email-choice-flow',workflow:{stage:'needs_input',question:emailQuestion}});
await emailChoiceRun;
assert.equal(context.workflowHeading.textContent, 'Your input is needed');
assert.deepEqual(context.workflowButtons.children.map(button => button.textContent), ['primary@example.invalid','alternate@example.invalid']);
const emailAnswerRun = context.workflowButtons.children[0].click();
assert.equal(payloads.at(-1).workflow_id, 'email-choice-flow');
assert.equal(payloads.at(-1).query, 'primary@example.invalid');
finish('Completed', {route:'xa-quick-slack',workflow_id:'email-choice-flow',workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}});
await emailAnswerRun;
assert.equal(context.workflowForm.hidden, true);

// Exercise the real output renderer: details start closed on every result.
const renderContext = vm.createContext({document:{createElement:element,createDocumentFragment:element}, output:element(),
  restoreCompactReviewOutput() {}, // Reparenting is exercised by isolated browser fixtures.
  rememberDraftView() {}, mountDraftTabs() {}, invalidateProposal() {}, ticketPriority:element(), ticketMergePlacement:null,
  saveStatus:element(), saveTools:element(), correctionProject:element(), activeTicket:null});
renderContext.output.classList = {add() {}};
vm.runInContext(html.slice(html.indexOf('      function presentEscalationText('), html.indexOf('      const workspaceObserver')), renderContext);
renderContext.sampleOutput = '```\nSynthetic note\n```\n\nCompleted workflow details';
vm.runInContext("renderOutput(sampleOutput, 'xa-quick-slack')", renderContext);
const details = renderContext.output.children.find(child => child.className === 'operator-context');
assert.ok(details);
assert.equal(Boolean(details.open), false, 'Escalation details expand only when the user opens them');
console.log('PASS: escalation email choice buttons resume the retained workflow; details start collapsed.');

// Explicit legacy Slack delimiters produce only a copyable message, never
// merge the delivery error into that message or fabricate an OpsHub note.
renderContext.slackText = '[123 Example Ln](https://example.invalid/property)\nBuyer reports a synthetic access issue.';
renderContext.sampleOutput = '--- SLACK ---\n\n' + renderContext.slackText + '\n\n---\nSlack rejected the send (`restricted_action`). Nothing was sent or posted.';
vm.runInContext("renderOutput(sampleOutput, 'xa-quick-slack')", renderContext);
const slackCard = renderContext.output.children.find(child => child.className === 'copy-card');
assert.equal(slackCard.children[0].children[0].textContent, 'Slack message');
assert.equal(slackCard.children[1].textContent, renderContext.slackText);
assert.match(renderContext.output.children.find(child => child.className === 'operator-context').children[1].textContent, /restricted_action/);
context.legacyCompletion = {route:'xa-quick-slack', status:'finished',workflow_id:'legacy',workflow:{stage:'complete',note_id:'unsupported'}};
context.workflowMessage.replaceChildren(); // mock textContent does not clear children
vm.runInContext('renderWorkflow(legacyCompletion)', context);
assert.equal(context.workflowHeading.textContent, 'Verify before retrying');
assert.equal(context.workflowMessage.children.some(child => child.textContent === '✓ OpsHub note posted'), false);
assert.deepEqual(context.workflowButtons.children.map(button=>button.textContent), ['Verify current state']);
assert.match(HistoryView.status({run:{route:'xa-quick-slack',data:context.legacyCompletion}}), /Posting unconfirmed/);
console.log('PASS: legacy completion is unconfirmed without a receipt; explicit Slack text copies separately from its blocker.');

// Restore choices from older saved responses whose state omitted the list.
const listedQuestion = 'Which email should remain primary for Example Caller?';
const listedResponse = `${listedQuestion}\n\n- primary@example.invalid\n- alternate@example.invalid\n- third@example.invalid\n\nNothing sent yet.`;
context.savedEmailResponse = listedResponse;
vm.runInContext(`renderWorkflow({route:'xa-quick-slack',result:savedEmailResponse,workflow_id:'saved-choice',workflow:{stage:'needs_input',question:'Which email should remain primary for Example Caller?'}})`, context);
assert.deepEqual(context.workflowButtons.children.map(button => button.textContent), ['primary@example.invalid','alternate@example.invalid','third@example.invalid']);
const savedChoiceRun = context.workflowButtons.children[1].click();
assert.equal(payloads.at(-1).query, 'alternate@example.invalid');
assert.equal(payloads.at(-1).workflow_id, 'saved-choice');
finish('Done', {route:'xa-quick-slack',workflow_id:'saved-choice',workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}});
await savedChoiceRun;
console.log('PASS: Saved multiline email lists recover clickable choices in the original escalation.');

// Ordinary wording must recover old generic warnings, not only "Which email".
for (const [question, expected] of [
  ['I found duplicate profiles for Alex Example / Alex E. Should I keep primary@example.invalid as the primary email before merging and completing the send/post?', ['Yes—keep primary@example.invalid']],
  ['I found two Example Caller profiles, so the account-merge workflow requires confirming the primary email before proceeding.\n\nShould I keep primary@example.invalid? Nothing has been sent or posted yet.', ['Yes—keep primary@example.invalid']],
  ['Should we retain **primary@example.invalid**? Nothing has been sent or posted yet.', ['Yes—keep primary@example.invalid']],
  ['Was the caller Alex Example (primary@example.invalid) or Jordan Example (no email listed)? Both profiles use this phone number.', ['Alex Example (primary@example.invalid)', 'Jordan Example (no email listed)']],
  ['Can you confirm the property address?', ['Answer question']],
]) {
  context.savedPending = {status:'finished',route:'xa-quick-slack',workflow_id:'ordinary-question-flow',
    result:question + '\n\nNothing sent or posted yet.',workflow:{stage:'uncertain',message:'Project response received.'}};
  vm.runInContext('displayRunResult(savedPending, 2)',context);
  assert.equal(context.workflowHeading.textContent,'Your input is needed');
  assert.deepEqual(context.workflowButtons.children.map(button => button.textContent),expected);
  assert.equal(context.workflowForm.hidden,false,'Unextractable answers remain available as typed replies');
  assert.equal(context.savedPending.workflow.stage,'uncertain','Display recovery does not rewrite history or receipts');
  if (expected[0] === 'Answer question') {
    const before = payloads.length;
    context.workflowButtons.children[0].click();
    assert.equal(context.workflowForm.dataset.answerOpen,'true');
    assert.equal(payloads.length,before,'Entry controls open locally without submitting');
    continue;
  }
  const button = context.workflowButtons.children[0];
  const before = payloads.length;
  const pending = button.click();
  button.click();
  assert.equal(payloads.length,before + 1,'Double-click must submit only once');
  assert.equal(payloads.at(-1).workflow_id,'ordinary-question-flow');
  assert.equal(payloads.at(-1).workflow_action,'reply');
  assert.equal(payloads.at(-1).query,expected.length === 1 ? 'Yes, keep primary@example.invalid as the primary email.' : expected[0]);
  finish('Done',{route:'xa-quick-slack',workflow_id:'ordinary-question-flow',workflow:{stage:'complete',posted_note:{note_id:'synthetic'}}});
  await pending;
}
for (const stage of ['complete','integration_blocked','approval_blocked']) {
  context.terminalPending = {...context.savedPending,workflow:{stage}};
  vm.runInContext('renderWorkflow(terminalPending)',context);
  assert.notEqual(context.workflowHeading.textContent,'Your input is needed','Questions do not override terminal receipts or restrictions');
}
context.stalePending = {...context.savedPending,result:'Was the caller Alex Example or Jordan Example?'};
vm.runInContext('displayRunResult(stalePending, 2)',context);
const staleAnswer = context.workflowButtons.children[0];
context.newPending = {...context.stalePending,result:'Was the caller Casey Example or Taylor Example?'};
vm.runInContext('displayRunResult(newPending, 2)',context);
const beforeStale = payloads.length;
staleAnswer.click();
assert.equal(payloads.length,beforeStale,'A detached answer cannot act on a newer question in the same escalation');
console.log('PASS: ordinary confirmation/caller questions recover saved warnings; exact answers retain escalation identity; generic questions stay typed; stale/double clicks and terminal states are protected.');

// Instruction recovery must never substitute verification or replay commands.
vm.runInContext('clearForm(); selectedXaRoute = null; activeTicket = null;',context);
context.failedSourceEdit = {id:'source-edit-failure',route:'xa-quick-slack',state:'error',
  query:'Omit redundant headings, save this for future use.',workflowId:'completed-flow',
  payload:{workflow_id:'completed-flow',workflow_action:'send_and_post',escalation_mode:'send_and_post',
    review_context_id:'original-output',notes_chat_context:{id:'other-call',action:'new_call'}},
  data:{status:'error',response_kind:'maintenance',recovery_action:'source_save'}};
vm.runInContext('requestRuns().set(failedSourceEdit.id, failedSourceEdit); renderRequestRecovery(failedSourceEdit)',context);
assert.equal(recoveryElements.get('#retry-request').textContent,'Retry instruction edit');
assert.doesNotMatch(recoveryElements.get('#retry-request').textContent,/Verify/);
const sourceBefore = payloads.length;
const sourceRetry = vm.runInContext('retryRequest(failedSourceEdit)',context);
await vm.runInContext('retryRequest(failedSourceEdit)',context);
assert.equal(payloads.length,sourceBefore+1);
assert.equal(payloads.at(-1).query,context.failedSourceEdit.query);
assert.equal(payloads.at(-1).review_context_id,'source-edit-failure','An unavailable anchor falls back to this saved request, never an unchecked context');
assert.equal(payloads.at(-1).workflow_route,'xa-quick-slack');
for (const field of ['workflow_id','workflow_action','escalation_mode','task_workflow_id','notes_chat_context']) {
  assert.equal(payloads.at(-1)[field],undefined,`${field} must not cross into isolated source recovery`);
}
finish('Source checked',{route:'xa-quick-slack',response_kind:'maintenance',correction_save:{status:'already_covered',evidence_verified:true}});
await sourceRetry;
assert.equal(recoveryElements.get('#request-recovery').hidden,true);
console.log('PASS: instruction edits recover with the original edit/context, not Verify outcome or any retained operational command; duplicate retry clicks submit once.');

// Use the real caller payload builder, not the earlier continuation stub.
vm.runInContext(html.slice(html.indexOf('      function notesPayload()'),
  html.indexOf('      function acceptNotesResponse')),context);
for (const query of [
  'post it again', 'Please post it again.', 'Can you post the corrected note?',
  'post corrected note', 'post it again please',
  'You were supposed to include the appointment details.',
  'Please correct the note and post it.', 'Include the appointment details. Draft only.',
  'You forgot to include the appointment details; save this please.',
  'It should say the appointment was confirmed.', 'Save this for future use.',
  "The timing line is redundant. Don't mention it unless I say it. Let's save where this needs to be saved.",
  "Let's save this, please.",
  'why didnt you attach the issue report that was filed',
  'why didnt you attacth the issue report that was filed',
  "Why didn't you include the ticket I filed?", 'Did you forget to attach the report?',
  'look for it', 'Can you find it?', 'Please check that again.',
  'actually, i scheduled a showing', 'Actually I already filed the ticket.',
  'fix the note. refreshed the seller’s offer as well',
  'Could you edit the original OpsHub note?',
  'Update the note. Seller said the assessment was complete.',
  'actually remove this note. the seller wants to ask about appliances. escalate to Test Advisor.',
  'Actually, can you please delete the posted OpsHub note? The seller asked about appliances.',
  'Please actually replace this draft. The agent said the appointment was cancelled.',
  'Remove this note. Seller wants to ask a different question.',
  'Rewrite the original note. Customer said the date was wrong.',
]) {
  context.continuationQuery = query;
  assert.equal(vm.runInContext('isNotesFollowupQuery(continuationQuery)',context),true,query);
}
for (const query of [
  '+1 202-555-0123 seller called about an appointment. post it',
  'Agent called to correct an appointment; post it',
  'The caller said "post it again".', '> Please correct the note.',
  '```\nPlease correct the note.\n```', 'Seller needs the note updated.',
  'Caller said "look for it".', '> look for it', '```\nlook for it\n```',
  '"why didnt you attach the report"', 'Look for a different property.',
  'Actually, the agent called about a showing.',
  'Actually, new caller. Remove this note. Seller wants to ask about appliances.',
  'Seller called to remove a note and escalate to Test Advisor.',
  'The seller said "actually remove this note".',
  '> Actually remove this note. Seller wants to ask about appliances.',
  '```\nActually remove this note. Seller wants to ask about appliances.\n```',
]) {
  context.continuationQuery = query;
  assert.equal(vm.runInContext('isNotesFollowupQuery(continuationQuery)',context),false,query);
}
context.ticketPayload = () => ({});
recoveryElements.set('#saved-history',element());
recoveryElements.set('#saved-turns',element());
context.workflowMode.value = 'auto';
context.notesChat = {id:'continuity-session',call_id:'continuity-call',ready:true,call_count:1};
context.acceptNotesResponse = data => {
  if (!data.notes_chat) return;
  context.notesChat = data.notes_chat;
  context.notesAction = data.notes_chat.needs_input ? 'follow_up' : 'new_call';
};
vm.runInContext(`clearForm(); requestRuns().clear(); newChatPending = false;
  selectedXaRoute = null; activeTicket = null; notesAction = 'new_call';
  requestRuns().set('continuity-original', {id:'continuity-original',route:'xa-notes',
    query:'+1 202-555-0123 synthetic caller. post it',state:'finished',createdAt:Date.now()-1000,
    viewVersion:outputVersion,data:{status:'finished',route:'xa-notes',post_status:'posted',
      notes_chat:notesChat,result:'Synthetic original note'}});`,context);
const continuityPayloads = [];
let finishContinuity;
context.fetch = (url, options) => {
  continuityPayloads.push(JSON.parse(options.body));
  return new Promise(resolve => {finishContinuity = extra => resolve({json:async () => ({
    status:'finished',route:'xa-notes',notes_chat:context.notesChat,
    result:'Synthetic corrected note',...extra})});});
};
for (const query of ['You were supposed to include the appointment details.',
  'Actually remove this note. The seller wants to ask about appliances. Draft only.', 'post it again']) {
  context.input.value = query;
  const turn = submitRequest(event);
  await submitRequest(event);
  const payload = continuityPayloads.at(-1);
  assert.equal(payload.workflow_route,'xa-notes','Auto mode must retain the selected notes workflow');
  assert.equal(payload.query,query,'Caller transport must not invent an action command');
  assert.deepEqual(payload.notes_chat_context,
    {id:'continuity-session',call_id:'continuity-call',action:'follow_up'});
  assert.ok(payload.review_context_id,'Correction evidence stays bound to the selected request');
  assert.equal(vm.runInContext('conversationRows().length',context),1,'No temporary sidebar chat while working');
  assert.equal(recoveryElements.get('#saved-history').hidden,false,'Prior turns stay accessible in the same chat while working');
  assert.equal(vm.runInContext('conversationRows()[0].title',context),'+1 202-555-0123 synthetic caller. post it');
  finishContinuity(query === 'post it again' ? {post_status:'posted'} : {});
  await turn;
  assert.equal(vm.runInContext('conversationRows().length',context),1,'Completed correction/repost shares one chat');
  assert.equal(recoveryElements.get('#saved-turns').children.at(-1).children[1].textContent,
    'Synthetic corrected note','Same-chat history refreshes with the latest result');
}
assert.equal(continuityPayloads.length,3,'Double Enter must not replay a correction or repost');
assert.equal(vm.runInContext('conversationRows()[0].runs.length',context),4);

// A source-only save keeps the caller, but cannot claim a post or become one.
context.input.value = "The timing line is redundant. Don't mention it unless I say it. Let's save where this needs to be saved.";
const sourceOnlyNote = submitRequest(event);
assert.equal(continuityPayloads.at(-1).notes_chat_context.action,'follow_up');
finishContinuity({response_kind:'maintenance',review_conversation_key:'notes:continuity-call',
  correction_save:{status:'saved',source_verified:true},result:'Saved locally.'});
await sourceOnlyNote;
assert.equal(vm.runInContext('conversationRows().length',context),1);
assert.equal(vm.runInContext('conversationRows()[0].run.data.post_status',context),undefined);

// Explicit Next caller starts a distinct case; selected chats never split implicitly.
vm.runInContext("notesAction = 'new_call'; clearForm();",context);
context.input.value = '+1 202-555-0188 agent called about another appointment. post it';
const nextCaller = submitRequest(event);
assert.equal(continuityPayloads.at(-1).notes_chat_context.action,'new_call');
assert.equal(continuityPayloads.at(-1).review_context_id,undefined);
finishContinuity({notes_chat:{...context.notesChat,call_id:'next-continuity-call',call_count:2}});
await nextCaller;
assert.equal(vm.runInContext('conversationRows().length',context),2);

// Clear/Next caller and explicit New Chat deliberately detach the selected note.
for (const freshChat of [false,true]) {
  vm.runInContext('clearForm(); notesAction = "new_call";',context);
  vm.runInContext(`newChatPending = ${freshChat};`,context);
  context.input.value = 'post it again';
  const detached = submitRequest(event);
  assert.equal(continuityPayloads.at(-1).notes_chat_context.action,'new_call');
  assert.equal(continuityPayloads.at(-1).review_context_id,undefined);
  finishContinuity({notes_chat:{...context.notesChat,call_id:`detached-${freshChat}`}});
  await detached;
}
console.log('PASS: selected XA corrections/reposts retain one caller, workflow, evidence and sidebar chat; source saves never imply posts; new callers and explicit boundaries stay separate.');

// Match DOM textContent replacement semantics: assigning it removes child links.
// Exercise the real result renderer and saved-call handler, without a browser.
const savedStatus = element();
Object.defineProperty(savedStatus, 'textContent', {
  get() { return this.children.map(child => child.textContent || '').join(''); },
  set(value) { this.children = value ? [{textContent:String(value)}] : []; },
});
context.status = savedStatus;
context.notesChat = {id:'active-session',call_id:'active-call',ready:true};
const customerLink = 'https://opshub.apps.opendoor.com/customers/synthetic-saved-customer';
const propertyLink = 'https://opshub.apps.opendoor.com/property/synthetic-property';
const savedNote = '```\nProperty Address: N/A\n\nReason for Call: Synthetic status request.\n\nCustomer Concerns: Confirmation needed.\n\nSolution Offered: Confirmed the request.\n\nFollow Up Link: '+propertyLink+'\n```';
const requestsBeforeReopen = payloads.length;
const continuityBeforeReopen = continuityPayloads.length;
for (const outcome of ['posted','already_posted','not_posted',undefined]) {
  context.savedLinkRun = {id:'saved-link-'+(outcome || 'draft'),route:'xa-notes',state:'finished',
    query:'Synthetic saved call.',createdAt:Date.now(),updatedAt:Date.now(),elapsed:1,
    data:{status:'finished',route:'xa-notes',result:savedNote,
      notes_chat:{id:'saved-session',call_id:'saved-call',ready:true},
      ...(outcome ? {post_status:outcome} : {}),
      ...(['posted','already_posted'].includes(outcome) ? {post_link:customerLink,
        post_receipt:{note_id:'synthetic-saved-note',customer_url:customerLink}} : {}),
      ...(outcome === 'not_posted' ? {post_message:'Synthetic lookup blocked.'} : {})}};
  const unchangedRun = JSON.stringify(context.savedLinkRun.data);
  vm.runInContext('requestRuns().set(savedLinkRun.id,savedLinkRun); showRequest(savedLinkRun.id);',context);
  assert.match(savedStatus.textContent,/Saved call\. Follow-up and Verify outcome/);
  const links = savedStatus.children.filter(child => child.href);
  if (['posted','already_posted'].includes(outcome)) {
    assert.match(savedStatus.textContent,/posted to OpsHub/i,'Reopening retains the posting confirmation');
    assert.equal(links.length,1,'Reopening retains a clickable customer-page link');
    assert.equal(links[0].href,customerLink,'The receipt link is not the note’s property link');
    assert.equal(links[0].target,'_blank');
  } else {
    assert.equal(links.length,0,'Drafts and unposted notes cannot gain a posting link');
    if (outcome === 'not_posted') assert.match(savedStatus.textContent,/Not posted to OpsHub: Synthetic lookup blocked/);
  }
  vm.runInContext('showRequest(savedLinkRun.id)',context);
  assert.equal((savedStatus.textContent.match(/Saved call\./g) || []).length,1,'Repeated opening does not accumulate banners');
  assert.equal(JSON.stringify(context.savedLinkRun.data),unchangedRun,'Display does not rewrite the saved outcome');
}
assert.equal(payloads.length,requestsBeforeReopen);
assert.equal(continuityPayloads.length,continuityBeforeReopen,'Opening saved calls never replays a post');
context.savedLinkRun={...context.savedLinkRun,id:'saved-updated',data:{...context.savedLinkRun.data,
  post_status:'posted',note_action:'updated',post_link:customerLink,
  post_receipt:{note_id:'synthetic-saved-note',customer_url:customerLink}}};
vm.runInContext('requestRuns().set(savedLinkRun.id,savedLinkRun); showRequest(savedLinkRun.id);',context);
assert.match(savedStatus.textContent,/Original OpsHub note updated/);
assert.equal(HistoryView.status({run:context.savedLinkRun}),'Edit saved in OpsHub');
assert.equal(payloads.length,requestsBeforeReopen,'Reopening an updated note never repeats the edit');
console.log('PASS: saved-call customer links and posted/already-posted/not-posted outcomes survive reopening; drafts stay unposted and no action is replayed.');
