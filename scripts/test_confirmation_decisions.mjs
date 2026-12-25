// Native-prose compatibility: synthetic prompts only, no model or connectors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import HistoryView from '../history-view.js';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const context = vm.createContext({HistoryView});
vm.runInContext(html.slice(html.indexOf('      function listedReplyDecisions('),
  html.indexOf('      function renderConfirmationDecisions(')), context);
const decisions = question => JSON.parse(JSON.stringify(context.confirmationDecisions(question)));
for (const label of ['Enter corrected email','Paste the permalink','Specify the address']) {
  assert.equal(context.needsListedValue({label}), true);
}
for (const label of ['Someone else — provide the name','Other or unknown — explain']) {
  assert.equal(context.needsListedValue({label}), true, 'A listed unknown answer still needs its value');
}
for (const label of ['Send and post it','Post the note','Provide access','Use alex@example.invalid']) {
  assert.equal(context.needsListedValue({label}), false, 'an action choice is not a value-entry request');
}
const combined = 'Not posted yet. The phone matches Alex Example and an unnamed profile. Are both Alex’s, and should primary@example.invalid be the primary email?';
assert.deepEqual(decisions(combined).map(d => d.question), [
  'Are both Alex’s?', 'should primary@example.invalid be the primary email?',
]);
assert.equal(decisions(combined)[1].options[0].label, 'Yes—keep primary@example.invalid');
assert.doesNotMatch(decisions(combined)[1].options[0].answer, /Alex|same person|merge/);
for (const question of [
  'Should primary@example.invalid be the primary email?',
  'Can we use primary@example.invalid as the primary email?',
  'Would primary@example.invalid work as the primary email?',
  'Is the primary email primary@example.invalid?',
]) assert.equal(decisions(question)[0].options[0].label, 'Yes—keep primary@example.invalid');
for (const question of [
  'Are these records yours?', 'Does the empty record belong to this caller?',
  'Can we continue with the details shown?', 'Have you confirmed the requested details?',
  'Can you confirm this is the buyer’s agent?', 'Could you please confirm that Alex represents the buyer?',
]) {
  const [decision] = decisions(question);
  assert.equal(decision.question, question);
  assert.deepEqual(decision.options.map(o => o.label), ['Yes', 'No']);
}
assert.equal(decisions('Are both Alex’s? Should primary@example.invalid be the primary email?').length, 2);
assert.equal(decisions('Are both Alex’s and should primary@example.invalid be the primary email?').length, 2);
assert.equal(decisions('Are both Alex’s?\n\nCan we keep the verified phone?').length, 2);
const requested = 'Confirm I should merge, then verify contacts and post the note?';
assert.deepEqual(decisions(requested), [{question:requested, requested:true, options:[
  {label:'Confirm', answer:`Regarding “${requested}”: Confirm.`},
  {label:'Do not proceed', answer:`Regarding “${requested}”: Do not proceed.`},
]}]);
assert.equal(decisions('Please confirm that we can continue the retained request?')[0].options[0].label, 'Confirm');
assert.equal(decisions('Warning: the other login will be removed.\n\n'+requested)[0].question, requested);
assert.equal(decisions(requested+'\n\nIs this the verified caller?').length,2);
for (const question of [
  'Please confirm the primary email.',
  'Confirm I should merge if both profiles belong to this caller?',
  'Confirm I should merge or post only?',
  'Confirm I should not merge?',
  'The customer asked: Confirm I should merge?',
  '“Confirm I should merge?”',
  '> Confirm I should merge?',
  '```\nConfirm I should merge?\n```',
  'Primary email: primary@example.invalid.',
  'Should primary@example.invalid be the primary email',
  'Should primary@example.invalid or alternate@example.invalid be primary?',
  'Is primary@example.invalid the primary email to keep? Or alternate@example.invalid?',
  'Should we not keep primary@example.invalid?',
  'Shouldn’t we keep primary@example.invalid?',
  'Can we proceed if the caller confirms?',
  'Should we merge and post the note?',
  'Are both Alex’s, should primary@example.invalid be the primary email?',
  'The customer asked: Should primary@example.invalid be the primary email?',
  '“Should primary@example.invalid be the primary email?”',
  '> Should primary@example.invalid be the primary email?',
  '```\nShould primary@example.invalid be the primary email?\n```',
  'What is the caller’s email?',
  'Can you confirm which identifier is correct?', 'Can you confirm the caller’s name?',
  'Can you confirm Alex represents the buyer and proceed with the merge?',
  'Can you confirm whether Alex is the caller?', 'Can you confirm who is calling?',
  'Can you confirm the email or phone is correct?', 'Can you confirm we should merge?',
  'Can you confirm if the account is verified?', '> Can you confirm this is the agent?',
]) assert.deepEqual(decisions(question), [], question);
const identifier='Which identifier is correct?';
const pair='Conflicting MLS identifiers: 555111 and AB555222.';
assert.equal(context.responseReplyDecisions(identifier,pair+'\n\n'+identifier)[0].options.length,2);
for(const text of ['Reference 555111 and AB555222.', '> '+pair, '```\n'+pair+'\n```',
                   pair+'\n'+pair, 'Identifiers: 555111 and 555111.']) {
  assert.equal(context.responseReplyDecisions(identifier,text+'\n\n'+identifier).length,0);
}
console.log('PASS: Generic explicit confirmations split independent decisions, retain exact question scope and reject unsafe inference.');

