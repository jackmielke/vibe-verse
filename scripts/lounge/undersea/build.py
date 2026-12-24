"""Builds the undersea lounge in Blender: ribs, rivets, panes, the bar, the armchairs.

  python undersea/build.py <work dir>          -> <work>/lounge.blend

Blender axes, metres: the gallery runs along X from the hatch you come in by
(-X) to the bar (+X); the glass is on +Y and overhead, z up. The section is
one circle of radius R about (y 0, z CZ), measured by the angle from +Y.
src/undersea/layout.ts holds the same numbers for the browser.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from build import *
import build as K
rad = math.radians
MATS.update({
    "iron": M((3.1, 2.6, 2.0), .82, .42, tex="iron_c", nrm="iron_n", rmap="iron_r", tile=(2.3, 2.3), ns=.8, lit=1),
    "rivet": M(hx("a8875a"), .36, .55, lit=1),
    "bronzed": M((3.0, 2.35, 1.45), .62, .75, tex="iron_c", nrm="iron_n", rmap="iron_r", tile=(3.1, 3.1), ns=.35, lit=1),
    "deck": M((.85, .60, .50), .24, tex="walnut_c", nrm="walnut_n", rmap="walnut_r", tile=(2.4, 2.4), ns=.8, coat=.5, vcol=1),
    "velvet": M(hx("3b6447", .82), .9, tex="velvet_c", nrm="velvet_n", tile=(.45, .45), ns=.35, fuzz=1.1),
    "dial": M((1, 1, 1), .5, tex="dial_c", tile=(1, 1)), "oxblood": M(hx("6e2c1c"), .38, tex="leather_c", nrm="leather_n", rmap="leather_r", tile=(.22, .22), ns=.8),
    "jar": M((.95, .97, .93), .04, kind="glass", ior=1.5), "record": M((.012, .012, .013), .22),
})
XA, XB, R, CZ, BAYS = -7.0, 7.0, 3.3, 0.6, 8
BAY = (XB-XA)/BAYS; FL = -math.degrees(math.asin(CZ/R)); FR = 180-FL   # the floor's two edges
G0, G1 = 2.6, 108.0; BARS = [2.6, 38.0, 73.0, 108.0]                      # glass, and the long bars across it
P = lambda th, r, x: (x, r*math.cos(rad(th)), CZ+r*math.sin(rad(th)))
def fix(o, lit=None, w=1.0):
    if MATS[o["mat"]].get("lit"): o["lmw"] = w
    return o
_obj = K.obj
def obj(name, me, m, w=1.0, atlas="things", smooth=True, col=None): return fix(_obj(name, me, m, w, atlas, smooth, col), w=w)
_sweep = K.sweep
def sweep(*a, **k):
    o = _sweep(*a, **k)
    if o['atlas'] == 'shell': o['strip'] = 1   # its own UVs, in metres, are its lightmap's shape (prep.py)
    return o
K.obj = obj   # aged metal is half paint: it takes a lightmap, polished brass does not

# ---- Rivets: domes that borrow the light of the iron beside them (prep.py, stick).
RV = []
def rivet(p, n, r=.011): RV.append((np.array(p, float), np.array(n, float), r*1.45))
def rivets():
    V, F, UV = [], [], []; k = 8
    for p, n, r in RV:
        n = n/np.linalg.norm(n); t = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0)); t /= np.linalg.norm(t); b = np.cross(n, t); i0 = len(V)
        for rr, h in ((1.0, 0), (.86, .36), (.5, .60)):
            for j in range(k): a = j/k*2*PI; V.append(p+(t*math.cos(a)+b*math.sin(a))*r*rr+n*r*h)
        V.append(p+n*r*.68); UV += [(0, 0)]*(3*k+1)
        for q in range(2):
            for j in range(k): F.append((i0+q*k+j, i0+q*k+(j+1) % k, i0+q*k+k+(j+1) % k, i0+q*k+k+j))
        for j in range(k): F.append((i0+2*k+j, i0+2*k+(j+1) % k, i0+3*k))
    o = obj("rivet", mesh("rivet", V, F, UV), "rivet", .01); o["stick"] = 1; print("rivets", len(RV))

def rect(w, h, c=.004): return [(-w/2+c, -h/2), (w/2-c, -h/2), (w/2, -h/2+c), (w/2, h/2-c), (w/2-c, h/2), (-w/2+c, h/2), (-w/2, h/2-c), (-w/2, -h/2+c)]
def arch(name, r, x, t0, t1, dr, dx, m="iron", w=1.0, n=None, atlas="shell"):
    n = n or max(4, int(abs(t1-t0)/2.6)); o = sweep(name, [P(t, r, x) for t in np.linspace(t0, t1, n+1)], rect(dr, dx), m, up=(1, 0, 0), w=w, atlas=atlas); harden(o); return o
def beam(name, a, b, th, dr, dw, m="iron", w=1.0, r=R):   # along X, its thickness towards the middle of the vault
    u = Vector((0, math.cos(rad(th)), math.sin(rad(th)))); o = sweep(name, [P(th, r, a), P(th, r, b)], rect(dw, dr), m, up=tuple(u), w=w, atlas="shell"); harden(o); return o
def turn(name, prof, m, cx, cy, a0, a1, n=48, w=1.0, atlas="things"):
    """Part of a lathe: the bar, its top, the canopy."""
    L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(prof), axis=0).T))]); RM = max(p[0] for p in prof); v, uv, f = [], [], []; k = len(prof)
    for i in range(n+1):
        t = rad(a0+(a1-a0)*i/n)
        for (r, z), l in zip(prof, L): v.append((cx+r*math.cos(t), cy+r*math.sin(t), z)); uv.append((t*RM, l))
    for i in range(n):
        for j in range(k-1): f.append((i*k+j, (i+1)*k+j, (i+1)*k+j+1, i*k+j+1))
    f += [tuple(range(k)), tuple(range(n*k+k-1, n*k-1, -1))] if np.allclose(prof[0], prof[-1]) else []
    me = mesh(name, v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = obj(name, me, m, w, atlas); harden(o); return o
ring_ = lambda r0, r1, z0, z1, c=.006: rnd([(r0, z0+(z1-z0)/2), (r0, z0), (r1, z0), (r1, z1), (r0, z1), (r0, z0+(z1-z0)/2)], c, 2)

# ===================================================================== SHELL
def floor():
    W = .135; v, f, uv, col = [], [], [], []; bv = .0016; y = -3.38
    while y < 3.38:
        x = XA-rs.random()*2.0
        while x < XB+.05:
            l = rs.uniform(1.5, 2.36); b = len(v); u0 = rs.integers(4)*.6+rs.uniform(.01, .45); v0 = rs.uniform(0, 2.38-l); fl = rs.random() < .5; tone = float(np.clip(1+rs.normal()*.13, .68, 1.32)); wm = rs.normal()*.03; z = rs.normal()*.0003; c = (tone*(1+wm), tone, tone*(1-wm), 1)
            for dl, dz in ((0, -.003), (bv, 0)):
                for sx, sy in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    v.append((x+(l-dl if sx else dl), y+(W-dl if sy else dl), z+dz)); q = sy*W; uv.append((u0+(q if fl else W-q), v0+sx*l))
            for q in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): f.append([b+i for i in q]); col.extend([c]*4)
            x += l
        y += W
    me = mesh("floor", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(col).ravel()); bm = bmesh.new(); bm.from_mesh(me)
    for co, no in (((XA-.02, 0, 0), (-1, 0, 0)), ((XB+.02, 0, 0), (1, 0, 0))): bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    bm.to_mesh(me); bm.free(); o = obj("floor", me, "deck", 1.0, "shell", smooth=False); o["planar"] = 1
    box("underfloor", (XA-.3, -3.5, -.2), (XB+.3, 3.5, -.014), "rubber", 0, w=0)
def plates():
    """The solid side, in overlapping sheets, with rivets along every lap."""
    def sheet(x0, x1, t0, t1, r):
        n = max(2, int(abs(t1-t0)/2)); v, uv, f = [], [], []; o2 = rs.random(2)*2
        for i in range(n+1):
            t = t0+(t1-t0)*i/n
            for j, x in enumerate((x0, x1)): v.append(P(t, r, x)); uv.append((x+o2[0], rad(t)*R+o2[1]))
        for i in range(n): f.append((2*i, 2*i+1, 2*i+3, 2*i+2))
        me = mesh("sheet", v, f, uv); o = obj("sheet", me, "iron", 1.0, "shell"); o["strip"] = 1
        if me.polygons[0].normal.dot(Vector((0, 0, CZ))-me.polygons[0].center.yz.to_3d()) and (Vector(P((t0+t1)/2, 1, x0))-Vector((x0, 0, CZ))).dot(me.polygons[n//2].normal) > 0: me.flip_normals()
    for i in range(BAYS):
        a, b = XA+i*BAY, XA+(i+1)*BAY; m = 146+(i % 2)*6
        sheet(a, b, G1, m+1.2, R+.004); sheet(a, b, m, FR+1, R)
        for x in np.arange(a+.22, b-.15, .125): p = P(m+.7, R-.001, x); rivet(p, -np.array(P(m, 1, 0))+(0, 0, CZ), .0085)
        # low panels under the glass: a plate, a raised frame, sometimes a grille
        sheet(a, b, FL-1, G0, R-.02); y = R*math.cos(rad(-5))-.03
        for z0, z1 in ((.0, .13), (.60, .70)): box("sillrail", (a, y-.035, z0), (b, y+.05, z1), "iron", .005, atlas="shell", grain=0)
        for x in np.arange(a+.2, b-.1, .15): rivet((x, y-.035, .065), (0, -1, 0)); rivet((x, y-.035, .65), (0, -1, 0), .008)
        if i % 2:
            c = (a+b)/2; box("grille", (c-.42, y-.030, .22), (c+.42, y+.03, .50), "bronzed", .006)
            for k in range(7): box("slat", (c-.37, y-.036, .255+k*.034), (c+.37, y-.026, .267+k*.034), "rubber", .001, w=.3)
            for sx in (-.4, .4):
                for z in (.24, .48): rivet((c+sx, y-.030, z), (0, -1, 0), .006)
        ys = -y; box("sillr", (a, ys-.05, 0), (b, ys+.035, .16), "iron", .005, atlas="shell", grain=0); [rivet((x, ys+.035, .08), (0, 1, 0)) for x in np.arange(a+.2, b-.1, .15)]
def ribs():
    for i in range(BAYS+1):
        x = XA+i*BAY; e = i in (0, BAYS); xx = x+(.07 if i == 0 else -.07 if i == BAYS else 0)
        arch("web", R-.075, xx, FL, FR, .17, .13); arch("flange", R-.168, xx, FL, FR, .020, .235); arch("outer", R+.012, xx, FL, FR, .022, .235, w=.7)
        for t in np.arange(FL+3, FR-2, 2.75):
            nrm = -np.array(P(t, 1, 0))+(0, 0, CZ)
            for s in (-.086, .086): rivet(np.array(P(t, R-.178, xx+s)), nrm)
            for s in (-1, 1):
                if not (e and s*(1 if i else -1) < 0): rivet(P(t, R-.085, xx+s*.065), (s, 0, 0), .010)
        for t, sg in ((FL, 1), (FR, -1)):   # feet
            y = sg*(R*math.cos(rad(FL))-.13); box("foot", (xx-.17, y-.15, 0), (xx+.17, y+.13, .035), "iron", .005, atlas="shell"); box("shoe", (xx-.095, y-.09, .03), (xx+.095, y+.1, .20), "iron", .008, atlas="shell")
            for sx in (-.135, .135): lathe("bolt", rnd([(0, 0), (.017, 0), (.017, .014), (0, .016)], .003), "rivet", (xx+sx, y-.08*sg, .035), 6); fix(ALL[-1], w=.3)
        # plates where the long bars cross
        for th in BARS[1:]:
            u = Vector((0, math.cos(rad(th)), math.sin(rad(th)))); w0 = .30 if not e else .2
            sweep("gusset", [P(th, R-.186, xx-w0/2), P(th, R-.186, xx+w0/2)], rect(.27, .014, .003), "iron", up=tuple(u), w=.9, atlas="shell"); harden(ALL[-1])
            for sx in (-w0/2+.035, w0/2-.035):
                for dt in (-1.9, 1.9): rivet(P(th+dt, R-.193, xx+sx), -np.array(u), .013)
    for i in range(BAYS):
        a, b = XA+i*BAY, XA+(i+1)*BAY
        for th in BARS:
            u = -np.array(P(th, 1, 0))+(0, 0, CZ); beam("bar", a, b, th, .12, .085, r=R-.05); beam("barf", a, b, th, .016, .17, r=R-.115); beam("baro", a, b, th, .02, .17, r=R+.012, w=.6)
            tv = np.array((0, -math.sin(rad(th)), math.cos(rad(th))))
            for x in np.arange(a+.26, b-.2, .19):
                for s in (-.058, .058): rivet(np.array(P(th, R-.123, x))+tv*s, u, .009)
        # stiffeners on the solid side
        for th in (128, 158): beam("stiff", a, b, th, .07, .05, r=R-.035); beam("stifff", a, b, th, .012, .12, r=R-.072)
def panes():
    v, f, uv = [], [], []; n = 44
    for i in range(BAYS):
        a, b = XA+i*BAY, XA+(i+1)*BAY; k = len(v)
        for j in range(n+1):
            t = G0+(G1-G0)*j/n; v += [P(t, R+.004, a), P(t, R+.004, b)]; uv += [(0, j/n), (1, j/n)]
        for j in range(n): f.append((k+2*j, k+2*j+1, k+2*j+3, k+2*j+2))
    me = mesh("window", v, f, uv); p = me.polygons[0]
    if p.normal.dot(Vector((0, 0, CZ))-Vector((0, p.center.y, p.center.z))) < 0: me.flip_normals()
    o = obj("window", me, "glass", 0); o["nobake"] = 1
def rails():
    y = 2.92
    for sg in (1, -1):
        x1 = XB-.12 if sg > 0 else 3.9; tube("rail", [(XA+.12, sg*y, .98), (x1, sg*y, .98)], .026, "brass", 20)
        for i in range(BAYS+1):
            x = XA+i*BAY+(.07 if i == 0 else -.07 if i == BAYS else 0)
            if x > x1+.1: continue
            lathe("knuckle", rnd([(0, -.04), (.034, -.04), (.036, 0), (.034, .04), (0, .04)], .008), "brass", (x, sg*y, .98), 28, rot=(0, PI/2, 0)); tube("arm", [(x, sg*(y+.02), .975), (x, sg*(y+.09), .955), (x, sg*(y+.13), .90), (x, sg*(y+.17), .87), (x, sg*(y+.24), .86)], .013, "brass", 12); lathe("rosette", rnd([(0, 0), (.036, 0), (.036, .012), (.014, .02), (0, .02)], .004), "brass", (x, sg*(y+.195), .862), 24, rot=(sg*PI/2, 0, 0))

def hatch(x, y, sg, name="hatch", port=True, wheel=True):
    """An arched bulkhead door on the wall at x; sg is the way it faces."""
    w, h = .46, 1.52; pts = [(-w, 0), (-w, h)]+[(-w*math.cos(t), h+w*math.sin(t)) for t in np.linspace(0, PI, 25)[1:-1]]+[(w, h), (w, 0)]
    def pan(nm, k, x0, x1, m, zb):
        q = [(a*k, zb if b == 0 else h+(b-h)*k if b > h else b) for a, b in pts]; n = len(q); v = [(x+sg*x0, y+a, b) for a, b in q]+[(x+sg*x1, y+a, b) for a, b in q]; f = [list(range(n, 2*n))]+[(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]; me = mesh(nm, v, f); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if all(abs(p.co.x-x-sg*x1) < 1e-6 for p in e.verts)], offset=.008, segments=2, profile=.5, affect="EDGES"); bm.to_mesh(me); bm.free(); boxuv(me, 2); o = obj(nm, me, m, 1.0, "shell"); harden(o)
        if o.data.polygons[0].normal.x*sg < 0: o.data.flip_normals()
    pan(name, .98, 0, .055, "iron", .10); fr = [(x+sg*.045, y+a*1.07, (.02 if b == 0 else h+(b-h)*1.07 if b > h else b)) for a, b in pts]; sweep(name+"frame", fr, rect(.10, .10, .008), "iron", up=(1, 0, 0), atlas="shell"); harden(ALL[-1])
    L = np.r_[0, np.cumsum([math.dist(fr[i], fr[i+1]) for i in range(len(fr)-1)])]
    for s in np.arange(.08, L[-1]-.05, .115): i = min(len(fr)-2, int(np.searchsorted(L, s)-1)); t = (s-L[i])/(L[i+1]-L[i]); p = np.array(fr[i])*(1-t)+np.array(fr[i+1])*t; rivet(p+(sg*.05, 0, 0), (sg, 0, 0), .010)
    box("step", (min(x, x+sg*.16), y-w*1.12, 0), (max(x, x+sg*.16), y+w*1.12, .085), "iron", .008, atlas="shell")
    if port:
        ro = (0, sg*PI/2, 0); lathe("portr", rnd([(.125, .0), (.185, .0), (.185, .03), (.155, .045), (.125, .035), (.125, 0)], .006), "brass", (x+sg*.055, y, 1.50), 56, rot=ro); lathe("portg", [(.128, 0), (.09, .012), (0, .018)], "record", (x+sg*.066, y, 1.50), 40, rot=ro)
        for i in range(8): a = (i+.5)/8*2*PI; lathe("portb", rnd([(0, 0), (.011, 0), (.011, .012), (0, .015)], .003), "brass", (x+sg*.093, y+.165*math.cos(a), 1.50+.165*math.sin(a)), 6, rot=ro)
    if wheel:
        zc, xc = 1.02, x+sg*.15; tube("wheel", [(xc, y+.155*math.cos(t), zc+.155*math.sin(t)) for t in np.linspace(0, 2*PI, 48, endpoint=False)], .013, "brass", 12, closed=True); lathe("hub", rnd([(0, -.095), (.022, -.095), (.024, .02), (.012, .03), (0, .03)], .005), "brass", (xc, y, zc), 24, rot=(0, sg*PI/2, 0))
        for i in range(5): t = i/5*2*PI+.3; tube("spoke", [(xc, y, zc), (xc, y+.15*math.cos(t), zc+.15*math.sin(t))], .008, "brass", 10)
    for z in (.42, 1.62): box("hinge", (min(x, x+sg*.08), y+w*.80, z-.05), (max(x, x+sg*.08), y+w*1.22, z+.05), "bronzed", .010, 3); [rivet((x+sg*.08, y+w*q, z), (sg, 0, 0), .010) for q in (.88, 1.14)]
def bulkheads():
    for x, sg in ((XA, 1), (XB, -1)):
        N = 30; v, uv, f = [], [], []; T_ = np.linspace(FR, FL, N+1)
        # vertical strakes, each a little proud of its neighbour
        ys = np.linspace(-R, R, 7)
        for i in range(6):
            a, b = ys[i]-.02, ys[i+1]+.02; d = .006*(i % 2); m = 10; k = len(v); of = rs.random()*2
            for j in range(m+1): yy = max(-R, min(R, a+(b-a)*j/m)); zt = CZ+math.sqrt(max(0, R*R-yy*yy)); zb = max(-.02, CZ-math.sqrt(max(0, R*R-yy*yy))); v += [(x+sg*d, yy, zb), (x+sg*d, yy, zt)]; uv += [(yy+of, zb), (yy+of, zt)]
            for j in range(m): f.append((k+2*j, k+2*j+2, k+2*j+3, k+2*j+1))
            for z in np.arange(.25, CZ+math.sqrt(max(0, R*R-ys[i]**2))-.2, .125):
                if 0 < i and not (abs(ys[i]-(1.35 if sg < 0 else 0)) < .56 and z < 2.1) and not (sg < 0 and ys[i] < -.6 and z < 2.3): rivet((x+sg*.006, ys[i]+.0, z), (sg, 0, 0), .009)
        me = mesh("bulk", v, f, uv); o = obj("bulk", me, "iron", 1.0, "shell", smooth=False)
        if me.polygons[0].normal.x*sg < 0: me.flip_normals()
        box("kick", (min(x, x+sg*.05), -3.2, 0), (max(x, x+sg*.05), 3.2, .15), "iron", .005, atlas="shell", grain=1)
        for z, yy in ((2.62, 2.45),): box("girt", (min(x, x+sg*.06), -yy, z-.06), (max(x, x+sg*.06), yy, z+.06), "iron", .006, atlas="shell", grain=1); [rivet((x+sg*.06, q, z), (sg, 0, 0)) for q in np.arange(-yy+.1, yy, .17)]
    hatch(XA, 0, 1, "hatch"); hatch(XB, 1.35, -1, "door", port=True)
    # the depth gauge, beside the way in
    x, y, z = XA+.006, -1.35, 1.66; ro = (0, PI/2, 0); lathe("bezel", rnd([(.17, 0), (.225, 0), (.225, .05), (.20, .075), (.175, .06), (.17, .03)], .008), "brass", (x, y, z), 72, rot=ro); a = np.linspace(0, 2*PI, 48, endpoint=False); me = mesh("face", [(x+.034, y+.178*math.cos(t), z+.178*math.sin(t)) for t in a], [tuple(range(48))], [(.5+.5*.96*math.cos(t), .5+.5*.96*math.sin(t)) for t in a]); o = obj("face", me, "dial", 1.6, smooth=False)
    if o.data.polygons[0].normal.x < 0: o.data.flip_normals()
    tube("gpipe", [(x+.03, y, z-.22), (x+.03, y, .42), (x+.03, y+.03, .36), (x+.03, y+.10, .33), (x+.03, y+.62, .33)], .012, "brass", 12); lathe("gvalve", rnd([(0, 0), (.03, 0), (.03, .012), (0, .012)], .004), "brass", (x+.075, y, .82), 20, rot=ro)

# ===================================================================== LAMPS
def lantern(at, power=17, hang=True):
    """A caged ship's lantern. at: the middle of the glass."""
    x, y, z = at
    lathe("jar", smooth_prof([(.030, -.088), (.050, -.080), (.058, -.045), (.058, .035), (.050, .066), (.040, .078)], 4), "jar", at, 28); lathe("bulb", smooth_prof([(0, -.052), (.016, -.046), (.026, -.022), (.022, .008), (.012, .034), (.011, .05)], 4), "opal", at, 20)
    lathe("lcap", rnd([(0, .118), (.02, .118), (.024, .102), (.055, .094), (.066, .074), (.066, .060), (.052, .060)], .005), "brass", at, 32); lathe("lbot", rnd([(0, -.102), (.018, -.102), (.03, -.094), (.036, -.084), (0, -.084)], .004), "brass", at, 24)
    for zz, r in ((-.045, .067), (.018, .067)): tube("lring", [(x+r*math.cos(t), y+r*math.sin(t), z+zz) for t in np.linspace(0, 2*PI, 28, endpoint=False)], .0036, "brass", 6, closed=True)
    for i in range(6): t = i/6*2*PI+.2; tube("lbar", [(x+r*math.cos(t), y+r*math.sin(t), z+zz) for r, zz in ((.062, .064), (.067, .03), (.067, -.045), (.055, -.076), (.03, -.094))], .0038, "brass", 6)
    light("POINT", (x, y, z-.012), power*2.6, .028)
