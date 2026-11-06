/* Read-only picker. Ticket IDs come from connector records, never model prose. */
(function (root) {
  'use strict';
  function create({document, request, select, current, draft, hasEdits, confirmDiscard, ticketBusy = () => false, ticketDrafted = () => false, checkExisting = async () => false, openRunning = () => {}}) {
    const dialog = document.querySelector('#ticket-inbox');
    const list = document.querySelector('#ticket-inbox-list');
    const status = document.querySelector('#ticket-inbox-status');
    const preview = document.querySelector('#ticket-review-identity');
    const refresh = document.querySelector('#ticket-inbox-refresh');
    const next = document.querySelector('#ticket-inbox-next');
    const previous = document.querySelector('#ticket-inbox-previous');
    let listVersion = 0, selectionVersion = 0, page = 1, loading = false, selecting = false;
    let refreshTimer = null, queuedPage = null, signature = null, hasMore = false;
    const activeStatus = value => ['new','open','pending','hold'].includes(value);
    const visible = () => dialog.open && !document.hidden;
    function flushQueued() {
      if (queuedPage === null || loading || selecting || !visible()) return;
      const target = queuedPage; queuedPage = null;
      void load(target);
    }
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const validId = id => /^[1-9][0-9]{4,14}$/.test(String(id));
    const sameView = view => {
      const now = current();
      return now.ticket === view.ticket && now.version === view.version && now.route === 'zendesk';
    };
    function closeForSelection() {
      dialog.close();
      // The picker may have opened from a history drawer or expanded sidebar.
      // Dismiss both layers so the selected response has the full workspace.
      root.SidebarNavigation?.dismiss?.();
    }
    function clear() {
      ++selectionVersion;
      preview.hidden = true;
      preview.replaceChildren();
      delete preview.dataset.ticketId;
    }
    function showIdentity(ticket) {
      if (!validId(ticket?.ticket_id) || current().ticket !== ticket.ticket_id || current().route !== 'zendesk') return;
      const expanded = preview.dataset.ticketId === ticket.ticket_id && Boolean(preview.querySelector('details')?.open);
      preview.replaceChildren();
      preview.dataset.ticketId = ticket.ticket_id;
      const details = make('details');
      details.open = expanded;
      const summary = make('summary', undefined, 'ticket-review-summary');
      summary.append(make('span', `Ticket details · #${ticket.ticket_id}`),
        make('span', ticket.subject || 'Subject unavailable', 'ticket-review-summary-subject'));
      details.append(summary);
      const heading = make('div', undefined, 'ticket-review-heading');
      const link = make('a', `Ticket #${ticket.ticket_id}`);
      link.href = `https://opendoor.zendesk.com/agent/tickets/${ticket.ticket_id}`;
      link.target = '_blank'; link.rel = 'noopener noreferrer';
      heading.append(link, make('span', 'Ticket preview · action review required', 'ticket-review-label'));
      details.append(heading, make('p', ticket.subject || 'Subject unavailable', 'ticket-review-subject'));
      const identity = make('dl');
      for (const [label, value] of [
        ['Requester', ticket.requester_name || 'Not returned by Zendesk'],
        ['Requester email', ticket.requester_email || 'Not returned by Zendesk'],
        ['Channel / status', `${ticket.channel || 'Unknown'} / ${ticket.status || 'Unknown'}`],
        ['CCs / outbound recipients', 'Not verified for sending'],
      ]) identity.append(make('dt', label), make('dd', value));
      details.append(identity, make('p', 'This identifies the source ticket, not an approved delivery address. Disposition & submit verifies recipients and the requested status before final approval.', 'ticket-review-help'));
      preview.append(details);
      preview.hidden = false;
    }
    function refreshActions() {
      for (const row of list.querySelectorAll('[data-ticket-id]')) {
        const id = row.dataset.ticketId, button = row.querySelector('button');
        const label = ticketBusy(id) ? 'View running draft' : ticketDrafted(id) ? 'View drafted response' : 'Read & draft';
        button.textContent = label;
        button.setAttribute('aria-label', label === 'Read & draft' ? `Read and draft ticket ${id}` : `${label} for ticket ${id}`);
      }
    }
    async function choose(ticket) {
      if (loading || selecting || !validId(ticket.ticket_id)) return;
      if (hasEdits() && !confirmDiscard()) return;
      if (ticketBusy(ticket.ticket_id) || ticketDrafted(ticket.ticket_id)) { closeForSelection(); return openRunning(ticket.ticket_id); }
      selecting = true;
      for (const button of list.querySelectorAll('button')) button.disabled = true;
      const before = current();
      let version = ++selectionVersion;
      status.textContent = `Checking for an existing draft for ticket #${ticket.ticket_id}…`;
      try {
        // Check durable state too: another tab or a just-finished run may have
        // completed since these inbox buttons were rendered. Fail closed.
        const existing = await checkExisting(ticket.ticket_id);
        const now = current();
        if (version !== selectionVersion || !visible() || now.ticket !== before.ticket
            || now.version !== before.version || now.route !== before.route) {
          status.textContent = 'You changed conversations. No draft was started; choose the intended ticket again.';
          return;
        }
        if (existing || ticketBusy(ticket.ticket_id) || ticketDrafted(ticket.ticket_id)) {
          closeForSelection();
          return openRunning(ticket.ticket_id);
        }
        const view = select(ticket.ticket_id);
        version = ++selectionVersion;
        status.textContent = `Reading ticket #${ticket.ticket_id}… Nothing will be sent.`;
        const data = await request({action:'read', ticket_id:ticket.ticket_id});
        if (version !== selectionVersion || !sameView(view) || !visible()) {
          status.textContent = 'You changed conversations. No draft was started; choose the intended ticket again.';
          return;
        }
        if (data.status !== 'finished' || data.ticket?.ticket_id !== ticket.ticket_id
            || typeof data.review_id !== 'string' || !/^[a-f0-9]{32}$/.test(data.review_id)) {
          throw Error('The preview did not match this ticket. Nothing was drafted.');
        }
        if (!activeStatus(data.ticket.status)) {
          list.querySelector(`[data-ticket-id="${ticket.ticket_id}"]`)?.remove();
          signature = null;
          status.textContent = `Ticket #${ticket.ticket_id} is no longer active. Removed from this inbox; no draft was started.`;
          return;
        }
        showIdentity(data.ticket);
        status.textContent = `Ticket #${ticket.ticket_id} read. Preparing the draft only…`;
        closeForSelection();
        // One explicit click prepares only this ticket. No queue auto-drafting.
        // Release the picker after the read, not after the background draft.
        void Promise.resolve(draft(ticket.ticket_id, data.review_id)).catch(() => {
          if (sameView(view)) status.textContent = 'Drafting could not finish. Check this ticket’s saved result before retrying.';
        });
      } catch (error) {
        status.textContent = error.message || 'The ticket could not load. Nothing was sent.';
      } finally {
        selecting = false;
        for (const button of list.querySelectorAll('button')) button.disabled = false;
        refreshActions();
        flushQueued();
      }
    }
    async function load(targetPage = page) {
      if (loading || selecting) { queuedPage = targetPage; return; }
      const version = ++listVersion;
      const focusedBefore = document.activeElement;
      const focusedTicket = focusedBefore?.closest?.('[data-ticket-id]')?.dataset.ticketId;
      loading = true; refresh.disabled = next.disabled = previous.disabled = true;
      for (const button of list.querySelectorAll('button')) button.disabled = true;
      status.textContent = 'Refreshing active tickets from Zendesk… Read-only; no AI call or ticket changes.';
      try {
        const data = await request({action:'list', page:targetPage});
        if (version !== listVersion || !visible()) return;
        if (data.status !== 'finished' || !Array.isArray(data.tickets)) throw Error('The ticket list could not load.');
        const tickets = data.tickets.filter(ticket => validId(ticket.ticket_id) && activeStatus(ticket.status));
        page = targetPage;
        hasMore = Boolean(data.has_more);
        document.querySelector('#ticket-inbox-page').textContent = `Page ${page}`;
        const checked = new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'});
        status.textContent = `${data.scope || 'Connected Zendesk account'} · ${tickets.length ? `${tickets.length} active tickets` : 'No active tickets on this page'}. Checked ${checked}. Updates every 15 seconds while open.`;
        const nextSignature = JSON.stringify([page,tickets]);
        if (signature === nextSignature) return;
        list.replaceChildren();
        signature = nextSignature;
        for (const ticket of tickets) {
          const row = make('article', undefined, 'ticket-inbox-row');
          row.dataset.ticketId = ticket.ticket_id;
          const details = make('div');
          const meta = make('p', undefined, 'ticket-inbox-meta');
          meta.append(make('strong', `#${ticket.ticket_id}`, 'ticket-inbox-number'), make('span', ` · ${ticket.status}`));
          details.append(meta,
            make('h3', ticket.subject || 'Subject unavailable'),
            make('p', [ticket.requester_name, ticket.requester_email].filter(Boolean).join(' · ') || 'Requester details load when opened', 'ticket-inbox-meta'));
          const button = make('button');
          button.type = 'button';
          button.addEventListener('click', () => choose(ticket));
          row.append(details, button); list.append(row);
        }
      } catch (error) {
        if (version === listVersion && visible()) {
          list.replaceChildren(); signature = null;
          status.textContent = error.message || 'Could not refresh Zendesk. Old ticket choices were removed; refresh again.';
        }
      } finally {
        loading = false;
        if (version === listVersion && visible()) {
          refresh.disabled = false; next.disabled = !hasMore; previous.disabled = page === 1;
          for (const button of list.querySelectorAll('button')) button.disabled = false;
          refreshActions();
          if (focusedTicket && [focusedBefore,document.body,dialog].includes(document.activeElement)) {
            (list.querySelector(`[data-ticket-id="${focusedTicket}"] button`) || refresh).focus();
          }
        }
        flushQueued();
      }
    }
    function refreshIfVisible() {
      if (visible() && !loading && !selecting) return load(page);
    }
    document.querySelector('#ticket-inbox-open').addEventListener('click', () => {
      if (!dialog.open) dialog.showModal();
      // Never reopen cached actionable rows after work done in Zendesk.
      list.replaceChildren(); signature = null;
      status.textContent = 'Refreshing the current Zendesk inbox…';
      void load(1);
      if (refreshTimer === null) refreshTimer = root.setInterval(refreshIfVisible, 15000);
    });
    document.querySelector('#ticket-inbox-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (dialog.open) return; // Ignore an older close event after a rapid reopen.
      ++selectionVersion; ++listVersion; queuedPage = null;
      if (refreshTimer !== null) { root.clearInterval(refreshTimer); refreshTimer = null; }
    });
    root.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    refresh.addEventListener('click', () => load(page));
    next.addEventListener('click', () => load(page + 1));
    previous.addEventListener('click', () => load(Math.max(1, page - 1)));
    return {clear, showIdentity, load, choose, refreshIfVisible, refreshActions};
  }
  root.TicketReview = {create};
})(typeof window === 'undefined' ? globalThis : window);
