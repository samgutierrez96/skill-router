// Isolated full-page fixture only. Never attach to working Chrome or live APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const calls=[],errors=[];
const files=new Set(['index.html','call-recognition.js','request-macros.js','request-macros.css','call-wording.css','macro-library.css','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js','thread-rail.js','ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
    let data={status:'finished'};
    if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,xa_notes_project_native:true});
    else if(path==='/api/chat-history')Object.assign(data,{runs:[],preferences:{},ticket_history:[]});
    else if(path==='/api/ticket-chats')data.tickets=[];
    else if(path==='/api/notes-chat')data.notes_chat={id:'fixture-session',call_id:'fixture-caller',ready:true};
    else {res.writeHead(500);res.end('No workflow/model/action allowed in macro fixture');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
const screenshotFolder=process.env.MACRO_SCREENSHOTS?await mkdtemp('/tmp/router-macro-layout-'):null;
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.addInitScript(()=>{
    // This fixture measures macro-triggered requests, not periodic Notes/inbox
    // reads. Leave short timers intact; recurring read polls must not make the
    // strict zero-request assertion depend on machine speed or test duration.
    const interval=window.setInterval.bind(window);
    window.setInterval=(callback,delay,...args)=>interval([15000,30000].includes(delay)?()=>{}:callback,delay,...args);
    const timeout=window.setTimeout.bind(window);
    window.setTimeout=(callback,delay,...args)=>delay===5000&&callback?.name==='restoreHistory'
      ?0:timeout(callback,delay,...args);
  });
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='127.0.0.1'?route.continue():route.abort();});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.requestMacroComposer&&notesChat.ready);
  const query=page.locator('#query'),menu=page.locator('#request-macros');
  await page.evaluate(()=>{workflowMode.value='xa-notes';syncXaTools();});
  await query.fill('seller final');await query.focus();
  await menu.waitFor({state:'visible'});
  await page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await Promise.all(document.querySelector('.macro-anchor').getAnimations().map(animation=>animation.finished.catch(()=>{})));
  });
  const placement=await page.evaluate(()=>({
    input:document.querySelector('#search-form').getBoundingClientRect().toJSON(),
    suggestions:document.querySelector('#request-macros').getBoundingClientRect().toJSON(),
    position:getComputedStyle(document.querySelector('#request-macros')).position,
  }));
  assert(placement.suggestions.bottom<=placement.input.top,'Suggestions stay above the text being composed, in their own layout space');
  assert.equal(placement.position,'static','Suggestions participate in layout rather than overlaying work');
  assert((await menu.getByRole('option').count())<=3,'Ordinary typing gets a compact predictive strip');
  assert.match(await menu.locator('.macro-wording').first().textContent(),/final offer/,'Preview the actual wording, not only a macro title');
  assert((await menu.locator('mark').count())>0,'Highlight words connected to the current typed clause');
  assert.deepEqual(await menu.getByRole('option').evaluateAll(nodes=>nodes.filter(node=>node.querySelector('small').textContent.startsWith('Reason')).map(node=>node.querySelector('span').textContent)),['Discuss Final Offer','Final Offer pending']);
  assert.match(await menu.textContent(),/Scheduled final offer call/,'The resolution is discoverable too');
  const context=()=>page.evaluate(()=>({route:workflowMode.value,ticket:activeTicket,caller:notesChat.call_id,workflow:activeWorkflow}));
  const before=await context();
  await query.press('Tab');
  assert.equal(await query.inputValue(),'seller called to discuss their final offer');
  assert.doesNotMatch(await query.inputValue(),/Call note topic:|Draft only|Do not send/);
  assert.deepEqual(await context(),before);
  assert.equal(await menu.isVisible(),false);
  assert.equal(await query.evaluate(el=>el===document.activeElement),true);
  await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),'seller final');
  // Reproduce the recorded learned-reason failure with synthetic data. All
  // acceptance methods finish the current clause, not append a duplicate line.
  const learned={id:'learned-'+'d'.repeat(24),state:'approved',version:2,count:2,
    kind:'reason',caller:'seller',label:'assessment next steps',
    phrase:'seller called for next steps to complete the assessment and hodw',
    body:'seller called for next steps to complete the assessment and hodw',
    approved_routes:['xa-notes','xa-quick-slack']};
  await page.evaluate(row=>RequestMacros.setApproved([row]),learned);
  const learnedContext='202-555-0142\n123 Example Lane\n';
  const beforeCompletion=calls.length;
  for(const mode of ['auto','xa-notes','xa-quick-slack','new-chat']){
    await page.evaluate(mode=>{workflowMode.value=mode==='new-chat'?'auto':mode;newChatPending=mode==='new-chat';syncXaTools();},mode);
    for(const accept of ['click','Tab','Enter']){
      const draft=learnedContext+'seller called for next ste';
      await query.fill(draft);await query.focus();await menu.waitFor({state:'visible'});
      assert.equal(await menu.getByRole('option').count(),1);
      assert.match(await menu.getByRole('option').locator('small').textContent(),/approved by you · complete typed wording/);
      assert.equal(await query.inputValue(),draft,'Suggestions remain passive until selected');
      const destination=await context();
      if(screenshotFolder&&mode==='xa-notes'&&accept==='click')await page.screenshot({path:screenshotFolder+'/learned-prefix-before.png'});
      if(accept==='click')await menu.getByRole('option').click();
      else if(accept==='Enter'){await query.press('ArrowDown');await query.press('Enter');}
      else await query.press('Tab');
      assert.equal(await query.inputValue(),learnedContext+learned.body,'Selection completes on the existing line while preserving caller/property context');
      assert.equal(await query.evaluate(el=>el.selectionStart),learnedContext.length+learned.body.length);
      assert.equal(await query.evaluate(el=>el===document.activeElement),true);
      assert.equal(await menu.isVisible(),false);
      assert.match(await page.locator('#request-macro-status').textContent(),/completed in place/);
      assert.deepEqual(await context(),destination);
      if(screenshotFolder&&mode==='xa-notes'&&accept==='click')await page.screenshot({path:screenshotFolder+'/learned-prefix-after.png'});
      await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),draft);
      assert.deepEqual(await context(),destination);
    }
  }
  // Keep all qualifiers when the current text is not a proven prefix, and
  // keep the exact caller/draft/approval binding immediately before acceptance.
  await query.fill(learnedContext+'seller called for next ste');
  await page.evaluate(row=>RequestMacros.setApproved([{...row,version:3}]),learned);
  await menu.getByRole('option').click();
  assert.equal(await query.inputValue(),learnedContext+'seller called for next ste','A stale approved recommendation cannot rewrite the draft');
  await query.fill(learnedContext+'seller called for next steps');
  await page.evaluate(()=>{notesChat.call_id='learned-other-synthetic-caller';});
  await query.press('Tab');
  assert.equal(await query.inputValue(),learnedContext+'seller called for next steps','Completion cannot follow a changed caller');
  assert.equal(calls.length,beforeCompletion,'Completion, undo and stale selections make no API/model/action requests');
  await page.evaluate(caller=>{RequestMacros.setApproved([]);notesChat.call_id=caller;workflowMode.value='xa-notes';newChatPending=false;syncXaTools();},before.caller);
  const combined='Fictional caller context.\nseller called to discuss their final offer, sched';
  await query.fill(combined);
  assert.match(await menu.getByRole('option').first().textContent(),/^Scheduled final offer call/);
  assert.match(await menu.getByRole('option').first().locator('small').textContent(),/^Solution/);
  await query.press('Tab');
  assert.equal(await query.inputValue(),'Fictional caller context.\nseller called to discuss their final offer, scheduled a final offer call with their HSA');
  assert.deepEqual(await context(),before);
  await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),combined);
  await query.fill('seller called to discuss their final offer');
  await menu.getByRole('option',{name:/^Scheduled final offer call/}).click();
  assert.equal(await query.inputValue(),'seller called to discuss their final offer, scheduled a final offer call with their HSA','A paired solution appends instead of deleting the reason');
  const offerQuestions=[
    ['An agent called to place an offer.','offer-submit'],
    ['agent called to see how to place an offer','offer-submit'],
    ['An agent called to see how to get an offer.','offer-request'],
    ['An agent called to see where to see an offer.','offer-view'],
    ['An agent called to see if there are any offers on the property.','offer-availability'],
    ['An agent called for the listing agent information.','listing-agent-info'],
  ];
  for(const mode of ['auto','xa-notes','xa-quick-slack','new-chat']){
    await page.evaluate(mode=>{workflowMode.value=mode==='new-chat'?'auto':mode;newChatPending=mode==='new-chat';syncXaTools();},mode);
    for(const [question,id] of offerQuestions){
      const typed='Synthetic caller context.\n'+question;
      await query.fill(typed);await menu.waitFor({state:'visible'});
      assert.equal(await menu.getByRole('option').first().getAttribute('id'),'request-macro-'+id);
      const destination=await context();
      await query.press('Tab');
      assert((await query.inputValue()).startsWith('Synthetic caller context.\nagent '));
      assert.deepEqual(await context(),destination,'A suggestion never changes caller or workflow');
      await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),typed);
    }
  }
  await page.evaluate(()=>{workflowMode.value='xa-notes';newChatPending=false;syncXaTools();});
  for(const suffix of ['off','offer']){
    await query.fill('agent called to see how to place an '+suffix);
    assert.equal(await menu.getByRole('option').first().getAttribute('id'),'request-macro-offer-submit');
  }
  await query.fill('agent called to see how to place an offer');
  const optionalSolution=menu.getByRole('option',{name:/^Explained how to place an offer/});
  await optionalSolution.click();
  assert.equal(await query.inputValue(),'agent called to see how to place an offer, explained how to place an offer');
  const similarQuestions=[
    ['agent wanted to confirm their details','contact-info'],
    ['agent called to make sure their contact info was up to date','contact-info'],
    ['agent wants to put in a bid on the house','offer-submit'],
    ['agent wants to confirm linked to the home','agent-attached'],
    ['buyer needs to arrange entry to the house','access'],
    ['appraiser called to view listing','access'],
    ['inspector needs to inspect the home','access'],
    ['agent called to view listing','access'],
    ['buyer called to view listing','access'],
    ['agent called about missing keys','access-problem'],
    ['buyer called about an incorrect access code','access-problem'],
    ['seller wants another time for the walk through','iwt-reschedule'],
    ['seller is locked out of the portal','dashboard'],
    ['fo escalate hsa','fo-discuss'],
    ['delayed fo escalate','fo-pending'],
    ['seller needs late checkout escalated to coordinator','late-checkout'],
    ['agent called about missing contract docs escalate to closing team','closing-docs'],
    ['vendor invoice payment issue escalated to tpm','vendor-payment'],
    ['property line dispute escalate','property-boundary'],
    ['digital checkout escalate','digital-checkout'],
    ['closing date change escalate','closing-date'],
    ['seller wire payment issue escalated to title','wire-funds'],
    ['propane closed home escalate','propane-postclose'],
    ['opshub broken escalate','opshub-problem'],
    ['seller wants to cancel escalate','walk-cancellation'],
    ['sellers disclosure escalate','disclosure'],
    ['fo escalate to Example Recipient draft only','fo-discuss'],
  ];
  const callsBeforeRecognition=calls.length;
  for(const mode of ['auto','xa-notes','xa-quick-slack','new-chat']){
    await page.evaluate(mode=>{workflowMode.value=mode==='new-chat'?'auto':mode;newChatPending=mode==='new-chat';syncXaTools();},mode);
    for(const [question,id] of similarQuestions){
      const typed='Fictional prior facts.\n'+question;
      await query.fill(typed);await menu.waitFor({state:'visible'});
      assert.match(await menu.locator('.macro-heading').textContent(),/^Similar call type/);
      assert.equal(await menu.getByRole('option').count(),1,'A similarity hint is a reason, never an automatic resolution');
      assert.equal(await menu.getByRole('option').first().getAttribute('id'),'request-macro-'+id);
      assert.doesNotMatch(await menu.textContent(),/merged|posted|you had|previous call|\d+%/i,'Do not invent action/history evidence or model confidence');
      assert.equal(await query.inputValue(),typed,'Recognizing a call does not change the draft');
      const destination=await context();
      await menu.getByRole('option').click();
      assert((await query.inputValue()).startsWith(typed+'\n'),'Accepting a broad match keeps every original fact');
      assert.deepEqual(await context(),destination);
      await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),typed);
    }
  }
  await page.evaluate(()=>{workflowMode.value='xa-notes';newChatPending=false;syncXaTools();});
  for(const [draft,id,field] of [
    ['buyer called to view listing, unable to schedule another appointment after viewing earlier today','viewing-scheduling-blocked','Concern'],
    ['buyer asked about a viewing. I explained how to place an offer and preserved the scheduling restriction discussed on the call','offer-submission-explained','Solution'],
    ['seller was worried about HOA issues and renting the home when sold','post-sale-use-concern','Concern'],
    ['seller shared access instructions for the Showami appt. Escalate to Showami','showami-appointment','Reason'],
  ]){
    const beforeActions=calls.length;
    await query.fill(draft);await menu.waitFor({state:'visible'});
    const first=menu.getByRole('option').first();
    assert.equal(await first.getAttribute('id'),'request-macro-'+id);
    assert.match(await first.locator('small').textContent(),new RegExp('^'+field+' ·'));
    await query.press('Tab');
    assert((await query.inputValue()).startsWith(draft+'\n'),'Compound-call completion preserves the entire original draft');
    await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),draft);
    assert.equal(calls.length,beforeActions,'No suggestion/selection trains, saves or runs a model/action');
  }
  await query.fill('agent wanted to confirm their details');
  await menu.getByRole('button',{name:'Not this call type',exact:true}).click();
  assert.equal(await query.inputValue(),'agent wanted to confirm their details');
  assert.equal(await menu.isVisible(),false);
  await query.fill('agent wanted to confirm their details again');
  assert.equal(await menu.isVisible(),false,'Explicit rejection suppresses the pattern for this draft, not just this exact string');
  await query.fill('/contact-info');
  assert.equal(await menu.isVisible(),true,'An explicit slash selection remains available after dismissal');
  await page.evaluate(()=>{notesChat.call_id='next-synthetic-caller';});
  await query.fill('agent wanted to confirm their details');
  assert.equal(await menu.isVisible(),true,'Draft-scoped dismissal does not penalize a different caller');
  await query.press('Shift+Escape');assert.equal(await menu.isVisible(),false,'Keyboard operators can reject a similar-call pattern');
  await query.fill('agent wanted to confirm their details again');assert.equal(await menu.isVisible(),false);
  await page.evaluate(()=>{notesChat.call_id='next-keyboard-synthetic-caller';});
  await query.fill('agent wanted to confirm their details');
  await query.press('Escape');assert.equal(await menu.isVisible(),false);
  await query.fill('agent wanted to confirm their details');
  await query.press('Escape');assert.equal(await menu.isVisible(),false,'Dismissal never submits the request');
  await query.fill('agent wanted to confirm their details');
  await query.press('ArrowDown');await query.press('Enter');
  assert((await query.inputValue()).startsWith('agent wanted to confirm their details\nagent asked'));
  // Stale positive and negative selections cannot affect another caller/draft.
  await query.fill('agent wanted to confirm their details');
  await page.evaluate(()=>{notesChat.call_id='different-synthetic-caller';});
  await menu.getByRole('button',{name:'Not this call type',exact:true}).click();
  await query.click();assert.equal(await menu.isVisible(),true,'A stale rejection is ignored');
  await page.evaluate(()=>{document.querySelector('#query').value='Keep this more recent edit';});
  await menu.getByRole('option').click();
  assert.equal(await query.inputValue(),'Keep this more recent edit');
  await query.fill('agent wanted to confirm their details');
  await page.evaluate(()=>{notesChat.call_id='another-synthetic-caller';});
  await query.press('Tab');assert.equal(await query.inputValue(),'agent wanted to confirm their details');
  for(const text of ['agent called','confirm details','agent checking their details and placing an offer','agent did not want to update their contact information']){
    await query.fill(text);
    assert.equal(await menu.locator('.macro-heading').filter({hasText:'Similar call type'}).count(),0,'Weak/contradictory matches stay out of the menu');
  }
  assert.equal(calls.length,callsBeforeRecognition,'Recognition, acceptance, undo, dismissal and caller switches use no API/model requests');
  for(const [text,id,stage] of [
    ['escalation requested','escalation-requested','requested'],
    ['prepared escalation draft','escalation-drafted','drafted'],
    ['escalation sent','escalation-sent','sent'],
    ['updated thread','thread-updated','follow-up'],
  ]){
    await page.evaluate(()=>{workflowMode.value='xa-quick-slack';syncXaTools();});
    const typed='Fictional call context.\n'+text;
    await query.fill(typed);await menu.waitFor({state:'visible'});
    const first=menu.getByRole('option').first();
    assert.equal(await first.getAttribute('id'),'request-macro-'+id);
    assert.match(await first.locator('small').textContent(),new RegExp('^Status · '+stage));
    const destination=await context();
    await query.press('Tab');
    if(stage!=='follow-up')assert((await query.inputValue()).startsWith(typed+'\n'),'Status additions retain the operator’s original report');
    assert.deepEqual(await context(),destination);
    await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),typed);
    await query.fill('Fictional call context.\n/'+id);await query.press('Tab');
    assert(!(await query.inputValue()).includes('/'+id),'Explicit status slash selections replace their token, not append after it');
  }
  for(const text of ['escalation not sent','escalation sent unconfirmed','escalation draft sent','escalation not requested']){
    await query.fill(text);
    if(await menu.isVisible())assert(!(await menu.textContent()).includes('Status ·'),'Unconfirmed or contradictory state must not suggest a completed status');
  }
  assert.equal(calls.length,callsBeforeRecognition,'Status wording is not a send/post or a source-save request: '+JSON.stringify(calls.map(c=>({path:c.path,action:c.payload.action}))));
  for(const [typed,expected] of [
    ['rescheduled walkthrough','rescheduled the in-home walkthrough'],
    ['provided lockbox','provided the lockbox code'],
    ['sent agent dashboard','sent the agent the link to view the property in their dashboard'],
    ['filed support ticket','submitted a support ticket'],
    ['updated thread','added an update to the existing escalation thread'],
  ]){
    await query.fill('Fictional caller context.\n'+typed);await menu.waitFor({state:'visible'});
    await query.press('Tab');assert.equal(await query.inputValue(),'Fictional caller context.\n'+expected);
  }
  for(const [typed,expected] of [
    ['provided code','provided the access code'],
    ['unlocked remotely','unlocked the door remotely to give access'],
    ['added agent','added the agent to the property'],
    ['received digital checkout photos','confirmed receipt of the seller’s digital checkout photos'],
    ['requested disclosure','requested the seller’s disclosure'],
    ['sent disclosure','sent the seller’s disclosure'],
    ['closing date change requested','requested a closing-date change'],
    ['confirmed closing date','confirmed the closing date'],
  ]){
    await query.fill(typed);await menu.waitFor({state:'visible'});
    await query.press('Tab');assert.equal(await query.inputValue(),expected);
  }
  for(const caller of ['Appraiser','Inspector','Buyer','Agent']){
    const typed=caller+' called for access, verified info';
    await query.fill(typed);await menu.waitFor({state:'visible'});
    const labels=await menu.getByRole('option').allTextContents();
    assert(labels.every(label=>!label.includes('Verified agent identity')||caller==='Agent'));
    assert.equal(await query.inputValue(),typed,'Opening suggestions never claims verification was completed');
    await query.press('Tab');
    assert((await query.inputValue()).startsWith(caller+' called for access, Verified identity'));
    if(caller!=='Agent')assert.doesNotMatch(await query.inputValue(),/license/);
    if(['Appraiser','Inspector'].includes(caller))assert.match(await query.inputValue(),/confirmed participants, provided the lockbox code, and scheduled the appointment/);
    if(caller==='Buyer')assert.doesNotMatch(await query.inputValue(),/lockbox|gave access/);
  }
  for(const mode of ['auto','xa-notes','xa-quick-slack','new-chat']){
    await page.evaluate(mode=>{workflowMode.value=mode==='new-chat'?'auto':mode;newChatPending=mode==='new-chat';syncXaTools();},mode);
    for(const [typed,id,kind] of [
      ['seller called for next steps to complete the assessment','assessment-seller','Reason'],
      ['agent called for next steps to complete the assesment','assessment-agent','Reason'],
      ['seller called for next steps to complete the assessment and hodw','hodw-assessment','Reason'],
      ['hodw and next steps','hodw-next-steps','Reason'],
      ['seller called to see hodw','hodw','Reason'],
      ['agent called to check in on their offer','offer-check-in','Reason'],
      ['agent called to view listing verified info','agent-verified-scheduled','Solution'],
      ['buyer called to view listing verified information','buyer-verified-scheduled','Solution'],
      ['inspector called to view listing, verfied info','inspector-verified-scheduled','Solution'],
      ['received listing agreement','agreement-received','Solution'],
      ['received listing agreement and added agent','agreement-received-agent-added','Solution'],
      ['filed a home issue report','home-issue-filed','Solution'],
      ['remote unlock didnt work','remote-unlock-failed','Solution'],
    ]){
      const text='Synthetic earlier context.\n'+typed;
      await query.fill(text);await menu.waitFor({state:'visible'});
      const first=menu.getByRole('option').first();
      assert.equal(await first.getAttribute('id'),'request-macro-'+id,mode+': '+typed);
      assert((await first.locator('small').textContent()).startsWith(kind));
      const destination=await context();assert.equal(await query.inputValue(),text,'Suggestions cannot edit or run the note');
      await query.press('Tab');
      assert((await query.inputValue()).startsWith('Synthetic earlier context.\n'));
      assert.deepEqual(await context(),destination);
      await query.press('ControlOrMeta+z');assert.equal(await query.inputValue(),text);
    }
  }
  await page.evaluate(()=>{workflowMode.value='xa-notes';newChatPending=false;syncXaTools();});
  for(const text of ['agent called to view listing not verified info','agent called to view listing will verified info']){
    await query.fill(text);
    if(await menu.isVisible())assert(!((await menu.textContent()).includes('/agent-verified-scheduled')),'Negative/future qualifiers must not disappear during clause detection');
  }
  await query.fill('agent inspection');await menu.waitFor({state:'visible'});
  await query.press('Escape');assert.equal(await query.inputValue(),'agent inspection');
  assert.equal(await menu.isVisible(),false);
  await query.fill('agent inspection');
  // Observe the event reaching the existing Run shortcut, then intercept it
  // before that handler: this fixture must never submit a real workflow.
  await query.evaluate(el=>{
    window.predictiveEnterReachedRun=false;
    el.addEventListener('keydown',event=>{
      if(event.key==='Enter'){window.predictiveEnterReachedRun=!event.defaultPrevented;event.preventDefault();event.stopImmediatePropagation();}
    },{once:true,capture:true});
  });
  await query.press('Enter');
  assert.equal(await page.evaluate(()=>window.predictiveEnterReachedRun),true,'Passive predictions do not swallow Enter/Run');
  assert.equal(await menu.isVisible(),false);
  await query.fill('/closing-docs');await query.press('ArrowDown');await query.press('Enter');
  assert.equal(await query.inputValue(),'caller reported missing or incorrect signing documents');
  assert.doesNotMatch(await query.inputValue(),/\/closing-docs/);
  assert.equal(await menu.isVisible(),false);
  await query.fill('Fictional call detail.\n/offer-status');
  await menu.getByRole('option').click();
  assert.equal(await query.inputValue(),'Fictional call detail.\ncaller asked about their submitted offer or counteroffer');
  const withOneTopic=await query.inputValue();
  await query.fill(withOneTopic+'\n/inspection-results');await query.press('Tab');
  assert((await query.inputValue()).startsWith(withOneTopic+'\n'),'A second topic preserves the first and all details');
  await query.evaluate(el=>{
    el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
  });
  assert.equal(await menu.isVisible(),false,'Composition cannot accept a suggestion or submit');
  // An old visible suggestion cannot apply to another caller or edited draft.
  await query.fill('/fo');
  await page.evaluate(()=>{notesChat.call_id='different-fixture-caller';});
  await query.press('Tab');assert.equal(await query.inputValue(),'/fo');
  await query.fill('/fo-discuss');
  await page.evaluate(()=>{document.querySelector('#query').value='Keep this newer edit';});
  await menu.getByRole('option').first().click();assert.equal(await query.inputValue(),'Keep this newer edit');
  for(const route of ['zendesk','agent-verification','xa-admin-account-merge']){
    await page.evaluate(route=>{selectedXaRoute=null;workflowMode.value=route==='zendesk'?route:'auto';if(route!=='zendesk')selectedXaRoute=route;syncXaTools();},route);
    await query.fill('/');assert.equal(await menu.isVisible(),false,route+' must not get this pilot');
    await query.fill('agent wanted to confirm their details');assert.equal(await menu.isVisible(),false,route+' must not get similar-call suggestions');
    await query.fill('fo escalate hsa');assert.equal(await menu.isVisible(),false,route+' must not get escalation macros');
  }
  // New chat keeps the previous caller's unresolved state, but it must not
  // inherit that caller's pending-question restriction on request starters.
  for(const flag of ['needs_input','attention']){
    await page.evaluate(flag=>{
      notesChat.needs_input=false;notesChat.attention=false;notesChat[flag]=true;
    },flag);
    await page.locator('#new-request').click();
    await query.fill('Fictional caller context.\nseller called to discuss');
    await menu.waitFor({state:'visible',timeout:1500});
    assert.match(await menu.getByRole('option').first().textContent(),/Discuss Final Offer/);
    assert.match(await menu.textContent(),/Scheduled final offer call/);
    const newChatContext=await context();
    await query.press('Tab');
    assert.equal(await query.inputValue(),'Fictional caller context.\nseller called to discuss their final offer');
    assert.deepEqual(await context(),newChatContext,'Insertion cannot change the previous caller or new-chat destination');
    assert.equal(await page.evaluate(flag=>notesChat[flag],flag),true,'Previous unresolved state must be preserved');
    assert.equal(await page.evaluate(()=>notesPayload().new_chat),true,'The next request must still start a separate caller');
    await query.press('ControlOrMeta+z');
    assert.equal(await query.inputValue(),'Fictional caller context.\nseller called to discuss');
    await query.fill('/');await menu.waitFor({state:'visible'});
    await query.press('Escape');
    // Returning to the original call must restore its pending-question guard.
    await page.evaluate(()=>{newChatPending=false;workflowMode.value='xa-notes';});
    await query.fill('/');
    assert.equal(await menu.isVisible(),false,'The original caller still requires follow-up rather than a request starter');
  }
  await page.evaluate(()=>{notesChat.needs_input=false;notesChat.attention=false;});
  await page.evaluate(()=>{selectedXaRoute=null;workflowMode.value='xa-notes';notesChat.needs_input=true;});
  await query.fill('/');assert.equal(await menu.isVisible(),false,'Notes pending question takes precedence');
  await query.fill('agent wanted to confirm their details');assert.equal(await menu.isVisible(),false,'Notes pending question also blocks similarity hints');
  await query.fill('fo escalate hsa');assert.equal(await menu.isVisible(),false,'Notes pending question also blocks escalation topic hints');
  await page.evaluate(()=>{notesChat.needs_input=false;activeWorkflow='task:fixture';workflowForm.hidden=false;});
  await query.fill('/');assert.equal(await menu.isVisible(),false,'Retained pending task takes precedence');
  await query.fill('agent wanted to confirm their details');assert.equal(await menu.isVisible(),false,'Retained pending task also blocks similarity hints');
  await query.fill('fo escalate hsa');assert.equal(await menu.isVisible(),false,'Retained pending task also blocks escalation topic hints');
  await page.evaluate(()=>{workflowMode.value='xa-quick-slack';activeWorkflow='fixture-escalation';workflowForm.hidden=false;});
  await query.fill('/');assert.equal(await menu.isVisible(),false,'Escalation pending question takes precedence');
  await query.fill('agent wanted to confirm their details');assert.equal(await menu.isVisible(),false,'Escalation pending question also blocks similarity hints');
  await query.fill('fo escalate hsa');assert.equal(await menu.isVisible(),false,'Escalation pending question also blocks escalation topic hints');
  await page.evaluate(()=>{workflowForm.hidden=true;newChatPending=false;});
  await query.fill('/thread');await menu.waitFor({state:'visible'});await query.press('Tab');
  assert.equal(await query.inputValue(),'update the selected existing escalation thread');
  assert.equal((await context()).workflow,'fixture-escalation');
  await page.evaluate(()=>{workflowMode.value='xa-notes';activeWorkflow=null;syncXaTools();});
  for(const theme of ['light','dark'])for(const width of [390,1280]){
    await page.setViewportSize({width,height:800});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const typed of ['/','agent wanted to confirm their details','prepared escalation draft','property line dispute escalate']){
      await query.fill(typed);await menu.waitFor({state:'visible'});
      assert.equal(await menu.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const box=await menu.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1&&box.y>=0);
    }
    await query.fill('');await query.focus();
    await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{})));
    });
    const stationary=await query.boundingBox();
    const assertStationary=async label=>{
      const box=await query.boundingBox();
      for(const key of ['x','y','width','height'])assert(Math.abs(box[key]-stationary[key])<=1,`${theme}/${width}: ${label} moved ${key}: ${JSON.stringify({stationary,box})}`);
    };
    for(const typed of ['unknown phrase','/','appraiser called to view listing','seller final','agent wanted to confirm their details','unknown again']){
      await query.fill(typed);await assertStationary(typed);
    }
    await query.fill('');
    // Real per-character input, not only fill(): the absent/matching/changed
    // states all keep the same input position throughout the natural phrase.
    for(const character of 'appraiser called to view listing'){
      await query.pressSequentially(character);await assertStationary('typing '+character);
    }
    assert.equal(await menu.getByRole('option').first().getAttribute('id'),'request-macro-access');
    await query.press('Escape');await assertStationary('dismiss');
    await query.fill('/');await query.press('ArrowUp');await assertStationary('keyboard scroll');
    await query.fill('seller final');await query.press('Tab');await assertStationary('insert');
    await query.press('ControlOrMeta+z');await assertStationary('undo');
    assert.equal(await query.inputValue(),'seller final');
    const owner=await context();
    await query.fill('202-555-0142\n123 Example Lane\nappraiser called to view listing');
    await menu.getByRole('option').click();
    assert.equal(await query.inputValue(),'202-555-0142\n123 Example Lane\nappraiser called to view listing\nappraiser requested property access');
    assert.deepEqual(await context(),owner,'Natural access recognition preserves its bound workflow');
    await query.press('ControlOrMeta+z');
    await query.fill('Fictional unsent line.\n'.repeat(20));
    // Measure the settled height, not a frame in the tray/composer transition.
    // Actual motion is covered separately by test_macro_motion.mjs.
    await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{})));
    });
    const expanded=await query.boundingBox();assert(expanded.height<=240,'Long drafts remain bounded');
    await query.fill('Keep this draft');
    assert.equal((await query.boundingBox()).height,expanded.height,'Deleting text does not bounce the field back down');
    await query.fill('');assert((await query.boundingBox()).height<expanded.height,'Clearing explicitly resets the field');
    if(screenshotFolder){
      await query.fill('appraiser called to view listing');
      await page.screenshot({path:`${screenshotFolder}/request-macros-${theme}-${width}.png`,fullPage:true});
    }
  }
  assert.deepEqual(errors,[]);
  if(screenshotFolder)console.log('Synthetic layout previews: '+screenshotFolder);
  assert.equal(calls.filter(x=>!['/api/runtime','/api/chat-history','/api/ticket-chats','/api/notes-chat'].includes(x.path)).length,0);
  assert.equal(calls.filter(x=>x.path==='/api/notes-chat'&&x.payload.action!=='status').length,0);
  console.log('PASS: common full-sentence Notes macros across four entry modes, comma-free/caller-specific verification, spelling variants, reason/action/failure distinctions, stationary per-character input/menu/dismiss/keyboard/undo in both themes and sizes, bounded non-bouncing growth, lossless context, no macro-triggered API/model/action requests, stale caller/version guards, pending Notes/tasks/Escalations and exclusions.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
