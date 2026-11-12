/* Read-only picker. Ticket IDs come from connector records, never model prose. */
(function (root) {
  'use strict';
  function create({document, request, select, current, draft, hasEdits, confirmDiscard, ticketBusy = () => false, ticketDrafted = () => false, replyDrafted = () => false, checkExisting = async () => false, openRunning = () => {}}) {
    const dialog = document.querySelector('#ticket-inbox');
    const list = document.querySelector('#ticket-inbox-list');
    const status = document.querySelector('#ticket-inbox-status');
    const preview = document.querySelector('#ticket-review-identity');
    const incoming = document.querySelector('#ticket-incoming');
    const workspaceDraft = document.querySelector('#ticket-empty-draft');
    const workspaceStatus = document.querySelector('#ticket-draft-status');
    const liveStatus = document.querySelector('#ticket-live-status');
    const refresh = document.querySelector('#ticket-inbox-refresh');
    const next = document.querySelector('#ticket-inbox-next');
    const previous = document.querySelector('#ticket-inbox-previous');
    const replyDialog = document.querySelector('#ticket-reply');
    const replyBody = document.querySelector('#ticket-reply-body');
    const replyStatus = document.querySelector('#ticket-reply-status');
    const replyDraft = document.querySelector('#ticket-reply-draft');
    let replyVersion = 0, replyTicket = null;
    let listVersion = 0, selectionVersion = 0, page = 1, loading = false, selecting = false;
    let queuedPage = null, signature = null, hasMore = false;
    let selectingTicket = null, selectionLabel = '';
    const previews = new Map();
    const messageViews = new Map();
    const activities = new Map();
    let incomingSignature = null, lastRefresh = null, pendingRefresh = null;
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
      if (incoming) { incoming.hidden = true; incoming.replaceChildren(); delete incoming.dataset.ticketId; }
      if (workspaceStatus) { workspaceStatus.hidden = true; workspaceStatus.textContent = ''; }
      incomingSignature = null;
      if (liveStatus) { liveStatus.hidden = true; liveStatus.textContent = ''; }
    }
    function showIncoming(ticket) {
      if (!incoming) return;
      const signature = JSON.stringify([ticket.ticket_id, ticket.latest_customer_message,
        ticket.requester_id, ticket.requester_name, ticket.incoming_id, ticket.status]);
      // An unchanged poll must preserve focus, text selection and scroll.
      if (signature === incomingSignature) { refreshActions(); return; }
      incomingSignature = signature;
      incoming.hidden = true; incoming.replaceChildren(); delete incoming.dataset.ticketId;
      const message = ticket.latest_customer_message;
      if (!message || typeof message.body !== 'string' || !Number.isSafeInteger(ticket.requester_id)
          || message.author_id !== ticket.requester_id) return;
      incoming.dataset.ticketId = ticket.ticket_id;
      const remembered = messageViews.get(ticket.ticket_id);
      const messageId = message.id ?? ticket.incoming_id;
      const sameMessage = remembered && remembered.id === messageId && remembered.body === message.body;
      const state = sameMessage ? remembered : {id:messageId,body:message.body,manual:false};
      messageViews.set(ticket.ticket_id,state);
      while(messageViews.size>50)messageViews.delete(messageViews.keys().next().value);
      const details = make('details',undefined,'ticket-incoming-context');
      const summary = make('summary',undefined,'ticket-incoming-summary');
      summary.append(make('span',`Customer message · ${ticket.requester_name || 'Customer'}`,'ticket-incoming-summary-title'),
        make('span',message.body.replace(/\s+/g,' ').trim().slice(0,130) || 'Message has no text','ticket-incoming-excerpt'));
      summary.addEventListener('click',()=>{state.manual=true;queueMicrotask(()=>{state.open=details.open;});});
      details.addEventListener('toggle',()=>{state.open=details.open;});
      details.append(summary);
      const header = make('div', undefined, 'ticket-incoming-heading');
      const identity = make('div');
      const isIncoming = Boolean(ticket.incoming_id && ticket.incoming_id === message.id);
      identity.append(make('p', isIncoming ? 'CUSTOMER REPLY' : 'LATEST CUSTOMER MESSAGE', 'ticket-incoming-eyebrow'),
        make('h2', ticket.requester_name || 'Customer'));
      const date = message.created_at && new Date(message.created_at);
      identity.append(make('p', [`Ticket #${ticket.ticket_id}`, date && Number.isFinite(date.getTime())
        ? date.toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : 'Saved message preview'].filter(Boolean).join(' · '), 'ticket-incoming-meta'));
      const view = make('button', 'View full message', 'secondary'); view.type = 'button';
      view.addEventListener('click', () => { void viewReply(ticket); });
      header.append(identity, view);
      details.append(header, make('p', message.body || 'This message has no text. Open the full ticket to view attachments.', 'ticket-incoming-message'));
      if (message.truncated) details.append(make('p', 'Message shortened. View the full ticket in Zendesk for the rest.', 'ticket-review-help'));
      incoming.append(details);
      const footer = make('div', undefined, 'ticket-incoming-footer');
      const help=make('span', (isIncoming ? !replyDrafted(ticket.ticket_id, ticket.incoming_id) : !ticketDrafted(ticket.ticket_id))
        ? 'No draft for this message yet. Drafting never sends or posts.'
        : 'Saved customer message · Drafts are below. Nothing is sent by drafting.', 'ticket-review-help');
      help.dataset.incomingHelp='';footer.append(help);
      details.open=state.manual?Boolean(state.open):!(isIncoming?replyDrafted(ticket.ticket_id,ticket.incoming_id):ticketDrafted(ticket.ticket_id));
      if (activeStatus(ticket.status) && (isIncoming || !ticketDrafted(ticket.ticket_id))) {
        const button = make('button', 'Draft reply'); button.type = 'button'; button.dataset.incomingDraft = '';
        button.addEventListener('click', () => { void choose(ticket, isIncoming ? 'reply-draft' : 'draft', false, true); });
        footer.append(button);
      }
      incoming.append(footer); incoming.hidden = false;
      refreshActions();
    }
    function showIdentity(ticket, notice = '') {
      if (!validId(ticket?.ticket_id) || current().ticket !== ticket.ticket_id || current().route !== 'zendesk') return;
      const cached = previews.get(ticket.ticket_id);
      // Saved draft/history refreshes may still carry an older message preview.
      if (cached?.checked_at > (ticket.checked_at || 0)) ticket = cached;
      if (!Array.isArray(ticket.comments) && cached && cached.incoming_id === ticket.incoming_id && cached.updated_at === ticket.updated_at) ticket = {...cached,...ticket};
      previews.set(ticket.ticket_id, ticket);
      showIncoming(ticket);
      preview.replaceChildren();
      preview.dataset.ticketId = ticket.ticket_id;
      // Keep transient read feedback, not a second copy of the customer message
      // and ticket history. Full-ticket access remains in the message dialog.
      if (notice) preview.append(make('p', notice, 'ticket-review-help'));
      preview.hidden = !notice;
    }
    async function refreshCurrent(force = false) {
      if (document.hidden || selecting) return;
      const view = current();
      if (view.route !== 'zendesk' || !validId(view.ticket)) return;
      const key = `${view.ticket}:${view.version}`;
      if (pendingRefresh?.key === key) return pendingRefresh.promise;
      if (!force && lastRefresh?.key === key && Date.now() - lastRefresh.at < 15000) return;
      const cached = previews.get(view.ticket);
      lastRefresh = {key, at:Date.now()};
      const pending = {key};
      pendingRefresh = pending;
      pending.promise = (async () => {
        try {
          const data = await request({action:'read',ticket_id:view.ticket});
          if (pendingRefresh !== pending || !sameView(view) || document.hidden) return;
          // Do not overwrite a newer explicit read/draft that finished meanwhile.
          if (previews.get(view.ticket) !== cached) return;
          const message = data.ticket?.latest_customer_message;
          if (data.status !== 'finished' || data.ticket?.ticket_id !== view.ticket
              || (message != null && (typeof message.body !== 'string'
                || !Number.isSafeInteger(data.ticket.requester_id) || message.author_id !== data.ticket.requester_id))) {
            throw Error('The latest customer message could not be verified.');
          }
          showIdentity(data.ticket);
          if (liveStatus) {
            liveStatus.hidden = false;
            liveStatus.textContent = `Customer messages checked ${new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})} · Updates every 15 seconds. Drafts are unchanged.`;
          }
        } catch {
          if (pendingRefresh !== pending || !sameView(view) || document.hidden || previews.get(view.ticket) !== cached) return;
          if (liveStatus) {
            liveStatus.hidden = false;
            liveStatus.textContent = 'Customer-message refresh unavailable. Showing the last verified preview, if available; retrying every 15 seconds. Drafts are unchanged.';
          }
        } finally {
          if (pendingRefresh === pending) pendingRefresh = null;
        }
      })();
      return pending.promise;
    }
    async function openView(ticket, expanded = false, fresh = false) {
      closeForSelection();
      const opened = Promise.resolve(openRunning(ticket.ticket_id));
      const view = current();
      // Switch first; saved history and live Zendesk reads must not hold the
      // operator in the inbox without feedback. Neither path generates a draft.
      showIdentity(previews.get(ticket.ticket_id) || ticket,
        fresh ? 'Loading the latest ticket messages… Nothing will be sent.' : '');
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
        showIdentity(ticket, error.message || 'The latest messages could not load. No draft was started.');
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
        if (current().ticket === ticket.ticket_id) showIdentity(data.ticket);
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
      if (workspaceDraft) workspaceDraft.disabled = selecting || ticketBusy(current().ticket);
      const messageTicket=previews.get(incoming?.dataset.ticketId),context=incoming?.querySelector('.ticket-incoming-context');
      if(messageTicket&&context){
        const state=messageViews.get(messageTicket.ticket_id);
        const matched=messageTicket.incoming_id&&messageTicket.incoming_id===messageTicket.latest_customer_message?.id;
        const ready=matched?replyDrafted(messageTicket.ticket_id,messageTicket.incoming_id):ticketDrafted(messageTicket.ticket_id);
        incoming.dataset.draftReady=String(ready);
        if(state&&!state.manual)context.open=!ready;
        const help=incoming.querySelector('[data-incoming-help]');
        if(help){const text=ready?'Saved customer message · Drafts are below. Nothing is sent by drafting.':matched&&ticketDrafted(messageTicket.ticket_id)?'New customer reply · Existing drafts have not been updated. Drafting never sends or posts.':'No draft for this message yet. Drafting never sends or posts.';if(help.textContent!==text)help.textContent=text;}
      }
      const inlineDraft = incoming?.querySelector('[data-incoming-draft]');
      if (inlineDraft) {
        const id = incoming.dataset.ticketId, ticket = previews.get(id);
        const saved = ticket && replyDrafted(id, ticket.incoming_id);
        inlineDraft.textContent = ticketBusy(id) ? 'Drafting…' : saved ? 'View draft' : 'Draft reply';
        inlineDraft.disabled = selecting || ticketBusy(id);
      }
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
    async function choose(ticket, action = 'draft', fromReply = false, fromTicket = false) {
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
      let currentView = before;
      let version = ++selectionVersion;
      const targetVisible = () => fromTicket ? current().ticket === ticket.ticket_id
        && current().route === 'zendesk' : fromReply ? replyDialog.open : visible();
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
          if (fromTicket) return openView(previews.get(ticket.ticket_id) || ticket);
          return;
        }
        const view = select(ticket.ticket_id);
        currentView = view;
        // Selection clears the preceding conversation, including this card.
        if (fromTicket) showIdentity(ticket);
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
          if (fromTicket) showIdentity(data.ticket);
          list.querySelector(`[data-ticket-id="${ticket.ticket_id}"]`)?.remove();
          signature = null;
          status.textContent = `Ticket #${ticket.ticket_id} is no longer active. Removed from this inbox; no draft was started.`;
          if (fromTicket && workspaceStatus) { workspaceStatus.textContent = status.textContent; workspaceStatus.hidden = false; }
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
        // Only drafting from the message preview or ticket workspace moves to
        // the draft. Inbox Draft reply stays in the picker, just like Draft.
        if (reply && (fromReply || fromTicket)) { closeForSelection(); const body = document.querySelector('.conversation-body'); if (body) body.scrollTop = 0; }
        void pendingDraft.catch(() => {
          if (visible() || sameView(view)) status.textContent = `Drafting ticket #${ticket.ticket_id} could not finish. Use View to check its saved result before retrying.`;
        });
      } catch (error) {
        status.textContent = error.message || 'The ticket could not load. Nothing was sent.';
        if (fromReply && replyDialog.open) replyStatus.textContent = status.textContent;
        if (fromTicket && incoming?.dataset.ticketId === ticket.ticket_id) {
          incoming.querySelector('[data-incoming-help]').textContent = status.textContent;
        }
        if (fromTicket && sameView(currentView) && workspaceStatus) {
          workspaceStatus.textContent = status.textContent; workspaceStatus.hidden = false;
        }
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
    async function refreshIfVisible() {
      await Promise.all([
        visible() && !loading && !selecting ? load(page) : null,
        refreshCurrent(true),
      ]);
    }
    document.querySelector('#ticket-inbox-open').addEventListener('click', () => {
      if (!dialog.open) dialog.showModal();
      // Never reopen cached actionable rows after work done in Zendesk.
      list.replaceChildren(); signature = null;
      status.textContent = 'Refreshing the current Zendesk inbox…';
      void load(1);
    });
    document.querySelector('#ticket-inbox-close').addEventListener('click', () => dialog.close());
    workspaceDraft?.addEventListener('click', () => {
      const view = current();
      if (view.route !== 'zendesk' || !validId(view.ticket)) return;
      if (workspaceStatus) workspaceStatus.hidden = true;
      const ticket = previews.get(view.ticket) || {ticket_id:view.ticket};
      void choose(ticket, ticket.incoming_id ? 'reply-draft' : 'draft', false, true);
    });
    document.querySelector('#ticket-reply-close').addEventListener('click', () => replyDialog.close());
    document.querySelector('#ticket-view-message')?.addEventListener('click', () => {
      const view = current();
      if (view.route === 'zendesk' && validId(view.ticket)) void viewReply({ticket_id:view.ticket});
    });
    replyDialog.addEventListener('close', () => { if (!replyDialog.open) ++replyVersion; });
    replyDraft.addEventListener('click', () => { if (replyTicket) void choose(replyTicket,'reply-draft',true); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return; // Ignore an older close event after a rapid reopen.
      ++selectionVersion; ++listVersion; queuedPage = null;
      loading = false;
      // The selected ticket keeps refreshing after the inbox closes.
    });
    root.setInterval(refreshIfVisible, 15000);
    root.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    refresh.addEventListener('click', () => load(page));
    next.addEventListener('click', () => load(page + 1));
    previous.addEventListener('click', () => load(Math.max(1, page - 1)));
    return {clear, showIdentity, restoreIdentity:number => {
      if (previews.has(number)) showIdentity(previews.get(number));
    }, load, choose, refreshIfVisible, refreshCurrent, refreshActions};
  }
  root.TicketReview = {create};
})(typeof window === 'undefined' ? globalThis : window);
