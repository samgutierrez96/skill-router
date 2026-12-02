// Synthetic presentation metadata only. No browser, model, live state or APIs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {recordContext,stageTagStyle,stageTagTone,stageTagDescriptor,propertyStageProfiles,acquisitionHeaderStates}=createRequire(import.meta.url)('../conversation-view.js');
const property='https://opshub.apps.opendoor.com/property/synthetic-property/flip/synthetic-flip/resale';
const checked='December 1, 2026, 11:00 AM EST';
const tag={label:'Sold',property_url:property,checked_at:checked,background:'#EBF5EE',foreground:'#166534',border:'#007F5E'};
const pair='```\nSynthetic reply.\n```\n\n```\nSynthetic internal note.\n```';
const base=pair+'\nOpsHub property: [123 Example St, Testville, CA 90000]('+property+')\nTransaction side: Resale\nCurrent stage: Sold\nStage checked: '+checked;
const acquisitionBase=base.replace(property,property.replace(/resale$/,'acquisition')).replace('Transaction side: Resale','Transaction side: Acquisition');
const withTag=value=>base+'\nStage tag: '+JSON.stringify(value);
const context=recordContext(withTag(tag));
assert.deepEqual(stageTagStyle(context),{background:tag.background,foreground:tag.foreground,border:tag.border});
assert.equal(stageTagStyle(recordContext(base)),null,'No inferred Sold-to-green mapping');
const {border,...withoutBorder}=tag;
assert.deepEqual(stageTagStyle(recordContext(withTag(withoutBorder))),{background:tag.background,foreground:tag.foreground});
for(const change of [
  {label:'Pending close'}, {property_url:property.replace('synthetic-property','other-property')},
  {checked_at:'December 1, 2026, 12:00 PM EST'}, {foreground:'#EBF5EE'},
  {background:'url(https://example.invalid/tracking)'}, {foreground:'red; display:none'},
  {border:'var(--arbitrary)'}, {foreground:'#fff'}, {background:'#00000000'},
  {style:'position:fixed'}, {label:'Sold <img src=x>'},
])assert.equal(stageTagStyle(recordContext(withTag({...tag,...change}))),null,JSON.stringify(change));
for(const value of [null,[],1,'green',{},true])assert.equal(stageTagStyle(recordContext(withTag(value))),null);
assert.equal(stageTagStyle(recordContext(base+'\nStage tag: {malformed}')),null);
assert.equal(stageTagStyle(recordContext(withTag(tag).replace('Current stage: Sold','Current stage: Previously displayed Sold; not rechecked.'))),null);
assert.equal(stageTagStyle(recordContext(withTag(tag).replace('Stage checked: '+checked,''))),null);
assert.equal(stageTagStyle(recordContext(withTag(tag)+'\nOpsHub property: [124 Example St](https://opshub.apps.opendoor.com/property/other-property)')),null,'Ambiguous properties stay neutral');
assert.equal(stageTagStyle(recordContext(withTag(tag).replace('['+'123 Example St, Testville, CA 90000]('+property+')','Unknown'))),null);
assert.equal(stageTagStyle(recordContext(base,[withTag(tag)])),null,'Prior revision colors never carry into another check');
assert.equal(stageTagStyle(recordContext(base.replace('Synthetic reply.','Stage tag: '+JSON.stringify(tag)))),null,'Reply text cannot supply tag metadata');
assert.equal(stageTagStyle(recordContext(base+'\nStage tag: '+JSON.stringify({...tag,unused:'x'.repeat(600)}))),null,'Oversized metadata is ignored');
assert.equal(context.facts['current stage'],'Sold','Presentation validation never changes stage facts');
for(const [label,tone] of [['Estimated','estimated'],['Sent Estimated','estimated'],['Sent · Finalizing','finalizing'],['Finalizing','finalizing'],['Accepted','accepted'],['Final','final'],['Sent Final','final']]){
  const current=recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: '+label));
  assert.equal(stageTagTone(current),tone);
  assert.equal(stageTagTone({...current,facts:{...current.facts,'transaction side':'Resale'}}),'','Acquisition presentation mappings do not classify resale');
}
const genericProperty=property.replace(/\/resale$/,'');
const propertyContext=(type,label,scope='properties')=>recordContext(base.replace(property,genericProperty).replace('Current stage: Sold','Current stage: '+label)+'\nStage tag scope: '+scope+'\nStage PE type: '+type);
const fingerprints=[];
let combinations=0;
for(const [type,profile]of Object.entries(propertyStageProfiles))for(const state of profile.states){
  combinations++;
  fingerprints.push([profile.label,state.code,state.label,state.color,state.legacy?'legacy':''].join('|'));
  for(const label of [state.label,state.code,...(state.legacy?[state.label+' (legacy)']:[])]){
    const current=propertyContext(type,label), before=JSON.stringify(current);
    const descriptor=stageTagDescriptor(current);
    assert.equal(descriptor?.profile,type,type+': '+label);
    assert.equal(descriptor?.color,state.color,type+': '+label);
    assert.equal(descriptor?.code,state.code);
    assert.equal(JSON.stringify(current),before,'Color matching is non-mutating');
    for(const change of [{'stage checked':''},{'current stage':'Unverified'},{'stage palette conflict':'true'}]){
      assert.equal(stageTagDescriptor({...current,facts:{...current.facts,...change}}),null);
    }
  }
}
assert.equal(Object.keys(propertyStageProfiles).length,8);
assert.equal(combinations,61);
let fingerprint=2166136261;for(const c of fingerprints.sort().join('\n'))fingerprint=Math.imul(fingerprint^c.charCodeAt(0),16777619)>>>0;
assert.equal(fingerprint.toString(16),'59b696ab','The whole dictionary matches the independently verified Properties source inventory');
for(const state of acquisitionHeaderStates){
  const current=recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: '+state.label)+'\nStage tag scope: acquisition-header');
  assert.equal(stageTagDescriptor(current)?.color,state.color,'Acquisition header: '+state.label);
}
assert.equal(stageTagDescriptor(propertyContext('DIRECT_OFFER','Entered Contract'))?.color,'blue');
assert.equal(stageTagDescriptor(propertyContext('RESALE_BUYER_OFFER','In Contract'))?.color,'emerald');
assert.equal(stageTagDescriptor(propertyContext('RESALE_BUYER_OFFER','Contingencies Released'))?.color,'emerald');
assert.equal(stageTagDescriptor(propertyContext('INVENTORY','Sold'))?.color,'emerald');
for(const [type,label]of [['DIRECT_OFFER','In Contract'],['RESALE_BUYER_OFFER','Entered Contract'],['INVENTORY_LISTING','Contingencies Released'],['DIGITAL_CHECKOUT','Completed'],['__proto__','Sold'],['INVENTORY','Now Sold'],['INVENTORY','Go to Sold'],['INVENTORY','Sold (legacy)']]){
  assert.equal(stageTagDescriptor(propertyContext(type,label)),null,'No cross-process or candidate-label inference: '+type+' / '+label);
}
assert.equal(stageTagDescriptor(propertyContext('ASSESSSMENT','Completed'))?.color,'emerald','The actual OpsHub filter enum spelling is compatible');
assert.equal(stageTagDescriptor(propertyContext('Inventory','Selling','unknown')),null);
assert.equal(stageTagDescriptor(recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: Accepted')+'\nStage tag scope: acquisition-header\nStage tag scope: properties\nStage PE type: DIRECT_OFFER')),null,'Conflicting source namespaces fail closed');
assert.equal(stageTagDescriptor(recordContext(base+'\nStage tag scope: properties')),null,'Properties needs a process type');
assert.equal(stageTagDescriptor(recordContext(base,[base+'\nStage tag scope: properties\nStage PE type: INVENTORY'])),null,'A prior revision cannot supply a missing process type');
for(const route of ['reno','hold','seller-listings']){
  const current=propertyContext('Inventory','Selling');current.records[0].url=genericProperty+'/'+route;
  assert.equal(stageTagDescriptor(current)?.color,'amber','Legitimate OpsHub route: '+route);
}
for(const label of ['Not accepted','Sent Accepted','Previously displayed Estimated; not rechecked.','Final offer ready','PRELIM_OFFER_SENT','Sold']){
  assert.equal(stageTagTone(recordContext(base.replace('Transaction side: Resale','Transaction side: Acquisition').replace('Current stage: Sold','Current stage: '+label))),'','No fuzzy stage classification: '+label);
}
assert.equal(stageTagTone(recordContext(withTag({...tag,label:'Estimated'}).replace('Transaction side: Resale','Transaction side: Acquisition').replace('Current stage: Sold','Current stage: Estimated'))),'','Explicit metadata owns its binding; invalid metadata never silently becomes a default');
console.log('Stage tag styling: all 61 typed status combinations and 14 acquisition header states, source fingerprint, safe bindings/colors, freshness, legacy labels, conflicts and cross-process isolation passed.');
