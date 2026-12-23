<p align="center"><img src="web/icon.svg" alt="Inside the Digit Machine neural network explainer logo" width="96" height="96"></p>
<h1 align="center">Inside the Digit Machine: an interactive CNN explainer</h1>
<p align="center"><strong>Draw a digit, then watch a real convolutional neural network (CNN) trained on MNIST read it, one animated step at a
time.</strong> A visual, interactive way to learn how deep learning image classifiers work.</p>
<p align="center">
  <a href="https://github.com/alfandysurya/digit-machine-explainer/actions/workflows/pages.yml"><img alt="Deploy" src="https://github.com/alfandysurya/digit-machine-explainer/actions/workflows/pages.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="PyTorch" src="https://img.shields.io/badge/PyTorch-2.2%2B-ee4c2c">
</p>
<p align="center"><a href="https://alfandysurya.github.io/digit-machine-explainer/">Live demo</a> · <a href="#quick-start">Quick start</a> · <a href="#setup">Setup</a> · <a href="#results">Results</a></p>

An end-to-end data-science portfolio project: data preparation, model training, evaluation and error analysis in
PyTorch, then a hand-written JavaScript inference engine that exposes every intermediate number to a nine-scene animated
explainer in a quiet editorial layout that matches my portfolio (light and dark themes). Everything runs in the browser; there is no server.

**Live demo:** https://alfandysurya.github.io/digit-machine-explainer/ (try it in 10 seconds, no install)

![Demo: a hand-drawn 3 goes through the nine animated scenes, from pixels and convolution filters to a 96% confident prediction](docs/demo.gif)

![The nine animated scenes of the neural network explainer: pixels, convolution filters, ReLU, max pooling, softmax and saliency map](docs/scenes.png)

Full page: [light](docs/page.png) · [dark](docs/page-dark.png) · Dark-theme [scenes](docs/scenes-dark.png)

## Quick start

The trained model is committed, so the site runs as it is. No install, no build step:

```bash
git clone https://github.com/alfandysurya/digit-machine-explainer.git
cd digit-machine-explainer/web
python3 -m http.server 8000      # open http://localhost:8000
```

Any static file server works. Opening `index.html` straight from disk does not, because the page loads its model with
`fetch`.

## Setup

### Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Python | 3.10 or newer | serving the site; training |
| [Node.js](https://nodejs.org/) | 20 or newer | the JavaScript vs PyTorch parity test |
| PyTorch, NumPy, ONNX | see [`training/requirements.txt`](training/requirements.txt) | training only |

### Check the JavaScript engine

```bash
node tests/parity.mjs            # prints "parity OK" when JS and PyTorch agree
```

It needs no packages: it runs `web/js/cnn.js` on 20 test images and compares the scores with
`training/parity_reference.json`. The deploy workflow runs it before every publish.

### Train the model again (optional)

About 1.5 minutes on a laptop CPU for 20 epochs. It overwrites the committed files in `web/model/` and
`training/parity_reference.json`.

```bash
python3 -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r training/requirements.txt

mkdir -p training/data && cd training/data             # git-ignored
for f in train-images-idx3-ubyte train-labels-idx1-ubyte t10k-images-idx3-ubyte t10k-labels-idx1-ubyte; do
  curl -O https://ossci-datasets.s3.amazonaws.com/mnist/$f.gz; done
cd .. && python train.py --epochs 20                   # options: --epochs (default 12), --seed, --dataset

cd .. && node tests/parity.mjs                         # check the new model in the browser engine
```

**Letters too:** `python train.py --dataset emnist` trains on EMNIST Balanced (47 classes: digits, upper case and
distinct lower case) after placing the `emnist-balanced-*` IDX files from NIST in `training/data/emnist/`. The web app
reads the class labels from `weights.json`, so it adapts automatically. (Untested in this build: the dataset host was not
reachable from the build environment, so the shipped model is MNIST digits.)

### Deploy

Every push to `main` runs the parity test and publishes `web/` to GitHub Pages
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). In a fork, set Settings > Pages > Source to
**GitHub Actions** once.

## What the visitor sees

| # | Scene | What it explains |
|---|-------|------------------|
| 1 | Your drawing | A picture is just pixels; a magnifier zooms into the stroke. |
| 2 | From picture to numbers | Crop to the ink, fit into 20×20, centre by mass in 28×28, normalise: 784 numbers. |
| 3 | Filters slide over the image | A 3×3 filter scans the grid; the feature map fills in cell by cell; then all 8 maps. |
| 4 | ReLU | Negative values "evaporate"; a live ReLU graph shows in → out. |
| 5 | Max pooling | A 2×2 window picks the winner; 28×28 → 14×14. |
| 6 | Deeper features | Data bots carry values from 8 maps into 16 new maps; pooled to 7×7. |
| 7 | Flatten and vote | 784 values fly into a single list, light up 64 neurons, then 10 output scores. |
| 8 | Softmax | Raw scores morph into probabilities that sum to 100%. |
| 9 | The answer, and why | Top-3 guesses plus a saliency map from a backward pass computed in the browser. |

