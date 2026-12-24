"""Everything alive on the other side of the undersea lounge's glass, and what it grows on.

  python undersea/life.py <work>         -> life.npz (pack-life.mjs turns it into public/undersea/life.bin)

All of it is grown here from numbers: a coral is a few rules and a seed. Axes are
the browser's (x along the gallery, y up, -z out through the glass). Each shape
carries, a point: place, how freely it moves, normal, colour, and how much open
water it can see (AO, traced here so the browser need not).
"""
import sys, math, os
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
WORK = sys.argv[1]; OUT = {}; NAMES = []
R0 = np.random.default_rng(12)
P_ = np.random.default_rng(5).permutation(256); P_ = np.concatenate([P_, P_, P_]); G_ = np.random.default_rng(6).normal(size=(256, 3)); G_ /= np.linalg.norm(G_, axis=1)[:, None]
def noise(p):
    """Gradient noise, about -1 to 1."""
    p = np.asarray(p, float); i = np.floor(p).astype(int); f = p-i; i &= 255; u = f*f*f*(f*(f*6-15)+10); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                g = G_[P_[P_[P_[i[..., 0]+dx]+i[..., 1]+dy]+i[..., 2]+dz]]; d = f-np.array((dx, dy, dz)); w = (u[..., 0] if dx else 1-u[..., 0])*(u[..., 1] if dy else 1-u[..., 1])*(u[..., 2] if dz else 1-u[..., 2]); r = r+w*(g*d).sum(-1)
    return r*1.7
def fbm(p, n=4): p = np.asarray(p, float); return sum(noise(p*2**k+k*7.3)*.5**k for k in range(n))
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
hx = lambda s: np.array([(lambda c: c/12.92 if c < .04045 else ((c+.055)/1.055)**2.4)(int(s[i:i+2], 16)/255) for i in (0, 2, 4)])
net = lambda a: np.stack(np.broadcast_arrays(*a), -1)
mix = lambda a, b, t: np.asarray(a)*(1-np.asarray(t)[..., None])+np.asarray(b)*np.asarray(t)[..., None]

class Shape:
    def __init__(s): s.v, s.f, s.c, s.w, s.n = [], [], [], [], 0
    def add(s, v, f, c, w=0.):
        v = np.asarray(v, float).reshape(-1, 3); k = len(v); s.v.append(v); s.f.append(np.asarray(f, int).reshape(-1, 3)+s.n); s.c.append(np.broadcast_to(np.asarray(c, float), (k, 3)).copy()); s.w.append(np.broadcast_to(np.asarray(w, float), (k,)).copy()); s.n += k; return s
    def grid(s, P, c, w=0., wrap=False, flip=None):
        """A net of points [i, j]; wrap joins the last j to the first. Left alone it faces outwards if wrapped, upwards if not."""
        a, b = P.shape[:2]; i, j = np.meshgrid(np.arange(a-1), np.arange(b if wrap else b-1), indexing="ij"); i, j = i.ravel(), j.ravel(); k = (j+1) % b; q = [i*b+j, i*b+k, (i+1)*b+k, (i+1)*b+j]
        f = np.concatenate([np.stack([q[0], q[2], q[1]], 1), np.stack([q[0], q[3], q[2]], 1)]); V = P.reshape(-1, 3)
        if flip is None: e = V-V.mean(0); A = np.cross(e[f[:, 1]]-e[f[:, 0]], e[f[:, 2]]-e[f[:, 0]]); flip = (e[f[:, 0]]*A).sum() < 0 if wrap else A[:, 1].sum() < 0
        if flip == 'down': A = np.cross(V[f[:, 1]]-V[f[:, 0]], V[f[:, 2]]-V[f[:, 0]]); flip = A[:, 1].sum() > 0
        f = f[:, ::-1] if flip else f
        cc = np.asarray(c, float); return s.add(P.reshape(-1, 3), f, cc.reshape(-1, 3) if cc.ndim == 3 else c, np.asarray(w).ravel() if np.ndim(w) == 2 else w)
    def tube(s, p, r, c, n=6, w=0., cap=True, start=0.):
        """A round thing along points p with radii r. The end is a dome."""
        p = np.asarray(p, float); r = np.broadcast_to(np.asarray(r, float), (len(p),)).copy(); c = np.asarray(c, float); w = np.broadcast_to(np.asarray(w, float), (len(p),)).copy(); c = np.broadcast_to(c, (len(p), 3)).copy()
        if cap:
            d = p[-1]-p[-2]; d /= max(np.linalg.norm(d), 1e-9); p = np.concatenate([p, [p[-1]+d*r[-1]*.6, p[-1]+d*r[-1]*.95]]); r = np.concatenate([r, [r[-1]*.72, r[-1]*.05]]); c = np.concatenate([c, c[-1:], c[-1:]]); w = np.concatenate([w, w[-1:], w[-1:]])
        t = np.gradient(p, axis=0); t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]; u = np.cross(t[0], (0, 0, 1) if abs(t[0][2]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); U = []
        for k in range(len(p)): u = u-t[k]*(u@t[k]); u /= max(np.linalg.norm(u), 1e-9); U.append(u)
        U = np.array(U); B = np.cross(t, U); a = np.arange(n)*2*math.pi/n+start; P = p[:, None]+r[:, None, None]*(U[:, None]*np.cos(a)[None, :, None]+B[:, None]*np.sin(a)[None, :, None])
        return s.grid(P, np.repeat(c[:, None], n, 1), np.repeat(w[:, None], n, 1), wrap=True)
    def done(s): return np.concatenate(s.v), np.concatenate(s.f), np.concatenate(s.c), np.concatenate(s.w)

def normals(v, f):
    n = np.zeros_like(v); a = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); [np.add.at(n, f[:, k], a) for k in range(3)]; return n/np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
