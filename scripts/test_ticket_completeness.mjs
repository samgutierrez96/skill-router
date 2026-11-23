// Synthetic browser regression: one review, visible answer, editable pair, no live writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ticket='5123456';
const question='Did they need assistance with anything? Am I missing something here? Did you catch everything?';
const old='```\nOriginal fixture reply.\n```\n\n```\nOriginal fixture note.\n```';
const fresh='```\nCorrected fixture reply about the unresolved offer inquiry.\n```\n\n```\nOffer inquiry remains unresolved; property type unconfirmed.\n```\n\nThe earlier reply missed the underlying inquiry.';
const chat={ticket_id:ticket,has_session:true,instruction_mode:'project-native-v1',updated:1,
  turns:[{role:'user',text:'Draft the fixture reply.',at:1},
    {role:'assistant',status:'finished',text:old,at:2}]};
const calls=[];
let fail=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
    if(path==='/api/ticket-chats')Object.assign(data,{tickets:[chat],ticket_chat:payload.ticket_id?chat:undefined});
    if(path==='/api/run') {
      data={status:fail?'contract_error':'finished',route:'zendesk',ticket_id:ticket,
        draft_edit:true,draft_edit_draft:!fail,result:fail?'The review found a missing request but returned no draft pair.':fresh,
        ...(fail?{message:'Both required draft boxes were missing.'}:{})};
      chat.updated++;
      chat.turns.push({role:'user',text:payload.query,at:chat.turns.length+1,request_id:payload.request_id},
        {role:'assistant',text:data.result,status:data.status,draft_edit:true,draft_edit_draft:!fail,
          at:chat.turns.length+2,request_id:payload.request_id});
      data.ticket_chat=chat;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const filename=path==='/'?'index.html':path.slice(1);
  if(!['index.html','conversation-view.js','thread-rail.js','history-view.js','sidebar.js','sidebar.css','ticket-review.css'].includes(filename)) {
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+filename,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async number=>{await openTicket(number);},ticket);
  await page.locator('#query').fill(question);
  await page.locator('#submit').click();
  await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('Customer reply and internal note updated · Saved locally · Not posted'));
  assert.equal(calls.filter(x=>x.path==='/api/run').length,1);
  assert.equal(calls.find(x=>x.path==='/api/run').payload.query,question);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.match(await page.locator('#output .copy-card pre').first().textContent(),/unresolved offer inquiry/);
  assert.match(await page.locator('#output .copy-card pre').nth(1).textContent(),/property type unconfirmed/);
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('#output .operator-context').count(),0,'A completed ticket draft has no redundant Operator context');
  await page.locator('#output .copy-card').first().locator('summary').click();
  await page.locator('#output .copy-card').first().getByRole('button',{name:'Edit',exact:true}).click();
  await page.locator('#output .copy-card textarea').first().fill('Operator-edited fixture reply.');
  assert.equal(await page.locator('#output .copy-card textarea').first().inputValue(),'Operator-edited fixture reply.');
  // A later incomplete model response is visible without replacing the usable pair.
  fail=true;
  await page.locator('#query').fill('Did you catch everything?');
  await page.locator('#submit').click();
  await page.waitForFunction(()=>document.querySelector('[data-incomplete-answer]'));
  assert.equal(await page.locator('[data-incomplete-answer] pre').isVisible(),true);
  assert.match(await page.locator('[data-incomplete-answer]').textContent(),/missing request/);
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.match(await page.locator('#output').textContent(),/Previous|previous saved draft|could not finish/);
  assert.equal(await page.locator('.copy-card-header h2[data-previous-draft]').count(),2);
  assert.equal(calls.filter(x=>x.path==='/api/run').length,2,'Failed format never auto-retries');
  const beforeReload=calls.filter(x=>x.path==='/api/run').length;
  await page.reload();await page.evaluate(async number=>{await openTicket(number);},ticket);
  assert.equal(await page.locator('#ticket-history').evaluate(node=>node.open),false);
  assert.equal(await page.locator('[data-incomplete-answer] pre').isVisible(),true,'Reload keeps the failed answer visible');
  assert.equal(await page.locator('#output .copy-card').count(),2);
  assert.equal(await page.locator('.copy-card-header h2[data-previous-draft]').count(),2,
    'Restoring a failed saved revision still labels the preserved drafts as not revised');
  assert.equal(calls.filter(x=>x.path==='/api/run').length,beforeReload,'Reading saved work never replays it');
  // Recover an older format error with a draft-only revision, not a previous-action replay.
  fail=false;
  await page.evaluate(number=>{
    submittedText.textContent='Did you catch everything?';
    displayRunResult({route:'zendesk',ticket_id:number,status:'contract_error',
      message:'Incomplete legacy response.',result:'The underlying inquiry was missed.'},0);
  },ticket);
  await page.getByRole('button',{name:'Revise reply & internal note',exact:true}).click();
  await page.waitForFunction(()=>!runInFlight&&document.querySelector('[data-ticket-draft-saved]'));
  const recovery=calls.filter(x=>x.path==='/api/run').at(-1).payload;
  assert.match(recovery.query,/Draft only: do not send, post, update records/);
  assert.match(recovery.query,/Did you catch everything/);
  assert.equal(recovery.ticket_id,ticket);
  assert.equal(recovery.workflow_action,undefined);
  assert.equal(recovery.ticket_correction,undefined);
  assert.equal(calls.filter(x=>x.path==='/api/run').length,3);
  assert.equal(calls.some(x=>/submit|apply-correction|zendesk-notes/.test(x.path)),false,'No send/post/source mutation endpoints');
  assert.deepEqual(errors,[]);
  console.log('PASS: completeness review returns visible editable drafts in one request; failure/reload preserve the pair and answer; recovery is draft-only.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
