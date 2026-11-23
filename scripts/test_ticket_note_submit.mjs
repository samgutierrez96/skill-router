// Real page handlers, synthetic private-note API. Never connect to Zendesk.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=new URL('../',import.meta.url),requests=[];
let delay=0,outcome='confirmed',expired=false,last=null;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):{};requests.push({path,body});
    let data={status:'finished'};
    if(path==='/api/zendesk-notes') {
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      if(body.action==='prepare_note') {
        last={status:'finished',state:'ready',ticket_id:body.ticket_id,body:body.body,approval_id:'a'.repeat(32),
          expires_at:Date.now()/1000+(expired?-1:300),context:{subject:'Synthetic request',ticket_status:'open',
            actor:{id:42,name:'Alex Agent',email:'agent@example.invalid'},requester:{id:43,name:'Jordan Example',email:'requester@example.invalid'}}};
        data=last;
      } else if(body.action==='post_note')data={...last,state:outcome,comment_id:88,audit_id:77};
      else if(body.action==='verify_note')data={...last,state:'confirmed',comment_id:88,audit_id:77};
      else data={status:'finished',actions:last?[{...last,state:'confirmed',comment_id:88,audit_id:77}]:[]};
    } else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'fixture',ready:true}};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!['index.html','ticket-review.js','ticket-note-submit.js','ticket-review.css','sidebar.js','sidebar.css','history-view.js','conversation-view.js','thread-rail.js'].includes(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL(file,root)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.TicketNoteSubmit?.instance);
  const render=async(number='5123456')=>{
    await page.evaluate(number=>{clearForm();activeTicket=number;workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
      output.className='output visible';renderOutput('```\nSynthetic customer reply.\n```\n\n```\nSynthetic internal note.\n```','zendesk');},number);
    await page.getByRole('tab',{name:'Internal note',exact:true}).click();
    await page.getByRole('button',{name:'Review internal note',exact:true}).waitFor();
  };
  const count=action=>requests.filter(r=>r.path==='/api/zendesk-notes'&&r.body.action===action).length;
  await render();assert.equal(count('prepare_note'),0);assert.equal(count('post_note'),0);
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.getByRole('button',{name:'Post this internal note',exact:true}).waitFor();
  assert.equal(count('prepare_note'),1);assert.equal(count('post_note'),0,'Review is read-only');
  assert.match(await page.locator('.private-note-panel').textContent(),/agent@example.invalid/);
  assert.match(await page.locator('.private-note-panel').textContent(),/requester@example.invalid/);
  assert.match(await page.locator('.private-note-panel').textContent(),/no status change requested/);
  await page.locator('#output .copy-card').nth(1).locator('.card-menu summary').click();
  await page.locator('#output .copy-card').nth(1).getByRole('button',{name:'Edit',exact:true}).click();
  await page.locator('#output .copy-card').nth(1).locator('textarea').fill('Edited synthetic internal note.');
  assert.equal(await page.getByRole('button',{name:'Post this internal note',exact:true}).count(),0,'Any edit invalidates the approval');
  assert.equal(count('post_note'),0);
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.getByRole('button',{name:'Post this internal note',exact:true}).waitFor();
  await page.evaluate(()=>{const b=document.querySelector('[data-note-approve]');b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('.private-note-panel').textContent.includes('Internal note confirmed'));
  assert.equal(count('post_note'),1,'Double approval sends exactly one write request');
  const posted=requests.find(r=>r.body.action==='post_note').body;
  assert.equal(posted.body,'Edited synthetic internal note.');
  assert.equal(posted.ticket_id,'5123456');assert.equal(posted.approval_id,'a'.repeat(32));
  assert.deepEqual(Object.keys(posted).sort(),['action','approval_id','body','ticket_id']);

  await render();outcome='unconfirmed';
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.getByRole('button',{name:'Post this internal note',exact:true}).click();
  await page.getByRole('button',{name:'Verify note outcome',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Post this internal note',exact:true}).count(),0);
  await page.getByRole('button',{name:'Verify note outcome',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.private-note-panel').textContent.includes('Internal note confirmed'));
  assert.equal(count('post_note'),2);assert.equal(count('verify_note'),1,'Verification does not resend');
  await render();
  await page.getByRole('button',{name:'Check saved note receipts',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.private-note-panel').textContent.includes('Internal note confirmed'));
  assert.equal(count('post_note'),2,'Reopening a receipt never writes');

  expired=true;await render();
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.getByRole('button',{name:'Post this internal note',exact:true}).click();
  assert.equal(count('post_note'),2,'An expired approval never reaches submission');
  expired=false;delay=100;await render();
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await render('5123457');
  await page.waitForTimeout(150);
  assert.equal(await page.getByRole('button',{name:'Post this internal note',exact:true}).count(),0,'A stale response cannot attach approval to another ticket');
  assert.equal(count('post_note'),2);
  delay=0;
  await page.getByRole('button',{name:'Review internal note',exact:true}).click();
  await page.getByRole('button',{name:'Post this internal note',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.querySelector('.private-note-panel').scrollWidth>document.querySelector('.private-note-panel').clientWidth),false);
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0,'Review, posting and receipt checks call no AI');
  assert.deepEqual(errors,[]);
  console.log('PASS: exact-note approvals, actor/requester review, edit/expiry/navigation invalidation, single submit, read-only recovery, saved receipts and narrow layout; no model calls.');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