D_ = R0.normal(size=(28, 3)); D_ /= np.linalg.norm(D_, axis=1)[:, None]
def seen(v, f, n, far, ground=None):
    """How much open water each point looks out on."""
    t = BVHTree.FromPolygons([Vector(q) for q in v], [tuple(map(int, q)) for q in f]); o = np.empty(len(v)); size = np.ptp(v, axis=0).max()
    for i in range(len(v)):
        p = v[i]+n[i]*size*.004; hit = 0.; k = 0.
        for d in D_:
            d = d if d@n[i] > 0 else -d; c = d@n[i]; k += c
            if ground is not None and d[1] < 0 and (ground-p[1])/d[1] < far: hit += c*.75; continue
            h = t.ray_cast(Vector(p), Vector(d), far)
            if h[0] is not None: hit += c*(1-.35*h[3]/far)
        o[i] = 1-hit/k
    return o
def keep(name, shape, far=None, ground=0., smooth=True, ao=None):
    v, f, c, w = shape.done(); a = np.linalg.norm(np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]), axis=1); f = f[a > 1e-12]; n = normals(v, f); size = np.ptp(v, axis=0).max()
    o = np.ones(len(v)) if ao == 0 else seen(v, f, n, far or size*.6, ground); OUT[name+"_v"] = np.concatenate([v, w[:, None], n, np.clip(c, 0, 1), o[:, None]], 1).astype(np.float32); OUT[name+"_f"] = f.astype(np.uint32); NAMES.append(name); print(name, len(v), "points", len(f), "triangles", "ao %.2f" % o.mean(), flush=True)

def dome(nu, nv, lo=-.25):
    """Directions over a ball from the top down to lo, evenly spread."""
    t = np.linspace(0, math.acos(lo), nu)[:, None]; a = np.arange(nv)[None]*2*math.pi/nv; return net([np.sin(t)*np.cos(a), np.repeat(np.cos(t), nv, 1), np.sin(t)*np.sin(a)])

def brain(seed):
    d = dome(56, 110); q = d*2.0+seed*9.1; warp = net([noise(q), noise(q+31), noise(q+57)])*.55; m = noise(d*6.6+warp*1.5+seed); g = 1-ss(.0, .20, np.abs(m)); lump = 1+.13*noise(d*1.4+seed*3)
    r = .5*lump*(1+.045*(1-g)); P = d*r[..., None]*np.array((1.1, .78, 1.0)); P[..., 1] += .06; return Shape().grid(P, mix(hx("8a8a4a"), hx("3a4a26"), g*.9), 0, wrap=True)
def staghorn(seed, colour, tip, n0=13, thick=.026):
    r = np.random.default_rng(seed); s = Shape()
    def arm(p, d, l, rad, depth):
        k = 4 if depth else 5; q = [p]; e = d.copy()
        for _ in range(k-1): e = e+r.normal(size=3)*.13+np.array((0, .10, 0)); e /= np.linalg.norm(e); q.append(q[-1]+e*l/(k-1))
        q = np.array(q); last = depth >= 2; s.tube(q, np.linspace(rad, rad*(.42 if last else .8), k), mix(colour, tip, np.linspace(0, 1, k)**3 if last else np.zeros(k)), n=5 if depth else 6)
        if not last:
            for _ in range(r.integers(2, 4)): i = r.integers(1, k); b = e+r.normal(size=3)*.75+np.array((0, .25, 0)); b /= np.linalg.norm(b); arm(q[i], b, l*r.uniform(.62, .85), rad*.74, depth+1)
    for i in range(n0): a = r.uniform(0, 2*math.pi); t = r.uniform(.15, 1.15); arm(np.array((math.cos(a)*r.uniform(0, .20), -.05, math.sin(a)*r.uniform(0, .20))), np.array((math.cos(a)*math.sin(t), math.cos(t), math.sin(a)*math.sin(t))), r.uniform(.22, .34), thick, 0)
    return s
