"""Modelling helpers shared by scripts/bridge/build.py, lifted from scripts/lounge/build.py
(boxes, lathes, sweeps, materials). The builder fills MATS and TEX before using them.
"""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, noise as mn
PI = math.pi
MATS = {}
B = {}
ALL = []
TEX = ""
COL = None
rs = np.random.default_rng(4)
def M(c=(1, 1, 1), r=0.5, m=0.0, tex=None, nrm=None, rmap=None, tile=(1, 1), ns=1.0, **k):
    return dict(color=c, rough=r, metal=m, tex=tex, nrm=nrm, rmap=rmap, tile=tile, ns=ns, **k)
def hx(h, k=1.0):
    v = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(k*(x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4) for x in v)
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
        if d.get("glow") == 5: L(c, bs.inputs["Emission Color"])   # a screen shows its own picture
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

LIGHTS = []   # (kind, name, data) placed at the end
def light(kind, at, power, size=0.03, col=(1.0, 0.62, 0.32), to=None, spot=55, blend=0.6, sy=None, name="lamp"): LIGHTS.append(dict(kind=kind, at=at, power=power, size=size, col=col, to=to, spot=spot, blend=blend, sy=sy, name=name))
