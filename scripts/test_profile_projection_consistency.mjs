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
console.log('PASS: complete shared source/entry projection, email-as-name and real name, exact per-record phones, case-insensitive email deduplication, no lossy fallback on rejected evidence.');
