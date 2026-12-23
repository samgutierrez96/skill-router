import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import readline from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {RouterGumloopPilot} from '../browser-transport/gumloop-pilot.mjs';

const modulePath=process.env.GUMLOOP_SHARED_MODULE;
if(!modulePath)throw Error('Set GUMLOOP_SHARED_MODULE to the canonical coordinator for isolated tests');
const shared=await import(pathToFileURL(modulePath).href);
const prompt='Synthetic read-only worker. No real accounts or network.';
const hash=createHash('sha256').update(prompt).digest('hex');
const deployment=()=>({enabled:true,agentId:'fixture-agent',agentVersion:4,modelName:'gpt-6.3-astra',promptSha256:hash,workerContract:{allowedOrigins:['https://tickets.example.test'],ticketOrigin:'https://tickets.example.test',requiredBindingFields:['ticket_id','ticket_url'],allowedKinds:['zendesk_ticket']}});
const request=()=>({kind:'zendesk_ticket',jobId:'fixture-job-42',ownerSkill:'zendesk-record-retrieval',targetBinding:{ticket_id:42},startUrl:'https://tickets.example.test/agent/tickets/42'});
const agent=()=>({agent:{id:'fixture-agent',version:4,model_name:'gpt-6.3-astra',system_prompt:prompt}});
const completed=()=>({session:{id:'fixture-session-42',state:'completed',messages:[{role:'assistant',parts:[{type:'tool_invocation',toolName:'browser',result:{result:{stdout:'BROWSER_EVIDENCE:{"ready":true,"status":"complete","ticket_id":"42","path":"/agent/tickets/42","coverage":{"complete":true}}'}}}]}]}});

test('disabled pilot, bad worker contract and unsupported website make no MCP call',async()=>{
  let calls=0;const call=async()=>{calls++;};
  assert.throws(()=>new RouterGumloopPilot({shared,call,deployment:{enabled:false},sourceRevision:'v1'}),/disabled/);
  const pilot=new RouterGumloopPilot({shared,call,deployment:deployment(),sourceRevision:'v1'});
  await assert.rejects(()=>pilot.read({...request(),startUrl:'https://outside.example.test/agent/tickets/42'}),/origin/);
  assert.equal(calls,0);
});
test('model, version and instruction mismatches stop before paid agent submission',async()=>{
  for(const changed of [{version:5},{model_name:'gpt-6.1-sol'},{system_prompt:'Changed policy'}]){
    const calls=[];const pilot=new RouterGumloopPilot({shared,deployment:deployment(),sourceRevision:'v1',call:async name=>{calls.push(name);return {agent:{...agent().agent,...changed}};}});
    await assert.rejects(()=>pilot.read(request()),/Worker version, model or instructions/);
    assert.deepEqual(calls,['get_agent']);
  }
});
test('an inbox flag cannot turn a manual-only deployment into a paid automatic worker',async()=>{
  for (const rule of ['manual only','ROUTER_INBOX_READ_ONLY_V1 No automatic runs']) {
    const config=deployment(),calls=[];
    config.workerContract.automaticInboxDrafts=true;
    config.promptSha256=createHash('sha256').update(rule).digest('hex');
    const pilot=new RouterGumloopPilot({shared,deployment:config,sourceRevision:'v1',
      call:async name=>{calls.push(name);return {agent:{...agent().agent,system_prompt:rule}};}});
    await assert.rejects(()=>pilot.read(request()),/does not permit automatic/);
    assert.deepEqual(calls,['get_agent']);
  }
});

