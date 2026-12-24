"""The view out of the bridge: the Earth from 1,600 km, the Sun on its limb, the stars.

  python sky.py <work>        -> <work>/env_day.exr, env_dawn.exr, orbit.json, earth_*.png

Room axes as in build.py (-X out of the window, +Y right, z up). The same numbers
go to the browser through orbit.json -> src/bridge/orbit.ts, and the shader there
draws the same Earth live; this one exists to light the room in the bake.

Earth pictures: NASA Visible Earth (Blue Marble, clouds) and NASA Earth at Night,
public domain, fetched once into <work>/src_earth/ (see README in the folder).
"""
import sys, os, json, math
import numpy as np, cv2, OpenEXR
from PIL import Image
WORK = sys.argv[1]; SRC = f"{WORK}/src_earth"
R, H = 6371.0, 1600.0
def d(az, el):   # az: degrees to the right of straight out, el: degrees up
    a, e = math.radians(az), math.radians(el); return np.array([-math.cos(e)*math.cos(a), math.cos(e)*math.sin(a), math.sin(e)])
SUN = d(-22, 7.5)
ALPHA = math.degrees(math.asin(R/(R+H)))   # the Earth's angular radius from here
# Where the Earth's centre is: below and to the right, placed so the Sun stands 3 degrees off the limb.
best = None
for el in np.arange(-70, -30, 0.25):
    for az in np.arange(0, 60, 0.25):
        E = d(az, el); a = math.degrees(math.acos(np.clip(E@SUN, -1, 1)))
        # the horizon straight out should sit a little above eye level, as in the picture
        hz = None
        for e2 in np.arange(-40, 40, 0.25):
            if math.degrees(math.acos(np.clip(E@d(0, e2), -1, 1))) > ALPHA: hz = e2; break
        if hz is None: continue
        s = (a-ALPHA-3.0)**2*3+(hz-5.0)**2*1.0+(az-24)**2*0.03
        if best is None or s < best[0]: best = (s, az, el, a, hz)
_, EAZ, EEL, SUNA, HZ = best; EC = d(EAZ, EEL)
UP = -EC; EAST = SUN-(SUN@UP)*UP; EAST /= np.linalg.norm(EAST); NORTH = np.cross(UP, EAST)
LAT0, LON0 = math.radians(38.0), math.radians(-97.0)   # over the middle of North America, before dawn
print(f"earth centre az {EAZ:.2f} el {EEL:.2f}, sun {SUNA-ALPHA:.2f} deg off the limb, horizon straight out at {HZ:.2f} deg")
json.dump({"sun": SUN.tolist(), "earth": EC.tolist(), "up": UP.tolist(), "east": EAST.tolist(), "north": NORTH.tolist(), "lat0": LAT0, "lon0": LON0, "R": R, "H": H}, open(f"{WORK}/orbit.json", "w"), indent=1)

def load(n, size=(4096, 2048), gray=False):
    im = Image.open(f"{SRC}/{n}"); im = im.convert("L" if gray else "RGB").resize(size, Image.LANCZOS); a = np.asarray(im).astype(np.float32)/255
    return a
def lin(a): return np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4)
day = lin(load("2_no_clouds_4k.jpg")); clouds = load("fair_clouds_4k.png", gray=True); water = load("water_4k.png", gray=True); lights = lin(load("earth_lights_2048.png", (4096, 2048)))
# The pictures the browser gets: halved, sRGB, one image holding clouds, water and lights as channels.
os.makedirs(f"{WORK}/tex", exist_ok=True)
Image.fromarray((np.clip(load("2_no_clouds_4k.jpg"), 0, 1)*255).astype(np.uint8)).resize((4096, 2048), Image.LANCZOS).save(f"{WORK}/tex/earth_c.png")
mix = np.dstack([clouds, water, np.sqrt(np.clip(lights.mean(2)*3, 0, 1))]); Image.fromarray((mix*255).astype(np.uint8)).save(f"{WORK}/tex/earth_x.png")

def sample(img, lat, lon):
    h, w = img.shape[:2]; u = ((lon+math.pi)/(2*math.pi)*w) % w; v = (0.5-lat/math.pi)*h
    return cv2.remap(img, u.astype(np.float32), np.clip(v, 0, h-1).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)