def table(seed):
    r = np.random.default_rng(seed); s = Shape(); s.tube([(0, -.1, 0), (.02, .1, 0), (.03, .22, .01), (.02, .30, 0)], [.13, .08, .09, .20], hx("5d5a45"), n=12, cap=False); nu, nv = 13, 60; a = np.arange(nv)*2*math.pi/nv; edge = .62+.10*noise(np.stack([np.cos(a)*1.6+seed, np.sin(a)*1.6, a*0], 1))
    for top in (1, 0): u = np.linspace(.0, 1, nu)[:, None]; x, z = u*edge*np.cos(a), u*edge*np.sin(a); y = .30+.06*u**2+.03*noise(net([x*3, x*0+seed, z*3]))+(.022 if top else -.012*(1-u)); s.grid(net([x, y, z]), hx("c9b98a") if top else hx("4a4634"), 0, wrap=True, flip=not top)
    for _ in range(330): q = math.sqrt(r.uniform(0, 1))*.98; b = r.uniform(0, 2*math.pi); e = np.interp(b, a, edge)*q; p = np.array((e*math.cos(b), .315+.06*q*q+.03*float(noise(np.array((e*math.cos(b)*3, seed, e*math.sin(b)*3)))), e*math.sin(b))); d = np.array((math.cos(b)*q*.5, 1, math.sin(b)*q*.5))+r.normal(size=3)*.18; h = r.uniform(.035, .07); s.tube([p, p+d*h*.6, p+d*h], [.013, .012, .008], [hx("c0b080"), hx("d2c496"), hx("f2e9d2")], n=4)
    return s
def fan(seed, colour):
    """A sea fan: one trunk that keeps forking, all in one plane, standing across the current."""
    r = np.random.default_rng(seed); s = Shape(); tips = [(np.array((0., 0.)), math.pi/2, .021, 0)]; made = []
    while tips:
        p, a, rad, g = tips.pop(0); q = [p]; l = r.uniform(.045, .08)*(1.3 if g < 3 else 1)
        for _ in range(2): a += r.normal()*.10+(math.pi/2-a)*.05; q.append(q[-1]+np.array((math.cos(a), math.sin(a)))*l/2)
        e = q[-1]
        if np.hypot(e[0]*1.0, (e[1]-.48)/1.05) > .56 and g > 3: continue
        if any(np.hypot(*(e-m)) < .0165 for m in made): continue
        made.append(e); P = [(x, y, .035*math.sin(x*4+seed)+.02*math.sin(y*7)) for x, y in q]; h = np.clip(np.array([y for _, y in q])/1.0, 0, 1); s.tube(P, [rad, rad*.95, rad*.88], mix(colour*.7, colour, h), n=3, w=h**1.5*.9, cap=False)
        for k in (-1, 1): tips.append((e, a+k*r.uniform(.24, .55), max(rad*.80, .0035), g+1))
        if len(made) > 900: break
    return s
def anemone(seed, colour, tip):
    r = np.random.default_rng(seed); s = Shape(); d = dome(8, 20, 0); s.grid(d*np.array((.17, .10, .17))+np.array((0, -.02, 0)), colour*.5, 0, wrap=True)
    for i in range(150):
        q = math.sqrt((i+.5)/150); a = i*2.39996; p = np.array((math.cos(a)*q*.16, .075*math.sqrt(max(0, 1-q*q)), math.sin(a)*q*.16)); o = np.array((math.cos(a)*q, 1.05-q*.55, math.sin(a)*q))+r.normal(size=3)*.18; l = r.uniform(.13, .21); P = [p]
        for k in range(4): o = o+r.normal(size=3)*.16+np.array((math.cos(a), -.18*k*q, math.sin(a)))*.12; o /= np.linalg.norm(o); P.append(P[-1]+o*l/4)
        s.tube(P, [.011, .010, .009, .009, .0125], [colour*.45, colour*.8, colour, colour*1.1, tip], n=5, w=np.array((0, .12, .35, .65, 1.)))
    return s
def tubes(seed, colour, n=7, tall=.55):
    r = np.random.default_rng(seed); s = Shape()
    for i in range(n):
        a = i*2.4+r.uniform(0, .5); q = .055*math.sqrt(i)*1.35; h = tall*r.uniform(.5, 1); lean = np.array((math.cos(a)*q*.9, 0, math.sin(a)*q*.9)); k = np.linspace(0, 1, 9)[:, None]; P = np.array((math.cos(a)*q, -.05, math.sin(a)*q))+k*np.array((0, h, 0))+k**1.5*lean; rad = .036+.018*k[:, 0]+.005*np.sin(k[:, 0]*17+i); s.tube(P, rad, mix(colour*.55, colour, k[:, 0]), n=12, cap=False, w=k[:, 0]**2*.08)
        m = P[-1]; ax = (P[-1]-P[-2])/np.linalg.norm(P[-1]-P[-2]); ring = [(1.0, 0), (.93, .006), (.80, .0), (.68, -.03), (.6, -.12), (.5, -.22)]; aa = np.arange(12)*2*math.pi/12; s.grid(np.array([[m+ax*y+np.array((math.cos(b)*rad[-1]*f, 0, math.sin(b)*rad[-1]*f)) for b in aa] for f, y in ring]), np.repeat(np.array([colour*1.1, colour*1.15, colour*.7, colour*.3, colour*.1, colour*.04])[:, None], 12, 1), .08, wrap=True, flip=False)
    return s
