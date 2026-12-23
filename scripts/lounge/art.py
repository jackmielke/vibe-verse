"""The printed and painted things: the globe, the voyage chart, book spines, two paintings.

  python art.py <out dir> <land-50m.json (npm world-atlas, public domain Natural Earth)> <font dir>
"""
import sys, json, math
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT, LAND, FD = sys.argv[1:4]
rng = np.random.default_rng(5)
F = lambda n, s: ImageFont.truetype(f"{FD}/{n}.ttf", s)
COR, CORI, CORB, PLAY = "cormorant-garamond-500-normal", "cormorant-garamond-500-italic", "cormorant-garamond-700-normal", "playfair-display-700-normal"
def fb(w, h, f, o=6, g=0.55):
    s = np.zeros((h, w), np.float32); a = 1; t = 0
    for k in range(o):
        n = rng.random((max(2, int(f*2**k*h/w)+2), int(f*2**k)+2)).astype(np.float32)
        s += a*cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC); t += a; a *= g
    return s/t
def hx(h): return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], np.float32)
def write(n, a): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f"{OUT}/{n}.png", compress_level=1); print(n, a.shape)

topo = json.load(open(LAND)); S = topo["transform"]["scale"]; T = topo["transform"]["translate"]
arcs = []
for a in topo["arcs"]:
    x = y = 0; p = []
    for dx, dy in a: x += dx; y += dy; p.append((x*S[0]+T[0], y*S[1]+T[1]))
    arcs.append(p)
def ring(r):
    o = []
    for i in r: q = arcs[i] if i >= 0 else arcs[~i][::-1]; o += q if not o else q[1:]
    return o
polys = []
for g in topo["objects"]["land"]["geometries"]:
    ms = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
    for m in ms: polys.append([ring(r) for r in m])

