"""Every surface in the lounge, computed: no photographs, nothing downloaded.

  python textures.py <out dir> [name ...]

Colour maps are sRGB, heights become normal maps (OpenGL, +Y up), roughness
is linear grey. Real sizes are in SIZE (metres per tile) and used by build.py.
"""
import sys, os, math
import numpy as np, numba as nb, cv2
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1]; ONLY = set(sys.argv[2:])
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)

@nb.njit(fastmath=True, inline="always")
def h2(x, y, s):
    n = (x * 374761393 + y * 668265263 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777215.0

@nb.njit(fastmath=True, inline="always")
def noise(x, y, px, py, s):
    """Gradient-free value noise with period (px, py) cells."""
    ix = int(math.floor(x)); iy = int(math.floor(y)); fx = x-ix; fy = y-iy
    ux = fx*fx*fx*(fx*(fx*6-15)+10); uy = fy*fy*fy*(fy*(fy*6-15)+10)
    x0 = ix % px; x1 = (ix+1) % px; y0 = iy % py; y1 = (iy+1) % py
    return (h2(x0,y0,s)*(1-ux)+h2(x1,y0,s)*ux)*(1-uy)+(h2(x0,y1,s)*(1-ux)+h2(x1,y1,s)*ux)*uy

@nb.njit(parallel=True, fastmath=True)
def fbm(w, h, cx, cy, octv, seed, gain=0.5):
    out = np.empty((h, w), np.float32)
    for j in nb.prange(h):
        for i in range(w):
            a = 1.0; s = 0.0; t = 0.0; px = cx; py = cy
            for o in range(octv):
                s += a*noise(i/w*px, j/h*py, px, py, seed+o*13); t += a
                a *= gain; px *= 2; py *= 2
            out[j, i] = s/t
    return out

def wrapblur(a, s, sy=None):
    sy = s if sy is None else sy
    return cv2.GaussianBlur(np.pad(a, [(int(4*sy)+1,)*2, (int(4*s)+1,)*2], "wrap"), (0, 0), sigmaX=s, sigmaY=sy)[int(4*sy)+1:-int(4*sy)-1, int(4*s)+1:-int(4*s)-1]

def normal(h, strength):
    """Height in pixels of relief to a tangent normal map."""
    dx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*0.5*strength
    dy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))*0.5*strength
    n = np.dstack([-dx, dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n*0.5+0.5

def save(name, a, size=None):
    a = np.clip(a, 0, 1)
    if size: a = cv2.resize(a.astype(np.float32), (size, size) if np.isscalar(size) else size, interpolation=cv2.INTER_AREA)
    d = (a*255+rng.random(a.shape)*0.999).clip(0, 255).astype(np.uint8)
    Image.fromarray(d).save(f"{OUT}/{name}.png", compress_level=1)
    print(name, d.shape, flush=True)

def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) == 2 else t
    return a*(1-t)+b*t
def rgb(h): return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], np.float32)/255
def ss(a, b, x): x = np.clip((x-a)/(b-a), 0, 1); return x*x*(3-2*x)
def want(n): return not ONLY or n in ONLY

# --------------------------------------------------------------------- wood
@nb.njit(parallel=True, fastmath=True)
def growth(w, h, W, H, u0, d, taper, wob, seed, ring):
    """A flat-sawn board: the rings of a slightly crooked, tapering trunk cut by a plane.
    Returns the ring phase and its index noise (rings differ in width and darkness)."""
    ph = np.empty((h, w), np.float32); idx = np.empty((h, w), np.float32)
    for j in nb.prange(h):
        y = j/h*H
        cx = u0+wob*0.8*(noise(y*0.9, 1.5, 4096, 4096, seed)-0.5)+wob*0.25*(noise(y*3.1, 7.5, 4096, 4096, seed+1)-0.5)
        dd = d+taper*y+wob*1.2*(noise(y*0.7, 3.5, 4096, 4096, seed+2)-0.5)+wob*0.22*(noise(y*2.7, 5.5, 4096, 4096, seed+3)-0.5)
        for i in range(w):
            x = i/w*W-cx
            r = math.sqrt(x*x+dd*dd)
            r += 0.0045*(noise(x*22+50, y*3.0, 4096, 4096, seed+4)-0.5)+0.0016*(noise(x*90+50, y*9.0, 4096, 4096, seed+5)-0.5)
            q = r/ring
            q += 1.6*(noise(q*0.23, 0.5, 4096, 4096, seed+6)-0.5)
            ph[j, i] = q-math.floor(q); idx[j, i] = math.floor(q)
    return ph, idx

