---
title: Architecture
description: Three shared blocks, twelve skip-free passes, per-pass supervision, 32 delta experts and ternary weights.
---

## One block, twelve times

The shipped model does not stack twelve distinct layers. It has **three shared blocks** and runs
them for **twelve passes**. The loop is **skip-free**: a pass computes `f(h)` rather than
`h + f(h)`.

That choice is the whole mechanism. A residual loop has Jacobian `I + J_f`; the identity term
keeps its norm at or above one as soon as the branch has positive gain, so every extra pass
amplifies perturbation instead of refining it. A skip-free loop has Jacobian `J_f`, which can
contract. That is what lets an extra pass buy something.

**Every pass is supervised.** The model is not asked to make eleven invisible passes and then
predict once; each pass carries a training signal, so the loop cannot hide its work in a single
final step.

## Delta experts

On top of the shared base sit **32 delta experts of rank 32**. Each is a small low-rank
correction selected per token, so capacity grows in the file rather than in per-token FLOPs.

## Factored matrices

The FFN is factored at **rank 256**. The token table is factored at **rank 128**: that took it
from **16.78M to 4.29M parameters**, moving **12.5M parameters into the blocks at a smaller
file**.

## Ternary weights

Every weight is projected to `{−α, 0, +α}` from the first step. The optimizer keeps one bf16
master per weight and receives the gradient through a straight-through estimator. Nothing is
quantized after training.

## The limitation

At equal compute, stacking more parameters beat looping: **1.487 vs 1.507 BPB**. Depth sharing
buys memory and file size, not a free win over more layers. The project states that in the
results rather than hiding it here.

## Invariants the engine enforces

1. **A flag that is on must report a counter.** A mechanism that cannot say it ran is treated as
   one that did not run, and the run refuses to start.
2. **An arm that is off is bit-identical to its absence.** The disabled path is not called at
   all, and a test spies on the function to require zero calls.
3. **A mechanism that cannot pay refuses loudly.** A config naming a removed mode, or a
   combination that cannot work, fails at load with the survivors listed.
4. **A non-finite loss never enters the optimizer state.** The eager path skips the update; the
   captured graph scrubs and masks the gradients.

## Layout

```
src/dormouse_train/
  model/        the shared block, the loop, delta experts, factored matrices
  data/         token bins, manifests, dedup
  train/        the step, eval, checkpoints, resume
  optim/        AdamW, Muon, 8-bit AdamW
  eval/         held-out BPB per stream
  posttrain/    SFT and the verifier-first stack
configs/        every run is a TOML; geometry lives here, not in code
tools/          benchmark, eval and one-off studies
```

The boundaries are enforced: `data` never imports `model`, `model` never imports `train`,
`train` never imports `posttrain`.

---

## References

- **Ternary weights** — BitNet b1.58, [arXiv:2402.17764](https://arxiv.org/abs/2402.17764)
- **Low-rank adaptation** — LoRA, [arXiv:2106.09685](https://arxiv.org/abs/2106.09685)
- **Factored embeddings** — ALBERT, [arXiv:1909.11942](https://arxiv.org/abs/1909.11942)
- **Universal depth** — Universal Transformers, [arXiv:1807.03819](https://arxiv.org/abs/1807.03819)
- **The transformer** — Vaswani et al., [arXiv:1706.03762](https://arxiv.org/abs/1706.03762)
- **Straight-through estimation** — Bengio et al., [arXiv:1308.3432](https://arxiv.org/abs/1308.3432)
