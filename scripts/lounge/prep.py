"""Merges the lounge by material, gives it lightmap UVs, writes what is baked and what is shipped.

  python prep.py <work>     -> baked.blend, lounge_raw.glb, layout.json
"""
import bpy, bmesh, sys, math, json, collections, time
import numpy as np
from mathutils import Vector
WORK = sys.argv[-1]; T0 = time.time()
RES = {"shell": 2048, "things": 2048}
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/lounge.blend"); sc = bpy.context.scene; vl = bpy.context.view_layer
MATS = json.load(open(f"{WORK}/mats.json"))
X0, X1, Y0, Y1 = -6.0, 6.0, -4.5, 4.5
from rooms import NAME
LOUNGE = NAME == "lounge"   # only the lounge has a box to cull against
def cull(o):
    """Drop faces nobody can ever see: the outsides of walls, the tops of soffits."""
    bm = bmesh.new(); bm.from_mesh(o.data); mw = o.matrix_world; R = mw.to_3x3(); kill = []
    for f in bm.faces:
        c = mw @ f.calc_center_median(); n = (R @ f.normal).normalized(); e = 0.0015
        if (c.x > X1-e and n.x > -.5) or (c.x > X1+.031) or (abs(c.y) > 4.5-e and n.y*c.y > -.5 and c.x > X0-.1) or (abs(c.y) > 4.531 and c.x > X0-.1) or (c.z < .0012 and n.z < -.5 and c.x > X0) or (c.x > X0-.1 and c.z > 3.058 and n.z > -.5) or (c.z > 2.80 and n.z > .5 and o.name.startswith("soffit")): kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES"); bm.to_mesh(o.data); bm.free(); return len(kill)
def cull_vault(o):
    """The undersea gallery is a round vault: drop what faces out to sea, and what a flange covers."""
    n0 = o.name.split(".")[0]; hid = n0 in ("web", "bar", "stiff"); out = hid or n0 in ("flange", "outer", "barf", "baro", "stifff", "gusset")
    bm = bmesh.new(); bm.from_mesh(o.data); mw = o.matrix_world; Rm = mw.to_3x3(); kill = []
    for f in bm.faces:
        c = mw @ f.calc_center_median(); n = (Rm @ f.normal).normalized(); u = Vector((0, c.y, c.z-.6)).normalized(); d = n.dot(u)
        if (out and d > .9) or (hid and d < -.9) or (c.z < .0012 and n.z < -.5) or (abs(c.x) > 6.995 and abs(n.x) > .9 and n.x*c.x > 0): kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES"); bm.to_mesh(o.data); bm.free(); return len(kill)
groups = collections.defaultdict(list)
k = 0
for o in [o for o in sc.objects if o.type == "MESH"]:
    if o.get("nobake") and o.name != "window": continue
    if LOUNGE and not o.name.startswith(("floor", "rug", "deck", "book", "pages", "note", "stave")): k += cull(o)
    if NAME == "undersea" and o.name not in ("floor", "rivet"): k += cull_vault(o)
    lm = o["lmw"] > 0 and not o.get("stick"); a = o["atlas"] if lm else "none"; pl = "p" if o.get("planar") else ""; key = "key" if o.get("key") else ""; st = o.get("stick")
    m = o["mat"]; t = o.name if (pl or o.name == "window") else f"{m}"
    at = o.data.attributes.new("lw", "FLOAT", "FACE"); at.data.foreach_set("value", np.full(len(o.data.polygons), max(o["lmw"], .01), np.float32))
    at = o.data.attributes.new("strip", "FLOAT", "FACE"); at.data.foreach_set("value", np.full(len(o.data.polygons), float(o.get("strip", 0)), np.float32))
    for c in list(o.data.color_attributes):
        if not MATS[m].get("vcol"): o.data.color_attributes.remove(c)
    groups[(t, m, a, pl, key)].append(o)
print("culled", k, "groups", len(groups))
JO = []
for (t, m, a, pl, key), os_ in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in os_:
        if o.data.users > 1: o.data = o.data.copy()
        o.select_set(True)
    vl.objects.active = os_[0]
    if len(os_) > 1: bpy.ops.object.join()
    o = vl.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.name = f"{t}__{a}{'__key' if key else ''}"; o.data.name = o.name; o["mat"] = m; o["atlas"] = a; o["planar"] = 1 if pl else 0; JO.append(o)
print(f"{time.time()-T0:.0f}s joined", [(o.name, len(o.data.polygons)) for o in JO])
# ---- Lightmap UVs, a texel being the same size everywhere, times lw.
def areas(me, uv, keep=None):
    me.calc_loop_triangles(); n = len(me.loop_triangles); lt = np.empty(n*3, int); me.loop_triangles.foreach_get("loops", lt); vt = np.empty(n*3, int); me.loop_triangles.foreach_get("vertices", vt); co = np.empty(len(me.vertices)*3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)[vt].reshape(-1, 3, 3); u = uv[lt].reshape(-1, 3, 2)
    a3 = np.linalg.norm(np.cross(co[:, 1]-co[:, 0], co[:, 2]-co[:, 0]), axis=1)/2; a3 = a3 if keep is None else a3*keep[lt[::3]]; d1, d2 = u[:, 1]-u[:, 0], u[:, 2]-u[:, 0]; a2 = np.abs(d1[:, 0]*d2[:, 1]-d1[:, 1]*d2[:, 0])/2; a2 = a2 if keep is None else a2*keep[lt[::3]]; return a3.sum(), a2.sum()
