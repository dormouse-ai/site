---
title: Repositories
description: What each dormouse-ai repository is for, and which one is archived.
---

The work is split by responsibility. The engine does not import research code; each research
repository is a self-contained experiment with its own measurements.

| repository | what it is for |
|---|---|
| [`dormouse-train`](https://github.com/dormouse-ai/dormouse-train) | **The engine.** Model, data, training loop, optimizer, eval, export. Start here. |
| [`dormouse-core`](https://github.com/dormouse-ai/dormouse-core) | Config, counters, errors, plugin protocol. No dependencies beyond the standard library. |
| [`dormouse-kernels`](https://github.com/dormouse-ai/dormouse-kernels) | Triton kernels, each with an external anchor, a named counter and a frozen API. |
| [`dormouse-loops`](https://github.com/dormouse-ai/dormouse-loops) | Research: depth sharing and skip-free loop passes. |
| [`dormouse-tape`](https://github.com/dormouse-ai/dormouse-tape) | Research: a tape controller for length generalisation. |
| [`dormouse-experts`](https://github.com/dormouse-ai/dormouse-experts) | Research: rank-32 delta experts on a shared base. |
| [`dormouse-quant`](https://github.com/dormouse-ai/dormouse-quant) | Research: ternary against FP4 at equal file size. |
| [`dormouse`](https://github.com/dormouse-ai/dormouse) | **Archived.** The old engine. Superseded by `dormouse-train`; do not start here. |

Two more: [`site`](https://github.com/dormouse-ai/site) is this landing page and documentation,
and [`plan`](https://github.com/dormouse-ai/plan) is the schedule behind the work.

## Which one to read first

Start with `dormouse-train` for the engine and its commands, then `dormouse-core` and
`dormouse-kernels` for the two dependencies. The research repositories are evidence for the
results, not dependencies of the engine.

- [Getting started](/getting-started/)
- [Architecture](/architecture/)
- [Measurement](/measurement/)
