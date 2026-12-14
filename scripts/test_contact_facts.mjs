// Synthetic facts, private headless browser, no live app or customer records.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {createServer,artifactPath} from './browser_fixture.mjs';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const scope=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('      function profileContactSummary('),html.indexOf('      function renderContactFacts(')),scope);
const parse=text=>JSON.parse(JSON.stringify(scope.profileContactSummary(text)));
const contact='Alex Example’s profile has contact@example.invalid and two phone numbers: 202-555-0101 and 202-555-0110.';
for(const text of [contact,contact.replace('’',"'"),contact.replace('and two','and 2'),
  contact.replace('202-555-0101','+1 (202) 555-0101'),contact.replace('and two','and')]){
  const entry=parse(text+' No separate account appeared in the scoped searches.');
  assert.equal(entry.name,'Alex Example');assert.equal(entry.email,'contact@example.invalid');
  assert.equal(entry.phones.length,2);
  assert.equal(text.slice(entry.start,entry.end),text);
}
for(const text of ['```\n'+contact+'\n```','> '+contact,contact+'\n'+contact,
  contact.replace('two phone','three phone'),contact.replace('two phone','one phone'),
  contact.replace('202-555-0110','unknown'),contact.replace('202-555-0110.','202-555-0110 (shared).'),
  'Possible match: '+contact])assert.equal(parse(text),null,'Ambiguous/partial/quoted facts retain their exact prose');
const prefixed='> '+contact+'\n\n'+contact;
assert.equal(parse(prefixed).start,prefixed.lastIndexOf(contact),'A quoted duplicate cannot redirect the display replacement');

const {chromium}=createRequire(import.meta.url)('playwright');
const question='Which email should remain with 202-555-0101?\n- contact@example.invalid\n- Enter a different email';
const blocker='No separate account appeared in the scoped searches. The note is pending contact cleanup.';
const result=contact+' '+blocker+'\n\n'+question;
const caller={id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[];
const mutations=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(html);}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):{};
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/run')mutations.push(body);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  for(const mode of ['notes','task','escalation'])for(const theme of ['light','dark'])for(const width of [1440,900,390]){
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='task'?{route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'synthetic-task'}
        :{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}})};
    const row={id:'contact-'+mode,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic caller +1 202-555-0101',data};runs=[row];const frozen=JSON.stringify(data);
    await page.setViewportSize({width,height:900});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),row.id);
    await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
    assert.equal(await page.locator('.contact-facts').count(),1);
    assert.deepEqual(await page.locator('.contact-facts dt').allTextContents(),['Name','Email','Phone numbers']);
    assert.equal(await page.locator('[data-contact-field="name"] dd').innerText(),'Alex Example');
    assert.equal(await page.locator('[data-contact-field="email"] dd').innerText(),'contact@example.invalid');
    assert.deepEqual(await page.locator('[data-contact-field="phones"] dd span').allTextContents(),['202-555-0101','202-555-0110']);
    assert.equal(await page.locator('.contact-facts button,.contact-facts a').count(),0,'Contact facts never trigger an action');
    const status=await page.locator('[data-workflow-blocker] pre').innerText();
    assert.doesNotMatch(status,/Alex Example|contact@example|202-555|profile has/,'No repeated contact sentence');
    assert.ok(status.includes('No separate account appeared in the scoped searches.'));
    assert.ok(status.includes('The note is pending contact cleanup.'));
    assert.equal(await page.locator('.workflow-detail-paragraph').count(),2,'Posting status has its own line');
    assert.equal(await page.locator('#workflow-context').isVisible(),false,'Stock posting instructions are not a second status section');
    assert.equal(await page.locator('[data-workflow-blocker] > strong').innerText(),
      await page.evaluate(data=>HistoryView.pendingOutcome(data).headline,data),'Status still comes from the existing outcome evidence');
    assert.deepEqual(await page.locator('.reply-decision button').allTextContents(),['contact@example.invalid','Enter a different email']);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
    const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,
      columns:getComputedStyle(document.querySelector('.contact-facts')).gridTemplateColumns.split(' ').length,
      font:parseFloat(getComputedStyle(document.querySelector('[data-contact-field="name"] dd')).fontSize)}));
    assert.equal(layout.overflow,false);assert.equal(layout.columns,width===390?1:3);assert.ok(layout.font>=16);
    if(mode==='notes'&&theme==='dark'&&width===900){
      const path=await artifactPath('organized-contact-review.png');await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    }
    await page.locator('#query').fill('Unsent synthetic follow-up');
    await page.evaluate(data=>renderWorkflow(data),data);
    assert.equal(await page.locator('.contact-facts').count(),1,'A redraw does not duplicate fields');
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic follow-up');
  }
  await page.evaluate(({contact,question})=>displayRunResult({route:'xa-notes',status:'partial',needs_input:true,
    notes_chat:{id:'synthetic-notes',call_id:'synthetic-call'},input_question:question,
    result:'```\n'+contact+'\n```\n\nNot posted. Identity remains unresolved.\n\n'+question},1),{contact,question});
  assert.equal(await page.locator('.contact-facts').count(),0,'Never turn copyable note text into profile data');
  assert.equal(await page.locator('.copy-card pre').textContent(),contact);
  assert.equal(mutations.length,0);assert.deepEqual(errors,[]);
  console.log(`PASS: labeled contact fields, separate phone chips/status lines, unchanged choices/history/unsent input across Notes/Merge/Escalations, both themes/three widths; safe parser fallbacks and zero workflow submissions (${Math.round(performance.now()-started)} browser ms, monotonic, isolated fixture).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
