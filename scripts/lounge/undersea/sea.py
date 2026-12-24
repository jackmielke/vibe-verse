"""The light that reaches the panes from every side, nine metres down, by day and by night.

  python undersea/sea.py <work>          -> sky_golden.exr, sky_blue.exr (golden is day in every room's files)

A picture of the water without anything in it. `src/undersea/sea.ts` draws the
same colours with the waves, the reef and the whale in them.
"""
import sys, math, os
import numpy as np, OpenEXR
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["ROOM"] = "undersea"
from rooms import R
W = 1024; az, el = R["sun"]; S = np.array((math.cos(el)*math.cos(az), math.cos(el)*math.sin(az), math.sin(el)))
u, v = np.meshgrid((np.arange(W)+.5)/W, (np.arange(W//2)+.5)/(W//2)); ph = -(u-.5)*2*math.pi; z = np.cos(v*math.pi); r = np.sin(v*math.pi); D = np.dstack([r*np.cos(ph), r*np.sin(ph), z]); c = D@S
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def look(down, side, up, top, sun, moon=0):
    a = np.array(down)*(1-ss(-.9, .05, z))[..., None]+np.array(side)*ss(-.9, .05, z)[..., None]; b = ss(0, .8, z)[..., None]; a = a*(1-b)+np.array(up)*b
    w = ss(.50, .84, z+.06*np.sin(D[..., 0]*23)*np.sin(D[..., 1]*19))[..., None]; a = a*(1-w)+np.array(top)*w; return a+np.array(sun)*(np.exp((c-1)*9)*.35+np.exp((c-1)*60)*1.0)[..., None]
day = look((.020, .115, .17), (.075, .42, .58), (.22, .95, 1.15), (1.5, 3.1, 3.3), (2.2, 4.2, 4.2)); night = look((.0015, .008, .016), (.004, .022, .045), (.012, .055, .10), (.05, .14, .22), (.10, .22, .30))
for n, a in (("golden", day), ("blue", night)): OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGB": a.astype(np.float32)}).write(f"{sys.argv[1]}/sky_{n}.exr")
