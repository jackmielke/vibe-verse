#!/usr/bin/env python3
"""Pack poster thumbnails into 8x8 atlases: atlas.py <out> '<json list of id lists>'.
Prints the atlas files that changed (p/a<k>.jpg)."""
import json, os, sys, hashlib
from PIL import Image
out, sheets = sys.argv[1], json.loads(sys.argv[2])
W, H = 320, 180
for k, ids in enumerate(sheets):
    im = Image.new("RGB", (W * 8, H * 8))
    for j, i in enumerate(ids):
        src = f"{out}/ps/{i}.jpg"
        if os.path.exists(src):
            t = Image.open(src).convert("RGB").resize((W, H))
            im.paste(t, ((j % 8) * W, (j // 8) * H))
    dst = f"{out}/p/a{k}.jpg"
    tmp = dst + ".new.jpg"; im.save(tmp, quality=74)
    if os.path.exists(dst) and hashlib.md5(open(dst, "rb").read()).digest() == hashlib.md5(open(tmp, "rb").read()).digest():
        os.remove(tmp)
    else:
        os.replace(tmp, dst); print(f"p/a{k}.jpg")
