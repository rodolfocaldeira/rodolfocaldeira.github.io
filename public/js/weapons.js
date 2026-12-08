/* Weapons, on every page of the site (blog, landing page, 404): a pixel shotgun, or two pixel Uzis near the middle of
 * the window. The crosshair button (top right) cycles shotgun, Uzis, off; keys 1 and 2 pick a weapon, Esc puts it away.
 * <body data-weapon="uzi"> starts with the Uzis out (the 404 page). They aim at the cursor. Uzis: hold the mouse button (or Space) and they fire in turns; shotgun: click. Every bullet punches a small chunky hole in the paper (.container) and knocks pixel
 * debris into the fire. The holes are a CSS mask on the paper, so the real page is untouched: reload (or
 * "Repair page") puts it back. Same mask idea as js/shotgun.js. No dependencies. */
(function () {
  var paper = document.querySelector('.container');
  if (!paper) return;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CELL = 6, MARGIN = 120, GAP = 62;                       // GAP: ms between shots (the two guns take turns)
  var aimX = window.innerWidth / 2, aimY = window.innerHeight / 3;
  var mode = 'off', last = 0, firing = false, turn = 0, timer = null, burst = 0;
  var parts = [], bullets = [], looping = false;
  var holes = [], mask = null, mw = 0, mh = 0, maskBusy = false, maskDone = 0, maskURL = null;
  var soundOn = true, actx = null, noiseBuf = null;
  try { soundOn = localStorage.getItem('blog:gunsound') !== 'off'; } catch (e) {}

  var fx = document.createElement('canvas');
  fx.className = 'uzi-fx'; fx.setAttribute('aria-hidden', 'true');
  document.body.appendChild(fx);
  var fctx = fx.getContext('2d');
  function sizeFx() { fx.width = window.innerWidth; fx.height = window.innerHeight; place(); aim(); }

  // An Uzi, pointing right: boxy receiver, short barrel, grip and a long magazine
  var SVG = '<svg viewBox="0 0 30 16" width="120" height="64" shape-rendering="crispEdges">' +
    '<rect x="0" y="4" width="5" height="1" fill="#55555e"/><rect x="0" y="4" width="1" height="4" fill="#55555e"/>' +
    '<rect x="4" y="3" width="19" height="5" fill="#3a3a42"/><rect x="4" y="3" width="19" height="1" fill="#7a7a85"/>' +
    '<rect x="6" y="5" width="6" height="1" fill="#2a2a30"/>' +
    '<rect x="23" y="4" width="6" height="2" fill="#2a2a30"/><rect x="23" y="4" width="6" height="1" fill="#55555e"/>' +
    '<rect x="26" y="2" width="1" height="2" fill="#2a2a30"/>' +
    '<rect x="8" y="8" width="5" height="8" fill="#2a2a30"/><rect x="8" y="8" width="1" height="8" fill="#3f3f48"/>' +
    '<rect x="14" y="8" width="1" height="2" fill="#2a2a30"/><rect x="14" y="10" width="4" height="1" fill="#2a2a30"/><rect x="17" y="8" width="1" height="3" fill="#2a2a30"/>' +
    '<rect x="29" y="4" width="1" height="2" fill="#d9c27a"/></svg>';
  var guns = [0, 1].map(function () {
    var g = document.createElement('div');
    g.className = 'uzi'; g.setAttribute('aria-hidden', 'true'); g.innerHTML = SVG;
    document.body.appendChild(g);
    return { el: g, x: 0, y: 0, angle: -Math.PI / 2 };
  });

  var sgun = document.createElement('div');
  sgun.className = 'sgun'; sgun.setAttribute('aria-hidden', 'true');
  sgun.innerHTML = '<svg viewBox="0 0 60 16" width="240" height="64" shape-rendering="crispEdges">' +
    '<rect x="0" y="6" width="18" height="7" fill="#7a4a21"/><rect x="0" y="6" width="18" height="2" fill="#94602f"/>' +
    '<rect x="16" y="4" width="10" height="7" fill="#4b4b52"/><rect x="16" y="4" width="10" height="2" fill="#6a6a73"/>' +
    '<rect x="26" y="5" width="32" height="3" fill="#2a2a30"/><rect x="26" y="5" width="32" height="1" fill="#55555e"/>' +
    '<rect x="26" y="8" width="28" height="2" fill="#3a3a42"/>' +
    '<rect x="30" y="10" width="14" height="4" fill="#7a4a21"/><rect x="30" y="10" width="14" height="1" fill="#94602f"/>' +
    '<rect x="57" y="3" width="2" height="2" fill="#d9c27a"/></svg>';
  document.body.appendChild(sgun);
  var sg = { el: sgun, x: 0, y: 0, angle: -Math.PI / 2 };

  var hud = document.createElement('div');
  hud.className = 'uzi-hud';
  hud.innerHTML = '<button type="button" class="uzi-sound"></button> <button type="button" class="uzi-repair">Repair page</button>';
  document.body.appendChild(hud);
  var soundBtn = hud.querySelector('.uzi-sound');
  function showSound() { soundBtn.textContent = 'Sound: ' + (soundOn ? 'on' : 'off'); }
  soundBtn.addEventListener('click', function () { soundOn = !soundOn; try { localStorage.setItem('blog:gunsound', soundOn ? 'on' : 'off'); } catch (e) {} showSound(); });
  hud.querySelector('.uzi-repair').addEventListener('click', repair);
  var weaponBtn = document.getElementById('shotgun-toggle');
  var NAMES = { shotgun: 'Shotgun', uzi: 'Uzis', off: 'Off' };
  var NEXT = { off: 'shotgun', shotgun: 'uzi', uzi: 'off' };       // the button: off, shotgun, Uzis, off ...
  function setMode(m) {
    mode = m; stop();
    var b = document.body.classList;
    b.toggle('weapon-shotgun', m === 'shotgun'); b.toggle('weapon-uzi', m === 'uzi'); b.toggle('uzi-on', m !== 'off');
    if (weaponBtn) {
      weaponBtn.setAttribute('aria-pressed', String(m !== 'off'));
      weaponBtn.title = NAMES[m] + ' (click for ' + NAMES[NEXT[m]].toLowerCase() + ')';
      weaponBtn.setAttribute('aria-label', 'Weapon: ' + NAMES[m].toLowerCase() + '. Switch to ' + NAMES[NEXT[m]].toLowerCase());
    }
    aim();
  }
  if (weaponBtn) weaponBtn.addEventListener('click', function () { setMode(NEXT[mode]); });
  showSound(); setMode(document.body.getAttribute('data-weapon') === 'uzi' ? 'uzi' : 'off');

  /* ---------- Guns: positions, aim, muzzle ---------- */
  function place() {
    var off = Math.min(210, window.innerWidth * 0.27), cx = window.innerWidth / 2;
    guns[0].x = cx - off; guns[1].x = cx + off;
    guns[0].y = guns[1].y = window.innerHeight - 22;
    sg.x = cx; sg.y = window.innerHeight - 18;
  }
  function aim() {
    sg.angle = Math.atan2(aimY - sg.y, aimX - sg.x);
    sgun.style.left = (sg.x - 32) + 'px'; sgun.style.top = (sg.y - 36) + 'px';
    sgun.style.transform = 'rotate(' + sg.angle + 'rad)' + (Math.cos(sg.angle) < 0 ? ' scaleY(-1)' : '');
    guns.forEach(function (g) {
      g.angle = Math.atan2(aimY - g.y, aimX - g.x);
      var flip = Math.cos(g.angle) < 0 ? ' scaleY(-1)' : '';
      g.el.style.left = (g.x - 40) + 'px'; g.el.style.top = (g.y - 32) + 'px';
      g.el.style.transform = 'rotate(' + g.angle + 'rad)' + flip;
    });
  }
  function sgMuzzle() {
    var oy = Math.cos(sg.angle) < 0 ? 10 : -10;
    return { x: sg.x + Math.cos(sg.angle) * 200 - Math.sin(sg.angle) * oy, y: sg.y + Math.sin(sg.angle) * 200 + Math.cos(sg.angle) * oy };
  }
  function muzzle(g) {
    var oy = Math.cos(g.angle) < 0 ? 12 : -12;                 // barrel centre: 76 px along, 12 px above the pivot
    return { x: g.x + Math.cos(g.angle) * 78 - Math.sin(g.angle) * oy, y: g.y + Math.sin(g.angle) * 78 + Math.cos(g.angle) * oy };
  }
  place(); aim(); sizeFx();
  window.addEventListener('resize', sizeFx);

  /* ---------- Input ---------- */
  function overUi(t) { return t && t.closest && t.closest('.controls, .uzi-hud'); }
  window.addEventListener('pointermove', function (e) { aimX = e.clientX; aimY = e.clientY; aim(); }, { passive: true });
  window.addEventListener('pointerdown', function (e) {
    if (mode === 'off' || overUi(e.target) || e.button > 0) return;
    e.preventDefault();
    aimX = e.clientX; aimY = e.clientY; aim();
    start();
  }, true);
  // armed: a click shoots, it never follows a link (turn the weapon off to use the links), as with the shotgun
  window.addEventListener('click', function (e) { if (mode !== 'off' && !overUi(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  window.addEventListener('pointerup', stop, true);
  window.addEventListener('pointercancel', stop, true);
  window.addEventListener('blur', stop);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { setMode('off'); return; }
    if (mode !== 'off') {
      if (e.key === '1') { setMode('uzi'); return; }
      if (e.key === '2') { setMode('shotgun'); return; }
      // keep the games and arrow-key navigation quiet while shooting
      if (['r', 'p', 's', 'f', 'ArrowLeft', 'ArrowRight'].indexOf(e.key.length === 1 ? e.key.toLowerCase() : e.key) !== -1) e.stopImmediatePropagation();
    }
    if (e.key === ' ' && mode !== 'off' && !overUi(e.target)) { e.preventDefault(); start(); }
  });
  window.addEventListener('keyup', function (e) { if (e.key === ' ') stop(); });

  function start() {
    if (firing || mode === 'off') return;
    firing = true; burst = 0; document.body.classList.add('uzi-down');
    if (mode === 'shotgun') { blastShot(); return; }
    fire(); timer = setInterval(fire, GAP);
  }
  function stop() { if (!firing) return; firing = false; clearInterval(timer); document.body.classList.remove('uzi-down'); }

  /* ---------- Shooting ---------- */
  function blastShot() {
    var now = Date.now();
    if (now - last < 380) return;
    last = now;
    var m = sgMuzzle();
    blast();
    if (!reduced) {
      sgun.animate([{ translate: '0 0' }, { translate: (-Math.cos(sg.angle) * 16) + 'px ' + (-Math.sin(sg.angle) * 16) + 'px' }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' });
      paper.animate([{ translate: '0 0' }, { translate: (Math.random() * 6 - 3) + 'px 3px' }, { translate: '0 0' }], { duration: 140 });
    }
    for (var i = 0; i < 12; i++) spark(m.x, m.y, sg.angle + (Math.random() - .5) * .9, 3 + Math.random() * 7, i % 2 ? '#ffd24a' : '#ff7a2a', 3 + Math.random() * 4, .35);
    for (var j = 0; j < 5; j++) smoke(m.x, m.y);
    var spread = 22 + Math.min(60, Math.hypot(aimX - m.x, aimY - m.y) * 0.07);
    for (var p = 0; p < 9; p++) {
      var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      bullets.push({ sx: m.x, sy: m.y, x: m.x, y: m.y, tx: aimX + Math.cos(a) * r, ty: aimY + Math.sin(a) * r, t: -Math.random() * 40, dur: reduced ? 1 : 70 + Math.random() * 60, big: true });
    }
    loop();
  }

  function fire() {
    var g = guns[turn]; turn = 1 - turn; burst++;
    var m = muzzle(g);
    var spread = Math.min(34, 6 + burst * 1.2);                // the longer you hold, the more it climbs and spreads
    var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    var tx = aimX + Math.cos(a) * r, ty = aimY + Math.sin(a) * r - Math.min(24, burst * 0.6);
    shot();
    if (!reduced) {
      g.el.animate([{ translate: '0 0' }, { translate: (-Math.cos(g.angle) * 9) + 'px ' + (-Math.sin(g.angle) * 9) + 'px' }, { translate: '0 0' }], { duration: 90, easing: 'ease-out' });
      if (burst % 2) paper.animate([{ translate: '0 0' }, { translate: (Math.random() * 4 - 2) + 'px ' + (Math.random() * 3 - 1) + 'px' }, { translate: '0 0' }], { duration: 70 });
    }
    for (var i = 0; i < 6; i++) spark(m.x, m.y, g.angle + (Math.random() - .5) * 1.1, 2 + Math.random() * 6, i % 2 ? '#ffd24a' : '#ff7a2a', 2 + Math.random() * 3, .18);
    if (burst % 3 === 0) smoke(m.x, m.y);
    bullets.push({ sx: m.x, sy: m.y, x: m.x, y: m.y, tx: tx, ty: ty, t: 0, dur: reduced ? 1 : 35 + Math.random() * 25 });
    // an ejected brass casing every other shot
    if (!reduced && burst % 2) parts.push({ x: g.x, y: g.y - 30, vx: (g.x < window.innerWidth / 2 ? -1 : 1) * (1 + Math.random() * 2), vy: -3 - Math.random() * 2, c: '#d9c27a', s: 3, life: 0.9, age: 0, g: 0.5 });
    loop();
  }

  function impact(x, y, big) {
    var rect = paper.getBoundingClientRect();
    var inside = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
    var colors = [accent(), '#ffffff'];
    if (inside) {
      colors = pieceColors(x, y);
      var rad = big ? 10 + Math.random() * 16 : 7 + Math.random() * 9;
      for (var cx = -rad; cx <= rad; cx += CELL) {
        for (var cy = -rad; cy <= rad; cy += CELL) {
          if (Math.hypot(cx, cy) < rad * (0.7 + Math.random() * 0.4)) holes.push(Math.floor((x - rect.left + MARGIN + cx) / CELL), Math.floor((y - rect.top + MARGIN + cy) / CELL));
        }
      }
      hud.classList.add('has-holes');
      if (!maskBusy) applyMask();
    }
    var n = reduced ? 2 : 4 + Math.floor(Math.random() * 4);
    for (var i = 0; i < n; i++) spark(x, y, Math.random() * Math.PI * 2, 1.5 + Math.random() * 5, colors[Math.floor(Math.random() * colors.length)], 3 + Math.random() * 5, 0, true);
    if (window.doomFire) window.doomFire.ignite(x, y, 2);
  }

  function accent() {
    var cs = getComputedStyle(document.documentElement);
    return (cs.getPropertyValue('--teal') || cs.getPropertyValue('--t-teal') || '#368b8f').trim();
  }
  function pieceColors(x, y) {
    var el = document.elementFromPoint(x, y), bg = null, fg = null;
    for (var d = 0; el && d < 8; d++, el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (!fg) fg = cs.color;
      if (!bg && cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') bg = cs.backgroundColor;
    }
    return [bg || '#ffffff', fg || '#333333', accent(), bg || '#ffffff'];
  }

  /* ---------- The mask: one canvas pixel per CELL, opaque where the page is still there ---------- */
  function applyMask() {
    var rect = paper.getBoundingClientRect();
    var w = Math.ceil((rect.width + MARGIN * 2) / CELL) + 1, h = Math.ceil((rect.height + MARGIN * 2 + 300) / CELL);
    var c;
    if (!mask || w > mw || h > mh) {                           // (re)build, then replay every hole
      mw = Math.max(w, mw); mh = Math.max(h, mh);
      mask = document.createElement('canvas'); mask.width = mw; mask.height = mh;
      c = mask.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, mw, mh);
      for (var i = 0; i < holes.length; i += 2) c.clearRect(holes[i], holes[i + 1], 1, 1);
    } else {
      c = mask.getContext('2d');
      for (var k = maskDone; k < holes.length; k += 2) c.clearRect(holes[k], holes[k + 1], 1, 1);
    }
    maskDone = holes.length; maskBusy = true;
    mask.toBlob(function (blob) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () {
        var s = paper.style;
        paper.classList.add('shot');
        s.webkitMaskImage = s.maskImage = 'url(' + url + ')';
        s.webkitMaskRepeat = s.maskRepeat = 'no-repeat';
        s.webkitMaskSize = s.maskSize = (mw * CELL) + 'px ' + (mh * CELL) + 'px';
        s.webkitMaskPosition = s.maskPosition = '-' + MARGIN + 'px -' + MARGIN + 'px';
        s.webkitMaskClip = s.maskClip = 'no-clip';
        if (maskURL) URL.revokeObjectURL(maskURL);
        maskURL = url; maskBusy = false;
        if (maskDone < holes.length) applyMask();
      };
      img.src = url;
    });
  }
  function repair() {
    holes = []; maskDone = 0; mask = null; mw = mh = 0;
    paper.classList.remove('shot');
    var s = paper.style;
    s.webkitMaskImage = s.maskImage = s.webkitMaskSize = s.maskSize = s.webkitMaskPosition = s.maskPosition = s.webkitMaskClip = s.maskClip = s.webkitMaskRepeat = s.maskRepeat = '';
    hud.classList.remove('has-holes');
  }

  /* ---------- Particles ---------- */
  function spark(x, y, a, speed, color, size, life, gravity) {
    parts.push({ x: x, y: y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - (gravity ? 2 : 0), c: color, s: size, life: life || 0, age: 0, g: gravity ? 0.45 : 0.05 });
  }
  function smoke(x, y) { parts.push({ x: x + Math.random() * 6 - 3, y: y, vx: Math.random() - .5, vy: -0.4 - Math.random() * 0.7, c: (getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#9aa7a8').trim(), s: 5 + Math.random() * 6, life: 0.8, age: 0, g: 0, smoke: true }); }

  function loop() {
    if (looping) return; looping = true; var t0 = performance.now();
    requestAnimationFrame(function f(now) {
      var dt = Math.min(48, now - t0); t0 = now; tick(dt);
      if (parts.length || bullets.length) requestAnimationFrame(f); else { looping = false; fctx.clearRect(0, 0, fx.width, fx.height); }
    });
  }
  function tick(dt) {
    var k = dt / 16.7;
    fctx.clearRect(0, 0, fx.width, fx.height);
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i];
      b.t += dt; if (b.t < 0) continue; var f = Math.min(1, b.t / b.dur), ox = b.x, oy = b.y;
      b.x = b.sx + (b.tx - b.sx) * f; b.y = b.sy + (b.ty - b.sy) * f;
      fctx.fillStyle = 'rgba(255,170,60,.7)'; fctx.fillRect(Math.round((b.x + ox) / 2) - 1, Math.round((b.y + oy) / 2) - 1, 2, 2);
      fctx.fillStyle = '#fff6c8'; fctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 3, 3);
      if (f >= 1) { impact(b.tx, b.ty, b.big); bullets.splice(i, 1); }
    }
    for (var j = parts.length - 1; j >= 0; j--) {
      var q = parts[j];
      q.age += dt / 1000; q.x += q.vx * k; q.y += q.vy * k; q.vy += q.g * k;
      if (q.life && q.age > q.life || q.y > fx.height + 20 || q.x < -20 || q.x > fx.width + 20) { parts.splice(j, 1); continue; }
      fctx.globalAlpha = (q.life ? 1 - q.age / q.life : 1) * (q.smoke ? 0.5 : 1);
      fctx.fillStyle = q.c; fctx.fillRect(Math.round(q.x), Math.round(q.y), Math.round(q.s), Math.round(q.s));
    }
    fctx.globalAlpha = 1;
  }

  /* ---------- Sound (synthesised): a short, dry crack per Uzi shot, a boom for the shotgun ---------- */
  function ctx() {
    if (!soundOn) return false;
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) { soundOn = false; return false; }
      actx = new AC(); noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 0.5), actx.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
    return true;
  }
  function noise(dur, vol, cutoff) {
    var t = actx.currentTime, n = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    n.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(actx.destination); n.start(t); n.stop(t + dur);
  }
  function blast() {
    if (!ctx()) return;
    noise(0.35, 0.9, 3200); noise(0.12, 0.7, 900);
    var t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.3);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.34);
  }
  function shot() {
    if (!ctx()) return;
    var t = actx.currentTime, n = actx.createBufferSource(), fl = actx.createBiquadFilter(), g = actx.createGain();
    n.buffer = noiseBuf; fl.type = 'bandpass'; fl.frequency.value = 1400 + Math.random() * 900; fl.Q.value = 0.7;
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    n.connect(fl); fl.connect(g); g.connect(actx.destination); n.start(t); n.stop(t + 0.08);
    var o = actx.createOscillator(), og = actx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.05);
    og.gain.setValueAtTime(0.18, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(og); og.connect(actx.destination); o.start(t); o.stop(t + 0.07);
  }
})();