@nb.njit(parallel=True, fastmath=True)
def pores(w, h, n, lmin, lmax, seed, ph):
    out = np.zeros((h, w), np.float32)
    # Drawn column by column so rows of threads never touch the same pixel.
    for c in nb.prange(w):
        for k in range(n):
            y0 = int(h2(c, k, seed)*h); L = int(lmin+(lmax-lmin)*h2(c, k, seed+1)**2)
            p = ph[y0, c]
            if h2(c, k, seed+2) > (0.25+0.95*(1-p)**1.5): continue
            a = 0.35+0.65*h2(c, k, seed+3)
            for t in range(L):
                f = math.sin(math.pi*(t+0.5)/L)
                yy = (y0+t) % h
                v = a*f**0.5
                if v > out[yy, c]: out[yy, c] = v
    return out

def wood(w, h, W, H, seed, early, late, pore, u0, d, taper, ring, wob=0.05, npore=26, contrast=1.0, por=1.0):
    ph, idx = growth(w, h, W, H, u0, d, taper, wob, seed, ring)
    iv = (np.sin(idx*12.9898+seed)*43758.5453) % 1.0
    lat = ss(0.35, 0.93, ph)*(1-ss(0.95, 1.0, ph))
    lat = lat*(0.45+0.75*iv)
    lat = cv2.GaussianBlur(lat.astype(np.float32), (0, 0), 0.9)
    fib = cv2.GaussianBlur(rng.random((h, w)).astype(np.float32), (0, 0), sigmaX=0.7, sigmaY=38*h/2048)
    fib = (fib-fib.mean())/fib.std()
    fib2 = cv2.GaussianBlur(rng.random((h, w)).astype(np.float32), (0, 0), sigmaX=5, sigmaY=220*h/2048)
    fib2 = (fib2-fib2.mean())/fib2.std()
    fig = fbm(w, h, 3, 5, 4, seed+90)-0.5       # broad colour drift
    cur = fbm(w, h, 2, 22, 3, seed+97)-0.5      # faint curl across the grain
    t = np.clip(lat*0.85*contrast+0.10*fib+0.09*fib2+0.9*fig*contrast+0.28*cur, -0.25, 1.15)
    c = mix(rgb(early), rgb(late), t)
    # Heartwood hue wanders between grey, red and gold.
    hue = fbm(w, h, 2, 3, 3, seed+44)-0.5
    c = c*(1+np.dstack([0.16*hue, 0.0*hue, -0.20*hue]))
    p = pores(w, h, npore, 14*h/2048, 90*h/2048, seed+5, ph)
    p = cv2.GaussianBlur(p, (0, 0), 0.55)
    c = mix(c, rgb(pore)*np.ones_like(c), np.clip(p*0.72*por, 0, 1))
    ht = -p*1.0*por+0.10*fib-0.25*lat
    rough = 0.40+0.05*fib*0.5+0.22*p-0.05*lat
    return c, ht, rough

if want("walnut"):
    # Four book-matched veneer leaves, 0.6 x 2.4 m each, side by side.
    cs, hs, rs = [], [], []
    for k in range(4):
        c, ht, r = wood(1024, 3072, 0.6, 2.4, 300+k*31, "80573a", "402717", "1d110a", 0.30+0.03*(k % 3-1), 0.020+0.012*k, 0.030, 0.0115, 0.10, 26)
        cs.append(c); hs.append(ht); rs.append(r)
    c = np.hstack(cs); ht = np.hstack(hs); r = np.hstack(rs)
    save("walnut_c", c, (2048, 2048)); save("walnut_r", r, (1024, 1024))
    save("walnut_n", normal(cv2.resize(ht, (2048, 2048), interpolation=cv2.INTER_AREA), 0.55))