const listed = question => JSON.parse(JSON.stringify(context.listedReplyDecisions(question)));
const numberedQuestions = 'Please answer each separately:\n\n1. Who called?\n   - Alex Example\n   - Jordan Example\n   - Someone else — provide the name\n\n2. Who uses the verified phone?\n   - Alex only\n   - Jordan only\n   - Shared by Alex and Jordan\n   - Other or unknown — explain';
for (const text of [numberedQuestions, numberedQuestions.replaceAll('\n\n','\n'),
  numberedQuestions.replaceAll('   - ', '- '),
  numberedQuestions.replace('Who called?', '**Who called?**').replace('verified phone', '`verified phone`'),
  numberedQuestions.replace('1. Who called?', '- Who called?').replace('2. Who uses', '- Who uses'),
  numberedQuestions.replace('1. Who called?', '1. Please provide the caller name.')]) {
  const groups = listed(text);
  assert.equal(groups.length,2,text);
  assert.deepEqual(groups.map(group=>group.options.map(option=>option.label)), [
    ['Alex Example','Jordan Example','Someone else — provide the name'],
    ['Alex only','Jordan only','Shared by Alex and Jordan','Other or unknown — explain'],
  ]);
  assert.doesNotMatch(groups[0].options[0].answer,/phone|Shared|only/);
  assert.doesNotMatch(groups[1].options[0].answer,/Who called|Please provide/);
  const detail = context.pendingDisplayDetail({question:text,detail:'Posting remains blocked.\n\n'+text});
  assert.match(detail,/Posting remains blocked/);
  assert.doesNotMatch(detail,/Who called|Who uses|Shared by|Someone else|Alex only/);
}
const bulleted = '- Was Alex the caller, using primary@example.invalid?\n- Is this number legitimately shared with Taylor, or incorrectly attached to their account?';
assert.deepEqual(decisions(bulleted).map(item => item.options.map(option => option.label)), [
  ['Yes','No'], ['this number legitimately shared with Taylor','incorrectly attached to their account'],
]);
assert.doesNotMatch(decisions(bulleted)[0].options[0].answer, /Taylor|shared|merge/);
assert.doesNotMatch(decisions(bulleted)[1].options[0].answer, /primary@example.invalid|merge/);
for (const prefix of ['- ', '* ', '• ', '1. ', '2) ']) {
  assert.equal(decisions(prefix+'Was Alex the caller, using primary@example.invalid?').length, 1);
}
const listQuestion = 'Which email should remain primary?\n\n- primary@example.invalid\n- alternate@example.invalid\n\nDoes this account belong to the verified caller?\n\n- Same person\n- Separate customer\n- I’m not sure';
assert.deepEqual(listed(listQuestion).map(item => item.options.map(option => option.label)), [
  ['primary@example.invalid','alternate@example.invalid'], ['Same person','Separate customer','I’m not sure'],
]);
assert.equal(listed(listQuestion)[0].options[0].answer,'Regarding “Which email should remain primary?”: primary@example.invalid');
assert.doesNotMatch(listed(listQuestion)[0].options[0].answer,/same person|Same person|merge/);
const imperative = 'Please choose the primary email.\n\n- primary@example.invalid\n- alternate@example.invalid\n\nPlease confirm the profile identity.\n\n- Same person\n- Separate customer';
assert.deepEqual(listed(imperative).map(item=>item.options.map(option=>option.label)),[
  ['primary@example.invalid','alternate@example.invalid'],['Same person','Separate customer'],
]);
assert.doesNotMatch(listed(imperative)[0].options[0].answer,/Same person|merge/);
const conditional = 'Two profiles appeared: Alex Example and A. Example. Are they the same person?\n\n- Yes—same person\n- No—not the same person\n- I’m not sure\n\nIf they are the same person, which primary email should be kept?\n\n- primary@example.invalid\n- alternate@example.invalid\n\nNothing sent or posted yet.';
assert.deepEqual(listed(conditional).map(item => item.question), [
  'Are they the same person?', 'If they are the same person, which primary email should be kept?',
]);
assert.deepEqual(listed(conditional)[1].options.map(option => option.label), ['primary@example.invalid','alternate@example.invalid']);
assert.equal(listed(conditional)[1].options[0].answer,
  'Regarding “If they are the same person, which primary email should be kept?”: primary@example.invalid');
