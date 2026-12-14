// Isolated headless fixture with accelerated read-only polling; no live services.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
let row,calls=[],finish=false,authError=false,hold=null,malformed=false;
const server=createServer(async(req,res)=>{
  if(req.method==='GET'){
    if(req.url==='/'){
      res.setHeader('Content-Type','text/html');res.end(`<!doctype html><section id="card"></section><input id="unsent" value="Unrelated unsent work"><script src="/ticket-merge.js"></script><script>
        const nativeTimeout=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>nativeTimeout(fn,Math.min(ms,5),...args);
        window.current={ticket_id:'5123456',context_version:'${'a'.repeat(20)}'};window.completions=0;window.states=[];
        TicketMerge.mount(document.querySelector('#card'),{ticketId:'5123456',reviewCandidates:['5123456','5123457'],
          getContext:()=>current,onState:data=>states.push(data.state),onComplete:()=>completions++});
      </script>`);return;
    }
    if(req.url==='/ticket-merge.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../ticket-merge.js',import.meta.url)));return;}
    res.writeHead(404);res.end();return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=JSON.parse(raw);calls.push(payload);
  const reply=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(payload.action==='preview'){
    const {action,flow_version,draft,prefer_newer,...selection}=payload;
    row={status:'finished',state:'ready',approval_id:'b'.repeat(32),selection,expires_at:Date.now()/1000+600,
      follow_up:{state:'waiting_merge'},preview:{source:{id:selection.source_ticket_id,status:'open'},target:{id:selection.target_ticket_id,status:'open'},errors:[]}};
  }else if(payload.action==='submit')row={...row,state:'pending'};
  else if(payload.action==='verify'){
    if(hold)await hold;
    if(authError){reply({status:'error',error_kind:'sign_in_required',message:'Sign in to the synthetic connector to verify this result.'},400);return;}
    if(finish)row={...row,state:'completed',follow_up:{state:'decision'},result:{source_ticket_id:row.selection.source_ticket_id,
      target_ticket_id:row.selection.target_ticket_id,source_status:'closed',target_status:'open',private_reciprocal_notes_verified:!malformed}};
  }else {reply({status:'error',message:'No other actions are permitted.'},409);return;}
  reply(row);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const reset=async()=>{
    calls=[];finish=false;authError=false;malformed=false;hold=null;
    await page.goto(origin);await page.locator('[data-merge-open]').click();
    await page.locator('[data-merge-preview-button]').click();await page.locator('[data-merge-ack]').check();
  };
  await reset();await page.locator('[data-merge-confirm]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('Automatic checks paused'));
  assert.equal(calls.filter(row=>row.action==='verify').length,12,'Automatic verification has a hard read budget');
  assert.equal(calls.filter(row=>row.action==='submit').length,1);
  assert.equal(await page.locator('[data-merge-verify]').isVisible(),true,'Only unresolved outcomes retain explicit recovery');
  assert.equal(await page.locator('[data-merge-confirm]').isVisible(),false);
  assert.equal(await page.evaluate(()=>completions),0,'A pending merge is never called complete');
  finish=true;await page.locator('[data-merge-verify]').click();await page.locator('#ticket-merge-dialog').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>completions),1);assert.equal(calls.filter(row=>row.action==='submit').length,1);

  await reset();authError=true;await page.locator('[data-merge-confirm]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('Automatic checks paused'));
  assert.match(await page.locator('.ticket-merge-message').innerText(),/Sign in to the synthetic connector/);
  assert.equal(calls.filter(row=>row.action==='verify').length,1,'Authentication does not trigger repeated checks');

  // A completed check cannot close or update a newer same-ticket request.
  await reset();let release;hold=new Promise(resolve=>release=resolve);finish=true;
  await page.locator('[data-merge-confirm]').click();
  while(!calls.some(row=>row.action==='verify'))await new Promise(resolve=>setTimeout(resolve,5));
  await page.evaluate(()=>current.context_version='c'.repeat(20));
  const oldRead=page.waitForResponse(response=>response.request().method()==='POST'&&response.request().postDataJSON().action==='verify');
  hold=null;release();await oldRead;
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('selected request changed'));
  assert.equal(await page.evaluate(()=>completions),0);assert.deepEqual(await page.evaluate(()=>states),['ready','pending']);
  assert.equal(await page.locator('#ticket-merge-dialog').isVisible(),true);
  assert.equal(calls.filter(row=>row.action==='verify').length,1);

  await reset();hold=new Promise(resolve=>release=resolve);finish=true;
  await page.locator('[data-merge-confirm]').click();
  while(!calls.some(row=>row.action==='verify'))await new Promise(resolve=>setTimeout(resolve,5));
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const closedRead=page.waitForResponse(response=>response.request().method()==='POST'&&response.request().postDataJSON().action==='verify');
  hold=null;release();await closedRead;
  assert.equal(await page.locator('#ticket-merge-dialog').count(),0);assert.equal(await page.evaluate(()=>completions),0);
  assert.deepEqual(await page.evaluate(()=>states),['ready','pending'],'Closing the modal prevents late UI updates');

  await reset();finish=true;malformed=true;await page.locator('[data-merge-confirm]').click();
  await page.waitForFunction(()=>document.querySelector('.ticket-merge-message')?.textContent.includes('Automatic checks paused'));
  assert.match(await page.locator('.ticket-merge-message').innerText(),/receipt is incomplete/);
  assert.equal(await page.evaluate(()=>completions),0,'Incomplete private-note verification cannot close as successful');
  assert.equal(await page.locator('#unsent').inputValue(),'Unrelated unsent work');
  assert.equal(calls.some(row=>!['preview','submit','verify'].includes(row.action)),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: bounded automatic checks, explicit uncertain recovery, preserved access blockers, same-ticket request/version isolation, closed-dialog late results and incomplete-receipt guards.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
