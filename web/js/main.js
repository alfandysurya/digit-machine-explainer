import { TinyCNN } from './cnn.js?v=8';
import { preprocess } from './preprocess.js?v=8';
import { SCENES, W, H } from './scenes.js?v=8';
import { P, BOT_COLORS, backdrop, bot, label, mapCanvas, maxAbs, syncTheme, tint } from './gfx.js?v=8';
import { renderReport } from './report.js?v=8';

const $ = (s) => document.querySelector(s);
const [weights, metrics, samples] = await Promise.all(
  ['model/weights.json', 'model/metrics.json', 'model/samples.json'].map((u) => fetch(u).then((r) => r.json())),
);
const net = new TinyCNN(weights);
syncTheme();
renderReport(metrics, $('#results'));

// ------------------------------------------------------------------ drawing pad
const pad = $('#pad');
const pctx = pad.getContext('2d', { willReadFrequently: true });
let strokes = [], drawing = false;
function sizePad() {
  const r = pad.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
  pad.width = Math.round(r.width * d); pad.height = Math.round(r.height * d);
  redrawPad();
}
function redrawPad() {
  pctx.clearRect(0, 0, pad.width, pad.height);
  pctx.lineCap = pctx.lineJoin = 'round';
  pctx.strokeStyle = P.ink;
  pctx.lineWidth = pad.width * 0.07;
  for (const s of strokes) {
    if (s.image) { pctx.drawImage(tint(s.image, P.ink), 0, 0, pad.width, pad.height); continue; }
    pctx.beginPath();
    s.forEach(([u, v], i) => (i ? pctx.lineTo(u * pad.width, v * pad.height) : pctx.moveTo(u * pad.width, v * pad.height)));
    if (s.length === 1) pctx.lineTo(s[0][0] * pad.width + 0.1, s[0][1] * pad.height);
    pctx.stroke();
  }
  $('#pad-hint').hidden = strokes.length > 0;
}
const pt = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
pad.addEventListener('pointerdown', (e) => {
  if (strokes.length && strokes[0].image) strokes = [];
  drawing = true; pad.setPointerCapture(e.pointerId); strokes.push([pt(e)]); redrawPad();
});
pad.addEventListener('pointermove', (e) => { if (drawing) { strokes.at(-1).push(pt(e)); redrawPad(); } });
const end = () => { if (drawing) { drawing = false; liveGuess(); } };
pad.addEventListener('pointerup', end);
pad.addEventListener('pointercancel', end);
$('#clear').addEventListener('click', () => { strokes = []; redrawPad(); $('#live').textContent = 'Draw a digit from 0 to 9.'; });
$('#explain').addEventListener('click', () => explain());

// test-set samples are already MNIST-formatted, so feed their exact pixels;
// free drawings go through the crop / scale / centre pipeline
function prepare() {
  const prep = preprocess(pad);
  if (prep && strokes.length === 1 && strokes[0].image) { prep.pixels = strokes[0].image.pixels; prep.shift = { dx: 0, dy: 0 }; }
  return prep;
}
function liveGuess() {
  const prep = prepare();
  if (!prep) return;
  const a = net.forward(prep.pixels);
  $('#live').innerHTML = `First guess: <b>${net.labels[a.top]}</b>, ${(a.probs[a.top] * 100).toFixed(0)}% sure. Press Explain to see how it got there.`;
}

// example buttons: real handwritten test-set digits the model never trained on
const ex = $('#examples');
const byLabel = {};
samples.forEach((s) => (byLabel[s.label] ||= []).push(s));
let exCount = 0;
Object.keys(byLabel).forEach((l) => {
  const b = document.createElement('button');
  b.textContent = l; b.title = `Load a real handwritten "${l}" from the test set`;
  b.addEventListener('click', () => { loadSample(byLabel[l][exCount++ % byLabel[l].length]); explain(); });
  ex.appendChild(b);
});
// "Random" button: three times out of four a digit that the network gets wrong, otherwise any of the samples
const misread = metrics.confused_pairs.flatMap((p) => p.examples.map((e) => ({ label: p.true, pixels: e.pixels })));
const randomBtn = document.createElement('button');
randomBtn.type = 'button'; randomBtn.className = 'wide'; randomBtn.textContent = 'Random';
randomBtn.title = 'Load a random digit from the test set, often one that the network gets wrong';
let lastRandom;
randomBtn.addEventListener('click', () => {
  const pool = (Math.random() < 0.75 ? misread : samples).filter((s) => s !== lastRandom);
  lastRandom = pool[Math.floor(Math.random() * pool.length)];
  loadSample(lastRandom); explain();
  const { probs, top } = net.forward(strokes[0].image.pixels), guess = net.labels[top];
  $('#live').innerHTML = `This is a <b>${lastRandom.label}</b> from the test set. The network ${guess === lastRandom.label ? 'agrees' : `reads it as <b>${guess}</b>`}, ${(probs[top] * 100).toFixed(0)}% sure.`;
});
ex.appendChild(randomBtn);
function loadSample(s) {
  const c = document.createElement('canvas'); c.width = c.height = 28;
  const g = c.getContext('2d'), img = g.createImageData(28, 28);
  s.pixels.forEach((v, i) => img.data.set([255, 255, 255, Math.round(v * 255)], i * 4));
  g.putImageData(img, 0, 0);
  c.pixels = Float32Array.from(s.pixels);
  strokes = [{ image: c }];
  redrawPad();
}

