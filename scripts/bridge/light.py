"""The three lights of the bridge, kept apart so the browser can mix them.

golden: the Sun, low on the Earth's limb, straight through the window.
blue: the Earth in full daylight below and ahead (its light comes up through
the floor glass too). lamps: every lamp, strip and screen in the room.
Units: the Sun's irradiance is 1 (white). Light adds, so any moment of the
orbit is a sum of these, weighted in src/bridge/layout.ts.
"""
import bpy, math, json
from mathutils import Vector, Matrix
GLOW = {"led": 6.0, "opal": 2.5, "screen": 1.6}
def setup(sc, work, look):
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.max_bounces = 10; sc.cycles.diffuse_bounces = 7; sc.cycles.glossy_bounces = 4; sc.cycles.transmission_bounces = 6; sc.cycles.transparent_max_bounces = 10
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False; sc.cycles.sample_clamp_indirect = 10; sc.cycles.blur_glossy = 0.6
    O = json.load(open(f"{work}/orbit.json")); sun = Vector(O["sun"])
    earth = look in ("blue", "mix", "dawnmix"); lamp = look in ("lamps", "mix", "dawnmix"); sunon = look in ("golden", "mix", "dawnmix")
    w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    if earth:
        t = nt.nodes.new("ShaderNodeTexEnvironment"); t.image = bpy.data.images.load(f"{work}/env_{'dawn' if look == 'dawnmix' else 'day'}.exr"); nt.links.new(t.outputs[0], bg.inputs[0]); w.cycles.sampling_method = "MANUAL"; w.cycles.sample_map_resolution = 1024
    else: bg.inputs[0].default_value = (0, 0, 0, 1)
    bg.inputs[1].default_value = 1
    if sunon:
        d = bpy.data.lights.new("sun", "SUN"); d.energy = 1.0; d.color = (1.0, 0.93, 0.84); d.angle = math.radians(0.53); o = bpy.data.objects.new("sun", d); sc.collection.objects.link(o)
        o.rotation_euler = sun.to_track_quat("Z", "Y").to_euler()
    if earth:   # where the outside comes in: the three panes and the floor glass
        for o in [o for o in sc.objects if o.get("pane")]:
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]; lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb))); hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
            d = bpy.data.lights.new("portal", "AREA"); d.shape = "RECTANGLE"; d.cycles.is_portal = True; p = bpy.data.objects.new("portal", d); sc.collection.objects.link(p); p.location = (lo+hi)/2
            if hi.z-lo.z < 0.05: d.size = hi.x-lo.x; d.size_y = hi.y-lo.y; p.rotation_euler = (math.pi, 0, 0)   # its -Z, the way it lets light in, points up into the room
            else:   # out through the arc: -Z must point back into the room
                c = (lo+hi)/2; zv = Vector((c.x-2.0, c.y, 0)).normalized(); yv = Vector((0, 0, 1)); xv = yv.cross(zv).normalized()
                d.size = math.hypot(hi.x-lo.x, hi.y-lo.y); d.size_y = hi.z-lo.z; p.rotation_mode = "QUATERNION"; p.rotation_quaternion = Matrix((xv, yv, zv)).transposed().to_quaternion()
    for o in sc.objects:
        if o.type == "LIGHT" and o.name.split(".")[0] == "lamp":
            o.hide_render = not lamp; o.data.energy *= 0.06   # watts to the Sun's units, by eye
    for n, k in GLOW.items():
        m = bpy.data.materials.get(n)
        if m:
            b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
            if n != "screen": b.inputs["Emission Color"].default_value = (1, .86, .66, 1) if n == "led" else (1, .62, .28, 1)
            b.inputs["Emission Strength"].default_value = k*0.04*lamp
    for o in sc.objects:
        if o.type == "MESH" and (o.get("pane") or o.name.startswith("window")): o.hide_render = True
