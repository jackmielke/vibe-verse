"""Builds The Attic in Blender: the room behind the round door in the first drawing.

  python attic/build.py <work dir>          -> <work>/lounge.blend

Blender axes, metres: the room runs along X, from the round window that looks
out to sea (-X) to the round blue door you come in by (+X); the roof slopes
down to low knee walls at y = -W and +W, z up. src/attic/layout.ts holds the
same numbers for the browser, whose axes are (x, z, -y).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from build import *
import build as K
MATS.update({
    "kraft": M((1, 1, 1), .88, tex="kraft_c", nrm="kraft_n", tile=(.5, .5), ns=.5),
    "cardwin": M((1, 1, 1), .85, tex="cardwin_c", tile=(1, 1)),
    "drawing": M((1, 1, 1), .8, tex="drawing_c", tile=(1, 1)),
    "pine": M((1.05, .92, .78), .55, tex="oak_c", nrm="oak_n", rmap="oak_r", tile=(1, 1), ns=.7),
    "bluepaint": M(hx("2f5fb8"), .48, nrm="plaster_n", tile=(.8, .8), ns=.25),
    "redpaint": M(hx("b8402c"), .6), "cream": M(hx("efe4cc"), .5),
    "crayonr": M(hx("d23a2a"), .45), "crayonb": M(hx("2f62c8"), .45), "crayony": M(hx("f0c030"), .45), "crayong": M(hx("3f9a3c"), .45),
})
X0, X1, W, KN, RZ = -3.6, 3.6, 2.4, 1.1, 3.1
WIN = (0.0, 1.6, 0.62)      # the round window on the -X gable: y, z, radius
DOOR = (0.0, 0.93, 0.88)    # the round door on the +X gable
SL = math.atan2(RZ-KN, W); LS = math.hypot(W, RZ-KN)
def roofz(y): return KN+(RZ-KN)*(1-abs(y)/W)

def floor():
    v, f, uv, col = [], [], [], []; y = -W-0.02; i = 0
    while y < W+0.02:
        wb = 0.16; x = X0-0.02; first = True
        while x < X1+0.02:
            L = float(rs.uniform(.3, 2.6) if first else rs.uniform(1.3, 2.6)); first = False; x1 = min(x+L, X1+0.02); b = len(v); k = rs.integers(10); off = rs.random()*0.4; tone = float(np.clip(1+rs.normal()*0.09, .8, 1.2)); c = (tone*1.02, tone, tone*.97, 1)
            for (px, py, u, vv) in ((x+.002, y+.002, .009, 0), (x1-.002, y+.002, .009, x1-x), (x1-.002, y+wb-.002, .091, x1-x), (x+.002, y+wb-.002, .091, 0)):
                v.append((px, py, rs.normal()*.0002)); uv.append((k*.1+u, off+vv*.99))
            f.append((b, b+1, b+2, b+3)); col.extend([c]*4); x = x1
        y += wb; i += 1
    me = mesh("floor", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(col).ravel())
    o = obj("floor", me, "oak", 1.0, "shell", smooth=False); o["planar"] = 1
    box("underfloor", (X0-.3, -W-.3, -.2), (X1+.3, W+.3, -.012), "rubber", 0, w=0.0)

def cut(o, at, r, axis_rot):
    """A round hole through a wall."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=1.0, location=at, rotation=axis_rot); c = bpy.context.active_object
    md = o.modifiers.new("hole", "BOOLEAN"); md.object = c; md.operation = "DIFFERENCE"; md.solver = "EXACT"
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name); bpy.data.objects.remove(c)

def gable(name, x0, x1, hole):
    pts = [(-W-.08, 0), (W+.08, 0), (W+.08, KN-.06), (0, RZ+.06), (-W-.08, KN-.06)]
    v = [(x, y, z) for x in (x0, x1) for (y, z) in pts]; n = len(pts)
    f = [tuple(range(n))[::-1], tuple(range(n, 2*n))]+[(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]
    me = mesh(name, v, f); o = obj(name, me, "kraft", 1.0, "shell", smooth=False)
    cut(o, ((x0+x1)/2, hole[0], hole[1]), hole[2], (0, PI/2, 0))
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); boxuv(o.data, 2); return o

