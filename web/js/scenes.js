// The nine scenes. Each one is a pure function of (progress t in 0..1, wall-clock time, model run A),
// so play / pause / scrub / step all come for free.
import {
  P, BOT_COLORS, seg, lerp, clamp, easeInOut, easeOut, backOut, rand,
  tile, gridLines, label, pill, arrow, bot, rr, fmt, CMAPS,
} from './gfx.js';

export const W = 960, H = 540;
const pct = (p) => (p * 100).toFixed(p > 0.995 || p < 0.005 ? 1 : 1) + '%';
const num = (v, d = 2) => v.toFixed(d);

// --------------------------------------------------------------- 1. the drawing
const sDraw = {
  key: 'draw', title: 'Your drawing',
  caption: () => 'It starts as a picture: nothing but light and dark dots on a screen.',
  dur: 6,
  draw(ctx, t, time, A) {
    const s = backOut(seg(t, 0, 0.25));
    const size = 290 * s, cx = 330, cy = 270 + Math.sin(time * 1.3) * 4;
    const x = cx - size / 2, y = cy - size / 2;
    if (size > 2) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
      rr(ctx, x - 12, y - 12, size + 24, size + 24, 26); ctx.fillStyle = P.panel; ctx.fill();
      ctx.restore();
      rr(ctx, x, y, size, size, 16); ctx.fillStyle = '#10164a'; ctx.fill();
      ctx.drawImage(A.raw, x, y, size, size);
    }
    pill(ctx, `${A.raw.width} × ${A.raw.height} screen pixels`, cx, 465, { alpha: seg(t, 0.2, 0.3), color: P.yellow });

    // magnifying lens sliding along the stroke
    const lt = seg(t, 0.32, 1);
    if (lt > 0 && A.inkPts.length) {
      const pi = Math.min(A.inkPts.length - 1, Math.floor(easeInOut(lt) * (A.inkPts.length - 1)));
      const [u, v] = A.inkPts[pi];
      const px = cx - 145 + u * 290, py = cy - 145 + v * 290;
      const lx = 720, ly = 250, R = 120 * easeOut(seg(t, 0.32, 0.45));
      ctx.save();
      ctx.globalAlpha = seg(t, 0.32, 0.4);
      ctx.strokeStyle = P.yellow; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(lx - R * 0.95, ly); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(px, py, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      if (R > 2) {
        const n = 14, k = A.raw.width / 290; // n x n screen pixels inside the lens
        const sx = Math.round(u * A.raw.width - (n * k) / 2), sy = Math.round(v * A.raw.height - (n * k) / 2);
        ctx.save();
        ctx.beginPath(); ctx.arc(lx, ly, R, 0, Math.PI * 2); ctx.fillStyle = '#10164a'; ctx.fill(); ctx.clip();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(A.raw, sx, sy, n * k, n * k, lx - R, ly - R, 2 * R, 2 * R);
        gridLines(ctx, lx - R, ly - R, 2 * R, Math.round(n * k), 0.25);
        ctx.restore();
        ctx.save();
        ctx.lineWidth = 10; ctx.strokeStyle = P.yellow;
        ctx.beginPath(); ctx.arc(lx, ly, R + 5, 0, Math.PI * 2); ctx.stroke();
        ctx.lineCap = 'round'; ctx.lineWidth = 18; ctx.strokeStyle = P.orange;
        ctx.beginPath(); ctx.moveTo(lx + R * 0.75, ly + R * 0.75); ctx.lineTo(lx + R * 1.15, ly + R * 1.15); ctx.stroke();
        ctx.restore();
        label(ctx, 'zoomed in: just tiny squares', lx, ly + R + 60, { alpha: seg(t, 0.45, 0.55), color: P.ink, size: 17 });
      }
    }
    // the crew arrives
    for (let i = 0; i < 3; i++) {
      const a = backOut(seg(t, 0.1 + i * 0.06, 0.3 + i * 0.06));
      bot(ctx, 80 + i * 0 + 0, 140 + i * 120 + Math.sin(time * 2 + i) * 6, 22 * a, BOT_COLORS[i], time, { look: 1, blink: i });
    }
  },
  math: (A) => `<p>The drawing pad is a <b>${A.raw.width} × ${A.raw.height}</b> canvas. Each pixel stores red, green, blue and
    opacity; we only use opacity (how much ink is there). That is <b>${(A.raw.width * A.raw.height).toLocaleString()}</b>
    numbers, far too many and in the wrong format for the model, so step 2 shrinks them.</p>`,
};

