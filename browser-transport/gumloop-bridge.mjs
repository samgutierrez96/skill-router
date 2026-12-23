// Private stdin/stdout bridge, launched only by the explicit pilot adapter.
// stdout is protocol, not a log. No credentials, profiles, URLs or account IDs
// are embedded in public source. No Codex model turn or new MCP connection.
import readline from 'node:readline';
import {pathToFileURL} from 'node:url';
import {RouterGumloopPilot} from './gumloop-pilot.mjs';

let sequence=0,pilot=null,queue=Promise.resolve();
const pending=new Map();
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const call=(tool,args)=>new Promise((resolve,reject)=>{
  const id=++sequence;pending.set(id,{resolve,reject});send({type:'mcp',id,tool,arguments:args});
});
async function command(value) {
  try {
    let result;
    if(value.action==='configure') {
      if(pilot)throw Error('Pilot is already configured');
      const shared=await import(pathToFileURL(value.modulePath).href);
      pilot=new RouterGumloopPilot({shared,call,deployment:value.deployment,sourceRevision:value.sourceRevision});
      result={configured:true,production_default_changed:false};
    } else {
      if(!pilot)throw Error('Pilot configuration required');
      if(value.action==='prepare')result=pilot.prepare(value.input);
      else if(value.action==='lookup')result=pilot.lookup(value.input,value.options || {});
      else if(value.action==='read')result=await pilot.read(value.input,value.options || {});
      else if(value.action==='wait')result=await pilot.wait(value.sessionId,value.options || {});
      else throw Error('Unsupported isolated pilot action');
    }
    send({type:'result',id:value.id,result});
  } catch(error) {send({type:'error',id:value.id,message:error.message});}
}
readline.createInterface({input:process.stdin,terminal:false}).on('line',line=>{
  let value;try{value=JSON.parse(line);}catch{send({type:'error',message:'Invalid private bridge message'});return;}
  if(value.type==='mcp_result') {
    const waiting=pending.get(value.id);if(!waiting)return;
    pending.delete(value.id);
    if(value.failed){
      const error=Error(value.reason || 'Configured MCP call failed; reconcile original submission');
      if(value.status_timeout===true)error.code='STATUS_TIMEOUT';
      waiting.reject(error);
    }else waiting.resolve(value.result);
  } else queue=queue.then(()=>command(value));
});
