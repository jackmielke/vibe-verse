"""What The Attic needs on top of the lounge's own textures: kraft cardboard,
crayon windows for the cardboard city, and the drawing itself, cropped.

  python attic/textures.py <out dir> [name ...]
  (drawing_raw.png is made first by attic/drawing.mts, then cropped here)
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
want_, sys.argv = set(sys.argv[2:]), [sys.argv[0], sys.argv[1], "nothing"]
from textures import *
want = lambda n: not want_ or n in want_
if want("kraft"):
    # Corrugated board: brown paper with fibres and stains, the flutes showing through as faint ridges.
    n = 1024; a = fbm(n, n, 4, 4, 7, 81, .55); b = fbm(n, n, 60, 60, 4, 83, .6); f = fbm(n, n, 300, 18, 2, 87, .5); e = fbm(n, n, 2, 2, 6, 89, .5)
    N_ = lambda x: (x-x.mean())/x.std(); a, b, f, e = map(N_, (a, b, f, e))
    c = np.ones((n, n, 3), np.float32)*rgb("b98d5c"); c = mix(c, rgb("a47748"), ss(-.2, 2.2, a)*.6); c = mix(c, rgb("caa171"), ss(.3, 2.5, b*.6+e*.6)*.45); c *= (1+.035*f)[..., None]
    y = np.arange(n, dtype=np.float32)[:, None]/n; flute = np.cos(y*2*math.pi*26)*np.ones((1, n), np.float32)   # 26 flutes a tile
    save("kraft_c", c); save("kraft_n", normal(wrapblur(flute*1.4+b*.5+f*.25, .7), .5), 512)
if want("cardwin"):
    # One side of a cardboard building: windows in crayon, a door, a sign. Not tiled; one face of a box.
    s = 1024; base = np.ones((s, s, 3), np.float32)*rgb("bb8f5d"); a = fbm(s, s, 5, 5, 6, 91, .55); base *= (.92+.16*(a-a.min())/np.ptp(a))[..., None]
    im = Image.fromarray((np.clip(base, 0, 1)*255).astype(np.uint8)); g = ImageDraw.Draw(im); R = np.random.default_rng(3)
    cols = [(240, 196, 60), (90, 150, 230), (235, 100, 80), (120, 190, 110), (250, 240, 220)]
    for j in range(6):
        for i in range(4):
            x0, y0 = 90+i*225+R.integers(-12, 12), 70+j*150+R.integers(-10, 10); c = cols[R.integers(len(cols))]
            for k in range(14): g.line([(x0+R.integers(0, 6), y0+k*7+R.integers(0, 4)), (x0+120+R.integers(-6, 6), y0+k*7+R.integers(0, 4))], fill=c, width=6)
            g.rectangle([x0-4, y0-6, x0+126, y0+102], outline=(60, 50, 45), width=5)
    save("cardwin_c", np.asarray(im, np.float32)/255)
if want("drawing"):
    im = Image.open(f"{OUT}/drawing_raw.png").convert("RGB").crop((48, 38, 978, 734)).resize((1024, 768), Image.LANCZOS); im.save(f"{OUT}/drawing_c.png"); print("drawing cropped")