def walllamp(x, th=168.5):
    """On a rib of the solid side, leaning into the room."""
    p = np.array(P(th, R-.178, x)); q = p+(0, .20, .05); lathe("lrose", rnd([(0, 0), (.055, 0), (.055, .012), (.02, .02), (0, .02)], .004), "brass", tuple(p), 28, rot=(-PI/2-rad(11), 0, 0)); tube("larm", [tuple(p), tuple(p+(0, .08, .10)), tuple(p+(0, .15, .135)), tuple(q+(0, 0, .085)), tuple(q+(0, 0, .05))], .010, "brass", 12); lantern((q[0], q[1], q[2]-.07), 20)

# ======================================================================= BAR
BC = (7.0, -3.0); BR = 2.5
def bar():
    cx, cy = BC; a0, a1 = 90, 184
    turn("barfront", ring_(BR-.14, BR-.10, .10, 1.02, .002), "bronzed", cx, cy, a0, a1, 72); turn("plinth", ring_(BR-.4, BR-.04, 0, .13), "iron", cx, cy, a0, a1, 60)
    for z0, z1, r in ((.13, .23, BR-.055), (.90, 1.02, BR-.055)): turn("railb", ring_(BR-.14, r, z0, z1, .008), "bronzed", cx, cy, a0, a1, 72)
    n = 8
    for i in range(n+1): c = a0+(a1-a0)*i/n; turn("stile", ring_(BR-.14, BR-.058, .22, .91, .008), "bronzed", cx, cy, c-1.35, c+1.35, 4)
    for i in range(n):   # a bead round every panel
        c0, c1 = a0+(a1-a0)*i/n+2.1, a0+(a1-a0)*(i+1)/n-2.1; r = BR-.092; q = [(cx+r*math.cos(rad(t)), cy+r*math.sin(rad(t)), z) for t, z in [(t, .29) for t in np.linspace(c0, c1, 8)]+[(c1, z) for z in np.linspace(.29, .84, 6)[1:-1]]+[(t, .84) for t in np.linspace(c1, c0, 8)]+[(c0, z) for z in np.linspace(.84, .29, 6)[1:-1]]]; tube("bead", q, .009, "brass", 8, closed=True)
    turn("bartop", ring_(BR-.62, BR+.075, 1.03, 1.078, .010), "verde", cx, cy, a0, a1, 90); turn("nosing", rnd([(BR+.070, 1.034), (BR+.092, 1.034), (BR+.092, 1.074), (BR+.070, 1.074), (BR+.070, 1.034)], .007), "brass", cx, cy, a0, a1, 90)
    turn("backin", [(BR-.56, 0), (BR-.56, 1.03)], "iron", cx, cy, a0, a1, 40, w=.5); turn("strip", ring_(BR-.045, BR-.03, 1.0215, 1.0285, .001), "led", cx, cy, a0, a1, 60)
    for i in range(10): c = a0+(a1-a0)*(i+.5)/10; p = (cx+(BR+.0)*math.cos(rad(c)), cy+(BR+.0)*math.sin(rad(c)), 1.012); light("AREA", p, 1.5, .02, to=(cx+(BR-.10)*math.cos(rad(c)), cy+(BR-.10)*math.sin(rad(c)), .3), sy=.36); LIGHTS[-1]["alongy"] = False; LIGHTS[-1]["ax"] = (-math.sin(rad(c)), math.cos(rad(c)), 0)
    rr = BR+.17; tube("footrail", [(cx+rr*math.cos(rad(t)), cy+rr*math.sin(rad(t)), .19) for t in np.linspace(a0+1, a1-6, 60)], .021, "brass", 18)
    for t in np.linspace(a0+4, a1-10, 6): u = np.array((math.cos(rad(t)), math.sin(rad(t)))); c = np.array((cx, cy)); tube("frarm", [(*(c+u*rr), .19), (*(c+u*(rr-.10)), .17), (*(c+u*(BR-.08)), .165)], .010, "brass", 10); lathe("frb", [(.030*math.sin(q), -.030*math.cos(q)) for q in np.linspace(0, PI, 14)], "brass", (*(c+u*rr), .19), 22)
    # Canopy: a hoop hung from the vault, lanterns under it.
    z = 2.30; turn("hoop", ring_(BR-.22, BR+.14, z, z+.13, .008), "bronzed", cx, cy, a0, 164, 80); turn("hoopb", rnd([(BR+.135, z+.02), (BR+.155, z+.02), (BR+.155, z+.045), (BR+.135, z+.045), (BR+.135, z+.02)], .006), "brass", cx, cy, a0, 164, 80); turn("hoopt", rnd([(BR+.135, z+.095), (BR+.15, z+.095), (BR+.15, z+.115), (BR+.135, z+.115), (BR+.135, z+.095)], .006), "brass", cx, cy, a0, 164, 80)
    for t in np.arange(a0+3, 163, 4.2): u = np.array((math.cos(rad(t)), math.sin(rad(t)), 0)); rivet(np.array((cx, cy, z+.07))+u*(BR+.14), u, .008)
    for t in (99, 120, 141, 160):
        p = np.array((cx+(BR-.04)*math.cos(rad(t)), cy+(BR-.04)*math.sin(rad(t)))); zt = CZ+math.sqrt(R*R-p[1]**2); tube("hang", [(*p, z+.12), (*p, zt-.02)], .010, "brass", 10); lathe("hcol", rnd([(0, 0), (.03, 0), (.03, .02), (.012, .03), (0, .03)], .004), "brass", (*p, z+.13), 20)
    for t in (96, 113, 130, 147): p = (cx+(BR-.02)*math.cos(rad(t)), cy+(BR-.02)*math.sin(rad(t))); tube("lchain", [(*p, z), (*p, z-.10)], .006, "brass", 8); lantern((*p, z-.20), 15)
    # Behind: shelves in an arch on the end wall, built facing -Y then turned.
    with G() as g:
        w = 1.75; box("bbtop", (0, -.42, .93), (w, 0, .968), "verde", .004, 3, grain=0); box("bbb", (0, -.40, 0), (w, 0, .93), "bronzed", .006, w=.7); box("bback", (0, -.03, .968), (w, -.02, 2.2), "mirror", 0); box("bs0", (0, -.27, .968), (.035, 0, 2.2), "walnut", .003); box("bs1", (w-.035, -.27, .968), (w, 0, 2.2), "walnut", .003); box("bs2", (0, -.27, 2.2), (w, 0, 2.245), "walnut", .003, grain=0)
        Q = random.Random(5); kinds = ["bottleb", "bottleg", "bottlec", "bottlek", "bottleb", "bottlec"]
        for zi, zz in enumerate((.968, 1.37, 1.77)):
            if zi: box("gsh", (.035, -.25, zz-.012), (w-.035, -.03, zz), "glass", .001); box("gsb", (.035, -.258, zz-.016), (w-.035, -.245, zz+.002), "brass", .002)
            xx = .10
            while xx < w-.09: h = Q.uniform(.25, .32); bottle(xx, -.13+Q.uniform(-.02, .02), zz, Q.randrange(4), Q.choice(kinds), cap=Q.choice(["brass", "blackwood", "walnut"]), h=h); xx += Q.uniform(.095, .14)
            zt = (1.358, 1.758, 2.2)[zi]; box("ledc", (.05, -.055, zt-.010), (w-.05, -.045, zt-.004), "led", 0); light("AREA", (w/2, -.07, zt-.014), 3.6, .014, to=(w/2, -.16, zt-.4), sy=w-.1, col=(1, .63, .33)); LIGHTS[-1]["bb"] = 1
    g.put(XB-.01, -.72, 0, -PI/2)
    for l in LIGHTS:
        if l.pop("bb", 0):
            f = lambda p: (XB-.01+p[1], -.72-p[0], p[2]); l["at"], l["to"] = f(l["at"]), f(l["to"]); l["alongy"] = True
    # On the counter: a tap, a shaker, glasses, a bowl of lemons, a votive.
    def on(t, r=BR-.27): return (cx+r*math.cos(rad(t)), cy+r*math.sin(rad(t)))
    z = 1.079; tx, ty = on(128, BR-.36); lathe("tapb", rnd([(0, 0), (.06, 0), (.06, .014), (.034, .026), (.034, .30), (.040, .31), (.040, .33), (0, .345)], .005), "brass", (tx, ty, z), 36); u = np.array((math.cos(rad(128)), math.sin(rad(128)), 0)); s_ = np.array((-u[1], u[0], 0))
    for k in (-1, 0, 1):
        b = np.array((tx, ty, z+.27))+s_*k*.075; k and tube("taparm", [tuple(np.array((tx, ty, z+.27))), tuple(b)], .014, "brass", 12); tube("tapsp", [tuple(b), tuple(b+u*.05), tuple(b+u*.085-(0, 0, .02)), tuple(b+u*.09-(0, 0, .07))], .010, "brass", 12); tube("taph", [tuple(b+(0, 0, .01)), tuple(b+(0, 0, .05))], .007, "brass", 10); lathe("taphd", smooth_prof([(0, 0), (.010, .004), (.014, .05), (.017, .09), (.010, .12), (0, .125)]), "walnut", tuple(b+(0, 0, .05)), 20)
    p = on(140); lathe("shaker", rnd([(0, 0), (.036, 0), (.045, .125), (.044, .128), (.036, .165), (.022, .185), (.022, .215), (0, .220)], .006), "steel", (*p, z), 40); p = on(143.5, BR-.33); lathe("shaker", rnd([(0, 0), (.034, 0), (.043, .13), (.040, .13), (.032, .004), (0, .004)], .003), "steel", (*p, z), 40)
    for i, t in enumerate((112, 114.6, 117.2)): coupe(*on(t, BR-.40+.03*(i % 2)), z, 36, 3)
    for i, t in enumerate((150, 152.4, 154.8)): tumbler(*on(t, BR-.42), z)
    tumbler(*on(107, BR-.12), z+.005, True, True); p = on(107, BR-.12); lathe("coaster", rnd([(0, 0), (.05, 0), (.05, .005), (0, .005)], .002), "oxblood", (*p, z), 32); candle(*on(122, BR-.10), z, .06); candle(*on(159, BR-.14), z, .06)
    p = on(133.5, BR-.16); lathe("bowl", rnd([(0, 0), (.045, 0), (.05, .008), (.11, .05), (.12, .07), (.116, .071), (.10, .052), (.04, .013), (0, .012)], .006), "bronzed", (*p, z), 48); rr = random.Random(8)
    for i, (dx, dy, dz) in enumerate(((0, 0, .05), (.055, .01, .055), (-.05, .03, .054), (-.015, -.055, .055), (.01, 0, .105))): o = lathe("fruit", smooth_prof([(0, -.041), (.006, -.039), (.020, -.030), (.030, -.010), (.030, .010), (.020, .030), (.007, .037), (.004, .042), (0, .043)]), "lemon", (p[0]+dx, p[1]+dy, z+dz-.008), 24); o.rotation_euler = (rr.uniform(1, 2.1), rr.uniform(0, 1), rr.uniform(0, 6))
    for t in (100, 118, 136, 154): stool(cx+(BR+.42)*math.cos(rad(t)), cy+(BR+.42)*math.sin(rad(t)))
