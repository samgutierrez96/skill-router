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
    if (row.state === 'running') return 'Working';
    if (row.state === 'cancelled') return 'Stopped';
    if (row.state === 'error') return 'Needs attention';
    if (row.run?.data?.needs_clean_session) return 'Action needs review';
    if (row.run?.data?.status === 'needs_input' || row.run?.data?.needs_input) return 'Needs input';
    if (data.workflow?.draft_id && ['drafted','integration_blocked','approval_blocked'].includes(data.workflow.stage)) return 'Slack draft saved · Note pending';
    if (data.status === 'partial') return 'Needs attention';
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
  function build(runs, tickets = [], preferences = {}, ticketHistory = []) {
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
    for (const row of groups.values()) {
      const preference = preferences[row.key] || {};
      const input = row.runs.find(run => run.query && !/^(?:post it|check for new replies|correct)/i.test(run.query))?.query || row.run?.query;
      row.title = preference.title || (row.ticketId ? `Ticket #${row.ticketId}` : excerpt(input, '', 65) || labels[row.category]);
      row.pinned = Boolean(preference.pinned);
      row.parts = row.runs.flatMap(run => [{value:run.query, runId:run.id}, {value:run.data?.result || run.data?.message, runId:run.id}])
        .concat(row.ticketTurns.map((turn, index) => ({value:turn.text, ticketTurn:index})))
        .filter(part => part.value);
      row.preview = excerpt(row.run?.data?.result || row.run?.data?.message || input || row.parts[0]?.value, '', 100);
      row.searchText = [row.title, row.ticketId, labels[row.category], ...row.parts.map(part => part.value)].join(' ');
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
  const api = {labels, category, key, matches, excerpt, status, dateGroup, build, filter};
  if (typeof module !== 'undefined') module.exports = api;
  root.HistoryView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
