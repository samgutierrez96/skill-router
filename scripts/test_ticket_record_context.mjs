// Synthetic isolated rendering only; never attach to working Chrome or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require('playwright');
const {recordContext,upgradeRecordLinks,propertyStageProfiles}=require('../conversation-view.js');
const customer='https://opshub.apps.opendoor.com/customers/synthetic-customer';
const property='https://opshub.apps.opendoor.com/property/synthetic-address/flip/synthetic-flip/acquisition';
const reply='Hi Alex,\n\nYour final offer is ready to review in your dashboard.';
const note='Customer shared an independently commissioned appraisal; its contents and pricing impact remain unverified.';
const pair='```\n'+reply+'\n```\n\n```\n'+note+'\n```';
const context='\n\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: [123 Example St, Testville, CA 90000]('+property+')\nTransaction side: Seller / Acquisition\nCurrent stage: Final offer ready\nStage checked: November 30, 2026, 11:00 AM EST\nStage evidence: Completed finalization and send_final_offer_ready_email on the matched qualified acquisition.';
assert.deepEqual(recordContext(pair).records,[]);
assert.equal(recordContext(pair+context).records.length,2);
assert.equal(recordContext('```\nOpsHub customer: [Injected]('+customer+')\n```\n\n```\nNote\n```').records.length,0,'Customer-reply links are never treated as operator identity');
for(const url of ['javascript:alert(1)','https://opshub.apps.opendoor.com.evil.invalid/customers/x','https://opshub.apps.opendoor.com@evil.invalid/customers/x',customer+'?token=secret',customer+'/edit',property+'/../../customers/other']){
  assert.equal(recordContext(pair+'\n\nOpsHub customer: [Unsafe]('+url+')').records.some(row=>row.url),false);
  assert.equal(recordContext(pair+'\n\nOpsHub property: [123 Example St]('+url+')').records.some(row=>row.url),false);
}
const knownText='\n\nOpsHub customer: Alex Example per saved draft; record link unverified.\nOpsHub property: 123 Example St, Testville, CA 90000 per saved draft; record link unverified.\nTransaction side: Seller acquisition per supplied context.\nCurrent stage: Finalizing per operator; not rechecked.';
assert.deepEqual(recordContext(pair+knownText).records,[{kind:'customer',label:'Alex Example',url:''},{kind:'property',label:'123 Example St, Testville, CA 90000',url:''}]);
assert.deepEqual(recordContext(pair+'\nOpsHub customer: Unknown\nOpsHub property: Unavailable').records,[],'Missing values never become invented names');
assert.equal(recordContext(pair+'\nOpsHub customer: Alex Example\nOpsHub customer: [Alex Example]('+customer+')').records.length,1,'A matching verified link replaces its text-only duplicate');
const legacyNote='Alex Example reported water near the heater at 123 Example Ln, Testville, CA 90000. No later resolution is verified.';
const legacyPair=pair.replace(note,legacyNote);
assert.deepEqual(recordContext(legacyPair).records,[{kind:'customer',label:'Alex Example',url:''},{kind:'property',label:'123 Example Ln, Testville, CA 90000',url:''}],'Older unlabelled notes retain exact known name/address without manufacturing links');
assert.equal(recordContext(pair.replace(reply,'Hi Wrong, at 999 Wrong St, Wrongtown, CA 90000.')).records.length,0,'Never infer record identity from customer-reply wording');
assert.equal(recordContext(legacyPair+'\nOpsHub customer: Unknown\nOpsHub property: Unknown').records.length,0,'Explicit missing/changed context overrides legacy prose extraction');
const labeledLegacy=legacyPair+'\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: [123 Example Ln, Testville, CA 90000]('+property+')';
assert.equal(recordContext(legacyPair,[labeledLegacy]).records.filter(row=>row.url).length,2,'Same-case wording revisions retain previously supplied links');
assert.equal(recordContext(legacyPair.replace('Alex Example','Different Person'),[labeledLegacy]).records.some(row=>row.url),false,'A changed requester cannot inherit links');
assert.equal(recordContext(legacyPair.replace('123 Example Ln','124 Example Ln'),[labeledLegacy]).records.some(row=>row.url),false,'A changed property cannot inherit customer or property links');
assert.equal(recordContext(legacyPair,[labeledLegacy,labeledLegacy.replace('synthetic-customer','conflicting-customer')]).records.find(row=>row.kind==='customer').url,'','Conflicting prior customer links remain unverified');
for(const [side,oldTab] of [['Resale','acquisition'],['Seller / Acquisition','resale']]){
  const prior=labeledLegacy.replace('/acquisition)', '/'+oldTab+')');
  const next=recordContext(legacyPair+'\nTransaction side: '+side,[prior]);
  assert.equal(next.records.find(row=>row.kind==='property').url,'','Never inherit the other side’s tab for the same address');
  assert.equal(next.records.find(row=>row.kind==='customer').url,customer);
}
assert.equal(recordContext(pair.replace(note,'Customer: Alex Example — '+customer+'\nProperty: 123 Example St — '+property)).records.length,2,'Existing plain labeled record links remain usable');
assert.equal(recordContext(pair+'\nOpsHub customer: [<img src=x onerror=alert(1)>]('+customer+')').records[0].label,'<img src=x onerror=alert(1)>');
const calls=[],errors=[],ids=['5123456','5123457'];
const chat=id=>({ticket_id:id,has_session:true,instruction_mode:'project-native-v1',updated:1,running:false,
  turns:[{role:'assistant',status:'finished',text:pair+(id===ids[0]?context:''),incoming_id:10}]});
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js',
  'thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js',
  'ticket-inbox-sync.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    const data=path==='/api/ticket-chats'?{tickets:ids.map(chat),...(payload.ticket_id?{ticket_chat:chat(payload.ticket_id)}:{})}
      :path==='/api/chat-history'?{runs:[],preferences:{},ticket_history:ids.map(chat)}
      :path==='/api/notes-chat'?{notes_chat:{ready:true,id:'fixture'}}:{zendesk_project_native:true};
    if(path==='/api/opshub-links'){
      const address=payload.address||'';
      const body=address.startsWith('123 Example St') || !address && payload.ticket_id===ids[0]
        ? {status:'finished',property:{label:'123 Example St, Testville, CA 90000',url:property,side:'Seller / Acquisition'},
           customer:{label:'Alex Example',url:customer},property_status:'resolved',customer_status:'resolved',
           blockers:[],message:'Resolved from verified OpsHub records. Read-only; nothing was changed.'}
        : {status:'finished',property_status:'not_matched',customer_status:'not_matched',
           blockers:['No exact OpsHub property matched this address.'],
           message:'Resolved from verified OpsHub records. Read-only; nothing was changed.'};
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));return;
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'finished',...data}));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const session=await browser.newContext();
  await session.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await session.newPage({viewport:{width:1280,height:1000}});
  await page.addInitScript(()=>{
    window.copies=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}});
  });
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  const open=async id=>{await page.evaluate(id=>openTicket(id),id);await page.waitForFunction(id=>renderedTicket===id&&!ticketsLoading,id);};
  await open(ids[0]);
  const panel=page.getByRole('region',{name:'OpsHub record context'});
  assert.equal(await panel.isVisible(),true);
  assert.equal(await panel.locator('[data-record-kind="customer"] > span:first-child').textContent(),'Seller');
  assert.equal(await panel.getByRole('link',{name:'Alex Example ↗',exact:true}).getAttribute('href'),customer);
  assert.equal(await panel.getByRole('link',{name:'123 Example St, Testville, CA 90000 ↗',exact:true}).getAttribute('href'),property);
  assert.equal(await panel.locator('a').first().getAttribute('target'),'_blank');
  assert.equal(await panel.locator('a').first().getAttribute('rel'),'noopener noreferrer');
  assert.match(await panel.textContent(),/Seller \/ Acquisition.*Final offer ready/s);
  assert.match(await panel.textContent(),/Last checked: November 30, 2026/);
  assert.doesNotMatch(await panel.textContent(),/Completed finalization|Context retained with this draft/,'Internal evidence/process prose stays out of the banner');
  assert.match(await panel.getAttribute('data-record-context'),/Completed finalization/,'Hiding evidence never deletes saved context');
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
  await page.locator('#query').fill('Unsent synthetic request stays untouched.');
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;draftReader.scrollTop=0;},theme);
    assert.equal(await panel.isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await panel.locator('a').first().evaluate(el=>getComputedStyle(el).color),theme==='dark'?'rgb(168, 196, 239)':'rgb(0, 64, 230)');
    await page.getByRole('tab',{name:'Internal note',exact:true}).click();
    assert.equal(await panel.isVisible(),true);
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await page.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-'+theme+'-'+width+'.png')});
    await page.getByRole('tab',{name:'Customer reply',exact:true}).click();
  }
  assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
  const buyerContext='\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: [123 Example St, Testville, CA 90000]('+property+')\nTransaction side: Buyer, confirmed by operator.\nCurrent stage: Sold\nStage checked: December 1, 2026, 11:00 AM EST\nStage evidence: Retained matched property page; buyer confirmation supplied by operator.';
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({pair,buyerContext,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(pair+buyerContext,'zendesk');draftReader.scrollTop=0;},{pair,buyerContext,theme});
    assert.equal(await panel.locator('.ticket-record-role').textContent(),'Buyer');
    assert.equal(await panel.locator('.ticket-record-stage-value').textContent(),'Sold');
    assert.doesNotMatch(await panel.textContent(),/Retained matched|operator|Seller|Acquisition/);
    assert.match(await panel.textContent(),/Last checked: December 1, 2026/);
    assert.equal(await panel.locator('[data-record-kind="customer"] > .ticket-record-label').textContent(),'Buyer','Buyer role is visible independently of property stage');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-buyer-'+theme+'-'+width+'.png')});
  }
  for (const theme of ['light','dark']) for (const width of [1280,390]) for (const [role,label] of [['Agent','Agent'],['Vendor','Vendor'],['Unknown','Contact']]) {
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({pair,context,role,theme})=>{
      document.documentElement.dataset.theme=theme;
      renderOutput(pair+context+'\nContact role: '+role,'zendesk');
    },{pair,context,role,theme});
    assert.deepEqual(await panel.locator('[data-record-kind="customer"] > .ticket-record-label').allTextContents(),[label==='Contact'?'Role not confirmed':label]);
    if(role==='Agent'){
      if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-agent-'+theme+'-'+width+'.png')});
      const name=panel.getByRole('button',{name:'Copy agent name',exact:true});
      const address=panel.getByRole('button',{name:'Copy property address',exact:true});
      assert.equal(await panel.locator('a button').count(),0);
      await name.click();
      await address.press('Enter');
      assert.deepEqual(await page.evaluate(()=>window.copies.splice(0)),['Alex Example','123 Example St, Testville, CA 90000']);
      assert.equal(await panel.locator('button[data-state="copied"]').count(),2);
      assert.equal(session.pages().length,1,'Copying never opens OpsHub');
    }
    assert.equal(await panel.getByRole('link',{name:'Alex Example ↗',exact:true}).getAttribute('href'),customer);
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  for (const [subject,label] of [['Seller','Seller'],['Agent','Agent'],['Vendor','Vendor'],['Agent Alex Example','Agent'],['Seller Alex Example','Seller'],['Vendor Alex Example','Vendor'],['Customer','Contact']]) {
    const savedNote=subject+' requested help with the property.';
    const savedPair=pair.replace(note,savedNote);
    const savedContext=context.replace('Transaction side: Seller / Acquisition','Transaction side: Acquisition');
    await page.evaluate(({savedPair,savedContext})=>renderOutput(savedPair+savedContext,'zendesk'),{savedPair,savedContext});
    assert.deepEqual(await panel.locator('[data-record-kind="customer"] > .ticket-record-label').allTextContents(),[label==='Contact'?'Role not confirmed':label],'Saved notes show only supported explicit caller roles');
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),savedNote);
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
  }
  for (const [role,expected] of [['agent','Agent'],['vendor','Vendor'],['seller','Seller']]) {
    const savedNote='The requester shared the requested form. Their authorization has not been verified.';
    const savedPair=pair.replace(note,savedNote);
    const savedContext=context.replace('Transaction side: Seller / Acquisition','Transaction side: Acquisition')
      .replace(/Stage evidence: .*/,"Stage evidence: Alex's "+role+' authorization remains unverified.');
    await page.evaluate(({savedPair,savedContext})=>renderOutput(savedPair+savedContext,'zendesk'),{savedPair,savedContext});
    assert.equal(await panel.locator('[data-record-kind="customer"] > span:first-child').textContent(),expected);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),savedNote,'Role display preserves authorization uncertainty');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
  }
  // Arbitrary accessible synthetic colors, not an OpsHub Sold-to-green mapping.
  const observedTag={label:'Sold',property_url:property,checked_at:'December 1, 2026, 11:00 AM EST',background:'#EBF5EE',foreground:'#166534',border:'#007F5E'};
  const taggedContext=buyerContext+'\nStage tag: '+JSON.stringify(observedTag);
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({pair,taggedContext,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(pair+taggedContext,'zendesk');draftReader.scrollTop=0;},{pair,taggedContext,theme});
    const badge=panel.locator('.ticket-record-stage-value');
    assert.equal(await badge.getAttribute('data-tag-matched'),'true');
    assert.deepEqual(await badge.evaluate(el=>{const css=getComputedStyle(el);return {background:css.backgroundColor,foreground:css.color};}),{background:'rgb(235, 245, 238)',foreground:'rgb(22, 101, 52)'},'The observed color pair is preserved in either theme');
    assert.equal(await badge.textContent(),'Sold','Stage text remains available without color');
    assert.doesNotMatch(await panel.textContent(),/Stage tag|background|foreground|#[A-Fa-f0-9]{6}/,'Color metadata is not visible prose');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-tag-'+theme+'-'+width+'.png')});
  }
  for(const changed of [taggedContext.replace('Current stage: Sold','Current stage: Pending close'),taggedContext.replace('"Sold"','"Pending close"'),buyerContext]){
    await page.evaluate(({pair,changed})=>renderOutput(pair+changed,'zendesk'),{pair,changed});
    assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-tag-matched'),null,'Unknown or mismatched colors stay neutral after rerender');
    assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('style'),null,'No previous inline colors survive a new render');
  }
  const headerTokens={
    violet:{light:'oklch(54.1% .281 293.009)',dark:'oklch(70.2% .183 293.541)',fill:'oklch(60.6% .25 292.717)'},
    amber:{light:'oklch(66.6% .179 58.318)',dark:'oklch(82.8% .189 84.429)',fill:'oklch(76.9% .188 70.08)'},
    emerald:{light:'oklch(59.6% .145 163.225)',dark:'oklch(76.5% .177 163.223)',fill:'oklch(69.6% .17 162.48)'},
    sky:{light:'oklch(58.8% .158 241.966)',dark:'oklch(74.6% .16 232.661)',fill:'oklch(68.5% .169 237.323)'},
    blue:{light:'oklch(54.6% .245 262.881)',dark:'oklch(70.7% .165 254.624)',fill:'oklch(62.3% .214 259.815)'},
    orange:{light:'oklch(64.6% .222 41.116)',dark:'oklch(75% .183 55.934)',fill:'oklch(70.5% .213 47.604)'},
    red:{light:'oklch(57.7% .245 27.325)',dark:'oklch(70.4% .191 22.216)',fill:'oklch(63.7% .237 25.331)'},
    gray:{light:'oklch(55.1% .027 264.364)',dark:'oklch(70.7% .022 261.325)',fill:'oklch(55.1% .027 264.364)'},
  };
  const expectedHeaderColors=async (palette,theme)=>page.evaluate(({palette,theme})=>{
    // Isolated fixture swatch, never the live OpsHub browser. Compare computed
    // colors using the exact source tokens, including alpha/color-mix handling.
    const swatch=document.createElement('span');swatch.style.color=palette[theme];
    swatch.style.background='color-mix(in oklab,'+palette.fill+' 10%,transparent)';
    document.body.append(swatch);const css=getComputedStyle(swatch);
    const result=[css.color,css.backgroundColor];swatch.remove();return result;
  },{palette,theme});
  for(const theme of ['light','dark'])for(const width of [1280,390])for(const [label,tone,palette] of [
    ['Sent Estimated','estimated','violet'],
    ['Sent, Estimated','estimated','violet'],
    ['Finalizing','finalizing','amber'],
    ['Accepted','accepted','amber'],
    ['EXPIRED','expired','red'],
    ['Expired Final','final','emerald'],
    ['Withdrawn','withdrawn','gray'],
    ['Sent Final','final','emerald'],
  ]){
    await page.setViewportSize({width,height:1000});
    const preset=buyerContext.replace('Transaction side: Buyer, confirmed by operator.','Transaction side: Acquisition').replace('Current stage: Sold','Current stage: '+label);
    await page.evaluate(({pair,preset,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(pair+preset,'zendesk');draftReader.scrollTop=0;},{pair,preset,theme});
    const badge=panel.locator('.ticket-record-stage-value');
    assert.equal(await badge.getAttribute('data-stage-tone'),tone);
    assert.equal(await badge.getAttribute('data-tag-matched'),null,'A source-defined palette is not a fresh property verification receipt');
    assert.deepEqual(await badge.evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),await expectedHeaderColors(headerTokens[palette],theme));
    if(/^(Sent|Expired)[ ,]/.test(label)){
      const [state,progress]=label.split(/[, ]+/);
      assert.equal(await panel.locator('.ticket-record-transport').textContent(),state);
      assert.equal(await badge.textContent(),progress);
      assert.deepEqual(await panel.locator('.ticket-record-transport').evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),await expectedHeaderColors(state==='Expired'?headerTokens.red:headerTokens.sky,theme));
    }
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-'+tone+'-'+theme+'-'+width+'.png')});
    assert.match(await panel.getAttribute('data-record-context'),new RegExp('"current stage":"'+label+'"'),'Splitting header tags does not rewrite the retained stage');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
  }
  // A limited source cannot verify a transaction. Keep saved context intact,
  // then replace the display only from the new draft's actual header.
  const limitedLabel='EXPIRED (requester-matched offer only)';
  const limitedContext=context.replace('Final offer ready',limitedLabel)
    .replace(/Stage evidence:.*/, 'Stage evidence: Acquisition header unavailable.')
    .replace('/flip/synthetic-flip/acquisition','');
  await page.evaluate(text=>renderOutput(text,'zendesk'),pair+limitedContext);
  const stageBadge=panel.locator('.ticket-record-stage-value');
  assert.equal(await stageBadge.textContent(),'Stage unverified');
  assert.equal(await stageBadge.getAttribute('data-recorded'),'false');
  assert.equal(await stageBadge.getAttribute('data-stage-color'),null);
  assert.match(await panel.textContent(),/Limited evidence: EXPIRED/);
  assert.match(await panel.textContent(),/Acquisition header unavailable/);
  assert.equal(JSON.parse(await panel.getAttribute('data-record-context')).facts['current stage'],limitedLabel);
  const propertyOnly=context.replace('Final offer ready','Expired · Final')
    .replace(/Stage evidence:.*/, 'Stage evidence: Property status only. Requester not verified on this transaction. Current qualified Acquisition header.')
    +'\nStage tag scope: acquisition-header';
  await page.evaluate(text=>renderOutput(text,'zendesk'),pair+propertyOnly);
  assert.equal(await panel.locator('.ticket-record-transport').textContent(),'Expired');
  assert.equal(await stageBadge.textContent(),'Final');
  assert.match(await panel.innerText(),/Property status only\. Requester not verified/);
  const verifiedContext=context.replace('Final offer ready','Accepted')
    .replace(/Stage evidence:.*/, 'Stage evidence: Current qualified Acquisition header Accepted. Overview Offered; previous offer EXPIRED.')
    +'\nStage tag scope: acquisition-header';
  await page.evaluate(text=>renderOutput(text,'zendesk'),pair+verifiedContext);
  assert.equal(await stageBadge.textContent(),'Accepted');
  assert.equal(await stageBadge.getAttribute('data-stage-color'),'amber');
  assert.equal(await panel.locator('[data-record-kind="property"] a').getAttribute('href'),property);
  assert.doesNotMatch(await panel.textContent(),/EXPIRED|Offered|unverified|Property status only/i);
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
  const resaleURL=property.replace('/acquisition','/resale');
  const resaleContext=context.replace(property,resaleURL).replace('Seller / Acquisition','Resale')
    .replace(/Stage evidence:.*/, 'Stage evidence: Current Resale transaction. Previous Acquisition header Accepted.');
  const offMarket=resaleContext.replace('Final offer ready','Temp Off Market')
    .replace(/Stage evidence:.*/, 'Stage evidence: Property status only. Requester not verified on this transaction.')
    +'\nStage tag scope: properties\nStage PE type: Inventory Listing';
  for(const theme of ['light','dark']){
    await page.evaluate(({text,theme})=>{
      document.documentElement.dataset.theme=theme;
      renderOutput(text,'zendesk');
      ConversationView.showPropertyStage(output.querySelector('.ticket-record-context'),
        {blocker:'The current Resale listing status is unavailable.'});
    },{text:pair+offMarket,theme});
    assert.equal(await stageBadge.textContent(),'Temp Off Market');
    assert.equal(await stageBadge.getAttribute('data-stage-color'),'red');
    assert.deepEqual(await stageBadge.evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),
      await expectedHeaderColors(headerTokens.red,'dark'));
    assert.equal(await stageBadge.evaluate(el=>getComputedStyle(el).borderColor),
      theme==='dark'?'oklch(0.704 0.191 22.216 / 0.2)':'oklch(0.808 0.114 19.571 / 0.4)');
    assert.match(await panel.innerText(),/Property status only/);
    assert.match(await panel.innerText(),/listing status is unavailable/);
    assert.match(await panel.innerText(),/Saved check: November 30/);
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
  }
  for (const [label,scope,profile] of [
    ['In Contract','properties\nStage PE type: RESALE_BUYER_OFFER','RESALE_BUYER_OFFER'],
    ['Accepted','resale-header',null],
    ['Countered (buyer offer only)','properties\nStage PE type: RESALE_BUYER_OFFER',null],
  ]){
    const fields=resaleContext.replace('Final offer ready',label)+'\nStage tag scope: '+scope;
    await page.evaluate(text=>renderOutput(text,'zendesk'),pair+fields);
    assert.equal(await stageBadge.textContent(),label);
    assert.equal(await stageBadge.getAttribute('data-stage-profile'),profile);
    assert.equal(await panel.locator('[data-record-kind="property"] a').getAttribute('href'),resaleURL);
    assert.doesNotMatch(await panel.textContent(),/Acquisition|Limited evidence|Final offer|Stage unverified/i);
  }
  // Broad property-header fallback stays visibly broad, without redrafting or
  // guessing Estimated/Final. These earlier output shapes used the wrong scope.
  for(const theme of ['light','dark'])for(const width of [1280,390])for(const [label,color]of [['Offered','sky'],['Contingencies Released','blue']]){
    await page.setViewportSize({width,height:1000});
    const saved=buyerContext.replace('Transaction side: Buyer, confirmed by operator.','Transaction side: Acquisition')
      .replace('Current stage: Sold','Current stage: '+label)
      .replace('Stage evidence: Retained matched property page; buyer confirmation supplied by operator.','Stage evidence: Matched qualified property header shows '+label+'.')
      +'\nStage tag scope: properties\nStage PE type: DIRECT_OFFER';
    await page.evaluate(({pair,saved,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(pair+saved,'zendesk');draftReader.scrollTop=0;},{pair,saved,theme});
    const badge=panel.locator('.ticket-record-stage-value');
    assert.equal(await badge.textContent(),label);
    assert.equal(await badge.getAttribute('data-stage-profile'),'FLIP');
    assert.equal(await badge.getAttribute('data-stage-color'),color);
    assert.equal(await panel.locator('.ticket-record-transport').count(),0,'A broad flip status never manufactures specific offer progress');
    assert.match(await badge.getAttribute('title'),/Offer progress is not supplied/);
    assert.deepEqual(await badge.evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),await expectedHeaderColors(headerTokens[color],theme));
    const retained=JSON.parse(await panel.getAttribute('data-record-context'));
    assert.equal(retained.facts['stage tag scope'],'properties','Compatibility is display-only, not a saved-history migration');
    assert.equal(retained.facts['current stage'],label);
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-flip-'+color+'-'+theme+'-'+width+'.png')});
  }
  const statusCases=Object.entries(propertyStageProfiles).flatMap(([type,profile])=>profile.states.flatMap(state=>[state.label,state.code].map(label=>({type,process:profile.label,state,label}))));
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    const failures=await page.evaluate(({cases,pair,reply,note,customer,property,headerTokens,theme})=>{
      document.documentElement.dataset.theme=theme;
      const failures=[];
      for(const item of cases){
        const appendix='\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: [123 Example St, Testville, CA 90000]('+property+')\nTransaction side: '+(item.type==='DIRECT_OFFER'?'Acquisition':'Resale')+'\nCurrent stage: '+item.label+'\nStage checked: December 1, 2026, 11:00 AM EST\nStage tag scope: properties\nStage PE type: '+item.type;
        renderOutput(pair+appendix,'zendesk');
        const panel=output.querySelector('.ticket-record-context');
        const badge=panel?.querySelector('.ticket-record-stage-value');
        const swatch=document.createElement('span'),palette=headerTokens[item.state.color];
        swatch.style.color=palette[theme];swatch.style.background='color-mix(in oklab,'+palette.fill+' 10%,transparent)';
        document.body.append(swatch);
        const actual=badge&&getComputedStyle(badge),expected=getComputedStyle(swatch);
        const valid=badge?.dataset.stageColor===item.state.color&&badge.dataset.stageProfile===item.type
          &&actual.color===expected.color&&actual.backgroundColor===expected.backgroundColor
          &&badge.textContent===item.state.label&&panel.querySelector('.ticket-record-kind')?.textContent===item.process
          &&document.querySelector('#draft-panel-customer-reply > pre')?.textContent===reply
          &&document.querySelector('#draft-panel-internal-note > pre')?.textContent===note
          &&document.querySelector('#query')?.value==='Unsent synthetic request stays untouched.'
          &&document.documentElement.scrollWidth<=innerWidth;
        if(!valid)failures.push(item.type+'/'+item.label);
        swatch.remove();
      }
      return failures;
    },{cases:statusCases,pair,reply,note,customer,property:property.replace(/\/acquisition$/,''),headerTokens,theme});
    assert.deepEqual(failures,[],'All 61 typed statuses (labels and codes) render correct theme colors with unchanged drafts/input at '+theme+'/'+width);
  }
  for(const [type,label]of [['DIRECT_OFFER','Entered Contract'],['RESALE_BUYER_OFFER','In Contract'],['RESALE_BUYER_OFFER','Contingencies Released'],['INVENTORY','Sold'],['ASSESSMENT','Completed']]){
    await page.evaluate(({pair,customer,property,type,label})=>{
      renderOutput(pair+'\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: [123 Example St, Testville, CA 90000]('+property+')\nTransaction side: '+(type==='DIRECT_OFFER'?'Acquisition':'Resale')+'\nCurrent stage: '+label+'\nStage checked: December 1, 2026, 11:00 AM EST\nStage tag scope: properties\nStage PE type: '+type,'zendesk');draftReader.scrollTop=0;
    },{pair,customer,property:property.replace(/\/acquisition$/,''),type,label});
    if(process.env.OPSHUB_CONTEXT_SCREENSHOT)await panel.screenshot({path:process.env.OPSHUB_CONTEXT_SCREENSHOT.replace('.png','-'+type+'-'+label.replace(/ /g,'-')+'.png')});
  }
  await page.evaluate(({pair,buyerContext})=>renderOutput(pair+buyerContext.replace('Current stage: Sold','Current stage: Previously displayed Sold; not rechecked.'),'zendesk'),{pair,buyerContext});
  assert.match(await panel.locator('.ticket-record-stage-value').textContent(),/not rechecked/,'A historical Sold label is not promoted to a fresh property check');
  assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-recorded'),'false');
  assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-tag-matched'),null);
  assert.doesNotMatch(await panel.textContent(),/Retained matched|operator/);
  await page.evaluate(({pair,buyerContext})=>renderOutput(pair+buyerContext.replace('Current stage: Sold','Current stage: Unverified').replace('Retained matched property page; buyer confirmation supplied by operator.','OpsHub resale read failed: permission denied.'),'zendesk'),{pair,buyerContext});
  assert.match(await panel.textContent(),/OpsHub resale read failed: permission denied/,'Concrete unresolved-stage blockers remain visible');
  await page.evaluate(legacyPair=>renderOutput(legacyPair,'zendesk'),legacyPair);
  assert.match(await panel.textContent(),/Alex Example/);
  assert.match(await panel.textContent(),/123 Example Ln, Testville, CA 90000/);
  assert.equal(await panel.locator('a').count(),0,'An old or stopped draft never gets fabricated clickable records');
  assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),legacyNote);
  await page.evaluate(()=>appendCurrentAnswer('Request stopped · Last saved drafts preserved · Nothing sent by this request','Request stopped','incompleteAnswer'));
  assert.equal(await panel.isVisible(),true,'A stopped request keeps its original saved record context visible');
  // Known labels without a URL still resolve to real OpsHub links from the
  // exact address + requester; the known name/address is never hidden.
  for(const theme of ['light','dark'])for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});
    await page.evaluate(({pair,knownText,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(pair+knownText,'zendesk');},{pair,knownText,theme});
    await page.waitForFunction(()=>document.querySelector('.ticket-record-context')?.querySelectorAll('a').length===2);
    assert.match(await panel.textContent(),/Alex Example/);
    assert.match(await panel.textContent(),/123 Example St, Testville, CA 90000/);
    assert.equal(await panel.getByRole('link',{name:'Alex Example ↗',exact:true}).getAttribute('href'),customer);
    assert.equal(await panel.getByRole('link',{name:'123 Example St, Testville, CA 90000 ↗',exact:true}).getAttribute('href'),property);
    assert.equal(await panel.getByText('OpsHub link not verified',{exact:true}).count(),0);
    assert.equal(await panel.locator('[data-record-kind="customer"] > span:first-child').textContent(),'Seller','Link upgrades preserve the explicitly retained role');
    assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),reply);
    assert.equal(await page.locator('#draft-panel-internal-note > pre').textContent(),note);
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.evaluate(pair=>renderOutput(pair+'\nOpsHub customer: Alex Example\nOpsHub property: 123 Example St, Testville, CA 90000','zendesk'),pair);
  await page.waitForFunction(()=>document.querySelector('.ticket-record-context')?.querySelectorAll('a').length===2);
  assert.doesNotMatch(await panel.textContent(),/Seller \/ Acquisition/,'Property link enrichment cannot infer this caller’s transaction side from old seller engagements');
  assert.match(await panel.textContent(),/Stage not provided/,'A resolved property link does not prove a lifecycle check');
  // An address the resolver cannot match uniquely keeps the known text and the
  // "not verified" note; it never becomes a guessed link.
  await page.evaluate(pair=>renderOutput(pair+'\nOpsHub customer: Alex Example\nOpsHub property: 9 Nowhere Rd, Testville, CA 90000','zendesk'),pair);
  await page.waitForTimeout(50);
  assert.equal(await panel.locator('a').count(),0,'An unmatched address never fabricates a link');
  assert.match(await panel.textContent(),/Alex Example/);
  assert.match(await panel.textContent(),/9 Nowhere Rd, Testville, CA 90000/);
  assert.equal(await panel.getByText('OpsHub link could not be verified',{exact:true}).count(),2);
  assert.match(await panel.textContent(),/No exact OpsHub property matched this address/,'Actual lookup gaps are visible separately from missing draft fields');
  const unlinkedExpired=pair+'\nOpsHub customer: [Alex Example]('+customer+')\nOpsHub property: 9 Nowhere Rd, Testville, CA 90000\nTransaction side: Acquisition\nCurrent stage: EXPIRED\nStage checked: December 1, 2026, 11:00 AM EST';
  for(const theme of ['light','dark']){
    const text=unlinkedExpired+(theme==='light'?'\nStage tag scope: acquisition-header':'');
    await page.evaluate(({text,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(text,'zendesk');},{text,theme});
    await panel.getByText('No exact OpsHub property matched this address.',{exact:true}).waitFor();
    const badge=panel.locator('.ticket-record-stage-value');
    assert.equal(await badge.textContent(),'EXPIRED');
    const red=await expectedHeaderColors(headerTokens.red,theme);
    assert.deepEqual(await badge.evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),red);
    assert.equal(await badge.getAttribute('data-stage-profile'),null);
    assert.equal(await badge.getAttribute('data-tag-matched'),null);
    assert.equal(await panel.locator('[data-record-kind="property"] a').count(),0);
    assert.match(await panel.textContent(),/OpsHub link could not be verified/);
    const grayTag={...observedTag,label:'Expired',background:'#FFFFFF',foreground:'#444444',border:'#777777'};
    const saved=pair+buyerContext.replace('Buyer, confirmed by operator.','Acquisition').replace('Current stage: Sold','Current stage: Expired')+'\nStage tag: '+JSON.stringify(grayTag);
    await page.evaluate(text=>renderOutput(text,'zendesk'),saved);
    assert.deepEqual(await badge.evaluate(el=>{const css=getComputedStyle(el);return [css.color,css.backgroundColor];}),red,'Saved gray tag does not override Expired');
    assert.equal(JSON.parse(await panel.getAttribute('data-record-context')).facts['stage tag'],JSON.stringify(grayTag));
  }
  for(const text of [unlinkedExpired.replace('EXPIRED','Not expired'),unlinkedExpired.replace('Acquisition','Resale'),
      unlinkedExpired.replace(/Stage checked:.*/,'Stage checked: not rechecked'),unlinkedExpired+'\nStage tag: {invalid}',
      unlinkedExpired+'\nStage tag scope: flip',unlinkedExpired+'\nOpsHub property: 2 Other St, Testville, CA 90000']){
    await page.evaluate(text=>renderOutput(text,'zendesk'),text);
    assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-stage-color'),null,'No unlinked red fallback for ambiguous or conflicting evidence');
  }
  const stoppedPair='```\n[No reply recommended. Close ticket.]\n```\n\n```\nAlex Example requested no further contact.\n```';
  await page.evaluate(text=>renderOutput(text,'zendesk'),stoppedPair);
  await page.waitForFunction(()=>document.querySelector('.ticket-record-context')?.querySelectorAll('a').length===2);
  assert.equal(await panel.getByRole('link',{name:'Alex Example ↗',exact:true}).getAttribute('href'),customer,
    'A customer-only no-reply draft resolves its requester without a property label');
  assert.equal(await panel.locator('[data-record-kind="property"] a').getAttribute('href'),property,
    'The exact-ticket subject fallback may supply a previously omitted property');
  assert.equal(await page.locator('#draft-panel-customer-reply > pre').textContent(),'[No reply recommended. Close ticket.]');
  for(const theme of ['light','dark']){
    await page.evaluate(({text,theme})=>{document.documentElement.dataset.theme=theme;renderOutput(text,'zendesk');},
      {text:stoppedPair+context.replace('Current stage: Final offer ready','Current stage: Sent · Estimated')+'\nStage tag scope: acquisition-header',theme});
    assert.equal(await panel.locator('.ticket-record-stage-value').getAttribute('data-stage-color'),'violet');
    assert.equal(await panel.locator('.ticket-record-transport').getAttribute('data-stage-color'),'sky');
    assert.equal(await page.locator('#query').inputValue(),'Unsent synthetic request stays untouched.');
  }
  await page.evaluate(({pair,customer})=>renderOutput(pair+'\nOpsHub customer: [<img src=x onerror=alert(1)>]('+customer+')','zendesk'),{pair,customer});
  assert.equal(await panel.locator('img,script').count(),0,'Labels are inert even when they look like HTML');
  assert.match(await panel.textContent(),/<img src=x onerror=alert\(1\)>/);
  for(const incoming of [10,11,null]){
    const retained=await page.evaluate(({id,legacyPair,labeledLegacy,incoming})=>{
      const saved={ticket_id:id,updated:100,turns:[
        {role:'assistant',status:'finished',request_id:'prior',incoming_id:10,text:labeledLegacy+'\nCurrent stage: Older stage must not carry'},
        {role:'assistant',status:'finished',request_id:'edit',incoming_id:incoming,text:legacyPair}]};
      requestRuns.ticketHistory=[...(requestRuns.ticketHistory||[]).filter(chat=>chat.ticket_id!==id),saved];
      const before=JSON.stringify(saved);
      renderOutput(legacyPair,'zendesk');
      return before===JSON.stringify(saved);
    },{id:ids[0],legacyPair,labeledLegacy,incoming});
    assert.equal(retained,true,'Rendering never changes saved conversations');
    assert.equal(await panel.locator('a').count(),incoming===10?2:0,'Prior links require the same saved inbound version');
    assert.match(await panel.textContent(),/Stage not provided/,'A prior stage is never silently promoted to a current check');
    assert.doesNotMatch(await panel.textContent(),/Older stage must not carry/);
  }
  await open(ids[1]);
  assert.equal(await panel.locator('a').count(),0,'Another ticket never inherits record links');
  assert.equal(await panel.locator('button').count(),0,'Missing values have no copy controls');
  assert.match(await panel.textContent(),/stage not provided/i);
  assert.doesNotMatch(await panel.textContent(),/Alex Example|Final offer ready/);
  await page.evaluate(({pair,context})=>{chooseWorkspace('xa-notes');renderOutput(pair+context,'xa-notes');},{pair,context});
  assert.equal(await page.locator('.ticket-record-context').count(),0,'Non-ticket output does not inherit ticket identity');
  assert.equal(calls.filter(c=>c.path==='/api/run'||/save|send|post|submit/.test(c.payload.action||'')).length,0,'Presentation performs no generation, record read or mutation');
  assert.deepEqual(errors,[]);
  console.log('Ticket record context: compact buyer/Sold status, hidden process prose, truthful freshness, role isolation, known labels, safe links, copy integrity, themes, responsive layout and cross-ticket isolation passed.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