def stool(x, y):
    with G() as g:
        lathe("sb", rnd([(0, 0), (.20, 0), (.20, .010), (.17, .020), (.05, .05), (.032, .10), (.030, .16), (0, .16)], .006), "brass", n=56); lathe("st", [(.027, .12), (.027, .60)], "brass", n=24); lathe("scol", rnd([(.026, .30), (.036, .30), (.036, .34), (.026, .34)], .004), "brass", n=28); lathe("sr", [(.165+.010*math.cos(t), .23+.010*math.sin(t)) for t in np.linspace(0, 2*PI, 14)], "brass", n=48)
        for i in range(3): t = i/3*2*PI+.5; tube("ssp", [(0, 0, .23), (.165*math.cos(t), .165*math.sin(t), .23)], .007, "brass", 8)
        lathe("sp", rnd([(.02, .58), (.10, .60), (.185, .640), (.195, .650), (.195, .672), (0, .672)], .005), "brass", n=48); lathe("ss", smooth_prof([(.19, .672), (.203, .682), (.207, .705), (.198, .735), (.165, .752), (.09, .760), (0, .757)], 6), "oxblood", n=56, w=1.0)
        for i in range(36): t = i/36*2*PI; lathe("nail", [(.005*math.sin(q), .004*math.cos(q)) for q in np.linspace(PI/2, 0, 3)], "brass", (.2045*math.cos(t), .2045*math.sin(t), .686), 6, rot=(0, PI/2, t))
    g.put(x, y, 0, rs.random()*6)

