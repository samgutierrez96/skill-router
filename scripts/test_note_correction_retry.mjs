// Actual page, synthetic saved failure/verification and held transport only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const call={id:'saved-session',call_id:'saved-call',ready:false,correction_only:true};
const note='```\nProperty Address: N/A\n\nReason for Call: Seller called about an offer.\n\nCustomer Concerns: Refresh guidance.\n\nSolution Offered: Explained the offer process.\n\nFollow Up Link: N/A\n```';
const at=Date.now()-10000;
const data={route:'xa-notes',status:'partial',response_kind:'maintenance',result:note,
  notes_chat:call,correction_save:{status:'blocked'},
  note_correction:{state:'unresolved',posted:false,message:'Correction/post verification is still required. No action was repeated.'}};
const rows=[
  {id:'original',query:'Synthetic caller +1 202-555-0123. Post it.',data:{...data,status:'finished',response_kind:undefined,note_correction:undefined,correction_save:undefined}},
  {id:'correction',query:'Fix the note. I scheduled the in-home walkthrough.',data:{...data,status:'contract_error'}},
  {id:'generic',query:'try again',data:{...data,status:'contract_error'}},
  {id:'verification',query:'Verify the previous outcome without making changes.',data},
].map((row,index)=>({...row,route:'xa-notes',state:index===1||index===2?'error':'finished',
  createdAt:at+index,updatedAt:at+index,origin_workflow_id:'notes:saved-call'}));
const calls=[];let release;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    if(path==='/api/run'){
      calls.push(payload);
      release=()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({
        ...data,status:'partial',result:'What date and time was confirmed?',needs_input:true,
        input_question:'What date and time was confirmed?',previous_draft_text:note,draft_edit_draft:false,
        notes_chat:{...call,needs_input:true},history_updated_at:Date.now()}));};return;
    }
    const result=path==='/api/chat-history'?{runs:rows,preferences:{},ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'unrelated-session',call_id:'unrelated-call',ready:true}}
      :path==='/api/runtime'?{integration:'codex-project-runtime-v1',zendesk_project_native:true,
        selected_chat_continuity:true,bound_notes_correction_retry:true}
      :{tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...result}));return;
  }
  if(path!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true}),errors=[];
try{
  async function open(){
    const context=await browser.newContext({viewport:{width:1280,height:1000}});
    await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(()=>requestRuns().has('verification'));
    await page.evaluate(()=>showRequest('verification'));
    return {context,page};
  }
  for(const command of [null,'proceed']){
    const {context,page}=await open(),before=calls.length;
    const retry=page.getByRole('button',{name:'Retry correction',exact:true});
    assert.equal(await retry.isVisible(),true,'The latest finished verification response must expose correction recovery');
    assert.match(await page.locator('#recovery-message').innerText(),/saved correction for this caller/);
    assert.equal(calls.length,before,'Opening the blocked view never executes work');
    await page.locator('#query').fill(command || 'Preserve unrelated unsent text.');
    if(command)await page.locator('#query').press('Enter');
    else{
      const handle=await retry.elementHandle();await retry.click();
      await handle.evaluate(button=>button.click());
    }
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1,'Button double-click and natural continuation submit once');
    const payload=calls.at(-1);
    assert.equal(payload.query,'retry');
    assert.equal(payload.workflow_route,'xa-notes');
    assert.deepEqual(payload.notes_correction_retry,{request_id:'verification',updated_at:rows.at(-1).updatedAt});
    assert.deepEqual(payload.notes_chat_context,{id:call.id,call_id:call.call_id,action:'follow_up'});
    assert.deepEqual(payload.chat_binding,{request_id:'verification',original_workflow_id:'notes:saved-call'});
    for(const field of ['ticket_id','workflow_id','workflow_action','task_workflow_id','new_chat','correction_example'])
      assert.equal(payload[field],undefined,`${field} cannot be inherited from another workflow`);
    assert.equal(await page.locator('#query').inputValue(),command?'':'Preserve unrelated unsent text.');
    assert.equal(await page.evaluate(()=>notesChat.call_id),'unrelated-call','Starting recovery cannot overwrite the unrelated prepared lane');
    release();await page.waitForFunction(()=>!runInFlight);
    assert.equal(await page.locator('#workflow-question').textContent(),'What date and time was confirmed?');
    assert.equal(await page.evaluate(()=>selectedNotesCall().call_id),'saved-call','The explicit recovery stays selected on its original call');
    await context.close();
  }
  const {context,page}=await open(),before=calls.length;
  const retry=page.getByRole('button',{name:'Retry correction',exact:true});
  await page.evaluate(()=>requestRuns().get('verification').updatedAt++);
  await retry.click();assert.equal(calls.length,before,'A stale rendered version cannot start a correction');
  await page.evaluate(()=>showRequest('verification'));
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await retry.isVisible(),true);
    assert.equal(await retry.evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(0, 64, 230)');
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await retry.isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const screenshot=await artifactPath('note-correction-retry.png');await page.screenshot({path:screenshot});
  await page.evaluate(()=>{requestRuns().get('verification').data={...requestRuns().get('verification').data,
    note_correction:{state:'unconfirmed',posted:false}};showRequest('verification');});
  assert.equal(await retry.count(),0,'Uncertain submission cannot offer a redraft retry');
  assert.equal(calls.length,before);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS: visible saved correction retry after verification, button/proceed exact binding, duplicate/stale/uncertain guards, unchanged composer/caller, themes/mobile; synthetic only.');
  console.log('Synthetic preview: '+screenshot);
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
