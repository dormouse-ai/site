---
title: Roadmap
description: What the lab is working on next, and what is honestly out of reach.
---

## Where the work is going

1. **Depth sharing, measured against stacking.** More passes, better per-pass supervision, and
   an equal-compute comparison in every result. Stacking currently wins on quality per FLOP
   (**1.487 vs 1.507 BPB**), so the loop has to earn its place on file size and memory.
2. **Smaller files.** Ternary storage, a factored FFN at rank 256, a factored token table at
   rank 128, and delta experts that add capacity in bytes rather than per-token compute.
3. **An engine that can be checked.** One config, one journal, one checkpoint per run, and a
   counter for every mechanism that claims to be on. The research is split into repositories
   with their own measurements: loops, experts, quant, tape.

There are no dates here and no projections we cannot measure. The [plan
repository](https://github.com/dormouse-ai/plan) carries the schedule; this page is the shape of
the work.

## What is out of reach

- **Frontier chat quality.** A 17.8M model is small. No architecture closes the gap to models
  with orders of magnitude more parameters and data, and this project does not claim one.
- **A released chat model.** The artifact is a pretrained model, not an assistant.
- **A multi-turn agent.** Tool calling and an RL stepper are not part of the shipped artifact.
- **Long context.** Long windows need long documents, and the current corpus is the constraint.
- **Benchmark wins over SmolLM2, Qwen or GPT.** None is claimed.

## What "done" looks like

- One command trains, evaluates and exports, with no shell scripts in the happy path.
- A past run reproduces from its journal — config, seed, versions — and a test says so.
- Every mechanism has a number: it pays, or it is recorded as a refusal with the reason.
- The model is one file that runs offline on a machine you own.

## The plan

The staged version — what happens in which week, and what is deliberately thrown away — lives in
[`dormouse-ai/plan`](https://github.com/dormouse-ai/plan).

---

## References

- **Ternary weights** — BitNet b1.58, [arXiv:2402.17764](https://arxiv.org/abs/2402.17764)
- **Low-rank adaptation** — LoRA, [arXiv:2106.09685](https://arxiv.org/abs/2106.09685)
- **Compute-optimal scaling** — Hoffmann et al., Chinchilla,
  [arXiv:2203.15556](https://arxiv.org/abs/2203.15556)