test('exact configured worker starts once, using the shared bounded job and reader',async()=>{
  const calls=[];const pilot=new RouterGumloopPilot({shared,deployment:deployment(),sourceRevision:'v1',call:async(name,args)=>{calls.push({name,args});return name==='get_agent'?agent():name==='start_agent'?{interaction_id:'fixture-session-42'}:completed();}});
  const result=await pilot.read(request());
  assert.equal(result.native_evidence.ticket_id,'42');assert.equal(result.reused,false);
  assert.deepEqual(calls.map(row=>row.name),['get_agent','start_agent','get_session']);
  assert.deepEqual(calls[0].args,{agent_id:'fixture-agent'});
  const job=JSON.parse(calls[1].args.message);assert.equal(job.target_binding.ticket_url,request().startUrl);assert.match(job.browser_code,/page\.evaluate/);
  await assert.rejects(()=>pilot.invoke('update_agent',{}),/outside/);
});
test('eligible retained evidence skips worker metadata and browser calls without refreshing its time',async()=>{
  const now=Date.parse('2026-01-01T12:00:00Z'),calls=[];
  const pilot=new RouterGumloopPilot({shared,deployment:deployment(),sourceRevision:'owner-and-browser-v1',wallNow:()=>now,call:async name=>{calls.push(name);return name==='get_agent'?agent():name==='start_agent'?{interaction_id:'fixture-session-42'}:completed();}});
  const reuse={allowReuse:true,scopeId:'fixture-only',sourceRevision:'owner-and-browser-v1',recordRevision:'ticket-r1',evidenceKey:'latest-message',checkedAt:new Date(now-500).toISOString(),validUntil:new Date(now+30000).toISOString()};
  await pilot.read(request(),{reuse});const result=await pilot.read({...request(),jobId:'another-fixture-job'},{reuse});
  assert.equal(result.reused,true);assert.equal(result.checked_at,reuse.checkedAt);assert.equal(calls.length,3);
  await assert.rejects(()=>pilot.read(request(),{reuse:{...reuse,sourceRevision:'changed'}}),/revision changed/);
});
test('transport timeout never results in a second paid start',async()=>{
  const calls=[];const pilot=new RouterGumloopPilot({shared,deployment:deployment(),sourceRevision:'v1',call:async name=>{calls.push(name);if(name==='get_agent')return agent();throw Error('Synthetic interrupted submission');}});
  await assert.rejects(()=>pilot.read(request()),/interrupted/);
  await assert.rejects(()=>pilot.read(request()),/uncertain/);
  assert.equal(calls.filter(name=>name==='start_agent').length,1);
});
test('real JSONL bridge handles injected app-server MCP responses with no model or browser process',async()=>{
  const bridge=fileURLToPath(new URL('../browser-transport/gumloop-bridge.mjs',import.meta.url));
  const child=spawn(process.execPath,[bridge],{stdio:['pipe','pipe','ignore']});
  const pending=new Map(),calls=[];let sequence=0;
  const send=value=>child.stdin.write(JSON.stringify(value)+'\n');
  const reader=readline.createInterface({input:child.stdout});
  reader.on('line',line=>{const row=JSON.parse(line);if(row.type==='mcp'){
    calls.push(row.tool);
    if(row.tool==='get_session'&&calls.length===3){
      send({type:'mcp_result',id:row.id,failed:true,status_timeout:true});return;
    }
    send({type:'mcp_result',id:row.id,result:row.tool==='get_agent'?agent():row.tool==='start_agent'?{interaction_id:'fixture-session-42'}:completed()});
  }else{const waiting=pending.get(row.id);if(waiting){pending.delete(row.id);row.type==='error'?waiting.reject(Error(row.message)):waiting.resolve(row.result);}}});
  const command=(action,args)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});send({id,action,...args});});
  const timer=setTimeout(()=>child.kill(),5000);
  try{
    await command('configure',{modulePath:path.resolve(modulePath),deployment:deployment(),sourceRevision:'v1'});
    const prepared=await command('prepare',{input:request()});assert.equal(prepared.read_only,true);assert.equal(calls.length,0);
    const result=await command('read',{input:request(),options:{timeoutMs:3000}});assert.equal(result.native_evidence.ready,true);
    assert.equal(result.status_retries,1);
    assert.deepEqual(calls,['get_agent','start_agent','get_session','get_session']);
  }finally{clearTimeout(timer);reader.close();child.kill();}
});
