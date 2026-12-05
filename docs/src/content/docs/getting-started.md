---
title: Getting started
description: Install the engine, run its checks, and find the current train and export commands.
---

The shipped model is trained and exported by `dormouse-train`. The engine depends on
`dormouse-core` and `dormouse-kernels`, checked out beside it.

## Install

```bash
git clone https://github.com/dormouse-ai/dormouse-train
git clone https://github.com/dormouse-ai/dormouse-core
git clone https://github.com/dormouse-ai/dormouse-kernels
cd dormouse-train
uv sync --extra dev
```

The engine needs Python 3.13 and uv. A CPU-only box can run the test suite; training needs a
CUDA GPU. The shipped artifact was trained on one 16 GB RTX 5070 Ti.

## Check the engine

```bash
make repro
make check
```

`make repro` builds a tokenizer from synthetic text, packs it into the same bins the real runs
use, and runs five real optimizer steps plus one eval on CPU. It writes to
`/tmp/dormouse-repro`, so it can be exercised without a dataset.

`make check` runs ruff, the format check, mypy, the file-size rule, the anti-slop rule, and
pytest with coverage.

## Train

```bash
PYTHONPATH=src:../core/src:../dormouse-kernels/src \
  python -m dormouse_train.cli train --config configs/<run>.toml
```

Every run is a TOML config under `configs/`, and the model geometry lives there rather than in
code. Pick the current config from that directory; the catalogue moves with the engine, so this
page does not freeze one filename.

## Watch a run

```bash
PYTHONPATH=src:../core/src:../dormouse-kernels/src \
  python -m dormouse_train.cli health --dir runs/<id>
```

`health` reports step age and checkpoint age and exits non-zero when the run is stale. A run
writes one journal, one config and one checkpoint per run; a number absent from the journal is
not a result. The [measurement rules](/measurement/) are the reason.

## The shipped file

The artifact is **17.8M parameters in a 7.44 MB file**, ternary from the first step, with a
factored FFN at rank 256 and a factored token table at rank 128. See [Formats](/formats/) for
what is inside it and [Architecture](/architecture/) for why it is shaped that way.

---

## References

- **Ternary weights** — BitNet b1.58, [arXiv:2402.17764](https://arxiv.org/abs/2402.17764)
- **Straight-through estimation** — Bengio et al.,
  [arXiv:1308.3432](https://arxiv.org/abs/1308.3432)
