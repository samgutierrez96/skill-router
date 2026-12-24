// Browser regression using synthetic choices and a delayed local response only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const question = 'Which email should remain primary for Example Caller?';
const result = `${question}\n\n- primary@example.invalid\n- alternate@example.invalid\n- third@example.invalid\n\nNothing sent yet.`;
const calls = [];
let savedRuns = [];
let complete;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    res.setHeader('Content-Type', 'application/json');
    if (path === '/api/run') {
      calls.push(payload);
      // A completed posting fixture needs an explicit synthetic note receipt;
      // stage alone deliberately leaves verification controls visible.
      complete = () => res.end(JSON.stringify({status:'finished', route:'xa-quick-slack', result:'Synthetic completion', workflow_id:'synthetic-flow', workflow:{stage:'complete',posted_note:true,note_id:'synthetic-note'}}));
      return;
    }
    const data = path === '/api/notes-chat' ? {notes_chat:{id:'synthetic-notes',ready:true}}
      : path === '/api/chat-history' ? {runs:savedRuns,preferences:{},ticket_history:[]}
      : {tickets:[],zendesk_project_native:true};
    res.end(JSON.stringify({status:'finished',...data})); return;
  }
  const files = {'/':'index.html','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css','/history-view.js':'history-view.js',
    '/theme.js':'theme.js','/theme.css':'theme.css'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(files[path],root)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => notesChat.ready);
  await page.evaluate(({question,result}) => {
    chooseWorkspace('xa-quick-slack');
    displayRunResult({status:'partial',route:'xa-quick-slack',result,workflow_id:'synthetic-flow',workflow:{stage:'needs_input',question}},1);
  }, {question,result});
  assert.equal(await page.locator('#workflow-buttons button').count(),3);
  await page.getByRole('button',{name:'alternate@example.invalid',exact:true}).click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null,'Submission starts collapsed');
  await page.locator('#request-bubble > summary').click();
  assert.equal(await page.locator('#request-bubble').getAttribute('open'),'','Operator can click Latest request to expand during processing');
  const composer = page.locator('#query');
  assert.equal(await composer.isEnabled(),true);
  assert.equal(await page.locator('#submit').isDisabled(),true);
  await composer.click();
  await composer.fill('Draft answer prepared while waiting');
  await composer.press('Enter');
  assert.equal(calls.length,1);
  assert.equal(calls[0].query,'alternate@example.invalid');
  assert.equal(calls[0].workflow_id,'synthetic-flow');
  assert.equal(calls[0].workflow_action,'reply');
  complete();
  await page.waitForFunction(() => !runInFlight);
  assert.equal(await composer.inputValue(),'Draft answer prepared while waiting');
  assert.equal(await page.locator('#submit').isEnabled(),true);
  await page.evaluate(() => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'synthetic-call',ready:true,needs_input:true};
    const question = 'Not posted yet. This number matches Alex Example and Jordan Example, with duplicate Alex profiles. Which person called, and what primary email should I keep?';
    displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
      input_question:question,task_post_requested:true,result:question},1);
  });
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Alex Example','Jordan Example']);
  await page.getByRole('button',{name:'Jordan Example',exact:true}).click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,2);
  assert.equal(calls[1].query,'Jordan Example');
  assert.deepEqual(calls[1].notes_chat_context,{id:'synthetic-notes',call_id:'synthetic-call',action:'follow_up'});
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null);
  await page.evaluate(() => showRequest([...requestRuns().values()].find(run => run.state === 'running').id));
  assert.equal(await page.locator('#submitted-request').getAttribute('open'),null,'Reopening progress stays collapsed');
  complete();
  await page.waitForFunction(() => !runInFlight);
  const mergeQuestion = 'Primary email selected: alex@example.invalid.\n\nIs the Jordan Example profile (jordan@example.invalid) also Alex’s account? The names conflict, so nothing has been merged or posted.';
  await page.evaluate(question => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'synthetic-merge-call',ready:true,needs_input:true};
    displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
      input_question:question,task_post_requested:true,result:question},1);
  }, mergeQuestion);
  const mergeChoice = page.getByRole('button',{name:'Yes—merge using the primary email’s name',exact:true});
  assert.equal(await mergeChoice.count(),1);
  assert.equal(calls.length,2,'Rendering a confirmation must not submit a merge');
  assert.equal(await composer.isEnabled(),true,'Typed corrections remain available');
  // A detached choice from another caller must not resume the old merge.
  await page.evaluate(() => { notesChat = {...notesChat, call_id:'different-call'}; });
  await mergeChoice.click();
  assert.equal(calls.length,2);
  await page.evaluate(() => { notesChat = {...notesChat, call_id:'synthetic-merge-call'}; });
  const mergeChoiceHandle = await mergeChoice.elementHandle();
  await mergeChoice.click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,3);
  assert.match(calls[2].query,/these profiles belong to the same person/);
  assert.match(calls[2].query,/keeping alex@example\.invalid as the primary email/);
  assert.match(calls[2].query,/existing full name on that primary-email profile/);
  assert.doesNotMatch(calls[2].query,/Jordan/,'Do not use the conflicting profile name');
  assert.deepEqual(calls[2].notes_chat_context,{id:'synthetic-notes',call_id:'synthetic-merge-call',action:'follow_up'});
  await mergeChoiceHandle.evaluate(button => button.click());
  assert.equal(calls.length,3,'No double submission while running');
  complete();
  await page.waitForFunction(() => !runInFlight);
  for (const question of [
    mergeQuestion.replace('Primary email selected: alex@example.invalid.',''),
    mergeQuestion.replace('The names conflict','The contact details differ'),
    mergeQuestion.replace('Is the Jordan Example profile (jordan@example.invalid) also Alex’s account?', 'Which person called?'),
    `Primary email selected: alternate@example.invalid.\n${mergeQuestion}`,
  ]) {
    await page.evaluate(question => {
      renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question});
    },question);
    assert.equal(await page.getByRole('button',{name:'Yes—merge using the primary email’s name',exact:true}).count(),0,'Ambiguous or unrelated questions must not offer merge confirmation');
  }
  const primaryQuestion = 'Not posted yet. Two matching Example Caller profiles need consolidation. Is primary@example.invalid the primary email to keep?';
  await page.evaluate(question => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'synthetic-primary-call',ready:true,needs_input:true};
    displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
      input_question:question,task_post_requested:true,result:question},1);
  },primaryQuestion);
  const primaryChoice = page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true});
  assert.equal(await primaryChoice.count(),1,'Single proposed primary email gets a confirmation button');
  assert.equal(calls.length,3,'Rendering never confirms automatically');
  await page.evaluate(() => {notesChat = {...notesChat,call_id:'different-call'};});
  await primaryChoice.click();
  assert.equal(calls.length,3,'A stale primary-email confirmation cannot submit');
  await page.evaluate(() => {notesChat = {...notesChat,call_id:'synthetic-primary-call'};});
  const primaryHandle = await primaryChoice.elementHandle();
  await primaryChoice.click();
  await page.waitForFunction(() => runInFlight);
  await primaryHandle.evaluate(button => button.click());
  assert.equal(calls.length,4,'A primary-email confirmation submits once');
  assert.equal(calls[3].query,'Yes, keep primary@example.invalid as the primary email.');
  assert.deepEqual(calls[3].notes_chat_context,{id:'synthetic-notes',call_id:'synthetic-primary-call',action:'follow_up'});
  assert.equal(await composer.isEnabled(),true,'A different email can still be typed');
  complete();
  await page.waitForFunction(() => !runInFlight);
  for (const question of [
    'Primary email: primary@example.invalid.',
    'Is primary@example.invalid the primary email to keep',
    'Is primary@example.invalid the primary email to keep? Or alternate@example.invalid?',
    'Is primary@example.invalid also the other person’s account?',
    'What primary email should I keep?',
    'Should I keep primary@example.invalid or use a different email?',
    'Should I not keep primary@example.invalid?',
    'Should I keep primary@example.invalid? Should I merge the profiles?',
    'Should I keep primary@example.invalid? Or use a different email.',
    'Should I keep primary@example.invalid on the marketing list?',
  ]) {
    await page.evaluate(question => {
      renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question});
    },question);
    assert.equal(await page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true}).count(),0,'Unrelated or ambiguous prompts must not offer primary-email confirmation');
  }
  const identityQuestion = 'The two named Example Caller profiles are merged, and the primary email and phone are verified. The note is still pending.\n\nDoes the blank-name profile with phone 202-555-0148 also belong to Example Caller?';
  const identityLabels = ['Yes—same person','No—not the same person'];
  savedRuns = [{id:'saved-profile-identity',route:'xa-notes',query:'Synthetic caller note',state:'finished',
    createdAt:Date.now()-2000,updatedAt:Date.now()-1000,
    data:{status:'partial',route:'xa-notes',notes_chat:{id:'synthetic-notes',call_id:'identity-call',ready:true,needs_input:true},
      needs_input:true,input_question:identityQuestion,task_post_requested:true,result:identityQuestion}}];
  const beforeIdentity = calls.length;
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('saved-profile-identity'));
  await page.evaluate(() => showRequest('saved-profile-identity'));
  assert.equal(calls.length,beforeIdentity,'Reopening the pending identity check must not merge or post');
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),identityLabels);
  assert.match(await page.locator('#workflow-message').textContent(),/Posting pending/);
  const identityYes = page.getByRole('button',{name:identityLabels[0],exact:true});
  const staleIdentityHandle = await identityYes.elementHandle();
  await page.evaluate(() => {
    notesChat = {id:'synthetic-notes',call_id:'different-call',ready:true,needs_input:true};
    renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:'Which caller needs help?'});
  });
  await staleIdentityHandle.evaluate(button => button.click());
  assert.equal(calls.length,beforeIdentity,'Identity answers cannot cross callers');
  await page.evaluate(() => showRequest('saved-profile-identity'));
  const identityHandle = await identityYes.elementHandle();
  await identityYes.click();
  await page.waitForFunction(() => runInFlight);
  await identityHandle.evaluate(button => button.click());
  assert.equal(calls.length,beforeIdentity+1,'Repeated identity clicks submit only once');
  assert.equal(calls.at(-1).query,'Yes, these profiles belong to the same person.');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'identity-call',action:'follow_up'});
  assert.notEqual(calls.at(-1).new_chat,true,'Identity answers must not start a new chat');
  complete();
  await page.waitForFunction(() => !runInFlight);
  await page.evaluate(question => {
    notesChat = {id:'synthetic-notes',call_id:'identity-call',ready:true,needs_input:true};
    renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question,task_post_requested:true});
  },identityQuestion);
  await page.getByRole('button',{name:identityLabels[1],exact:true}).click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.at(-1).query,'No, these profiles do not belong to the same person.');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'identity-call',action:'follow_up'});
  complete();
  await page.waitForFunction(() => !runInFlight);
  for (const question of [
    'Does this unnamed profile belong to Alex Example?',
    'Is the Jordan Example profile also Alex’s account?',
    'Do these profiles belong to the same person?',
  ]) {
    await page.evaluate(question => {
      renderWorkflow({task_workflow_id:'identity-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question});
    },question);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),identityLabels,'Retained account-merge workflows get the same buttons');
  }
  for (const question of [
    'The blank-name profile belongs to Example Caller.',
    'Is “Jordan Example” also this buyer or a different person?',
    'Is “Jordan Example” also this buyer? Which email should I keep?',
    'Is “Jordan Example” not also this buyer?',
    'Is this also the buyer’s email?',
    'Does the blank-name profile also belong to Alex Example or Jordan Example?',
    'Does the blank-name profile also belong to Example Caller? Which email should I keep?',
    'Does the blank-name profile have a phone number?',
    'Which profile belongs to Example Caller?',
    'Does this phone number belong to Example Caller?',
    'Does this profile not belong to Example Caller?',
    'Does this profile belong to someone else?',
    'Does “Example Team” (team@example.invalid) also belong to Alex Example or Jordan Example?',
    'Does “Example Team” (team@example.invalid) not belong to Alex Example?',
    'Does “Example Team” (team@example.invalid) also belong to Alex Example? Which email should I keep?',
    'Does “Example Team” (team@example.invalid) belong to the marketing list?',
    'Does team@example.invalid belong to Alex Example?',
  ]) {
    await page.evaluate(question => renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question}),question);
    assert.equal(await page.getByRole('button',{name:identityLabels[0],exact:true}).count(),0,'Open-ended, ambiguous and unrelated questions must not become identity confirmations');
  }
  // The same merge decision must remain clickable in every containing workflow,
  // including saved questions. Invented identities reproduce the reported shape.
  for (const mode of ['notes','task','escalation']) {
    for (const question of [
      'Primary email: primary@example.invalid. Is Jordan Example (alternate@example.invalid) the same person or a separate customer? The note is still pending.',
      'Does this account belong to the verified caller?\n\n- Yes—same person\n- No—not the same person\n- I’m not sure',
    ]) {
      const listed = question.includes('\n- ');
      const labels = listed ? [...identityLabels,'I’m not sure'] : identityLabels;
      const data = mode === 'notes'
        ? {status:'partial',route:'xa-notes',notes_chat:{id:'synthetic-notes',call_id:'universal-merge-call',ready:true,needs_input:true},needs_input:true,input_question:question,task_post_requested:true,result:question}
        : mode === 'task'
          ? {status:'partial',route:'xa-admin-account-merge',task_workflow_id:'universal-merge-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question,result:question}
          : {status:'partial',route:'xa-quick-slack',workflow_id:'universal-merge-escalation',workflow:{stage:'needs_input',question},result:question};
      savedRuns = [{id:'universal-merge-question',route:data.route,query:'Synthetic pending merge',state:'finished',
        createdAt:Date.now()-2000,updatedAt:Date.now()-1000,data}];
      await page.reload();
      await page.waitForFunction(() => requestRuns().has('universal-merge-question'));
      for (const [index,label] of labels.entries()) {
        const before = calls.length;
        await page.evaluate(() => showRequest('universal-merge-question'));
        assert.equal(calls.length,before,'Reopening a pending merge never answers or performs an action');
        assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels,`${mode}: finite merge answers must be buttons`);
        const button = await page.getByRole('button',{name:label,exact:true}).elementHandle();
        await button.click();
        await page.waitForFunction(() => runInFlight);
        await button.evaluate(element => element.click());
        assert.equal(calls.length,before+1,'One choice continues once, even after a duplicate click');
        assert.equal(calls.at(-1).query,listed ? label : index === 0
          ? 'Yes, these profiles belong to the same person.' : 'No, these profiles do not belong to the same person.');
        if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'universal-merge-call',action:'follow_up'});
        else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'universal-merge-task');
        else assert.equal(calls.at(-1).workflow_id,'universal-merge-escalation');
        complete();
        await page.waitForFunction(() => !runInFlight);
        await button.evaluate(element => element.click());
        assert.equal(calls.length,before+1,'A settled merge choice cannot replay its action');
      }
    }
  }
  // Explicit lists do not rely on recognized business wording. Several missing
  // decisions remain independent instead of flattening their answers together.
  for (const mode of ['notes','task','escalation']) {
    const question = 'Which email should remain primary?\n\n- primary@example.invalid\n- alternate@example.invalid\n\nDoes this account belong to the verified caller?\n\n- Same person\n- Separate customer\n- I’m not sure\n\nWhich name should the merged profile use?\n\n- Alex Morgan — first name: Alex; last name: Morgan\n- Alexandra Morgan — first name: Alexandra; last name: Morgan';
    const before = calls.length;
    await page.evaluate(({mode,question}) => {
      chooseWorkspace(mode === 'notes' ? 'xa-notes' : 'xa-quick-slack');
      notesChat = {id:'synthetic-notes',call_id:'listed-decisions-call',ready:true,needs_input:true};
      renderWorkflow(mode === 'notes' ? {notes_chat:notesChat,needs_input:true,input_question:question}
        : mode === 'task' ? {task_workflow_id:'listed-decisions-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question}
        : {workflow_id:'listed-decisions-escalation',workflow:{stage:'needs_input',question}});
    },{mode,question});
    assert.equal(await page.locator('#workflow-buttons fieldset').count(),3);
    await page.getByRole('group',{name:'Which name should the merged profile use?',exact:true})
      .getByRole('button',{name:'Alex Morgan — first name: Alex; last name: Morgan',exact:true}).click();
    assert.equal(calls.length,before,'A surviving-name choice does not confirm identity or select a primary email');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/Same person|primary@example/);
    await page.getByRole('group',{name:'Which email should remain primary?',exact:true})
      .getByRole('button',{name:'primary@example.invalid',exact:true}).click();
    assert.equal(calls.length,before,'An individual choice must not answer another required decision');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/same person|Same person|Regarding “Does this account belong to the verified caller/);
    await page.getByRole('group',{name:'Does this account belong to the verified caller?',exact:true})
      .getByRole('button',{name:'I’m not sure',exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,'Regarding “Which email should remain primary?”: primary@example.invalid\nRegarding “Does this account belong to the verified caller?”: I’m not sure\nRegarding “Which name should the merged profile use?”: Alex Morgan — first name: Alex; last name: Morgan');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'listed-decisions-call',action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'listed-decisions-task');
    else assert.equal(calls.at(-1).workflow_id,'listed-decisions-escalation');
    complete();
    await page.waitForFunction(() => !runInFlight);
  }
  // Confirmed identity is retained: a lone supported name correction is still
  // a button, and a click resumes only the originating workflow, once.
  for (const mode of ['notes','task','escalation']) {
    const name = 'Alex Morgan — first name: Alex; last name: Morgan';
    const question = `These profiles are already confirmed as the same person.\n\nWhich name should the merged profile use?\n\n- ${name}`;
    const before = calls.length;
    await page.evaluate(({mode,question}) => {
      chooseWorkspace(mode === 'notes' ? 'xa-notes' : 'xa-quick-slack');
      notesChat = {id:'synthetic-notes',call_id:'name-choice-call',ready:true,needs_input:true};
      renderWorkflow(mode === 'notes' ? {notes_chat:notesChat,needs_input:true,input_question:question}
        : mode === 'task' ? {task_workflow_id:'name-choice-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question}
        : {workflow_id:'name-choice-escalation',workflow:{stage:'needs_input',question}});
    },{mode,question});
    assert.equal(calls.length,before,'Opening a name choice performs no action');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[name]);
    assert.equal(await page.locator('#workflow-reply').isEnabled(),true,'Another name can still be typed');
    const button = await page.getByRole('button',{name,exact:true}).elementHandle();
    await button.click();
    await page.waitForFunction(() => runInFlight);
    await button.evaluate(element => element.click());
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,name,'Name answer does not synthesize a same-person confirmation');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'name-choice-call',action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'name-choice-task');
    else assert.equal(calls.at(-1).workflow_id,'name-choice-escalation');
    complete();
    await page.waitForFunction(() => !runInFlight);
    await button.evaluate(element => element.click());
    assert.equal(calls.length,before+1,'A completed name answer cannot replay the merge');
  }
  // A formatting-recovery entry option requests a value, never the literal
  // button text. The same controls bind to Notes, retained tasks and Escalations.
  for (const mode of ['notes','task','escalation']) {
    let question = 'The primary email has a misplaced dot. The merge is verified; cleanup and posting remain pending.\n\nWhich email should this profile use?\n\n- Use alex@example.invalid\n- Enter corrected email';
    const before = calls.length;
    const render = () => page.evaluate(({mode,question}) => {
      chooseWorkspace(mode === 'notes' ? 'xa-notes' : 'xa-quick-slack');
      notesChat = {id:'synthetic-notes',call_id:'email-format-call',ready:true,needs_input:true};
      const data = {status:'partial',result:question,needs_input:true,input_question:question};
      displayRunResult(mode === 'notes' ? {...data,route:'xa-notes',notes_chat:notesChat}
        : mode === 'task' ? {...data,route:'xa-admin-account-merge',task_workflow_id:'email-format-task',task_route:'xa-admin-account-merge'}
        : {...data,route:'xa-quick-slack',workflow_id:'email-format-escalation',workflow:{stage:'needs_input',question}},1);
    },{mode,question});
    await render();
    assert.equal(calls.length,before,'Showing a correction question cannot replay the merge or note');
    await page.getByRole('button',{name:'Enter corrected email',exact:true}).click();
    assert.equal(calls.length,before,'An entry button must not submit its instruction text');
    const entry = page.getByRole('textbox',{name:'Corrected email',exact:true});
    assert.equal(await entry.isVisible(),true);
    await page.locator('#workflow-continue').click();
    assert.equal(calls.length,before,'An empty correction cannot continue');
    await entry.fill('alex+work@example.invalid');
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,'Which email should this profile use?\nEnter corrected email: alex+work@example.invalid');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'email-format-call',action:'follow_up'});
    else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'email-format-task');
    else assert.equal(calls.at(-1).workflow_id,'email-format-escalation');
    complete(); await page.waitForFunction(() => !runInFlight);
    await render();
    await page.getByRole('button',{name:'Use alex@example.invalid',exact:true}).click();
    assert.equal(calls.length,before+1,'A suggested correction is selected explicitly before submitting');
    await page.locator('#workflow-continue').click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+2);
    assert.equal(calls.at(-1).query,'Which email should this profile use?\nUse alex@example.invalid');
    complete(); await page.waitForFunction(() => !runInFlight);
    question = question.replace('- Use alex@example.invalid\n', '');
    await render();
    await page.getByRole('button',{name:'Enter corrected email',exact:true}).click();
    assert.equal(calls.length,before+2,'No safe suggestion still exposes entry without submitting');
    assert.equal(await page.getByRole('textbox',{name:'Corrected email',exact:true}).isVisible(),true);
  }
  // Merge names come from both inspected profiles; manual entry is a real
  // choice, not a submitted name. Exercise the shared controls in every scope.
  for (const mode of ['notes','task','escalation']) {
    const first = 'Alex Morgan — first name: Alex; last name: Morgan';
    const second = 'Alexandra Morgan — first name: Alexandra; last name: Morgan';
    const custom = 'Enter a different name (provide first and last name)';
    for (const names of [[first,second],[first],[],['Alex Morgan Lee (provide first and last name)']]) {
      const context = names.length === 1 && names[0] === first
        ? 'The phone-only profile has no usable personal name. '
        : names.length === 0 ? 'Neither profile has a usable personal name. ' : '';
      const question = `${context}Same-person confirmation and primary email are retained. Posting remains pending.\n\nWhich name should the merged profile use?\n\n${[...names,custom].map(name => '- '+name).join('\n')}`;
      const before = calls.length;
      const render = () => page.evaluate(({mode,question}) => {
        chooseWorkspace(mode === 'notes' ? 'xa-notes' : 'xa-quick-slack');
        notesChat = {id:'synthetic-notes',call_id:'both-profile-names-call',ready:true,needs_input:true};
        const data = {status:'partial',result:question,needs_input:true,input_question:question};
        displayRunResult(mode === 'notes' ? {...data,route:'xa-notes',notes_chat:notesChat}
          : mode === 'task' ? {...data,route:'xa-admin-account-merge',task_workflow_id:'both-profile-names-task',task_route:'xa-admin-account-merge'}
          : {...data,route:'xa-quick-slack',workflow_id:'both-profile-names-escalation',workflow:{stage:'needs_input',question}},1);
      },{mode,question});
      await render();
      assert.deepEqual(await page.locator('#workflow-buttons button').evaluateAll(buttons =>
        buttons.map(button => button.getAttribute('aria-label') || button.textContent)),[...names,custom]);
      assert.equal(calls.length,before,'Displaying known names never resumes a merge');
      assert.equal(await page.locator('.original-question-response').getAttribute('open'),null);
      const manual = page.getByRole('button',{name:custom,exact:true});
      // In the caller scope, stale controls cannot open or submit an old answer.
      if (mode === 'notes') {
        await page.evaluate(() => {notesChat = {...notesChat,call_id:'another-call'};activeWorkflow='task:another-call';});
        await manual.click();
        assert.equal(await page.locator('#workflow-reply').inputValue(),'');
        await page.evaluate(() => {notesChat = {...notesChat,call_id:'both-profile-names-call'};activeWorkflow='notes';});
      }
      await manual.click();
      assert.equal(calls.length,before,'Choosing manual entry never submits the option label');
      assert.equal(await page.getByRole('textbox',{name:'First name',exact:true}).isVisible(),true);
      assert.equal(await page.getByRole('textbox',{name:'Last name',exact:true}).isVisible(),true);
      assert.equal(await page.locator('#workflow-reply').isVisible(),false,'Generated answer text is not the entry UI');
      await page.locator('#workflow-continue').click();
      assert.equal(calls.length,before,'Manual entry requires actual name fields');
      if (names.length === 1 && names[0].includes('(provide')) {
        await render();
        await page.getByRole('button',{name:names[0],exact:true}).click();
        assert.equal(calls.length,before,'An uncertain first/last split also needs typed details');
        await page.locator('#workflow-continue').click();
        assert.equal(calls.length,before);
      }
      await page.getByRole('textbox',{name:'First name',exact:true}).fill('Taylor');
      await page.getByRole('textbox',{name:'Last name',exact:true}).fill('Example (Example LLC)');
      await page.locator('#workflow-continue').click();
      await page.waitForFunction(() => runInFlight);
      assert.equal(calls.length,before+1);
      assert.equal(calls.at(-1).query,'Which name should the merged profile use?\nFirst name: Taylor\nLast name: Example (Example LLC)');
      if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'both-profile-names-call',action:'follow_up'});
      else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'both-profile-names-task');
      else assert.equal(calls.at(-1).workflow_id,'both-profile-names-escalation');
      complete();
      await page.waitForFunction(() => !runInFlight);
      // Each known complete candidate, including the second profile's name,
      // can independently answer the question without choosing a keeping email.
      for (const name of names.filter(name => !name.includes('(provide'))) {
        await render();
        const count = calls.length;
        await page.getByRole('button',{name,exact:true}).click();
        assert.equal(calls.length,count,'Name forms require explicit Submit answer');
        await page.locator('#workflow-continue').click();
        await page.waitForFunction(() => runInFlight);
        assert.equal(calls.length,count+1);
        assert.equal(calls.at(-1).query,'Which name should the merged profile use?\n'+name);
        complete();
        await page.waitForFunction(() => !runInFlight);
      }
    }
  }
  // A status sentence between the prompt and its one listed answer must not
  // make operators retype a known email. All retained workflow scopes share it.
  for (const mode of ['notes','task','escalation']) {
    for (const promptOnly of [false,true]) {
      const label = 'Alex Example — primary@example.invalid';
      const prompt = 'Alex Example’s profile and an unnamed phone-only profile match the caller’s number. Which email should be kept as primary? Posting is pending.';
      const result = `${prompt}\n- ${label}`;
      const before = calls.length;
      const data = {status:'partial',needs_input:true,input_question:promptOnly ? prompt : result,result,
        ...(mode === 'notes' ? {route:'xa-notes',notes_chat:{id:'synthetic-notes',call_id:'email-status-call',ready:true},task_post_requested:true}
          : mode === 'task' ? {route:'xa-admin-account-merge',task_route:'xa-admin-account-merge',task_workflow_id:'email-status-task'}
          : {route:'xa-quick-slack',workflow_id:'email-status-escalation',workflow:{stage:'needs_input',question:promptOnly ? prompt : result}})};
      const render = () => page.evaluate(data => {
        chooseWorkspace(data.route === 'xa-notes' ? 'xa-notes' : 'xa-quick-slack');
        if (data.notes_chat) notesChat = {...data.notes_chat};
        displayRunResult(data,1);
      },data);
      await render();
      assert.equal(calls.length,before,'Opening the listed email never resumes a request');
      assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),[label]);
      assert.equal(await page.locator('#workflow-reply').isEnabled(),true,'Custom answers remain available');
      if (mode === 'notes') {
        await page.evaluate(() => {notesChat = {...notesChat,call_id:'other-email-call'};});
        await page.getByRole('button',{name:label,exact:true}).click();
        assert.equal(calls.length,before,'Email choices cannot answer a different caller');
        await render();
      }
      const button = await page.getByRole('button',{name:label,exact:true}).elementHandle();
      await button.click();
      await page.waitForFunction(() => runInFlight);
      await button.evaluate(element => element.click());
      assert.equal(calls.length,before+1,'Double clicks cannot replay an email answer');
      assert.equal(calls.at(-1).query,label,'Email selection does not add identity or merge consent');
      if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'email-status-call',action:'follow_up'});
      else if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'email-status-task');
      else assert.equal(calls.at(-1).workflow_id,'email-status-escalation');
      complete();
      await page.waitForFunction(() => !runInFlight);
      await button.evaluate(element => element.click());
      assert.equal(calls.length,before+1,'Settled email choices cannot replay their request');
    }
  }
  for (const mode of ['notes','task','escalation']) {
    await page.evaluate(mode => {
      const question = 'Which email should be kept as primary?';
      const result = `${question}\nThe email is unknown.\n\nWhich name should be kept?\n- Alex Example`;
      renderWorkflow({needs_input:true,input_question:question,result,
        ...(mode === 'notes' ? {notes_chat:notesChat}
          : mode === 'task' ? {task_workflow_id:'unrelated-list-task',task_route:'xa-admin-account-merge'}
          : {workflow_id:'unrelated-list-escalation',workflow:{stage:'needs_input',question}})});
    },mode);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),['Enter primary email','No email available'],
      'Recovery cannot use a later question’s answers for the retained question');
  }
  // A named-person identity confirmation must not fall back to text entry.
  // Reopening is read-only; each explicit answer resumes the saved escalation.
  for (const namedIdentityQuestion of [
    'Is “Jordan Example” also this buyer? That matching-phone profile remains unresolved. Slack sending and the OpsHub note are still pending.',
    'Does “Example Team” (team@example.invalid) also belong to Alex Example? Admin shows a different name and no phone, so the account-merge identity check needs confirmation.\n\nNothing has been merged, sent, or posted.',
  ]) {
  savedRuns = [{id:'saved-named-identity',route:'xa-quick-slack',query:'Synthetic escalation',state:'finished',
    workflowId:'named-identity-flow',createdAt:Date.now()-2000,updatedAt:Date.now()-1000,
    data:{status:'partial',route:'xa-quick-slack',workflow_id:'named-identity-flow',result:namedIdentityQuestion,
      workflow:{stage:'needs_input',question:namedIdentityQuestion}}}];
  const beforeNamedIdentity = calls.length;
  await page.reload();
  await page.waitForFunction(() => requestRuns().has('saved-named-identity'));
  for (const [index, answer] of ['Yes, these profiles belong to the same person.','No, these profiles do not belong to the same person.'].entries()) {
    await page.evaluate(() => showRequest('saved-named-identity'));
    assert.equal(calls.length,beforeNamedIdentity+index,'Reopening the saved identity question makes no request');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),identityLabels);
    const button = page.getByRole('button',{name:identityLabels[index],exact:true});
    const handle = await button.elementHandle();
    await button.click();
    await page.waitForFunction(() => runInFlight);
    await handle.evaluate(button => button.click());
    assert.equal(calls.length,beforeNamedIdentity+index+1,'Repeated identity clicks submit only once');
    assert.equal(calls.at(-1).query,answer);
    assert.equal(calls.at(-1).workflow_id,'named-identity-flow');
    assert.equal(calls.at(-1).workflow_action,'reply');
    complete();
    await page.waitForFunction(() => !runInFlight);
    await handle.evaluate(button => button.click());
    assert.equal(calls.length,beforeNamedIdentity+index+1,'A detached identity choice cannot replay a settled question');
  }
  }
  for (const question of [
    'Is "Jordan Example" also this buyer?',
    'Is Jordan Example also this buyer?',
    'Is “Jordan Example” also the same caller?',
    'Does “Example Team” (team@example.invalid) also belong to Alex Example?',
    'Does "Example Team" (team@example.invalid) also belong to Alex Example?',
    'Does Jordan Example also belong to Alex Example?',
  ]) {
    await page.evaluate(question => renderWorkflow({task_workflow_id:'named-identity-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question}),question);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),identityLabels);
  }
  for (const [index, question, labels, answer] of [
    [1, 'I found duplicate profiles for Alex Example / Alex E. Should I keep primary@example.invalid as the primary email before merging and completing the send/post?',
      ['Yes—keep primary@example.invalid'], 'Yes, keep primary@example.invalid as the primary email.'],
    [2, 'Was the caller Alex Example (primary@example.invalid) or Jordan Example (no email listed)? Both profiles use this phone number.',
      ['Alex Example (primary@example.invalid)','Jordan Example (no email listed)'], 'Jordan Example (no email listed)'],
    [3, 'I found two Example Caller profiles, so the account-merge workflow requires confirming the primary email before proceeding.\n\nShould I keep primary@example.invalid? Nothing has been sent or posted yet.',
      ['Yes—keep primary@example.invalid'], 'Yes, keep primary@example.invalid as the primary email.'],
    [4, 'Should we retain **primary@example.invalid**? Nothing has been sent or posted yet.',
      ['Yes—keep primary@example.invalid'], 'Yes, keep primary@example.invalid as the primary email.'],
  ]) {
    const id = `saved-question-${index}`;
    savedRuns = [{id, route:'xa-quick-slack', query:'Synthetic escalation', state:'finished',
      workflowId:id, createdAt:Date.now()-2000, updatedAt:Date.now()-1000,
      data:{status:'finished',route:'xa-quick-slack',workflow_id:id,
        result:question + '\n\nNothing sent or posted yet.',
        workflow:{stage:'uncertain',message:'Project response received.'}}}];
    const before = calls.length;
    await page.reload();
    await page.waitForFunction(id => requestRuns().has(id),id);
    await page.evaluate(id => showRequest(id),id);
    assert.equal(calls.length,before,'Opening saved history must never execute the workflow');
    assert.equal(await page.locator('#workflow-heading').textContent(),'Your input is needed');
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels);
    assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),0);
    assert.equal(await page.locator('#query').isEnabled(),true);
    await page.getByRole('button',{name:labels.at(-1),exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).workflow_id,id);
    assert.equal(calls.at(-1).workflow_action,'reply');
    assert.equal(calls.at(-1).query,answer);
    complete();
    await page.waitForFunction(() => !runInFlight);
  }
  // Screenshot-shaped regressions use synthetic identities only. Missing facts
  // must get entry controls, never a guessed identity/email or an automatic run.
  for (const [index, question, labels, selected, answer] of [
    [1, 'Not posted yet. This phone matches Alex Example, Jordan Example, and Taylor Example. What is the caller’s name and primary email?',
      ['Alex Example','Jordan Example','Taylor Example'], 'Taylor Example', 'Taylor Example'],
    [2, 'Do you mean Alex Example only, or Alex plus someone named Jordan? If two people, what’s Jordan’s last name?',
      ['Alex Example only','Alex plus someone named Jordan'], 'Alex Example only', 'Alex Example only'],
    [3, 'What is Alex Example’s primary email? The matching profile has no email, and I need it to resolve the duplicate records before posting.',
      ['Enter primary email','No email available'], 'No email available', 'No primary email is available for this caller.'],
  ]) {
    const before = calls.length;
    await page.evaluate(({index,question}) => {
      chooseWorkspace('xa-notes');
      notesChat = {id:'synthetic-notes',call_id:`new-wording-${index}`,ready:true,needs_input:true};
      displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,
        input_question:question,task_post_requested:true,result:question},1);
    },{index,question});
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels);
    assert.equal(calls.length,before,'Rendering never answers the question');
    await page.getByRole('button',{name:selected,exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.at(-1).query,answer);
    assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:`new-wording-${index}`,action:'follow_up'});
    complete();
    await page.waitForFunction(() => !runInFlight);
  }
  // Caller lookup is not a primary-email decision. An old combined question
  // must not silently submit just the email half of the operator's answer.
  for (const [question,labels,answer] of [
    ['Not posted. No matching customer found by phone. What’s the agent’s name or email?',
      ['No name or email available','Enter caller details'],'No name or email is available for this caller.'],
    ['What’s the caller’s name or OpsHub customer page link? No email is required.',
      ['Recheck caller phone','Enter OpsHub customer link'],'Recheck caller phone'],
  ]) {
    const before=calls.length;
    await page.evaluate(question=>{
      chooseWorkspace('xa-notes');
      notesChat={id:'synthetic-notes',call_id:'lookup-call',ready:true,needs_input:true};
      displayRunResult({route:'xa-notes',status:'finished',notes_chat:notesChat,needs_input:true,
        input_question:question,task_post_requested:true,result:question},1);
    },question);
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),labels);
    assert.equal(await page.locator('#workflow-panel').getAttribute('data-contact-review'),'lookup');
    assert.doesNotMatch(await page.locator('#workflow-panel').innerText(),/primary email|agent’s name|profile review/i);
    assert.equal(await page.locator('#workflow-reply').isVisible(),false);
    await page.getByRole('button',{name:labels[1],exact:true}).click();
    assert.equal(await page.locator('#workflow-reply').evaluate(el=>el===document.activeElement),true);
    assert.equal(calls.length,before);
    await page.getByRole('button',{name:labels[0],exact:true}).click();
    await page.waitForFunction(()=>runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,answer);
    assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'lookup-call',action:'follow_up'});
    complete();await page.waitForFunction(()=>!runInFlight);
  }
  // Unknown facts retain entry. Verification already opens its answer field
  // directly; exercise the separate retained merge-task shortcut as well.
  for (const mode of ['notes','task','verification','escalation']) {
    const before = calls.length;
    await page.evaluate(mode => {
      const question = 'Please clarify the missing detail for this request.';
      if (mode === 'notes') {
        chooseWorkspace('xa-notes');
        notesChat = {id:'synthetic-notes',call_id:'fallback-call',ready:true,needs_input:true};
        renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:question});
      } else if (mode === 'task' || mode === 'verification') {
        renderWorkflow({task_workflow_id:'fallback-task',task_route:mode==='task'?'xa-admin-account-merge':'agent-verification',needs_input:true,input_question:question});
      } else {
        chooseWorkspace('xa-quick-slack');
        renderWorkflow({workflow_id:'fallback-flow',workflow:{stage:'needs_input',question}});
      }
    },mode);
    const direct = mode === 'verification';
    assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),direct ? [] : ['Answer question'],mode);
    assert.equal(await page.locator('#workflow-reply').isVisible(),true,'Pending questions always allow a typed answer');
    const entryHandle = direct ? null : await page.getByRole('button',{name:'Answer question',exact:true}).elementHandle();
    await page.locator('#workflow-reply').fill('Keep this draft');
    if (direct) assert.match(await page.locator('#workflow-reply').getAttribute('placeholder'),/Start typing your answer/);
    else {
      const priorHeight = (await page.locator('#workflow-reply').boundingBox()).height;
      await page.getByRole('button',{name:'Answer question',exact:true}).click();
      assert.equal(await entryHandle.isVisible(),false);
      assert.ok((await page.locator('#workflow-reply').boundingBox()).height>priorHeight);
    }
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Keep this draft');
    assert.equal(await page.locator('#workflow-reply').isVisible(),true);
    assert.equal(await page.locator('#workflow-reply').evaluate(el => el === document.activeElement),true);
    assert.equal(calls.length,before,'Opening answer entry never submits');
    await page.locator('#workflow-reply').fill('Synthetic clarification');
    await page.getByRole('button',{name:'Submit answer',exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,'Synthetic clarification');
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'fallback-call',action:'follow_up'});
    if (mode === 'task' || direct) assert.equal(calls.at(-1).task_workflow_id,'fallback-task');
    if (mode === 'escalation') assert.equal(calls.at(-1).workflow_id,'fallback-flow');
    complete();
    await page.waitForFunction(() => !runInFlight);
    if (entryHandle) await entryHandle.evaluate(button => button.click());
    assert.equal(calls.length,before+1,'Detached entry buttons cannot resume completed questions');
  }
  await page.evaluate(() => {
    chooseWorkspace('xa-notes');
    notesChat = {id:'synthetic-notes',call_id:'email-entry',ready:true,needs_input:true};
    renderWorkflow({notes_chat:notesChat,needs_input:true,input_question:'What is the caller’s primary email?'});
  });
  const beforeEmail = calls.length;
  await page.getByRole('button',{name:'Enter primary email',exact:true}).click();
  assert.equal(calls.length,beforeEmail);
  await page.locator('#workflow-reply').fill('new@example.invalid');
  await page.evaluate(() => {notesChat = {...notesChat,call_id:'other-caller'};});
  await page.getByRole('button',{name:'Submit answer',exact:true}).click();
  assert.equal(calls.length,beforeEmail,'Typed answers cannot cross callers either');
  await page.evaluate(() => {notesChat = {...notesChat,call_id:'email-entry'};});
  await page.locator('#workflow-reply').press('Enter');
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.at(-1).query,'new@example.invalid');
  assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'email-entry',action:'follow_up'});
  complete();
  await page.waitForFunction(() => !runInFlight);
  // A compound native confirmation is one pending reply with independently
  // selected answers, not a single email click that silently confirms identity.
  const combinedQuestion = 'Not posted yet. The phone matches Alex Example and an unnamed profile. Are both Alex’s, and should primary@example.invalid be the primary email?';
  for (const mode of ['notes','task','escalation']) {
    const before = calls.length;
    const renderCombined = async () => page.evaluate(({mode,question}) => {
      if (mode === 'notes') {
        chooseWorkspace('xa-notes');
        notesChat = {id:'synthetic-notes',call_id:'combined-call',ready:true,needs_input:true};
        displayRunResult({status:'partial',route:'xa-notes',notes_chat:notesChat,needs_input:true,input_question:question,result:question},1);
      } else if (mode === 'task') {
        renderWorkflow({task_workflow_id:'combined-task',task_route:'xa-admin-account-merge',needs_input:true,input_question:question});
      } else {
        chooseWorkspace('xa-quick-slack');
        renderWorkflow({workflow_id:'combined-flow',workflow:{stage:'needs_input',question}});
      }
    }, {mode,question:combinedQuestion});
    await renderCombined();
    if (mode === 'notes') {
      savedRuns = [{id:'saved-combined-confirmation',route:'xa-notes',query:'Synthetic caller note',state:'finished',
        createdAt:Date.now()-2000,updatedAt:Date.now()-1000,
        data:{status:'partial',route:'xa-notes',notes_chat:{id:'synthetic-notes',call_id:'combined-call',ready:true,needs_input:true},
          needs_input:true,input_question:combinedQuestion,result:combinedQuestion}}];
      await page.reload();
      await page.waitForFunction(() => requestRuns().has('saved-combined-confirmation'));
      await page.evaluate(() => showRequest('saved-combined-confirmation'));
    }
    assert.equal(await page.locator('#workflow-buttons fieldset').count(),2);
    assert.equal(calls.length,before,'Rendering confirmation groups never submits');
    const emailYes = page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true});
    await emailYes.click();
    assert.equal(calls.length,before,'Selecting email does not run the workflow');
    assert.doesNotMatch(await page.locator('#workflow-reply').inputValue(),/Alex|same person|merge/);
    if (mode === 'notes') {
      for (const width of [1440,390]) {
        await page.setViewportSize({width,height:1100});
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,`No confirmation overflow at ${width}px`);
      }
      await page.setViewportSize({width:1440,height:1100});
      if (process.env.CONFIRMATION_SCREENSHOT) await page.locator('#workflow-panel').screenshot({path:process.env.CONFIRMATION_SCREENSHOT});
    }
    await page.getByRole('group',{name:'Are both Alex’s?',exact:true}).getByRole('button',{name:'Yes',exact:true}).click();
    await page.waitForFunction(() => runInFlight);
    const reply = 'Regarding “Are both Alex’s?”: Yes.\nRegarding “should primary@example.invalid be the primary email?”: Yes.';
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).query,reply);
    if (mode === 'notes') assert.deepEqual(calls.at(-1).notes_chat_context,{id:'synthetic-notes',call_id:'combined-call',action:'follow_up'});
    if (mode === 'task') assert.equal(calls.at(-1).task_workflow_id,'combined-task');
    if (mode === 'escalation') assert.equal(calls.at(-1).workflow_id,'combined-flow');
    complete(); await page.waitForFunction(() => !runInFlight);
    await renderCombined();
    const staleEmail = await page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true}).elementHandle();
    await renderCombined();
    await staleEmail.evaluate(button => button.click());
    assert.equal(await page.locator('#workflow-reply').inputValue(),'','Even an identical rerender invalidates detached choices');
    await page.locator('#workflow-answer-details > summary').click();
    await page.locator('#workflow-reply').fill('Keep my custom clarification.');
    await page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true}).click();
    assert.equal(await page.locator('#workflow-reply').inputValue(),'Keep my custom clarification.');
    await page.locator('#workflow-reply').fill('');
    await page.getByRole('button',{name:'No—use a different email',exact:true}).click();
    assert.match(await page.locator('#workflow-reply').inputValue(),/”: No\.$/);
    assert.equal(await page.getByRole('button',{name:'No—use a different email',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('button',{name:'Yes—keep primary@example.invalid',exact:true}).getAttribute('aria-pressed'),'false');
    assert.equal(calls.length,before+1);
    // Even a previously recognized email phrase must not hide the identity
    // decision when both are joined into a single native question.
    await page.evaluate(() => {
      workflowButtons.replaceChildren();
      workflowReply.value = '';
      workflowQuestion.textContent = 'Are both Alex’s, and should I keep primary@example.invalid as the primary email?';
      renderReplyChoices(workflowQuestion.textContent, activeWorkflow);
    });
    assert.equal(await page.locator('#workflow-buttons fieldset').count(),2);
    assert.equal(calls.length,before+1);
  }
  // A native escalation without the special WORKFLOW TICKET heading or tool
  // observations still needs the same explicit Post it control as typed input.
  const beforePost = calls.length;
  await page.evaluate(() => {
    chooseWorkspace('xa-quick-slack');
    requestRuns().set('saved-plain-escalation', {id:'saved-plain-escalation',route:'xa-quick-slack',
      query:'Synthetic escalation',state:'finished',createdAt:Date.now(),
      data:{status:'finished',route:'xa-quick-slack',workflow_id:'synthetic-flow',
        result:'Urgent Escalation\n\nSynthetic assessment follow-up.',
        workflow:{stage:'uncertain',message:'External completion is not confirmed.'}}});
    showRequest('saved-plain-escalation');
  });
  assert.equal(calls.length,beforePost,'Opening the saved escalation never posts');
  const postButton = page.locator('#workflow-buttons').getByRole('button',{name:'Post it',exact:true});
  assert.equal(await postButton.count(),1);
  assert.equal(await page.getByRole('button',{name:'Verify current state',exact:true}).count(),1);
  assert.doesNotMatch(await page.locator('#workflow-reply').getAttribute('placeholder'),/type.*post it/i);
  await postButton.click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,beforePost+1);
  assert.equal(calls.at(-1).workflow_id,'synthetic-flow');
  assert.equal(calls.at(-1).workflow_action,'post_note');
  assert.equal(calls.at(-1).query,'Post OpsHub note','Posting without a Slack receipt must not claim Slack was sent');
  complete();
  await page.waitForFunction(() => !runInFlight);
  assert.equal(await page.locator('#workflow-buttons button').count(),0,'Completion removes posting controls');
  // A numbered ask that offers its own slash-separated answers renders as real
  // controls, and a "provide its …" choice collects the value instead of
  // submitting the ask text. Invented identities reproduce the reported shape.
  const askQuestion = 'Choose an answer to continue the original request.\n\n'
    + '1. Edited/caller profile: “Stephanie Or Paul” / “Paul” / another profile—provide its CONTACT link.\n'
    + '2. Submitted lost-lockbox ticket: provide its Slack permalink / keep pending. The previously supplied links concern Home X-Ray and HOA access, not the shipment.';
  const renderAsks = () => page.evaluate(question => {
    chooseWorkspace('xa-quick-slack');
    displayRunResult({status:'partial',route:'xa-quick-slack',workflow_id:'numbered-asks',
      workflow:{stage:'needs_input',question},needs_input:true,input_question:question,result:question},1);
  }, askQuestion);
  await renderAsks();
  const beforeAsks = calls.length;
  assert.equal(await page.locator('#workflow-buttons fieldset').count(),2,'Each numbered ask is its own decision');
  assert.deepEqual(await page.locator('#workflow-buttons fieldset legend').allTextContents(),
    ['Edited/caller profile','Submitted lost-lockbox ticket']);
  assert.deepEqual(await page.locator('#workflow-buttons button').allTextContents(),
    ['Stephanie Or Paul','Paul','another profile — provide its CONTACT link','provide its Slack permalink','keep pending']);
  assert.equal(calls.length,beforeAsks,'Rendering the numbered asks performs no action');
  assert.match(await page.locator('[data-workflow-blocker]').textContent(),/Home X-Ray and HOA access/,
    'The trailing explanation the controls do not show stays visible');
  const profile = page.getByRole('group',{name:'Edited/caller profile',exact:true});
  const ticket = page.getByRole('group',{name:'Submitted lost-lockbox ticket',exact:true});
  await profile.getByRole('button',{name:'Paul',exact:true}).click();
  assert.equal(calls.length,beforeAsks,'Selecting one numbered answer never submits the other ask');
  await ticket.getByRole('button',{name:'provide its Slack permalink',exact:true}).click();
  const permalink = page.getByRole('textbox',{name:'Slack permalink',exact:true});
  assert.equal(await permalink.isVisible(),true,'A value request opens its own field');
  assert.equal(await page.locator('#workflow-reply').inputValue(),'',
    'Optional free text stays blank instead of exposing the generated answer');
  assert.match(await page.evaluate(()=>workflowForm.choiceDraft),/provide its Slack permalink:\s*$/,
    'The separate structured answer retains its labeled value request without inventing a value');
  await page.locator('#workflow-continue').click();
  assert.equal(calls.length,beforeAsks,'An unset value cannot be submitted');
  await permalink.fill('https://example.invalid/archives/C000000/p1700000000000000');
  await page.locator('#workflow-continue').click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,beforeAsks+1);
  assert.equal(calls.at(-1).query,'Edited/caller profile\nPaul\n\nSubmitted lost-lockbox ticket\nprovide its Slack permalink: https://example.invalid/archives/C000000/p1700000000000000');
  assert.equal(calls.at(-1).workflow_id,'numbered-asks');
  complete();
  await page.waitForFunction(() => !runInFlight);
  // The other offered answer submits as itself, with no invented value.
  await renderAsks();
  const keptBefore = calls.length;
  await ticket.getByRole('button',{name:'keep pending',exact:true}).click();
  await profile.getByRole('button',{name:'Stephanie Or Paul',exact:true}).click();
  await page.locator('#workflow-continue').click();
  await page.waitForFunction(() => runInFlight);
  assert.equal(calls.length,keptBefore+1);
  assert.equal(calls.at(-1).query,'Edited/caller profile\nStephanie Or Paul\n\nSubmitted lost-lockbox ticket\nkeep pending');
  assert.deepEqual(errors,[]);
  console.log('PASS: Every pending question has a button; offered names, meaning alternatives, numbered slash-separated asks, email entry/unavailable and identity choices retain context; saved questions reopen safely; unknown wording opens inline entry; stale typed/button replies and duplicate clicks are blocked.');
} finally {complete?.();await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));}
