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
    if (['review','maintenance'].includes(run.data?.response_kind) && run.data.review_conversation_key) return run.data.review_conversation_key;
    if (run.ticketId) return `ticket:${run.ticketId}`;
    const data = run.data || {};
    if (run.route === 'xa-notes') return `notes:${data.notes_chat?.call_id || run.notesCallId || followupCallId(run.payload) || run.id}`;
    const workflow = data.workflow_id || data.task_workflow_id || run.workflowId;
    return workflow ? `workflow:${String(workflow).replace(/^task:/, '')}` : `request:${run.id}`;
  }
  const text = value => String(value || '').replace(/```(?:\w+)?\s*/g, '').replace(/\s+/g, ' ').trim();
  const normalize = value => text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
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
  function status(row) {
    const data = row.run?.data || {};
    if (row.category === 'zendesk' || row.ticketId) {
      const ticket = row.ticketStatus;
      const label = ticket?.label ? ticket.stale ? `${ticket.label} · Last checked` : ticket.label
        : ticket?.unavailable ? 'Status unavailable' : 'Checking status…';
      return row.state === 'running' ? `${label} · Working` : label;
    }
    if (row.state === 'running') return 'Working';
    if (row.state === 'cancelled') return 'Stopped';
    if (row.state === 'error') return 'Needs attention';
    if (row.run?.data?.needs_clean_session) return 'Action needs review';
    if (row.run?.data?.status === 'needs_input' || row.run?.data?.needs_input) return 'Needs input';
    if (data.workflow?.draft_id && ['drafted','integration_blocked','approval_blocked'].includes(data.workflow.stage)) return 'Slack draft saved · Note pending';
    if (data.status === 'partial') return 'Needs attention';
    if (data.correction_save?.status === 'blocked') return 'Correction save blocked';
    if (['posted','already_posted'].includes(data.post_status)) return 'Posted';
    if (data.workflow?.stage === 'complete') return 'Slack sent · Note posted';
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
    return ['open','new'].includes(status) ? 'open' : 'waiting';
  }
  function attentionReason(row) {
    const data = row.run?.data || {};
    // Live terminal status finishes the ticket's attention lifecycle, not the
    // individual request's receipts. Keep errors/unsaved guidance in its history.
    if (ticketResolved(row)) return '';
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
      const updated = Number(run.updatedAt || run.createdAt || 0);
      if (!prior.run || updated >= Number(prior.run.updatedAt || prior.run.createdAt || 0)) {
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
  function createStatusTracker({request, changed, now = Date.now}) {
    const items = new Map();
    let inflight = null;
    function snapshot() {
      return Object.fromEntries([...items].map(([id, item]) => [id, {...item,
        stale:item.stale || now() - item.checkedAt >= 60000}]));
    }
    function refresh(ids, force = false) {
      const numbers = [...new Set(ids.map(String))].filter(id => /^[1-9][0-9]{4,14}$/.test(id));
      if (inflight) return force ? inflight.then(() => refresh(numbers, true)) : inflight;
      const due = numbers.filter(id => force || !items.has(id) || now() - items.get(id).checkedAt >= 30000);
      if (!due.length) return Promise.resolve();
      inflight = (async () => {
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
                unavailable:!available, stale:false, checkedAt:now()});
            }
          } catch (_) {
            for (const id of batch) items.set(id, {...items.get(id), unavailable:true, stale:true, checkedAt:now()});
          }
        }
      })().finally(() => { inflight = null; changed(); });
      return inflight;
    }
    return {snapshot, refresh};
  }
  const api = {labels, category, key, matches, excerpt, status, activity, attentionReason, ticketResolved, ticketTone, dateGroup, build, filter, createStatusTracker};
  if (typeof module !== 'undefined') module.exports = api;
  root.HistoryView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
