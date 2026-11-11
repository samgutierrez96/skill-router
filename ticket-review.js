/* Read-only picker. Ticket IDs come from connector records, never model prose. */
(function (root) {
  'use strict';
  function create({document, request, select, current, draft, hasEdits, confirmDiscard, ticketBusy = () => false, ticketDrafted = () => false, replyDrafted = () => false, checkExisting = async () => false, openRunning = () => {}}) {
    const dialog = document.querySelector('#ticket-inbox');
    const list = document.querySelector('#ticket-inbox-list');
    const status = document.querySelector('#ticket-inbox-status');
    const preview = document.querySelector('#ticket-review-identity');
    const refresh = document.querySelector('#ticket-inbox-refresh');
    const next = document.querySelector('#ticket-inbox-next');
    const previous = document.querySelector('#ticket-inbox-previous');
    const replyDialog = document.querySelector('#ticket-reply');
    const replyBody = document.querySelector('#ticket-reply-body');
    const replyStatus = document.querySelector('#ticket-reply-status');
    const replyDraft = document.querySelector('#ticket-reply-draft');
    let replyVersion = 0, replyTicket = null;
    let listVersion = 0, selectionVersion = 0, page = 1, loading = false, selecting = false;
    let refreshTimer = null, queuedPage = null, signature = null, hasMore = false;
    let selectingTicket = null, selectionLabel = '';
    const previews = new Map();
    const activities = new Map();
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
      replyDialog.close();
      // The picker may have opened from a history drawer or expanded sidebar.
      // Close compact overlays, but retain wide-window ticket navigation.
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
      const cached = previews.get(ticket.ticket_id);
      if (!Array.isArray(ticket.comments) && cached && cached.incoming_id === ticket.incoming_id && cached.updated_at === ticket.updated_at) ticket = {...cached,...ticket};
      previews.set(ticket.ticket_id, ticket);
      const expanded = preview.dataset.ticketId === ticket.ticket_id && Boolean(preview.querySelector('details')?.open);
      preview.replaceChildren();
      preview.dataset.ticketId = ticket.ticket_id;
      const details = make('details');
      details.open = expanded;
      const summary = make('summary', undefined, 'ticket-review-summary');
      summary.append(make('span', `Ticket details & earlier messages · #${ticket.ticket_id}`),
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
      // Put the latest message first so View reply does not bury it below history.
      for (const comment of [...(ticket.comments || [])].reverse()) {
        const block = make('section', undefined, 'ticket-preview-comment');
        const label = !comment.public ? 'Internal note' : comment.author_id && comment.author_id === ticket.requester_id ? 'Customer message' : 'Public message';
        block.append(make('strong', label), make('p', comment.body || ''));
        details.append(block);
      }
      if (ticket.coverage) details.append(make('p', ticket.coverage, 'ticket-review-help'));
      preview.append(details);
      if (ticket.coverage && !Array.isArray(ticket.comments)) preview.append(make('p',ticket.coverage,'ticket-review-help'));
      preview.hidden = false;
    }
    async function openView(ticket, expanded = false, fresh = false) {
      closeForSelection();
      const opened = Promise.resolve(openRunning(ticket.ticket_id));
      const view = current();
      // Switch first; saved history and live Zendesk reads must not hold the
      // operator in the inbox without feedback. Neither path generates a draft.
      showIdentity(fresh ? {...ticket, coverage:'Loading the latest ticket messages… Nothing will be sent.'}
        : previews.get(ticket.ticket_id) || ticket);
      try {
        const [data] = await Promise.all([fresh ? request({action:'read', ticket_id:ticket.ticket_id}) : null, opened]);
        if (!sameView(view)) return;
        if (fresh) {
          if (data.status !== 'finished' || data.ticket?.ticket_id !== ticket.ticket_id) {
            throw Error('The preview did not match this ticket. No draft was started.');
          }
          showIdentity(data.ticket);
        } else showIdentity(previews.get(ticket.ticket_id) || ticket);
      } catch (error) {
        if (!sameView(view)) return;
        showIdentity({...ticket, coverage:error.message || 'The latest messages could not load. No draft was started.'});
        if (preview.querySelector('details')) preview.querySelector('details').open = true;
      }
    }
    async function viewReply(ticket) {
      const version = ++replyVersion, before = current();
      dialog.close();
      replyTicket = null; replyDraft.disabled = true; replyDraft.textContent = 'Draft reply';
      document.querySelector('#ticket-reply-meta').textContent = `Ticket #${ticket.ticket_id}`;
      replyBody.replaceChildren(make('p','Loading the latest customer reply…'));
      replyStatus.textContent = 'Reading only. Nothing will be sent.';
      replyDialog.showModal();
      try {
        const data = await request({action:'read',ticket_id:ticket.ticket_id});
        const now = current();
        if (version !== replyVersion || !replyDialog.open) return;
        if (before.ticket !== now.ticket || before.version !== now.version || before.route !== now.route) throw Error('You switched conversations. Close this preview and open the intended reply again.');
        if (data.status !== 'finished' || data.ticket?.ticket_id !== ticket.ticket_id) throw Error('The reply did not match this ticket. Nothing was drafted.');
        replyTicket = data.ticket; previews.set(ticket.ticket_id,data.ticket);
        const message = data.ticket.latest_customer_message;
        if (!message || typeof message.body !== 'string' || message.author_id !== data.ticket.requester_id) throw Error('A customer reply could not be verified. Open the ticket in Zendesk to check it.');
        const date = message.created_at && new Date(message.created_at);
        document.querySelector('#ticket-reply-meta').textContent = [`Ticket #${ticket.ticket_id}`,data.ticket.requester_name,
          date && Number.isFinite(date.getTime()) ? date.toLocaleString() : ''].filter(Boolean).join(' · ');
        replyBody.replaceChildren(make('p',message.body || 'This message has no text. Open Zendesk to view any attachments.','ticket-reply-message'));
        if (message.truncated) replyBody.append(make('p','Long message shortened. Open Zendesk to read the rest.','ticket-review-help'));
        const link = make('a','Open full ticket in Zendesk');
        link.href = `https://opendoor.zendesk.com/agent/tickets/${ticket.ticket_id}`; link.target = '_blank'; link.rel = 'noopener noreferrer';
        replyBody.append(link);
        const saved = replyDrafted(ticket.ticket_id,data.ticket.incoming_id);
        replyDraft.textContent = saved ? 'View draft' : 'Draft reply';
        replyDraft.disabled = ticketBusy(ticket.ticket_id) || !activeStatus(data.ticket.status) || !data.ticket.incoming_id;
        replyStatus.textContent = saved ? 'A draft for this message is already saved.' : !data.ticket.incoming_id
          ? 'The latest public message is no longer an incoming requester reply. Refresh the inbox.'
          : 'Drafting prepares a customer reply and internal note. Nothing is sent.';
      } catch (error) {
        if (version !== replyVersion || !replyDialog.open) return;
        replyTicket = null; replyDraft.disabled = true;
        replyBody.replaceChildren(make('p',error.message || 'The customer reply could not load.'));
        replyStatus.textContent = 'Nothing was drafted or sent.';
      }
    }
    function refreshActions() {
      for (const row of list.querySelectorAll('[data-ticket-id]')) {
        const id = row.dataset.ticketId;
        const button = row.querySelector('[data-ticket-action="draft"]');
        const viewButton = row.querySelector('[data-ticket-action="view"]');
        const busy = ticketBusy(id), drafted = ticketDrafted(id);
        const reply = row.dataset.replyState === 'received';
        const draftedReply = reply && replyDrafted(id,row.dataset.incomingId);
        const checking = selecting && selectingTicket === id;
        viewButton.textContent = reply ? 'View reply' : 'View';
        viewButton.setAttribute('aria-label', `${reply ? 'View reply for' : 'View'} ticket ${id}`);
        viewButton.classList.toggle('secondary', !reply);
        viewButton.disabled = selecting;
        button.hidden = drafted && !reply && !busy && !checking;
        button.classList.toggle('secondary', reply);
        button.textContent = checking ? selectionLabel : busy ? 'Drafting…' : draftedReply ? 'View draft' : reply ? 'Draft reply' : 'Draft';
        button.disabled = selecting || busy || (drafted && !reply);
        button.setAttribute('aria-label', `${checking ? selectionLabel : busy ? 'Drafting' : draftedReply ? 'View draft for' : reply ? 'Draft reply for' : 'Draft'} ticket ${id}`);
        const activity = row.querySelector('[data-ticket-reply-status]');
        activity.textContent = reply ? 'Reply received' : row.dataset.replyState === 'unavailable' ? 'Reply check unavailable' : drafted && !busy ? 'Draft ready' : '';
        activity.hidden = !activity.textContent;
        activity.dataset.kind = reply ? 'reply' : row.dataset.replyState === 'unavailable' ? 'unavailable' : 'draft';
        row.classList.toggle('ticket-has-reply', reply);
        const updating = row.querySelector('[data-ticket-reply-updating]');
        updating.hidden = row.dataset.replyChecking !== 'true';
      }
    }
    async function refreshActivity(tickets, version) {
      if (!tickets.length) return;
      const ids = tickets.map(ticket => ticket.ticket_id);
      for (const id of ids) {
        const row = list.querySelector(`[data-ticket-id="${id}"]`);
        if (row) row.dataset.replyChecking = 'true';
      }
      refreshActions();
      let records = new Map();
      try {
        const data = await request({action:'activity', ticket_ids:ids});
        if (data.status !== 'finished' || !Array.isArray(data.tickets)
            || data.tickets.some(row => !ids.includes(row.ticket_id))
            || new Set(data.tickets.map(row => row.ticket_id)).size !== data.tickets.length) throw Error('Reply check unavailable');
        records = new Map(data.tickets.map(row => [row.ticket_id, row]));
      } catch {} // Unknown activity must not look like a confirmed reply.
      if (version !== listVersion || !visible()) return;
      for (const id of ids) {
        const row = list.querySelector(`[data-ticket-id="${id}"]`), record = records.get(id);
        if (row) {
          row.dataset.replyState = record?.available === true && typeof record.reply_received === 'boolean'
            ? record.reply_received ? 'received' : 'none' : 'unavailable';
          row.dataset.replyChecking = 'false';
          row.dataset.incomingId = record?.incoming_id ? String(record.incoming_id) : '';
          activities.set(id,{state:row.dataset.replyState,incomingId:row.dataset.incomingId,checkedAt:Date.now()});
        }
      }
      refreshActions();
    }
    async function choose(ticket, action = 'draft', fromReply = false) {
      if (selecting || !validId(ticket.ticket_id)) return;
      const row = list.querySelector(`[data-ticket-id="${ticket.ticket_id}"]`);
      const reply = action === 'reply-draft' || row?.dataset.replyState === 'received';
      if (action === 'view' && reply) return viewReply(ticket);
      if (hasEdits() && !confirmDiscard()) return;
      if (action === 'view') {
        const fresh = !(ticketBusy(ticket.ticket_id) || ticketDrafted(ticket.ticket_id));
        return openView(ticket, fresh, fresh);
      }
      if (reply && replyDrafted(ticket.ticket_id,ticket.incoming_id || row?.dataset.incomingId)) return openView(previews.get(ticket.ticket_id) || ticket);
      if (ticketBusy(ticket.ticket_id) || (!reply && ticketDrafted(ticket.ticket_id))) {
        refreshActions();
        return;
      }
      if (loading) {
        // An automatic list refresh must not swallow a click on an existing
        // row. Invalidate its late result; the selected ticket is reread below.
        ++listVersion; loading = false; queuedPage = page;
        refresh.disabled = false; next.disabled = !hasMore; previous.disabled = page === 1;
      }
      selecting = true;
      selectingTicket = ticket.ticket_id; selectionLabel = 'Checking draft…';
      if (fromReply) { replyDraft.disabled = true; replyStatus.textContent = 'Checking the latest reply and saved draft…'; }
      for (const button of list.querySelectorAll('button')) button.disabled = true;
      refreshActions();
      const before = current();
      let version = ++selectionVersion;
      const targetVisible = () => fromReply ? replyDialog.open : visible();
      status.textContent = `Checking for an existing draft for ticket #${ticket.ticket_id}…`;
      try {
        // Check durable state too: another tab or a just-finished run may have
        // completed since these inbox buttons were rendered. Fail closed.
        const existing = reply ? false : await checkExisting(ticket.ticket_id);
        const now = current();
        if (version !== selectionVersion || !targetVisible() || now.ticket !== before.ticket
            || now.version !== before.version || now.route !== before.route) {
          status.textContent = 'You changed conversations. No draft was started; choose the intended ticket again.';
          return;
        }
        if (existing || ticketBusy(ticket.ticket_id) || (!reply && ticketDrafted(ticket.ticket_id))) {
          status.textContent = `Ticket #${ticket.ticket_id} already has a draft or is drafting. Use View to open it.`;
          return;
        }
        const view = select(ticket.ticket_id);
        version = ++selectionVersion;
        selectionLabel = 'Reading…'; refreshActions();
        status.textContent = `Reading ticket #${ticket.ticket_id}… Nothing will be sent.`;
        const data = await request({action:'read', ticket_id:ticket.ticket_id});
        if (version !== selectionVersion || !sameView(view) || !targetVisible()) {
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
        if (reply) {
          if (!Number.isSafeInteger(data.ticket.incoming_id) || data.ticket.incoming_id <= 0) throw Error('The latest incoming requester reply could not be verified. Refresh the inbox; nothing was drafted.');
          const already = await checkExisting(ticket.ticket_id,data.ticket.incoming_id);
          if (version !== selectionVersion || !sameView(view) || !targetVisible()) return;
          previews.set(ticket.ticket_id,data.ticket);
          if (already || ticketBusy(ticket.ticket_id)) return openView(data.ticket);
        }
        showIdentity(data.ticket);
        status.textContent = `Ticket #${ticket.ticket_id} read. Preparing the draft only…`;
        // One explicit click prepares only this ticket. No queue auto-drafting.
        // Keep the inbox open and release its controls before drafting finishes.
        const pendingDraft = Promise.resolve(draft(ticket.ticket_id, data.review_id));
        if (reply) { closeForSelection(); const body = document.querySelector('.conversation-body'); if (body) body.scrollTop = 0; }
        void pendingDraft.catch(() => {
          if (visible() || sameView(view)) status.textContent = `Drafting ticket #${ticket.ticket_id} could not finish. Use View to check its saved result before retrying.`;
        });
      } catch (error) {
        status.textContent = error.message || 'The ticket could not load. Nothing was sent.';
        if (fromReply && replyDialog.open) replyStatus.textContent = status.textContent;
      } finally {
        selecting = false;
        selectingTicket = null;
        if (fromReply && replyDialog.open) replyDraft.disabled = !replyTicket || ticketBusy(ticket.ticket_id);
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
      const focusedAction = focusedBefore?.dataset.ticketAction;
      loading = true; refresh.disabled = next.disabled = previous.disabled = true;
      refreshActions();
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
        if (signature === nextSignature) { void refreshActivity(tickets, version); return; }
        list.replaceChildren();
        signature = nextSignature;
        for (const ticket of tickets) {
          const row = make('article', undefined, 'ticket-inbox-row');
          row.dataset.ticketId = ticket.ticket_id;
          const knownActivity = activities.get(ticket.ticket_id);
          if (knownActivity && Date.now() - knownActivity.checkedAt < 300000) { row.dataset.replyState = knownActivity.state; row.dataset.incomingId = knownActivity.incomingId || ''; }
          const details = make('div');
          const meta = make('p', undefined, 'ticket-inbox-meta');
          meta.append(make('strong', `#${ticket.ticket_id}`, 'ticket-inbox-number'), make('span', ` · ${ticket.status}`));
          details.append(meta,
            make('h3', ticket.subject || 'Subject unavailable'),
            make('p', [ticket.requester_name, ticket.requester_email].filter(Boolean).join(' · ') || 'Requester details load when opened', 'ticket-inbox-meta'));
          const activityLine = make('div', undefined, 'ticket-inbox-statusline');
          const activity = make('span', '', 'ticket-inbox-state');
          activity.dataset.ticketReplyStatus = ''; activity.setAttribute('role', 'status');
          const updating = make('span', 'Checking for updates…', 'ticket-inbox-updating');
          updating.dataset.ticketReplyUpdating = ''; updating.hidden = true; updating.setAttribute('role','status');
          activityLine.append(activity,updating); details.append(activityLine);
          const actions = make('div', undefined, 'ticket-inbox-actions');
          for (const [action, label] of [['view', 'View'], ['draft', 'Draft']]) {
            const button = make('button', label, action === 'view' ? 'secondary' : undefined);
            button.type = 'button'; button.dataset.ticketAction = action;
            button.setAttribute('aria-label', `${label} ticket ${ticket.ticket_id}`);
            button.addEventListener('click', () => choose(ticket, action));
            actions.append(button);
          }
          row.append(details, actions); list.append(row);
        }
        void refreshActivity(tickets, version);
      } catch (error) {
        if (version === listVersion && visible()) {
          list.replaceChildren(); signature = null;
          status.textContent = error.message || 'Could not refresh Zendesk. Old ticket choices were removed; refresh again.';
        }
      } finally {
        if (version === listVersion) loading = false;
        if (version === listVersion && visible()) {
          refresh.disabled = false; next.disabled = !hasMore; previous.disabled = page === 1;
          for (const button of list.querySelectorAll('button')) button.disabled = false;
          refreshActions();
          if (focusedTicket && [focusedBefore,document.body,dialog].includes(document.activeElement)) {
            (list.querySelector(`[data-ticket-id="${focusedTicket}"] [data-ticket-action="${focusedAction}"]`) || refresh).focus();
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
    document.querySelector('#ticket-reply-close').addEventListener('click', () => replyDialog.close());
    replyDialog.addEventListener('close', () => { if (!replyDialog.open) ++replyVersion; });
    replyDraft.addEventListener('click', () => { if (replyTicket) void choose(replyTicket,'reply-draft',true); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return; // Ignore an older close event after a rapid reopen.
      ++selectionVersion; ++listVersion; queuedPage = null;
      loading = false;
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
