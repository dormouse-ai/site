#!/usr/bin/env bash
# Render and verify the light deck (deck/light/): six slides, one PDF, one audit.
#
#   ./render_slide6.sh
#
# Writes deck/light/rendered/q1.png .. q6.png at 1920x1080 and rendered/deck.pdf,
# runs the DOM audit at 1920x1080, 1440x900, 1280x720 and 390x844, and exits
# non-zero on: >12 words on a slide, a glyph under 24px, clipped text, scroll
# overflow, more than one accent, a missing capture, or a PDF that is not six
# 1440x810 pt pages. The capture is a still (rendered/contv2.png), so this script
# no longer patches slide content.
set -euo pipefail

DECK=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SITE=$(cd "$DECK/../.." && pwd)
TMP=$(mktemp -d)
SERVER_PID=""
cleanup(){ [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true; rm -rf "$TMP"; }
trap cleanup EXIT

[[ -f "$DECK/rendered/contv2.png" ]] || { echo "missing capture: rendered/contv2.png" >&2; exit 2; }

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
URL="http://127.0.0.1:$PORT/deck/light/"
AUDIT_URL="${URL%/index.html}/audit.html"

for n in $(seq 1 18); do
  "${CHROME[@]}" --window-size=1920,1080 --virtual-time-budget=2500 \
    --screenshot="$DECK/rendered/q$n.png" "$URL?slide=$n" >"$TMP/q$n.log" 2>&1
done
"${CHROME[@]}" --no-pdf-header-footer --print-to-pdf="$DECK/rendered/deck.pdf" \
  "$URL" >"$TMP/pdf.log" 2>&1

for vp in 1920x1080 1440x900 1280x720 390x844; do
  w=${vp%x*}; h=${vp#*x}
  "${CHROME[@]}" --window-size="$w,$h" --virtual-time-budget=2500 \
    --dump-dom "$AUDIT_URL?w=$w&h=$h" >"$TMP/audit-$vp.html" 2>"$TMP/audit-$vp.log"
done

PAGES=$(pdfinfo "$DECK/rendered/deck.pdf" | awk '/^Pages:/{print $2}')
PAGE_SIZE=$(pdfinfo "$DECK/rendered/deck.pdf" | sed -n 's/^Page size:[[:space:]]*//p' | head -1)

python3 - "$TMP" "$PAGES" "$PAGE_SIZE" <<'PY'
import html, json, re, sys
from pathlib import Path

tmp, pages, page_size = Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3].strip()
viewports = ["1920x1080", "1440x900", "1280x720", "390x844"]
fails = []

print(f"{'viewport':<11} {'slide':>5} {'words':>5} {'font':>5} {'accent':>6} "
      f"{'clipped':>7} {'over':>4} {'image':>5}")
for vp in viewports:
    doc = (tmp / f"audit-{vp}.html").read_text()
    m = re.search(r'<pre id="audit-out">(.*?)</pre>', doc, re.S)
    if not m:
        fails.append(f"{vp}: no #audit-out (audit did not render)")
        continue
    rep = json.loads(html.unescape(m.group(1)))
    want = [int(v) for v in vp.split("x")]
    if rep["viewport"] != want:
        fails.append(f"{vp}: Chromium reports viewport {rep['viewport']}")
    for s in rep["slides"]:
        img = "-"
        if s["img"] is not None:
            img = "yes" if (s["img"]["complete"] and s["img"]["w"]) else "no"
        print(f"{vp:<11} {s['n']:>5} {s['words']:>5} {(s['minFont'] or 0):>5} "
              f"{s['accents']:>6} {len(s['clipped']):>7} {len(s['over']):>4} {img:>5}")
        if s["words"] > 12:
            fails.append(f"{vp} slide {s['n']}: {s['words']} words on the face")
        if (s["minFont"] or 0) < 24:
            fails.append(f"{vp} slide {s['n']}: min font {s['minFont']}px < 24px")
        if s["accents"] > 1:
            fails.append(f"{vp} slide {s['n']}: {s['accents']} accents")
        if s["clipped"]:
            fails.append(f"{vp} slide {s['n']}: clipped {s['clipped'][:2]}")
        if s["over"]:
            fails.append(f"{vp} slide {s['n']}: overflow {s['over'][:2]}")
        if s["n"] == max(x["n"] for x in rep["slides"]) and img != "yes":
            fails.append(f"{vp} slide {s['n']}: capture did not load ({s['img']})")

# word counts once, at the design viewport
doc = (tmp / "audit-1920x1080.html").read_text()
rep = json.loads(html.unescape(re.search(r'<pre id="audit-out">(.*?)</pre>', doc, re.S).group(1)))
print("words per slide:", " · ".join(f"{s['n']}={s['words']}" for s in rep["slides"]))

expected = len(rep["slides"])
if pages != expected:
    fails.append(f"PDF has {pages} pages, expected {expected}")
if page_size != "1440 x 810 pts":
    fails.append(f"PDF page size {page_size!r}, expected '1440 x 810 pts'")
print(f"PDF: {pages} pages, {page_size}")

if fails:
    print("\nFAIL")
    for f in fails:
        print("  -", f)
    sys.exit(1)
print(f"PASS: {len(rep['slides'])} slides, {pages} PDF pages, no clipping, no overflow, min glyph 24px")
PY
