"""The bridge's own surfaces: living moss, and the pictures on the consoles' screens.

  python textures.py <out dir>

The woods, steel and smudges come from scripts/lounge/textures.py (run it with
walnut oak smudge brass plaster leather linen into the same folder first).
Nothing is downloaded. Colour maps are sRGB, normals OpenGL (+Y up).
"""
import sys, os, math
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(21)


def tile_noise(n, cells, seed):
    """Smooth noise that wraps, from a small random grid blown up with a cubic filter."""
    r = np.random.default_rng(seed).random((cells, cells)).astype(np.float32)
    big = np.tile(r, (3, 3)); up = cv2.resize(big, (n*3, n*3), interpolation=cv2.INTER_CUBIC)
    return up[n:2*n, n:2*n]


def fbm(n, base, octv, seed, gain=0.55):
    a = np.zeros((n, n), np.float32); w = 1.0; s = 0
    for i in range(octv):
        c = base*2**i
        if c > n//2: break
        a += w*tile_noise(n, c, seed+i); s += w; w *= gain
    return a/s


def normal(h, k):
    gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*k; gy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))*k
    nz = np.ones_like(h); l = np.sqrt(gx*gx+gy*gy+1); return np.dstack([(-gx/l)*.5+.5, (gy/l)*.5+.5, (nz/l)*.5+.5])


def save(name, a, size=None):
    a = np.clip(a, 0, 1)
    if a.ndim == 2: a = np.dstack([a]*3)
    im = (a*255+np.random.default_rng(3).random(a.shape)*.999).astype(np.uint8)
    if size: im = cv2.resize(im, size if isinstance(size, tuple) else (size, size), interpolation=cv2.INTER_AREA)
    Image.fromarray(im).save(f"{OUT}/{name}.png"); print(name, im.shape, flush=True)


def lin(h):
    v = np.array([int(h[i:i+2], 16)/255 for i in (0, 2, 4)], np.float32); return np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)


def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c*12.92, 1.055*c**(1/2.4)-.055)


# ---------------------------------------------------------------- moss
# Cushion moss in clumps, with reindeer moss and a few darker gaps, the way a
# living wall grows: dense, fibrous, uneven, never one colour.
N = 2048
clump = fbm(N, 6, 3, 1); mid = fbm(N, 24, 3, 2); fine = fbm(N, 96, 3, 3); fib = fbm(N, 400, 2, 4)
# Fibres: noise stretched in random directions per clump.
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
ang = tile_noise(N, 10, 5)*math.tau*2
str_ = np.sin((xx*np.cos(ang)+yy*np.sin(ang))*0.9+fine*30)*.5+.5
h = 0.45*clump+0.3*mid+0.15*fine+0.1*fib*str_
gap = np.clip((0.36-clump)*8, 0, 1)   # dark hollows between cushions
kind = tile_noise(N, 7, 9)
c_dark, c_mid, c_lime, c_sage, c_gold = lin("1d3311"), lin("3f6a1c"), lin("7d9c2a"), lin("8e9f72"), lin("9c8f3a")
t = np.clip((mid-.35)*2.2, 0, 1)[..., None]
col = c_dark*(1-t)+c_mid*t
lime = np.clip((fine-.55)*4, 0, 1)[..., None]*np.clip((kind-.45)*5, 0, 1)[..., None]
col = col*(1-lime*.7)+c_lime*lime*.7
sage = np.clip((kind-.86)*10, 0, 1)[..., None]*np.clip((mid-.5)*5, 0, 1)[..., None]   # small patches of pale reindeer moss
col = col*(1-sage)+c_sage*(.75+.4*fib[..., None])*sage
gold = np.clip((.22-kind)*6, 0, 1)[..., None]*.45
col = col*(1-gold)+c_gold*gold
col *= (0.55+0.6*h[..., None])*(1-gap[..., None]*.75)
# Sprigs: tens of thousands of tiny stars of leaflets, drawn wrapping, so it reads as moss and not as felt.
spr = np.zeros((N+64, N+64, 3), np.float32); sh = np.zeros((N+64, N+64), np.float32); rr = np.random.default_rng(12)
for i in range(70000):
    x, y = rr.integers(0, N), rr.integers(0, N); k = kind[y, x]; base = mid[y, x]
    g = (c_dark*(1-base)+c_mid*base)*(0.7+0.8*rr.random()); 
    if rr.random() < .25: g = c_lime*(0.6+0.6*rr.random())
    n = rr.integers(4, 8); L = rr.uniform(4, 11); a0 = rr.random()*6.28; v = 0.6+0.4*rr.random()
    for j in range(n):
        a = a0+j*6.28/n+rr.normal()*.3; ex, ey = int(x+32+L*math.cos(a)), int(y+32+L*math.sin(a))
        cv2.line(spr, (x+32, y+32), (ex, ey), tuple(float(q) for q in g), 1, cv2.LINE_AA); cv2.line(sh, (x+32, y+32), (ex, ey), v, 1, cv2.LINE_AA)
