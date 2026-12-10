#!/usr/bin/env bash
# Light-deck variant of deck/render_slide6.sh.
#
#   ./render_slide6.sh <capture-dir> <step-label>
#
# <capture-dir> is a dormouse-demo-capture directory: summary.json, models.json,
# and one <task>/{screen.txt,state.json,exit} per episode. <step-label> is the
# pretrain step the served checkpoint reported (32000 -> "32 000").
#
# The light deck keeps the capture as text in #capture-slot, not as <img class="shot">.
# This script writes the same episode data the dark-deck script reads: the first
# 16 rows of screen.txt, the call count, exit code, checker verdict and step.
# The Russian line #capture-line is never rewritten.
set -euo pipefail

CAP=${1:-}
STEP=${2:-}
if [[ -z "$CAP" || -z "$STEP" ]]; then
  echo "usage: $0 <capture-dir> <step-label>" >&2
  exit 2
fi
CAP=$(cd "$CAP" && pwd)
DECK=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

python3 - "$CAP" "$STEP" "$DECK" <<'PY'
import html, json, re, sys
from pathlib import Path

cap, step_label, deck = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
ROWS = 16
COLS = 80

summary = json.loads((cap / "summary.json").read_text())
candidates = []
for row in summary.get("tasks", []):
    task = row.get("id", "")
    screen = cap / task / "screen.txt"
    state_path = cap / task / "state.json"
    if not screen.is_file() or not state_path.is_file():
        continue
    saved = json.loads(state_path.read_text())
    calls = saved.get("state", {}).get("toolCalls", [])
    if not calls:
        continue
    lines = screen.read_text().splitlines()
    headers = [i for i, line in enumerate(lines)
               if re.search(r"#\d+ \w+\s+exit \d+\s+checker (PASS|FAIL)", line)]
    if not headers:
        continue
    header = headers[-1]
    output = next((i for i in range(header, min(len(lines), header + 22))
                   if re.match(r"^\s*│?\s*output\s*│", lines[i]) or " output " in lines[i]),
                  None)
    if output is None:
        continue
    fits = output + 2 <= ROWS
    candidates.append({"task": task, "header": header, "output": output,
                       "fits": fits, "calls": calls, "saved": saved, "lines": lines})
if not candidates:
    sys.exit("no episode has a visible tool call; refusing to invent one")
candidates.sort(key=lambda c: (not c["fits"], c["header"] > ROWS - 1, len(c["calls"])))
chosen = candidates[0]
if not chosen["fits"] or chosen["header"] >= ROWS:
    sys.exit(f"none of the episodes fits an actionable call in {ROWS} rows: "
             + ", ".join(f"{c['task']} header={c['header']} output={c['output']}" for c in candidates))

task = chosen["task"]
state = chosen["saved"]["state"]
lines = [line.ljust(COLS) for line in chosen["lines"][:ROWS]]
assert len(lines) == ROWS, f"{task}/screen.txt has only {len(lines)} rows"
crop = "\n".join(html.escape(line, quote=False) for line in lines)

model = chosen["saved"].get("model") or {}
params = int(model.get("parameters") or 0)
if not params:
    entries = summary.get("tasks") or []
    params = int(next((r.get("active_params", 0) for r in entries if r.get("id") == task), 0) or 0)
if not params:
    models = json.loads((cap / "models.json").read_text())
    params = int((models.get("data") or [{}])[0].get("parameters") or 0)
call_count = len(state.get("toolCalls", []))
exit_path = cap / task / "exit"
# the caption's "exit" is the tool call's exit code (json-007: cat config.json -> 0),
# not the agent process exit from the episode's exit file (json-007: 1).
call_exit = state["toolCalls"][-1].get("exitCode") if state.get("toolCalls") else None
run_exit = str(call_exit) if call_exit is not None else (
    exit_path.read_text().strip() if exit_path.is_file() else str(state.get("exitCode", "?")))
checker_exit = state.get("checkerExit")
verdict = "PASS" if (state.get("verdict") == "pass" and checker_exit == 0) else "FAIL"
step = f"{int(step_label):,}".replace(",", " ") if step_label.isdigit() else step_label
calls_ru = "один вызов" if call_count == 1 else f"{call_count} вызова" if call_count in (2, 3, 4) else f"{call_count} вызовов"
caption = (f"cont_v2 · шаг {step} · {calls_ru} · exit {run_exit} · чекер {verdict}")

side = (f'<div class="capture-side">\n'
        f'        <b>cont_v2 · шаг {step}</b>\n'
        f'        <b>{calls_ru} · exit {run_exit}</b>\n'
        f'        <b class="verdict">чекер {verdict}</b>\n'
        f'        <span>база 0/3 · SFT 0/3</span>\n'
        f'      </div>')

index = deck / "index.html"
doc = index.read_text()
pre = (f'<pre class="capture" id="capture-slot" data-task="{html.escape(task)}" '
       f'data-step="{html.escape(step_label)}" data-exit="{html.escape(run_exit)}" '
       f'data-checker="{verdict}">\n{crop}</pre>')
doc, n_pre = re.subn(r'<pre class="capture" id="capture-slot"[^>]*>.*?</pre>', pre, doc, count=1, flags=re.S)
if n_pre != 1:
    sys.exit("capture slot not found exactly once in index.html")
doc, n_side = re.subn(r'<div class="capture-side">.*?</div>', side, doc, count=1, flags=re.S)
if n_side != 1:
    sys.exit("capture side not found exactly once in index.html")
if 'Он не решил. Чекер поймал.' not in doc:
    sys.exit("capture line is missing; refusing to rewrite the copy")
index.write_text(doc)

print(f"chosen: {task}  (header row {chosen['header']}, output row {chosen['output']}, "
      f"{call_count} call{'s' if call_count != 1 else ''}, {round(params / 1e6)}M parameters)")
print(f"slot:   #capture-slot  {ROWS} rows x {COLS} cols")
print(f"CAPTION: {caption}")
PY
