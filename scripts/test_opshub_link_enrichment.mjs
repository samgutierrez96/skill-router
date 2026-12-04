// Provider-free display regression: no browser, API, saved chats or customer data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {renderRecordContext,upgradeRecordLinks}=createRequire(import.meta.url)('../conversation-view.js');
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={};this.classList={toggle(){},contains(){return false;}};}
  append(...values){this.children.push(...values);}
  prepend(...values){this.children.unshift(...values);}
  replaceChildren(...values){this.children=values;}
  setAttribute(name,value){this[name]=value;}
  querySelector(){return this.children.find(row=>row.dataset?.recordContext);}
}
globalThis.document={createElement:tag=>new Element(tag)};
const pair='```\n[No reply recommended. Close ticket.]\n```\n\n```\nAlex Example requested no further contact.\n```';
const customer='https://opshub.apps.opendoor.com/customers/synthetic-customer';
const property='https://opshub.apps.opendoor.com/property/synthetic-property';
const resolved={status:'finished',ticket_id:'5123456',customer:{label:'Alex Example',url:customer},
  property:{label:'123 Example St, Testville, CA 90000',url:property},blockers:[]};
const fixture=(text=pair)=>{const container=new Element('div');renderRecordContext(container,text);return container;};
const context=container=>JSON.parse(container.querySelector().dataset.recordContext);
let count=0;
const fetchImpl=async(url,options)=>{
  count++;assert.equal(url,'/api/opshub-links');
  assert.deepEqual(JSON.parse(options.body),{address:'',ticket_id:'5123456'});
  return {ok:true,json:async()=>resolved};
};
const container=fixture();
await upgradeRecordLinks(container,{ticket_id:'5123456',context_version:'v1',fetchImpl});
assert.equal(context(container).records.filter(row=>row.url).length,2,'Customer-only drafts acquire both independently verified links');
assert.equal(context(container).facts['current stage'],undefined,'Links and indexed engagements never invent stage evidence');
await upgradeRecordLinks(fixture(),{ticket_id:'5123456',context_version:'v1',fetchImpl});
assert.equal(count,1,'Same-ticket/version re-render shares a bounded cache');
await upgradeRecordLinks(fixture(),{ticket_id:'5123456',context_version:'v2',fetchImpl});
assert.equal(count,2,'A changed request version cannot reuse an old lookup');
const existing=fixture(pair+'\nOpsHub property: [123 Example St]('+property+')');
await upgradeRecordLinks(existing,{ticket_id:'5123456',fetchImpl:async()=>({ok:true,json:async()=>resolved})});
assert.equal(context(existing).records.filter(row=>row.url).length,2,'An existing property link cannot prevent missing customer resolution');
let finish;
const stale=fixture();
const request=upgradeRecordLinks(stale,{ticket_id:'5123456',context_version:'slow',
  fetchImpl:()=>new Promise(resolve=>{finish=resolve;})});
await Promise.resolve();
stale.replaceChildren();renderRecordContext(stale,pair.replace('Alex Example','Different Person'));
finish({ok:true,json:async()=>resolved});
assert.equal(await request,false);
assert.deepEqual(context(stale).records,[{kind:'customer',label:'Different Person',url:''}],
  'Late responses cannot touch a replacement ticket/draft');
const wrong=fixture();
await upgradeRecordLinks(wrong,{ticket_id:'5123456',context_version:'wrong-ticket',
  fetchImpl:async()=>({ok:true,json:async()=>({...resolved,ticket_id:'5123457'})})});
assert.equal(context(wrong).records.some(row=>row.url),false,'Mismatched ticket response is rejected');
const mismatch=fixture(pair+'\nOpsHub customer: [Alex Example]('+customer+'-other)');
await upgradeRecordLinks(mismatch,{ticket_id:'5123456',fetchImpl:async()=>({ok:true,json:async()=>resolved})});
assert.equal(context(mismatch).records.length,1,'Conflicting verified identity cannot acquire another property');
const changedCaller=fixture(pair.replace('Alex Example','Different Person'));
await upgradeRecordLinks(changedCaller,{ticket_id:'5123456',fetchImpl:async()=>({ok:true,json:async()=>resolved})});
assert.equal(context(changedCaller).records.some(row=>row.url),false,'A saved name cannot silently acquire another requester’s record');
const partial=fixture();
await upgradeRecordLinks(partial,{ticket_id:'5123456',context_version:'partial',
  fetchImpl:async()=>({ok:true,json:async()=>({...resolved,property:undefined,blockers:['No exact property matched.']})})});
assert.equal(context(partial).records[0].url,customer,'A property failure keeps the verified requester');
assert.deepEqual(context(partial).facts['record lookup blockers'],['No exact property matched.']);
const failed=fixture();
await upgradeRecordLinks(failed,{ticket_id:'5123456',context_version:'failed',
  fetchImpl:async()=>({ok:false,json:async()=>({message:'The ticket requester could not be verified. Nothing was changed.'})})});
assert.match(context(failed).facts['record lookup blockers'][0],/ticket requester/,'Concrete sanitized endpoint blockers remain visible');
let reads=0,complete;
const shared=()=>{reads++;return new Promise(resolve=>{complete=resolve;});};
const first=fixture(),second=fixture();
const jobs=[first,second].map(value=>upgradeRecordLinks(value,{ticket_id:'5123456',context_version:'shared',fetchImpl:shared}));
await Promise.resolve();assert.equal(reads,1,'Concurrent re-renders share one scoped read');
complete({ok:true,json:async()=>resolved});await Promise.all(jobs);
assert.equal(context(first).records.length,2);assert.equal(context(second).records.length,2);
const originalNow=Date.now;const initial=originalNow();
try{
  Date.now=()=>initial+61000;
  await upgradeRecordLinks(fixture(),{ticket_id:'5123456',context_version:'v2',fetchImpl});
  assert.equal(count,3,'An expired lookup is not a permanent identity cache');
}finally{Date.now=originalNow;}
console.log('OpsHub link enrichment: independent links, no-reply context, bounded cache, version/identity isolation and no stage inference passed.');
