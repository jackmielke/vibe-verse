"""Asks Blender what its AgX film does to 32 x 32 x 32 colours, for the browser to look up.

  python film.py <out dir>     -> film.png (blue across the tiles)
"""
import bpy, sys, numpy as np
from PIL import Image
OUT = sys.argv[-1]; N = 32; LO, HI = -10.0, 6.5
v = 2.0**(LO+(HI-LO)*np.arange(N)/(N-1)); v[0] = 0; b, g, r = np.meshgrid(v, v, v, indexing="ij")   # [blue][green][red]
a = np.dstack([np.concatenate(list(c), 1) for c in (r, g, b)])   # N rows of green, N tiles of red
im = bpy.data.images.new("f", N*N, N, float_buffer=True, alpha=False); im.colorspace_settings.name = "Linear Rec.709"
im.pixels.foreach_set(np.dstack([a, np.ones((N, N*N))]).astype(np.float32).ravel())
sc = bpy.context.scene; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 0; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "8"; sc.render.image_settings.color_mode = "RGB"; sc.render.dither_intensity = 0
im.save_render(f"{OUT}/film.png", scene=sc); p = np.asarray(Image.open(f"{OUT}/film.png").convert("RGB")); print(p.shape, p[-1, 0], p[0, -1], [int(p[-1-i, i*N+i, 0]) for i in range(0, N, 4)])
