// Isolated real-browser controls, synthetic HTTP only. No Zendesk connection.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const requests=[],errors=[];let unavailable=false,outcome='confirmed',last=null;
const users=[
  {id:42,name:'Alex Agent',email:'alex@example.invalid',group_ids:[10]},
  {id:45,name:'Taylor Example',email:'taylor@example.invalid',group_ids:[11]},
  {id:46,name:'Morgan Example',email:'morgan@example.invalid',group_ids:[11,12]},
  {id:47,name:'Duplicate Example',email:'one@example.invalid',group_ids:[10]},
  {id:48,name:'Duplicate Example',email:'two@example.invalid',group_ids:[10]},
];
const field=(id,title,type='tagger')=>({id,title,type,required:false,editable:true,system:false,
  options:Array.from({length:25},(_,i)=>({value:'value_'+i,name:i===7?'In Contract::Document/Signing Requests':i===8?'Closed Home::Utilities':'Category::Option '+i}))});
const schema={form_name:'Synthetic form',fields:[field(101,'Agent disposition'),field(102,'Multiple categories','multiselect'),
  {...field(103,'Small list'),options:[{value:'yes',name:'Yes'},{value:'no',name:'No'}]},
  {...field(104,'Branch'),options:[{value:'show',name:'Show child'},{value:'hide',name:'Hide child'}]},field(105,'Child category'),field(106,'Follow-up reason')],
  conditions:[{parent_field_id:104,value:'show',child_fields:[{id:105,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]},
    {parent_field_id:101,value:'value_8',child_fields:[{id:106,is_required:false}]}],
  statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},{id:700,agent_label:'Solved',status_category:'solved',active:true}]};
const assignment=()=>({available:!unavailable,reason:'Assignment choices unavailable. Keep the current assignment or use Zendesk.',
  current:{group_id:10,assignee_id:42},groups:[{id:10,name:'Support'},{id:11,name:'Transactions'},{id:12,name:'Operations'}],users});
