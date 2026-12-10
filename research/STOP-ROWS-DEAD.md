# Stop rows are dead: the row learns a `D` prior, not a boundary

Date 2026-12-10. Branch `stop-rows/splice`.

Checkpoint `runs/chat_stop/ckpt.pt`: base `runs/train138m/ckpt.pt` (step 146000) with five
rows from `runs/stop_mech/seed0_rows.pt` (step 700) appended at ids 32768..32772. The
tokenizer is `tokenizer32k_special.json`, vocab 32773.

## Verdict

**CANNOT SHIP.** The rows do not produce a terminator. They produce a strong `D` prior
that turns into `DONE` only when the context already contains a `DONE`; on chat prompts
they turn into `Domain's`, `Discuss`, and byte loops.

Two separate lines:

- **rank PASS with provenance**: the row does learn id 32770 as the most likely next
  token at held-out sequence ends (top-1 128/138, mean rank 0.0725), and the hash chain
  below pins the weights and the evaluation corpus.
- **stop quality RED**: the 26/30 stop rate is `DONE<|end|>` emitted before any answer
  exists, on prompts that are not agent tasks. On 20 chat prompts the same checkpoint
  emits `DONE` 0/20, loops 12/20 into the budget, and opens 15/20 with a `D` word.

## The measurement: 20 chat prompts, greedy, 96 tokens, CPU

`tools/chat_eval.py` semantics, no judge, samples kept verbatim. The run used the demo
path with no agent `SYSTEM` text.

Lengths:

```
96, 4, 96, 96, 16, 96, 26, 13, 11, 96, 96, 10, 96, 96, 96, 96, 15, 3, 96, 96
```

`model_stops 8`, `budget_ends 12`, `harness_ends 0`, median 96. `DONE` occurs 0 times in
20 replies. The eight model stops are 3 to 26 tokens of junk: `edit.`, `ISING`,
`Discuss us on the climate of Europe.`, `Discuss the problem statement...`.

Sorted, the median is 96 because 12 replies are loops that hit the budget. The mean was
62.5 in the raw run (62.1 after re-encoding the text); it is the false number this note
exists to retire.

## The four-cell diagnostic

`tools/stop_rows_diag.py` builds the base once, swaps ids 32768..32772 for the trained
rows or zeros, and prints the top 10 at the open assistant marker, with and without the
agent `SYSTEM` text. Prompt is the first chat prompt. id **3315** is absent from every
cell; `DONE` is `[38, 3315, 39]`.

| rows | SYSTEM | top-10 text |
|---|---|---|
| trained | with | `D` `" I"` `ed` `G` `>` `" it"` `H` `(` `" ("` `IS` |
| trained | without | `D` `C` `" ("` `(` `H` `2` `" of"` `3` `frac` `S` |
| zeros | with | `Given` `" Given"` `To` `Let` `A` `If` `C` `The` `H` `Per` |
| zeros | without | `" in"` `" to"` `" ("` `" -"` `" a"` `" like"` `" get"` `,` `" if"` `" or"` |

Greedy continuations from the same cells:

```
trained/system:    D \x1c  от  на  advis om  module } <|end|> < | ident
trained/no-system: D om ain 's  theorem  satisf ies  the  inequality  $
zeros/system:      Given the function $ f (x )$ is defined as $ |
zeros/no-system:   in the region $ A $ and $ B $ are relatively
```

Two facts that kill the original story:

- With the `SYSTEM` text and **zero rows**, there is no `D` anywhere in the top 10. The
  system text does not instruct `DONE`.
- With **trained rows and no system text**, id 38 is still first. The row carries the
  `D` bias by itself, and the context chooses the word.

## Three verbatim replies

```
#1  96 tokens, budget
Domain's theorem satisfies the inequality $|a+b| < |1+ab|$.
Therefore, $|a+b| < |1+ab|$.
Therefore, $|a+b| < |1+ab|$.
Therefore, $|a+b| < |1+ab|$.
Therefore, $|a+b| < |1+ab|$.
Therefore, $|a+b| <
```

```
#2  4 tokens, model stop
edit.
```

```
#3  96 tokens, budget (U+001D shown as \x1d)
Discuss us for the мет\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d б\x1d
```

15 of 20 replies open with a `D` word (`Domain's`, `Discuss`, ...). That is the same
id-38 prior the four-cell table shows.

## Gate over the same replies

```json
{
 "prompts": 20,
 "stop_rate": 0.4,
 "short_rate": 0.3,
 "duplicate_completion_rate": 0.0,
 "repetition_rate_16": 0.704,
 "any_repeat_rate": 0.9231,
 "mean_tokens": 62.1
}
```

`short_rate 0.3` is honest. `any_repeat_rate 0.9231` is 12 of the 13 judged replies.
`mean_tokens 62.1` is not: 12 replies are budget-hits and their length is the harness
limit, not an answer length. The median is 96. The gate now reports the median and the
four rates, and `tools/chat_eval.py` says so in its docstring.

## The correction

My earlier attribution was wrong twice. The `DONE` did not come from the `SYSTEM` text:
zero rows with `SYSTEM` produce coherent math prose and no `D`. It did not come from the
corpus footer either: the row's id 38 is first with no `SYSTEM` and no footer. The row
installs a `D` prior, and the context completes it. With the agent `SYSTEM` text, which
says "reply with exactly DONE", the completion is `DONE`. With chat prompts it is
`Domain's` and `Discuss`. The earlier `DONE` sightings all had `DONE` in the context.

