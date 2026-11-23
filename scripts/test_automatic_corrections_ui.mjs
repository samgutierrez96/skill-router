// Real UI with synthetic local transport only. Never calls models or connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url), ticket='5123456';
const original='```\nSynthetic original reply.\n```\n\n```\nSynthetic original note.\n```';
let calls=[],classification='update',fail=false,hold=null;
const draftBinding={ticket_id:ticket,request_id:'synthetic-original',draft_version:'a'.repeat(64)};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,automatic_draft_correction_saves:true,direct_ticket_draft_saves:true});
    if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
    if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    if(path==='/api/ticket-chats'){
      data.tickets=[];
      if(payload.action==='save_draft')Object.assign(data,{draft_saved:true,ticket_id:ticket,edit_id:payload.edit_id,
        draft_binding:{...draftBinding,request_id:payload.edit_id},turns:[],updated:Date.now()/1000});
    }
    if(path==='/api/preview-correction'){
      calls.push({path,payload});
      data={status:'preview',classification,summary:'Synthetic correction review.',proposal_id:'fixture',
        edits:classification==='update'?[{path:'/synthetic/owner/AGENTS.md'}]:[]};
      if(hold){const gate=hold;hold=null;await gate;}
      if(fail){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'error',message:'Synthetic failure'}));return;}
    }
    if(path==='/api/apply-correction'){
      calls.push({path,payload});
      data={status:'saved',source_verified:true,paths:['/synthetic/owner/AGENTS.md'],message:'Saved locally and verified.'};
    }
    if(path==='/api/run')throw Error('A completed direct edit must not regenerate a draft or run customer actions.');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','automatic-corrections.js','sidebar.js','sidebar.css','history-view.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>automaticCorrectionSavesAvailable);
  const show=()=>page.evaluate(({ticket,original,draftBinding})=>{
    outputVersion++;activeTicket=ticket;
    requestRuns.ticketHistory=[{ticket_id:ticket,draft_binding:draftBinding,turns:[{role:'assistant',status:'finished',text:original}]}];
    displayRunResult({status:'finished',route:'zendesk',ticket_id:ticket,result:original},'0.1');
  },{ticket,original,draftBinding});
  async function edit(value,{caseOnly=false}={}){
    await page.locator('#output .card-menu > summary').first().click();
    await page.getByRole('button',{name:'Edit',exact:true}).first().click();
    await page.locator('#output .output-editor').first().fill(value);
    if(caseOnly)await page.getByRole('checkbox',{name:'This edit is for this case only',exact:true}).first().check();
    await page.getByRole('button',{name:'Done',exact:true}).first().click();
    if(value.trim()!=='Synthetic original reply.')await page.waitForFunction(()=>document.querySelector('[data-draft-persistence]')?.textContent.includes('Draft saved locally'));
    await page.locator('#output .card-menu > summary').first().click();
  }
  await show();await page.locator('#query').fill('My next request stays here.');
  await edit('Synthetic original reply.');assert.equal(calls.length,0,'No-op Done must not review');
  // Some fixtures include the newline inside the fence; make one actual correction.
  await edit('Use concise reusable wording.');
  await page.waitForFunction(()=>!automaticCorrections.running);
  assert.equal(calls.filter(c=>c.path==='/api/apply-correction').length,1);
  assert.match(await page.locator('#correction-receipt').innerText(),/Saved locally and verified/);
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),'Use concise reusable wording.');
  assert.equal(await page.locator('#query').inputValue(),'My next request stays here.');
  let count=calls.length;await edit('For this synthetic case only.',{caseOnly:true});
  await page.waitForFunction(()=>!automaticCorrections.running);
  assert.equal(calls.length,count);assert.match(await page.locator('#correction-receipt').innerText(),/Current case only/);
  classification='case_only';await edit('A case-specific corrected value.');
  await page.waitForFunction(()=>!automaticCorrections.running);
  assert.equal(calls.at(-1).path,'/api/preview-correction');
  fail=true;await edit('Retain this draft even if review fails.');
  await page.waitForFunction(()=>!automaticCorrections.running);
  assert.match(await page.locator('#correction-receipt').innerText(),/verification/i,'Unverified saves keep a concise visible state');
  assert.match(await page.locator('#correction-receipt').textContent(),/unconfirmed/i,'Technical failure details are retained on demand');
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),'Retain this draft even if review fails.');
  fail=false;classification='update';let release;
  hold=new Promise(resolve=>{release=resolve;});await edit('A completed edit awaiting review.');
  await page.waitForFunction(()=>automaticCorrections.running);
  await page.evaluate(()=>{outputVersion++;displayRunResult({status:'finished',route:'zendesk',ticket_id:'5123457',result:'```\nAnother reply.\n```\n\n```\nAnother note.\n```'},'0.1');});
  release();await page.waitForFunction(()=>!automaticCorrections.running);
  assert.equal(await page.locator('#output .copy-card pre').first().textContent(),'Another reply.');
  assert.equal(await page.locator('#correction-receipt').isVisible(),false,'Background receipt must not claim coverage of another chat');
  await show();
  for(const index of [0,1]){
    await page.getByRole('tab',{name:index?'Internal note':'Customer reply',exact:true}).click();
    await page.locator('#output .card-menu > summary').nth(index).click();
    await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  }
  await page.getByRole('tab',{name:'Customer reply',exact:true}).click();
  await page.locator('#output .output-editor').nth(0).fill('Completed reply change.');
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  await page.locator('#output .output-editor').nth(1).fill('Note still being typed.');
  await page.getByRole('tab',{name:'Customer reply',exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).first().click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-draft-persistence]')[0]?.textContent.includes('Draft saved locally'));
  await page.waitForFunction(()=>!automaticCorrections.running);
  let evidence=JSON.parse(calls.filter(c=>c.path==='/api/preview-correction').at(-1).payload.example).at(-1);
  assert.doesNotMatch(evidence.selected_ticket_draft,/Note still being typed/,'Done must not learn from another unfinished editor');
  assert.match(evidence.selected_ticket_draft,/Synthetic original note/);
  await page.getByRole('tab',{name:'Internal note',exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).first().click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-draft-persistence]')[1]?.textContent.includes('Draft saved locally'));
  await page.waitForFunction(()=>!automaticCorrections.running);
  evidence=JSON.parse(calls.filter(c=>c.path==='/api/preview-correction').at(-1).payload.example).at(-1);
  assert.match(evidence.selected_ticket_draft,/Note still being typed/,'The second change is reviewed only after its own Done');
  assert.deepEqual(errors,[]);
  console.log('PASS: Edit -> Done automatically saves without draft regeneration; case-only, no-op, failure, composer and navigation stay safe.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