for o in JO:
    if o["atlas"] == "none": continue
    me = o.data; l = me.uv_layers.new(name="LM"); me.uv_layers.active = l; nl = len(me.loops)
    if o["planar"]:
        vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi); co = np.empty(len(me.vertices)*3); me.vertices.foreach_get("co", co); uv = co.reshape(-1, 3)[vi][:, :2].copy()
    else:
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); vl.objects.active = o; st = np.empty(len(me.polygons), np.float32); me.attributes["strip"].data.foreach_get("value", st); st = st > .5; lt = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", lt); own = np.repeat(st, lt); flat = np.empty(nl*2, np.float32); me.uv_layers["UVMap"].data.foreach_get("uv", flat); flat = flat.reshape(-1, 2).astype(float)
        me.polygons.foreach_set("select", ~st); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_mode(type="FACE")
        if not st.any(): bpy.ops.mesh.select_all(action="SELECT")
        if not st.all(): bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=0.4, correct_aspect=False, scale_to_bounds=False); bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale()
        bpy.ops.object.mode_set(mode="OBJECT"); l = me.uv_layers["LM"]
        uv = np.empty(nl*2, np.float32); l.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2).astype(float); a3, a2 = areas(me, uv, np.repeat(~st, lt)); uv *= math.sqrt(a3/max(a2, 1e-12)); uv[own] = flat[own]   # swept shapes unroll into neat strips by themselves
    lw = np.empty(len(me.polygons), np.float32); me.attributes["lw"].data.foreach_get("value", lw); lt = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", lt); uv *= np.repeat(lw, lt)[:, None]
    me.uv_layers["LM"].data.foreach_set("uv", uv.astype(np.float32).ravel())
print(f"{time.time()-T0:.0f}s unwrapped")
info = {}
for at, res in RES.items():
    os_ = [o for o in JO if o["atlas"] == at]; bpy.ops.object.select_all(action="DESELECT")
    for o in os_: o.select_set(True); o.data.uv_layers.active = o.data.uv_layers["LM"]
    vl.objects.active = os_[0]; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, scale=True, margin_method="FRACTION", margin=2.6/res, shape_method="AABB"); bpy.ops.object.mode_set(mode="OBJECT")
    A = B = 0
    for o in os_:
        uv = np.empty(len(o.data.loops)*2, np.float32); o.data.uv_layers["LM"].data.foreach_get("uv", uv); a3, a2 = areas(o.data, uv.reshape(-1, 2).astype(float)); A += a3; B += a2
    print(f"{time.time()-T0:.0f}s packed {at}: fill {B:.2f}, about {100*math.sqrt(A/B)/res:.2f} cm a texel over {A:.0f} m2", flush=True)
def stick(o, to):
    """Rivets: every dome reads the light of the plate just beside it, so thousands cost no lightmap."""
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform as bary
    me = to.data; me.calc_loop_triangles(); vs = [v.co.copy() for v in me.vertices]; tr = [tuple(t.vertices) for t in me.loop_triangles]; lp = [tuple(t.loops) for t in me.loop_triangles]; bv = BVHTree.FromPolygons(vs, tr); L = me.uv_layers["LM"].data; m = o.data; l = m.uv_layers.new(name="LM"); k = 25   # points a rivet (undersea/build.py)
    V = np.empty(len(m.vertices)*3); m.vertices.foreach_get("co", V); V = V.reshape(-1, k, 3); at = np.zeros((len(V), 2), np.float32)
    for i, q in enumerate(V):
        n = q[24]-q[:8].mean(0); n /= np.linalg.norm(n); best = None
        for j in range(0, 8, 2):
            p = q[:8].mean(0)+(q[j]-q[:8].mean(0))*1.7+n*.002; h, hn, f, d = bv.find_nearest(Vector(p))
            if f is not None and (best is None or d < best[0]-.002) and abs(hn.dot(Vector(n))) > .8: a = bary(h, *[vs[x] for x in tr[f]], *[Vector((*L[x].uv, 0)) for x in lp[f]]); best = (d, a.x, a.y)
        if best: at[i] = best[1:]
    vi = np.empty(len(m.loops), int); m.loops.foreach_get("vertex_index", vi); l.data.foreach_set("uv", at[vi//k].ravel()); o["atlas"] = to["atlas"]; o["mat"] = "rivet"; o.name = o.data.name = f"rivet__{to['atlas']}"; print("rivets stuck", len(V), "lost", int((at.sum(1) == 0).sum()))
for o in JO:
    if o["mat"] == "rivet" and o["atlas"] == "none": stick(o, next(q for q in JO if q["mat"] == "iron" and q["atlas"] == "shell")); o["stuck"] = 1
for o in JO: [o.data.attributes.remove(o.data.attributes[n]) for n in ("lw", "strip")] if "lw" in o.data.attributes else None
bpy.ops.wm.save_as_mainfile(filepath=f"{WORK}/baked.blend", check_existing=False)
# ---- What ships: geometry only, one bare material per name.
for m in list(bpy.data.materials):
    m.use_nodes = False; m.diffuse_color = (1, 1, 1, 1)
bpy.ops.object.select_all(action="DESELECT")
for o in JO: o.select_set(True); [setattr(l, "active_render", l.name == "UVMap") for l in o.data.uv_layers]
bpy.ops.export_scene.gltf(filepath=f"{WORK}/lounge_raw.glb", export_format="GLB", use_selection=True, export_apply=False, export_yup=True, export_materials="NONE", export_normals=True, export_texcoords=True, export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_extras=False, export_animations=False)
print("tris", sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in JO))
