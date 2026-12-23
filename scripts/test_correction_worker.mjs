// Startup policy only: no SDK, connectors, provider or filesystem writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../agent-worker.mjs',import.meta.url),'utf8');
const runner=fs.readFileSync(new URL('../agent-runner.mjs',import.meta.url),'utf8');
assert.equal(source.match(/model: \{ id: workerModel \}/g)?.length,2);
assert.match(runner,/model: \{ id: workerModel \}/);
const priorModel=process.env.SKILL_ROUTER_MODEL;
try {
  delete process.env.SKILL_ROUTER_MODEL;
  assert.equal((await import('../worker-model.mjs?default')).workerModel,'gpt-6.3-astra');
  process.env.SKILL_ROUTER_MODEL='synthetic-override';
  assert.equal((await import('../worker-model.mjs?override')).workerModel,'synthetic-override');
} finally {
  if(priorModel===undefined) delete process.env.SKILL_ROUTER_MODEL;
  else process.env.SKILL_ROUTER_MODEL=priorModel;
}
const startup=source.slice(source.indexOf('const prewarmEnabled ='),source.indexOf('const rl ='));
// Run the actual stdin loop without importing the SDK or starting an agent.
const replies=[];
const input=(await import('node:stream')).Readable.from(['\r\n{"mode":"opshub-post"}\r\n']);
const loop=source.slice(source.indexOf('const rl ='));
await vm.runInNewContext('(async()=>{'+loop+'\n})()',{
  agents:new Map(),
  readline:await import('node:readline'),process:{stdin:input,stdout:{write:s=>replies.push(JSON.parse(s))}}
});
assert.equal(replies.length,1);
assert.equal(replies[0].post_attempted,false);
assert.equal(replies[0].status,'error');
for(const [setting,expected] of [['0',0],['1',4],[undefined,4]]) {
  const calls=[],writes=[];
  const context=vm.createContext({process:{env:{SKILL_ROUTER_WORKER_PREWARM:setting,SKILL_ROUTER_OPSHUB_READY_FILE:'/synthetic/ready'}},
    getAgent:async profile=>{calls.push(profile);return {fixture:true};},fs:{writeFileSync:(...args)=>writes.push(args)}});
  vm.runInContext(startup,context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,expected);
  assert.equal(writes.length,expected?1:0,'Correction-only startup must not announce a warmed operational agent');
}
const writes=[];
vm.runInContext(startup,vm.createContext({process:{env:{SKILL_ROUTER_WORKER_PREWARM:'1',SKILL_ROUTER_OPSHUB_READY_FILE:'/synthetic/ready'}},
  getAgent:async()=>{throw Error('Synthetic authentication failure');},fs:{writeFileSync:(...args)=>writes.push(args)}}));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(writes.length,0,'A failed prewarm must not produce a ready receipt');
console.log('PASS: correction-only workers initialize no unrelated agents or connectors; legacy prewarming stays opt-in/default-compatible and failed warm-up never claims readiness.');
