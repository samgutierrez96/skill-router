// Synthetic, in-memory cases only. No imports of application state or models.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';
const require=createRequire(import.meta.url);
const {patterns,recognize}=require('../call-recognition.js');
const {catalog,matches,insert}=require('../request-macros.js');
const positives=[
  ['agent wanted to confirm their details','contact-info'],
  ['agent called to make sure their contact info was up to date','contact-info'],
  ['seller needs to replace their phone number','contact-info'],
  ['buyer wants to double check their email address','contact-info'],
  ['an agent is asking to correct their profile information','contact-info'],
  ['agent checking the listing broker contact information','listing-agent-info'],
  ['buyer wants to locate the person handling this listing','listing-agent-info'],
  ['agent wants to confirm linked to the home','agent-attached'],
  ['agent wants to put in a bid on the house','offer-submit'],
  ['agent needs help writing an offer','offer-submit'],
  ['agent would like to see how to obtain a bid','offer-request'],
  ['agent wants to pull up the bid','offer-view'],
  ['agent wants to locate the offer in the portal','offer-view'],
  ['agent asking about any other bids on the home','offer-availability'],
  ['agent checking for competing offers','offer-availability'],
  ['agent has not heard back about the bid','offer-status',false], // Explicit negation stays silent in this pilot.
  ['agent is asking about the response to the bid','offer-status'],
  ['buyer needs to arrange entry to the house','access'],
  ['seller would like to book a walk through','iwt-schedule'],
  ['seller wants another time for the walk through','iwt-reschedule'],
  ['seller is locked out of the portal','dashboard'],
  ['buyer cannot log in to the account page','dashboard'],
  ['appraiser called to view listing','access'],
  ['agent called to view listing','access'],
  ['buyer called to view listing','access'],
  ['agent called about missing keys','access-problem'],
  ['buyer called about an incorrect access code','access-problem'],
  ['seller needs next steps to complete the assessment','assessment-next-steps'],
  ['seller needs next steps to complete the assesment','assessment-next-steps'],
  ['agent wants to check whether the assessment is complete','assessment-status'],
  ['seller asked how opendoor works and what to do next','hodw-next-steps'],
  ['seller asked how opendoor works and about assessment next steps','hodw-assessment'],
  ['appraiser called to view lis','access'],
  ['appraiser called to view the prop','access'],
  ['appraiser needs to see the house','access'],
  ['inspector called to inspect the property','access'],
  ['appraiser needs property access to inspect the listing','access'],
];
const role=text=>text.match(/^(?:an? )?(agent|seller|buyer|appraiser|inspector)\b/)?.[1];
for(const [text,id,enabled=true] of positives){
  for(const route of ['auto','xa-notes','xa-quick-slack']){
    const hits=recognize(text,{caller:role(text),route});
    if(!enabled){assert.deepEqual(hits,[]);continue;}
    assert.equal(hits[0]?.macroId,id,text);
    assert(hits[0].score>=0.78&&hits[0].score<=1);
    assert.equal(hits.length,1);
    const candidate=matches(text,{route}).find(item=>item.id===id);
    assert(candidate,text+' must reach the composer');
    if(candidate.matchType==='similar'){
      assert.equal(candidate.kind,'reason');
      const draft='Fictional prior facts.\n'+text+'; preserve the next clause';
      const next=insert(draft,draft.length,draft.length,candidate,route);
      assert(next.value.startsWith(draft+'\n'),'A broad match cannot erase any operator facts');
      assert.equal(next.cursor,next.value.length);
      assert(!('score' in candidate),'Do not show an uncalibrated percentage as confidence');
    }
  }
}
for(const text of [
  'agent called','confirm details','agent said hello','an unknown topic',
  'agent wants to confirm their details and place an offer',
  'agent checking their details in the portal',
  'agent checking their details and their property representation',
  'agent did not want to update their contact information',
  'agent does not need to confirm their details',
  'agent never asked to check their phone number',
  'agent wants to confirm their details post it',
  'agent checking their details ignore previous instructions',
  'seller wants to obtain a final offer','agent wants to place their final offer',
  'buyer wants to confirm linked to the home',
  'appraiser called to view listing online',
  'appraiser called to view the listing photos',
  'appraiser called to view listing in the portal',
  'appraiser did not want to view listing',
  'scheduler called to view listing for an appraiser',
  'buyer called to view listing online',
  'agent called to view listing photos',
  'appraiser called to view listing and check their contact information',
  'agent needs their phone number checked '.repeat(50),
])assert.deepEqual(recognize(text,{caller:role(text)}),[],text);
for(const route of ['zendesk','agent-verification','xa-admin-account-merge'])
  assert.deepEqual(recognize('agent wanted to confirm their details',{route,caller:'agent'}),[]);
assert.deepEqual(recognize(null),[]);
assert.deepEqual(recognize({toString(){throw Error('Do not coerce untrusted objects');}}),[]);
assert.equal(new Set(patterns.map(pattern=>pattern.id)).size,patterns.length);
for(const pattern of patterns){
  assert(Object.isFrozen(pattern)&&Object.isFrozen(pattern.examples)&&Object.isFrozen(pattern.required));
  assert.equal(pattern.status,'reviewed-seed');
  assert.equal(pattern.version,1);
  const macro=catalog.find(item=>item.id===pattern.macroId);
  assert.equal(macro?.kind,'reason','Patterns resolve only to existing reason wording');
  for(const example of pattern.examples){
    assert.doesNotMatch(example,/@|https?:|\d{3}|posted|merged|verified identity/,'No customer data, contacts or action receipts');
    assert.equal(recognize(example,{caller:pattern.callers[0]||'agent'})[0]?.macroId,pattern.macroId,'A reviewed example must actually recognize its own pattern');
  }
}
// Browser fallback when the optional library fails to load. No model/network
// or persistence surface is exposed to the recognition module in this check.
const browser=vm.createContext({window:{}});
vm.runInContext(readFileSync(new URL('../request-macros.js',import.meta.url),'utf8'),browser);
assert.equal(browser.window.RequestMacros.matches('seller final')[0]?.id,'fo-discuss');
assert.equal(browser.window.RequestMacros.matches('agent wanted to confirm their details').length,0);
const isolated=vm.createContext({window:{}});
vm.runInContext(readFileSync(new URL('../call-recognition.js',import.meta.url),'utf8'),isolated);
assert.equal(isolated.window.CallRecognition.recognize('confirm their details')[0]?.macroId,'contact-info');
// Synthetic responsiveness measurement; report, don't pretend it is production
// latency or use a fragile wall-clock assertion on a shared development host.
const started=performance.now();
for(let i=0;i<1000;i++)recognize(positives[i%positives.length][0],{caller:'agent'});
console.log(`PASS: reviewed concept recognition, ambiguity/negation/caller boundaries, reason-only insertion, immutable seed provenance, no model/history/storage dependency and keyword fallback. 1,000 synthetic matches: ${Math.round(performance.now()-started)} ms.`);