if want("oak"):
    # Ten boards for the floor, each 0.12 x 0.72 m, stacked across the sheet.
    cs, hs, rs = [], [], []
    for k in range(10):
        q = k % 3 == 2   # some boards are quarter sawn: straight grain
        c, ht, r = wood(204, 2048, 0.12, 0.72*1.4, 700+k*17, ["a07a52", "94704a", "a98560"][k % 3], ["6b4a2d", "5f4128", "765434"][k % 3], "2f1d10",
                        0.06+0.02*(k % 4-1.5) if not q else 0.5, 0.012+0.006*(k % 4), 0.02, 0.0062 if not q else 0.0042, 0.03, 9, 1.0, 0.95)
        cs.append(c); hs.append(ht); rs.append(r+0.04)
    c = np.hstack(cs)[:, :2040]; ht = np.hstack(hs)[:, :2040]; r = np.hstack(rs)[:, :2040]
    c = cv2.resize(c.astype(np.float32), (2048, 2048)); ht = cv2.resize(ht.astype(np.float32), (2048, 2048)); r = cv2.resize(r.astype(np.float32), (2048, 2048))
    save("oak_c", c); save("oak_r", r, 1024); save("oak_n", normal(ht, 0.6))

# ------------------------------------------------------------------- marble
@nb.njit(parallel=True, fastmath=True)
def veins(n, seed, f, warp, sharp, octv):
    out = np.zeros((n, n), np.float32)
    for j in nb.prange(n):
        for i in range(n):
            x = i/n; y = j/n
            wx = 0.0; wy = 0.0; a = warp; p = 3
            for o in range(6):
                wx += a*(noise(x*p, y*p, p, p, seed+o)-0.5); wy += a*(noise(x*p, y*p, p, p, seed+40+o)-0.5); a *= 0.52; p *= 2
            m = 0.0; a = 1.0; p = f
            for o in range(octv):
                q = noise((x+wx)*p, (y+wy)*p, p, p, seed+80+o)
                v = 1-abs(q*2-1)
                v = v**(sharp*(1+o*0.6))
                g = noise((x+wx)*3, (y+wy)*3, 3, 3, seed+120+o)
                v *= max(0.0, min(1.0, (g-0.35)*3.2))
                if v*a > m: m = v*a
                a *= 0.72; p *= 2
            out[j, i] = m
    return out
@nb.njit(parallel=True, fastmath=True)
def cracks(wx, wy, c, seed):
    """Broken stone: how far each point is from the nearest crack (metres/c), which piece it is in, and a number for that crack."""
    h, w = wx.shape; d = np.empty((h, w), np.float32); pid = np.empty((h, w), np.float32); eid = np.empty((h, w), np.float32)
    for j in nb.prange(h):
        for i in range(w):
            x = (i/w+wx[j, i])*c; y = (j/h+wy[j, i])*c; ix = int(math.floor(x)); iy = int(math.floor(y)); b = 9.0; bx = by = 0.0; bk = 0.0
            for q in range(iy-2, iy+3):
                for p in range(ix-2, ix+3):
                    u = p+h2(p % c, q % c, seed)-x; v = q+h2(p % c, q % c, seed+7)-y; e = u*u+v*v
                    if e < b: b = e; bx = u; by = v; bk = h2(p % c, q % c, seed+3)
            m = 9.0; mk = 0.0
            for q in range(iy-3, iy+4):
                for p in range(ix-3, ix+4):
                    u = p+h2(p % c, q % c, seed)-x; v = q+h2(p % c, q % c, seed+7)-y; du = u-bx; dv = v-by; L = math.sqrt(du*du+dv*dv)
                    if L < 1e-5: continue
                    e = ((u+bx)*du+(v+by)*dv)*0.5/L
                    if e < m: m = e; mk = h2(p % c, q % c, seed+3)
            d[j, i] = m; pid[j, i] = bk; eid[j, i] = (bk+mk) % 1.0
    return d, pid, eid
