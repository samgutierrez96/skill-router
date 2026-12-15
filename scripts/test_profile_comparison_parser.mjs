// Pure display parsing, synthetic records only. No DOM, model or connectors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const scope=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function profileComparisonBlock('),html.indexOf('      function profileSnapshotEntries(')),scope);
const parse=text=>JSON.parse(JSON.stringify(scope.profileComparisonBlock(text)));
const people=[
  {name:'Alex Example',url:'https://opshub.example.invalid/customers/synthetic-first',email:'alex@example.invalid',phone:'202-555-0110'},
  {name:'Taylor Example',url:'https://opshub.example.invalid/customers/synthetic-second',email:'taylor@example.invalid',phone:'202-555-0110'},
  {name:'Avery Example',url:'https://opshub.example.invalid/customers/synthetic-third',email:'avery@example.invalid',phone:'202-555-0110'},
];
const forms=[
  p=>`- [${p.name}](${p.url}): ${p.email}, ${p.phone}.`,
  p=>`[${p.name}](${p.url}): ${p.email}, ${p.phone}.`,
  p=>`- ${p.name}: ${p.url}\n  ${p.email}, ${p.phone}`,
  p=>`${p.name}: ${p.url}\n${p.email}, ${p.phone}`,
  p=>`- ${p.name}: ${p.url}, ${p.email}, ${p.phone}`,
  p=>`- [${p.name}](${p.url}):\n  Email: ${p.email}\n  Phone: ${p.phone}`,
  (p,i)=>`${i+1}. ${p.name}: ${p.url}\n  ${p.email}, ${p.phone}`,
  (p,i)=>`${i?'Second':'Caller'} profile: ${p.url} - ${p.name}; ${p.email}; ${p.phone}`,
  (p,i)=>`${['Caller','Matched','Property seller'][i]} profile: ${p.name}, ${p.email}, ${p.phone}\n${p.url}`,
  (p,i)=>`- ${['Caller','Matched','Property seller'][i]} profile: ${p.name}, ${p.email}, ${p.phone}\n\n<${p.url}>`,
  (p,i)=>`${['Caller','Matched','Property seller'][i]} profile: [${p.name}](${p.url}), ${p.email}, phone ${p.phone}.`,
  (p,i)=>`- **${['Caller','Matched','Property seller'][i]} profile:** [${p.name}](${p.url}): Email: ${p.email}; Phone: ${p.phone}`,
];
let count=0;
for(const length of [2,3])for(const [index,format] of forms.entries())for(const separator of ['\n','\n\n']){
  const section='Profile comparison:\n\n'+people.slice(0,length).map(format).join(separator);
  const original=section+'\n\nBoth contain the corrected number. Nothing sent or posted.\n\nWhich caller?\n- Alex Example\n- Someone else';
  const block=parse(original);
  assert.ok(block,`Format ${index}, ${length} records, separator ${JSON.stringify(separator)}`);
  assert.equal(block.entries.length,length);
  for(const [i,p] of people.slice(0,length).entries()){
    assert.equal(block.entries[i].name,p.name);assert.equal(block.entries[i].link,p.url);
    assert.deepEqual(block.entries[i].emails,[p.email]);assert.deepEqual(block.entries[i].phones,[p.phone]);
    assert.equal(block.entries[i].summary,'','Field labels are not additional profile facts');
  }
  assert.equal(block.source,section.replace(/\*\*|`/g,''));
  assert.doesNotMatch(block.source,/Nothing sent|Which caller/,'Status and questions cannot be moved into a profile');
  count++;
}
const complete='Profile comparison:\n'+people.slice(0,2).map(forms[2]).join('\n');
const paired='Profile comparison:\n- [Additional Alex Example]('+people[1].url+'): taylor@example.invalid, 202-555-0110.\n'
  +'- [Confirmed Alex Example]('+people[0].url+'): alex@example.invalid, 202-555-0111.';
for(const marker of ['-','*','•','3.']){
  const result=parse(paired+'\n'+marker+' **Why this surfaced:** Another record contains 202-555-0120.');
  assert.equal(result.source,paired,'Explanation is not a third record or an extra phone');
  assert.deepEqual(result.entries.map(e=>[e.label,e.name,e.phones]),[
    ['Additional','Alex Example',['202-555-0110']],['Confirmed','Alex Example',['202-555-0111']]]);
}
assert.equal(parse(paired.replace('Confirmed Alex','Alex')).entries[0].name,'Additional Alex Example',
  'A lone name prefix does not establish paired roles');
assert.equal(parse(paired+'\n- Another record: unknown@example.invalid'),null,'Unknown bullets retain the full evidence');
for(const text of ['```\n'+complete+'\n```',complete.split('\n').map(line=>'> '+line).join('\n'),
  complete.replace('Profile comparison:','Earlier contacts:'),
  complete+'\n- Other Example: https://example.invalid/property/other\n other@example.invalid',
  complete+'\n- [Other Example](javascript:alert(1)):\n other@example.invalid',
  'Profile comparison:\n'+forms[2](people[0])])assert.equal(parse(text),null,'Unknown/quoted/partial comparisons retain their original evidence');
const mixed='**Profile comparison:**\n'+forms[2](people[0])+'\n\n'+forms[1](people[1]);
assert.equal(parse(mixed).entries.length,2,'Formatting need not be identical across records');
const labeled='Profile comparison:\n'+people.slice(0,2).map(p=>
  `- [${p.name}](${p.url}):\n  Email: ${p.email}\n  Phone: ${p.phone}\n  Phone: ${p.phone}`).join('\n');
for(const entry of parse(labeled).entries){
  assert.equal(entry.summary,'');assert.equal(entry.phones.length,1,'Repeated values in one profile render once');
}
const qualified=parse(labeled.replace(/Phone: 202-555-0110/g,'Phone: 202-555-0110 (shared), 202-555-0120'));
assert.deepEqual(qualified.entries[0].phones,['202-555-0110','202-555-0120']);
assert.match(qualified.entries[0].summary,/shared/,'Keep qualifiers and distinct contact facts');
const roleFirst='Profile comparison\n'+people.map(forms[8]).join('\n\n');
const roles=parse(roleFirst);
assert.deepEqual(roles.entries.map(entry=>entry.label),['Caller profile','Matched profile','Property seller profile']);
assert.equal(roles.source,roleFirst);
for(const text of [roleFirst.replace(people[2].url,'https://example.invalid/property/other'),
  roleFirst.replace(people[2].url,''),roleFirst.replace(people[1].url,'Unverified link: '+people[1].url)]){
  assert.equal(parse(text),null,'A missing or unsupported role-first record keeps the full original comparison');
}
const inline='Profile comparison\n\n'
  +`Caller profile: [Alex Example (Example Appraisals)](${people[0].url}), alex@example.invalid, phones 202-555-0101 and 202-555-0110.\n\n`
  +`Matched profile: [No name saved](${people[1].url}), no primary email, phone 202-555-0110.`;
const inlineBlock=parse(inline+'\n\nWhy this surfaced: An additional number is linked to a separate account.');
assert.equal(inlineBlock.source,inline);
assert.deepEqual(inlineBlock.entries.map(entry=>entry.label),['Caller profile','Matched profile']);
assert.equal(inlineBlock.entries[0].name,'Alex Example (Example Appraisals)');
assert.deepEqual(inlineBlock.entries[0].phones,['202-555-0101','202-555-0110']);
assert.equal(inlineBlock.entries[0].summary,'','Inline contact labels must not become stray notes');
assert.equal(inlineBlock.entries[1].name,'No name saved');
assert.deepEqual(inlineBlock.entries[1].emails,[]);
assert.equal(inlineBlock.entries[1].summary,'no primary email','Keep the explicitly supplied missing-detail evidence');
for(const text of [inline.replace(people[1].url,'https://example.invalid/customers/other'),
  inline.replace(people[1].url,'javascript:alert(1)'),
  inline.replace(people[1].url,people[1].url+'/unverified'),
  '```\n'+inline+'\n```',inline.split('\n').map(line=>'> '+line).join('\n')]){
  assert.equal(parse(text),null,'Inline roles cannot bypass URL, quoted-content or complete-comparison guards');
}
// A natural caller-match heading is still an explicit, bounded comparison.
const native='Alex Example has two named profiles matching the caller number:\n\n'
  +people.slice(0,2).map(p=>`- [${p.name}](${p.url}),\n${p.email}`).join('\n');
const remaining='There is also an unnamed phone-only profile. The escalation and OpsHub note remain pending while the duplicate profiles are resolved.';
const nativeBlock=parse(native+'\n\n'+remaining+'\n\nWhich primary email should we keep?');
assert.equal(nativeBlock.source,native);
assert.deepEqual(nativeBlock.entries.map(entry=>entry.email),people.slice(0,2).map(p=>p.email));
assert.deepEqual(nativeBlock.entries.map(entry=>entry.phones),[[],[]],
  'A caller-number match does not supply a phone value for either profile');
for(const heading of ['The caller number matches two customer profiles:',
  'The phone ending 0110 matches 2 customer records:',
  'Alex Example has 2 profiles matching the caller phone number:']){
  assert.equal(parse(native.replace(native.split('\n')[0],heading)).entries.length,2);
}
for(const text of [native.replace('two named','three named'),native.replace('two named','one named'),
  native.replace('matching the caller number','from an unrelated earlier search'),
  native.replace(people[1].url,'https://example.invalid/property/other'),
  '```\n'+native+'\n```',native.split('\n').map(line=>'> '+line).join('\n')]){
  assert.equal(parse(text),null,'Incomplete, unrelated, quoted and unsafe prose lists stay intact');
}
// Saved review variants do not require the literal Profile comparison heading.
const returned='Current reads still return two separate profiles:\n\n'
  +people.slice(0,2).map((p,i)=>`- [${i?'Other':'Keeping'} profile](${p.url}): ${p.name},\n${p.email}, ${p.phone}.`).join('\n');
const unheaded=people.slice(0,2).map(forms[10]).join('\n\n');
for(const section of [returned,unheaded]){
  const block=parse('Keeping the selected email.\n\n'+section+'\n\nThe escalation and OpsHub note remain pending.');
  assert.ok(block);assert.equal(block.source,section);
  assert.deepEqual(block.entries.map(entry=>entry.name),people.slice(0,2).map(p=>p.name));
  assert.deepEqual(block.entries.map(entry=>entry.email),people.slice(0,2).map(p=>p.email));
  assert.deepEqual(block.entries.map(entry=>entry.phone),people.slice(0,2).map(p=>p.phone));
  for(const invalid of ['```\n'+section+'\n```',section.split('\n').map(line=>'> '+line).join('\n'),
    section.replace(people[1].url,'https://example.invalid/property/other'),
    section.replace(people[1].url,'javascript:alert(1)')])assert.equal(parse(invalid),null);
}
assert.deepEqual(parse(returned).entries.map(entry=>entry.label),['Keeping profile','Other profile']);
assert.equal(parse(returned.replace('two separate','three separate')),null,'Returned count must still agree with all records');
assert.equal(parse(forms[10](people[0],0)),null,'One role is not a comparison');
assert.equal(parse(unheaded.replace('Matched profile:','Unrelated contact:')),null,'Every unheaded record must carry an explicit profile role');
console.log(`PASS: ${count} comparison format combinations, native caller-match/returned-profile headings and headerless roles; missing contacts, exact boundaries, quoted/partial/unsafe records covered.`);
