"""Builds the Owner's Lounge in Blender: every wall, chair, bottle and cushion.

  python build.py <work dir>          -> <work>/lounge.blend

Blender axes, metres: +X is the back wall, -X the glass wall and the sea,
+Y the bar, -Y the painting, z up. Nothing is downloaded; shapes are swept,
turned or sewn (cushions and the throw are real cloth simulations).

Each object carries  mat  (its material name, see MATS), lmw (how much
lightmap it deserves, 1 = 1.4 cm a texel, 0 = none) and atlas (shell/things).
"""
import bpy, bmesh, sys, os, math, json, random
import numpy as np
from mathutils import Vector, Matrix, noise as mn
WORK = sys.argv[-1]; TEX = f"{WORK}/tex"
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene; COL = SC.collection
random.seed(4); rs = np.random.default_rng(4)
PI = math.pi
import time; T0 = time.time()
def T(n): print(f"{time.time()-T0:6.1f}s {n}", flush=True)
X0, X1, Y0, Y1, H = -6.0, 6.0, -4.5, 4.5, 3.1

# tex: colour, normal, roughness maps; tile: metres (u, v) one tile covers.
def M(c=(1, 1, 1), r=0.5, m=0.0, tex=None, nrm=None, rmap=None, tile=(1, 1), ns=1.0, **k):
    return dict(color=c, rough=r, metal=m, tex=tex, nrm=nrm, rmap=rmap, tile=tile, ns=ns, **k)
def hx(h, k=1.0):
    v = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(k*(x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4) for x in v)
MATS = {
    "walnut": M((0.92, 0.95, 1.0), 0.34, tex="walnut_c", nrm="walnut_n", rmap="walnut_r", tile=(2.4, 2.4), ns=0.5, coat=0.35),
    "oak": M((0.74, 0.70, 0.66), 0.42, tex="oak_c", nrm="oak_n", rmap="oak_r", tile=(1, 1), ns=0.7, floor=1, vcol=1),
    "verde": M((1, 1, 1), 0.09, tex="verde_c", rmap="smudge_r", tile=(1.7, 1.7)),
    "calacatta": M((1, 1, 1), 0.12, tex="calacatta_c", rmap="smudge_r", tile=(1.9, 1.9)),
    "travertine": M((0.96, 0.94, 0.92), 0.38, tex="travertine_c", nrm="travertine_n", rmap="travertine_r", tile=(1.1, 1.1), ns=0.6),
    "cognac": M(hx("8a4a24"), 0.40, tex="leather_c", nrm="leather_n", rmap="leather_r", tile=(0.22, 0.22), ns=0.8),
    "boucle": M(hx("efe6d6"), 0.95, tex="boucle_c", nrm="boucle_n", tile=(0.26, 0.26), ns=1.0, fuzz=0.35),
    "drape": M(hx("b9a88f"), 0.92, tex="linen_c", nrm="linen_n", tile=(0.16, 0.16), ns=0.7, fuzz=0.15, thin=0.35),
    "sheer": M(hx("f2ede2"), 0.95, tex="linen_c", nrm="linen_n", tile=(0.10, 0.10), ns=0.5, alpha=0.42, thin=0.8),
    "ink": M(hx("22344c"), 0.85, tex="linen_c", nrm="linen_n", tile=(0.12, 0.12), ns=0.8, fuzz=0.8),
    "rust": M(hx("9c4a26"), 0.9, tex="linen_c", nrm="linen_n", tile=(0.09, 0.09), ns=1.0, fuzz=0.3),
    "camel": M(hx("b88a58"), 0.95, tex="wool_c", nrm="wool_n", tile=(0.13, 0.13), ns=0.8, fuzz=0.5),
    "rug": M((1, 1, 1), 1.0, tex="rug_c", nrm="wool_n", tile=(1, 1), ntile=(15, 10.6), ns=1.0, fuzz=0.25),
    "plaster": M(hx("e9e2d4"), 0.86, nrm="plaster_n", tile=(1.6, 1.6), ns=0.5),
    "ceiling": M(hx("f1ece2"), 0.9, nrm="plaster_n", tile=(2.2, 2.2), ns=0.3),
    "brass": M((0.86, 0.62, 0.30), 0.24, 1.0, rmap="brass_r", tile=(0.5, 0.5)),
    "bronze": M((0.17, 0.125, 0.085), 0.36, 1.0, rmap="brass_r", tile=(0.5, 0.5)),
    "steel": M((0.62, 0.61, 0.59), 0.22, 1.0, rmap="brass_r", tile=(0.5, 0.5)),
    "goldplate": M((0.78, 0.53, 0.20), 0.38, 1.0),
    "lacquer": M((0.006, 0.006, 0.007), 0.05, rmap="smudge_r", tile=(1.3, 1.3), coat=1.0),
    "keywhite": M(hx("f3efe4"), 0.16), "keyblack": M((0.012, 0.011, 0.011), 0.28),
    "felt": M(hx("6d1a1c"), 0.95), "blackwood": M((0.02, 0.018, 0.017), 0.4),
    "glass": M((0.97, 0.985, 0.98), 0.02, kind="glass", ior=1.5),
    "bottleg": M((0.10, 0.22, 0.07), 0.04, kind="glass", ior=1.5), "bottleb": M((0.36, 0.13, 0.025), 0.04, kind="glass", ior=1.5),
    "bottlec": M((0.86, 0.95, 0.93), 0.03, kind="glass", ior=1.5), "bottlek": M((0.05, 0.09, 0.16), 0.05, kind="glass", ior=1.5),
    "amber": M((0.72, 0.30, 0.05), 0.02, kind="glass", ior=1.36),
    "ice": M((0.93, 0.97, 1.0), 0.12, kind="glass", ior=1.31),
    "mirror": M((0.80, 0.76, 0.70), 0.07, 1.0, rmap="smudge_r", tile=(1.6, 1.6)),
    "shade": M(hx("f0e4cc"), 0.9, tex="linen_c", nrm="linen_n", tile=(0.13, 0.13), ns=0.6, thin=0.6, glow=1),
    "opal": M(hx("f6ecdc"), 0.25, glow=2), "led": M((1, 1, 1), 0.9, glow=3), "flame": M((1, 1, 1), 0.9, glow=4),
    "paper": M(hx("efe8d8"), 0.85), "pages": M(hx("ddd0b4"), 0.9), "books": M((1, 1, 1), 0.62, tex="books_c", nrm="linen_n", tile=(1, 1), ntile=(40, 20), ns=0.35),
    "globe": M((1, 1, 1), 0.22, tex="globe_c", tile=(1, 1), coat=0.6), "chart": M((1, 1, 1), 0.75, tex="chart_c", tile=(1, 1)),
    "painting": M((1, 1, 1), 0.42, tex="painting_c", nrm="painting_n", tile=(1, 1), ns=1.0),
    "leaf": M(hx("35552a"), 0.36, thin=0.35, vcol=1), "bark": M(hx("6b5139"), 0.9), "soil": M(hx("2b2018"), 1.0),
    "ceramic": M(hx("ece7dc"), 0.28), "stoneware": M(hx("3c3f3e"), 0.55, nrm="plaster_n", tile=(0.4, 0.4), ns=0.8), "celadon": M(hx("7f9c8c"), 0.18),
    "wax": M(hx("f1e7d0"), 0.45), "lemon": M(hx("e8b51a"), 0.36, nrm="leather_n", tile=(0.09, 0.09), ns=0.5), "lime": M(hx("5f8f22"), 0.34, nrm="leather_n", tile=(0.09, 0.09), ns=0.5),
    "teak": M((0.95, 0.86, 0.74), 0.6, tex="oak_c", nrm="oak_n", tile=(1, 1), ns=0.8, vcol=1), "white": M(hx("f2f0ea"), 0.4),
    "rubber": M((0.015, 0.015, 0.015), 0.7),
}
B = {}
def mat(n):
    if n in B: return B[n]
    d = MATS[n]; m = bpy.data.materials.new(n); B[n] = m; m.use_nodes = True; nt = m.node_tree; bs = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"); L = nt.links.new
    bs.inputs["Roughness"].default_value = d["rough"]; bs.inputs["Metallic"].default_value = d["metal"]; bs.inputs["Base Color"].default_value = (*d["color"], 1)
    if d.get("kind") == "glass":
        bs.inputs["Transmission Weight"].default_value = 1; bs.inputs["IOR"].default_value = d["ior"]; return m
    uv = nt.nodes.new("ShaderNodeUVMap"); uv.uv_map = "UVMap"
    def tex(name, tile, cs):
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1/tile[0], 1/tile[1], 1); L(uv.outputs[0], mp.inputs[0])
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{TEX}/{name}.png", check_existing=True); t.image.colorspace_settings.name = cs; L(mp.outputs[0], t.inputs[0]); return t.outputs[0]
    if d["tex"]:
        c = tex(d["tex"], d["tile"], "sRGB"); mx = nt.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; L(c, mx.inputs[0]); mx.inputs[1].default_value = d["color"]; c = mx.outputs[0]
        if d.get("vcol"):
            vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"; m2 = nt.nodes.new("ShaderNodeVectorMath"); m2.operation = "MULTIPLY"; L(c, m2.inputs[0]); L(vc.outputs[0], m2.inputs[1]); c = m2.outputs[0]
        L(c, bs.inputs["Base Color"])
    if d.get("coat"): bs.inputs["Coat Weight"].default_value = d["coat"]; bs.inputs["Coat Roughness"].default_value = 0.06
    if d.get("thin"):   # cloth and leaves let light through
        out = next(x for x in nt.nodes if x.type == "OUTPUT_MATERIAL"); tr = nt.nodes.new("ShaderNodeBsdfTranslucent"); mi = nt.nodes.new("ShaderNodeMixShader"); mi.inputs[0].default_value = d["thin"]*0.6
        if d["tex"]: L(c, tr.inputs[0])
        else: tr.inputs[0].default_value = (*d["color"], 1)
        L(bs.outputs[0], mi.inputs[1]); L(tr.outputs[0], mi.inputs[2]); last = mi
        if d.get("alpha"):
            tp = nt.nodes.new("ShaderNodeBsdfTransparent"); m3 = nt.nodes.new("ShaderNodeMixShader"); m3.inputs[0].default_value = d["alpha"]; L(tp.outputs[0], m3.inputs[1]); L(mi.outputs[0], m3.inputs[2]); last = m3
        L(last.outputs[0], out.inputs[0])
    return m

ALL = []
def obj(name, me, m, w=1.0, atlas="things", smooth=True, col=None):
    o = bpy.data.objects.new(name, me); COL.objects.link(o)
    if not me.materials: me.materials.append(mat(m))
    o["mat"] = m; o["lmw"] = 0.0 if MATS[m]["metal"] or MATS[m].get("kind") or MATS[m].get("glow", 0) in (2, 3, 4) else w; o["atlas"] = atlas
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if MATS[m].get("vcol") and "Col" not in me.color_attributes:
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); c = col or (1, 1, 1); a.data.foreach_set("color", np.tile([*c, 1.0], len(me.loops)))
    ALL.append(o); return o
def mesh(name, v, f, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f]); me.update()
    if uv is not None:
        l = me.uv_layers.new(name="UVMap"); li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li); l.data.foreach_set("uv", np.asarray(uv, float)[li].ravel())
    return me
def boxuv(me, grain=2, off=None, k=1.0):
    """Metres from the dominant axis of each face; the grain runs along V."""
    l = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap"); o = off if off is not None else (random.random()*3, random.random()*3)
    for p in me.polygons:
        n = p.normal; a = max(range(3), key=lambda i: abs(n[i])); ax = [i for i in range(3) if i != a]
        if grain in ax: v = grain; u = ax[0] if ax[1] == grain else ax[1]
        else: u, v = ax
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; l.data[li].uv = (c[u]*k+o[0]+a*0.37, c[v]*k+o[1])
def box(name, a, b, m, bev=0.003, seg=2, grain=2, w=1.0, atlas="things", rot=None, at=None, off=None):
    bm = bmesh.new(); a = Vector(a); b = Vector(b); c = (a+b)/2; s = b-a
    bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    bev = min(bev, min(s)*0.45)
    if bev > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=seg, profile=0.5, affect="EDGES")
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    # texture from world place, so neighbouring boards differ
    boxuv(me, grain, off)
    o = obj(name, me, m, w, atlas); o.location = c if at is None else at
    if rot: o.rotation_euler = rot
    harden(o); return o
def harden(o):
    """Flat faces stay flat, bevels carry the highlight."""
    md = o.modifiers.new("wn", "WEIGHTED_NORMAL"); md.keep_sharp = False; md.weight = 100
def lathe(name, prof, m, at=(0, 0, 0), n=48, w=0.6, atlas="things", rot=None, wob=0):
    prof = np.array(prof, float); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]); R = max(prof[:, 0])
    v, uv, f = [], [], []
    for i in range(n+1):
        t = i/n*2*PI
        for (r, z), l in zip(prof, L): v.append((r*math.cos(t), r*math.sin(t), z)); uv.append((t*R, l))
    k = len(prof)
    for i in range(n):
        for j in range(k-1):
            q = (i*k+j, (i+1)*k+j, (i+1)*k+j+1, i*k+j+1); f.append(q)
    me = mesh(name, v, f, uv); bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bm.to_mesh(me); bm.free()
    o = obj(name, me, m, w, atlas); o.location = at
    if rot: o.rotation_euler = rot
    return o
