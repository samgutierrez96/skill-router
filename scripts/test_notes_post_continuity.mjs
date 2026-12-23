// Real browser + saved-history UI, synthetic server/receipts only. No live post.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const call={id:'original-session',call_id:'original-call',ready:false,correction_only:true};
const note='```\nProperty Address: N/A\n\nReason for Call: Synthetic appointment question.\n\nCustomer Concerns: Confirmation needed.\n\nSolution Offered: Confirmed the revised appointment time.\n\nFollow Up Link: N/A\n```';
const base=Date.now()-10000;
let runs=[
  {id:'original',route:'xa-notes',state:'finished',query:'Synthetic caller, 202-555-0112.',createdAt:base,updatedAt:base,
    data:{status:'finished',route:'xa-notes',result:note,notes_chat:call}},
  {id:'corrected',route:'xa-notes',state:'finished',query:'Correct the current call note.',createdAt:base+1000,updatedAt:base+1000,
    data:{status:'finished',route:'xa-notes',result:note,notes_chat:call,response_kind:'maintenance',
      review_conversation_key:'notes:original-call',note_correction:{state:'ready',posted:false}}},
  // A failed request has no runtime response. Both identity handles are durable.
  {id:'failed',route:'xa-notes',notesCallId:call.call_id,notesChatId:call.id,state:'error',
    query:'post the corrected note please',createdAt:base+2000,updatedAt:base+2000,
    data:{status:'error',message:'Synthetic pre-action failure.'}},
];
const calls=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    let data={status:'finished',tickets:[]};
    if(path==='/api/chat-history')data={...data,runs,preferences:{},ticket_history:[]};
    if(path==='/api/notes-chat')data={...data,notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}};
    if(path==='/api/runtime')data={...data,zendesk_project_native:true};
    if(path==='/api/run'){
      calls.push(payload);
      data={status:'finished',route:'xa-notes',result:note,notes_chat:call,response_kind:'maintenance',
        review_conversation_key:'notes:original-call',post_status:'posted',
        post_receipt:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'},
        note_correction:{state:'posted',posted:true,message:'Synthetic exact note posted and verified.'}};
      if (payload.query === 'Delete the posted OpsHub note') {
        const question='Confirm this deletion within 10 minutes?\n- Confirm note deletion\n- Cancel note deletion';
        data={status:'finished',route:'xa-notes',response_kind:'note_action',notes_chat:call,
          result:'Preview only: deletion. Nothing changed.\nCurrent note:\nSynthetic saved note.\n\n'+question,
          needs_input:true,input_question:question,note_preview:{key:'synthetic'}};
      } else if (payload.query === 'Confirm note deletion') {
        data={status:'finished',route:'xa-notes',response_kind:'note_action',notes_chat:call,
          note_action:'deleted',note_deletion:{note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic'},
          result:'Deleted OpsHub note #synthetic-note and verified its removal.'};
      }
      runs.push({id:payload.request_id,route:'xa-notes',state:'finished',query:payload.query,
        createdAt:Date.now(),updatedAt:Date.now(),data});
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const files={'/':'index.html','/history-view.js':'history-view.js','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css'};
  if(!files[path]){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>requestRuns().has('failed'));
  await page.evaluate(()=>showRequest('failed'));
  assert.equal(await page.evaluate(()=>notesAction),'follow_up','Opening a saved failed/corrected note stays in Follow-up');
  assert.equal(calls.length,0,'Opening a failed saved request does not submit anything');
  assert.deepEqual(await page.evaluate(()=>({id:selectedNotesCall().id,call_id:selectedNotesCall().call_id})),
    {id:call.id,call_id:call.call_id});
  assert.equal(await page.evaluate(()=>conversationRows().length),1,'Error and draft share one sidebar row');
  await page.locator('#query').fill('post the corrected note please');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>!runInFlight && [...requestRuns().values()].some(run=>run.data?.post_status==='posted'));
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
  assert.equal(calls[0].review_context_id,'failed');
  assert.equal(calls[0].new_chat,false);
  assert.equal(calls[0].query,'post the corrected note please');
  assert.equal(await page.evaluate(()=>conversationRows().length),1);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed'));
  assert.equal(await page.evaluate(()=>conversationRows().length),1,'Reload preserves one posted conversation');
  assert.equal(calls.length,1,'Reload never repeats the post');assert.deepEqual(errors,[]);
  await page.evaluate(()=>showRequest('failed'));
  await page.locator('#query').fill('Could you edit the original OpsHub note? Seller said the assessment was complete.');
  await page.locator('#query').press('Enter');
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(calls.length,2,'A direct note edit submits once');
  assert.deepEqual(calls[1].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
  assert.equal(calls[1].new_chat,false,'Direct edit with caller facts cannot start a new caller');
  assert.equal(await page.evaluate(()=>conversationRows().length),1);
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed'));
  assert.equal(calls.length,2,'Reload after editing never replays it');
  await page.evaluate(id=>showRequest(id),calls[1].request_id);
  await page.locator('#query').fill('Delete the posted OpsHub note');
  await page.locator('#query').press('Enter');
  const confirm = page.getByRole('button',{name:'Confirm note deletion',exact:true});
  await confirm.waitFor({timeout:4000});
  assert.ok(await page.getByText(/Current note:.*Synthetic saved note/s).first().isVisible());
  assert.equal(calls.length,3);
  assert.equal(calls[2].chat_binding.request_id,calls[1].request_id);
  await confirm.click({timeout:3000});
  await page.waitForFunction(()=>!runInFlight);
  assert.equal(calls.length,4);
  assert.equal(calls[3].query,'Confirm note deletion');
  assert.equal(calls[3].chat_binding.request_id,calls[2].request_id);
  assert.deepEqual(calls[3].notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
  await page.reload();await page.waitForFunction(()=>requestRuns().has('failed'));
  assert.equal(calls.length,4,'No replay after a deletion');
  assert.deepEqual(errors,[]);
  console.log('PASS: failed saved-note identity, unrelated active caller, exact post wording, one sidebar row before/during/after submit and reload; no live actions.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
