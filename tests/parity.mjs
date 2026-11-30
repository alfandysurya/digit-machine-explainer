// Checks that the hand-written JavaScript forward pass matches PyTorch.
// Run: node tests/parity.mjs   (after python training/train.py)
import { readFileSync } from 'node:fs';
import { TinyCNN } from '../web/js/cnn.js';

const w = JSON.parse(readFileSync(new URL('../web/model/weights.json', import.meta.url)));
const ref = JSON.parse(readFileSync(new URL('../training/parity_reference.json', import.meta.url)));
const net = new TinyCNN(w);
let worst = 0, agree = 0;
ref.inputs.forEach((x, n) => {
  const a = net.forward(x);
  a.logits.forEach((z, k) => { worst = Math.max(worst, Math.abs(z - ref.logits[n][k])); });
  const t = ref.logits[n].indexOf(Math.max(...ref.logits[n]));
  if (t === a.top) agree++;
});
console.log(`max |logit difference| = ${worst.toExponential(2)}, same prediction on ${agree}/${ref.inputs.length}`);
if (worst > 1e-2 || agree !== ref.inputs.length) { console.error('PARITY FAILED'); process.exit(1); }
console.log('parity OK');
