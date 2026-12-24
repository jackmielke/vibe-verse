"""Seats the three sofa cushions: soft corners, bottom edge sunk in the seat, leaning on the back.

  python pillows.py <work>   -> moves them in lounge.blend and baked.blend, writes lounge_raw.glb

Blowing them up without gravity (build.py) left them balanced on their corners
in mid air (Jack, Dec 24 2026). Same vertices and lightmap UVs as before, so
only `ONLY=rust,ink,boucle,camel bake.py` has to run again.
"""
import bpy, sys, math
import numpy as np
from mathutils import Vector, Matrix, Euler, noise as mn
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
WORK = sys.argv[-1]; CY = -.95
# name: size, place along the sofa, lean from upright, yaw, roll in its own plane, how far round the curve
PIL = {"pilA": (.50, CY+.90, .34, -.20, .05, 1), "pilB": (.44, CY+.45, .44, .06, -.10, 2), "pilC": (.50, CY-.92, .36, .22, -.06, 3)}
def puff(co, h, seed):
    """A flat sheet's (a, b, side) to a filled cushion: full middle, slack corners."""
    out = []
    for x, y, z in co:
        a, b = x/h, y/h; s = 1 if z >= 0 else -1; e = max(0, (1-abs(a)**2.6)*(1-abs(b)**2.6))
        px = a*h*(1-.125*(1-b*b)*abs(a)**3); py = b*h*(1-.125*(1-a*a)*abs(b)**3); r = max(abs(a), abs(b))
        k = max(0, (abs(a)*abs(b)-.55)/.45); px *= 1-.055*k; py *= 1-.055*k      # corners pull in, not out
        t = h*.43*e**.66*(1+.05*mn.noise(Vector((a*1.6+seed, b*1.6, s*2))))
        t += .0045*(r**3)*(1-r**12)*math.sin(24*(a if abs(b) > abs(a) else b)+seed*2+3*mn.noise(Vector((a*3, b*3, seed))))   # puckers along the seam
        out.append(Vector((px, py, s*t)))
    return out
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/lounge.blend"); vl = bpy.context.view_layer; vl.update()
def tree(names):
    v, f = [], []
    for n in names:
        o = bpy.data.objects[n]; k = len(v); v += [o.matrix_world @ p.co for p in o.data.vertices]; f += [tuple(i+k for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(v, f)
sofa = ["seat-1", "seat1", "back", "arm-1", "arm1", "base"]; moves = []
def inside(T, p):
    q, n, _, d = T.find_nearest(p); s = (p-q).dot(n); return s, q, n
def layout(o):
    """The cushion's sheet coordinates, read back from its cloth UVs."""
    uv = o.data.uv_layers["UVMap"].data; at = [None]*len(o.data.vertices)
    for p in o.data.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): at[vi] = (uv[li].uv[0], uv[li].uv[1])
    return at
for name, (size, y, lean, yaw, roll, seed) in PIL.items():
    o = bpy.data.objects[name]; old = [o.matrix_world @ v.co for v in o.data.vertices]; h = size/2; n = len(old); sd = {"pilA": 1, "pilB": 2, "pilC": 3}[name]
    at = layout(o); side = [-1 if i < 35*35 else 1 for i in range(n)]; sheet = [(u-sd, w, s*1e-6) for (u, w), s in zip(at, side)]
    P = puff(sheet, h, seed)
    # Stand it up facing the sea, lean it back, turn it a little.
    R = Euler((0, 0, yaw)).to_matrix() @ Euler((0, lean, 0)).to_matrix() @ Matrix(((0, 0, -1), (0, 1, 0), (1, 0, 0))) @ Euler((0, 0, roll)).to_matrix()
    P = [R @ p for p in P]; T = tree(sofa); g = .018 if name == "pilC" else 0   # that one sits on the throw
    deep = lambda c: max([0]+[g-s for s in (inside(T, p+c)[0] for p in P[::3]) if -.12 < s < g])
    c = Vector((2.45, y, 1.0))
    while deep(c) < .012 and c.z > .4: c.z -= .006          # down until it has sunk 12 mm
    c.z += .004
    while deep(c) < .020 and c.x < 3.1: c.x += .006         # back until it is leaning on something
    new = []
    for p in P:
        q = p+c
        for _ in range(3):
            s, a, nn = inside(T, q)
            if -.12 < s < g+.0015: q = a+nn*(g+.002)
            else: break
        new.append(q)
    print(name, "at", [round(x, 3) for x in c], "lowest", round(min(p.z for p in new), 3), "touching", sum(1 for p in new if inside(T, p)[0] < g+.004))
    inv = o.matrix_world.inverted()
    for v, p in zip(o.data.vertices, new): v.co = inv @ p
    o.data.update(); vl.update(); moves += list(zip(old, new))
bpy.ops.wm.save_as_mainfile(filepath=f"{WORK}/lounge_p.blend", check_existing=False)
kd = KDTree(len(moves)); [kd.insert(a, i) for i, (a, _) in enumerate(moves)]; kd.balance()
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/baked.blend"); hit = 0
for n in ("rust__things", "ink__things"):
    o = bpy.data.objects[n]
    for v in o.data.vertices:
        _, i, d = kd.find(v.co)
        if d < 1e-4: v.co = moves[i][1]; hit += 1
    o.data.update()
print("moved", hit, "of", len(moves)); assert hit >= len(moves)
if "--try" not in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=f"{WORK}/baked.blend", check_existing=False)
    for m in list(bpy.data.materials): m.use_nodes = False; m.diffuse_color = (1, 1, 1, 1)
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        if o.type == "MESH": o.select_set(True); [setattr(l, "active_render", l.name == "UVMap") for l in o.data.uv_layers]
    bpy.ops.export_scene.gltf(filepath=f"{WORK}/lounge_raw.glb", export_format="GLB", use_selection=True, export_apply=False, export_yup=True, export_materials="NONE", export_normals=True, export_texcoords=True, export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_extras=False, export_animations=False)