def rnd(prof, r=0.004, k=4):
    """Round the corners of a lathe profile."""
    P = [np.array(p, float) for p in prof]; out = [P[0]]
    for i in range(1, len(P)-1):
        a, b, c = P[i-1], P[i], P[i+1]; la = np.linalg.norm(a-b); lc = np.linalg.norm(c-b)
        if la < 1e-6 or lc < 1e-6: out.append(b); continue
        q = min(r, la*0.45, lc*0.45); p0 = b+(a-b)/la*q; p2 = b+(c-b)/lc*q
        for t in np.linspace(0, 1, k+1): out.append((1-t)**2*p0+2*t*(1-t)*b+t*t*p2)
    out.append(P[-1]); return out
def frames(path, closed=False, up=(0, 0, 1)):
    P = np.array(path, float); T = np.gradient(P, axis=0) if not closed else np.roll(P, -1, 0)-np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    U = np.tile(np.array(up, float), (len(P), 1)); S = np.cross(T, U); q = np.linalg.norm(S, axis=1); S[q < 1e-3] = (1, 0, 0); S /= np.linalg.norm(S, axis=1, keepdims=True); U = np.cross(S, T); return P, T, S, U
def sweep(name, path, sec, m, closed=False, scale=None, w=1.0, atlas="things", caps=True, up=(0, 0, 1), uvk=1.0):
    """sec: closed section [(side, up)], swept along the path."""
    P, T, S, U = frames(path, closed, up); sec = np.array(sec, float); k = len(sec); n = len(P)
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(sec, -1, 0)-sec, axis=1))]); ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    v, uv, f = [], [], []
    for i in range(n+(1 if closed else 0)):
        q = i % n; sc = (1, 1) if scale is None else scale[q]
        for j in range(k+1):
            s = sec[j % k]; v.append(P[q]+S[q]*s[0]*sc[0]+U[q]*s[1]*sc[1]); uv.append((per[j]*uvk, (ln[q] if i < n else ln[-1]+np.linalg.norm(P[0]-P[-1]))*uvk))
    for i in range(n-1+(1 if closed else 0)):
        for j in range(k): a = i*(k+1)+j; f.append((a, a+1, a+k+2, a+k+1))
    if caps and not closed:
        for i, rev in ((0, 1), (n-1, 0)):
            c = [i*(k+1)+j for j in range(k)]; f.append(c[::-1] if not rev else c)
    me = mesh(name, v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return obj(name, me, m, w, atlas)
def se(w, h, n=4, k=28):
    """A superellipse section: 2 is an ellipse, large is a box."""
    o = []
    for i in range(k):
        t = i/k*2*PI; c, s = math.cos(t), math.sin(t); o.append((w/2*math.copysign(abs(c)**(2/n), c), h/2*math.copysign(abs(s)**(2/n), s)))
    return o
def tube(name, path, r, m, k=12, closed=False, w=0.5): return sweep(name, path, se(2*r, 2*r, 2, k), m, closed, w=w, atlas="things")
def ends(n, k, p=2.6):
    """Scales that round off the ends of a sweep over the first and last k steps."""
    o = []
    for i in range(n):
        d = min(i, n-1-i)/k; s = 1 if d >= 1 else max(0.02, (1-(1-d)**p)**(1/p)); o.append((s, s))
    return o
def endpath(fn, L, r, n=60):
    """Sample a path densely near its ends so rounded ends stay round."""
    a = [r*(1-math.cos(t*PI/2)) for t in np.linspace(0, 1, 9)]; mid = list(np.linspace(r, L-r, n))[1:-1]
    s = a+mid+[L-q for q in a[::-1]]; sc = []
    for q in s: d = min(q, L-q); e = 1 if d >= r else math.sqrt(max(0.0004, 1-(1-d/r)**2)); sc.append(e)
    return [fn(q) for q in s], sc
def xform(os_, mw):
    for o in os_: o.matrix_world = mw @ o.matrix_basis
def rx(o, mods=True):
    """Apply modifiers and transform."""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg); o.modifiers.clear(); o.data = me
def subsurf(o, lv=1): md = o.modifiers.new("ss", "SUBSURF"); md.levels = md.render_levels = lv; rx(o)
def bump(o, amp, f, seed=0, along=None):
    for v in o.data.vertices:
        d = mn.fractal(Vector((v.co.x*f+seed, v.co.y*f, v.co.z*f)), 1.0, 2.0, 3)*amp; v.co += v.normal*d
class G:
    """Collects everything made inside, to move it as one."""
    def __enter__(s): s.i = len(ALL); return s
    def __exit__(s, *a): s.o = ALL[s.i:]
    def put(s, x, y, z=0, yaw=0): xform(s.o, Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")); return s

# ===================================================================== SHELL
def shell():
    # Herringbone, one board at a time, each with its own piece of tree and its own tone.
    Lb, Wb = 0.60, 0.10; v, f, uv, col = [], [], [], []; bv = 0.0012; r2 = math.sqrt(0.5)
    def board(cx, cy, ang):
        ca, sa = math.cos(ang), math.sin(ang); b = len(v); hl, hw = Lb/2, Wb/2
        k = rs.integers(10); off = rs.random()*0.38; fl = rs.random() < .5; tone = 1+rs.normal()*0.085; warm = rs.normal()*0.02; z = rs.normal()*0.00018
        tone = float(np.clip(tone, 0.80, 1.18)); c = (tone*(1+warm), tone, tone*(1-warm), 1)
        for (dl, dz) in ((0, -0.0022), (bv, 0)):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                x = sx*(hl-dl); y = sy*(hw-dl); v.append((cx+x*ca-y*sa, cy+x*sa+y*ca, z+dz))
                q = (y/Wb+0.5)*0.082+0.009; q = q if not fl else 0.1-q; uv.append((k*0.1+q, off+(x/Lb+0.5)*0.595))
        for q in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): f.append([b+i for i in q]); col.extend([c]*4)
    # In the pattern's own frame, in board widths: row k holds a flat board from k to k + 6,
    # and the gap from k + 6 to k + 12 is crossed by the upright boards of those columns.
    n = 6
    for k in range(-130, 130):
        for q in range(-14, 14):
            for t in (0, 1):
                px, py = ((k+12*q+n/2, k+.5) if t == 0 else (k+.5, k-12*q-11+n/2)); px *= Wb; py *= Wb
                x = (px-py)*r2; y = (px+py)*r2
                if X0-0.5 < x < X1+0.5 and Y0-0.5 < y < Y1+0.5: board(x, y, PI/4+t*PI/2)
    me = mesh("floor", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(col).ravel())
    bm = bmesh.new(); bm.from_mesh(me)
    for co, no in (((X0-0.12, 0, 0), (-1, 0, 0)), ((X1+0.05, 0, 0), (1, 0, 0)), ((0, Y0-0.05, 0), (0, -1, 0)), ((0, Y1+0.05, 0), (0, 1, 0))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    bm.to_mesh(me); bm.free()
    o = obj("floor", me, "oak", 1.0, "shell", smooth=False); o["planar"] = 1
    box("underfloor", (X0-2.4, Y0-0.4, -0.2), (X1+0.4, Y1+0.4, -0.012), "rubber", 0, w=0.0)

    # ---- Ceiling: a lowered border, a raised plaster tray, light hidden in the step.
    d, zl, zh = 0.95, 2.78, 3.06
    ix0, ix1, iy0, iy1 = X0+0.75, X1-d, Y0+d, Y1-d
    for n, a, b in (("s1", (X0-0.1, Y0-0.1), (X1+0.1, iy0)), ("s2", (X0-0.1, iy1), (X1+0.1, Y1+0.1)), ("s3", (X0-0.1, iy0), (ix0, iy1)), ("s4", (ix1, iy0), (X1+0.1, iy1))):
        box("soffit_"+n, (*a, zl), (*b, zl+0.05), "ceiling", 0, atlas="shell")
    box("tray", (ix0-0.3, iy0-0.3, zh), (ix1+0.3, iy1+0.3, zh+0.06), "ceiling", 0, atlas="shell")
    for n, a, b in (("w1", (ix0-0.3, iy0-0.32), (ix1+0.3, iy0-0.28)), ("w2", (ix0-0.3, iy1+0.28), (ix1+0.3, iy1+0.32)), ("w3", (ix0-0.32, iy0-0.3), (ix0-0.28, iy1+0.3)), ("w4", (ix1+0.28, iy0-0.3), (ix1+0.32, iy1+0.3))):
        box("cove_"+n, (*a, zl+0.04), (*b, zh+0.03), "ceiling", 0, atlas="shell", w=0.5)
    # A walnut lip with a brass line under it round the step, and four slim beams across the tray.
    lp = [(ix0, iy0), (ix1, iy0), (ix1, iy1), (ix0, iy1)]
    for i in range(4):
        (xa, ya), (xb, yb) = lp[i], lp[(i+1) % 4]; e = 0.03; g = 0 if xa != xb else 1
        box(f"lip{i}", (min(xa, xb)-e, min(ya, yb)-e, zl-0.022), (max(xa, xb)+e, max(ya, yb)+e, zl+0.085), "walnut", 0.004, grain=g, atlas="shell", w=0.8)
        e = 0.034; box(f"lipb{i}", (min(xa, xb)-e, min(ya, yb)-e, zl-0.004), (max(xa, xb)+e, max(ya, yb)+e, zl+0.004), "brass", 0.001)
    for i in range(1, 5):
        x = ix0+(ix1-ix0)*i/5; box(f"beam{i}", (x-0.045, iy0-0.28, zh-0.09), (x+0.045, iy1+0.28, zh), "walnut", 0.004, grain=1, atlas="shell", w=0.7)

    # ---- Walls. -Y: plaster over a walnut dado. +Y: panels behind the bar. +X: panels round the bookcase.
    zt = zl+0.02
    box("wallL", (X0-0.1, Y0-0.12, -0.02), (X1+0.12, Y0, zt), "plaster", 0, atlas="shell")
    def panels(axis, at, a, b, z0, z1, n, th=0.022, sgn=1, bm_=True):
        """Veneered panels with a shadow gap between them."""
        s = (b-a)/n
        for i in range(n):
            p, q = a+i*s+0.003, a+(i+1)*s-0.003
            lo, hi = (at, at+sgn*th) if sgn > 0 else (at+sgn*th, at)
            of = (rs.integers(4)*0.6, rs.random()*0.8)
            if axis == "x": box(f"pn{axis}{at:.1f}{i}", (lo, p, z0), (hi, q, z1), "walnut", 0.002, atlas="shell", off=of)
            else: box(f"pn{axis}{at:.1f}{i}", (p, lo, z0), (q, hi, z1), "walnut", 0.002, atlas="shell", off=of)
    box("wallB", (X1, Y0-0.12, -0.02), (X1+0.12, Y1+0.12, zt), "blackwood", 0, atlas="shell", w=0.15)
    box("wallR", (X0-0.1, Y1, -0.02), (X1+0.12, Y1+0.12, zt), "blackwood", 0, atlas="shell", w=0.15)
    panels("x", X1, Y0, -2.35, 0.10, zt-0.02, 3, sgn=-1); panels("x", X1, 2.35, 3.22, 0.10, zt-0.02, 1, sgn=-1); panels("x", X1, 4.22, Y1, 0.10, zt-0.02, 1, sgn=-1); panels("x", X1, 3.22, 4.22, 2.26, zt-0.02, 1, sgn=-1)
    panels("y", Y1, X0+0.02, -2.75, 0.10, zt-0.02, 4, sgn=-1); panels("y", Y1, 2.45, X1-0.02, 0.10, zt-0.02, 4, sgn=-1)
    panels("y", Y0, X0+0.02, X1-0.02, 0.10, 0.92, 14, sgn=1)
    box("dadocap", (X0, Y0, 0.92), (X1, Y0+0.036, 0.945), "walnut", 0.005, grain=0, atlas="shell"); box("dadobrass", (X0, Y0, 0.945), (X1, Y0+0.012, 0.951), "brass", 0.001)
    for a, b in (((X0, Y0, 0), (X1, Y0+0.030, 0.10)), ((X0, Y1-0.030, 0), (-2.75, Y1, 0.10)), ((2.45, Y1-0.030, 0), (X1, Y1, 0.10)), ((X1-0.030, Y0, 0), (X1, -2.35, 0.10)), ((X1-0.03, 2.35, 0), (X1, 3.22, 0.10)), ((X1-0.03, 4.22, 0), (X1, Y1, 0.10))):
        box("skirt", a, b, "bronze", 0.004)
    # ---- The door: walnut leaf, brass frame and lever.
    box("doorleaf", (X1-0.012, 3.27, 0.008), (X1+0.03, 4.17, 2.20), "walnut", 0.004, atlas="shell", off=(1.2, 0.2))
    for a, b in (((X1-0.045, 3.22, 0), (X1+0.02, 3.265, 2.25)), ((X1-0.045, 4.175, 0), (X1+0.02, 4.22, 2.25)), ((X1-0.045, 3.22, 2.205), (X1+0.02, 4.22, 2.25))): box("doorframe", a, b, "brass", 0.004)
    lathe("rose", rnd([(0, 0), (0.026, 0), (0.026, 0.008), (0, 0.008)], 0.003), "brass", (X1-0.012, 3.36, 1.03), 32, rot=(0, -PI/2, 0)); tube("lever", [(X1-0.012, 3.36, 1.03), (X1-0.05, 3.36, 1.03), (X1-0.062, 3.372, 1.03), (X1-0.064, 3.39, 1.03), (X1-0.064, 3.48, 1.028)], 0.0085, "brass", 14)
    for i, z in enumerate((1.12, 1.12+0.092)): box("switch%d" % i, (X1-0.030, 3.05, z-0.04), (X1-0.021, 3.13, z+0.04), "brass", 0.002); lathe("tog%d" % i, rnd([(0, 0), (0.011, 0), (0.0085, 0.02), (0, 0.021)], 0.003), "brass", (X1-0.030, 3.09, z), 20, rot=(0, -PI/2, 0))

    # ---- The glass wall: dark bronze, five tall lights.
    n = 5; s = (Y1-Y0)/n
    box("sill", (X0-0.10, Y0, 0), (X0+0.03, Y1, 0.055), "bronze", 0.004); box("head", (X0-0.10, Y0, zl-0.10), (X0+0.03, Y1, zl+0.06), "bronze", 0.004)
    for i in range(n+1):
        y = min(max(Y0+i*s, Y0+0.025), Y1-0.025); box(f"mull{i}", (X0-0.10, y-0.025, 0.05), (X0+0.03, y+0.025, zl-0.09), "bronze", 0.004)
    me = mesh("window", [(X0-0.04, Y0, 0.05), (X0-0.04, Y1, 0.05), (X0-0.04, Y1, zl-0.1), (X0-0.04, Y0, zl-0.1)], [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)]); o = obj("window", me, "glass", 0); o["nobake"] = 1
    # ---- Outside: a teak side deck and a glass rail.
    v, f, uv, cl = [], [], [], []
    for i in range(18):
        y0 = 0; x0 = X0-0.14-(i+1)*0.12
        for j in range(-6, 6):
            a = j*1.0+(i % 3)*0.33; b = len(v); k = rs.integers(10); q = 1.0+rs.normal()*0.1; o2 = rs.random()*0.0
            for x, y, u, w_ in ((x0+0.003, a+0.002, 0.01, 0), (x0+0.117, a+0.002, 0.09, 0), (x0+0.117, a+0.998, 0.09, 0.99), (x0+0.003, a+0.998, 0.01, 0.99)): v.append((x, y, -0.03)); uv.append((k*0.1+u, w_))
            f.append((b, b+1, b+2, b+3)); cl.extend([(q, q, q, 1)]*4)
    me = mesh("deck", v, f, uv); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(cl).ravel()); o = obj("deck", me, "teak", 0.5, "shell", smooth=False); o["planar"] = 1
    tube("rail", [(X0-2.22, Y0-1.6, 1.06), (X0-2.22, Y1+1.6, 1.06)], 0.024, "steel", 18)
    for i in range(8): y = Y0-0.9+i*1.55; box(f"railpost{i}", (X0-2.235, y-0.012, -0.03), (X0-2.205, y+0.012, 1.04), "steel", 0.002)
    box("raildeck", (X0-2.32, Y0-1.6, -0.20), (X0-2.14, Y1+1.6, -0.02), "white", 0.01, w=0.4, atlas="shell")
    box("overhang", (X0-1.5, Y0-1.6, zl+0.10), (X0-0.1, Y1+1.6, zl+0.35), "white", 0.02, w=0.4, atlas="shell")
    for sg in (Y0-1.7, Y1+1.5): box("wing", (X0-1.2, sg, -0.03), (X0-0.1, sg+0.2, zl+0.1), "white", 0.02, w=0.3, atlas="shell")