// --------------------------------------------------------------- 2. pixels to numbers
const sPixels = {
  key: 'pixels', title: 'From picture to numbers',
  caption: () => 'The drawing is cropped, shrunk to 28 × 28 and turned into 784 numbers.',
  dur: 8,
  draw(ctx, t, time, A) {
    const T = { x: 40, y: 130, s: 260 };
    const G = { x: 360, y: 90, s: 330 };
    const fadeTab = 1 - seg(t, 0.55, 0.7) * 0.6;
    ctx.save(); ctx.globalAlpha = fadeTab;
    rr(ctx, T.x - 8, T.y - 8, T.s + 16, T.s + 16, 20); ctx.fillStyle = P.panel; ctx.fill();
    rr(ctx, T.x, T.y, T.s, T.s, 12); ctx.fillStyle = '#10164a'; ctx.fill();
    ctx.drawImage(A.raw, T.x, T.y, T.s, T.s);
    ctx.restore();
    // bounding box
    const k = T.s / A.prep.srcSize.w, b = A.prep.bbox;
    const bx = T.x + b.x * k, by = T.y + b.y * k, bw = b.w * k, bh = b.h * k;
    const bt = seg(t, 0.04, 0.18);
    if (bt > 0) {
      ctx.save();
      ctx.strokeStyle = P.yellow; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      ctx.beginPath();
      const per = 2 * (bw + bh), L = per * bt;
      ctx.rect(bx, by, bw, bh);
      ctx.setLineDash([L, per]);
      ctx.stroke(); ctx.restore();
      label(ctx, '1. crop to the ink', T.x + T.s / 2, T.y + T.s + 34, { color: P.yellow, alpha: bt });
    }
    // fly into the 20x20 box inside the 28x28 frame
    const cell = G.s / 28, side = Math.max(b.w, b.h), sc = 20 / side;
    const tx = G.x + ((28 - b.w * sc) / 2 + A.prep.shift.dx) * cell;
    const ty = G.y + ((28 - b.h * sc) / 2 + A.prep.shift.dy) * cell;
    const ft = easeInOut(seg(t, 0.2, 0.45));
    const frameA = seg(t, 0.2, 0.3);
    if (frameA > 0) {
      rr(ctx, G.x - 8, G.y - 8, G.s + 16, G.s + 16, 18); ctx.globalAlpha = frameA; ctx.fillStyle = P.panel; ctx.fill();
      rr(ctx, G.x, G.y, G.s, G.s, 10); ctx.fillStyle = '#10164a'; ctx.fill(); ctx.globalAlpha = 1;
      gridLines(ctx, G.x, G.y, G.s, 28, 0.12 * frameA);
    }
    const gridA = seg(t, 0.45, 0.6);
    if (ft > 0 && gridA < 1) {
      ctx.save(); ctx.globalAlpha = 1 - gridA;
      ctx.drawImage(A.raw, b.x, b.y, b.w, b.h, lerp(bx, tx, ft), lerp(by, ty, ft), lerp(bw, b.w * sc * cell, ft), lerp(bh, b.h * sc * cell, ft));
      ctx.restore();
    }
    if (gridA > 0) {
      tile(ctx, A.c.input, G.x, G.y, G.s, { alpha: gridA, r: 10 });
      gridLines(ctx, G.x, G.y, G.s, 28, 0.22 * gridA);
      label(ctx, '2. shrink + centre: 28 × 28 grid', G.x + G.s / 2, G.y + G.s + 34, { color: P.teal, alpha: gridA });
    }
    // number zoom
    const zt = seg(t, 0.62, 0.78);
    if (zt > 0) {
      const { x: px, y: py } = A.patch, n = 6, Z = { x: 735, y: 140, s: 200 };
      const hx = G.x + px * cell, hy = G.y + py * cell, hs = n * cell;
      ctx.save(); ctx.globalAlpha = zt;
      ctx.strokeStyle = P.yellow; ctx.lineWidth = 3;
      ctx.strokeRect(hx, hy, hs, hs);
      ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(hx + hs, hy); ctx.lineTo(Z.x, Z.y); ctx.moveTo(hx + hs, hy + hs); ctx.lineTo(Z.x, Z.y + Z.s); ctx.stroke();
      ctx.setLineDash([]);
      rr(ctx, Z.x - 8, Z.y - 8, Z.s + 16, Z.s + 16, 16); ctx.fillStyle = P.panel; ctx.fill();
      const zc = Z.s / n;
      for (let yy = 0; yy < n; yy++)
        for (let xx = 0; xx < n; xx++) {
          const v = A.acts.input[(py + yy) * 28 + px + xx];
          const [r, g, bb] = CMAPS.ink(v);
          const reveal = seg(t, 0.66 + (yy * n + xx) * 0.004, 0.72 + (yy * n + xx) * 0.004);
          ctx.fillStyle = `rgb(${r},${g},${bb})`;
          ctx.fillRect(Z.x + xx * zc + 1, Z.y + yy * zc + 1, zc - 2, zc - 2);
          label(ctx, v.toFixed(1), Z.x + xx * zc + zc / 2, Z.y + yy * zc + zc / 2, { size: 12, color: v > 0.55 ? P.night : P.ink, alpha: reveal, weight: 800 });
        }
      ctx.restore();
      label(ctx, '3. each square = one number', Z.x + Z.s / 2, Z.y + Z.s + 34, { color: P.yellow, alpha: zt });
      label(ctx, '0 = empty · 1 = full ink', Z.x + Z.s / 2, Z.y + Z.s + 58, { size: 13, alpha: zt });
    }
    pill(ctx, '28 × 28 = 784 numbers', G.x + G.s / 2, 498, { alpha: seg(t, 0.85, 0.95), color: P.teal, size: 16 });
  },
  math: (A) => {
    const b = A.prep.bbox, side = Math.max(b.w, b.h);
    const v = A.acts.input[A.peak.y * 28 + A.peak.x];
    return `<ol>
      <li><b>Crop:</b> the ink spans ${b.w} × ${b.h} px.</li>
      <li><b>Scale:</b> the longer side (${side} px) is resized to 20 px, so the factor is 20 / ${side} = ${(20 / side).toFixed(3)}.</li>
      <li><b>Centre:</b> the 20 × 20 drawing is placed in a 28 × 28 frame so its centre of mass sits in the middle
        (shift ${A.prep.shift.dx}, ${A.prep.shift.dy} px). This is exactly how the MNIST training images were made.</li>
      <li><b>Normalise:</b> x' = (x − 0.1307) / 0.3081, using the training set's mean and spread.
        For example ${v.toFixed(3)} → ${((v - 0.1307) / 0.3081).toFixed(3)}.</li></ol>`;
  },
};

