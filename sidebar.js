/* Navigation only: never submits a request or changes conversation state. */
(() => {
  'use strict';
  const root = document.documentElement;
  const sidebar = document.querySelector('#workspace-sidebar');
  const workspace = document.querySelector('.workspace');
  const rail = document.querySelector('.sidebar-rail');
  const backdrop = document.querySelector('#sidebar-backdrop');
  const wide = window.matchMedia('(min-width:1101px)');
  const mobile = window.matchMedia('(max-width:640px)');
  const toggle = document.querySelector('#sidebar-toggle');
  const mobileToggle = document.querySelector('#mobile-toggle');
  const railToggle = document.querySelector('#rail-toggle');
  const search = document.querySelector('#history-search');
  const preferenceKey = 'skill-router-sidebar-collapsed';
  const conversationBody = document.querySelector('.conversation-body');
  const switchStatus = document.createElement('span');
  switchStatus.className = 'conversation-switch-status';
  switchStatus.setAttribute('role', 'status');
  switchStatus.setAttribute('aria-live', 'polite');
  document.querySelector('#workspace-title').parentElement.append(switchStatus);
  const scrollPositions = new Map();
  let conversationKey = null;
  let switchVersion = 0;
  let activeSwitch = null;
  window.ConversationNavigation = {
    begin(key, label) {
      if (conversationKey && !activeSwitch) scrollPositions.set(conversationKey, conversationBody.scrollTop);
      const change = {version:++switchVersion, key, label, changed:key !== conversationKey};
      activeSwitch = change;
      conversationKey = key;
      switchStatus.textContent = `Opening ${label}…`;
      conversationBody.setAttribute('aria-busy', 'true');
      return change;
    },
    finish(change) {
      if (!change || change.version !== switchVersion) return;
      conversationBody.scrollTop = scrollPositions.get(change.key) || 0;
      conversationBody.removeAttribute('aria-busy');
      switchStatus.textContent = `Viewing ${change.label}`;
      activeSwitch = null;
    },
    home() {
      if (conversationKey && !activeSwitch) scrollPositions.set(conversationKey, conversationBody.scrollTop);
      ++switchVersion;
      conversationKey = null;
      activeSwitch = null;
      conversationBody.scrollTop = 0;
      conversationBody.removeAttribute('aria-busy');
      switchStatus.textContent = '';
    },
  };
  let collapsed = false;
  try { collapsed = localStorage.getItem(preferenceKey) === 'true'; } catch {}
  let drawer = false;
  let returnFocus = null;

  function render() {
    const expanded = wide.matches && !collapsed && !drawer;
    root.dataset.navigation = drawer ? 'drawer' : expanded ? 'expanded' : 'rail';
    sidebar.inert = !drawer && !expanded;
    backdrop.hidden = !drawer;
    workspace.inert = drawer;
    rail.inert = drawer;
    sidebar.toggleAttribute('aria-modal', drawer);
    if (drawer) {
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-modal', 'true');
    } else {
      sidebar.removeAttribute('role');
    }
    toggle.setAttribute('aria-label', drawer ? 'Close conversation history' : 'Collapse sidebar');
    toggle.title = toggle.getAttribute('aria-label') + ' (⌘B / Ctrl+B)';
    toggle.setAttribute('aria-expanded', String(expanded || drawer));
    mobileToggle.setAttribute('aria-expanded', String(drawer));
    railToggle.setAttribute('aria-expanded', String(expanded || drawer));
  }
  function reveal(focusSearch = false) {
    returnFocus = document.activeElement;
    if (wide.matches) {
      collapsed = false;
      try { localStorage.setItem(preferenceKey, 'false'); } catch {}
    } else drawer = true;
    render();
    (focusSearch ? search : toggle).focus();
  }
  function close(restoreFocus = true) {
    if (!drawer) return;
    drawer = false;
    render();
    if (restoreFocus) {
      const target = returnFocus && returnFocus.getClientRects().length ? returnFocus : mobile.matches ? mobileToggle : railToggle;
      target.focus();
    }
  }
  function dismiss() {
    const wasOpen = drawer || (wide.matches && !collapsed);
    drawer = false;
    if (wide.matches) {
      collapsed = true;
      try { localStorage.setItem(preferenceKey, 'true'); } catch {}
    }
    render();
    if (wasOpen) document.querySelector('#query').focus({preventScroll:true});
  }
  function toggleSidebar() {
    if (drawer) close();
    else {
      collapsed = true;
      try { localStorage.setItem(preferenceKey, 'true'); } catch {}
      render();
      railToggle.focus();
    }
  }
  function toggleNavigation() {
    if (drawer || (wide.matches && !collapsed)) toggleSidebar();
    else reveal();
  }
  for (const button of [toggle, railToggle, mobileToggle]) {
    button.setAttribute('aria-keyshortcuts', 'Meta+B Control+B');
  }
  railToggle.title = 'Expand sidebar (⌘B / Ctrl+B)';
  mobileToggle.title = 'Open conversation history (⌘B / Ctrl+B)';
  toggle.addEventListener('click', toggleSidebar);
  railToggle.addEventListener('click', () => reveal());
  mobileToggle.addEventListener('click', () => reveal());
  document.querySelector('#rail-history').addEventListener('click', () => reveal());
  document.querySelector('#rail-search').addEventListener('click', () => reveal(true));
  backdrop.addEventListener('click', () => close());
  for (const id of ['rail-new', 'mobile-new']) {
    document.querySelector('#' + id).addEventListener('click', () => document.querySelector('#new-request').click());
  }
  // Close before the existing handler focuses the composer, which is inert in a drawer.
  sidebar.addEventListener('click', event => {
    if (event.target.closest('#new-request,.brand,.conversation-open')) {
      const wasDrawer = drawer;
      close(false);
      if (wasDrawer) document.querySelector('#query').focus({preventScroll:true});
    }
  }, true);
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && !event.isComposing && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) toggleNavigation();
      return;
    }
    if (!drawer) return;
    if (event.key === 'Escape') {
      // The first Escape clears an active search; the next closes the drawer.
      if (document.activeElement === search && search.value) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
    if (event.key === 'Tab') {
      const controls = [...sidebar.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')]
        .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length && !el.closest('details:not([open]) > :not(summary)'));
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }, true);
  function resize() {
    const focusedInside = sidebar.contains(document.activeElement);
    // Compact breakpoints share the drawer. A queued media event must not
    // dismiss a drawer the operator just opened after resizing.
    if (wide.matches) drawer = false;
    render();
    if (focusedInside && sidebar.inert) (mobile.matches ? mobileToggle : railToggle).focus();
  }
  wide.addEventListener('change', resize);
  mobile.addEventListener('change', resize);
  window.SidebarNavigation = {search:() => reveal(true), dismiss};
  render();
})();
