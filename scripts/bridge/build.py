"""Builds the Life Star's bridge in Blender: the curved window, the three consoles,
the living walls, the glass floor over the Earth.

  python build.py <work dir>          -> <work>/bridge.blend, mats.json

Blender axes, metres: -X is the window and the Earth, +X the back wall and the
door to the Command Center, +Y the right hand side looking out, z up. The room
is a horseshoe: a front wall curved round CX (radius RF), straight sides at
y = +-YW, the back at XB. Nothing is downloaded.

Each object carries  mat, lmw (lightmap share, 0 = none) and atlas (shell/things),
exactly as the lounge's builder does, so prep/bake/encode/pack treat it the same.
"""
import bpy, bmesh, sys, os, math, json, random
import numpy as np
from mathutils import Vector, Matrix, noise as mn
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import M, hx, mat, obj, mesh, boxuv, box, harden, lathe, rnd, frames, sweep, se, tube, rx, subsurf, bump, G, xform, ALL, LIGHTS, light
WORK = sys.argv[-1]; os.makedirs(WORK, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene; kit.COL = SC.collection; kit.TEX = f"{WORK}/tex"
random.seed(7); rs = np.random.default_rng(7); kit.rs = rs
PI = math.pi
import time; T0 = time.time()
def T(n): print(f"{time.time()-T0:6.1f}s {n}", flush=True)

CX, RF, YW, XB = 2.0, 6.6, 4.1, 4.4      # the front arc's centre and radius, half width, back wall
ZS, ZC = 3.0, 3.25                      # top of the curved wall, the ceiling
ZW0, ZW1, RC = 0.80, 2.78, 0.24         # the window panes: sill, head, corner radius
TH = math.asin(YW/RF)                   # the arc's half angle (38.4 degrees)
TP = math.radians(34.0)                 # the glass spans +-TP; beyond it, solid corners
def arcx(y, r=RF): return CX-math.sqrt(max(r*r-y*y, 0))
def onarc(t, r=RF): return (CX-r*math.cos(t), r*math.sin(t))   # t: angle from -X, + to the right

kit.MATS.update({
    # Warm wood that is not the lounge's walnut: cherry, from the oak picture.
    "cherry": M((0.86, 0.56, 0.36), 0.36, tex="oak_c", nrm="oak_n", rmap="oak_r", tile=(1.2, 1.2), ns=0.5, coat=0.4, vcol=1),
    "deck": M((0.80, 0.55, 0.36), 0.40, tex="oak_c", nrm="oak_n", rmap="oak_r", tile=(1, 1), ns=0.7, floor=1, vcol=1, coat=0.25),
    "walnut": M((1.0, 0.90, 0.82), 0.34, tex="walnut_c", nrm="walnut_n", rmap="walnut_r", tile=(2.4, 2.4), ns=0.5, coat=0.5),
    "panel": M(hx("ebe6dc"), 0.30, rmap="smudge_r", tile=(1.4, 1.4), coat=0.45),
    "ceiling": M(hx("f1ede5"), 0.6, nrm="plaster_n", tile=(2.2, 2.2), ns=0.25),
    "steel": M((0.66, 0.66, 0.65), 0.28, 1.0, rmap="brass_r", tile=(0.5, 0.5)),
    "darksteel": M((0.20, 0.20, 0.21), 0.38, 1.0, rmap="brass_r", tile=(0.5, 0.5)),
    "smoke": M((0.012, 0.014, 0.018), 0.08, rmap="smoke_r", tile=(0.6, 0.6), coat=1.0),
    "rubber": M((0.015, 0.015, 0.015), 0.7),
    "vent": M((0.035, 0.036, 0.038), 0.55),
    "glass": M((0.97, 0.985, 0.98), 0.02, kind="glass", ior=1.5),
    "screen": M((1, 1, 1), 0.06, tex="screens_c", tile=(1, 1), glow=5),
    "led": M((1, 1, 1), 0.9, glow=3), "opal": M(hx("ffd8a0"), 0.25, glow=2),
    "keycap": M(hx("d9d4ca"), 0.35), "keydark": M((0.04, 0.045, 0.05), 0.4),
    "moss": M((1, 1, 1), 0.95, tex="moss_c", nrm="moss_n", tile=(0.7, 0.7), ns=1.0, fuzz=0.4),
    "leaf": M(hx("3f6d2a"), 0.40, thin=0.4, vcol=1), "soil": M(hx("2b2018"), 1.0),
    "leather": M(hx("6e3b22"), 0.42, tex="leather_c", nrm="leather_n", rmap="leather_r", tile=(0.22, 0.22), ns=0.8),
})
MATS = kit.MATS

# ===================================================================== SHELL
def hull(name, a, b, m, bev=0, w=0.0):
    """A dark box that only keeps light out: baked against, never shipped."""
    o = box(name, a, b, m, bev, w=0.0); o["nobake"] = 1; return o
def floor_and_glass():
    """Cherry planks, cut round a cross of glass panels that look straight down at the Earth."""
    GL = [(-2.55, -0.78, -1.45, 0.78), (-1.35, -0.78, -0.25, 0.78), (-0.15, -0.78, 0.95, 0.78), (1.05, -0.78, 2.15, 0.78),   # the run down the middle
          (-1.35, -2.45, -0.25, -0.88), (-1.35, 0.88, -0.25, 2.45)]                                                       # and its arms
    FR = 0.05   # each pane sits in a steel frame this wide
    holes = [(a-FR, b-FR, c+FR, d+FR) for a, b, c, d in GL]
    Wb = 0.19; v, f, uv, col = [], [], [], []
    def plank(x0, x1, y0, y1):
        if x1-x0 < 0.04: return
        b = len(v); k = rs.integers(10); off = rs.random()*0.4; tone = float(np.clip(1+rs.normal()*0.09, 0.78, 1.2)); warm = rs.normal()*0.025; c = (tone*(1+warm), tone, tone*(1-warm), 1); bv = 0.0015
        for dl, dz in ((0, -0.003), (bv, 0)):
            for xx, yy in ((x0+dl, y0+dl), (x1-dl, y0+dl), (x1-dl, y1-dl), (x0+dl, y1-dl)):
                v.append((xx, yy, dz)); uv.append((k*0.1+0.01+(yy-y0)/Wb*0.08, off+xx*0.5))
        for q in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): f.append([b+i for i in q]); col.extend([c]*4)
    y = -YW-0.05; row = 0
    while y < YW+0.05:
        y0, y1 = y, min(y+Wb, YW+0.05); xs = max(arcx(y0), arcx(y1))-0.02 if abs(y0) < RF and abs(y1) < RF else -5; x = xs
        cuts = sorted([(a, c) for a, b, c, d in holes if b < y1-0.001 and d > y0+0.001])
        x = xs-(row*0.73 % 1.9)
        while x < XB+0.02:
            L = rs.uniform(1.1, 2.3); a, b = max(x, xs), min(x+L, XB+0.02)
            segs = [(a, b)]
            for c0, c1 in cuts: segs = [s for p, q in segs for s in ((p, min(q, c0)), (max(p, c1), q)) if s[1]-s[0] > 0.01]
            for p, q in segs: plank(p, q, y0+0.0015, y1-0.0015)
            x += L
        y += Wb; row += 1
    me = mesh("floor", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(col).ravel())
    o = obj("floor", me, "deck", 1.0, "shell", smooth=False); o["planar"] = 1
    # Under the planks: a deck that is solid everywhere but the glass.
    xs_ = sorted({-5.0, XB+0.2}|{h[0] for h in holes}|{h[2] for h in holes}); ys_ = sorted({-YW-0.2, YW+0.2}|{h[1] for h in holes}|{h[3] for h in holes})
    for i in range(len(xs_)-1):
        for j in range(len(ys_)-1):
            cx, cy = (xs_[i]+xs_[i+1])/2, (ys_[j]+ys_[j+1])/2
            if any(a < cx < c and b < cy < d for a, b, c, d in holes): continue
            hull("underfloor", (xs_[i], ys_[j], -0.25), (xs_[i+1], ys_[j+1], -0.003), "rubber", 0, w=0.0)
    for k, (a, b, c, d) in enumerate(GL):
        for p, q in (((a-FR, b-FR), (c+FR, b)), ((a-FR, d), (c+FR, d+FR)), ((a-FR, b), (a, d)), ((c, b), (c+FR, d))):
            box(f"gframe{k}", (*p, -0.05), (*q, 0.002), "steel", 0.003)
        for p, q in (((a, b), (c, b+0.012)), ((a, d-0.012), (c, d)), ((a, b), (a+0.012, d)), ((c-0.012, b), (c, d))):
            box("gseat", (*p, -0.03), (*q, -0.012), "rubber", 0.001, w=0.0)
        me = mesh("pane", [(a, b, -0.012), (c, b, -0.012), (c, d, -0.012), (a, d, -0.012)], [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)]); o = obj("window", me, "glass", 0); o["nobake"] = 1; o["pane"] = 1
        # A beam under the glass, the station's own frame, seen against the Earth.
        if k < 4: box("beam", (a-0.1, -0.06, -0.62), (c+0.1, 0.06, -0.42), "darksteel", 0.01, w=0.0)
    return GL