LIGHTS = []   # (kind, name, data) placed at the end
def light(kind, at, power, size=0.03, col=(1.0, 0.62, 0.32), to=None, spot=55, blend=0.6, sy=None, name="lamp"): LIGHTS.append(dict(kind=kind, at=at, power=power, size=size, col=col, to=to, spot=spot, blend=blend, sy=sy, name=name))

def ceiling_lights():
    d, zl = 0.95, 2.78
    pts = [(x, Y0+0.42, (x, Y0, 1.2)) for x in (-1.9, -0.3, 1.3, 2.9, 4.5)]+[(x, Y1-0.42, None) for x in (3.0, 4.6)]+[(X1-0.42, y, (X1, y, 1.1)) for y in (-3.6, 2.8)]+[(x, 3.02, None) for x in (-1.7, -0.4, 0.9)]
    for i, (x, y, to) in enumerate(pts):
        lathe(f"dl{i}", rnd([(0.030, 0.012), (0.036, 0.0), (0.047, 0.0), (0.047, 0.004)], 0.002), "brass", (x, y, zl-0.003), 32)
        lathe(f"dlr{i}", [(0.031, 0.0), (0.024, 0.03), (0.0, 0.03)], "led", (x, y, zl-0.002), 24)
        light("SPOT", (x, y, zl-0.015), 26, 0.022, to=to or (x, y, 0), spot=62, blend=0.8)

    ix0, ix1, iy0, iy1 = X0+0.75, X1-d, Y0+d, Y1-d   # the cove: strips in the step, washing the tray
    for a, b, t, ln in (((0.5*(ix0+ix1), iy0-0.2, zl+0.09), None, (0, 0.45, 0.17), ix1-ix0), ((0.5*(ix0+ix1), iy1+0.2, zl+0.09), None, (0, -0.45, 0.17), ix1-ix0), ((ix0-0.2, 0, zl+0.09), 1, (0.45, 0, 0.17), iy1-iy0), ((ix1+0.2, 0, zl+0.09), 1, (-0.45, 0, 0.17), iy1-iy0)):
        light("AREA", a, 26*ln/9, 0.03, to=(a[0]+t[0], a[1]+t[1], a[2]+t[2]), sy=ln+0.2, name="lamp"); LIGHTS[-1]["alongy"] = bool(b)
# ================================================================= CURTAINS
def curtains():
    def drop(name, y0, y1, x, folds, depth, m, z0, z1, seed, thin=False, w=1.0):
        nu, nv = folds*16, 40; v, uv, f = [], [], []; L = (y1-y0)
        for j in range(nv+1):
            t = j/nv; z = z1+(z0-z1)*t; open_ = 0.72+0.28*t
            for i in range(nu+1):
                s = i/nu; ph = s*folds*2*PI
                wv = mn.noise(Vector((s*6+seed, t*1.3, 0)))*0.9+mn.noise(Vector((s*17+seed, t*2.5, 4)))*0.35
                a = ph+wv*(0.25+0.9*t)
                sh = math.sin(a); prof = math.copysign(abs(sh)**0.72, sh)
                amp = depth*(0.82+0.36*mn.noise(Vector((s*folds*0.7+seed, 0.5+t*0.8, 9))))*(0.86+0.2*t)
                xx = x+amp*prof*open_; yy = y0+L*s+depth*0.42*math.sin(2*a)*(-1)
                if t > 0.965: xx += 0.006*math.sin(i*0.7)
                v.append((xx, yy, z+0.004*mn.noise(Vector((s*30, seed, 1)))*(t > 0.9))); uv.append((s*L*2.1, (1-t)*(z1-z0)))
        for j in range(nv):
            for i in range(nu): a = j*(nu+1)+i; f.append((a, a+1, a+nu+2, a+nu+1))
        return obj(name, mesh(name, v, f, uv), m, w)
    zc = 2.74
    drop("drapeL", Y0+0.05, Y0+0.62, X0+0.20, 7, 0.055, "drape", 0.012, zc, 1); drop("drapeR", Y1-0.62, Y1-0.05, X0+0.20, 7, 0.055, "drape", 0.012, zc, 5)
    drop("sheerL", Y0+0.50, Y0+1.55, X0+0.12, 11, 0.030, "sheer", 0.012, zc, 11, w=0.6); drop("sheerR", Y1-1.30, Y1-0.50, X0+0.12, 9, 0.030, "sheer", 0.012, zc, 17, w=0.6)
    for x in (0.12, 0.20): box("track", (X0+x-0.012, Y0+0.03, zc), (X0+x+0.012, Y1-0.03, zc+0.035), "bronze", 0.002)