// --------------------------------------------------------------- 3. convolution
const sConv = {
  key: 'conv', title: 'Filters slide over the image',
  caption: () => 'Tiny 3 × 3 filters slide over the image, each one hunting for its own kind of stroke.',
  dur: 10,
  draw(ctx, t, time, A) {
    const f = A.f1, I = { x: 40, y: 120, s: 280 }, cell = I.s / 28;
    tile(ctx, A.c.input, I.x, I.y, I.s);
    gridLines(ctx, I.x, I.y, I.s, 28, 0.15);
    label(ctx, 'input · 28 × 28', I.x + I.s / 2, I.y - 24, { color: P.ink });
    const p = seg(t, 0.06, 0.62);
    const k = Math.floor(783 * Math.pow(p, 2.2));
    const kx = k % 28, ky = Math.floor(k / 28);
    const ph1 = 1 - seg(t, 0.62, 0.7);
    if (ph1 > 0) {
      ctx.save(); ctx.globalAlpha = ph1;
      // sliding window
      ctx.strokeStyle = P.yellow; ctx.lineWidth = 3;
      rr(ctx, I.x + (kx - 1) * cell, I.y + (ky - 1) * cell, 3 * cell, 3 * cell, 4); ctx.stroke();
      // the filter itself
      const K = { x: 400, y: 180, s: 150 }, kc = K.s / 3;
      rr(ctx, K.x - 8, K.y - 8, K.s + 16, K.s + 16, 16); ctx.fillStyle = P.panel; ctx.fill();
      const m = A.k1max;
      for (let i = 0; i < 9; i++) {
        const wv = A.net.c1w[f * 9 + i];
        const [r, g, b] = CMAPS.signed(wv, m);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(K.x + (i % 3) * kc + 2, K.y + Math.floor(i / 3) * kc + 2, kc - 4, kc - 4);
        label(ctx, fmt(wv, 2), K.x + (i % 3) * kc + kc / 2, K.y + Math.floor(i / 3) * kc + kc / 2, { size: 14, color: P.ink, weight: 800 });
      }
      label(ctx, `filter #${f + 1} · 9 learned weights`, K.x + K.s / 2, K.y - 26, { color: P.yellow });
      label(ctx, 'multiply & add', K.x + K.s / 2, K.y + K.s + 30, { size: 13 });
      // beams
      const wx = I.x + (kx + 0.5) * cell, wy = I.y + (ky + 0.5) * cell;
      const O = { x: 640, y: 120, s: 280 };
      const ox = O.x + (kx + 0.5) * cell, oy = O.y + (ky + 0.5) * cell;
      ctx.strokeStyle = 'rgba(255,210,63,.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(K.x - 8, K.y + K.s / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(K.x + K.s + 8, K.y + K.s / 2); ctx.lineTo(ox, oy); ctx.stroke();
      // output map revealed so far
      rr(ctx, O.x - 3, O.y - 3, O.s + 6, O.s + 6, 10); ctx.fillStyle = P.line; ctx.fill();
      rr(ctx, O.x, O.y, O.s, O.s, 8); ctx.fillStyle = '#10164a'; ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.rect(O.x, O.y, O.s, ky * cell);
      ctx.rect(O.x, O.y + ky * cell, (kx + 1) * cell, cell);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(A.c.conv1[f], O.x, O.y, O.s, O.s);
      ctx.restore();
      gridLines(ctx, O.x, O.y, O.s, 28, 0.1);
      const val = A.acts.conv1[f * 784 + k];
      bot(ctx, ox, oy - 4, 11, val >= 0 ? P.orange : P.blue, time, { carry: val.toFixed(1) });
      label(ctx, `feature map #${f + 1}`, O.x + O.s / 2, O.y - 24, { color: P.ink });
      label(ctx, 'orange = "found it!" · blue = "the opposite"', O.x + O.s / 2, O.y + O.s + 30, { size: 13 });
      ctx.restore();
    }
    // all 8 maps
    const ph2 = seg(t, 0.66, 1);
    if (ph2 > 0) {
      for (let c = 0; c < A.net.C1; c++) {
        const a = backOut(seg(t, 0.66 + c * 0.03, 0.8 + c * 0.03));
        const s = 118 * a, col = c % 4, row = Math.floor(c / 4);
        const x = 400 + col * 140 + (118 - s) / 2, y = 110 + row * 175 + (118 - s) / 2;
        if (s < 2) continue;
        tile(ctx, A.c.conv1[c], x, y, s, { glow: c === f ? P.yellow : null });
        // mini kernel badge
        const kb = 30 * a, kx0 = x + s - kb + 8, ky0 = y - 10;
        rr(ctx, kx0 - 3, ky0 - 3, kb + 6, kb + 6, 6); ctx.fillStyle = P.panel; ctx.fill();
        ctx.imageSmoothingEnabled = false; ctx.drawImage(A.c.k1[c], kx0, ky0, kb, kb);
        label(ctx, `#${c + 1}`, x + s / 2, y + s + 18, { size: 13, alpha: a });
      }
      pill(ctx, '8 filters → 8 feature maps', 670, 480, { alpha: seg(t, 0.8, 0.9), color: P.orange, size: 16 });
    }
  },
  math: (A) => {
    const f = A.f1, { x, y } = A.peak1, n = A.acts.norm, w = A.net.c1w;
    const terms = [];
    for (let ky = 0; ky < 3; ky++)
      for (let kx = 0; kx < 3; kx++) {
        const yy = y + ky - 1, xx = x + kx - 1;
        const xv = yy < 0 || yy > 27 || xx < 0 || xx > 27 ? 0 : n[yy * 28 + xx];
        terms.push([w[f * 9 + ky * 3 + kx], xv]);
      }
    const z = A.acts.conv1[f * 784 + y * 28 + x];
    return `<p>At the spot where filter #${f + 1} fires hardest (row ${y + 1}, column ${x + 1}):</p>
      <p class="eq">z = b + Σ w·x = ${A.net.c1b[f].toFixed(2)} + ${terms.map(([a, b]) => `(${a.toFixed(2)}·${b.toFixed(2)})`).join(' + ')}
      = <b>${z.toFixed(3)}</b></p>
      <p>The filter repeats this at all 784 positions (with zero padding at the edges), so the output is again 28 × 28.
      8 filters × (9 weights + 1 bias) = <b>80 learned numbers</b> in this whole layer.</p>`;
  },
};

