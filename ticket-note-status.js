/* Read-only, version-bound status. Never posts, generates or changes a draft. */
(function(root) {
  function observation(chat, now = Date.now()) {
    const value = chat?.opshub_note_status;
    if (!value || value.version !== 1 || value.context_version !== chat.context_version
        || value.ticket_id && value.ticket_id !== chat.ticket_id) return null;
    if (value.state === 'confirmed' && (!/^[A-Za-z0-9_-]{1,200}$/.test(value.receipt?.note_id || '')
        || !/^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]{1,200}$/.test(value.receipt?.customer_url || '')
        || !/^[a-f0-9]{64}$/.test(value.receipt?.body_sha256 || ''))) return null;
    if (value.state === 'confirmed' && now > Number(value.valid_until || 0)*1000)
      return {...value,state:'stale',message:'Earlier OpsHub verification is out of date. Checking again automatically…'};
    return value;
  }
  function accept(chat, response) {
    return Boolean(response?.status === 'finished' && response.read_only === true
      && response.ticket_id === chat?.ticket_id && response.context_version === chat.context_version
      && (!response.opshub_note_status || observation({...chat,opshub_note_status:response.opshub_note_status})));
  }
  const api = {observation,accept};
  if (typeof module !== 'undefined') module.exports = api;
  root.TicketNoteStatus = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
