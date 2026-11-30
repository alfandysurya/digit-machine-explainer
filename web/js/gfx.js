// Drawing helpers: palette, easing, colour maps, cached activation images and the little "data bots".
// The palette is read from the page's CSS tokens, so the canvas follows the light/dark theme.

export const P = {};
export const BOT_COLORS = [];
const TOKENS = {
  stage: '--stage', cell: '--cell', panel: '--bg', line: '--line', ink: '--ink', dim: '--muted',
  pos: '--pos', neg: '--neg', hi: '--hi', acc: '--accent', acc2: '--accent-2', soft: '--accent-soft', alt: '--alt', shadow: '--shadow',
};
export function syncTheme() {
  const cs = getComputedStyle(document.documentElement);
  for (const [k, v] of Object.entries(TOKENS)) P[k] = cs.getPropertyValue(v).trim();
  BOT_COLORS.length = 0;
  BOT_COLORS.push(P.pos, P.neg, P.acc2, P.alt, P.hi);
  CELL = hexToRgb(P.cell); INK = hexToRgb(P.ink); POS = hexToRgb(P.pos); NEG = hexToRgb(P.neg);
  dotField = null;
}
export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

// deterministic pseudo-random, so particles don't jitter between frames
export function rand(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function hexToRgb(h) { const n = parseInt(h.replace('#', ''), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
let CELL = [245, 245, 243], INK = [20, 20, 20], POS = [58, 99, 166], NEG = [217, 130, 109];
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));

// colour maps take a value and the max |value| of the map
export const CMAPS = {
  ink: (v) => mix(CELL, INK, clamp(v)),
  signed: (v, m) => (v >= 0 ? mix(CELL, POS, clamp(v / m)) : mix(CELL, NEG, clamp(-v / m))),
  pos: (v, m) => mix(CELL, POS, clamp(v / m)),
};

export function maxAbs(arr, from = 0, to = arr.length) {
  let m = 1e-6;
  for (let i = from; i < to; i++) m = Math.max(m, Math.abs(arr[i]));
  return m;
}

// Render one channel of an activation to a tiny canvas (1 pixel per cell);
// drawn later with smoothing off so cells stay crisp squares.
export function mapCanvas(arr, ch, size, cmap, m) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const off = ch * size * size;
  if (m === undefined) m = maxAbs(arr, off, off + size * size);
  for (let i = 0; i < size * size; i++) {
    const [r, gg, b] = CMAPS[cmap](arr[off + i], m);
    img.data.set([r, gg, b, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// a crisp activation map inside a rounded tile with a soft shadow
// a crisp activation map inside a thin frame; the featured one gets a highlight frame
export function tile(ctx, canvas, x, y, s, { alpha = 1, r = 3, glow = null } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, x, y, s, s);
  ctx.lineWidth = glow ? 2.5 : 1;
  ctx.strokeStyle = glow || P.line;
  ctx.strokeRect(x - 0.5, y - 0.5, s + 1, s + 1);
  ctx.restore();
}

export function gridLines(ctx, x, y, s, n, alpha = 0.18) {
  ctx.save();
  ctx.strokeStyle = P.dim; ctx.globalAlpha *= alpha * 0.9;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < n; i++) {
    const p = Math.round(x + (s * i) / n) + 0.5; ctx.moveTo(p, y); ctx.lineTo(p, y + s);
    const q = Math.round(y + (s * i) / n) + 0.5; ctx.moveTo(x, q); ctx.lineTo(x + s, q);
  }
  ctx.stroke();
  ctx.restore();
}

export function label(ctx, text, x, y, { size = 15, color, align = 'center', weight = 500, alpha = 1 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color || P.dim;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

// a short annotation line: a thin rule then the text (no badge)
export function pill(ctx, text, x, y, { color, alpha = 1, size = 14 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `500 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width;
  ctx.fillStyle = color || P.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.fillRect(x - w / 2, y + size * 0.85, Math.min(w, 28), 1.5);
  ctx.restore();
}

export function arrow(ctx, x0, y0, x1, y1, { color, alpha = 1, width = 2.5 } = {}) {
  if (alpha <= 0) return;
  color = color || P.dim;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(a) * 4, y1 + Math.sin(a) * 4);
  ctx.lineTo(x1 - Math.cos(a - 0.5) * 12, y1 - Math.sin(a - 0.5) * 12);
  ctx.lineTo(x1 - Math.cos(a + 0.5) * 12, y1 - Math.sin(a + 0.5) * 12);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// A data particle: a plain dot, optionally with the value it carries written beside it.
export function bot(ctx, x, y, r, color, time = 0, { alpha = 1, carry = null } = {}) {
  if (alpha <= 0 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const rr_ = Math.min(r, 6);
  ctx.beginPath(); ctx.arc(x, y, rr_, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = P.panel; ctx.stroke();
  if (carry !== null) {
    ctx.font = `500 12px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = P.stage; ctx.strokeText(carry, x + 9, y);
    ctx.fillStyle = P.ink; ctx.fillText(carry, x + 9, y);
  }
  ctx.restore();
}

export function shade(hex, amt) {
  const c = hexToRgb(hex.trim()).map((v) => Math.round(clamp(v + v * amt, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// backdrop: the stage surface with a faint field of digits, echoing the portfolio's ASCII intro
let dotField = null;
export function backdrop(ctx, W, H) {
  ctx.fillStyle = P.stage; ctx.fillRect(0, 0, W, H);
}

// recolour an alpha-only drawing in one colour (the pad stores ink as opacity)
export function tint(src, color) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}

export function fmt(v, d = 2) { return (v >= 0 ? ' ' : '') + v.toFixed(d); }
