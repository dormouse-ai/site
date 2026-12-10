#!/usr/bin/env node
// The status of every number the front page renders.
//
//   node scripts/metrics.mjs --write   regenerate data/metrics.json
//   node scripts/metrics.mjs --check   fail if the JSON is stale or a pending
//                                      entry is rendered as measured
//
// index.html fetches data/metrics.json and paints the badges; this file is the
// only place a status is declared.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "data/metrics.json");
const INDEX = join(root, "index.html");

const ENTRIES = [
  {
    id: "compute",
    label: "training compute",
    value: "2.18e18 flops, 4,593,873x less than 1e25",
    status: "measured",
    source: "train/research/THE-CLAIM.md",
  },
  {
    id: "state-4m",
    label: "state at 4M context",
    value: "2 MB KDA state vs 3.6 GB dense KV",
    status: "measured",
    source: "train/research/WHAT-LIVES.md",
  },
  {
    id: "fact-cost",
    label: "cost to write one fact",
    value: "0 flops, 3.80 bytes/fact, 99.93% at 1e4 heldout, 9,996 live rows of 100,000",
    status: "measured",
    source: "train/research/FACTS-IN-WEIGHTS.md:15-19",
  },
  {
    id: "file-density",
    label: "file density",
    value: "0.305 bytes/param on the 94.7M-parameter demo, 29.77 MB",
    status: "measured",
    source: "train/research/DEMO-FAILED.md:9-11",
  },
  {
    id: "parameters",
    label: "parameters in the 32,768-vocab base",
    value: 191351292,
    status: "measured",
    source:
      "train/runs/train138m/ckpt.pt @146000: sum(p.numel()) over DormouseModel(load_config('configs/train138m.toml'))",
  },
  {
    id: "export-mb",
    label: "2-bit export size",
    value: 48,
    status: "measured",
    source:
      "191,351,292 x 2 bits / 8 = 47.8 MB raw, ~49 MB with scales; checkpoint train-frozen/runs/cont_v2/ckpt.pt is 767,751,223 B (bf16 weights + int8 Adam)",
  },
  {
    id: "cont-v2",
    label: "continuation pretraining",
    value: "191M params, vocab 32,773, continuation pretraining toward 700M tokens",
    status: "measured",
    source: "train-frozen/runs/cont_v2/run.jsonl",
  },
  {
    id: "heldout-bpb",
    label: "held-out BPB at 1.27B tokens",
    value: "0.886",
    status: "measured",
    source: "train-frozen/runs/cont_v2/run.jsonl:7999",
  },
  {
    id: "agent-tb41",
    label: "Terminal-Bench 4.1",
    value: "target >=10",
    status: "pending",
    source: null,
  },
  {
    id: "agent-mmlu",
    label: "MMLU",
    value: "35-42 expected",
    status: "pending",
    source: null,
  },
];

const doc = {
  schema: 1,
  generated_by: "scripts/metrics.mjs --write",
  entries: ENTRIES,
};
const json = `${JSON.stringify(doc, null, 2)}\n`;
const mode = process.argv[2] ?? "--check";

if (mode === "--write") {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, json);
  console.log(`wrote data/metrics.json (${ENTRIES.length} entries)`);
  process.exit(0);
}

if (mode !== "--check") {
  console.error(`unknown mode ${mode}; use --write or --check`);
  process.exit(2);
}

const problems = [];
if (readFileSync(OUT, "utf8") !== json) {
  problems.push("data/metrics.json is stale; run node scripts/metrics.mjs --write");
}

const html = readFileSync(INDEX, "utf8");
const rendered = new Map();
for (const m of html.matchAll(/data-metric="([^"]+)"[^>]*data-status="([^"]+)"/g)) {
  const [, id, status] = m;
  if (!rendered.has(id)) rendered.set(id, []);
  rendered.get(id).push(status);
}

for (const e of ENTRIES) {
  const seen = rendered.get(e.id) ?? [];
  if (seen.length === 0) {
    problems.push(`index.html renders no metric named ${e.id}`);
    continue;
  }
  for (const status of seen) {
    if (status !== e.status) {
      problems.push(`${e.id}: rendered as "${status}" but data/metrics.json says "${e.status}"`);
    }
    if (e.status === "pending" && status === "measured") {
      problems.push(`${e.id}: pending entry rendered as measured`);
    }
  }
}

for (const id of rendered.keys()) {
  if (!ENTRIES.some((e) => e.id === id)) {
    problems.push(`index.html renders unknown metric ${id}`);
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`ok: ${ENTRIES.length} entries, no pending entry rendered as measured`);
