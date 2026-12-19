// Only the local synthetic server and its isolated browser are reachable.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const number='5123456', other='5123457', address='123 Example St, Testville, CA 90000';
const base='https://opshub.apps.opendoor.com/property/00000000-0000-4000-8000-0000000000aa';
const saved='\x60\x60\x60\nSaved reply.\n\x60\x60\x60\n\n\x60\x60\x60\nSaved note.\n\x60\x60\x60\n'+
  'OpsHub customer: [Alex Example](https://opshub.apps.opendoor.com/customers/test)\nOpsHub property: ['+address+']('+base+')\n'+
  'Contact role: Seller\nTransaction side: Acquisition\nCurrent stage: EXPIRED (requester-matched offer only)\nStage checked: Yesterday';
const chat={ticket_id:number,context_version:'version-a',updated:1,running:false,
  draft_binding:{ticket_id:number,request_id:'original',draft_version:'a'.repeat(64)},
  turns:[{role:'assistant',status:'finished',request_id:'original',text:saved}]};
const empty={ticket_id:other,context_version:'version-b',updated:1,running:false,turns:[]};
const chats=[chat,empty], calls=[], errors=[];
let pending;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){res.end(await readFile(new URL('../index.html',import.meta.url)));return;}
  if(!path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let raw='';for await(const chunk of req)raw+=chunk;
  const payload=raw?JSON.parse(raw):{};
  calls.push(path);
  const data={status:'finished'};
  if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,ticket_property_stage_v1:true});
  if(path==='/api/chat-history')Object.assign(data,{runs:[],ticket_history:chats,preferences:{}});
  if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
  if(path==='/api/ticket-chats')Object.assign(data,{tickets:chats,ticket_chat:chats.find(t=>t.ticket_id===payload.ticket_id)});
  res.setHeader('Content-Type','application/json');
  if(path==='/api/ticket-property-stage'){
    assert.deepEqual(payload,{ticket_id:number,context_version:chat.context_version,draft_binding:chat.draft_binding});
    pending=result=>{pending=null;res.end(JSON.stringify({...data,...payload,read_only:true,...result}));};
  }else res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const open=id=>page.evaluate(id=>openTicket(id),id);
  const waitRead=async()=>{
    for(let i=0;i<150&&!pending;i++)await new Promise(done=>setTimeout(done,20));
    assert.ok(pending,'The selected saved ticket must automatically refresh its existing links.');
  };
  const renew=async()=>{
    await page.evaluate(()=>{for(const v of propertyChecks.values())v.until=0;window.dispatchEvent(new Event('focus'));});
    await waitRead();
  };
  const badge=page.locator('#output .ticket-record-stage-value'), panel=page.locator('#output .ticket-record-context');
  const live={side:'Acquisition',stage:'Accepted',scope:'acquisition-header',meaning:'Final offer',
    url:base+'/flip/current/acquisition',property_label:address,checked_at:Date.now()/1000,warning:'Property status only.'};
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns.propertyStageAvailable);
  await open(number); await waitRead();
  await page.locator('#query').fill('Unsent input');
  await page.evaluate(()=>{void refreshSelectedPropertyStage();window.dispatchEvent(new Event('focus'));});
  pending({observation:live});
  await panel.getByText('Accepted',{exact:true}).waitFor();
  assert.match(await panel.innerText(),/Final offer/);
  assert.match(await panel.innerText(),/Property status only/);
  assert.doesNotMatch(await panel.innerText(),/Yesterday|EXPIRED/);
  assert.equal(await panel.locator('[data-record-kind=property] a').getAttribute('href'),live.url);
  assert.equal(await badge.getAttribute('data-stage-color'),'amber');
  assert.equal(await page.locator('#query').inputValue(),'Unsent input');
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),'Saved note.');
  assert.equal(await page.evaluate(()=>output.reviewSource),saved);
  assert.equal(calls.filter(p=>p==='/api/ticket-property-stage').length,1);
  await renew();
  pending({observation:{...live,stage:'Expired · Final',meaning:'',warning:'Property status only. The requester is not verified on this offer.'}});
  await panel.getByText('Expired',{exact:true}).waitFor();
  assert.equal(await badge.textContent(),'Final');
  assert.match(await panel.innerText(),/requester is not verified/);
  assert.doesNotMatch(await panel.innerText(),/Accepted|Stage unverified/);
  assert.equal(await page.evaluate(()=>output.reviewSource),saved);
  assert.equal(await page.locator('#query').inputValue(),'Unsent input');
  await renew();
  pending({observation:{...live,side:'Resale',stage:'Temporarily Off Market',scope:'resale-header',meaning:'',warning:'',url:base+'/flip/current/resale'}});
  await panel.getByText('Temporarily Off Market',{exact:true}).waitFor();
  assert.equal(await badge.getAttribute('data-stage-color'),'red');
  assert.match(await badge.getAttribute('title'),/Resale/);
  assert.equal(await page.evaluate(()=>output.reviewSource),saved);
  await renew();
  pending({observation:{...live,side:'Resale',stage:'SOLD',scope:'flip',meaning:'',url:base+'/flip/current/resale'}});
  await panel.getByText('Sold',{exact:true}).waitFor();
  assert.equal(await badge.getAttribute('data-stage-color'),'emerald');
  assert.equal(await panel.locator('[data-record-kind=property] a').getAttribute('href'),base+'/flip/current/resale');
  assert.doesNotMatch(await panel.innerText(),/Final offer|Accepted|Acquisition/);
  const checked=await panel.locator('.ticket-record-checked').textContent();
  await renew();pending({blocker:'No unique transaction.'});
  await panel.getByText('No unique transaction.').waitFor();
  assert.equal(await badge.textContent(),'Sold');
  assert.equal(await panel.locator('.ticket-record-checked').textContent(),checked);
  await renew();await open(other);pending({observation:live});
  await page.waitForFunction(()=>[...propertyChecks.values()].every(c=>!c.pending));
  assert.equal(await page.evaluate(()=>activeTicket),other);
  assert.equal(await panel.count(),0);
  assert.equal(calls.some(p=>/run$|ticket-submit|ticket-note-submit|opshub-links/.test(p)),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: saved property refresh, freshness, side switch, failure, deduplication, draft and navigation isolation.');
}finally{pending?.({blocker:'Fixture closed'});await browser.close();await new Promise(resolve=>server.close(resolve));}
