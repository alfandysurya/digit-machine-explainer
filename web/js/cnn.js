// A plain-JavaScript forward pass for the tiny CNN, written out loop by loop
// so that every intermediate number is available to the animation.
// Layout of every activation: channel-major, row-major (c * H * W + y * W + x),
// identical to PyTorch's NCHW memory order, so flatten() needs no reshuffle.

export class TinyCNN {
  constructor(w) {
    const f = (a) => Float32Array.from(a);
    this.labels = w.labels;
    this.mean = w.mean;
    this.std = w.std;
    this.c1w = f(w.conv1.w); this.c1b = f(w.conv1.b);
    this.c2w = f(w.conv2.w); this.c2b = f(w.conv2.b);
    this.f1w = f(w.fc1.w); this.f1b = f(w.fc1.b);
    this.f2w = f(w.fc2.w); this.f2b = f(w.fc2.b);
    this.C1 = w.conv1.shape[0]; // 8
    this.C2 = w.conv2.shape[0]; // 16
    this.H1 = w.fc1.shape[0];   // 64
    this.K = w.fc2.shape[0];    // classes
  }

  // 3x3 convolution, stride 1, zero padding 1
  static conv(input, cin, size, weight, bias, cout) {
    const out = new Float32Array(cout * size * size);
    for (let o = 0; o < cout; o++) {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let s = bias[o];
          for (let i = 0; i < cin; i++) {
            for (let ky = 0; ky < 3; ky++) {
              const yy = y + ky - 1;
              if (yy < 0 || yy >= size) continue;
              for (let kx = 0; kx < 3; kx++) {
                const xx = x + kx - 1;
                if (xx < 0 || xx >= size) continue;
                s += weight[((o * cin + i) * 3 + ky) * 3 + kx] * input[(i * size + yy) * size + xx];
              }
            }
          }
          out[(o * size + y) * size + x] = s;
        }
      }
    }
    return out;
  }

  static relu(a) { return a.map((v) => (v > 0 ? v : 0)); }

  // 2x2 max pooling; also remembers which of the 4 cells won (for animation + backprop)
  static pool(input, ch, size) {
    const h = size >> 1;
    const out = new Float32Array(ch * h * h);
    const idx = new Int32Array(ch * h * h);
    for (let c = 0; c < ch; c++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++) {
          let best = -Infinity, bi = 0;
          for (let dy = 0; dy < 2; dy++)
            for (let dx = 0; dx < 2; dx++) {
              const j = (c * size + 2 * y + dy) * size + 2 * x + dx;
              if (input[j] > best) { best = input[j]; bi = j; }
            }
          out[(c * h + y) * h + x] = best;
          idx[(c * h + y) * h + x] = bi;
        }
    return { out, idx };
  }

  static dense(input, weight, bias, nout) {
    const nin = input.length;
    const out = new Float32Array(nout);
    for (let o = 0; o < nout; o++) {
      let s = bias[o];
      for (let i = 0; i < nin; i++) s += weight[o * nin + i] * input[i];
      out[o] = s;
    }
    return out;
  }

  forward(pixels) {
    const input = Float32Array.from(pixels);
    const norm = input.map((v) => (v - this.mean) / this.std);
    const conv1 = TinyCNN.conv(norm, 1, 28, this.c1w, this.c1b, this.C1);
    const relu1 = TinyCNN.relu(conv1);
    const p1 = TinyCNN.pool(relu1, this.C1, 28);
    const conv2 = TinyCNN.conv(p1.out, this.C1, 14, this.c2w, this.c2b, this.C2);
    const relu2 = TinyCNN.relu(conv2);
    const p2 = TinyCNN.pool(relu2, this.C2, 14);
    const dense1pre = TinyCNN.dense(p2.out, this.f1w, this.f1b, this.H1);
    const dense1 = TinyCNN.relu(dense1pre);
    const logits = TinyCNN.dense(dense1, this.f2w, this.f2b, this.K);
    const m = Math.max(...logits);
    const ex = logits.map((z) => Math.exp(z - m));
    const sum = ex.reduce((a, b) => a + b, 0);
    const probs = ex.map((e) => e / sum);
    const order = [...probs.keys()].sort((a, b) => probs[b] - probs[a]);
    return {
      input, norm, conv1, relu1, pool1: p1.out, pool1Idx: p1.idx,
      conv2, relu2, pool2: p2.out, pool2Idx: p2.idx,
      dense1pre, dense1, logits, probs, order, top: order[0],
    };
  }

  // Gradient of one class score with respect to every input pixel (manual backprop).
  // Returned map = gradient x ink, i.e. how much each drawn pixel pushed that score.
  saliency(a, cls) {
    const { C1, C2, H1 } = this;
    // logits -> dense1
    const gD1 = new Float32Array(H1);
    for (let j = 0; j < H1; j++) gD1[j] = a.dense1pre[j] > 0 ? this.f2w[cls * H1 + j] : 0;
    // dense1 -> flattened pool2
    const gFlat = new Float32Array(C2 * 49);
    for (let j = 0; j < H1; j++) {
      if (!gD1[j]) continue;
      for (let i = 0; i < gFlat.length; i++) gFlat[i] += gD1[j] * this.f1w[j * gFlat.length + i];
    }
    // pool2 -> conv2 (route to the winners, through relu)
    const gC2 = new Float32Array(C2 * 196);
    for (let i = 0; i < gFlat.length; i++) {
      const j = a.pool2Idx[i];
      if (a.conv2[j] > 0) gC2[j] += gFlat[i];
    }
    // conv2 -> pool1 (transposed convolution)
    const gP1 = new Float32Array(C1 * 196);
    for (let o = 0; o < C2; o++)
      for (let y = 0; y < 14; y++)
        for (let x = 0; x < 14; x++) {
          const g = gC2[(o * 14 + y) * 14 + x];
          if (!g) continue;
          for (let i = 0; i < C1; i++)
            for (let ky = 0; ky < 3; ky++) {
              const yy = y + ky - 1; if (yy < 0 || yy > 13) continue;
              for (let kx = 0; kx < 3; kx++) {
                const xx = x + kx - 1; if (xx < 0 || xx > 13) continue;
                gP1[(i * 14 + yy) * 14 + xx] += g * this.c2w[((o * C1 + i) * 3 + ky) * 3 + kx];
              }
            }
        }
    // pool1 -> conv1
    const gC1 = new Float32Array(C1 * 784);
    for (let i = 0; i < gP1.length; i++) {
      const j = a.pool1Idx[i];
      if (a.conv1[j] > 0) gC1[j] += gP1[i];
    }
    // conv1 -> normalised input -> raw pixels
    const gIn = new Float32Array(784);
    for (let o = 0; o < C1; o++)
      for (let y = 0; y < 28; y++)
        for (let x = 0; x < 28; x++) {
          const g = gC1[(o * 28 + y) * 28 + x];
          if (!g) continue;
          for (let ky = 0; ky < 3; ky++) {
            const yy = y + ky - 1; if (yy < 0 || yy > 27) continue;
            for (let kx = 0; kx < 3; kx++) {
              const xx = x + kx - 1; if (xx < 0 || xx > 27) continue;
              gIn[yy * 28 + xx] += g * this.c1w[(o * 3 + ky) * 3 + kx];
            }
          }
        }
    return gIn.map((g, i) => (g / this.std) * a.input[i]);
  }
}
