#!/usr/bin/env python3
"""Review clip takes by contact sheet.

  review.py next [n]            montage of the next n unreviewed sheets -> /tmp/review.jpg
  review.py mark id good|retake|cut [note]   (several: id=verdict ... )
Verdicts live in reviews.json beside status.json (the runner owns status.json).
"""
import json, os, sys
from PIL import Image, ImageDraw
OUT = os.environ.get("CLIP_OUT", "/mnt/project-files/clip-library")
SP, RP = f"{OUT}/status.json", f"{OUT}/reviews.json"
status = json.load(open(SP)) if os.path.exists(SP) else {}
rev = json.load(open(RP)) if os.path.exists(RP) else {}
cmd = sys.argv[1]
if cmd == "next":
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 6
    ids = [k for k, v in status.items() if v.get("status") == "ok" and (k not in rev or rev[k].get("take") != v.get("take"))][:n]
    tiles = []
    for k in ids:
        im = Image.open(f"{OUT}/sheets/{k}.jpg").convert("RGB")
        im = im.resize((960, int(im.height * 960 / im.width)))
        d = ImageDraw.Draw(im); d.rectangle([0, 0, 520, 22], fill=(0, 0, 0)); d.text((6, 5), k, fill=(255, 255, 0))
        tiles.append(im)
    if not tiles: print("nothing to review"); sys.exit()
    o = Image.new("RGB", (960, sum(t.height for t in tiles))); y = 0
    for t in tiles: o.paste(t, (0, y)); y += t.height
    o.save("/tmp/review.jpg", quality=78); print(" ".join(ids))
elif cmd == "mark":
    for a in sys.argv[2:]:
        if "=" not in a: continue
        k, v = a.split("=", 1); verdict, _, note = v.partition(":")
        rev[k] = {"verdict": verdict, "note": note, "take": status.get(k, {}).get("take")}
    json.dump(rev, open("/tmp/rev.json", "w"), indent=1); os.system(f"cp /tmp/rev.json {RP}")
    print(len(rev), "reviewed")