def shell():
    floor()
    for s in (-1, 1):   # knee walls and the skirting along them
        box(f"knee{s}", (X0-.05, W if s > 0 else -W-.06, 0), (X1+.05, W+.06 if s > 0 else -W, KN), "kraft", 0, atlas="shell")
        box(f"skirt{s}", (X0, s*W-.02 if s > 0 else -W, 0), (X1, W if s > 0 else -W+.02, .08), "pine", .003, grain=0, atlas="shell", w=.5)
        box(f"kneecap{s}", (X0, s*W-.05 if s > 0 else -W, KN-.03), (X1, W if s > 0 else -W+.05, KN+.01), "pine", .004, grain=0, atlas="shell", w=.6)
    gable("gableW", X0-.07, X0, WIN); gable("gableE", X1, X1+.07, DOOR)
    for s in (-1, 1):   # the roof: boards on the slopes, rafters under them, a ridge beam, collar ties
        th = .03; nrm = Vector((0, s*math.sin(SL), math.cos(SL))); mid = Vector((0, s*W/2, (KN+RZ)/2))
        box(f"roof{s}", (-(X1-X0)/2-.1, -LS/2-.08, -th/2), ((X1-X0)/2+.1, LS/2+.08, th/2), "pine", 0, grain=0, atlas="shell", rot=(-s*SL, 0, 0), at=tuple(mid+nrm*th/2))
        for i, x in enumerate(np.linspace(X0+.25, X1-.25, 9)):
            at = mid-nrm*.075; box(f"rafter{s}{i}", (-.035, -LS/2, -.075), (.035, LS/2-.05, .075), "pine", .006, grain=1, rot=(-s*SL, 0, 0), at=(float(x), at.y, at.z), atlas="shell", w=.7)
    box("ridge", (X0, -.06, RZ-.24), (X1, .06, RZ-.02), "pine", .006, grain=0, atlas="shell", w=.7)
    zc = 2.35; yc = W*(RZ-zc)/(RZ-KN)
    for i, x in enumerate(np.linspace(X0+.25, X1-.25, 9)[1:-1:2]): box(f"collar{i}", (x-.03, -yc-.05, zc-.07), (x+.03, yc+.05, zc+.07), "pine", .006, grain=1, atlas="shell", w=.7)
    # The round window: a white ring, a cross of glazing bars, the glass.
    y, z, r = WIN
    lathe("winring", rnd([(r-.005, 0), (r+.07, 0), (r+.07, .09), (r-.005, .09)], .006), "cream", (X0-.08, y, z), 72, rot=(0, PI/2, 0))
    box("winbarV", (X0-.07, y-.018, z-r), (X0-.03, y+.018, z+r), "cream", .004); box("winbarH", (X0-.07, y-r, z-.018), (X0-.03, y+r, z+.018), "cream", .004)
    box("winsill", (X0, y-r-.1, z-r-.06), (X0+.16, y+r+.1, z-r-.025), "pine", .006, grain=1)
    q = 64; me = mesh("window", [(X0-.05, y, z)]+[(X0-.05, y+r*math.cos(2*PI*i/q), z+r*math.sin(2*PI*i/q)) for i in range(q)], [(0, 1+i, 1+(i+1) % q) for i in range(q)], [(.5, .5)]+[(.5+.5*math.cos(2*PI*i/q), .5+.5*math.sin(2*PI*i/q)) for i in range(q)])
    o = obj("window", me, "glass", 0); o["nobake"] = 1
    # The round door, painted blue, as in the drawing, with a brass knob; its ring of white.
    y, z, r = DOOR
    lathe("doorring", rnd([(r-.005, 0), (r+.08, 0), (r+.08, .1), (r-.005, .1)], .006), "cream", (X1-.03, y, z), 96, rot=(0, PI/2, 0))
    lathe("doorleaf", rnd([(0, 0), (r, 0), (r, .045), (0, .045)], .005), "bluepaint", (X1-.01, y, z), 96, rot=(0, -PI/2, 0), w=.9)
    for k in range(1, 3): lathe(f"doorgroove{k}", [(r*k/3-.008, 0), (r*k/3+.008, 0), (r*k/3+.008, .004), (r*k/3-.008, .004)], "bluepaint", (X1-.056, y, z), 96, rot=(0, -PI/2, 0), w=.3)
    lathe("knob", rnd([(0, 0), (.03, 0), (.03, .012), (.012, .02), (.012, .05), (.034, .065), (.03, .085), (0, .088)], .004), "brass", (X1-.056, y-.62, z), 32, rot=(0, -PI/2, 0))