assert.doesNotMatch(listed(conditional)[1].options[0].answer,/Yes|merge them|belong to the same/);
assert.equal(listed(conditional.replaceAll('\n\n', '\n')).length, 2);
assert.equal(listed(conditional.replace('If they are the same person, which', 'If those records match, which')).length, 2);
const singleEmail = 'Alex Example’s profile and an unnamed phone-only profile match the caller’s number. Which email should be kept as primary? Posting is pending.\n- Alex Example — primary@example.invalid';
for (const text of [singleEmail, singleEmail.replace(' Posting is pending.', '\n\nPosting is pending.'),
  singleEmail.replace('Posting is pending.', 'Saving remains blocked. Verification is still pending.')]) {
  assert.equal(listed(text)[0]?.question, 'Which email should be kept as primary?');
  assert.deepEqual(listed(text)[0].options.map(option => option.label), ['Alex Example — primary@example.invalid']);
  assert.doesNotMatch(listed(text)[0].options[0].answer, /same person|merge them|Confirm/);
}
assert.equal(listed('Which answer?\n\n- Only one')[0].options[0].label, 'Only one');
assert.equal(listed(singleEmail+'\n\nDo these profiles belong to the same person?\n- Yes\n- No').length, 2);
for (const between of ['Do not use the following list.', 'Use a different email.', 'The customer said: Which email?',
  'If identity is verified, proceed.', 'Instead, which name should be kept?']) {
  const found = listed(`Which email should be kept as primary? ${between}\n- Alex Example — primary@example.invalid`);
  assert.ok(!found.some(item => item.question === 'Which email should be kept as primary?'), between);
}
for (const question of [
  'Completed work\n\n- Same person\n- Separate customer',
  'Which answer?\n\n- Duplicate\n- Duplicate',
  'Which answer?\n\n- Is this a question?\n- Separate customer',
  '```\nWhich answer?\n\n- Same person\n- Separate customer\n```',
  '> Which answer?\n>\n> - Same person\n> - Separate customer',
  'Which answer?\n\n' + Array.from({length:7},(_,i) => `- Option ${i}`).join('\n'),
]) assert.deepEqual(listed(question),[],question);
console.log('PASS: Explicit answer lists preserve independent question scope without inferring or inventing a choice.');

const inline = 'Choose: Allow + Verified, Deny (provide reason), or Leave unchanged.';
assert.deepEqual(listed(inline)[0].options.map(option=>option.label),
  ['Allow + Verified','Deny (provide reason)','Leave unchanged']);
assert.equal(listed(inline)[0].source,inline);
assert.equal(listed('Review pending. No changes saved. '+inline)[0].source,inline,
  'Deduplication must retain outcome/context before an inline prompt');
assert.deepEqual(listed('Select a response: Accept or Decline.')[0].options.map(option=>option.label),['Accept','Decline']);
assert.deepEqual(listed('Please choose: Review (name, email, or phone), or Leave unchanged.')[0].options.map(option=>option.label),
  ['Review (name, email, or phone)','Leave unchanged']);
