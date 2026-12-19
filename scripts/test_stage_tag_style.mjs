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
for(const [label,tone] of [['Estimated','estimated'],['Sent Estimated','estimated'],['Sent, Estimated','estimated'],['Sent · Finalizing','finalizing'],['Finalizing','finalizing'],['Accepted','accepted'],['Final','final'],['Sent Final','final']]){
  const current=recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: '+label));
  assert.equal(stageTagTone(current),tone);
  assert.equal(stageTagTone({...current,facts:{...current.facts,'transaction side':'Resale'}}),'','Acquisition presentation mappings do not classify resale');
}
const genericProperty=property.replace(/\/resale$/,'');
const propertyContext=(type,label,scope='properties')=>recordContext(base.replace(property,genericProperty).replace('Current stage: Sold','Current stage: '+label)+'\nStage tag scope: '+scope+'\nStage PE type: '+type);
const offMarket=base.replace('Current stage: Sold','Current stage: Temp Off Market');
for(const source of ['properties\nStage PE type: Inventory Listing','properties\nStage PE type: EXTERNAL_LISTING','resale-header','flip']){
  for(const label of ['Temp Off Market','Temporarily Off Market','TEMPORARILY_OFF_MARKET']){
    const saved=recordContext(offMarket.replace('Temp Off Market',label)+'\nStage tag scope: '+source);
    assert.equal(stageTagDescriptor(saved)?.color,'red',source+' / '+label);
    assert.equal(saved.facts['current stage'],label);
  }
}
const tom=offMarket+'\nStage tag scope: properties\nStage PE type: Inventory Listing';
for(const invalid of [tom.replace('Inventory Listing','Resale Buyer Offer'),tom.replace('Resale','Acquisition'),
  tom.replace('/resale)','/acquisition)'),tom.replace(checked,'Stale'),tom.replace('Temp Off Market','Off Market'),
  tom+'\nStage tag: {malformed}',tom+'\nStage tag scope: flip']){
  assert.equal(stageTagDescriptor(recordContext(invalid)),null);
}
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
const expired=acquisitionBase.replace('Current stage: Sold','Current stage: EXPIRED').replace('/acquisition)',')');
assert.equal(stageTagDescriptor(recordContext(expired))?.color,'red','Expired stays red with a generic property link');
assert.equal(stageTagDescriptor(recordContext(expired+'\nStage tag scope: flip'))?.color,'red');
assert.equal(stageTagDescriptor(recordContext(expired+'\nStage tag scope: properties\nStage PE type: DIRECT_OFFER'))?.color,'red');
assert.equal(stageTagDescriptor(recordContext(expired.replace('Transaction side: Acquisition','Transaction side: Resale'))),null);
const expiredPair=stageTagDescriptor(recordContext(expired.replace('EXPIRED','Expired · Final')+'\nStage tag scope: acquisition-header'));
assert.equal(expiredPair.transport.color,'red');
assert.equal(expiredPair.color,'emerald');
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
// Old generated drafts attributed broad property-header labels to DIRECT_OFFER.
// Require their original source evidence; never silently translate PE states.
for(const [stage,color]of [['Offered','sky'],['Contingencies Released','blue']]){
  // Keep a real synthetic property link; exercise both property-only and flip links.
  for(const url of ['https://opshub.apps.opendoor.com/property/synthetic-property',genericProperty, genericProperty+'/acquisition']){
    const current={records:[{kind:'property',url}],facts:{'transaction side':'Acquisition','current stage':stage,'stage checked':checked,
      'stage tag scope':'properties','stage pe type':'DIRECT_OFFER','stage evidence':'Matched current qualified property header shows '+stage+'.'}};
    const before=JSON.stringify(current);
    assert.equal(stageTagDescriptor(current)?.color,color);
    assert.equal(stageTagDescriptor(current)?.scope,'flip');
    assert.equal(JSON.stringify(current),before,'Legacy presentation compatibility never rewrites saved source/stage/time');
    for(const changes of [
      {'stage evidence':''}, {'stage evidence':'Customer says '+stage+'.'},
      {'stage evidence':'Previous property header shows '+stage+'.'},
      {'stage evidence':'Property header is not verified; customer says '+stage+'.'},
      {'stage evidence':'Matched property header shows another stage.'},
      {'stage checked':''}, {'transaction side':'Resale'}, {'transaction side':'Seller'},
      {'stage tag scope':'acquisition-header'}, {'stage tag scope':'other'},
      {'stage pe type':'INVENTORY'}, {'stage palette conflict':'true'}, {'stage tag':'{invalid}'},
    ])assert.equal(stageTagDescriptor({...current,facts:{...current.facts,...changes}}),null,JSON.stringify(changes));
    assert.equal(stageTagDescriptor({...current,records:[...current.records,{kind:'property',url:genericProperty.replace('synthetic-property','other-property')}]}),null);
    assert.equal(stageTagDescriptor({...current,records:[{kind:'property',url:genericProperty+'/resale'}]}),null);
    const typed={...current,facts:{...current.facts,'stage tag scope':'flip'}};
    delete typed.facts['stage pe type'];delete typed.facts['stage evidence'];
    assert.equal(stageTagDescriptor(typed)?.color,color,'Explicit flip namespace keeps its distinct source palette');
    const untyped={...current,facts:{...current.facts}};
    delete untyped.facts['stage tag scope'];delete untyped.facts['stage pe type'];
    assert.equal(stageTagDescriptor(untyped)?.color,color,'Retained source evidence supports old untyped flip headers');
  }
}
const preliminary=stageTagDescriptor(recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: Sent, Estimated')+'\nStage tag scope: acquisition-header'));
assert.equal(preliminary.transport.label,'Sent');assert.equal(preliminary.transport.color,'sky');
assert.equal(preliminary.label,'Estimated');assert.equal(preliminary.color,'violet');
assert.equal(stageTagDescriptor(recordContext(acquisitionBase.replace(/\/acquisition\)/g,')').replace('Current stage: Sold','Current stage: Sent, Estimated')))?.color,'violet','Exact comma-separated legacy pairs work with generic property links too');
assert.equal(stageTagDescriptor(propertyContext('RESALE_BUYER_OFFER','Contingencies Released'))?.color,'emerald','Resale keeps its own palette');
assert.equal(stageTagDescriptor(recordContext(acquisitionBase.replace('Current stage: Sold','Current stage: Accepted')+'\nStage tag scope: acquisition-header'))?.transport,undefined,'Accepted is its own state, not an invented Sent/Final pair');
// Full verified flip-header palette (flipStatusDisplay.ts @7990932d, re-checked
// December 8, 2026): the source label/color map is side-independent, so a
// Resale-side flip label uses the same palette as Acquisition under `scope: flip`.
for(const [stage,color]of [['Offer Requested','gray'],['Offered','sky'],['Acq Accepted','sky'],['In Contract','blue'],['Contingencies Released','blue'],['Early Access','violet'],['Late Checkout','violet'],['Pre-Renovation','amber'],['In Renovation','amber'],['Pre-Listing','orange'],['Listed','orange'],['Resale In Contract','teal'],['Resale CR','teal'],['Sold','emerald'],['Sold (Brokerage)','emerald'],['Expired','red'],['Withdrawn','red'],['Denied','red'],['Unqualified','gray'],['Undefined','gray'],['Acq Accepted (LWOD)','sky'],['Referred to Marketplace','gray'],['3P Resale In Contract','teal'],['3P Resale CR','teal'],['3P Sold','emerald'],['3P Sold (Backed)','emerald']]){
  const current=recordContext(base.replace('Current stage: Sold','Current stage: '+stage)+'\nStage tag scope: flip');
  const before=JSON.stringify(current);
  const descriptor=stageTagDescriptor(current);
  assert.equal(descriptor?.color,color,'Flip header: '+stage);
  assert.equal(descriptor?.scope,'flip');
  assert.equal(descriptor?.profile,'FLIP');
  assert.equal(JSON.stringify(current),before,'Flip color matching is non-mutating');
}
assert.equal(stageTagDescriptor(recordContext(base.replace('Current stage: Sold','Current stage: Resale In Contract')+'\nStage tag scope: flip'))?.key,'resale-in-contract');
assert.equal(stageTagDescriptor(recordContext(base.replace('Current stage: Sold','Current stage: Resale In Contract')+'\nStage tag scope: flip\nStage PE type: INVENTORY')),null,'A conflicting process type still fails closed');
assert.equal(stageTagDescriptor(recordContext(base.replace('Current stage: Sold','Current stage: Resale In Contract')+'\nStage tag scope: flip\nStage PE type: DIRECT_OFFER')),null,'A resale flip stage cannot claim the acquisition mislabel recovery');
assert.equal(stageTagDescriptor(recordContext(base.replace('Current stage: Sold','Current stage: Under contract')+'\nStage tag scope: flip')),null,'Unverified flip labels stay neutral');
console.log('Stage tag styling: 61 typed status combinations, 14 acquisition header states, 26 verified flip header states, exact preliminary pair and source-bound legacy flip headers passed with source isolation and unchanged saved facts.');
