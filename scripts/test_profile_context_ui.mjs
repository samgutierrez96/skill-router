// Synthetic saved/direct views, fixture HTTP and a fresh headless browser only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer,artifactPath} from './browser_fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const caller={id:'synthetic-session',call_id:'synthetic-call',ready:true,needs_input:true};
let runs=[];const calls=[],errors=[];
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith('/api/')){
    if(path==='/'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../index.html',import.meta.url)));}
    else{res.writeHead(404);res.end();}return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
  assert.notEqual(path,'/api/run','Display or an incomplete independent choice must not execute a workflow');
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

const a="alex@example.invalid",b="alec@example.invalid",link=i=>"https://opshub.example.invalid/customers/profile-"+i;
const intro="Two profiles share a phone number.", names="- Alex Example: "+a+"\n- Alec Example: "+b,roles="- Keeping: "+a+"\n- Other login: "+b, email="Which email should be primary?\n- "+a+"\n- "+b,login=email.replace("email should be primary","login should remain active"),ident="Do both profiles belong to the same person?\n- Yes\n- No\n- Not sure",phone="Which phone should be primary?\n- 202-555-0101\n- 202-555-0102", linked="- [Alex Example]("+link(1)+"): "+a+"\n- [Alec Example]("+link(2)+"): "+b;
await page.setViewportSize({width:1075,height:1100});
const narrative="Alex’s number is the only phone saved on Taylor’s separate account. I’ve left both accounts unchanged to avoid combining two different customers.";
const schedule="The walkthrough is scheduled for tomorrow at 9 a.m. CT.";
const actions="Should I post the note to Alex’s profile without changing Taylor’s account?\n- Yes, post to Alex only\n- Hold the note pending contact correction";
// The record list describes all candidates. Only the explicit question
// supplies choices, even when the records have identical names.
const shared='202-555-0101',placeholder='Unconfirmed placeholder email';
const comparison='**Profile comparison**\n\nThree profiles share '+shared+':\n\n'
  +[a,b,placeholder+'.'].map((value,i)=>'- ['+(i===2?'Alex E':'Alex Example')+']('+link(i+1)+'): '+value).join('\n');
const options=[b,a].map(value=>'Alex Example: '+value);
const prompt='**Which primary email should I keep?**',question=prompt+'\n- '+options.join('\n- ');
const pending='The urgent escalation to the assigned advisor and OpsHub note are pending.';
// One record, multiple saved contacts. The question is a contact decision,
// not evidence of another person or of a completed change.
const singleLink='https://opshub.apps.opendoor.com/customers/00000000-0000-0000-0000-000000000001';
const thread='https://opendoor.enterprise.slack.com/archives/CTEST/p1234567890123456';
const singleName='Alex Taylor Example';
const singleAsk='Which email should I keep?\n- '+a+'\n- Enter a different email';
const singleResult='['+singleName+']('+singleLink+') has two saved phone numbers. The caller’s number is secondary.\n\n'
  +singleAsk.replace('?\n','?\n\n')+'\n\nThe advisor is confirmed as assigned. The [existing Final Offer thread]('+thread+') and OpsHub note remain pending.';
for(const route of ['xa-quick-slack','xa-notes','xa-admin-account-merge','agent-verification'])for(const structured of [false,true]){
  const id='single-'+route;
  const data={status:'partial',route,result:singleResult,
    ...(route==='xa-quick-slack'?{workflow_id:'flow',workflow:{stage:'needs_input',question:singleAsk}}
       :{needs_input:true,input_question:singleAsk,...(route==='xa-notes'?{notes_chat:caller}:{task_route:route,task_workflow_id:'flow'})})};
  if(structured)data.profile_review={version:1,route,request_id:id,workflow_id:route==='xa-notes'?caller.call_id:'flow',
    question:singleAsk,records:[{name:singleName,phones:[],email:a,link:singleLink}]};
  const frozen=JSON.stringify(data);
  runs=[{id,route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic contact review',data}];
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:980});await page.goto(origin);
    await page.waitForFunction(id=>requestRuns().has(id),id);
    await page.evaluate(({id,width})=>{document.documentElement.dataset.theme=width===1440?'dark':'light';showRequest(id)},{id,width});
    const panel=page.locator('#workflow-panel'),card=panel.locator('.profile-snapshot-row');
    assert.equal(await card.count(),1,route+' structured='+structured);
    assert.equal(await panel.locator('.profile-snapshot-count').innerText(),'1 profile');
    assert.equal(await card.locator('a').getAttribute('href'),singleLink);
    assert.match(await card.innerText(),/Alex Taylor Example/);
    assert.match(await card.innerText(),/alex@example\.invalid/);
    assert.match(await card.innerText(),/two saved phone numbers/i);
    assert.match(await card.innerText(),/caller’s number is secondary/i);
    assert.doesNotMatch(await card.innerText(),/not supplied|555-|merge/i);
    assert.equal(await card.locator('button').count(),0);
    const blocker=panel.locator('[data-workflow-blocker]');
    assert.equal(await blocker.locator('a').getAttribute('href'),thread);
    assert.match(await blocker.innerText(),/advisor is confirmed as assigned.*existing Final Offer thread.*OpsHub note remain pending/s);
    assert.doesNotMatch(await blocker.innerText(),/https:|Alex Taylor Example|Which email|secondary/);
    assert.deepEqual(await panel.locator('.reply-decision button').allTextContents(),[a,'Enter a different email']);
    assert.equal(await panel.locator('[aria-pressed=true]').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('.plain-response-text').textContent(),singleResult);
    if(route==='xa-quick-slack'&&!structured){
      const path=await artifactPath('one-profile-'+width+'.png');
      await panel.screenshot({path});console.log('Preview: '+path);
    }
    await panel.getByRole('button',{name:'Enter a different email',exact:true}).click();
    assert.equal(await panel.locator('.reply-decision input:visible').count(),1);
    assert.equal(await page.evaluate(id=>JSON.stringify(requestRuns().get(id).data),id),frozen);
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await card.count(),1);
  }
}
// Same supplied phone, two different decisions: one account with extra
// contacts or a separate unnamed record. No contact inferred from a choice.
for (const merge of [false,true]) for (const structured of [false,true]) {
  const other=singleLink.slice(0,-1)+'2';
  const ask=merge ? ident : phone;
  const lead=merge ? 'Profile comparison:\n' : '';
  const body=lead+'Caller profile: [Alex Example]('+singleLink+'), '+a+', '+b+', +12025550101, 202-555-0102.'
    +(merge?'\nMatched profile: [No name saved]('+other+'), no email saved, 202-555-0101.':'');
  const why=merge?'Two profiles share this number.':'OpsHub contact cleanup pending.';
  const data={route:'xa-notes',status:'partial',notes_chat:caller,needs_input:true,input_question:ask,
    result:body+'\n\nWhy this surfaced: '+why+'\n\n'+ask,task_post_requested:true};
  if(structured)data.profile_review={version:1,request_id:'synthetic',route:data.route,workflow_id:caller.call_id,question:ask,
    records:[{name:'Alex Example',email:a,phones:['202-555-0101','202-555-0102'],link:singleLink},
      ...(merge?[{name:'',email:'',phones:[shared],link:other}]:[])]};
  await page.evaluate(data=>displayRunResult(data,1),data);
  const panel=page.locator('#workflow-panel'),cards=panel.locator('.profile-snapshot-row');
  assert.equal(await cards.count(),merge?2:1);
  assert.deepEqual(await cards.locator('a').evaluateAll(links=>links.map(link=>link.href)),merge?[singleLink,other]:[singleLink]);
  const first=await cards.first().innerText();
  for(const value of ['Caller profile',a,b,'+12025550101','202-555-0102'])assert.ok(first.includes(value),first);
  if(merge)assert.match(await cards.last().innerText(),/Matched profile[\s\S]*No name saved[\s\S]*no email saved/i);
  const blocker=await panel.locator('[data-workflow-blocker]').innerText();
  assert.ok(blocker.includes(why),blocker);
  assert.doesNotMatch(blocker,/Alex Example|example\.invalid|555-|No name saved/);
  assert.equal(await panel.locator('[aria-pressed=true]').count(),0);
  if(structured) {
    const path=await artifactPath(merge?'distinct-profiles.png':'one-cleanup.png');
    await panel.screenshot({path});console.log('Preview: '+path);
  }
}
// A saved lookup has a caller number, not a comparison. Never take a number
// from the latest unconnected lane, even if its warm session ID is the same.
for(const old of [false,true]){
  const ask=old?'What’s the agent’s name or OpsHub customer page link? No email is required.'
    :'How should I find this caller?\n\n- Recheck caller phone\n- Enter OpsHub customer link';
  const data={route:'xa-notes',status:'finished',needs_input:true,notes_chat:caller,task_post_requested:true,
    input_question:ask,result:old?ask:'Not posted. No matching customer found by phone.\n\n'+ask};
  runs=[{id:'origin',route:'xa-notes',state:'finished',createdAt:1,updatedAt:2,query:'+1 202-555-0101\nSynthetic caller. Post it.',data},
    {id:'follow',route:'xa-notes',state:'finished',createdAt:3,updatedAt:4,query:'No primary email is available for this caller.',data},
    {id:'different',route:'xa-notes',state:'finished',createdAt:5,updatedAt:6,query:'+1 202-555-0199\nSynthetic caller.',
      data:{...data,notes_chat:{...caller,call_id:'different'}}}];
  await page.goto(origin);await page.waitForFunction(()=>requestRuns().has('follow'));
  await page.evaluate(()=>showRequest('follow'));
  const panel=page.locator('#workflow-panel');
  assert.match(await panel.innerText(),/Original caller phone\s*\+1 202-555-0101/);
  assert.doesNotMatch(await panel.innerText(),/0199|primary email|agent’s name|Account merge|contact cleanup/);
  assert.equal(await panel.locator('.profile-snapshot-row').count(),0);
  assert.deepEqual(await panel.locator('#workflow-buttons button').allTextContents(),['Recheck caller phone','Enter OpsHub customer link']);
  await panel.getByRole('button',{name:'Enter OpsHub customer link',exact:true}).click();
  assert.ok(await panel.locator('input:focus,textarea:focus').count());
}
// A contact decision opens the same review even without a second candidate,
// an email question, or a record link. Never invent a person for a task.
for(const [intro,ask,count] of [
  ['Alex Taylor Example has two saved phone numbers. The caller’s number is secondary.',singleAsk,1],
  ['OpsHub contact cleanup pending.','Which phone type is correct?\n- Mobile\n- Home',0],
  ['Admin account merge pending.','Which field needs correction?\n- Name\n- Phone',0],
  ['['+singleName+']('+singleLink+') needs contact cleanup.','Please provide the corrected phone number.',1],
]){
  const data={route:'xa-quick-slack',status:'partial',workflow_id:'single',workflow:{stage:'needs_input',question:ask},
    result:intro+'\n\n'+ask+'\n\nThe note is pending.'};
  await page.evaluate(data=>displayRunResult(data,1),data);
  assert.equal(await page.locator('#workflow-panel').getAttribute('data-profile-review'),'true');
  assert.equal(await page.locator('.profile-snapshot-row').count(),count,intro);
}
// Provider facts survive entirely different explanatory prose; only explicit
// answers are actionable. Scope mismatches must not leak another call's cards.
for(const route of ['xa-quick-slack','xa-notes','xa-admin-account-merge','agent-verification']){
  const id='state-'+route,ask='Which email do you want?\n- '+b+'\n- '+a;
  const records=[a,b,''].map((email,i)=>({email,name:'Alex Example',phones:[shared],
    link:'https://opshub.apps.opendoor.com/customers/00000000-0000-0000-0000-00000000000'+i}));
  const data={status:'partial',route,needs_input:true,input_question:ask,result:'Review the details. Posting is pending.',
    ...(route==='xa-quick-slack'?{workflow_id:'flow',workflow:{stage:'needs_input',question:ask}}
      :route==='xa-notes'?{notes_chat:caller}:{task_route:route,task_workflow_id:'flow'}),
    profile_review:{version:1,route,request_id:id,workflow_id:route==='xa-notes'?caller.call_id:'flow',question:ask,records}};
  runs=[{id,route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic comparison',data}];
  await page.goto(origin);await page.waitForFunction(id=>requestRuns().has(id),id);
  await page.evaluate(id=>showRequest(id),id);
  const cards=page.locator('.profile-snapshot-row');
  assert.equal(await cards.count(),3,route);
  assert.deepEqual(await cards.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href)),[records[1].link,records[0].link,records[2].link]);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[b,a]);
  assert.equal(await cards.locator('button').count(),0);
  for(const changed of [{workflow_id:'different'},{request_id:'different'},{route:'other'},{question:'Different question?'},
      {records:[records[0],records[0]]},{records:[records[0],{...records[1],link:'javascript:alert(1)'}]}]){
    await page.evaluate(data=>displayRunResult(data,1),{...data,request_id:id,profile_review:{...data.profile_review,...changed}});
    assert.equal(await cards.count(),0,route+' stale or untrusted data');
  }
}
for(const route of ['xa-quick-slack','xa-notes','xa-admin-account-merge','agent-verification']){
  const result=[comparison,question.replace('**\n','**\n\n'),pending].join('\n\n');
  const data={route,status:'partial',result,...(route==='xa-quick-slack'
    ?{workflow_id:'synthetic-escalation',workflow:{stage:'needs_input',question}}
    :{needs_input:true,input_question:question,...(route==='xa-notes'?{notes_chat:caller,task_post_requested:true}
      :{task_route:route,task_workflow_id:'synthetic-task'})})};
  runs=[{id:'subset',route,state:'finished',createdAt:10,updatedAt:20,query:'Synthetic comparison',data}];
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns().has('subset'));
  for(const width of [1440,1075,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(width=>{document.documentElement.dataset.theme=width===1075?'light':'dark';showRequest('subset')},width);
    const cards=page.locator('.profile-snapshot-row'),buttons=page.locator('#workflow-buttons > button');
    assert.equal(await cards.count(),3,route+' must keep the third, non-selectable record');
    assert.deepEqual(await cards.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href)),[link(2),link(1),link(3)]);
    assert.deepEqual(await cards.locator('strong').allTextContents(),['Alex Example','Alex Example','Alex E']);
    assert.deepEqual(await cards.locator('[data-contact="phone"] dd').allTextContents(),[shared,shared,shared]);
    assert.deepEqual(await cards.locator('[data-contact="email"] dd').allTextContents(),[b,a,placeholder]);
    assert.equal(await cards.locator('button').count(),0);
    assert.deepEqual(await buttons.allTextContents(),options);
    assert.deepEqual(await buttons.locator('[data-profile-number]').evaluateAll(nodes=>nodes.map(n=>n.dataset.profileNumber)),['01','02']);
    assert.equal(await page.locator('#workflow-buttons [aria-pressed="true"]').count(),0);
    assert.equal(await page.locator('#workflow-question').innerText(),'Which primary email should I keep?');
    assert.equal(await buttons.filter({hasText:placeholder}).count(),0);
    assert.equal((await page.locator('[data-workflow-blocker] pre').innerText()).trim(),pending);
    assert.equal(await page.locator('.plain-response-text').textContent(),result);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(route==='xa-quick-slack'&&width===1440){
      const path=await artifactPath('three-records-two-choices.png');
      await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    }
    await page.evaluate(data=>displayRunResult(data,1),data);
    assert.equal(await cards.count(),3);
    assert.deepEqual(await buttons.allTextContents(),options);
  }
}
await page.setViewportSize({width:1075,height:1100});
const probes=[
["relationship",narrative+"\n\n"+schedule,actions],
["reversed",intro+"\n"+linked,email.replace(a,"tmp").replace(b,a).replace("tmp",b)],
["unlinked identity",intro+"\n"+names,ident],
["unlinked plus phone","Two profiles:\n"+names.replace(a,a+", 202-555-0101").replace(b,b+", 202-555-0102"),email],
["phone only","Two profiles:\n- Alex Example: 202-555-0101\n- Alec Example: 202-555-0102",phone],
["normal login",roles,login],
["property link",roles+"\n\nProperty: https://opshub.example.invalid/property/synthetic",login],
["multi-line","Two logins.\n- Keeping:\n  "+a+"\n- Other login:\n  "+b,login],
["separate contacts","Profile comparison:\n- Caller profile: Alex Example, 202-555-0101, no email\n- Matched profile: Alex Example, "+b+", no phone",ident],
["unrelated source","Two profiles were found.\n\nEarlier recipients:\n"+names,email],
["unrelated source","Two profiles were found.\n\nEarlier recipients:\n"+linked,email],
["additional option",roles,login+"\n- Neither, use a different email"]];

