/* Dark mode and fire switches, top right. The choices are saved and apply on every page. */
(function () {
  var root = document.documentElement;
  var themeBtn = document.getElementById('theme-toggle'), fireBtn = document.getElementById('fire-toggle');
  if (!themeBtn || !fireBtn) return;

  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function saved(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  // Colour schemes, in the order the button cycles through them
  var THEMES = ['light', 'dark', 'purple', 'doom'];
  var NAMES = { light: 'Light', dark: 'Dark', purple: 'Purple', doom: 'Doom' };
  function current() { var t = root.getAttribute('data-theme'); return THEMES.indexOf(t) < 0 ? 'light' : t; }
  function apply(t) { root.setAttribute('data-theme', t); if (window.doomFire) window.doomFire.recolor(); showTheme(); }
  function showTheme() {
    var next = NAMES[THEMES[(THEMES.indexOf(current()) + 1) % THEMES.length]];
    themeBtn.setAttribute('aria-label', 'Colors: ' + NAMES[current()] + '. Switch to ' + next);
    themeBtn.title = NAMES[current()] + ' (next: ' + next + ')';
  }
  function showFire() {
    var on = root.getAttribute('data-fire') !== 'off';
    fireBtn.setAttribute('aria-pressed', String(on));
    fireBtn.setAttribute('aria-label', on ? 'Turn the fire off' : 'Turn the fire on');
    fireBtn.title = on ? 'Fire: on' : 'Fire: off';
  }

  themeBtn.addEventListener('click', function () {
    var next = THEMES[(THEMES.indexOf(current()) + 1) % THEMES.length];
    save('blog:theme', next); apply(next);
  });
  fireBtn.addEventListener('click', function () {
    var off = root.getAttribute('data-fire') !== 'off';
    if (off) root.setAttribute('data-fire', 'off'); else root.removeAttribute('data-fire');
    save('blog:fire', off ? 'off' : 'on');
    if (window.doomFire) window.doomFire.setEnabled(!off);
    showFire();
  });

  // Follow the system theme until the reader makes a choice
  if (window.matchMedia) {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
      if (saved('blog:theme')) return;
      apply(e.matches ? 'dark' : 'light');
    });
  }
  // Keep other open tabs in step
  window.addEventListener('storage', function (e) {
    if (e.key === 'blog:theme' && THEMES.indexOf(e.newValue) >= 0) apply(e.newValue);
    if (e.key === 'blog:fire') { var off = e.newValue === 'off'; if (off) root.setAttribute('data-fire', 'off'); else root.removeAttribute('data-fire'); if (window.doomFire) window.doomFire.setEnabled(!off); showFire(); }
  });
  showTheme(); showFire();
})();