// --------------------------------------------------------------- 4. ReLU
const sRelu = {
  key: 'relu', title: 'ReLU switches off negatives',
  caption: () => 'ReLU keeps the positive evidence and switches every negative value off.',
  dur: 7,
  draw(ctx, t, time, A) {
    const e = easeInOut(seg(t, 0.25, 0.7));
    for (let c = 0; c < A.net.C1; c++) {
      const col = c % 4, row = Math.floor(c / 4), s = 104, x = 40 + col * 122, y = 130 + row * 150;
      tile(ctx, A.c.conv1[c], x, y, s, { alpha: 1 });
      tile(ctx, A.c.relu1[c], x, y, s, { alpha: e });
      // negative values evaporating as little blue bubbles
      const bt = seg(t, 0.25, 0.8);
      if (bt > 0 && bt < 1) {
        A.neg1[c].forEach((j, n) => {
          const d = clamp((bt - rand(n + c * 31) * 0.5) * 2.2);
          if (d <= 0 || d >= 1) return;
          const px = x + ((j % 28) + 0.5) * (s / 28), py = y + (Math.floor(j / 28) + 0.5) * (s / 28) - d * 50;
          ctx.globalAlpha = 1 - d; ctx.fillStyle = P.blue;
          ctx.beginPath(); ctx.arc(px + Math.sin(d * 9 + n) * 4, py, 3 + d * 3, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        });
      }
    }
    pill(ctx, e < 0.5 ? 'before: orange + blue' : 'after: blue values became 0', 270, 470, { color: e < 0.5 ? P.blue : P.orange, size: 15 });
    // the ReLU graph
    const G = { x: 600, y: 120, w: 300, h: 290 }, ox = G.x + G.w / 2, oy = G.y + G.h * 0.72, u = 42;
    rr(ctx, G.x - 16, G.y - 50, G.w + 32, G.h + 90, 20); ctx.fillStyle = P.panel; ctx.fill();
    label(ctx, 'ReLU(x) = max(0, x)', ox, G.y - 22, { color: P.ink, size: 18, font: 'Baloo 2' });
    ctx.strokeStyle = P.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(G.x, oy); ctx.lineTo(G.x + G.w, oy); ctx.moveTo(ox, G.y); ctx.lineTo(ox, G.y + G.h); ctx.stroke();
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.strokeStyle = P.blue; ctx.beginPath(); ctx.moveTo(G.x + 6, oy); ctx.lineTo(ox, oy); ctx.stroke();
    ctx.strokeStyle = P.orange; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + 3.4 * u, oy - 3.4 * u); ctx.stroke();
    const v = 3.2 * Math.sin(time * 1.1), r = Math.max(0, v);
    const px = ox + v * u, py = oy - r * u;
    ctx.setLineDash([4, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = P.dim;
    ctx.beginPath(); ctx.moveTo(px, oy); ctx.lineTo(px, py); ctx.lineTo(ox, py); ctx.stroke(); ctx.setLineDash([]);
    bot(ctx, px, py, 13, v < 0 ? P.blue : P.orange, time, { look: v < 0 ? -1 : 1 });
    label(ctx, `in ${v.toFixed(1)} → out ${r.toFixed(1)}`, ox, G.y + G.h + 22, { color: v < 0 ? P.blue : P.orange, size: 16 });
  },
  math: (A) => {
    const tot = A.acts.conv1.length, z = A.acts.conv1.filter((v) => v <= 0).length;
    return `<p>ReLU is the simplest possible "decision": <span class="eq">ReLU(x) = max(0, x)</span>.</p>
      <p>Here it zeroed <b>${z.toLocaleString()}</b> of the ${tot.toLocaleString()} values (${((z / tot) * 100).toFixed(0)}%).
      Without a bend like this, stacking layers would collapse into one big linear formula and the network could only draw straight
      boundaries between digits.</p>`;
  },
};

// --------------------------------------------------------------- 5. pooling
const sPool = {
  key: 'pool', title: 'Pooling keeps the strongest signal',
  caption: () => 'Max pooling keeps the strongest signal in each 2 × 2 block, halving the size.',
  dur: 8,
  draw(ctx, t, time, A) {
    const f = A.f1, ph1 = 1 - seg(t, 0.62, 0.7);
    if (ph1 > 0) {
      ctx.save(); ctx.globalAlpha = ph1;
      const L = { x: 40, y: 120, s: 280 }, R = { x: 640, y: 120, s: 280 }, lc = L.s / 28, rc = R.s / 14;
      tile(ctx, A.c.relu1[f], L.x, L.y, L.s);
      gridLines(ctx, L.x, L.y, L.s, 14, 0.25);
      label(ctx, `map #${f + 1} after ReLU · 28 × 28`, L.x + L.s / 2, L.y - 24, { color: P.ink });
      const p = seg(t, 0.05, 0.6), k = Math.floor(195 * Math.pow(p, 1.8));
      const qx = k % 14, qy = Math.floor(k / 14);
      ctx.strokeStyle = P.yellow; ctx.lineWidth = 3;
      rr(ctx, L.x + qx * 2 * lc, L.y + qy * 2 * lc, 2 * lc, 2 * lc, 3); ctx.stroke();
      // the four candidates
      const M = { x: 405, y: 190, s: 130 }, mc = M.s / 2;
      rr(ctx, M.x - 8, M.y - 8, M.s + 16, M.s + 16, 16); ctx.fillStyle = P.panel; ctx.fill();
      const win = A.acts.pool1Idx[f * 196 + k];
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const j = f * 784 + (2 * qy + dy) * 28 + 2 * qx + dx, v = A.acts.relu1[j];
          const isMax = j === win;
          rr(ctx, M.x + dx * mc + 3, M.y + dy * mc + 3, mc - 6, mc - 6, 8);
          ctx.fillStyle = isMax ? P.yellow : '#10164a'; ctx.fill();
          label(ctx, v.toFixed(2), M.x + dx * mc + mc / 2, M.y + dy * mc + mc / 2, { size: 16, color: isMax ? P.night : P.dim, weight: 800 });
        }
      label(ctx, 'keep the biggest', M.x + M.s / 2, M.y - 26, { color: P.yellow });
      arrow(ctx, M.x + M.s + 18, M.y + M.s / 2, R.x - 16, R.y + (qy + 0.5) * rc, { color: P.yellow, alpha: 0.7 });
      rr(ctx, R.x - 3, R.y - 3, R.s + 6, R.s + 6, 10); ctx.fillStyle = P.line; ctx.fill();
      rr(ctx, R.x, R.y, R.s, R.s, 8); ctx.fillStyle = '#10164a'; ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.rect(R.x, R.y, R.s, qy * rc); ctx.rect(R.x, R.y + qy * rc, (qx + 1) * rc, rc); ctx.clip();
      ctx.imageSmoothingEnabled = false; ctx.drawImage(A.c.pool1[f], R.x, R.y, R.s, R.s);
      ctx.restore();
      gridLines(ctx, R.x, R.y, R.s, 14, 0.15);
      label(ctx, 'pooled · 14 × 14', R.x + R.s / 2, R.y - 24, { color: P.ink });
      label(ctx, 'a quarter of the numbers, same story', R.x + R.s / 2, R.y + R.s + 30, { size: 13 });
      ctx.restore();
    }
    const ph2 = seg(t, 0.66, 1);
    if (ph2 > 0) {
      for (let c = 0; c < A.net.C1; c++) {
        const a = backOut(seg(t, 0.66 + c * 0.025, 0.78 + c * 0.025));
        const x = 60 + c * 108, s = 86;
        tile(ctx, A.c.relu1[c], x, 120, s, { alpha: seg(t, 0.66, 0.7) });
        arrow(ctx, x + s / 2, 225, x + s / 2, 285, { color: P.yellow, alpha: a > 0.05 ? Math.min(1, a) : 0 });
        if (a > 0.02) tile(ctx, A.c.pool1[c], x + (s - s * a) / 2, 300 + (s - s * a) / 2, s * a, { glow: c === f ? P.yellow : null });
      }
      label(ctx, '8 maps · 28 × 28 = 6,272 numbers', 480, 90, { color: P.ink, alpha: ph2 });
      pill(ctx, '8 maps · 14 × 14 = 1,568 numbers', 480, 430, { color: P.yellow, alpha: seg(t, 0.85, 0.95), size: 16 });
    }
  },
  math: (A) => {
    const f = A.f1, { x, y } = A.peakP1, vals = [];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) vals.push(A.acts.relu1[f * 784 + (2 * y + dy) * 28 + 2 * x + dx]);
    return `<p>For the strongest block of map #${f + 1}: <span class="eq">max(${vals.map((v) => v.toFixed(2)).join(', ')}) = <b>${Math.max(...vals).toFixed(2)}</b></span></p>
      <p>Pooling has <b>no learned weights</b>. It makes the next layer cheaper (4× fewer numbers) and a little forgiving:
      if your stroke is one pixel to the left, the maximum usually lands in the same block.</p>`;
  },
};

