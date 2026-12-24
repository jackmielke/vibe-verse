"""Denoises the bakes, blurs the reflections for every roughness, and writes
what the browser loads.

  python encode.py <work> <out dir> [light|sky|tex|waves ...]

Light is stored in 8 bits as log2, between two stops picked per picture (the
browser turns it back into half floats once, mixes the three lights and smooths
the steps). Skies are stored as seen, c / (c + k), so gradients keep their bits.
The reflection blur is done here because light adds: a mix of blurred lights is
the blur of the mix, so the browser never has to.
"""
import sys, os, json, glob
ONLY = os.environ.get("ONLY", "")   # part of a name, to do one picture at a time (memory)
import numpy as np, cv2, OpenEXR, pyoidn
from numba import njit, prange
from PIL import Image
WORK, OUT = sys.argv[1:3]; WHAT = sys.argv[3:] or ["light", "tex"]; os.makedirs(OUT, exist_ok=True)
KEEP = {"oak_c","oak_n","oak_r","walnut_c","walnut_n","walnut_r","smudge_r","plaster_n","brass_r","smoke_r","screens_c","moss_c","moss_n","leather_c","leather_n","leather_r","earth_c","earth_x"}
SKYK = {"golden": 5.0, "blue": 0.11}
LEVELS = [(1024, 0.0), (512, 0.10), (256, 0.2), (128, 0.35), (64, 0.5), (64, 0.7), (64, 1.0)]   # width, roughness
PAD = 8
INFO = f"{OUT}/light.json"; info = json.load(open(INFO)) if os.path.exists(INFO) else {}
def denoise(a):
    a = np.ascontiguousarray(a.astype(np.float32)); out = np.zeros_like(a); h, w = a.shape[:2]
    d = pyoidn.Device(); d.commit(); f = pyoidn.Filter(d, "RTLightmap"); f.set_image("color", a, pyoidn.OIDN_FORMAT_FLOAT3, w, h); f.set_image("output", out, pyoidn.OIDN_FORMAT_FLOAT3, w, h); f.commit(); f.execute(); e = d.get_error()
    if e and e[0]: print("oidn", e)
    return out
def fill(c, m):
    """Empty texels take the average of the nearest covered ones, scale by scale."""
    C = [(c*m[..., None]).astype(np.float32)]; K = [m.astype(np.float32)]
    while C[-1].shape[0] > 2: n = C[-1].shape[0]//2; C.append(cv2.resize(C[-1], (n, n), interpolation=cv2.INTER_AREA)); K.append(cv2.resize(K[-1], (n, n), interpolation=cv2.INTER_AREA))
    r = C[-1]/np.maximum(K[-1], 1e-6)[..., None]
    for a, k in zip(C[-2::-1], K[-2::-1]): u = cv2.resize(r, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_NEAREST); r = np.where((k > 1e-4)[..., None], a/np.maximum(k, 1e-6)[..., None], u)
    return r
def grow(c, m, n):
    """Edge texels copied outwards n times, so filtering never reaches an empty one."""
    c = c.copy(); m = m.copy()
    for _ in range(n): s = cv2.blur(c*m[..., None], (3, 3)); k = cv2.blur(m, (3, 3)); e = (m == 0) & (k > 0); c[e] = s[e]/k[e][:, None]; m[e] = 1
    return c, m