# ================================================================= BOOKCASE
def book(x, y, z, h, t, dp, k, lean=0.0, lying=False):
    """Spine towards -X, standing at y, thickness t. A rounded spine, boards and a block of pages."""
    u0 = (k % 16)/16; v0 = 1-(k//16+1)/2; bm = bmesh.new(); q = 7; r = t*0.5; vs = []
    sec = [(0.0, r*0.98)]+[(-0.20*t*math.cos(a)-0.0, r*math.sin(a)) for a in np.linspace(PI/2, -PI/2, q)]+[(0.0, -r*0.98)]
    out = [(dp, r)]+sec+[(dp, -r)]
    V, F, UV = [], [], []
    for iz, zz in enumerate((0, h)):
        for i, (a, b) in enumerate(out): V.append((a, b, zz)); UV.append((u0+(0.5-b/t)/16*0.96+0.001, v0+(zz/h)*0.496+0.002))
    n = len(out)
    for i in range(n-1): F.append((i, i+1, i+n+1, i+n))
    F.append(list(range(n))); F.append(list(range(2*n-1, n-1, -1)))
    me = mesh("book", V, F, UV); o1 = obj("book", me, "books", 0.55, smooth=False)
    e = 0.0025; me = mesh("pages", [(0.004+i*(dp-0.008), j*(r-e), kz*(h-0.006)+0.003) for i in (0, 1) for j in (-1, 1) for kz in (0, 1)], [(4, 6, 7, 5), (1, 5, 7, 3), (0, 2, 6, 4)], [(0, 0)]*8)
    # Pages only show at the top and the fore edge.
    for vtx in me.vertices: pass
    o2 = obj("pages", me, "pages", 0.3, smooth=False)
    mw = Matrix.Translation((x, y, z)) @ (Matrix.Rotation(lean, 4, "X") if not lying else Matrix.Rotation(lean, 4, "Z") @ Matrix.Translation((0, 0, r)) @ Matrix.Translation((0, h/2, 0)) @ Matrix.Rotation(PI/2, 4, "X"))
    xform([o1, o2], mw); return t
def row(x, y0, y1, z, hmax, seed, fill=1.0, dp=0.19):
    r = random.Random(seed); y = y0; end = y0+(y1-y0)*fill
    while y < end-0.02:
        t = r.uniform(0.018, 0.052); h = min(hmax, r.uniform(0.19, 0.29))
        if y+t > end: break
        book(x+r.uniform(0, 0.018), y+t/2, z, h, t, min(dp, h*0.74), r.randrange(32)); y += t+0.0008
    return y
def bookcase():
    ya, yb, x0, x1 = -2.35, 2.35, X1-0.34, X1; top = 2.74
    box("bcback", (x1-0.02, ya, 0.1), (x1, yb, top), "walnut", 0, atlas="shell", w=0.8, off=(0.1, 0.1))
    ups = [ya, ya+0.94, ya+1.88, yb-1.88, yb-0.94, yb]
    box("bcplinth", (x0+0.03, ya, 0), (x1, yb, 0.10), "bronze", 0.003); box("bchead", (x0-0.004, ya, top-0.06), (x1, yb, top+0.02), "walnut", 0.003, grain=1)
    for i, y in enumerate(ups): box(f"bcu{i}", (x0, y-0.016, 0.10), (x1-0.02, y+0.016, top-0.06), "walnut", 0.002)
    # Low cupboards, then open shelves.
    for i in range(5):
        a, b = ups[i]+0.016, ups[i+1]-0.016
        box("cupt", (x0-0.004, a, 0.70), (x1-0.02, b, 0.735), "walnut", 0.002, grain=1)
        m = (a+b)/2
        for p, q, hy in ((a+0.002, m-0.0015, m-0.05), (m+0.0015, b-0.002, m+0.05)):
            box("cupd", (x0, p, 0.108), (x0+0.02, q, 0.694), "walnut", 0.002, off=(rs.integers(4)*0.6, rs.random())); tube("pull", [(x0, hy, 0.52), (x0-0.022, hy, 0.52), (x0-0.022, hy, 0.62), (x0, hy, 0.62)], 0.0035, "brass", 10)
    zs = [0.735, 1.13, 1.52, 1.91, 2.30]; clear = [0.36, 0.355, 0.355, 0.355, 0.35]
    for i in range(5):
        a, b = ups[i]+0.016, ups[i+1]-0.016
        for z in zs[1:]:
            box("shelf", (x0+0.006, a, z-0.028), (x1-0.02, b, z), "walnut", 0.002, grain=1); box("nose", (x0+0.001, a, z-0.028), (x0+0.006, b, z), "brass", 0.001)
        for k, z in enumerate(zs):
            zt_ = (zs[k+1]-0.028) if k < 4 else top-0.06
            box("ledb", (x0+0.020, a+0.02, zt_-0.006), (x0+0.030, b-0.02, zt_-0.001), "led", 0)
            light("AREA", (x0+0.026, (a+b)/2, zt_-0.008), 2.3, 0.010, to=(x1-0.10, (a+b)/2, zt_-0.30), sy=b-a-0.06, col=(1.0, 0.60, 0.30))
    def S(i, k): return ups[i]+0.03, ups[i+1]-0.03, zs[k]
    X = x0+0.045
    plan = {(0, 1): .62, (0, 3): 1, (1, 0): .55, (1, 2): 1, (1, 4): .7, (2, 1): 1, (2, 3): .5, (3, 0): 1, (3, 2): .45, (3, 4): 1, (4, 1): 1, (4, 3): .66, (4, 0): .4, (0, 4): .5, (2, 4): 1}
    for (i, k), fl in plan.items():
        a, b, z = S(i, k)
        if (i+k) % 2: row(X, a, b, z, 0.30, i*7+k, fl)
        else:
            y = b-(b-a)*fl; row(X, y, b, z, 0.30, i*7+k, 1.0)
        if fl < 0.8:   # a couple of books left lying where there is room
            y = (b-0.13) if (i+k) % 2 else (a+0.13); zz = z
            for q in range(random.randint(1, 3)): zz += book(X+0.03, y, zz, 0.24-q*0.012, 0.028+0.006*q, 0.17, random.randrange(32), lean=random.uniform(-0.12, 0.12), lying=True)
            things(X+0.09, y, zz, (i*3+k) % 5)
    vase(X+0.10, S(0, 0)[0]+0.25, zs[0], 0.30, "stoneware", 1); vase(X+0.10, S(0, 0)[0]+0.55, zs[0], 0.20, "ceramic", 2); vase(X+0.10, S(4, 2)[0]+0.42, zs[2], 0.27, "celadon", 3)
    vase(X+0.10, S(2, 2)[0]+0.40, zs[2], 0.22, "ceramic", 4); vase(X+0.1, S(2, 0)[0]+0.42, zs[0], 0.24, "stoneware", 5); vase(X+0.1, S(1, 3)[0]+0.4, zs[3], 0.25, "ceramic", 1); vase(X+0.1, S(3, 1)[0]+0.4, zs[1], 0.25, "stoneware", 3); vase(X+0.1, S(3, 3)[0]+0.5, zs[3], 0.18, "celadon", 2)
    vase(X+0.1, S(1, 1)[0]+0.3, zs[1], 0.16, "celadon", 5); hourglass(X+0.10, S(1, 1)[0]+0.62, zs[1]); vase(X+0.1, S(0, 2)[0]+0.4, zs[2], 0.26, "ceramic", 3); vase(X+0.1, S(4, 4)[0]+0.4, zs[4], 0.24, "stoneware", 4)
VP = {1: [(0, 0), (.30, 0), (.42, .12), (.50, .38), (.44, .62), (.24, .82), (.17, .90), (.20, 1.0), (.17, .995), (.14, .90), (.2, .8)], 2: [(0, 0), (.28, 0), (.46, .10), (.60, .34), (.58, .56), (.40, .80), (.30, .86), (.33, .92), (.30, .92), (.26, .85), (.36, .78)], 3: [(0, 0), (.22, 0), (.24, .04), (.38, .30), (.40, .50), (.26, .74), (.12, .84), (.11, .96), (.15, 1.0), (.12, 1.0), (.08, .95), (.09, .84)], 4: [(0, 0), (.34, 0), (.38, .03), (.42, .5), (.44, .97), (.42, 1.0), (.39, .97), (.36, .5), (.33, .06), (0, .05)], 5: [(0, 0), (.20, 0), (.18, .05), (.16, .10), (.50, .40), (.56, .60), (.50, .80), (.44, .84), (.46, .80), (.50, .60), (.44, .42)]}
def smooth_prof(P, k=5):
    P = [np.array(p, float) for p in P]; o = []
    for i in range(len(P)-1):
        p0 = P[max(0, i-1)]; p1 = P[i]; p2 = P[i+1]; p3 = P[min(len(P)-1, i+2)]
        for t in np.linspace(0, 1, k, endpoint=False): q = 0.5*(2*p1+(p2-p0)*t+(2*p0-5*p1+4*p2-p3)*t*t+(3*p1-p0-3*p2+p3)*t**3); q[0] = max(0, q[0]); o.append(q)
    return o+[P[-1]]
def vase(x, y, z, h, m, k): return lathe("vase", [(r*h, zz*h) for r, zz in smooth_prof(VP[k])], m, (x, y, z), 40)
def hourglass(x, y, z):
    h = 0.17
    for zz in (0, h-0.012): lathe("hg", rnd([(0, 0), (0.042, 0), (0.042, 0.012), (0, 0.012)], 0.004), "brass", (x, y, z+zz), 32)
    lathe("hgg", smooth_prof([(0.012, 0), (0.032, 0.02), (0.030, 0.045), (0.006, 0.072), (0.030, 0.100), (0.032, 0.125), (0.012, 0.146)]), "glass", (x, y, z+0.012), 28)
    lathe("sand", [(0, 0), (0.026, 0), (0.026, 0.006), (0.0, 0.026)], "travertine", (x, y, z+0.016), 24)
    for i in range(3): t = i/3*2*PI+0.4; tube("hgp", [(x+0.037*math.cos(t), y+0.037*math.sin(t), z+0.01), (x+0.037*math.cos(t), y+0.037*math.sin(t), z+h-0.01)], 0.0028, "brass", 8)
def things(x, y, z, k):
    if k == 0: ob = lathe("orb", [(0.04*math.sin(t), 0.04-0.04*math.cos(t)) for t in np.linspace(0, PI, 20)], "brass", (x, y, z), 32)
    elif k == 1: vase(x, y, z, 0.11, "ceramic", 5)
    elif k == 2: lathe("dish", rnd([(0, 0), (0.03, 0), (0.075, 0.022), (0.073, 0.025), (0.028, 0.005), (0, 0.005)], 0.004), "celadon", (x, y, z), 32)
    elif k == 3: candle(x, y, z, 0.07, lit=False)
def candle(x, y, z, h=0.08, lit=True):
    lathe("cg", rnd([(0, 0), (0.036, 0), (0.038, h+0.02), (0.0355, h+0.02), (0.0335, 0.006), (0, 0.006)], 0.002), "glass", (x, y, z), 36); lathe("cw", rnd([(0, 0), (0.033, 0), (0.033, h*0.72), (0.03, h*0.70), (0, h*0.69)], 0.002), "wax", (x, y, z+0.0065), 32)
    if lit:
        tube("wick", [(x, y, z+h*0.69), (x+0.001, y, z+h*0.69+0.011)], 0.0009, "rubber", 6); lathe("flame", smooth_prof([(0, 0), (0.0042, 0.006), (0.0040, 0.013), (0.0016, 0.024), (0, 0.031)]), "flame", (x, y, z+h*0.69+0.007), 14)
        light("POINT", (x, y, z+h*0.69+0.022), 1.1, 0.006, col=(1.0, 0.48, 0.16), name="candle")

# ===================================================================== BAR
def bottle(x, y, z, k, m, fill=None, cap="blackwood", h=0.30):
    P = [[(0, 0), (.115, 0), (.125, .02), (.125, .58), (.11, .66), (.05, .75), (.045, .95), (.052, .96), (.052, 1), (0, 1)], [(0, 0), (.15, 0), (.16, .03), (.16, .44), (.14, .55), (.055, .66), (.05, .92), (.06, .93), (.06, .98), (0, .98)], [(0, 0), (.13, 0), (.14, .02), (.14, .66), (.135, .70), (.05, .74), (.05, .90), (.065, .905), (.065, 1), (0, 1)], [(0, 0), (.10, 0), (.115, .02), (.09, .30), (.13, .55), (.12, .62), (.045, .72), (.04, .96), (0, .96)]][k]
    P = [(r*h, zz*h) for r, zz in P]; yaw = random.uniform(-0.5, 0.5)
    lathe("btl", rnd(P, 0.007, 2), m, (x, y, z), 22); zc = P[-1][1]
    lathe("cap", rnd([(0, 0), (P[-2][0]*1.12, 0), (P[-2][0]*1.12, 0.022), (0, 0.022)], 0.003), cap, (x, y, z+zc-0.008), 14)
    r = P[2][0]+0.0006; a0, a1 = 0.22, 0.52; n = 16; v, uv, f = [], [], []
    if k == 3: return
    for i in range(n+1):
        t = -PI/2+(i/n-0.5)*2.3+yaw
        for zz in (h*0.12, h*0.40): v.append((x+r*math.cos(t), y+r*math.sin(t), z+zz)); uv.append((i/n, zz))
    for i in range(n): f.append((2*i, 2*i+2, 2*i+3, 2*i+1))
    obj("label", mesh("label", v, f, uv), "paper" if random.random() < .72 else "blackwood", 0.3)
    for zz in (h*0.135, h*0.385): tube("lb", [(x+(r+0.0002)*math.cos(t), y+(r+0.0002)*math.sin(t), z+zz) for t in np.linspace(-PI/2-1.05+yaw, -PI/2+1.05+yaw, 14)], 0.0007, "brass", 3)
def tumbler(x, y, z, whisky=False, ice=False):
    r, h = 0.041, 0.092; n = 60 if whisky else 24; prof = rnd([(0, 0), (r*0.88, 0), (r, h), (r-0.0022, h), (r*0.86, 0.016), (0, 0.014)], 0.003, 4 if whisky else 1)
    o = lathe("tumbler", prof, "glass", (x, y, z), n)
    for v in o.data.vertices:    # cut flutes round the lower half
        rr = math.hypot(v.co.x, v.co.y)
        if rr > r*0.8 and v.co.z < h*0.55 and v.co.z > 0.004:
            t = math.atan2(v.co.y, v.co.x)
            if rr > r*(0.88+0.12*v.co.z/h)-0.001: k = 1-0.035*abs(math.sin(t*10)); v.co.x *= k; v.co.y *= k
    if whisky: lathe("dram", rnd([(0, 0.0165), (r*0.865, 0.0168), (r*0.90, 0.040), (0, 0.040)], 0.0015), "amber", (x, y, z), 40)
    if ice: o = box("ice", (-0.017,)*3, (0.017,)*3, "ice", 0.004, 3, at=(x+0.004, y-0.003, z+0.036), rot=(0.3, 0.25, 0.7))
def coupe(x, y, z, n=24, k=2): lathe("coupe", smooth_prof([(0, 0), (.034, .001), (.030, .004), (.006, .008), (.0035, .03), (.0035, .085), (.010, .094), (.040, .112), (.048, .138), (.0468, .138), (.039, .114), (.008, .097), (0, .096)], k), "glass", (x, y, z), n)
def wineg(x, y, z, n=24, k=2): lathe("wine", smooth_prof([(0, 0), (.036, .001), (.030, .004), (.006, .008), (.0035, .03), (.0035, .09), (.012, .100), (.038, .130), (.041, .160), (.033, .215), (.032, .215), (.0395, .160), (.036, .132), (.009, .103), (0, .102)], k), "glass", (x, y, z), n)
def bar():
    a, b = -2.3, 1.9; y0, y1 = 2.42, 3.06; hh = 1.06
    # Counter: a slab of green marble on a fluted walnut front.
    box("bartop", (a-0.06, y0-0.10, hh), (b+0.06, y1, hh+0.045), "verde", 0.005, 3, grain=0, off=(0.2, 0.6)); box("barend1", (a-0.06, y0-0.10+0.0, 0), (a-0.015, y1, hh), "verde", 0.004, off=(1.0, 0.1)); box("barend2", (b+0.015, y0-0.10, 0), (b+0.06, y1, hh), "verde", 0.004, off=(0.5, 0.9))
    r = 0.022; n = int((b-a)/(2*r+0.002)); s = (b-a)/n; P = []; 
    for i in range(n):
        for t in np.linspace(PI, 2*PI, 9)[:-1]: P.append((a+s*(i+0.5)+r*math.cos(t), y0+0.02+r*0.85*math.sin(t)))
    P.append((b, y0+0.02)); v, uv, f = [], [], []; L = 0
    for i, p in enumerate(P):
        if i: L += math.dist(P[i-1], p)
        for z in (0.12, hh-0.03): v.append((*p, z)); uv.append((L, z+0.3))
    for i in range(len(P)-1): f.append((2*i, 2*i+2, 2*i+3, 2*i+1))
    me = mesh("flutes", v, f, uv); o = obj("flutes", me, "walnut", 1.0)
    me.attributes.new("sharp_edge", "BOOLEAN", "EDGE")
    for e in me.edges:
        i, j = e.vertices
        if i//2 == j//2 and (i//2) % 8 == 0: me.attributes["sharp_edge"].data[e.index].value = True
    box("barkick", (a, y0+0.05, 0), (b, y0+0.09, 0.125), "bronze", 0.002); box("barbrass", (a-0.015, y0-0.004, hh-0.032), (b+0.015, y0+0.03, hh-0.002), "brass", 0.002); box("barbrass2", (a-0.015, y0-0.002, 0.118), (b+0.015, y0+0.03, 0.128), "brass", 0.002)
    box("barled", (a, y0-0.03, hh-0.008), (b, y0-0.02, hh-0.002), "led", 0); light("AREA", ((a+b)/2, y0-0.035, hh-0.012), 5.0, 0.012, to=((a+b)/2, y0+0.02, 0.2), sy=b-a-0.05)
    box("barin", (a, y1-0.55, 0.0), (b, y1-0.02, 0.98), "blackwood", 0.004, w=0.4)
    yr, zr = y0-0.16, 0.20; tube("footrail", [(a-0.02, yr, zr), (b+0.02, yr, zr)], 0.019, "brass", 20)
    for i in range(5): x = a+0.12+i*(b-a-0.24)/4; tube("railarm", [(x, yr, zr), (x, y0-0.06, zr-0.02), (x, y0+0.05, zr-0.03)], 0.009, "brass", 10); lathe("railball", [(0.026*math.sin(t), -0.026*math.cos(t)) for t in np.linspace(0, PI, 14)], "brass", (x, yr, zr), 24)
    # Back bar: cupboards, a smoked mirror, glass shelves lit from below.
    xa, xb = -2.75, 2.45; yb = Y1; yf = Y1-0.42
    box("bbtop", (xa, yf-0.02, 0.94), (xb, yb, 0.975), "verde", 0.004, 3, grain=0, off=(0.7, 0.2)); box("bbkick", (xa, yf+0.04, 0), (xb, yb, 0.1), "bronze", 0.002); box("bbbody", (xa, yf+0.02, 0.10), (xb, yb, 0.94), "blackwood", 0, w=0.3)
    n = 8; s = (xb-xa)/n
    for i in range(n): box("bbd", (xa+i*s+0.002, yf, 0.105), (xa+(i+1)*s-0.002, yf+0.02, 0.932), "walnut", 0.002, off=(rs.integers(4)*0.6, rs.random())); lathe("knob", rnd([(0.004, 0), (0.004, 0.012), (0.011, 0.016), (0.011, 0.024), (0, 0.026)], 0.003), "brass", (xa+(i+(0.88 if i % 2 == 0 else 0.12))*s, yf, 0.80), 20, rot=(PI/2, 0, 0))
    box("mir", (xa+0.03, Y1-0.012, 0.975), (xb-0.03, Y1-0.004, 2.66), "mirror", 0)
    for x in (xa, xb-0.03): box("bbs", (x, Y1-0.30, 0.975), (x+0.03, Y1, 2.70), "walnut", 0.003)
    box("bbh", (xa, Y1-0.30, 2.62), (xb, Y1, 2.78), "walnut", 0.003, grain=0)
    for x in (xa+(xb-xa)/3, xa+(xb-xa)*2/3): box("bbm", (x-0.012, Y1-0.29, 0.975), (x+0.012, Y1-0.012, 2.62), "bronze", 0.002)
    zz = [1.36, 1.74, 2.12]; bays = [xa+0.04, xa+(xb-xa)/3, xa+(xb-xa)*2/3, xb-0.04]
    for z in zz:
        for i in range(3): box("gsh", (bays[i]+0.015, Y1-0.27, z), (bays[i+1]-0.015, Y1-0.03, z+0.010), "glass", 0.001); box("gsb", (bays[i]+0.015, Y1-0.275, z-0.012), (bays[i+1]-0.015, Y1-0.262, z+0.013), "brass", 0.002)
    for i in range(3):
        c = (bays[i]+bays[i+1])/2; wd = bays[i+1]-bays[i]-0.06
        for z in zz+[2.61]: box("ledc", (c-wd/2, Y1-0.05, z-0.007), (c+wd/2, Y1-0.04, z-0.002), "led", 0); light("AREA", (c, Y1-0.055, z-0.012), 2.6, 0.012, to=(c, Y1-0.16, z-0.4), sy=wd, col=(1.0, 0.63, 0.33))
    R = random.Random(8); kinds = ["bottleb", "bottleg", "bottlec", "bottlek", "bottleb", "bottlec"]
    for zi, z in enumerate([0.975, 1.37, 1.75, 2.13]):
        for i in range(3):
            x = bays[i]+0.09
            if (zi, i) in ((1, 1), (3, 0), (3, 2)):
                while x < bays[i+1]-0.06:
                    (coupe if zi == 1 else wineg if i == 0 else tumbler)(x, Y1-0.11, z); (coupe if zi == 1 else wineg if i == 0 else tumbler)(x+0.02, Y1-0.21, z); x += 0.115
                continue
            if zi == 0 and i == 1: continue
            while x < bays[i+1]-0.07:
                h = R.uniform(0.25, 0.325); bottle(x, Y1-0.14+R.uniform(-0.025, 0.02), z, R.randrange(4), R.choice(kinds), cap=R.choice(["brass", "blackwood", "blackwood", "walnut"]), h=h); x += R.uniform(0.092, 0.135)
                if R.random() < 0.12: x += 0.09
    # On the counter.
    z = hh+0.045
    lathe("shaker", rnd([(0, 0), (.036, 0), (.045, .125), (.044, .128), (.036, .165), (.022, .185), (.022, .215), (0, .220)], 0.006), "steel", (-1.35, 2.78, z), 40)
    lathe("bucket", rnd([(0, 0), (.062, 0), (.085, .16), (.088, .162), (.088, .168), (.082, .166), (.060, .006), (0, .006)], 0.004), "steel", (-1.60, 2.74, z), 48)
    for i in range(9): q = R.uniform(0, 6.28); rr = R.uniform(0, 0.05); box("ice2", (-0.016,)*3, (0.016,)*3, "ice", 0.004, 2, at=(-1.60+rr*math.cos(q), 2.74+rr*math.sin(q), z+0.135+R.uniform(0, 0.022)), rot=(R.random()*3, R.random()*3, R.random()*3))
    lathe("bowl", rnd([(0, 0), (.045, 0), (.05, .008), (.12, .055), (.135, .085), (.130, .086), (.112, .058), (.04, .014), (0, .013)], 0.006), "stoneware", (0.95, 2.76, z), 48)
    for i, (dx, dy, dz) in enumerate(((0, 0, .058), (.065, .01, .066), (-.055, .035, .064), (-.02, -.062, .066), (.03, .066, .07), (.012, .0, .122), (-.05, -.03, .110))):
        o = lathe("fruit", smooth_prof([(0, -.041), (.006, -.039), (.020, -.030), (.030, -.010), (.030, .010), (.020, .030), (.007, .037), (.004, .042), (0, .043)]), "lemon" if i not in (2, 5) else "lime", (0.95+dx, 2.76+dy, z+dz-0.012), 28); o.rotation_euler = (R.uniform(1.0, 2.1), R.uniform(0, 1), R.uniform(0, 6))
    for i, x in enumerate((-0.42, -0.24)): lathe("coaster", rnd([(0, 0), (.05, 0), (.05, .005), (0, .005)], 0.002), "cognac", (x, 2.56+0.03*i, z), 32)
    tumbler(-0.42, 2.56, z+0.005, True, True); coupe(-0.24, 2.59, z+0.005, 48, 5)
    o = box("menu", (-0.08, -0.115, 0), (0.08, 0.115, 0.004), "cognac", 0.001, at=(0.32, 2.60, z+0.002), rot=(0, 0, 0.25)); candle(1.55, 2.66, z, 0.07); 
    lamp_small(-2.05, 2.84, z)
    for i, x in enumerate((-1.75, -0.75, 0.25, 1.25)): stool(x, y0-0.62+0.03*math.sin(i*5), (0.12, -0.18, 0.05, 0.55)[i])
def stool(x, y, yaw):
    with G() as g:
        lathe("sb", rnd([(0, 0), (.215, 0), (.215, .008), (.19, .014), (.03, .026), (.022, .06), (0, .06)], 0.004), "brass", n=56); lathe("st", [(0.021, .02), (0.021, .66)], "brass", n=24)
        lathe("sr", [(.165+.010*math.cos(t), .27+.010*math.sin(t)) for t in np.linspace(0, 2*PI, 14)], "brass", n=48)
        for i in range(3): t = i/3*2*PI+.5; tube("ssp", [(0, 0, .27), (.165*math.cos(t), .165*math.sin(t), .27)], 0.006, "brass", 8)
        lathe("sp", rnd([(0, .655), (.15, .655), (.19, .672), (.19, .684), (0, .684)], 0.004), "walnut", n=48)
        o = lathe("ss", smooth_prof([(.17, .684), (.200, .690), (.212, .715), (.205, .748), (.18, .766), (.10, .772), (0, .770)], 6), "cognac", n=64, w=1.0); 
        for v in o.data.vertices: v.co.z -= 0.010*math.exp(-((v.co.x**2+v.co.y**2)/0.018)) if v.co.z > .74 else 0
        lathe("spipe", [(.208+.0035*math.cos(t), .742+.0035*math.sin(t)) for t in np.linspace(0, 2*PI, 10)], "cognac", n=64, w=0.3)
        arc = [(.205*math.cos(t), .205*math.sin(t)) for t in np.linspace(-PI/2-1.25, -PI/2+1.25, 34)]; pth = [(px, py, .92+.03*math.cos((i/33-.5)*PI)) for i, (px, py) in enumerate(arc)]
        sc = ends(34, 5); sweep("sback", pth, se(0.045, 0.17, 3.2, 24), "cognac", scale=sc)
        for t in (-PI/2-.62, -PI/2+.62): tube("sup", [(.20*math.cos(t), .20*math.sin(t), .67), (.215*math.cos(t), .215*math.sin(t), .74), (.222*math.cos(t), .222*math.sin(t), .88)], 0.009, "brass", 10)
    g.put(x, y, 0, yaw)

# ================================================================== LAMPS
def shade(x, y, z, r0, r1, h, power, bulb=True):
    lathe("shade", [(r0, 0), (r0*0.5+r1*0.5, h/2), (r1, h)], "shade", (x, y, z), 64, w=0.8)
    for r, zz in ((r0, 0), (r1, h)): lathe("srim", [(r+.0022*math.cos(t), zz+.004*math.sin(t)) for t in np.linspace(0, 2*PI, 8)], "drape", (x, y, z), 64, w=0.2)
    lathe("sbulb", [(.026*math.sin(t), .026-.026*math.cos(t)) for t in np.linspace(0, PI, 12)], "opal", (x, y, z+h*0.42), 20); light("POINT", (x, y, z+h*0.48), power*1.7, 0.03)
def lamp_small(x, y, z):
    lathe("lsb", rnd([(0, 0), (.052, 0), (.052, .010), (.012, .016), (.006, .03), (.006, .26), (0, .26)], 0.003), "brass", (x, y, z), 40); shade(x, y, z+.21, .085, .055, .115, 5)
def lamp_table(x, y, z):
    lathe("ltb", rnd([(0, 0), (.075, 0), (.078, .012), (.0, .012)], 0.004), "brass", (x, y, z), 48); lathe("ltc", [(r*.34, zz*.34) for r, zz in smooth_prof([(.16, 0), (.30, .10), (.42, .34), (.38, .60), (.20, .84), (.09, .96), (.08, 1.0)])], "celadon", (x, y, z+.012), 56)
    lathe("lts", [(.008, 0), (.008, .16)], "brass", (x, y, z+.34), 16); shade(x, y, z+.40, .205, .155, .25, 14)
def lamp_floor(x, y):
    lathe("lfb", rnd([(0, 0), (.15, 0), (.15, .016), (.02, .026), (.0, .026)], 0.004), "verde", (x, y, 0), 56); lathe("lfs", [(.0095, .02), (.0095, 1.50)], "brass", (x, y, 0), 20); lathe("lfc", rnd([(0, 0), (.022, 0), (.022, .05), (0, .05)], 0.004), "brass", (x, y, .70), 24); shade(x, y, 1.36, .235, .19, .29, 20)
def pendant(cx, cy):
    zt = 3.06; box("prose", (cx-0.55, cy-0.05, zt-0.13), (cx+0.55, cy+0.05, zt-0.09), "brass", 0.006, 3)
    for i, (dx, dy, z, r) in enumerate(((-.46, .02, 2.36, .085), (-.24, -.025, 2.18, .105), (0, .02, 2.40, .075), (.22, -.01, 2.10, .12), (.45, .02, 2.31, .09))):
        tube("pc", [(cx+dx, cy+dy, zt-.1), (cx+dx, cy+dy, z+r+.03)], 0.0022, "rubber", 6); lathe("pcap", rnd([(0, 0), (.020, 0), (.024, -.045), (0, -.045)], 0.003)[::-1], "brass", (cx+dx, cy+dy, z+r+.04), 24)
        lathe("pg", [(r*math.sin(t), -r*math.cos(t)) for t in np.linspace(0, PI, 28)], "opal", (cx+dx, cy+dy, z), 44); light("POINT", (cx+dx, cy+dy, z), 9*(r/.1)**2, r*1.01, name="opal")

# ================================================================= SEATING
def sofa(x, y, yaw):
    """A long soft curve in ivory boucle, on a walnut plinth."""
    with G() as g:
        R = 5.2; L = 2.75; half = L/2/R
        arc = lambda rad: (lambda s: (R-rad*math.cos((s-0.5*Ln(rad))/rad), rad*math.sin((s-0.5*Ln(rad))/rad), 0))
        def Ln(rad): return 2*half*rad
        # Local: the sitter faces -X (towards the arc's centre side being behind). Radii grow towards the front.
        def ring(name, rad, w_, h_, z, r_end, m="boucle", n=5, trim=0.0, half_=None, w=1.0, off=0.0):
            hf = (half_ or half); LL = 2*hf*rad-trim*2
            fn = lambda s: (rad*math.cos((s-LL/2)/rad+off)-R, rad*math.sin((s-LL/2)/rad+off), z)
            P, sc = endpath(fn, LL, r_end, 44); o = sweep(name, P, se(w_, h_, n, 36), m, scale=[(q**0.8, 0.90+0.10*q if q > .5 else 0.55+0.7*q) for q in sc], w=w); return o
        ring("plinth", R, .80, .10, .06, .05, "walnut", 14, trim=.10)
        o = ring("base", R, .98, .20, .20, .10, n=6); bump(o, .004, 5, 1)
        hs = half*0.86
        for i in (-1, 1):
            o = ring(f"seat{i}", R+.115, .72, .19, .385, .085, n=3.6, half_=hs/2, trim=.002, off=i*hs/2); bump(o, .006, 4, i*3)
            for v in o.data.vertices:   # sat in, a little
                a = math.atan2(v.co.y, v.co.x+R)-i*hs/2; v.co.z -= .016*math.exp(-((a*R/.30)**2+((math.hypot(v.co.x+R, v.co.y)-R-.10)/.24)**2)) if v.co.z > .42 else 0
        o = ring("back", R-.36, .26, .62, .52, .13, n=3.4); bump(o, .006, 4, 9)
        for v in o.data.vertices: v.co.x -= max(0, v.co.z-.40)*.16   # leans back
        for i in (-1, 1):
            a = i*(half-.012); fn = lambda s, a=a: ((R-.42+s)*math.cos(a)-R, (R-.42+s)*math.sin(a), .40-.05*(s/.86)**2)
            P, sc = endpath(fn, .88, .12, 20); o = sweep(f"arm{i}", P, se(.20, .40, 3.4, 32), "boucle", scale=[(q**.8, .8+.2*q) for q in sc]); bump(o, .005, 5, i*7)
    g.put(x, y, 0, yaw); return g
def chair(x, y, yaw):
    """A tub chair in cognac leather: one wrapped shell, one loose cushion, seams and piping."""
    with G() as g:
        def U(s):   # s in 0..1 round the tub
            t = (s-.5)*2; a = t*PI*.5; 
            if abs(t) < .62: b = t/.62*PI/2; return (-.30*math.cos(b)-.02, .335*math.sin(b))
            q = (abs(t)-.62)/.38; return (-.02+.42*q, math.copysign(.335+.012*q, t))
        n = 72; pth = [(*U(i/(n-1)), 0) for i in range(n)]; zs = []; 
        for i, p in enumerate(pth): t = abs(i/(n-1)-.5)*2; top = .80-.21*max(0, min(1, (t-.30)/.45))**1.5; zs.append(top)
        sec = se(.135, 1, 5, 36); P = [(p[0], p[1], .12+(zt-.12)/2) for p, zt in zip(pth, zs)]; e = ends(n, 5, 2.2); sc = [(a[0]**.7, (zt-.12)*(.93+.07*a[1])) for a, zt in zip(e, zs)]
        o = sweep("tub", [(p[0], p[1], q[2]) for p, q in zip(pth, P)], sec, "cognac", scale=sc, up=(0, 0, 1))
        for v in o.data.vertices: k = max(0, v.co.z-.45); r = math.hypot(v.co.x, v.co.y)+1e-6; v.co.x += v.co.x/r*k*.16; v.co.y += v.co.y/r*k*.10
        bump(o, .0045, 6, x)
        d = [(.40, -.27), (.40, .27), (-.20, .27), (-.27, .15), (-.29, 0), (-.27, -.15), (-.20, -.27)]
        # Deck, front rail and a crowned seat cushion.
        box("tubseat", (-.28, -.29, .12), (.385, .29, .30), "cognac", .03, 4)
        nn = 40; v, uv, f = [], [], []
        def cush(u, w_): 
            a = max(abs(u), abs(w_)); return 1-a**5
        for side in (1, -1):
            for i in range(nn+1):
                for j in range(nn+1):
                    u = -1+2*i/nn; w_ = -1+2*j/nn; cu = u*math.sqrt(1-.10*w_*w_); cw = w_*math.sqrt(1-.12*u*u); e_ = max(0, 1-max(abs(u), abs(w_))**6)**.42
                    v.append((.075+cu*.335, cw*.272, .385+side*(.030+.050*(1-.5*(u*u+w_*w_)))*e_-(.014*math.exp(-((u/.45)**2+(w_/.45)**2)) if side > 0 else 0))); uv.append((cu*.335, cw*.272))
        N = (nn+1)**2
        for i in range(nn):
            for j in range(nn): a = i*(nn+1)+j; f.append((a, a+nn+1, a+nn+2, a+1)); f.append((N+a, N+a+1, N+a+nn+2, N+a+nn+1))
        me = mesh("tubcush", v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(me); bm.free(); o = obj("tubcush", me, "cognac", 1.0); 
        for vv in o.data.vertices:   # creases where people sit
            if vv.co.z > .40: vv.co.z += .0035*mn.fractal(Vector((vv.co.x*7+x, vv.co.y*22, 0)), 1, 2, 3)
        ed = [(.075+math.copysign(1, math.cos(t))*abs(math.cos(t))**.22*.327, math.copysign(1, math.sin(t))*abs(math.sin(t))**.22*.264, .385) for t in np.linspace(0, 2*PI, 120, endpoint=False)]; tube("cpipe", ed, .0055, "cognac", 8, closed=True, w=.4)
        for i in (-1, 1):   # seams over the arms
            pass
        for sx, sy in ((.33, .27), (.33, -.27), (-.20, .25), (-.20, -.25)): lathe("cleg", rnd([(0, 0), (.011, 0), (.012, .008), (.020, .125), (0, .125)], .002), "walnut", (sx, sy, 0), 20); lathe("cfoot", [(0, 0), (.0125, 0), (.0135, .022)], "brass", (sx, sy, 0), 20)
    g.put(x, y, 0, yaw); return g

def collide(o, th=0.008):
    md = o.modifiers.new("col", "COLLISION"); o.collision.thickness_outer = th; o.collision.cloth_friction = 12
def settle(objs, frames_):
    SC.frame_start = 1; SC.frame_end = frames_
    for o in objs: 
        for m in o.modifiers:
            if m.type == "CLOTH": m.point_cache.frame_start = 1; m.point_cache.frame_end = frames_
    for f in range(1, frames_+1): SC.frame_set(f)
def pillow(name, size, m, at, rot, seed):
    n = 34; h = size/2; v, uv, f = [], [], []
    for sd in (1, -1):
        for i in range(n+1):
            for j in range(n+1): a, b = -1+2*i/n, -1+2*j/n; e = (1-abs(a)**8)*(1-abs(b)**8); v.append((a*h, b*h, sd*.012*e)); uv.append((a*h+seed, b*h))
    N = (n+1)**2
    for i in range(n):
        for j in range(n): a = i*(n+1)+j; f.append((a, a+n+1, a+n+2, a+1)); f.append((N+a, N+a+1, N+a+n+2, N+a+n+1))
    me = mesh(name, v, f, uv); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = obj(name, me, m, 0.9); o.matrix_world = Matrix.Translation(at) @ rot.to_4x4()
    md = o.modifiers.new("cloth", "CLOTH"); s = md.settings; s.quality = 6; s.mass = 0.25; s.tension_stiffness = 22; s.compression_stiffness = 22; s.shear_stiffness = 8; s.bending_stiffness = 0.35; s.use_pressure = True; s.uniform_pressure_force = 7.0; s.air_damping = 4
    md.collision_settings.use_self_collision = False; md.collision_settings.distance_min = 0.006; md.collision_settings.collision_quality = 3
    return o
def throw(name, w_, l_, at, yaw, m):
    nx, ny = 84, 110; v, uv, f = [], [], []
    for i in range(nx+1):
        for j in range(ny+1): a = (i/nx-.5)*w_; b = (j/ny-.5)*l_; v.append((a, b, .012*mn.noise(Vector((a*5, b*5, 2))))); uv.append((a, b))
    for i in range(nx):
        for j in range(ny): q = i*(ny+1)+j; f.append((q, q+ny+1, q+ny+2, q+1))
    o = obj(name, mesh(name, v, f, uv), m, 0.9); o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, "Z")
    md = o.modifiers.new("cloth", "CLOTH"); s = md.settings; s.quality = 7; s.mass = 0.45; s.tension_stiffness = 18; s.compression_stiffness = 18; s.shear_stiffness = 4; s.bending_stiffness = 0.25; s.air_damping = 2.5
    md.collision_settings.distance_min = 0.008; md.collision_settings.collision_quality = 4; md.collision_settings.use_self_collision = True; md.collision_settings.self_distance_min = 0.006
    return o

def coffee(cx, cy):
    lathe("ct", rnd([(0, .30), (.56, .30), (.60, .315), (.60, .35), (.59, .36), (0, .36)], .012, 6), "travertine", (cx, cy, 0), 96, w=1.0); lathe("ctb", rnd([(.30, 0), (.30, .29), (.36, .30)], .02), "travertine", (cx, cy, 0), 64)
    lathe("ct2", rnd([(0, .43), (.27, .43), (.27, .445), (0, .445)], .003), "brass", (cx+.62, cy-.52, 0), 64)
    lathe("ct2s", rnd([(0, 0), (.15, 0), (.15, .010), (.014, .018), (.012, .43)], .003), "brass", (cx+.62, cy-.52, 0), 48)
    z = .36; tx, ty = cx-.14, cy+.17
    lathe("tray", rnd([(0, 0), (.185, 0), (.195, .022), (.191, .022), (.182, .004), (0, .004)], .002), "brass", (tx, ty, z), 72)
    # The decanter and two drams.
    P = smooth_prof([(0, 0), (.052, 0), (.058, .01), (.060, .075), (.050, .115), (.020, .140), (.017, .175), (.026, .195), (.023, .195), (.014, .175), (.016, .142), (.046, .113), (.0555, .075), (.053, .012), (0, .010)], 4); lathe("dec", P, "glass", (tx-.06, ty+.05, z+.004), 56); lathe("decw", rnd([(0, .0108), (.0525, .0125), (.0552, .072), (0, .072)], .002), "amber", (tx-.06, ty+.05, z+.004), 48)
    lathe("stop", smooth_prof([(0, .18), (.012, .182), (.013, .200), (.008, .205), (.022, .222), (.024, .238), (.014, .254), (0, .257)], 4), "glass", (tx-.06, ty+.05, z+.004), 10)
    tumbler(tx+.07, ty+.02, z+.004, True, True); tumbler(tx+.005, ty-.095, z+.004, True)
    zz = z; 
    for q, k in ((0, 9), (1, 26), (2, 3)): zz += book(cx+.12-.10, cy-.26, zz, .30-q*.03, .034-.004*q, .22-q*.02, k, lean=.35+q*.12, lying=True)
    lathe("bowl2", rnd([(0, 0), (.03, 0), (.07, .035), (.078, .05), (.074, .05), (.062, .034), (.026, .006), (0, .006)], .004), "celadon", (cx+.05, cy-.24, zz), 40); candle(cx+.36, cy+.20, z, .075); candle(cx-.42, cy-.10, z, .05)
    lathe("cup", rnd([(0, 0), (.022, 0), (.034, .05), (.032, .05), (.021, .004), (0, .004)], .003), "ceramic", (cx+.60, cy-.55, .445+.006), 36); lathe("saucer", rnd([(0, 0), (.03, 0), (.062, .010), (.06, .012), (.028, .004), (0, .004)], .003), "ceramic", (cx+.60, cy-.55, .445), 40)
    tube("cuph", [(cx+.60+.031, cy-.55, .451+.040), (cx+.60+.050, cy-.55, .451+.040), (cx+.60+.052, cy-.55, .451+.022), (cx+.60+.028, cy-.55, .451+.014)], .0032, "ceramic", 8)
def rug(cx, cy):
    lx, ly = 4.5, 3.18; nx, ny = 90, 64; v, uv, f = [], [], []
    for i in range(nx+1):
        for j in range(ny+1):
            a, b = i/nx, j/ny; e = min(a, 1-a)*lx; e2 = min(b, 1-b)*ly; d = min(e, e2); v.append((cx-lx/2+a*lx+.004*mn.noise(Vector((b*20, 1, 1))), cy-ly/2+b*ly+.004*mn.noise(Vector((a*20, 3, 1))), .013*min(1, (d/.02)**.5)+.001)); uv.append((a, b))
    for i in range(nx):
        for j in range(ny): q = i*(ny+1)+j; f.append((q, q+ny+1, q+ny+2, q+1))
    o = obj("rug", mesh("rug", v, f, uv), "rug", 1.0, "shell"); o["planar"] = 1

# =================================================================== PIANO
def piano(x, y, yaw):
    """A concert grand. Keyboard along local Y at x = 0, tail towards -X (the sea)."""
    with G() as g:
        W, Lg = 1.52, 2.35; z0, z1 = .62, .98
        # The bent side: straight on the bass side (-Y here is the treble).
        pts = [(0.0, W/2), (-Lg+.38, W/2)]+[(-Lg+.38-.38*math.sin(t), W/2-.42+.42*math.cos(t)) for t in np.linspace(0, PI/2, 12)[1:]]
        B_ = [(-Lg, W/2-.42), (-Lg+.02, W/2-.80), (-Lg+.42, W/2-.98), (-Lg+.86, W/2-1.05), (-Lg+1.28, W/2-1.30), (-Lg+1.62, W/2-1.49), (-Lg+1.95, W/2-1.52), (0.0, -W/2)]
        cr = [np.array(p) for p in B_]; out = pts[:-1]
        for i in range(len(cr)-1):
            p0 = cr[max(0, i-1)] if i else np.array((-Lg-.02, W/2-.10)); p1, p2 = cr[i], cr[i+1]; p3 = cr[min(len(cr)-1, i+2)]
            for t in np.linspace(0, 1, 9, endpoint=False): out.append(tuple(.5*(2*p1+(p2-p0)*t+(2*p0-5*p1+4*p2-p3)*t*t+(3*p1-p0-3*p2+p3)*t**3)))
        out.append((0.0, -W/2)); O = np.array(out)
        def slab(name, P, za, zb, m, bev=.004, w=1.0):
            bm = bmesh.new(); vs = [bm.verts.new((*p, za)) for p in P]; fc = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[fc]); bmesh.ops.translate(bm, vec=(0, 0, zb-za), verts=[q for q in r["geom"] if isinstance(q, bmesh.types.BMVert)]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            ed = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.angle(e.link_faces[1].normal) > .9]
            if bev: bmesh.ops.bevel(bm, geom=ed, offset=bev, segments=3, profile=.5, affect="EDGES")
            me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); boxuv(me, 0); o = obj(name, me, m, w); harden(o); return o
        def inset(P, d):
            P = np.array(P); T = np.roll(P, -1, 0)-np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True)+1e-9; N_ = np.stack([-T[:, 1], T[:, 0]], 1); return P+N_*d
        # Rim: a swept wall, open along the keyboard.
        rim = [(p[0], p[1], (z0+z1)/2) for p in O]; rp = rim; sec = [(-.022, -.18), (-.019, -.183), (.019, -.183), (.022, -.18), (.022, .18), (.019, .183), (-.019, .183), (-.022, .18)]
        sweep("rim", rp, sec, "lacquer", w=.8); I = inset(O, .02)
        slab("bottom", I, z0+.02, z0+.06, "blackwood", 0, .2); slab("plate", inset(O, .05), .86, .872, "goldplate", .003); slab("sound", inset(O, .03), .80, .815, "oak", 0, .5)
        # Strings, fanned a little, and dampers.
        for i in range(74):
            yy = W/2-.10-i*(W-.24)/73; xe = None
            lo = -Lg+.20 if yy > W/2-.55 else None
            # where this string meets the bent side
            k = [p[0] for p in O if abs(p[1]-yy) < .05 and p[0] < -.35]; lo = (min(k)+.14) if k else -.6
            if i > 60: lo = max(lo, -.62)
            tube("str", [(-.34, yy, .895), (lo, yy+.03, .893)], .0009 if i > 20 else .0018, "steel" if i > 20 else "brass", 4)
        box("damp", (-.40, -W/2+.10, .90), (-.375, W/2-.06, .925), "blackwood", .002, w=.3); box("bridgep", (-.33, -W/2+.03, .872), (-.24, W/2-.03, .93), "goldplate", .006)
        # Keybed, cheeks, fallboard, music desk.
        box("keybed", (-.24, -W/2-.02, z0), (.24, W/2+.02, .70), "lacquer", .006, 3); 
        for s in (1, -1): box("cheek", (-.24, s*(W/2-.075)-(.06), .70), (.23, s*(W/2-.075)+(.06), .80), "lacquer", .010, 3); box("cheekarm", (-.24, s*(W/2)-.022, .62), (.02, s*(W/2)+.022, z1+.003), "lacquer", .010, 3)
        box("keyslip", (.20, -W/2+.13, .69), (.232, W/2-.13, .735), "lacquer", .004); box("felt", (-.005, -.615, .7375), (.0, .615, .744), "felt", 0, w=.2); box("fall", (-.030, -.62, .735), (-.004, .62, .90), "lacquer", .008, 3); box("nameboard", (-.24, -W/2+.02, .90), (-.004, W/2-.02, .925), "lacquer", .006, 3)
        wk = 1.224/52
        for i in range(52): yk = .612-(i+.5)*wk; box("kw", (.002, yk-wk/2+.0005, .712), (.150, yk+wk/2-.0005, .7365), "keywhite", .0014, 2, w=.5)
        pat = [1, 0, 1, 1, 0, 1, 1]  # A# (B) C# D# (E) F# G#
        for i in range(51):
            if pat[i % 7]: yk = .612-(i+1)*wk; box("kb", (.002, yk-.0055, .730), (.097, yk+.0055, .7480), "keyblack", .002, 2, w=.4)
        dz = .30; box("desk", (-.262, -.36, .925), (-.250, .36, 1.205), "lacquer", .004, 3).rotation_euler = (0, -.22, 0); box("deskl", (-.262, -.36, .925), (-.215, .36, .935), "lacquer", .003)
        for s in (0, 1): 
            v = [(-.243-.022*0, -.215+s*.215+.002, .937), (-.243, -.215+(s+1)*.215-.002, .937), (-.309, -.215+(s+1)*.215-.002, 1.225), (-.309, -.215+s*.215+.002, 1.225)]; obj("sheet", mesh("sheet", v, [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)]), "paper", 1.0, smooth=False)
            for ln in range(8):   # staves
                for q in range(5): t = .10+ln*.105+q*.0095; a = np.array(v[0])*(1-t)+np.array(v[3])*t; b = np.array(v[1])*(1-t)+np.array(v[2])*t; a[1] += .018; b[1] -= .018; a[0] += .0012; b[0] += .0012; me = mesh("stave", [a, b, b+(-.0001, 0, .0005), a+(-.0001, 0, .0005)], [(0, 1, 2, 3)], [(0, 0)]*4); obj("stave", me, "rubber", 0, smooth=False)
                for q in range(13):
                    t = .10+ln*.105+random.randrange(9)*.00475; yy = v[0][1]+.03+q*.0128; p = np.array((v[0][0]*(1-t)+v[3][0]*t+.0016, yy, v[0][2]*(1-t)+v[3][2]*t)); s_ = .0022
                    obj("note", mesh("note", [p+(0, -s_, -s_*.8), p+(0, s_, -s_*.4), p+(0, s_, s_*.8), p+(0, -s_, s_*.4), p+(.0001, s_, 0), p+(.0001, s_-.0005, 0), p+(-.004, s_-.0005, .016), p+(-.004, s_, .016)], [(0, 1, 2, 3), (4, 6, 7), (4, 5, 6)], [(0, 0)]*8), "rubber", 0, smooth=False)
        # The lid, raised on its stick; hinged along the bass side.
        lid = slab("lid", inset(O[O[:, 0] < -.36], -.018) if False else [(-.40, W/2+.01)]+[tuple(p) for p in inset(O, -.018)[1:-1] if p[0] < -.42]+[(-.40, -W/2-.01)], 0, .020, "lacquer", .005)
        an = math.radians(33); Mh = Matrix.Translation((0, W/2+.01, z1+.004)) @ Matrix.Rotation(-an, 4, "X") @ Matrix.Translation((0, -W/2-.01, 0)); lid.matrix_world = Mh
        fl = slab("lidfront", [(-.40, W/2+.01), (-.40, -W/2-.01), (-.78, -W/2-.01), (-.78, W/2+.01)], .022, .040, "lacquer", .005); fl.matrix_world = Mh
        # Stick from the treble rim to the lid.
        yb = -W/2+.06; dy = (W/2+.01)-yb; tube("stick", [(-.95, -W/2+.12, z1-.01), (-.97, -W/2+.30, z1+math.tan(an)*(W/2-(-W/2+.30))*.985)], .009, "lacquer", 12)
        for lx, ly in ((-.20, W/2-.13), (-.20, -W/2+.13), (-Lg+.42, W/2-.42)):
            P = [(.055, .10), (.050, .14), (.052, .30), (.075, .55), (.085, z0+.01)]; sweep("leg", [(lx, ly, z) for r, z in smooth_prof(P, 6)], se(1, 1, 7, 28), "lacquer", scale=[(2*r, 2*r) for r, z in smooth_prof(P, 6)], up=(1, 0, 0), w=.6)
            lathe("caster", rnd([(0, 0), (.03, 0), (.03, .02), (0, .02)], .008), "brass", (lx-.012, ly, .030), 24, rot=(PI/2, 0, 0)); lathe("casterc", rnd([(0, .05), (.034, .05), (.045, .105), (0, .105)], .004), "brass", (lx, ly, 0), 28)
        for s in (-.055, .055): box("lyre", (-.215, s-.014, .13), (-.190, s+.014, z0), "lacquer", .005, 3, w=.4)
        box("lyreb", (-.235, -.125, .075), (-.165, .125, .145), "lacquer", .008, 3, w=.4)
        for s in (-.072, 0, .072): o = sweep("pedal", [(-.18, s, .098), (-.10, s, .100), (-.065, s, .094), (-.045, s, .085)], se(.030, .010, 4, 16), "brass", scale=[(.7, 1), (.8, 1), (1.05, 1), (.9, .8)])
        # The bench.
        box("bench", (.52, -.38, .44), (.86, .38, .505), "cognac", .022, 5); box("benchf", (.53, -.37, .39), (.85, .37, .44), "lacquer", .006, 3)
        for i in range(4):
            for j in range(2): lathe("btn", [(0.009*math.cos(t), .004*math.sin(t)) for t in np.linspace(0, PI/2, 5)][::1], "cognac", (.61+j*.16, -.27+i*.18, .504), 14, w=.2)
        for sx in (.56, .82):
            for sy in (-.33, .33): box("bleg", (sx-.02, sy-.02, 0), (sx+.02, sy+.02, .395), "lacquer", .005, 2, w=.5)
    for o in g.o:   # keys are animated in the browser: keep them out of the merge
        if o.name.startswith(("kw", "kb")): o["key"] = 1
    g.put(x, y, 0, yaw); return g