// ------------------------------------------------------------------ model run -> everything the scenes need
function argmax(arr, from, to) { let b = from; for (let i = from; i < to; i++) if (arr[i] > arr[b]) b = i; return b - from; }

// Every image the scenes draw is baked here from the current theme's colours (re-run on theme change).
const rgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
function paint(A) {
  const { acts, sal, raw } = A, { C1, C2 } = net, pos = rgb(P.pos), neg = rgb(P.neg);
  const c = { input: mapCanvas(acts.input, 0, 28, 'ink'), conv1: [], relu1: [], pool1: [], conv2: [], relu2: [], pool2: [], k1: [] };
  const k1max = maxAbs(net.c1w);
  for (let i = 0; i < C1; i++) {
    const m = maxAbs(acts.conv1, i * 784, (i + 1) * 784);
    c.conv1.push(mapCanvas(acts.conv1, i, 28, 'signed', m));
    c.relu1.push(mapCanvas(acts.relu1, i, 28, 'signed', m));
    c.pool1.push(mapCanvas(acts.pool1, i, 14, 'signed', m));
    c.k1.push(mapCanvas(net.c1w, i, 3, 'signed', k1max));
  }
  for (let i = 0; i < C2; i++) {
    const m = maxAbs(acts.relu2, i * 196, (i + 1) * 196);
    c.relu2.push(mapCanvas(acts.relu2, i, 14, 'signed', m));
    c.pool2.push(mapCanvas(acts.pool2, i, 7, 'signed', m));
  }
  const p2max = maxAbs(acts.pool2);
  c.tape = document.createElement('canvas'); c.tape.width = 14; c.tape.height = 56;
  // the tape is the flattened 784-vector laid out 14 cells wide
  {
    const g = c.tape.getContext('2d'), img = g.createImageData(14, 56);
    const src = mapCanvas(acts.pool2.slice(0, 784), 0, 28, 'pos', p2max).getContext('2d').getImageData(0, 0, 28, 28).data;
    for (let i = 0; i < 784; i++) img.data.set(src.slice(i * 4, i * 4 + 4), i * 4);
    g.putImageData(img, 0, 0);
  }
  // saliency: blue = supports the answer, coral = argues against it
  const sm = maxAbs(sal);
  c.sal = document.createElement('canvas'); c.sal.width = c.sal.height = 28;
  {
    const g = c.sal.getContext('2d'), img = g.createImageData(28, 28);
    sal.forEach((v, i) => {
      const a = Math.min(1, (Math.abs(v) / sm) * 1.8);
      img.data.set([...(v >= 0 ? pos : neg), a * 255], i * 4);
    });
    g.putImageData(img, 0, 0);
  }
  A.c = c; A.rawT = tint(raw, P.ink); A.k1max = k1max; A.p2max = p2max;
  return A;
}

