/* Dark mode and fire switches, top right. The choices are saved and apply on every page. */
(function () {
  var root = document.documentElement;
  var themeBtn = document.getElementById('theme-toggle'), fireBtn = document.getElementById('fire-toggle');
  if (!themeBtn || !fireBtn) return;

  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function saved(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  function showTheme() {
    var dark = root.getAttribute('data-theme') === 'dark';
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    themeBtn.title = dark ? 'Light mode' : 'Dark mode';
  }
  function showFire() {
    var on = root.getAttribute('data-fire') !== 'off';
    fireBtn.setAttribute('aria-pressed', String(on));
    fireBtn.setAttribute('aria-label', on ? 'Turn the fire off' : 'Turn the fire on');
    fireBtn.title = on ? 'Fire: on' : 'Fire: off';
  }

  themeBtn.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next); save('blog:theme', next); showTheme();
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
      root.setAttribute('data-theme', e.matches ? 'dark' : 'light'); showTheme();
    });
  }
  // Keep other open tabs in step
  window.addEventListener('storage', function (e) {
    if (e.key === 'blog:theme' && e.newValue) { root.setAttribute('data-theme', e.newValue); showTheme(); }
    if (e.key === 'blog:fire') { var off = e.newValue === 'off'; if (off) root.setAttribute('data-fire', 'off'); else root.removeAttribute('data-fire'); if (window.doomFire) window.doomFire.setEnabled(!off); showFire(); }
  });
  showTheme(); showFire();
})();
