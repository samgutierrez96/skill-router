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
  function recordContext(text, previousTexts = []) {
    // Only this rendered assistant draft: never borrow a different request's
    // identity, parse customer-reply content, fetch a record or infer a stage.
    const fences = [...String(text || '').matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    const context = fences.length >= 2
      ? fences[1][1] + '\n' + String(text).slice(fences[1].index + fences[1][0].length) : '';
    const records = [], facts = {}, labeled = new Set();
    for (const raw of context.split(/\r?\n/)) {
      const line = raw.replace(/^\s*[-*]\s+/, '').replace(/\*\*/g, '').trim();
      const field = line.match(/^(?:OpsHub\s+)?(Customer|Property):\s*(.+)$/i);
      if (field) {
        const kind = field[1].toLowerCase(), value = field[2];
        labeled.add(kind);
        const markdown = value.match(/^\[([^\]\r\n]+)\]\(([^\s)]+)\)$/);
        const plain = value.match(/^(.+?)\s+[—–-]\s+(https?:\/\/\S+)$/);
        const match = markdown || plain;
        // A missing/unsafe link is not a missing name or street address.
        // Keep supplied labels as inert text; never resolve identities here.
        const label = (match ? match[1] : value)
          .replace(/\s+per saved draft\s*;\s*record link unverified\.?$/i, '').trim();
        if (!label || /^(?:unknown|unverified|unavailable|not (?:provided|found|verified)|n\/a)[.!]?$/i.test(label)
            || !match && /https?:\/\/|javascript:|data:/i.test(label)) continue;
        const url = match?.[2] || '', route = kind === 'customer' ? 'customers' : 'property';
        const pattern = route === 'customers'
          ? /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[a-zA-Z0-9-]+$/
          : /^https:\/\/opshub\.apps\.opendoor\.com\/property\/[a-zA-Z0-9-]+(?:\/flip\/[a-zA-Z0-9-]+(?:\/(?:acquisition|resale))?)?$/;
        const safeURL = pattern.test(url) ? url : '';
        const duplicate = records.find(row => row.kind === kind && row.label === label);
        if (duplicate && !duplicate.url && safeURL) duplicate.url = safeURL;
        else if (!duplicate && !(safeURL && records.some(row => row.url === safeURL))) records.push({kind, label, url:safeURL});
      }
      const fact = line.match(/^(Transaction side|Current stage|Stage checked|Stage evidence):\s*(.{1,600})$/i);
      if (fact) facts[fact[1].toLowerCase()] = fact[2];
    }
    // Older saved drafts predate labeled context. Extract only exact text from
    // their internal note, never the reply, inbound messages or another chat.
    // This is a retained display label, not verified identity or a guessed URL.
    const note = fences[1]?.[1] || '';
    if (!labeled.has('customer')) {
      const person = note.trim().match(/^([\p{L}][\p{L}.'’-]*(?:[ \t]+[\p{L}][\p{L}.'’-]*){0,4})[ \t]+(?:reported|reports|called|asked|asks|requested|requests|shared|sent|provided|states|says)\b/u);
      if (person && !/^(?:(?:the|a|an)\s+)?(?:customer|seller|buyer|agent|requester|caller|support|opendoor)$/i.test(person[1])) {
        records.push({kind:'customer',label:person[1],url:''});
      }
    }
    if (!labeled.has('property')) {
      const addresses = note.matchAll(/\b\d{1,7}[ \t]+[\p{L}\d.'’#-]+(?:[ \t]+[\p{L}\d.'’#-]+){0,7}[ \t]+(?:St(?:reet)?|Dr(?:ive)?|Ave(?:nue)?|R(?:oa)?d|L(?:a)?n(?:e)?|C(?:our)?t|Cir(?:cle)?|Blvd|Boulevard|Way|Pl(?:ace)?|Pkwy|Parkway|Ter(?:race)?|Tr(?:ai)?l|Loop|Cv|Cove|Pass|Sq(?:uare)?|Hwy|Highway)\.?(?:[ \t]+(?:Apt|Unit|#)\s*[\w-]+)?\s*,[ \t]*[\p{L}][\p{L} .’'-]{0,70},[ \t]*[A-Z]{2}[ \t]+\d{5}(?:-\d{4})?\b/giu);
      for (const address of addresses) if (!records.some(row=>row.kind==='property'&&row.label===address[0])) {
        records.push({kind:'property',label:address[0],url:''});
      }
    }
    // A wording revision may retain a previously supplied link, but only when
    // both exact case labels agree. The caller supplies same-inbound history;
    // never reuse a stage/check timestamp or resolve ambiguous link histories.
    const current = kind => records.filter(row=>row.kind===kind);
    if (current('customer').length===1 && current('property').length===1) {
      const key = value => value.trim().replace(/\s+/g,' ').toLocaleLowerCase();
      const prior = previousTexts.slice(-6).map(value=>recordContext(value));
      const matching = prior.filter(value=>['customer','property'].every(kind=>{
        const rows=value.records.filter(row=>row.kind===kind);
        return rows.length===1 && key(rows[0].label)===key(current(kind)[0].label);
      }));
      for (const row of records.filter(row=>!row.url)) {
        const urls=new Set(matching.flatMap(value=>value.records.filter(old=>old.kind===row.kind&&old.url).map(old=>old.url)));
        if (urls.size===1) row.url=[...urls][0];
      }
    }
    return {records, facts};
  }
  function renderRecordContext(container, text, previousTexts = []) {
    if ((String(text || '').match(/^```[^\r\n]*\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/gm) || []).length < 2) return;
    const {records, facts} = recordContext(text, previousTexts);
    const section = node('section', null, 'ticket-record-context');
    section.setAttribute('aria-label', 'OpsHub record context');
    section.dataset.recordContext = JSON.stringify({records, facts});
    if (!records.length && !Object.keys(facts).length) {
      section.classList.add('ticket-record-context-empty');
      section.append(node('p', 'OpsHub person/property links and stage not provided in this saved draft.', 'ticket-record-caption'));
      container.append(section);
      return;
    }
    section.append(node('p', 'OpsHub · Context retained with this draft', 'ticket-record-caption'));
    const links = node('div', null, 'ticket-record-links');
    for (const kind of ['customer', 'property']) {
      const group = node('div', null, 'ticket-record-link');
      group.dataset.recordKind = kind;
      group.append(node('span', kind === 'customer' ? 'Person' : 'Property'));
      const rows = records.filter(row => row.kind === kind);
      if (rows.length) for (const row of rows) {
        if (row.url) group.append(sourceLink(row.url, row.label + ' ↗'));
        else group.append(node('span', row.label, 'ticket-record-value'),
          node('span', 'OpsHub link not verified', 'ticket-record-missing'));
      }
      else group.append(node('span', 'Link not provided in this draft', 'ticket-record-missing'));
      links.append(group);
    }
    section.append(links);
    const status = node('p', null, 'ticket-record-stage');
    status.append(node('span', facts['transaction side'] || 'Transaction side not provided'),
      document.createTextNode(' · '), node('span', facts['current stage'] || 'Stage not provided'));
    section.append(status);
    if (facts['stage checked'] || facts['stage evidence']) section.append(node('p',
      [facts['stage checked'] && 'Checked: ' + facts['stage checked'], facts['stage evidence']].filter(Boolean).join(' · '), 'ticket-record-caption'));
    // Displayed facts are retained draft context, never a fresh verification or
    // authority to send/post. Links open only when the operator chooses them.
    container.prepend(section);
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
  // Fill missing OpsHub links for a known case by resolving the exact address
  // and the ticket requester's own contacts through a bounded, read-only
  // endpoint. Upgrade in place; if resolution is inconclusive, leave the known
  // text and its "not verified" note exactly as they were. Never sends or posts.
  // Succeeded resolutions are cached per address+case for this session so a
  // re-render neither re-hits the connector nor flickers back to "not verified".
  const recordLinkCache = new Map();
  function upgradeRecordLinks(container, {ticket_id, fetchImpl, onDone} = {}) {
    const section = container.querySelector('[data-record-context]');
    if (!section) return Promise.resolve(false);
    let parsed;
    try { parsed = JSON.parse(section.dataset.recordContext || ''); } catch { return Promise.resolve(false); }
    const records = (parsed && parsed.records) || [];
    const property = records.find(row => row.kind === 'property');
    if (!property || property.url) return Promise.resolve(false);
    const doFetch = fetchImpl || root.fetch;
    if (typeof doFetch !== 'function') return Promise.resolve(false);
    if (section.dataset.recordContextFilled) return Promise.resolve(false);
    const cacheKey = String(ticket_id || '') + '\0' + property.label;
    const resolution = recordLinkCache.has(cacheKey)
      ? Promise.resolve(recordLinkCache.get(cacheKey))
      : Promise.resolve(doFetch('/api/opshub-links', {method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({address: property.label, ...(ticket_id ? {ticket_id:String(ticket_id)} : {})})}))
          .then(response => response.ok ? response.json() : null)
          .catch(() => null)
          .then(data => { if (data && data.status === 'finished') recordLinkCache.set(cacheKey, data); return data; });
    section.dataset.recordContextFilled = '1';
    return resolution
      .then(data => {
        if (!data || data.status !== 'finished') { delete section.dataset.recordContextFilled; return false; }
        const next = {records: records.map(row => ({...row})), facts: {...(parsed.facts || {})}};
        const apply = (kind, value) => {
          if (!value || !value.url) return;
          const row = next.records.find(item => item.kind === kind);
          if (!row) return;
          // Keep the known label unless the resolver returned a fuller string.
          row.url = value.url;
          // Keep the known label unless the resolver returned a real, different
          // name; never overwrite a known name with a generic placeholder.
          if (value.label && value.label !== 'Customer record' && value.label.length > row.label.length) row.label = value.label;
          if (kind === 'property' && value.side) next.facts['transaction side'] = next.facts['transaction side'] || value.side;
        };
        apply('property', data.property); apply('customer', data.customer);
        if (!next.records.some(row => row.url)) { delete section.dataset.recordContextFilled; return false; }
        section.dataset.recordContext = JSON.stringify(next);
        for (const row of next.records) {
          const group = section.querySelector(`[data-record-kind="${row.kind}"]`);
          if (!group || !row.url) continue;
          const anchor = sourceLink(row.url, row.label + ' ↗');
          const value = [...group.childNodes].find(child => child.nodeName === 'SPAN' && child.classList.contains('ticket-record-value'))
            || [...group.childNodes].find(child => child.nodeName !== 'SPAN' || !child.classList.contains('ticket-record-missing'));
          if (value) value.replaceWith(anchor);
          else group.append(anchor);
          // Retire the "not verified" note for this record once it is linked.
          for (const note of [...group.querySelectorAll('.ticket-record-missing')]) note.remove();
        }
        const status = section.querySelector('.ticket-record-stage');
        if (status && next.facts['transaction side']) {
          status.replaceChildren(node('span', next.facts['transaction side']),
            document.createTextNode(' · '), node('span', next.facts['current stage'] || 'Stage not provided'));
        }
        if (typeof onDone === 'function') onDone(next);
        return true;
      })
      .catch(() => { delete section.dataset.recordContextFilled; return false; });
  }
  const api = {stamp, sourceURL, links, historyTurns, runTurns, renderHistory, renderSnapshot, recordContext, renderRecordContext, upgradeRecordLinks};
  if (typeof module !== 'undefined') module.exports = api;
  root.ConversationView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
