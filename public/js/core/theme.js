/* Shared preference for the host shell and same-origin Stockroom iframes. */
(function () {
  'use strict';
  const key = 'stockroom-theme';
  const root = document.documentElement;
  function apply(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    const button = document.getElementById('shell-theme-toggle');
    if (!button) return;
    const action = dark ? 'Light mode' : 'Dark mode';
    button.querySelector('span').textContent = action;
    button.querySelector('use').setAttribute('href', '/stockroom/assets/icons.svg?v=2#' + (dark ? 'sun' : 'moon'));
    button.setAttribute('aria-label', 'Switch to ' + action.toLowerCase());
    button.setAttribute('aria-pressed', String(dark));
  }
  function read() {
    try { return localStorage.getItem(key) === 'dark'; }
    catch (_) { return root.dataset.theme === 'dark'; }
  }
  function toggle() {
    const dark = root.dataset.theme !== 'dark';
    apply(dark);
    try { localStorage.setItem(key, dark ? 'dark' : 'light'); }
    catch (_) { console.warn('Theme preference could not be saved.'); }
  }
  apply(read());
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(read());
  });
  document.addEventListener('DOMContentLoaded', () => {
    apply(read());
    const button = document.getElementById('shell-theme-toggle');
    if (button) button.addEventListener('click', toggle);
  }, {once: true});
})();
