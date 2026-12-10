#!/usr/bin/env bash
# Render slide 6 from a real demo capture.
#
#   ./render_slide6.sh <capture-dir> <step-label>
#
# Example: ./render_slide6.sh /home/sehaxe/demo-rehearsal/after-final 32000
#
# <capture-dir> is a dormouse-demo-capture directory: summary.json, models.json,
# and one <task>/{screen.txt,state.json,exit} per episode. <step-label> is the
# pretrain step the served checkpoint reported (digits are grouped: 32000 ->
# "32 000"). The screen characters are never edited; only cropped and coloured
# with the demo TUI's own palette from wt/demo-fix/demo-tui/src/tui.ts.
#
# One file on purpose: at 02:00 this is the only command that needs to run.
set -euo pipefail

CAP=${1:-}
STEP=${2:-}
if [[ -z "$CAP" || -z "$STEP" ]]; then
  echo "usage: $0 <capture-dir> <step-label>" >&2
  exit 2
fi
CAP=$(cd "$CAP" && pwd)
DECK=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SITE=$(dirname "$DECK")
TMP=$(mktemp -d /tmp/opencode/render-slide6.XXXXXX)
PORT=""
SERVER_PID=""
cleanup() {
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
  rm -rf "$TMP"
}
trap cleanup EXIT

# ---------------------------------------------------------------- image + html
python3 - "$CAP" "$STEP" "$DECK" <<'PY'
import base64, json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

cap, step_label, deck = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])

FG = (203, 213, 225); MUTED = (100, 116, 139); BG = (7, 11, 18); PANEL = (11, 18, 32)
BORDER = (30, 41, 59); GREEN = (34, 197, 94); RED = (239, 68, 68)
AMBER = (245, 158, 11); CYAN = (34, 211, 238)
FS, LH, ROWS = 36, 39, 18          # 80 cols x 21.67 px = 1734 px, 18 rows = 702 px

# ---- choose the episode: a real call whose command and output fit the crop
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
    fits = output + 2 <= ROWS          # room for at least two output lines
    candidates.append({"task": task, "calls": len(calls), "header": header,
                       "output": output, "fits": fits, "saved": saved, "lines": lines})
if not candidates:
    sys.exit("no episode has a visible tool call; refusing to invent one")
candidates.sort(key=lambda c: (not c["fits"], c["header"] > ROWS - 1, c["calls"]))
chosen = candidates[0]
if not chosen["fits"] or chosen["header"] >= ROWS:
    sys.exit(f"none of the episodes fits an actionable call in {ROWS} rows: "
             + ", ".join(f"{c['task']} header={c['header']} output={c['output']}" for c in candidates))

task = chosen["task"]
saved = chosen["saved"]
state = saved["state"]
lines = [line.ljust(80) for line in chosen["lines"]]
assert len(lines) >= ROWS, f"{task}/screen.txt has only {len(lines)} rows"

# ---- caption numbers, all read from the capture
model = saved.get("model") or {}
params = int(model.get("parameters") or 0)
if not params:
    entries = (json.loads((cap / "summary.json").read_text()).get("tasks") or [])
    params = int(next((r.get("active_params", 0) for r in entries if r.get("id") == task), 0) or 0)
if not params:
    models = json.loads((cap / "models.json").read_text())
    params = int((models.get("data") or [{}])[0].get("parameters") or 0)
call_count = len(state.get("toolCalls", []))
exit_path = cap / task / "exit"
run_exit = exit_path.read_text().strip() if exit_path.is_file() else str(state.get("exitCode", "?"))
checker_exit = state.get("checkerExit")
verdict = "PASS" if (state.get("verdict") == "pass" and checker_exit == 0) else "FAIL"
step = f"{int(step_label):,}".replace(",", " ") if step_label.isdigit() else step_label
caption = (f"cont_v2 · step {step} · {round(params / 1e6)}M parameters · "
           f"{call_count} call{'s' if call_count != 1 else ''} · exit {run_exit} · checker {verdict}")
bad_exit = "" if verdict == "PASS" and run_exit == "0" else ' class="bad"'
bad_check = "" if verdict == "PASS" else ' class="bad"'
numbers_html = (f'<p class="numbers">cont_v2 · step {step} · {round(params / 1e6)}M parameters · '
                f'{call_count} call{"s" if call_count != 1 else ""} · '
                f'<span{bad_exit}>exit {run_exit}</span> · '
                f'<span{bad_check}>checker {verdict}</span></p>')

