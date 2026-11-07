// Exercise actual deterministic posting code with synthetic MCP responses only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const source=fs.readFileSync(new URL('../agent-worker.mjs',import.meta.url),'utf8');
const code=source.slice(source.indexOf('async function runOpshubPost('),source.indexOf('const rl = readline.createInterface'));
const note='```\nProperty Address: N/A\n\nReason for Call: Caller asked.\n\nCustomer Concerns: Synthetic request.\n\nSolution Offered: Directed to new.example.invalid.\n\nFollow Up Link: N/A\n```';
const body=note.replace(/^```\n|\n```$/g,'');
const hash=crypto.createHash('sha256').update(body).digest('hex');
const target='https://opshub.apps.opendoor.com/customers/synthetic-customer';
async function run({customer=target,sha=hash,response={notes:{createNote:{note:{id:'synthetic-note'}}}},fullAddress=null,text=note,already=false,repost=false}={}) {
  const calls=[];
  const client={callTool:async(name,args)=>{calls.push({name,args});return name==='whoami'?{token:'synthetic-operator'}:name==='call_operation'?response:{};}};
  const context=vm.createContext({crypto,opshubClient:client,loadConfiguredMcp:()=>({opshub:{}}),
    extractPostIdentifiers:()=>({phone:'2025550112'}),customerCandidates:()=>[{uuid:'synthetic-customer',phone_numbers:'2025550112'}],
    normalizePhone:value=>value,firstValue:(data,keys)=>keys.includes('token')?'synthetic-operator':keys.includes('fullAddress')?fullAddress:null,
    wasPostedAlready:()=>already,rememberPostedNote:()=>{},McpStdioClient:class {}});
  vm.runInContext(code,context);
  const result=await context.runOpshubPost('Synthetic caller. Post it.',text,{corrected_note:true,customer_url:customer,body_sha256:sha,explicit_repost:repost});
  return {result,calls};
}
for(const options of [{customer:target+'-other'},{sha:'superseded-body'},
    {text:note+'\n\n'+note},{text:note.replace('Caller asked.','A different body.')}]) {
  const {result,calls}=await run(options);
  assert.equal(result.status,'error');
  assert.equal(result.post_attempted,false);
  assert.equal(calls.filter(call=>call.name==='call_operation').length,0,'Mismatched target or draft must stop before mutation');
}
const success=await run();
assert.equal(success.calls.filter(call=>call.name==='call_operation').length,1);
assert.equal(success.calls.find(call=>call.name==='call_operation').args.variables.body,body);
assert.equal(success.result.note_receipts[0].body_sha256,hash);
assert.equal(success.result.note_receipts[0].customer_url,target);
for (const text of [body,note+'\n\n> Internal draft-routing comment, not note content.',
                    'Internal introduction.\n\n'+note+'\n\nSaved locally.']) {
  const result=await run({text,fullAddress:'123 Example Lane'});
  assert.equal(result.result.status,'finished');
  assert.equal(result.calls.filter(call=>call.name==='call_operation').length,1);
  assert.equal(result.calls.find(call=>call.name==='call_operation').args.variables.body,body,
    'Only the exact approved five-field body is posted; profile context cannot rewrite it');
  assert.equal(result.result.note_receipts[0].body_sha256,hash);
}
const unknown=await run({response:{claimed:'Posted'}});
assert.equal(unknown.result.status,'partial');
assert.equal(unknown.result.note_receipts,undefined,'Prose without a returned note ID never proves posting');
console.log('PASS: exact corrected body/target checked before mutation; one synthetic post; only an actual returned note ID confirms it.');

const duplicate=await run({already:true});
assert.equal(duplicate.calls.filter(call=>call.name==='call_operation').length,0);
const repeat=await run({already:true,repost:true});
assert.equal(repeat.calls.filter(call=>call.name==='call_operation').length,1,'An explicitly authorized repost bypasses only the confirmed duplicate skip');
assert.equal(repeat.result.note_receipts[0].body_sha256,hash);