if want("verde"):
    # Verde Alpi: dark serpentine, broken and healed with calcite. Hard edged veins, a few wide ones.
    n = 2048; f = lambda c, o, k, g=0.55: fbm(n, n, c, c, o, k, g)-0.5
    wx, wy = f(5, 6, 31)*0.16+f(40, 4, 51)*0.012, f(5, 6, 41)*0.16+f(40, 4, 61)*0.012; grain = f(48, 5, 71, 0.75); cloud = f(5, 7, 9, 0.62); patch = f(3, 4, 23)
    c = mix(rgb("0c1c15"), rgb("23402f"), np.clip(0.42+cloud*2.0+grain*1.1, 0, 1)); pale = np.zeros((n, n), np.float32)
    for k, (cells, wide, keep, lum) in enumerate(((4, 0.020, 0.62, 0.95), (9, 0.022, 0.42, 0.72), (23, 0.030, 0.34, 0.40))):
        d, pid, eid = cracks(wx*(1+k*0.12), wy*(1-k*0.1), cells, 100+k*17)
        c = c*(1+(pid-0.5)*(0.55, 0.42, 0.25)[k])[..., None]
        w = wide*np.clip((keep-eid)/keep, 0, 1)**1.6*np.clip(0.75+f(14, 4, 81+k)*3.2+patch*1.2, 0, 2.2); px = cells/n
        pale = np.maximum(pale, np.clip((w-d)/(px*1.3)+0.5, 0, 1)*(w > px*0.3)*lum)
    vein = mix(rgb("9db3a0"), rgb("e4e6da"), np.clip(0.55+f(30, 5, 91)*2.6, 0, 1)); c = mix(np.clip(c, 0, 1), vein, pale*np.clip(0.82+grain*1.6, 0, 1))
    save("verde_c", c)
if want("calacatta"):
    n = 2048
    v1 = veins(n, 205, 2, 0.42, 9, 3); v2 = veins(n, 277, 4, 0.30, 22, 4)
    cloud = fbm(n, n, 3, 3, 7, 209, 0.55)
    c = mix(rgb("efece5"), rgb("d8d4cc"), np.clip((cloud-0.42)*2.4, 0, 1))
    c = mix(c, rgb("a39c92")*np.ones_like(c), np.clip(wrapblur(v1, 5)*0.8, 0, 1))
    c = mix(c, rgb("8a7a62")*np.ones_like(c), np.clip(v1*0.75-0.2, 0, 1))
    c = mix(c, rgb("6f6a66")*np.ones_like(c), np.clip(v2*0.6, 0, 1))
    save("calacatta_c", c)
if want("travertine"):
    n = 2048
    band = fbm(n, n, 2, 26, 6, 409, 0.6); cl = fbm(n, n, 5, 9, 6, 419, 0.55)
    pit = fbm(n, n, 60, 130, 3, 429); pitm = fbm(n, n, 5, 22, 4, 439)
    p = np.clip((pit-0.60)*9, 0, 1)*np.clip((pitm-0.46)*7, 0, 1)
    c = mix(rgb("d9c7ab"), rgb("b69c79"), np.clip((band-0.33)*2.4, 0, 1))
    c = mix(c, rgb("ebe0cc")*np.ones_like(c), np.clip((cl-0.5)*2.6, 0, 0.8))
    c = mix(c, rgb("6d5739")*np.ones_like(c), p*0.85)
    save("travertine_c", c); save("travertine_n", normal(-p*3+cl, 0.8), 1024); save("travertine_r", 0.42+0.4*p+0.1*(cl-0.5), 1024)