Every scene has play / pause / step / scrub controls, a one-line plain-English caption, and a **Show the math** panel
that plugs the visitor's *own* numbers into the formula (e.g. the actual 9 multiplications behind the strongest
feature-map cell, or the softmax of their actual scores).

## Results

Trained on MNIST (55,000 train / 5,000 validation), evaluated once on the 10,000-image test set.

| Metric | Value |
|---|---|
| Test accuracy | **99.25%** (75 errors) |
| Parameters | 52,138 |
| Accuracy when the model is ≥ 90% confident (87% of images) | 99.99% |
| Accuracy on the remaining "unsure" 13% | 94.3% |
| Weakest class by recall | 9 (98.1%), mostly read as 4 or 7 |
| JS vs PyTorch max logit difference | 2e-4 (identical predictions) |
| Mouse-drawn digits in a headless browser test | 10 / 10 correct |

Most frequent confusions: 9→4 (9×), 9→7 (8×), 1→7 (5×), 6→1 (5×), 5→3 (4×), 6→4 (4×). The site shows the
misclassified test images for each pair. Many are genuinely ambiguous (open-topped 9s, 1s with long serifs, 6s whose loop
was barely closed), which is a useful honest note for a portfolio: the remaining errors are mostly label-level ambiguity
rather than a modelling bug.

The "confident vs. unsure" split is the practical takeaway: if this model were used in a product, routing the 13% of
low-confidence predictions to a human would leave essentially no errors in the automated path.

## Design decisions

- **Tiny on purpose.** Conv(8) → pool → Conv(16) → pool → Dense(64) → Dense(10). Small enough that every value can be
  drawn on screen, big enough for 99%+ accuracy.
- **Plain JavaScript inference instead of ONNX Runtime Web.** For a 52k-parameter model, ~150 lines of explicit loops
  (`web/js/cnn.js`) run in a few milliseconds, need no WASM download, and make every intermediate activation, pooling
  winner and gradient directly accessible. `tests/parity.mjs` checks it against PyTorch. An ONNX export with all
  intermediate outputs is still produced (`web/model/model.onnx`) for anyone who prefers a runtime.
- **Matching the training distribution.** Browser drawings are thicker, off-centre and wobblier than scanned MNIST
  digits. Two fixes: (1) preprocessing reproduces MNIST's own recipe (crop, 20×20 box keeping aspect ratio, centre of
  mass in 28×28); (2) training uses random rotation, scale, shear, shift and stroke thickening.
- **Checkpoint chosen on validation, test touched once.** Label smoothing (0.05) and AdamW with a one-cycle schedule.
- **Saliency without a framework.** Scene 9's heat map is the gradient of the winning score with respect to each input
  pixel, times the ink (∂z/∂x · x), from a manual backward pass through dense layers, pooling winners, ReLU masks and
  transposed convolutions.
- **Deterministic animation.** Each scene is a pure function of (progress, time, model run), so play/pause/step/scrub
  need no animation state. Custom canvas renderer, no animation libraries.

## Project layout

```
training/train.py         data loading, augmentation, model, training, evaluation, exports
tests/parity.mjs          JS forward pass == PyTorch forward pass
web/index.html            page; style.css for the look
web/js/cnn.js             forward pass + saliency backward pass
web/js/preprocess.js      drawing → MNIST-style 28×28
web/js/scenes.js          the nine animated scenes
web/js/gfx.js             palette, easing, colour maps, the "data bot" characters
web/js/report.js          metrics section (curves, per-class bars, confusion matrix, error gallery)
web/model/                weights.json, metrics.json, samples.json, model.onnx
```

## Credits

- Dataset: MNIST, by Yann LeCun, Corinna Cortes and Christopher Burges.
- Inspiration for visualising convolutions: [okdalto/conv_visualizer](https://github.com/okdalto/conv_visualizer)
  (no code reused).
- All visuals are original
  and drawn in code.

## More projects

Other open-source projects by [@alfandysurya](https://github.com/alfandysurya):

- [Nihongo Dojo](https://github.com/alfandysurya/nihongo-dojo): JLPT N5/N4 Japanese study app (kana, kanji, vocabulary) with spaced repetition ([live](https://alfandysurya.github.io/nihongo-dojo/)).
- [clam](https://github.com/alfandysurya/clam): run two Claude Code accounts on one computer and move chats between them.
- [finaci-trading-bot](https://github.com/alfandysurya/finaci-trading-bot): paper-first US stock screener and trading assistant in Python.
- [Pockéd](https://github.com/alfandysurya/pocked): payday budgeting PWA for households, built with React and Supabase ([live](https://alfandysurya.github.io/pocked/)).

## License
[MIT](LICENSE)