def worldmap(W, H, sea, land, ink):
    k = 2; im = Image.new("L", (W*k, H*k), 0); d = ImageDraw.Draw(im)
    f = lambda p: ((p[0]+180)/360*W*k, (90-p[1])/180*H*k)
    for P in polys:
        for i, r in enumerate(P):   # unwrap across the date line, then draw it on both edges
            o = [r[0]]
            for p in r[1:]:
                x = p[0]
                while x-o[-1][0] > 180: x -= 360
                while x-o[-1][0] < -180: x += 360
                o.append((x, p[1]))
            if abs(o[-1][0]-o[0][0]) > 180: o += [(o[-1][0], -90), (o[0][0], -90)]
            for k in (-360, 0, 360): d.polygon([f((x+k, y)) for x, y in o], fill=0 if i else 255)
    m = np.asarray(im.resize((W, H), Image.LANCZOS), np.float32)/255
    age = fb(W, H, 6); fine = fb(W, H, 60, 4)
    dist = cv2.distanceTransform((m < 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    a = hx(sea)*(1+0.30*(age-0.5)+0.10*(fine-0.5))[..., None]
    for r, s in ((3, .30), (8, .20), (14, .13), (21, .08)):   # engraved coast lines
        a *= (1-s*np.exp(-((dist-r*W/4096)/(0.9*W/4096+0.35))**2))[..., None]
    L = hx(land)*(1+0.42*(age-0.5)+0.16*(fine-0.5))[..., None]
    a = a*(1-m[..., None])+L*m[..., None]
    e = np.abs(cv2.Laplacian(cv2.GaussianBlur(m, (0, 0), 0.9), cv2.CV_32F)); e = np.clip(e*3.5, 0, 1)
    a = a*(1-e[..., None]*0.8)+hx(ink)*e[..., None]*0.8
    return a, m
def text(img, xy, s, font, fill, rot=0, anchor="mm", sp=0):
    if sp: s = (" "*sp).join(s)
    w, h = [int(v*1.3)+20 for v in font.getbbox(s)[2:]]; t = Image.new("L", (w, h), 0)
    ImageDraw.Draw(t).text((w/2, h/2), s, font=font, fill=255, anchor=anchor)
    if rot: t = t.rotate(rot, expand=True, resample=Image.BICUBIC)
    img.paste(Image.new("RGB", t.size, fill), (int(xy[0]-t.size[0]/2), int(xy[1]-t.size[1]/2)), t)

# ---- the globe
W, H = 2048, 1024
a, m = worldmap(W, H, "3f5a5c", "c8a873", "2a1c10")
im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im, "RGBA")
for lon in range(-180, 180, 15): x = (lon+180)/360*W; d.line([(x, 0), (x, H)], fill=(30, 20, 10, 70), width=1)
for lat in range(-75, 90, 15): y = (90-lat)/180*H; d.line([(0, y), (W, y)], fill=(30, 20, 10, 150 if lat == 0 else 70), width=2 if lat == 0 else 1)
for (lon, lat), s, z in (((-140, 5), "PACIFIC OCEAN", 34), ((-35, 25), "ATLANTIC", 28), ((78, -22), "INDIAN OCEAN", 28), ((-100, 42), "NORTH AMERICA", 22), ((-59, -12), "SOUTH AMERICA", 18), ((18, 8), "AFRICA", 26), ((90, 50), "ASIA", 34), ((134, -25), "AUSTRALIA", 18)):
    text(im, ((lon+180)/360*W, (90-lat)/180*H), s, F(CORB, z), (235, 222, 190) if "OCEAN" in s or s == "ATLANTIC" else (50, 32, 16), sp=1)
write("globe_c", np.asarray(im))

# ---- the voyage chart (framed on the wall)
W, H = 2048, 1184
a, m = worldmap(2048, 1024, "d9c9a4", "b79a68", "3a2816"); a = a[70:950]
P = np.ones((H, W, 3), np.float32)*hx("dccba6")*(1+0.22*(fb(W, H, 5)-0.5)+0.08*(fb(W, H, 80, 3)-0.5))[..., None]
P[190:1070, 0:2048] = a
im = Image.fromarray(np.clip(P, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im, "RGBA")
ink = (52, 34, 18)
for i in range(16):
    t = i/16*2*math.pi; d.line([(980, 720), (980+3000*math.cos(t), 720+3000*math.sin(t))], fill=(60, 40, 20, 46), width=1)
pr = lambda lon, lat: ((lon+180)/360*2048, (90-lat)/180*1024-70+190)
stops = [(-122.4, 37.7), (-155, 20), (-175, -18), (-186, -38)], [(174, -38), (151, -34), (115, -10), (103, 1), (73, 4), (40, -6), (18.4, -34), (-10, -5), (-22, 16), (-9, 38), (8, 59), (-22, 64), (-46, 58), (-71, 42), (-77, 24), (-79.5, 9), (-90, 0), (-112, 22), (-122.4, 37.7)]
for leg in stops:
    pts = [pr(*s) for s in leg]
    c = []
    for i in range(len(pts)-1):
        p0 = pts[max(0, i-1)]; p1 = pts[i]; p2 = pts[i+1]; p3 = pts[min(len(pts)-1, i+2)]
        for t in np.linspace(0, 1, 30, endpoint=False):
            c.append(tuple(0.5*(2*p1[k]+(p2[k]-p0[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t*t+(3*p1[k]-p0[k]-3*p2[k]+p3[k])*t**3) for k in (0, 1)))
    for i in range(0, len(c)-3, 6): d.line(c[i:i+4], fill=(150, 34, 24, 235), width=4)
    for p in pts: d.ellipse([p[0]-6, p[1]-6, p[0]+6, p[1]+6], fill=(150, 34, 24, 255), outline=ink+(255,))
text(im, (1024, 92), "The Voyages of THE WORLD", F(CORI, 92), ink); text(im, (1024, 160), "DRAWN BY HER RESIDENTS, CORRECTED BY THE CAPTAIN", F(COR, 28), ink, sp=1)
text(im, (1024, 1122), "ALL COURSES SUBJECT TO A VOTE", F(COR, 30), ink, sp=1)
for o, w in ((22, 6), (36, 2)): d.rectangle([o, o, W-o, H-o], outline=ink+(255,), width=w)
write("chart_c", np.asarray(im.filter(ImageFilter.GaussianBlur(0.5))))

# ---- books: 32 cloth and leather spines in a strip, 64 x 512 each... laid 16 x 2
W, H = 2048, 1024; im = np.zeros((H, W, 3), np.float32)
cols = "6b2b22 23364a 2d4236 7a5a30 1d1d20 8c7a5c 4a2130 38506a b7a27c 5b4632 27303c 9a4a2c 3d3a32 6d7a6a c9bb9c 402a1e".split()
titles = ["Moby Dick", "The Odyssey", "Trade Winds", "Celestial Navigation", "Knots", "Islands", "Leaves of Grass", "The Tempest", "On Clouds", "Atlas", "Lighthouses", "Persuasion", "Whales", "Tide Tables", "Middlemarch", "Walden", "Emma", "Salt", "North", "The Voyage Out", "Birds of the Pacific", "Gardens at Sea", "Weather", "Meridian", "The Sea", "Ice", "Harbours", "Typee", "Long Swell", "A Room Aboard", "Small Craft", "Ships' Cats"]
for k in range(32):
    x0 = (k % 16)*128; y0 = (k//16)*512; c = hx(cols[(k*7+k//16*3) % 16])
    g = 1+0.18*(fb(128, 512, 3)-0.5)+0.16*(rng.random((512, 128))-0.5)
    im[y0:y0+512, x0:x0+128] = c*g[..., None]
im = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im, "RGBA")
for k in range(32):
    x0 = (k % 16)*128; y0 = (k//16)*512; lt = sum(hx(cols[(k*7+k//16*3) % 16])) > 420
    gold = (60, 40, 22) if lt else (214, 176, 98); s = k % 4
    for yy in ([26, 34, 478, 486] if s < 2 else [60, 452]): d.line([(x0+6, y0+yy), (x0+122, y0+yy)], fill=gold+(230,), width=3 if s else 2)
    if s == 1: d.rectangle([x0+12, y0+90, x0+116, y0+420], outline=gold+(180,), width=2)
    z = 58 if len(titles[k]) < 14 else 40
    text(im, (x0+64, y0+256), titles[k], F([PLAY, CORB, CORI, CORB][s], z), gold, rot=-90)
write("books_c", np.asarray(im))

# ---- the big painting over the sofa side: weather over water, in oils
W, H = 2048, 1152; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u = xx/W; v = yy/H
wob = fb(W, H, 3, 7)-0.5; wob2 = fb(W, H, 5, 7)-0.5; hz = 0.60+0.03*wob
sky = hx("8a5a3a")*(1-v[..., None])*0.5+hx("d9a566")*np.exp(-((v+wob*0.16-0.54)/0.13)**2)[..., None]+hx("51606a")*np.clip(0.75-v+wob*1.2, 0, 1)[..., None]*0.9
sky += hx("f6ddac")*np.exp(-(((u-0.63+wob2*.12)/0.22)**2+((v-0.53+wob*0.08)/0.10)**2))[..., None]*0.75
sea = hx("223138")*(1+0.9*wob2)[..., None]+hx("c98d50")*(np.exp(-((u-0.63+wob*0.35)/(0.05+0.35*(v-0.6).clip(0)))**2)*np.clip(1.15-(v-0.6)*2.2, 0, 1)*(0.35+1.3*(fb(W, H, 40, 3)-0.25)))[..., None]*0.8
k = np.clip((v-hz)*160, 0, 1)[..., None]; a = sky*(1-k)+sea*k
# brushwork: drag the paint along a slowly turning field, then raise it
ang = wob*3+np.where(v > 0.6, 0, 0.5); st = rng.random((H, W)).astype(np.float32); st = cv2.GaussianBlur(st, (0, 0), 2.0)
acc = np.zeros_like(st); acol = np.zeros_like(a); c, s = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
for t in range(-8, 9, 1):
    mx, my = xx+c*t, yy+s*t; acc += cv2.remap(st, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); acol += cv2.remap(a, mx+wob*30, my+wob2*18, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
acc = (acc-acc.mean())/acc.std(); a = acol/17*(1+0.045*acc)[..., None]
write("painting_c", a)
ht = acc*0.9; dx = (np.roll(ht, -1, 1)-np.roll(ht, 1, 1))*.5; dy = (np.roll(ht, -1, 0)-np.roll(ht, 1, 0))*.5
n = np.dstack([-dx, dy, np.ones_like(ht)]); n /= np.linalg.norm(n, axis=2, keepdims=True); write("painting_n", cv2.resize((n*0.5+0.5)*255, (1024, 576), interpolation=cv2.INTER_AREA))

# ---- the rug: ivory wool, a compass rose woven tone on tone, an ink border
W, H = 2048, 1448; im = Image.new("RGB", (W, H), (205, 194, 172)); d = ImageDraw.Draw(im)
ink = (44, 56, 74); sand = (176, 158, 126)
d.rectangle([46, 46, W-46, H-46], outline=ink, width=26); d.rectangle([92, 92, W-92, H-92], outline=sand, width=8); d.rectangle([128, 128, W-128, H-128], outline=ink, width=5)
cx, cy = W/2, H/2
for r, w in ((520, 10), (486, 4), (300, 5)): d.ellipse([cx-r, cy-r, cx+r, cy+r], outline=sand, width=w)
for n, r, w, c1, c2 in ((16, 300, 26, sand, (190, 174, 146)), (8, 400, 52, sand, (188, 172, 142)), (4, 500, 76, ink, (112, 116, 122))):
    for i in range(n):
        t = i/n*2*math.pi; p = (cx+r*math.cos(t), cy+r*math.sin(t))
        for sgn, cc in ((1, c1), (-1, c2)):
            q = t+sgn*math.pi/max(n, 8); d.polygon([(cx, cy), p, (cx+w*1.5*math.cos(q), cy+w*1.5*math.sin(q))], fill=cc)
for i in range(72):
    t = i/72*2*math.pi; d.line([(cx+500*math.cos(t), cy+500*math.sin(t)), (cx+(540 if i % 6 else 556)*math.cos(t), cy+(540 if i % 6 else 556)*math.sin(t))], fill=sand, width=5)
a = np.asarray(im.filter(ImageFilter.GaussianBlur(1.6)), np.float32)
jx = (fb(W, H, 240, 2)-0.5)*9; a = cv2.remap(a, (np.mgrid[0:H, 0:W][1]+jx).astype(np.float32), (np.mgrid[0:H, 0:W][0]+jx).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
abr = np.repeat(rng.random((H//8, 1)), 8, 0)-0.5   # abrash: each dye lot a little different
a *= (1+0.05*abr+0.14*(fb(W, H, 4)-0.5)+0.12*(fb(W, H, 200, 2)-0.5))[..., None]
write("rug_c", a)