# ------------------------------------------------------------------ leather
@nb.njit(parallel=True, fastmath=True)
def cells(n, f, seed):
    """F1 and F2 of a jittered grid, tiling."""
    a = np.empty((n, n), np.float32); b = np.empty((n, n), np.float32); cid = np.empty((n, n), np.float32)
    for j in nb.prange(n):
        for i in range(n):
            x = i/n*f; y = j/n*f; ix = int(x); iy = int(y); m1 = 9.0; m2 = 9.0; q = 0.0
            for dx in range(-2, 3):
                for dy in range(-2, 3):
                    cx = (ix+dx) % f; cy = (iy+dy) % f
                    px = ix+dx+h2(cx, cy, seed); py = iy+dy+h2(cx, cy, seed+1)
                    d = (px-x)**2+(py-y)**2
                    if d < m1: m2 = m1; m1 = d; q = h2(cx, cy, seed+2)
                    elif d < m2: m2 = d
            a[j, i] = math.sqrt(m1); b[j, i] = math.sqrt(m2); cid[j, i] = q
    return a, b, cid
if want("leather"):
    n = 1024
    f1, f2, cid = cells(n, 84, 3)        # 0.2 m tile, about 2.4 mm grain
    g1, g2, _ = cells(n, 34, 13)
    crease = np.clip((f2-f1)*2.2, 0, 1)**0.6
    big = np.clip((g2-g1)*3.0, 0, 1)**0.7
    fine = fbm(n, n, 128, 128, 3, 71)
    ht = crease*0.9+big*0.45+fine*0.25+cid*0.15
    ht = wrapblur(ht, 0.8)
    mot = fbm(n, n, 3, 3, 6, 81, 0.6)
    save("leather_n", normal(ht, 1.5)); save("leather_r", 0.46-0.13*crease+0.16*(mot-0.5)+0.05*(1-big))
    c = 0.86+0.30*(mot-0.5)+0.12*(crease-0.6)
    save("leather_c", np.dstack([c, c*0.985, c*0.965]))
