---
title: Measurement
description: Four measured comparisons, what each holds fixed, and what is not claimed.
---

## The rule

A result is a comparison with the thing held fixed named: equal file size, equal tokens, equal
compute. The absolute height moves whenever the architecture or the corpus changes. The
comparison is what survives.

## The results

| what was compared | held fixed | measured |
|---|---|---|
| dense ternary vs FP4 | file size, tokens | **1.3423 vs 1.4648 BPB**; dense ternary by 0.12 |
| depth sharing, 1 → 8 passes | data, budget | heldout cross-entropy **5.2319, 5.0165, 4.8815, 4.8424** |
| stacking vs looping | compute | **1.487 vs 1.507 BPB**; stacking won |
| token table factored | — | **16.78M → 4.29M parameters**; 12.5M moved into the blocks, smaller file |

The depth-sharing curve is monotonic across the four points: every added pass lowered heldout
cross-entropy. It is not a best-of selection.

## The limitation

At equal compute, stacking more parameters beat looping, **1.487 to 1.507 BPB**. That is the
honest limit of the technique. Depth sharing is a way to spend less memory and file size on the
same active path, not a free improvement over more parameters. Any page here that shows the
pass curve without this comparison is incomplete.

## What is not claimed

- No win over SmolLM2, Qwen or GPT. The numbers above are comparisons inside the project.
- No released chat model.
- No claim that a 17.8M model matches models with orders of magnitude more parameters.

## Where the evidence is

| what | repository |
|---|---|
| ternary against FP4, equal file size | [`dormouse-quant`](https://github.com/dormouse-ai/dormouse-quant) |
| the pass curve and the equal-compute comparison | [`dormouse-loops`](https://github.com/dormouse-ai/dormouse-loops) |
| delta experts on the shared base | [`dormouse-experts`](https://github.com/dormouse-ai/dormouse-experts) |
| the training journal and eval code | [`dormouse-train`](https://github.com/dormouse-ai/dormouse-train) |

---

## References

- **Ternary weights** — BitNet b1.58, [arXiv:2402.17764](https://arxiv.org/abs/2402.17764)
- **Compute-optimal scaling**, the reason "equal compute" is the comparison that matters —
  Hoffmann et al., Chinchilla, [arXiv:2203.15556](https://arxiv.org/abs/2203.15556)
- **Low-rank adaptation** — LoRA, [arXiv:2106.09685](https://arxiv.org/abs/2106.09685)
