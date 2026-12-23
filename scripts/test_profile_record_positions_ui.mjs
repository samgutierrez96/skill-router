// Isolated synthetic HTTP and fresh headless browser, never working Chrome.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const people=Array.from({length:9},(_,i)=>({name:i===4?'Alex (tbs) Example':'Alex Example',
  email:i===0?'':`alex${i}@example.invalid`,phone:i===3||i===4?'':`202-555-${String(101+i).padStart(4,'0')}`,
  url:`https://opshub.example.invalid/customers/synthetic-plain-${i}`}));
const question='Which other profiles, if any, belong to this caller?\n- None belong to the caller\n'
  +' - I’ll identify which profiles belong to the caller\n- I’m not sure\n\n'
  +'Which primary email should the caller keep?\n- alex1@example.invalid\n- alex2@example.invalid\n- Enter another email';
const reason='Posting is pending because the caller’s phone-only profile has several possible matching profiles.';
const caller={id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[];const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};
  calls.push({path,payload});assert.notEqual(path,'/api/run','A display or incomplete independent answer must never start a workflow');
  let data={status:'finished',tickets:[],actions:[]};
  if(path==='/api/chat-history')Object.assign(data,{runs,preferences:{},ticket_history:[]});
  else if(path==='/api/notes-chat')data.notes_chat=caller;
  else if(path==='/api/runtime')Object.assign(data,{selected_chat_continuity:true,zendesk_project_native:true});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,started=performance.now();
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  for(const mode of ['notes','merge','verification','escalation'])for(const count of [6,9]){
    const rows=people.slice(0,count).map((p,i)=>`- ${i===0?'Caller: ':''}${p.name}, ${p.email||'no email saved'}, ${p.phone||'no phone returned'}, ${p.url}`);
    const result=reason+'\n\nProfile comparison:\n\n'+rows.join('\n')+'\n\n'+question;
    const data={status:'partial',needs_input:true,input_question:question,result,
      ...(mode==='notes'?{route:'xa-notes',notes_chat:caller,task_post_requested:true}
        :mode==='escalation'?{route:'xa-quick-slack',workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}}
        :{route:mode==='merge'?'xa-admin-account-merge':'agent-verification',
          task_route:mode==='merge'?'xa-admin-account-merge':'agent-verification',task_workflow_id:'synthetic-'+mode})};
    const row={id:'plain-'+mode+'-'+count,route:data.route,state:'finished',createdAt:10,updatedAt:20,
      query:'Synthetic retained call +1 202-555-0101',data};runs=[row];const frozen=JSON.stringify(data);
    for(const theme of ['light','dark'])for(const [width,height] of [[1440,1000],[1100,500],[390,844]]){
      await page.setViewportSize({width,height});await page.goto(origin);
      await page.waitForFunction(id=>requestRuns().has(id),row.id);
      await page.evaluate(({id,theme})=>{document.documentElement.dataset.theme=theme;showRequest(id);},{id:row.id,theme});
      assert.equal(await page.locator('.profile-snapshot-row').count(),count,'Every supplied record is retained, independently of answer count');
      assert.deepEqual(await page.locator('.profile-snapshot-row strong').allTextContents(),people.slice(0,count).map(p=>p.name));
      assert.deepEqual(await page.locator('.profile-snapshot-row a').evaluateAll(nodes=>nodes.map(n=>n.href)),people.slice(0,count).map(p=>p.url));
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="email"] dd').allTextContents(),people.slice(0,count).map(p=>p.email||'no email saved'));
      assert.deepEqual(await page.locator('.profile-snapshot-row [data-contact="phone"] dd').allTextContents(),people.slice(0,count).map(p=>p.phone||'no phone returned'));
      assert.equal(await page.locator('.profile-snapshot-role').first().textContent(),'Caller');
      assert.match(await page.locator('.profile-snapshot-row').nth(0).innerText(),/no email saved/);
      assert.match(await page.locator('.profile-snapshot-row').nth(3).innerText(),/no phone returned/);
      assert.equal(await page.locator('.profile-snapshot button').count(),0);
      assert.equal(await page.locator('.reply-decision').count(),2,'Profile ownership and primary email remain independent');
      const blocker=await page.locator('[data-workflow-blocker] pre').textContent();
      assert.equal(blocker,reason,'Do not repeat the raw comparison, choices or questions above the cards');
      assert.equal(await page.locator('.plain-response-text').textContent(),result);
      assert.equal(await page.locator('.original-question-response').isVisible(),false);
      assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),row.id),frozen);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await page.locator('#workflow-panel-body').evaluate(node=>getComputedStyle(node).overflowY),'visible','No clipped nested profile box');
      await page.locator('#query').fill('Unsent synthetic operator text');
      await page.evaluate(data=>renderWorkflow(data),data);
      assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic operator text');
      assert.equal(await page.locator('.profile-snapshot-row').count(),count);
      if(mode==='notes'&&count===6&&theme==='dark'&&width===1440){
        const path=await artifactPath('plain-profile-comparison.png');
        await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
      }
    }
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await page.locator('.profile-snapshot-row').count(),count,'Fresh and saved results share the parser');
    await page.getByRole('button',{name:'alex2@example.invalid',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'None belong to the caller',exact:true}).getAttribute('aria-pressed'),'false');
    const stale=await page.getByRole('button',{name:'None belong to the caller',exact:true}).elementHandle();
    await page.evaluate(()=>chooseWorkspace('auto'));await stale.evaluate(node=>node.click());
    assert.equal(calls.some(call=>call.path==='/api/run'),false,'Detached or incomplete answers never execute an action');
  }
  // The number of results and the number of offered contacts are independent.
  // Exercise sizes far past the old limits, with and without record links.
  for (const [count,offers,linked] of [[51,2,true],[137,11,false],[101,101,true],[1001,2,true]]) {
    const emails=Array.from({length:count},(_,i)=>'agent'+i+'@example.invalid');
    const records=emails.map((email,i)=>{
      const name=linked?'[Alex Example](https://opshub.example.invalid/customers/large-'+i+')':'Alex Example';
      return '- '+name+': '+(i>=count-offers?email:'Unconfirmed placeholder email.');
    });
    const choices=emails.slice(-offers).reverse();
    const ask='Which primary email should I keep?\n- '+choices.join('\n- ');
    const status='The escalation and note are pending.';
    const result=['**Profile comparison**',count.toLocaleString('en-US')+' profiles share 202-555-0101:',records.join('\n'),ask,status].join('\n\n');
    const data={route:'xa-quick-slack',status:'partial',workflow_id:'synthetic-large',workflow:{stage:'needs_input',question:ask},result};
    runs=[{id:'large',route:data.route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic comparison',data}];
    await page.setViewportSize({width:count===137?390:1440,height:900});
    await page.goto(origin);
    await page.waitForFunction(()=>requestRuns().has('large'));
    await page.evaluate(()=>{document.documentElement.dataset.theme='dark';showRequest('large')});
    const cards=page.locator('.profile-snapshot-row'),buttons=page.locator('#workflow-buttons > button');
    assert.equal(await cards.count(),count,'Complete list at '+count);
    assert.equal(await page.locator('.profile-snapshot-count').innerText(),count+' profiles');
    assert.deepEqual(await buttons.allTextContents(),choices);
    assert.deepEqual((await cards.locator('[data-contact=email] dd').allTextContents()).slice(0,offers),choices);
    assert.equal(await cards.last().locator('.profile-snapshot-badge').textContent(),String(count));
    assert.equal(await cards.last().locator('[data-contact=phone] dd').textContent(),'202-555-0101');
    assert.equal(await page.locator('[data-workflow-blocker] pre').innerText(),status);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(count===51){
      const path=await artifactPath('long-comparison.png');
      await page.locator('.profile-snapshot').evaluate(node=>node.scrollIntoView({block:'start'}));
      await page.screenshot({path});console.log('Preview: '+path);
    }
    await page.locator('.profile-jump').click();
    await page.waitForFunction(()=>document.activeElement.id==='workflow-question');
    assert.ok(await page.locator('#workflow-question').evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight));
    await cards.last().scrollIntoViewIfNeeded();
    assert.ok(await cards.last().isVisible());
    assert.equal(await page.locator('#workflow-buttons [aria-pressed=true]').count(),0);
    assert.equal(await page.locator('.plain-response-text').textContent(),result);
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await cards.count(),count);
    assert.deepEqual(await buttons.allTextContents(),choices);
    assert.equal(calls.some(c=>c.path==='/api/run'),false);
  }
  // A rejected partial record group still exposes readable safe links, never
  // a gigantic raw URL. Unsafe/suffixed references must not be partially linked.
  const fallback=reason+'\n\nProfile comparison:\n\n'
    +`- Alex Example, alex1@example.invalid, 202-555-0101, ${people[0].url}\n`
    +`- Alex Example, alex2@example.invalid, 202-555-0102, https://example.invalid/property/unsupported\n`
    +`- Alex Example, no email saved, no phone returned, ${people[2].url}/unexpected\n\n`+question;
  await page.evaluate(({result,question})=>displayRunResult({route:'xa-notes',status:'partial',needs_input:true,
    notes_chat:{id:'synthetic-notes',call_id:'synthetic-call'},input_question:question,result},1),{result:fallback,question});
  assert.equal(await page.locator('.profile-snapshot').count(),0,'Partial evidence is not a complete comparison');
  assert.equal(await page.locator('[data-workflow-blocker] pre a').count(),1);
  assert.equal(await page.locator('[data-workflow-blocker] pre a').textContent(),'View profile ↗');
  assert.equal(await page.locator('[data-workflow-blocker] pre a').getAttribute('href'),people[0].url);
  assert.equal(await page.locator('.plain-response-text').textContent(),fallback);
  assert.equal(calls.some(call=>call.path==='/api/run'),false);assert.deepEqual(errors,[]);
  console.log(`PASS: six/nine URL-last records with phone-only caller and missing fields, all four workflows, saved/direct views, both themes/three viewports, one readable scroll, exact evidence and independent/stale-choice guards; safe plain-link fallback (${Math.round(performance.now()-started)} isolated browser ms).`);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
