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
async function run({customer=target,sha=hash,response={notes:{createNote:{note:{id:'synthetic-note'}}}},fullAddress=null,text=note,already=false,repost=false,updateReceipt=null,identifiers={phone:'2025550112'},disconnect=false}={}) {
  const calls=[];
  const client={callTool:async(name,args)=>{calls.push({name,args});if(disconnect)throw Error('PRIVATE diagnostic');return name==='whoami'?{token:'synthetic-operator'}:name==='call_operation'?response:{};}};
  const context=vm.createContext({crypto,opshubClient:client,loadConfiguredMcp:()=>({opshub:{}}),
    extractPostIdentifiers:()=>identifiers,customerCandidates:()=>[{uuid:'synthetic-customer',phone_numbers:'2025550112'}],
    normalizePhone:value=>value,firstValue:(data,keys)=>keys.includes('token')?'synthetic-operator':keys.includes('fullAddress')?fullAddress:null,
    wasPostedAlready:()=>already,rememberPostedNote:()=>{},McpStdioClient:class {}});
  vm.runInContext(code,context);
  const result=await context.runOpshubPost('Synthetic caller. Post it.',text,{corrected_note:true,customer_url:customer,body_sha256:sha,explicit_repost:repost,...(updateReceipt?{update_receipt:updateReceipt}:{})});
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

const prior={note_id:'original-note',customer_url:target,body_sha256:'a'.repeat(64)};
const updated=await run({updateReceipt:prior,response:{notes:{updateNote:{note:{id:prior.note_id}}}},already:true});
assert.equal(updated.calls.length,1,'Retained verified ownership needs only one update call, no repeated lookups');
assert.equal(updated.calls[0].args.operation_name,'UpdateCustomerNote');
assert.deepEqual(JSON.parse(JSON.stringify(updated.calls[0].args.variables)),{id:'original-note',contextType:'CONTACT',body});
assert.equal(updated.result.note_action,'updated');
assert.equal(updated.result.note_receipts[0].note_id,prior.note_id);
const retained=await run({updateReceipt:prior,identifiers:{},response:{notes:{updateNote:{note:{id:prior.note_id}}}}});
assert.equal(retained.result.note_action,'updated','A verified retained note does not require retyping caller identifiers');
assert.equal(retained.calls.length,1);
for(const response of [{_error:'not found'},{notes:{updateNote:{note:{id:'wrong-note'}}}},
    {notes:{updateNote:{note:{id:prior.note_id}}},errors:[{message:'denied'}]},
    {_dry_run:true,notes:{updateNote:{note:{id:prior.note_id}}}}, {claimed:'updated'}]) {
  const failed=await run({updateReceipt:prior,response});
  assert.equal(failed.result.status,'partial');
  assert.equal(failed.result.note_receipts,undefined);
  assert.equal(failed.calls.length,1,'An uncertain update never creates, deletes or retries');
}
for(const updateReceipt of [{...prior,customer_url:target+'-other'}, {...prior,note_id:'../bad'},
    {...prior,body_sha256:'not-a-hash'}]) {
  const rejected=await run({updateReceipt});
  assert.equal(rejected.result.post_attempted,false);
  assert.equal(rejected.calls.length,0);
}
const conflicted=await run({updateReceipt:prior,repost:true});
assert.equal(conflicted.result.post_attempted,false);
assert.equal(conflicted.calls.length,0);
for (const [response,code] of [
  [{_dry_run:true},'preview_only'],
  [{dry_run:true},'preview_only'],
  [{dry_run:true,gate:'UNREVIEWED_SOURCE_MUTATION',would_have_called:'UpdateCustomerNote',
    notes:{updateNote:{note:{id:prior.note_id}}}},'operation_review_required'],
  [{_error:'OPERATION_NOT_YET_CAPTURED PRIVATE diagnostic'},'operation_unavailable'],
  [{errors:[{message:'Forbidden PRIVATE diagnostic'}]},'access_denied'],
  [{_error:'PRIVATE diagnostic'},'connector_rejected'],
  [{isError:true,notes:{updateNote:{note:{id:prior.note_id}}}},'connector_rejected'],
  [{notes:{updateNote:{note:{id:'other-note'}}}},'receipt_mismatch'],
  [{claimed:'updated'},'missing_receipt'],
]) {
  const failed=await run({updateReceipt:prior,response});
  assert.equal(failed.result.note_update_failure.code,code);
  assert.equal(failed.result.post_attempted,!['preview_only','operation_review_required'].includes(code));
  assert.equal(failed.result.preflight_error,code==='operation_review_required'?'operation_review_required':code==='preview_only'?'update_preview':undefined);
  assert.equal(failed.calls.length,1);
  assert.equal(failed.result.note_receipts,undefined);
  assert.doesNotMatch(JSON.stringify(failed.result),/PRIVATE diagnostic/);
}
const interrupted=await run({updateReceipt:prior,disconnect:true});
assert.equal(interrupted.result.note_update_failure.code,'connection_error');
assert.equal(interrupted.result.post_attempted,true);
assert.equal(interrupted.calls.length,1);
assert.doesNotMatch(JSON.stringify(interrupted.result),/PRIVATE diagnostic/);
console.log('PASS: same-call in-place update uses one MCP call; wrong IDs, targets and uncertain outcomes cannot create/delete/retry.');
