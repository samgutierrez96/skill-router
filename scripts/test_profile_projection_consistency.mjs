// Pure synthetic projections. No browser, persisted state or connector access.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8'),scope=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function profileComparisonBlock('),html.indexOf('      function renderProfileSnapshot(')),scope);
const question='Do both profiles belong to this caller?';
const decisions=[{question,options:[{label:'Yes, same person'},{label:'No, different people'}]}];
const source='Profile comparison\n\n'
  +'Caller profile: Alex96@Example.Invalid, alex96@example.invalid, 202-555-0101\n'
  +'https://opshub.example.invalid/customers/synthetic-caller\n\n'
  +'Matched profile: Alex Example, alex96@alternate.example.invalid, 202-555-0101\n'
  +'https://opshub.example.invalid/customers/synthetic-matched';
const snapshot=value=>JSON.parse(JSON.stringify(scope.profileSnapshotEntries(question,value,decisions)));
const valid=snapshot(source);
assert.deepEqual(valid.map(entry=>entry.phones),[['202-555-0101'],['202-555-0101']]);
assert.deepEqual(valid.map(entry=>entry.name),['','Alex Example']);
assert.deepEqual(valid.map(entry=>entry.emails),[['alex96@example.invalid'],['alex96@alternate.example.invalid']]);
// The former role-line fallback parsed these two rows despite the rejected
// record group, dropped their phones/names and had no source span to remove.
for(const unsupported of [source.replace('/customers/synthetic-matched','/property/unsupported'),
  source+'\n\nOther profile: Another Example, other@example.invalid, 202-555-0199\nhttps://example.invalid/property/unsupported']){
  assert.equal(snapshot(unsupported),null,'Rejected linked evidence must not produce thinner cards through a competing fallback');
}
assert.equal(typeof scope.profileReviewProjection,'function','Cards and blocker subtraction share a complete projection, not different parsers');
const projected=JSON.parse(JSON.stringify(scope.profileReviewProjection(question,source,decisions)));
assert.equal(projected.source,source);assert.deepEqual(projected.entries,valid);
for(const body of [source,source.replace('Profile comparison','**Profile comparison**'),
  source.replaceAll('\nhttps:','\n\nhttps:'),source.replaceAll('202-555-0101','+1 (202) 555-0101'),
  source.replaceAll('202-555-0101','verified caller phone 202-555-0101')]){
  const result=scope.profileReviewProjection(question,body,decisions);
  assert.ok(result);assert.ok(result.entries.every(entry=>entry.phones.length===1));
  assert.equal(body.replace(/\*\*|`/g,'').includes(result.source),true,'Only a represented exact source span can disappear from the blocker');
}
const ownership='Why this surfaced: The property seller on https://opshub.example.invalid/property/synthetic-property may be a different person. Ownership is not verified.';
assert.equal(scope.profileReviewProjection(question,source+'\n\n'+ownership,decisions).source,source,
  'A property URL in an explanation is not an invalid third customer record');
// Two through six named offers, with no customer links and no dependency on
// the precise sentence between the question and the choices.
const prompt='Which email should be primary?';
const project=(q,result=q)=>scope.profileReviewProjection(q,result,[]);
let cases=0;
for(let n=2;n<=6;n++)for(const marker of ['- ','* ','• ','1. '])for(const gap of ['\n','\n\n']){
  const labels=Array.from({length:n},(_,i)=>'Alex Example: alex'+i+'@example.invalid');
  const list=labels.map(label=>marker+label).join(gap);
  const ask=prompt+' These profiles use the same number.\n'+list;
  const view=project(ask,ask+'\n\nPosting is pending.');
  assert.equal(view.entries.length,n);assert.equal(view.offerSource,list);
  assert.ok(view.entries.every((item,i)=>item.name==='Alex Example'&&item.email==='alex'+i+'@example.invalid'&&!item.link&&!item.phone));
  cases++;
}
const pair='- Alex Example: alex@example.invalid\n- Alec Example: alec@example.invalid';
const ask=prompt+' Both profiles share 202-555-0101:\n'+pair;
assert.ok(project(ask).entries.every(item=>item.phone==='202-555-0101'));
for(const phrase of ['Both profiles do not share','Maybe both profiles share','Two profiles, caller phone']){
  assert.ok(project(ask.replace('Both profiles share',phrase)).entries.every(item=>!item.phone));
}
for(const invalid of [ask.replace('Both','Three'),ask.replace('alec@','alex@'),ask.replace('alec@','malformed'),
  ask.replace('Both profiles share','Please use'),ask+'\n\n'+pair,ask+'\n- Missing contact',
  ask+'\nhttps://opshub.example.invalid/customers/partial',ask.replaceAll('- ','> - '),'```\n'+ask+'\n```']){
  assert.equal(project(invalid),null,'No partial or speculative comparison');
}
assert.equal(project(ask,ask+'\n- Unexpected: unexpected@example.invalid'),null,'Reject unrepresented candidate rows');
// The comparison and controlling answers may be two separate lists. Bind
// labels to complete addresses, never to positions, names or stock wording.
const loginPrompt='Which login should remain active?';
const addresses=['one@example.invalid','second_login@example.invalid'];
const loginAsk=loginPrompt+'\n- '+addresses.join('\n- ');
const compare=(rows,q=loginAsk)=>project(q,'A second login surfaced.\n\n'+rows+'\n\nAccess would be lost.\n\n'+q);
const roles='- **Keeping:** '+addresses[0]+'\n- **Other login:** '+addresses[1];
const logins=compare(roles);
assert.ok(logins,'A separately labelled comparison must render even when the buttons contain bare addresses');
assert.equal(logins.offerSource,roles.replaceAll('**',''));
assert.deepEqual(Array.from(logins.entries,e=>[e.label,e.email]),[['Keeping',addresses[0]],['Other login',addresses[1]]]);
for(const n of [2,3,4,5,6])for(const marker of ['','- ','• ','1) '])for(const gap of ['\n','\n\n']){
  const emails=Array.from({length:n},(_,i)=>'option'+i+'@example.invalid');
  const rows=emails.map((email,i)=>marker+'Candidate '+(i+1)+': '+email).reverse().join(gap);
  const q='Which sign-in should we keep?\n- '+emails.join('\n- ');
  const view=compare(rows,q);
  assert.ok(view);assert.equal(view.offerSource,rows);
  assert.deepEqual(Array.from(view.entries,e=>e.email),emails);
  assert.deepEqual(Array.from(view.entries,e=>e.label),emails.map((e,i)=>'Candidate '+(i+1)));
}
for(const bad of [roles.replace(addresses[1],addresses[0]),roles.replace(addresses[1],'wrong@example.invalid'),
  roles+'\n- Third: missing',roles+'\n- Third: third@example.invalid',roles+'\n\nAnother set:\n'+roles,
  roles.split('\n').map(line=>'> '+line).join('\n'),'```\n'+roles+'\n```',roles+'\nhttps://example.invalid/unsafe',
  roles.replace('\n','\n> unrelated\n'),roles.replace('\n','\nDo not combine these records.\n')]){
  assert.equal(compare(bad),null,'Retain original evidence for incomplete, quoted, ambiguous or mismatched comparisons');
}
assert.equal(project(loginAsk,loginAsk),null,'Bare choices do not establish record roles');
assert.equal(project('Who should receive the reply?\n- '+addresses.join('\n- '),roles.replace('Other login','Recipient')),null);
console.log('PASS: complete linked projections and '+cases+' unlinked choice layouts, exact shared phones, count, evidence and ambiguity guards.');
