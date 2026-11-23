// Isolated synthetic UI: no live browser, model, connectors or customer data.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const at=Date.now();
const make=(id,workflowId,query,time,data={})=>({id,workflowId,query,route:'xa-quick-slack',
  state:'finished',createdAt:time,updatedAt:time,seenAt:time,
  data:{route:'xa-quick-slack',status:'partial',workflow_id:workflowId,
    result:'Please confirm the synthetic match.',needs_input:true,workflow:{stage:'needs_input',question:'Please confirm the synthetic match.'},...data}});
const runs=[make('old','old','Old synthetic attempt',at-2000),
  make('done','done','Resolved synthetic issue',at-1000,{status:'finished',needs_input:false,result:'Synthetic task completed.',workflow:{stage:'complete',posted_note:{note_id:'synthetic-note'}}}),
  {...make('busy','busy','Working synthetic call',at),state:'running',data:null}];
const original=JSON.stringify(runs);
let preferences={};const calls=[];
const files=new Set(['index.html','sidebar.js','sidebar.css','history-view.js','theme.js','theme.css','conversation-view.js','thread-rail.js',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const part of req)raw+=part;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    if(path==='/api/chat-history'&&payload.action==='update_display'){
      preferences[payload.key]||={};
      if(payload.handled)preferences[payload.key].handled={requests:Object.fromEntries(runs.filter(r=>'workflow:'+r.workflowId===payload.key).map(r=>[r.id,r.updatedAt]))};
      else delete preferences[payload.key].handled;
    }
    if(path==='/api/chat-history'&&payload.action==='combine_display'){
      preferences[payload.key]={combinedInto:payload.target};
      preferences[payload.target]={handled:{requests:{old:runs[0].updatedAt,done:runs[1].updatedAt}}};
    }
    const data=path==='/api/chat-history'?{runs,preferences,ticket_history:[]}
      :path==='/api/notes-chat'?{notes_chat:{id:'synthetic-ready',ready:true}}
      :{tickets:[],zendesk_project_native:true};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:1100}});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===3);
  const old=()=>page.locator('.conversation-row[data-conversation-key="workflow:old"]');
  const attention=page.locator('#history-filters option[value="attention"]');
  assert.match(await attention.textContent(),/Needs attention · 1/);
  const beforeFilterCalls=calls.filter(call=>call.path==='/api/run').length;
  await page.locator('#history-filters').selectOption('attention');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===1);
  assert.equal(await old().count(),1);
  await page.locator('#history-search').fill('no synthetic match');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===0);
  await page.locator('#history-search').fill('');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===1);
  await page.locator('#history-filters').selectOption('all');
  await page.waitForFunction(()=>document.querySelectorAll('.conversation-row').length===3);
  assert.equal(calls.filter(call=>call.path==='/api/run').length,beforeFilterCalls,'Finding repairs never starts a workflow');
  await old().locator('.conversation-open').click();
  await page.locator('#query').fill('Unsent synthetic follow-up');
  await old().locator('.history-actions summary').click();
  await old().getByRole('button',{name:'Mark handled',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="workflow:old"]')?.dataset.activity==='');
  assert.match(await old().innerText(),/Handled by you/);
  assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
  assert.match(await page.locator('#output').innerText(),/Handled by you/);
  assert.equal(await page.locator('#output > details').getAttribute('open'),null);
  assert.equal(await page.locator('#workflow-panel').isVisible(),false,'Handled historical actions are not offered as current work');
  await old().locator('.history-actions summary').click();
  await old().getByRole('button',{name:'Reopen attention',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="workflow:old"]')?.dataset.activity==='attention');
  await old().locator('.history-actions summary').click();
  assert.equal(await old().getByRole('combobox',{name:'Combine with conversation'}).count(),0,
    'Different original workflow IDs are not offered as link candidates');
  await old().locator('.history-actions summary').click();
  assert.equal(await page.locator('.conversation-row').count(),3);
  await page.locator('#saved-history > summary').click();
  assert.match(await page.locator('#saved-turns').innerText(),/Old synthetic attempt/);
  assert.doesNotMatch(await page.locator('#saved-turns').innerText(),/Resolved synthetic issue/);
  assert.equal(JSON.stringify(runs),original,'No execution state, result or receipt was rewritten');
  await page.locator('[data-conversation-key="workflow:busy"] .history-actions summary').click();
  assert.equal(await page.locator('[data-conversation-key="workflow:busy"]').getByRole('button',{name:'Mark handled',exact:true}).isDisabled(),true);
  await page.locator('[data-conversation-key="workflow:busy"] .history-actions summary').click();
  runs.push(make('new','done','New pending follow-up',at+1000));
  await page.evaluate(()=>restoreHistory());
  await page.waitForFunction(()=>document.querySelector('[data-conversation-key="workflow:done"]')?.dataset.activity==='attention');
  assert.equal(calls.filter(call=>call.path==='/api/run').length,0,'Display actions never run an agent or customer workflow');
  assert.deepEqual(errors,[]);
  console.log('PASS: handled/reopen/combine controls, preserved drafts and history, disabled working actions and reopened attention; no external work.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