def ring_in_wall(name, S0, S1, Z0, Z1, h0, h1, z0, z1, rc, place, m, w, atlas="shell", M_=200, K=7):
    """A wall face (s, z) over [S0, S1] x [Z0, Z1] with a rounded hole, mapped through place(s, z, depth).
    Returns the hole's outline (s, z) so the reveal and glass can follow it."""
    cs, cz = (h0+h1)/2, (z0+z1)/2; hw, hh = (h1-h0)/2, (z1-z0)/2
    def rr(t):   # a point on the rounded rectangle, t in [0, 1)
        P = 4*(hw-rc)+4*(hh-rc)+2*PI*rc; d = t*P
        segs = [("l", 2*(hw-rc)), ("c", PI*rc/2), ("l", 2*(hh-rc)), ("c", PI*rc/2), ("l", 2*(hw-rc)), ("c", PI*rc/2), ("l", 2*(hh-rc)), ("c", PI*rc/2)]
        corners = [(hw-rc, -(hh-rc)), (hw-rc, hh-rc), (-(hw-rc), hh-rc), (-(hw-rc), -(hh-rc))]
        starts = [(-(hw-rc), -hh), None, (hw, -(hh-rc)), None, (hw-rc, hh), None, (-hw, hh-rc), None]; dirs = [(1, 0), None, (0, 1), None, (-1, 0), None, (0, -1), None]
        for i, (k, L) in enumerate(segs):
            if d <= L or i == 7:
                if k == "l": s0 = starts[i]; dd = dirs[i]; return (cs+s0[0]+dd[0]*d, cz+s0[1]+dd[1]*d)
                c = corners[i//2]; a0 = -PI/2+(i//2)*PI/2; a = a0+min(d, L)/rc; return (cs+c[0]+rc*math.cos(a), cz+c[1]+rc*math.sin(a))
            d -= L
    def rect(px, pz):   # the outer edge along the ray from the hole's centre
        dx, dz = px-cs, pz-cz; ts = []
        if dx > 1e-9: ts.append((S1-cs)/dx)
        if dx < -1e-9: ts.append((S0-cs)/dx)
        if dz > 1e-9: ts.append((Z1-cz)/dz)
        if dz < -1e-9: ts.append((Z0-cz)/dz)
        t = min(ts); return (cs+dx*t, cz+dz*t)
    hole = [rr(i/M_) for i in range(M_)]; outer = [rect(*p) for p in hole]
    v, f, uv = [], [], []
    for i in range(M_):
        for k in range(K+1):
            q = k/K; q = q*q*(3-2*q)*.3+q*.7; s = hole[i][0]+(outer[i][0]-hole[i][0])*q; z = hole[i][1]+(outer[i][1]-hole[i][1])*q; v.append(place(s, z, 0)); uv.append((s, z))
    for i in range(M_):
        j = (i+1) % M_
        for k in range(K): a, b = i*(K+1)+k, j*(K+1)+k; f.append((a, a+1, b+1, b))
    me = mesh(name, v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(me); bm.free()
    obj(name, me, m, w, atlas); return hole

def front_wall():
    """The curved wall: three bays, each a rounded opening; a sill, a cove up to the ceiling."""
    place = lambda s, z, d: (*onarc(s/RF, RF+d), z)
    bays = [(-TP+i*2*TP/3, -TP+(i+1)*2*TP/3) for i in range(3)]; MW = 0.07
    holes = []
    for i, (a, b) in enumerate(bays):
        S0, S1 = a*RF, b*RF; h = ring_in_wall(f"fwall{i}", S0, S1, 0.0, ZS, S0+MW, S1-MW, ZW0, ZW1, RC, place, "panel", 1.0); holes.append(h)
        # The reveal: the opening's sides, out to the glass and past it.
        n = len(h); v, f, uv = [], [], []; L = 0
        for k in range(n+1):
            s, z = h[k % n]
            if k: L += math.dist(h[k-1], h[k % n])
            for d in (0.0, 0.16): v.append(place(s, z, d)); uv.append((L, d))
        for k in range(n): f.append((2*k, 2*k+2, 2*k+3, 2*k+1))
        obj(f"reveal{i}", mesh("reveal", v, f, uv), "panel", 0.7)
        # The glass, a fan of the outline on the arc.
        c = ((S0+S1)/2, (ZW0+ZW1)/2); v = [place(*c, 0.09)]+[place(s, z, 0.09) for s, z in h]; f = [(0, k+1, (k+1) % n+1) for k in range(n)]
        uv = [(0.5, 0.5)]+[((s-S0)/(S1-S0), (z-ZW0)/(ZW1-ZW0)) for s, z in h]
        o = obj("window", mesh("window", v, f, uv), "glass", 0); o["nobake"] = 1; o["pane"] = 1
        # A thin steel bead round the glass, as in the picture.
        tube(f"bead{i}", [place(s, z, 0.004) for s, z in h]+[place(*h[0], 0.004)], 0.008, "steel", 8, w=0)
    # Solid corners beyond the glass, out to the side walls.
    for sg in (-1, 1):
        a, b = (TP, TH+0.01) if sg > 0 else (-TH-0.01, -TP); n = 10; v, f, uv = [], [], []
        for i in range(n+1):
            t = a+(b-a)*i/n
            for z in (0.0, ZS): v.append(place(t*RF, z, 0)); uv.append((t*RF, z))
        for i in range(n): f.append((2*i, 2*i+2, 2*i+3, 2*i+1) if sg > 0 else (2*i, 2*i+1, 2*i+3, 2*i+2))
        obj("fcorner", mesh("fcorner", v, f, uv), "panel", 1.0, "shell")
    # The sill: a curved ledge under the glass, steel nose; a steel kick at the floor.
    def arcpath(r, z, a=-TH, b=TH, n=90): return [(*onarc(a+(b-a)*i/n, r), z) for i in range(n+1)]
    sweep("sill", arcpath(RF, ZW0-0.03), rnd([(0.0, -0.025), (0.0, 0.03), (-0.17, 0.03), (-0.17, -0.025)], 0.012), "panel", w=0.8, atlas="shell", up=(0, 0, 1))
    sweep("sillnose", arcpath(RF-0.172, ZW0-0.028), se(0.012, 0.046, 3, 16), "steel", w=0)
    sweep("kick", arcpath(RF-0.012, 0.05), [(0.0, -0.05), (0.0, 0.05), (-0.014, 0.05), (-0.014, -0.05)], "darksteel", w=0)
    # The cove from the top of the wall up into the ceiling.
    sec = [(0.02, 0.0)]+[(-(0.34-0.34*math.cos(q)), 0.34*math.sin(q)-0.0) for q in np.linspace(0, PI/2, 10)]+[(-0.34, ZC-ZS+0.05), (0.06, ZC-ZS+0.05)]
    sweep("cove", arcpath(RF, ZS, -TH-0.02, TH+0.02, 120), sec, "panel", w=0.8, atlas="shell")
    sweep("coveled", arcpath(RF-0.36, ZC-0.035, -TP, TP, 90), se(0.03, 0.012, 4, 12), "led", w=0)
    # A deep reveal outside the glass, the hull's thickness, so the window reads as a hole in a ship.
    for i, (a, b) in enumerate(bays):
        S0, S1 = a*RF, b*RF; place2 = lambda s, z, d: (*onarc(s/RF, RF+0.16), z)
        h = ring_in_wall(f"hull{i}", S0-0.02, S1+0.02, ZW0-0.5, ZW1+0.5, S0+MW, S1-MW, ZW0, ZW1, RC, place2, "darksteel", 0.0, M_=120, K=3)
    return holes

def walls_and_ceiling():
    # Straight sides and the back: a dark carcass, cherry boards in front of it.
    x0 = arcx(YW)-0.05
    for sg in (-1, 1):
        y = sg*YW; hull(f"side{sg}", (x0-0.4, y-0.0 if sg > 0 else y-0.15, -0.1), (XB+0.2, y+0.15 if sg > 0 else y, ZC+0.2), "rubber", 0, w=0.0)
    hull("back", (XB, -YW-0.2, -0.1), (XB+0.15, YW+0.2, ZC+0.2), "rubber", 0, w=0.0)
    hull("roof", (-5.0, -YW-0.3, ZC), (XB+0.3, YW+0.3, ZC+0.2), "rubber", 0, w=0.0)
    def boards(axis, at, a, b, z0, z1, n, sg, skip=None):
        s = (b-a)/n
        for i in range(n):
            p, q = a+i*s+0.003, a+(i+1)*s-0.003
            for za, zb in ([(z0, z1)] if not skip or p < skip[0] or q > skip[1] else [(z0, skip[2]), (skip[3], z1)]):
                lo, hi = (at, at+sg*0.022) if sg > 0 else (at+sg*0.022, at); of = (rs.integers(4)*0.6, rs.random()*0.8)
                if axis == "y": box(f"bd{at:.1f}{i}", (p, lo, za), (q, hi, zb), "cherry", 0.002, atlas="shell", off=of, grain=2)
                else: box(f"bd{at:.1f}{i}", (lo, p, za), (hi, q, zb), "cherry", 0.002, atlas="shell", off=of, grain=2)
    for sg in (-1, 1):
        boards("y", sg*YW, x0+0.05, XB-0.01, 0.10, ZC-0.02, 13, -sg, skip=(-2.75, 1.55, 0.92, 2.72))
        box("skirt", (x0+0.05, sg*YW-(0.03 if sg > 0 else 0), 0), (XB, sg*YW+(0 if sg > 0 else 0.03), 0.10), "darksteel", 0.003)
    boards("x", XB, -YW+0.01, -0.75, 0.10, ZC-0.02, 5, -1); boards("x", XB, 0.75, YW-0.01, 0.10, ZC-0.02, 5, -1); boards("x", XB, -0.75, 0.75, 2.42, ZC-0.02, 2, -1)
    box("bskirt", (XB-0.03, -YW, 0), (XB, -0.75, 0.10), "darksteel", 0.003); box("bskirt", (XB-0.03, 0.75, 0), (XB, YW, 0.10), "darksteel", 0.003)
    # Where the curved wall meets the sides: a tall rounded post.
    for sg in (-1, 1):
        x, y = arcx(YW-0.02), sg*(YW-0.06); lathe("post", rnd([(0, 0), (0.09, 0), (0.09, ZC), (0, ZC)], 0.02), "panel", (x, y, 0), 28, w=0.5)
    # The door to the Command Center: two cream leaves in a steel frame, light round the edge.
    for sg in (-1, 1): box("door", (XB-0.035, sg*0.004 if sg > 0 else -0.6, 0.01), (XB-0.005, 0.6 if sg > 0 else -0.004, 2.34), "panel", 0.006, atlas="shell")
    for a, b in (((XB-0.07, -0.68, 0), (XB, -0.6, 2.42)), ((XB-0.07, 0.6, 0), (XB, 0.68, 2.42)), ((XB-0.07, -0.68, 2.34), (XB, 0.68, 2.42))): box("dframe", a, b, "steel", 0.006)
    box("dled", (XB-0.075, -0.6, 2.335), (XB-0.065, 0.6, 2.345), "led", 0); light("AREA", (XB-0.09, 0, 2.33), 6, 0.02, to=(XB-0.3, 0, 0.0), sy=1.15, col=(1.0, 0.82, 0.62))
    for sg in (-1, 1): box("dpanel", (XB-0.05, sg*0.86-0.07, 1.12), (XB-0.035, sg*0.86+0.07, 1.36), "smoke", 0.004); box("dscreen", (XB-0.056, sg*0.86-0.055, 1.14), (XB-0.05, sg*0.86+0.055, 1.34), "screen", 0.001, w=0.2)

    # Ceiling: cherry boards over everything, a cream oval tray hung under it with light in its lip.
    v, f, uv, col = [], [], [], []; Wb = 0.30; y = -YW-0.3; k = 0
    while y < YW+0.3:
        b = len(v); tone = float(np.clip(1+rs.normal()*0.07, 0.85, 1.15)); c = (tone, tone, tone, 1); o2 = rs.random()*3
        for xx, yy in ((-5.0, y+0.004), (-5.0, y+Wb-0.004), (XB+0.2, y+Wb-0.004), (XB+0.2, y+0.004)): v.append((xx, yy, ZC-0.002)); uv.append((xx*0.8+o2, (yy-y)/Wb*0.3+k*0.31))
        f.append((b, b+1, b+2, b+3)); col.extend([c]*4); y += Wb; k += 1
    me = mesh("ceilboards", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(col).ravel()); o = obj("ceilboards", me, "cherry", 0.8, "shell", smooth=False); o["planar"] = 1
    hull("ceilgaps", (-5.0, -YW-0.3, ZC+0.0), (XB+0.2, YW+0.3, ZC+0.02), "rubber", 0, w=0.0)
    ox, oy, ax, ay = 0.35, 0.0, 3.35, 2.35   # the tray: centre and semi axes of its outer edge
    def ell(a, b, z, n=128, c=(ox, oy)): return [(c[0]+a*math.cos(t), c[1]+b*math.sin(t), z) for t in np.linspace(0, 2*PI, n, endpoint=False)]
    ring = 0.62; zb = 2.96
    sec = rnd([(0.0, 0.0), (ring, 0.0), (ring, ZC-zb), (0.0, ZC-zb)], 0.03)
    sweep("tray", ell(ax-ring/2, ay-ring/2, zb+(ZC-zb)/2)[::-1], [(p-ring/2, q-(ZC-zb)/2) for p, q in sec], "ceiling", closed=True, w=0.7, atlas="shell")
    sweep("trayled", ell(ax-ring-0.02, ay-ring-0.02, zb+0.03)[::-1], se(0.02, 0.014, 4, 10), "led", closed=True, w=0)
    for t in np.linspace(0, 2*PI, 10, endpoint=False):
        p = (ox+(ax-ring-0.06)*math.cos(t), oy+(ay-ring-0.06)*math.sin(t), zb+0.04); q = (ox+(ax-ring-0.9)*math.cos(t), oy+(ay-ring-0.9)*math.sin(t), ZC)
        light("AREA", p, 9, 0.02, to=q, sy=1.2, col=(1.0, 0.86, 0.68), name="lamp"); LIGHTS[-1]["tang"] = (-math.sin(t)*(ax-ring), math.cos(t)*(ay-ring), 0)
    # Two long vents in the tray, slatted.
    for sg in (-1, 1):
        cx, cy = ox-0.4, sg*(ay-ring/2); box("ventbox", (cx-1.1, cy-0.15, zb-0.004), (cx+1.1, cy+0.15, zb+0.01), "vent", 0.004, w=0.0)
        for i in range(19): x = cx-1.04+i*0.115; box("slat", (x-0.012, cy-0.14, zb-0.012), (x+0.012, cy+0.14, zb+0.002), "steel", 0.002, w=0)
        box("ventrim", (cx-1.13, cy-0.18, zb-0.016), (cx+1.13, cy-0.15, zb+0.002), "steel", 0.002); box("ventrim", (cx-1.13, cy+0.15, zb-0.016), (cx+1.13, cy+0.18, zb+0.002), "steel", 0.002)
    # Light lines where the ceiling meets the walls (the picture's long left lamp).
    for sg in (-1, 1):
        y = sg*(YW-0.16); box("wallline", (-2.95, y-0.025, ZC-0.06), (3.9, y+0.025, ZC-0.002), "steel", 0.003); box("wallled", (-2.9, y-0.018, ZC-0.064), (3.85, y+0.018, ZC-0.058), "led", 0)
        light("AREA", (0.45, y, ZC-0.07), 30, 0.03, to=(0.45, y-sg*0.6, 0.5), sy=6.7, col=(1.0, 0.85, 0.66)); LIGHTS[-1]["alongx"] = True

# ===================================================================== LIVING WALLS
def leafmesh(L, W_, bend, seed, n=5):
    """One leaflet: a narrow leaf with a fold down the middle, base at the origin, pointing +x."""
    v, f = [], []
    for i in range(n+1):
        t = i/n; w = W_*math.sin(PI*min(t*1.15, 1))**0.8; z = -bend*t*t
        v += [(t*L, -w, z-w*0.25), (t*L, 0, z), (t*L, w, z-w*0.25)]
    for i in range(n): a = i*3; f += [(a, a+3, a+4, a+1), (a+1, a+4, a+5, a+2)]
    return v, f

def frond(o_, d, up, L, seed, col, store):
    """A fern frond: an arching stem with pinnae shrinking to the tip."""
    R = random.Random(seed); d = Vector(d).normalized(); side = d.cross(Vector(up)).normalized(); n = 18
    pts = []; p = Vector(o_); v = d*L/n; g = Vector((0, 0, -1))*L/n*0.11
    for i in range(n): pts.append(p.copy()); p += v; v += g*(i/n)*1.6; v = v.normalized()*L/n
    for i in range(1, n):
        t = i/n; a = pts[i]; dd = (pts[min(i+1, n-1)]-pts[i-1]).normalized(); sd = dd.cross(Vector((0, 0, 1))); sd = sd.normalized() if sd.length > 1e-4 else side
        ln = L*0.20*math.sin(PI*min(1, t*1.1))**0.7*(1-0.35*t)+0.01
        for sg in (-1, 1):
            ax = (sd*sg+dd*0.35).normalized(); upv = ax.cross(dd).normalized()*sg; lv, lf = leafmesh(ln, ln*0.13, ln*0.18, R.random(), 3)
            b = len(store[0])
            for x, y, z in lv: store[0].append(a+ax*x+dd*y*0.9+Vector((0, 0, z)) + upv*0.0)
            store[1].extend([tuple(b+k for k in q) for q in lf]); store[2].extend([col]*len(lv))
    return pts

def pothos(o_, seed, store, L=1.2):
    """A trailing vine with heart shaped leaves, hanging from a pocket."""
    R = random.Random(seed); p = Vector(o_); pts = []
    for i in range(18): pts.append(p.copy()); p += Vector((R.uniform(-0.02, 0.02), R.uniform(-0.03, 0.03), -L/18))
    for i in range(1, 18, 1):
        a = pts[i]; s = 0.05+0.03*R.random(); yaw = R.uniform(0, 2*PI); ax = Vector((math.cos(yaw), math.sin(yaw), -0.6)).normalized(); lv, lf = leafmesh(s, s*0.42, s*0.15, R.random(), 4)
        b = len(store[0]); c = (0.75+0.3*R.random(), 0.95+0.2*R.random(), 0.7+0.2*R.random())
        upv = ax.cross(Vector((0, 0, 1))).normalized()
        for x, y, z in lv: store[0].append(a+ax*x+upv*y+Vector((0, 0, z)))
        store[1].extend([tuple(b+k for k in q) for q in lf]); store[2].extend([c]*len(lv))
    return pts

def living_wall(sg):
    """A framed panel of moss on a side wall, with pockets of ferns and trailing vines."""
    y = sg*YW; xa, xb, za, zb = -2.75, 1.55, 0.92, 2.72; inner = -sg   # inner: the way into the room
    # The frame: a cream ring with round corners, deep, its inner edge lit.
    place = lambda s, z, d: (s, y+inner*(0.16-d), z)
    ring_in_wall(f"mframe{sg}", xa, xb, za, zb, xa+0.09, xb-0.09, za+0.09, zb-0.09, 0.16, place, "panel", 0.8, M_=160, K=3) if sg < 0 else None
    if sg > 0:   # mirrored so the face points into the room
        ring_in_wall(f"mframe{sg}", -xb, -xa, za, zb, -xb+0.09, -xa-0.09, za+0.09, zb-0.09, 0.16, lambda s, z, d: (-s, y+inner*(0.16-d), z), "panel", 0.8, M_=160, K=3)
    box("mframeout", (xa-0.01, min(y, y+inner*0.16), za-0.01), (xb+0.01, max(y, y+inner*0.16), za+0.012), "panel", 0.006, atlas="shell"); box("mframeout", (xa-0.01, min(y, y+inner*0.16), zb-0.012), (xb+0.01, max(y, y+inner*0.16), zb+0.01), "panel", 0.006, atlas="shell")
    for x in (xa, xb): box("mframeside", (x-0.01 if x == xa else x-0.012, min(y, y+inner*0.16), za), (x+0.012 if x == xa else x+0.01, max(y, y+inner*0.16), zb), "panel", 0.006, atlas="shell")
    # The moss: a lumpy sheet, recessed.
    nx, nz = 90, 40; v, f, uv = [], [], []; x0, x1, z0, z1 = xa+0.06, xb-0.06, za+0.06, zb-0.06
    for j in range(nz+1):
        for i in range(nx+1):
            x = x0+(x1-x0)*i/nx; z = z0+(z1-z0)*j/nz
            d = 0.035*mn.fractal(Vector((x*2.2, z*2.2, sg*3)), 0.6, 2.0, 4)+0.02*mn.noise(Vector((x*9, z*9, sg)))+0.03
            v.append((x, y+inner*(0.04+max(0, d)), z)); uv.append((x if sg < 0 else -x, z))
    for j in range(nz):
        for i in range(nx): a = j*(nx+1)+i; q = (a, a+1, a+nx+2, a+nx+1); f.append(q if sg > 0 else q[::-1])
    obj(f"moss{sg}", mesh("moss", v, f, uv), "moss", 1.2)
    # Grow light under the top of the frame.
    box("mled", (xa+0.12, min(y+inner*0.10, y+inner*0.14), zb-0.115), (xb-0.12, max(y+inner*0.10, y+inner*0.14), zb-0.105), "led", 0)
    light("AREA", ((xa+xb)/2, y+inner*0.12, zb-0.12), 16, 0.03, to=((xa+xb)/2, y+inner*0.02, 1.2), sy=xb-xa-0.3, col=(1.0, 0.88, 0.74)); LIGHTS[-1]["alongx"] = True
    # Pockets with ferns, vines hanging out of some.
    store = ([], [], []); R = random.Random(30+sg)
    spots = [(xa+0.3+i*0.41+R.uniform(-0.1, 0.1), R.uniform(za+0.3, za+0.75)) for i in range(10)]+[(xa+0.5+i*0.5+R.uniform(-0.12, 0.12), R.uniform(za+0.95, zb-0.35)) for i in range(8)]
    for k, (x, z) in enumerate(spots):
        py = y+inner*0.09
        lathe("pocket", rnd([(0, 0), (0.075, 0.0), (0.095, 0.11), (0.088, 0.11), (0.068, 0.012), (0, 0.012)], 0.006), "darksteel" if k % 5 else "panel", (x, py+inner*0.02, z-0.08), 16, w=0.0)
        lathe("dirt", [(0, 0), (0.085, 0), (0, 0.006)], "soil", (x, py+inner*0.02, z+0.012), 16, w=0.0)
        c = (0.8+0.35*R.random(), 0.9+0.25*R.random(), 0.65+0.3*R.random())
        for j in range(R.randint(7, 11)):
            yaw = R.uniform(-1.5, 1.5); out = Vector((math.sin(yaw)*0.9, inner*math.cos(yaw)*0.7, R.uniform(-0.1, 1.0))).normalized()
            frond((x, py+inner*0.02, z+0.02), out, (0, 0, 1), R.uniform(0.42, 0.8), R.random()*1e6, c, store)
        if k % 3 == 1: pothos((x, py+inner*0.06, z), R.random()*1e6, store, R.uniform(0.6, 1.3))
    me = mesh(f"ferns{sg}", store[0], store[1]); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li); a.data.foreach_set("color", np.hstack([np.array(store[2])[li], np.ones((len(li), 1))]).ravel())
    l = me.uv_layers.new(name="UVMap"); l.data.foreach_set("uv", np.zeros(len(me.loops)*2))
    obj(f"ferns{sg}", me, "leaf", 0.25)

def planter(x, y):
    """A tall cream planter by the back wall with a fern bursting out of it."""
    lathe("planter", rnd([(0, 0), (0.24, 0), (0.28, 0.75), (0.30, 0.78), (0.27, 0.78), (0.25, 0.08), (0, 0.08)], 0.01), "panel", (x, y, 0), 40, w=0.5)
    lathe("pdirt", [(0, 0), (0.27, 0), (0, 0.01)], "soil", (x, y, 0.72), 24, w=0.0)
    store = ([], [], []); R = random.Random(int(x*10+y*100))
    for j in range(16):
        yaw = j/16*2*PI+R.uniform(-0.2, 0.2); out = Vector((math.cos(yaw)*0.7, math.sin(yaw)*0.7, R.uniform(0.6, 1.4))).normalized()
        frond((x, y, 0.74), out, (0, 0, 1), R.uniform(0.55, 0.9), R.random()*1e6, (0.85+0.2*R.random(), 1.0, 0.75+0.2*R.random()), store)
    me = mesh("pfern", store[0], store[1]); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li); a.data.foreach_set("color", np.hstack([np.array(store[2])[li], np.ones((len(li), 1))]).ravel())
    l = me.uv_layers.new(name="UVMap"); l.data.foreach_set("uv", np.zeros(len(me.loops)*2)); obj("pfern", me, "leaf", 0.25)