def fingers(seed, colour, n=26, tall=.42, fat=.045, w=0., tip=None):
    r = np.random.default_rng(seed); s = Shape(); d = dome(6, 14, 0); s.grid(d*np.array((.26, .09, .26))-np.array((0, .02, 0)), colour*.5, 0, wrap=True)
    for i in range(n):
        q = math.sqrt((i+.5)/n); a = i*2.39996; l = tall*(1-.45*q*q)*r.uniform(.7, 1.1); p = np.array((math.cos(a)*q*.23, .0, math.sin(a)*q*.23)); o = np.array((math.cos(a)*q*.65, 1, math.sin(a)*q*.65))+r.normal(size=3)*.12; P = [p]
        for k in range(5): o = o+r.normal(size=3)*.10; o /= np.linalg.norm(o); P.append(P[-1]+o*l/5)
        t = np.linspace(0, 1, 6); s.tube(P, fat*(.75+.25*np.sin(t*7+i))*(1-.1*t), mix(colour*.6, colour if tip is None else tip, t), n=7, w=t**1.6*w)
    return s
def cabbage(seed, colour):
    r = np.random.default_rng(seed); s = Shape()
    for i in range(9):
        a0 = i*2.4; q = .05+.045*i; nu, nv = 9, 26; b = np.linspace(-1.05, 1.05, nv); u = np.linspace(0, 1, nu)[:, None]; R = q*.35+u*(.16+.030*i); wav = .035*u**1.5*np.sin(b*9+i*2)+.02*u*noise(net([u*3+i, b[None]*3+u*0, u*0])); lift = .06+u*(.34-.022*i)-.05*u*u; A = a0+b; P = net([(R+wav)*np.cos(A), lift+wav*.6-.05, (R+wav)*np.sin(A)]); c = mix(colour*.35, colour, np.repeat(u, nv, 1)**.8); c = mix(c, np.array((.95, .92, .78)), np.repeat(ss(.86, 1, u), nv, 1)*.6)
        s.grid(P, c, 0); s.grid(P-net([np.cos(A)*.008+u*0, u*0+.009, np.sin(A)*.008+u*0]), c*.6, 0, flip="down")
    return s
def barrel(seed):
    s = Shape(); nu, nv = 15, 96; a = np.arange(nv)*2*math.pi/nv; u = np.linspace(0, 1, nu)[:, None]; rid = .022*np.abs(np.sin(a*12+2*noise(net([u*2+seed, np.cos(a)[None]+u*0, np.sin(a)[None]+u*0])))); R = .20+.16*np.sin(u*2.2+.2)+rid; y = u*.62-.05+.015*np.sin(a*5); c = mix(hx("4b2c33"), hx("9a5f5c"), np.clip(rid/.022, 0, 1)*.8+u*.2); s.grid(net([R*np.cos(a), y+R*0, R*np.sin(a)]), c, 0, wrap=True)
    e = R[-1]; s.grid(np.array([np.stack([e*f*np.cos(a), y[-1]+h, e*f*np.sin(a)], 1) for f, h in ((1, 0), (.93, .012), (.82, .0), (.72, -.08), (.6, -.24), (.4, -.36))]), np.repeat(np.array([hx("a8706a"), hx("b07a72"), hx("6a3a3c"), hx("3a1e22"), hx("140a0c"), hx("060304")])[:, None], nv, 1), 0, wrap=True, flip=False); return s
def whips(seed, colour, n=16, tall=1.3):
    r = np.random.default_rng(seed); s = Shape()
    for i in range(n):
        a = r.uniform(0, 6.283); q = r.uniform(0, .13); P = [np.array((math.cos(a)*q, -.05, math.sin(a)*q))]; o = np.array((math.cos(a)*.3, 1, math.sin(a)*.3))+r.normal(size=3)*.1; h = tall*r.uniform(.45, 1)
        for k in range(8): o = o+r.normal(size=3)*.11; o /= np.linalg.norm(o); P.append(P[-1]+o*h/8)
        t = np.linspace(0, 1, 9); s.tube(P, .011*(1-.5*t), mix(colour*.5, colour, t), n=5, w=t**1.7*h/tall*1.6)
    return s
def star(seed, colour, tip):
    """A feather star: arms like ferns, curling up out of one foot."""
    r = np.random.default_rng(seed); s = Shape()
    for i in range(18):
        a = i*2*math.pi/18+r.normal()*.07; k = np.linspace(0, 1, 15); reach = .22*r.uniform(.8, 1.1); x = reach*np.sin(k*1.9)*1.05; y = .02+.21*k**1.4+.05*np.sin(k*4+i); P = np.stack([x*math.cos(a), y, x*math.sin(a)], 1); s.tube(P, .0045*(1-.6*k), mix(colour*.4, colour, k), n=3, w=k*.55); side = np.array((-math.sin(a), 0, math.cos(a))); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
        for j in range(1, 15):
            for g in (-1, 1): l = .045*math.sin(min(1, k[j]*1.25+.12)*2.6); e = P[j]+side*g*l+t[j]*l*.55; q = t[j]*.0042; c = mix(colour, tip, np.array(k[j])); s.add([P[j]-q, P[j]+q, e], [[0, 1, 2]], [c*.6, c*.6, tip], k[j]*.55)
    return s
