/* Read-only inbox discovery; separate, bounded, message-bound draft scheduling. */
(function (root) {
  'use strict';
  function draftResponse(data, number) {
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw Error('Automatic drafting returned an invalid response. No draft was applied.');
    if (data.ticket_id != null && data.ticket_id !== number
        || data.ticket_chat != null && data.ticket_chat.ticket_id !== number
        || data.ticket_review != null && data.ticket_review.ticket_id !== number)
      throw Error('The automatic draft response did not match this ticket. No cross-ticket result was applied.');
    if (data.ticket_id === number) return data;
    // Older services omit identity on early failures. Keep the actual error,
    // never its unbound drafts, review data, source saves or action receipts.
    if (['error','timeout','contract_error','blocked','cancelled','needs_input'].includes(data.status))
      return {status:data.status, message:typeof data.message === 'string' && data.message
        || 'Automatic drafting could not finish. Review this ticket before retrying manually.',
        ...(Number.isFinite(data.history_updated_at) ? {history_updated_at:data.history_updated_at} : {})};
    throw Error('The automatic draft response did not identify this ticket. No draft was applied.');
  }
  function createAutoDrafts({document, enabled, known, canStart, draft, changed = () => {}, limit = 2,
      now = Date.now, deferMs = 15000}) {
    const queued = new Map(), active = new Map(), attempted = new Set(), latest = new Map();
    const resumeAt = new WeakMap();
    const key = item => `${item.ticket_id}:${item.draft_incoming_id}`;
    function pump() {
      if (document.hidden || !enabled()) return;
      for (const [number, item] of queued) {
        if (active.size >= limit) break;
        if (active.has(number)) continue;
        if (attempted.has(key(item)) || known(item)) { queued.delete(number); continue; }
        if ((resumeAt.get(item) || 0) > now()) continue;
        if (!canStart(item)) continue;
        queued.delete(number); active.set(number,item); attempted.add(key(item));
        // Reserve synchronously; repeated focus/poll events cannot start a twin.
        // Only a client-confirmed pause BEFORE submission releases the attempt.
        // Errors, cancellation and provider responses never authorize a retry.
        Promise.resolve().then(() => draft(item, () => latest.get(number) === item)).then(outcome => {
          if (outcome?.deferred !== true) return;
          attempted.delete(key(item));
          // Never resurrect invalidated evidence or replace a newer message.
          if (latest.get(number) !== item || known(item)) return;
          resumeAt.set(item, now() + Math.max(1000, deferMs));
          queued.set(number,item);
        }).catch(() => {}).finally(() => {
          active.delete(number); pump();
        });
      }
      changed();
    }
    function observe(items) {
      for (const item of items) {
        if (!/^[1-9][0-9]{4,14}$/.test(String(item.ticket_id))) continue;
        if (item.available !== true || !Number.isSafeInteger(item.draft_incoming_id) || item.draft_incoming_id <= 0) {
          queued.delete(item.ticket_id); latest.delete(item.ticket_id); continue;
        }
        // A lagging inbox result for an already-drafted/attempted message must
        // not displace fresher live-message work that is paused or in flight.
        if (known(item) || (attempted.has(key(item))
            && active.get(item.ticket_id)?.draft_incoming_id !== item.draft_incoming_id)) continue;
        // Retain the original target (including any preflight-verified caller)
        // across polls for this message, not a newly observed replacement.
        const previous = latest.get(item.ticket_id);
        const target = previous?.draft_incoming_id === item.draft_incoming_id ? previous
          : {ticket_id:item.ticket_id,draft_incoming_id:item.draft_incoming_id,available:true};
        latest.set(item.ticket_id,target);
        queued.set(item.ticket_id,target); // Coalesce a burst to the latest message.
      }
      pump();
    }
    // Read-only presentation state, never authority to start/retry a request.
    const isPending = (number, incomingId) => {
      const item = queued.get(number);
      // Include the synchronous reservation before draft() creates its request,
      // so a queue update cannot briefly flash the manual fallback.
      return Boolean(enabled() && (active.get(number)?.draft_incoming_id === incomingId
        || item && item.draft_incoming_id === incomingId && !attempted.has(key(item)) && !known(item)));
    };
    return {observe, pump, isPending};
  }
  function create({document, request, changed, activityChanged = null, status = () => {}, settled = () => {}, now = Date.now}) {
    let pending = null;
    let pendingManual = false, queuedManual = null;
    let failures = 0, retryAt = 0, limitedUntil = 0, signInRequired = false;
    const checked = new Map();
    async function replies(tickets, discovery, manual = false) {
      if (document.hidden) return false;
      if (!activityChanged) return true;
      const due = tickets.filter(ticket => {
        const previous = checked.get(ticket.ticket_id);
        return manual || !previous || previous.stamp !== ticket.updated_at || now() - previous.at >= 60000;
      });
      let available = true;
      for (let start = 0; start < due.length; start += 20) {
        if (document.hidden) return false;
        if (now() < limitedUntil) return false;
        const batch = due.slice(start,start + 20), ids = batch.map(ticket=>ticket.ticket_id);
        try {
          const data = await request({action:'activity',ticket_ids:ids});
          if (data.status !== 'finished' || !Array.isArray(data.tickets)
              || data.tickets.some(item=>!ids.includes(item.ticket_id))
              || new Set(data.tickets.map(item=>item.ticket_id)).size !== data.tickets.length) throw Error('Reply check unavailable');
          const records = new Map(data.tickets.map(item=>[item.ticket_id,item]));
          for (const ticket of batch) {
            const item = records.get(ticket.ticket_id);
            if (item?.available === true && typeof item.reply_received === 'boolean'
                && (!item.reply_received || Number.isSafeInteger(item.incoming_id) && item.incoming_id > 0)) {
              checked.set(ticket.ticket_id,{stamp:ticket.updated_at,at:now(),reply:item.reply_received});
            } else available = false; // Failed checks retry next pass, preserving prior evidence.
          }
          activityChanged(data.tickets, discovery);
        } catch (error) {
          available = false;
          if (error.errorKind === 'rate_limited') {
            limitedUntil = Math.max(limitedUntil,now() + Math.max(1000,(Number(error.retryAfter)||60)*1000));
            return false; // Do not continue queued comment batches during a quota pause.
          }
        }
      }
      return available;
    }
    async function sync({manual = false} = {}) {
      if (document.hidden) return {ok:false, message:'Refresh paused while this window is hidden.'};
      if (pending) {
        if (!manual || pendingManual) return pending;
        // A poll may already have captured its list, or be waiting on comment
        // reads with unchanged-stamp shortcuts. An explicit refresh needs its
        // own fresh discovery + forced reply checks after that poll settles.
        // Coalesce repeated clicks/focus events, never cancel or race reads.
        if (queuedManual) return queuedManual;
        const queued = pending.then(() => sync({manual:true}));
        queuedManual = queued;
        try { return await queued; }
        finally { if (queuedManual === queued) queuedManual = null; }
      }
      if (now() < limitedUntil) return {ok:false, message:'Zendesk refresh limit reached. Please wait before refreshing again.'};
      if (!manual && (signInRequired || now() < retryAt)) return;
      pendingManual = manual;
      pending = (async () => {
        try {
          let repliesAvailable = true;
          let replyChecks = Promise.resolve();
          const checkReplies = (tickets, data) => {
            // Keep comment reads bounded/serial, but let the next discovery
            // page paint immediately instead of waiting behind these reads.
            replyChecks = replyChecks.then(async () => {
              repliesAvailable = await replies(tickets, data, manual) && repliesAvailable;
            });
          };
          const discovered = new Set();
          for (let page = 1; page <= 100; page++) {
            if (document.hidden) return {ok:false, message:'Refresh paused while this window is hidden.'};
            if (now() < limitedUntil) return {ok:false, message:'Zendesk refresh paused until its reported retry time.'};
            const data = await request({action:'discover', page});
            if (data.status !== 'finished' || !Array.isArray(data.tickets)
                || !Array.isArray(data.saved_tickets)) throw Error('Inbox unavailable');
            // The callback only updates sidebar data, never the current view.
            changed(data.saved_tickets, data);
            const visible = new Set(data.saved_tickets.map(ticket=>ticket.ticket_id));
            for (const id of checked.keys()) if (!visible.has(id)) checked.delete(id);
            for (const ticket of data.tickets) discovered.add(ticket.ticket_id);
            checkReplies(data.tickets.filter(ticket=>visible.has(ticket.ticket_id)),data);
            if (!data.has_more) {
              // A sent reply may leave My active tickets (for example Pending).
              // Recheck retained priority entries too; never recreate history.
              await replyChecks;
              const retained = [...checked].filter(([id,item])=>item.reply && !discovered.has(id))
                .map(([ticket_id])=>({ticket_id}));
              repliesAvailable = await replies(retained,data,manual) && repliesAvailable;
              const message = repliesAvailable ? '' : now() < limitedUntil
                ? 'Reply checks paused for Zendesk limits. Last verified activity is kept until the reported retry time.'
                : 'Reply checks unavailable for some tickets. Last verified activity is kept; retrying automatically.';
              status(message);
              failures = 0; retryAt = 0; signInRequired = false;
              settled();
              return {ok:repliesAvailable, message};
            }
          }
          throw Error('Inbox page limit reached');
        } catch (error) {
          failures += 1;
          signInRequired = error.errorKind === 'sign_in_required';
          retryAt = now() + Math.max(Math.min(300000, 15000 * 2 ** Math.min(failures - 1, 5)),
            (Number(error.retryAfter) || 0) * 1000);
          if (error.errorKind === 'rate_limited') limitedUntil = retryAt;
          const message = signInRequired
            ? 'Zendesk sign-in required. Saved chats are available. Reconnect Zendesk, then open the inbox to retry.'
            : error.errorKind === 'rate_limited'
              ? 'Inbox refresh paused for Zendesk limits. Saved chats are available; retrying after the wait.'
              : 'Inbox refresh unavailable. Saved chats are available; retrying with a longer wait. Open the inbox to retry now.';
          status(message);
          return {ok:false, message};
        }
      })();
      try { return await pending; } finally { pending = null; pendingManual = false; }
    }
    return {sync};
  }
  // Display-only controls. Refresh delegates to the existing read-only sync;
  // navigation and animation never open, draft, select or mark a ticket read.
  function createControls({document, window, refresh}) {
    const list = document.querySelector('#request-list');
    const button = document.querySelector('#history-refresh');
    const top = document.querySelector('#history-scroll-top');
    const notice = document.querySelector('#history-pull-status');
    const section = document.querySelector('#request-activity');
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let busy = false, distance = 0, hold = null, idle = null, cooldown = null, touch = null, latched = false;
    let initialized = false;
    const tickets = new Set(), replies = new Map(), arrivals = new Map();
    function show(text, state) {
      notice.textContent = text; notice.dataset.state = state; notice.hidden = false;
    }
    function cancel() {
      window.clearTimeout(hold); window.clearTimeout(idle); hold = idle = null;
      distance = 0; touch = null;
      notice.hidden = true;
      notice.textContent = '';
      delete notice.dataset.state;
    }
    async function run() {
      if (busy || document.hidden) return;
      cancel(); busy = true; latched = true;
      button.disabled = true; button.dataset.busy = 'true';
      button.setAttribute('aria-label','Refreshing inbox and replies');
      section.setAttribute('aria-busy','true');
      try {
        await refresh();
      } catch {
        // Sync owns inline failure reporting. Never cover the list with a toast.
      } finally {
        busy = false; button.disabled = false; delete button.dataset.busy;
        button.setAttribute('aria-label','Refresh inbox and replies');
        section.removeAttribute('aria-busy');
        // Trackpad momentum belongs to this gesture, not another refresh.
        latched = true;
        window.clearTimeout(cooldown); cooldown = window.setTimeout(() => {latched = false;},800);
      }
    }
    function pull(value) {
      if (busy || latched || document.hidden || list.scrollTop > 1) return;
      distance = Math.max(0, Math.min(110,value));
      if (distance < 16) {
        window.clearTimeout(hold); hold = null;
        if (['pull','hold'].includes(notice.dataset.state)) notice.hidden = true;
        return;
      }
      if (distance < 70) {
        window.clearTimeout(hold); hold = null;
        show('Pull a little more to refresh','pull');
      } else if (!hold) {
        show('Hold to refresh…','hold');
        hold = window.setTimeout(() => { if (list.scrollTop <= 1 && !document.hidden && list.getClientRects().length) void run(); else cancel(); },500);
      }
    }
    button.addEventListener('click', () => { void run(); });
    list.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {cancel();return;}
      if (event.deltaY >= 0 || list.scrollTop > 1) {cancel();return;}
      if (!busy && !latched) pull(distance + Math.abs(event.deltaY) * (event.deltaMode === 1 ? 8 : event.deltaMode === 2 ? 70 : .5));
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {cancel();latched = false;},800);
    },{passive:true});
    list.addEventListener('touchstart', event => {
      cancel();
      if (event.touches.length === 1 && list.scrollTop <= 1 && !busy && !latched)
        touch = {x:event.touches[0].clientX,y:event.touches[0].clientY};
    },{passive:true});
    list.addEventListener('touchmove', event => {
      if (!touch) return;
      if (event.touches.length !== 1) {cancel();return;}
      const dx=event.touches[0].clientX-touch.x, dy=event.touches[0].clientY-touch.y;
      if (dy < 0 || Math.abs(dx) > Math.abs(dy) || list.scrollTop > 1) {cancel();return;}
      if (dy > 16 && event.cancelable) event.preventDefault();
      pull(dy * .6);
    },{passive:false});
    for (const event of ['touchend','touchcancel']) list.addEventListener(event, () => {cancel();latched = false;},{passive:true});
    list.addEventListener('scroll', () => {
      top.hidden = list.scrollTop < 180;
      if (list.scrollTop > 1) cancel();
    },{passive:true});
    top.addEventListener('click', () => {
      cancel();
      list.scrollTo({top:0,behavior:reduced() ? 'instant' : 'smooth'});
      list.querySelector('.conversation-open')?.focus({preventScroll:true});
    });
    window.addEventListener('blur',cancel);
    document.addEventListener('keydown',cancel);
    document.addEventListener('pointerdown',cancel,{passive:true});
    document.addEventListener('visibilitychange', () => {if (document.hidden) cancel();});
    return {
      ready() {initialized = true;},
      observeTickets(items) {
        for (const item of items) {
          if (initialized && !tickets.has(item.ticket_id)) arrivals.set(`ticket:${item.ticket_id}`,window.performance.now());
          tickets.add(item.ticket_id);
        }
      },
      observeReplies(items) {
        for (const item of items) {
          if (item.available !== true || typeof item.reply_received !== 'boolean') continue;
          const id = item.reply_received && Number.isSafeInteger(item.incoming_id) && item.incoming_id > 0 ? item.incoming_id : null;
          if (initialized && id && replies.get(item.ticket_id) !== id) arrivals.set(`ticket:${item.ticket_id}`,window.performance.now());
          // Keep the last ID even after an outgoing reply, so stale polling
          // cannot replay its entrance. No record text enters animation state.
          if (id) replies.set(item.ticket_id,id);
        }
      },
      rendered() {
        for (const [key,at] of arrivals) if (window.performance.now()-at > 2500) arrivals.delete(key);
        const bounds = list.getBoundingClientRect();
        for (const row of list.querySelectorAll('.conversation-row')) {
          if (!arrivals.has(row.dataset.conversationKey) || document.hidden) continue;
          const target = row.querySelector('.conversation-open'), rect = row.getBoundingClientRect();
          if (!target || rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
          arrivals.delete(row.dataset.conversationKey);
          if (!reduced() && target.animate) target.animate([
            {opacity:.35,transform:'translateX(-12px)',boxShadow:'inset 0 0 0 2px var(--focus-accent,#0040E6)'},
            {opacity:1,transform:'translateX(0)',boxShadow:'inset 0 0 0 2px var(--focus-accent,#0040E6)',offset:.6},
            {opacity:1,transform:'translateX(0)',boxShadow:'inset 0 0 0 0 transparent'},
          ],{duration:650,easing:'cubic-bezier(.16,1,.3,1)'});
        }
      },
    };
  }
  root.TicketInboxSync = {create,createControls,createAutoDrafts,draftResponse};
  if (typeof module !== 'undefined') module.exports = root.TicketInboxSync;
})(typeof window === 'undefined' ? globalThis : window);