def desk():
    x0, x1, y0, y1, h = X0+.18, X0+.78, -.7, .7, .46
    box("desktop", (x0, y0, h-.035), (x1, y1, h), "walnut", .006, grain=1)
    for xx in (x0+.05, x1-.05):
        for yy in (y0+.05, y1-.05): box("deskleg", (xx-.025, yy-.025, 0), (xx+.025, yy+.025, h-.035), "walnut", .004)
    for i in range(3): box(f"sheet{i}", (-.105, -.148, 0), (.105, .148, .0012), "paper", 0, rot=(0, 0, rs.uniform(-.3, .3)), at=(x0+.32+rs.uniform(-.05, .05), -.18+i*.09, h+.0006+i*.0013))
    box("crayonbox", (x0+.16, .22, h), (x0+.25, .34, h+.06), "redpaint", .003); box("crayonboxlid", (x0+.16, .22, h+.06), (x0+.25, .34, h+.064), "crayony", .002)
    for i, m in enumerate(("crayonr", "crayonb", "crayony", "crayong", "crayonb", "crayonr")):
        a = rs.uniform(0, PI); cx, cy = x0+.28+rs.uniform(-.08, .1), -.35+i*.1+rs.uniform(-.03, .03)
        lathe(f"crayon{i}", [(0, 0), (.0045, 0), (.0045, .075), (.0015, .088), (0, .089)], m, (cx, cy, h+.0045), 12, rot=(0, PI/2, a))
    lamp_small(x0+.42, .5, h)
    pillow("cushion", .62, "rust", (x0+1.0, 0, .075), Matrix.Rotation(.2, 3, "Z"), 7)

def city():
    """The cardboard city on the rug: the first thing ever built in the Vibe Verse, in boxes."""
    box("rug", (-1.1, -.95, 0), (1.5, 1.05, .012), "camel", .004, w=.8)
    R_ = random.Random(9)
    for i, (x, y, w, d, h, roof) in enumerate([(-.8, -.6, .26, .22, .34, 1), (-.45, -.65, .2, .2, .22, 0), (-.15, -.62, .3, .24, .52, 0), (.25, -.6, .22, .22, .28, 1), (.6, -.55, .26, .26, .74, 0),
                                                (1.0, -.5, .22, .2, .3, 1), (-.75, .55, .3, .24, .42, 0), (-.35, .6, .2, .22, .26, 1), (.0, .62, .26, .22, .36, 0), (.42, .6, .24, .24, .6, 0), (.85, .6, .28, .22, .22, 1), (1.15, .25, .2, .2, .4, 0)]):
        yaw = R_.uniform(-.12, .12); box(f"bldg{i}", (-w/2, -d/2, 0), (w/2, d/2, h), "kraft", .002, rot=(0, 0, yaw), at=(x, y, .012+h/2))
        for s in (-1, 1):   # crayon windows on the two long faces
            me = mesh("bw", [(-w/2+.015, s*(d/2+.001), .03), (w/2-.015, s*(d/2+.001), .03), (w/2-.015, s*(d/2+.001), h-.02), (-w/2+.015, s*(d/2+.001), h-.02)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], [(0, 0), (w/.9, 0), (w/.9, h/.9), (0, h/.9)])
            o = obj(f"bwin{i}", me, "cardwin", .6); o.location = (x, y, .012); o.rotation_euler = (0, 0, yaw)
        if roof:
            me = mesh("rf", [(-w/2-.02, -d/2-.02, 0), (w/2+.02, -d/2-.02, 0), (w/2+.02, 0, d*.45), (-w/2-.02, 0, d*.45), (-w/2-.02, d/2+.02, 0), (w/2+.02, d/2+.02, 0)], [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2)])
            boxuv(me); o = obj(f"roofb{i}", me, "redpaint", .6, smooth=False); o.location = (x, y, .012+h); o.rotation_euler = (0, 0, yaw)
    lathe("tower", [(0, 0), (.07, 0), (.07, .9), (.0, .9)], "kraft", (.62, .05, .012), 24); lathe("towercap", [(0, 0), (.09, 0), (0, .16)], "crayonb", (.62, .05, .91), 24)
    box("road", (-1.0, -.08, .012), (1.35, .08, .016), "paper", 0)