def rock(seed):
    d = dome(34, 60, -.6); q = d*1.3+seed*5.7; r = .5*(1+.42*fbm(q, 5)+.12*np.abs(noise(d*5+seed))); P = d*r[..., None]*np.array((1.15, .75, 1.0)); h = fbm(d*3+seed, 3); c = mix(hx("5e5647"), hx("7c5868"), ss(.0, .5, h)*.8); c = mix(c, hx("4e5a34"), ss(-.1, -.5, h)*.8); return Shape().grid(P, c, 0, wrap=True)

# ---- The humpback. 13 metres, head towards +x, belly down, built ring by ring from how one is shaped.
def whale():
    s = Shape(); S = np.array((0, .02, .05, .10, .17, .25, .34, .43, .52, .61, .70, .78, .85, .905, .95, 1.0)); f = lambda *a: np.interp(np.linspace(0, 1, 150)**.92, S, a)
    from numpy import pi
    k = lambda y: np.convolve(np.pad(y, 4, mode="edge"), np.array((1, 3, 6, 8, 9, 8, 6, 3, 1))/45., mode="valid")
    top, bot, wid, x = k(f(.05, .20, .30, .40, .58, .80, .97, 1.03, .98, .86, .70, .54, .40, .30, .23, .12)), k(f(.10, .32, .55, .82, 1.12, 1.32, 1.36, 1.22, 1.02, .82, .64, .49, .37, .28, .20, .10)), k(f(.12, .42, .66, .86, 1.08, 1.28, 1.36, 1.28, 1.10, .88, .66, .46, .30, .20, .15, .10)), None; u = np.linspace(0, 1, 150)**.92; x = 6.2-12.0*u; cy = k(f(.02, .02, .04, .06, .08, .08, .06, .04, .05, .09, .14, .18, .21, .23, .24, .24)); nv = 176; J = nv/112; a = np.arange(nv)*2*pi/nv   # 0 is the top
    ca, sa = np.cos(a), np.sin(a); U = u[:, None]; e = 1-.22*ss(.30, .02, U); y = np.where(ca > 0, top[:, None]*np.abs(ca)**e, -bot[:, None]*np.abs(ca)**.92); z = wid[:, None]*np.sign(sa)*np.abs(sa)**(.86+.1*U)
    hump = .30*np.exp(-((U-.635)/.030)**2)*np.exp(-(a_:=np.minimum(a, 2*pi-a))**2/.030)+.10*np.exp(-((U-.60)/.055)**2)*np.exp(-a_**2/.06); y = y+hump
    knuckle = .035*np.maximum(0, np.sin(U*150))*ss(.66, .72, U)*ss(.93, .86, U)*np.exp(-a_**2/.03); y = y+knuckle
    # Throat pleats, from the chin to the navel, and the long line of the mouth.
    ang = np.pi-a_; pleat = ss(.045, .09, U)*ss(.56, .47, U)*ss(1.42, 1.2, ang); groove = pleat*(.5+.5*np.cos(ang*36))**2.2; mouth = np.exp(-((ang-1.62-.40*np.sin(np.clip(U/.24, 0, 1)*1.5)+.2)/.040)**2)*ss(.262, .235, U)*ss(.0, .02, U); r = 1-.050*groove-.075*mouth+.035*ss(1.7, 1.45, ang)*ss(.25, .12, U)*ss(.01, .05, U); P = net([np.repeat(x[:, None], nv, 1), cy[:, None]+y*r, z*r])
    P[..., 0] += .35*ss(.03, .0, U)*np.cos(ang)*.4
    for i, q in enumerate((.05, .55, .85)): m = P[3].mean(0)+np.array((.17-.05*i*i, 0, 0)); P[i] = m+(P[3]-P[3].mean(0))*np.array((.2, 1, 1))*q
    n1, n2 = fbm(P*np.array((.5, .9, .9))+3, 4), fbm(P*2.3+9, 4); back = np.repeat(hx("1d272c")[None], 150, 0)[:, None]+0*P; c = mix(back, hx("36444a"), ss(-.1, .7, n1)*.6); pale = ss(1.15, .55, ang+n1*.45+n2*.22)*ss(.02, .10, U)*ss(.80, .55, U+n1*.1); c = mix(c, hx("b9bdb6"), pale*.86); c = c*(1-.62*groove*(.5+.5*pale))[..., None]*(1-.55*mouth)[..., None]
    scar = ss(.90, .97, 1-np.abs(noise(P*np.array((.8, 3.2, 3.2))+40)))*.35*ss(.0, .4, n1+.3); c = mix(c, hx("77868a"), scar); s.grid(P, c, 0, wrap=True)
    r = np.random.default_rng(3)
    def bump(i, j, h, col, rad=.05): j = round(j*J) % nv; p = P[i, j]; q = np.array((0, y[i, j], z[i, j])); q /= np.linalg.norm(q)+1e-9; s.tube([p-q*.02, p+q*h*.5, p+q*h], [rad, rad*.8, rad*.42], col, n=7)
    for i in range(4, 36, 5):   # tubercles: one hair each, in rows
        for j in (0, 5, -5, 9, -9, 13, -13): bump(i+r.integers(-1, 2), j+r.integers(-1, 2), .032, hx("2b373c"), .055)
        for j in (40, -40, 44, -44): bump(i, j, .04, hx("39464a"), .05)
    for i, j, m in ((3, 56, 26), (6, 51, 14), (6, -51, 14), (9, 20, 10), (100, 0, 12)):   # barnacles
        for _ in range(m): bump(min(148, max(1, i+r.integers(-3, 5))), j+r.integers(-6, 7), r.uniform(.02, .05), hx("c9c5b2")*r.uniform(.6, 1), r.uniform(.018, .04))
    for g in (-1, 1): e = np.array((3.42, -.34, g*1.055)); s.tube([e, e+np.array((0, 0, g*.05)), e+np.array((.0, .0, g*.075))], [.085, .062, .03], [hx("2b373c"), hx("0a0c0d"), hx("050607")], n=10)
    def wing(root, span, sweep, chord, thick, col, under, knobs, w, up):
        """A flipper or half a fluke. span and sweep are directions, chord by place along it."""
        nu, nc = 40, 18; t = np.linspace(0, 1, nu); th = np.arange(nc)*2*pi/nc; C = np.interp(t, *chord); L = np.linalg.norm(span); q = root+t[:, None]*span+(t**1.6)[:, None]*sweep; fw = np.array((1., 0, 0)); nrm = np.cross(span/L, fw); nrm /= np.linalg.norm(nrm); nrm *= np.sign(nrm[1])*1.; lead = knobs*np.abs(np.sin(t*pi*9))**.7*C*ss(.05, .2, t); px = np.cos(th); py = np.sin(th)*(.5+.5*np.cos(np.clip((1-px)/2, 0, 1)*pi)*.6+.2)
        Q = q[:, None]+fw*(C[:, None]*(.5*px+.0)+lead[:, None]*np.maximum(px, 0))[..., None]+nrm*(thick*C[:, None]*py)[..., None]; h = fbm(Q*1.9+span[2], 4); k = (np.sin(th) > 0)[None]*np.ones((nu, 1)); c = mix(mix(np.asarray(under)+0*Q, hx("59676b"), ss(.25, .6, h)*.8), mix(np.asarray(col)+0*Q, hx("a9b0ac"), ss(.1, .5, h)*(.65 if up else .25)), k); W = np.repeat((w*t**1.3)[:, None], nc, 1); s.grid(Q, c, W, wrap=True)
    for g in (-1, 1):
        wing(np.array((2.55, -.55, g*1.02)), np.array((-1.35, -1.55, g*3.35)), np.array((-.75, .35, 0)), ((0, .12, .35, .7, .92, 1), (.82, 1.02, .98, .72, .42, .08)), .15, hx("27343a"), hx("c4c8c2"), .10, .5, True)
        wing(np.array((-5.55, .25, g*.02)), np.array((-.35, .02, g*2.15)), np.array((-.62, 0, 0)), ((0, .2, .5, .8, 1), (1.05, 1.08, .82, .46, .05)), .10, hx("1f2a2f"), hx("aab0ab"), .025, 0, False)
    return s
