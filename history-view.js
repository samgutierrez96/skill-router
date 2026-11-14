/* Display-only history model. Nothing here is sent to an agent or connector. */
(function (root) {
  'use strict';
  const labels = {all:'All conversations', notes:'Call notes', escalations:'Escalations', zendesk:'Zendesk', other:'Other workflows', unclassified:'Unclassified'};
  function category(route, ticketId) {
    if (ticketId || route === 'zendesk') return 'zendesk';
    if (route === 'xa-notes') return 'notes';
    if (['xa-quick-slack', 'escalation'].includes(route)) return 'escalations';
    if (['agent-verification', 'xa-admin-account-merge'].includes(route)) return 'other';
    return 'unclassified';
  }
  function followupCallId(payload) {
    return !payload?.new_chat && payload?.notes_chat_context?.action === 'follow_up' ? payload.notes_chat_context.call_id : null;
  }
  function key(run) {
    if (run.route === 'xa-notes' && run.notesRecovery?.call_id) return `notes:${run.notesRecovery.call_id}`;
    if (['review','maintenance'].includes(run.data?.response_kind) && run.data.review_conversation_key) return run.data.review_conversation_key;
    if (run.ticketId) return `ticket:${run.ticketId}`;
    const data = run.data || {};
    if (run.route === 'xa-notes') return `notes:${data.notes_chat?.call_id || run.notesCallId || followupCallId(run.payload) || run.id}`;
    const workflow = data.workflow_id || data.task_workflow_id || run.workflowId;
    return workflow ? `workflow:${String(workflow).replace(/^task:/, '')}` : `request:${run.id}`;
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
  function matches(value, query) {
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
  function inputQuestion(value) {
    const outside = String(value || '').replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, '');
    const paragraphs = outside.trim().split(/\n[ \t]*\n/);
    const direct = /(?:^|[.!?,:][ \t]+|\n)[ \t]*(?:which|what|who|where|when|how|should|would|could|can|may|will|do|does|did|is|are|was|were|have|has|had)\b[^\n?]*\?/i;
    const request = /(?:^|[.!?:][ \t]+|\n)[ \t]*(?:please[ \t]+)?(?:provide|enter|select|choose|confirm|clarify|specify|tell me|let me know)\b[^\n]+/i;
    const questions = [];
    for (let index = 0; index < paragraphs.length; index++) {
      if (!direct.test(paragraphs[index]) && !request.test(paragraphs[index])) continue;
      const choices = paragraphs[index + 1]?.match(/^(?:[ \t]*(?:[-*•]|\d+[.)])[ \t]+[^\r\n]+(?:\r?\n|$))+/)?.[0];
      questions.push(paragraphs[index].trim() + (choices ? '\n' + choices.trim() : ''));
    }
    return questions.join('\n\n');
  }
  function reportedBlocker(data = {}) {
    const outside = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, '').trim();
    if (!/^[ \t]*(?:\*\*)?Blocked\s*:/im.test(outside)) return null;
    return {message:outside, auth:/\bOpsHub\b[^.!?\n]{0,100}\b(?:expired|invalid)\b/i.test(outside)};
  }
  function escalationReceipts(state = {}) {
    // The server's posted_note is receipt-backed. A stage, note ID, user report
    // or prose is not a substitute, and viewing this never rewrites action state.
    const posted = Boolean(state.posted_note);
    const sent = Boolean(state.slack_url && ['slack_sent','complete'].includes(state.stage));
    return {posted, sent, heading:posted ? sent ? 'Slack sent · OpsHub note posted' : 'OpsHub note posted'
      : sent ? 'Slack sent · OpsHub note pending' : ''};
  }
  function pendingOutcome(data = {}) {
    if (data.source_refresh_required) data = {...data, workflow:{stage:'blocked',
      message:data.message || data.workflow?.message || 'The current request did not post.'}};
    if (!['xa-notes','xa-quick-slack','xa-admin-account-merge','agent-verification'].includes(data.route || data.task_route)
        || ['maintenance','review'].includes(data.response_kind) || data.status === 'cancelled') return null;
    const state = data.workflow || {};
    const outside = String(data.result || '').replace(/```[\s\S]*?(?:```|$)/g, '').replace(/^[ \t]*>[^\n]*/gm, '').trim();
    const posted = Boolean(data.post_receipt || ['posted','already_posted'].includes(data.post_status)
      || state.posted_note);
    const unverifiedCompletion = state.stage === 'complete' && !posted;
    const reportedNotPosted = !posted && /(?:^|\n|[.!]\s+)(?:NOT POSTED\b|(?:the (?:OpsHub )?note (?:was |is ))?not posted\b)/i.test(outside);
    const reported = reportedBlocker(data);
    const blocked = reported || data.needs_input || ['partial','needs_input','error','timeout','contract_error'].includes(data.status)
      || ['needs_input','blocked','uncertain','integration_blocked','approval_blocked'].includes(state.stage)
      || (state.stage === 'slack_sent' && !posted);
    const reportedPending = /\b(?:posting|OpsHub note)\b[^.!?\n]{0,45}\b(?:pending|blocked|unconfirmed|not confirmed)\b/i.test(outside);
    const pendingPost = !posted && (unverifiedCompletion || data.task_post_requested || reportedNotPosted || reportedPending || state.stage === 'slack_sent');
    const retainedQuestion = data.input_question || state.question || '';
    // Older output-contract fallbacks copied a whole failure into the question
    // slot. Recover actual questions only; a connection failure is not a choice.
    const question = (retainedQuestion.trim() === String(data.result || '').trim()
      ? inputQuestion(retainedQuestion) : retainedQuestion) || (!posted && !state.blocker_code
      && !['integration_blocked','approval_blocked','drafted'].includes(state.stage) ? inputQuestion(outside) : '');
    if (!blocked && !question && !pendingPost) return null;
    const headline = reported?.auth ? 'Blocked — OpsHub connection expired (reported)' : pendingPost
      ? reportedNotPosted ? 'OpsHub note not posted (reported)' : 'OpsHub note posting not confirmed'
      : posted ? 'Action required · Earlier note posted' : 'Action required';
    return {headline, question, pendingPost, reportedNotPosted,
      detail:outside || data.message || state.message || 'Review the outcome before continuing. Do not repeat completed actions.'};
  }
  function status(row) {
    const data = row.run?.data || {};
    if (data.source_refresh_required) return 'Request blocked · No new post';
    if (row.category === 'zendesk' || row.ticketId) {
      const ticket = row.ticketStatus;
      const owner = ticketOwnership(row);
      const base = ticket?.label && owner ? `${ticket.label} · ${{yours:'Yours',elsewhere:'Assigned elsewhere',unassigned:'Unassigned',unknown:'Ownership unknown'}[owner]}` : ticket?.label;
      const label = base ? ticket.stale ? `${base} · Last checked` : base
        : ticket?.unavailable ? 'Status unavailable' : 'Checking status…';
      return row.state === 'running' ? `${label} · Working` : label;
    }
    if (row.state === 'running') return 'Working';
    if (row.state === 'cancelled') return 'Stopped';
    if (data.note_correction?.state === 'not_submitted') return 'Not posted · Stopped before submission';
    if (data.note_correction && data.note_correction.state !== 'posted') return data.note_correction.state === 'ready'
      ? 'Corrected draft · Not posted' : 'Correction unresolved · Posting blocked';
    const pending = pendingOutcome({route:row.run?.route || (row.category === 'notes' ? 'xa-notes' : row.category === 'escalations' ? 'xa-quick-slack' : ''), ...data});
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
    if (['posted','already_posted'].includes(data.post_status)) return data.note_action === 'updated' ? 'Updated' : 'Posted';
    if (data.response_kind === 'maintenance' && data.draft_edit_draft && data.workflow) {
      return data.workflow.posted_note ? 'Corrected draft · Earlier note posted' : 'Corrected draft · Not posted';
    }
    if (['complete','slack_sent'].includes(data.workflow?.stage)) {
      const receipts = escalationReceipts(data.workflow);
      if (receipts.posted) return receipts.sent ? 'Slack sent · Note posted' : 'Note posted';
    }
    if (data.workflow?.stage === 'completed' || row.category === 'other') return 'Completed';
    if (data.response_kind === 'maintenance') return data.source_save_draft && data.reply_check_draft
      ? data.correction_save?.status === 'already_covered' ? 'Existing rule applied · Draft ready' : 'Saved locally · Draft ready'
      : data.correction_save?.status === 'saved' ? 'Saved locally' : 'Reviewed';
    return 'Draft ready';
  }
  function dateGroup(timestamp, now = Date.now()) {
    const date = new Date(timestamp), today = new Date(now);
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return 'Earlier';
  }
  function ticketResolved(row) {
    const ticket = row.ticketStatus;
    return Boolean((row.category === 'zendesk' || row.ticketId) && ticket && !ticket.stale
      && !ticket.unavailable && /^(solved|closed)$/i.test(ticket.status || ticket.label || ''));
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
    const data = row.run?.data || {};
    // Live terminal status finishes the ticket's attention lifecycle, not the
    // individual request's receipts. Keep errors/unsaved guidance in its history.
    if (ticketResolved(row)) return '';
    const pending = pendingOutcome({route:row.run?.route || (row.category === 'notes' ? 'xa-notes' : row.category === 'escalations' ? 'xa-quick-slack' : ''), ...data});
    if (pending) return pending.headline + ': ' + text(pending.question || pending.detail);
    if (data.note_correction && ['unresolved','submitting','unconfirmed'].includes(data.note_correction.state)) return 'The correction or its posting outcome is unresolved. Do not repeat the earlier post.';
    if (row.state === 'error' || ['error','contract_error','timeout','configuration_error'].includes(data.status)) return 'The last request could not finish. Review it before trying again.';
    if (data.correction_save?.status === 'blocked') return 'Your requested guidance change has not been saved.';
    if (data.status === 'partial') return 'Only part of the request finished. Check what still needs to be done.';
    if (['integration_blocked','approval_blocked'].includes(data.workflow?.stage)) return 'This action is waiting for a connection or approval.';
    if (data.needs_clean_session) return 'Your saved work is available. Review it before continuing this older conversation.';
    if (data.needs_input || data.status === 'needs_input') return 'A question is waiting for your reply.';
    return '';
  }
  function activity(row) {
    if (row.state === 'running' || row.runs?.some(run => run.state === 'running')) return 'working';
    if (ticketResolved(row)) return '';
    if (attentionReason(row)) return 'attention';
    return row.unread && row.state === 'finished' ? 'ready' : '';
  }
  function build(runs, tickets = [], preferences = {}, ticketHistory = [], ticketStatuses = {}) {
    const groups = new Map();
    for (const ticket of tickets) groups.set(`ticket:${ticket.ticket_id}`, {
      key:`ticket:${ticket.ticket_id}`, ticketId:ticket.ticket_id, category:'zendesk',
      updated:(ticket.updated || 0) * 1000, state:ticket.running ? 'running' : ticket.interrupted ? 'error' : 'finished',
      runs:[], ticketTurns:[], unread:false});
    for (const run of runs) {
      const id = key(run), prior = groups.get(id) || {key:id, runs:[], ticketTurns:[], unread:false, updated:0};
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
      if (row) row.ticketTurns = ticket.turns || [];
    }
    const workingTickets = new Set(tickets.filter(ticket => ticket.running).map(ticket => ticket.ticket_id));
    for (const row of groups.values()) {
      // A newer finished turn must not hide another turn or server-side job still working.
      if (row.runs.some(run => run.state === 'running') || workingTickets.has(row.ticketId)) row.state = 'running';
      const preference = preferences[row.key] || {};
      const input = row.runs.find(run => run.query && !/^(?:post it|check for new replies|correct)/i.test(run.query))?.query || row.run?.query;
      row.title = preference.title || (row.ticketId ? `Ticket #${row.ticketId}` : excerpt(input, '', 65) || labels[row.category]);
      row.pinned = Boolean(preference.pinned);
      row.parts = row.runs.flatMap(run => [{value:run.query, runId:run.id}, {value:run.data?.result || run.data?.message, runId:run.id}])
        .concat(row.ticketTurns.map((turn, index) => ({value:turn.text, ticketTurn:index})))
        .filter(part => part.value);
      row.preview = excerpt(row.run?.data?.result || row.run?.data?.message || input || row.parts[0]?.value, '', 100);
      row.searchText = [row.title, row.ticketId, labels[row.category], ...row.parts.map(part => part.value)].join(' ');
      row.ticketStatus = ticketStatuses[row.ticketId];
      row.status = status(row);
    }
    return [...groups.values()].sort((a,b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated || a.key.localeCompare(b.key));
  }
  function filter(rows, scope = 'all', query = '') {
    return rows.filter(row => (scope === 'all' || row.category === scope) && matches(row.searchText, query)).map(row => {
      const part = query && row.parts.find(part => matches(part.value, query));
      return {...row, match:part || null, preview:part ? excerpt(part.value, query) : row.preview};
    });
  }
  function createStatusTracker({request, changed, now = Date.now, storage = null}) {
    const items = new Map();
    const checking = new Set();
    const storageKey = 'skill-router-ticket-status-display-v1';
    // Tab-scoped display hints only. Restored values are always stale and must
    // never establish completion, ownership or authorization until reread.
    try {
      const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
      if (saved?.version === 1 && Array.isArray(saved.items)) for (const [id, item] of saved.items.slice(0,1000)) {
        if (/^[1-9][0-9]{4,14}$/.test(id) && typeof item?.label === 'string' && item.label.length <= 100
            && item.label.trim() && ['new','open','pending','hold','solved','closed','deleted'].includes(item.status)
            && Number.isFinite(item.checkedAt) && item.checkedAt <= now() && now() - item.checkedAt < 86400000) {
          items.set(id, {label:item.label, status:item.status, ownership:['yours','elsewhere','unassigned'].includes(item.ownership) ? item.ownership : 'unknown',
            checkedAt:item.checkedAt, stale:true, restored:true});
        }
      }
    } catch {} // Unavailable/corrupt browser storage cannot block live reads.
    function remember() {
      try {
        const saved = [...items].filter(([,item]) => item.label)
          .sort((a,b) => b[1].checkedAt - a[1].checkedAt).slice(0,1000)
          .map(([id,item]) => [id,{label:item.label,status:item.status,ownership:item.ownership,checkedAt:item.checkedAt}]);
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
    function refresh(ids, force = false) {
      const numbers = [...new Set(ids.map(String))].filter(id => /^[1-9][0-9]{4,14}$/.test(id));
      if (inflight) return force ? inflight.then(() => refresh(numbers, true)) : inflight;
      const due = numbers.filter(id => force || !items.has(id) || items.get(id).restored || now() - items.get(id).checkedAt >= 30000);
      if (!due.length) return Promise.resolve();
      for (const id of due) checking.add(id);
      inflight = Promise.resolve().then(async () => {
        changed();
        for (let start = 0; start < due.length; start += 100) {
          const batch = due.slice(start, start + 100);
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
              items.set(id, {label:available ? item.label : null, status:available ? item.status : null,
                ownership:available ? item.ownership : null,
                assigneeName:available && typeof item.assignee_name === 'string' ? item.assignee_name : null,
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
  const api = {labels, category, key, matches, excerpt, inputQuestion, reportedBlocker, escalationReceipts, pendingOutcome, sourceSavePresentation, latestTicketSourceReview, status, activity, attentionReason, ticketResolved, ticketTone, ticketOwnership, ticketTooltip, dateGroup, build, filter, createStatusTracker};
  if (typeof module !== 'undefined') module.exports = api;
  root.HistoryView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