spr[32:64] += spr[N+32:N+64]; spr[N:N+32] += spr[0:32]; spr[:, 32:64] += spr[:, N+32:N+64]; spr[:, N:N+32] += spr[:, 0:32]
sh[32:64] += sh[N+32:N+64]; sh[N:N+32] += sh[0:32]; sh[:, 32:64] += sh[:, N+32:N+64]; sh[:, N:N+32] += sh[:, 0:32]
spr = spr[32:N+32, 32:N+32]; sh = np.clip(sh[32:N+32, 32:N+32], 0, 1.5)
cov = np.clip(sh, 0, 1)[..., None]*(1-gap[..., None]*.6)
col = col*(1-cov*.75)+spr/np.maximum(sh[..., None], 1e-3)*np.clip(sh, 0, 1)[..., None]*cov*.75*(0.6+0.6*h[..., None])
col *= (0.85+0.3*fib[..., None])
h = h+sh*0.18
save("moss_c", srgb(col), 2048); save("moss_n", normal(h*6+fib*str_*0.5-gap*1.5, 14), 2048)

# ---------------------------------------------------------------- screens
# Eight panels for the consoles: what a quiet bridge shows at dawn. Drawn at
# twice the size and halved, so lines are smooth. Amber and pale cyan on deep
# blue, like the consoles in the concept picture.
S = 1024; W2 = 2*S
AMB = (255, 176, 82); CY = (140, 220, 255); DIM = (60, 120, 170); WH = (225, 240, 250); BG = (7, 18, 34); RED = (255, 96, 70)
try:
    F = lambda s: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", s)
    F(10)
except OSError:
    F = lambda s: ImageFont.load_default()
R = np.random.default_rng(7)


def panel(draw_fn):
    im = Image.new("RGB", (S, S), BG); d = ImageDraw.Draw(im)
    for i in range(0, S, 64): d.line([(i, 0), (i, S)], fill=(12, 28, 48), width=2); d.line([(0, i), (S, i)], fill=(12, 28, 48), width=2)
    draw_fn(d, im)
    d.rounded_rectangle([12, 12, S-12, S-12], 28, outline=(40, 80, 120), width=4)
    return im


def orbit(d, im):
    c = S//2; d.ellipse([c-380, c-380, c+380, c+380], outline=DIM, width=3)
    d.ellipse([c-220, c-220, c+220, c+220], fill=(10, 40, 80), outline=CY, width=5)
    for k in range(-3, 4): d.arc([c-220+abs(k)*30, c-220, c+220-abs(k)*30, c+220], 0, 360, fill=(30, 80, 130), width=2)
    d.ellipse([c-330, c-150, c+330, c+150], outline=AMB, width=5)
    a = 0.6; x, y = c+330*math.cos(a), c+150*math.sin(a); d.ellipse([x-18, y-18, x+18, y+18], fill=AMB)
    d.line([(x, y), (x-40, y+150)], fill=AMB, width=3); d.text((x-240, y+160), "LIFE STAR", font=F(40), fill=AMB); d.text((x-240, y+206), "ALT 1,600 km", font=F(32), fill=CY)
    d.text((40, 40), "ORBIT  /  DAWN PASS", font=F(44), fill=WH); d.text((40, S-90), "PERIOD 118m 02s   INC 51.6", font=F(36), fill=CY)


def bars(d, im):
    d.text((40, 40), "BLOOM  /  ROOMS", font=F(44), fill=WH)
    for i in range(12):
        v = 0.25+0.7*R.random(); x = 70+i*74; d.rectangle([x, 900-int(700*v), x+48, 900], fill=AMB if v > .5 else CY)
        d.text((x, 920), f"{i+1:02d}", font=F(28), fill=DIM)
    d.line([(60, 900), (S-60, 900)], fill=WH, width=3)


def wave(d, im):
    d.text((40, 40), "DAWN  /  MIND", font=F(44), fill=WH)
    for k, (col, a, f) in enumerate(((CY, 90, 3), (AMB, 60, 7), (DIM, 120, 1.5))):
        pts = [(x, 300+k*220+a*math.sin(x/S*math.tau*f+k)*math.exp(-((x-S/2)/S)**2*2)) for x in range(60, S-60, 6)]; d.line(pts, fill=col, width=5)
    d.text((40, S-90), "COHERENCE 0.97   QUIET", font=F(36), fill=AMB)