# ================================================================== OTHERS
def telescope(x, y):
    top = np.array((x, y, 1.28)); d = np.array((-math.cos(.09)*math.cos(.25), math.cos(.09)*math.sin(.25), math.sin(.09)))
    for i in range(3): t = i/3*2*PI+.35; foot = np.array((x+.42*math.cos(t), y+.42*math.sin(t), .0)); a = top+(0, 0, -.05); m_ = a*.45+foot*.55; sweep("tl", [a, m_], se(.034, .022, 6, 16), "walnut"); sweep("tl2", [m_+(a-m_)*.08, foot], se(.022, .015, 6, 16), "walnut"); lathe("tj", rnd([(0, -.02), (.022, -.02), (.022, .02), (0, .02)], .004), "brass", tuple(m_), 20); lathe("tf", rnd([(0, 0), (.013, 0), (.009, .04), (0, .04)], .003), "brass", tuple(foot), 16)
    lathe("th", rnd([(0, -.08), (.035, -.08), (.045, -.03), (.022, 0), (.018, .045), (0, .045)], .005), "brass", tuple(top), 32); c = top+(0, 0, .085); q = Vector(d).to_track_quat("Z", "Y").to_euler()
    lathe("tube", rnd([(0, -.42), (.018, -.42), (.018, -.36), (.024, -.355), (.024, -.24), (.030, -.235), (.030, -.05), (.038, -.045), (.038, .42), (.046, .425), (.046, .52), (.042, .52), (.040, .47), (0, .47)], .003), "brass", tuple(c), 48, rot=q); lathe("tubew", [(.0386, 0), (.0386, .36)], "cognac", tuple(c), 48, rot=q)