function buildRun() {
  const prep = prepare();
  if (!prep) return null;
  const acts = net.forward(prep.pixels);
  const raw = document.createElement('canvas');
  raw.width = pad.width; raw.height = pad.height;
  raw.getContext('2d').drawImage(pad, 0, 0);
  const { C1, C2 } = net;
  const sal = net.saliency(acts, acts.top);

  // "featured" channels = the ones that light up most for this drawing
  const chanSum = (arr, ch, n) => Array.from({ length: ch }, (_, i) => arr.slice(i * n, (i + 1) * n).reduce((s, v) => s + v, 0));
  // first-layer pick: the filter that responds on the ink rather than the background
  const s1 = Array.from({ length: C1 }, (_, c) => { let s = 0; for (let i = 0; i < 784; i++) s += acts.relu1[c * 784 + i] * (acts.input[i] > 0.2 ? 1 : -1); return s; });
  const f1 = s1.indexOf(Math.max(...s1));
  const s2 = chanSum(acts.relu2, C2, 196), f2 = s2.indexOf(Math.max(...s2));
  const xy = (i, n) => ({ x: i % n, y: Math.floor(i / n) });
  const peak = xy(argmax(acts.input, 0, 784), 28);
  const peak1 = xy(argmax(acts.conv1, f1 * 784, (f1 + 1) * 784), 28);
  const peakP1 = xy(argmax(acts.pool1, f1 * 196, (f1 + 1) * 196), 14);
  // 6x6 patch with the most ink for the "numbers" zoom
  let patch = { x: 11, y: 11 }, best = -1;
  for (let y = 0; y <= 22; y++) for (let x = 0; x <= 22; x++) {
    let s = 0; for (let dy = 0; dy < 6; dy++) for (let dx = 0; dx < 6; dx++) { const v = acts.input[(y + dy) * 28 + x + dx]; s += v > 0.05 && v < 0.95 ? 1.2 : v; }
    if (s > best) { best = s; patch = { x, y }; }
  }
  // negatives that evaporate in the ReLU scene
  const neg1 = Array.from({ length: C1 }, (_, ch) => {
    const ids = [...Array(784).keys()].filter((i) => acts.conv1[ch * 784 + i] < 0);
    ids.sort((a, b) => acts.conv1[ch * 784 + a] - acts.conv1[ch * 784 + b]);
    return ids.slice(0, 22);
  });
  // conv2 wiring strength (sum of each 3x3 kernel) for the connection lines
  const c2strength = new Float32Array(C2 * C1);
  for (let o = 0; o < C2; o++) for (let i = 0; i < C1; i++) { let s = 0; for (let k = 0; k < 9; k++) s += net.c2w[(o * C1 + i) * 9 + k]; c2strength[o * C1 + i] = s; }
  const csm = maxAbs(c2strength); c2strength.forEach((v, i) => (c2strength[i] = v / csm));
  const pk2 = xy(argmax(acts.conv2, f2 * 196, (f2 + 1) * 196), 14);
  const c2contrib = Array.from({ length: C1 }, (_, i) => {
    let s = 0;
    for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
      const yy = pk2.y + ky - 1, xx = pk2.x + kx - 1;
      if (yy < 0 || yy > 13 || xx < 0 || xx > 13) continue;
      s += net.c2w[((f2 * C1 + i) * 3 + ky) * 3 + kx] * acts.pool1[(i * 14 + yy) * 14 + xx];
    }
    return s;
  });
  // strongest flatten -> dense wires (a sample, 784 x 64 would be a hairball)
  const active = [...Array(784).keys()].sort((a, b) => acts.pool2[b] - acts.pool2[a]).slice(0, 80);
  let lines1 = [];
  for (const i of active) for (let j = 0; j < net.H1; j++) lines1.push([i, j, net.f1w[j * 784 + i] * acts.pool2[i]]);
  lines1.sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
  lines1 = lines1.slice(0, 360);
  const lm = Math.abs(lines1[0][2]) || 1;
  lines1.forEach((l) => (l[2] /= lm));
  // ink points for the magnifier in scene 1
  let inkPts = strokes.filter((s) => !s.image).flat().filter((_, i) => i % 3 === 0);
  if (!inkPts.length) inkPts = [...Array(784).keys()].filter((i) => acts.input[i] > 0.6).map((i) => [((i % 28) + 0.5) / 28, (Math.floor(i / 28) + 0.5) / 28]);
  if (!inkPts.length) inkPts = [[0.5, 0.5]];

  return paint({
    net, acts, prep, raw, sal, f1, f2, peak, peak1, peakP1, patch, neg1, c2strength, c2contrib, lines1, inkPts,
    d1max: maxAbs(acts.dense1), zmax: maxAbs(acts.logits),
  });
}

// ------------------------------------------------------------------ stage + player
const stage = $('#stage');
const sctx = stage.getContext('2d');
let A = null, scene = 0, prog = 0, playing = false, last = performance.now(), speed = 1;
function sizeStage() {
  const d = Math.min(2, window.devicePixelRatio || 1);
  stage.width = W * d; stage.height = H * d;
}
const timeline = $('#timeline');
SCENES.forEach((s, i) => {
  const b = document.createElement('button');
  b.className = 'seg'; b.title = `${i + 1}. ${s.title}`; b.setAttribute('aria-label', `Step ${i + 1}: ${s.title}`);
  b.innerHTML = `<span class="fill"></span><span class="n">${i + 1}</span>`;
  b.addEventListener('click', (e) => {
    if (!A) return;
    const r = b.getBoundingClientRect();
    go(i, i === scene ? Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width)) : 0);
  });
  timeline.appendChild(b);
});