def render(sun, W=2048, night=True):
    Hh = W//2; u = (np.arange(W)+.5)/W; v = (np.arange(Hh)+.5)/Hh; U, V = np.meshgrid(u, v); phi = U*2*math.pi; th = (0.5-V)*math.pi   # Blender's equirect: u = 0 (and 1) looks out of the window (-X), u = 0.5 at the back wall; row 0 is the top
    D = np.stack([-np.cos(phi)*np.cos(th), np.sin(phi)*np.cos(th), np.sin(th)], -1)
    C = EC*(R+H); b = D@C; c = C@C-R*R; disc = b*b-c; hit = (disc > 0) & (b > 0); t = b-np.sqrt(np.maximum(disc, 0))
    X = D*t[..., None]; N = (X-C)/R
    # Earth-fixed directions for the pictures.
    e0 = np.array([-math.sin(LON0), math.cos(LON0), 0]); n0 = np.array([-math.sin(LAT0)*math.cos(LON0), -math.sin(LAT0)*math.sin(LON0), math.cos(LAT0)]); u0 = np.array([math.cos(LAT0)*math.cos(LON0), math.cos(LAT0)*math.sin(LON0), math.sin(LAT0)])
    a, bb, cc = N@EAST, N@NORTH, N@UP; Ne = a[..., None]*e0+bb[..., None]*n0+cc[..., None]*u0
    lat = np.arcsin(np.clip(Ne[..., 2], -1, 1)); lon = np.arctan2(Ne[..., 1], Ne[..., 0])
    dc, cl, wt, li = sample(day, lat, lon), sample(clouds, lat, lon), sample(water, lat, lon), sample(lights, lat, lon)
    mu0 = N@sun; mu = np.clip(-(N*D).sum(-1), 0, 1)
    lit = np.clip((mu0+0.06)/0.2, 0, 1)**1.5*np.clip(mu0*1.2+0.15, 0, 1)
    alb = dc*(1-cl[..., None]*0.9)+cl[..., None]*0.78
    # Sunlight through a long slant of air goes red near the terminator.
    red = np.clip(1-mu0*4, 0, 1)[..., None]*np.array([0, 0.25, 0.6]); tint = np.exp(-red*2)
    surf = alb*lit[..., None]*tint/math.pi
    # Ocean glint.
    hv = sun-D; hv /= np.linalg.norm(hv, axis=-1, keepdims=True); g = np.clip((N*hv).sum(-1), 0, 1)**600*wt*(1-cl)*lit*4
    surf += g[..., None]*np.array([1, .9, .75])
    if night: surf += li*(1-np.clip(lit*4, 0, 1))[..., None]*np.array([1.0, 0.72, 0.42])*0.006*(1-cl[..., None]*0.7)
    # Air: haze over the disc toward its edge, and the thin bright line above the limb.
    haze = (1-mu)**3*np.clip(mu0*2+0.3, 0, 1)
    surf = surf*(1-haze[..., None]*0.35)+haze[..., None]*np.array([0.18, 0.35, 0.8])*0.06
    out = np.zeros(D.shape, np.float32); out[hit] = surf[hit]
    # Above the limb: angle past the limb, in degrees.
    ang = np.degrees(np.arccos(np.clip(D@EC, -1, 1)))-ALPHA; up_ = (~hit)
    # the limb's own light depends on how lit the air there is: the direction of the limb point vs the sun
    lp = np.clip((D@sun)*0.5+0.5, 0, 1)
    band = np.exp(-np.maximum(ang, 0)/0.45)*np.where(ang > -0.05, 1, 0)
    sky = band[..., None]*(np.array([0.10, 0.28, 0.9])*0.08*(0.25+lp[..., None]**2*2.5)+np.array([1.0, 0.45, 0.12])*0.12*np.clip((D@sun-0.96)/0.04, 0, 1)[..., None]**2)
    out[up_] += sky[up_]
    # Stars, a few thousand, fixed.
    rng = np.random.default_rng(5); n = 6000; P = rng.normal(size=(n, 3)); P /= np.linalg.norm(P, axis=1, keepdims=True); m = 10**(-0.4*rng.uniform(-1, 6.5, n))*0.00025
    su = ((np.arctan2(P[:, 1], -P[:, 0]) % (2*math.pi))/(2*math.pi)*W).astype(int) % W; sv = np.clip(((0.5-np.arcsin(P[:, 2])/math.pi)*Hh).astype(int), 0, Hh-1)
    for x, y, k in zip(su, sv, m):
        if not hit[y, x]: out[y, x] += k
    return out.astype(np.float32)

def exr(n, a):
    OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGB": a.astype(np.float32)}).write(f"{WORK}/{n}.exr"); print(n, a.shape, float(a.mean()))
exr("env_dawn", render(SUN))
DAYSUN = UP*0.94+SUN*0.34; DAYSUN /= np.linalg.norm(DAYSUN)
exr("env_day", render(DAYSUN, night=False))
# A small preview, AgX-ish by eye.
for n in ("env_dawn", "env_day"):
    a = OpenEXR.File(f"{WORK}/{n}.exr").channels()["RGB"].pixels; a = a/(a+0.03); Image.fromarray((np.clip(a, 0, 1)**(1/2.2)*255).astype(np.uint8)).resize((1024, 512)).save(f"{WORK}/{n}.jpg")