def corner():
    # The drawing, taped back together on the knee wall, where you see it from the door.
    x, z, w, h = .3, .62, .66, .495; y = -W+.004
    me = mesh("drawing", [(x-w/2, y, z-h/2), (x+w/2, y, z-h/2), (x+w/2, y, z+h/2), (x-w/2, y, z+h/2)], [(3, 2, 1, 0)], [(1, 0), (0, 0), (0, 1), (1, 1)]); obj("drawing", me, "drawing", .9, smooth=False)
    for (u, vv, a, l) in ((.0, .38, 0, .07), (.0, -.38, 0, .07), (-.42, 0, PI/2, .06), (.42, 0, PI/2, .06), (.47, .45, .6, .05), (-.47, -.45, .6, .05)):
        box("tape", (-l, -.0006, -.016), (l, .0006, .016), "cream", 0, rot=(0, a, 0), at=(x+u*w, y+.001, z+vv*h))
    # The chick's first clipboard, on the floor under it, and a low shelf of picture books.
    box("clipboard", (-.115, -.16, 0), (.115, .16, .008), "walnut", .002, rot=(0, 0, .35), at=(.95, -1.85, .004))
    box("clipform", (-.1, -.13, 0), (.1, .13, .001), "paper", 0, rot=(0, 0, .35), at=(.95-.01, -1.85-.01, .0085)); box("clip", (-.05, -.015, 0), (.05, .015, .012), "steel", .003, rot=(0, 0, .35), at=(.95+.05, -1.85+.13, .012))
    sx0, sx1 = .9, 2.5; box("shelfback", (sx0, W-.3, 0), (sx1, W-.28, .86), "walnut", .003)
    for z in (0, .43, .84): box("shelf", (sx0, W-.3, z), (sx1, W-.02, z+.025), "walnut", .004, grain=0)
    for xx in (sx0, sx1-.025): box("shelfend", (xx, W-.3, 0), (xx+.025, W-.02, .865), "walnut", .004)
    for i, z in enumerate((.025, .455)):
        xx = sx0+.04; r = random.Random(30+i)
        while xx < sx1-.08:
            t = r.uniform(.02, .05); hh = r.uniform(.2, .33); box("book", (xx, W-.27, z), (xx+t, W-.06, z+hh), "books", .003, off=(r.random(), r.random())); xx += t+.002
    # An old steamer trunk by the door, for everything that was going to be built later.
    tx, ty = X1-.75, -1.75
    box("trunk", (tx-.45, ty-.27, 0), (tx+.45, ty+.27, .5), "walnut", .01, grain=0); box("trunklid", (tx-.46, ty-.28, .5), (tx+.46, ty+.28, .56), "walnut", .012, grain=0)
    for dx in (-.3, .3): box("band", (tx+dx-.02, ty-.285, -.002), (tx+dx+.02, ty+.285, .565), "brass", .003)
    box("latch", (tx-.04, ty-.29, .45), (tx+.04, ty-.28, .53), "brass", .003)

def fairy():
    """A string of lights along both slopes, sagging between rafters."""
    for s in (-1, 1):
        pts = []; xs = np.linspace(X0+.25, X1-.25, 9)
        for a, b in zip(xs[:-1], xs[1:]):
            for t in np.linspace(0, 1, 8, endpoint=False):
                x = a+(b-a)*t; yy = s*1.45; z = roofz(yy)-.16-.18*math.sin(PI*t); pts.append((x, yy, z))
        pts.append((xs[-1], s*1.45, roofz(s*1.45)-.16)); tube(f"wire{s}", pts, .0016, "rubber", 6)
        for i, p in enumerate(pts[2::4]): lathe("bulb", [(.0, 0), (.009, .004), (.011, .014), (.006, .024), (0, .026)], "led", (p[0], p[1], p[2]-.026), 12)
        for x in np.linspace(X0+.6, X1-.6, 4): light("POINT", (float(x), s*1.45, roofz(s*1.45)-.3), 22, .25, col=(1.0, .72, .42))

def bulb():
    """One bare bulb on a cord from the ridge, over the cardboard city."""
    x, y, z = .25, 0, 2.05
    tube("cord", [(x, y, RZ-.24), (x, y, z+.1)], .004, "rubber", 8); lathe("socket", rnd([(0, 0), (.02, 0), (.02, .05), (0, .05)], .003), "brass", (x, y, z+.06), 20)
    lathe("bare", [(.0, 0), (.025, .006), (.034, .03), (.03, .05), (.016, .065), (0, .066)], "opal", (x, y, z), 24, rot=(PI, 0, 0)); light("POINT", (x, y, z-.03), 60, .04, col=(1.0, .66, .36))

def place():
    shell(); T("shell"); desk(); city(); corner(); fairy(); bulb(); T("things"); bpy.context.view_layer.update()
    if os.environ.get("NOCLOTH") is None:
        pil = [o for o in ALL if o.name.startswith("cushion")]; others = [o for o in ALL if o not in pil]
        for o in others: COL.objects.unlink(o)
        SC.gravity = (0, 0, 0); settle(pil, 26)
        for o in pil: rx(o); [setattr(p, "use_smooth", True) for p in o.data.polygons]; bump(o, .004, 9, 2)
        for o in others: COL.objects.link(o)
    T("sewn")
if __name__ == "__main__": place(); K.finish()
