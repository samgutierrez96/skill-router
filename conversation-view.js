/* Display-only history and source excerpts. No fetch, model calls or writes. */
(function (root) {
  function stamp(value) {
    const date = new Date(typeof value === 'number' ? value * 1000 : value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short'}) : 'Time unavailable';
  }
  function sourceURL(value) {
    if (typeof value !== 'string') return '';
    return /^https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}$/.test(value)
      || /^https:\/\/opshub\.apps\.opendoor\.com\/(?:customers|property)\/[a-zA-Z0-9-]+(?:\/flip\/[a-zA-Z0-9-]+)?$/.test(value) ? value : '';
  }
  function links(text) {
    return [...new Set((String(text || '').match(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}/g) || []).filter(sourceURL))];
  }
  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function sourceLink(url, label) {
    const link = node('a', label); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; return link;
  }
  function linkedText(element, value) {
    const text = String(value || '');
    let cursor = 0;
    for (const match of text.matchAll(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}/g)) {
      element.append(document.createTextNode(text.slice(cursor, match.index)), sourceLink(match[0], match[0]));
      cursor = match.index + match[0].length;
    }
    element.append(document.createTextNode(text.slice(cursor)));
  }
  function historyTurns(chat, runs = []) {
    const turns = (chat.turns || []).map((turn, index) => ({...turn, index}));
    for (const run of runs.filter(run => String(run.ticketId) === String(chat.ticket_id)
        || String(run.ticketThreadId) === String(chat.ticket_id))) {
      const represented = turns.some(turn => turn.request_id === run.id) || turns.some(turn => turn.role === 'user'
        && turn.text === run.query && Math.abs((turn.at || 0) * 1000 - run.createdAt) < 10000);
      if (represented) continue;
      turns.push({role:'user', text:run.query, at:run.createdAt / 1000, request_id:run.id, workflow_route:run.route});
      if (run.data?.result || run.data?.message) turns.push({role:'assistant', text:run.data.result || run.data.message,
        at:(run.updatedAt || run.createdAt) / 1000, request_id:run.id, context_only:run.data.context_only,
        status:run.data.status, workflow_route:run.route});
    }
    return turns.sort((a,b) => (a.at || 0) - (b.at || 0));
  }
  function renderHistory(container, chat, runs, copy) {
    const turns = historyTurns(chat, runs);
    const scrollTop = container.scrollTop;
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    const expanded = new Set([...container.querySelectorAll('details[open]')].map(item => item.dataset.turnKey));
    container.replaceChildren();
    let revision = 0;
    for (const [index, turn] of turns.entries()) {
      const article = node('article', null, 'ticket-turn');
      if (turn.index != null) article.id = 'ticket-turn-' + turn.index;
      const isUser = turn.role === 'user';
      const draft = !isUser && (String(turn.text || '').match(/```[^\n]*\n[\s\S]*?```/g) || []).length >= 2;
      const baseTitle = isUser ? 'You' : draft ? `Draft revision ${++revision}` : turn.context_only ? 'Context answer' : 'Response';
      const title = baseTitle + (turn.workflow_route === 'xa-quick-slack' ? ' · Escalation' : '');
      const heading = node('div', null, 'ticket-turn-heading');
      heading.append(node('strong', title), node('time', stamp(turn.at)));
      article.append(heading);
      const body = node('pre'); linkedText(body, turn.text);
      if (isUser) article.append(body);
      else {
        const details = node('details');
        details.dataset.turnKey = (turn.request_id || turn.index || index) + ':' + turn.role;
        details.open = expanded.has(details.dataset.turnKey);
        const preview = String(turn.text || '').replace(/```[^\n]*\n?/g, '').replace(/\s+/g, ' ').trim();
        details.append(node('summary', preview.slice(0, 150) + (preview.length > 150 ? '…' : '')), body);
        article.append(details);
        if (copy) {
          const button = node('button', 'Copy this result', 'secondary'); button.type = 'button';
          button.addEventListener('click', () => copy(turn.text, button)); article.append(button);
        }
      }
      const urls = links(turn.text);
      if (urls.length) {
        const refs = node('div', null, 'ticket-turn-links');
        for (const url of urls) refs.append(sourceLink(url, `Zendesk #${url.split('/').pop()}`));
        article.append(refs);
      }
      container.append(article);
    }
    container.scrollTop = nearBottom ? container.scrollHeight : scrollTop;
    return turns.length;
  }
  function runTurns(runs) {
    return [...runs].sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0)).flatMap(run => {
      const turns = [{role:'user', text:run.query, at:run.createdAt / 1000, request_id:run.id}];
      const result = run.data?.result || run.data?.message || run.error;
      turns.push({role:'assistant', text:result || 'Working…',
        at:(run.updatedAt || run.createdAt) / 1000, request_id:run.id, status:run.data?.status});
      return turns;
    });
  }
  function renderSnapshot(container, snapshot, ticket) {
    const previous = container.querySelector('details');
    const expanded = container.dataset.ticket === String(ticket) && previous?.open;
    container.replaceChildren();
    container.dataset.ticket = String(ticket);
    // The selected ticket is already readable in Zendesk. Only surface context
    // from outside that thread; never infer reply relationships from proximity.
    const currentURL = `https://opendoor.zendesk.com/agent/tickets/${ticket}`;
    const messages = snapshot && String(snapshot.ticket_id) === String(ticket)
      ? (snapshot.messages || []).filter(message => sourceURL(message.url)
        && ((message.source === 'opshub' && message.url.startsWith('https://opshub.apps.opendoor.com/'))
          || (message.source === 'zendesk' && message.url.startsWith('https://opendoor.zendesk.com/') && message.url !== currentURL))) : [];
    container.hidden = !messages.length;
    if (container.hidden) return;
    const details = node('details'); details.open = Boolean(expanded);
    details.append(node('summary', `Context outside this Zendesk thread (${messages.length})`),
      node('p', `Retrieved excerpts · checked ${stamp(snapshot.checked_at)}`, 'save-help'));
    const list = node('div', null, 'snapshot-messages');
    function row(message) {
      const article = node('article', null, 'snapshot-message');
      const header = node('div', null, 'ticket-turn-heading');
      const direction = message.direction === 'unknown' ? 'Direction unknown' : message.direction;
      header.append(sourceLink(message.url, `${message.source === 'zendesk' ? 'Zendesk' : 'OpsHub'} · ${message.channel} · ${direction}`), node('time', stamp(message.at)));
      const body = node('pre', message.body);
      article.append(header, node('strong', message.actor), body);
      if (message.truncated) article.append(node('p', 'Excerpt clipped — open source for the full message.', 'save-help'));
      return article;
    }
    if (messages.length > 6) {
      const older = node('details'); older.append(node('summary', `Earlier retrieved messages (${messages.length - 6})`));
      for (const message of messages.slice(0,-6)) older.append(row(message));
      list.append(older);
    }
    for (const message of messages.slice(-6)) list.append(row(message));
    details.append(list);
    for (const gap of snapshot.gaps || []) details.append(node('p', gap, 'save-help'));
    details.append(node('p', 'Historical excerpts, not a complete live conversation. Order alone does not establish what a reply answered.', 'save-help'));
    container.append(details);
  }
  const api = {stamp, sourceURL, links, historyTurns, runTurns, renderHistory, renderSnapshot};
  if (typeof module !== 'undefined') module.exports = api;
  root.ConversationView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