const context=()=>({subject:'Synthetic request',ticket_status:'open',schema,assignment:assignment(),email:{allowed:true,to:[],cc:[]},actor:{id:42,name:'Alex Agent'}});
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ticket-submit.css"><style>body{margin:16px;font-family:Arial}button{background:#0040E6;color:white}dialog input,dialog select{box-sizing:border-box}pre{white-space:pre-wrap} [hidden]{display:none!important}</style></head><body><div id="output"></div><div class="composer-area"></div><script src="/ticket-submit.js"></script><script>
window.view={route:'zendesk',ticket:'5123456',renderedTicket:'5123456',version:1};
window.render=(guidance='No reply recommended. Assign to Taylor Example to arrange the requested action.')=>{
  view={...view,version:view.version+1};document.querySelector('#output').replaceChildren();
  ['customer-reply','internal-note'].forEach((kind,i)=>{const card=document.createElement('div');card.className='copy-card';card.dataset.deliverable=kind;const pre=document.createElement('pre');pre.textContent=i?'Assigned to Taylor Example to arrange the requested action.':guidance;card.append(pre);document.querySelector('#output').append(card)});
};render();
window.controller=TicketSubmit.create({document,current:()=>view,request:async body=>{
  const response=await fetch('/api/zendesk-submit',{method:'POST',body:JSON.stringify(body)});return response.json();
}});</script></body></html>`;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/zendesk-submit'){
    let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);requests.push(body);let data;
    if(body.action==='options')data={ticket_id:body.ticket_id,context:context(),values:{},system_values:{status:'open',custom_status_id:600},saved_actions:[]};
    else if(body.action==='prepare'){
      const a=body.selection.assignment;
      data=last={ticket_id:body.ticket_id,state:'ready',approval_id:'synthetic-approval',expires_at:Date.now()/1000+300,
        body:body.selection.body,mode:body.selection.mode,selection:body.selection,context:context(),
        plan:{status:body.selection.status,review_fields:[],...(a?{assignment:{...a,group_name:assignment().groups.find(g=>g.id===a.group_id).name,assignee_name:users.find(u=>u.id===a.assignee_id)?.name||'Unassigned'}}:{})}};
    }else if(body.action==='submit'||body.action==='verify')data={...last,state:body.action==='verify'?'confirmed':outcome};
    else data={actions:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  if(!['/ticket-submit.js','/ticket-submit.css'].includes(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',(path.endsWith('.js')?'text/javascript':'text/css')+'; charset=utf-8');res.end(await readFile(new URL('..'+path,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1200,height:850}});page.on('pageerror',e=>errors.push(e.message));
  const count=action=>requests.filter(r=>r.action===action).length;
  const load=async guidance=>{
    if(guidance!==undefined)await page.evaluate(guidance=>render(guidance),guidance);
    await page.waitForFunction(()=>document.querySelector('[data-submit-status]')?.textContent.startsWith('Ticket details loaded'));
    await page.getByRole('button',{name:'Disposition',exact:true}).click();
    assert.equal(await page.locator('[data-submit-assignment]').evaluate(n=>n.open),false,'Team / person stays visible in a compact row until expanded');
    if(process.env.TICKET_ASSIGNMENT_SCREENSHOT)await page.screenshot({path:process.env.TICKET_ASSIGNMENT_SCREENSHOT.replace('.png','-compact.png')});
    await page.locator('[data-submit-assignment] > summary').click();
  };
  const choose=async(label,query,name)=>{
    await page.getByRole('combobox',{name:label,exact:true}).fill(query);
    const option=page.getByRole('listbox',{name:label+' choices',exact:true}).getByRole('option',{name,exact:true});
    try{await option.click({timeout:5000});}catch(error){
      console.log(await page.evaluate(()=>({dialog:document.querySelector('#ticket-disposition')?.open,focus:document.activeElement?.outerHTML})));
      await page.screenshot({path:'/tmp/router-assignment-failure.png'});throw error;
    }
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await load();
  assert.equal(await page.getByRole('combobox',{name:'Ticket status',exact:true}).evaluate(n=>n.tagName),'SELECT');
  assert.equal(await page.getByLabel('Small list',{exact:true}).evaluate(n=>n.tagName),'SELECT');
  assert.equal(await page.getByRole('combobox',{name:'Agent disposition',exact:true}).evaluate(n=>n.tagName),'INPUT');
  assert.equal(await page.locator('.ticket-assignment-team').evaluate(n=>n.open),false,'Team stays secondary');
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).inputValue(),'Support / Alex Agent · alex@example.invalid');
  assert.match(await page.locator('[data-submit-assignment]').textContent(),/Current: Support \/ Alex Agent/);
  assert.equal(count('prepare'),0);assert.equal(count('submit'),0);

  const search=page.getByRole('combobox',{name:'Agent disposition',exact:true});
  await search.click();
  assert.equal(await search.inputValue(),'','Click starts an empty search without deleting the saved choice');
  assert.equal(await search.getAttribute('aria-activedescendant'),null,'Opening an empty query does not suggest or choose a value');
  const before=await page.locator('.ticket-disposition-scroll').evaluate(n=>({top:n.scrollTop,height:n.scrollHeight}));
  await page.keyboard.type('option');
  const highlighted=async control=>{
    const id=await control.getAttribute('aria-activedescendant');
    return id?await page.locator('#'+id).textContent():null;
  };
  assert.equal(await highlighted(search),'Category › Option 0','Typing immediately highlights the first filtered match');
  assert.equal(await page.locator('select[data-field-id="101"]').inputValue(),'','Highlighting does not commit a value');
  await page.keyboard.press('ArrowDown');assert.equal(await highlighted(search),'Category › Option 1','Down moves from the suggested match to the next result');
  await page.keyboard.press('ArrowUp');assert.equal(await highlighted(search),'Category › Option 0');
  await page.keyboard.press('ArrowUp');assert.equal(await highlighted(search),'Category › Option 24','Up wraps within the filtered results');
  await page.keyboard.type(' 2');assert.equal(await highlighted(search),'Category › Option 2','Further typing resets the suggestion to the first new match');
  assert.deepEqual(await page.locator('.ticket-disposition-scroll').evaluate(n=>({top:n.scrollTop,height:n.scrollHeight})),before,'Filtering never grows or scrolls the form');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(),'Choose…','Cancelled search restores the saved selection');
  await search.click();
  const browseTop=await page.locator('.ticket-disposition-scroll').evaluate(n=>n.scrollTop);
  const browseList=page.getByRole('listbox',{name:'Agent disposition choices',exact:true});
  await browseList.hover();await page.mouse.wheel(0,160);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Agent disposition choices"]').scrollTop>0);
  assert.equal(await page.locator('.ticket-disposition-scroll').evaluate(n=>n.scrollTop),browseTop,'Wheel browsing scrolls only choices, not the form');
  await page.keyboard.press('Escape');
  await search.fill('signing contract');
  assert.equal(await page.getByRole('listbox',{name:'Agent disposition choices',exact:true}).getByRole('option').count(),1,'All search words match anywhere in the hierarchy');
  const active=await search.getAttribute('aria-activedescendant');assert(active);
  assert.equal(await page.locator('#'+active).textContent(),'In Contract › Document/Signing Requests');
  await search.dispatchEvent('keydown',{key:'Enter',isComposing:true});
  assert.equal(await search.getAttribute('aria-expanded'),'true','IME confirmation must not choose the suggested result');
  assert.equal(await page.locator('select[data-field-id="101"]').inputValue(),'');
  await page.keyboard.press('Enter');assert.equal(await search.inputValue(),'In Contract › Document/Signing Requests');
  assert.equal(count('prepare'),0,'Direct Enter chooses locally without opening review');assert.equal(count('submit'),0);
  await page.locator('#ticket-disposition-title').click();
  await search.click();assert.equal(await search.inputValue(),'','Reopening a prefilled choice starts fresh');
  await page.keyboard.type('utilities');
  assert.equal(await browseList.getByRole('option').count(),1,'Typing does not append to the previous selected label');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(),'In Contract › Document/Signing Requests');
  await search.fill('not a real choice');assert.match(await search.locator('..').locator('.ticket-choice-count').textContent(),/No matches/);
  assert.equal(await highlighted(search),null,'No-match searches clear the earlier suggestion');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('select[data-field-id="101"]').inputValue(),'value_7','Enter without a match cannot invent a value');
  await page.keyboard.press('Tab');assert.equal(await search.inputValue(),'In Contract › Document/Signing Requests','Free text is not a disposition');
  await search.fill('utilities');await page.keyboard.press('Tab');
  assert.equal(await search.inputValue(),'In Contract › Document/Signing Requests','Tab does not commit a highlighted suggestion');
  await search.fill('utilities');await page.keyboard.press('Escape');
  assert.equal(await page.locator('#ticket-disposition').evaluate(n=>n.open),true,'First Escape cancels list search, not the dialog');
  assert.equal(await search.inputValue(),'In Contract › Document/Signing Requests');
  await search.evaluate(n=>window.retainedDisposition=n);
  await search.fill('utilities');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');assert.equal(await search.inputValue(),'Closed Home › Utilities');
  assert.equal(await search.evaluate(n=>n===window.retainedDisposition),true,'Conditional updates do not replace the picker being used');
  assert.equal(await search.evaluate(n=>n===document.activeElement),true,'Conditional fields retain focus on the selected parent instead of jumping to the top');
  assert.equal(await page.getByRole('combobox',{name:'Follow-up reason',exact:true}).count(),1);
  assert.equal(await search.getAttribute('aria-expanded'),'false','Restoring focus does not reopen the selected list');

  await page.getByRole('combobox',{name:'Multiple categories',exact:true}).fill('signing');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('select[data-field-id="102"]').evaluate(n=>[...n.selectedOptions].map(o=>o.value).join(',')),'value_7','Multi-select accepts the typed suggestion with Enter too');
  await choose('Multiple categories','utilities','Closed Home › Utilities');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button',{name:'Remove Closed Home › Utilities',exact:true}).count(),1);
  await page.getByRole('button',{name:'Remove Closed Home › Utilities',exact:true}).click();
  assert.equal(await page.locator('select[data-field-id="102"]').evaluate(n=>[...n.selectedOptions].map(o=>o.value).join(',')),'value_7');
  await page.getByLabel('Branch',{exact:true}).evaluate(n=>window.retainedBranch=n);
  await page.getByLabel('Branch',{exact:true}).selectOption('show');
  assert.equal(await page.getByLabel('Branch',{exact:true}).evaluate(n=>n===window.retainedBranch),true,'Native conditional pickers stay mounted too');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await choose('Child category','utilities','Closed Home › Utilities');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  await page.getByLabel('Branch',{exact:true}).selectOption('hide');
  assert.equal(await page.getByRole('combobox',{name:'Child category',exact:true}).count(),0);

  await page.getByRole('combobox',{name:'Assignee',exact:true}).fill('Taylor');
  assert.match(await highlighted(page.getByRole('combobox',{name:'Assignee',exact:true})),/Taylor Example/);
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).inputValue(),'Transactions / Taylor Example · taylor@example.invalid','Person search supports direct Enter without an arrow');
  assert.equal(count('prepare'),0);assert.equal(count('submit'),0);
  await page.getByRole('button',{name:'Keep current assignment',exact:true}).click();
  await page.getByRole('button',{name:'Use recommendation',exact:true}).click();
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).inputValue(),'Transactions / Taylor Example · taylor@example.invalid');
  assert.match(await page.locator('[data-submit-assignment]').textContent(),/Proposed: Transactions \/ Taylor Example/);
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).evaluate(n=>n===document.activeElement),true);
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).getAttribute('aria-expanded'),'false','Applying a person recommendation leaves the selected person visible, not an empty reopened search');
  assert.equal(count('submit'),0,'Accepting recommendation only changes local choices');
  const internal=await page.locator('#output .copy-card pre').nth(1).textContent();
  assert.equal(internal,'Assigned to Taylor Example to arrange the requested action.');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  const prepared=requests.filter(r=>r.action==='prepare').at(-1).selection;
  assert.deepEqual(prepared.assignment,{group_id:11,assignee_id:45});assert.equal(prepared.body,internal);
  assert.equal(prepared.fields['101'],'value_8');assert.equal(prepared.fields['105'],undefined,'Hidden child values are never submitted');
  assert.match(await page.locator('#ticket-submit-review').textContent(),/Taylor Example/);assert.equal(count('submit'),0);
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  await choose('Assignee','Morgan','Transactions, Operations / Morgan Example · morgan@example.invalid');
  // Current proposed team is valid for Morgan, so it is deliberately retained.
  await page.getByRole('button',{name:'Keep current assignment',exact:true}).click();
  await choose('Assignee','Morgan','Transactions, Operations / Morgan Example · morgan@example.invalid');
  assert.equal(await page.locator('.ticket-assignment-team').evaluate(n=>n.open),true,'Multiple possible teams require an explicit choice');
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  const teamSearch=page.getByRole('combobox',{name:'Team',exact:true});
  assert.equal(await teamSearch.evaluate(n=>n===document.activeElement),true,'The visible team control receives focus, not its hidden select');
  assert.equal(await teamSearch.getAttribute('aria-expanded'),'false','Requesting a team does not open another search automatically');
  await teamSearch.click();await page.keyboard.type('Operations');
  const teamTop=await page.locator('.ticket-disposition-scroll').evaluate(n=>n.scrollTop);
  await page.getByRole('listbox',{name:'Team choices',exact:true}).getByRole('option',{name:'Operations',exact:true}).click();
  assert.equal(await teamSearch.inputValue(),'Operations','The chosen team stays visible');
  assert.equal(await teamSearch.evaluate(n=>n===document.activeElement),true,'Team selection keeps focus on Team');
  assert.equal(await page.locator('.ticket-assignment-team').evaluate(n=>n.open),true,'Choosing a team does not collapse the field underneath the pointer');
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).inputValue(),'Transactions, Operations / Morgan Example · morgan@example.invalid','Choosing a team preserves the selected person');
  assert.equal(await page.getByRole('listbox').filter({visible:true}).count(),0,'Choosing a team never reopens the assignee list');
  assert.equal(await page.locator('.ticket-disposition-scroll').evaluate(n=>n.scrollTop),teamTop,'Choosing a team preserves the form scroll position');
  assert.equal(count('submit'),0,'Resolving the team is only a local selection');
  // Search by the team name inside a person's verified memberships, then
  // resolve that person's multiple-team destination without clearing them.
  await page.getByRole('button',{name:'Keep current assignment',exact:true}).click();
  await choose('Assignee','Operations','Transactions, Operations / Morgan Example · morgan@example.invalid');
  await teamSearch.click();await page.keyboard.type('Operations');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  assert.equal(await teamSearch.inputValue(),'Operations');
  assert.equal(await teamSearch.getAttribute('aria-expanded'),'false');
  assert.match(await page.locator('[data-submit-assignment] > summary').textContent(),/Operations \/ Morgan Example/);
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  assert.deepEqual(requests.filter(r=>r.action==='prepare').at(-1).selection.assignment,{group_id:12,assignee_id:46});
  outcome='unconfirmed';await page.locator('[data-submit-approve]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Outcome uncertain'));
  assert.equal(await page.getByRole('button',{name:'Verify submission outcome',exact:true}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Review submission',exact:true}).isVisible(),false);
  assert.doesNotMatch(await page.locator('[data-submit-status]').textContent(),/Assignment saved/);
  await page.getByRole('button',{name:'Verify submission outcome',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Assignment saved'));
  assert.equal(count('submit'),1,'Verification does not replay the write');

  await load('No reply recommended. Assign to Duplicate Example.');
  assert.equal(await page.getByRole('button',{name:'Use recommendation',exact:true}).count(),0,'Duplicate names are not guessed');
  await choose('Assignee','two@','Support / Duplicate Example · two@example.invalid');
  await page.getByRole('button',{name:'Review submission',exact:true}).click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(requests.filter(r=>r.action==='prepare').at(-1).selection.assignment.assignee_id,48,'Email distinguishes duplicate names');
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  for(const [width,height,theme] of [[1200,850,'light'],[844,390,'light'],[390,640,'light'],[390,640,'dark']]){
    await page.setViewportSize({width,height});
    await page.evaluate(theme=>document.documentElement.style.cssText=theme==='dark'?'--surface:#21201F;--surface-warm:#403E3C;--text-strong:#FFFFFF;--text-body:#FAF8F7;--text-muted:#DEDAD7;--border-strong:#736D68;--surface-selected:#051A44;':'',theme);
    await page.getByRole('combobox',{name:'Assignee',exact:true}).fill('example');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('#ticket-disposition').evaluate(n=>n.scrollWidth>n.clientWidth),false);
    assert.equal(await page.getByRole('listbox',{name:'Assignee choices',exact:true}).evaluate(n=>{
      const r=n.getBoundingClientRect(),scroll=n.closest('.ticket-disposition-scroll').getBoundingClientRect();return r.top>=scroll.top&&r.bottom<=scroll.bottom;
    }),true,'Floating results fit above the fixed footer without expanding the form');
    assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).evaluate(n=>{const r=n.getBoundingClientRect(),s=n.closest('.ticket-disposition-scroll').getBoundingClientRect();return r.top>=s.top&&r.bottom<=s.bottom+1;}),true,'Search input stays entirely above the pinned footer');
    if(process.env.TICKET_ASSIGNMENT_SCREENSHOT)await page.screenshot({path:process.env.TICKET_ASSIGNMENT_SCREENSHOT.replace('.png',`-${width}-${theme}.png`)});
    await page.keyboard.press('Escape');
  }
  // Detached controls from an old ticket cannot alter the retained new ticket.
  await page.evaluate(()=>window.oldChoice=document.querySelector('[aria-label="Assignee"]'));
  await load('No reply recommended. Assign to Taylor Example.');
  const oldPrepare=count('prepare');await page.evaluate(()=>{oldChoice.value='morgan';oldChoice.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(count('prepare'),oldPrepare);
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).inputValue(),'Support / Alex Agent · alex@example.invalid');
  await load('No reply recommended. Do not assign to Taylor Example.');
  assert.equal(await page.getByRole('button',{name:'Use recommendation',exact:true}).count(),0,'A negated assignment is not a recommendation');
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  unavailable=true;await load('No reply recommended. Keep current assignment.');
  assert.equal(await page.getByRole('combobox',{name:'Assignee',exact:true}).count(),0);
  assert.match(await page.locator('[data-submit-assignment]').textContent(),/unavailable/);
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true,'Directory failures do not block unchanged assignment');
  // Exercise the exact contact field from the reported interaction too.
  schema.fields.push({...field(107,'Disposition Point of Contact'),options:[
    {value:'general',name:'General/Misc/Other'},
    {value:'general_agent',name:'General Agent'},
    ...Array.from({length:8},(_,i)=>({value:'contact_'+i,name:'Contact '+i})),
  ]});
  await page.getByRole('button',{name:'Close disposition',exact:true}).click();
  await load('No reply recommended. Keep current assignment.');
  const contact=page.getByRole('combobox',{name:'Disposition Point of Contact',exact:true});
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  const beforeContact={prepare:count('prepare'),submit:count('submit')};
  await contact.click();await page.keyboard.type('gene');
  assert.equal(await highlighted(contact),'General/Misc/Other');
  await page.keyboard.press('ArrowDown');assert.equal(await highlighted(contact),'General Agent');
  await page.keyboard.press('ArrowUp');assert.equal(await highlighted(contact),'General/Misc/Other');
  await page.keyboard.press('Enter');
  assert.equal(await contact.inputValue(),'General/Misc/Other');
  assert.equal(await page.locator('select[data-field-id="107"]').inputValue(),'general');
  assert.equal(await contact.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
  await contact.click();await page.keyboard.type('gene');await page.keyboard.press('Enter');
  assert.equal(await contact.inputValue(),'General/Misc/Other','Contact also accepts typed matches directly without any arrow key');
  assert.deepEqual({prepare:count('prepare'),submit:count('submit')},beforeContact,'Choosing the contact does not review or submit');
  assert.deepEqual(errors,[]);
  console.log('PASS: type-to-highlight contact/disposition/person choices, direct Enter, arrow navigation, cancellation/IME/no-match safety, native short lists, keyboard/multi-select, exact assignee recommendation, explicit team ambiguity, reviewed changes, uncertain recovery, stale controls and mobile/dark layout.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
