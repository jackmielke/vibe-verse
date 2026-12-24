"""The three lights of the lounge, kept apart so the browser can mix them.

golden: the sun 6 degrees up and its sky. blue: the sky after sunset.
lamps: every lamp in the room. Light adds, so any evening is a sum of these.
"""
import bpy, math
from mathutils import Vector
from rooms import R
SUN_AZ, SUN_EL = R["sun"]
SUN = R["sunE"]   # irradiance facing the sun, in the sky pictures' units
GLOW = {"opal": 9.0, "led": 6.0, "flame": 60.0}
def setup(sc, work, look):
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.max_bounces = 10; sc.cycles.diffuse_bounces = 7; sc.cycles.glossy_bounces = 5; sc.cycles.transmission_bounces = 8; sc.cycles.transparent_max_bounces = 12
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False; sc.cycles.sample_clamp_indirect = 12; sc.cycles.blur_glossy = 0.6
    sky = {"golden": 1, "blue": 1, "mix": 1, "day": 1}.get(look, 0); lamp = 1 if look in ("lamps", "mix") else 1.1 if look == "day" else 0
    w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    if sky:
        t = nt.nodes.new("ShaderNodeTexEnvironment"); t.image = bpy.data.images.load(f"{work}/sky_{'golden' if look in ('golden', 'day') else 'blue'}.exr"); nt.links.new(t.outputs[0], bg.inputs[0]); w.cycles.sampling_method = "MANUAL"; w.cycles.sample_map_resolution = 1024
    else: bg.inputs[0].default_value = (0, 0, 0, 1)
    bg.inputs[1].default_value = 1
    if look in ("golden", "day"):
        d = bpy.data.lights.new("sun", "SUN"); m = max(SUN); d.energy = m; d.color = [c/m for c in SUN]; d.angle = math.radians(R["soft"]); o = bpy.data.objects.new("sun", d); sc.collection.objects.link(o)
        v = Vector((math.cos(SUN_EL)*math.cos(SUN_AZ), math.cos(SUN_EL)*math.sin(SUN_AZ), math.sin(SUN_EL))); o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    for w_, h_, at, rot in R["portals"] if sky else []:   # the glass wall is where all the sky comes in
        d = bpy.data.lights.new("portal", "AREA"); d.shape = "RECTANGLE"; d.size = w_; d.size_y = h_; d.cycles.is_portal = True; o = bpy.data.objects.new("portal", d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = rot
    for o in sc.objects:
        if o.type == "LIGHT" and o.name.split(".")[0] in ("lamp", "candle", "opal"):
            o.hide_render = not lamp; o.data.energy *= (lamp or 1)*R["lamp"]*{"lamp": 1.0, "candle": 0.5, "opal": 1.4}[o.name.split(".")[0]]   # watts to the sky pictures' units, by eye
    for n, k in GLOW.items():
        m = bpy.data.materials.get(n)
        if m:
            b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"); b.inputs["Emission Color"].default_value = (1, .62, .32, 1) if n != "flame" else (1, .45, .12, 1); b.inputs["Emission Strength"].default_value = k*0.045*lamp; m.cycles.emission_sampling = "NONE"
    # Glass must not blacken what is behind it (no caustics are traced).
    for o in sc.objects:
        if o.type == "MESH" and o.data.materials and o.data.materials[0] and o.data.materials[0].name in ("glass", "bottleg", "bottleb", "bottlec", "bottlek", "amber", "ice", "opal", "jar"):
            o.visible_shadow = False
            if o.name.startswith("window"): o.hide_render = True
    # Joined with its twin the sheer curtain stops the sun (Cycles counts it once
    # too often); its two unjoined halves let it through as they should.
    j = sc.objects.get("sheer__things")
    if j:
        j.visible_shadow = False
        with bpy.data.libraries.load(f"{work}/lounge.blend") as (f, t): t.objects = ["sheerL", "sheerR"]
        for o in t.objects:
            sc.collection.objects.link(o)
            if "atlas" in o: del o["atlas"]   # a shadow only, never baked into
            o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