def log8(a, lo, hi): return np.rint(np.clip((np.log2(np.maximum(a, 2.0**(lo-2)))-lo)/(hi-lo), 0, 1)*255).astype(np.uint8)
def span(a): v = np.log2(np.maximum(a[a > 0], 1e-9)); hi = min(v.max(), np.percentile(v, 99.98)+.5)+.05; return round(float(max(np.percentile(v, .4)-.1, hi-12.5)), 2), round(float(hi), 2)
def webp(n, a, q, **k): Image.fromarray(a).save(f"{OUT}/{n}.webp", quality=q, method=5, **k); print(n, a.shape, os.path.getsize(f"{OUT}/{n}.webp")//1024, "KB", flush=True)
@njit(parallel=True, fastmath=True)
def blur(src, mips, W, r, n):
    """GGX around each direction, seen head on (the split sum's own assumption)."""
    H = W//2; out = np.zeros((H, W, 3), np.float32); a = r*r; sh, sw = src.shape[0], src.shape[1]
    for j in prange(H):
        th = np.pi*(j+.5)/H; st, ct = np.sin(th), np.cos(th)
        for i in range(W):
            ph = 2*np.pi*(i+.5)/W; N = np.array((st*np.cos(ph), st*np.sin(ph), ct)); up = np.array((0., 0., 1.)) if abs(N[2]) < .9 else np.array((1., 0., 0.)); T = np.cross(up, N); T /= np.sqrt((T*T).sum()); B = np.cross(N, T); s0 = s1 = s2 = 0.; w = 0.
            for k in range(n):
                u = (k+.5)/n; v = (k*.6180339887498949) % 1; c2 = (1-u)/(1+(a*a-1)*u); c = np.sqrt(c2); s = np.sqrt(max(0., 1-c2)); p = 2*np.pi*v; hx = s*np.cos(p); hy = s*np.sin(p)
                lz = 2*c*c-1
                if lz <= 0: continue
                L = 2*c*(T*hx+B*hy+N*c)-N; x = (np.arctan2(L[1], L[0])/(2*np.pi)) % 1; y = np.arccos(min(1., max(-1., L[2])))/np.pi; q = src[min(sh-1, int(y*sh)), min(sw-1, int(x*sw))]; s0 += q[0]*lz; s1 += q[1]*lz; s2 += q[2]*lz; w += lz
            out[j, i, 0] = s0/w; out[j, i, 1] = s1/w; out[j, i, 2] = s2/w
    return out
def chain(a):
    """One probe (its sun disc already cut: the shaders add the sun themselves) as a column of ever blurrier equirects, each padded so it wraps."""
    col = []; prev = a
    for W, r in LEVELS:
        if r == 0: l = a
        else: sw = min(1024, max(256, W*2)); s = cv2.resize(a, (sw, sw//2), interpolation=cv2.INTER_AREA) if sw < 1024 else a; l = blur(s.astype(np.float32), 0, W, r, 256 if W > 256 else 700)
        l = np.concatenate([l[:, -PAD:], l, l[:, :PAD]], 1); l = np.concatenate([l[:1].repeat(PAD, 0), l, l[-1:].repeat(PAD, 0)], 0); col.append(np.concatenate([l, np.zeros((l.shape[0], 1024+2*PAD-l.shape[1], 3), l.dtype)], 1))
    # the small ones sit beside each other under the big ones
    return col
def atlas(a):
    c = chain(a); H = sum(x.shape[0] for x in c); out = np.zeros((H, 1024+2*PAD, 3), np.float32); y = 0; pos = []
    for x in c: out[y:y+x.shape[0]] = x; pos.append(y+PAD); y += x.shape[0]
    return out, pos
if "light" in WHAT:
    for p in sorted(glob.glob(f"{WORK}/bake/[st]*_*.npy")):
        n = os.path.basename(p)[:-4]
        if ONLY not in "lm_"+n: continue
        a = np.load(p); m = (a[..., 3] > 0).astype(np.float32); c = np.nan_to_num(a[..., :3]); c = np.minimum(c, np.percentile(c[m > 0], 99.99)*1.5); g, gm = grow(c, m, 4); d = np.maximum(denoise(fill(g, gm)), 0); sh = p.replace("things_", "shades_").replace(".npy", ".npz")
        if sh != p.replace(".npy", ".npz") and os.path.exists(sh): z = np.load(sh); d[z["y"], z["x"]] = z["v"]
        lo, hi = span(d[m > 0]); info[f"lm_{n}"] = [lo, hi]; print(n, "cover %.2f" % m.mean(), lo, hi, "median", np.median(d[m > 0], 0)); webp(f"lm_{n}", log8(d, lo, hi), 90)
    for look in ("golden", "blue", "lamps"):
        q = f"{WORK}/bake/air_{look}.npy"
        if ONLY in "air_"+look and os.path.exists(q):
            a = np.load(q); lo, hi = span(a); info[f"air_{look}"] = [lo, hi]; Image.fromarray(log8(a, lo, hi)).save(f"{OUT}/air_{look}.webp", lossless=True, method=6); print("air", look, a.shape, lo, hi)
        f = [f"{WORK}/bake/probe_{n}_{look}.exr" for n in ("front", "mid", "back")]
        if ONLY not in "probes_"+look or not all(map(os.path.exists, f)): continue
        cols = []
        for q in f: ch = OpenEXR.File(q).channels(); a = np.nan_to_num((ch.get("RGB") or ch.get("RGBA")).pixels[..., :3].astype(np.float32)); a = np.minimum(a, 45 if look == 'golden' else a.max()); o, pos = atlas(a); cols.append(o)
        a = np.concatenate(cols, 1); lo, hi = span(a); info[f"probes_{look}"] = [lo, hi]; info["levels"] = [[w, r, y] for (w, r), y in zip(LEVELS, pos)]; info["pad"] = PAD; info["probeH"] = a.shape[0]; info["probeW"] = a.shape[1]; webp(f"probes_{look}", log8(a, lo, hi), 90)
if "sky" in WHAT:
    rng = np.random.default_rng(1)
    for n in ("golden", "blue"):
        if ONLY not in n: continue
        a = np.load(f"{WORK}/skywin_{n}.npy"); k = SKYK[n]; v = np.sqrt(np.maximum(a, 0)/(np.maximum(a, 0)+k)); webp(f"sky_{n}", np.clip(v*255+rng.random(a.shape), 0, 255).astype(np.uint8), 94)
    info["skyk"] = SKYK
if "tex" in WHAT:
    for p in sorted(glob.glob(f"{WORK}/tex/*.png")):
        n = os.path.basename(p)[:-4]
        if n not in KEEP: continue
        im = Image.open(p).convert("RGB")
        if n == "moss_n" and im.size[0] > 1024: im = im.resize((1024, 1024), Image.LANCZOS)   # a 2K moss normal map was 3 MB for detail nobody sees
        im.save(f"{OUT}/{n}.webp", quality=84 if n.endswith("_c") else 86, method=5)
    print("tex", sum(os.path.getsize(f) for f in glob.glob(f"{OUT}/*_[cnr].webp"))//1024, "KB")
if "waves" in WHAT:   # the slopes of a patch of sea that tiles, from a wind sea's spectrum
    N = 512; rng = np.random.default_rng(4); k = np.fft.fftfreq(N)*N; kx, ky = np.meshgrid(k, k); K = np.hypot(kx, ky); K[0, 0] = 1; th = np.arctan2(ky, kx)
    P = np.exp(-(5.0/K)**2)*K**-3.6*(.25+np.cos(th-.5)**2)*np.exp(-(K/150)**2); P[0, 0] = 0; S = np.sqrt(P)*(rng.normal(size=K.shape)+1j*rng.normal(size=K.shape)); h = np.fft.ifft2(S).real; h += .12*np.std(h)*((h/np.std(h))**2-1)
    H = np.fft.fft2(h); sx, sy = np.fft.ifft2(1j*kx*H).real, np.fft.ifft2(1j*ky*H).real; s = max(sx.std(), sy.std())*6; webp("waves", np.dstack([np.clip(.5+sx/s, 0, 1), np.clip(.5+sy/s, 0, 1), np.clip(.5+h/h.std()/6, 0, 1)]).__mul__(255).astype(np.uint8), 92)
info = {**(json.load(open(INFO)) if os.path.exists(INFO) else {}), **info}; json.dump(info, open(INFO, "w"))