def globe(x, y):
    zc = .86; r = .235; o = lathe("globe", [(r*math.sin(t), -r*math.cos(t)) for t in np.linspace(0, PI, 49)], "globe", (0, 0, 0), 96, w=.8); l = o.data.uv_layers["UVMap"].data
    for p in o.data.polygons:
        us = []
        for li in p.loop_indices: c = o.data.vertices[o.data.loops[li].vertex_index].co; us.append([math.atan2(c.y, c.x)/(2*PI) % 1, math.acos(max(-1, min(1, -c.z/r)))/PI])
        m_ = max(u[0] for u in us)
        for li, u in zip(p.loop_indices, us): l[li].uv = (u[0]+1 if m_-u[0] > .5 else u[0], u[1])
    tilt = Matrix.Rotation(math.radians(23.4), 4, "X"); o.matrix_world = Matrix.Translation((x, y, zc)) @ tilt @ Matrix.Rotation(2.35, 4, "Z")
    ax = tilt.to_3x3() @ Vector((0, 0, 1)); R = r+.018
    tube("mer", [(x, y+R*1.0*math.cos(t), zc+R*math.sin(t)) for t in np.linspace(0, 2*PI, 72, endpoint=False)], .006, "brass", 10, closed=True)
    for s in (1, -1): p = ax*(r+.012)*s; lathe("pin", [(0, -.01), (.006, -.01), (.006, .012), (0, .014)], "brass", (x+p.x, y+p.y, zc+p.z), 14)
    lathe("hor", rnd([(r+.026, -.012), (r+.085, -.012), (r+.09, 0), (r+.085, .012), (r+.026, .012), (r+.026, -.012)], .003), "walnut", (x, y, zc), 72, w=.8); lathe("horb", [(r+.030, .0125), (r+.080, .0125)], "paper", (x, y, zc), 72)
    for i in range(4): t = i/4*2*PI+PI/4; a = (x+(r+.062)*math.cos(t), y+(r+.062)*math.sin(t)); lathe("gleg", rnd([(0, 0), (.012, 0), (.014, .02), (.020, .30), (.026, .36), (.016, .40), (.022, .60), (.024, .84), (0, .85)], .006), "walnut", (*a, 0), 24)
    pr = [(x+(r+.055)*math.cos(i/4*2*PI+PI/4), y+(r+.055)*math.sin(i/4*2*PI+PI/4), .22) for i in range(4)]; tube("gs1", [pr[0], pr[2]], .009, "walnut", 10); tube("gs2", [pr[1], pr[3]], .009, "walnut", 10); lathe("gcol", [(.012, .22), (.02, .30), (.010, .42), (.03, zc-r-.03)], "brass", (x, y, 0), 24)
