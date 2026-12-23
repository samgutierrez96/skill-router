// Real ticket routing and payload selection; synthetic state, no browser or live app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({activeTicket:'5123456',renderedTicket:'5123456',selectedXaRoute:null,workflowMode:{value:'zendesk'}});
vm.runInContext(html.slice(html.indexOf('      function operatorRoutingText('),html.indexOf('      function savedTicketDraft(')),context);
for(const query of ['file a home incident report on this','I filed an incident report. post it',
  '+12025550142\n123 Example St, Testville, VA 22000\nagent reported water. I filed an incident report. post it',
  'post the OpsHub note']) {
  context.query=query;
  assert.equal(vm.runInContext('isTicketActionRequest(query)',context),true,query);
  assert.equal(vm.runInContext('ticketPayload(query).ticket_id',context),'5123456',query);
}
for(const query of ['Do not file an incident report','"file an incident report"','Should we file an incident report?',
  'I filed an incident report','Draft a reply saying I filed an incident report',
  'Customer said file an incident report','Save this rule: file an incident report next time',
  'Escalate to Test Advisor and post it']) {
  context.query=query;
  assert.equal(vm.runInContext('isTicketActionRequest(query)',context),false,query);
}
context.query='Escalate to Test Advisor and post it';
assert.equal(vm.runInContext('ticketPayload(query).ticket_id',context),undefined,'Escalation handoff remains unchanged');
context.workflowMode.value='xa-notes';context.query='post it';
assert.equal(vm.runInContext('ticketPayload(query).ticket_id',context),undefined,'Notes retains its own caller');
context.workflowMode.value='zendesk';
assert.equal(vm.runInContext('ticketPayload("Draft a reply saying I filed the incident report").ticket_id',context),'5123456');
// Execute the page's actual route expression: explicit post shorthand no longer
// outranks its retained ticket context.
const routeLine=html.split('\n').find(line=>line.includes('const route = ') && line.includes('retryPayload?.workflow_route'));
assert.ok(routeLine,'Locate the actual submission route including switch and retry precedence');
const expression=routeLine.split('const route = ')[1].trim().replace(/;$/, '');
Object.assign(context,{stoppedSwitch:false,retryPayload:null,escalationFollowup:false,switchingNotes:false,workflowId:null,
  notesFollowup:false,explicitRoute:'xa-notes',ticketContext:{ticket_id:'5123456'}});
assert.equal(vm.runInContext(expression,context),'zendesk');
context.stoppedSwitch=true;
assert.equal(vm.runInContext(expression,context),'xa-quick-slack');
context.stoppedSwitch=false;
context.retryPayload={workflow_route:'xa-notes'};
assert.equal(vm.runInContext(expression,context),'xa-notes');
assert.match(html,/ticket_action_context_version:ticketChatFor/);
assert.match(html,/ticket_incident_actions_v1 === true/);
console.log('PASS: incident filing and already-filed note posts retain the ticket; drafts, negation, escalation handoffs and Notes remain separate.');
