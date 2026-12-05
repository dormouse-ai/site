---
title: Formats
description: Ternary weights from step 0, a bf16 master, and the 7.44 MB file that ships.
---

## The file

The shipped artifact is **17.8M parameters in 7.44 MB**, with ternary weights. It is the
network, not an approximation of one.

## Ternary from scratch

A three-valued number cannot absorb a gradient, so the optimizer holds one bf16 master per
weight and accumulates into it. The forward pass always computes in ternary, through a
straight-through estimator. There is no "train float, quantize later" step.

The format was measured against the alternative at the same file size and the same number of
tokens: **dense ternary reached 1.3423 BPB, FP4 reached 1.4648 BPB**. Both arms trained from
scratch. Ternary won by 0.12 BPB.

| step | what happens |
|---|---|
| forward | every weight is projected to `{−α, 0, +α}` |
| backward | the straight-through estimator passes the gradient to the bf16 master |
| export | the weights are packed into the single file |

## Factored matrices

Two matrices dominate the parameter count, and both are stored as thin factors:

- **FFN**, rank 256 — the wide feed-forward matrix is described by two smaller ones.
- **Token table**, rank 128 — factored from **16.78M to 4.29M parameters**, which moved
  **12.5M parameters into the blocks at a smaller file**.

## What is not claimed

- **No benchmark win.** The results are project-internal comparisons, not scores against
  SmolLM2, Qwen or GPT.
- **No chat model.** The artifact is a pretrained small language model, not a released
  assistant.
- **No lossy container.** The file holds the weights it runs; there is no codec in front of it.

---

## References

- **BitNet b1.58** — ternary weights trained from the start,
  [arXiv:2402.17764](https://arxiv.org/abs/2402.17764)
- **Straight-through gradient estimation** — Bengio et al.,
  [arXiv:1308.3432](https://arxiv.org/abs/1308.3432)
- **Low-rank adaptation** — LoRA, [arXiv:2106.09685](https://arxiv.org/abs/2106.09685)
- **Factored embeddings** — ALBERT, [arXiv:1909.11942](https://arxiv.org/abs/1909.11942)