# ---- raster the captured characters with the TUI palette
REG = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSansMono.ttf", FS)
BOLD = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSansMono-Bold.ttf", FS)
CW = REG.getlength("M")
cols = len(lines[0])
W, H = int(round(CW * cols)), LH * len(lines)
img = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(img)
draw.rectangle([0, 0, W, LH * 7], fill=PANEL)
left_w = int(CW * 29)
draw.rectangle([0, LH * 7, left_w, LH * 26], fill=PANEL)

def paint(y, x0, x1, color, bold=False):
    for x in range(max(0, x0), min(len(lines[y]), x1)):
        if lines[y][x] == " ":
            continue
        draw.text((x * CW, y * LH), lines[y][x], font=BOLD if bold else REG, fill=color)

def span(y, pattern, color, bold=False, occurrence=1):
    for m in re.finditer(pattern, lines[y]):
        occurrence -= 1
        if occurrence == 0:
            paint(y, m.start(), m.end(), color, bold)
            return

for y, line in enumerate(lines):
    for x, ch in enumerate(line):
        if ch == " ":
            continue
        color = BORDER if ch in "┌┐└┘─│├┤┬┴┼" else CYAN if ch in "█▄▀" else FG
        draw.text((x * CW, y * LH), ch, font=REG, fill=color)

def rule(y, x, ch):
    x0, y0, x1, y1 = REG.getbbox(ch)
    if ch in "│├┤┼":
        draw.rectangle([x * CW + x0, y * LH, x * CW + x1, (y + 1) * LH], fill=BORDER)
    if ch in "─┬┴┼":
        draw.rectangle([x * CW, y * LH + y0, (x + 1) * CW, y * LH + y1], fill=BORDER)

for y, line in enumerate(lines):
    for x, ch in enumerate(line):
        if ch in "│├┤┼─┬┴┼":
            rule(y, x, ch)
for y, line in enumerate(lines):
    for x, ch in enumerate(line):
        if ch in "█▄▀":
            top = y * LH + (0 if ch in "█▀" else LH // 2)
            draw.rectangle([x * CW, top, (x + 1) * CW, (y + 1) * LH], fill=CYAN)

if len(lines) > 4:
    span(1, r"DORMOUSE", CYAN, True)
    span(1, r"demo TUI", MUTED)
    span(1, r"(?<=demo TUI  )\w+", FG, True)
    span(1, r"\b(DONE|ERROR)\b", RED)
    span(1, r"\bGENERATING\b", AMBER)
    span(2, r"\bmodel\b", MUTED)
    span(2, r"\bdormouse-\w+\b", CYAN)
    span(3, r"tok/s", GREEN)
    span(3, r"\b\d+\.\d\b", GREEN, True)
    span(3, r"\(avg [\d.]+\)", MUTED)
    span(3, r"\b\d+(?:\.\d+)? (?:MiB|GiB)\b", CYAN, True)
    span(3, r"\b\d+(?:\.\d+)?[KMG]\b", CYAN, True)
    span(4, r"stop n/a", MUTED)
    span(4, r"stopped_by \w+", MUTED)

for y, line in enumerate(lines):
    span(y, r"\bprompt\b", MUTED)
    span(y, r"\btool calls\b", MUTED)
    if "TASK " in line:
        span(y, r"TASK", CYAN, True)
        span(y, r"TASK (\S+)", CYAN, True)
    if "MODEL REPLY" in line:
        span(y, r"MODEL REPLY", CYAN, True)
    if re.search(r"#\d+ \w+", line):
        span(y, r"#\d+ \w+", CYAN, True)
        span(y, r"exit \d+", GREEN if "exit 0" in line else RED)
        span(y, r"checker FAIL", RED)
        span(y, r"checker PASS", GREEN)
        span(y, r"\b\d+\.\d+s\b", MUTED)
    if line[29:].lstrip().startswith("command"):
        span(y, r"\bcommand\b", MUTED)
    if line[29:].lstrip().startswith("output"):
        span(y, r"\boutput\b", MUTED)

note_row = next((i for i, line in enumerate(lines) if line[2:].startswith("note")), None)
if note_row is not None and note_row < ROWS:
    span(note_row, r"\bnote\b", AMBER)
    for y in range(note_row + 1, min(note_row + 4, ROWS)):
        paint(y, 2, 29, AMBER)

shot = img.crop((0, 0, W, LH * ROWS))
(png := deck / "rendered/slide6-shot.png").parent.mkdir(exist_ok=True)
shot.save(png, optimize=True)

# ---- rewrite slide 6: tag, image data URI, numbers, line
index = deck / "index.html"
html = index.read_text()
replacements = [
    (r'(<span class="tag">still · wt/demo-fix/demo-tui · )[^<]+(</span>)',
     rf"\g<1>{task}\g<2>", "tag"),
    (r'<img class="shot" src="data:image/png;base64,[^"]+" alt="[^"]*">',
     f'<img class="shot" src="data:image/png;base64,{base64.b64encode(png.read_bytes()).decode()}" '
     f'alt="Dormouse TUI: task {task}, shell call {state["toolCalls"][-1].get("command", "?")}, '
     f'exit {state["toolCalls"][-1].get("exitCode", "?")}, checker {verdict}, red verdict">',
     "image"),
    (r'<p class="numbers">.*?</p>', numbers_html, "numbers"),
    (r'<p class="line">.*?</p>',
     '<p class="line">A task, the model\'s calls, exit codes, checker verdicts — in real colour. It read; it never wrote.</p>',
     "line"),
]
for pattern, replacement, name in replacements:
    html, n = re.subn(pattern, replacement, html, count=1, flags=re.S)
    if n != 1:
        sys.exit(f"slide 6 {name} not found exactly once in index.html")
index.write_text(html)

print(f"chosen: {task}  (header row {chosen['header']}, output row {chosen['output']}, "
      f"fits={chosen['fits']}, {call_count} call{'s' if call_count != 1 else ''})")
print(f"crop:   rendered/slide6-shot.png  {shot.width}x{shot.height}  "
      f"{ROWS} rows  {FS}px/line {LH}px  ({cols} cols)")
print(f"CAPTION: {caption}")
PY

# ---------------------------------------------------------------- render + checks
PORT=$(python3 - <<'PY'
import socket
s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()
PY
)
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$SITE" >"$TMP/http.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 50); do
  python3 - "$PORT" <<'PY' && break
