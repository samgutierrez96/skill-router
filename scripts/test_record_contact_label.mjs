// Synthetic display-only cases; no browser, connectors, saved state or lookups.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {recordContext,recordContactLabel}=createRequire(import.meta.url)('../conversation-view.js');
const identity='OpsHub customer: [Alex Example](https://opshub.apps.opendoor.com/customers/synthetic-customer)';
const pair='```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```\n';
const label=fields=>recordContactLabel(recordContext(pair+identity+'\n'+fields));
for(const [side,expected] of [
  ['Seller','Seller'], ['Seller / Acquisition','Seller'], ['Seller acquisition per supplied context.','Seller'],
  ['Agent','Agent'], ["Seller's agent / Acquisition",'Agent'], ['Buyer agent / Resale','Agent'],
  ['Listing agent','Agent'], ['Real estate agent','Agent'], ['Vendor','Vendor'],
  ['Buyer, confirmed by operator.','Buyer'], ['Acquisition','Contact'], ['Resale','Contact'],
  ['Seller or Agent','Contact'], ['Seller / Agent','Contact'], ['Not seller','Contact'],
  ['Seller unverified','Contact'], ['Unknown','Contact'], ['', 'Contact'],
]) assert.equal(label('Transaction side: '+side),expected,side);
for(const key of ['Contact role','Caller role','Caller type','Customer role']) {
  for(const role of ['Seller','Agent','Vendor','Buyer']) {
    assert.equal(label('Transaction side: Seller / Acquisition\n'+key+': '+role),role);
    assert.equal(recordContactLabel(recordContext(identity+'\n'+key+': '+role,[],true)),role,'Preview uses the same declared role');
  }
  for(const role of ['Unknown','Unverified','Agent or Seller','Not agent']) {
    assert.equal(label('Transaction side: Seller / Acquisition\n'+key+': '+role),'Contact','Uncertain role cannot fall back to seller');
  }
}
assert.equal(label('Contact role: Agent\nContact role: Seller'),'Contact');
assert.equal(label('Contact role: Agent\nCaller role: Vendor'),'Contact');
assert.equal(label('Contact role: Agent\nCaller role: Agent'),'Agent');
for (const [subject,expected] of [['Seller','Seller'],['The seller','Seller'],['Agent','Agent'],["Seller's agent",'Agent'],['Realtor','Agent'],['Vendor','Vendor'],['Buyer','Buyer'],['Alex Example (Seller)','Seller'],['Alex Example, the vendor,','Vendor']]) {
  const saved=pair.replace('Synthetic internal note.',subject+' requested help with the property.');
  assert.equal(recordContactLabel(recordContext(saved+identity+'\nTransaction side: Acquisition')),expected,'Saved-note subject: '+subject);
}
for (const note of ['Customer asked about the listing agent.','Seller contact information is missing.','Different Person (Seller) requested help.','The vendor was contacted by Support.']) {
  assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic internal note.',note)+identity)),'Contact','Other people are not the requester: '+note);
}
for (const [subject,expected] of [['Agent Alex Example','Agent'],['Seller Alex Example','Seller'],['Vendor Alex Example','Vendor'],['Buyer Alex Example','Buyer'],["Seller's agent Alex Example",'Agent'],['The agent Alex Example','Agent']]) {
  const saved=pair.replace('Synthetic internal note.',subject+' reports a question about their appointment.');
  const current=recordContext(saved+identity+'\nTransaction side: Acquisition');
  assert.equal(recordContactLabel(current),expected,'Role-prefixed exact requester name: '+subject);
}
for (const note of ['Agent Blair Example reports a question.','Agent Alex Exampleton reports a question.','Agent Alex Example was contacted by the seller.']) {
  assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic internal note.',note)+identity)),'Contact','Different participant or passive reference does not establish caller role');
}
for (const [evidence,expected] of [
  ["Alex Example's agent authorization remains unverified.",'Agent'],
  ['Alex’s agent verification is pending.','Agent'],
  ["Alex's vendor status needs confirmation.",'Vendor'],
  ["Alex's seller authorization has not been verified.",'Seller'],
  ["Alex's buyer verification is pending.",'Buyer'],
]) {
  for (const location of ['note','evidence']) {
    const text=(location==='note' ? pair.replace('Synthetic internal note.','The requested form is missing. '+evidence) : pair)
      +identity+'\nTransaction side: Acquisition'+(location==='evidence'?'\nStage evidence: '+evidence:'');
    const parsed=recordContext(text);
    assert.equal(recordContactLabel(parsed),expected,'Named role evidence outside opening subject: '+location);
    assert.equal(parsed.facts['transaction side'],'Acquisition');
  }
}
for (const evidence of ["Blair's agent authorization is pending.","Alexandra's agent authorization is pending.","Alex's agent sent the listing.","Alex's agent information is missing.","Alex's seller's details are unavailable."]) {
  assert.equal(label('Stage evidence: '+evidence),'Contact','Third parties and possessives alone do not establish requester role');
}
assert.equal(label("Stage evidence: Alex's agent authorization is pending. Alex's seller status is unclear."),'Contact','Conflicting named roles remain unresolved');
assert.equal(label("Contact role: Unknown\nStage evidence: Alex's agent authorization is pending."),'Contact','An explicitly unresolved role cannot be overridden');
assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic reply.',"Alex's agent authorization is pending.")+identity)),'Contact','Reply wording is not retained role evidence');
assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic internal note.','Seller requested help.')+identity+'\nContact role: Agent')),'Agent','Explicit role overrides compatibility prose');
assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic reply.','Seller requested help.')+identity)),'Contact','A reply subject never supplies caller role');
assert.equal(label('Current stage: Seller signed\nStage PE type: DIRECT_OFFER'),'Contact','Stage is not caller role');
assert.equal(recordContactLabel(recordContext(pair.replace('Synthetic reply.','Contact role: Agent')+identity)),'Contact','Reply wording never supplies role');
assert.equal(recordContactLabel(recordContext(pair+identity,[pair+identity+'\nContact role: Agent'])),'Contact','Prior revisions never supply role');
assert.equal(label('Contact role: Agent\nOpsHub customer: [Blair Example](https://opshub.apps.opendoor.com/customers/synthetic-other)'),'Contact','One global role cannot identify multiple contacts');
const current=recordContext(pair+identity+'\nContact role: Vendor'), before=JSON.stringify(current);
assert.equal(recordContactLabel(current),'Vendor');
assert.equal(JSON.stringify(current),before,'Role presentation never rewrites retained identity/facts');
console.log('PASS: seller/agent/vendor/buyer labels, explicit-role precedence, neutral unknown/conflicting/multi-contact fallback, preview parity and no role inference.');
