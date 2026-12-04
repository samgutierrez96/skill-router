// Actual disposition form against synthetic HTTP only; no app state or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const requests=[];
let dispositionRevision='synthetic-rules-1',dispositionFields={},dispositionGate=null,dispositionValues=null;
const field=(id,title,options)=>({id,title,type:'tagger',required:true,system:false,editable:true,
  options:options.map(([value,name])=>({value,name}))});
const schema={form_id:10,form_name:'Synthetic support form',fields:[
  field(101,'Disposition contact',[['agent','Agent'],['seller','Seller'],['synthetic_misc','General/Misc/Other']]),
  field(102,'Agent disposition',[['resolved','Resolved'],['clarify','Clarify']]),
  field(104,'General disposition',[['synthetic_junk','Spam/Junk']])],
  conditions:[
    {parent_field_id:101,value:'agent',child_fields:[{id:102,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]},
    {parent_field_id:101,value:'synthetic_misc',child_fields:[{id:104,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]}],
  statuses:[{id:600,agent_label:'Open',status_category:'open',active:true},
    {id:700,agent_label:'Solved',status_category:'solved',active:true},
    {id:800,agent_label:'Pending',status_category:'pending',active:true}]};
const html='<!doctype html><html><body><div id="output"></div><div class="composer-area"></div><script src="/ticket-submit.js"></script></body></html>';
const server=createServer(async(req,res)=>{
  if(req.method==='GET'){
    if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
    if(req.url==='/ticket-submit.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../ticket-submit.js',import.meta.url)));return;}
    res.writeHead(404);res.end();return;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);requests.push({body});
  let data={status:'finished',ticket_id:body.ticket_id};
  if(body.action==='options')data={...data,disposition_autofill:true,disposition_source_revision:dispositionRevision,
    context:{stamp:'synthetic-stamp',ticket_status:'open',incoming_id:20,
      actor:{id:42},requester:{id:43},schema,
      assignment:{available:false,current:{},groups:[],users:[]},
      email:{allowed:true,to:[],cc:[],followers:[]},sms:{allowed:false}},
    values:dispositionValues||{'101':null,'102':null,'104':null,'105':null},system_values:{status:'open',custom_status_id:600},saved_actions:[]};
  else if(body.action==='recommend_disposition'){
    data={...data,form_id:10,stamp:'synthetic-stamp',fields:{...dispositionFields},
      reason:'Synthetic assessment-photo disposition.',source_revision:dispositionRevision};
    if(dispositionGate)await dispositionGate;
  }else if(body.action==='receipts')data.actions=[];
  else {res.writeHead(400);res.end(JSON.stringify({status:'error',message:'No mutations allowed in this fixture.'}));return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.evaluate(()=>{
    window.fixtureView={route:'zendesk',ticket:'5123456',renderedTicket:'5123456',version:1};
    window.fixtureController=TicketSubmit.create({document,current:()=>window.fixtureView,request:async payload=>{
      const response=await fetch('/fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();if(!response.ok)throw Error(data.message);return data;
    }});
  });
  const countAction=action=>requests.filter(row=>row.body.action===action).length;
  const render=async reply=>{
    await page.evaluate(reply=>{
      window.fixtureView.version++;
      const output=document.querySelector('#output');output.replaceChildren();
      for(const [index,text] of [reply,'Synthetic unsent internal note.'].entries()){
        const card=document.createElement('article');card.className='copy-card';
        card.dataset.deliverable=index?'internal-note':'customer-reply';
        const pre=document.createElement('pre');pre.textContent=text;card.append(pre);output.append(card);
      }
    },reply);
    await page.locator('[data-submit-prepare]').waitFor({state:'attached'});
  };
  const load=async()=>{
    await page.waitForFunction(()=>document.querySelector('[data-submit-load]')?.textContent==='Refresh details'
      &&!document.querySelector('[data-submit-load]').disabled&&document.querySelector('[aria-label="What to submit"]'));
    if(!await page.locator('#ticket-disposition').evaluate(node=>node.open))await page.locator('[data-ticket-disposition]').click();
  };
  const beforePartialSubmit=0,beforePartialPrepare=0;
  // Source-only corrections invalidate automatic advice, not the operator's
  // choices or either draft. Refresh is read-only and bounded per revision.
  schema.fields.find(f=>f.id===102).options.push({value:'synthetic_agent_assessment',name:'Assessment'});
  schema.fields.push(field(105,'Seller disposition',[['synthetic_seller_assessment','Assessment']]));
  schema.conditions.push({parent_field_id:101,value:'seller',child_fields:[{id:105,is_required:true,required_on_statuses:{type:'ALL_STATUSES'}}]});
  dispositionFields={'101':'synthetic_misc'};
  await render('Synthetic assessment-photo submission problem.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  const frozenDrafts=await page.locator('.copy-card pre').allTextContents();
  let beforeRevision=countAction('recommend_disposition');
  dispositionRevision='synthetic-rules-2';dispositionFields={'101':'agent','102':'synthetic_agent_assessment'};
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Agent disposition"]')?.value==='synthetic_agent_assessment');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent','Source revision replaces the stale automatic General contact');
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'A new source revision earns exactly one fresh suggestion');
  const revisedRequest=requests.filter(r=>r.body.action==='recommend_disposition').at(-1).body;
  assert.deepEqual(revisedRequest.current_fields,{},'Old automatic choices are not misrepresented as operator decisions');
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'An unchanged revision reuses the completed automatic proposal');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'synthetic_agent_assessment');
  // Editing a suggested child accepts its parent branch as a manual choice.
  await page.getByLabel('Agent disposition',{exact:true}).selectOption('clarify');
  await page.getByLabel('What to submit',{exact:true}).selectOption('internal_note');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('800');
  dispositionRevision='synthetic-rules-3';dispositionFields={'101':'seller','105':'synthetic_seller_assessment'};
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();await load();
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent','A manual child keeps its compatible parent even after a source edit');
  assert.equal(await page.getByLabel('Agent disposition',{exact:true}).inputValue(),'clarify');
  assert.equal(await page.getByLabel('What to submit',{exact:true}).inputValue(),'internal_note');
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'800');
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'Complete manual choices need no model retry');
  // A manually chosen parent may still receive a supported blank child.
  await page.getByLabel('Disposition contact',{exact:true}).selectOption('seller');
  dispositionRevision='synthetic-rules-4';dispositionFields={'105':'synthetic_seller_assessment'};
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Seller disposition"]')?.value==='synthetic_seller_assessment');
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'seller');
  assert.deepEqual(requests.filter(r=>r.body.action==='recommend_disposition').at(-1).body.current_fields,{'101':'seller'},'Only the manual visible branch is sent as current choices');
  assert.deepEqual(await page.locator('.copy-card pre').allTextContents(),frozenDrafts,'Source refresh cannot edit customer or internal-note text');
  assert.equal(countAction('submit'),beforePartialSubmit);assert.equal(countAction('prepare'),beforePartialPrepare,'Guidance refresh never opens approval or submits');
  // A late proposal from the previous options/source generation cannot win.
  let releaseOldRevision;dispositionGate=new Promise(resolve=>releaseOldRevision=resolve);
  dispositionRevision='synthetic-rules-5';dispositionFields={'101':'synthetic_misc'};
  await render('Synthetic source correction during an automatic proposal.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggest]').disabled);
  dispositionGate=null;dispositionRevision='synthetic-rules-6';dispositionFields={'101':'agent','102':'synthetic_agent_assessment'};
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Agent disposition"]')?.value==='synthetic_agent_assessment');
  const oldResponse=page.waitForResponse(async response=>response.url().endsWith('/fixture')
    &&(await response.json()).source_revision==='synthetic-rules-5');
  releaseOldRevision();await oldResponse;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent','An old response cannot restore the stale fallback');
  // A new unresolved suggestion clears stale auto choices and stays bounded.
  dispositionRevision='synthetic-rules-7';dispositionFields={};beforeRevision=countAction('recommend_disposition');
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('No supported disposition'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'','Uncertainty under current guidance cannot retain old automatic choices');
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'Unresolved new guidance does not create a retry loop');
  assert.equal(countAction('submit'),beforePartialSubmit);assert.equal(countAction('prepare'),beforePartialPrepare);

  // A substantive reply can supersede even a complete saved classification.
  // The fixture supplies a proposal, not a Router-owned business classifier.
  dispositionValues={'101':'synthetic_misc','104':'synthetic_junk','102':null,'105':null};
  dispositionFields={'101':'agent','102':'resolved'};
  beforeRevision=countAction('recommend_disposition');
  await render('Synthetic follow-up adds a substantive request after an earlier answer.');await load();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Agent disposition"]')?.value==='resolved');
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'A complete saved chain is reassessed once for the new draft');
  assert.deepEqual(requests.filter(r=>r.body.action==='recommend_disposition').at(-1).body.current_fields,{},'Saved ticket values do not become operator locks');
  assert.equal(await page.locator('select[aria-label="General disposition"]').count(),0,'The old dependent branch is hidden');
  const replyDrafts=await page.locator('.copy-card pre').allTextContents();
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();await load();
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent');
  assert.equal(countAction('recommend_disposition'),beforeRevision+1,'An unchanged complete suggestion is not repeatedly generated');
  assert.deepEqual(await page.locator('.copy-card pre').allTextContents(),replyDrafts,'Reclassification cannot edit either unsent draft');

  // Selecting the already-saved value is still a new manual decision. A late
  // proposal must not miss it merely because the effective values are equal.
  let releaseSaved;dispositionGate=new Promise(resolve=>releaseSaved=resolve);
  await render('Synthetic follow-up while the operator reviews a saved classification.');await load();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggest]').disabled);
  await page.getByLabel('General disposition',{exact:true}).selectOption('synthetic_junk');
  dispositionGate=null;releaseSaved();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('selections changed'));
  assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'synthetic_misc','A manual child accepts and locks its saved parent');
  assert.equal(await page.getByLabel('General disposition',{exact:true}).inputValue(),'synthetic_junk');
  dispositionFields={'101':'synthetic_misc','104':'synthetic_junk'};
  await page.getByRole('button',{name:'Suggest full disposition',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-disposition-suggestion-status]').textContent.includes('filled in below'));
  assert.deepEqual(requests.filter(r=>r.body.action==='recommend_disposition').at(-1).body.current_fields,
    {'101':'synthetic_misc','104':'synthetic_junk'},'A manual child carries its compatible persisted parent as an explicit selection');
  beforeRevision=countAction('recommend_disposition');dispositionRevision='synthetic-rules-8';
  await page.getByRole('button',{name:'Refresh details',exact:true}).click();await load();
  assert.equal(countAction('recommend_disposition'),beforeRevision,'Complete manual selections stay locked across guidance refreshes');
  assert.equal(countAction('submit'),beforePartialSubmit);assert.equal(countAction('prepare'),beforePartialPrepare);

  // Only an explicit Review click hands proposed visible changes to validation.
  // This fixture rejects preparation: it cannot issue an approval or submit.
  dispositionFields={'101':'agent','102':'resolved'};
  await render('Synthetic reply ready for an explicit review of the reclassification.');await load();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Agent disposition"]')?.value==='resolved');
  const reviewRequest=page.waitForRequest(request=>request.method()==='POST'&&request.postDataJSON()?.action==='prepare');
  await page.locator('[data-submit-prepare]').click();await reviewRequest;
  assert.deepEqual(requests.find(r=>r.body.action==='prepare').body.selection.fields,{'101':'agent','102':'resolved'},
    'Explicit review carries the proposed new branch, not the obsolete hidden dependent value');
  assert.equal(countAction('prepare'),1);assert.equal(countAction('submit'),0);
  schema.fields.find(f=>f.id===102).options.pop();schema.fields.pop();schema.conditions.pop();

  assert.deepEqual(errors,[]);
  assert.equal(requests.filter(row=>!['options','recommend_disposition','receipts','prepare'].includes(row.body.action)).length,0);
  console.log('PASS: replies can reclassify saved dispositions; manual choices, drafts and stale guards survive; only explicit review carries the new visible branch; no approval or submission.');
}finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