def text(d, im):
    d.text((40, 40), "LOG", font=F(44), fill=WH)
    lines = ["05:41 sunrise in 00:03", "05:38 garden misted", "05:30 crew asleep", "05:12 seedship 2 docked", "04:55 bloom 98%", "04:31 city lights below", "04:02 all doors sealed", "03:47 Dawn dreaming", "03:20 course held", "02:58 comet in view WNW"]
    for i, l in enumerate(lines): d.text((50, 130+i*84), l, font=F(42), fill=AMB if i == 0 else CY if i < 4 else DIM)


def gauges(d, im):
    d.text((40, 40), "POWER", font=F(44), fill=WH)
    for i, (x, y, v) in enumerate(((270, 360, .72), (750, 360, .44), (270, 760, .9), (750, 760, .63))):
        d.arc([x-170, y-170, x+170, y+170], 135, 405, fill=(30, 60, 90), width=26); d.arc([x-170, y-170, x+170, y+170], 135, 135+270*v, fill=AMB if i % 2 == 0 else CY, width=26)
        d.text((x-70, y-30), f"{int(v*100)}%", font=F(60), fill=WH)


def map_(d, im):
    d.text((40, 40), "GROUND TRACK", font=F(44), fill=WH)
    for i in range(1, 8): d.line([(40, 110+i*110), (S-40, 110+i*110)], fill=(25, 55, 85), width=2)
    for i in range(1, 10): d.line([(40+i*105, 110), (40+i*105, S-80)], fill=(25, 55, 85), width=2)
    blobs = [(250, 380, 140, 90), (300, 600, 70, 140), (560, 330, 120, 70), (600, 560, 90, 150), (800, 420, 150, 100), (840, 720, 70, 50)]
    for x, y, a, b in blobs: d.ellipse([x-a, y-b, x+a, y+b], fill=(28, 70, 60))
    pts = [(x, 560+300*math.sin((x-40)/(S-80)*math.tau+0.6)) for x in range(40, S-40, 8)]; d.line(pts, fill=AMB, width=5)
    d.ellipse([520-16, 260-16, 520+16, 260+16], fill=RED)


def scope(d, im):
    c = S//2; d.text((40, 40), "NEAR SPACE", font=F(44), fill=WH)
    for r in (120, 240, 360, 460): d.ellipse([c-r, c-r, c+r, c+r], outline=(30, 80, 120), width=3)
    d.line([(c, c-460), (c, c+460)], fill=(30, 80, 120), width=2); d.line([(c-460, c), (c+460, c)], fill=(30, 80, 120), width=2)
    for k in range(9):
        a = R.random()*math.tau; r = 80+R.random()*360; x, y = c+r*math.cos(a), c+r*math.sin(a); d.rectangle([x-8, y-8, x+8, y+8], outline=CY if k else AMB, width=3)
    d.pieslice([c-460, c-460, c+460, c+460], -60, -30, fill=(20, 60, 90))


def keys(d, im):
    d.text((40, 40), "HELM", font=F(44), fill=WH)
    for i in range(4):
        for j in range(4):
            x, y = 80+j*220, 150+i*200; on = R.random() < .45; d.rounded_rectangle([x, y, x+180, y+150], 16, fill=(18, 50, 80) if not on else (90, 60, 20), outline=CY if not on else AMB, width=4)
            d.text((x+24, y+50), ["HOLD", "TRIM", "RCS", "VENT", "BEAM", "DOCK", "MIST", "LIFT", "SEAL", "GLOW", "SYNC", "PING", "ECHO", "WAKE", "DRFT", "HOME"][i*4+j], font=F(40), fill=WH)


atlas = Image.new("RGB", (S*4, S*2))
for i, fn in enumerate((orbit, bars, wave, text, gauges, map_, scope, keys)):
    atlas.paste(panel(fn), ((i % 4)*S, (i//4)*S))
a = np.asarray(atlas).astype(np.float32)/255
# A little glow in the glass, as screens have.
g = cv2.GaussianBlur(a, (0, 0), 6); a = np.clip(a+g*0.35, 0, 1)
save("screens_c", a, (2048, 1024))

# ---------------------------------------------------------------- the dark glass round the screens and the console decks
h = fbm(512, 8, 4, 11); save("smoke_r", 0.10+0.25*h, 512)
print("done")