def frame(name, cx, cz, w_, h_, m, depth=.035, mw=.028, wall="y", at=Y0, fm="walnut", mat_=0.0):
    def P(u, d, z): return (cx+u, at+d, z) if wall == "y" else (at-d, cx+u, z)
    def bx(u0, u1, d0, d1, z0, z1, mm, bev=.002, gr=2):
        a, b = P(u0, d0, z0), P(u1, d1, z1); return box(name+"f", tuple(map(min, a, b)), tuple(map(max, a, b)), mm, bev, grain=gr)
    W, H_ = w_/2+mat_, h_/2+mat_; ga = 0 if wall == "y" else 1
    bx(-W-mw, -W, 0, depth, cz-H_-mw, cz+H_+mw, fm); bx(W, W+mw, 0, depth, cz-H_-mw, cz+H_+mw, fm); bx(-W, W, 0, depth, cz-H_-mw, cz-H_, fm, gr=ga); bx(-W, W, 0, depth, cz+H_, cz+H_+mw, fm, gr=ga)
    if mat_: bx(-W, W, .004, .009, cz-H_, cz+H_, "paper", 0)
    d = .011 if mat_ else .016; q = [P(-w_/2, d, cz-h_/2), P(w_/2, d, cz-h_/2), P(w_/2, d, cz+h_/2), P(-w_/2, d, cz+h_/2)]
    # Seen from inside the room: on -Y the viewer's left is +X, on +X it is +Y.
    uv = [(1, 0), (0, 0), (0, 1), (1, 1)]; obj(name, mesh(name, q, [(3, 2, 1, 0)] if wall == "y" else [(3, 2, 1, 0)], uv), m, 1.0, smooth=False)