# ===================================================================== CONSOLES
SCREENS = []   # (name, atlas cell) so the browser can tell which screen is which
def console(name, path, deck=True, curl=0, wide=1.0):
    """A console swept along a path: the operator stands on the left of travel; S points away from them."""
    P, Tn, S, U = frames(path)
    sweep(name+"kick", path, [(0.10, 0.0), (0.68, 0.0), (0.68, 0.10), (0.10, 0.10)], "darksteel", w=0.0)
    sweep(name+"body", path, rnd([(0.03, 0.10), (0.72, 0.10), (0.72, 0.745), (-0.02, 0.745), (0.0, 0.62), (0.03, 0.18)], 0.03), "panel", w=1.0)
    sweep(name+"top", path, rnd([(-0.10, 0.745), (0.78, 0.745), (0.78, 0.785), (-0.10, 0.785)], 0.016), "walnut", w=1.0)
    sweep(name+"nose", [tuple(Vector(p)+Vector(s)*-0.101+Vector((0, 0, 0.765))) for p, s in zip(P, S)], se(0.006, 0.03, 3, 12), "steel", w=0)
    sweep(name+"toe", [tuple(Vector(p)+Vector(s)*0.03+Vector((0, 0, 0.098))) for p, s in zip(P, S)], se(0.012, 0.006, 4, 8), "led", w=0)
    n = len(P); mid = n//2; L = sum((Vector(P[i+1])-Vector(P[i])).length for i in range(n-1))
    light("AREA", tuple(Vector(P[mid])+Vector(S[mid])*0.0+Vector((0, 0, 0.09))), 3.5*L, 0.02, to=tuple(Vector(P[mid])+Vector(S[mid])*-0.4), sy=L*0.9, col=(1.0, 0.78, 0.5)); LIGHTS[-1]["tang"] = tuple(Tn[mid])
    if not deck: return P, Tn, S, U
    # The raised deck at the back: sloped, a smoked glass face set into it.
    sweep(name+"deck", path, rnd([(0.30, 0.785), (0.78, 0.785), (0.78, 1.20), (0.66, 1.22)], 0.02), "panel", w=0.9)
    sweep(name+"deckface", [tuple(Vector(p)) for p in P], [(0.315, 0.80), (0.325, 0.795), (0.665, 1.205), (0.655, 1.21)], "smoke", w=0.25)
    # On the sloped face: screens, then rows of keys and knobs between them.
    R = random.Random(hash(name) & 0xffff); fa, fb = Vector((0.33, 0.80)), Vector((0.66, 1.20)); fd = (fb-fa).normalized(); fn = Vector((-fd.y, fd.x))   # (away, up) along the slope; normal
    def at(i, d, h=0.0):   # a point on the face: path index i, distance d up the slope, h off it
        q = fa+fd*d+fn*h; return Vector(P[i])+Vector(S[i])*q.x+Vector((0, 0, q.y))
    def basis(i):
        t = Vector(Tn[i]); up = (Vector(S[i])*fd.x+Vector((0, 0, fd.y))).normalized(); nrm = (Vector(S[i])*fn.x+Vector((0, 0, fn.y))).normalized(); return Matrix((t, up, nrm)).transposed()
    i = 3
    while i < n-3:
        kind = R.random()
        span = int(0.36/(L/n))
        if i+span >= n-2: break
        j = i+span//2; B = basis(j); o_ = at(j, 0.27, 0.006)
        if kind < 0.62:   # a screen
            cell = R.randrange(8); w_, h_ = 0.33, 0.24
            with G() as g:
                box(name+"bezel", (-w_/2-0.012, -h_/2-0.012, -0.004), (w_/2+0.012, h_/2+0.012, 0.010), "smoke", 0.004, w=0.2)
                u0, v0 = (cell % 4)/4, 1-(cell//4+1)/2
                me = mesh("screen", [(-w_/2, -h_/2, 0.0108), (w_/2, -h_/2, 0.0108), (w_/2, h_/2, 0.0108), (-w_/2, h_/2, 0.0108)], [(0, 1, 2, 3)], [(u0+0.01, v0+0.02), (u0+0.24, v0+0.02), (u0+0.24, v0+0.48), (u0+0.01, v0+0.48)]); obj("screen", me, "screen", 0.15, smooth=False)
            M_ = Matrix.Translation(o_) @ B.to_4x4(); xform(g.o, M_); SCREENS.append(cell)
        else:   # keys and knobs
            with G() as g:
                for r_ in range(3):
                    for c_ in range(6):
                        lit = R.random() < 0.35; x = -0.14+c_*0.055; yv = -0.07+r_*0.06
                        box(name+"key", (x-0.019, yv-0.017, 0), (x+0.019, yv+0.017, 0.012), "opal" if lit else ("keycap" if R.random() < .6 else "keydark"), 0.003, w=0.0)
                for c_ in range(3): lathe(name+"knob", rnd([(0, 0), (0.019, 0), (0.019, 0.02), (0.014, 0.028), (0, 0.028)], 0.003), "steel", (-0.12+c_*0.11, 0.13, 0), 24)
            xform(g.o, Matrix.Translation(o_) @ B.to_4x4())
        i += span
    # On the desk in front of the deck: a keyboard here and there, little toggles.
    for k in range(max(1, int(L/1.4))):
        j = int((k+0.5)/max(1, int(L/1.4))*(n-1)); t = Vector(Tn[j]); s = Vector(S[j]); base = Vector(P[j])+s*0.22+Vector((0, 0, 0.785))
        B = Matrix((t, -s, Vector((0, 0, 1)))).transposed()
        with G() as g:
            box(name+"kbd", (-0.22, -0.08, 0), (0.22, 0.08, 0.014), "smoke", 0.004, w=0.0)
            for r_ in range(4):
                for c_ in range(14): x = -0.2+c_*0.0305; yv = -0.055+r_*0.036; box(name+"kc", (x-0.012, yv-0.013, 0.014), (x+0.012, yv+0.013, 0.022), "keydark" if (r_+c_) % 5 else "keycap", 0.002, w=0.0)
            for c_ in range(5): x = 0.30+c_*0.035; box(name+"tg", (x-0.006, -0.03, 0), (x+0.006, 0.03, 0.006), "steel", 0.001); tube(name+"tgl", [(x, 0, 0.006), (x, 0.012, 0.03)], 0.003, "steel", 6, w=0)
        xform(g.o, Matrix.Translation(base) @ B.to_4x4())
    return P, Tn, S, U

def consoles():
    def lerp(a, b, n): return [tuple(a[k]+(b[k]-a[k])*i/n for k in range(3)) for i in range(n+1)]
    # Left: along the left wall under the moss, curling out at its front end.
    left = [(-2.85, -2.55, 0), (-2.80, -2.72, 0), (-2.68, -2.88, 0), (-2.50, -2.98, 0), (-2.25, -3.03, 0)]+lerp((-2.0, -3.05, 0), (0.95, -3.05, 0), 30)
    console("cl", left)
    # The middle one under the window, following its curve.
    r = RF-2.05; mid = [(*onarc(t, r), 0) for t in np.linspace(0.26, -0.26, 36)]
    console("cm", mid)
    # Right: facing the right wall, from just behind the window to the moss's end.
    right = lerp((1.25, 3.05, 0), (-1.6, 3.05, 0), 30)+[(-1.85, 3.03, 0), (-2.08, 2.96, 0), (-2.28, 2.84, 0), (-2.42, 2.68, 0)]
    console("cr", right)

# ===================================================================== CHAIRS
def chair(x, y, yaw):
    """A low-backed bridge seat on a steel stem: leather over a cream shell."""
    with G() as g:
        lathe("cbase", rnd([(0, 0), (0.30, 0), (0.30, 0.025), (0.06, 0.05), (0.045, 0.40), (0, 0.40)], 0.012), "steel", (0, 0, 0), 40)
        box("cseat", (-0.27, -0.26, 0.40), (0.27, 0.26, 0.50), "panel", 0.05, 4)
        box("ccush", (-0.25, -0.24, 0.49), (0.25, 0.24, 0.56), "leather", 0.035, 4)
        box("cback", (0.18, -0.25, 0.52), (0.26, 0.25, 0.98), "panel", 0.04, 4, rot=(0, -0.18, 0), at=(0.25, 0, 0.75))
        box("cbackc", (0.15, -0.22, 0.56), (0.19, 0.22, 0.94), "leather", 0.018, 4, rot=(0, -0.18, 0), at=(0.20, 0, 0.75))
        for sg in (-1, 1): box("carm", (-0.18, -0.03, 0), (0.22, 0.03, 0.035), "panel", 0.015, 3, at=(0.0, sg*0.30, 0.68)); tube("carmp", [(0.12, sg*0.30, 0.50), (0.14, sg*0.30, 0.67)], 0.014, "steel", 10)
    g.put(x, y, 0, yaw); return g

# ===================================================================== BUILD
floor_and_glass(); T("floor"); front_wall(); T("front"); walls_and_ceiling(); T("walls")
living_wall(-1); living_wall(1); planter(3.75, -3.55); planter(3.75, 3.55); T("plants")
consoles(); T("consoles")
chair(-0.4, -2.25, PI/2+0.1); chair(0.2, 2.35, -PI/2-0.15)
T("chairs")

def apply_all():
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); new = [(o, bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)) for o in ALL if o.modifiers]
    for o, me in new: o.modifiers.clear(); o.data = me
