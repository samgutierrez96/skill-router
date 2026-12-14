// Pure synthetic display parsing. No application state, browsers or connectors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const scope=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function profileComparisonBlock('),html.indexOf('      function profileSnapshotEntries(')),scope);
const parse=(value,question='')=>JSON.parse(JSON.stringify(scope.profileComparisonBlock(value,[],question)));
const people=Array.from({length:12},(_,i)=>({name:i===4?'Alex (tbs) Example':'Alex Example',
  email:i===0?'':`alex${i}@example.invalid`,phone:i===3||i===4?'':`202-555-${String(101+i).padStart(4,'0')}`,
  url:`https://opshub.example.invalid/customers/synthetic-record-${i}`}));
const row=(p,i)=>`${i===0?'Caller: ':''}${p.name}, ${p.email||'no email saved'}, ${p.phone||'no phone returned'}`;
const original='Profile comparison:\n\n'+people.slice(0,6).map((p,i)=>`- ${row(p,i)}, ${p.url}`).join('\n');
const first=parse(original);
assert.ok(first,'A complete comparison with URL-last plain-text records must render as cards');
assert.equal(first.entries.length,6);
assert.equal(first.entries[0].label,'Caller');
const outcome='The OpsHub note remains pending on '+people[0].url+'.';
assert.equal(parse(original+'\n\n'+outcome).source,original,'An outcome sentence containing a customer URL is not another profile or hidden status');
let count=0;
const forms=[
  (p,i)=>`- ${row(p,i)}, ${p.url}`,
  (p,i)=>`${i+1}. ${row(p,i)}; <${p.url}>`,
  (p,i)=>`- ${row(p,i)}\n  ${p.url}`,
  (p,i)=>`- ${row(p,i)}\n\n<${p.url}>`,
  (p,i)=>`- [${p.name}](${p.url}), ${p.email||'no email saved'}, ${p.phone||'no phone returned'}`,
  (p,i)=>`- ${i===0?'Caller profile':'Matched profile'}: ${p.url} - ${p.name}; ${p.email||'no email saved'}; ${p.phone||'no phone returned'}`,
];
for(const length of [2,5,6,7,12])for(const format of forms)for(const separator of ['\n','\n\n']){
  const source='Profile comparison:\n\n'+people.slice(0,length).map(format).join(separator);
  const block=parse(source+'\n\nPosting remains pending.\n\nWhich other profiles belong to this caller?');
  assert.ok(block,`Length ${length}, form ${forms.indexOf(format)}`);assert.equal(block.source,source);
  assert.equal(block.entries.length,length);
  for(const [i,p] of people.slice(0,length).entries()){
    const entry=block.entries[i];assert.equal(entry.name,p.name);assert.equal(entry.link,p.url);
    assert.deepEqual(entry.emails,p.email?[p.email]:[]);assert.deepEqual(entry.phones,p.phone?[p.phone]:[]);
    if(!p.email)assert.match(entry.summary,/no email saved/);
    if(!p.phone)assert.match(entry.summary,/no phone returned/);
  }
  count++;
}
for(const heading of ['Results to review:', 'These records need a decision.', '']){
  const source=original.replace('Profile comparison:',heading);
  assert.equal(parse(source,'Which other profiles, if any, belong to this caller?').entries.length,6,
    'Relationship questions can bind a complete explicit record group without email choices or stock headings');
}
const separateDecisions=[{question:'Which profiles belong to this caller?',options:[{label:'None'},{label:'I will identify them'}]},
  {question:'Which primary email should the caller keep?',options:[{label:people[1].email},{label:people[2].email}]}];
assert.equal(scope.profileComparisonBlock(original.replace('Profile comparison:','Records to review:'),separateDecisions,
  separateDecisions.map(d=>d.question).join('\n')).entries.length,6,
  'Ownership review retains phone-only and other candidate records beyond a later email-choice subset');
for(const invalid of [original.replace(people[4].url,'javascript:alert(1)'),
  original.replace(people[4].url,'https://example.invalid/property/other'),
  original.replace(people[4].url,people[4].url+'/unexpected'),
  original.replace(people[4].url,''),original.replace(people[4].url,people[3].url),
  original.replace(people[4].url,people[4].url+' '+people[5].url),
  '```\n'+original+'\n```',original.split('\n').map(line=>'> '+line).join('\n')]){
  assert.equal(parse(invalid),null,'An unsafe, incomplete, quoted or duplicate group must not render a partial comparison');
}
const bound='Which profiles belong to this caller?';
assert.equal(parse(original+'\n\nAnother comparison:\n'+people.slice(0,3).map(forms[0]).join('\n'),bound),null,
  'Do not choose between separate ambiguous groups');
assert.equal(parse(original.replace('Profile comparison:','Earlier unrelated contacts:')),null);
const large=Array.from({length:51},(_,i)=>({...people[i%people.length],
  url:`https://opshub.example.invalid/customers/large-synthetic-${i}`}));
assert.equal(parse('Profile comparison:\n'+large.slice(0,50).map(forms[0]).join('\n')).entries.length,50,
  'Record display capacity is independent of the finite answer-button limit');
assert.equal(parse('Profile comparison:\n'+large.map(forms[0]).join('\n')),null,'Oversized groups fail closed, never partially render');
console.log(`PASS: URL-last six-profile regression plus ${count} URL-position/list/wrapping/2-12-record combinations; phone-only caller, missing contacts, parentheses, identity-question scope and whole-group safety.`);