function go(i, p = 0, play = true) {
  scene = Math.max(0, Math.min(SCENES.length - 1, i)); prog = p; playing = play;
  syncText();
}
function syncText() {
  const s = SCENES[scene];
  $('#step').textContent = `Step ${scene + 1} of ${SCENES.length}`;
  $('#scene-title').textContent = s.title;
  $('#caption').textContent = A ? s.caption(A) : 'Draw a digit on the pad (or pick an example), then press Explain.';
  $('#math').innerHTML = A ? s.math(A) : '';
  [...timeline.children].forEach((b, j) => b.classList.toggle('on', j === scene));
}
function explain() {
  const run = buildRun();
  if (!run) { $('#live').textContent = 'Draw something first!'; return; }
  A = run;
  liveGuess();
  go(0);
  document.querySelector('#explainer').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('#play').addEventListener('click', () => { if (!A) return; if (prog >= 1 && scene === SCENES.length - 1) go(0); else playing = !playing; });
$('#prev').addEventListener('click', () => A && go(prog > 0.15 ? scene : scene - 1));
$('#next').addEventListener('click', () => A && go(scene + 1));
$('#speed').addEventListener('click', (e) => { speed = speed === 1 ? 0.5 : speed === 0.5 ? 2 : 1; e.currentTarget.textContent = `${speed}×`; });
$('#math-toggle').addEventListener('click', (e) => {
  const open = $('#math-panel').hidden;
  $('#math-panel').hidden = !open;
  e.currentTarget.setAttribute('aria-expanded', String(open));
  e.currentTarget.textContent = open ? 'Hide the math' : 'Show the math';
});
document.addEventListener('keydown', (e) => {
  if (!A || e.target.closest('button')) return;
  if (e.key === ' ') { e.preventDefault(); $('#play').click(); }
  if (e.key === 'ArrowRight') go(scene + 1);
  if (e.key === 'ArrowLeft') go(scene - 1);
});

function idle(ctx) {
  label(ctx, 'Draw a digit, then press Explain.', W / 2, H / 2, { color: P.ink, size: 22 });
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  if (A && playing) {
    prog += (dt * speed) / SCENES[scene].dur;
    if (prog >= 1) {
      if (scene < SCENES.length - 1) go(scene + 1);
      else { prog = 1; playing = false; }
    }
  }
  const d = stage.width / W;
  sctx.setTransform(d, 0, 0, d, 0, 0);
  backdrop(sctx, W, H, time);
  if (A) SCENES[scene].draw(sctx, Math.min(1, prog), time, A); else idle(sctx);
  [...timeline.children].forEach((b, j) => { b.firstChild.style.width = `${(j < scene ? 1 : j === scene ? Math.min(1, prog) : 0) * 100}%`; });
  const pl = playing ? 'Pause' : (A && prog >= 1 && scene === SCENES.length - 1 ? 'Replay' : 'Play');
  const lab = $('#play .play-label'); if (lab.textContent !== pl) lab.textContent = pl;
  $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  requestAnimationFrame(frame);
}

// theme: follow the OS, or the switch in the header; repaint canvas art when it changes
function onTheme() { syncTheme(); redrawPad(); if (A) paint(A); renderReport(metrics, $('#results')); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme);
new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
const isDark = () => getComputedStyle(document.documentElement).getPropertyValue('--is-dark').trim() === '1';
const syncSwitch = () => $('#theme').setAttribute('aria-checked', String(isDark()));
$('#theme').addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('portfolio-theme', next); } catch (e) { /* storage blocked: theme still switches */ }
  syncSwitch();
});
syncSwitch();
// highlight the section in view in the header nav, like the portfolio
const navLinks = [...document.querySelectorAll('header nav a[href^="#"]')];
const spy = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
['explainer', 'network', 'results'].forEach((id) => spy.observe(document.getElementById(id)));
window.addEventListener('resize', sizePad);
sizeStage(); sizePad(); syncText();
await document.fonts.ready;
// start with a real example so the stage is never empty
loadSample(byLabel[Object.keys(byLabel)[2]][1]);
liveGuess();
A = buildRun(); go(0, 0.999, false);
requestAnimationFrame(frame);
window.__app = { go, explain, get state() { return { scene, prog, playing, A }; }, loadSample, byLabel };
