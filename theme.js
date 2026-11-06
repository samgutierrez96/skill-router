// Apply before styles paint so a saved dark preference never flashes light.
(() => {
  const key = 'skill-router-theme';
  const root = document.documentElement;
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = null;
  try { preference = localStorage.getItem(key); } catch { /* Storage can be disabled. */ }
  if (!['light', 'dark'].includes(preference)) preference = null;

  function apply(theme) {
    root.dataset.theme = theme;
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    const dark = theme === 'dark';
    button.setAttribute('aria-pressed', String(dark));
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    button.querySelector('[data-theme-label]').textContent = dark ? 'Light mode' : 'Dark mode';
  }

  function restore() {
    apply(preference || (system.matches ? 'dark' : 'light'));
  }
  restore();
  system.addEventListener('change', () => { if (!preference) restore(); });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    try { preference = localStorage.getItem(key); } catch { preference = null; }
    if (!['light', 'dark'].includes(preference)) preference = null;
    restore();
  });
  document.addEventListener('DOMContentLoaded', () => {
    restore();
    document.getElementById('theme-toggle').addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, preference); } catch { /* Still toggle for this page. */ }
      apply(preference);
    });
  });
})();
