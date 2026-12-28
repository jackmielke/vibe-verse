"""Develops what window.mjs unrolled: the film, the gaps between the pieces
filled in, half size, and one small binary.

    python3 scripts/lounge/window-print.py <work> <out dir>
"""
import json, os, struct, subprocess, sys
import numpy as np
from PIL import Image

work, out = sys.argv[1:3]
here = os.path.dirname(os.path.abspath(__file__))
head = json.load(open(f"{work}/head.json"))
lut = np.asarray(Image.open(os.path.join(here, "../../public/lounge/film.png")).convert("RGB")).astype(np.float32)
EXPOSURE = {"noon": 1.65, "golden": 1.5, "night": 1.75}


def film(c):
    """The same film as LENS_FRAG in src/lounge/shaders.ts."""
    c = np.clip((np.log2(np.maximum(c, 1e-6)) + 10) / 16.5, 0, 1) * 31
    b = np.floor(np.minimum(c[..., 2], 30)).astype(int)
    r, g = c[..., 0], c[..., 1]
    r0, g0 = np.minimum(r.astype(int), 30), np.minimum(g.astype(int), 30)
    fr, fg, fb = (r - r0)[..., None], (g - g0)[..., None], (c[..., 2] - b)[..., None]

    def at(bi):
        # the page flips the picture as it loads it, so green counts up from the bottom row
        f = lambda x, y: lut[31 - y, bi * 32 + x]
        return (f(r0, g0) * (1 - fr) + f(r0 + 1, g0) * fr) * (1 - fg) + (f(r0, g0 + 1) * (1 - fr) + f(r0 + 1, g0 + 1) * fr) * fg

    return np.clip(at(b) * (1 - fb) + at(b + 1) * fb, 0, 255)


def grow(c, a):
    """Fills what no piece covers from its neighbours, coarser and coarser."""
    n = c.shape[0]
    if n <= 8:
        m = (c * a).sum((0, 1)) / max(a.sum(), 1e-6)
        return np.where(a > 0, c, m)
    ca = (c * a).reshape(n // 2, 2, n // 2, 2, 3).sum((1, 3))
    aa = a.reshape(n // 2, 2, n // 2, 2, 1).sum((1, 3))
    small = grow(np.where(aa > 0, ca / np.maximum(aa, 1e-6), 0), (aa > 0).astype(np.float32))
    return np.where(a > 0, c, small.repeat(2, 0).repeat(2, 1))


for look in head["looks"]:
    for what in ("floor", "shell", "things"):
        p = np.fromfile(f"{work}/{what}_{look}.f16", np.float16).reshape(2048, 2048, 4).astype(np.float32)
        hit = (p[..., 3:] != 0) | (p[..., :3].sum(-1, keepdims=True) > 0)
        c = np.minimum(np.nan_to_num(p[..., :3]), 60)
        c = grow(c, hit.astype(np.float32)).reshape(1024, 2, 1024, 2, 3).mean((1, 3))
        im = Image.fromarray(film(c * EXPOSURE[look]).astype(np.uint8)[::-1])
        im.save(f"{out}/window_{what}_{look}.webp", quality=74, method=6)

ids = json.load(open(f"{work}/plain_ids.json"))
verts = {k: np.fromfile(f"{work}/{k}.verts", np.uint8).reshape(-1, g["s"]) for k, g in head["groups"].items()}
v = verts["plain"]
for li, look in enumerate(head["looks"]):
    px = np.fromfile(f"{work}/plain_{look}.f16", np.float16).reshape(-1, 4).astype(np.float32)
    lit = {"noon": 0.5, "golden": 0.42, "night": 0.2}[look]
    col = np.array([[*(np.maximum(np.array(g), 0.02) ** 1.6 * lit + 0.03 * lit)] if g else px[i, :3] for _, i, g in ids], np.float32)
    v[[a for a, _, _ in ids], 8 + li * 4 : 11 + li * 4] = film(np.minimum(np.nan_to_num(col), 60)[None] * EXPOSURE[look])[0].astype(np.uint8)

index = open(f"{work}/index.bin", "rb").read()
enc = subprocess.run(["node", "--input-type=module", "-e", f"""
import fs from "node:fs"; import {{ MeshoptEncoder as E }} from "{here}/../../node_modules/meshoptimizer/meshopt_encoder.module.js"; await E.ready;
const h = JSON.parse(fs.readFileSync("{work}/head.json")); const out = [fs.readFileSync("{work}/index.bin")]; let at = out[0].length;
for (const [k, g] of Object.entries(h.groups)) {{ const v = fs.readFileSync("{work}/" + k + ".v2"); const e = Buffer.from(E.encodeGltfBuffer(new Uint8Array(v.buffer, v.byteOffset, v.length), g.n, g.s, "ATTRIBUTES")); const pad = (4 - (e.length % 4)) % 4; g.v = [at, e.length]; out.push(e, Buffer.alloc(pad)); at += e.length + pad; }}
fs.writeFileSync("{out}/window.bin", Buffer.concat(out)); fs.writeFileSync("{out}/window.json", JSON.stringify(h));
"""], check=False) if [open(f"{work}/{k}.v2", "wb").write(a.tobytes()) for k, a in verts.items()] else None
assert enc.returncode == 0
for f in sorted(os.listdir(out)):
    if f.startswith("window"):
        print(f, os.path.getsize(f"{out}/{f}") // 1000, "KB")
