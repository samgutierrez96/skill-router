/* Read-only picker. Ticket IDs come from connector records, never model prose. */
(function (root) {
  'use strict';
  function create({document, request, select, current, draft, hasEdits, confirmDiscard, ticketBusy = () => false, ticketQueued = () => false, ticketWorkLabel = () => 'Working…', ticketDrafted = () => false, replyDrafted = () => false, checkExisting = async () => false, openRunning = () => {}, onMessageState = () => {}, onFreshMessage = () => {}, onTicketStatus = () => {}, ticketStatus = () => null, threadRail = null}) {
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
    let listVersion = 0, page = 1, loading = false;
    let queuedPage = null, signature = null, hasMore = false;
    const previews = new Map();
    const pendingTicketReads = new Map();
    const freshConversations = new Map();
    const messageViews = new Map();
    const opshubViews = new Map();
    const relatedIds = new Map(), relatedViews = new Map();
    const activities = new Map();
    const draftFailures = new Map();
    let messageReadLimitedUntil = 0;
    function messageReadLimitError() {
      const error = Error('Zendesk message reads are paused until its reported retry time. Saved drafts are unchanged.');
      error.errorKind = 'rate_limited';
      error.retryAfter = Math.max(1,Math.ceil((messageReadLimitedUntil-Date.now())/1000));
      return error;
    }
    let incomingSignature = null, lastRefresh = null, pendingRefresh = null;
    // The rail renders one ticket at a time: the active conversation's owner.
    let railTicket = null, railState = null;
    // The rail needs roughly a third of the window; below that the same chain
    // renders in place, which is the surface narrow windows always had.
    const wideEnough = () => Boolean(threadRail && root.matchMedia?.('(min-width:1200px)')?.matches);
    let placedWide = null, placementTimer = null;
    const activeStatus = value => ['new','open','pending','hold'].includes(value);
    // The server resolves which Zendesk user records are the requester's own
    // side of the thread (a merged duplicate record can author the customer's
    // message). Fall back to strict equality for an older saved read.
    const customerAuthor = (ticket, authorId) => Boolean(ticket && Number.isSafeInteger(authorId) && authorId > 0
      && (Array.isArray(ticket.customer_author_ids) && ticket.customer_author_ids.length
        ? ticket.customer_author_ids.includes(authorId) : authorId === ticket.requester_id));
    function draftBlocker(ticket) {
      // A sidebar badge describes assignment, not the fresh draft decision.
      if (ticket?.ownership === 'elsewhere' && ticket.draft_allowed !== true
          && (ticket.draft_allowed === false || ticket.checked_at || ticket.latest_customer_message)) {
        return ticket.draft_blocker || 'Assigned elsewhere · Viewing only. Refresh to verify drafting access.';
      }
      return ticket?.draft_allowed === false ? ticket.draft_blocker || 'Assignment could not be verified. Check Zendesk before drafting.' : '';
    }
    const visible = () => dialog.open && !document.hidden;
    function flushQueued() {
      if (queuedPage === null || loading || !visible()) return;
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
    // Saved-history hydration recreates preview objects without changing the
    // evidence. Only an actual preview revision may supersede an in-flight
    // message read, not a new JavaScript object for the same saved snapshot.
    const previewRevision = ticket => JSON.stringify(ticket && [
      ticket.ticket_id, ticket.checked_at, ticket.evidence_fingerprint,
      ticket.requester_id, ticket.customer_author_ids, ticket.requester_name,
      ticket.requester_email, ticket.requester_phone, ticket.latest_customer_message,
      ticket.incoming_id, ticket.updated_at, ticket.status, ticket.subject,
      ticket.channel, ticket.ownership, ticket.draft_allowed, ticket.draft_blocker,
      ticket.comments, ticket.omitted_comments,
    ]);
    const conversationLoading = ticket => Boolean(!Array.isArray(ticket.comments)
      && pendingRefresh?.loading && pendingRefresh.key === `${ticket.ticket_id}:${current().version}`);
    function readTicket(number) {
      // A visible message and a draft preflight may need the same ticket at
      // once. Share only the in-flight read, never a settled approval snapshot.
      if (pendingTicketReads.has(number)) return pendingTicketReads.get(number);
      if (Date.now() < messageReadLimitedUntil) return Promise.reject(messageReadLimitError());
      const pending = Promise.resolve().then(()=>request({action:'read',ticket_id:number})).then(data=>{
        // Only a new, exact-ticket connector read can invalidate the status
        // cache. Re-rendering saved previews must never trigger another read.
        if(data.status==='finished'&&data.ticket?.ticket_id===number
            &&['new','open','pending','hold','solved','closed'].includes(data.ticket.status)){
          freshConversations.delete(number);freshConversations.set(number,data.ticket);
          while(freshConversations.size>30)freshConversations.delete(freshConversations.keys().next().value);
          onTicketStatus(data.ticket);
        }
        return data;
      }).catch(error=>{
        if (error.errorKind === 'rate_limited') messageReadLimitedUntil = Math.max(messageReadLimitedUntil,
          Date.now() + Math.max(1000,(Number(error.retryAfter)||60)*1000));
        throw error;
      });
      pendingTicketReads.set(number,pending);
      const settled = () => {
        if (pendingTicketReads.get(number) === pending) pendingTicketReads.delete(number);
      };
      // Cleanup observes (and handles) rejection without wrapping/delaying the
      // response consumed by existing message freshness guards.
      pending.then(settled,settled);
      return pending;
    }
    function closeForSelection() {
      dialog.close();
      replyDialog.close();
      // The picker may have opened from a history drawer or expanded sidebar.
      // Close compact overlays, but retain wide-window ticket navigation.
      root.SidebarNavigation?.dismiss?.();
    }
    function clear({nextTicket = null} = {}) {
      const keepFrame = validId(nextTicket) && threadRail?.rail
        && (!threadRail.rail.hidden || threadRail.toggle?.hidden === false);
      preview.hidden = true;
      preview.replaceChildren();
      delete preview.dataset.ticketId;
      delete preview.dataset.loadingTicket;
      if (incoming) { incoming.hidden = true; incoming.replaceChildren(); delete incoming.dataset.ticketId; delete incoming.dataset.messageState; }
      if (workspaceStatus) { workspaceStatus.hidden = true; workspaceStatus.textContent = ''; delete workspaceStatus.dataset.assignmentBlocker; }
      incomingSignature = null;
      if (liveStatus) { liveStatus.hidden = true; liveStatus.textContent = ''; }
      railTicket = null;
      if (keepFrame) {
        // Retain geometry only, never the previous ticket's conversation or
        // link. The next verified read owns this neutral loading surface.
        threadRail.clear();
        const showLoading = threadRail.showLoading || threadRail.show;
        showLoading({title:`Ticket #${nextTicket}`,sub:'Loading conversation…',
          status:'Reading only. No messages will be sent.',href:''});
        const loading = make('p','Loading this ticket’s conversation…','ticket-review-help');
        loading.setAttribute('role','status');
        loading.dataset.ticketConversationLoading = nextTicket;
        threadRail.scroll.append(loading);
      } else threadRail?.hide?.();
    }
    const opshubKey = ticket => JSON.stringify([ticket.ticket_id,ticket.requester_id,
      (ticket.requester_email || '').trim().toLowerCase(),ticket.requester_phone || '']);
    const opshubPhone = value => {
      const phone = (value || '').replace(/[\s().-]/g,'');
      return /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : '';
    };
    const relatedKey = ticket => JSON.stringify([opshubKey(ticket),relatedIds.get(ticket.ticket_id) || []]);
    function setRelatedTickets(number, ids) {
      if (!validId(number) || current().ticket !== number || current().route !== 'zendesk') return;
      const selected=[...new Set((Array.isArray(ids)?ids:[]).filter(id=>validId(id)&&id!==number))].slice(0,3).sort();
      const changed=JSON.stringify(relatedIds.get(number)||[])!==JSON.stringify(selected);
      relatedIds.set(number,selected);
      while (relatedIds.size>50) relatedIds.delete(relatedIds.keys().next().value);
      const ticket=previews.get(number);
      if (ticket) {
        if (changed) showIncoming(ticket);
        if (selected.length) void loadRelated(ticket);
      }
    }
    async function loadRelated(ticket, force=false) {
      const ids=relatedIds.get(ticket.ticket_id) || [], key=relatedKey(ticket), view=current();
      const previous=relatedViews.get(key);
      if (!ids.length || previous?.status==='loading' || !sameView(view) || view.ticket!==ticket.ticket_id) return;
      if (!force && previous && (previous.status!=='connected' || Date.now()-previous.at<60000)) return;
      const pending={...previous,status:'loading',message:'Loading linked ticket history…'};
      relatedViews.set(key,pending); showIncoming(ticket);
      try {
        const data=await request({action:'related-threads',ticket_id:ticket.ticket_id,related_ticket_ids:ids});
        if (!sameView(view) || relatedViews.get(key)!==pending || key!==relatedKey(previews.get(view.ticket)||ticket)) return;
        const validMessage=message=>message && message.public===true && Number.isSafeInteger(message.id)&&message.id>0
          && Number.isSafeInteger(message.author_id)&&message.author_id>0 && typeof message.body==='string'&&message.body.length<=6000;
        if (data.status!=='finished' || data.read_only!==true || data.ticket_id!==ticket.ticket_id
            || data.requester_id!==ticket.requester_id
            || data.requester_email!==(ticket.requester_email||'').trim().toLowerCase()
            || data.requester_phone!==opshubPhone(ticket.requester_phone)
            || JSON.stringify(data.related_ticket_ids)!==JSON.stringify(ids)
            || !Array.isArray(data.tickets) || !Array.isArray(data.unavailable)
            || data.tickets.length+data.unavailable.length!==ids.length
            || new Set([...data.tickets,...data.unavailable].map(row=>row?.ticket_id)).size!==ids.length
            || [...data.tickets,...data.unavailable].some(row=>!ids.includes(row?.ticket_id))
            || data.tickets.some(row=>row.read_only!==true || !Number.isSafeInteger(row.requester_id)||row.requester_id<=0
              || !Array.isArray(row.comments)||row.comments.length>12||!row.comments.every(validMessage)
              || !Array.isArray(row.customer_author_ids)||row.customer_author_ids.length!==1||row.customer_author_ids[0]!==row.requester_id)) {
          throw Error('Linked history did not match this ticket and requester. No history was connected.');
        }
        relatedViews.set(key,{status:data.unavailable.length?'unavailable':'connected',at:Date.now(),data});
      } catch (error) {
        if (sameView(view) && relatedViews.get(key)===pending) relatedViews.set(key,
          {status:'unavailable',at:Date.now(),message:error.message || 'Linked ticket history is unavailable.'});
      } finally {
        if (relatedViews.get(key)===pending) relatedViews.delete(key);
        while (relatedViews.size>30) relatedViews.delete(relatedViews.keys().next().value);
        if (sameView(view)) showIncoming(previews.get(view.ticket)||ticket);
      }
    }
    async function loadOpshub(ticket, force = false) {
      const key = opshubKey(ticket), previous = opshubViews.get(key), view = current();
      if (document.hidden || previous?.status === 'loading' || !sameView(view) || view.ticket !== ticket.ticket_id
          || opshubKey(previews.get(ticket.ticket_id) || ticket) !== key) return;
      // Recover temporary connector failures through this ticket's existing
      // refreshes, not a new timer or workflow turn. Identity/auth blockers never
      // retry, and two backed-off retries cannot become an endless read loop.
      if (!force && previous && (previous.status === 'connected'
          ? Date.now() - previous.at < 60000
          : !previous.retryAt || Date.now() < previous.retryAt)) return;
      const pending = {...previous,status:'loading',message:'Reading OpsHub texts… No messages will be sent.'};
      opshubViews.set(key,pending); showIncoming(previews.get(ticket.ticket_id) || ticket);
      try {
        const data = await request({action:'opshub-thread',ticket_id:ticket.ticket_id});
        if (!sameView(view) || opshubViews.get(key) !== pending) return;
        const latest = previews.get(ticket.ticket_id) || ticket;
        if (key !== opshubKey(latest) || data.status !== 'finished' || data.ticket_id !== ticket.ticket_id
            || data.requester_id !== ticket.requester_id
            || data.requester_email !== (ticket.requester_email || '').trim().toLowerCase()
            || data.requester_phone !== opshubPhone(ticket.requester_phone)) {
          throw Error('The OpsHub response did not match this ticket’s requester. No texts were connected.');
        }
        const connected = data.connection_status === 'connected';
        if (connected && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.customer_id)
            || !Array.isArray(data.messages) || data.messages.length > 12 || data.messages.some(message => !message
            || message.source !== 'opshub' || typeof message.id !== 'string' || typeof message.body !== 'string'
            || !['inbound','outbound'].includes(message.direction)
            || (message.direction === 'outbound' && !['sent','delivered','read'].includes(message.delivery_status))
            || !Number.isFinite(Date.parse(message.created_at))))) throw Error('OpsHub returned unverified message data. No texts were connected.');
        opshubViews.set(key,{status:connected?'connected':'unavailable',at:Date.now(),data:connected?data:null,
          message:typeof data.message === 'string' ? data.message : 'OpsHub texts could not be connected.'});
      } catch (error) {
        if (sameView(view) && opshubViews.get(key) === pending) {
          const failures = force ? 1 : (previous?.failures || 0) + 1;
          const retryable = ['unavailable','rate_limited'].includes(error.errorKind) || error.name === 'TypeError';
          const delay = [15000,60000][failures - 1];
          const retryAt = retryable && delay ? Date.now() + Math.max(delay,(Number(error.retryAfter) || 0) * 1000) : null;
          opshubViews.set(key,{status:'unavailable',at:Date.now(),failures,retryAt,
            message:'OpsHub history unavailable. ' + (error.message || 'Zendesk messages and drafts are unchanged.')
              + (retryAt ? ' Retrying automatically while this ticket is open.' : '')});
        }
      } finally {
        if (opshubViews.get(key) === pending) opshubViews.delete(key);
        while (opshubViews.size > 30) opshubViews.delete(opshubViews.keys().next().value);
        const now = current();
        if (now.ticket === ticket.ticket_id && now.route === 'zendesk') showIncoming(previews.get(now.ticket) || ticket);
      }
    }
    function conversationMessages(ticket) {
      // Only connector-provided public comments belong in the conversation.
      // Draft text, private notes and model output are never delivery evidence
      // and never enter this chain.
      const messages = [], seen = new Set();
      for (const comment of Array.isArray(ticket.comments) ? ticket.comments : []) {
        if (!comment || comment.public !== true || typeof comment.body !== 'string'
            || !Number.isSafeInteger(comment.author_id) || comment.author_id <= 0) continue;
        if (comment.id != null && seen.has(comment.id)) continue;
        if (comment.id != null) seen.add(comment.id);
        messages.push(comment);
      }
      const latest = ticket.latest_customer_message;
      if (latest && typeof latest.body === 'string' && customerAuthor(ticket, latest.author_id)) {
        const index = messages.findIndex(comment => latest.id != null && comment.id === latest.id);
        if (index >= 0) messages[index] = latest;
        // The latest requester message may precede the bounded recent comments.
        else messages.unshift(latest);
      }
      for (const history of relatedViews.get(relatedKey(ticket))?.data?.tickets || []) {
        const ids=new Set();
        for (const comment of history.comments) {
          if (ids.has(comment.id)) continue;
          ids.add(comment.id);
          messages.push({...comment,history_ticket_id:history.ticket_id,history_status:history.status,
            history_customer:customerAuthor(history,comment.author_id),history_requester_name:history.requester_name});
        }
      }
      const texts = opshubViews.get(opshubKey(ticket))?.data?.messages || [];
      // Group likely mirror copies for DISPLAY only. Require complete exact text,
      // the same side of this verified customer's thread, timestamps within one
      // minute and an unambiguous one-to-one cross-system match. Never collapse
      // same-source repeats or turn presentation grouping into delivery evidence.
      const body = message => message.body.replace(/\r\n?/g,'\n').trim();
      const matches = messages.map(message => texts.filter(text => {
        const a=Date.parse(message.created_at),b=Date.parse(text.created_at);
        return !message.history_ticket_id && !message.truncated && !text.truncated && body(message) && body(message)===body(text)
          && customerAuthor(ticket,message.author_id)===(text.direction==='inbound')
          && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=60000;
      }));
      const used = new Set();
      const grouped = messages.map((message,index) => {
        const [text] = matches[index];
        if (matches[index].length!==1 || matches.filter(rows=>rows.includes(text)).length!==1) return message;
        used.add(text);
        // Zendesk stays primary so the exact reply-target ID/body/tag survives.
        // Retain both original namespaced IDs without changing either record.
        return {...message,displaySources:['zendesk','opshub'],displayRecords:[
          {source:'zendesk',id:message.id,created_at:message.created_at},
          {source:'opshub',id:text.id,created_at:text.created_at}]};
      });
      return [...grouped,...texts.filter(text=>!used.has(text))]
        .sort((a,b)=>(Date.parse(a.created_at) || 0)-(Date.parse(b.created_at) || 0));
    }
    function messageBubble(ticket, message) {
      const opshub = message.source === 'opshub';
      const historical = Boolean(message.history_ticket_id);
      const customer = opshub ? message.direction === 'inbound' : historical ? message.history_customer : customerAuthor(ticket, message.author_id);
      const bubble = make('li', undefined, `ticket-chat-message ${customer ? 'ticket-chat-customer' : 'ticket-chat-reply'}`);
      if (message.id != null) bubble.dataset.messageId = message.id;
      bubble.dataset.messageSource = opshub ? 'opshub' : 'zendesk';
      bubble.dataset.messageSources = (message.displaySources || [bubble.dataset.messageSource]).join(' ');
      if (!opshub) bubble.dataset.ticketId=message.history_ticket_id || ticket.ticket_id;
      if (message.displayRecords) bubble.dataset.messageRecords = JSON.stringify(message.displayRecords);
      const meta = make('div', undefined, 'ticket-chat-meta');
      // A non-requester author is not necessarily the current operator or even
      // an employee. Do not invent a name, role, delivery status or “You” label.
      const source = make(historical?'a':'span',historical ? `Zendesk #${message.history_ticket_id} · ${message.history_status || 'History'}`
        : message.displaySources ? 'Zendesk · OpsHub SMS' : opshub ? 'OpsHub · SMS' : 'Zendesk','ticket-chat-source');
      if (historical) {
        source.href=`https://opendoor.zendesk.com/agent/tickets/${message.history_ticket_id}`;
        source.target='_blank';source.rel='noopener noreferrer';
        source.title='Historical conversation · Read only. The current reply target is unchanged.';
      }
      if (message.displaySources) source.title='Matching text from both sources, shown once. Original message records are unchanged.';
      meta.append(make('span', opshub && message.sender_name ? message.sender_name
        : customer ? (historical ? message.history_requester_name : ticket.requester_name) || 'Customer' : 'Public reply'),source);
      const date = message.created_at && new Date(message.created_at);
      if (date && Number.isFinite(date.getTime())) {
        const time = make('time', date.toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}));
        time.dateTime = date.toISOString(); meta.append(time);
      }
      bubble.append(meta, make('p', message.body || 'No message text · Attachments may be available in Zendesk.', 'ticket-chat-text'));
      if (!opshub && !historical && message.id != null && message.id === ticket.latest_customer_message?.id && customer) bubble.append(make('span', 'Replying to this Zendesk message', 'ticket-chat-latest'));
      if (message.truncated) {
        const full = make('p', 'Message shortened · ', 'ticket-chat-full');
        const link = make('a', opshub ? 'Read the rest in OpsHub' : 'Read the rest in Zendesk');
        link.href = opshub ? `https://opshub.apps.opendoor.com/customers/${opshubViews.get(opshubKey(ticket)).data.customer_id}`
          : `https://opendoor.zendesk.com/agent/tickets/${message.history_ticket_id || ticket.ticket_id}`;
        link.target = '_blank'; link.rel = 'noopener noreferrer'; full.append(link); bubble.append(full);
      }
      return bubble;
    }
    function showConversation(ticket, state, options = {}) {
      const rail = options.rail === true;
      const chain = make('section', undefined, 'ticket-chat');
      // The rail's own region already names this surface; only the in-place
      // chain needs a label of its own.
      if (!rail) chain.setAttribute('aria-label', 'Customer conversation');
      const messages = conversationMessages(ticket);
      if (!messages.length) {
        chain.append(make('p', 'No public messages were retrieved in this preview. Private comments and other channels are not shown here.', 'thread-chat-empty'));
      }
      // The rail scrolls, so the whole retrieved conversation stays in one
      // list. The narrower in-place fallback keeps its earlier-messages fold.
      const earlier = rail ? [] : messages.slice(0, -3);
      if (earlier.length) {
        const history = make('details', undefined, 'ticket-chat-earlier');
        history.open = Boolean(state.earlierOpen);
        history.append(make('summary', `Earlier messages (${earlier.length})`));
        history.querySelector('summary').addEventListener('click', () => {
          // Remember the activation immediately: the native toggle event can
          // arrive after a polling read has already rebuilt this element.
          state.earlierOpen = !history.open;
        });
        const list = make('ol', undefined, 'ticket-chat-list');
        list.append(...earlier.map(message => messageBubble(ticket, message))); history.append(list);
        history.addEventListener('toggle', () => { state.earlierOpen = history.open; });
        chain.append(history);
      }
      const recent = make('ol', undefined, 'ticket-chat-list');
      recent.append(...(rail ? messages : messages.slice(-3)).map(message => messageBubble(ticket, message))); chain.append(recent);
      const linked = opshubViews.get(opshubKey(ticket));
      const history=relatedViews.get(relatedKey(ticket));
      const coverage = make('p', `${Array.isArray(ticket.comments) ? 'Recent public messages from Zendesk'
        : conversationLoading(ticket) ? 'Saved customer message · Loading earlier messages…'
          : 'Latest customer message only · Earlier messages unavailable'}${history?.data?.tickets.length ? ' + linked ticket history' : ''}${linked?.data ? ' + OpsHub SMS' : ''} · Drafts and internal notes are not shown.${ticket.omitted_comments > 0 || linked?.data?.omitted_messages > 0 || history?.data?.tickets.some(row=>row.omitted_comments>0||row.partial) ? ' Some earlier history is not included.' : ''} Other channels are not included.`, 'ticket-chat-coverage');
      if (conversationLoading(ticket)) { coverage.dataset.conversationLoading = ''; coverage.setAttribute('role','status'); }
      chain.append(coverage);
      const connection = make('div',undefined,'ticket-chat-connection');
      // The normal path has no connection button. Only failed/unresolved reads
      // offer an explicit retry; successful history joins the chain by itself.
      if (linked?.status === 'unavailable') {
        const retry = make('button','Retry OpsHub history','secondary'); retry.type='button';
        retry.addEventListener('click',()=>{void loadOpshub(ticket,true);}); connection.append(retry);
      }
      const checked = linked?.data?.checked_at && new Date(linked.data.checked_at * 1000);
      const checkedCopy = checked && Number.isFinite(checked.getTime())
        ? ` OpsHub checked ${checked.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.` : '';
      const canMatch = Boolean(ticket.requester_email || opshubPhone(ticket.requester_phone));
      const outcome = make('span', linked?.status === 'connected' ? checkedCopy.trim()
        : linked?.message || (canMatch ? 'Loading OpsHub history…' : 'OpsHub history needs a verified customer email or phone.'),'ticket-chat-coverage');
      outcome.setAttribute('role','status');
      connection.append(outcome);
      if (linked?.data?.unverified_messages) connection.append(make('span','Some messages had unverified direction, time or delivery and were not included.','ticket-chat-coverage'));
      chain.append(connection);
      if ((relatedIds.get(ticket.ticket_id)||[]).length) {
        const details=make('div',undefined,'ticket-chat-connection');
        details.dataset.relatedHistory='';
        if (history?.status==='unavailable') {
          const retry=make('button','Retry linked history','secondary');retry.type='button';
          retry.addEventListener('click',()=>{void loadRelated(ticket,true);});details.append(retry);
        }
        const labels=(history?.data?.tickets || []).map(row=>`#${row.ticket_id} (${row.status || 'history'})`);
        const text=make('span',labels.length ? `Linked history: ${labels.join(', ')}. Read only; replying on #${ticket.ticket_id}.`
          : history?.message || 'Loading linked ticket history…','ticket-chat-coverage');
        text.setAttribute('role','status');details.append(text);
        for (const row of history?.data?.unavailable || []) details.append(make('span',`#${row.ticket_id}: ${row.message}`,'ticket-chat-coverage'));
        chain.append(details);
      }
      return chain;
    }
    function railHeader(ticket) {
      const messages = conversationMessages(ticket), linked = opshubViews.get(opshubKey(ticket));
      return {title:`Ticket #${ticket.ticket_id}`,
        sub:[ticket.requester_name || 'Customer',
          `${messages.length} retrieved ${messages.length === 1 ? 'message' : 'messages'}`,
          conversationLoading(ticket) ? 'Loading conversation…' : ''].filter(Boolean).join(' · '),
        status: linked?.status === 'connected' ? 'OpsHub texts connected'
          : typeof linked?.message === 'string' ? linked.message
          : 'Read-only conversation. Drafts and internal notes are not shown.',
        href:`https://opendoor.zendesk.com/agent/tickets/${ticket.ticket_id}`};
    }
    // Place an already-built chain into the rail. The conversation itself is
    // built once, so wide and narrow windows cannot drift apart.
    function placeThreadRail(ticket, chain) {
      if (!threadRail) return;
      const scroll = threadRail.scroll;
      const previous = scroll.firstElementChild;
      const owner = JSON.stringify([ticket.ticket_id, ticket.requester_id]);
      chain.dataset.threadOwner = owner;
      const top = scroll.scrollTop;
      const reading = previous?.dataset.threadOwner === owner &&
        scroll.scrollHeight - scroll.clientHeight - top > 2;
      // Capture before replacing the list: linked history and SMS can arrive
      // above the visible message, so a raw scroll offset alone isn't enough.
      const key = row => JSON.stringify([row.dataset.messageSource, row.dataset.ticketId, row.dataset.messageId]);
      const edge = reading && scroll.getBoundingClientRect().top;
      const anchor = reading && [...previous.querySelectorAll('[data-message-id]')]
        .find(row => row.getBoundingClientRect().bottom > edge);
      const offset = anchor && anchor.getBoundingClientRect().top - edge;
      threadRail.show(railHeader(ticket));
      scroll.replaceChildren(chain);
      if (!reading) {
        scroll.scrollTop = scroll.scrollHeight;
        return;
      }
      const match = anchor && [...chain.querySelectorAll('[data-message-id]')].find(row => key(row) === key(anchor));
      scroll.scrollTop = match
        ? scroll.scrollTop + match.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset
        : top;
    }
    // The narrow drawer is opened by hand, so the surface is built at that
    // moment instead of being populated behind a closed control.
    function refreshRail() {
      const ticket = railTicket ? previews.get(railTicket) : null;
      if (!ticket || !threadRail) return;
      placeThreadRail(ticket, showConversation(ticket, railState || {}, {rail:true}));
    }
    function missingMessageReason(ticket) {
      const pause = ' Automatic drafting is paused until an incoming requester message can be verified.';
      if (!Number.isSafeInteger(ticket.requester_id) || ticket.requester_id <= 0) {
        return 'Ticket details loaded, but the requester could not be verified.' + pause;
      }
      if (!Array.isArray(ticket.comments)) {
        return 'Ticket details loaded, but the public customer-message preview is unavailable. Check again or open the ticket in Zendesk.' + pause;
      }
      if (!ticket.comments.length) {
        return 'No comments were returned in this ticket preview. This does not establish that the Zendesk ticket is empty.' + pause;
      }
      if (ticket.comments.every(comment => comment?.public === false)) {
        return 'Only private/internal comments were returned in this preview. They are excluded from the public reply thread.' + pause;
      }
      return 'Public messages found, but none could be verified as coming from this requester. Automatic drafting is paused. Check the requester in Zendesk.';
    }
    function showIncoming(ticket) {
      if (!incoming) return;
      const signature = JSON.stringify([ticket.ticket_id, ticket.latest_customer_message,
        ticket.requester_id, ticket.customer_author_ids, ticket.requester_name, ticket.incoming_id, ticket.status, ticket.subject, ticket.channel,
        ticket.ownership, ticket.draft_allowed, ticket.draft_blocker,
        ticket.comments, ticket.omitted_comments, ticket.requester_email, ticket.requester_phone,
        opshubViews.get(opshubKey(ticket)), relatedIds.get(ticket.ticket_id), relatedViews.get(relatedKey(ticket)), conversationLoading(ticket)]);
      // An unchanged poll must preserve focus, text selection and scroll.
      if (signature === incomingSignature) { refreshActions(); return; }
      incomingSignature = signature;
      incoming.hidden = true; incoming.replaceChildren(); delete incoming.dataset.ticketId;
      const candidate = ticket.latest_customer_message;
      const message = candidate && typeof candidate.body === 'string'
        && customerAuthor(ticket, candidate.author_id) ? candidate : null;
      // Inbox summaries alone are not a completed read. Once a real preview
      // arrives, a missing requester message must not hide the whole ticket.
      if (!message && !Array.isArray(ticket.comments)
          && !Object.prototype.hasOwnProperty.call(ticket, 'latest_customer_message')) {
        railTicket = null; threadRail?.hide?.(); return;
      }
      incoming.dataset.ticketId = ticket.ticket_id;
      incoming.dataset.messageState = message ? 'available' : 'missing';
      incoming.setAttribute('aria-label', message ? 'Latest customer message' : 'Ticket details and message availability');
      if (!message) {
        const reason = make('p', missingMessageReason(ticket), 'ticket-review-help');
        reason.dataset.messageUnavailable = ''; reason.setAttribute('role', 'status');
        incoming.append(reason);
      }
      const remembered = messageViews.get(ticket.ticket_id);
      const messageId = message?.id ?? ticket.incoming_id;
      const sameMessage = remembered && remembered.id === messageId && remembered.body === message?.body;
      const state = sameMessage ? remembered : {id:messageId,body:message?.body,manual:false};
      messageViews.set(ticket.ticket_id,state);
      while(messageViews.size>50)messageViews.delete(messageViews.keys().next().value);
      const details = make('details',undefined,'ticket-incoming-context');
      const summary = make('summary',undefined,'ticket-incoming-summary');
      summary.append(make('span',`${message ? 'Customer message' : 'Ticket details'} · ${ticket.requester_name || 'Requester unavailable'}`,'ticket-incoming-summary-title'),
        make('span',message ? message.body.replace(/\s+/g,' ').trim().slice(0,130) || 'Message has no text'
          : ticket.subject || `Ticket #${ticket.ticket_id}`,'ticket-incoming-excerpt'));
      summary.addEventListener('click',()=>{
        state.manual=true;
        state.open=!details.open;
        queueMicrotask(()=>{if(incoming.querySelector('.ticket-incoming-context')===details)state.open=details.open;});
      });
      // Delayed toggle events from a replaced disclosure must not overwrite
      // the manual preference now owned by its replacement (e.g. an SMS read).
      details.addEventListener('toggle',()=>{if(incoming.querySelector('.ticket-incoming-context')===details)state.open=details.open;});
      details.append(summary);
      const header = make('div', undefined, 'ticket-incoming-heading');
      const identity = make('div');
      const isIncoming = Boolean(message && ticket.incoming_id && ticket.incoming_id === message.id);
      identity.append(make('p', !message ? 'MESSAGE NOT VERIFIED' : isIncoming ? 'CUSTOMER REPLY' : 'LATEST CUSTOMER MESSAGE', 'ticket-incoming-eyebrow'),
        make('h2', (!message && ticket.subject) || ticket.requester_name || 'Customer'));
      const date = message?.created_at && new Date(message.created_at);
      identity.append(make('p', [`Ticket #${ticket.ticket_id}`, date && Number.isFinite(date.getTime())
        ? date.toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
        : message ? 'Saved message preview' : [ticket.status,ticket.channel].filter(Boolean).join(' · ')].filter(Boolean).join(' · '), 'ticket-incoming-meta'));
      const view = make('button', message ? 'View full message' : 'Check again', 'secondary'); view.type = 'button';
      view.addEventListener('click', () => { void (message ? viewReply(ticket) : refreshCurrent(true)); });
      header.append(identity, view);
      details.append(header);
      // One conversation surface at a time: the reply rail when the window has
      // room for it, otherwise the in-place chain narrow windows already had.
      railTicket = ticket.ticket_id; railState = state; placedWide = wideEnough();
      // Keep the message available to supporting Details, but do not repeat its
      // card beside the desktop conversation rail. Narrow windows retain the
      // in-place chain and the existing Thread control opens a collapsed rail.
      if (placedWide && message) details.append(make('p', message.body, 'ticket-incoming-message'));
      const chain = showConversation(ticket, state, {rail:placedWide});
      if (threadRail) {
        // Offering the surface differs from showing it: below the rail's width
        // the conversation stays in place and the control stays available.
        threadRail.show(railHeader(ticket));
        if (placedWide) placeThreadRail(ticket, chain);
        else details.append(chain);
      } else details.append(chain);
      incoming.append(details);
      const footer = make('div', undefined, 'ticket-incoming-footer');
      const actionCopy = make('div', undefined, 'ticket-incoming-action-copy');
      const actionTitle = make('h3', 'Draft your next reply', 'ticket-incoming-action-title');
      const help=make('span', (isIncoming ? !replyDrafted(ticket.ticket_id, ticket.incoming_id) : !ticketDrafted(ticket.ticket_id))
        ? 'No draft for this message yet. Drafting never sends or posts.'
        : 'Saved customer message · Drafts are below. Nothing is sent by drafting.', 'ticket-review-help');
      help.dataset.incomingHelp='';
      actionCopy.append(actionTitle,help);footer.append(actionCopy);
      // A compact excerpt is always visible; the full message/thread is opt-in,
      // including undrafted arrivals and solved tickets. Keep manual expansion.
      details.open=state.manual?Boolean(state.open):false;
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
      if (!Array.isArray(ticket.comments) && cached && cached.requester_id === ticket.requester_id
          && cached.incoming_id === ticket.incoming_id && cached.updated_at === ticket.updated_at
          && (cached.evidence_fingerprint && ticket.evidence_fingerprint
            ? cached.evidence_fingerprint === ticket.evidence_fingerprint
            : JSON.stringify(cached.latest_customer_message) === JSON.stringify(ticket.latest_customer_message)
              && JSON.stringify(cached.customer_author_ids) === JSON.stringify(ticket.customer_author_ids))) {
        ticket = {...cached,...ticket};
      }
      previews.set(ticket.ticket_id, ticket);
      showIncoming(ticket);
      preview.replaceChildren();
      preview.dataset.ticketId = ticket.ticket_id;
      // Keep transient read feedback, not a second copy of the customer message
      // and ticket history. Full-ticket access remains in the message dialog.
      if (notice) preview.append(make('p', notice, 'ticket-review-help'));
      preview.hidden = !notice;
      if (Number.isSafeInteger(ticket.requester_id) && ticket.requester_id>0
          && (ticket.requester_email || opshubPhone(ticket.requester_phone))) void loadOpshub(ticket);
      if ((relatedIds.get(ticket.ticket_id)||[]).length) void loadRelated(ticket);
    }
    async function refreshCurrent(force = false) {
      if (document.hidden) return;
      const view = current();
      if (view.route !== 'zendesk' || !validId(view.ticket)) return;
      const key = `${view.ticket}:${view.version}`;
      if (pendingRefresh?.key === key) return pendingRefresh.promise;
      if (!force && lastRefresh?.key === key && lastRefresh.ok !== false && Date.now() - lastRefresh.at < 15000) return;
      const cached = previews.get(view.ticket);
      const revision = previewRevision(cached);
      const loading = lastRefresh?.key !== key;
      lastRefresh = {key, at:Date.now()};
      const pending = {key,loading};
      pendingRefresh = pending;
      if (cached) showIncoming(cached);
      // Do not flash the centered empty-state CTA before the message's own
      // action arrives. Cached messages/drafts stay in place during polling.
      if (incoming?.hidden && !cached?.latest_customer_message) {
        preview.dataset.loadingTicket = view.ticket;
        preview.replaceChildren(make('p', 'Loading customer message… Nothing will be sent or posted.', 'ticket-review-help'));
        const placeholder = make('div', undefined, 'ticket-message-placeholder');
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.append(make('span'), make('span'), make('span'));
        preview.append(placeholder);
        preview.hidden = false;
        onMessageState();
      }
      pending.promise = (async () => {
        try {
          const data = await readTicket(view.ticket);
          if (pendingRefresh !== pending || !sameView(view) || document.hidden) return;
          // Do not overwrite a newer explicit read/draft that finished meanwhile.
          if (previewRevision(previews.get(view.ticket)) !== revision) return;
          const message = data.ticket?.latest_customer_message;
          if (data.status !== 'finished' || data.ticket?.ticket_id !== view.ticket
              || (message != null && (typeof message.body !== 'string'
                || !customerAuthor(data.ticket, message.author_id)))) {
            throw Error('The latest customer message could not be verified.');
          }
          pendingRefresh = null;
          if (lastRefresh?.key === key) lastRefresh.ok = true;
          showIdentity(data.ticket);
          // A fresh connector read can see an incoming reply before inbox
          // discovery/activity catches up. Rendering saved history never emits
          // this signal; the app's shared scheduler owns all drafting guards.
          const latest = previews.get(view.ticket);
          if (latest?.incoming_id === data.ticket.incoming_id && latest.checked_at === data.ticket.checked_at
              && Number.isSafeInteger(latest.incoming_id) && latest.incoming_id > 0
              && message?.id === latest.incoming_id && customerAuthor(latest,message.author_id)
              && latest.draft_allowed === true && !draftBlocker(latest) && activeStatus(latest.status)) {
            onFreshMessage(latest);
          }
          if (liveStatus) {
            liveStatus.hidden = false;
            liveStatus.dataset.refreshState = message ? 'current' : 'no-customer-message';
            liveStatus.textContent = `${message ? 'Customer messages checked' : 'Ticket checked'} ${new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})} · Updates every 15 seconds. Nothing is sent or posted.`;
          }
        } catch (error) {
          if (pendingRefresh !== pending || !sameView(view) || document.hidden
              || previewRevision(previews.get(view.ticket)) !== revision) return;
          if (lastRefresh?.key === key) lastRefresh.ok = false;
          if (!cached && threadRail?.scroll?.querySelector('[data-ticket-conversation-loading]')) {
            threadRail.scroll.replaceChildren(make('p','Customer conversation unavailable. Retry the message read for this ticket.','ticket-review-help'));
            threadRail.setStatus('Conversation unavailable. Nothing was sent.');
          }
          if (liveStatus) {
            liveStatus.hidden = false;
            liveStatus.dataset.refreshState = 'unavailable';
            liveStatus.textContent = error.errorKind === 'rate_limited'
              ? 'Customer-message refresh paused for Zendesk limits. The last verified preview and drafts are unchanged.'
              : 'Customer-message refresh unavailable. Showing the last verified preview, if available; retrying every 15 seconds. Drafts are unchanged.';
          }
        } finally {
          if (pendingRefresh === pending) pendingRefresh = null;
          if (sameView(view) && !document.hidden) {
            const latest = previews.get(view.ticket);
            if (latest) showIncoming(latest);
          }
          if (sameView(view) && preview.dataset.loadingTicket === view.ticket) {
            delete preview.dataset.loadingTicket;
            // A verified message or explicit notice may have replaced loading.
            if (!preview.dataset.ticketId) { preview.hidden = true; preview.replaceChildren(); }
            onMessageState();
          }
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
      replyTicket = null; replyDraft.hidden = false; replyDraft.disabled = true; replyDraft.textContent = 'Draft reply';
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
        if (!message || typeof message.body !== 'string' || !customerAuthor(data.ticket, message.author_id)) throw Error('A customer reply could not be verified. Open the ticket in Zendesk to check it.');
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
        replyDraft.hidden = Boolean(draftBlocker(data.ticket));
        replyDraft.disabled = replyDraft.hidden || ticketBusy(ticket.ticket_id) || !activeStatus(data.ticket.status) || !data.ticket.incoming_id;
        replyStatus.textContent = draftBlocker(data.ticket) || (saved ? 'A draft for this message is already saved.' : !data.ticket.incoming_id
          ? 'The latest public message is no longer an incoming requester reply. Refresh the inbox.'
          : 'Drafting prepares a customer reply and internal note. Nothing is sent.');
      } catch (error) {
        if (version !== replyVersion || !replyDialog.open) return;
        replyTicket = null; replyDraft.disabled = true;
        replyBody.replaceChildren(make('p',error.message || 'The customer reply could not load.'));
        replyStatus.textContent = 'Nothing was drafted or sent.';
      }
    }
    function refreshActions() {
      const currentTicket = previews.get(current().ticket) || {ticket_id:current().ticket};
      const headerStatus = document.querySelector('#ticket-header-status');
      const live = ticketStatus(current().ticket);
      if (headerStatus) {
        const number = ['zendesk','xa-quick-slack'].includes(current().route) && validId(current().ticket) ? current().ticket : null;
        headerStatus.hidden = !number;
        headerStatus.dataset.ticketId = number || '';
        if (number) {
          const row = {category:'zendesk',ticketId:number,ticketStatus:live};
          const label = root.HistoryView.status(row);
          const tone = root.HistoryView.ticketTone(row);
          const text = (tone === 'resolved' ? '✓ ' : '') + label + (live?.checking && live?.label ? ' · Updating…' : '');
          if (headerStatus.textContent !== text) headerStatus.textContent = text;
          headerStatus.dataset.ticketTone = tone;
          headerStatus.setAttribute('aria-label', `Ticket #${number} status: ${label}`);
          headerStatus.title = root.HistoryView.ticketTooltip(row);
        }
      }
      const currentBlocker = current().route === 'zendesk' ? draftBlocker(currentTicket) : '';
      if (workspaceDraft) {
        workspaceDraft.disabled = ticketBusy(current().ticket) || Boolean(draftBlocker(currentTicket));
        if (draftBlocker(currentTicket)) workspaceDraft.hidden = true;
      }
      if (replyTicket && replyDialog.open) {
        const blocker = draftBlocker(previews.get(replyTicket.ticket_id) || replyTicket);
        replyDraft.hidden = Boolean(blocker);
        replyDraft.disabled = Boolean(blocker) || ticketBusy(replyTicket.ticket_id)
          || !activeStatus(replyTicket.status) || !replyTicket.incoming_id;
        if (blocker) replyStatus.textContent = blocker;
      }
      const messageTicket=previews.get(incoming?.dataset.ticketId),context=incoming?.querySelector('.ticket-incoming-context');
      if(messageTicket&&context){
        const status = ticketStatus(messageTicket.ticket_id);
        const resolved = status && !status.stale && !status.unavailable
          ? ['solved','closed'].includes(status.status) : ['solved','closed'].includes(messageTicket.status);
        incoming.dataset.ticketResolved = String(resolved);
        const blocker=draftBlocker(messageTicket);
        incoming.dataset.draftBlocked=String(Boolean(blocker));
        const title=incoming.querySelector('.ticket-incoming-action-title');
        const missingMessage=incoming.dataset.messageState==='missing';
        const state=messageViews.get(messageTicket.ticket_id);
        const matched=messageTicket.incoming_id&&messageTicket.incoming_id===messageTicket.latest_customer_message?.id;
        const ready=matched?replyDrafted(messageTicket.ticket_id,messageTicket.incoming_id):ticketDrafted(messageTicket.ticket_id);
        const busy=ticketBusy(messageTicket.ticket_id);
        const queued=!busy&&!ready&&ticketQueued(messageTicket.ticket_id,messageTicket.incoming_id);
        const failure=!ready&&!busy&&!queued&&draftFailures.get(messageTicket.ticket_id);
        const fallback=!ready&&!busy&&!queued&&!resolved&&!blocker;
        incoming.dataset.conversationSurface=wideEnough()?'rail':'inline';
        incoming.dataset.draftState=resolved?'resolved':blocker?'blocked':ready?'ready':busy?'busy':queued?'queued':'fallback';
        // Generation progress already has its own surface. This footer is only
        // a deliberate manual fallback or an actionable access warning.
        const footer=incoming.querySelector('.ticket-incoming-footer');
        if(footer)footer.hidden=resolved||(!blocker&&!fallback);
        if(title)title.textContent=blocker?'Viewing only':failure?'Draft not ready':missingMessage?'Draft from the full ticket':'Draft your next reply';
        incoming.dataset.draftReady=String(ready);
        incoming.dataset.reviewedIncoming=matched?String(messageTicket.incoming_id):'';
        incoming.dataset.existingDraft=String(ticketDrafted(messageTicket.ticket_id));
        onMessageState();
        // Grouped draft Details owns this message's expansion. Closing it here
        // until the presentation observer reopens it briefly shortens the reader;
        // an intervening layout read clamps scrollTop and causes a visible jump.
        const groupedDraft=ready&&incoming.closest('#ticket-draft-context-body');
        if(state&&!state.manual&&!groupedDraft)context.open=false;
        const help=incoming.querySelector('[data-incoming-help]');
        if(help){const text=blocker||failure||(missingMessage
          ? ready?'Saved drafts are below. The customer-message preview is still unavailable.':'Draft reply checks the full ticket using the existing Zendesk workflow. Drafting never sends or posts.'
          :ready?'Saved customer message · Drafts are below. Nothing is sent by drafting.':incoming.dataset.unverifiedDraft==='true'?'Draft saved locally. Message match unconfirmed.':matched&&ticketDrafted(messageTicket.ticket_id)?'New customer reply · No draft for this reply yet. Earlier drafts are hidden.':'No draft for this message yet. Drafting never sends or posts.');if(help.textContent!==text)help.textContent=text;}
      }
      const inlineDraft = incoming?.querySelector('[data-incoming-draft]');
      if (inlineDraft) {
        const id = incoming.dataset.ticketId, ticket = previews.get(id);
        const saved = ticket && replyDrafted(id, ticket.incoming_id);
        inlineDraft.textContent = ticketBusy(id) ? ticketWorkLabel(id) : saved ? 'View draft'
          : draftFailures.has(id) ? 'Retry draft' : 'Draft reply';
        inlineDraft.hidden = incoming.dataset.draftState !== 'fallback';
        inlineDraft.disabled = inlineDraft.hidden || ticketBusy(id);
      }
      if (workspaceStatus && currentBlocker) {
        workspaceStatus.dataset.assignmentBlocker = 'true';
        workspaceStatus.textContent = currentBlocker;
        // The message footer already explains undrafted read-only tickets.
        // Keep a visible explanation when saved-message context is collapsed.
        workspaceStatus.hidden = incoming?.dataset.ticketResolved === 'true'
          || !incoming?.hidden && incoming?.dataset.ticketId === current().ticket
          && incoming?.dataset.draftReady !== 'true';
      } else if (workspaceStatus && (workspaceStatus.dataset.assignmentBlocker || !draftFailures.has(current().ticket))) {
        delete workspaceStatus.dataset.assignmentBlocker;
        if (!workspaceStatus.hidden) workspaceStatus.hidden = true;
        if (workspaceStatus.textContent) workspaceStatus.textContent = '';
      }
      if (workspaceStatus && !currentBlocker && draftFailures.has(current().ticket) && !ticketBusy(current().ticket)) {
        workspaceStatus.textContent = draftFailures.get(current().ticket);
        if (visible()) status.textContent = `Ticket #${current().ticket}: ${draftFailures.get(current().ticket)}`;
        // The incoming-message footer already shows the compact outcome; the
        // full error belongs to the saved request, not three repeated banners.
        workspaceStatus.hidden = !incoming?.hidden && incoming?.dataset.ticketId === current().ticket
          && incoming?.dataset.draftReady !== 'true';
      }
      for (const row of list.querySelectorAll('[data-ticket-id]')) {
        const id = row.dataset.ticketId;
        const button = row.querySelector('[data-ticket-action="draft"]');
        const viewButton = row.querySelector('[data-ticket-action="view"]');
        const busy = ticketBusy(id), drafted = ticketDrafted(id);
        const reply = row.dataset.replyState === 'received';
        const draftedReply = reply && replyDrafted(id,row.dataset.incomingId);
        viewButton.textContent = reply ? 'View reply' : 'View';
        viewButton.setAttribute('aria-label', `${reply ? 'View reply for' : 'View'} ticket ${id}`);
        viewButton.classList.toggle('secondary', !reply);
        viewButton.disabled = false;
        const blocker = draftBlocker(previews.get(id) || {ticket_id:id,ownership:row.dataset.ownership});
        button.hidden = Boolean(blocker) || drafted && !reply && !busy;
        button.classList.toggle('secondary', reply);
        button.textContent = busy ? ticketWorkLabel(id) : draftedReply ? 'View draft' : reply ? 'Draft reply' : 'Draft';
        button.disabled = Boolean(blocker) || busy || (drafted && !reply);
        button.setAttribute('aria-label', `${busy ? ticketWorkLabel(id).replace(/…$/, '').replace(/ ticket$/, '') : draftedReply ? 'View draft for' : reply ? 'Draft reply for' : 'Draft'} ticket ${id}`);
        const activity = row.querySelector('[data-ticket-reply-status]');
        activity.textContent = reply ? 'Reply received' : row.dataset.replyState === 'unavailable' ? 'Reply check unavailable' : drafted && !busy ? 'Draft ready' : '';
        activity.hidden = !activity.textContent;
        activity.dataset.kind = reply ? 'reply' : row.dataset.replyState === 'unavailable' ? 'unavailable' : 'draft';
        root.InboxBrowser?.renderRow?.(row, id, !busy && (!reply || draftedReply));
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
    async function prepareDraft(number, reply, cancelled = () => false) {
      // This preflight belongs to the retained request, not the selected view.
      const data = await readTicket(number);
      if (cancelled()) return data;
      if (data.status !== 'finished') throw Error(data.message || 'The ticket could not load. No draft was started.');
      if (data.ticket?.ticket_id !== number || typeof data.review_id !== 'string'
          || !/^[a-f0-9]{32}$/.test(data.review_id)) throw Error('The preview did not match this ticket. Nothing was drafted.');
      if (!activeStatus(data.ticket.status)) {
        list.querySelector(`[data-ticket-id="${number}"]`)?.remove(); signature = null;
        throw Error(`Ticket #${number} is marked ${data.ticket.status === 'solved' ? 'Solved' : data.ticket.status === 'closed' ? 'Closed' : 'inactive'} in Zendesk. Removed from this inbox; no new draft was started. This does not confirm any saved submission.`);
      }
      previews.set(number, data.ticket);
      if (current().ticket === number && current().route === 'zendesk') showIdentity(data.ticket);
      const blocker = draftBlocker(data.ticket);
      if (blocker) throw Error(blocker);
      const message = data.ticket.latest_customer_message;
      if (reply && (!Number.isSafeInteger(data.ticket.incoming_id) || data.ticket.incoming_id <= 0
          || message?.id !== data.ticket.incoming_id
          || !customerAuthor(data.ticket, message?.author_id) || typeof message.body !== 'string')) {
        throw Error('The latest incoming requester reply could not be verified. Nothing was drafted.');
      }
      const existing = await checkExisting(number, reply ? data.ticket.incoming_id : null);
      return {...data, existing};
    }
    function draftOutcome(number, data) {
      const ready = data?.status === 'finished' && data.reply_check_draft === true;
      const failed = !ready && data?.status !== 'cancelled';
      if (failed) {
        const reason = typeof data?.message === 'string' ? data.message.trim().slice(0, 1000) : '';
        const formatError = data?.status === 'contract_error' && data.reply_check && !data.source_save_draft;
        // Describe an explicit recommendation in a legacy failure, never
        // infer that it became a valid draft or that the ticket was closed.
        let formatMessage = 'Draft not saved. ' + reason;
        if (formatError && (!reason || reason.startsWith('The response did not match the required two-box'))) {
          formatMessage = /^\s*```(?:text)?[ \t]*\r?\n\[No reply recommended(?:\.[^\r\n\]]*)?\]\r?\n```/i.test(data.result || '')
            ? 'Draft not saved. The original response recommended no customer reply.'
            : 'Draft not saved. Review the original response before retrying.';
        }
        draftFailures.set(number, formatError ? formatMessage
          : data?.draft_preflight_failed && data.turn_submitted === false
          ? 'Drafting did not start. ' + (reason || 'The ticket could not be verified.')
          : data?.status === 'timeout'
          ? 'Drafting timed out. Review the saved request below before continuing.'
          : 'Drafting could not finish. ' + (reason ? reason + ' ' : '')
            + 'Review the saved request below before retrying.');
        while (draftFailures.size > 50) draftFailures.delete(draftFailures.keys().next().value);
      } else draftFailures.delete(number);
      if (visible()) status.textContent = failed ? `Ticket #${number}: ${draftFailures.get(number)}`
        : `Ticket #${number}: ${data?.status === 'cancelled' ? 'Request stopped. Check its saved outcome.' : 'Draft available. Nothing sent or posted.'}`;
    }
    async function choose(ticket, action = 'draft', fromReply = false, fromTicket = false) {
      if (!validId(ticket.ticket_id)) return;
      const row = list.querySelector(`[data-ticket-id="${ticket.ticket_id}"]`);
      const reply = action === 'reply-draft' || row?.dataset.replyState === 'received';
      if (action === 'view' && reply) return viewReply(ticket);
      if (hasEdits() && !confirmDiscard()) return;
      if (action === 'view') {
        const fresh = !(ticketBusy(ticket.ticket_id) || ticketDrafted(ticket.ticket_id));
        return openView(ticket, fresh, fresh);
      }
      const blocker = draftBlocker(previews.get(ticket.ticket_id) || ticket);
      if (blocker) { status.textContent = blocker; refreshActions(); return; }
      if (reply && replyDrafted(ticket.ticket_id,ticket.incoming_id || row?.dataset.incomingId)) return openView(previews.get(ticket.ticket_id) || ticket);
      if (ticketBusy(ticket.ticket_id) || (!reply && ticketDrafted(ticket.ticket_id))) {
        refreshActions();
        return;
      }
      if (loading) {
        ++listVersion; loading = false; queuedPage = page;
        refresh.disabled = false; next.disabled = !hasMore; previous.disabled = page === 1;
      }
      // Reserve this ticket synchronously. The request owns delayed reads,
      // duplicate guards, cancellation and completion even after navigation.
      const view = select(ticket.ticket_id);
      draftFailures.delete(ticket.ticket_id);
      showIdentity(previews.get(ticket.ticket_id) || ticket);
      if (fromReply || fromTicket) closeForSelection();
      const pending = Promise.resolve(draft(ticket.ticket_id, null, {reply}));
      void pending.catch(error => {
        if (visible() || sameView(view)) status.textContent = error.message || `Drafting ticket #${ticket.ticket_id} could not finish.`;
      });
      refreshActions();
      return pending;
    }
    async function load(targetPage = page) {
      if (loading) { queuedPage = targetPage; return; }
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
          row.dataset.ownership = ticket.ownership || '';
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
    async function refreshIfVisible(event = null) {
      await Promise.all([
        visible() && !loading ? load(page) : null,
        // The scheduled 15-second tick is a fresh read. Focus/visibility bursts
        // share the recent read instead of forcing extra requests between ticks.
        refreshCurrent(!event?.type),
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
    replyDialog.addEventListener('close', () => { if (!replyDialog.open) ++replyVersion; });
    replyDraft.addEventListener('click', () => { if (replyTicket) void choose(replyTicket,'reply-draft',true); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return; // Ignore an older close event after a rapid reopen.
      ++listVersion; queuedPage = null;
      loading = false;
      // The selected ticket keeps refreshing after the inbox closes.
    });
    root.setInterval(refreshIfVisible, 15000);
    root.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    refresh.addEventListener('click', () => load(page));
    next.addEventListener('click', () => load(page + 1));
    previous.addEventListener('click', () => load(Math.max(1, page - 1)));
    // Crossing the rail threshold re-places the same conversation instead of
    // waiting for the next poll.
    root.addEventListener('resize', () => {
      if (wideEnough() === placedWide || placementTimer) return;
      placementTimer = root.setTimeout(() => {
        placementTimer = null;
        const view = current();
        if (view.route !== 'zendesk' || !validId(view.ticket)) return;
        const ticket = previews.get(view.ticket);
        if (!ticket || !incoming) return;
        incomingSignature = null;
        showIncoming(ticket);
      }, 150);
    });
    return {clear, showIdentity, refreshRail, setRelatedTickets,
      conversationEvidence:number=>freshConversations.get(number)||null, restoreIdentity:number => {
      if (previews.has(number)) showIdentity(previews.get(number));
    }, load, choose, prepareDraft, readTicket, draftOutcome, refreshIfVisible, refreshCurrent, refreshActions};
  }
  root.TicketReview = {create};
})(typeof window === 'undefined' ? globalThis : window);
