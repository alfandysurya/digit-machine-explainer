"""Train the tiny CNN that powers the in-browser explainer.

Pipeline
  1. load MNIST (or EMNIST Balanced) from the raw IDX files
  2. split train -> train / validation (55k / 5k for MNIST)
  3. train with light geometric augmentation so mouse/finger drawings
     (which are thicker, off-centre and wobblier than scanned digits) still work
  4. keep the checkpoint with the best validation accuracy
  5. evaluate on the untouched test set and write metrics.json
  6. export weights.json (read by the JavaScript forward pass) and model.onnx

Usage
  python train.py                       # MNIST digits, files in ./data
  python train.py --dataset emnist      # EMNIST Balanced (47 classes), files in ./data/emnist
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import struct
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "web" / "model"

EMNIST_BALANCED = list("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabdefghnqrt")


# --------------------------------------------------------------------------- data
def read_idx(path: Path) -> np.ndarray:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rb") as f:
        _zero, dtype, ndim = struct.unpack(">HBB", f.read(4))
        shape = struct.unpack(">" + "I" * ndim, f.read(4 * ndim))
        return np.frombuffer(f.read(), dtype=np.uint8).reshape(shape)


def load(dataset: str):
    if dataset == "mnist":
        d = HERE / "data"
        xtr = read_idx(d / "train-images-idx3-ubyte.gz")
        ytr = read_idx(d / "train-labels-idx1-ubyte.gz")
        xte = read_idx(d / "t10k-images-idx3-ubyte.gz")
        yte = read_idx(d / "t10k-labels-idx1-ubyte.gz")
        labels = [str(i) for i in range(10)]
    else:  # EMNIST Balanced, from https://www.nist.gov/itl/products-and-services/emnist-dataset
        d = HERE / "data" / "emnist"
        xtr = read_idx(d / "emnist-balanced-train-images-idx3-ubyte.gz")
        ytr = read_idx(d / "emnist-balanced-train-labels-idx1-ubyte.gz")
        xte = read_idx(d / "emnist-balanced-test-images-idx3-ubyte.gz")
        yte = read_idx(d / "emnist-balanced-test-labels-idx1-ubyte.gz")
        # EMNIST images are stored transposed relative to MNIST
        xtr, xte = xtr.transpose(0, 2, 1), xte.transpose(0, 2, 1)
        labels = EMNIST_BALANCED
    to_t = lambda x: torch.from_numpy(x.astype(np.float32) / 255.0).unsqueeze(1)
    return to_t(xtr), torch.from_numpy(ytr.astype(np.int64)), to_t(xte), torch.from_numpy(yte.astype(np.int64)), labels


def augment(x: torch.Tensor) -> torch.Tensor:
    """Random rotation / scale / shift / shear, applied on the GPU-free batch."""
    n = x.shape[0]
    ang = (torch.rand(n) - 0.5) * 2 * math.radians(15)
    sc = 1.0 + (torch.rand(n) - 0.5) * 0.3           # 0.85 .. 1.15
    sh = (torch.rand(n) - 0.5) * 0.3
    tx = (torch.rand(n) - 0.5) * 2 * (3 / 14)        # +-3 px
    ty = (torch.rand(n) - 0.5) * 2 * (3 / 14)
    cos, sin = torch.cos(ang) / sc, torch.sin(ang) / sc
    theta = torch.stack([
        torch.stack([cos, -sin + sh, tx], 1),
        torch.stack([sin, cos, ty], 1),
    ], 1)
    grid = F.affine_grid(theta, x.shape, align_corners=False)
    x = F.grid_sample(x, grid, align_corners=False, padding_mode="zeros")
    # random stroke thickening (dilation) on ~third of the batch - canvas strokes are bold
    thick = torch.rand(n) < 0.35
    if thick.any():
        x[thick] = torch.maximum(x[thick], F.max_pool2d(x[thick], 3, 1, 1) * 0.8)
    return x.clamp(0, 1)


# --------------------------------------------------------------------------- model
class TinyCNN(nn.Module):
    """28x28 -> conv3x3x8 -> relu -> pool -> conv3x3x16 -> relu -> pool -> dense64 -> relu -> dense(classes)."""

    def __init__(self, n_classes: int):
        super().__init__()
        self.conv1 = nn.Conv2d(1, 8, 3, padding=1)
        self.conv2 = nn.Conv2d(8, 16, 3, padding=1)
        self.fc1 = nn.Linear(16 * 7 * 7, 64)
        self.fc2 = nn.Linear(64, n_classes)

    def forward(self, x, return_all: bool = False):
        x = (x - MEAN) / STD
        c1 = self.conv1(x)
        r1 = F.relu(c1)
        p1 = F.max_pool2d(r1, 2)
        c2 = self.conv2(p1)
        r2 = F.relu(c2)
        p2 = F.max_pool2d(r2, 2)
        h = F.relu(self.fc1(p2.flatten(1)))
        logits = self.fc2(h)
        if return_all:
            return dict(conv1=c1, relu1=r1, pool1=p1, conv2=c2, relu2=r2, pool2=p2, dense1=h, logits=logits)
        return logits


MEAN, STD = 0.1307, 0.3081


# --------------------------------------------------------------------------- train / eval
@torch.no_grad()
def predict(model, x, bs=2000):
    model.eval()
    return torch.cat([model(x[i:i + bs]) for i in range(0, len(x), bs)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", choices=["mnist", "emnist"], default="mnist")
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    xtr, ytr, xte, yte, labels = load(args.dataset)
    perm = torch.randperm(len(xtr))
    n_val = len(xtr) // 12
    xva, yva = xtr[perm[:n_val]], ytr[perm[:n_val]]
    xtr, ytr = xtr[perm[n_val:]], ytr[perm[n_val:]]
    print(f"train {len(xtr)}  val {len(xva)}  test {len(xte)}  classes {len(labels)}")

    model = TinyCNN(len(labels))
    print("parameters:", sum(p.numel() for p in model.parameters()))
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    steps = args.epochs * math.ceil(len(xtr) / 128)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)

    history, best, best_state = [], 0.0, None
    for ep in range(1, args.epochs + 1):
        model.train()
        t0, tot, correct, loss_sum = time.time(), 0, 0, 0.0
        idx = torch.randperm(len(xtr))
        for i in range(0, len(xtr), 128):
            b = idx[i:i + 128]
            xb, yb = augment(xtr[b]), ytr[b]
            out = model(xb)
            loss = F.cross_entropy(out, yb, label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            loss_sum += loss.item() * len(b)
            correct += (out.argmax(1) == yb).sum().item()
            tot += len(b)
        va_logits = predict(model, xva)
        va_loss = F.cross_entropy(va_logits, yva).item()
        va_acc = (va_logits.argmax(1) == yva).float().mean().item()
        history.append(dict(epoch=ep, train_loss=loss_sum / tot, train_acc=correct / tot, val_loss=va_loss, val_acc=va_acc))
        print(f"epoch {ep:2d}  train {loss_sum / tot:.4f}/{correct / tot:.4f}  val {va_loss:.4f}/{va_acc:.4f}  {time.time() - t0:.0f}s")
        if va_acc > best:
            best, best_state = va_acc, {k: v.clone() for k, v in model.state_dict().items()}

    model.load_state_dict(best_state)
    evaluate_and_export(model, xte, yte, labels, history, args.dataset)


def evaluate_and_export(model, xte, yte, labels, history, dataset):
    OUT.mkdir(parents=True, exist_ok=True)
    k = len(labels)
    logits = predict(model, xte)
    prob = logits.softmax(1)
    pred = prob.argmax(1)
    acc = (pred == yte).float().mean().item()
    cm = torch.zeros(k, k, dtype=torch.long)
    for t, p in zip(yte.tolist(), pred.tolist()):
        cm[t, p] += 1
    per_class = []
    for c in range(k):
        tp = cm[c, c].item()
        prec = tp / max(cm[:, c].sum().item(), 1)
        rec = tp / max(cm[c].sum().item(), 1)
        f1 = 2 * prec * rec / max(prec + rec, 1e-9)
        per_class.append(dict(label=labels[c], precision=round(prec, 4), recall=round(rec, 4), f1=round(f1, 4), support=cm[c].sum().item()))

    # error analysis: most confused (true, predicted) pairs, with example images
    off = cm.clone()
    off.fill_diagonal_(0)
    pairs = []
    for flat in off.flatten().argsort(descending=True)[:6].tolist():
        t, p = divmod(flat, k)
        if off[t, p] == 0:
            break
        ids = ((yte == t) & (pred == p)).nonzero().flatten()
        ids = ids[prob[ids, p].argsort(descending=True)][:4]
        pairs.append(dict(
            true=labels[t], pred=labels[p], count=off[t, p].item(),
            examples=[dict(pixels=[round(v, 2) for v in xte[i, 0].flatten().tolist()], confidence=round(prob[i, p].item(), 3)) for i in ids.tolist()],
        ))
    # calibration-ish: accuracy for confident vs. unsure predictions
    conf = prob.max(1).values
    hi = conf >= 0.9
    metrics = dict(
        dataset=dataset, labels=labels, test_accuracy=round(acc, 4), n_test=len(yte),
        errors=int((pred != yte).sum()),
        confident_share=round(hi.float().mean().item(), 4),
        confident_accuracy=round((pred[hi] == yte[hi]).float().mean().item(), 4),
        unsure_accuracy=round((pred[~hi] == yte[~hi]).float().mean().item(), 4) if (~hi).any() else None,
        per_class=per_class, confusion=cm.tolist(), confused_pairs=pairs, history=history,
        parameters=sum(p.numel() for p in model.parameters()),
    )
    (OUT / "metrics.json").write_text(json.dumps(metrics))
    print(f"TEST accuracy {acc:.4f}  ({metrics['errors']} errors of {len(yte)})")

    # weights for the hand-written JS forward pass (4 decimals is plenty: max logit drift < 1e-3)
    r = lambda t: [round(v, 5) for v in t.detach().flatten().tolist()]
    sd = model.state_dict()
    weights = dict(
        labels=labels, mean=MEAN, std=STD,
        conv1=dict(w=r(sd["conv1.weight"]), b=r(sd["conv1.bias"]), shape=list(sd["conv1.weight"].shape)),
        conv2=dict(w=r(sd["conv2.weight"]), b=r(sd["conv2.bias"]), shape=list(sd["conv2.weight"].shape)),
        fc1=dict(w=r(sd["fc1.weight"]), b=r(sd["fc1.bias"]), shape=list(sd["fc1.weight"].shape)),
        fc2=dict(w=r(sd["fc2.weight"]), b=r(sd["fc2.bias"]), shape=list(sd["fc2.weight"].shape)),
    )
    (OUT / "weights.json").write_text(json.dumps(weights, separators=(",", ":")))

    # a few test-set examples per class for the "try an example" buttons
    samples = []
    for c in range(k):
        ids = (yte == c).nonzero().flatten()[:3].tolist()
        samples += [dict(label=labels[c], pixels=[round(v, 2) for v in xte[i, 0].flatten().tolist()]) for i in ids]
    (OUT / "samples.json").write_text(json.dumps(samples, separators=(",", ":")))

    # reference vectors so tests/parity.mjs can check the JS forward pass against PyTorch
    ref_x = xte[:20]
    with torch.no_grad():
        model.eval()
        ref = model(ref_x)
    (HERE / "parity_reference.json").write_text(json.dumps(dict(
        inputs=[x.flatten().tolist() for x in ref_x], logits=ref.tolist())))

    # ONNX export with every intermediate activation as a named output
    class AllOut(nn.Module):
        def __init__(self, m):
            super().__init__()
            self.m = m

        def forward(self, x):
            o = self.m(x, return_all=True)
            return tuple(o.values())

    names = ["conv1", "relu1", "pool1", "conv2", "relu2", "pool2", "dense1", "logits"]
    try:
        torch.onnx.export(AllOut(model).eval(), torch.zeros(1, 1, 28, 28), OUT / "model.onnx",
                          input_names=["image"], output_names=names, opset_version=17, dynamo=False)
        print("wrote model.onnx")
    except Exception as e:  # ONNX is a convenience export; the web app uses weights.json
        print("ONNX export skipped:", e)


if __name__ == "__main__":
    main()
