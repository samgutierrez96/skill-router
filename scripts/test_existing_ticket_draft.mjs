// Actual warning controls with synthetic tickets; no model or live connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const chats = ['5123456', '5123457'].map((ticket_id, i) => ({
  ticket_id, has_session:true, instruction_mode:i ? 'project-native-v1' : 'legacy',
  context_version:'saved-version', running:false, turn_count:2,
  turns:[{role:'user', text:`Ticket #${ticket_id}`},
    {role:'assistant', status:'finished', text:`\`\`\`\nSaved draft for fixture ticket ${ticket_id}.\n\`\`\`\n\n\`\`\`\nSaved fixture internal note.\n\`\`\``},
    {role:'assistant', status:'finished', text:'Synthetic source-save confirmation, not a draft.'}],
}));
const requests = [];
const freshDraft = '```\nFresh customer reply for latest activity.\n```\n\n```\nFresh internal note for latest activity.\n```';
let failCheck = false;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    requests.push({path, payload});
    if (path === '/api/run' && failCheck === 'disconnect') {
      res.writeHead(200, {'Content-Type':'application/x-ndjson'});
      res.write(JSON.stringify({type:'progress', label:'Reading synthetic ticket'}) + '\n');
      setTimeout(() => res.destroy(), 10);
      return;
    }
    const chat = chats.find(chat => chat.ticket_id === payload.ticket_id);
    const saveEdit = /^Don't say/.test(payload.query || '') && /Save this/.test(payload.query || '');
    const partialNote = /^Give me an internal note/.test(payload.query || '');
    const resultDraft = partialNote ? freshDraft.replace('Fresh internal note for latest activity.','Revised internal note for the requested correction.') : freshDraft;
    const edit = /^Revise the customer reply/.test(payload.query || '') || saveEdit || partialNote;
    if (path === '/api/run' && !failCheck) {
      chat.turns.push({role:'user', text:payload.query}, {role:'assistant', status:'finished',
        ...(edit ? {draft_edit:true,draft_edit_draft:true} : {reply_check:true,reply_check_draft:true}), text:resultDraft});
      chat.turn_count = chat.turns.length;
    }
    const data = path === '/api/run' ? {route:'zendesk', ...(edit ? {draft_edit:true} : {reply_check:true}),
      ...(partialNote ? {internal_note_only:true,customer_reply_preserved:true} : {}),
      ...(saveEdit ? {source_save_draft:true,response_kind:'maintenance',correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/AGENTS.md']}} : {}),
      ...(failCheck ? {status:'error', message:'Synthetic ticket lookup failed.'} : {result:resultDraft,
        ...(edit ? {draft_edit_draft:true} : {reply_check_draft:true})}),
      ticket_id:chat.ticket_id, ticket_chat:chat}
      : path === '/api/zendesk-review' ? {ticket:{ticket_id:payload.ticket_id},review_id:'a'.repeat(32)}
      : path === '/api/ticket-chats'
      ? {tickets:chats, ticket_chat:chats.find(chat => chat.ticket_id === payload.ticket_id)}
      : path === '/api/chat-history' ? {runs:[], preferences:{}, ticket_history:chats}
      : path === '/api/notes-chat' ? {notes_chat:{id:'fixture', ready:true}}
      : {zendesk_project_native:false,zendesk_browser_trial_v1:true}; // Reading a draft must not need an updated model runtime.
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({status:'finished', ...data}));
    return;
  }
  const files = {'/':'index.html','/history-view.js':'history-view.js','/sidebar.js':'sidebar.js','/sidebar.css':'sidebar.css'};
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(files[path], root)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({headless:true});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', () => {throw Error('Opening a saved draft must not prompt to reset it');});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof renderCleanSessionNotice === 'function');
  for (const chat of chats) {
    await page.evaluate(chat => renderCleanSessionNotice(chat, 'Start a clean draft to use only the current Codex project.'), chat);
    assert.doesNotMatch(await page.locator('#clean-session-message').textContent(), /Start a clean draft/, 'Old server responses must not recommend the removed action');
    const liveTicket = page.locator('#clean-session-ticket');
    assert.equal(await liveTicket.getAttribute('href'), `https://opendoor.zendesk.com/agent/tickets/${chat.ticket_id}`);
    assert.equal(await liveTicket.getAttribute('target'), '_blank');
    await page.getByRole('button', {name:'View saved draft', exact:true}).click();
    await page.waitForFunction(id => document.querySelector('#output').textContent.includes(`Saved draft for fixture ticket ${id}.`), chat.ticket_id);
    assert.equal(await page.locator('#output .copy-card').count(), 2, 'Restore the real draft pair, not a later save confirmation');
    assert.doesNotMatch(await page.locator('#output').textContent(), /Synthetic source-save confirmation/);
    assert.equal(await page.locator('#workflow-mode').inputValue(), 'zendesk');
    assert.equal(await page.locator('#workspace-title').textContent(), `Ticket #${chat.ticket_id}`);
    assert.ok(requests.some(request => request.path === '/api/ticket-chats' && request.payload.ticket_id === chat.ticket_id));
    // Cached navigation refreshes asynchronously; finish that refresh before
    // injecting the next ticket's synthetic recovery notice.
    await page.waitForFunction(() => !ticketsLoading);
  }
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => savedTicketDraft({turns:[
    {role:'assistant',status:'finished',text:'Saved correction.'},
    {role:'assistant',status:'finished',text:'```\nOnly one block\n```'},
  ]}) === undefined), true, 'Prose and incomplete output must never count as a draft');
  assert.equal(requests.filter(request => request.path === '/api/run').length, 0, 'No draft generation or reply check is submitted');
  await page.evaluate(chat => displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,status:'needs_input',
    needs_clean_session:true,ticket_chat:chat,message:'Old action session.'}, '0.1'), chats[1]);
  assert.ok((await page.locator('#output').textContent()).includes('Saved draft for fixture ticket 5123457.'), 'Blocked stale actions must not blank the existing draft');
  assert.match(await page.locator('#clean-session-message').textContent(), /tell us what you’d like to change below/);
  assert.equal(await page.getByText('Why am I seeing this?', {exact:true}).evaluate(node => node.parentElement.open), false);
  assert.match(await page.locator('#clean-session-notice details').textContent(), /does not mean the ticket is still open/);
  await page.evaluate(() => {nativeProjectAvailable = true; outputHasEdits = true;});
  const checksBefore = requests.length;
  await page.evaluate(() => displayRunResult({route:'zendesk',ticket_id:'5123457',status:'finished',response_kind:'maintenance',
    result:'Source-only correction saved.',correction_save:{status:'saved',source_verified:true,paths:['/synthetic/owner/SKILL.md']}}, '1.0'));
  assert.equal(requests.slice(checksBefore).filter(request => request.path === '/api/run').length,0,'Showing a source-only receipt must not generate drafts automatically');
  assert.ok((await page.locator('#output').textContent()).includes('Saved draft for fixture ticket 5123457.'), 'A source-only receipt must not hide the existing draft');
  assert.equal(await page.getByRole('button', {name:'Update reply & internal note',exact:true}).count(), 0, 'No extra update step is required after a correction');
  await page.locator('#query').fill('Don\'t say "first version". Say "second version". Save this.');
  await page.locator('#submit').click();
  await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Fresh internal note for latest activity.'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh customer reply for latest activity.'));
  assert.match(await page.locator('[data-ticket-draft-saved]').innerText(),/Customer reply and internal note updated · Saved locally · Not posted/);
  assert.equal(await page.locator('#correction-receipt > details').evaluate(node=>node.open), false, 'Successful save details start collapsed');
  assert.equal(await page.locator('#output .copy-card').count(), 2, 'Both new copyable draft boxes must render');
  assert.ok(!(await page.locator('#output').textContent()).includes('Saved draft for fixture ticket 5123457.'), 'Do not display an older draft as the reply-check result');
  let checks = requests.slice(checksBefore).filter(request => request.path === '/api/run');
  assert.equal(checks.length, 1);
  assert.equal(checks[0].payload.ticket_id, '5123457');
  assert.equal(checks[0].payload.query, 'Don\'t say "first version". Say "second version". Save this.');
  assert.doesNotMatch(checks[0].payload.query, /check for new replies/i, 'Updating a draft must not ask for another ticket lookup');
  assert.match(checks[0].payload.correction_example, /Saved draft for fixture ticket 5123457/, 'An explicit correction/save retains the selected draft as evidence');
  assert.equal(checks[0].payload.ticket_correction, undefined);
  await page.evaluate(() => openTicket('5123457'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh internal note for latest activity.'), 'Reopening must restore the latest generated pair, not the old draft');
  failCheck = true;
  assert.equal(await page.locator('#ticket-browser').inputValue(),'agent360');
  await page.locator('#ticket-browser').selectOption('gumloop');
  await page.getByRole('button', {name:'Check for new replies', exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Synthetic ticket lookup failed.'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh internal note for latest activity.'), 'A failed check must not hide the latest saved draft');
  assert.ok((await page.locator('#output').textContent()).includes('could not finish'));
  checks = requests.slice(checksBefore).filter(request => request.path === '/api/run');
  assert.equal(checks.length, 2, 'One request per explicit check, including failures; no auto-retries');
  assert.match(checks[1].payload.query, /^Check for new replies/, 'The actual reply-check control retains its distinct intent');
  assert.equal(checks[1].payload.correction_example, undefined, 'A read-only reply check must not submit edited draft evidence');
  assert.equal(checks[1].payload.ticket_correction, undefined);
  assert.equal(checks[1].payload.browser_trial,'gumloop');
  assert.equal(checks[1].payload.ticket_id,'5123457');
  assert.equal(checks[1].payload.zendesk_review_id,'a'.repeat(32));
  assert.equal(await page.locator('#ticket-browser').inputValue(),'agent360');
  failCheck = 'disconnect';
  await page.getByRole('button', {name:'Check for new replies', exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Reply check could not finish'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh internal note for latest activity.'), 'A disconnected check must preserve the latest saved draft too');
  await page.waitForFunction(() => !document.querySelector('#ticket-check').disabled);
  assert.equal(requests.slice(checksBefore).filter(request => request.path === '/api/run').length, 3);
  assert.equal(requests.filter(request => request.path === '/api/run').at(-1).payload.browser_trial,undefined);
  failCheck = true;
  await page.evaluate(() => {
    const query = 'Revise the customer reply with the missing details.';
    return runRequest(query, null, {query, workflow_route:'zendesk', ticket_id:'5123457'});
  });
  assert.ok((await page.locator('#output').textContent()).includes('Draft edit could not finish'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh internal note for latest activity.'), 'Failed draft edits preserve the successful pair');
  assert.equal(await page.locator('.copy-card-header h2[data-previous-draft]').count(),2,
    'Both preserved cards carry their own not-revised label, even below the error');
  assert.match(await page.locator('.copy-card-header h2').nth(1).textContent(),/Internal note · Previous version — not revised/);
  assert.equal(await page.locator('#output .copy-card pre').nth(1).textContent(),'Fresh internal note for latest activity.',
    'The warning never becomes part of copyable or editable draft text');
  assert.doesNotMatch(await page.evaluate(()=>currentOutput()),/Previous version — not revised/,
    'Presentation labels cannot leak into draft submissions or source-save evidence');
  await page.evaluate(() => openTicket('5123457'));
  assert.ok((await page.locator('#output').textContent()).includes('Fresh internal note for latest activity.'));
  assert.deepEqual(errors, []);
  assert.equal(requests.filter(request => request.payload.action === 'clean_session').length, 0, 'Existing sessions must not be reset');
  assert.equal(requests.filter(request => request.payload.action && !['status','mark_read','read'].includes(request.payload.action)).length, 0);
  assert.equal(requests.filter(request => request.payload.action === 'read').length,2,'Each explicit latest-reply check gets one bound read; revisions do not reread');
  failCheck = false;
  const beforeRevision = requests.filter(request => request.path === '/api/run').length;
  const pendingNote = 'Give me an internal note saying I filed the ticket with pricing.';
  await page.evaluate(({ticket,query}) => requestRuns().set('blocked-note', {
    id:'blocked-note',ticketId:ticket,route:'zendesk',query,state:'needs_input',
    createdAt:Date.now()+1000,data:{status:'needs_input',needs_clean_session:true,message:'Saved instructions changed.'},
  }), {ticket:chats[1].ticket_id,query:pendingNote});
  await page.evaluate(chat => renderCleanSessionNotice(chat, 'Saved instructions changed.'), chats[1]);
  await page.getByRole('button', {name:'Update draft',exact:true}).click();
  await page.waitForFunction(() => !runInFlight && document.querySelector('[data-ticket-draft-saved]'));
  assert.match(await page.locator('[data-ticket-draft-saved]').innerText(),/Drafts unchanged · Saved locally · Not posted/);
  const revisionRuns = requests.filter(request => request.path === '/api/run').slice(beforeRevision);
  assert.equal(revisionRuns.length, 1, 'One revision control click starts exactly one draft edit');
  assert.match(revisionRuns[0].payload.query, /^Revise the customer reply and internal note/);
  assert.match(revisionRuns[0].payload.query, /using my saved corrections and the existing draft/);
  assert.match(revisionRuns[0].payload.query, /not a request to check for new replies/);
  assert.ok(revisionRuns[0].payload.query.includes(JSON.stringify(pendingNote)), 'Recover the pending note wording, not just the previous draft');
  assert.doesNotMatch(revisionRuns[0].payload.query, /^Check for new replies|for the latest activity/i);
  assert.equal(revisionRuns[0].payload.ticket_id, chats[1].ticket_id);
  assert.equal(revisionRuns[0].payload.zendesk_review_id, undefined, 'Draft revisions do not request a fresh inbox review');
  assert.equal(await page.locator('#output .copy-card').count(), 2);
  await page.evaluate(() => openTicket('5123457'));
  assert.equal(requests.filter(request => request.path === '/api/run').length, beforeRevision + 1,
    'Opening a revised draft must not automatically check or revise it again');
  await page.evaluate(({chat, freshDraft}) => displayRunResult({route:'zendesk',ticket_id:chat.ticket_id,
    status:'finished',response_kind:'maintenance',source_save_draft:true,reply_check:true,reply_check_draft:true,
    result:freshDraft,ticket_chat:chat,correction_save:{status:'blocked',draft_only:true,
      message:'Reusable source context still needed.',paths:[]}}, '0.1'), {chat:chats[1],freshDraft});
  assert.equal(await page.locator('#output .copy-card').count(), 2);
  assert.match(await page.locator('[data-ticket-draft-saved]').innerText(), /Saved locally · Not posted/);
  assert.doesNotMatch(await page.locator('#output').textContent(), /Saved for future replies/);
  assert.match(await page.locator('#output').textContent(), /Fresh customer reply/);
  assert.match(await page.locator('#correction-receipt').textContent(), /Reusable source context still needed/);
  const beforeNote = requests.filter(request => request.path === '/api/run').length;
  await page.locator('#query').fill('Give me an internal note saying I filed the ticket with pricing.');
  await page.locator('#submit').click();
  await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Internal note updated · Saved locally · Not posted'));
  assert.equal(requests.filter(request => request.path === '/api/run').length, beforeNote + 1);
  assert.match(await page.locator('#output').textContent(), /Revised internal note for the requested correction/);
  assert.equal(await page.locator('.copy-card-header h2[data-previous-draft]').count(),0,
    'A successful new revision removes the previous-version warning');
  assert.doesNotMatch(await page.locator('#output').textContent(), /could not finish|Check previous request/);
  console.log('PASS: one submitted wording correction saves and returns both drafts in-place; source-only saves and edit/check failures keep drafts; receipts collapse; no reset, send, post or automatic retries.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
