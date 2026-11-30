// "How good is the model?" section: stat tiles, training curves, per-class precision/recall,
// confusion matrix and the most-confused pairs, all rendered from model/metrics.json.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pc = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export function renderReport(m, root) {
  const K = m.labels.length;
  root.querySelector('#stats').innerHTML = [
    [pc(m.test_accuracy, 2), `test accuracy on ${m.n_test.toLocaleString()} unseen digits`],
    [m.errors, 'mistakes in total'],
    [m.parameters.toLocaleString(), 'learned numbers (parameters)'],
    [pc(m.confident_accuracy, 2), `accuracy when the model is ≥ 90% sure (${pc(m.confident_share)} of the time)`],
  ].map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');

  // training curves (accuracy, one axis)
  const h = m.history, w = 460, ht = 220, pad = { l: 44, r: 84, t: 14, b: 30 };
  const lo = 0.9; // early epochs below 90% are clipped so the interesting part is readable
  const X = (i) => pad.l + (i / (h.length - 1)) * (w - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (Math.max(lo, v) - lo) / (1 - lo)) * (ht - pad.t - pad.b);
  const path = (k) => h.map((e, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(e[k]).toFixed(1)}`).join('');
  const ticks = [];
  for (let v = lo; v <= 1.0001; v += 0.025) ticks.push(v);
  const last = h.at(-1);
  root.querySelector('#curve').innerHTML = `
    <svg viewBox="0 0 ${w} ${ht}" role="img" aria-label="Training and validation accuracy per epoch">
      ${ticks.map((v) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pad.l - 6}" y="${Y(v) + 4}" class="tick" text-anchor="end">${(v * 100).toFixed(1)}%</text>`).join('')}
      ${h.map((e, i) => (i % 4 === 3 || i === 0 ? `<text x="${X(i)}" y="${ht - 8}" class="tick" text-anchor="middle">${e.epoch}</text>` : '')).join('')}
      <path d="${path('train_acc')}" class="line train"/>
      <path d="${path('val_acc')}" class="line val"/>
      <text x="${X(h.length - 1) + 6}" y="${Math.min(Y(last.val_acc), Y(last.train_acc) - 14) + 4}" class="dl">val ${pc(last.val_acc)}</text>
      <text x="${X(h.length - 1) + 6}" y="${Math.max(Y(last.train_acc), Y(last.val_acc) + 14) + 4}" class="dl">train ${pc(last.train_acc)}</text>
      ${h.map((e, i) => `<rect x="${X(i) - 8}" y="${pad.t}" width="16" height="${ht - pad.t - pad.b}" class="hit"><title>Epoch ${e.epoch}: train ${pc(e.train_acc, 2)}, validation ${pc(e.val_acc, 2)}</title></rect>`).join('')}
    </svg>
    <div class="legend"><span><i class="sw train"></i>training (augmented)</span><span><i class="sw val dashed"></i>validation</span><span class="muted">x: epoch · y clipped at 90%</span></div>`;

  // per-class precision / recall
  root.querySelector('#perclass').innerHTML = `<div class="legend"><span><i class="sw prec"></i>precision</span><span><i class="sw rec"></i>recall</span><span class="muted">bars start at 95%</span></div>` +
    m.per_class.map((c) => {
      const b = (v) => Math.max(0, (v - 0.95) / 0.05) * 100;
      return `<div class="pc-row" title="${esc(c.label)}: precision ${pc(c.precision, 2)}, recall ${pc(c.recall, 2)}, F1 ${pc(c.f1, 2)}, ${c.support} test images">
        <span class="pc-l">${esc(c.label)}</span>
        <span class="pc-bars"><span class="bar prec" style="width:${b(c.precision)}%"></span><span class="bar rec" style="width:${b(c.recall)}%"></span></span>
        <span class="pc-v">${pc(c.precision)} · ${pc(c.recall)}</span></div>`;
    }).join('');

  // confusion matrix (off-diagonal on a log scale so rare mistakes stay visible)
  const cm = m.confusion;
  let offMax = 1;
  cm.forEach((r, i) => r.forEach((v, j) => { if (i !== j) offMax = Math.max(offMax, v); }));
  let html = `<div class="cm" style="grid-template-columns: 26px repeat(${K}, 1fr)"><span></span>`;
  html += m.labels.map((l) => `<span class="cm-h">${esc(l)}</span>`).join('');
  cm.forEach((row, i) => {
    html += `<span class="cm-h">${esc(m.labels[i])}</span>`;
    row.forEach((v, j) => {
      const diag = i === j;
      const a = diag ? 1 : v ? 0.15 + 0.85 * (Math.log(1 + v) / Math.log(1 + offMax)) : 0;
      const tip = `true ${m.labels[i]} → predicted ${m.labels[j]}: ${v} image${v === 1 ? '' : 's'}`;
      html += `<span class="cell ${diag ? 'diag' : ''}" style="--a:${a.toFixed(2)}" title="${esc(tip)}">${K <= 12 && (diag || v) ? v : ''}</span>`;
    });
  });
  root.querySelector('#cm').innerHTML = html + '</div><p class="muted small">Rows: true digit. Columns: what the model said. Diagonal = correct; coral = mistakes (darker = more).</p>';

  // error analysis
  root.querySelector('#pairs').innerHTML = m.confused_pairs.map((p) => `
    <div class="pair">
      <div class="pair-h"><b>${esc(p.true)}</b> read as <b>${esc(p.pred)}</b> <span class="muted">· ${p.count}×</span></div>
      <div class="thumbs">${p.examples.map((e, i) => `<canvas width="28" height="28" data-p="${i}" title="model was ${pc(e.confidence)} sure it was ${esc(p.pred)}"></canvas>`).join('')}</div>
    </div>`).join('');
  const cs = getComputedStyle(document.documentElement);
  const rgb = (n) => { const h = parseInt(cs.getPropertyValue(n).trim().slice(1), 16); return [h >> 16, (h >> 8) & 255, h & 255]; };
  const bg = rgb('--cell'), ink = rgb('--ink');
  root.querySelectorAll('#pairs .pair').forEach((el, k) => {
    el.querySelectorAll('canvas').forEach((cv, i) => {
      const g = cv.getContext('2d'), img = g.createImageData(28, 28);
      m.confused_pairs[k].examples[i].pixels.forEach((v, j) => {
        img.data.set([0, 1, 2].map((c) => bg[c] + (ink[c] - bg[c]) * v).concat(255), j * 4);
      });
      g.putImageData(img, 0, 0);
    });
  });
}
