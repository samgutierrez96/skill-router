// Queue behavior only: no models, connectors or customer systems.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const AutomaticCorrections=createRequire(import.meta.url)('../automatic-corrections.js');
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const until=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');};
let calls=[],states=[],held=null,classification='update',fail=false;
const queue=new AutomaticCorrections({request:async(endpoint,payload)=>{
  calls.push({endpoint,payload});
  if(endpoint==='preview-correction'){
    const value={classification,summary:'Synthetic review',proposal_id:'fixture',
      edits:classification==='update'?[{path:'/synthetic/owner'}]:[],
      save_status:classification==='execution_issue'?'already_covered':'not_saved',
      evidence_verified:classification==='execution_issue',evidence:[{path:'/synthetic/owner',text:'Existing rule.'}]};
    if(held){const gate=held;held=null;await gate.promise;}
    if(fail)throw Error('Synthetic disconnect');return value;
  }
  return {status:'saved',source_verified:true,paths:['/synthetic/owner']};
}});
const binding=queue.bind({route:'zendesk',before:'before',onState:receipt=>states.push(receipt)});
queue.submit(binding,'before');assert.equal(calls.length,0,'Unchanged Done is a no-op');
queue.submit(binding,'after');await until(()=>!queue.running);
assert.equal(calls.length,2);assert.equal(states.at(-1).status,'saved');
assert.equal(JSON.parse(calls[0].payload.example).at(-1).before_draft,'before');
queue.submit(binding,'after');assert.equal(calls.length,2,'Same completed edit is deduplicated');
classification='case_only';queue.submit(binding,'case edit');await until(()=>!queue.running);
assert.equal(calls.at(-1).endpoint,'preview-correction');assert.equal(states.at(-1).status,'case_only');
const count=calls.length;queue.submit(binding,'explicit case edit',{caseOnly:true});await until(()=>!queue.running);
assert.equal(calls.length,count,'Explicit case-only skips source review');
classification='execution_issue';queue.submit(binding,'covered edit');await until(()=>!queue.running);
assert.equal(states.at(-1).status,'already_covered');assert.equal(calls.at(-1).endpoint,'preview-correction');
classification='update';held=deferred();const gate=held;
queue.submit(binding,'superseded');await until(()=>held===null);
queue.submit(binding,'latest');gate.resolve();await until(()=>!queue.running);
assert.equal(calls.filter(c=>c.endpoint==='apply-correction').length,2,'Superseded preview never writes');
assert.equal(JSON.parse(calls.at(-2).payload.example).at(-1).selected_ticket_draft,'latest');
assert.equal(binding.baseline,'latest');
held=deferred();const stop=held;
queue.submit(binding,'stopped');await until(()=>held===null);queue.cancel(binding);stop.resolve();await until(()=>!queue.running);
assert.equal(states.at(-1).status,'cancelled');assert.equal(calls.at(-1).endpoint,'preview-correction');
fail=true;queue.submit(binding,'unconfirmed');await until(()=>!queue.running);
assert.equal(states.at(-1).status,'unverified');assert.equal(binding.latest,'unconfirmed');
console.log('PASS: automatic review/save, no-op, case-only, existing coverage, edit coalescing, cancellation and disconnect safety.');