# ---- A green turtle, 1.1 metres.
def turtle():
    s = Shape(); d = dome(26, 44, -.55); P = d*np.array((.52, .20, .42))*np.array((1, 1, 1)); P[..., 1] *= np.where(P[..., 1] > 0, 1, .55); P[..., 2] *= 1-.18*(P[..., 0] < 0)*np.abs(P[..., 0])/.52; X, Z = P[..., 0], P[..., 2]
    cell = np.minimum(np.abs(np.sin(X*9.5)), np.abs(np.sin((np.abs(Z)-.085)*np.where(np.abs(Z) > .085, 9.2, 40)+.0))); lines = ss(.16, .03, cell)*(d[..., 1] > .12); h = fbm(P*9, 4); c = mix(mix(hx("4a3a1e"), hx("8a6a30"), ss(-.4, .5, h+np.sin(X*40)*.2)), hx("1c160c"), lines*.8); c = mix(c, hx("c9b988"), ss(.05, -.1, d[..., 1])*.9); s.grid(P*(1-.018*lines)[..., None], c, 0, wrap=True)
    skin, pale = hx("5c5a3a"), hx("b5a878"); s.tube([(.44, .0, 0), (.52, .03, 0), (.60, .06, 0), (.68, .075, 0), (.75, .065, 0), (.79, .045, 0)], [.085, .078, .082, .088, .062, .03], [pale*.8, skin, skin, skin, skin*.9, skin*.7], n=14)
    for g in (-1, 1): s.tube([(.70, .092, g*.060), (.70, .094, g*.082)], [.018, .012], hx("0a0a08"), n=8)
    def flip(root, pts, ch, w):
        t = np.linspace(0, 1, 18); q = np.stack([np.interp(t, np.linspace(0, 1, len(pts)), [p[i] for p in pts]) for i in range(3)], 1)+root; C = np.interp(t, np.linspace(0, 1, len(ch)), ch); th = np.arange(12)*2*math.pi/12; Q = q[:, None]+np.array((1., 0, 0))*(C[:, None]*np.cos(th)*.5)[..., None]+np.array((0, 1., 0))*(C[:, None]*np.sin(th)*.10+.004)[..., None]; m = ss(.05, .3, np.abs(noise(Q*24))); s.grid(Q, mix(pale, skin*.75, m), np.repeat((w*t**1.2)[:, None], 12, 1), wrap=True)
    for g in (-1, 1): flip(np.array((.34, -.02, g*.26)), [(0, 0, 0), (.06, 0, g*.20), (.0, 0, g*.42), (-.20, 0, g*.66)], (.17, .20, .17, .11, .02), .8); flip(np.array((-.36, -.02, g*.20)), [(0, 0, 0), (-.12, 0, g*.10), (-.27, 0, g*.17)], (.13, .15, .12, .03), .35)
    return s
