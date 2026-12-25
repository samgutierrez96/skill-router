/* Display-only history model. Nothing here is sent to an agent or connector. */
(function (root) {
  'use strict';
  const labels = {all:'All conversations', starred:'Starred', attention:'Needs attention', 'ticket-merges':'Ticket merge review', notes:'Call notes', escalations:'Escalations', zendesk:'Zendesk', merges:'Account merges', verifications:'Agent verification', other:'Other workflows', unclassified:'Unclassified'};
  const workflowNames = {notes:'OpsHub note', escalations:'Escalation', zendesk:'Zendesk ticket', merges:'Account merge', verifications:'Agent verification'};
  const workflowTerms = {notes:'call notes OpsHub note', escalations:'escalate escalated escalating escalation Slack',
    zendesk:'Zendesk ticket', merges:'account merge merges merged merging duplicate accounts profiles',
    verifications:'agent verification verify agent verified Alfred'};
  function category(route, ticketId) {
    if (ticketId || route === 'zendesk') return 'zendesk';
    if (route === 'xa-notes') return 'notes';
    if (['xa-quick-slack', 'escalation'].includes(route)) return 'escalations';
    if (route === 'xa-admin-account-merge') return 'merges';
    if (route === 'agent-verification') return 'verifications';
    return 'unclassified';
  }
  function conversationIntent(query) {
    // Presentation only: use an explicit operator change, never assistant prose,
    // quoted caller speech or the ordinary final "post it" escalation step.
    const source = String(query || '').toLowerCase().replace(/’/g, "'")
      .replace(/\bdont\b/g, "don't")
      .replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/^\s*>[^\n]*/gm, ' ')
      .replace(/^[ \t]*(?:property address|reason for call|customer concerns|solution offered|follow up link):[^\n]*/gm, ' ')
      .replace(/"[^"\n]*"|“[^”\n]*”|(?<!\w)'[^'\n]+'(?!\w)|`[^`\n]+`/g, ' ');
    let intent = null, cancellation = false;
    for (let clause of source.split(/[.!?;\n]+/)) {
      clause = clause.trim();
      if (/\b(?:caller|customer|seller|buyer|agent)\s+(?:called|said|says|asked|wants)\b|\b(?:save|remember|instructions?|guidance|example|hypothetical)\b/.test(clause)
          || /^(?:if|when|why|how|should|what|could|would|did|can i|can we)\b/.test(clause)) continue;
      if (/\b(?:do not|don't|never)\s+(?:cancel|skip|drop|switch|change|convert|make)\b/.test(clause)) continue;
      const note = /\b(?:(?:call|opshub|post.call)\s+)?note\b/.test(clause);
      const cancelled = /\b(?:do not|don't|never|no need to)\s+escalate\b|\b(?:no need for|don't need|do not need)\s+(?:(?:an?|the)\s+)?(?:escalation|slack)\b|\b(?:cancel|skip|drop)\s+(?:(?:the|this|that)\s+)?(?:escalation|slack)\b|\bno\s+escalation\b|\bnot\s+(?:an?\s+)?escalation\b|\bescalation\s+(?:(?:is|was)\s+)?(?:not needed|not required|cancelled|canceled)\b|\b(?:do not|don't)\s+send\s+(?:(?:the|this|that)\s+)?(?:slack|escalation)\b/.test(clause);
      const noteType = /\b(?:this|that|it)\s+(?:is|was|should be|should've been|should have been)\s+(?:(?:just|only)\s+)?(?:an?\s+)?(?:(?:call|opshub|post.call)\s+)?note\b|\b(?:switch|change|convert|make)\s+(?:(?:this|that|it|the call|the workflow)\s+)?(?:from\s+(?:an?\s+)?escalation\s+)?(?:to|into)\s+(?:(?:just|only)\s+)?(?:an?\s+)?(?:(?:call|opshub|post.call)\s+)?note\b/.test(clause);
      cancellation ||= cancelled;
      if (note && (cancellation || noteType) && !/\b(?:not|isn't|is not|don't|do not)\s+(?:just\s+|only\s+)?(?:an?\s+)?(?:(?:call|opshub)\s+)?note\b|\b(?:don't|do not|never)\s+(?:switch|change|convert|make|post)\b/.test(clause)) intent = 'notes';
      else if (!cancelled && /(?:^|\b(?:actually|now|please|instead|also)\s+)(?:escalate\b|send\s+(?:(?:the|this|that)\s+)?(?:slack|escalation)\b)|\b(?:switch|change|convert)\s+(?:(?:this|that|it)\s+)?(?:back\s+)?to\s+(?:an?\s+)?escalation\b/.test(clause)) {intent = 'escalations'; cancellation = false;}
    }
    return intent;
  }
  function conversationCategory(run, runs = []) {
    const fallback = category(run?.route, run?.ticketId);
    if (fallback !== 'escalations') return fallback;
    // Combined sidebar rows, unrelated callers and later turns cannot change
    // the selected original workflow/version. Transport IDs stay untouched.
    const owner = originalWorkflowId(run);
    const members = runs.filter(item => originalWorkflowId(item) === owner && key(item) === key(run)
      && category(item.route, item.ticketId) === 'escalations'
      && Number(item.createdAt || 0) <= Number(run.createdAt || 0));
    if (!members.some(item => item.id === run.id)) members.push(run);
    let result = fallback;
    for (const item of members.sort((a,b)=>Number(a.createdAt || 0)-Number(b.createdAt || 0))) {
      if (['review','maintenance'].includes(item.data?.response_kind)) continue;
      result = conversationIntent(item.query) || result;
    }
    return result;
  }
  function followupCallId(payload) {
    return !payload?.new_chat && payload?.notes_chat_context?.action === 'follow_up' ? payload.notes_chat_context.call_id : null;
  }
  function key(run) {
    if (run.route === 'xa-notes' && run.notesRecovery?.call_id) return `notes:${run.notesRecovery.call_id}`;
    if (['review','maintenance'].includes(run.data?.response_kind) && run.data.review_conversation_key) return run.data.review_conversation_key;
    if (run.ticketId) return `ticket:${run.ticketId}`;
    const data = run.data || {};
    if (run.route === 'xa-notes') {
      if (data.request_started === false && data.recovery_action === 'new_call')
        return run.origin_workflow_id || `notes:${run.id}`;
      const call = data.notes_chat?.call_id || run.notesCallId || followupCallId(run.payload);
      return call ? `notes:${call}` : run.origin_workflow_id || `notes:${run.id}`;
    }
    const workflow = data.workflow_id || data.task_workflow_id || run.workflowId;
    return workflow ? `workflow:${String(workflow).replace(/^task:/, '')}` : run.origin_workflow_id || `request:${run.id}`;
  }
  function originalWorkflowId(run) { return run.origin_workflow_id || key(run); }
  function displayKey(run, preferences = {}) {
    let id = run.origin_workflow_id || run.historyDisplayKey || run.displayParentKey || key(run);
    const visited = new Set();
    while (!visited.has(id) && preferences[id]?.combinedInto) {
      visited.add(id); id = preferences[id].combinedInto;
    }
    return visited.has(id) ? key(run) : id;
  }
  function handled(row) {
    const saved = row.handled?.requests;
    return Boolean(saved && row.runs?.length && row.state !== 'running'
      && Object.keys(saved).length === row.runs.length
      && row.runs.every(run => run.state !== 'running' && saved[run.id] === run.updatedAt));
  }
  function handledNoteTarget(run, runs = [], preferences = {}) {
    if (!run || run.ticketId || !['xa-notes','xa-quick-slack'].includes(run.route)) return null;
    const members = runs.filter(item => displayKey(item, preferences) === displayKey(run, preferences));
    const preference = preferences[displayKey(run, preferences)] || {};
    if (new Set(members.map(originalWorkflowId)).size !== 1
        || !handled({runs:members, handled:preference.handled})) return null;
    return [...members].sort((a,b)=>Number(b.updatedAt || 0)-Number(a.updatedAt || 0)
      || Number(b.createdAt || 0)-Number(a.createdAt || 0) || b.id.localeCompare(a.id))[0] || null;
  }
  function noteObservation(run) {
    const checked = run?.data?.note_observation;
    if (checked?.version !== 1 || checked.request_id !== run.id
        || checked.request_version !== run.updatedAt || checked.origin_workflow_id !== originalWorkflowId(run)) return null;
    if (checked.state === 'confirmed' && (!/^[A-Za-z0-9_-]{1,200}$/.test(checked.receipt?.note_id || '')
        || !/^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]{1,200}$/.test(checked.receipt?.customer_url || '')
        || !/^[a-f0-9]{64}$/.test(checked.receipt?.body_sha256 || ''))) return null;
    return checked;
  }
  function noteObservationRefresh(existing, saved) {
    const checked = noteObservation(saved), before = existing?.data || {}, after = saved?.data || {};
    const without = data => {const {note_observation, ...rest} = data; return JSON.stringify(rest);};
    return Boolean(checked && existing.id === saved.id && existing.route === saved.route
      && existing.updatedAt === saved.updatedAt && existing.createdAt === saved.createdAt
      && existing.state !== 'running' && existing.state === saved.state
      && originalWorkflowId(existing) === originalWorkflowId(saved)
      && checked.checked_at > (noteObservation(existing)?.checked_at || 0)
      && without(before) === without(after));
  }
  const text = value => String(value || '').replace(/```(?:\w+)?\s*/g, '').replace(/\s+/g, ' ').trim();
  const normalize = value => text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function sourceSavePresentation(data = {}) {
    const receipt = data.correction_save;
    if (!receipt || receipt.status === 'not_applicable') return null;
    const verified = (receipt.status === 'saved' && receipt.source_verified === true)
      || (receipt.status === 'already_covered' && receipt.evidence_verified === true);
    const unconfirmed = ['blocked','unverified'].includes(receipt.status)
      || (['saved','already_covered'].includes(receipt.status) && !verified);
    const sourceOnly = data.route === 'zendesk' && Boolean(data.ticket_id)
      && !data.source_save_draft && !data.reply_check && !data.draft_edit && !data.context_only
      && (String(data.result || '').match(/```[^\n]*\n[\s\S]*?```/g) || []).length < 2;
    return {verified, unconfirmed, sourceOnly, blocked:receipt.status === 'blocked'};
  }
  function latestTicketSourceReview(chat, runs = []) {
    const last = [...(chat?.turns || [])].reverse().find(turn=>turn.role==='assistant');
    const at = Number(last?.at || 0) * 1000;
    return runs.filter(run=>{
      if (String(run.ticketId) !== String(chat?.ticket_id) || run.state !== 'finished') return false;
      const data = {route:run.route,ticket_id:run.ticketId,...run.data};
      if (!sourceSavePresentation(data)?.sourceOnly) return false;
      return run.id === last?.request_id || (at > 0 && Number(run.updatedAt || run.createdAt) >= at)
        || (chat.context_version && data.ticket_chat?.context_version === chat.context_version);
    }).sort((a,b)=>(b.updatedAt || b.createdAt || 0)-(a.updatedAt || a.createdAt || 0))[0] || null;
  }
  function pendingTicketCorrection(number, runs = []) {
    const latest = runs.filter(run => String(run.ticketId) === String(number)
      && run.data?.correction_save && run.data.correction_save.status !== 'not_applicable')
      .sort((a,b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
    const receipt = latest?.data.correction_save;
    return receipt && ['blocked','unverified','pending','cancelled'].includes(receipt.status) ? receipt : null;
  }
  function ticketDraftBoxes(turn) {
    if (turn?.role !== 'assistant' || turn.status !== 'finished' || turn.context_only
        || (turn.draft_edit && !turn.draft_edit_draft) || (turn.reply_check && !turn.reply_check_draft)) return null;
    const boxes = [...String(turn.text || '').matchAll(/^```\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    return boxes.length === 2 && boxes.every(box=>box[1].trim()) ? boxes.map(box=>box[1]) : null;
  }
  function ticketDraftOutcome(chat) {
    const turns = chat?.turns || [];
    const index = turns.findLastIndex(turn=>ticketDraftBoxes(turn));
    if (index < 0) return null;
    const draft = turns[index], boxes = ticketDraftBoxes(draft);
    const previous = turns.slice(0,index).findLast(turn=>ticketDraftBoxes(turn));
    if ((!previous && !draft.manual_edit && !draft.draft_edit)
        || (!draft.manual_edit && !draft.draft_edit && !draft.reply_check)) return null;
    const before = previous && ticketDraftBoxes(previous);
    const fields = ['customer-reply','internal-note'].filter((field,i)=>before
      ? boxes[i] !== before[i] : draft.draft_update?.fields?.includes(field));
    // A transport placeholder is not a customer-facing reply update. Do not
    // infer a no-reply decision from ordinary reply prose.
    const noReply = root.TicketSubmit?.isNoReply?.(boxes[0])
      ?? /^\s*\[\s*no (?:reply|response)\b[\s\S]*\]\s*$/i.test(boxes[0]);
    const visibleFields = fields.filter(field=>field !== 'customer-reply' || !noReply);
    const label = visibleFields.length === 2 ? 'Customer reply and internal note updated'
      : visibleFields[0] === 'customer-reply' ? 'Customer reply updated'
      : visibleFields[0] === 'internal-note' ? 'Internal note updated' : 'Drafts unchanged';
    return {draft,index,previous,fields:visibleFields,noReply,boxes,
      headline:label + ' · Saved locally · Not posted', at:draft.at};
  }
  function ticketDraftFailure(run = {}, chat) {
    const data = run.data || run;
    if (!['error','timeout','contract_error','cancelled'].includes(data.status)) return false;
    // A saved draft never resolves an operational or reusable-source outcome.
    if (data.recovery_action === 'source_save' || data.recovery_required || data.needs_input
        || data.workflow || data.post_status || data.post_receipt || data.submit_receipt
        || data.action_outcome || data.external_action_unconfirmed) return false;
    if (data.draft_edit || data.reply_check) return true;
    if (data.status !== 'contract_error') return false;
    const id = run.id || data.request_id;
    const user = chat?.turns?.find(turn=>turn.role === 'user' && turn.request_id === id);
    let query = String(run.query || user?.text || '').toLowerCase().replace(/’/g,"'");
    query = query.replace(/```[\s\S]*?(?:```|$)|"[^"\n]*"|“[^”\n]*”/g,' ');
    query = query.replace(/\b(?:i'll|ill|i will|i'm going to|i am going to)\s+(?:go\s+(?:ahead\s+)?and\s+)?(?:close|send|post|submit)\b/g,' ');
    query = query.replace(/\b(?:do not|don't|never)\s+(?:send|post|close|submit)(?:\s*(?:,|or|and)\s*(?:send|post|close|submit))*/g,' ');
    return /\b(?:redraft|revise|rewrite|reword|edit|draft|correct|update)\b/.test(query)
      && /\b(?:note|reply|draft|response)\b/.test(query)
      && !/\b(?:send|post|submit|merge|close|schedule|publish|save|remember)\b/.test(query);
  }
  function ticketDraftSupersedes(chat, run = {}) {
    const outcome = ticketDraftOutcome(chat);
    if (!outcome) return false;
    const data = run.data || run, id = run.id || data.request_id;
    // Only the draft portion of an unsubmitted correction can be superseded.
    // Its separate source receipt stays pending until verified independently.
    const preflight = id && data.status === 'needs_input' && data.needs_clean_session
      && data.source_save_draft && data.turn_submitted === false && !data.workflow
      && !data.recovery_required && !data.action_outcome && !data.external_action_unconfirmed
      && !data.post_status && !data.post_receipt && !data.submit_receipt;
    if (!preflight && !ticketDraftFailure(run,chat)) return false;
    // Require persisted same-ticket chronology, not timestamps or missing
    // receipts. Result matching is a compatibility path for old response views.
    if (String(run.ticketId || data.ticket_id || chat.ticket_id) !== String(chat.ticket_id)) return false;
    const matches = chat.turns.map((turn,index)=>({turn,index})).filter(({turn})=>turn.role === 'assistant'
      && (id ? turn.request_id === id : data.result && turn.text === data.result));
    if (matches.length !== 1 || matches[0].index >= outcome.index) return false;
    const failed = matches[0].turn;
    return preflight ? failed.status === 'needs_input' && failed.reply_check === true
      && failed.incoming_id === outcome.draft.incoming_id && outcome.fields.length > 0
      : ['error','timeout','contract_error','cancelled'].includes(failed.status);
  }
  function matches(value, query) {
    if (!text(query)) return true; // Workflow counts need no full-text normalization.
    const haystack = normalize(value), words = normalize(query).split(/\s+/).filter(Boolean);
    return words.every(word => haystack.includes(word) ||
      (/^[+\d().-]+$/.test(word) && /\d/.test(word) && haystack.replace(/\D/g, '').includes(word.replace(/\D/g, ''))));
  }
  function excerpt(value, query, limit = 120) {
    const clean = text(value);
    if (!query) return clean.slice(0, limit) + (clean.length > limit ? '…' : '');
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    const positions = terms.map(term => normalize(clean).indexOf(term)).filter(pos => pos >= 0);
    const start = positions.length ? Math.max(0, Math.min(...positions) - 35) : 0;
    return (start ? '…' : '') + clean.slice(start, start + limit) + (clean.length > start + limit ? '…' : '');
  }
  function withoutManualFormReminders(value, context = value) {
    const source = String(value || '');
    if (!/^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$/m.test(context || '')) return source;
    const reminder = /^(?:(?:[^\n:?!\.]{1,120})\??[:：][ \t]*)?(?:please[ \t]+)?(?:select|choose|pick)[ \t]+(?:the[ \t]+)?(?:appropriate[ \t]+|applicable[ \t]+|matching[ \t]+|correct[ \t]+)?(?:dropdown|drop-down)[ \t]+(?:option|selection)[ \t]+manually(?:[ \t]+in[ \t]+Slack)?[.!]?$/i;
    return source.split('\n').filter((line, index, lines) => {
      const following = lines.slice(index + 1).find(row => row.trim())?.trim() || '';
      return !reminder.test(line.replace(/^[ \t]*[-*•][ \t]+/, '').replace(/\*\*/g, '').trim())
        || /^(?:[-*•]|\d+[.)])[ \t]+/.test(following);
    }).join('\n');
  }
  function workflowTicketHandoff(data = {}) {
    data = actionHandoff(data);
    const state = data.workflow || {}, source = String(data.result || '');
    if (data.route !== 'xa-quick-slack' || !/^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$/m.test(source)
        || state.blocker_code || data.blockers?.length || data.source_refresh_required || data.recovery_required
        || state.posted_note || !['prepared','uncertain','needs_input'].includes(state.stage)) return data;
    const retained = data.input_question || state.question || '';
    if (!retained || withoutManualFormReminders(retained, source).trim() || inputQuestion(source)) return data;
    return {...data, needs_input:false, input_question:'', workflow:{...state, stage:'prepared', question:'',
      message:'Ticket prepared, not submitted. After filing it in Slack, click Post it to post the OpsHub note with its verified link.'}};
  }
  function withoutActionHandoffReminders(value) {
    // "Send manually" can omit the object, but still requires a Post it
    // instruction. Keep this grammar in sync with the execution guard.
    const handoff = /(?<![\w])(?:please[ \t]+)?send[ \t]+(?:manually|(?:(?:the|this|that|your)[ \t]+)?(?:(?:existing|saved|pending)[ \t]+)?(?:Slack[ \t]+)?(?:draft|message|escalation|it)\b(?:[ \t]+manually)?)(?:[ \t]+(?:in|to)[ \t]+(?:Slack|[`"“]?#[A-Za-z0-9_-]+[`"”]?))?[ \t]*,?[ \t]+(?:then|and(?:[ \t]+then)?)[ \t]+(?:click|press|say|type|reply(?:[ \t]+with)?)[ \t]+(?:the[ \t]+)?[`"“*_]*Post[ \t]+(?:it|(?:the[ \t]+)?(?:Ops[ \t]*Hub[ \t]+)?note)(?=[ \t`"”*_.,!?;:]|$)[`"”*_]*(?:[ \t]+button)?[.!]?/gi;
    return String(value || '').split('\n').map((line, index, lines) => {
      const following = lines.slice(index + 1).find(row => row.trim())?.trim() || '';
      return line.includes('?') || !/^(?:[-*•]|\d+[.)])[ \t]+/.test(following) ? line.replace(handoff,
        (match, offset) => line.slice(offset + match.length).trimStart().startsWith('?') ? match : '') : line;
    }).join('\n');
  }
  function hasManualPostHandoff(value) {
    // Only an offered command, never draft/delivery evidence. Copy boxes and
    // quoted customer speech cannot supply an actionable UI handoff.
    const outside = String(value || '').replace(/```[\s\S]*?(?:```|$)/g, '')
      .replace(/^[ \t]*>[^\n]*/gm, '');
    return outside.split(/\n|(?<=[.!?])[ \t]+/).some(sentence =>
      /^(?:please[ \t]+)?send[ \t]/i.test(sentence.trim())
      && withoutActionHandoffReminders(sentence) !== sentence);
  }
  // Mirror escalations.assignment_status. A correction still pending is
  // distinct from a missing phone, identity choice or an explicit question.
  function assignmentStatus(value) {
    return /^(?:only )?(?:the|a|an|your) (?:(?:incorrect|wrong|invalid|mistaken) )?(?:phone(?: number)?|contact|number) (?:mis)?assignment (?:remains|is still) unresolved[.!]?$/i.test(
      String(value || '').replace(/\*\*/g,'').trim());
  }
  // A single offer to skip a refused merge is not a new identity decision.
  // This only identifies the offer. It never answers it or authorizes a post.
  function postInsteadOffer(question, outside) {
    const plain = outside.replace(/\*\*/g,'').trim();
    const offer = plain.match(/(?:^|[.!]\s+)((?:would you like me to|should I|do you want me to) post (?:it|the (?:OpsHub )?note) (?:directly )?to [^?\n]{1,110}profile and leave [^?\n]{1,110}(?:account|profile) (?:untouched|unchanged)\?)$/i)?.[1];
    if (!offer || !question || !question.replace(/\*\*/g,'').trim().endsWith(offer)
        || (plain.match(/\?/g) || []).length !== 1 || /^(?:[-*•]|\d+[.)])\s/m.test(plain)
        || !/\bI (?:can['’]t|cannot|won['’]t) (?:safely )?merge\b/i.test(plain)
        || !/\b(?:different|separate) people\b/i.test(plain)
        || !/\b(?:the )?note (?:is (?:still )?|remains )pending\b/i.test(plain)
        || inputQuestion(plain.slice(0,-offer.length))) return '';
    return offer;
  }
  function retainedQuestion(value, context = value) {
    const cleaned = withoutManualFormReminders(value, context).trim();
    if (assignmentStatus(cleaned)) return '';
    const answerable = withoutActionHandoffReminders(cleaned);
    return answerable !== cleaned ? inputQuestion(answerable) : cleaned;
  }
  // Legacy copy-only replies have no draft receipt. Recognize a single
  // explicitly linked reply, never a link found inside the copy or note.
  function preparedThreadReply(data = {}) {
    const state = data.workflow || {};
    if (data.route !== 'xa-quick-slack' || !data.workflow_id || state.stage !== 'prepared'
        || !['partial','finished'].includes(data.status) || state.workflow_ticket || state.ticket_preview
        || state.ticket_fields_ready !== undefined || state.question || state.blocker_code
        || state.draft_id || state.draft_handoff || state.note_id || state.posted_note || state.posted_notes?.length
        || state.slack_send_confirmed || state.slack_url || state.unverified_notes?.length
        || data.needs_input || data.input_question || data.display_reply_choices || data.blockers?.length
        || data.recovery_required || data.source_refresh_required || data.post_recovery_required
        || data.continuation_blocked || data.post_receipt || data.post_status || data.note_receipts?.length
        || data.note_status?.state === 'confirmed' || data.post_completion_failure
        || ['maintenance','review'].includes(data.response_kind)) return null;
    const source = String(data.result || '').trim();
    // A previous inventory-only hold is not an uncertain draft attempt.
    // Only recognize the explicit no-call handoff with read-only receipts.
    const reads = data.tool_receipts;
    const held = data.draft_revision && reads?.truncated === false && reads.calls?.length
      && reads.calls.every(call=>call.outcome==='completed' && /(?:^|\.)slack_read_thread$/.test(call.tool))
      && /^\[Existing [\w#-]+ thread\]\([^)]+\) verified\.[^\n]*\n+\x60{3}/i.test(source)
      && /\n```\s+I couldn['’]t independently check existing unsent drafts, so I held off on creating one to avoid duplication\. Nothing was sent or posted\.$/i.test(source);
    if (data.draft_revision && !held) return null;
    const match = held
      ? /^\[Existing [\w#-]+ thread\]\((https:\/\/[a-z0-9.-]+\.slack\.com\/archives\/([CG][A-Z0-9]+)\/p\d{16})\) verified\.[^\n]*\n+```(?:text|plaintext)?\r?\n([\s\S]+?)\r?\n```\s+I couldn/i.exec(source)
      : /^\[(?:\*\*)?Open (?:the )?(?:existing |original )?(?:[\w#-]+ )?thread(?: here)?(?:\*\*)?\]\((https:\/\/[a-z0-9.-]+\.slack\.com\/archives\/([CG][A-Z0-9]+)\/p\d{16})\)\s+Reply with:\s*```(?:text|plaintext)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i.exec(source);
    if (!match || !match[3].trim() || match[3].includes('```') || !/^[CG][A-Z0-9]+$/.test(match[2])) return null;
    return {thread:match[1],channelId:match[2],held:Boolean(held)};
  }
  function currentThreadReply(run, runs, preferences = {}) {
    if (!run?.id || run.state !== 'finished' || run.route !== 'xa-quick-slack'
        || !Number.isFinite(run.updatedAt) || !Number.isFinite(run.createdAt)
        || !preparedThreadReply(run.data) || preferences[originalWorkflowId(run)]?.closed) return false;
    const id = run.data.workflow_id;
    if (run.workflowId && run.workflowId !== id) return false;
    return !runs.some(other => {
      if ((other.data?.workflow_id || other.workflowId) !== id) return false;
      const data = other.data || {}, state = data.workflow || {};
      return other.state === 'running' || other.id !== run.id && other.createdAt >= run.createdAt
        || state.draft_id || state.slack_url || state.slack_send_confirmed || state.workflow_ticket
        || state.posted_note || state.posted_notes?.length || state.note_id || state.unverified_notes?.length
        || data.post_receipt || data.note_receipts?.length || data.note_status?.state === 'confirmed'
        || ['posted','already_posted'].includes(data.post_status) || data.post_completion_failure?.write_attempted
        || data.recovery_required || data.post_recovery_required || data.tool_receipts?.truncated
        || data.tool_receipts?.calls?.some(call => /slack_send_message|create_customer_note|flip_note_add/i.test(call.tool));
    });
  }
  // The operator may have sent a prepared reply manually. A stopped Post it
  // followed by read-only checks can offer note-only verification again.
  // Never turn the original thread link into a sent or posted receipt.
  function threadPostRecovery(run, runs, preferences = {}) {
    const id = run?.data?.workflow_id, origin = run && originalWorkflowId(run);
    if (!id || run.route !== 'xa-quick-slack' || run.state !== 'finished' || !Number.isFinite(run.updatedAt)
        || !['uncertain','blocked'].includes(run.data.workflow?.stage) || preferences[origin]?.closed) return null;
    const rows = runs.filter(row => (row.data?.workflow_id || row.workflowId) === id)
      .sort((a,b)=>a.createdAt-b.createdAt);
    if (rows.at(-1)?.id !== run.id || rows.some((row,i)=>row.route !== run.route
        || originalWorkflowId(row)!==origin || row.workflowId && row.workflowId!==id
        || !Number.isFinite(row.createdAt) || i && row.createdAt<=rows[i-1].createdAt
        || row.state==='running' || row.updatedAt>run.updatedAt)) return null;
    const index = rows.findLastIndex(row=>preparedThreadReply(row.data));
    if (index<0 || index>=rows.length-1 || !currentThreadReply(rows[index],rows.slice(0,index+1),preferences)) return null;
    let requested = false;
    for (const row of rows.slice(index+1)) {
      const data=row.data||{}, state=data.workflow||{}, trace=data.tool_receipts;
      if (data.workflow_id!==id || data.recovery_required || data.post_recovery_required || data.source_refresh_required
          || data.continuation_blocked || data.unverified_action_report || data.post_completion_failure
          || data.post_receipt || data.note_receipts?.length || data.post_status || data.note_status?.state==='confirmed'
          || data.needs_input || data.input_question || data.display_reply_choices || state.question || inputQuestion(data.result)
          || data.blockers?.length || ['maintenance','review'].includes(data.response_kind) || data.correction_save
          || state.note_id || state.posted_note || state.posted_notes?.length || state.unverified_notes?.length
          || state.draft_id || state.workflow_ticket || state.note_revision_pending || state.post_completion_version
          || state.blocker_code && state.blocker_code!=='reported_blocker'
          || trace?.truncated!==false || !Array.isArray(trace.calls)) return null;
      const post = /^post (?:it|opshub note)[.!\s]*$/i.test(row.query||'');
      if (post && row.state==='cancelled' && data.status==='cancelled' && data.request_started===false
          && data.turn_submitted===false && !trace.calls.length) { requested=true; continue; }
      if ((!post && !(requested && /^verify current escalation[.!\s]*$/i.test(row.query||'')))
          || row.state!=='finished' || data.status!=='partial' || data.turn_submitted!==true
          || !trace.calls.every(call=>call.server==='opendoor-opshub'
            ? ['opshub_describe_action','opshub_search_actions','opshub_execute_action','opshub_whoami','flip_note_search'].includes(call.tool)
            : ['slack','codex_apps'].includes(call.server) && /^(?:slack\.)?slack_(read_thread|search_public_and_private)$/.test(call.tool))
          || !trace.calls.some(call=>call.tool==='flip_note_search' && call.outcome==='failed')) return null;
      requested=true;
    }
    return {...preparedThreadReply(rows[index].data),postOnly:true,source:rows[index].id};
  }
  // Some old replies carried the previous receipt alongside a request to
  // clear it. Text can veto that handoff, never confirm a new one.
  function draftClearancePending(data) {
    if (data.route!=='xa-quick-slack' || !data.workflow?.draft_id
        || data.workflow.question || data.needs_input || data.workflow.slack_url
        || data.workflow.slack_send_confirmed || data.workflow.posted_note
        || !['integration_blocked','approval_blocked','drafted'].includes(data.workflow.stage)) return false;
    const text=String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g,'')
      .replace(/^[ \t]*>[^\n]*/gm,'').replace(/\*\*|`/g,'');
    return /(?:^|[.!?]\s+|\n)\s*(?:please )?clear (?:it (?:from|in) Slack|(?:the |your )?(?:(?:old|prior|previous|existing|unsent|Slack) )*draft)\b/i.test(text);
  }
  function draftAction(data, requestId = data.request_id) {
    const state = data.workflow || {}, handoff = state.draft_handoff;
    if (draftClearancePending(data)) return 'blocked';
    if (handoff === undefined) return null; // Legacy response.
    if (handoff?.version !== 1 || !handoff.request_id || requestId && handoff.request_id !== requestId
        || !data.workflow_id || handoff.workflow_id !== data.workflow_id || !state.draft_id || handoff.draft_id !== state.draft_id
        || (handoff.draft_url || '') !== (state.draft_url || '')
        || handoff.question !== (state.question || '') || data.input_question && data.input_question !== handoff.question
        || state.workflow_ticket || state.posted_note || state.note_id || state.posted_notes?.length
        || state.slack_send_confirmed || state.slack_url || data.note_receipts?.length || data.post_receipt
        || data.note_status?.state === 'confirmed' || data.recovery_required || data.post_recovery_required
        || data.continuation_blocked || data.post_completion_failure || data.source_refresh_required
        || state.note_revision_pending || data.post_status
        // The connector records an explicit empty parent for a new channel
        // draft. An absent parent field is not a fresh replacement receipt.
        || data.draft_revision && !(handoff.action === 'manual_send'
          && /^https:\/\/[a-z0-9.-]+\.slack\.com\/archives\/[CG][A-Z0-9]+$/i.test(state.draft_url || '')
          && (state.draft_thread_ts === '' || /^\d{10}\.\d{6}$/.test(state.draft_thread_ts || '')))
        || !['partial','finished','needs_input'].includes(data.status)
        || ['maintenance','review'].includes(data.response_kind)
        || state.blocker_code && !['mcp_externally_shared_channel_restricted','approval_rejected'].includes(state.blocker_code)
        || data.blockers?.some(code=>!['slack_channel_restricted','approval_rejected'].includes(code))) return 'blocked';
    if (handoff.action === 'manual_send' && !state.question && !data.needs_input
        && ['drafted','integration_blocked','approval_blocked'].includes(state.stage)) return 'manual_send';
    if (handoff.action === 'verify_delivery' && state.stage === 'needs_input' && state.question && !state.post_completion_version) return 'verify_delivery';
    return 'blocked';
  }
  function currentChannelDraft(run, rows, preferences = {}) {
    const data=run?.data, state=data?.workflow, id=data?.workflow_id;
    if (!id || run.route!=='xa-quick-slack' || run.state!=='finished' || !run.id
        || !Number.isFinite(run.updatedAt) || !Number.isFinite(run.createdAt)
        || run.workflowId && run.workflowId!==id || preferences[originalWorkflowId(run)]?.closed
        || draftAction(data,run.id)!=='manual_send' || !slackDraftDestination(data).channelId
        || state.post_completion_version || state.unverified_notes?.length || data.unverified_action_report
        || data.tool_receipts?.truncated || reportedBlocker(data)) return false;
    return !rows.some(row=>{
      if ((row.data?.workflow_id || row.workflowId)!==id) return false;
      const prior=row.data?.workflow || {};
      return row.state==='running' || row.id!==run.id && !(row.createdAt<run.createdAt)
        || prior.slack_send_confirmed || prior.slack_url || prior.posted_note || prior.posted_notes?.length
        || prior.note_id || row.data?.post_receipt || row.data?.note_receipts?.length
        || row.data?.post_completion_failure?.write_attempted;
    });
  }
  // A retained draft plus a request for its sent link is not a delivery
  // receipt. Keep this narrowly paired with escalations.draft_permalink_retry.
  function draftLinkPending(data = {}) {
    const state = data.workflow || {};
    if (state.draft_handoff !== undefined) return data.route === 'xa-quick-slack'
      && draftAction(data) === 'verify_delivery';
    if (data.route !== 'xa-quick-slack' || !data.workflow_id || !state.draft_id
        || state.stage !== 'needs_input' || !['partial','finished','needs_input'].includes(data.status)
        || state.workflow_ticket || state.note_revision_pending || state.post_completion_version
        || state.posted_note || state.posted_notes?.length || state.note_id || state.slack_url || state.slack_send_confirmed
        || data.note_receipts?.length || data.post_receipt || data.note_status?.state === 'confirmed'
        || data.post_status || data.source_refresh_required || data.post_recovery_required || data.recovery_required
        || data.continuation_blocked || data.post_completion_failure || data.draft_revision
        || ['maintenance','review'].includes(data.response_kind) || reportedBlocker(data)
        || state.blocker_code && !['mcp_externally_shared_channel_restricted','approval_rejected'].includes(state.blocker_code)
        || data.blockers?.some(code=>!['slack_channel_restricted','approval_rejected'].includes(code))
        || /\b(?:posting|note|submission)\b[^.!?\n]{0,75}\b(?:uncertain|unconfirmed|timed out)\b/i.test(data.result || '')) return false;
    const onlyLink = /^(?:(?:I|we) (?:couldn['’]t|could not|can['’]t|cannot) (?:verify|find|locate|confirm) (?:the |your )?(?:submitted |sent |posted )?Slack (?:message|post)\.\s*)?(?:please )?(?:paste|provide|share|send) (?:its (?:Slack )?permalink|(?:the |your )?(?:sent |posted )?Slack (?:message |post )?(?:link|permalink))(?: for (\d[\p{L}\d .,'’#-]{1,160}?))?(?: so I can (?:post|complete) the (?:missing |OpsHub )?note)?[.!]?(?:\s+(?:Nothing was sent or posted|No note was posted|The OpsHub note remains unposted|No duplicate note or Slack message was created)\.)?$/iu;
    const matches = value => {
      const input = String(value || '').replace(/\*\*/g,'').replace(/\s+/g,' ').trim();
      if (/^(?:(?:could|can|would) you )?(?:please )?(?:share|paste|provide|send) (?:the |your )?(?:Slack (?:message )?(?:permalink|link)|(?:link|permalink) to (?:the |your )?(?:sent |posted )?Slack (?:message|post))[?.!]?$/i.test(input)) return true;
      const match = input.match(onlyLink);
      return Boolean(match && (!match[1] || !/\b(?:please|provide|confirm|select|choose|and|send|post|verify|before|unless|if|until)\b/i.test(match[1])));
    };
    return matches(state.question) && (!data.input_question || matches(data.input_question))
      && (!data.result || matches(inputQuestion(data.result)));
  }
  // Display only. A link check often retains the draft receipt but not its
  // channel name. Recover it from that exact draft, never a routing default,
  // the other channels mentioned in the case, or a different revision.
  function slackDraftDestination(data, current, runs = []) {
    const draft = data.workflow || {}, id = data.workflow_id;
    if (data.route !== 'xa-quick-slack' || !id || !draft.draft_id) return {channel:''};
    const channelBase = value => String(value || '').match(/^(https:\/\/[a-z0-9.-]+\.slack\.com\/archives\/([A-Z0-9]+))\/?(?:\?[^\s]*)?$/);
    const [,base,channelId] = channelBase(draft.draft_url) || [];
    const frozenName = base && ['manual_send','verify_delivery'].includes(draftAction(data,current?.id || data.request_id))
        && /^#[a-z][a-z0-9_-]{0,79}$/.test(draft.draft_handoff.channel || '') ? draft.draft_handoff.channel : '';
    const sources = [data];
    if (current?.data?.workflow_id === id && current.data.workflow?.draft_id === draft.draft_id) {
      for (const run of runs) {
        const saved = run.data?.workflow;
        if (run.id === current.id || run.route !== data.route || run.data?.workflow_id !== id
            || originalWorkflowId(run) !== originalWorkflowId(current) || run.createdAt > current.createdAt
            || saved?.draft_id !== draft.draft_id || !['drafted','integration_blocked','approval_blocked'].includes(saved.stage)
            || run.state !== 'finished' || !base || channelBase(saved.draft_url)?.[1] !== base) continue;
        sources.push(run.data);
      }
    }
    const names = new Set(), threads = new Set();
    for (const source of sources) {
      const text = [source.result,source.workflow?.message].filter(Boolean).join('\n')
        .replace(/```[\s\S]*?(?:```|$)/g,'\n').replace(/^[ \t]*>[^\n]*/gm,'').replace(/\*\*|`/g,'');
      // Legacy display only. A Follow Up Link, search hit or quoted message
      // is not the destination. Require a draft-specific link in this channel.
      if (base && draft.draft_thread_ts === undefined) {
        for (const match of text.matchAll(/(?:^|[.!]\s+)\s*(?:slack )?draft(?: (?:is )?(?:ready|saved|created))? (?:in|for|to) (?:the )?\[(?:existing |original |slack )?thread\]\((https:\/\/[^\s)]+)\)/gim)) {
          const target = match[1].split('?')[0];
          if (target.startsWith(base + '/') && /^\/p\d{16}$/.test(target.slice(base.length))) threads.add(target);
        }
      }
      for (const match of text.matchAll(/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g)) {
        if (!base || channelBase(match[2])?.[1] !== base) continue;
        const label = match[1].match(/^(?:(?:slack )?draft(?: (?:is )?(?:ready|saved|created))? (?:in|for|to) )?(#[a-z][a-z0-9_-]{0,79})$/i);
        if (label) names.add(label[1]);
      }
      const plain = text.replace(/\[[^\]\n]+\]\([^\n)]*\)/g,'');
      for (const match of plain.matchAll(/(?:^|\n|[.!]\s+)\s*(?:slack )?draft(?: (?:is )?(?:ready|saved|created))? (?:in|for|to) (#[a-z][a-z0-9_-]{0,79})\b/gi))
        names.add(match[1]);
    }
    const thread = base && /^\d{10}\.\d{6}$/.test(draft.draft_thread_ts || '')
      ? base + '/p' + draft.draft_thread_ts.replace('.','') : threads.size === 1 ? [...threads][0] : '';
    return {channel:frozenName || (names.size === 1 ? [...names][0] : ''), channelId, thread};
  }
  function slackDraftChannel(data, current, runs = []) {
    return slackDraftDestination(data,current,runs).channel;
  }
  function canRetryDraftLink(run, runs) {
    const data = run?.data || {}, id = data.workflow_id;
    if (!draftLinkPending(data) || run.route !== data.route || run.state === 'running'
        || run.workflowId && run.workflowId !== id || !Number.isFinite(run.updatedAt)) return false;
    const members = runs.filter(other => other.route === run.route
      && (other.data?.workflow_id || other.workflowId) === id);
    const street = data.workflow.question.replace(/\*\*/g,'').match(/\bpermalink for (\d[^?\n]*?)(?= so I can |[.!]?$)/i)?.[1];
    if (data.workflow.draft_handoff && draftAction(data,run.id)!=='verify_delivery') return false;
    if (street && !data.workflow.draft_handoff) {
      const prior = members.filter(other => other.createdAt < run.createdAt && other.state === 'finished'
        && other.data?.workflow?.draft_id === data.workflow.draft_id
        && other.data.workflow.draft_url === data.workflow.draft_url
        && ['drafted','integration_blocked','approval_blocked'].includes(other.data.workflow.stage))
        .sort((a,b)=>b.createdAt-a.createdAt)[0];
      const address = prior?.data.result?.match(/^Property Address:[ \t]*([^\n]+)/m)?.[1].trim().toLowerCase();
      if (!address || ![address,address.split(',')[0]].includes(street.trim().toLowerCase())) return false;
    }
    return members.some(other => other.id === run.id) && !members.some(other => {
      const previous = other.data || {}, state = previous.workflow || {};
      return originalWorkflowId(other) !== originalWorkflowId(run) || other.state === 'running'
        || other.id !== run.id && other.createdAt >= run.createdAt
        || state.posted_note || state.note_id || state.posted_notes?.length || previous.note_receipts?.length
        || state.slack_send_confirmed || previous.post_completion_failure?.write_attempted
        || previous.note_status?.state === 'confirmed' || previous.post_receipt;
    });
  }
  function unattemptedEscalationPost(run, runs = []) {
    // An explicit checked continuation, never a direct retry or a receipt.
    // Prose saying "not posted" is insufficient: require positive no-write
    // metadata from the shortcut and the exact retained posting version.
    const data = run?.data || {}, state = data.workflow || {};
    const workflow = data.workflow_id, failure = data.post_completion_failure;
    if (run?.route !== 'xa-quick-slack' || data.route !== 'xa-quick-slack' || !workflow
        || run.workflowId && run.workflowId !== workflow || run.state === 'running'
        || !['finished','partial'].includes(data.status) || state.stage !== 'blocked'
        || !failure || failure.write_attempted !== false
        || !['connector_access','saved_note_check','slack_verification'].includes(failure.phase)
        || !data.post_recovery_required || !state.post_completion_version || !state.draft_id
        || data.source_refresh_required || data.recovery_required || data.continuation_blocked || data.blockers?.length
        || data.needs_input || data.input_question || state.question || inputQuestion(data.result || '')
        || state.blocker_code && state.blocker_code !== 'reported_blocker'
        || ['maintenance','review'].includes(data.response_kind)) return false;
    const notes = [...String(data.result || '').matchAll(/```[^\n]*\n(Property Address:[\s\S]*?)\n```/g)];
    const labels = ['Property Address:', 'Reason for Call:', 'Customer Concerns:', 'Solution Offered:', 'Follow Up Link:'];
    if (notes.length !== 1 || labels.some(label => notes[0][1].split('\n').filter(line => line.startsWith(label)).length !== 1)
        || labels.some((label,index) => index && notes[0][1].indexOf(label) <= notes[0][1].indexOf(labels[index-1]))) return false;
    const members = runs.filter(item => item.route === 'xa-quick-slack'
      && (item.data?.workflow_id || item.workflowId) === workflow
      && originalWorkflowId(item) === originalWorkflowId(run))
      .sort((a,b) => Number(a.createdAt || 0)-Number(b.createdAt || 0));
    // Older access failures pooled several setup errors. Offer a new checked
    // request only for the exact draft/version preceding this failed shortcut.
    if (failure.phase === 'connector_access') {
      const prior = members.at(-2)?.data;
      if (data.execution_mode !== 'direct-post-completion'
          || !['drafted','integration_blocked','approval_blocked'].includes(prior?.workflow?.stage)
          || prior.workflow.draft_id !== state.draft_id
          || prior.workflow.post_completion_version !== state.post_completion_version) return false;
    }
    return members.at(-1)?.id === run.id && !members.some(item => {
      const value = item.data || {}, saved = value.workflow || {};
      return item.state === 'running' || value.post_completion_failure?.write_attempted === true
        || saved.posted_note || saved.posted_notes?.length || saved.note_id || value.note_receipts?.length
        || value.post_receipt || ['posted','already_posted'].includes(value.post_status)
        || value.note_status?.state === 'confirmed';
    });
  }
  function interruptedEscalationPost(run, runs = []) {
    // Recover an offered note-only control, not a delivery/posting receipt.
    // A known pre-turn cancellation is different from an uncertain write.
    const data = run?.data || {}, state = data.workflow || {};
    const workflow = data.workflow_id || run?.workflowId;
    if (run?.route !== 'xa-quick-slack' || !workflow || run.state === 'running'
        || data.source_refresh_required || data.recovery_required || data.post_recovery_required
        || data.needs_input || state.question || data.input_question
        || !['uncertain','integration_blocked','approval_blocked','drafted'].includes(state.stage)
        || ['maintenance','review'].includes(data.response_kind)) return false;
    const members = runs.filter(item => item.route === 'xa-quick-slack'
      && (item.data?.workflow_id || item.workflowId) === workflow
      && originalWorkflowId(item) === originalWorkflowId(run))
      .sort((a,b) => Number(a.createdAt || 0)-Number(b.createdAt || 0));
    if (members.at(-1)?.id !== run.id || members.some(item => item.state === 'running'
        || item.data?.workflow?.posted_note || item.data?.note_receipts?.length)) return false;
    const noteCommand = item => /^(?:post it|post opshub note)[.!\s]*$/i.test(String(item.query || '').trim());
    const stopped = members.findLastIndex(item => noteCommand(item)
      && item.data?.status === 'cancelled' && item.data.turn_submitted === false
      && !item.data.tool_receipts?.calls?.length);
    if (stopped < 1 || members.slice(stopped+1).some(item =>
        !/^Verify current escalation[.!\s]*$/i.test(String(item.query || '').trim())
        || !['finished','partial'].includes(item.data?.status)
        || item.data?.needs_input || item.data?.workflow?.question
        || item.data?.source_refresh_required || item.data?.recovery_required)) return false;
    return members.slice(0,stopped).some(item => item.data?.workflow?.draft_id
      && ['drafted','integration_blocked','approval_blocked'].includes(item.data.workflow.stage)
      && /```[^\n]*\nProperty Address:[\s\S]*\nReason for Call:[\s\S]*\nCustomer Concerns:[\s\S]*\nSolution Offered:[\s\S]*\nFollow Up Link:[\s\S]*?```/.test(item.data.result || ''));
  }
  function actionHandoff(data = {}) {
    if (data.workflow?.draft_handoff) return data;
    // Repair presentation only. An obsolete handoff is not an identity answer,
    // a send/post receipt or permission to continue while opening saved work.
    const state = data.workflow || {}, source = String(data.result || '');
    const retained = data.input_question || state.question || '';
    const statusOnly = assignmentStatus(retained);
    if (!retained || (!statusOnly && withoutActionHandoffReminders(retained) === retained)) return data;
    const question = retainedQuestion(retained, source) ||
      (statusOnly && state.question ? retainedQuestion(state.question, source) : '') || inputQuestion(source);
    const stage = question ? 'needs_input' : state.stage !== 'needs_input' ? state.stage
      : state.blocker_code === 'mcp_externally_shared_channel_restricted' ? 'integration_blocked'
      : state.blocker_code === 'approval_rejected' ? 'approval_blocked'
      : state.blocker_code ? 'blocked' : state.draft_id ? 'drafted' : 'uncertain';
    return {...data, needs_input:Boolean(question), input_question:question,
      ...(statusOnly && !question ? {status:['needs_input','finished'].includes(data.status) ? 'partial' : data.status,
        result:source.includes(retained) ? source : [source,retained].filter(Boolean).join('\n\n')} : {}),
      ...(data.notes_chat ? {notes_chat:{...data.notes_chat, needs_input:Boolean(question), attention:true}} : {}),
      ...(data.workflow ? {workflow:{...state, stage, question,
        ...(!question && state.stage === 'needs_input' ? {message:'The OpsHub note is not confirmed posted. Use the existing posting or verification controls to continue this same escalation.'} : {})}} : {})};
  }
  function requestedFields(value) {
    // Mixed missing-fact lists are independent questions, not answer options.
    // The workflow supplies the fields; this contains no HQI field/enum rules.
    const text = String(value || '').replace(/```[\s\S]*?(?:```|$)/g, '')
      .replace(/^[ \t]*>[^\n]*/gm, '').replace(/\*\*|`/g, '');
    const lines = text.split('\n'), groups = [];
    const bullet = /^([ \t]*)(?:[-*•]|\d+[.)])[ \t]+(.+)$/;
    for (let at = 0; at < lines.length; at++) {
      const intro = lines[at].trim();
      if (!/\b(?:please\s+)?(?:provide|enter|confirm|clarify|specify)\b[^:?\n]*:\s*$/i.test(intro)
          || /[“”"]|\b(?:said|asked|told)\b/i.test(intro)) continue;
      let end = at + 1;
      while (end < lines.length && !lines[end].trim()) end++;
      const first = lines[end]?.match(bullet);
      if (!first) continue;
      const indent = first[1].replace(/\t/g, '    ').length;
      const fields = [];
      while (end < lines.length) {
        const match = lines[end].match(bullet);
        if (!match || match[1].replace(/\t/g, '    ').length !== indent) break;
        const start = end++, children = [];
        while (end < lines.length) {
          const next = lines[end].match(bullet);
          if (next && next[1].replace(/\t/g, '    ').length > indent) children.push(lines[end++]);
          else if (!lines[end].trim()) {
            let look = end + 1;
            while (look < lines.length && !lines[look].trim()) look++;
            const upcoming = lines[look]?.match(bullet);
            if (!upcoming) break;
            if (upcoming[1].replace(/\t/g, '    ').length > indent) children.push(lines[end++]);
            else { end = look; break; }
          } else break;
        }
        fields.push({question:match[2].trim(), children:children.join('\n'),
          source:lines.slice(start, end).join('\n').trimEnd()});
      }
      if (!fields.length || fields.length > 6 || !fields.some(field => /[:?]/.test(field.question)) || fields.some(field =>
          /^(?:yes|no|confirm|cancel|not sure)\b/i.test(field.question)
          || field.question.length > 500)) continue;
      groups.push({intro, fields, source:lines.slice(at,end).join('\n').trimEnd()});
      at = end - 1;
    }
    return groups;
  }
  function explicitChoiceHeading(value) {
    return /^(?:(?:(?:remaining|available|your|next)\s+)?(?:choices|options):|(?:#{1,6}\s+)?remaining (?:decisions?|choices|options):?)$/i.test(
      String(value || '').replace(/\*\*|`/g, '').trim());
  }
  function explicitChoiceMenu(value, allowQuestion = false) {
    const lines = value.trim().split('\n').map(line => line.trim()).filter(Boolean);
    // A standalone question with its own list needs no opening-verb match.
    // Mirror native_question. Don't turn quoted speech or links into prompts.
    const heading = (lines[0] || '').replace(/\*\*|`/g, '').trim();
    if (!explicitChoiceHeading(heading) && !(allowQuestion && /^[^?\n]+\?$/.test(heading)
        && !/^[“"'‘>]|:\/\/|\b(?:said|asked|told|wrote|says|asks)\b/i.test(heading))) return false;
    const options = lines.slice(1).map(line => line.match(/^(?:[-*•]|\d+[.)])\s+([^?\r\n]{1,120})$/)?.[1]?.trim());
    return options.length >= 1 && options.length <= 6 && options.every(Boolean)
      && new Set(options.map(option => option.toLowerCase())).size === options.length;
  }
  function inputQuestion(value) {
    // Parse a copy: saved responses can have CRLF or multiple blank lines
    // between the approval prompt and its answers. Mirror native_question.
    const outside = withoutActionHandoffReminders(withoutManualFormReminders(String(value || '').replace(/\r\n/g, '\n'))
      .replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, ''));
    const paragraphs = outside.trim().split(/\n(?:[ \t]*\n)+/);
    const direct = /(?:^|[.!?,:][ \t]+|\n)[ \t]*(?:(?:[-*•]|\d+[.)])[ \t]+)?(?:which|what|who|where|when|how|should|would|could|can|may|will|do|does|did|is|are|was|were|have|has|had)\b[^\n?]*\?/i;
    const request = /(?:^|[.!?:][ \t]+|\n)[ \t]*(?:please[ \t]+)?(?:provide|enter|select|choose|confirm|clarify|specify|send|share|paste|tell me|let me know)\b[^\n]+/i;
    const groups = requestedFields(outside);
    const questions = groups.map(group => group.source);
    for (let index = 0; index < paragraphs.length; index++) {
      if (groups.some(group => group.source.includes(paragraphs[index].trim()))) continue;
      // A factual aside may separate an explicit decision heading and its
      // menu. Leave the aside visible, never treat it as an answer.
      if (explicitChoiceHeading(paragraphs[index]) && /^(?:No additional [^?!:\n]{1,100} (?:are|is) needed|Your (?:previous |prior )?[^?!:\n]{1,100} selections are retained)\.$/i.test(paragraphs[index+1] || '')
          && explicitChoiceMenu(paragraphs[index] + '\n' + (paragraphs[index+2] || ''))) {
        questions.push(paragraphs[index].trim() + '\n' + paragraphs[index+2].trim());
        index += 2;
        continue;
      }
      const menu = explicitChoiceMenu(paragraphs[index], true)
        || explicitChoiceMenu(paragraphs[index] + '\n' + (paragraphs[index + 1] || ''), true);
      // Match bold prompts too, but retain the original paragraph for binding
      // explicit choices and saved replies. Keep parity with native_question.
      const prompt = paragraphs[index].replace(/\*\*/g, '');
      if (!menu && !direct.test(prompt) && !request.test(prompt)) continue;
      const choices = paragraphs[index + 1]?.match(/^(?:[ \t]*(?:[-*•]|\d+[.)])[ \t]+[^?\r\n]+(?:\r?\n|$))+/)?.[0];
      questions.push(paragraphs[index].trim() + (choices ? '\n' + choices.trim() : ''));
    }
    return questions.join('\n\n') || unresolvedRequirement(outside);
  }
  function unresolvedRequirement(value) {
    // Missing input is not an uncertain send/post. Keep the source's exact
    // sentence and offer entry only; never invent choices or action authority.
    const outside = String(value || '').replace(/```[\s\S]*?(?:```|$)/g, '')
      .replace(/^[ \t]*>[^\n]*/gm, '');
    const pattern = /(?:^|\n|[.!?][ \t]+)((?:Only[ \t]+)?(?:the|a|an|your)[ \t]+[^\n.!?]{2,160}?[ \t]+(?:remains?|is still|are still)[ \t]+unresolved[.!]?)/gi;
    for (const match of outside.matchAll(pattern)) {
      const sentence = match[1].trim();
      if (assignmentStatus(sentence)) continue;
      const field = /\b(?:inputs?|details?|facts?|reference|link|permalink|identifier|identity|name|email|address|phone|date|time|window|zone|thread|choice|selection|recipient|assignee|contact|caller)\b/i.test(sentence);
      if (field && !/\b(?:outcome|result|receipt|completion|delivery|sending|posting|mutation|write|booking|send|sent|post|posted|delivered|status|confirmation)\b/i.test(sentence)) return sentence;
    }
    return '';
  }
  function ticketNoteHistoryGap(data = {}) {
    const state = data.workflow || {};
    if (!state.workflow_ticket || !['blocked','uncertain','needs_input','prepared'].includes(state.stage)
        || state.posted_note || state.posted_notes?.length || state.note_id || data.post_receipt
        || data.note_status?.state === 'confirmed' || ['posted','already_posted'].includes(data.post_status)) return false;
    const text = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g,'').replace(/^[ \t]*>[^\n]*/gm,'').replace(/\*\*/g,'');
    return /\b(?:duplicate uncertainty remains|duplicate (?:note )?check (?:is |remains )?incomplete|(?:a )?duplicate (?:cannot|can['’]t|could not) be ruled out|\d+ of \d+ [^.!?\n]{0,60}notes? (?:remain|are|were) (?:unverified|inaccessible)|(?:incomplete|partial) (?:OpsHub )?note history)\b/i.test(text);
  }
  function reportedBlocker(data = {}) {
    if (data.note_status?.version === 1 && data.note_status.state === 'confirmed'
        && data.note_status.pending_reason) {
      return data.note_status.pending_reason === 'workflow_blocker' ? {message:data.message || data.workflow?.message || '',auth:false} : null;
    }
    const outside = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, '').trim();
    if (!ticketNoteHistoryGap(data) && !/^[ \t]*(?:\*\*)?Blocked\s*:/im.test(outside)
        && !/\b(?:merge|navigation) helper\b[^\n.!?]{0,160}\b(?:could not|failed to|needs? repair|requires? repair)\b/i.test(outside)) return null;
    return {message:outside, auth:/\bOpsHub\b[^.!?\n]{0,100}\b(?:expired|invalid)\b/i.test(outside)};
  }
  function escalationState(data = {}) {
    data = workflowTicketHandoff(data);
    const state = data.workflow || {};
    if (draftClearancePending(data)) return {...state,stage:'blocked',
      message:'Do not send the previous Slack draft. Review the requested correction before continuing.'};
    const blocker = reportedBlocker(data);
    if (state.stage === 'uncertain' && blocker && !state.question && !data.needs_input) {
      // A known prerequisite failure is not an unknown posting outcome.
      // Display its real blocker even for older saved responses; no history,
      // receipts, continuation authority or external records are changed.
      return {...state, stage:'blocked', message:blocker.message};
    }
    // Repair old display claims without changing history or taking an action.
    // A form/research link is not an actual Slack send receipt.
    if (state.stage === 'slack_sent' && !state.posted_note && !state.slack_send_confirmed
        && /^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$/m.test(data.result || '')) {
      return {...state, stage:'prepared', slack_url:'',
        message:'Workflow ticket prepared. After submitting it, click Post OpsHub note.'};
    }
    return state;
  }
  function escalationReceipts(state = {}, data = {}) {
    state = escalationState({...data, workflow:state});
    // The server's posted_note is receipt-backed. A stage, note ID, user report
    // or prose is not a substitute, and viewing this never rewrites action state.
    const posted = Boolean(state.posted_note);
    const sent = Boolean(state.slack_url && (state.slack_send_confirmed || ['slack_sent','complete'].includes(state.stage)));
    return {posted, sent, heading:posted ? sent ? 'Slack sent · OpsHub note posted' : 'OpsHub note posted'
      : sent ? 'Slack sent · OpsHub note pending' : ''};
  }
  function settledEscalationSourceSave(data = {}) {
    // Presentation only. An independently unverified source save is not a
    // reason to recheck completed customer actions. Never promote prose, a
    // historical snapshot, or either receipt alone to completed action state.
    if ((data.route || data.task_route) !== 'xa-quick-slack'
        || ['maintenance','review'].includes(data.response_kind)
        || data.status === 'cancelled'
        || !sourceSavePresentation(data)?.unconfirmed
        || data.source_refresh_required && !data.action_receipts_preserved) return false;
    const state = data.workflow || {}, receipts = escalationReceipts(state, data);
    const checked = data.note_status?.version === 1 && data.note_status.state === 'confirmed';
    if (!receipts.sent || !receipts.posted || !['complete','blocked','uncertain'].includes(state.stage)
        || data.needs_input || data.input_question || state.question || state.blocker_code
        || data.blockers?.length || data.recovery_required || data.post_recovery_required
        || data.needs_clean_session || data.note_correction || data.draft_edit_draft
        || data.workflow_checkpoint && data.workflow_checkpoint.state !== 'complete'
        || ['operator_question','slack_delivery'].includes(data.note_status?.pending_reason)
        || !checked && reportedBlocker(data)) return false;
    const outside = String(checked ? data.message || state.message || '' : data.result || data.message || state.message || '')
      .replace(/```[\s\S]*?(?:```|$)/g, '')
      .replace(/^[ \t]*>[^\n]*/gm, '').trim();
    // Retained questions and separately reported unfinished steps stay visible,
    // including a requested reaction even when send/post have both succeeded.
    const otherBlocker = outside.split(/\n|[.!?]\s+/).some(sentence =>
      (!/\b(?:source|guidance|future.use|reusable|instruction|correction save)\b/i.test(sentence)
        || /\b(?:reaction|emoji|cleanup|merge)\b/i.test(sentence))
      && /\b(?:pending|blocked|failed|unconfirmed|unresolved|incomplete|not (?:confirmed|verified|completed|done|sent|posted)|could not|unable to)\b/i.test(sentence));
    return !inputQuestion(outside) && !otherBlocker;
  }
  function taskNotePost(data = {}) {
    return taskDocumentPost(data, false);
  }
  function taskDocumentPost(data, idv) {
    // Display-only projection of native create + exact CONTACT readback evidence.
    // A summary, checkpoint, IDV note, or read of a nearby note is not an XA post.
    if (!data.task_workflow_id || !['agent-verification','xa-admin-account-merge'].includes(data.task_route || data.route)
        || data.source_refresh_required || ['maintenance','review'].includes(data.response_kind)) return null;
    const evidence = data.escalation_evidence || {};
    const list = value => Array.isArray(value) ? value : [];
    const key = note => note && /^[A-Za-z0-9_-]{1,200}$/.test(note.note_id || '')
      && /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]{1,200}$/.test(note.customer_url || '')
      && /^[a-f0-9]{64}$/.test(note.body_sha256 || '') ? `${note.customer_url}/${note.note_id}` : null;
    const body = note => typeof note?.body === 'string' ? note.body.replace(/\r\n/g,'\n').trim() : '';
    const isCallNote = note => /^Property Address:[\s\S]*\nReason for Call:[\s\S]*\nCustomer Concerns:[\s\S]*\nSolution Offered:[\s\S]*\nFollow Up Link:[\s\S]*$/.test(body(note));
    const isIdvNote = note => /^Customer Type:[ \t]*Agent\n+Final HAS:[^\n]+\n+IDV Passed:[ \t]*[YN]\n+Verified via:[^\n]*\n+Red Flags:[\s\S]*\nNotes:[ \t]*$/i.test(body(note));
    const created = list(evidence.posted_notes).filter(note => key(note) && (idv ? isIdvNote(note) : isCallNote(note)));
    const targets = list(evidence.note_targets).filter(target => target && created.some(note => note.body_sha256 === target.body_sha256));
    if (!created.length || !targets.length) return null;
    const receipts = new Map(list(data.note_receipts).filter(key).map(note => [key(note),note]));
    // Later reads supersede earlier observations of this same note, including edits.
    const observed = new Map(list(evidence.observed_notes).filter(key).map(note => [key(note),note]));
    const notes = created.filter(note => {
      const receipt = receipts.get(key(note)), read = observed.get(key(note));
      return receipt?.body_sha256 === note.body_sha256 && read?.body_sha256 === note.body_sha256
        && body(read) === body(note);
    });
    // Partial multi-customer success must not look like the entire note step posted.
    if (targets.some(target => !notes.some(note => note.customer_url === target.customer_url
        && note.body_sha256 === target.body_sha256))) return null;
    return {notes, receipt:receipts.get(key(notes[0]))};
  }
  // Only the IDV receipt can precede the call-details reply. Do not join
  // evidence by sidebar grouping, prose, contact alone or current selection.
  function verificationNotes(run, runs = []) {
    const data = run?.data || {};
    if (run?.route !== 'agent-verification' || (data.task_route || data.route) !== run.route
        || !data.task_workflow_id || data.source_refresh_required || data.note_action || data.note_deletion
        || ['maintenance','review','note_action'].includes(data.response_kind)) return null;
    const xa = taskNotePost(data);
    let idv = taskDocumentPost(data, true);
    if (!idv && xa && Number.isFinite(run.createdAt) && !data.note_updates?.length) {
      const prior = runs.filter(item => item.route === run.route && item.id !== run.id
        && item.data?.task_workflow_id === data.task_workflow_id
        && (item.data.task_route || item.data.route) === run.route && item.createdAt < run.createdAt)
        .sort((a,b)=>b.createdAt-a.createdAt)[0];
      if (prior?.state === 'finished' && prior.data.needs_input && !prior.data.note_action
          && !prior.data.note_deletion && !taskNotePost(prior.data)) {
        const earlier = taskDocumentPost(prior.data, true);
        const evidence = data.escalation_evidence || {};
        // An intervening edit, conflicting read or new IDV attempt supersedes
        // the old body. Never use an earlier receipt to mask that discrepancy.
        if (earlier && !evidence.posted_notes.some(note => /^\s*Customer Type:/i.test(note?.body))
            && !evidence.observed_notes.some(note => note?.note_id === earlier.receipt.note_id
              && (note.customer_url !== earlier.receipt.customer_url || note.body_sha256 !== earlier.receipt.body_sha256
                || note.body !== earlier.notes[0].body))) idv = earlier;
      }
    }
    if (idv && (idv.notes.length !== 1 || xa?.notes.some(note =>
        note.customer_url !== idv.receipt.customer_url || note.note_id === idv.receipt.note_id))) idv = null;
    return idv || xa ? {idv:Boolean(idv), xa:Boolean(xa)} : null;
  }
  function notesCallMembers(run, runs = []) {
    if (run?.route !== 'xa-notes') return [];
    const binding = item => [item.data?.notes_chat?.id || item.notesChatId,
      item.data?.notes_chat?.call_id || item.notesCallId];
    const [chat,call] = binding(run);
    if (!chat || !call) return [];
    return runs.filter(item => item.route === run.route && binding(item)[0] === chat
      && binding(item)[1] === call && Number(item.createdAt || 0) <= Number(run.createdAt || 0))
      .sort((a,b)=>Number(a.createdAt || 0)-Number(b.createdAt || 0));
  }
  function priorNotePost(run, runs = []) {
    const members = notesCallMembers(run, runs);
    const source = members.findLast(item => {
      const data = item.data || {}, receipt = data.post_receipt;
      return item.id !== run.id && !data.source_refresh_required
        && ['posted','already_posted'].includes(data.post_status)
        && /^[A-Za-z0-9_-]{1,200}$/.test(receipt?.note_id || '')
        && /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]{1,200}$/.test(receipt?.customer_url || '')
        && /^[a-f0-9]{64}$/.test(receipt?.body_sha256 || '');
    });
    if (!source) return null;
    const after = members.slice(members.indexOf(source)+1);
    if (after.some(item => item.data?.note_deletion?.note_id === source.data.post_receipt.note_id
      && item.data.note_deletion.customer_url === source.data.post_receipt.customer_url)) return null;
    const earlier = after.some(item => item.data?.note_correction && item.data.note_correction.state !== 'posted'
      || item.data?.draft_edit_draft || /Property Address:/.test(item.data?.result || '')
        && item.data.result !== source.data.result);
    return {source, receipt:source.data.post_receipt, earlier};
  }
  function hqiReports(row) {
    if (!['notes','escalations','verifications','merges'].includes(row.category)) return [];
    const run = row.run || {}, data = run.data || {};
    let members = [run];
    if (run.route === 'xa-notes') members = notesCallMembers(run, row.runs || []).concat(run);
    else {
      const binding = item => item.data?.workflow_id || item.data?.task_workflow_id || item.workflowId;
      const owner = binding(run);
      if (owner) members = (row.runs || []).filter(item => item.route === run.route
        && binding(item) === owner && Number(item.createdAt || 0) <= Number(run.createdAt || 0)).concat(run);
    }
    const receipts = members.flatMap(item => Array.isArray(item.data?.hqi_receipts) ? item.data.hqi_receipts : []);
    const valid = receipts.filter(receipt => receipt?.version === 1 && receipt.operation === 'StartTriageProcess'
      && receipt.state === 'created' && /^[A-Za-z0-9_-]{1,200}$/.test(receipt.task_id || '')
      && receipt.task_url === 'https://opshub.apps.opendoor.com/tasks/' + receipt.task_id
      && /^[A-Za-z0-9_-]{1,100}$/.test(receipt.flip_token || '')
      && /^[a-f0-9]{64}$/.test(receipt.message_sha256 || ''));
    return [...new Map(valid.map(receipt => [receipt.task_id, receipt])).values()];
  }
  function workflowChecks(row) {
    return [...hqiReports(row).map(receipt => ({action:'hqi', label:'HQI ticket filed', url:receipt.task_url})),
      ...noteWorkflowChecks(row)];
  }
  function noteWorkflowChecks(row) {
    if (!['notes','escalations','verifications','merges'].includes(row.category)) return [];
    const data = row.run?.data || {};
    if (data.response_kind === 'note_action') {
      if (data.note_action === 'deleted' && data.note_deletion?.note_id)
        return [{action:'note-deleted', label:'OpsHub note deleted'}];
      if (data.note_action === 'updated' && data.note_receipts?.length === 1)
        return [{action:'note', label:'OpsHub note updated'}];
      return [];
    }
    const observation = noteObservation(row.run);
    if (observation?.state === 'confirmed') {
      const source = [...(row.runs || [])].filter(run => run.id !== row.run.id && run.data?.response_kind !== 'local_completion')
        .sort((a,b)=>Number(b.createdAt || 0)-Number(a.createdAt || 0))[0];
      const previous = data.response_kind === 'local_completion' && source ? noteWorkflowChecks({...row,run:source})
        : escalationReceipts(data.workflow, data).sent ? [{action:'slack',label:'Slack sent'}] : [];
      return [...previous.filter(item=>item.action !== 'note'), {action:'note',
        label:observation.related ? 'Matching note verified · Another conversation' : 'Note verified in OpsHub'}];
    }
    if (data.response_kind === 'local_completion') {
      const source = [...(row.runs || [])].filter(run => run.data?.response_kind !== 'local_completion')
        .sort((a,b)=>Number(b.createdAt || 0)-Number(a.createdAt || 0))[0];
      return source ? noteWorkflowChecks({...row,run:source}) : [];
    }
    const prior = priorNotePost(row.run, row.runs);
    if (data.source_refresh_required && !data.action_receipts_preserved) return prior ? [{action:'note', label:'Earlier note posted'}] : [];
    const receipts = escalationReceipts(data.workflow, data);
    const task = ['verifications','merges'].includes(row.category);
    const noteActivity = task && row.workflows?.find(item => item.category === 'notes' && item.confirmed);
    const posted = task ? Boolean(taskNotePost(data) || noteActivity) : receipts.posted || Boolean(data.post_receipt)
      || ['posted','already_posted'].includes(data.post_status) || Boolean(prior);
    const currentCorrection = noteCorrectionPresentation(data);
    const earlier = !currentCorrection?.confirmed && ((data.response_kind === 'maintenance' && data.draft_edit_draft)
      || (data.note_correction && data.note_correction.state !== 'posted')
      || prior?.earlier || (task && noteActivity && noteActivity.runId !== row.run?.id));
    const checks = [];
    const verification = task && verificationNotes(row.run, row.runs);
    if (verification?.idv) checks.push({action:'idv',label:'IDV note posted'});
    if (!task && receipts.sent) checks.push({action:'slack', label:earlier ? 'Earlier Slack sent' : 'Slack sent'});
    // A historical success is not the outcome of the draft being displayed.
    // Keep its receipt in history, not a green success badge on an unsaved edit.
    if (posted && !(currentCorrection && !currentCorrection.confirmed)) {
      checks.push({action:'note', label:currentCorrection?.confirmed ? currentCorrection.headline : earlier ? 'Earlier note posted'
        : verification?.idv && verification.xa ? 'Post-call note posted' : 'Note posted'});
    }
    return checks;
  }
  function noteCorrectionPresentation(data = {}) {
    const correction = data.note_correction;
    if (!correction) return null;
    const receipt = data.post_receipt || correction.receipt;
    const confirmed = correction.state === 'posted' && correction.posted === true
      && Boolean(receipt) && (!correction.body_sha256 || correction.body_sha256 === receipt.body_sha256);
    const savedHeadline = correction.action === 'repost' ? 'Corrected note posted' : 'Edit saved in OpsHub';
    if (confirmed) return {confirmed:true,tone:'success',attention:false,
      headline:savedHeadline,draftHeading:'Current note · ' + savedHeadline,
      detail:'The corrected version has a verified OpsHub receipt.'};
    if (data.edit_review && data.needs_input && data.preflight_error === 'update_preview'
        && correction.state === 'not_submitted') {
      return {confirmed:false,tone:'draft',attention:true,headline:'Review edit',
        draftHeading:'Proposed note · Not saved yet',detail:correction.message};
    }
    const unchanged = data.note_verification?.reason === 'original_note_unchanged';
    const ready = correction.state === 'ready' && data.status !== 'partial';
    const headline = correction.failure_code === 'operation_review_required' ? 'Edit blocked · Connector review required'
      : ready ? 'Corrected draft only · Not saved to OpsHub'
      : unchanged ? 'Edit not saved in OpsHub'
      : correction.state === 'not_submitted' ? 'Edit not submitted to OpsHub'
      : correction.state === 'submitting' ? 'Edit saving · Not yet verified'
      : ['unconfirmed','posted'].includes(correction.state) ? 'Edit not verified in OpsHub'
      : 'Edit blocked · Not saved to OpsHub';
    const legacy = /^(?:Corrected-note posting is unconfirmed\. No automatic retry will run\.|Correction unresolved — posting is blocked\. The earlier post is not a corrected-post receipt\.|Corrected (?:draft|note) ready — not posted\.(?: Say “Post it” to post this exact note\.)?)$/i;
    const concrete = correction.message && !legacy.test(correction.message) ? correction.message : '';
    return {confirmed:false,tone:ready ? 'draft' : 'attention',attention:!ready,
      headline,draftHeading:ready ? 'Corrected draft only · Not saved to OpsHub' : 'Corrected draft only · OpsHub edit incomplete',
      detail:concrete || (ready ? 'This is a corrected draft, not a verified OpsHub save. No note was submitted.'
        : (unchanged ? 'The read-back still matched the earlier note. '
        : 'The earlier note’s posting receipt does not confirm this edit. ')
        + 'The text below is a corrected draft only. No automatic retry will run.')};
  }
  const mergeAgentField = /\bAdmin\b[^.!?\n]{0,35}\b(?:could not|couldn['’]t|cannot|can['’]t|failed to) (?:load|read|verify) (?:the )?agent (?:verification (?:details|status|field) for (?:the |this )?merge|status on the (?:selected|keeping) profile)\b/i;
  function mentionedWorkflows(value) {
    // Legacy history has no sub-workflow ledger. Index explicit references as
    // mentions ONLY; prose (including copyable notes) is never action evidence.
    const content = String(value || '').replace(/https?:\/\/\S+/g, '');
    const found = new Set();
    // Only recategorize a field check in an explicit merge context.
    const indexed = /\b(?:merge|merged|merging)\b/i.test(content) ? content.replace(mergeAgentField,'account merge')
      .replace(/\bagent verification status\b/gi,'agent status') : content;
    for (const sentence of indexed.split(/[.!?\n]+/)) {
      if (/\b(?:do not|don't|never|did not|didn't|no need to)\s+(?:\w+\s+){0,2}(?:merge|escalate|verify)\b|\bno (?:account )?merge\b/i.test(sentence)) continue;
      if (/\b(?:accounts?|profiles?|customers?)\s+merg(?:e|es|ed|ing)\b|\bmerg(?:e|es|ed|ing)\b[^;\n]{0,65}\b(?:accounts?|profiles?|duplicates?)\b|\bduplicate (?:accounts?|profiles?)\b/i.test(sentence)) found.add('merges');
      if (/\bagent[ -]verification\b|\bverify (?:this |the |an? )?agent\b|\bagent(?: status)?\s*[:—-]?\s+(?:was |is |has been )?verified\b(?!\s+(?:info(?:rmation)?|details|identity|caller)\b)|\bAlfred (?:case|verification|review)\b/i.test(sentence)) found.add('verifications');
      // A negated reference is not a sub-workflow, even in an older copyable
      // note. Keep actual requests/receipts independent of this prose index.
      const escalationText = sentence
        .replace(/\b(?:no|not an?|without(?: an?)?)\s+(?:(?:actual|new|additional|further)\s+)*escalations?\b/gi, '')
        .replace(/\bescalations?\s+(?:(?:was|were|is|are|has been|have been)\s+)?(?:not|never)\s+(?:needed|required|requested|performed|sent|submitted)\b/gi, '')
        .replace(/\bescalations?\s*[:—-]\s*(?:none|not applicable|not needed)\b/gi, '');
      if (/\bescalat(?:e|es|ed|ing|ions?)\b/i.test(escalationText)) found.add('escalations');
      if (/\bOpsHub (?:post.call )?note\b/i.test(sentence)) found.add('notes');
    }
    return [...found];
  }
  function accountProgress(run) {
    const data=run?.data||{}, state=data.workflow||{}, proof=data.merge_progress;
    if (run?.route!=='xa-quick-slack' || !data.workflow_id || !state.workflow_ticket
        || state.ticket_fields_ready!==false || state.posted_note || data.post_receipt) return null;
    const valid=proof?.version===1 && proof.request_id===run.id && proof.updated_at===run.updatedAt
      && proof.workflow_id===data.workflow_id && proof.login_warning===true
      && Number.isSafeInteger(proof.verified) && Number.isSafeInteger(proof.submitted)
      && proof.verified>=0 && proof.verified<=proof.submitted;
    const text=String(data.result||'').replace(/```[\s\S]*?(?:```|$)/g,'').replace(/^[ \t]*>[^\n]*/gm,'');
    if (!valid && !state.login_review && !/\b(?:independent|separate|own) (?:account )?login\b|\b(?:disable|deactivate|block|prevent|lose|losing)\w*\b[^.!?\n]{0,65}\blogins?\b/i.test(text)) return null;
    const verified=valid ? proof.verified : 0;
    const prefix=verified ? verified+' '+(verified===1?'merge':'merges')+' verified · ' : '';
    return {heading:prefix+'Login review needed',solePhone:valid && proof.sole_phone_match===true};
  }
  function workflowActivities(row) {
    const entries = new Map();
    function add(kind, state, runId, confirmed = false, mention = false) {
      if (!workflowNames[kind]) return;
      const before = entries.get(kind);
      if (mention && before) return;
      const earlier = before?.confirmed && !confirmed;
      entries.set(kind, {category:kind, label:workflowNames[kind], runId,
        status:earlier ? `Earlier completion recorded · ${state.toLowerCase()}` : state,
        confirmed:confirmed || Boolean(earlier), mention,
        latestConfirmed:confirmed});
    }
    const ordered = [...(row.runs || [])].sort((a,b) => Number(a.updatedAt || a.createdAt || 0) - Number(b.updatedAt || b.createdAt || 0));
    for (const run of ordered) {
      const data = run.data || {}, routed = category(data.route || data.task_route || run.route);
      const kind = routed === 'escalations' ? conversationCategory(run, row.runs) : routed;
      if (data.response_kind === 'local_completion') continue;
      const maintenance = ['review','maintenance'].includes(data.response_kind);
      const pending = !maintenance && (pendingOutcome({route:run.route,...data}) || data.needs_input || ['partial','needs_input','error','timeout','contract_error'].includes(data.status)
        || ['needs_input','blocked','uncertain','integration_blocked','approval_blocked'].includes(data.workflow?.stage));
      if (!maintenance) add(kind, run.state === 'running' ? 'Working' : pending ? 'Needs attention'
        : run.state === 'cancelled' ? 'Stopped · Outcome not confirmed'
        : kind === 'notes' ? 'Draft · Not posted' : 'Outcome not confirmed', run.id);
      const receipts = escalationReceipts(data.workflow, data);
      if (!data.source_refresh_required || data.action_receipts_preserved) {
        if (receipts.sent) add('escalations', 'Slack sent', run.id, true);
        else if (kind === 'escalations' && !maintenance && !pending && run.state !== 'running') {
          add('escalations', data.workflow?.draft_id ? 'Draft saved · Not sent' : 'Prepared · Send not confirmed', run.id);
        }
        if (receipts.posted || data.post_receipt || ['posted','already_posted'].includes(data.post_status) || taskNotePost(data)) add('notes', 'Posted', run.id, true);
        else if (kind === 'escalations' && !maintenance) add('notes', pending ? 'Pending · Review blocker' : 'Pending · Not posted', run.id);
        if (data.merge_receipt?.status === 'completed') add('merges', 'Completed (recorded receipt)', run.id, true);
        else if (accountProgress(run)) add('merges', accountProgress(run).heading, run.id);
        else if (pending?.cleanupAfterMerge && run.state === 'finished') add('merges','Succeeded (reported) · Cleanup pending',run.id);
        else if (pending && run.state === 'finished' && pending.mergeStopped) add('merges', 'Blocked before submission (reported)', run.id);
        if (kind === 'verifications' && data.workflow_checkpoint?.version === 1 && data.workflow_checkpoint.state === 'complete') {
          add('verifications', data.workflow_checkpoint.outcome === 'already_verified_after_merge'
            ? 'Fixed · Already verified after merge' : 'Verified outcome', run.id, true);
        }
      }
    }
    const observation = noteObservation(row.run);
    if (observation) add('notes', observation.state === 'confirmed'
      ? observation.related ? 'Matching note verified · Another conversation' : 'Verified in OpsHub'
      : 'Posting not verified', row.run.id, observation.state === 'confirmed');
    else if (row.run?.data?.response_kind === 'local_completion' && !entries.get('notes')?.confirmed) {
      add('notes', 'Posting not verified', row.run.id);
    }
    if (row.ticketNoteVerification) {
      const verified = row.ticketNoteVerification.state === 'confirmed';
      add('notes',verified ? 'Verified in OpsHub' : 'Current verification unavailable',
        row.ticketNoteVerification.origin_request_id || row.run?.id,verified);
    }
    for (const part of row.parts || []) for (const kind of part.workflowMention === false ? [] : mentionedWorkflows(part.value)) {
      add(kind, 'Mentioned · Not confirmed', part.runId, false, true);
    }
    // The owning merge workflow gates its original post on verified merge and
    // cleanup. A confirmed post completing THAT retained workflow is sufficient
    // for its display status; a separate optional merge marker is not required.
    // Keep chronology: an older post cannot complete a newer merge request.
    if (entries.has('merges')) {
      let mergeAt = -1, postedAt = -1, blockedAt = -1;
      const seenNotes = new Set();
      for (const [index,run] of ordered.entries()) {
        const data = run.data || {};
        if (['review','maintenance'].includes(data.response_kind) || data.source_refresh_required) continue;
        const content = `${run.query || ''}\n${data.result || data.message || ''}`;
        const involvesMerge = category(data.route || data.task_route || run.route) === 'merges'
          || mentionedWorkflows(content).includes('merges');
        if (involvesMerge) {
          mergeAt = index;
          if (run.state === 'running' || run.state === 'cancelled' || data.needs_input
              || ['needs_input','error','timeout','contract_error','cancelled'].includes(data.status)
              || /\b(?:merge|merging|cleanup)\b[^.!?\n]{0,70}\b(?:blocked|failed|pending|unconfirmed|not (?:done|completed|verified))\b|\b(?:could not|unable to|did not|didn't)\s+(?:complete (?:the )?)?merge\b/i.test(content)) blockedAt = index;
        }
        const note = data.post_receipt || data.workflow?.posted_note;
        const noteId = note?.note_id || note?.id;
        const posted = Boolean(note || ['posted','already_posted'].includes(data.post_status));
        const earlierCorrection = data.note_correction && data.note_correction.state !== 'posted';
        if (posted && !earlierCorrection && !data.needs_input && run.state !== 'running'
            && (!noteId || !seenNotes.has(noteId) || data.note_action === 'updated')) postedAt = index;
        if (noteId) seenNotes.add(noteId);
      }
      if (mergeAt >= 0 && postedAt >= mergeAt && postedAt > blockedAt) {
        add('merges', 'Completed', ordered[postedAt].id, true);
      } else if (mergeAt > postedAt && entries.get('merges').confirmed
          && entries.get('merges').runId !== ordered[mergeAt].id) {
        add('merges', blockedAt === mergeAt ? 'Needs attention' : 'Outcome not confirmed', ordered[mergeAt].id);
      }
    }
    if (!entries.has(row.category) && workflowNames[row.category]) add(row.category,
      row.category === 'zendesk' ? 'See ticket status' : 'Outcome not confirmed', row.run?.id);
    if (row.category === 'notes' && (category(row.run?.route) === 'escalations'
        || ordered.some(run => (run.noteInstead || run.payload?.note_instead)
          && originalWorkflowId(run) === originalWorkflowId(row.run)))
        && !entries.get('escalations')?.confirmed) entries.delete('escalations');
    return [...entries.values()];
  }
  function connectRelatedWorkflows(rows) {
    const byKey = new Map(rows.map(row => [row.key,row]));
    const byRequest = new Map(rows.flatMap(row => row.runs.map(run => [run.id,row])));
    const byOrigin = new Map();
    for (const row of rows) for (const run of row.runs) byOrigin.set(key(run),row);
    const links = new Map(rows.map(row => [row.key,new Set()]));
    for (const row of rows) for (const run of row.runs) {
      const data = run.data || {};
      const ticket = run.ticketEscalation || data.ticket_escalation;
      const caller = run.workflowSwitch || data.workflow_switch;
      // Explicit retained handoffs only. Shared names, phones, addresses and
      // ticket numbers mentioned in prose must never combine unrelated work.
      const parent = ticket?.ticket_id ? byKey.get(`ticket:${ticket.ticket_id}`)
        : caller?.request_id ? byRequest.get(caller.request_id)
        : caller?.call_id ? byOrigin.get(`notes:${caller.call_id}`) : null;
      if (parent && parent !== row) {
        links.get(row.key).add(parent.key); links.get(parent.key).add(row.key);
      }
    }
    for (const row of rows) {
      row.relatedWorkflows = [...links.get(row.key)].map(id => byKey.get(id)).map(related => ({
        key:related.key, title:related.title, category:related.category, status:related.status,
        activities:related.workflows, runId:related.run?.id,
      }));
      row.workflowCategories = [...new Set([...row.workflows.map(item => item.category),
        ...row.relatedWorkflows.flatMap(item => item.activities.map(activity => activity.category))])];
      row.relatedParts = [...links.get(row.key)].flatMap(id => {
        const related = byKey.get(id);
        return [{value:related.title,relatedKey:id,runId:related.run?.id},
          ...related.parts.map(part => ({...part,relatedKey:id}))];
      });
      row.workflowSearchText = row.workflowCategories.map(kind => workflowTerms[kind]).join(' ');
      row.searchText += ' ' + row.relatedParts.map(part => part.value).join(' ');
    }
  }
  function confirmedNoteRefresh(existing, saved) {
    const before = existing?.data || {}, after = saved?.data || {};
    const checked = after.note_status;
    if (checked?.version === 1 && checked.state === 'confirmed') {
      const bound = existing?.route === 'xa-notes'
        ? (before.notes_chat?.id || existing.notesChatId)
          && (before.notes_chat?.id || existing.notesChatId) === after.notes_chat?.id
          && (before.notes_chat?.call_id || existing.notesCallId)
          && (before.notes_chat?.call_id || existing.notesCallId) === after.notes_chat?.call_id
        : existing?.route === 'xa-quick-slack' && before.workflow_id && before.workflow_id === after.workflow_id
          && after.workflow?.posted_note && after.post_receipt
          && after.workflow.posted_note.note_id === after.post_receipt.note_id
          && after.workflow.posted_note.customer_url === after.post_receipt?.customer_url
          && after.workflow.posted_note.body_sha256 === after.post_receipt?.body_sha256;
      return Boolean(existing?.id === saved?.id && existing.route === saved.route && bound
        && existing.state !== 'running' && saved.state === 'finished'
        && Number(saved.updatedAt) > Number(existing.updatedAt)
        && checked.expected_updated_at === existing.updatedAt
        && checked.original_result === (before.result || '')
        && after.verified_request_id === saved.id && after.post_status === 'posted' && after.post_receipt
        && typeof checked.source_request_id === 'string' && checked.source_request_id
        && typeof after.post_receipt.note_id === 'string' && after.post_receipt.note_id
        && /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]+$/.test(after.post_receipt.customer_url || '')
        && /^[a-f0-9]{64}$/.test(after.post_receipt.body_sha256 || ''));
    }
    return Boolean(existing?.id === saved?.id && existing?.route === 'xa-notes'
      && existing.state !== 'running' && before.status === 'partial'
      && after.status === 'finished' && after.verified_request_id === saved.id
      && after.post_receipt && after.post_status === 'posted'
      && before.result === after.result
      && before.notes_chat?.id && before.notes_chat.id === after.notes_chat?.id
      && before.notes_chat.call_id === after.notes_chat?.call_id
      && !after.notes_chat.attention && !after.needs_input);
  }
  function canCheckNoteStatus(run, runs = [], preferences = {}) {
    const data = run?.data || {};
    if (data.response_kind === 'note_action') return false;
    if (settledEscalationSourceSave({route:run?.route,...data})) return false;
    if (data.request_started === false && data.recovery_action === 'new_call') return false;
    const handledTarget = handledNoteTarget(run, runs, preferences);
    if (handledTarget) return handledTarget.id === run.id && noteObservation(run)?.state !== 'confirmed';
    if (data.response_kind === 'local_completion') return false;
    // A retained escalation whose note is already receipt-confirmed can still
    // have unconfirmed Slack delivery. Re-reading the exact records is the only
    // way that settles without asking the operator for a link they already
    // used, so a saved note receipt never disables the read-only check.
    const prior = priorNotePost(run, runs);
    const correctedRepost = data.note_correction?.action === 'repost'
      && ['unconfirmed','not_submitted'].includes(data.note_correction.state)
      && data.note_correction.post_request_id === run?.id
      && /^[a-f0-9]{64}$/.test(data.note_correction.body_sha256 || '')
      && !data.needs_input && !data.input_question && !data.blockers?.length
      && [undefined,null,'case_only','saved'].includes(data.correction_save?.status);
    const intent = [run, ...notesCallMembers(run, runs).reverse()].find(item => typeof item?.data?.task_post_requested === 'boolean')?.data.task_post_requested;
    // No draft exists to verify when cleanup stopped before composition.
    // Keep automatic verification for any earlier body, receipt or uncertainty.
    if (run?.route === 'xa-notes' && pendingOutcome(data)?.cleanupAfterMerge &&
        [run,...notesCallMembers(run,runs)].every(item=>{
          const d=item.data || {};
          return !d.note_bodies?.length && !d.note_updates?.length && !d.note_correction && !d.note_status
            && !d.post_receipt && !d.note_receipts?.length && !d.post_status && !d.recovery_required
            && !d.external_action_unconfirmed && !/Property Address:|Reason for Call:/i.test(d.result || '')
            && !d.tool_receipts?.calls?.some(c=>['opshub_execute_mutation','flip_note_add'].includes(c.tool));
        })) return false;
    const bound = run?.route === 'xa-notes' ? (data.notes_chat?.id || run.notesChatId)
      && (data.notes_chat?.call_id || run.notesCallId) && (intent || prior)
      : run?.route === 'xa-quick-slack' && data.workflow_id && data.workflow
        && data.workflow.stage !== 'complete'
        && (data.workflow.stage === 'uncertain' || Boolean(data.workflow.posted_note)
          || pendingOutcome({route:run.route,...data})?.pendingPost);
    return Boolean(bound && run.state !== 'running' && run.state !== 'cancelled'
      && !(run.route === 'xa-notes' && data.task_post_requested === false)
      && !data.post_receipt && !['posted','already_posted'].includes(data.post_status)
      && !data.source_refresh_required && (!data.note_correction || correctedRepost)
      && data.recovery_action !== 'source_save' && (!['maintenance','review'].includes(data.response_kind) || correctedRepost));
  }
  function declinesEscalation(query) {
    return /^(?:(?:actually|please)[,.\s]+)*(?:no need to escalate|no need for (?:an? )?escalation|(?:do not|don['’]?t) escalate|(?:skip|cancel) (?:the |this )?escalation)(?=$|[.,!;\s])/i.test(String(query || '').trim());
  }
  function canSwitchToNote(run, runs, preferences) {
    const data = run?.data || {}, state = data.workflow || {}, origin = run && originalWorkflowId(run);
    const declined = declinesEscalation(run?.query) && ['uncertain','blocked','prepared'].includes(state.stage)
      && /\bno (?:slack )?escalation or (?:opshub )?note (?:was |were )?posted\b/i.test(data.result || '');
    return Boolean(run?.route === 'xa-quick-slack' && run.state === 'finished' && !run.ticketId
      && Number.isFinite(run.updatedAt) && data.workflow_id && (!run.workflowId || run.workflowId === data.workflow_id)
      && ['finished','partial','needs_input'].includes(data.status)
      && (declined || state.stage === 'needs_input' && (state.question || data.input_question))
      && !state.blocker_code && !state.workflow_ticket && !preferences[origin]?.closed
      && !contactWorkflowLabel(data) && !run.replyChoiceDisplay && data.request_started !== false
      && !data.blockers?.length && !data.source_refresh_required && !data.recovery_required
      && !data.post_recovery_required && !data.continuation_blocked
      && !['blocked','unverified','pending','cancelled'].includes(data.correction_save?.status)
      && !['review','maintenance','local_completion'].includes(data.response_kind)
      && !runs.some(other => {
        if (originalWorkflowId(other) !== origin) return false;
        const previous = other.data || {}, prior = previous.workflow || {};
        return other.state === 'running' || other.createdAt > run.createdAt || other.updatedAt > run.updatedAt
          || other.workflowSwitch || previous.workflow_switch || other.noteInstead || other.payload?.note_instead
          || previous.post_receipt || previous.note_receipts?.length || previous.note_status?.state === 'confirmed'
          || ['posted','already_posted'].includes(previous.post_status) || prior.posted_note || prior.posted_notes?.length
          || prior.unverified_notes?.length || prior.note_id || prior.slack_url || prior.slack_send_confirmed
          || prior.draft_id || prior.post_completion_version;
      }));
  }
  function pendingEscalationResume(run, runs = [], preferences = {}) {
    const data = run?.data || {}, state = data.workflow || {};
    const origin = run && originalWorkflowId(run);
    // Keep in sync with workflow_resume.pending_escalation. Only a standalone
    // expired session can use Resume; it is not proof of restored access.
    const authRetry = state.stage === 'blocked' && state.blocker_code === 'opshub_auth_expired'
      && (data.blockers == null || Array.isArray(data.blockers) && data.blockers.every(code => code === state.blocker_code))
      && !data.recovery_required && !data.unverified_action_report && !state.unverified_notes?.length
      && !state.post_completion_version && !state.workflow_ticket
      && !/^---[ \t]+WORKFLOW TICKET[ \t]+---[ \t]*$/m.test(data.result || '')
      && withoutActionHandoffReminders(data.result) === (data.result || '');
    return Boolean(run?.route === 'xa-quick-slack' && !declinesEscalation(run.query)
      && [undefined,null,'xa-quick-slack'].includes(data.route)
      && run.state === 'finished' && !run.ticketId
      && Number.isFinite(run.updatedAt) && data.workflow_id
      && (!run.workflowId || run.workflowId === data.workflow_id)
      && ['finished','partial','needs_input'].includes(data.status)
      && ['uncertain','blocked'].includes(state.stage)
      && !state.posted_note && !state.posted_notes?.length && !state.note_id
      && !ticketNoteHistoryGap(data) && !accountProgress(run)
      && !state.slack_url && !state.slack_send_confirmed && !state.draft_id
      && !data.post_receipt && !data.note_receipts?.length
      && !['posted','already_posted'].includes(data.post_status) && data.note_status?.state !== 'confirmed'
      && !data.needs_input && !data.input_question && !state.question && !inputQuestion(data.result)
      && !data.source_refresh_required && !data.post_recovery_required
      && (authRetry || !data.blockers?.length && [undefined,null,'','reported_blocker'].includes(state.blocker_code))
      && data.request_started !== false && data.recovery_action !== 'source_save'
      && !['maintenance','review','local_completion'].includes(data.response_kind)
      && data.workflow_checkpoint?.state !== 'complete' && !data.continuation_blocked
      && !['blocked','unverified','pending','cancelled'].includes(data.correction_save?.status)
      && !preferences[origin]?.closed
      && !runs.some(other => other.id !== run.id && originalWorkflowId(other) === origin
        && (other.state === 'running' || other.createdAt > run.createdAt || other.updatedAt > run.updatedAt)));
  }
  function confirmedEscalationRefresh(existing, saved) {
    const before = existing?.data || {}, after = saved?.data || {};
    const notes = state => state?.posted_notes || (state?.posted_note ? [state.posted_note] : []);
    return Boolean(existing?.id === saved?.id && existing?.route === 'xa-quick-slack'
      && existing.state !== 'running' && saved?.state === 'finished'
      && Number(saved.updatedAt) > Number(existing.updatedAt)
      && ['integration_blocked','approval_blocked','uncertain'].includes(before.workflow?.stage)
      && !before.needs_input && !before.workflow.question && !before.source_refresh_required
      && after.status === 'finished' && after.verified_request_id === saved.id
      && before.workflow_id && before.workflow_id === after.workflow_id
      && before.result === after.result && after.workflow?.stage === 'complete'
      && after.workflow.slack_url && notes(before.workflow).length
      && JSON.stringify(notes(before.workflow)) === JSON.stringify(notes(after.workflow))
      && !after.workflow.question && !after.workflow.blocker_code && !after.needs_input
      && !after.recovery_required && !after.source_refresh_required);
  }
  // A missing lookup identifier isn't a decision about a saved contact.
  // Keep explicit choices, real conflicts and independent questions intact.
  function callerLookupKind(question, response = '') {
    const prompt = String(question || '').replace(/\*\*|`/g,'').trim();
    const outside = String(response || '').replace(/```[\s\S]*?(?:```|$)/g,'').replace(/^[ \t]*>[^\n]*/gm,'');
    if ((prompt.match(/\?/g)||[]).length !== 1
        || /\b(?:primary|secondary|merge|cleanup|duplicates?|profiles|accounts|ownership|same person)\b|\/customers\//i.test(outside+'\n'+prompt)) return '';
    if (/\bHow should I find this caller\?/i.test(prompt)) return 'lookup';
    if (/\b(?:name\s+(?:or|and)\s+e-?mail(?: address)?|e-?mail(?: address)?\s+(?:or|and)\s+name)\s*\?/i.test(prompt)
        && /\b(?:no match(?:ing)?|not found|could(?:n[’']t| not) find|lookup|caller[’']s|agent[’']s)\b/i.test(prompt+'\n'+outside)) return 'details';
    if (/\bname or (?:the |an? )?OpsHub customer[ -]page link\?\s*No email is required\.?$/i.test(prompt)) return 'link';
    return '';
  }
  function contactWorkflowLabel(data = {}) {
    // Presentation only: a primary-email question does not prove two accounts.
    // Labels never authorize actions or establish completion receipts.
    const outside = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g,'')
      .replace(/^[ \t]*>[^\n]*/gm,'');
    const question = String(data.input_question || data.workflow?.question || '');
    const value = outside + '\n' + question;
    const explicitNoMerge = /\bno (?:account |admin )?merge (?:is )?(?:needed|required)\b/i.test(value);
    const positive = value.replace(/\bno (?:account |admin )?merge (?:is )?(?:needed|required)\b/gi,'');
    const actualMerge = /\b(?:(?:admin(?:[’']s)?|account) merge|merged profiles?|merge (?:the |these )?(?:accounts|profiles|duplicates)|(?:two|separate|distinct|different) (?:customer )?(?:accounts|profiles))\b/i.test(positive);
    if(actualMerge&&!explicitNoMerge)return 'Account merge';
    if(explicitNoMerge||/\b(?:contact|profile|phone) cleanup\b|\b(?:same|repeated|duplicate) (?:phone )?number\b/i.test(value))return 'OpsHub contact cleanup';
    if(!data.profile_review && callerLookupKind(question,outside))return 'Caller lookup';
    if(/\b(?:profiles?|primary|contacts?|consolidat\w*|merge|email)\b/i.test(question))return 'Customer profile review';
    return null;
  }
  // Review layout follows the pending decision, not a minimum record count.
  // A missing record can still have a guarded form, never a guessed identity.
  function contactReviewKind(data, question) {
    if (!question || data.workflow?.workflow_ticket || data.source_refresh_required || data.recovery_required
        || data.post_recovery_required || data.workflow?.blocker_code === 'opshub_auth_expired'
        || ['manual_send','verify_delivery'].includes(data.workflow?.draft_handoff?.action)) return '';
    const label = contactWorkflowLabel({...data,input_question:question});
    const outside = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g,'')
      .replace(/^[ \t]*>[^\n]*/gm,'').replace(/\*\*|`/g,'');
    if (label === 'OpsHub contact cleanup'
        || /\b(?:OpsHub|account|email|contact|profile|phone) clean[ -]?up\b|\b(?:multiple|two|three|\d+) saved (?:phones?|phone numbers?|emails?)\b|\b(?:number|phone|email) is (?:primary|secondary)\b/i.test(outside)) return 'cleanup';
    if (label === 'Account merge' || (data.task_route || data.route) === 'xa-admin-account-merge'
        || /\b(?:merged (?:name|profile|account)|merge (?:these|the|both) (?:profiles|accounts))\b/i.test(question)) return 'merge';
    if (label === 'Caller lookup') return 'lookup';
    if (data.profile_review || /\b(?:e-?mail|phone|number|name|contact|profile|account)\b/i.test(question)
        && /\b(?:keep|retain|remove|merge|primary|secondary|replace|consolidate|update)\b/i.test(question)) return 'review';
    return '';
  }
  // Only display evidence attached by the server to this request/question.
  // No record here is a choice, an identity decision, or a posting target.
  function profileRecords(data) {
    const ref = data.profile_review;
    if (ref === undefined) return undefined;
    const target = data.workflow_id || data.task_workflow_id || data.notes_chat?.call_id;
    if (!target || ref?.version !== 1 || !ref.request_id || data.request_id && data.request_id !== ref.request_id
        || ref.route !== data.route || ref.workflow_id !== target
        || ['manual_send','verify_delivery'].includes(data.workflow?.draft_handoff?.action)
        || !ref.question || ref.question !== (data.input_question || data.workflow?.question)
        || data.workflow?.question && ref.question !== data.workflow.question
        || !Array.isArray(ref.records) || !ref.records.length
        || !ref.records.every(record=>record && typeof record.name === 'string' && typeof record.email === 'string'
          && Array.isArray(record.phones) && record.phones.every(value=>typeof value==='string')
          && /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(record.link))
        || new Set(ref.records.map(record=>record.link.toLowerCase())).size !== ref.records.length) return null;
    return ref.records;
  }
  function pendingOutcome(data = {}) {
    if (settledEscalationSourceSave(data)) return null;
    data = workflowTicketHandoff(data);
    if (data.source_refresh_required && !data.action_receipts_preserved) data = {...data, workflow:{stage:'blocked',
      message:data.message || data.workflow?.message || 'The current request did not post.'}};
    if (!['xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification'].includes(data.route || data.task_route)
        || ['maintenance','review'].includes(data.response_kind) || data.status === 'cancelled') return null;
    const state = data.workflow || {};
    const authExpired = state.blocker_code === 'opshub_auth_expired'
      || data.blockers?.includes('opshub_auth_expired');
    const checked = data.note_status?.version === 1 && data.note_status.state === 'confirmed' && data.note_status.pending_reason;
    let outside = checked ? data.message || state.message || ''
      : String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, '').trim();
    // A failed send can expose only INVALID_ARGUMENT to the writer. Correct
    // that sentence from the connector event, leaving other blockers intact.
    if (data.route === 'xa-quick-slack' && state.stage === 'integration_blocked'
        && data.blockers?.includes('slack_channel_restricted') && !state.slack_send_confirmed
        && !state.slack_url && !state.posted_note && !data.recovery_required
        && data.tool_receipts?.truncated === false
        && data.tool_receipts.calls?.filter(call => /^(?:slack\.)?slack_send_message$/.test(call.tool)).length === 1) {
      outside = outside.replace(/\bSlack returned (?:an? )?`?INVALID_ARGUMENT`?(?: error)?[,;.]\s*(?:so )?(?:Slack )?delivery (?:is|remains) unconfirmed\.?/i,
        'Slack blocked this send because the connector treated the channel as externally shared.');
    }
    if (!checked && data.execution_mode === 'direct-post-completion' && data.post_completion_failure?.write_attempted === false
        && data.post_completion_failure.phase === 'connector_access' && state.stage === 'blocked') {
      // Retain the original in history, not its obsolete button instructions.
      outside = outside.replace(/ Use Verify current state to resolve the missing or changed evidence\.$/, '');
    }
    const posted = Boolean(data.post_receipt || ['posted','already_posted'].includes(data.post_status)
      || state.posted_note || taskNotePost(data));
    const unverifiedCompletion = state.stage === 'complete' && !posted;
    const reportedNotPosted = !posted && /(?:^|\n|[.!;]\s+)(?:(?:(?:the\s+)?(?:OpsHub\s+)?note\s+(?:(?:was|is)\s+)?)?not posted\b)|\b(?:the )?(?:OpsHub )?note (?:remains|is still) unposted\b|\bneither\s+(?:the\s+)?report\s+nor\s+(?:the\s+)?note\s+(?:has|have)\s+been\s+(?:submitted|posted)\b|\bno\s+[^.!?\n]{0,100}\bOpsHub note\s+(?:was|were)\s+(?:submitted|posted)\b/i.test(outside);
    // A concrete upstream blocker the workflow itself reported, e.g. "Cleanup
    // is blocked: OpsHub's Save button remains disabled." There the note is not
    // an unverified outcome: it is known not posted until that other step
    // succeeds. Name the blocked step rather than implying an unconfirmed post.
    // A sentence about the note itself is excluded; note state has its own
    // labels below. This is presentation only and never grants an action.
    const upstream = /(?:^|\n|[.!]\s+)([A-Z][^.!?\n]{2,60}?)\s+(?:is|are|remains|stays)\s+blocked\b/.exec(outside);
    let upstreamBlocked = upstream && !/\bnote\b/i.test(upstream[1]) ? upstream[1].trim() : '';
    const reported = reportedBlocker(data);
    const documentationPending = (data.task_route || data.route) === 'agent-verification'
      && /\bIDV note\s*:[^\n.]{0,180}\b(?:pending|unconfirmed|not (?:posted|confirmed|verified))\b/i.test(outside);
    const blocked = authExpired || reported || documentationPending || data.needs_input || ['partial','needs_input','error','timeout','contract_error'].includes(data.status)
      || ['needs_input','blocked','uncertain','integration_blocked','approval_blocked'].includes(state.stage)
      || (state.stage === 'slack_sent' && !posted);
    const reportedPending = /\b(?:posting|(?:OpsHub|IDV|XA) note)\b[^.!?\n]{0,45}\b(?:pending|blocked|unconfirmed|not confirmed)\b/i.test(outside);
    const historyGap = ticketNoteHistoryGap(data);
    const pendingPost = !posted && (historyGap || unverifiedCompletion || data.task_post_requested || reportedNotPosted || reportedPending || state.stage === 'slack_sent');
    const retainedQuestion = data.input_question || state.question || '';
    // Older output-contract fallbacks copied a whole failure into the question
    // slot. Recover actual questions only; a connection failure is not a choice.
    const question = state.draft_handoff ? retainedQuestion : (retainedQuestion.trim() === String(data.result || '').trim()
      ? inputQuestion(retainedQuestion) : retainedQuestion) || (!posted && (!state.blocker_code || authExpired)
      && !['integration_blocked','approval_blocked','drafted'].includes(state.stage) ? inputQuestion(outside) : '');
    // Pending prerequisite/input is not evidence of an attempted, uncertain
    // post. This changes labels only; it does not settle any action or receipt.
    const postUncertain = /\b(?:posting|(?:OpsHub|IDV|XA) note)\b[^.!?\n]{0,60}\b(?:unconfirmed|uncertain|unavailable|unknown|not (?:confirmed|verified)|timed? out)\b/i.test(outside);
    // Saved retries can report a failed Admin prerequisite without using
    // "is blocked". This is a display hint, not a receipt or retry authority.
    const focusStop = /\bAdmin window (?:took|gained) focus\b/i.test(outside)
      && /\bstopped before submitting (?:any changes|the merge)\b/i.test(outside)
      && /\b(?:account )?merge and (?:the )?(?:OpsHub )?note (?:are (?:still )?|remain )pending\b/i.test(outside);
    const duplicateSearchStop = /\bduplicate search (?:did not|didn['’]t) return (?:the )?confirmed second account\b/i.test(outside)
      && /\bmerge and (?:the )?(?:OpsHub )?note (?:are (?:still )?|remain )pending\b/i.test(outside)
      && /\bno (?:customer records|accounts|profiles) were changed\b/i.test(outside);
    // A reported pause, not a receipt, warning classification or authority.
    // The merge owner must inspect the actual pair and current Admin warning.
    const pauseText = outside.replace(/\*\*|`/g,'');
    const qualificationPause = data.route === 'xa-notes' && data.notes_chat
      && !question && !data.needs_input && !data.workflow && data.status === 'partial'
      && data.task_post_requested === true && !data.blockers?.length && !data.post_status
      && !data.source_refresh_required && !data.post_recovery_required && !data.continuation_blocked
      && !data.note_receipts?.length && !data.unverified_notes?.length && !data.unverified_action_report
      && data.note_status?.state !== 'confirmed' && data.note_observation?.state !== 'confirmed'
      && /\bAdmin warns?[^.!?\n]{0,115}\bdelet(?:e|ing)\b[^.!?\n]{0,85}\bqualification data\b/i.test(pauseText)
      && /(?:^|[.!]\s+|\n)No (?:account )?merge was submitted[.,;]/i.test(pauseText)
      && /\b(?:the )?(?:OpsHub )?note (?:is (?:still )?|remains )pending\b/i.test(pauseText)
      && !/\b(?:login|sign.in|credential\w*|access|restriction|denied|failed|error|rejected|unverified|unknown|timed out|attempted|changed target|submitted the merge|merge (?:has been|was) (?:completed|verified)|note (?:has been|was) posted)\b/i.test(pauseText);
    const mergeStopped = !posted && !authExpired && !reported?.auth && !historyGap && !unverifiedCompletion
      && !data.merge_receipt && !data.recovery_required && !data.external_action_unconfirmed
      && !postUncertain && !['uncertain','unknown','unconfirmed','unverified'].includes(data.post_status)
      && !['uncertain','slack_sent','integration_blocked','approval_blocked'].includes(state.stage)
      && !/\b(?:merge (?:was )?submitted|submitted (?:the )?merge|unconfirmed|uncertain|result unverified|already merged)\b/i.test(
        qualificationPause ? pauseText.replace(/\bNo (?:account )?merge was submitted\b/i,'') : outside)
      && (qualificationPause || focusStop || duplicateSearchStop || /\baccount merge (?:is )?blocked before submission\b/i.test(outside)
        || mergeAgentField.test(outside) && /\b(?:merge|merged|merging)\b/i.test(outside)
          && /\bno (?:accounts|profiles) (?:were |have been )?(?:changed|merged)\b/i.test(outside));
    if (mergeStopped) upstreamBlocked = 'Account merge';
    // A reported prerequisite is not a posting attempt. Only change the
    // presentation, never the saved stage, receipts or resume eligibility.
    const escalationHold = data.route === 'xa-quick-slack' && !posted && !state.slack_url && !state.slack_send_confirmed
      && !state.workflow_ticket && !data.note_receipts?.length && !data.source_refresh_required
      && !data.recovery_required && !data.post_recovery_required && !data.external_action_unconfirmed
      && !state.unverified_notes?.length && !data.unverified_action_report && !data.post_status
      && !postUncertain && !historyGap && !authExpired && !reported?.auth
      && ['needs_input','uncertain','blocked'].includes(state.stage)
      && (!state.blocker_code || state.blocker_code === 'reported_blocker')
      && !/\b(?:unverified|uncertain|unconfirmed|not confirmed|timed out|outcome unknown|submission attempted)\b/i.test(outside);
    const credentialHold = escalationHold && !data.merge_receipt && /\b(?:merge|merging)\b/i.test(outside)
      && /\b(?:conflicting (?:agent )?(?:credentials?|[\w-]+ identifiers?)|pending credential verification)\b/i.test(outside)
      && /\b(?:merge (?:is )?blocked before submission|no merge was submitted|requires verification before merging)\b/i.test(outside);
    const escalationPending = escalationHold && /\bescalation and (?:the )?OpsHub note (?:remain|are) pending\b/i.test(outside);
    if (credentialHold) upstreamBlocked = 'Account merge';
    // Reported status only. It is not a receipt or authority to write.
    const cleanupAfterMerge = !posted && !mergeStopped && !postUncertain && !authExpired && !reported?.auth
      && !historyGap && !unverifiedCompletion && !data.recovery_required && !data.external_action_unconfirmed
      && !data.post_status && !['uncertain','integration_blocked','approval_blocked'].includes(state.stage)
      && /^(?:Admin )?merge (?:succeeded|verified)\b/i.test(outside.replace(/\*\*/g,''))
      && /\bcontact cleanup (?:is )?blocked\b/i.test(outside)
      && /\b(?:OpsHub )?note (?:has not been posted|was not posted|remains pending|is pending)\b/i.test(outside)
      && !/\b(?:uncertain|unverified|unconfirmed|write attempted|update submitted|not confirmed)\b/i.test(outside);
    if (cleanupAfterMerge) upstreamBlocked = 'Contact cleanup';
    const contactLabel = question && contactWorkflowLabel({...data,input_question:question});
    const awaitingCall = question && pendingPost && !reportedNotPosted && !postUncertain && !authExpired
      && !reported?.auth && !upstreamBlocked && !documentationPending && (data.task_route || data.route) === 'agent-verification'
      && /\bXA note\s*:\s*pending\b/i.test(outside) && taskDocumentPost(data, true);
    const waitingOn = awaitingCall ? 'Post-call note' : pendingPost && !reportedNotPosted && reportedPending && !postUncertain && contactLabel
      && !authExpired && !reported?.auth && !upstreamBlocked && !unverifiedCompletion
      && !['uncertain','integration_blocked','approval_blocked','slack_sent'].includes(state.stage)
      ? contactLabel === 'Customer profile review' ? 'Profile review' : contactLabel : '';
    if (!blocked && !question && !pendingPost && !mergeStopped) return null;
    const slackCheck = posted && !question && !reported && !authExpired
      && ['integration_blocked','approval_blocked','uncertain'].includes(state.stage)
      && [undefined, '', 'mcp_externally_shared_channel_restricted', 'approval_rejected'].includes(state.blocker_code);
    const checkDraft = draftLinkPending(data);
    const noteEdit = data.route === 'xa-notes' && question && !posted && data.pending_note_edit;
    const headline = data.revised_pending_draft && question && !posted ? 'Revised draft · Reply needed'
      : noteEdit ? (noteEdit.changed ? 'Note updated locally' : 'Note unchanged') +
        (pendingPost ? ' · Posting pending' : ' · Reply needed')
      : checkDraft ? 'Slack message not verified · OpsHub note pending'
      : slackCheck ? 'OpsHub note posted · Slack verification pending'
      : authExpired ? 'Blocked — OpsHub connection expired'
      : reported?.auth ? 'Blocked — OpsHub connection expired (reported)'
      : historyGap ? 'OpsHub note pending · Duplicate check incomplete'
      : credentialHold ? 'Account merge blocked before submission'
      : mergeStopped && qualificationPause ? 'Merge paused before submission · OpsHub note pending'
      : mergeStopped ? 'Account merge blocked before submission' + (pendingPost ? ' · OpsHub note pending' : '')
      : cleanupAfterMerge ? 'Contact cleanup blocked · OpsHub note pending'
      : upstreamBlocked && !posted ? 'Action required · ' + upstreamBlocked + ' blocked'
      : awaitingCall ? 'Post-call note pending'
      : escalationPending ? 'Escalation and OpsHub note pending'
      : waitingOn ? 'OpsHub note pending · ' + waitingOn
      : pendingPost
      ? reportedNotPosted ? 'OpsHub note not posted (reported)' : 'OpsHub note posting not confirmed'
      : posted ? 'Action required · Earlier note posted' : 'Action required';
    const assignmentReview = !question && reportedNotPosted && data.route === 'xa-notes' && data.notes_chat
      && !posted && !authExpired && !postUncertain && !upstreamBlocked && !data.recovery_required
      && !data.source_refresh_required && !data.external_action_unconfirmed && !data.post_status
      && !data.post_recovery_required && !data.continuation_blocked && !data.blockers?.length
      && outside.split(/\n|(?<=[.!?])[ \t]+/).find(assignmentStatus)?.trim();
    const postInstead = question && data.route === 'xa-notes' && data.notes_chat && pendingPost
      && !postUncertain && !data.display_reply_choices && !data.workflow && postInsteadOffer(question, outside);
    return {headline, question, pendingPost, reportedNotPosted, waitingOn, blockedOn:upstreamBlocked,
      ...(postInstead ? {postInstead} : {}),
      ...(assignmentReview ? {assignmentReview} : {}),
      ...(credentialHold || escalationPending ? {escalationReview:true, credentialHold:Boolean(credentialHold)} : {}),
      ...(mergeStopped ? {mergeStopped:true} : {}),
      ...(mergeStopped && qualificationPause ? {qualificationPause:true} : {}),
      ...(cleanupAfterMerge ? {cleanupAfterMerge:true} : {}),
      ...(mergeStopped && duplicateSearchStop ? {duplicateSearchStop:true} : {}),
      ...(noteEdit ? {editApplied:noteEdit.changed, editNotice:noteEdit.changed
        ? 'The note was revised without answering the question below.' : data.message} : {}),
      contactReview:contactReviewKind(data,question),
      ...(data.profile_review !== undefined ? {profileRecords:profileRecords(data)} : {}),
      detail:checkDraft ? outside.replace(state.question || inputQuestion(outside), data.draft_lookup === 'unavailable'
        ? 'The channel lookup was unavailable. Slack delivery is not verified.'
        : data.draft_lookup === 'searched' ? 'The last check searched Slack but did not verify a matching message.'
        : 'The last check did not verify the sent Slack message.')
        : slackCheck ? 'The OpsHub note is posted. Verify saved Slack receipts to reconcile delivery; do not send or post again.'
        : outside || data.message || state.message || 'Review the outcome before continuing. Do not repeat completed actions.'};
  }
  function foldTicketWorkflows(rows) {
    // Presentation only: retain every workflow's own run/session/receipts.
    const hidden = new Set();
    for (const ticket of rows.filter(row=>row.ticketId)) {
      const children = rows.filter(row=>!row.ticketId && row.category === 'escalations'
        && row.relatedWorkflows.filter(item=>item.category === 'zendesk').length === 1
        && row.relatedWorkflows.some(item=>item.key === ticket.key));
      if (!children.length) continue;
      ticket.subworkflows = children;
      ticket.starredKeys = [...ticket.starredKeys, ...children.flatMap(row=>row.starredKeys)];
      ticket.starred = ticket.starredKeys.length > 0;
      ticket.threadRuns = [...ticket.runs,...children.flatMap(row=>row.runs)]
        .sort((a,b)=>(a.createdAt || 0)-(b.createdAt || 0));
      ticket.latestThreadRun = [...ticket.threadRuns].sort((a,b)=>(b.updatedAt || b.createdAt || 0)-(a.updatedAt || a.createdAt || 0))[0];
      ticket.childAttention = children.map(row=>attentionReason(row) || (needsAttention(row) ? 'Related workflow needs attention.' : '')).find(Boolean) || '';
      ticket.childWorking = children.some(row=>row.state === 'running');
      ticket.childQuestion = children.some(awaitingAnswer);
      ticket.unread ||= children.some(row=>row.unread);
      if (ticket.childWorking) ticket.state = 'running';
      const activities = new Map(ticket.workflows.map(item=>[item.category,item]));
      for (const child of [...children].sort((a,b)=>a.updated-b.updated)) {
        for (const item of child.workflows) if (!item.mention || !activities.has(item.category)) activities.set(item.category,item);
        hidden.add(child.key);
      }
      ticket.workflows = [...activities.values()];
    }
    return rows.filter(row=>!hidden.has(row.key));
  }
  function status(row) {
    const data = row.run?.data || {};
    if (handled(row)) return 'Handled by you';
    if (row.state !== 'running' && row.state !== 'cancelled'
        && settledEscalationSourceSave({route:row.run?.route,...data})) return 'Slack sent · Note posted';
    if (data.source_refresh_required) {
      if (data.draft_edit && !data.draft_edit_draft && (row.ticketId || row.category === 'zendesk'))
        return 'Edit not saved · Instructions changed';
      const receipts = data.action_receipts_preserved && escalationReceipts(data.workflow, data);
      return receipts?.posted ? (receipts.sent ? 'Slack sent · Note posted' : 'Note posted') + ' · Guidance needs attention'
        : receipts?.sent ? 'Slack sent · Guidance needs attention' : 'Request blocked · No new post';
    }
    if (row.category === 'zendesk' || row.ticketId) {
      const ticket = row.ticketStatus;
      const owner = ticketOwnership(row);
      const base = ticket?.label && owner ? `${ticket.label} · ${{yours:'Yours',elsewhere:'Assigned elsewhere',unassigned:'Unassigned',unknown:'Ownership unknown'}[owner]}` : ticket?.label;
      const label = base ? ticket.stale ? `${base} · Last checked` : base
        : ticket?.unavailable ? 'Status unavailable' : 'Checking status…';
      const update=row.mergePending&&root.TicketMerge?.draftUpdateStatus?.(row.mergePending);
      if(update)return `${label} · ${update}`;
      return row.state === 'running' ? `${label} · Working` : row.mergePending
        ? `${label} · ${row.mergePending.follow_up?.private_only||row.mergePending.follow_up?.kind==='internal_note'?'Note':'Reply'} pending` : label;
    }
    if (row.state === 'running') return 'Working';
    if (row.state === 'cancelled') return 'Stopped';
    const correction = noteCorrectionPresentation(data);
    if (correction && !correction.confirmed) return correction.headline;
    const pending = pendingOutcome({route:row.run?.route || (row.category === 'notes' ? 'xa-notes' : row.category === 'escalations' ? 'xa-quick-slack' : ''), ...data});
    if (draftLinkPending(data)) return 'Check Slack · Note pending';
    if (pending?.mergeStopped && pending.pendingPost && !pending.question) return 'Account merge blocked · Note pending';
    if (pending?.blockedOn) return pending.blockedOn + ' blocked'
      + (pending.question ? ' · Reply needed' : ' · Review blocker');
    if (pending?.waitingOn) return pending.waitingOn + ' · Reply needed';
    if (pending?.escalationReview) return 'Escalation pending' + (pending.question ? ' · Reply needed' : '');
    if (pending?.pendingPost) return (pending.reportedNotPosted ? 'Not posted (reported)' : 'Posting unconfirmed')
      + (pending.question ? ' · Reply needed' : ' · Review blocker');
    if (pending?.question) return 'Reply needed';
    if (pending) return 'Needs attention';
    if (row.state === 'error') return 'Needs attention';
    if (row.run?.data?.needs_clean_session) return 'Action needs review';
    if (row.run?.data?.status === 'needs_input' || row.run?.data?.needs_input) return 'Needs input';
    if (data.workflow?.draft_id && ['drafted','integration_blocked','approval_blocked'].includes(data.workflow.stage)) return 'Slack draft saved · Note pending';
    if (data.status === 'partial') return 'Needs attention';
    if (data.correction_save?.status === 'blocked') return 'Correction save blocked';
    if (row.category === 'escalations' && data.workflow?.stage === 'complete') {
      const receipts = escalationReceipts(data.workflow, data);
      if (receipts.posted && receipts.sent) return 'Slack sent · Note posted';
    }
    // This labels the independently evidenced note, not completion of Alfred,
    // identity validation, an account merge or any other retained action.
    if (taskNotePost(data)) return 'Note posted';
    if (['posted','already_posted'].includes(data.post_status)) return data.note_action === 'updated' ? 'Edit saved in OpsHub' : 'Posted';
    if (data.response_kind === 'maintenance' && data.draft_edit_draft && data.workflow) {
      return data.workflow.posted_note ? 'Corrected draft · Earlier note posted' : 'Corrected draft · Not posted';
    }
    if (row.category === 'notes' && escalationReceipts(data.workflow, data).posted) return 'Note posted';
    if (['complete','slack_sent','prepared'].includes(data.workflow?.stage)) {
      const receipts = escalationReceipts(data.workflow);
      if (receipts.posted) return receipts.sent ? 'Slack sent · Note posted' : 'Note posted';
    }
    if (['merges','verifications'].includes(row.category)) return row.workflows?.find(item => item.category === row.category)?.status || 'Outcome not confirmed';
    if (data.workflow?.stage === 'completed' || row.category === 'other') return 'Completed';
    if (data.response_kind === 'maintenance') return data.source_save_draft && data.reply_check_draft
      ? data.correction_save?.status === 'already_covered' ? 'Existing rule applied · Draft ready' : 'Saved locally · Draft ready'
      : data.correction_save?.status === 'saved' ? 'Saved locally' : 'Reviewed';
    return 'Draft ready';
  }
  // The display day runs from 4 a.m. to 3:59 a.m. local. An advocate's session
  // routinely runs past midnight, and work finished at 9 p.m. still belongs to
  // the day the advocate is working rather than to the calendar date that
  // happened to start while they were still going.
  function workDayStart(value) {
    const at = value instanceof Date ? value.getTime()
      : typeof value === 'string' ? Date.parse(value) : Number(value);
    const start = new Date(at);
    start.setHours(4, 0, 0, 0);
    if (at < start.getTime()) start.setDate(start.getDate() - 1);
    return start;
  }
  function dateGroup(timestamp, now = Date.now()) {
    const today = workDayStart(now), day = workDayStart(timestamp);
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (day.getTime() === today.getTime()) return 'Today';
    if (day.getTime() === yesterday.getTime()) return 'Yesterday';
    return 'Earlier';
  }
  function stripNegatedTicketMergeComparisons(context) {
    return String(context || '').replace(/\b(?:no|not|without)\s+(?:(?:a|an|the|any|active|current|ongoing|continuing|verified|actual|same)\s+)*(?:split\s+conversation|conversation\s+split\s+across\s+tickets|merge\s+candidate)\b/gi, '');
  }
  function ticketMergeRecommendation(context) {
    // Remove negated comparisons before splitting sentences/lines. Otherwise
    // "not an active split conversation" (including wrapped text) becomes a
    // positive keyword hit. Keep other affirmative recommendations eligible;
    // "No merge was performed" is an action disclaimer, not a rejection.
    const statements = stripNegatedTicketMergeComparisons(String(context || '').replace(/^>.*$/gm, '')).split(/\n|(?<=[.!?])\s+/);
    const candidate = /\b(?:(?:possible|potential|proposed|recommended|suggested)\s+(?:ticket\s+)?merge|merge\s+(?:candidate|recommendation|proposal)|recommend(?:ed)?\s+(?:merging|(?:a\s+)?merge)|merge\s+(?:ticket\s+)?#\d+\s+(?:into|→|to)\s*(?:ticket\s+)?#\d+|(?:split conversation|conversation split across tickets))\b/i;
    const negative = /\b(?:no|not a|without a|ruled out|do not recommend|not recommending)\s+(?:(?:possible|potential|proposed|recommended|suggested)\s+)?(?:ticket\s+)?merg(?:e|ing)\b|\b(?:no|not a)\s+(?:split conversation|merge candidate)\b|\b(?:not recommended|not a match|not related|unrelated|keep (?:them|tickets|these tickets) separate)\b/i;
    if (!statements.some(part => candidate.test(part) && !negative.test(part))) return '';
    const section = context.match(/^(?:#{1,6}\s*)?(?:\*\*)?Possible ticket merge(?:\*\*)?\s*:?[^\S\n]*\n([\s\S]*?)(?=^#{1,6}\s|$(?![\s\S]))/im);
    return (section ? section[1] : context).trim();
  }
  function ticketHistoryLinks(value, number) {
    // Internal-note/appendix references are read-only lookup hints, independent
    // of merge eligibility. Never take history links from the customer draft.
    const body=String(value || '');
    const fences=[...body.matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    const appendix=body.replace(/^```[^\r\n]*\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/gm,'');
    const context=((fences.length===2?fences[1][1]:'')+'\n'+appendix).replace(/^>.*$/gm,'');
    const ids=[...context.matchAll(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/([1-9][0-9]{4,14})(?=$|[\s);\]]|[.,](?=\s|$))/g)]
      .map(match=>match[1]);
    if (ticketMergeRecommendation(appendix)) {
      for (const pair of appendix.matchAll(/#([1-9][0-9]{4,14})\s*(?:→|\binto\b|\bto\b)\s*#?([1-9][0-9]{4,14})\b/g)) ids.push(pair[1],pair[2]);
    }
    return [...new Set(ids.filter(id=>id!==String(number)))].slice(0,3);
  }
  const mergeRejected = /\b(?:keep (?:them|tickets|these tickets) separate|unrelated (?:issue|concern|ticket)|(?:no|not a) (?:ticket )?merge (?:needed|required|recommended)|merge (?:unavailable|blocked)|do not (?:merge|recommend merg)|already merged|not (?:a |the )?duplicate (?:request|ticket|conversation))\b/i;
  function ticketMergeReview(value, number) {
    // Display-only discovery from the generated internal note/appendix. A link
    // is not proof of identity, eligibility, direction or action authorization.
    const body = String(value || '');
    const fences = [...body.matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    const context = body.replace(/^```[^\r\n]*\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/gm, '').replace(/^>.*$/gm, '');
    const recommendation = ticketMergeRecommendation(context);
    if (recommendation) return {kind:'suggested',recommendation};
    const pendingSection=context.match(/^(?:#{1,6}\s*)?(?:\*\*)?Related ticket review needed(?:\*\*)?\s*:?([^]*?)(?=^#{1,6}\s|$(?![^]))/im)?.[1];
    if ((fences.length !== 2 && pendingSection === undefined) || !/^\d{4,16}$/.test(String(number || ''))) return null;
    const operator = ((fences.length===2 ? fences[1][1] : '') + '\n\n' + context).replace(/^>.*$/gm, '');
    const unresolved = /\b(?:unanswered|unresolved|not (?:yet )?(?:answered|resolved|addressed)|still (?:open|pending|waiting)|remains? (?:open|pending)|awaiting (?:a )?(?:reply|response)|needs? (?:a )?(?:reply|response|follow[- ]?up))\b/i;
    // Answer coverage and ticket consolidation are independent. Old no-reply
    // drafts may cite the answered duplicate without any merge appendix.
    // Surface only a neutral review; this does not verify a match or direction.
    const answered = /\b(?:(?:already|previously)\s+(?:(?:fully|directly)\s+)?(?:answered|resolved|addressed|handled|covered|covers)|(?:this |the )?same (?:question|ask|concern|issue|request)\s+(?:(?:was|is|has been)\s+)?(?:already\s+)?(?:answered|resolved|addressed|handled|covered)|duplicate (?:request|ticket|conversation))\b/i;
    const noOutstanding = /\b(?:no (?:remaining )?(?:unanswered|unresolved)|nothing remains (?:unanswered|unresolved))\b/i;
    const ticketLinks = paragraph => [...paragraph.matchAll(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/(\d{4,16})(?=$|[\s);\]]|[.,](?=\s|$))/g)];
    const excluded = new Set();
    for (const paragraph of context.split(/\n\s*\n/)) {
      const negated = stripNegatedTicketMergeComparisons(paragraph)!==paragraph;
      if (!mergeRejected.test(paragraph) && !negated) continue;
      const matches = ticketLinks(paragraph);
      // A justified appendix decision applies to the note's candidate too.
      // Negated historical comparisons without IDs cannot reject other pairs.
      if (!matches.length && /\b(?:keep (?:them|tickets|these tickets) separate|(?:no|not a) (?:ticket )?merge (?:needed|required|recommended)|merge (?:unavailable|blocked))\b/i.test(paragraph)) return null;
      for (const match of matches) excluded.add(match[1]);
    }
    const links = new Map();
    for (const paragraph of [...operator.split(/\n\s*\n/),...(pendingSection===undefined?[]:[pendingSection])]) {
      if ((!answered.test(paragraph) && (!unresolved.test(paragraph) || noOutstanding.test(paragraph)) && paragraph!==pendingSection) || mergeRejected.test(paragraph)
        || stripNegatedTicketMergeComparisons(paragraph)!==paragraph) continue;
      for (const match of ticketLinks(paragraph)) {
        if (match[1] !== String(number) && !excluded.has(match[1])) links.set(match[1], match[0]);
      }
    }
    return links.size ? {kind:'related',tickets:[...links].map(([id,url])=>({id,url}))} : null;
  }
  function ticketMergeBlocker(value, number) {
    // Display a saved operator explanation, not an eligibility determination
    // or fresh status claim. Never use the customer reply or rewrite history.
    if (!/^\d{4,16}$/.test(String(number || ''))) return null;
    const body=String(value || '');
    const fences=[...body.matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    const context=body.replace(/^```[^\r\n]*\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/gm,'').replace(/^>.*$/gm,'');
    const paragraphs=context.split(/\n\s*\n/).map(part=>part.trim());
    const labeled=/^(?:#{1,6}\s*)?(?:\*\*)?Merge (?:unavailable|blocked)(?:\*\*)?\s*:/i;
    const explicit=paragraphs.find(part=>labeled.test(part));
    const legacy=paragraphs.find(part=>/\bno (?:ticket )?merge (?:needed|possible)\b/i.test(part)
      && /\b(?:is|was|already|has been)\s+(?:already\s+)?closed\b/i.test(part.replace(/\b(?:not|never)\s+(?:already\s+)?closed\b/gi,''))
      && !/\b(?:historical|unrelated|different support episode|already merged)\b/i.test(part));
    if (!explicit && (!legacy || fences.length!==2)) return null;
    const explanation=(explicit ? explicit.replace(labeled,'') : legacy).trim();
    if (!explanation) return null;
    const links=part=>[...new Map([...part.matchAll(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/(\d{4,16})(?=$|[\s);\]]|[.,](?=\s|$))/g)]
      .filter(match=>match[1]!==String(number)).map(match=>[match[1],{id:match[1],url:match[0]}])).values()];
    const exact=links(explanation),note=fences.length===2 ? links(fences[1][1].replace(/^>.*$/gm,'')) : [];
    // An unqualified reason cannot choose between several note-only links.
    return {kind:'blocked',explanation,tickets:exact.length ? exact : note.length===1 ? note : []};
  }
  // Wording corrections can drop the operator appendix. Follow only the
  // persisted parent chain for this message, never a ticket-wide text search.
  function ticketMergeForDraft(value, number, turns = []) {
    const direct = ticketMergeReview(value, number);
    if (direct || !turns.length) return direct;
    let index = turns.findLastIndex(turn=>ticketDraftBoxes(turn));
    if (index < 0 || turns[index].text !== value) return null;
    const incoming = turns[index].incoming_id;
    if (!Number.isSafeInteger(incoming) || incoming <= 0) return null;
    const references = new Set();
    while (index > 0) {
      const turn = turns[index], update = turn.draft_update;
      if (!(turn.draft_edit_draft || (turn.correction_save?.status && turn.correction_save.status !== 'not_applicable'))
          || update?.destination !== 'local-ticket-draft' || update.ticket_id !== number
          || !turn.request_id || !update.base_request_id || update.request_id !== turn.request_id || !update.draft_version
          || turn.message_link_unverified || turn.ticket_action || ticketMergeBlocker(turn.text, number)) return null;
      const operator = turn.text.replace(/^```\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/m,'').replace(/^>.*$/gm,'');
      if (mergeRejected.test(operator) || stripNegatedTicketMergeComparisons(operator) !== operator
          || /\b(?:merge not recommended|merged into|different support episode|historical (?:reference|context))\b/i.test(operator)) return null;
      for (const id of ticketHistoryLinks(turn.text, number)) references.add(id);
      do { index--; } while (index >= 0 && turns[index].role === 'user');
      const base = turns[index];
      if (base?.request_id !== update.base_request_id || !ticketDraftBoxes(base)
          || base.incoming_id !== incoming || base.message_link_unverified || base.ticket_action) return null;
      const prior = ticketMergeReview(base.text, number);
      if (prior) {
        const ids = prior.kind === 'related' ? prior.tickets.map(ticket=>ticket.id)
          : ticketHistoryLinks(base.text, number);
        return [...references].every(id=>ids.includes(id)) ? prior : null;
      }
    }
    return null;
  }
  function ticketMergeForRow(row) {
    if (!row.ticketId || handled(row) || ticketResolved(row)) return null;
    const draft = [...(row.ticketTurns || [])].reverse().find(turn=>ticketDraftBoxes(turn));
    const run = [...(row.runs || [])].filter(run=>run.state === 'finished'
      && !['review','maintenance'].includes(run.data?.response_kind))
      .sort((a,b)=>(b.updatedAt || b.createdAt || 0)-(a.updatedAt || a.createdAt || 0))[0];
    const value = draft && (!run || Number(draft.at || 0)*1000 >= Number(run.updatedAt || run.createdAt || 0))
      ? draft.text : run?.data?.result || draft?.text;
    const review=ticketMergeForDraft(value,row.ticketId,row.ticketTurns);
    return review && !root.TicketMerge?.reviewCompleted?.(row.ticketId,review) ? review : null;
  }
  function ticketResolved(row) {
    const ticket = row.ticketStatus;
    return Boolean((row.category === 'zendesk' || row.ticketId) && ticket && !ticket.stale
      && !ticket.unavailable && /^(solved|closed)$/i.test(ticket.status || ticket.label || ''));
  }
  function ticketOpen(row) {
    const ticket = row.ticketStatus;
    return Boolean((row.category === 'zendesk' || row.ticketId) && ticket && !ticket.stale
      && !ticket.unavailable && /^(new|open)$/i.test(ticket.status || ''));
  }
  function group(row, now = Date.now()) {
    // Work waiting on a person leads as one aged queue, longest wait first; the
    // rest is the advocate's dated work log, newest first. Solved work is dated
    // work, not a separate archive, so a ticket just finished keeps its own date
    // heading at its solve time instead of sinking below every other row.
    return row.pinned ? 'Pinned' : waitingOnPerson(row) ? 'Waiting on you'
      : dateGroup(activityTime(row), now);
  }
  function handedOff(row) {
    // Display only. A retained handoff can keep a row out of our queue during
    // a failed refresh, but never establishes live ownership or completion.
    const ticket = row.ticketStatus;
    return Boolean(row.ticketId && ticket?.ownership !== 'yours'
      && (ticket?.ownership === 'elsewhere' || ticket?.handedOff));
  }
  function needsResponse(row) {
    const reply = row.replyActivity;
    return Boolean(row.ticketId && reply?.available === true && reply.reply_received === true
      && Number.isSafeInteger(reply.incoming_id) && reply.incoming_id > 0
      && row.handledReplyId !== reply.incoming_id && !ticketResolved(row) && !handedOff(row));
  }
  function routeFor(row) {
    return row.run?.route || (row.category === 'notes' ? 'xa-notes'
      : row.category === 'escalations' ? 'xa-quick-slack' : '');
  }
  function awaitingAgent(row) {
    // A verified New/Open ticket is waiting on an agent rather than on the
    // customer, however old it is. Only a live read counts: the saved inbox
    // summary goes stale, and stale 'open' summaries are what used to hold
    // completed work down below them.
    return ticketOpen(row) && !handedOff(row);
  }
  function awaitingAnswer(row) {
    if (row.childQuestion) return true;
    // A call note, escalation or other conversation is waiting on the advocate
    // when this app asked a question that has not been answered yet.
    if (row.ticketId || handled(row) || ticketResolved(row)) return false;
    const data = actionHandoff(row.run?.data || {});
    if (pendingOutcome({route:routeFor(row), ...data})?.question) return true;
    return Boolean(data.needs_input || data.status === 'needs_input');
  }
  function waitingOnPerson(row) {
    return Boolean(needsResponse(row) || awaitingAgent(row) || awaitingAnswer(row));
  }
  function waitTime(row) {
    // How long this has been waiting. A verified customer message carries its
    // own timestamp; everything else ages from its last own activity.
    return (needsResponse(row) ? replyTime(row) : 0) || activityTime(row);
  }
  function waitRank(row) {
    // A customer waiting on a reply outranks work that is only aging, so a fresh
    // reply is never buried under it; both lead completed work.
    if (needsResponse(row)) return 2;
    return waitingOnPerson(row) ? 1 : 0;
  }
  function replyTime(row) {
    const value = row.replyActivity?.incoming_at;
    const stamp = typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
    return Number.isFinite(stamp) ? stamp : 0;
  }
  function replyDraftReady(row) {
    const id = row.replyActivity?.incoming_id;
    // The editor opens the latest pair. An older match cannot make a
    // superseding, unlinked revision ready for this message.
    return Boolean(id && row.ticketTurns?.findLast(turn=>ticketDraftBoxes(turn))?.incoming_id === id);
  }
  function timestamp(value) {
    const stamp = typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
    return Number.isFinite(stamp) ? stamp : 0;
  }
  function activityTime(row) {
    if (!row.ticketId) return Number(row.updated) || 0;
    if (handedOff(row)) {
      // Later replies and assignment changes belong to the other agent.
      // Older records may have only the saved conversation or inbox time.
      return row.ticketStatus.lastSolvedAt || Number(row.ticketOpenedAt)
        || timestamp(row.inboxSummary?.updated_at) || Number(row.updated)
        || timestamp(row.ticketStatus.updatedAt) || 0;
    }
    // This list is the advocate's own work log: the ticket's own Zendesk
    // activity — a message that just came in, the advocate's reply or the solve
    // itself — is the newest thing to work, however old the customer's message
    // is. A live status read leads, and a Zendesk timestamp already read for
    // this ticket is kept when the hint goes stale or a later read is
    // unavailable, so a ticket solved today keeps its solve time instead of
    // reverting to the customer's older message time between reads. A local
    // draft completion and an unverified identity never manufacture recency, an
    // unusable timestamp cannot either, and a verified requester message time
    // stays a floor under its own conversation. Records without any Zendesk
    // timestamp still use their earliest retained start.
    const starts = [Number(row.ticketOpenedAt), timestamp(row.inboxSummary?.updated_at),
      ...(row.runs || []).map(run=>Number(run.createdAt || run.updatedAt)),
      ...(row.ticketTurns || []).map(turn=>Number(turn.at) * 1000)]
      .filter(value=>Number.isFinite(value) && value > 0);
    // The recorded value came from Zendesk itself, so retaining it can only
    // understate a row's age, never inflate it above what Zendesk reported.
    const recorded = timestamp(row.ticketStatus?.updatedAt);
    const arrived = Math.max(recorded, timestamp(row.inboxSummary?.updated_at))
      || timestamp(row.inboxSummary?.created_at)
      || (starts.length ? Math.min(...starts) : Number(row.updated) || 0);
    return Math.max(arrived, replyTime(row));
  }
  function newestFirst(a, b) {
    return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      || waitRank(b) - waitRank(a)
      || (waitingOnPerson(a) && waitingOnPerson(b) ? waitTime(a) - waitTime(b) : 0)
      || activityTime(b) - activityTime(a) || a.key.localeCompare(b.key);
  }
  // Explicit pins lead, then the queue of everything waiting on a person:
  // verified unanswered customer messages first (longest wait first, so a
  // customer who has been waiting longest leads without a fresh reply being
  // buried), then active tickets not handed off to another agent and
  // questions this app asked, also longest wait first. Everything else follows
  // by its own activity time, including solved tickets, which sort at their
  // solve time instead of being pushed below active work. A resolved pill still
  // marks finished work.
  function createSidebarLayout() {
    return rows => rows.map(row => ({...row, sidebarGroup:group(row)})).sort(newestFirst);
  }
  function ticketTone(row) {
    const ticket = row.ticketStatus;
    if (!ticket || ticket.stale || ticket.unavailable) return 'unknown';
    if (ticketResolved(row)) return 'resolved';
    const status = String(ticket.status || ticket.label || '').toLowerCase();
    return ['open','new'].includes(status) ? {yours:'open',elsewhere:'elsewhere',unassigned:'unassigned',unknown:'unknown'}[ticketOwnership(row)] || 'unknown' : 'waiting';
  }
  function ticketOwnership(row) {
    const ticket = row.ticketStatus;
    if (!ticket || !['open','new'].includes(ticket.status)) return '';
    return ['yours','elsewhere','unassigned'].includes(ticket.ownership) ? ticket.ownership : 'unknown';
  }
  function ticketTooltip(row) {
    const ticket = row.ticketStatus;
    if (!ticket || ticket.stale || ticket.unavailable) return 'The current ticket status and ownership could not be confirmed. Check Zendesk.';
    const owner = ticketOwnership(row);
    return {yours:'Assigned to you in Zendesk.',
      elsewhere:ticket.assigneeName ? `Assigned to ${ticket.assigneeName} in Zendesk, not you.` : 'Assigned to another agent in Zendesk, not you.',
      unassigned:'No individual agent is assigned in Zendesk.',
      unknown:'Ticket status is confirmed; ownership could not be verified. Check Zendesk.'}[owner]
      || 'Ticket status in Zendesk. Ready and Needs attention describe your work in this app.';
  }
  function attentionReason(row) {
    if (row.mergePending?.needs_draft_pair) return 'Merge verified. See the merge notice on the continuing ticket for the draft update status.';
    if (row.mergePending) return row.mergePending.follow_up?.message || 'Merge verified. The reply or internal note is still pending.';
    if (row.childAttention) return 'Related workflow: ' + row.childAttention;
    const data = row.run?.data || {};
    if (handled(row)) return '';
    // Live terminal status finishes the ticket's attention lifecycle, not the
    // individual request's receipts. Keep errors/unsaved guidance in its history.
    if (ticketResolved(row)) return '';
    if (ticketMergeForRow(row)) return 'Related tickets need merge review. Nothing has been merged.';
    if (row.currentDraft) {
      if (row.pendingDraftSourceSave) return 'Your requested future-use guidance save is still unresolved.';
      return '';
    }
    if (row.state !== 'running' && row.state !== 'cancelled'
        && settledEscalationSourceSave({route:row.run?.route,...data})) return '';
    const pending = pendingOutcome({route:row.run?.route || (row.category === 'notes' ? 'xa-notes' : row.category === 'escalations' ? 'xa-quick-slack' : ''), ...data});
    if (pending) return pending.headline + ': ' + text(pending.question || pending.detail);
    const correction = noteCorrectionPresentation(data);
    if (correction?.attention) return correction.headline + ': ' + correction.detail;
    if (row.state === 'error' || ['error','contract_error','timeout','configuration_error'].includes(data.status)) return 'The last request could not finish. Review it before trying again.';
    if (data.correction_save?.status === 'blocked') return 'Your requested guidance change has not been saved.';
    if (data.status === 'partial') return 'Only part of the request finished. Check what still needs to be done.';
    if (['integration_blocked','approval_blocked'].includes(data.workflow?.stage)) return 'This action is waiting for a connection or approval.';
    if (data.needs_clean_session) return 'Your saved work is available. Review it before continuing this older conversation.';
    if (data.needs_input || data.status === 'needs_input') return 'A question is waiting for your reply.';
    return '';
  }
  function activity(row) {
    if (row.mergePending) return row.state === 'running' ? 'working' : 'attention';
    if (row.childWorking) return 'working';
    if (row.childAttention) return 'attention';
    if (row.state === 'running' || row.runs?.some(run => run.state === 'running')) return 'working';
    if (handled(row)) return '';
    if (ticketResolved(row)) return '';
    if (attentionReason(row)) return 'attention';
    return row.unread && row.state === 'finished' ? 'ready' : '';
  }
  function foldMergedTickets(rows, receipts) {
    // Verified action receipts are the only links. Never combine by subject,
    // requester, draft text or Closed status; retain all original sessions.
    const edges=new Map(),conflicts=new Set(),hidden=new Set();
    for(const receipt of receipts){
      const s=receipt.selection,r=receipt.result;
      if(receipt.state!=='completed'||!s||r?.private_reciprocal_notes_verified!==true||r.source_status!=='closed'
          ||String(r.source_ticket_id)!==s.source_ticket_id||String(r.target_ticket_id)!==s.target_ticket_id)continue;
      if(edges.has(s.source_ticket_id)&&edges.get(s.source_ticket_id).selection.target_ticket_id!==s.target_ticket_id)conflicts.add(s.source_ticket_id);
      edges.set(s.source_ticket_id,receipt);
    }
    function destination(id){
      const seen=new Set();
      while(edges.has(id)){
        if(seen.has(id)||conflicts.has(id))return null;
        seen.add(id);id=edges.get(id).selection.target_ticket_id;
      }
      return id;
    }
    for(const source of rows.filter(row=>row.ticketId&&edges.has(row.ticketId))){
      const id=destination(source.ticketId),target=rows.find(row=>row.ticketId===id);
      if(!target||target===source)continue;
      target.mergedTicketIds=[...new Set([...(target.mergedTicketIds||[target.ticketId]),source.ticketId])];
      target.threadRuns=[...(target.threadRuns||target.runs),...(source.threadRuns||source.runs)]
        .filter((run,index,all)=>all.findIndex(item=>item.id===run.id)===index);
      target.runs=[...target.runs,...source.runs];
      target.parts.push(...source.parts.map(part=>({...part,...(part.ticketTurn==null?{}:{ticketTurn:`merged-${source.ticketId}-${part.ticketTurn}`})})));
      target.searchText+=' '+source.searchText;
      target.starredKeys=[...new Set([...target.starredKeys,...source.starredKeys])];
      target.starred=target.starredKeys.length>0;target.pinned ||= source.pinned;target.unread ||= source.unread;
      target.subworkflows=[...(target.subworkflows||[]),...(source.subworkflows||[])];
      const workflows=new Map(target.workflows.map(item=>[item.category,item]));
      for(const item of source.workflows)if(!workflows.has(item.category))workflows.set(item.category,item);
      target.workflows=[...workflows.values()];target.childQuestion ||= source.childQuestion;
      target.childAttention ||= source.childAttention;target.childWorking ||= source.childWorking;
      if(source.state==='running')target.state='running';
      hidden.add(source.key);
    }
    for(const row of rows.filter(row=>!hidden.has(row.key))){
      const ids=row.mergedTicketIds||[row.ticketId];
      const relevant=[...edges.values()].filter(receipt=>ids.includes(receipt.selection.source_ticket_id)||ids.includes(receipt.selection.target_ticket_id));
      const pending=relevant.filter(receipt=>receipt.follow_up&&!['done','done_no_response','cancelled'].includes(receipt.follow_up.state));
      row.mergePending=pending.at(-1);row.mergeReceipts=relevant;
      row.status=status(row);
    }
    return rows.filter(row=>!hidden.has(row.key));
  }
  function build(runs, tickets = [], preferences = {}, ticketHistory = [], ticketStatuses = {}, ticketActivity = {}, ticketMerges = []) {
    const groups = new Map();
    // Saved conversations do not depend on inbox membership or a list response
    // that may predate an explicitly opened ticket.
    const retainedTickets = new Map(ticketHistory.map(ticket => [ticket.ticket_id, ticket]));
    for (const ticket of tickets) retainedTickets.set(ticket.ticket_id, ticket);
    for (const ticket of retainedTickets.values()) groups.set(`ticket:${ticket.ticket_id}`, {
      key:`ticket:${ticket.ticket_id}`, ticketId:ticket.ticket_id, category:'zendesk',
      ticketOpenedAt:(ticket.updated || 0) * 1000,
      updated:(ticket.updated || 0) * 1000, state:ticket.running ? 'running' : ticket.interrupted ? 'error' : 'finished',
      runs:[], ticketTurns:[], unread:false, inboxSummary:ticket.inbox_summary,
      ticketNoteVerification:root.TicketNoteStatus?.observation(ticket)});
    for (const run of runs) {
      const id = displayKey(run, preferences), prior = groups.get(id) || {key:id, runs:[], ticketTurns:[], unread:false, updated:0};
      prior.runs.push(run);
      const updated = Math.max(Number(run.updatedAt || run.createdAt || 0),Number(run.notesRecoveryUpdatedAt || 0));
      if (!prior.run || updated >= Math.max(Number(prior.run.updatedAt || prior.run.createdAt || 0),Number(prior.run.notesRecoveryUpdatedAt || 0))) {
        Object.assign(prior, {run, ticketId:run.ticketId, category:category(run.route, run.ticketId), state:run.state});
      }
      prior.updated = Math.max(updated, prior.updated);
      prior.unread ||= run.state !== 'running' && run.seenAt == null;
      groups.set(id, prior);
    }
    for (const ticket of ticketHistory) {
      const row = groups.get(`ticket:${ticket.ticket_id}`);
      if (row) {
        row.updated = Math.max(row.updated, (Number(ticket.updated) || 0) * 1000);
        if (!timestamp(row.inboxSummary?.created_at) && timestamp(ticket.inbox_summary?.created_at)) {
          row.inboxSummary = {...row.inboxSummary,created_at:ticket.inbox_summary.created_at};
        }
        row.ticketTurns = ticket.turns || [];
        const observed = root.TicketNoteStatus?.observation(ticket);
        if (observed && (!row.ticketNoteVerification || observed.checked_at >= row.ticketNoteVerification.checked_at))
          row.ticketNoteVerification = observed;
        if (row.run && ticketDraftSupersedes(ticket,row.run)) {
          row.currentDraft = ticketDraftOutcome(ticket);
          row.pendingDraftSourceSave = pendingTicketCorrection(ticket.ticket_id,row.runs);
          if (row.state !== 'running') row.state = 'finished';
        }
      }
    }
    const workingTickets = new Set(tickets.filter(ticket => ticket.running).map(ticket => ticket.ticket_id));
    for (const row of groups.values()) {
      // A newer finished turn must not hide another turn or server-side job still working.
      if (row.runs.some(run => run.state === 'running') || workingTickets.has(row.ticketId)) row.state = 'running';
      const preference = preferences[row.key] || {};
      if (row.run) row.category = conversationCategory(row.run, row.runs);
      const input = row.runs.find(run => run.query && !/^(?:post it|check for new replies|correct)/i.test(run.query))?.query || row.run?.query;
      row.title = preference.title || (row.ticketId ? `Ticket #${row.ticketId}` : excerpt(input, '', 65) || labels[row.category]);
      row.pinned = Boolean(preference.pinned);
      row.starred = preference.starred === true;
      row.starredKeys = row.starred ? [row.key] : [];
      row.handled = preference.handled;
      row.handledReplyId = preference.handledReplyId;
      row.replyActivity = ticketActivity[row.ticketId];
      row.parts = row.runs.flatMap(run => [{value:run.query, runId:run.id}, {value:run.data?.result || run.data?.message, runId:run.id}]
        .map(part => ({...part,workflowMention:!['review','maintenance'].includes(run.data?.response_kind)})))
        .concat(row.ticketTurns.map((turn, index) => ({value:turn.text, ticketTurn:index,
          workflowMention:!turn.context_only && !turn.correction_save?.source_verified})))
        .filter(part => part.value);
      row.workflows = workflowActivities(row);
      row.preview = excerpt(row.run?.data?.result || row.run?.data?.message || input || row.parts[0]?.value, '', 100);
      if (row.category === 'verifications') row.preview = row.preview.replace(/\*\*/g,'');
      if (row.currentDraft) row.preview = excerpt(row.currentDraft.boxes[row.currentDraft.noReply ? 1 : 0], '',100);
      if (!row.preview && row.inboxSummary) row.preview = excerpt(`Not drafted · ${row.inboxSummary.subject || 'Inbox ticket'}`, '', 100);
      row.searchText = [row.title, row.ticketId, row.inboxSummary?.subject, labels[row.category], ...row.parts.map(part => part.value)].join(' ');
      row.ticketStatus = ticketStatuses[row.ticketId];
      row.status = status(row);
    }
    const rows = [...groups.values()];
    connectRelatedWorkflows(rows);
    return foldMergedTickets(foldTicketWorkflows(rows),ticketMerges).sort(newestFirst);
  }
  function needsAttention(row) {
    if (row.mergePending) return true;
    if (row.childAttention) return true;
    if (handled(row) || ticketResolved(row)) return false;
    if (attentionReason(row)) return true;
    if (activity(row) !== 'working') return false;
    // Keep a repairing conversation in the queue while its continuation runs.
    // Only the latest settled result matters; old repaired errors stay history.
    const previous = [...(row.runs || [])].filter(run => run.state !== 'running')
      .sort((a,b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0))[0];
    return Boolean(previous && attentionReason({...row, run:previous, state:previous.state, runs:[]}));
  }
  function filter(rows, scope = 'all', query = '') {
    function matchesConversation(row) {
      if (matches(row.searchText,query)) return true;
      const aliases = normalize(row.workflowSearchText).split(/\s+/);
      // Added aliases are whole words (or useful >=3-character prefixes), not
      // arbitrary substrings: "no" must not suddenly match inferred "notes".
      return normalize(query).split(/\s+/).filter(Boolean).every(word => matches(row.searchText,word)
        || aliases.includes(word) || word.length >= 3 && aliases.some(alias => alias.startsWith(word)));
    }
    return rows.filter(row => (scope === 'all' || (scope === 'starred' ? row.starred : scope === 'ticket-merges' ? Boolean(ticketMergeForRow(row)) : scope === 'attention' ? needsAttention(row)
      : row.category === scope || row.workflowCategories?.includes(scope))) && matchesConversation(row)).map(row => {
      let part = query && [...row.parts,...(row.relatedParts || [])].find(part => matches(part.value, query));
      if (!part && (query || workflowNames[scope] && scope !== row.category)) {
        const relevant = item => (['all','attention','starred'].includes(scope) || item.category === scope)
          && (!query || matches(workflowTerms[item.category],query));
        const own = row.workflows?.find(relevant);
        const linked = !own && row.relatedWorkflows?.find(item => item.activities.some(relevant));
        const item = own || linked?.activities.find(relevant);
        if (item) part = {runId:item.runId,relatedKey:linked?.key,value:`${item.label}: ${item.status}`};
      }
      return {...row, match:part || null, preview:part && query ? excerpt(part.value, query) : row.preview};
    });
  }
  function createStatusTracker({request, changed, now = Date.now, storage = null}) {
    const items = new Map();
    const checking = new Set();
    const storageKey = 'skill-router-ticket-status-display-v1';
    function solveTime(item) {
      const saved = item?.lastSolvedAt;
      if (Number.isFinite(saved) && saved > 0 && saved <= now()) return saved;
      return item?.status === 'solved' && !item.handedOff ? timestamp(item.updatedAt) : 0;
    }
    // Tab-scoped display hints only. Restored values are always stale and must
    // never establish completion, ownership or authorization until reread.
    try {
      const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
      if (saved?.version === 1 && Array.isArray(saved.items)) for (const [id, item] of saved.items.slice(0,1000)) {
        if (/^[1-9][0-9]{4,14}$/.test(id) && typeof item?.label === 'string' && item.label.length <= 100
            && item.label.trim() && ['new','open','pending','hold','solved','closed','deleted'].includes(item.status)
            && Number.isFinite(item.checkedAt) && item.checkedAt <= now() && now() - item.checkedAt < 86400000) {
          items.set(id, {label:item.label, status:item.status, ownership:['yours','elsewhere','unassigned'].includes(item.ownership) ? item.ownership : 'unknown',
            updatedAt:timestamp(item.updatedAt) ? item.updatedAt : null,
            lastSolvedAt:solveTime(item), handedOff:item.handedOff === true || item.ownership === 'elsewhere',
            checkedAt:item.checkedAt, stale:true, restored:true});
        }
      }
    } catch {} // Unavailable/corrupt browser storage cannot block live reads.
    function remember() {
      try {
        const saved = [...items].filter(([,item]) => item.label)
          .sort((a,b) => b[1].checkedAt - a[1].checkedAt).slice(0,1000)
          .map(([id,item]) => [id,{label:item.label,status:item.status,ownership:item.ownership,updatedAt:item.updatedAt,
            lastSolvedAt:item.lastSolvedAt,handedOff:item.handedOff,checkedAt:item.checkedAt}]);
        storage?.setItem(storageKey,JSON.stringify({version:1,items:saved}));
      } catch {}
    }
    let inflight = null;
    function snapshot() {
      return Object.fromEntries([...new Set([...items.keys(),...checking])].map(id => {
        const item = items.get(id);
        return [id, {...item, checking:checking.has(id), stale:Boolean(item?.stale || item && now() - item.checkedAt >= 60000)}];
      }));
    }
    function refresh(ids, force = false, priority = null) {
      const numbers = [...new Set(ids.map(String))].filter(id => /^[1-9][0-9]{4,14}$/.test(id));
      if (inflight) return force ? inflight.then(() => refresh(numbers, true, priority)) : inflight;
      const due = numbers.filter(id => force || !items.has(id) || items.get(id).restored || now() - items.get(id).checkedAt >= 30000);
      if (!due.length) return Promise.resolve();
      for (const id of due) checking.add(id);
      inflight = Promise.resolve().then(async () => {
        changed();
        // The current ticket must not wait behind hundreds of saved records.
        // This changes read order only; a cached hint still proves no action.
        const foreground = due.includes(priority) ? [priority] : [];
        const remaining = due.filter(id => !foreground.includes(id));
        const batches = foreground.length ? [foreground] : [];
        for (let start = 0; start < remaining.length; start += 100) batches.push(remaining.slice(start,start+100));
        for (const batch of batches) {
          try {
            const data = await request({ticket_ids:batch});
            if (data.status !== 'finished' || !Array.isArray(data.tickets)) throw Error('Status unavailable');
            const received = new Map();
            for (const item of data.tickets) {
              if (!batch.includes(item.ticket_id) || received.has(item.ticket_id)) throw Error('Ticket mismatch');
              received.set(item.ticket_id, item);
            }
            for (const id of batch) {
              const item = received.get(id);
              const available = item?.available === true && typeof item.label === 'string' && item.label.trim();
              const previous = items.get(id);
              const updated = available && timestamp(item.updated_at) ? item.updated_at : null;
              // A later solve by the other agent is not a return to our inbox.
              const handedOff = available && ['yours','elsewhere'].includes(item.ownership)
                ? item.ownership === 'elsewhere' : previous?.handedOff === true;
              const lastSolvedAt = !handedOff && available && item.status === 'solved' && updated
                ? timestamp(updated) : Math.max(solveTime(previous), timestamp(item?.prior_solve_at));
              items.set(id, {label:available ? item.label : null, status:available ? item.status : null,
                ownership:available ? item.ownership : null,
                assigneeName:available && typeof item.assignee_name === 'string' ? item.assignee_name : null,
                updatedAt:updated || previous?.updatedAt, lastSolvedAt, handedOff,
                unavailable:!available, stale:false, checkedAt:now()});
            }
          } catch (_) {
            for (const id of batch) items.set(id, {...items.get(id), restored:false, unavailable:true, stale:true, checkedAt:now()});
          }
          for (const id of batch) checking.delete(id);
          remember();
          changed(); // Deliver this batch without waiting for every saved ticket.
        }
      }).finally(() => { for (const id of due) checking.delete(id); inflight = null; });
      return inflight;
    }
    return {snapshot, refresh};
  }
  const api = {labels, category, key, displayKey, handled, matches, excerpt, inputQuestion, hasManualPostHandoff, reportedBlocker, escalationState, escalationReceipts, taskNotePost, workflowChecks, confirmedNoteRefresh, confirmedEscalationRefresh, pendingOutcome, sourceSavePresentation, latestTicketSourceReview, pendingTicketCorrection, ticketDraftBoxes, ticketDraftOutcome, ticketDraftFailure, ticketDraftSupersedes, ticketMergeRecommendation, ticketMergeReview, ticketMergeForRow, status, activity, activityTime, attentionReason, needsAttention, ticketResolved, ticketOpen, ticketTone, ticketOwnership, ticketTooltip, dateGroup, group, needsResponse, awaitingAgent, awaitingAnswer, waitingOnPerson, waitRank, waitTime, replyTime, replyDraftReady, createSidebarLayout, build, filter, createStatusTracker};
  api.originalWorkflowId = originalWorkflowId;
  Object.assign(api, {conversationIntent, conversationCategory});
  api.ticketMergeBlocker = ticketMergeBlocker;
  api.ticketMergeForDraft = ticketMergeForDraft;
  api.ticketHistoryLinks = ticketHistoryLinks;
  Object.assign(api, {handledNoteTarget, noteObservation, noteObservationRefresh});
  api.canCheckNoteStatus = canCheckNoteStatus;
  api.pendingEscalationResume = pendingEscalationResume;
  api.ticketNoteHistoryGap = ticketNoteHistoryGap;
  api.accountProgress = accountProgress;
  Object.assign(api, {declinesEscalation,canSwitchToNote});
  api.priorNotePost = priorNotePost;
  api.requestedFields = requestedFields;
  api.hqiReports = hqiReports;
  api.verificationNotes = verificationNotes;
  api.noteCorrectionPresentation = noteCorrectionPresentation;
  api.contactWorkflowLabel = contactWorkflowLabel;
  api.callerLookupKind = callerLookupKind;
  api.profileRecords = profileRecords;
  api.interruptedEscalationPost = interruptedEscalationPost;
  api.unattemptedEscalationPost = unattemptedEscalationPost;
  Object.assign(api, {draftAction, currentChannelDraft, draftLinkPending, canRetryDraftLink, slackDraftChannel, slackDraftDestination,
    preparedThreadReply, currentThreadReply, threadPostRecovery});
  api.settledEscalationSourceSave = settledEscalationSourceSave;
  Object.assign(api, {withoutManualFormReminders, workflowTicketHandoff, unresolvedRequirement, explicitChoiceHeading});
  Object.assign(api, {workflowNames, mentionedWorkflows, workflowActivities});
  if (typeof module !== 'undefined') module.exports = api;
  root.HistoryView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