def console(cx):
    y0, y1 = Y0+.03, Y0+.42; box("cst", (cx-1.0, y0, .76), (cx+1.0, y1, .785), "calacatta", .004, 3, grain=0); 
    for s in (-1, 1): box("csl", (cx+s*.86-.02, y0+.03, 0), (cx+s*.86+.02, y0+.07, .76), "brass", .003); box("csl", (cx+s*.86-.02, y1-.07, 0), (cx+s*.86+.02, y1-.03, .76), "brass", .003); box("csf", (cx+s*.86-.02, y0+.03, 0), (cx+s*.86+.02, y1-.03, .03), "brass", .003)
    box("csh", (cx-.88, y0+.05, .20), (cx+.88, y1-.05, .222), "walnut", .003, grain=0); lamp_table(cx-.74, Y0+.23, .785); lamp_table(cx+.74, Y0+.23, .785)
    zz = .222
    for q, k in ((0, 14), (1, 21), (2, 8), (3, 17)): zz += book(cx-.42, Y0+.23, zz, .33-q*.02, .04-.005*q, .25-q*.015, k, lean=PI/2+.1*(-1)**q, lying=True)
    vase(cx+.45, Y0+.22, .222, .34, "stoneware", 2); 
    # Olive branches in a tall jar.
    vase(cx+.08, Y0+.20, .785, .30, "ceramic", 1); branches(cx+.08, Y0+.20, .785+.29, 9, .55)
    lathe("dish2", rnd([(0, 0), (.05, 0), (.11, .02), (.108, .024), (.045, .005), (0, .005)], .004), "brass", (cx-.30, Y0+.27, .785), 48)
def leafmesh(L, W_, bend, seed):
    n = 7; v, f, uv = [], [], []
    for i in range(n+1):
        t = i/n; w_ = W_*math.sin(PI*min(1, t*.94+.03))**.8*(1-.35*t); z = -bend*t*t*L; 
        for k, s in enumerate((-1, 0, 1)): v.append((t*L, s*w_/2, z+abs(s)*w_*.18)); uv.append((s, t))
    for i in range(n):
        for k in (0, 1): a = i*3+k; f.append((a, a+3, a+4, a+1))
    return v, f, uv
def leaves(name, places, m="leaf"):
    V, F, UV, C = [], [], [], []
    for p, dr, up, L, W_, bend in places:
        v, f, uv = leafmesh(L, W_, bend, 0); d = Vector(dr).normalized(); s = Vector(up).cross(d); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = d.cross(s); b = len(V); c = random.uniform(.72, 1.25)
        for a in v: q = Vector(p)+d*a[0]+s*a[1]+u*a[2]; V.append(tuple(q))
        UV += uv; 
        for q in f: F.append([b+i for i in q]); C += [(c*random.uniform(.97, 1.03), c, c*.92, 1)]*4
    me = mesh(name, V, F, UV); a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.array(C).ravel()); return obj(name, me, m, .45)
def branches(x, y, z, n, h):
    pl = []
    for i in range(n):
        a = i*2.4; tilt = random.uniform(.12, .5); hh = h*random.uniform(.7, 1.1); P = [(x+math.cos(a)*tilt*hh*t**1.4, y+abs(math.sin(a))*tilt*hh*t**1.4*.8, z-.06+(hh+.06)*t-.05*t*t) for t in np.linspace(0, 1, 9)]; tube("twig", P, .0018, "bark", 6, w=.1)
        for k in range(16):
            t = .28+.72*k/15; j = t*8; q = int(min(7, j)); p = np.array(P[q])*(1-(j-q))+np.array(P[q+1])*(j-q); b = a+(k % 2)*PI+random.uniform(-.7, .7); pl.append((p, (math.cos(b), math.sin(b), .75), (0, 0, 1), random.uniform(.035, .055), .011, .2))
    leaves("olive", pl)
def plant(x, y):
    """A tall rubber plant in a stoneware pot."""
    lathe("pot", rnd([(0, 0), (.17, 0), (.21, .36), (.215, .38), (.195, .38), (.19, .34)], .012), "stoneware", (x, y, 0), 64, w=.8); lathe("soil", [(.192, .34), (0, .345)], "soil", (x, y, 0), 32); pl = []
    for i, (a, h, t0) in enumerate(((.4, 1.75, .10), (2.6, 1.45, .16), (4.4, 1.95, .07))):
        P = [(x+math.cos(a)*(.05+t0*h*t**1.5), y+math.sin(a)*(.05+t0*h*t**1.5), .34+(h-.34)*t) for t in np.linspace(0, 1, 16)]; tube("trunk", P, .009, "bark", 10, w=.2)
        for k in range(15):
            t = .22+.78*k/14; j = t*15; q = int(min(14, j)); p = np.array(P[q])*(1-(j-q))+np.array(P[q+1])*(j-q); b = k*2.399+a; el = .25+.9*t*t; d = (math.cos(b)*math.cos(el), math.sin(b)*math.cos(el), math.sin(el)); pt = p+np.array(d)*.045; tube("petiole", [p, pt], .003, "leaf", 6, w=.1); pl.append((pt, d, (0, 0, 1), random.uniform(.21, .30)*(1.1-.3*t), .135, random.uniform(.25, .6)))
    leaves("rubberplant", pl)
def dogbed(x, y):
    """Biscuit's, with a biscuit in it."""
    o = lathe("dbr", [(.27+.075*math.cos(t), .085+.085*math.sin(t)) for t in np.linspace(0, 2*PI, 20)], "ink", (x, y, 0), 72, w=.8); bump(o, .008, 9, 3); o = lathe("dbc", smooth_prof([(0, .085), (.12, .083), (.22, .070), (.25, .04), (.25, 0)]), "camel", (x, y, 0), 56, w=.8); bump(o, .006, 12, 1)
    tube("bone", [(x-.05, y+.05, .098), (x+.05, y+.09, .098)], .010, "paper", 12); 
    for q in ((-.055, .038), (-.045, .062), (.045, .078), (.055, .102)): lathe("boneend", [(.014*math.sin(t), -.014*math.cos(t)) for t in np.linspace(0, PI, 10)], "paper", (x+q[0], y+q[1], .098), 16)

def main():
    shell(); T("shell"); ceiling_lights(); curtains(); T("curtains"); bookcase(); T("books"); bar(); T("bar")
    CX, CY = .55, -.95
    rug(CX+.25, CY); coffee(CX, CY); sf = sofa(CX+2.05, CY, PI); c1 = chair(CX-1.55, CY-.95, .42); c2 = chair(CX-1.62, CY+.92, -.38)
    piano(-3.05, -2.55, 0.16); console(1.6); frame("painting", 1.6, 1.86, 1.92, 1.08, "painting", .045, .022, fm="brass"); frame("chart", -3.45, 1.55, .92, .532, "chart", wall="x", at=X1-.022, mat_=.07)
    pendant(CX, CY); lamp_floor(3.35, -2.95); telescope(-4.95, 1.75); globe(4.75, 1.55-3.9+4.35 if False else 3.35-.45); plant(5.35, -3.95); dogbed(4.75, -.2)
    T("furniture"); bpy.context.view_layer.update()
    # ---- Sew and drop the soft things.
    SC.gravity = (0, 0, -9.81)
    for o in sf.o:
        if o.name.startswith(("seat", "back", "arm", "base")): collide(o)
    for o in c1.o+c2.o:
        if o.name.startswith(("tub", )): collide(o)
    E_ = lambda *a: __import__("mathutils").Euler(a).to_matrix()
    sx = CX+2.05
    pil = [pillow("pilA", .50, "rust", (sx+.10, CY+.98, .712), E_(.06, -1.22, .16), 1), pillow("pilB", .44, "ink", (sx-.05, CY+.74, .685), E_(-.10, -1.10, -.16), 2), pillow("pilC", .50, "ink", (sx+.10, CY-1.02, .712), E_(-.05, -1.22, -.14), 3)]
    cl = [throw("throw", .95, 1.75, (sx+.10, CY-.42, 1.02), PI/2+.06, "camel")]
    if os.environ.get("NOCLOTH") is None:
        others = [o for o in ALL if o not in cl and not any(m.type == "COLLISION" for m in o.modifiers)]; hard = [o for o in ALL if any(m.type == "COLLISION" for m in o.modifiers)]
        for o in others+hard+cl: COL.objects.unlink(o)
        for o in pil: COL.objects.link(o)
        SC.gravity = (0, 0, 0); settle(pil, 26); T("cushions blown up")
        for o in pil: rx(o); [setattr(p, "use_smooth", True) for p in o.data.polygons]; bump(o, .004, 9, 2)
        for o in hard+cl: COL.objects.link(o)
        SC.gravity = (0, 0, -9.81); settle(cl, 42)
        for o in others:
            if o not in pil: COL.objects.link(o)
        for o in cl: rx(o); [setattr(p, "use_smooth", True) for p in o.data.polygons]
        o = cl[0]; md = o.modifiers.new("s", "SOLIDIFY"); md.thickness = .006; md.offset = 0; rx(o)
    T("sewn")
def finish():
    """Applies everything, places the lamps, saves."""
    for o in bpy.data.objects:
        for m in list(o.modifiers):
            if m.type == "COLLISION": o.modifiers.remove(m)
    # ---- Apply everything, unused data out.
    def apply_all():
        bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); new = [(o, bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)) for o in ALL if o.modifiers]
        for o, me in new: o.modifiers.clear(); o.data = me
    apply_all()
    for o in ALL:
        for p in o.data.uv_layers:
            if p.name != "UVMap": p.name = "UVMap"
    for l in LIGHTS:
        d = bpy.data.lights.new(l["name"], l["kind"]); d.energy = l["power"]; d.color = l["col"]
        if l["kind"] == "AREA": d.shape = "RECTANGLE"; d.size = l["sy"]; d.size_y = l["size"]
        else: d.shadow_soft_size = l["size"]
        if l["kind"] == "SPOT": d.spot_size = math.radians(l["spot"]); d.spot_blend = l["blend"]
        o = bpy.data.objects.new(l["name"], d); COL.objects.link(o); o.location = l["at"]
        if l["to"]:
            dr = Vector(l["to"])-Vector(l["at"]); q = dr.to_track_quat("-Z", "Y")
            if l["kind"] == "AREA":   # long side along the shelf
                z = -dr.normalized(); ax = Vector(l["ax"]) if l.get("ax") else Vector((0, 1, 0)) if l.get("alongy", abs(l["at"][0]-X1) < .5 and l["at"][1] < 2.4) else Vector((1, 0, 0)); yv = z.cross(ax).normalized(); xv = yv.cross(z); q = Matrix((xv, yv, z)).transposed().to_quaternion()
            o.rotation_mode = "QUATERNION"; o.rotation_quaternion = q
    json.dump(MATS, open(f"{WORK}/mats.json", "w"))
    print("objects", len(ALL), "tris", sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in ALL))
    bpy.ops.wm.save_as_mainfile(filepath=f"{WORK}/lounge.blend", check_existing=False)
if __name__ == "__main__": main(); finish()
