// Turn a free-hand drawing into an MNIST-style 28x28 image, the same way the
// original dataset was prepared: crop to the ink, fit the longer side into a
// 20x20 box (keeping aspect ratio), then shift so the centre of mass sits in
// the middle of a 28x28 frame.

export function preprocess(src) {
  const w = src.width, h = src.height;
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const side = Math.max(bw, bh);
  const s = 20 / side;

  // downscale in two steps (to 4x, then 1x) so thin strokes don't alias away
  const mid = document.createElement('canvas');
  mid.width = mid.height = 112;
  const m = mid.getContext('2d');
  m.imageSmoothingEnabled = true; m.imageSmoothingQuality = 'high';
  m.drawImage(src, x0, y0, bw, bh, (112 - bw * s * 4) / 2, (112 - bh * s * 4) / 2, bw * s * 4, bh * s * 4);
  const small = document.createElement('canvas');
  small.width = small.height = 28;
  const sm = small.getContext('2d', { willReadFrequently: true });
  sm.imageSmoothingEnabled = true; sm.imageSmoothingQuality = 'high';
  sm.drawImage(mid, 0, 0, 28, 28);
  const d = sm.getImageData(0, 0, 28, 28).data;
  const boxed = new Float32Array(784);
  for (let i = 0; i < 784; i++) boxed[i] = d[i * 4 + 3] / 255;

  // centre of mass -> middle of the frame
  let mx = 0, my = 0, mass = 0;
  for (let y = 0; y < 28; y++)
    for (let x = 0; x < 28; x++) {
      const v = boxed[y * 28 + x];
      mx += x * v; my += y * v; mass += v;
    }
  const dx = Math.round(13.5 - mx / mass), dy = Math.round(13.5 - my / mass);
  const pixels = new Float32Array(784);
  for (let y = 0; y < 28; y++)
    for (let x = 0; x < 28; x++) {
      const sy = y - dy, sx = x - dx;
      if (sx >= 0 && sx < 28 && sy >= 0 && sy < 28) pixels[y * 28 + x] = boxed[sy * 28 + sx];
    }
  return { pixels, bbox: { x: x0, y: y0, w: bw, h: bh }, shift: { dx, dy }, srcSize: { w, h } };
}
