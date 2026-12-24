"""A quick look at the bridge before any baking: low samples, denoised.

  python preview.py <work> <out.jpg> [x y z  tx ty tz  fov] [samples]
"""
import bpy, sys, os, math
from mathutils import Vector
a = sys.argv[next(i for i, x in enumerate(sys.argv) if x.endswith("preview.py"))+1:]
WORK, OUT = a[0], a[1]; cam = [float(v) for v in a[2:9]] if len(a) >= 9 else [3.9, 0.35, 1.62, -4.6, -0.2, 1.35, 70]; N = int(a[9]) if len(a) > 9 else 24
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import setup
bpy.ops.wm.open_mainfile(filepath=f"{WORK}/bridge.blend"); sc = bpy.context.scene
setup(sc, WORK, os.environ.get("LOOK", "mix"))
sc.cycles.samples = N; sc.cycles.use_denoising = True; sc.render.resolution_x = int(os.environ.get("W", 960)); sc.render.resolution_y = int(sc.render.resolution_x*9/16)
for o in sc.objects:
    if o.get("pane"): o.hide_render = True
c = bpy.data.cameras.new("c"); c.lens_unit = "FOV"; c.angle = math.radians(cam[6]); c.clip_start = 0.02; ob = bpy.data.objects.new("c", c); sc.collection.objects.link(ob); sc.camera = ob
ob.location = cam[:3]; ob.rotation_euler = (Vector(cam[3:6])-Vector(cam[:3])).to_track_quat("-Z", "Y").to_euler()
sc.view_settings.view_transform = "AgX"; sc.view_settings.exposure = float(os.environ.get("EV", 0))
sc.render.image_settings.file_format = "JPEG"; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
