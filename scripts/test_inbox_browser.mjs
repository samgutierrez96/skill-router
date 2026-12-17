// Run the actual inbox and scripts against a disposable, loopback-only service.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const errors=[], runs=[], changes=[];
const sample={mode:'experiment',provider:'gumloop',group:'initial',cohort:'fixture',
  sample:'sample-1',drafted:true,observed:true};
const chat={ticket_id:'5123456',updated:1,turns:[],inbox_browser:sample,
  inbox_summary:{subject:'Synthetic message',status:'open'}};
const state={mode:'agent360',available:false,revision:'initial',scores:{},summary:[]};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){
    res.setHeader('Content-Type','text/html');
    res.end(await readFile(new URL('../index.html',import.meta.url)));return;
  }
  if(!path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let raw='';for await(const part of req)raw+=part;
  const payload=raw?JSON.parse(raw):{};
  let data={status:'finished'};
  if(path==='/api/runtime')Object.assign(data,{inbox_browser_v1:true,zendesk_project_native:true});
  if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[chat]});
  if(path==='/api/ticket-chats')data.tickets=[chat];
  if(path==='/api/notes-chat')data.notes_chat={id:'fixture',ready:true};
  if(path==='/api/zendesk-review'){
    if(payload.action==='activity')data.tickets=[{ticket_id:chat.ticket_id,available:true,reply_received:false}];
    else Object.assign(data,{tickets:[{ticket_id:chat.ticket_id,status:'open',subject:'Synthetic message'}],
      saved_tickets:[chat],has_more:false});
  }
  if(path==='/api/inbox-browser'){
    if(payload.mode){
      changes.push(payload);Object.assign(state,{mode:payload.mode,revision:'fixture',cohort:'fixture'});
      state.summary=[{provider:'gumloop',group:'initial',assigned:2,observed:1,completed:1,median_ms:2200,
        credits:7,known_costs:1,reviewed:0,accurate:0}];
    }
    if(payload.score){
      changes.push(payload);state.scores[payload.sample]=payload.score;
      Object.assign(state.summary[0],{reviewed:1,accurate:1});
    }
    Object.assign(data,state);
  }
  if(path==='/api/run')runs.push(payload);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(res=>server.listen(0,'127.0.0.1',res));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1350,height:840}});
  page.setDefaultTimeout(5500);
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const open=()=>page.locator('#ticket-inbox-open').click();
  const mode=page.locator('#inbox-browser-mode');
  await open();
  await page.getByText(/require an automatic-read worker/).waitFor();
  assert.equal(await mode.inputValue(),'agent360');
  assert.equal(await mode.locator('option:disabled').count(),2);
  await page.locator('#ticket-inbox-close').click();
  state.available=true;
  await open();
  await mode.selectOption('experiment');
  await page.locator('#inbox-browser-save').click();
  await page.getByText(/Experiment active/).waitFor();
  await page.locator('#inbox-browser-results summary').click();
  assert.match(await page.locator('#inbox-browser-summary').innerText(),/2.2s median.*7 credits/);
  const grade=page.locator('.inbox-browser-grade');
  await grade.selectOption('accurate');
  await page.getByText(/1\/1 rated accurate/).waitFor();
  await page.reload(); await open();
  await page.getByText(/Experiment active/).waitFor();
  assert.equal(await mode.inputValue(),'experiment');
  await grade.waitFor();
  assert.equal(await grade.inputValue(),'accurate');
  assert.deepEqual(changes,[{mode:'experiment',revision:'initial'},{sample:'sample-1',score:'accurate'}]);
  assert.deepEqual(runs,[]);assert.deepEqual(errors,[]);
  console.log('PASS: blocked worker, inbox opt-in, observed-only results, rating, reload, no replay.');
} finally {
  await browser.close();server.closeAllConnections();server.close();
}