def fish(kind):
    """Nose to +x, one unit long. The shader paints it."""
    s = Shape(); deep = {"swift": .135, "disc": .30, "dart": .19}[kind]; u = np.linspace(0, 1, 13); h = deep*np.interp(u, (0, .06, .2, .4, .65, .85, 1), (.06, .42, .85, 1, .72, .30, .20)); w = np.minimum(h*.55, .075); x = .5-u*.80; a = np.arange(10)*2*math.pi/10; P = net([np.repeat(x[:, None], 10, 1), h[:, None]*np.cos(a), w[:, None]*np.sin(a)]); s.grid(P, (1, 1, 1), 0, wrap=True)
    def fin(p): p = np.array(p, float); s.add(p, [[0, i, i+1] for i in range(1, len(p)-1)], (1, 1, 1), .6)
    e = deep; fin([(-.27, 0, 0), (-.50, .17+e*.2, 0), (-.40, .03, 0), (-.40, -.03, 0), (-.50, -.17-e*.2, 0)]); fin([(.16, e*.86, 0), (.06, e*1.16, 0), (-.12, e*1.08, 0), (-.22, e*.56, 0)]); fin([(-.02, -e*.84, 0), (-.11, -e*1.14, 0), (-.21, -e*.50, 0)])
    for g in (-1, 1): fin([(.20, -e*.18, g*.066), (.05, -e*.05, g*.15), (.04, -e*.42, g*.13)])
    return s

# ---- The sea floor: a gully beside the gallery, and the reef climbing away from it.
def ground(x, z):
    d = -z; h = -2.1+3.1*ss(5.5, 21, d+2.2*noise(np.stack([x*.09, x*0+3, z*.09], -1)))+1.2*ss(20, 40, d); q = np.stack([x, x*0, z], -1)
    for bx, bz, r, t in BOMMIES: k = np.hypot((x-bx)/r, (z-bz)/r/.85); h = h+t*(1-ss(.35, 1.05, k+.16*noise(q*.55+bx)))
    return h+.34*fbm(q*.42, 4)*ss(3.6, 6.5, d)+.07*np.abs(noise(q*2.1))
BOMMIES = [(-8.5, -8.0, 2.7, 2.9), (-2.4, -9.6, 2.2, 2.0), (3.6, -7.6, 2.1, 2.5), (9.6, -9.4, 3.1, 3.7), (-15.5, -12, 4.2, 4.6), (17.5, -13.5, 4.6, 5.0), (.8, -16.5, 3.4, 2.6), (-6.5, -19, 4.0, 3.4), (9, -20, 3.8, 3.0), (-26, -17, 6, 6.0), (29, -20, 6, 6.5)]
def floor():
    nx, nz = 230, 120; x = np.linspace(-1, 1, nx); x = 48*(.42*x+.58*x**3); z = -(3.3+42*np.linspace(0, 1, nz)**1.9); X, Z = np.meshgrid(x, z); H = ground(X, Z); P = net([X, H, Z]); q = net([X, X*0, Z]); n = fbm(q*.5+20, 5); m = noise(q*1.7+4); dx = np.gradient(H, axis=1)/np.gradient(x)[None]; dz = np.gradient(H, axis=0)/np.gradient(z)[:, None]; steep = np.hypot(dx, dz); sand = ss(.7, .3, steep)*ss(.5, -.6, H+n*.8)
    c = mix(hx("6b5d4c")+0*P, hx("8a5a6e"), ss(.05, .5, n)*.75); c = mix(c, hx("55613a"), ss(-.0, -.5, n)*.75); c = mix(c, hx("a08a6a"), ss(.2, .6, m)*.35); c = mix(c, hx("d8cdb0"), sand); low = H-np.minimum.reduce([np.roll(H, k, 1) for k in (-6, 6)]+[np.roll(H, k, 0) for k in (-4, 4)]); ao = np.clip(.72+.5*low, .35, 1); s = Shape().grid(P, c, 0); v, f, c, w = s.done(); OUT["floor_v"] = np.concatenate([v, w[:, None], normals(v, f), np.clip(c, 0, 1), ao.reshape(-1, 1)], 1).astype(np.float32); OUT["floor_f"] = f.astype(np.uint32); NAMES.append("floor"); print("floor", len(v), "up", normals(v, f)[:, 1].mean())

