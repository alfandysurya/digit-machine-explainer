// Drawing helpers: palette, easing, colour maps, cached activation images and the little "data bots".

export const P = {
  night: '#0b1033', deep: '#141a4d', panel: '#1c2463', line: '#2d3a85',
  ink: '#f4f1ff', dim: '#9aa3d9',
  teal: '#2ee6c5', orange: '#ff8a3d', pink: '#ff4f8b', yellow: '#ffd23f',
  blue: '#4aa8ff', purple: '#8e6cff', green: '#7be36b',
};
export const BOT_COLORS = [P.teal, P.orange, P.pink, P.yellow, P.blue, P.purple, P.green];

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

// deterministic pseudo-random, so particles don't jitter between frames
export function rand(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
const NIGHT = hexToRgb('#10164a');
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));

// colour maps take a value and the max |value| of the map
export const CMAPS = {
  ink: (v) => mix(NIGHT, [244, 241, 255], clamp(v)),
  heat: (v, m) => { const t = clamp(v / m); return t < 0.5 ? mix(NIGHT, hexToRgb(P.purple), t * 2) : mix(hexToRgb(P.purple), hexToRgb(P.yellow), (t - 0.5) * 2); },
  signed: (v, m) => (v >= 0 ? mix(NIGHT, hexToRgb(P.orange), clamp(v / m)) : mix(NIGHT, hexToRgb(P.blue), clamp(-v / m))),
  teal: (v, m) => mix(NIGHT, hexToRgb(P.teal), clamp(v / m)),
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
export function tile(ctx, canvas, x, y, s, { alpha = 1, r = 8, border = P.line, glow = null } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = glow || 'rgba(0,0,0,.35)';
  ctx.shadowBlur = glow ? 18 : 10;
  ctx.shadowOffsetY = glow ? 0 : 4;
  rr(ctx, x - 3, y - 3, s + 6, s + 6, r + 2);
  ctx.fillStyle = border; ctx.fill();
  ctx.shadowColor = 'transparent';
  rr(ctx, x, y, s, s, r);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, x, y, s, s);
  ctx.restore();
}

export function gridLines(ctx, x, y, s, n, alpha = 0.18) {
  ctx.save();
  ctx.strokeStyle = `rgba(160,170,255,${alpha})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < n; i++) {
    const p = Math.round(x + (s * i) / n) + 0.5; ctx.moveTo(p, y); ctx.lineTo(p, y + s);
    const q = Math.round(y + (s * i) / n) + 0.5; ctx.moveTo(x, q); ctx.lineTo(x + s, q);
  }
  ctx.stroke();
  ctx.restore();
}

export function label(ctx, text, x, y, { size = 15, color = P.dim, align = 'center', weight = 700, alpha = 1, font = 'Nunito' } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${weight} ${size}px "${font}", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function pill(ctx, text, x, y, { color = P.teal, alpha = 1, size = 14 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `800 ${size}px "Nunito", system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 22;
  rr(ctx, x - w / 2, y - size, w, size * 2, size);
  ctx.fillStyle = color; ctx.fill();
  ctx.fillStyle = P.night; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

export function arrow(ctx, x0, y0, x1, y1, { color = P.dim, alpha = 1, width = 3 } = {}) {
  if (alpha <= 0) return;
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

// A round, flat "data bot": the little character that carries numbers around.
export function bot(ctx, x, y, r, color, time = 0, { look = 0, alpha = 1, blink = 0, carry = null } = {}) {
  if (alpha <= 0 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  // body with soft lower shade
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, color); g.addColorStop(1, shade(color, -0.28));
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  // highlight
  ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.45, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
  if (r > 4) {
    const bl = ((time * 0.9 + blink) % 4) < 0.12 ? 0.15 : 1;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(s * r * 0.32, -r * 0.05, r * 0.2, r * 0.24 * bl, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      if (bl > 0.5) {
        ctx.beginPath(); ctx.arc(s * r * 0.32 + look * r * 0.08, r * 0.0, r * 0.1, 0, Math.PI * 2);
        ctx.fillStyle = '#10143a'; ctx.fill();
      }
    }
  }
  if (carry !== null && r > 7) {
    ctx.font = `800 ${Math.round(r * 0.62)}px "Nunito", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = P.night;
    rr(ctx, -r * 0.75, r * 0.95, r * 1.5, r * 0.8, r * 0.3);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = P.night; ctx.fillText(carry, 0, r * 1.37);
  }
  ctx.restore();
}

export function shade(hex, amt) {
  const c = hexToRgb(hex).map((v) => Math.round(clamp(v + v * amt, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// space backdrop: gradient, twinkling stars, two soft planets
export function backdrop(ctx, W, H, time) {
  const g = ctx.createRadialGradient(W * 0.5, H * 0.35, 40, W * 0.5, H * 0.5, W * 0.75);
  g.addColorStop(0, '#1d2366'); g.addColorStop(1, '#0a0e2e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const x = rand(i) * W, y = rand(i + 500) * H;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.4 + rand(i + 9) * 1.2) + i));
    ctx.globalAlpha = tw * (0.25 + rand(i + 77) * 0.6);
    ctx.fillStyle = i % 9 === 0 ? P.yellow : '#fff';
    ctx.beginPath(); ctx.arc(x, y, rand(i + 3) < 0.85 ? 1 : 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  planet(ctx, W - 40, H + 30, 120, P.purple, '#5b3fd1');
  planet(ctx, 30, -20, 60, P.orange, '#d8602a');
}

function planet(ctx, x, y, r, a, b) {
  ctx.save();
  ctx.globalAlpha = 0.22;
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}

export function fmt(v, d = 2) { return (v >= 0 ? ' ' : '') + v.toFixed(d); }