import socket, sys
s = socket.socket(); sys.exit(0 if s.connect_ex(("127.0.0.1", int(sys.argv[1]))) == 0 else 1)
PY
  sleep 0.1
done

CHROME=(chromium --headless=new --disable-gpu --no-sandbox --hide-scrollbars)
"${CHROME[@]}" --window-size=1920,1080 --virtual-time-budget=2000 \
  --screenshot="$DECK/rendered/q6.png" "http://127.0.0.1:$PORT/deck/?slide=6" >"$TMP/shot.log" 2>&1
"${CHROME[@]}" --no-pdf-header-footer --print-to-pdf="$DECK/rendered/deck.pdf" \
  "http://127.0.0.1:$PORT/deck/" >"$TMP/pdf.log" 2>&1
"${CHROME[@]}" --window-size=1440,987 --virtual-time-budget=4000 \
  --dump-dom "http://127.0.0.1:$PORT/deck/?audit=1" >"$TMP/audit.html" 2>"$TMP/audit.log"

PAGES=$(pdfinfo "$DECK/rendered/deck.pdf" | awk '/^Pages:/{print $2}')
python3 - "$TMP/audit.html" "$DECK/rendered/q6.png" "$DECK/rendered/slide6-shot.png" "$PAGES" 36 0.75 <<'PY'
import html as htmllib, json, re, sys
from pathlib import Path
from PIL import Image

audit_html, q6, shot, pages, img_font, scale = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], float(sys.argv[5]), float(sys.argv[6])
m = re.search(r'<pre id="audit-out">(.*?)</pre>', audit_html.read_text(), re.S)
if not m:
    sys.exit("audit did not render (no #audit-out)")
report = json.loads(htmllib.unescape(m.group(1)))
slide = report["slides"][5]
vp = report["viewport"]
print(f"pages:  {pages[:1] or '?'}" + (f"  (expected 6)" if pages != "6" else ""))
print(f"q6:     {Image.open(q6).size}  shot: {Image.open(shot).size}")
print(f"audit @ {vp[0]}x{vp[1]} (scale {report['scale']}):  "
      f"minBody {slide['minBody']}  minAll {slide['minAll']}  imgTextPx {slide['imgTextPx']}  "
      f"clipped {len(slide['clipped'])}  over {len(slide['over'])}  "
      f"cellOverflow {len(slide['cellOverflow'])}")
print(f"image text: {img_font:.0f}px at slide scale, {img_font * scale:.1f}px device at 1440x900")
bad = slide["clipped"] or slide["over"] or slide["cellOverflow"]
if bad:
    print(json.dumps({k: slide[k] for k in ("clipped", "over", "cellOverflow")}, indent=2))
    sys.exit(1)
if vp != [1440, 900]:
    sys.exit(f"audit viewport {vp} is not 1440x900")
if pages != "6":
    sys.exit(f"PDF has {pages} pages, expected 6")
PY

echo "files: rendered/q6.png rendered/deck.pdf rendered/slide6-shot.png"
