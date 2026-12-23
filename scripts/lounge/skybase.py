"""Clear skies from Cycles' physical atmosphere, as equirect EXRs (scene linear).

  python skybase.py <work dir>

golden: the sun 6 degrees up. blue: the sun 4 degrees under the horizon.
"""
import bpy, sys, math, os
work = sys.argv[-1]
import numpy as np

def render(name, elev, w=2048):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Raw"
    world = bpy.data.worlds.new("w"); sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky = nt.nodes.new("ShaderNodeTexSky")
    print([i for i in sky.bl_rna.properties["sky_type"].enum_items.keys()])
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(elev)
    sky.sun_rotation = math.radians(0)
    for k, v in (("altitude", 40), ("aerosol_density", 2.2), ("air_density", 1.0), ("ozone_density", 1.6)):
        if hasattr(sky, k): setattr(sky, k, v)
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(sky.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], out.inputs[0])
    cam = bpy.data.cameras.new("c"); cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    ob = bpy.data.objects.new("c", cam); sc.collection.objects.link(ob)
    ob.rotation_euler = (math.pi / 2, 0, 0)  # centre of the picture looks +Y, sun at +Y
    sc.camera = ob
    sc.render.resolution_x = w; sc.render.resolution_y = w // 2
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    sc.render.filepath = os.path.join(work, f"skybase_{name}.exr")
    bpy.ops.render.render(write_still=True)

render("golden", 6.0)
render("blue", -4.0)
