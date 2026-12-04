// Exact transport-intent parity cases; no browser, model, runtime or connectors.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../ticket-submit.js';
const cases=JSON.parse(readFileSync(new URL('./fixtures/reply-intents.json',import.meta.url),'utf8'));
for(const {text,kind,reason} of cases){
  assert.deepEqual(TicketSubmit.replyIntent(text),{kind,reason},text);
  assert.equal(TicketSubmit.isNoReply(text),kind==='internal_note',text);
}
console.log(`PASS: ${cases.length} shared reply-intent cases; held/private/operator placeholders stay distinct from customer acknowledgments.`);
