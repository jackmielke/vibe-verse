"""Smooths the baked light on the lamp shades, after bake.py and before encode.py.

  python shades.py <work> <golden|blue|lamps>

A shade is a few dozen texels wide and unwraps into six strips, so a strip's
edge shows as a step in the middle of the nearest lamp. Light on a cloth cone
is smooth: fit a few waves round it, times a slope up it. encode.py puts the
result in after its denoiser, which would otherwise mix neighbouring strips.
"""
import bpy, sys, math
import numpy as np
WORK, LOOK = sys.argv[-2:]; RES = 2048
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/baked.blend"); o = bpy.data.objects["shade__things"]; me = o.data; uv = me.uv_layers["LM"].data
src = np.load(f"{WORK}/bake/things_{LOOK}.npy"); OX, OY, OV = [], [], []
def parts():
    by = [[] for _ in me.vertices]; seen = set()
    for p in me.polygons:
        for v in p.vertices: by[v].append(p.index)
    for p in me.polygons:
        if p.index in seen: continue
        st, c = [p.index], []; seen.add(p.index)
        while st:
            i = st.pop(); c.append(i)
            for v in me.polygons[i].vertices:
                for j in by[v]:
                    if j not in seen: seen.add(j); st.append(j)
        yield [me.polygons[i] for i in c]
def basis(a, z):
    w = [np.ones_like(a)]+[g(k*a) for k in range(1, 5) for g in (np.cos, np.sin)]; return np.stack(w+[x*z for x in w], -1)
for ps in parts():
    vs = np.array([me.vertices[i].co for p in ps for i in p.vertices]); cx, cy = (vs[:, 0].min()+vs[:, 0].max())/2, (vs[:, 1].min()+vs[:, 1].max())/2; z0, z1 = vs[:, 2].min(), vs[:, 2].max(); X, Y, A, Z, IN = [], [], [], [], []   # IN: baked here, not just the margin round it
    for p in ps:
        P = np.array([me.vertices[i].co for i in p.vertices]); U = np.array([uv[l].uv for l in p.loop_indices])*RES; a = np.arctan2(P[:, 1]-cy, P[:, 0]-cx); a = a[0]+(a-a[0]+math.pi) % (2*math.pi)-math.pi; z = (P[:, 2]-z0)/(z1-z0)*2-1
        M, *_ = np.linalg.lstsq(np.c_[U, np.ones(len(U))], np.c_[a, z], rcond=None); lo, hi = np.floor(U.min(0)-3).astype(int), np.ceil(U.max(0)+3).astype(int)
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0]+1), np.arange(lo[1], hi[1]+1)); gx, gy = gx.ravel(), gy.ravel(); q = np.c_[gx+.5, gy+.5, np.ones(len(gx))]@M
        r = RES-1-gy; ok = src[r, gx, 3] > .5; da = 2.2*np.abs(M[:2, 0]).sum(); dz = 2.2*np.abs(M[:2, 1]).sum()
        inside = (q[:, 0] > a.min()) & (q[:, 0] < a.max()) & (abs(q[:, 1]) < 1); k = np.where(ok, inside, (q[:, 0] > a.min()-da) & (q[:, 0] < a.max()+da) & (abs(q[:, 1]) < 1+dz))
        X.append(gx[k]); Y.append(r[k]); A.append(q[k, 0]); Z.append(np.clip(q[k, 1], -1, 1)); IN.append(ok[k])
    X, Y, A, Z, IN = map(np.concatenate, (X, Y, A, Z, IN)); B = basis(A, Z); V = src[Y, X, :3][IN]; C, *_ = np.linalg.lstsq(B[IN], V, rcond=None)
    OX.append(X); OY.append(Y); OV.append(np.maximum(B@C, np.percentile(V, 2, axis=0))); print(f"shade at {cx:.2f} {cy:.2f}: {len(X)} texels, off by {np.abs(B[IN]@C-V).mean()/V.mean():.2f}")
np.savez(f"{WORK}/bake/shades_{LOOK}.npz", x=np.concatenate(OX), y=np.concatenate(OY), v=np.concatenate(OV).astype(np.float32))