// --------------------------------------------------------------- 6. deeper features
const sDeep = {
  key: 'deep', title: 'Deeper layers see bigger parts',
  caption: () => 'A second layer mixes those strokes into bigger parts like curves, corners and loops.',
  dur: 9,
  draw(ctx, t, time, A) {
    const L = [], R = [];
    for (let c = 0; c < A.net.C1; c++) {
      const x = 40 + (c % 2) * 70, y = 70 + Math.floor(c / 2) * 100, s = 60;
      L.push([x, y, s]); tile(ctx, A.c.pool1[c], x, y, s, { r: 6 });
    }
    label(ctx, '8 maps · 14 × 14', 105, 490, { color: P.ink });
    for (let c = 0; c < A.net.C2; c++) {
      const s = 82, x = 560 + (c % 4) * 96, y = 60 + Math.floor(c / 4) * 102;
      R.push([x, y, s]);
    }
    // connections: every new map looks at all 8 old ones
    const ct = seg(t, 0.05, 0.25);
    if (ct > 0) {
      ctx.save(); ctx.lineWidth = 1;
      for (let i = 0; i < L.length; i++)
        for (let j = 0; j < R.length; j++) {
          const [x0, y0, s0] = L[i], [x1, y1, s1] = R[j];
          const wsum = A.c2strength[j * A.net.C1 + i];
          ctx.strokeStyle = wsum > 0 ? P.orange : P.blue;
          ctx.globalAlpha = ct * (0.04 + 0.22 * Math.abs(wsum));
          ctx.beginPath(); ctx.moveTo(x0 + s0 + 4, y0 + s0 / 2);
          ctx.bezierCurveTo(380, y0 + s0 / 2, 400, y1 + s1 / 2, x1 - 4, y1 + s1 / 2); ctx.stroke();
        }
      ctx.restore();
    }
    // bots carrying numbers along the wires
    const bt = seg(t, 0.12, 0.7);
    if (bt > 0 && bt < 1) {
      for (let n = 0; n < 26; n++) {
        const i = Math.floor(rand(n) * L.length), j = Math.floor(rand(n + 50) * R.length);
        const u = clamp(bt * 2.2 - rand(n + 99) * 1.2);
        if (u <= 0 || u >= 1) continue;
        const [x0, y0, s0] = L[i], [x1, y1, s1] = R[j];
        const ax = x0 + s0 + 4, ay = y0 + s0 / 2, dx = x1 - 4, dy = y1 + s1 / 2;
        const q = 1 - u;
        const bx = q * q * q * ax + 3 * q * q * u * 380 + 3 * q * u * u * 400 + u * u * u * dx;
        const by = q * q * q * ay + 3 * q * q * u * ay + 3 * q * u * u * dy + u * u * u * dy;
        bot(ctx, bx, by, 7, BOT_COLORS[n % BOT_COLORS.length], time, { look: 1, blink: n });
      }
    }
    const pe = easeInOut(seg(t, 0.7, 0.88));
    R.forEach(([x, y, s], c) => {
      const a = backOut(seg(t, 0.25 + c * 0.022, 0.4 + c * 0.022));
      if (a <= 0.02) return;
      const ss = s * a, xx = x + (s - ss) / 2, yy = y + (s - ss) / 2;
      tile(ctx, A.c.relu2[c], xx, yy, ss, { r: 6, glow: c === A.f2 ? P.yellow : null });
      tile(ctx, A.c.pool2[c], xx, yy, ss, { r: 6, alpha: pe, glow: c === A.f2 ? P.yellow : null });
    });
    label(ctx, pe < 0.5 ? '16 maps · 14 × 14 (after ReLU)' : '16 maps · pooled to 7 × 7', 752, 490, { color: P.ink, alpha: seg(t, 0.3, 0.4) });
    pill(ctx, 'each new map mixes all 8 old ones', 380, 40, { color: P.purple, alpha: seg(t, 0.15, 0.25), size: 14 });
  },
  math: (A) => {
    const f = A.f2, o = A.c2contrib;
    return `<p>Each of the 16 new filters is 8 × 3 × 3 = <b>72 weights</b> + 1 bias: it looks at a 3 × 3 window in
      <i>all eight</i> maps at once. This layer has 16 × 73 = <b>1,168 learned numbers</b>.</p>
      <p>Where map #${f + 1} fires hardest, the eight input maps contributed:</p>
      <p class="eq">${o.map((v, i) => `#${i + 1}: ${v.toFixed(2)}`).join(' · ')} · bias ${A.net.c2b[f].toFixed(2)}</p>
      <p>Then the same ReLU and 2 × 2 max pooling: 16 × 14 × 14 → 16 × 7 × 7. Because each pixel here summarises a 10 × 10 patch of
      the original image, these maps respond to <i>parts</i> of a digit rather than single strokes.</p>`;
  },
};

// --------------------------------------------------------------- 7. flatten + dense
const sDense = {
  key: 'dense', title: 'Flatten and vote',
  caption: () => 'Everything is flattened into one long list, then 64 neurons and finally 10 outputs weigh the evidence.',
  dur: 11,
  draw(ctx, t, time, A) {
    const C2 = A.net.C2, K = A.net.K, H1 = A.net.H1;
    const mapPos = (c) => [30 + (c % 4) * 56, 110 + Math.floor(c / 4) * 80, 48];
    const T = { x: 290, y: 52, c: 7.6 };
    const tapeXY = (i) => [T.x + (i % 14) * T.c, T.y + Math.floor(i / 14) * T.c];
    const fly = seg(t, 0.03, 0.33);
    const mapsA = 1 - seg(t, 0.3, 0.4) * 0.65;
    for (let c = 0; c < C2; c++) { const [x, y, s] = mapPos(c); tile(ctx, A.c.pool2[c], x, y, s, { r: 5, alpha: mapsA }); }
    label(ctx, '16 × 7 × 7', 135, 450, { color: P.ink, alpha: mapsA });
    // tape outline
    rr(ctx, T.x - 6, T.y - 6, 14 * T.c + 12, 56 * T.c + 12, 8); ctx.fillStyle = P.panel; ctx.fill();
    if (fly < 1) {
      const m = A.p2max;
      for (let i = 0; i < 784; i++) {
        const v = A.acts.pool2[i];
        const d = clamp((fly - rand(i) * 0.55) / 0.45);
        if (d <= 0 && fly === 0) continue;
        const c = Math.floor(i / 49), r = i % 49;
        const [mx, my, ms] = mapPos(c);
        const sx = mx + ((r % 7) + 0.5) * (ms / 7), sy = my + (Math.floor(r / 7) + 0.5) * (ms / 7);
        const [tx, ty] = tapeXY(i);
        const e = easeInOut(d);
        const x = lerp(sx, tx + T.c / 2, e), y = lerp(sy, ty + T.c / 2, e) - Math.sin(e * Math.PI) * 30;
        if (d <= 0) continue;
        const [rr_, gg, bb] = CMAPS.teal(v, m);
        ctx.fillStyle = `rgb(${rr_},${gg},${bb})`;
        ctx.fillRect(x - T.c / 2 + 0.5, y - T.c / 2 + 0.5, T.c - 1, T.c - 1);
      }
    } else {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(A.c.tape, T.x, T.y, 14 * T.c, 56 * T.c);
    }
    label(ctx, '784 numbers in a row', T.x + 7 * T.c, 500, { color: P.teal, alpha: seg(t, 0.25, 0.33) });

    // hidden neurons
    const nx = (j) => 560 + (j % 2) * 20, ny = (j) => 46 + j * 7;
    const la = seg(t, 0.35, 0.5);
    if (la > 0) {
      ctx.save(); ctx.lineWidth = 1;
      A.lines1.forEach(([i, j, s], n) => {
        const [tx, ty] = tapeXY(i);
        ctx.globalAlpha = la * Math.min(0.5, Math.abs(s)) * (0.6 + 0.4 * Math.sin(time * 2 + n));
        ctx.strokeStyle = s > 0 ? P.orange : P.blue;
        ctx.beginPath(); ctx.moveTo(T.x + 14 * T.c + 6, ty + T.c / 2); ctx.lineTo(nx(j), ny(j)); ctx.stroke();
      });
      ctx.restore();
    }
    const na = seg(t, 0.4, 0.6);
    if (na > 0) {
      for (let j = 0; j < H1; j++) {
        const v = A.acts.dense1[j] / A.d1max;
        const g = clamp(seg(t, 0.45 + rand(j) * 0.1, 0.6 + rand(j) * 0.1) * v);
        ctx.globalAlpha = na;
        ctx.beginPath(); ctx.arc(nx(j), ny(j), 5.2, 0, Math.PI * 2);
        ctx.fillStyle = '#10164a'; ctx.fill();
        ctx.strokeStyle = P.line; ctx.lineWidth = 1.5; ctx.stroke();
        if (g > 0) { ctx.fillStyle = P.teal; ctx.globalAlpha = na * g; ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      label(ctx, `${H1} neurons`, 570, 500, { color: P.teal, alpha: na });
    }
    // outputs
    const oa = seg(t, 0.62, 0.75);
    if (oa > 0) {
      const sp = Math.min(44, 440 / K), oy = (k) => 270 - ((K - 1) * sp) / 2 + k * sp, ox = 790;
      ctx.save(); ctx.lineWidth = 1;
      for (let j = 0; j < H1; j++) {
        if (A.acts.dense1[j] <= 0) continue;
        for (let k = 0; k < K; k++) {
          const s = A.net.f2w[k * H1 + j] * A.acts.dense1[j];
          ctx.globalAlpha = oa * Math.min(0.6, Math.abs(s) * 0.25);
          ctx.strokeStyle = s > 0 ? P.orange : P.blue;
          ctx.beginPath(); ctx.moveTo(nx(j) + 6, ny(j)); ctx.lineTo(ox - 16, oy(k)); ctx.stroke();
        }
      }
      ctx.restore();
      const zm = A.zmax;
      for (let k = 0; k < K; k++) {
        const z = A.acts.logits[k], a = backOut(seg(t, 0.66 + k * 0.012, 0.8 + k * 0.012));
        const r = Math.min(16, sp * 0.38) * a;
        if (r <= 0.5) continue;
        const [cr, cg, cb] = CMAPS.signed(z, zm);
        ctx.beginPath(); ctx.arc(ox, oy(k), r, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`; ctx.fill();
        ctx.strokeStyle = k === A.acts.top ? P.yellow : P.line; ctx.lineWidth = k === A.acts.top ? 3 : 1.5; ctx.stroke();
        label(ctx, A.net.labels[k], ox, oy(k), { color: P.ink, size: Math.min(15, sp * 0.4), weight: 800 });
        label(ctx, z.toFixed(1), ox + 28, oy(k), { align: 'left', size: Math.min(14, sp * 0.38), color: z > 0 ? P.orange : P.dim, alpha: seg(t, 0.8, 0.9) });
      }
      label(ctx, 'raw scores', ox + 30, 500, { color: P.orange, alpha: oa });
    }
  },
  math: (A) => {
    const k = A.acts.top, H1 = A.net.H1;
    const contrib = [...A.acts.dense1].map((h, j) => [j, h * A.net.f2w[k * H1 + j]]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return `<p><b>Flatten:</b> 16 maps × 7 × 7 = 784 numbers in one list. <b>Dense layer:</b> every one of the 64 neurons computes
      <span class="eq">h = ReLU(b + Σ w·x)</span> over all 784 (50,176 weights + 64 biases, almost all of the model's 52,138 parameters).</p>
      <p><b>Output layer:</b> one score per class, <span class="eq">z = b + Σ w·h</span>. The score for "${A.net.labels[k]}" is
      <b>${A.acts.logits[k].toFixed(2)}</b>; its biggest supporters were neurons ${contrib.map(([j, c]) => `#${j + 1} (+${c.toFixed(2)})`).join(', ')}.</p>
      <p>Wires: orange = pushes the score up, blue = pushes it down; brighter = stronger.</p>`;
  },
};

// --------------------------------------------------------------- 8. softmax
const sSoftmax = {
  key: 'softmax', title: 'Softmax: from scores to chances',
  caption: () => 'Softmax turns the raw scores into probabilities that add up to 100%.',
  dur: 8,
  draw(ctx, t, time, A) {
    const K = A.net.K, x0 = 110, x1 = 850, base = 440, Hm = 310;
    const zs = A.acts.logits, ps = A.acts.probs;
    const zmin = Math.min(...zs), zmax = Math.max(...zs);
    const e = easeInOut(seg(t, 0.35, 0.72));
    const bw = ((x1 - x0) / K) * 0.62;
    const grow = easeOut(seg(t, 0.03, 0.25));
    ctx.strokeStyle = P.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0 - 20, base + 0.5); ctx.lineTo(x1 + 10, base + 0.5); ctx.stroke();
    for (let k = 0; k < K; k++) {
      const hz = 0.05 + ((zs[k] - zmin) / (zmax - zmin)) * 0.6;
      const h = lerp(hz, ps[k], e) * Hm * grow;
      const x = x0 + ((k + 0.5) * (x1 - x0)) / K - bw / 2;
      const win = k === A.acts.top;
      ctx.save();
      if (win && e > 0.8) { ctx.shadowColor = P.teal; ctx.shadowBlur = 25 * seg(t, 0.72, 0.85); }
      rr(ctx, x, base - Math.max(h, 2), bw, Math.max(h, 2), Math.min(8, bw / 3));
      ctx.fillStyle = e < 0.5 ? (zs[k] > 0 ? P.orange : P.blue) : win ? P.teal : P.purple;
      ctx.fill();
      ctx.restore();
      label(ctx, A.net.labels[k], x + bw / 2, base + 22, { color: win ? P.teal : P.ink, size: Math.min(18, bw * 0.8), weight: 800 });
      const txt = e < 0.5 ? zs[k].toFixed(1) : pct(ps[k]);
      if (K <= 20) label(ctx, txt, x + bw / 2, base - h - 14, { size: 13, color: P.ink, alpha: grow });
    }
    pill(ctx, e < 0.5 ? 'raw scores (any size, can be negative)' : 'probabilities (0 – 100%, sum = 100%)', 480, 70,
      { color: e < 0.5 ? P.orange : P.teal, size: 16 });
    if (t > 0.3 && t < 0.45) label(ctx, 'e^score, then divide by the total…', 480, 110, { color: P.yellow, alpha: seg(t, 0.3, 0.34) * (1 - seg(t, 0.41, 0.45)) });
    // celebration
    const ct = seg(t, 0.78, 1);
    if (ct > 0) {
      const k = A.acts.top, x = x0 + ((k + 0.5) * (x1 - x0)) / K, y = base - ps[k] * Hm;
      for (let n = 0; n < 5; n++) {
        const a = n * 1.256 + time * 0.8, d = 45 + 10 * Math.sin(time * 3 + n);
        bot(ctx, x + Math.cos(a) * d, y - 30 + Math.sin(a) * d * 0.5 - Math.abs(Math.sin(time * 5 + n)) * 10, 10 * backOut(ct), BOT_COLORS[n], time, { blink: n });
      }
    }
  },
  math: (A) => {
    const z = A.acts.logits, p = A.acts.probs, o = A.acts.order.slice(0, 3), m = Math.max(...z);
    const sum = [...z].reduce((s, v) => s + Math.exp(v - m), 0);
    return `<p class="eq">p<sub>k</sub> = e<sup>z<sub>k</sub></sup> / Σ<sub>j</sub> e<sup>z<sub>j</sub></sup></p>
      <p>Subtracting the largest score first (${m.toFixed(2)}) keeps the numbers small without changing the result. The sum of
      e<sup>z − ${m.toFixed(2)}</sup> over all classes is ${sum.toFixed(4)}, so:</p>
      <p class="eq">${o.map((k) => `"${A.net.labels[k]}": e<sup>${(z[k] - m).toFixed(2)}</sup> / ${sum.toFixed(3)} = <b>${(p[k] * 100).toFixed(2)}%</b>`).join('<br>')}</p>
      <p>The exponential exaggerates gaps: a lead of a few points in score becomes a near-certain vote.</p>`;
  },
};

// --------------------------------------------------------------- 9. answer + saliency
const sAnswer = {
  key: 'answer', title: 'The answer, and why',
  caption: () => 'The answer, plus a heat map of the pixels that pushed the model toward it.',
  dur: 8,
  draw(ctx, t, time, A) {
    const k = A.acts.top, p = A.acts.probs[k];
    const C = { x: 50, y: 60, w: 380, h: 420 };
    const a = backOut(seg(t, 0, 0.2));
    ctx.save();
    ctx.translate(C.x + C.w / 2, C.y + C.h / 2); ctx.scale(a, a); ctx.translate(-C.x - C.w / 2, -C.y - C.h / 2);
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    rr(ctx, C.x, C.y, C.w, C.h, 28); ctx.fillStyle = P.panel; ctx.fill();
    ctx.restore();
    if (a > 0.6) {
      label(ctx, p > 0.9 ? 'I\'m pretty sure it\'s a' : p > 0.6 ? 'I think it\'s a' : 'Hmm… my best guess is', C.x + C.w / 2, C.y + 42, { color: P.dim, size: 17 });
      label(ctx, A.net.labels[k], C.x + C.w / 2, C.y + 140 + Math.sin(time * 2) * 3, { color: P.teal, size: 150, font: 'Baloo 2', weight: 800 });
      label(ctx, `${(p * 100).toFixed(1)}% confident`, C.x + C.w / 2, C.y + 238, { color: P.ink, size: 20, weight: 800 });
      A.acts.order.slice(0, 3).forEach((c, i) => {
        const y = C.y + 290 + i * 40, bw = 200 * easeOut(seg(t, 0.15 + i * 0.05, 0.4 + i * 0.05)) * A.acts.probs[c];
        label(ctx, `#${i + 1}`, C.x + 40, y, { size: 14 });
        label(ctx, A.net.labels[c], C.x + 78, y, { size: 22, color: i === 0 ? P.teal : P.ink, font: 'Baloo 2', weight: 800 });
        rr(ctx, C.x + 110, y - 9, 200, 18, 9); ctx.fillStyle = '#10164a'; ctx.fill();
        if (bw > 1) { rr(ctx, C.x + 110, y - 9, Math.max(bw, 18), 18, 9); ctx.fillStyle = i === 0 ? P.teal : P.purple; ctx.fill(); }
        label(ctx, pct(A.acts.probs[c]), C.x + 345, y, { size: 13, color: P.ink });
      });
    }
    // saliency
    const S = { x: 540, y: 70, s: 330 };
    tile(ctx, A.c.input, S.x, S.y, S.s, { alpha: seg(t, 0.1, 0.25) });
    const dimA = seg(t, 0.3, 0.45) * 0.7;
    if (dimA > 0) { ctx.save(); rr(ctx, S.x, S.y, S.s, S.s, 8); ctx.fillStyle = `rgba(16,22,74,${dimA})`; ctx.fill(); ctx.restore(); }
    const sa = seg(t, 0.3, 0.55) * (0.8 + 0.2 * Math.sin(time * 2.5));
    if (sa > 0) {
      ctx.save(); ctx.globalAlpha = sa; ctx.imageSmoothingEnabled = false;
      rr(ctx, S.x, S.y, S.s, S.s, 8); ctx.clip();
      ctx.drawImage(A.c.sal, S.x, S.y, S.s, S.s);
      ctx.restore();
    }
    label(ctx, 'what the model looked at', S.x + S.s / 2, S.y - 26, { color: P.ink, alpha: seg(t, 0.1, 0.25) });
    const la = seg(t, 0.5, 0.6);
    ctx.globalAlpha = la;
    ctx.fillStyle = P.yellow; ctx.beginPath(); ctx.arc(S.x + 10, S.y + S.s + 34, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = P.pink; ctx.beginPath(); ctx.arc(S.x + 10, S.y + S.s + 64, 8, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    label(ctx, `ink that made "${A.net.labels[k]}" more likely`, S.x + 28, S.y + S.s + 34, { align: 'left', alpha: la, color: P.ink, size: 14 });
    label(ctx, `ink that argued against it`, S.x + 28, S.y + S.s + 64, { align: 'left', alpha: la, color: P.ink, size: 14 });
    for (let n = 0; n < 3; n++) {
      const ba = backOut(seg(t, 0.25 + n * 0.08, 0.45 + n * 0.08));
      bot(ctx, C.x + 60 + n * 130, C.y + C.h + 22 - Math.abs(Math.sin(time * 4 + n)) * 14, 16 * ba, BOT_COLORS[n + 2], time, { blink: n });
    }
  },
  math: (A) => `<p>The heat map is a <b>saliency map</b>: the gradient of the winning score with respect to each input pixel,
    multiplied by that pixel's ink, <span class="eq">∂z<sub>${A.net.labels[A.acts.top]}</sub>/∂x · x</span>.</p>
    <p>It is computed right here in your browser by running the network backwards (backpropagation) through every layer you
    just watched: through the dense layers, back through the pooling winners, through ReLU's on/off switches and the transposed
    filters. Training uses the very same trick to decide how to adjust each weight.</p>`,
};

export const SCENES = [sDraw, sPixels, sConv, sRelu, sPool, sDeep, sDense, sSoftmax, sAnswer];
