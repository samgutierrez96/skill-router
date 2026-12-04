/* Reply thread rail: presentation only. It never reads, sends or posts anything.
   Visibility, collapse, width and the narrow-window drawer live here. The
   conversation content is rendered by the workflow that owns it. */
(function (root) {
  'use strict';
  const WIDTH_KEY = 'skill-router-thread-rail-width';
  const STATE_KEY = 'skill-router-thread-rail';
  const DEFAULT_WIDTH = 372, MIN_WIDTH = 300, MAX_WIDTH = 560, NARROW_MAX = 1199, STEP = 16;
  const OUT_MS = 220;

  function clamp(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(number))) : DEFAULT_WIDTH;
  }

  function create({document, window, storage} = {}) {
    const rail = document.querySelector('#ticket-thread-rail');
    const shell = rail?.parentElement || null;
    const resizer = document.querySelector('#thread-rail-resizer');
    const collapse = document.querySelector('#thread-rail-collapse');
    const toggle = document.querySelector('#thread-rail-toggle');
    const toggleLabel = document.querySelector('#thread-rail-toggle-label');
    const scrim = document.querySelector('#thread-rail-scrim');
    const scroll = document.querySelector('#thread-rail-scroll');
    const title = document.querySelector('#thread-rail-title');
    const sub = document.querySelector('#thread-rail-sub');
    const status = document.querySelector('#thread-rail-status');
    const link = document.querySelector('#thread-rail-link');
    if (!rail || !scroll) return null;

    const store = storage || root.localStorage || null;
    const read = key => { try { return store ? store.getItem(key) : null; } catch { return null; } };
    const write = (key, value) => { try { if (store) store.setItem(key, String(value)); } catch {} };
    const narrow = () => Boolean(window?.matchMedia?.('(max-width:' + NARROW_MAX + 'px)')?.matches)
      || (window?.innerWidth ? window.innerWidth <= NARROW_MAX : false);

    let available = false, collapsed = read(STATE_KEY) === 'collapsed', width = clamp(read(WIDTH_KEY) || DEFAULT_WIDTH);
    // The narrow drawer is opened by hand and is never remembered as the
    // desktop preference: collapsing the rail and closing the drawer differ.
    let drawer = false, drawerTimer = null, drag = null;

    function applyWidth() {
      rail.style.setProperty('--thread-rail-width', width + 'px');
      // The desktop grid owns the track. Setting this only on the child
      // changed its contents/ARIA value without resizing the actual panel.
      shell?.style?.setProperty('--thread-rail-width', width + 'px');
      if (resizer) {
        resizer.setAttribute('aria-valuemin', String(MIN_WIDTH));
        resizer.setAttribute('aria-valuemax', String(MAX_WIDTH));
        resizer.setAttribute('aria-valuenow', String(width));
        resizer.setAttribute('aria-valuetext', width + ' pixels');
      }
    }

    const isOpen = () => Boolean(available && (narrow() ? drawer : !collapsed));

    function apply() {
      const wide = !narrow();
      const open = isOpen();
      if (shell?.dataset) {
        // The collapsed column keeps the panel in flow so its width can slide
        // to nothing; the surface itself is hidden from reading and focus.
        if (available && wide) shell.dataset.threadRail = open ? 'open' : 'closed';
        else delete shell.dataset.threadRail;
      }
      if (wide) {
        rail.hidden = !available;
        rail.removeAttribute('data-drawer');
      } else {
        if (open) { clearTimeout(drawerTimer); rail.hidden = false; }
        rail.dataset.drawer = open ? 'open' : 'closed';
        if (!available) rail.hidden = true;
        else if (!open && !rail.hidden) {
          // Keep the element for the slide-out, then release it.
          clearTimeout(drawerTimer);
          drawerTimer = window?.setTimeout?.(() => {
            if (rail.dataset.drawer === 'closed') rail.hidden = true;
          }, OUT_MS);
        }
      }
      if (scrim) scrim.hidden = !(open && !wide);
      if (toggle) {
        const offered = available && (narrow() || collapsed);
        toggle.hidden = !offered;
        toggle.setAttribute('aria-expanded', String(open));
        // Update only the label span: overwriting the whole button would delete
        // its icon and leave a bare text control.
        if (toggleLabel) toggleLabel.textContent = open ? 'Hide thread' : 'Thread';
      }
      if (collapse) collapse.hidden = !available;
      applyWidth();
    }

    function show(options = {}) {
      available = true;
      if (title) title.textContent = options.title || 'Ticket conversation';
      if (sub) sub.textContent = options.sub || '';
      if (status && typeof options.status === 'string') status.textContent = options.status;
      if (link) {
        link.href = options.href || '';
        link.hidden = !options.href;
      }
      apply();
    }

    function showLoading(options = {}) {
      // A ticket switch retains the offered control/desktop column, not the
      // prior conversation or a narrow overlay the operator already left.
      drawer = false;
      show(options);
    }

    function hide() {
      available = false;
      drawer = false;
      clearTimeout(drawerTimer);
      rail.hidden = true;
      rail.removeAttribute('data-drawer');
      if (shell?.dataset) delete shell.dataset.threadRail;
      if (scrim) scrim.hidden = true;
      if (toggle) { toggle.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
      scroll.replaceChildren();
    }

    function setStatus(text) { if (status) status.textContent = typeof text === 'string' ? text : ''; }

    // Opening the rail by hand asks the owning workflow to populate it, so the
    // drawer never shows a stale or empty conversation.
    function announce() { if (typeof api.onOpen === 'function') api.onOpen(); }

    function toggleRail() {
      if (!available) return;
      if (narrow()) drawer = !drawer;
      else {
        collapsed = !collapsed;
        write(STATE_KEY, collapsed ? 'collapsed' : 'open');
      }
      apply();
      if (isOpen()) announce();
    }

    function finishDrag(restore = false) {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (resizer?.hasPointerCapture?.(current.id)) resizer.releasePointerCapture(current.id);
      if (restore) width = clamp(read(WIDTH_KEY) || current.start);
      else write(WIDTH_KEY, width);
      applyWidth();
    }

    if (resizer) {
      resizer.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        drag = {id:event.pointerId, startX:event.clientX, start:width, moved:false};
        resizer.setPointerCapture(event.pointerId);
        resizer.focus({preventScroll:true});
      });
      resizer.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const next = clamp(drag.start - (event.clientX - drag.startX));
        if (next === width) return;
        drag.moved = true; width = next; applyWidth();
      });
      resizer.addEventListener('pointerup', event => { if (drag?.id === event.pointerId) finishDrag(); });
      resizer.addEventListener('pointercancel', event => { if (drag?.id === event.pointerId) finishDrag(true); });
      resizer.addEventListener('lostpointercapture', () => finishDrag(!drag?.moved));
      resizer.addEventListener('dblclick', () => {
        width = DEFAULT_WIDTH; write(WIDTH_KEY, width); applyWidth();
      });
      resizer.addEventListener('keydown', event => {
        const step = event.key === 'ArrowLeft' ? STEP : event.key === 'ArrowRight' ? -STEP : event.key === 'Home' ? MIN_WIDTH : event.key === 'End' ? MAX_WIDTH : 0;
        if (!step) return;
        event.preventDefault();
        width = clamp(step === MIN_WIDTH || step === MAX_WIDTH ? step : width + step);
        write(WIDTH_KEY, width); applyWidth();
      });
    }

    collapse?.addEventListener('click', () => {
      if (narrow()) { drawer = false; apply(); return; }
      collapsed = true; write(STATE_KEY, 'collapsed'); apply();
    });
    scrim?.addEventListener('click', () => { drawer = false; apply(); });
    toggle?.addEventListener('click', toggleRail);
    document.addEventListener('keydown', event => {
      const key = String(event.key || '').toLowerCase();
      // ⌘⌥T: the thread-panel key. Plain ⌘B collapses the conversation sidebar,
      // and Chrome reserves ⌘⇧B (bookmarks bar) and ⌘⌥B (Bookmark Manager) on
      // Mac, so a B chord would open Chrome's own UI instead. Matched on the
      // physical key, since ⌥ changes the produced character. The key is never
      // taken from a field the operator is typing in.
      if ((event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey && event.code === 'KeyT') {
        const target = event.target;
        if (target && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName))) return;
        if (!available) return;
        event.preventDefault();
        toggleRail();
        return;
      }
      if (event.key !== 'Escape' || !rail.isConnected || rail.hidden) return;
      if (!narrow() || drawer === false) return;
      drawer = false; apply();
    });
    window?.addEventListener?.('resize', () => { if (available) apply(); });

    rail.hidden = true;
    applyWidth();
    if (toggle) toggle.hidden = true;

    const api = {rail, scroll, toggle, collapse, show, showLoading, hide, apply, setStatus, toggleRail, isOpen,
      isMounted:() => true, width:() => width, clear:() => scroll.replaceChildren()};
    return api;
  }

  const api = {create};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ThreadRail = api;
  if (typeof document !== 'undefined' && document.querySelector('#ticket-thread-rail')) {
    root.ThreadRail.instance = root.ThreadRail.create({document, window});
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
