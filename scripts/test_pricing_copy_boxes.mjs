// Real renderer and submission guards; synthetic HTTP only, no customer actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await (const chunk of req)raw+=chunk;
    requests.push({path,action:raw?JSON.parse(raw).action:null});res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],tickets:[],notes_chat:{id:'fixture',ready:true}}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','sidebar.css','sidebar.js','history-view.js','conversation-view.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketSubmit?.instance);
  const labels=['Flip Token','Full Address','Admin Link','Question Type','Question'];
  const values=['SYNTHETICFLIP','123 Example Ln, Example, SC 29000','https://admin.example.invalid/verified-offer','Additional Info for Review','Review the synthetic home detail.\nSecond line is preserved.'];
  const combined='```\n'+labels.map((label,i)=>label+':\n'+values[i]).join('\n\n')+'\n```';
  const separate=labels.map((label,i)=>label+'\n```\n'+values[i]+'\n```').join('\n\n');
  const pair='```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```';
  const render=async (text,route='zendesk')=>{
    await page.evaluate(({text,route})=>{activeTicket=route==='zendesk'?'5123456':null;workflowMode.value=route;output.className='output visible';renderOutput(text,route);},{text,route});
    await page.waitForFunction(()=>document.querySelectorAll('#output .copy-card').length>0);
  };
  for(const text of [combined,separate]){
    await render(text);
    assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),labels);
    assert.deepEqual(await page.locator('#output .copy-card > pre').allTextContents(),values);
    assert.equal(await page.locator('.ticket-submit-panel,.private-note-panel').count(),0,'Pricing fields cannot be submitted as Zendesk replies/notes');
    await page.getByRole('button',{name:'Copy full address',exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),values[1]);
    assert.equal(await page.evaluate(()=>currentOutput()),separate,'Serialized fields retain their labels');
  }
  await render(pair+'\n\n'+separate);
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),['Customer reply','Internal note',...labels]);
  await page.locator('.ticket-submit-panel').waitFor();
  assert.equal(await page.locator('.copy-card').nth(1).locator('.ticket-submit-panel').count(),1);
  assert.equal(await page.locator('[data-deliverable="pricing-field"] .ticket-submit-panel').count(),0);
  await render('```\nFlip Token:\nThis is not a complete Pricing form.\n```');
  assert.equal(await page.locator('#output .copy-card').count(),1,'Partial/misleading field labels are not split');
  const note='```\nProperty Address: 123 Example Ln, Example, SC 29000\n\nReason for Call: Synthetic denial question.\n\nCustomer Concerns: Reason unknown.\n\nSolution Offered: Prepared workflow fields only.\n\nFollow Up Link:\n```';
  const formLabels=['Owner','Address','Escalation Type','Context','Inform (optional)'];
  const formValues=['Example Owner','123 Example Ln, Example, SC 29000','Offer Submission','Please review the synthetic denial.\nCause is unverified.',''];
  const form=note+'\n\n--- WORKFLOW TICKET ---\n\n'+formLabels.map((label,i)=>'**'+label+'**\n\n```text\n'+formValues[i]+'\n```').join('\n\n');
  await render(form,'xa-quick-slack');
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),['OpsHub note',...formLabels]);
  assert.deepEqual((await page.locator('#output .copy-card > pre').allTextContents()).slice(1),formValues);
  await page.getByRole('button',{name:'Copy address',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),formValues[1]);
  const serialized=await page.evaluate(()=>currentOutput());
  await render(serialized,'xa-quick-slack');
  assert.deepEqual(await page.locator('#output .copy-card h2').allTextContents(),['OpsHub note',...formLabels]);
  assert.equal(await page.locator('.ticket-submit-panel,.private-note-panel').count(),0,'Workflow fields cannot expose customer action controls');
  assert.equal(requests.some(({path,action})=>/zendesk-(submit|notes)/.test(path)&&!['options','receipts'].includes(action)),false,'Rendering never sends or posts');
  assert.deepEqual(errors,[]);
  console.log('PASS: separate/legacy Pricing fields, exact copy, labeled serialization, ordinary draft pair and submission isolation.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
