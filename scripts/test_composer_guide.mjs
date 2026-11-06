// Synthetic page only. Help examples must never submit requests or switch callers.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url);
const calls=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')data.zendesk_project_native=true;
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture-notes',call_id:'fixture-call',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    if(path==='/api/ticket-chats')data.tickets=[];
    if(path==='/api/run') {res.writeHead(500);res.end('Help must not run a workflow');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const files={'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js'};
  if(!files[path]){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:1000}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.guideCopied=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.guideCopied.push(text);}}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>notesChat.ready);
  const dialog=page.getByRole('dialog',{name:'What can I say?',exact:true});
  const opener=page.getByRole('button',{name:'What can I say?',exact:true});
  assert.equal(await dialog.isVisible(),false,'Guide is tucked away until requested');
  await page.locator('#query').fill('Unsent operator message.');
  await opener.click();
  assert.equal(await page.getByRole('tab',{name:'Corrections',exact:true}).getAttribute('aria-selected'),'true');
  assert.equal(await page.getByRole('tab').count(),6,'Shared guidance plus each of the five workflows');
  assert.equal(await page.locator('.guide-example').count(),5);
  assert.match(await page.locator('#guide-panel').innerText(),/reviewed and saved automatically/);
  assert.match(await page.locator('#guide-panel').innerText(),/verified source-save receipt/);
  assert.match(await page.locator('#guide-panel').innerText(),/Source review can fail/);
  await page.getByRole('button',{name:'Copy example: Apply guidance already saved',exact:true}).click();
  assert.match(await page.evaluate(()=>window.guideCopied.at(-1)),/Do not save instructions again/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator message.');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.locator('#query').inputValue(),'Unsent operator message.','Escape closes help without clearing the composer');
  assert.equal(await opener.evaluate(node=>node===document.activeElement),true);

  const routes={'zendesk':'Zendesk','xa-notes':'Call notes','xa-quick-slack':'Escalations',
    'xa-admin-account-merge':'Account merge','agent-verification':'Agent verification'};
  for(const [route,label] of Object.entries(routes)) {
    await page.evaluate(route=>{
      selectedXaRoute=['xa-admin-account-merge','agent-verification'].includes(route)?route:null;
      workflowMode.value=selectedXaRoute?'auto':route;
      activeTicket=route==='zendesk'?'5123456':null;
      syncXaTools();
    },route);
    await opener.click();
    assert.equal(await page.getByRole('tab',{name:label,exact:true}).getAttribute('aria-selected'),'true',`Open with ${label} examples`);
    assert.ok(await page.locator('.guide-example').count()>=3);
    await page.locator('.guide-corrections > summary').click();
    assert.match(await page.locator('.guide-corrections').innerText(),/Save reusable guidance for this workflow/);
    assert.match(await page.locator('.guide-corrections').innerText(),/Do not save instructions again/);
    const state=await page.evaluate(()=>({route:workflowMode.value,selected:selectedXaRoute,ticket:activeTicket,call:notesChat.call_id}));
    await page.getByRole('tab',{name:'Corrections',exact:true}).click();
    await page.getByRole('tab',{name:label,exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>({route:workflowMode.value,selected:selectedXaRoute,ticket:activeTicket,call:notesChat.call_id})),state);
    if(route!=='zendesk')assert.match(await page.locator('#guide-panel').innerText(),/Live action request/);
    await page.getByRole('button',{name:'Close message guide',exact:true}).click();
  }

  // Browsing a different workflow offers Copy, not a misleading cross-workflow insertion.
  await opener.click();
  await page.getByRole('tab',{name:'Zendesk',exact:true}).click();
  assert.equal(await page.locator('.guide-insert').count(),0);
  assert.match(await page.locator('#guide-panel').innerText(),/open the matching workflow/);
  const before=await page.locator('#query').inputValue();
  await page.getByRole('button',{name:'Copy example: Revise both copy boxes',exact:true}).click();
  assert.equal(await page.locator('#query').inputValue(),before);

  // Insert appends and focuses the message; it never submits or discards existing text.
  await page.getByRole('tab',{name:'Corrections',exact:true}).click();
  await page.getByRole('button',{name:'Insert example: Change this draft only',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  assert.ok((await page.locator('#query').inputValue()).startsWith(before+'\n\n'));
  assert.match(await page.locator('#query').inputValue(),/Revise the draft:/);
  assert.equal(await page.locator('#query').evaluate(node=>node===document.activeElement),true);

  // Tabs support keyboard navigation and remain usable at phone widths.
  await opener.click();
  await page.getByRole('tab',{name:'Agent verification',exact:true}).focus();
  await page.keyboard.press('Home');
  assert.equal(await page.getByRole('tab',{name:'Corrections',exact:true}).getAttribute('aria-selected'),'true');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab',{name:'Zendesk',exact:true}).getAttribute('aria-selected'),'true');
  await page.getByRole('tab',{name:'Escalations',exact:true}).click();
  await page.getByRole('button',{name:'Close message guide',exact:true}).click();
  await page.evaluate(()=>{selectedXaRoute=null;workflowMode.value='xa-quick-slack';activeTicket=null;syncXaTools();});
  await opener.click();
  await mkdir(new URL('.runtime/test-artifacts/',root),{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/composer-guide-desktop.png',root)),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('tab',{name:'Corrections',exact:true}).click();
  assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth),true,'No horizontal overflow on phone');
  assert.equal(await dialog.evaluate(node=>node.getBoundingClientRect().height<=window.innerHeight),true);
  await page.screenshot({path:fileURLToPath(new URL('.runtime/test-artifacts/composer-guide-mobile.png',root)),fullPage:true});
  await page.getByRole('button',{name:'Close message guide',exact:true}).click();
  assert.equal(await page.locator('#query').evaluate(node=>node.getBoundingClientRect().bottom<=window.innerHeight),true,'Compact opener keeps the composer visible');

  // Check the real intent recognizer so examples do not accidentally disable saving.
  const prompts=await page.evaluate(()=>messageGuide.corrections.examples.map(item=>item[2]));
  const checks=JSON.parse(execFileSync('python3',['-c',
    'import json,sys; from workflow_feedback import is_source_correction,is_ticket_draft_edit,is_status_check,is_automatic_draft_correction; print(json.dumps([{"save":is_source_correction(q,has_saved_correction=True),"draft":is_ticket_draft_edit(q),"status":is_status_check(q),"automatic":is_automatic_draft_correction(q)} for q in json.load(sys.stdin)]))'],
    {cwd:fileURLToPath(root),input:JSON.stringify(prompts),encoding:'utf8'}));
  assert.equal(checks[0].draft,true);assert.equal(checks[0].save,false);
  assert.equal(checks[0].automatic,true);
  assert.equal(checks[1].draft,true);assert.equal(checks[1].save,false);assert.equal(checks[1].automatic,false);
  assert.equal(checks[2].save,true);assert.equal(checks[2].draft,false);
  assert.equal(checks[3].draft,true);assert.equal(checks[3].save,false);
  assert.equal(checks[4].status,true);assert.equal(checks[4].save,false);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0);
  assert.equal(calls.filter(call=>call.path.includes('correction')).length,0);
  assert.equal(calls.filter(call=>call.path==='/api/notes-chat'&&call.payload.action!=='status').length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: Compact message guide covers all five workflows plus shared corrections, follows context without switching it, copies/appends without submission or message loss, routes intent examples correctly, and supports keyboard/mobile layouts.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
