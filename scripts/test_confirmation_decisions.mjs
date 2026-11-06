// Native-prose compatibility: synthetic prompts only, no model or connectors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function confirmationDecisions('),
  html.indexOf('      function renderConfirmationDecisions(')), context);
const decisions = question => JSON.parse(JSON.stringify(context.confirmationDecisions(question)));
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
]) {
  const [decision] = decisions(question);
  assert.equal(decision.question, question);
  assert.deepEqual(decision.options.map(o => o.label), ['Yes', 'No']);
}
assert.equal(decisions('Are both Alex’s? Should primary@example.invalid be the primary email?').length, 2);
assert.equal(decisions('Are both Alex’s and should primary@example.invalid be the primary email?').length, 2);
assert.equal(decisions('Are both Alex’s?\n\nCan we keep the verified phone?').length, 2);
for (const question of [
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
]) assert.deepEqual(decisions(question), [], question);
console.log('PASS: Generic explicit confirmations split independent decisions, retain exact question scope and reject unsafe inference.');