for (const route of ["xa-notes","xa-admin-account-merge","agent-verification","xa-quick-slack"]) for (const [id,pre,ask] of probes) {
  const result=pre+"\n\n"+(id==="relationship"?ask.replace("?\n","?\n\n"):ask+"\n\nNote posting is pending.");
  const data={route,status:"partial",needs_input:true,input_question:ask,result,
    ...(route==="xa-notes"?{notes_chat:caller,task_post_requested:true}
      :route==="xa-quick-slack"?{workflow_id:"synthetic-escalation",workflow:{stage:"needs_input",question:ask}}
      :{task_route:route,task_workflow_id:"synthetic-task"})};
  runs=[{id:"fixture",route:data.route,state:"finished",createdAt:10,updatedAt:20,query:"Synthetic test",data}];
  await page.goto(origin);
  await page.waitForFunction(()=>requestRuns().has("fixture"));
  await page.evaluate(()=>{document.documentElement.dataset.theme="dark";showRequest("fixture")});
  const cards=page.locator(".profile-snapshot-row"), buttons=page.locator("#workflow-buttons button");
  const labels=ask.split("\n").slice(1).map(line=>line.slice(2));
  assert.deepEqual(await buttons.allTextContents(),labels,id);
  assert.equal(await cards.count(),id==="unrelated source"?0:2,id);
  assert.equal(await cards.locator('button').count(),0);
  assert.equal(await page.locator('.plain-response-text').textContent(),result);
  const visible=await page.locator('[data-workflow-blocker] pre').innerText();
  if(id!=="relationship")assert.ok(visible.includes("Note posting is pending."),id);
  if(id==="relationship"){
    assert.deepEqual(await cards.locator('strong').allTextContents(),["Alex","Taylor"]);
    assert.equal(await cards.locator('a,dd').count(),0);
    assert.match(visible,/both accounts unchanged/);assert.ok(visible.includes(schedule));
    assert.doesNotMatch(visible,/Should I post|Hold the note|Yes, post/);
    assert.match(await cards.nth(1).innerText(),/only|sole/i);
    const boxes=await buttons.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().y));
    assert.ok(boxes[0]<boxes[1],"Post/hold are actions, not per-person selectors");
    if(route==="xa-notes"){
      const path=await artifactPath("relationship.png");
      await page.locator('#workflow-panel').screenshot({path});console.log('Preview: '+path);
    }
    await page.setViewportSize({width:390,height:900});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.setViewportSize({width:1075,height:1100});
  } else if(id==="unrelated source")assert.ok(visible.includes("Earlier recipients:")&&visible.includes(a));
  else {
    if(id==="property link")assert.match(visible,/property\/synthetic/);
    if(id==="reversed")assert.deepEqual(await cards.locator('[data-contact=email] dd').allTextContents(),labels);
    if(id==="phone only")assert.deepEqual(await cards.locator('[data-contact=phone] dd').allTextContents(),labels);
    if(id==="unlinked plus phone")assert.equal(await cards.locator('[data-contact=phone] dd').count(),2);
    if(id==="separate contacts")assert.match((await cards.allTextContents()).join(" "),/no email.*no phone/);
    assert.doesNotMatch(visible,/example\.invalid@|@example\.invalid|202-555-01/,id);
  }
  await page.evaluate(data=>displayRunResult(data,1),data);
  assert.equal(await cards.count(),id==="unrelated source"?0:2,id+" fresh");
  assert.deepEqual(await buttons.allTextContents(),labels,id+" fresh labels");
}
for(const text of ["Earlier example:\n"+narrative,"> "+narrative,"```\n"+narrative+"\n```",
    narrative.replace("Taylor","Robin"),narrative.replace("only","possible"),narrative+"\n"+narrative]){
  const data={route:"xa-notes",status:"partial",notes_chat:caller,task_post_requested:true,needs_input:true,input_question:actions,result:text+"\n\n"+actions};
  await page.evaluate(data=>displayRunResult(data,1),data);
  assert.equal(await page.locator('.profile-snapshot').count(),0,"Uncertain or mismatched account evidence stays unprojected");
}
assert.deepEqual(errors,[]);
assert.equal(calls.filter(x=>x.path==="/api/run").length,0);
console.log("PASS: saved and fresh comparisons, exact choices, no submissions. Isolated browser ms:",Math.round(performance.now()-started));
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