# =================================================================== SEATING
def armchair(x, y, yaw, seed=0):
    """Buttoned green velvet: one horseshoe of back and arms, a loose cushion, turned legs. Faces +X."""
    with G() as g:
        # The horseshoe seen from above, by arc length: arm, back, arm.
        a, b, fx, bx = .335, .37, .36, -.08; pts = [(fx-(fx-bx)*k/30, a) for k in range(30)]+[(bx-b*math.sin(t)*.86, a*math.cos(t)) for t in np.linspace(0, PI, 70)]+[(bx+(fx-bx)*k/30, -a) for k in range(1, 31)]; Q = np.array(pts); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; S = L[-1]; n = 176; s = np.linspace(0, S, n); H = np.stack([np.interp(s, L, Q[:, i]) for i in (0, 1)], 1); Tn = np.gradient(H, axis=0); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True); N_ = np.stack([Tn[:, 1], -Tn[:, 0]], 1)
        if (N_[n//2]*(H[n//2]-(0, 0))).sum() < 0: N_ = -N_
        w_, h_ = .165, .21; prof = [(.050, .155), (.058, .165)]+[(.060, z) for z in np.linspace(.19, .86, 12)]; V, UV, F = [], [], []; dots = []; ni = 52
        def top(q): t = abs(q/S-.5)*2; return .92-.27*(lambda k: k*k*(3-2*k))(max(0, min(1, (t-.40)/.27)))
        for i in range(n):
            q = s[i]; tz = top(q); t = abs(q/S-.5)*2; back = 1-max(0, min(1, (t-.50)/.20)); lean = .085*(lambda k: k*k*(3-2*k))(max(0, min(1, (.75-t)/.5))); e = min(q, S-q)/.055; cap = math.sqrt(max(0, 1-(1-min(1, e))**2)); rr = .062
            sec = [(.050, .15), (.058, .16)]+[(.060-.004*math.sin(k/11*PI), z) for k, z in enumerate(np.linspace(.19, tz-rr*1.2, 12))]+[(.012+(rr+.004)*math.cos(p), tz-rr+rr*math.sin(p)) for p in np.linspace(-.25, PI+.15, 15)]+[(-.052, z) for z in np.linspace(tz-rr*1.35, .36, ni)]+[(-.050, .30)]
            for j, (d, z) in enumerate(sec):
                inside = 29 <= j < 29+ni; k = 0
                if inside and back > 0:
                    A, B = (q-S/2)/w_+(z-.47)/h_, (q-S/2)/w_-(z-.47)/h_; pil = (abs(math.sin(PI*A))*abs(math.sin(PI*B)))**.42; nb = math.exp(-((A-round(A))**2+(B-round(B))**2)*26); edge = max(0, min(1, (tz-rr-z)/.05)); k = back*edge*(.034*pil-.012*nb-.014)
                d2 = (d+.0)*(.30+.70*cap)-k; lz = lean*max(0, z-.36)/.5; p = H[i]+N_[i]*(d2+lz); zz = z if z < .2 else .15+(z-.15)*(1-.05*(1-cap)); V.append((p[0]+(0), p[1], zz)); UV.append((q, j*.022))
            prs = len(sec)
        for i in range(n-1):
            for j in range(prs-1): F.append((i*prs+j, (i+1)*prs+j, (i+1)*prs+j+1, i*prs+j+1))
        F += [tuple(range(prs)), tuple(range((n-1)*prs+prs-1, (n-1)*prs-1, -1))]
        me = mesh("shell", V, F, UV); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = obj("shell", me, "velvet", 1.0); bump(o, .0025, 9, seed)
        for A in range(-9, 10):
            for B in range(-9, 10):
                q = S/2+(A+B)/2*w_; z = .47+(A-B)/2*h_; t = abs(q/S-.5)*2
                if t > .58 or z < .47 or z > top(q)-.10: continue
                i = int(np.interp(q, s, np.arange(n))); lean = .085*(lambda k: k*k*(3-2*k))(max(0, min(1, (.75-t)/.5))); p = H[i]+N_[i]*(-.052+.026+lean*max(0, z-.36)/.5-.004); m = -N_[i]; lathe("vbtn", [(.0115*math.sin(u), .006*math.cos(u)) for u in np.linspace(PI/2, 0, 5)], "velvet", (p[0], p[1], z), 12, w=.5, rot=Vector((m[0], m[1], 0)).to_track_quat("Z", "Y").to_euler())
        # piping along the front of the arms, the seat frame, a crowned cushion
        box("frame", (-.34, -.33, .15), (.365, .33, .30), "velvet", .035, 5); nn = 40; v, uv, f = [], [], []
        for side in (1, -1):
            for i in range(nn+1):
                for j in range(nn+1): u = -1+2*i/nn; w = -1+2*j/nn; cu = u*math.sqrt(1-.10*w*w); cw = w*math.sqrt(1-.12*u*u); e_ = max(0, 1-max(abs(u), abs(w))**6)**.42; v.append((.075+cu*.325, cw*.285, .375+side*(.035+.050*(1-.5*(u*u+w*w)))*e_-(.012*math.exp(-((u/.45)**2+(w/.45)**2)) if side > 0 else 0))); uv.append((cu*.335, cw*.272))
        q0 = (nn+1)**2
        for i in range(nn):
            for j in range(nn): k = i*(nn+1)+j; f.append((k, k+nn+1, k+nn+2, k+1)); f.append((q0+k, q0+k+1, q0+k+nn+2, q0+k+nn+1))
        me = mesh("cush", v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(me); bm.free(); o = obj("cush", me, "velvet", 1.0); bump(o, .004, 6, seed)
        tube("pipe", [(.075+math.copysign(1, math.cos(t))*abs(math.cos(t))**.22*.317, math.copysign(1, math.sin(t))*abs(math.sin(t))**.22*.277, .375) for t in np.linspace(0, 2*PI, 110, endpoint=False)], .0055, "velvet", 8, closed=True, w=.4)
        for sx, sy in ((.31, .30), (.31, -.30), (-.27, .24), (-.27, -.24)): lathe("leg", smooth_prof([(0, .012), (.013, .012), (.016, .035), (.022, .07), (.016, .085), (.026, .10), (.028, .125), (.030, .17)], 4), "walnut", (sx, sy, 0), 24); lathe("ferr", rnd([(0, 0), (.015, 0), (.016, .02), (0, .02)], .003), "brass", (sx, sy, 0), 20)
    g.put(x, y, 0, yaw)
def table(x, y, r=.36, drink=0):
    z = .60; lathe("ttop", rnd([(0, z-.022), (r-.02, z-.022), (r-.012, z), (0, z)], .003), "verde", (x, y, 0), 72); lathe("trim", rnd([(r-.012, z-.034), (r+.006, z-.034), (r+.010, z-.028), (r+.010, z), (r-.012, z+.002), (r-.012, z-.034)], .004), "brass", (x, y, 0), 72)
    lathe("ped", smooth_prof([(0, 0), (.20, .002), (.205, .012), (.19, .024), (.09, .045), (.045, .09), (.034, .16), (.034, .44), (.045, .50), (.10, .55), (.14, .566), (0, .567)], 4), "bronzed", (x, y, 0), 48, w=.8); a = rs.random()*6; candle(x+.08*math.cos(a), y+.08*math.sin(a), z, .055)
    if drink: p = (x+.17*math.cos(a+2.2), y+.17*math.sin(a+2.2)); tumbler(*p, z, True, True); p = (x+.2*math.cos(a+3.6), y+.2*math.sin(a+3.6)); coupe(*p, z, 40, 4)
def gramophone(x, y, yaw):
    with G() as g:
        box("gcab", (-.27, -.27, .10), (.27, .27, .72), "walnut", .008, 3); box("gplinth", (-.255, -.255, 0), (.255, .255, .10), "blackwood", .004); box("gtop", (-.29, -.29, .72), (.29, .29, .745), "walnut", .008, 3, grain=0)
        for s in (-1, 1): box("gdoor", (.27, min(s*.004, s*.25), .13), (.283, max(s*.004, s*.25), .69), "walnut", .004); lathe("gknob", rnd([(.004, 0), (.004, .010), (.010, .014), (.010, .022), (0, .024)], .003), "brass", (.283, s*.035, .42), 18, rot=(0, PI/2, 0))
        z = .745; box("gbox", (-.20, -.20, z), (.20, .20, z+.15), "walnut", .010, 3); box("gbase", (-.215, -.215, z), (.215, .215, z+.022), "walnut", .007, 3); zz = z+.15
        lathe("platter", rnd([(0, 0), (.150, 0), (.150, .012), (0, .012)], .003), "brass", (0, 0, zz+.006), 56); lathe("record", [(0, .0045)]+[(r, .0045+.0006*(k % 2)) for k, r in enumerate(np.linspace(.052, .144, 40))]+[(.146, .003), (.146, 0)], "record", (0, 0, zz+.018), 72); lathe("label", [(0, 0), (.046, 0)][::-1], "oxblood", (0, 0, zz+.0232), 36); lathe("spin", rnd([(0, 0), (.004, 0), (.004, .012), (0, .013)], .001), "brass", (0, 0, zz+.018), 10)
        tube("crank", [(0, -.20, z+.07), (0, -.27, z+.07), (0, -.275, z+.03), (0, -.28, z-.02), (0, -.33, z-.022)], .006, "brass", 10); tube("tone", [(.05, .06, zz+.045), (-.02, .13, zz+.06), (-.13, .17, zz+.07), (-.185, .14, zz+.09), (-.20, .08, zz+.12)], .010, "brass", 12); lathe("sbox", rnd([(0, -.009), (.026, -.009), (.026, .009), (0, .009)], .004), "steel", (.055, .052, zz+.042), 28, rot=(PI/2, 0, .7))
        # the horn: a swept flower, its rim in eight petals
        path = [np.array(p) for p in ((-.20, .08, zz+.12), (-.205, .02, zz+.22), (-.20, -.02, zz+.33), (-.17, -.02, zz+.43), (-.10, -.02, zz+.51), (.0, -.02, zz+.565), (.10, -.02, zz+.60), (.19, -.02, zz+.62))]; path = [p for p in smooth_prof([(0, 0)]*2)][:0] or path; m = 40; PP = np.array([[np.interp(t, np.linspace(0, 1, len(path)), [p[i] for p in path]) for i in range(3)] for t in np.linspace(0, 1, m)]); [PP.__setitem__(slice(1, -1), (PP[:-2]+2*PP[1:-1]+PP[2:])/4) for _ in range(6)]
        Pp, T_, S_, U_ = frames(PP, up=(0, 1, 0)); V, UV, F = [], [], []; k = 64
        for i in range(m):
            t = i/(m-1); r = .012+.016*t+.235*t**5.2
            for j in range(k+1): a = j/k*2*PI; pet = 1+.10*t**9*abs(math.cos(a*4)) if t > .5 else 1; V.append(Pp[i]+(S_[i]*math.cos(a)+U_[i]*math.sin(a))*r*pet+T_[i]*(-.02*t**9*(1-abs(math.cos(a*4))))); UV.append((a*.1, t))
        for i in range(m-1):
            for j in range(k): q = i*(k+1)+j; F.append((q, q+1, q+k+2, q+k+1))
        me = mesh("horn", V, F, UV); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = obj("horn", me, "brass", 0); md = o.modifiers.new("s", "SOLIDIFY"); md.thickness = .003; md.offset = 0
    g.put(x, y, 0, yaw)

def place():
    floor(); plates(); ribs(); panes(); rails(); bulkheads(); T("shell")
    for x in (-5.25, -3.5, -1.75, 0, 1.75): walllamp(x)
    for y in (-.86, .86): p = (XA+.006, y, 2.02); lathe("lrose", rnd([(0, 0), (.055, 0), (.055, .012), (.02, .02), (0, .02)], .004), "brass", p, 28, rot=(0, PI/2, 0)); tube("larm", [p, (p[0]+.08, y, 2.10), (p[0]+.15, y, 2.12), (p[0]+.18, y, 2.07), (p[0]+.18, y, 2.04)], .010, "brass", 12); lantern((p[0]+.18, y, 1.92), 12)
    bar(); T("bar")
    armchair(-2.75, 1.70, .42, 1); armchair(-.75, 1.72, PI-.36, 2); table(-1.75, 1.95, drink=1); armchair(1.35, 1.78, .36, 3); armchair(3.35, 1.74, PI-.42, 4); table(2.35, 1.98)
    armchair(-3.55, -1.90, .30, 5); armchair(-1.45, -1.95, PI-.34, 6); table(-2.5, -2.05, drink=1); gramophone(.35, -2.35, PI/2); T("seats")
    with G() as g: telescope(0, 0)
    xform(g.o, Matrix.Translation((-4.7, 1.7, 0)) @ Matrix.Rotation(rad(62)-PI, 4, "Z") @ Matrix.Scale(1.18, 4)); rivets(); T("rivets"); bpy.context.view_layer.update()
if __name__ == "__main__": place(); K.finish()
