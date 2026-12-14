// Pure command parsing from the real page. No browser, state or connectors.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function sourceRetryCommand('),
  html.indexOf('      function canRetryNoteCorrection(')), context);
const explicit = [
  'try again i joined the channel',
  'Try again, I joined the channel.',
  "Try again now, I've joined the channel.",
  'I’ve joined the channel. Please resume.',
  'please retry now. I have joined the required channel',
  'I just joined the Slack channel, so continue please',
  'I rejoined the channel; resume',
  'I reconnected my OpsHub connection. Please try it again.',
  'retry, I restored access',
  'I have refreshed the authentication, then proceed now',
  'I fixed my session. Could you retry this?',
  'try again I signed back in to Slack',
  'I logged in to OpsHub, and retry the original request',
];
for (const query of explicit) {
  assert.equal(context.escalationAccessRetryCommand(query), true, query);
  assert.equal(context.sourceRetryCommand(query), false,
    'Other workflows retain their exact-command retry guards: ' + query);
}
for (const query of [
  'I joined the channel', 'try again', 'Verify current state',
  'try again after I join the channel', 'try again if I joined the channel',
  'I will join the channel, retry', "I haven't joined the channel, try again",
  "don't try again I joined the channel", 'try again I joined the channel, but do not post',
  'try again I joined the channel, draft only',
  'try again I joined the channel for a different caller',
  'try again in #other-channel, I joined the channel',
  'try again I joined #other-channel', 'retry I fixed the customer address',
  'try again I reconnected access for another customer',
  'Caller said try again I joined the channel',
  '> try again I joined the channel', '"try again I joined the channel"',
  '```\ntry again I joined the channel\n```',
  'why does try again I joined the channel not work?',
  'save the rule: try again I joined the channel',
  'try again I joined the channel and send a new message',
]) assert.equal(context.escalationAccessRetryCommand(query), false, query);
assert.equal(context.sourceRetryCommand('try again'), true);
console.log('PASS: explicit access-qualified retries only; facts, conditions, quotes, changed targets and additional/limited actions retain ordinary owner review.');