apply_all()
for o in ALL:
    if not o.data.uv_layers: o.data.uv_layers.new(name="UVMap")
    for p in o.data.uv_layers:
        if p.name != "UVMap": p.name = "UVMap"
for l in LIGHTS:
    d = bpy.data.lights.new(l["name"], l["kind"]); d.energy = l["power"]; d.color = l["col"]
    if l["kind"] == "AREA": d.shape = "RECTANGLE"; d.size = l["sy"]; d.size_y = l["size"]
    else: d.shadow_soft_size = l["size"]
    if l["kind"] == "SPOT": d.spot_size = math.radians(l["spot"]); d.spot_blend = l["blend"]
    o = bpy.data.objects.new(l["name"], d); SC.collection.objects.link(o); o.location = l["at"]
    if l["to"]:
        dr = Vector(l["to"])-Vector(l["at"]); z = -dr.normalized()
        ax = Vector(l["tang"]) if l.get("tang") else Vector((1, 0, 0)) if l.get("alongx") else Vector((0, 1, 0))
        ax = (ax-z*ax.dot(z)).normalized(); yv = z.cross(ax).normalized(); xv = yv.cross(z)
        o.rotation_mode = "QUATERNION"; o.rotation_quaternion = Matrix((xv, yv, z)).transposed().to_quaternion()
json.dump(MATS, open(f"{WORK}/mats.json", "w")); json.dump(SCREENS, open(f"{WORK}/screens.json", "w"))
print("objects", len(ALL), "lights", len(LIGHTS), "tris", sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in ALL))
bpy.ops.wm.save_as_mainfile(filepath=f"{WORK}/bridge.blend", check_existing=False)
