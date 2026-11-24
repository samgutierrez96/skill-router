// Full page with synthetic callers only; never attaches to working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import History from '../history-view.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const call={id:'shared-session',call_id:'older-call',ready:false,correction_only:true};
const receipt={note_id:'synthetic-note',customer_url:'https://opshub.apps.opendoor.com/customers/synthetic-caller',body_sha256:'a'.repeat(64)};
const note='```\nProperty Address: 123 Example Ln, Test City, NC 00000\n\nReason for Call: Synthetic appointment status.\n\nCustomer Concerns: Confirmation requested.\n\nSolution Offered: Confirmed the appointment.\n\nFollow Up Link: N/A\n```';
const at=Date.now()-10000;
const original={id:'original',route:'xa-notes',state:'finished',query:'+1 202-555-0142 agent called. post it',createdAt:at,updatedAt:at,
  data:{route:'xa-notes',status:'finished',result:note,notes_chat:call,task_post_requested:true,post_status:'posted',post_receipt:receipt}};
const failed={id:'failed',route:'xa-notes',state:'error',query:'Read the saved appointment status.',createdAt:at+1000,updatedAt:at+1000,
  notesChatId:call.id,notesCallId:call.call_id,data:{route:'xa-notes',status:'error',notes_chat:call,
    message:'The selected saved call does not match this notes session.'}};
const newer={...original,id:'newer',query:'+1 202-555-0143 Different caller.',createdAt:at+2000,updatedAt:at+2000,
  data:{...original.data,notes_chat:{id:call.id,call_id:'newer-call'}}};
let runs=[structuredClone(original),structuredClone(failed),structuredClone(newer)],supported=false,release;
const before=JSON.stringify(runs),row=History.build(runs).find(row=>row.key==='notes:older-call');
assert.deepEqual(History.workflowChecks(row).map(item=>item.label),['Note posted']);
assert.equal(History.needsAttention(row),true,'Posting cannot complete the separate failed follow-up');
assert.equal(History.priorNotePost({...failed,data:{...failed.data,notes_chat:{...call,call_id:'foreign'}}},runs),null);
assert.equal(History.priorNotePost({...failed,data:{...failed.data,notes_chat:{...call,id:'foreign'}}},runs),null);
assert.equal(History.priorNotePost({...failed,createdAt:at-1},runs),null,'Later receipts never leak into older outcomes');
assert.equal(History.priorNotePost(failed,[{...original,data:{...original.data,post_receipt:null}},failed]),null);
const corrected={...failed,data:{...failed.data,note_correction:{state:'ready'}}};
assert.equal(History.priorNotePost(corrected,[original,corrected]).earlier,true,'A prior post never confirms a correction');
assert.deepEqual(History.workflowChecks({...row,run:{...failed,data:{...failed.data,source_refresh_required:true}}})
  .map(item=>item.label),['Earlier note posted'],'A new source blocker cannot hide a previously confirmed post');
const handleOnly={...failed,data:{status:'error'}};
assert.equal(History.canCheckNoteStatus(handleOnly,[original,handleOnly]),true,'Durable row handles survive errors without response handles');
assert.equal(History.canCheckNoteStatus(failed,[{...original,data:{...original.data,post_receipt:null,post_status:null}},failed]),true,
  'Original posting intent survives a failed follow-up even without a posting receipt');
assert.equal(History.canCheckNoteStatus({...failed,data:{...failed.data,task_post_requested:false}},[original,failed]),false,
  'An explicitly draft-only follow-up never borrows the earlier posting intent');
assert.equal(JSON.stringify(runs),before,'The projection does not rewrite saved receipts');

const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    res.setHeader('Content-Type','application/json');
    if(path==='/api/note-status'){
      release=()=>{
        const saved={...failed,state:'finished',updatedAt:failed.updatedAt+5000,data:{...failed.data,status:'partial',result:note,
          post_status:'posted',post_receipt:receipt,verified_request_id:failed.id,
          notes_chat:{...call,attention:true},message:'OpsHub note verified. The separate follow-up could not finish.',
          note_status:{version:1,state:'confirmed',expected_updated_at:failed.updatedAt,source_request_id:original.id,original_result:''}}};
        runs=runs.map(run=>run.id===failed.id?saved:run);
        res.end(JSON.stringify({status:'finished',state:'confirmed',read_only:true,request_id:failed.id,
          expected_updated_at:failed.updatedAt,run:saved,message:'Original note verified. Nothing posted again.'}));
      };return;
    }
    if(path==='/api/run')throw Error('Displaying or verifying a posted note must never submit a model/action request');
    res.end(JSON.stringify({status:'finished',...(path==='/api/runtime'?{integration:'codex-project-runtime-v1',
      zendesk_project_native:true,bound_workflow_resume:true,xa_automatic_note_status:supported}
      :path==='/api/chat-history'?{runs,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:call.id,call_id:'newer-call',ready:true}}:{tickets:[]})}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(file!=='index.html'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:950}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const open=async()=>{
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>requestRuns().has('failed')&&requestRuns.noteStatusAvailable!==undefined);
    await page.evaluate(()=>showRequest('failed'));
  };
  await open();
  assert.match(await page.locator('#notes-badge').textContent(),/✓ Note posted · Follow-up needs attention/);
  assert.match(await page.locator('[data-conversation-key="notes:older-call"] .workflow-confirmation').textContent(),/Note posted/);
  assert.match(await page.locator('#output').textContent(),/Synthetic appointment status/);
  assert.match(await page.locator('#output').textContent(),/Note posted · Follow-up could not finish/);
  assert.equal(await page.getByRole('link',{name:'Open in OpsHub',exact:true}).getAttribute('href'),receipt.customer_url);
  assert.equal(await page.locator('#output').evaluate(el=>el.classList.contains('error')),false);
  assert.equal(calls.some(item=>item.path==='/api/run'),false);
  assert.equal(JSON.stringify(runs),before);
  await open();
  assert.match(await page.locator('#notes-badge').textContent(),/✓ Note posted/,'Receipt display survives reload');
  supported=true;await open();
  await page.waitForFunction(()=>requestRuns.noteChecks?.get('failed')?.pending);
  await page.locator('#query').fill('Unsent follow-up text');
  const count=calls.filter(item=>item.path==='/api/note-status').length;
  await page.getByRole('button',{name:'Verify outcome',exact:true}).click();
  assert.equal(calls.filter(item=>item.path==='/api/note-status').length,count,'Verification reuses the in-flight read');
  assert.equal(calls.some(item=>item.path==='/api/run'),false);
  release();await page.waitForFunction(()=>requestRuns.noteChecks.get('failed').pending===false);
  assert.equal(await page.locator('#query').inputValue(),'Unsent follow-up text');
  assert.match(await page.locator('#notes-badge').textContent(),/✓ Note posted/);
  assert.match(await page.locator('#output').textContent(),/separate follow-up could not finish/);
  assert.equal(await page.evaluate(()=>notesChat.call_id),'newer-call');
  assert.equal(await page.evaluate(()=>HistoryView.needsAttention(conversationRows().find(row=>row.key==='notes:older-call'))),true);
  assert.equal(calls.some(item=>item.path==='/api/run'),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: prior posting receipt stays visible across failed warm-call follow-up/reload; direct read-only verification, distinct correction, caller isolation and unsent input preserved.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
