"""Path traced stills of the lounge, the reference the browser is held to.

  python view.py <work> <out dir> <golden|blue|lamps|mix> <samples> <width> name[,name]
"""
import bpy, sys, math, os
from mathutils import Vector
WORK, OUT, LOOK, N, W, NAMES = sys.argv[-6:]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import setup
from rooms import NAME
VIEWS = {   # eye, target, vertical field of view
    "sofa": ((4.9, -2.6, 1.58), (-2.6, .2, 1.05), 50), "door": ((5.4, 2.1, 1.62), (-3, -1.6, 1.1), 54), "bar": ((-2.9, -.6, 1.55), (.6, 3.6, 1.25), 50), "books": ((-2.4, 1.3, 1.55), (4.6, -1.0, 1.2), 50),
    "piano": ((-.6, -.5, 1.5), (-4.2, -2.9, .95), 48), "table": ((1.55, .35, 1.05), (.35, -1.05, .42), 40), "chair": ((.9, .9, 1.25), (-1.3, -1.7, .55), 40), "wall": ((-1.2, 1.2, 1.55), (1.9, -4.5, 1.2), 50), "stool": ((-1.9, .9, 1.2), (.1, 2.9, .95), 42), "globe": ((3.0, 1.6, 1.5), (5.0, 3.1, .95), 42), "top": ((0, 0, 14), (0, 0, 0), 48)}
if NAME == "undersea": VIEWS = {
    "gallery": ((-6.1, -1.55, 1.55), (3.0, .75, 1.55), 56), "bar": ((1.0, .6, 1.5), (6.6, -1.5, 1.25), 48), "chairs": ((.4, -.7, 1.35), (-2.0, 2.2, .75), 46), "back": ((4.2, .7, 1.6), (-7, -.4, 1.5), 52), "scope": ((-6.0, .2, 1.4), (-3.6, 3.0, 1.2), 44), "gram": ((-1.0, -.9, 1.35), (.6, -2.6, .95), 42), "seat": ((-1.4, .35, 1.05), (-2.85, 1.8, .55), 40)}
if NAME == "attic": VIEWS = {
    "door": ((3.1, .35, 1.6), (-3.6, 0, 1.25), 62), "window": ((-1.4, .7, 1.45), (-3.6, 0, 1.4), 56), "drawing": ((.35, -1.05, 1.05), (.3, -2.4, .62), 52), "city": ((2.0, 1.5, 1.45), (.2, 0, .15), 48), "desk": ((-1.7, -.7, 1.15), (-3.15, .15, .5), 50), "up": ((0, 0, .5), (0, 0, 3.1), 90), "back": ((-2.3, -.5, 1.6), (3.6, 0, 1.0), 60)}
EXPOSE = {"attic": {"golden": -1.0, "blue": 3.6, "lamps": 2.4, "mix": 2.0},"lounge": {"golden": -2.3, "blue": 3.6, "lamps": 2.6, "mix": 2.4}, "undersea": {"golden": -.2, "blue": 4.4, "lamps": 2.6, "mix": 2.8, "day": .8}}[NAME]
if __name__ == "__main__":
    bpy.ops.wm.open_mainfile(filepath=f"{WORK}/lounge.blend"); sc = bpy.context.scene
    setup(sc, WORK, LOOK); sc.cycles.samples = int(N); sc.cycles.use_denoising = True
    cam = bpy.data.cameras.new("c"); ob = bpy.data.objects.new("c", cam); sc.collection.objects.link(ob); sc.camera = ob; cam.sensor_fit = "VERTICAL"; cam.clip_start = 0.02
    sc.render.resolution_x = int(W); sc.render.resolution_y = int(int(W)*9/16); sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = EXPOSE[LOOK]
    sc.render.image_settings.file_format = "JPEG"; sc.render.image_settings.quality = 92; sc.render.use_persistent_data = True
    for n in (VIEWS if NAMES == "all" else NAMES.split(",")):
        e, t, f = VIEWS[n]; ob.location = e; cam.angle_y = math.radians(f); ob.rotation_euler = (Vector(t)-Vector(e)).to_track_quat("-Z", "Y").to_euler()
        for o in sc.objects:
            if o.name.startswith(("tray.", "soffit", "beam", "cove", "overhang", "pg", "pc", "tray", "lip", "prose")): o.hide_render = n == "top"
        sc.render.filepath = f"{OUT}/{n}_{LOOK}.jpg"; bpy.ops.render.render(write_still=True); print("wrote", n, flush=True)
