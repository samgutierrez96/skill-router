// Pure display tests. Synthetic contacts only, no application state or network.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const scope=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function profileComparisonBlock('),html.indexOf('      function profileSnapshotEntries(')),scope);
const parse=(text,decisions)=>JSON.parse(JSON.stringify(scope.profileComparisonBlock(text,decisions)));
const contacts=Array.from({length:6},(_,i)=>({email:`alex${i+1}@example.invalid`,
  url:`https://opshub.example.invalid/customers/synthetic-${i+1}`}));
const choices=people=>[{question:'Which primary email should we keep?',options:people.map(p=>({label:p.email,answer:p.email}))}];
const lines=people=>people.map(p=>`- [${p.email}](${p.url})`).join('\n');
const four=contacts.slice(0,4);
const heading='The phone matches four Alex Example profiles, all with 202-555-0101:';
const screenshot=heading+'\n\n'+lines(four)+'\n\nProperty verified. The Showami ticket and OpsHub note remain pending.';
const parsed=parse(screenshot,choices(four));
assert.ok(parsed,'Email-labelled customer links offered by the current question must not depend on introduction wording');
assert.equal(parsed.entries.length,4);
assert.deepEqual(parsed.entries.map(p=>p.email),four.map(p=>p.email));
assert.deepEqual(parsed.entries.map(p=>p.name),four.map(()=>'Alex Example'));
assert.deepEqual(parsed.entries.map(p=>p.phones),four.map(()=>['202-555-0101']),
  'The explicitly scoped all-with phone belongs to each supplied record');
assert.doesNotMatch(parsed.source,/Property verified|Showami/,'Keep the actual outcome outside the comparison');
let count=0;
for(let size=2;size<=6;size++)for(const intro of ['', 'Available results:', 'These need a decision.',
  'A completely different introductory sentence.', 'Lookup returned these candidates for review:']){
  const people=contacts.slice(0,size),block=lines(people);
  for(const body of [block,block.replaceAll('\n','\n\n'),block.replaceAll('- [','* [')]){
    const result=parse(intro+'\n\n'+body+'\n\nNothing submitted.',choices(people));
    assert.ok(result,`Size ${size}, intro ${JSON.stringify(intro)}`);
    assert.deepEqual(result.entries.map(p=>p.email),people.map(p=>p.email));
    assert.ok(result.entries.every(p=>!p.name&&p.phones.length===0),'No heading facts means no invented name or caller phone');
    assert.equal(result.source,body);count++;
  }
}
for(const text of ['```\n'+screenshot+'\n```',screenshot.split('\n').map(line=>'> '+line).join('\n'),
  screenshot.replace(four[2].url,'javascript:alert(1)'),screenshot.replace(four[2].url,'https://example.invalid/property/other'),
  screenshot.replace('four Alex','five Alex'),screenshot.replace(four[3].email,'unrelated@example.invalid'),
  screenshot+'\n\nMore candidates:\n'+lines(four),screenshot.replace(four[1].url,four[0].url)]){
  assert.equal(parse(text,choices(four)),null,'Quoted, incomplete, mismatched, unsafe, duplicate-record and ambiguous groups retain their evidence');
}
assert.equal(parse(screenshot,choices(contacts.slice(0,5))),null,'Do not hide an offered candidate missing from the linked group');
assert.equal(parse(screenshot,[]),null,'Unknown prose lists require current-question binding, not a guessed heading');
assert.ok(parse(lines(four),[{question:'Select the email.',options:four.map(p=>({label:'Alex Example: '+p.email}))}]));
const notShared=parse(screenshot.replace('all with','caller number'),choices(four));
assert.ok(notShared.entries.every(p=>p.phones.length===0),'A caller-number mention alone never supplies per-profile phone facts');
for(const qualifier of ['not all with','maybe all with','if all with']){
  assert.ok(parse(screenshot.replace('all with',qualifier),choices(four)).entries.every(p=>!p.phones.length),
    'Negated/conditional shared-phone statements are not per-record facts');
}
assert.equal(parse(lines(four).replace('\n','\n> Historical quoted evidence\n'),choices(four)),null,
  'Never join candidate groups across quoted evidence');
console.log(`PASS: screenshot-shaped four-profile comparison plus ${count} wording-independent 2-6-record layouts; exact choice binding, explicit shared facts, count/URL/quote/ambiguity guards.`);