# ----------------------------------------------------------------- textiles
def weave(n, k, seed, slub=0.35):
    """A plain weave with uneven threads; returns height and a per-thread tone."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)/n*k
    wb = fbm(n, n, 16, 16, 3, seed)-0.5
    x = x+wb*0.35; y = y+(fbm(n, n, 16, 16, 3, seed+9)-0.5)*0.35
    ix = np.floor(x).astype(int) % k; iy = np.floor(y).astype(int) % k
    r1 = rng.random(k); r2 = rng.random(k)
    over = ((ix+iy) % 2).astype(np.float32)
    fx = x-np.floor(x)-0.5; fy = y-np.floor(y)-0.5
    wv = 0.44+0.12*(r1[ix]-0.5)*slub*3; wh = 0.44+0.12*(r2[iy]-0.5)*slub*3
    warp = np.sqrt(np.clip(1-(fx/wv)**2, 0, 1))*(0.55+0.45*np.cos(fy*np.pi)*(1))*np.where(over > 0, 1, 0.45)
    weft = np.sqrt(np.clip(1-(fy/wh)**2, 0, 1))*(0.55+0.45*np.cos(fx*np.pi))*np.where(over > 0, 0.45, 1)
    h = np.maximum(warp, weft); tone = np.where(warp > weft, r1[ix], r2[iy])
    tw = np.where(warp > weft, np.sin((y*6+x*2)*2*np.pi), np.sin((x*6+y*2)*2*np.pi))
    return h+0.06*tw, tone
if want("linen"):
    n = 1024; h, tone = weave(n, 64, 21)
    fz = fbm(n, n, 200, 200, 2, 31)
    save("linen_n", normal(h*2.2+fz*0.6, 1.0)); g = 0.80+0.16*h+0.10*(tone-0.5)+0.06*(fz-0.5)
    save("linen_c", np.dstack([g, g*0.985, g*0.955]))
if want("boucle"):
    n = 1024
    ht = np.zeros((n, n), np.float32); tone = np.zeros((n, n), np.float32)
    # Loops of curly yarn, thrown down until the ground is covered.
    N = 5200
    for k in range(N):
        cx, cy = rng.random(2)*n; r = rng.uniform(9, 21); t = rng.uniform(3.2, 5.2); a0 = rng.uniform(0, 6.28); e = rng.uniform(0.55, 1); base = k/N*7+rng.random()*3; tv = rng.random()
        s = np.linspace(0, rng.uniform(3.6, 6.4), 26)+a0
        rr = r*(1+0.22*np.sin(3*s+k)); X = cx+rr*np.cos(s); Y = cy+rr*np.sin(s)*e; Z = base+2.4*np.sin(s*1.0+k)
        R = int(t)+1; oy, ox = np.mgrid[-R:R+1, -R:R+1]
        for x, y, z in zip(X, Y, Z):
            xi, yi = int(x), int(y); d2 = (ox-(x-xi))**2+(oy-(y-yi))**2; m = d2 < t*t
            hh = z+np.sqrt(np.clip(t*t-d2, 0, None)); yy = (yi+oy) % n; xx = (xi+ox) % n
            cur = ht[yy, xx]; up = m & (hh > cur); ht[yy[up], xx[up]] = hh[up]; tone[yy[up], xx[up]] = tv
    ht = wrapblur(ht, 0.9); fz = fbm(n, n, 256, 256, 2, 91)
    lo = wrapblur(ht, 14); occ = np.clip((ht-lo)/9+0.62, 0, 1)
    save("boucle_n", normal(ht+fz*1.5, 0.55)); g = 0.60+0.40*occ+0.05*(tone-0.5)
    save("boucle_c", np.dstack([g, g*(0.965+0.02*occ), g*(0.90+0.06*occ)]))
if want("wool"):
    n = 1024   # the rug's knots, 0.3 m tile
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)/n
    f1, f2, cid = cells(n, 90, 53); tuft = np.clip(1-f1*1.25, 0, 1)
    lay = fbm(n, n, 6, 6, 5, 57, 0.6); fz = fbm(n, n, 300, 300, 2, 59)
    h = tuft*(0.7+0.6*cid)+fz*0.5+lay*2
    save("wool_n", normal(wrapblur(h, 0.7)*3.0, 1.0)); g = 0.66+0.36*tuft+0.16*(cid-0.5)+0.12*(lay-0.5)
    save("wool_c", np.dstack([g, g, g]))
# -------------------------------------------------------------- plain things
if want("plaster"):
    n = 1024; a = fbm(n, n, 5, 7, 7, 61, 0.55); tro = fbm(n, n, 24, 9, 5, 63, 0.6)
    save("plaster_n", normal((a*10+tro*5), 0.35)); save("plaster_c", np.dstack([0.93+0.06*(a-0.5)]*3), 512)
if want("smudge"):
    # What makes polish look handled: wipes, dust, fingerprints. Multiplies roughness.
    n = 1024; a = fbm(n, n, 4, 4, 6, 65, 0.6); w1 = np.zeros((n, n), np.float32)
    for k in range(260):
        cx, cy = rng.random(2)*n; r = rng.uniform(60, 260); s = rng.uniform(0, 6.28); e = s+rng.uniform(0.4, 1.8)
        cv2.ellipse(w1, (int(cx), int(cy)), (int(r), int(r*rng.uniform(0.5, 1))), rng.uniform(0, 180), math.degrees(s), math.degrees(e), float(rng.uniform(0.1, 0.5)), int(rng.uniform(1, 9)), cv2.LINE_AA)
    dust = (rng.random((n, n)) > 0.9985).astype(np.float32); dust = wrapblur(dust, 1.0)*4
    save("smudge_r", np.clip(0.42+0.5*(a-0.5)+wrapblur(w1, 2.2)*0.35+dust*0.5, 0, 1))
if want("brass"):
    n = 1024; b = cv2.GaussianBlur(rng.random((n, n)).astype(np.float32), (0, 0), sigmaX=60, sigmaY=0.6); b = (b-b.mean())/b.std()
    a = fbm(n, n, 4, 4, 6, 67, 0.6)
    save("brass_r", np.clip(0.27+0.035*b+0.18*(a-0.5), 0.05, 1), 512)
