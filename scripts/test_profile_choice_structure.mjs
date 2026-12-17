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
// Candidates and answers are different sets. Vary counts, record positions,
// choice order, link availability and the placeholder wording independently.
const ask='Which primary email should I keep?';
const shared='202-555-0101';
const reversed=four.slice(0,2).reverse().map(p=>'Alex Example: '+p.email);
const decision=[{question:ask,options:reversed.map(label=>({label}))}];
const response=(n,offset,linked,missing)=>{
  const rows=Array.from({length:n},(_,i)=>{
    const name=i<2?'Alex Example':'Alex E';
    const label=linked?'['+name+'](https://opshub.example.invalid/customers/contact-'+i+')':name;
    return '- '+label+': '+(i<2?four[i].email:missing);
  });
  const rotated=[...rows.slice(offset),...rows.slice(0,offset)];
  return '**Profile comparison**\n\n'+n+' profiles share '+shared+':\n\n'+rotated.join('\n')
    +'\n\n**'+ask+'**\n\n- '+reversed.join('\n- ')+'\n\nPosting is pending.';
};
const project=body=>scope.profileReviewProjection(ask,body,decision);
let subsets=0;
for(const n of [3,4,7,12])for(const linked of [false,true])for(const missing of ['Unconfirmed placeholder email.','No email saved']){
  for(let offset=0;offset<n;offset++){
    const body=response(n,offset,linked,missing);
    const view=project(body);
    assert.equal(view?.entries.length,n,'The comparison must retain every record');
    assert.deepEqual(Array.from(view.entries.slice(0,2),p=>p.email),[four[1].email,four[0].email]);
    assert.ok(view.entries.every(p=>p.phone===shared));
    assert.ok(view.entries.slice(2).every(p=>!p.email&&p.summary===missing.replace(/\.$/,'')));
    assert.deepEqual(Array.from(view.matchedChoices),reversed);
    assert.equal(view.paired,false,'Two answers are not a two-record comparison');
    assert.equal(view.source||view.offerSource,body.split('\n\n**Which')[0].replaceAll('**',''));
    subsets++;
  }
}
const complete=response(3,0,true,'Unconfirmed placeholder email.');
for(const bad of [complete.replace('3 profiles','4 profiles'),complete.replace('contact-2','contact-1'),
  complete.replace('contact-2','contact-2/unsafe'),complete.replace(four[0].email,'elsewhere@example.invalid'),
  complete.replace(/^- \[Alex E\].*$/m,'- Alex E: placeholder email'),complete+'\n\n'+complete]){
  assert.equal(project(bad),null,'A subset never excuses missing, unsafe, ambiguous or mismatched evidence');
}
assert.equal(scope.declaredProfileCount('The phone ending 0110 matches two customer records:'),2);
assert.equal(scope.explicitGroupPhone('Three profiles share '+shared+':',2),'');
assert.ok(!scope.explicitGroupPhone('Three profiles may share '+shared+':',3));
console.log('PASS: '+count+' complete layouts and '+subsets+' different-size comparisons, shared phones, reversed choices and full-group checks.');
