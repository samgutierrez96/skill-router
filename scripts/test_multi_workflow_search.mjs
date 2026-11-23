// Isolated synthetic UI only. Never attach to the user's browser or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const now=Date.now(), calls=[], errors=[];
const make=(id,route,data={},extra={})=>({id,route,query:`Synthetic ${id}`,state:'finished',
  createdAt:now,updatedAt:now,seenAt:now,data:{route,status:'finished',...data},...extra});
const runs=[
  ...Array.from({length:9},(_,i)=>make(`nested-${i}`,'xa-notes',{
    notes_chat:{id:`session-${i}`,call_id:`nested-${i}`},post_status:'posted',
    result:'Synthetic note: duplicate profiles merged.'})),
  make('legacy','xa-notes',{notes_chat:{id:'session-legacy',call_id:'legacy'},result:'Merged an account for the caller.'}),
  make('standalone','xa-admin-account-merge',{task_workflow_id:'standalone',status:'needs_input',needs_input:true,input_question:'Which profile?',result:'Please choose the profile to keep.'}),
  make('verified','agent-verification',{task_workflow_id:'verified',workflow_checkpoint:{version:1,state:'complete',summary:'Synthetic verified outcome.'},result:'Synthetic verification outcome.'}),
  make('ticket','zendesk',{result:'Synthetic ticket response.'},{ticketId:'5123456'}),
  make('handoff','xa-quick-slack',{workflow_id:'handoff',ticket_escalation:{ticket_id:'5123456',context_version:'synthetic'},
    needs_input:true,status:'needs_input',input_question:'Which destination?',result:'Synthetic escalation needs a destination.',
    workflow:{stage:'needs_input',question:'Which destination?',posted_note:{note_id:'synthetic-note'}}}),
];
const tickets=[{ticket_id:'5123456',updated:now/1000,turns:[],inbox_summary:{subject:'Synthetic related case',status:'open'}}];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw=''; for await(const chunk of req) raw+=chunk;
    calls.push({path,payload:raw?JSON.parse(raw):{}});
    let data={status:'finished'};
    if(path==='/api/chat-history') Object.assign(data,{runs,preferences:{},ticket_history:tickets});
    else if(path==='/api/ticket-chats') data.tickets=tickets;
    else if(path==='/api/notes-chat') data.notes_chat={ready:true,id:'fixture-session'};
    else if(path==='/api/runtime') data.zendesk_project_native=true;
    else if(path==='/api/zendesk-status') data.tickets=[{ticket_id:'5123456',available:true,status:'open',label:'Open',ownership:'yours'}];
    res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!/^[\w-]+\.(html|css|js)$/.test(file)) {res.writeHead(404);res.end();return;}
  try {
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
    res.end(await readFile(new URL('../'+file,import.meta.url)));
  } catch {res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',error=>errors.push(error.message));
  const base=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await page.goto(base+'/');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===13);
  const select=page.locator('#history-filters'), search=page.locator('#history-search');
  const row=key=>page.locator(`[data-conversation-key="${key}"]`);
  assert.match(await select.locator('[value="merges"]').textContent(),/Account merges · 11/);
  assert.match(await select.locator('[value="verifications"]').textContent(),/Agent verification · 1/);
  assert.equal(await select.locator('[value="other"]').count(),0);
  assert.match(await select.getAttribute('title'),/not completed actions/);
  assert.equal(await row('workflow:standalone').locator('.workflow-tag').textContent(),'Account merge');
  assert.equal(await row('workflow:verified').locator('.workflow-tag').textContent(),'Agent verification');
  assert.match(await row('notes:nested-0').locator('[data-workflow="merges"]').textContent(),/Completed/);
  assert.doesNotMatch(await row('notes:nested-0').locator('[data-workflow="merges"]').textContent(),/Mentioned|Not confirmed/);
  assert.match(await row('notes:legacy').locator('[data-workflow="merges"]').textContent(),/Mentioned · Not confirmed/);
  assert.equal(await row('notes:legacy').locator('[data-workflow="merges"]').getAttribute('data-confirmed'),'false');
  await page.locator('#query').fill('Unsent synthetic message');
  await select.selectOption('merges');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===11);
  await search.fill('nested');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===9);
  assert.match(await select.locator('[value="merges"]').textContent(),/· 9/,'Filter counts match the active search, with no four-result cap');
  assert.match(await select.locator('[value="all"]').textContent(),/· 9/);
  await search.fill('account merge');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===11);
  assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic message','Filtering never clears drafts');
  await select.selectOption('all'); await search.fill('destination');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===1);
  const related=row('ticket:5123456').locator('.conversation-related');
  assert.equal(await related.getAttribute('open'),'','Related search hits expose the originating workflow');
  assert.match(await related.textContent(),/Escalation: Needs attention/);
  assert.match(await related.textContent(),/OpsHub note: Posted/,'Posting the note never completes the blocked escalation');
  for(const theme of ['light','dark']) {
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.evaluate(()=>document.documentElement.style.setProperty('--sidebar-width','220px'));
    assert.equal(await page.locator('#request-list').evaluate(node=>node.scrollWidth>node.clientWidth),false,`${theme}: minimum-width related workflows fit`);
  }
  // Navigation invokes the existing read/open path only, not a continuation.
  await related.locator('[data-related-key="workflow:handoff"]').click();
  await page.waitForFunction(()=>[...requestRuns().values()].some(run=>run.id==='handoff'&&isCurrentRun(run)));
  assert.equal(await page.evaluate(()=>activeWorkflow),'handoff');
  await row('ticket:5123456').locator('.conversation-open').click();
  assert.equal(await page.evaluate(()=>activeWorkflow),'handoff','Opening a related search hit selects its exact originating request');
  assert.equal(await page.locator('#workspace-title').textContent(),'Ticket #5123456');
  await select.selectOption('all'); await search.fill('');
  // Receipt changes repaint the additional workflow without changing the title
  // or top-level status/request ID, and do not clear another draft.
  await page.evaluate(()=>{
    const run=requestRuns().get('legacy'); run.data.post_status='posted';
    renderRequestActivity();
  });
  assert.match(await row('notes:legacy').locator('[data-workflow="merges"]').textContent(),/Completed/);
  assert.equal(await row('notes:legacy').locator('[data-workflow="merges"]').getAttribute('data-confirmed'),'true');
  assert.equal(calls.some(({path})=>/\/api\/(?:run|workflow|task-workflow|zendesk-submit|zendesk-notes)$/.test(path)),false,'Search and related navigation never execute a workflow');
  assert.deepEqual(errors,[]);
  if(process.env.MULTI_WORKFLOW_SCREENSHOT) await page.locator('#workspace-sidebar').screenshot({path:process.env.MULTI_WORKFLOW_SCREENSHOT});
  console.log('PASS: actual-page workflow filters/counts, >4 nested merges, legacy evidence labels, related navigation, blocked escalation plus posted note, receipt repaint, draft preservation and narrow light/dark layout.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
