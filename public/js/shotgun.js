/* Shotgun mode: a pixel shotgun at the bottom of the window aims at the cursor; a click fires a spread of
 * pellets that punch chunky holes in the page and knock pixel debris into the fire.
 * The holes are a CSS mask on the paper (.container), so the real page underneath is untouched:
 * reload (or "Repair") puts everything back. No dependencies. */
(function () {
  var btn = document.getElementById('shotgun-toggle');
  var paper = document.querySelector('.container');
  if (!btn || !paper) return;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CELL = 6, MARGIN = 120, COOLDOWN = 380, PELLETS = 9;
  var on = false, built = false, last = 0;
  var gun, hud, hudText, repairBtn, fx, fctx;
  var aimX = window.innerWidth / 2, aimY = window.innerHeight / 3;
  var parts = [], pellets = [], looping = false;
  var holes = [], mask = null, mw = 0, mh = 0, maskBusy = false, maskDirty = false, maskURL = null;
  var soundOn = true, actx = null, noiseBuf = null;
  try { soundOn = localStorage.getItem('blog:gunsound') !== 'off'; } catch (e) {}

  /* ---------- Build the gun, the HUD and the effects canvas (once) ---------- */
  function build() {
    built = true;
    fx = document.createElement('canvas');
    fx.className = 'gun-fx'; fx.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fx); fctx = fx.getContext('2d'); sizeFx();

    gun = document.createElement('div');
    gun.className = 'gun'; gun.setAttribute('aria-hidden', 'true');
    gun.innerHTML = '<svg viewBox="0 0 60 16" width="240" height="64" shape-rendering="crispEdges">' +
      '<rect x="0" y="6" width="18" height="7" fill="#7a4a21"/><rect x="0" y="6" width="18" height="2" fill="#94602f"/>' +   // stock
      '<rect x="16" y="4" width="10" height="7" fill="#4b4b52"/><rect x="16" y="4" width="10" height="2" fill="#6a6a73"/>' + // receiver
      '<rect x="26" y="5" width="32" height="3" fill="#2a2a30"/><rect x="26" y="5" width="32" height="1" fill="#55555e"/>' +  // barrel
      '<rect x="26" y="8" width="28" height="2" fill="#3a3a42"/>' +                                                           // magazine tube
      '<rect x="30" y="10" width="14" height="4" fill="#7a4a21"/><rect x="30" y="10" width="14" height="1" fill="#94602f"/>' + // pump
      '<rect x="57" y="3" width="2" height="2" fill="#d9c27a"/></svg>';
    document.body.appendChild(gun);

    hud = document.createElement('div');
    hud.className = 'gun-hud';
    hud.innerHTML = '<span class="gun-hud-text" aria-live="polite"></span> <button type="button" class="gun-sound"></button> <button type="button" class="gun-repair">Repair page</button>';
    document.body.appendChild(hud);
    hudText = hud.querySelector('.gun-hud-text'); repairBtn = hud.querySelector('.gun-repair');
    var soundBtn = hud.querySelector('.gun-sound');
    function showSound() { soundBtn.textContent = 'Sound: ' + (soundOn ? 'on' : 'off'); }
    soundBtn.addEventListener('click', function () { soundOn = !soundOn; try { localStorage.setItem('blog:gunsound', soundOn ? 'on' : 'off'); } catch (e) {} showSound(); });
    repairBtn.addEventListener('click', repair);
    showSound();
    hudText.textContent = 'Shotgun mode. Click to fire, Esc to stop.';
    window.addEventListener('resize', sizeFx);
  }
  function sizeFx() { if (!fx) return; fx.width = window.innerWidth; fx.height = window.innerHeight; }

  /* ---------- Mode on / off ---------- */
  function setMode(v) {
    on = v;
    if (on && !built) build();
    document.body.classList.toggle('shotgun-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Shotgun: on (Esc to stop)' : 'Shotgun';
    btn.setAttribute('aria-label', on ? 'Put the shotgun away' : 'Shoot the page with a shotgun');
    if (on) { aim(aimX, aimY); updateHud(); }
  }
  function updateHud() { if (repairBtn) repairBtn.style.display = holes.length ? '' : 'none'; }
  btn.addEventListener('click', function () { setMode(!on); });

  /* ---------- Input ---------- */
  function overUi(t) { return t && t.closest && t.closest('.controls, .gun-hud'); }
  window.addEventListener('pointermove', function (e) { if (on) { aimX = e.clientX; aimY = e.clientY; aim(aimX, aimY); } }, { passive: true });
  window.addEventListener('pointerdown', function (e) {
    if (!on || overUi(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    aimX = e.clientX; aimY = e.clientY; aim(aimX, aimY);
    shoot(aimX, aimY);
  }, true);
  window.addEventListener('click', function (e) { if (on && !overUi(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  window.addEventListener('keydown', function (e) {
    if (!on) return;
    if (e.key === 'Escape') { setMode(false); return; }
    // keep the games and arrow-key navigation quiet while shooting
    if (['r', 'p', 's', 'f', 'ArrowLeft', 'ArrowRight'].indexOf(e.key.length === 1 ? e.key.toLowerCase() : e.key) !== -1) e.stopImmediatePropagation();
  }, true);

  /* ---------- Gun geometry ---------- */
  var pivotX = 0, pivotY = 0, angle = -Math.PI / 2;
  function aim(x, y) {
    pivotX = window.innerWidth / 2; pivotY = window.innerHeight - 18;
    angle = Math.atan2(y - pivotY, x - pivotX);
    var flip = Math.cos(angle) < 0 ? ' scaleY(-1)' : '';
    gun.style.left = (pivotX - 32) + 'px'; gun.style.top = (pivotY - 36) + 'px';
    gun.style.transform = 'rotate(' + angle + 'rad)' + flip;
  }
  function muzzle() {
    var oy = Math.cos(angle) < 0 ? 10 : -10;                       // barrel centre, 200px along the gun
    return { x: pivotX + Math.cos(angle) * 200 - Math.sin(angle) * oy, y: pivotY + Math.sin(angle) * 200 + Math.cos(angle) * oy };
  }

  /* ---------- Shooting ---------- */
  function shoot(x, y) {
    var now = Date.now();
    if (now - last < COOLDOWN) return;
    last = now;
    var m = muzzle();
    blast();
    if (!reduced) {
      gun.animate([{ translate: '0 0' }, { translate: (-Math.cos(angle) * 16) + 'px ' + (-Math.sin(angle) * 16) + 'px' }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' });
      paper.animate([{ translate: '0 0' }, { translate: (Math.random() * 6 - 3) + 'px 3px' }, { translate: '0 0' }], { duration: 140 });
    }
    // muzzle flash and smoke
    for (var i = 0; i < 12; i++) spark(m.x, m.y, angle + (Math.random() - .5) * .9, 3 + Math.random() * 7, i % 2 ? '#ffd24a' : '#ff7a2a', 3 + Math.random() * 4, .35);
    for (var j = 0; j < 5; j++) smoke(m.x, m.y);
    // pellets scatter around the aim point
    var spread = 22 + Math.min(60, Math.hypot(x - m.x, y - m.y) * 0.07);
    for (var p = 0; p < PELLETS; p++) {
      var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      pellets.push({ sx: m.x, sy: m.y, x: m.x, y: m.y, tx: x + Math.cos(a) * r, ty: y + Math.sin(a) * r, t: 0, dur: reduced ? 1 : 70 + Math.random() * 60, delay: reduced ? 0 : Math.random() * 40 });
    }
    loop();
    // pump action, after the shot
    pump();
  }

  function impact(x, y) {
    var rect = paper.getBoundingClientRect();
    var inside = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
    var colors = [accent(), '#ffffff'];
    if (inside) {
      colors = pieceColors(x, y);
      var r = 10 + Math.random() * 16;
      for (var cx = -r; cx <= r; cx += CELL) {
        for (var cy = -r; cy <= r; cy += CELL) {
          if (Math.hypot(cx, cy) < r * (0.7 + Math.random() * 0.4)) holes.push(Math.floor((x - rect.left + MARGIN + cx) / CELL), Math.floor((y - rect.top + MARGIN + cy) / CELL));
        }
      }
      maskDirty = true; scheduleMask(); updateHud();
    }
    var n = reduced ? 3 : 8 + Math.floor(Math.random() * 6);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      spark(x, y, a, 1.5 + Math.random() * 6, colors[Math.floor(Math.random() * colors.length)], 4 + Math.random() * 6, 0, true);
    }
    smoke(x, y);
    if (window.doomFire) window.doomFire.ignite(x, y, 3);          // the hole lets the fire through
  }

  // The scheme's accent colour (blog: --teal, landing page: --t-teal)
  function accent() {
    var cs = getComputedStyle(document.documentElement);
    return (cs.getPropertyValue('--teal') || cs.getPropertyValue('--t-teal') || '#368b8f').trim();
  }

  // Colours of whatever was hit: its background, its text colour, and the site teal
  function pieceColors(x, y) {
    var el = document.elementFromPoint(x, y), bg = null, fg = null;
    for (var d = 0; el && d < 8; d++, el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (!fg) fg = cs.color;
      if (!bg && cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') bg = cs.backgroundColor;
    }
    return [bg || '#ffffff', fg || '#333333', accent(), bg || '#ffffff'];
  }

  /* ---------- The mask: a canvas of cells, opaque where the page is still there ---------- */
  function scheduleMask() { if (!maskBusy) applyMask(); }
  // One canvas pixel per CELL of page, scaled up with image-rendering: pixelated, so encoding stays fast
  function applyMask() {
    var rect = paper.getBoundingClientRect();
    var w = Math.ceil((rect.width + MARGIN * 2) / CELL) + 1, h = Math.ceil((rect.height + MARGIN * 2 + 300) / CELL);
    if (!mask || w > mw || h > mh) {                              // (re)build, then replay every hole
      mw = Math.max(w, mw); mh = Math.max(h, mh);
      mask = document.createElement('canvas'); mask.width = mw; mask.height = mh;
      var c = mask.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, mw, mh);
      for (var i = 0; i < holes.length; i += 2) c.clearRect(holes[i], holes[i + 1], 1, 1);
      maskDone = holes.length;
    } else {
      var ctx = mask.getContext('2d');
      for (var k = maskDone; k < holes.length; k += 2) ctx.clearRect(holes[k], holes[k + 1], 1, 1);
      maskDone = holes.length;
    }
    maskBusy = true; maskDirty = false;
    mask.toBlob(function (blob) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () {
        var v = 'url(' + url + ')';
        var s = paper.style;
        paper.classList.add('shot');
        s.webkitMaskImage = s.maskImage = v;
        s.webkitMaskRepeat = s.maskRepeat = 'no-repeat';
        s.webkitMaskSize = s.maskSize = (mw * CELL) + 'px ' + (mh * CELL) + 'px';
        s.webkitMaskPosition = s.maskPosition = '-' + MARGIN + 'px -' + MARGIN + 'px';
        s.webkitMaskClip = s.maskClip = 'no-clip';
        if (maskURL) URL.revokeObjectURL(maskURL);
        maskURL = url; maskBusy = false;
        if (maskDirty || maskDone < holes.length) scheduleMask();
      };
      img.src = url;
    });
  }
  var maskDone = 0;

  function repair() {
    holes = []; maskDone = 0; mask = null; mw = mh = 0;
    paper.classList.remove('shot');
    var s = paper.style;
    s.webkitMaskImage = s.maskImage = s.webkitMaskSize = s.maskSize = s.webkitMaskPosition = s.maskPosition = s.webkitMaskClip = s.maskClip = s.webkitMaskRepeat = s.maskRepeat = '';
    updateHud();
  }

  /* ---------- Particles ---------- */
  function spark(x, y, a, speed, color, size, life, gravity) {
    parts.push({ x: x, y: y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - (gravity ? 2 : 0), c: color, s: size, life: life || 0, age: 0, g: gravity ? 0.45 : 0.05 });
  }
  function smoke(x, y) { parts.push({ x: x + Math.random() * 10 - 5, y: y, vx: Math.random() * 1.2 - .6, vy: -0.4 - Math.random() * 0.8, c: (getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#9aa7a8').trim(), s: 6 + Math.random() * 8, life: 0.9, age: 0, g: 0, smoke: true }); }

  function loop() { if (looping) return; looping = true; var t0 = performance.now(); requestAnimationFrame(function f(now) { var dt = Math.min(48, now - t0); t0 = now; tick(dt); if (parts.length || pellets.length) requestAnimationFrame(f); else { looping = false; fctx.clearRect(0, 0, fx.width, fx.height); } }); }
  function tick(dt) {
    var k = dt / 16.7;
    fctx.clearRect(0, 0, fx.width, fx.height);
    for (var i = pellets.length - 1; i >= 0; i--) {                   // pellets in flight, with a short trail
      var p = pellets[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt; var f = Math.min(1, p.t / p.dur);
      var ox = p.x, oy = p.y;
      p.x = p.sx + (p.tx - p.sx) * f; p.y = p.sy + (p.ty - p.sy) * f;
      fctx.fillStyle = 'rgba(255,160,60,.75)'; fctx.fillRect(Math.round((p.x + ox) / 2) - 1, Math.round((p.y + oy) / 2) - 1, 2, 2);
      fctx.fillStyle = '#fff6c8'; fctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      if (f >= 1) { impact(p.tx, p.ty); pellets.splice(i, 1); }
    }
    for (var j = parts.length - 1; j >= 0; j--) {
      var q = parts[j];
      q.age += dt / 1000; q.x += q.vx * k; q.y += q.vy * k; q.vy += q.g * k;
      if (q.life && q.age > q.life || q.y > fx.height + 20 || q.x < -20 || q.x > fx.width + 20) { parts.splice(j, 1); continue; }
      var a = q.life ? 1 - q.age / q.life : 1;
      fctx.globalAlpha = q.smoke ? a * 0.5 : a;
      fctx.fillStyle = q.c; fctx.fillRect(Math.round(q.x), Math.round(q.y), Math.round(q.s), Math.round(q.s));
    }
    fctx.globalAlpha = 1;
  }

  /* ---------- Sounds (synthesised) ---------- */
  function audio() {
    if (!soundOn) return false;
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      actx = new AC(); noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 0.5), actx.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
    return true;
  }
  function noise(dur, vol, cutoff, type, delay) {
    var t = actx.currentTime + (delay || 0), n = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    n.buffer = noiseBuf; f.type = type || 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(actx.destination); n.start(t); n.stop(t + dur);
  }
  function blast() {
    if (!audio()) return;
    noise(0.35, 0.9, 3200); noise(0.12, 0.7, 900);
    var t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.3);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.34);
  }
  function pump() { if (!audio()) return; noise(0.04, 0.35, 2500, 'highpass', 0.18); noise(0.05, 0.4, 1800, 'highpass', 0.3); }
})();
