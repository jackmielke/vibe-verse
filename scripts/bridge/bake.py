"""Bakes the light: path traced irradiance into the lightmaps, and the room as seen from three probes (a copy of scripts/lounge/bake.py with the bridge's probes).

  python bake.py <work> map   <golden|blue|lamps> <shell|things> <samples>
  python bake.py <work> probe <golden|blue|lamps> <samples>

ONLY=books,pages in the environment bakes just those pieces again, into the map that is there.
"""
import bpy, sys, os, math, time
import numpy as np
a = sys.argv[next(i for i, x in enumerate(sys.argv) if x.endswith("bake.py"))+1:]
WORK, KIND, LOOK = a[0], a[1], a[2]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import setup
PROBES = {"mid": (0.3, 0.0, 1.45), "front": (-2.6, 0.0, 1.40), "back": (2.9, 0.0, 1.50)}   # Blender axes; src/bridge/layout.ts has them as x, y, z there
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/baked.blend"); sc = bpy.context.scene; setup(sc, WORK, LOOK); T0 = time.time()
if KIND == "map":
    AT, N = a[3], int(a[4]); RES = 2048
    sc.cycles.samples = N; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
    im = bpy.data.images.new("lm", RES, RES, alpha=True, float_buffer=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = "Non-Color"
    os_ = [o for o in sc.objects if o.type == "MESH" and o.get("atlas") == AT and "LM" in o.data.uv_layers]; ONLY = [n for n in os.environ.get("ONLY", "").split(",") if n]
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
else:
    N = int(a[3]); sc.cycles.samples = N; sc.cycles.use_denoising = True; sc.render.use_persistent_data = True
    cam = bpy.data.cameras.new("c"); cam.type = "PANO"; cam.panorama_type = "EQUIRECTANGULAR"; cam.clip_start = 0.02; ob = bpy.data.objects.new("c", cam); sc.collection.objects.link(ob); sc.camera = ob
    ob.rotation_euler = (math.pi/2, 0, -math.pi/2)   # the middle of the picture looks +X
    sc.render.resolution_x = 1024; sc.render.resolution_y = 512; sc.view_settings.view_transform = "Raw"; sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_depth = "16"
    for n, at in PROBES.items(): ob.location = at; sc.render.filepath = f"{WORK}/bake/probe_{n}_{LOOK}.exr"; bpy.ops.render.render(write_still=True)
print(f"done {a[1:]} {time.time()-T0:.0f}s", flush=True)