## The context test: does `DONE` appear when the context already has a `DONE` turn?

Yes. One CPU run of 10 chat prompts, each prefixed with a completed tool episode
(`SYSTEM`, user task, assistant tool call, tool result, assistant `DONE`), then the chat
prompt and the open assistant marker. Result: **10/10 replies are exactly `DONE`,
4 tokens, `stopped_by model`**, ids `[38, 3315, 39, 32770]`.

The 30-prompt run saved at `/tmp/opencode/verify/stop_content.json` reproduces 26/30 with
the same 4-token `DONE<|end|>` and 4 budget loops. So the missing fact is closed: the
token does appear when the context contains a `DONE` turn. It appears **before any answer
exists**, so it is not a boundary detector. It is a context completion of the `D` prior.

## Provenance for the rank number

| input | step | sha256 |
|---|---|---:|
| `runs/stop_mech/seed0_best.pt` | 700 | `7b218c9ab78df59dbb7273e284ba45a57778dc0029f7ab2f7cbcd04dc594a47f` |
| `runs/train138m/ckpt.pt` | 146000 | `5bd40c3b2fcb6a34c90ad4db4c0c8aa4f1f5e2563f0ed663c007f54e03fb6424` |
| `data-merged/heldout.bin` | - | `661f82b5d040a8f4ef913a623a51f931f62ee7814e45e134a7d7621930d99a78` |
| `tokenizer32k_special.json` | - | `d0bbee57289c8d5e7b30e50ddae7cb945f6ac30b4e40debbdd56984e126583fe` |

CPU fp32 recompute, deterministic across processes:

- top-1 **0.9275362 (128/138)**, mean rank **0.0724638**
- head logit median **14.1193**, row norm **6.158039**
- base max logit median / p90 / max **9.0566 / 13.4696 / 13.8357**
- CPU and GPU differ by 0.012 nats only

On-disk anchors checked today: `runs/stop_mech/arith_seed0.json` holds
`rank_mean 0.07246376574039459`, `top1_frac 0.9275362491607666`,
`head_logit_median 14.119248390197754`, `a_norm 6.158039093017578`,
`base_max_median 9.044524192810059`, `base_max_p90 13.47078800201416`,
`base_max_max 13.837547302246094`, and `losers: [{"id": 93, "count": 10}]`.
`runs/stop_mech/seed0.jsonl` at step 700 carries the same values. The 0.012 nats is the
CPU/GPU gap, so the journal and the recompute agree.

## The earlier 7.883 / 0.761 measurement is invalid

The review that reported mean rank 7.883 and top-1 0.761 paired `probe_states.pt` with
post-training rows. `probe_states.pt` was captured on the frozen base with random
untrained rows: its `held_end_base` median is 6.6461, bit-identical to
`seed0.jsonl` step 0 `base_max_median 6.64608097076416`.

Ids 32768..32772 appear **inside** the context windows the states were taken from, so the
hidden state depends on those rows. Pairing stale states with trained rows scores a model
that never existed. It is a stale-state artifact, not a competing number.

## The mechanism, exactly

- All 10 misses are id **93 = `{`**. Margins are -0.214 to -2.659, worst -2.659, and 6 of
  10 are under 1 nat. At those ends the base prefers a literal brace.
- The 26/30 stop rate reproduces exactly. Every one of the 26 is
  `[38, 3315, 39, 32770]` = `DONE<|end|>`, emitted as the first four tokens after
  `<|assistant|>`, before any answer exists. The 4 non-stops are 96 tokens of garbage
  repetition.
- The row amplifies whatever the context primes. It is not a boundary detector.

## Provenance gaps

- **Prompt provenance, corrected.** The briefing said the 30 prompts are in no tracked
  corpus (0/30). Rechecked: they are byte-identical to the first 30 user turns of the
  tracked `data-merged/chat_heldout.jsonl` (30/30; `tasks.jsonl` does not contain them,
  0/30). The earlier 0/30 most likely read a `prompt` key that the held-out rows do not
  have. To pin the exact subset and order, the used file is now
  `research/stop-rows-chat30.jsonl`, sha256
  `81cf5b1a24de891404575dc3f4040870bab231776f7efb74b09b4615e7ddd5f2`.
- **Seed 1 is untrusted, quote no number.** `seed1_best.pt` is step **400** (rank 0.3986,
  top-1 0.6087). `seed1.jsonl` has a NUL byte at the start of the step-500 line (23 lines,
  22 parse) and no checkpoint contains the step-700 weights that showed top-1 0.78.
  The "out-of-order elapsed from multiple writers" claim did not reproduce: `elapsed` is
  monotonic in both `seed1.jsonl` and `seed1.log`. Recorded defect: the NUL line and the
  missing step-700 weights.

## Kept as the record

- `tools/splice_stop_rows.py`: the splice (rows plus the two config fields).
- `tools/stop_rows_diag.py`: the four-cell top-10 diagnostic.
- `research/stop-rows-chat30.jsonl`: the exact prompt file.
- `tools/chat_eval.py`: gate docstring and `median_tokens`.

Do not use `runs/chat_stop/ckpt.pt` as a chat checkpoint.