const inlineIndependent = 'Choose the primary email: primary@example.invalid or alternate@example.invalid.\n\nChoose the identity: Same person, Separate customer, or Unsure.';
assert.equal(listed(inlineIndependent).length,2);
assert.doesNotMatch(listed(inlineIndependent)[0].options[0].answer,/Same person|merge/);
assert.equal(listed(inline+'\n\nWhich contact?\n- Email\n- Phone').length,2);
for (const prompt of [
  'Choose: One option.', 'Choose: Duplicate, duplicate.', 'Choose: A,, or B.',
  'Choose: A (unfinished, or B.', 'Choose: A), or B.',
  'Choose: A or B? Then confirm identity?',
  'The customer said: Choose: Allow, or Deny.',
  '“Choose: Allow, or Deny.”', '> '+inline, '```\n'+inline+'\n```',
  'Completed work: Allow, Deny, or Leave unchanged.',
  'Choose: '+Array.from({length:7},(_,i)=>`Option ${i}`).join(', ')+'.',
]) assert.deepEqual(listed(prompt),[],prompt);
console.log('PASS: Inline choice lists retain explicit scope, parenthetical details and independent decisions without parsing quoted or ambiguous alternatives.');

// A numbered ask that offers its own slash/or answers must become real controls,
// so an operator answers inside the page instead of retyping the ask in prose.
const detail = pending => context.pendingDisplayDetail(pending);
const numberedAsks = [
  '1. Edited/caller profile: “Stephanie Or Paul” / “Paul” / another profile—provide its CONTACT link.',
  '2. Submitted lost-lockbox ticket: provide its Slack permalink / keep pending. The previously supplied links concern Home X-Ray and HOA access, not the shipment.',
].join('\n');
const screenshot = 'Choose an answer to continue the original request.\n\n'+numberedAsks;
assert.deepEqual(listed(screenshot).map(item => [item.question, item.options.map(option => option.label)]), [
  ['Edited/caller profile', ['Stephanie Or Paul','Paul','another profile — provide its CONTACT link']],
  ['Submitted lost-lockbox ticket', ['provide its Slack permalink','keep pending']],
]);
// A capital "Or" inside a name is part of that name, never a separator.
assert.equal(listed(screenshot)[0].options.length,3);
// Each ask stays independent; its own answers never confirm the other ask.
assert.equal(listed(screenshot).filter(item => item.ask).length,2);
assert.doesNotMatch(listed(screenshot)[0].options[0].answer,/lockbox|permalink|pending/);
assert.doesNotMatch(listed(screenshot)[1].options[0].answer,/profile|CONTACT/);
// The blocker keeps the trailing explanation that the controls do not show.
const kept = detail({detail:screenshot,question:screenshot});
assert.match(kept,/Home X-Ray and HOA access/);
assert.doesNotMatch(kept,/provide its Slack permalink\s*\/\s*keep pending/);
// A bulleted ask list behaves the same way.
assert.deepEqual(listed('- Primary email: primary@example.invalid or alternate@example.invalid\n- Follow-up: send the link or keep pending')
  .map(item => item.options.map(option => option.label)),
  [['primary@example.invalid','alternate@example.invalid'],['send the link','keep pending']]);
// Items answering a preceding question are still that question's options.
assert.deepEqual(listed('Which applies?\n\n- Deny (provide reason): fraud or duplicate\n- Allow')
  .map(item => [item.question, item.options.map(option => option.label)]),
  [['Which applies?',['Deny (provide reason): fraud or duplicate','Allow']]]);
assert.equal(listed('Which applies?\n\n- Deny (provide reason): fraud or duplicate\n- Allow')[0].ask,undefined);
// An option label alone is never promoted into a new question.
for (const text of [
  'Nothing sent yet.\n\n- Deny (provide reason): fraud or duplicate\n- Allow',
  'Completed work\n\n- Same person\n- Separate customer',
]) assert.deepEqual(listed(text),[],text);
console.log('PASS: Numbered and bulleted asks with slash- or or-separated offers become real controls; trailing explanation, options of a prior question and option labels stay out.');