W_ = np.array((1., 1, 1)); keep("brain", brain(1)); keep("stag", staghorn(2, hx("8c7446"), hx("d6e4f2"))); keep("stagblue", staghorn(8, hx("4a5c86"), hx("a9b8ff"), 11, .023)); keep("table", table(3)); keep("fan", fan(4, hx("8e2f6e")), ground=None); keep("fanred", fan(9, hx("c8402a")), ground=None); keep("anemone", anemone(5, hx("9a7a52"), hx("e9b6d8"))); keep("tubes", tubes(6, hx("d9a22c"))); keep("tubesviolet", tubes(11, hx("7a4fa0"), 6, .5)); keep("fingers", fingers(7, hx("b08a4a"), tip=hx("e4d3a0"))); keep("soft", fingers(13, hx("c25a72"), 34, .36, .032, .35, hx("f2b4b4"))); keep("cabbage", cabbage(10, hx("a5ae62"))); keep("barrel", barrel(1)); keep("whips", whips(14, hx("c86a3a")), ground=None); keep("star", star(15, hx("c79a22"), hx("f3dc7a")), ground=None); keep("rock", rock(1)); keep("rock2", rock(5))
whale_ = whale(); keep("whale", whale_, far=2.2, ground=None); keep("turtle", turtle(), far=.4, ground=None); [keep(k, fish(k), ground=None, ao=0) for k in ("swift", "disc", "dart")]; floor()

# ---- Who grows where.
r = np.random.default_rng(77); KIND = ["brain", "stag", "stagblue", "table", "fan", "fanred", "anemone", "tubes", "tubesviolet", "fingers", "soft", "cabbage", "barrel", "whips", "star", "rock", "rock2"]
SIZE = dict(brain=(.6, 1.7), stag=(.9, 1.9), stagblue=(.9, 1.8), table=(1.0, 2.6), fan=(.8, 1.7), fanred=(.8, 1.6), anemone=(1.2, 2.2), tubes=(.9, 1.8), tubesviolet=(.9, 1.6), fingers=(.8, 1.8), soft=(.8, 1.7), cabbage=(.9, 2.0), barrel=(.9, 1.7), whips=(.7, 1.3), star=(1.0, 1.7), rock=(.7, 2.0), rock2=(.7, 2.0)); ODDS = dict(brain=1.0, stag=1.7, stagblue=1.2, table=1.0, fan=1.0, fanred=.9, anemone=1.0, tubes=.7, tubesviolet=.6, fingers=1.2, soft=1.5, cabbage=1.0, barrel=.4, whips=.6, star=.7, rock=.5, rock2=.5)
put = []; near = []
def slope(x, z): e = .12; a = [float(ground(np.array(x+q), np.array(z+w))) for q, w in ((0, 0), (e, 0), (-e, 0), (0, e), (0, -e))]; n = np.array(((a[2]-a[1])/(2*e), 1, (a[4]-a[3])/(2*e))); return a[0], n/np.linalg.norm(n)
tries = 0
while len(put) < 1250 and tries < 30000:
    tries += 1; d = 4.6+r.uniform(0, 1)**1.5*27; x = r.uniform(-1, 1)*(13+d*.95); z = -d; q = np.array((x, 0., z)); y, n = slope(x, z); patch = float(noise(q*.23+50)); dens = ss(-.9, .4, y+.5*patch)*.95+.05
    if r.uniform() > dens: continue
    p = np.array([ODDS[k]*math.exp(1.7*float(noise(q*.16+i*13.7))) for i, k in enumerate(KIND)]); steep = n[1] < .72
    if y < -1.4: p[[KIND.index(k) for k in ("fan", "fanred", "table", "soft", "star")]] *= .15
    if steep: p[[KIND.index(k) for k in ("fan", "fanred", "soft", "whips", "star")]] *= 2.4
    k = r.choice(len(KIND), p=p/p.sum()); lo, hi = SIZE[KIND[k]]; s = r.uniform(lo, hi)*(1+max(0, d-13)*.035); rad = s*(.42 if KIND[k] not in ("star", "whips", "anemone") else .2)
    if any((a-x)**2+(b-z)**2 < ((c+rad)*.62)**2 for a, b, c in near): continue
    near.append((x, z, rad)); up = n*(.75 if KIND[k] not in ("table", "fan", "fanred", "whips", "tubes", "tubesviolet", "barrel") else .25)+np.array((0, 1, 0))*.5; up /= np.linalg.norm(up); yaw = r.uniform(0, 6.283) if "fan" not in KIND[k] else r.normal()*.5
    a = np.cross((0, 1, 0), up); sn = np.linalg.norm(a); t = math.acos(np.clip(up[1], -1, 1)); a = a/sn if sn > 1e-6 else np.array((1., 0, 0)); q1 = np.array((*(a*math.sin(t/2)), math.cos(t/2))); q2 = np.array((0, math.sin(yaw/2), 0, math.cos(yaw/2))); v1, w1, v2, w2 = q1[:3], q1[3], q2[:3], q2[3]; Q = np.array((*(w1*v2+w2*v1+np.cross(v1, v2)), w1*w2-v1@v2)); put.append((k, x, y-.03*s, z, s, *Q, r.uniform()))
put = np.array(put, np.float32); put = put[np.lexsort((-put[:, 3],))]; OUT["put"] = put; OUT["kinds"] = np.array(KIND); OUT["names"] = np.array(NAMES); print("reef", len(put), {k: int((put[:, 0] == i).sum()) for i, k in enumerate(KIND)})
np.savez(f"{WORK}/life.npz", **OUT)
