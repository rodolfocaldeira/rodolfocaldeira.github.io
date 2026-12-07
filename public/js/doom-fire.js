/* Doom fire background, after https://github.com/filipedeschamps/doom-fire-algorithm
 *
 * A grid of heat values 0..36. The bottom row is the fuel (36). Every frame each cell
 * copies the cell below it minus a random "decay" (0..2) and drifts sideways by that
 * same amount. FLAMES scales how often the decay applies: 1 is the original (short
 * flames), smaller is taller. The cursor sets cells on fire.
 */
(function () {
  var MAX = 36;
  var CELL = 9;       // css pixels per fire pixel (chunky)
  var FLAMES = 0.35;  // inferno
  var FRAME_MS = 33;  // ~30 fps, like the original

  // Colour ramps per scheme. Teal is built from the site's #368b8f.
  var RAMPS = {
    teal:   [[2, 10, 12], [6, 40, 44], [20, 90, 96], [54, 139, 143], [110, 200, 204], [200, 245, 245], [255, 255, 255]],
    purple: [[10, 4, 22], [40, 14, 76], [92, 44, 170], [150, 104, 240], [200, 170, 255], [240, 226, 255], [255, 255, 255]],
    doom:   [[7, 7, 7], [70, 8, 0], [160, 26, 4], [225, 84, 10], [252, 164, 30], [255, 232, 120], [255, 255, 255]]
  };
  function rampName() { var t = document.documentElement.getAttribute('data-theme'); return t === 'purple' || t === 'doom' ? t : 'teal'; }

  var canvas = document.getElementById('fire');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var lut = new Uint32Array(MAX + 1);
  function buildLut() {
    var STOPS = RAMPS[rampName()];
    for (var i = 0; i <= MAX; i++) {
      var t = i / MAX * (STOPS.length - 1);
      var a = Math.floor(t), b = Math.min(a + 1, STOPS.length - 1), f = t - a;
      var c = [0, 1, 2].map(function (k) { return Math.round(STOPS[a][k] + (STOPS[b][k] - STOPS[a][k]) * f); });
      var alpha = Math.min(255, Math.round(i / 7 * 255)); // the cool end fades out so the texture shows through
      lut[i] = (alpha << 24) | (c[2] << 16) | (c[1] << 8) | c[0]; // little-endian RGBA
    }
  }
  buildLut();

  var cols, rows, heat, img, px, last = 0;
  var enabled = document.documentElement.getAttribute('data-fire') !== 'off';
  var running = false;

  // Resizing keeps the fire burning: the old heat grid is copied into the new one,
  // anchored to the bottom-left, and any new cells at the bottom get fuel.
  function resize() {
    var oldHeat = heat, oldCols = cols, oldRows = rows;
    var newCols = Math.ceil(window.innerWidth / CELL);
    var newRows = Math.ceil(window.innerHeight / CELL);
    if (oldHeat && newCols === oldCols && newRows === oldRows) return;
    cols = newCols;
    rows = newRows;
    canvas.width = cols;
    canvas.height = rows;
    canvas.style.width = cols * CELL + 'px';
    canvas.style.height = rows * CELL + 'px';
    heat = new Uint8Array(cols * rows);
    img = ctx.createImageData(cols, rows);
    px = new Uint32Array(img.data.buffer);
    if (oldHeat) {
      var w = Math.min(cols, oldCols), h = Math.min(rows, oldRows);
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) heat[(rows - 1 - y) * cols + x] = oldHeat[(oldRows - 1 - y) * oldCols + x];
      }
    }
    for (var fx = 0; fx < cols; fx++) heat[(rows - 1) * cols + fx] = MAX;
    if (reduced) { if (!oldHeat) { for (var n = 0; n < rows * 3; n++) step(); } draw(); }
  }

  function step() {
    for (var y = 0; y < rows - 1; y++) {
      for (var x = 0; x < cols; x++) {
        var below = heat[(y + 1) * cols + x];
        if (below === 0) { heat[y * cols + x] = 0; continue; }
        var r = (Math.random() * 3) | 0;
        var loss = Math.random() < FLAMES ? r : 0;
        var dx = x + 1 - r;
        if (dx < 0) dx = 0; else if (dx >= cols) dx = cols - 1;
        heat[y * cols + dx] = below > loss ? below - loss : 0;
      }
    }
  }

  function draw() {
    for (var i = 0, n = heat.length; i < n; i++) px[i] = lut[heat[i]];
    ctx.putImageData(img, 0, 0);
  }

  function frame(now) {
    if (!enabled) { running = false; return; }
    window.requestAnimationFrame(frame);
    if (now - last < FRAME_MS) return;
    last = now;
    step();
    draw();
  }

  // Set a disc of cells on fire (the cursor does it, so does hovering the logo)
  function ignite(px, py, R) {
    if (!enabled) return;
    var cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
    for (var dy = -R; dy <= R; dy++) {
      for (var dx = -R; dx <= R; dx++) {
        var x = cx + dx, y = cy + dy;
        if (x >= 0 && x < cols && y >= 0 && y < rows && dx * dx + dy * dy <= R * R) heat[y * cols + x] = MAX;
      }
    }
    if (reduced) draw();
  }
  window.addEventListener('pointermove', function (e) { ignite(e.clientX, e.clientY, 3); });

  // Other scripts (the games) can feed the fire: doomFire.burst(strength 1..3)
  window.doomFire = {
    ignite: ignite,
    recolor: function () { buildLut(); if (reduced) draw(); },
    setEnabled: function (on) {
      enabled = on;
      if (on && !reduced && !running) { running = true; last = 0; window.requestAnimationFrame(frame); }
    },
    burst: function (strength) {
      var n = 4 + (strength || 1) * 5;
      for (var i = 0; i < n; i++) ignite(Math.random() * window.innerWidth, window.innerHeight - 10 - Math.random() * 60 * (strength || 1), 4 + (strength || 1) * 2);
    }
  };

  // Blog: hovering the logo lights a big fire under the paper's edge
  var logo = document.querySelector('.logo a');
  if (logo) logo.addEventListener('pointerenter', function () {
    var r = logo.getBoundingClientRect();
    for (var i = 0; i < 6; i++) ignite(r.left - 60 + Math.random() * (r.width + 120), window.innerHeight - 20 - Math.random() * 120, 6);
  });

  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 60); });

  resize();
  if (!reduced && enabled) { running = true; window.requestAnimationFrame(frame); }
})();
