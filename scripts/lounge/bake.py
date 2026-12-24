"""Bakes the light: path traced irradiance into the lightmaps, and the room as seen from three probes.

  python bake.py <work> map   <golden|blue|lamps> <shell|things> <samples>
  python bake.py <work> probe <golden|blue|lamps> <samples>
  python bake.py <work> air   <golden|blue|lamps> <samples>

air is for whoever walks about in there: what light arrives from the six sides
at points all through the room, but for the sun's own rays (the browser casts
those, with shadows).

ONLY=books,pages in the environment bakes just those pieces again, into the map that is there.
"""
import bpy, sys, os, math, time
import numpy as np
a = sys.argv[sys.argv.index("bake.py")+1 if "bake.py" in sys.argv else 1:]
WORK, KIND, LOOK = a[0], a[1], a[2]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import setup
PROBES = {"seat": (0.1, -0.75, 1.30), "bar": (-0.3, 1.75, 1.45), "piano": (-2.6, -1.2, 1.45)}
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/baked.blend"); sc = bpy.context.scene; setup(sc, WORK, LOOK); T0 = time.time()
if KIND == "map":
    AT, N = a[3], int(a[4]); RES = 2048
    sc.cycles.samples = N; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
    im = bpy.data.images.new("lm", RES, RES, alpha=True, float_buffer=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = "Non-Color"
    os_ = [o for o in sc.objects if o.type == "MESH" and o.get("atlas") == AT]; ONLY = [n for n in os.environ.get("ONLY", "").split(",") if n]
    if ONLY: os_ = [o for o in os_ if o.name.split("__")[0] in ONLY]
    bpy.ops.object.select_all(action="DESELECT")
    for o in os_:
        o.select_set(True); o.data.uv_layers.active = o.data.uv_layers["LM"]
        m = o.data.materials[0].copy(); o.data.materials[0] = m; nt = m.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = im
        for n in nt.nodes: n.select = False
        t.select = True; nt.nodes.active = t
    bpy.context.view_layer.objects.active = os_[0]
    b = sc.render.bake; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False; b.margin = 0; b.use_clear = True; b.use_selected_to_active = False
    bpy.ops.object.bake(type="DIFFUSE")
    p = np.empty(RES*RES*4, np.float32); im.pixels.foreach_get(p); p = p.reshape(RES, RES, 4)[::-1]
    if ONLY: q = np.load(f"{WORK}/bake/{AT}_{LOOK}.npy"); q[p[..., 3] > 0.5] = p[p[..., 3] > 0.5]; p = q
    np.save(f"{WORK}/bake/{AT}_{LOOK}.npy", p.astype(np.float32))
elif KIND == "air":
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    NX, NY, NZ = 30, 6, 22; LO, HI = (-5.75, .08, -4.25), (5.75, 2.28, 4.25); D = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]   # the browser's axes, y up
    W_, H_ = NX*6, NZ*NY; bl = lambda p: Vector((p[0], -p[2], p[1])); room = [o for o in sc.objects if o.type == "MESH"]; v, f, uv, pts = [], [], [], []
    for iy in range(NY):
        for iz in range(NZ):
            for ix in range(NX):
                c = bl([LO[k]+(HI[k]-LO[k])*q/(n-1) for k, q, n in ((0, ix, NX), (1, iy, NY), (2, iz, NZ))]); pts.append(c)
                for d, q in enumerate(D):
                    n = bl(q); t = n.orthogonal().normalized(); b = n.cross(t); k = len(v); v += [c+n*.004+(t*x+b*y)*.006 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; f.append((k, k+1, k+2, k+3))
                    x0, y0 = d*NX+ix, iy*NZ+iz; uv += [((x0+x)/W_, 1-(y0+y)/H_) for x, y in ((0, 1), (1, 1), (1, 0), (0, 0))]
    me = bpy.data.meshes.new("air"); me.from_pydata(v, [], f); me.uv_layers.new(name="LM").data.foreach_set("uv", np.array(uv, np.float32).ravel()); m = bpy.data.materials.new("air"); m.use_nodes = True; me.materials.append(m); o = bpy.data.objects.new("air", me); sc.collection.objects.link(o)
    o.visible_diffuse = o.visible_glossy = o.visible_transmission = o.visible_shadow = o.visible_camera = False
    sun = sc.objects.get("sun")
    if sun:
        col = bpy.data.collections.new("sunlit"); [col.objects.link(x) for x in room]; sun.light_linking.receiver_collection = col
    im = bpy.data.images.new("lm", W_, H_, alpha=True, float_buffer=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = "Non-Color"; t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = im; m.node_tree.nodes.active = t
    sc.cycles.samples = int(a[3]); sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    b = sc.render.bake; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False; b.margin = 0; b.use_clear = True; bpy.ops.object.bake(type="DIFFUSE")
    p = np.empty(W_*H_*4, np.float32); im.pixels.foreach_get(p); p = p.reshape(H_, W_, 4)[::-1][..., :3].reshape(NY, NZ, 6, NX, 3).transpose(0, 1, 3, 2, 4).copy()   # y z x side
    # A point inside the furniture sees mostly backs of things: it takes its neighbours' light.
    V_, F_ = [], []
    for q in room:
        if q.name.split("__")[0] in ("sheer", "drape", "glass", "window", "leaf"): continue
        k = len(V_); V_ += [q.matrix_world @ x.co for x in q.data.vertices]; F_ += [tuple(i+k for i in x.vertices) for x in q.data.polygons]
    T_ = BVHTree.FromPolygons(V_, F_); rays = [Vector((math.cos(g*2.4)*math.sqrt(1-z*z), math.sin(g*2.4)*math.sqrt(1-z*z), z)) for g in range(40) for z in (1-(g+.5)/20,)]
    def lost(c): h = [T_.ray_cast(c, r) for r in rays]; return sum(1 for x, r in zip(h, rays) if x[0] is not None and x[1].dot(r) > 0) > 12
    ok = np.array([not lost(c) for c in pts]).reshape(NY, NZ, NX); print("points in the open", ok.mean())
    K = ok.astype(np.float32)
    for _ in range(4):
        pp = np.pad(p*K[..., None, None], ((1, 1),)*3+((0, 0),)*2); kk = np.pad(K, 1); S = 0; C = 0
        for dy, dz, dx in ((0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)):
            sl = tuple(slice(1+j, 1+j+n) for j, n in zip((dy, dz, dx), K.shape)); S = S+pp[sl]; C = C+kk[sl]
        e = (K == 0) & (C > 0); p[e] = (S/np.maximum(C, 1)[..., None, None])[e]; K[e] = 1
    np.save(f"{WORK}/bake/air_{LOOK}.npy", p.transpose(0, 1, 3, 2, 4).reshape(H_, W_, 3))
else:
    N = int(a[3]); sc.cycles.samples = N; sc.cycles.use_denoising = True; sc.render.use_persistent_data = True
    cam = bpy.data.cameras.new("c"); cam.type = "PANO"; cam.panorama_type = "EQUIRECTANGULAR"; cam.clip_start = 0.02; ob = bpy.data.objects.new("c", cam); sc.collection.objects.link(ob); sc.camera = ob
    ob.rotation_euler = (math.pi/2, 0, -math.pi/2)   # the middle of the picture looks +X
    sc.render.resolution_x = 1024; sc.render.resolution_y = 512; sc.view_settings.view_transform = "Raw"; sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_depth = "16"
    for n, at in PROBES.items(): ob.location = at; sc.render.filepath = f"{WORK}/bake/probe_{n}_{LOOK}.exr"; bpy.ops.render.render(write_still=True)
print(f"done {a[1:]} {time.time()-T0:.0f}s", flush=True)
