// Quiet background animation for the intro: a test digit is scanned by a 3x3 filter,
// two pooled feature maps fill in behind it, and the evidence flows into ten output nodes.
// Drawn faintly behind the text; honours prefers-reduced-motion and pauses when off screen.
const cv = document.getElementById('hero-bg');
// Only run when the stylesheet has placed the canvas behind the text; with a stale or
// missing stylesheet it would otherwise render full size on top of the intro.
// On narrow screens it is hidden, so wait until the window is wide enough (an iPad
// turned to landscape, a resized window) instead of dropping it for good.
const wide = matchMedia('(min-width: 1041px)');
if (cv && getComputedStyle(cv).position !== 'absolute') cv.remove();
else if (cv && wide.matches) start(cv);
else if (cv) wide.addEventListener?.('change', function once() { if (wide.matches) { wide.removeEventListener('change', once); start(cv); } });

async function start(cv) {
  const g = cv.getContext('2d');
  const W = 560, H = 440;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  g.scale(dpr, dpr);

  let samples;
  try { samples = await (await fetch('model/samples.json')).json(); } catch (e) { return; }
  // one example per digit, cycled in a fixed shuffled order
  const pick = [];
  for (const d of [3, 7, 0, 5, 2, 8, 4, 9, 1, 6]) { const s = samples.find((x) => +x.label === d); if (s) pick.push(s); }
  if (!pick.length) return;

  // two hand-set 3x3 filters (vertical and horizontal edges), ReLU, then 2x2 max pool to 14x14
  const KS = [[-1, 0, 1, -2, 0, 2, -1, 0, 1], [-1, -2, -1, 0, 0, 0, 1, 2, 1]];
  const feats = pick.map((s) => KS.map((k) => {
    const c = new Float32Array(28 * 28);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
      let v = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const yy = y + j, xx = x + i;
        if (yy >= 0 && yy < 28 && xx >= 0 && xx < 28) v += s.pixels[yy * 28 + xx] * k[(j + 1) * 3 + i + 1];
      }
      c[y * 28 + x] = Math.abs(v);
    }
    const p = new Float32Array(14 * 14); let m = 1e-6;
    for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
      const v = Math.max(c[(2 * y) * 28 + 2 * x], c[(2 * y) * 28 + 2 * x + 1], c[(2 * y + 1) * 28 + 2 * x], c[(2 * y + 1) * 28 + 2 * x + 1]);
      p[y * 14 + x] = v; m = Math.max(m, v);
    }
    return p.map((v) => v / m);
  }));

  let C = {};
  const readTheme = () => {
    const cs = getComputedStyle(document.documentElement);
    for (const k of ['pos', 'neg', 'hi', 'line', 'muted', 'ink', 'bg']) C[k] = cs.getPropertyValue('--' + k).trim();
  };
  readTheme();
  new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', readTheme);

  // layout
  const IN = { x: 24, y: 94, c: 9 };            // 28x28 input, 252px
  const FM = [{ x: 318, y: 84, c: 8 }, { x: 318, y: 244, c: 8 }]; // two 14x14 maps, 112px, one above the other
  const OUT = { x: 522, y0: 67, dy: 34 };       // ten output nodes
  const SCAN = 4.6, HOLD = 2.2, FADE = 0.8, CYCLE = SCAN + HOLD + FADE;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, visible = true, t0 = null;

  function frame(now) {
    if (t0 === null) t0 = now;
    const t = reduce.matches ? SCAN + 1 : Math.max(0, now - t0) / 1000;
    const k = reduce.matches ? 0 : Math.floor(t / CYCLE) % pick.length;
    const lt = reduce.matches ? SCAN + 1 : t % CYCLE;
    const fade = lt > SCAN + HOLD ? 1 - (lt - SCAN - HOLD) / FADE : Math.min(1, lt / 0.5);
    const scan = Math.min(1, lt / SCAN);
    const s = pick[k], F = feats[k];
    g.clearRect(0, 0, W, H);

    // input grid: faint lattice, ink in blue
    g.globalAlpha = 1;
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= 28; i += 2) {
      g.moveTo(IN.x + i * IN.c + 0.5, IN.y); g.lineTo(IN.x + i * IN.c + 0.5, IN.y + 28 * IN.c);
      g.moveTo(IN.x, IN.y + i * IN.c + 0.5); g.lineTo(IN.x + 28 * IN.c, IN.y + i * IN.c + 0.5);
    }
    g.stroke();
    g.fillStyle = C.pos;
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
      const v = s.pixels[y * 28 + x];
      if (v < 0.05) continue;
      g.globalAlpha = v * 0.55 * fade;
      g.fillRect(IN.x + x * IN.c + 1, IN.y + y * IN.c + 1, IN.c - 2, IN.c - 2);
    }

    // scan position over the 14x14 pooled grid (row by row)
    const n = Math.floor(scan * 196);
    const sx = n % 14, sy = Math.floor(n / 14);

    // feature maps fill in up to the scan position
    FM.forEach((fm, m) => {
      g.globalAlpha = 0.9;
      g.strokeStyle = C.line;
      g.strokeRect(fm.x - 0.5, fm.y - 0.5, 14 * fm.c + 1, 14 * fm.c + 1);
      g.fillStyle = m ? C.neg : C.pos;
      for (let i = 0; i < Math.min(n + 1, 196); i++) {
        const v = F[m][i];
        if (v < 0.08) continue;
        g.globalAlpha = v * 0.6 * fade;
        g.fillRect(fm.x + (i % 14) * fm.c + 0.5, fm.y + Math.floor(i / 14) * fm.c + 0.5, fm.c - 1, fm.c - 1);
      }
    });

    if (scan < 1) {
      // 3x3 filter box on the input (centred on the 2x2 pooled patch) and a link to the cell it writes
      const fx = IN.x + (2 * sx - 0.5) * IN.c, fy = IN.y + (2 * sy - 0.5) * IN.c;
      g.globalAlpha = 0.75 * fade; g.strokeStyle = C.hi; g.lineWidth = 1.5;
      g.strokeRect(fx, fy, 3 * IN.c, 3 * IN.c);
      for (const fm of FM) {
        const tx = fm.x + sx * fm.c + fm.c / 2, ty = fm.y + sy * fm.c + fm.c / 2;
        g.globalAlpha = 0.3 * fade; g.lineWidth = 1; g.strokeStyle = C.hi;
        g.beginPath(); g.moveTo(fx + 3 * IN.c, fy + 1.5 * IN.c); g.lineTo(tx, ty); g.stroke();
        g.globalAlpha = 0.8 * fade; g.fillStyle = C.hi;
        g.fillRect(tx - fm.c / 2 + 0.5, ty - fm.c / 2 + 0.5, fm.c - 1, fm.c - 1);
      }
    }

    // connections to output nodes, then the winning node lights up
    const lab = +s.label;
    const win = Math.max(0, Math.min(1, (lt - SCAN) / 0.9));
    const ex = FM[0].x + 14 * FM[0].c + 6, ey = (FM[0].y + FM[1].y + 14 * FM[1].c) / 2;
    g.lineWidth = 1;
    for (let d = 0; d < 10; d++) {
      const oy = OUT.y0 + d * OUT.dy;
      const on = d === lab;
      g.globalAlpha = (0.18 + (on ? 0.45 * win : 0)) * fade;
      g.strokeStyle = on && win > 0 ? C.pos : C.line;
      g.beginPath(); g.moveTo(ex, ey); g.bezierCurveTo(ex + 40, ey, OUT.x - 50, oy, OUT.x - 9, oy); g.stroke();
      // travelling pulse while scanning
      if (scan < 1) {
        const p = ((lt * 0.55 + d * 0.13) % 1);
        const bx = cubic(ex, ex + 40, OUT.x - 50, OUT.x - 9, p), by = cubic(ey, ey, oy, oy, p);
        g.globalAlpha = 0.35 * fade * Math.sin(Math.PI * p); g.fillStyle = C.pos;
        g.beginPath(); g.arc(bx, by, 1.8, 0, 7); g.fill();
      }
      g.globalAlpha = (on ? 0.35 + 0.55 * win : 0.35) * fade;
      g.strokeStyle = on && win > 0 ? C.pos : C.muted;
      g.fillStyle = on && win > 0 ? C.pos : 'transparent';
      g.beginPath(); g.arc(OUT.x, oy, 7, 0, 7);
      if (on && win > 0) { g.globalAlpha = 0.5 * win * fade; g.fill(); g.globalAlpha = (0.35 + 0.55 * win) * fade; }
      g.stroke();
      g.globalAlpha = (on ? 0.4 + 0.5 * win : 0.4) * fade;
      g.fillStyle = C.muted; g.font = '500 11px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(String(d), OUT.x + 13, oy + 0.5);
    }
    g.globalAlpha = 1;

    if (!reduce.matches && visible && !document.hidden) raf = requestAnimationFrame(frame);
    else raf = 0;
  }
  const cubic = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(cv);
  document.addEventListener('visibilitychange', kick);
  reduce.addEventListener?.('change', kick);
  new MutationObserver(() => { if (!raf) requestAnimationFrame(frame); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  kick();
}

// ------------------------------------------------------------------ phone menu (same as the portfolio)
{
  const hdr = document.querySelector('header.top'), btn = document.getElementById('menu-btn');
  const set = (open) => { hdr.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); };
  btn.addEventListener('click', () => set(!hdr.classList.contains('open')));
  document.querySelectorAll('#site-nav a').forEach((a) => a.addEventListener('click', () => set(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  // show the header once the intro has scrolled away (hysteresis so it doesn't flicker), as on the portfolio
  const intro = document.querySelector('main .intro');
  const onScroll = () => {
    const r = intro ? intro.getBoundingClientRect() : { bottom: 0 }, on = hdr.classList.contains('show');
    const show = on ? r.bottom < 160 : r.bottom < 100;
    if (show !== on) hdr.classList.toggle('show', show);
    if (!show) set(false);
  };
  window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll); onScroll();
  matchMedia('(min-width: 721px)').addEventListener?.('change', (e) => { if (e.matches) set(false); });
}