const callerOffer = 'Who called—Alex Example or Jordan Example?';
const address = '123 Example Ln, Example City, TX 76177';
const addressOffer = `Please confirm the property address: ${address}`;
const lookupBlocker = 'The lookup did not return a verified match, so the escalation and note remain pending.';
for (const prompt of [callerOffer, callerOffer.replace('—', ': '), callerOffer.replace('Who called', 'Which person called')]) {
  assert.deepEqual(listed(prompt)[0].options.map(option => option.label),
    ['Alex Example','Jordan Example','Someone else — provide the name']);
  assert.equal(listed(prompt)[0].ask,true);
}
assert.deepEqual(listed('Who called—Stephanie Or Paul or Jordan Example?')[0].options.slice(0,2).map(option=>option.label),
  ['Stephanie Or Paul','Jordan Example']);
const addressPrompt = `Jordan Example is the caller. ${addressOffer}. ${lookupBlocker}`;
assert.deepEqual(listed(addressPrompt)[0].options, [
  {label:'Confirm address',answer:`Confirmed address: ${address}`},
  {label:'Enter corrected address',answer:'Enter corrected address'},
]);
assert.equal(context.needsListedValue(listed(addressPrompt)[0].options[1]),true);
assert.equal(listed(addressOffer+'?').length,1);
assert.equal(listed(addressOffer).length,1,'An imperative needs no question mark');
assert.equal(listed(addressOffer.replace('Example Ln', 'Example St.')).length,1,'Street abbreviations do not truncate the value');
assert.equal(listed(addressOffer.replace('TX 76177', 'OR 97035')).length,1,'The state OR is not an alternative delimiter');
assert.equal(listed(callerOffer+'\n\n'+addressOffer).length,2,'Caller and address stay independent');
assert.doesNotMatch(listed(callerOffer)[0].options[0].answer,/address|merge|post|confirm/i);
assert.doesNotMatch(listed(addressPrompt)[0].options[0].answer,/verified|match|sent|posted|Jordan/i);
const remaining = detail({detail:addressPrompt,question:addressPrompt});
assert.match(remaining,/Jordan Example is the caller/);
assert.match(remaining,/lookup did not return a verified match/);
assert.doesNotMatch(remaining,/Please confirm|123 Example/);
assert.doesNotMatch(remaining,/\.\s*\./,'Removing a displayed confirmation leaves no stray punctuation');
assert.equal(listed(callerOffer+'\n\nPlease confirm the street address.').length,1,'Unknown facts do not become confirmations');
for (const prompt of [callerOffer,addressOffer]) {
  for (const quoted of [`The customer said: ${prompt}`, `“${prompt}”`, '> '+prompt, '```\n'+prompt+'\n```']) {
    assert.deepEqual(listed(quoted),[],quoted);
  }
}
for (const prompt of [
  'Who called—Alex Example or Alex Example?', 'Who called—Alex Example or post the note?',
  'Who called—Alex Example or Jordan Example?'.replace(' or ', ' and '),
  'Please confirm the property address.', 'Please confirm the property address: unknown.',
  addressOffer+' or another property?', addressOffer+' if it is the right one.',
  addressOffer.replace('123 Example', '123 Example or 456 Other'),
  'Do not '+addressOffer, 'If it matches, '+addressOffer,
]) assert.deepEqual(listed(prompt),[],prompt);
console.log('PASS: Direct caller alternatives and supplied-address confirmations become scoped controls; unknown facts, lookup blockers, quotes and conditional values remain separate.');

for (const prompt of [
  'Should I use the retained case, with the assigned advisor, or did you intend a different case?',
  'Should I use the retained case or should I leave it pending?',
]) {
  const [decision] = decisions(prompt);
  assert.equal(decision.question,prompt);
  assert.equal(decision.options.length,2);
  assert.ok(decision.options.every(option=>option.answer.startsWith(`Regarding “${prompt}”: `)));
  assert.doesNotMatch(decision.options[0].answer,/Yes\.|confirmed|sent|posted/);
  for (const quoted of ['The customer asked: '+prompt,'“'+prompt+'”','> '+prompt,'```\n'+prompt+'\n```']) {
    assert.deepEqual(decisions(quoted),[],quoted);
  }
}
assert.deepEqual(decisions('Should primary@example.invalid or alternate@example.invalid be primary?'),[],
  'A shared-predicate email alternative cannot become a binary confirmation');
console.log('PASS: Qualified, explicitly offered alternative clauses become scoped buttons without inferring yes/no, identity or action receipts.');
