"""
Packs what holo-scan.mjs took off the city into one small file for the map on
the lounge table.

    python holo-pack.py <scan dir> <out file>

Clouds drift, so they are taken out again. Edges are thinned by place: every
40 m column keeps its longest ones, so a forest cannot spend the whole budget.
Both lists are shuffled, so drawing the first half draws half of everything.

The file: five uint32 (edge ends, points, bed width, bed height, 0), then edge
ends and points as uint16 x y z over LO..HI, then the bed as uint8.
"""
import sys
import numpy as np

src, out = sys.argv[1:3]
LO, HI = np.array([-1200., -64., -1000.]), np.array([1200., 704., 1000.])
EDGES, POINTS, PER = 92000, 150000, 1500
rng = np.random.default_rng(7)
e = np.fromfile(f'{src}/edges.f32', 'f4').reshape(-1, 2, 3)
p = np.fromfile(f'{src}/points.f32', 'f4').reshape(-1, 3)
bed = np.fromfile(f'{src}/bed.u8', 'u1')

# What really is up there: centre and reach. Everything else above 150 m is cloud.
HIGH = [((0, 200, -80), 60), ((360, 137, -200), 46), ((-520, 130, 120), 91), ((-360, 90, -460), 84), ((820, 210, -640), 54),
        ((-260, 205, -240), 34), ((-120, 180, -120), 26), ((-40, 160, -80), 26), ((330, 130, -30), 62), ((406, 125, -30), 34), ((-552, 90, -456), 130)]
def real(q):
    keep = q[:, 1] < 128
    for c, r in HIGH:
        keep |= np.linalg.norm(q - np.array(c), axis=1) < r
    for (x, z, y0, y1, r) in [(0, -80, 0, 260, 40), (-120, -120, 0, 260, 24), (-40, -80, 0, 220, 24), (-140, -180, 60, 135, 24)]:
        keep |= (np.hypot(q[:, 0] - x, q[:, 2] - z) < r) & (q[:, 1] > y0) & (q[:, 1] < y1)
    return keep & (q > LO).all(1) & (q < HI).all(1) & (q[:, 1] > -30)
def smooth_ball(q):   # inside Nova (gone since Dec 25 2026) and the others a cloud can still poke through: only their skins are real
    d = np.linalg.norm(q - np.array([60, 300, -660]), axis=1); return (d > 96) | (d > 84)
p = p[real(p) & smooth_ball(p)]; e = e[real(e[:, 0]) & real(e[:, 1])]

# The Life Star keeps its hull in a shader the scan cannot read, so it is drawn here from its numbers (src/city/lifestar/layout.ts).
C, R = np.array([-70., 420., 450.]), 150.
lat = lambda a, n=72: np.c_[np.sin(a) * np.cos(np.linspace(0, 2 * np.pi, n + 1)), np.sin(a) * np.sin(np.linspace(0, 2 * np.pi, n + 1)), np.full(n + 1, -np.cos(a))]
lines = [lat(a) for a in np.linspace(.42, 2.98, 15)] + [np.c_[np.sin(t) * np.cos(b), np.sin(t) * np.sin(b), -np.cos(t)] for b in np.arange(16) * np.pi / 8 for t in [np.linspace(.42, 2.98, 26)]]
for b in np.arange(8) * np.pi / 4:   # the petals, open towards the city
    u = np.linspace(-1, 1, 25); w = .36 * np.cos(u * np.pi / 2) ** .6; out_ = .34 + .5 * (1 - np.abs(u)) * 0 + (u + 1) * .19
    for s in (-1, 1): lines.append(np.c_[out_ * np.cos(b + s * w), out_ * np.sin(b + s * w), -(.96 + .2 * np.sin((u + 1) * .9))])
e = np.concatenate([e] + [np.stack([l[:-1], l[1:]], 1) * R + C for l in lines]).astype('f4')
d = rng.normal(size=(9000, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); p = np.concatenate([p, (d[d[:, 2] > -.9] * R + C)]).astype('f4')

size = np.linalg.norm(e[:, 1] - e[:, 0], axis=1); e, size = e[size < 130], size[size < 130]
mid = e.mean(1); cell = np.floor(mid[:, 0] / 40).astype(int) * 1000 + np.floor(mid[:, 2] / 40).astype(int)
order = np.lexsort((-size, cell)); c = cell[order]; first = np.r_[True, c[1:] != c[:-1]]; start = np.maximum.accumulate(np.where(first, np.arange(len(c)), 0)); rank = np.arange(len(c)) - start
keep = order[rank < PER]
if len(keep) > EDGES: keep = keep[np.argsort(-size[keep] + rng.random(len(keep)) * 2)[:EDGES]]
e = e[rng.permutation(keep)]
# Points thin out where they are thickest.
cell = np.floor(p / 14).astype(int) @ np.array([1, 1000, 1000000]); _, inv, n = np.unique(cell, return_inverse=True, return_counts=True)
w = np.minimum(1, 40 / n[inv.ravel()]) ** .75; keep = np.flatnonzero(rng.random(len(p)) < w); p = p[rng.permutation(keep)[:POINTS]]
q = lambda a: np.round((a.reshape(-1, 3) - LO) / (HI - LO) * 65535).astype('<u2')
with open(out, 'wb') as f:
    f.write(np.array([len(e) * 2, len(p), 614, 534, 0], '<u4').tobytes()); f.write(q(e).tobytes()); f.write(q(p).tobytes()); f.write(bed.tobytes())
print('edges', len(e), 'points', len(p))
